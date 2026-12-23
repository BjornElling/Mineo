import {
  createEvaluationSourceToken,
  createInputEvaluation,
  createInputRevision,
  createSettingsRevision,
  reduceInputCommand,
  type FieldRef,
  type SettledInput,
} from '../../../inputCore';
import {
  aarsloenAnsaettelsesformField,
  aarsloenArbejdsgiverField,
  aarsloenOffentligtOmraadeField,
  aarsloenOverenskomstIdField,
  aarsloenPensionSatsvalgField,
} from '../../../inputCore/catalog/aarsloenDescriptors';
import { getProductionInputCatalog } from '../../../inputCore/catalog/productionCatalog';
import type { EditorLocation } from '../../../inputCore/editor/fieldEditorState';
import { serializeFieldAddress } from '../../../inputCore/fieldAddress';
import { createAarsloenInitialValues } from '../../../domain/aarsloen/aarsloenInitialValues';
import { buildAarsloenIssueRows } from '../../../domain/aarsloen/aarsloenIssueRows';
import { createAarsloenLoenforholdCommit } from '../../../domain/aarsloen/aarsloenLoenforholdCommit';
import { buildAarsloenReaderProjection } from '../../../domain/aarsloen/aarsloenProjection';
import { evaluateAarsloenDownloadGate } from '../../../domain/aarsloen/aarsloenDownloadGate';
import type { AarsloenValues, StandardLoenTableRow } from '../../../schemas/formSchemas';
import { toISODateString as iso } from '../../../types/branded';

const catalog = getProductionInputCatalog();
const token = createEvaluationSourceToken(createInputRevision(1), createSettingsRevision(1));

const raekke = (loen: number): StandardLoenTableRow => ({
  id: 'r1', col0_maaned: '12', col1_maaned: '2026', col0_uge: '', col1_uge: '', col0_dag: undefined, col1_dag: undefined,
  col2: { kind: 'number', value: loen }, col3: undefined, col4: undefined, col5: undefined,
  fpFvShSoBeloeb: undefined, pensionBeloeb: undefined,
});

/** December 2026, løn under ferie og tillæg i procent. */
const inputFor = (patch: Partial<AarsloenValues>, loen = 40_000): SettledInput => catalog.validateSettledInput({
  sections: {
    stamdata: null, satser: null, faellesAarsloen: null, renteberegning: null, varigemen: null, forsoergertab: null,
    erstatningsopgoerelse: null, erhvervsevnetab: null,
    aarsloen: {
      ...createAarsloenInitialValues(), tillaegAngivesSom: 'procent', reguleringsdato: iso('2026-12-01'), loenPaaHelligdage: 'Almindelig løn',
      fuldLoenUnderFerie: true, retTilSjetteFerieuge: true, tableData: [raekke(loen)], ...patch,
    },
  },
  rejectedInputs: {},
});
const projectInput = (input: SettledInput) => buildAarsloenReaderProjection(createInputEvaluation({ input, catalog, sourceToken: token }).reader);
const project = (patch: Partial<AarsloenValues>, loen?: number) => projectInput(inputFor(patch, loen));

const REGION: Partial<AarsloenValues> = {
  arbejdsgiver: 'Offentlig', offentligtOmraade: 'Region', pensionPct: 20.57, ferietillaegSatsvalg: 'rltn-ferietillaeg-standard',
};
const STAT: Partial<AarsloenValues> = { arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat', pensionPct: 18.07 };

describe('Årsløn for offentligt ansatte', () => {
  // Facit er regnet uden for programmet.
  it.each<[string, Partial<AarsloenValues>, number, number]>([
    ['HK', { tillaegAngivesSom: 'overenskomst', overenskomstId: 'hk-kl-administration-it' }, 35_000, 41_818],
    ['lærer', { tillaegAngivesSom: 'overenskomst', overenskomstId: 'laerer-overenskomsten' }, 40_000, 48_648],
    ['region uden overenskomst', REGION, 40_000, 49_224],
    ['staten', STAT, 40_000, 48_036],
  ])('%s: beløbet er rigtigt, og sagen er uden advarsler', (_navn, patch, loen, facit) => {
    const result = project(patch, loen);
    expect(result.fieldIssues).toEqual([]);
    expect(result.feltadvarsler).toEqual([]);
    expect(result.calculation?.beregnetAarsloen).toBe(facit);
    expect(result.offentligSatsvisning?.oversigt).toBeDefined();
  });

  it('spærrer uden et svar på «Arbejdsgiver» og uden område, men ikke når tillæggene er beløb', () => {
    for (const [patch, besked] of [
      [{ arbejdsgiver: undefined }, 'Arbejdsgiver er ikke valgt – vælg privat eller offentlig'],
      [{ arbejdsgiver: 'Offentlig' }, 'Offentligt område er ikke valgt – vælg kommune, region eller stat'],
    ] as const) {
      const result = project({ feriePct: 1, ...patch });
      expect(result.calculation).toBeNull();
      expect(result.fieldIssues).toEqual([expect.objectContaining({ kind: 'consumer', reason: 'missing', message: besked })]);
      expect(evaluateAarsloenDownloadGate(result).canDownload).toBe(false);
      expect(project({ ...patch, tillaegAngivesSom: 'beloeb' }).fieldIssues).toEqual([]);
    }
  });

  it('spørger kun efter området, når både det og ferietillægget mangler', () => {
    expect(project({ arbejdsgiver: 'Offentlig', offentligtOmraade: undefined, fuldLoenUnderFerie: false }).fieldIssues.map(({ message }) => message))
      .toEqual(['Offentligt område er ikke valgt – vælg kommune, region eller stat']);
  });

  it.each([undefined, 0])('spærres ikke af en række uden løn (%s) fra før de kendte satser', (beloeb) => {
    const udenLoen: StandardLoenTableRow = {
      ...raekke(0), id: 'r2', col0_maaned: '1', col1_maaned: '2005', col2: beloeb === undefined ? undefined : { kind: 'number', value: beloeb },
    };
    const alene = project(REGION);
    const medRaekken = project({ ...REGION, tableData: [raekke(40_000), udenLoen] });
    expect(alene.calculation?.beregnetAarsloen).toBe(49_224);
    expect(medRaekken.calculation?.beregnetAarsloen).toBe(49_224);
    // Med løn i rækken er den ukendte sats stadig en spærring.
    expect(project({ ...REGION, tableData: [raekke(40_000), { ...udenLoen, col2: { kind: 'number', value: 100 } }] }).calculation).toBeNull();
  });

  it('en privat sag er uændret og viser ingen offentlige satsfelter', () => {
    const result = project({ arbejdsgiver: 'Privat', feriePct: 1, pensionPct: 10, beregnStoreBededagstillaeg: false });
    expect(result.offentligSatsvisning).toBeUndefined();
    expect(result.feltadvarsler).toEqual([]);
    // Pensionen beregnes også af ferietillægget: 40.000 × 1,01 × 1,10. Side om side ville det give 44.400.
    expect(result.calculation?.beregnetAarsloen).toBe(44_440);
  });

  it('advarer på feltet og i «Fejl og advarsler», når oplysningerne strider mod «Arbejdsgiver»', () => {
    const result = project({ arbejdsgiver: 'Privat', feriePct: 1.95, pensionPct: 18 });
    const [advarsel] = result.feltadvarsler;
    expect(result.feltadvarsler).toHaveLength(1);
    expect(advarsel?.tekst).toBe('Arbejdsgiveren er angivet som privat, men ferietillægget på 1,95 % er en kommunal og regional sats, '
      + 'og pensionen på 18,00 % er på et offentligt niveau. Kontrollér, om arbejdsgiveren er offentlig.');
    expect(advarsel?.felter.map(({ felt }) => [felt.descriptor.id, result.feltringe.has(serializeFieldAddress(felt.address))]))
      .toEqual([['aarsloen.feriePct', true], ['aarsloen.pensionPct', true]]);
    expect(result.calculation).not.toBeNull();

    const linjer = buildAarsloenIssueRows({
      beregningsFejl: null, fieldIssues: [], feriedageIssues: [], tableErrors: [], tableRowIds: [], downloadError: null,
      warnings: result.feltadvarsler.map(({ tekst, felter: [foerste] }) => ({
        message: tekst, ...(foerste === undefined ? {} : { address: foerste.felt.address, fieldId: foerste.felt.descriptor.id }),
      })),
    });
    expect(linjer).toEqual([expect.objectContaining({ severity: 'warning', message: advarsel?.tekst, target: expect.objectContaining({ sectionName: 'Satser' }) })]);
  });

  it('henviser til satslisten i stedet for de private satser, og 1 % er en advarsel, der ikke spærrer', () => {
    const forLavt = 'Ferietillægget på 1 % er uden det forhøjede ferietillæg, som offentligt ansatte får – se satslisten';
    const egenSats = (feriePct: number, patch: Partial<AarsloenValues> = {}) => project({ ...REGION, ferietillaegSatsvalg: 'andenSats', feriePct, ...patch });
    expect(egenSats(1).feltadvarsler).toEqual([{ tekst: forLavt, felter: [{ felt: expect.anything(), besked: forLavt }] }]);
    expect(egenSats(1).calculation).not.toBeNull();
    // Satsen er fulgt med fra «Privat», så listen er endnu ikke brugt.
    expect(egenSats(1, { ferietillaegSatsvalg: undefined }).feltadvarsler.map(({ tekst }) => tekst)).toEqual([forLavt]);
    expect(egenSats(2.48).feltadvarsler).toEqual([]);
    expect(project({ arbejdsgiver: 'Privat', feriePct: 1 }).feltadvarsler).toEqual([]);
    expect(egenSats(12.5).feriePctRuleIssue?.message)
      .toBe("Feriegodtgørelse på 12,5 % kan ikke kombineres med fuld løn under ferie – angiv ferietillægget (se satslisten), eller vælg Nej til 'Fuld løn under ferie'");
  });

  it('siger, hvad brugeren kan gøre, når ferietillægget ikke er kendt så langt tilbage', () => {
    const { fieldIssues } = project({
      tillaegAngivesSom: 'overenskomst', overenskomstId: 'laerer-overenskomsten', reguleringsdato: iso('2008-05-01'),
    });
    expect(fieldIssues.map((issue) => issue.message)).toContainEqual(expect.stringContaining('så langt tilbage. Vælg en anden sats på listen, eller angiv tillæggene i beløb.'));
  });

  it('advarer om en timelønnets for lave feriegodtgørelse uden at kaste på feltets navn', () => {
    const [advarsel] = project({
      arbejdsgiver: 'Offentlig', offentligtOmraade: 'Kommune', ansaettelsesform: 'Timelønnet', pensionPct: 17, ferietillaegSatsvalg: 'andenSats', feriePct: 12.5,
    }).feltadvarsler;
    expect(advarsel?.tekst).toContain('Timelønnede kommunalt ansatte får også betaling for 6. ferieuge');
    expect(advarsel?.felter[0]?.felt.descriptor.label).toBe('Feriegodtgørelse');
  });
});

describe('valgene i «Lønforhold» og 6. ferieuge for statens timelønnede', () => {
  const location: EditorLocation = { locationId: 'form:test', route: '/aarsloen', tabKey: null };

  const vaelg = (input: SettledInput, values: AarsloenValues) => {
    const commit = createAarsloenLoenforholdCommit({
      values, field: aarsloenAnsaettelsesformField.bind(), location, efter: (ansaettelsesform) => ({ ansaettelsesform }),
    });
    return (form: 'Månedslønnet' | 'Timelønnet') => reduceInputCommand(input, commit(form).command as Parameters<typeof reduceInputCommand>[1], catalog);
  };

  it('skifter svaret til Nej i samme trin, og tilbage til Ja, når det ikke længere gælder', () => {
    const maanedsloennet = inputFor(STAT);
    const skift = vaelg(maanedsloennet, projectInput(maanedsloennet).values)('Timelønnet');
    expect(skift.input.sections.aarsloen).toMatchObject({ ansaettelsesform: 'Timelønnet', retTilSjetteFerieuge: false });
    expect(projectInput(skift.input).calculation?.beregnetAarsloen).toBe(52_529.17);

    const tilbage = vaelg(skift.input, projectInput(skift.input).values)('Månedslønnet');
    expect(tilbage.input.sections.aarsloen).toMatchObject({ ansaettelsesform: 'Månedslønnet', retTilSjetteFerieuge: true });
  });

  it('rører ikke svaret for andre ansatte', () => {
    const region = inputFor(REGION);
    const skift = vaelg(region, projectInput(region).values)('Timelønnet');
    expect(skift.input.sections.aarsloen).toMatchObject({ ansaettelsesform: 'Timelønnet', retTilSjetteFerieuge: true });
  });
});

describe('skjulte valg bevares, men læses ikke', () => {
  const laes = (patch: Partial<AarsloenValues>) => {
    const { reader } = createInputEvaluation({ input: inputFor(patch), catalog, sourceToken: token });
    const vaerdi = (felt: FieldRef<unknown>) => {
      const laest = reader.read(felt);
      return laest.status === 'usable' ? laest.value : laest.status;
    };
    return {
      arbejdsgiver: vaerdi(aarsloenArbejdsgiverField.bind() as FieldRef<unknown>),
      omraade: vaerdi(aarsloenOffentligtOmraadeField.bind() as FieldRef<unknown>),
      form: vaerdi(aarsloenAnsaettelsesformField.bind() as FieldRef<unknown>),
      pension: vaerdi(aarsloenPensionSatsvalgField.bind() as FieldRef<unknown>),
      overenskomst: vaerdi(aarsloenOverenskomstIdField.bind() as FieldRef<unknown>),
    };
  };
  const VALGT = { offentligtOmraade: 'Kommune', ansaettelsesform: 'Timelønnet', pensionSatsvalg: '30.11-uu-vejledere' } as const;

  it.each<[string, Partial<AarsloenValues>, ReturnType<typeof laes>]>([
    ['privat', { arbejdsgiver: 'Privat' },
      { arbejdsgiver: 'Privat', omraade: undefined, form: undefined, pension: undefined, overenskomst: undefined }],
    ['offentlig uden overenskomst', { arbejdsgiver: 'Offentlig' },
      { arbejdsgiver: 'Offentlig', omraade: 'Kommune', form: 'Timelønnet', pension: undefined, overenskomst: undefined }],
    ['HK', { arbejdsgiver: 'Offentlig', tillaegAngivesSom: 'overenskomst', overenskomstId: 'hk-kl-administration-it' },
      { arbejdsgiver: 'Offentlig', omraade: undefined, form: 'Timelønnet', pension: '30.11-uu-vejledere', overenskomst: 'hk-kl-administration-it' }],
  ])('%s', (_navn, patch, forventet) => {
    expect(laes({ ...VALGT, ...patch })).toEqual(forventet);
  });
});
