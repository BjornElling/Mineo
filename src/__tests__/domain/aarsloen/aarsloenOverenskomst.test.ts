import {
  createInputEvaluation,
  createEvaluationSourceToken,
  createInputRevision,
  createSettingsRevision,
  reduceInputCommand,
  setImmediateField,
  settleField,
  type FieldRef,
  type SettledInput,
} from '../../../inputCore';
import { getProductionInputCatalog } from '../../../inputCore/catalog/productionCatalog';
import {
  aarsloenFeriePctField,
  aarsloenFritvalgPctField,
  aarsloenPensionPctField,
  aarsloenShSoPctField,
  aarsloenReguleringsdatoField,
  aarsloenTillaegAngivesSomField,
} from '../../../inputCore/catalog/aarsloenDescriptors';
import { aarsloenSchema, type AarsloenValues, type StandardLoenTableRow } from '../../../schemas/formSchemas/sections/aarsloenSchemas';
import { createAarsloenInitialValues } from '../../../domain/aarsloen/aarsloenInitialValues';
import { buildAarsloenReaderProjection, readAarsloenValues } from '../../../domain/aarsloen/aarsloenProjection';
import { evaluateAarsloenDownloadGate } from '../../../domain/aarsloen/aarsloenDownloadGate';
import { AARSLOEN_MANGLENDE_DATO_TOOLTIP, resolveAarsloenLaastSatsTooltip, resolveAarsloenSatsBindings, resolveAarsloenSatsKilde } from '../../../domain/aarsloen/aarsloenTillaeg';
import { buildAarsloenIssueRows } from '../../../domain/aarsloen/aarsloenIssueRows';
import { resolveLockedOverenskomstSatsTooltip } from '../../../domain/loen/overenskomstSatser';
import { resolveHoejFeriePctAdvarsel } from '../../../domain/loen/feriePctYdelse';
import { resolveFravalgtStoreBededagstillaegAdvarsel } from '../../../domain/loen/storeBededagstillaeg';
import { projectEoSave } from '../../../persistence/eoSaveProjection';
import { adaptPersistedSectionForLoad } from '../../../persistence/persistedLoadAdapter';
import { PERSISTED_DATA_VERSION } from '../../../config/persistenceVersion';
import { toISODateString } from '../../../types/branded';

const catalog = getProductionInputCatalog();
const sourceToken = createEvaluationSourceToken(createInputRevision(1), createSettingsRevision(1));
const iso = toISODateString;

const row = (id: string, month: string): StandardLoenTableRow => ({
  id,
  col0_maaned: month, col1_maaned: '2024', col0_uge: '', col1_uge: '',
  col0_dag: undefined, col1_dag: undefined,
  col2: { kind: 'number', value: 1000 }, col3: undefined, col4: undefined, col5: undefined,
  fpFvShSoBeloeb: undefined, pensionBeloeb: undefined,
});

const inputFor = (patch: Partial<AarsloenValues> = {}): SettledInput => catalog.validateSettledInput({
  sections: {
    stamdata: null, satser: null, faellesAarsloen: null, renteberegning: null,
    varigemen: null, forsoergertab: null, erstatningsopgoerelse: null, erhvervsevnetab: null,
    aarsloen: {
      ...createAarsloenInitialValues(),
      arbejdsgiver: 'Privat',
      tillaegAngivesSom: 'overenskomst',
      overenskomstId: 'bygge-anlaeg',
      reguleringsdato: iso('2024-03-01'),
      // 12,5 % er feriegodtgørelse og kan ikke kombineres med fuld løn under ferie (rød).
      feriePct: 12.5,
      fuldLoenUnderFerie: false,
      tableData: [row('r1', '1')],
      ...patch,
    },
  },
  rejectedInputs: {},
});

const readerFor = (input: SettledInput) => createInputEvaluation({ input, catalog, sourceToken }).reader;
const project = (patch: Partial<AarsloenValues> = {}) => buildAarsloenReaderProjection(readerFor(inputFor(patch)));

type AnyInputCommand = Parameters<typeof reduceInputCommand>[1];
const settle = <T>(input: SettledInput, field: FieldRef<T>, raw: string): SettledInput =>
  reduceInputCommand(input, settleField(field, raw) as AnyInputCommand, catalog).input;

describe('årslønnens overenskomstgrundlag', () => {
  it('regner ikke på manuelle fallback-satser, hvis et indlæst overenskomstvalg kun indeholder mellemrum', () => {
    const result = project({ overenskomstId: '   ', pensionPct: 7 });
    expect(result.calculation).toBeNull();
    expect(result.fieldIssues).toContainEqual(expect.objectContaining({ kind: 'consumer', reason: 'missing' }));
    expect(evaluateAarsloenDownloadGate(result).canDownload).toBe(false);
  });

  it('viser og beregner de fire afledte satser sammen med brugerens manuelle feriesats', () => {
    const result = project();

    expect(result.values).toMatchObject({
      feriePct: 12.5,
      fritvalgPct: 0,
      shSoPct: 8.8,
      storeBededagPct: 0.45,
      pensionPct: 10.15,
    });
    expect(result.fieldIssues).toEqual([]);
    // 21,75 % tillæg; pensionen beregnes også af tillæggene: 1.217,50 × 10,15 % = 123,58.
    expect(result.calculation?.beregnetAarsloen).toBe(1341.08);
    expect(evaluateAarsloenDownloadGate(result).canDownload).toBe(true);
  });

  it('anvender datoens satser på alle rækker, også rækker før satsændringen', () => {
    const result = project({ tableData: [row('januar', '1'), row('december', '12')] });

    expect(result.calculation?.beregnetAarsloen).toBe(2682.16);
    expect(result.fieldIssues).toEqual([]);
    expect(result.tableValidation.errors).toEqual([]);
  });

  it.each([
    ['bygge-anlaeg', 'shSoPct', 8.8, 14.7],
    ['industriens-overenskomst', 'fritvalgPct', 9, 13],
  ] as const)('genberegner helligdagsreglen for %s uden at kræve helårsomregning', (overenskomstId, field, almindelig, sh) => {
    const medLoen = project({ overenskomstId, loenPaaHelligdage: 'Almindelig løn' });
    const udenLoen = project({ overenskomstId, loenPaaHelligdage: 'SH-udbetaling' });

    expect(medLoen.omregningGate.effectiveEnabled).toBe(false);
    expect(medLoen.values[field]).toBe(almindelig);
    expect(udenLoen.values[field]).toBe(sh);
    expect(udenLoen.values.storeBededagPct).toBe(0);
  });

  it.each([
    ['2023-12-31', true, 0],
    ['2024-01-01', true, 0.45],
    ['2024-01-01', false, 0],
  ] as const)('Store Bededag på %s med tilvalg %s giver %s procent', (dato, tilvalg, forventet) => {
    const result = project({ reguleringsdato: iso(dato), beregnStoreBededagstillaeg: tilvalg });
    expect(result.values.storeBededagPct).toBe(forventet);
  });

  it('lader offentlige overenskomsters ukendte satser være brugerens indtastning', () => {
    const result = project({ overenskomstId: 'kl-overenskomst', fritvalgPct: 3, shSoPct: 4, pensionPct: 17 });
    expect(result.values).toMatchObject({ feriePct: 12.5, fritvalgPct: 3, shSoPct: 4, pensionPct: 17 });
    expect(result.fieldIssues).toEqual([]);
  });

  it('blander offentlige kendte satser og manuelle satser uden at overskrive brugerinput', () => {
    const result = project({ overenskomstId: 'laerer-overenskomsten', shSoPct: 2, fritvalgPct: 99, pensionPct: 98 });
    expect(result.values).toMatchObject({ feriePct: 12.5, fritvalgPct: 1.38, shSoPct: 2, pensionPct: 17.3 });
    expect(result.fieldIssues).toEqual([]);
  });

  it.each([
    { overenskomstId: undefined },
    { reguleringsdato: undefined },
    { reguleringsdato: iso('2011-02-28') },
    { overenskomstId: 'ukendt-overenskomst' },
    { overenskomstId: '   ' },
  ])('spærrer beregning og dokument ved manglende eller utilgængeligt satsopslag: %j', (patch) => {
    const result = project(patch);
    expect(result.fieldIssues.length).toBeGreaterThan(0);
    expect(result.calculation).toBeNull();
    expect(evaluateAarsloenDownloadGate(result).canDownload).toBe(false);
    // Løntabellens afledte kolonner må ikke regne de ukendte tillæg som 0 % og vise en delsum.
    expect(result.tabelSatserUkendte).toBe(true);
  });

  it('melder kendte satser til løntabellen, når opslaget lykkes – også ved en offentlig overenskomst uden sats', () => {
    expect(project().tabelSatserUkendte).toBe(false);
    expect(project({ overenskomstId: 'kl-overenskomst', fritvalgPct: 3, shSoPct: 4, pensionPct: 17 }).tabelSatserUkendte).toBe(false);
    expect(project({ tillaegAngivesSom: 'procent', overenskomstId: undefined, reguleringsdato: undefined }).tabelSatserUkendte).toBe(false);
  });

  it('viser ingen afledte beløb, når satsen er en feriegodtgørelse ved fuld løn under ferie', () => {
    const roed = project({ fuldLoenUnderFerie: true, feriePct: 12.5 });
    expect(roed.feriePctRuleIssue).toBeDefined();
    expect(roed.tabelSatserUkendte).toBe(true);
    expect(project({ fuldLoenUnderFerie: true, feriePct: 1 }).tabelSatserUkendte).toBe(false);
  });

  it.each([
    [{ fuldLoenUnderFerie: true }, 'Ferietillæg'],
    [{ fuldLoenUnderFerie: false }, 'Feriegodtgørelse'],
    [{ tillaegAngivesSom: 'procent', omregningTilFuldtAar: true, fuldLoenUnderFerie: true }, 'Ferietillæg'],
    // Uden overenskomst og omregning vises «Fuld løn under ferie» ikke, og svaret må ikke styre navnet.
    [{ tillaegAngivesSom: 'procent', omregningTilFuldtAar: false, fuldLoenUnderFerie: true }, 'Feriegodtgørelse/-tillæg'],
  ] as const)('satsfeltets navn følger det viste svar på løn under ferie: %j', (patch, navn) => {
    expect(readerFor(inputFor(patch)).labelOf(aarsloenFeriePctField.bind())).toBe(navn);
  });

  it('låser ikke de offentlige satsfelter uden gyldig dato, men spærrer resultatet', () => {
    const input = inputFor({
      overenskomstId: 'laerer-overenskomsten', reguleringsdato: iso('2100-01-01'),
      fritvalgPct: 3, shSoPct: 4, pensionPct: 5,
    });
    const reader = readerFor(input);
    const result = buildAarsloenReaderProjection(reader);
    expect(result.calculation).toBeNull();
    expect(result.values.reguleringsdato).toBeUndefined();
    expect(result.fieldIssues).toEqual(expect.arrayContaining([expect.objectContaining({ reason: 'bounds' })]));

    // Satserne i de offentlige regler er brugerens og låses ikke. SH/SO findes ikke for en offentligt ansat.
    const uiBindings = resolveAarsloenSatsBindings(result.values);
    for (const [key, descriptor] of [
      ['fritvalgPct', aarsloenFritvalgPctField],
      ['shSoPct', aarsloenShSoPctField],
      ['pensionPct', aarsloenPensionPctField],
    ] as const) {
      expect(uiBindings[key].kind).toBe('bruger');
      expect(reader.read(descriptor.bind())).toMatchObject({ status: 'usable', value: result.values[key] });
      expect(input.sections.aarsloen).toMatchObject({ [key]: expect.any(Number) });
    }
    expect(result.values.storeBededagPct).toBeUndefined();
  });

  it('gør feriegodtgørelse sammen med fuld løn under ferie rød og spærrende, også uden helårsomregning', () => {
    const result = project({ fuldLoenUnderFerie: true });
    expect(result.omregningGate.effectiveEnabled).toBe(false);
    const besked = 'Feriegodtgørelse på 12,5 % kan ikke kombineres med fuld løn under ferie – angiv ferietillægget '
      + "(typisk 1 %), eller vælg Nej til 'Fuld løn under ferie'";
    expect(result.feriePctRuleIssue).toMatchObject({ kind: 'field', severity: 'error', reason: 'rule', message: besked });
    expect(result.fieldIssues).toContainEqual(result.feriePctRuleIssue);
    expect(result.calculation).toBeNull();
    expect(evaluateAarsloenDownloadGate(result).canDownload).toBe(false);
  });

  it('godtager et ferietillæg sammen med fuld løn under ferie', () => {
    const result = project({ fuldLoenUnderFerie: true, feriePct: 1 });
    expect(result.feriePctRuleIssue).toBeUndefined();
    expect(result.fieldIssues).toEqual([]);
    expect(evaluateAarsloenDownloadGate(result).canDownload).toBe(true);
  });

  it('vurderer ikke et skjult «Fuld løn under ferie»: i Procent uden omregning er 12,5 % blot feriegodtgørelse', () => {
    const result = project({ tillaegAngivesSom: 'procent', fuldLoenUnderFerie: true });
    expect(result.feriePctRuleIssue).toBeUndefined();
    expect(result.fieldIssues).toEqual([]);
  });

  it('gør en feriesats over 25 % rød med feltets egen grænse', () => {
    const input = settle(inputFor(), aarsloenFeriePctField.bind(), '26');
    const result = buildAarsloenReaderProjection(readerFor(input));
    expect(result.fieldIssues).toContainEqual(expect.objectContaining({
      reason: 'bounds', message: 'Feriegodtgørelse kan ikke overstige 25 %',
    }));
    expect(result.calculation).toBeNull();
  });

  it('genbruger den høje ferieadvarsel og Bededag-fravalgets tekst uden at blokere dokumentet', () => {
    const result = project({ feriePct: 21, beregnStoreBededagstillaeg: false });
    const highFerie = resolveHoejFeriePctAdvarsel(21);
    const fravalgtBededag = resolveFravalgtStoreBededagstillaegAdvarsel(iso('2024-03-01'), {
      loenPaaHelligdage: 'Almindelig løn', beregnStoreBededagstillaeg: false,
    });
    expect(highFerie).toBeDefined();
    expect(fravalgtBededag).toBeDefined();
    expect(result.calculation?.fejlmeddelelser).toEqual(expect.arrayContaining([highFerie, fravalgtBededag]));
    expect(evaluateAarsloenDownloadGate(result).canDownload).toBe(true);
  });

  it('advarer kun om den skjulte 6. ferieuge, når helårsomregningen faktisk bruger valget', () => {
    const udenOmregning = project({ fuldLoenUnderFerie: false, retTilSjetteFerieuge: true });
    const medOmregning = project({ fuldLoenUnderFerie: false, retTilSjetteFerieuge: true, omregningTilFuldtAar: true });
    const ferieugeTekst = 'Retten til 6. ferieuge vil typisk skulle omsættes til feriegodtgørelse med 15 %.';
    expect(udenOmregning.omregningGate.effectiveEnabled).toBe(false);
    expect(udenOmregning.calculation?.fejlmeddelelser).not.toContain(ferieugeTekst);
    expect(medOmregning.omregningGate.effectiveEnabled).toBe(true);
    expect(medOmregning.calculation?.fejlmeddelelser).toContain(ferieugeTekst);
  });

  it('giver procenttilstanden den høje feriesats-advarsel, men ingen øvrige overenskomstadvarsler', () => {
    const values = {
      tillaegAngivesSom: 'procent', feriePct: 21, shSoPct: 0,
      fuldLoenUnderFerie: false, retTilSjetteFerieuge: false, beregnStoreBededagstillaeg: false,
    } as const;
    const udenOmregning = project(values);
    const medOmregning = project({ ...values, omregningTilFuldtAar: true });
    // Den høje feriesats advares i Procent som i Overenskomst og på Lønindkomst.
    const hoejFerie = resolveHoejFeriePctAdvarsel(21);
    expect(udenOmregning.calculation?.fejlmeddelelser).toEqual([hoejFerie]);
    expect(medOmregning.calculation?.fejlmeddelelser).toEqual([
      'Feriegodtgørelse på 21 % skaber en klar formodning for, at der er ret til 6. ferieuge.',
      hoejFerie,
    ]);
  });

  it('forklarer den manglende dækning med samme konkrete grænse som lønindkomst', () => {
    const result = project({ reguleringsdato: iso('2011-02-28') });
    expect(result.fieldIssues.some((issue) => issue.message.includes('har ingen satser før 01-03-2011 – vælg en senere reguleringsdato'))).toBe(true);
    expect(result.values.shSoPct).toBeUndefined();
    expect(result.values.pensionPct).toBeUndefined();
  });

  it('spærrer ved rejected dato og tillader ikke save af den rå fejltekst', () => {
    const input = settle(inputFor(), aarsloenReguleringsdatoField.bind(), 'umulig');
    const result = buildAarsloenReaderProjection(readerFor(input));
    expect(result.values.reguleringsdato).toBeUndefined();
    expect(result.calculation).toBeNull();
    expect(evaluateAarsloenDownloadGate(result).canDownload).toBe(false);
    expect(projectEoSave(input, catalog).status).toBe('blocked');
  });

  it.each([
    { field: aarsloenFeriePctField.bind(), overenskomstId: 'bygge-anlaeg' },
    { field: aarsloenPensionPctField.bind(), overenskomstId: 'kl-overenskomst' },
  ])('spærrer stadig ved fejl i en manuel sats i overenskomsttilstanden', ({ field, overenskomstId }) => {
    const input = settle(inputFor({ overenskomstId }), field, '150');
    const result = buildAarsloenReaderProjection(readerFor(input));
    expect(result.fieldIssues.length).toBeGreaterThan(0);
    expect(result.calculation).toBeNull();
    expect(evaluateAarsloenDownloadGate(result).canDownload).toBe(false);
  });

  it('bevarer manuelle satser gennem overenskomstvalg, save/load og skift tilbage til procent', () => {
    const input = inputFor({ fritvalgPct: 3, shSoPct: 4, pensionPct: 5, storeBededagPct: 6 });
    const projected = readAarsloenValues(readerFor(input));
    expect(projected).toMatchObject({ fritvalgPct: 0, shSoPct: 8.8, pensionPct: 10.15, storeBededagPct: 0.45 });

    const saved = projectEoSave(input, catalog);
    expect(saved.status).toBe('ready');
    if (saved.status !== 'ready') throw new Error('Gyldigt input skal kunne gemmes');
    // Filens JSON-rundtur er reel: undefined bliver ikke en skjult, lokal recovery-kilde.
    const fileSection: unknown = JSON.parse(JSON.stringify(saved.snapshot.aarsloen));
    const adapted = adaptPersistedSectionForLoad('aarsloen', fileSection, PERSISTED_DATA_VERSION);
    expect(adapted.preflightMissingFields).toEqual([]);
    const loadedValues = aarsloenSchema.parse(adapted.value);
    expect(loadedValues).toMatchObject({ fritvalgPct: 3, shSoPct: 4, pensionPct: 5, storeBededagPct: 6 });
    const loaded = catalog.validateSettledInput({ sections: { ...input.sections, aarsloen: loadedValues }, rejectedInputs: {} });
    expect(readAarsloenValues(readerFor(loaded))).toEqual(projected);

    const manual = reduceInputCommand(loaded, setImmediateField(aarsloenTillaegAngivesSomField.bind(), 'procent') as AnyInputCommand, catalog).input;
    expect(readAarsloenValues(readerFor(manual))).toMatchObject({ feriePct: 12.5, fritvalgPct: 3, shSoPct: 4, pensionPct: 5, storeBededagPct: 6 });
  });

  it('indlæser gamle procent- og beløbssager uden nye værdier, advarsel eller ændrede satser', () => {
    for (const mode of ['procent', 'beloeb'] as const) {
      const oldSection = {
        feriePct: 12.5, fritvalgPct: 3, shSoPct: 4, pensionPct: 5, storeBededagPct: 6,
        tillaegAngivesSom: mode, loenperiode: 'maaned', tableData: [row('r1', '1')],
        omregningTilFuldtAar: false, fuldLoenUnderFerie: true, retTilSjetteFerieuge: true,
        loenPaaHelligdage: 'Almindelig løn',
      };
      const adapted = adaptPersistedSectionForLoad('aarsloen', oldSection, '3.16');
      expect(adapted.preflightMissingFields).toEqual([]);
      expect(aarsloenSchema.parse(adapted.value)).toEqual(oldSection);
    }
    expect(createAarsloenInitialValues().beregnStoreBededagstillaeg).toBe(true);
  });
});

describe('årslønnens overenskomst – låste satser, manglende dato og kilde', () => {
  it('advarer ikke om en SH/SO-sats, overenskomsten selv har fastsat og låst', () => {
    const result = project({ loenPaaHelligdage: 'Almindelig løn' });
    expect(result.values.shSoPct).toBe(8.8);
    expect(result.calculation?.fejlmeddelelser.some((tekst) => tekst.startsWith('En SH/SO-sats'))).toBe(false);
  });

  it('melder en SH/SO-sats hos en offentlig arbejdsgiver som strid med arbejdsgiveren, ikke med helligdagsvalget', () => {
    const offentlig = { arbejdsgiver: 'Offentlig', overenskomstId: 'laerer-overenskomsten', loenPaaHelligdage: 'Almindelig løn', fuldLoenUnderFerie: true, feriePct: undefined } as const;
    const shSats = project({ ...offentlig, shSoPct: 4 });
    expect(shSats.calculation?.fejlmeddelelser.some((tekst) => tekst.startsWith('En SH/SO-sats'))).toBe(false);
    expect(shSats.feltadvarsler).toHaveLength(1);
    expect(shSats.feltadvarsler[0]?.felter.map(({ felt }) => felt.descriptor.id)).toEqual([aarsloenShSoPctField.id]);

    const uden = project({ ...offentlig, shSoPct: 0 });
    expect(uden.feltadvarsler).toEqual([]);
  });

  it('forklarer en manglende dato som manglende dato og viser ikke Store Bededag som 0 %', () => {
    const values = project({ reguleringsdato: undefined }).values;
    const bindings = resolveAarsloenSatsBindings(values);
    expect(bindings.pensionPct.kind).toBe('utilgaengelig');
    expect(resolveAarsloenLaastSatsTooltip(bindings.pensionPct, values)).toBe(AARSLOEN_MANGLENDE_DATO_TOOLTIP);
    expect(values.storeBededagPct).toBeUndefined();

    const udenOverenskomst = project({ overenskomstId: undefined, reguleringsdato: undefined }).values;
    expect(resolveAarsloenLaastSatsTooltip(bindings.pensionPct, udenOverenskomst))
      .toBe('Vælg overenskomst og reguleringsdato for at hente overenskomstens satser');
  });

  it('beholder dækningsteksten for en gyldig dato før overenskomstens første satser', () => {
    expect(resolveLockedOverenskomstSatsTooltip(
      { kind: 'utilgaengelig' },
      { overenskomstId: 'bygge-anlaeg', foersteSatsDato: iso('2011-03-01') },
      iso('2010-01-01'),
      AARSLOEN_MANGLENDE_DATO_TOOLTIP,
    )).toContain('har ingen satser før 01-03-2011');
  });

  it('låser satsfelterne uden overenskomst, men ikke en offentlig overenskomsts satser uden dato', () => {
    const udenDato = resolveAarsloenSatsBindings(project({ overenskomstId: 'laerer-overenskomsten', reguleringsdato: undefined }).values);
    expect(udenDato.pensionPct.kind).toBe('bruger');
    const privatUdenDato = resolveAarsloenSatsBindings(project({ reguleringsdato: undefined }).values);
    expect(privatUdenDato.pensionPct.kind).toBe('utilgaengelig');
    const udenValg = resolveAarsloenSatsBindings(project({ overenskomstId: undefined }).values);
    expect(udenValg.fritvalgPct.kind).toBe('utilgaengelig');
    const medDato = resolveAarsloenSatsBindings(project({ overenskomstId: 'laerer-overenskomsten' }).values);
    expect(medDato.shSoPct.kind).toBe('bruger');
    expect(medDato.pensionPct.kind).toBe('overenskomst');
  });

  it('samler manglende forudsætninger som blokerende fejl med feltets sektion', () => {
    const result = project({ overenskomstId: undefined, reguleringsdato: undefined });
    const rows = buildAarsloenIssueRows({
      beregningsFejl: null,
      fieldIssues: result.fieldIssues,
      feriedageIssues: [],
      tableErrors: result.tableValidation.errors,
      tableRowIds: result.values.tableData.map((r) => r.id),
      downloadError: null,
      warnings: [
        { message: 'En advarsel' },
        { message: 'Lønrække 2: identisk med lønrække 1', address: aarsloenReguleringsdatoField.bind().address },
      ],
    });
    expect(rows).toEqual([
      expect.objectContaining({ severity: 'error', message: 'Overenskomst mangler', target: expect.objectContaining({ sectionName: 'Lønforhold' }) }),
      expect.objectContaining({ severity: 'error', message: 'Reguleringsdato mangler', target: expect.objectContaining({ sectionName: 'Lønforhold' }) }),
      expect.objectContaining({ severity: 'warning', message: 'En advarsel' }),
      // En rækkeadvarsel fører til sin celle, som EO's.
      expect.objectContaining({
        severity: 'warning',
        target: { kind: 'field', address: aarsloenReguleringsdatoField.bind().address, sectionName: 'Indtægtsoplysninger' },
      }),
    ]);
    expect(rows[2]).not.toHaveProperty('target');
  });

  it('navngiver feltet foran en feltfejl', () => {
    const input = settle(inputFor(), aarsloenReguleringsdatoField.bind(), '31-02-2024');
    const result = buildAarsloenReaderProjection(readerFor(input));
    const rows = buildAarsloenIssueRows({
      beregningsFejl: null, fieldIssues: result.fieldIssues, feriedageIssues: [], tableErrors: [],
      tableRowIds: [], downloadError: null, warnings: [],
    });
    expect(rows[0]?.message.startsWith('Reguleringsdato')).toBe(true);
  });

  it('angiver overenskomst og satsdato som dokumentets kilde til satserne', () => {
    expect(resolveAarsloenSatsKilde(project().values)).toEqual({
      overenskomst: 'Bygge-/anlægsoverenskomsten (3F / Dansk Industri)',
      dato: '01-03-2024',
    });
    expect(resolveAarsloenSatsKilde(project({ tillaegAngivesSom: 'procent' }).values)).toBeNull();
    expect(resolveAarsloenSatsKilde(project({ reguleringsdato: undefined }).values)).toBeNull();
  });
});
