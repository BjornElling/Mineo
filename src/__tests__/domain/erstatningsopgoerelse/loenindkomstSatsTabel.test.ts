import { konstantLoenpakke } from '../../../domain/erstatningsopgoerelse/helpers/loenpakke';
import { calculateLoenindkomstRowDerived } from '../../../domain/erstatningsopgoerelse/helpers/loenindkomstRowDerived';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import {
  resolveLoenindkomstSatsbehov,
  resolveUdaekketSatsperiode,
} from '../../../domain/erstatningsopgoerelse/helpers/loenindkomstSatsBehov';
import { collectLoenindkomstSatsTabelIssues } from '../../../domain/erstatningsopgoerelse/helpers/loenindkomstSatsTabelIssues';
import { buildLoenindkomstRateSegments, resolveAnvendteSatsperioder } from '../../../domain/erstatningsopgoerelse/helpers/loenindkomstSatser';
import { resolveFoersteSatsRaekkeId } from '../../../domain/erstatningsopgoerelse/helpers/loenindkomstSatsTabel';
import { erStoreBededagstillaegRelevant } from '../../../domain/loen/storeBededagstillaeg';
import type {
  ErstatningsopgoerelseValues,
  LoenindkomstAnsaettelsesforhold,
  LoenindkomstSatsRow,
  StandardLoenTableRow,
} from '../../../schemas/formSchemas';
import { toISODateString } from '../../../types/branded';

const iso = toISODateString;
const amount = (value: number) => ({ kind: 'number' as const, value });

const maanedsRaekke = (id: string, maaned: number, aar: number, loen: number): StandardLoenTableRow => ({
  id,
  col0_maaned: String(maaned),
  col1_maaned: String(aar),
  col0_uge: '',
  col1_uge: '',
  col0_dag: undefined,
  col1_dag: undefined,
  col2: amount(loen),
  col3: undefined,
  col4: undefined,
  col5: undefined,
});

const dagsRaekke = (id: string, fra: string, til: string, loen: number): StandardLoenTableRow => ({
  ...maanedsRaekke(id, 1, 2024, loen),
  col0_maaned: '',
  col1_maaned: '',
  col0_dag: iso(fra),
  col1_dag: iso(til),
});

const satsRaekke = (id: string, dato: string | undefined, satser: Partial<LoenindkomstSatsRow> = {}): LoenindkomstSatsRow => ({
  id,
  dato: dato === undefined ? undefined : iso(dato),
  feriePct: 0,
  fritvalgPct: 0,
  shSoPct: 0,
  pensionPct: 0,
  ...satser,
});

const ansaettelse = (patch: Partial<LoenindkomstAnsaettelsesforhold> = {}): LoenindkomstAnsaettelsesforhold => ({
  ...createDefaultLoenindkomstAnsaettelsesforhold(),
  id: 'af-1',
  harOverenskomst: false,
  overenskomstId: undefined,
  beregnStoreBededagstillaeg: false,
  storeBededagPct: 0,
  loenperiode: 'maaned',
  ...patch,
});

const sag = (af: LoenindkomstAnsaettelsesforhold, patch: Partial<ErstatningsopgoerelseValues> = {}): ErstatningsopgoerelseValues => ({
  ...createErstatningsopgoerelseInitialValues(),
  kravPaaTabtArbejdsfortjeneste: 'Ja',
  beregnesUdFra: 'Angivet månedsløn',
  angivetMaanedsloenOpreguleresFraDato: iso('2017-06-01'),
  loenindkomstAnsaettelsesforhold: [af],
  ...patch,
});

const raekkeberegning = (values: ErstatningsopgoerelseValues, row: StandardLoenTableRow) => calculateLoenindkomstRowDerived({
  row,
  ansaettelsesforhold: values.loenindkomstAnsaettelsesforhold[0]!,
  context: {
    beregnesUdFra: values.beregnesUdFra,
    tafBeregningsperiodeFra: values.tafBeregningsperiodeFra,
    tafBeregningsperiodeTil: values.tafBeregningsperiodeTil,
    loenindkomstAnsaettelsesforhold: values.loenindkomstAnsaettelsesforhold,
    ferieperioder: values.ferieperioder,
    fravaerPerioder: values.fravaerPerioder,
    tafPerioder: values.tafPerioder,
  },
});

const STAMDATA = { skadedato: iso('2017-05-01') };

describe('satstabellen ved angivet løn – den afgørende prøve', () => {
  const januar2023 = maanedsRaekke('loen-2023', 1, 2023, 10000);
  const januar2024 = maanedsRaekke('loen-2024', 1, 2024, 10000);

  it('bevarer pensionen, når ikke-pensionsgivende løn udligner den pensionsgivende løn', () => {
    const row = { ...januar2024, col4: amount(-10000) };
    const af = ansaettelse({ indtaegtsoplysningerTableData: [row], loenindkomstSatsTableData: [] });
    expect(collectLoenindkomstSatsTabelIssues(sag(af), STAMDATA)).toHaveLength(1);
    af.loenindkomstSatsTableData = [satsRaekke('a', '2024-01-01', { feriePct: 12.5, pensionPct: 10 })];
    expect(raekkeberegning(sag(af), row)).toMatchObject({ fpFvShSo: 0, pension: 1125, samlet: 1125 });
  });

  it('melder januar 2023 som udækket, så længe kun 2024-satsen er tastet – og regner hverken med 9 % eller 0 %', () => {
    const values = sag(ansaettelse({
      indtaegtsoplysningerTableData: [januar2023, januar2024],
      loenindkomstSatsTableData: [satsRaekke('sats-2024', '2024-01-01', { fritvalgPct: 9 })],
    }));

    const issues = collectLoenindkomstSatsTabelIssues(values, STAMDATA);
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toBe('Satserne gælder først fra 01-01-2024. Der mangler satser for 01-01-2023 til 31-01-2023');
    // Ringen står på datoen i den tidligste satsrække – dér rettes fejlen.
    expect(issues[0]!.field.address.field).toBe('dato');
    expect(issues[0]!.field.address.path.at(-1)).toMatchObject({ entityId: 'sats-2024' });

    expect(buildLoenindkomstRateSegments({
      ansaettelsesforhold: values.loenindkomstAnsaettelsesforhold[0]!,
      beregnesUdFra: values.beregnesUdFra,
      loenpakker: konstantLoenpakke('feriegodtgoerelse'),
      skadedato: undefined,
      fra: iso('2023-01-01'),
      til: iso('2023-01-31'),
    })).toBeNull();
    expect(raekkeberegning(values, januar2024).fpFvShSo).toBe(900);
  });

  it.each([
    ['2024 før 2023', ['2024-01-01', '2023-01-01']],
    ['2023 før 2024', ['2023-01-01', '2024-01-01']],
  ] as const)('giver 900 og 700 kr. i fritvalg uanset indtastningsrækkefølge (%s)', (_navn, datoer) => {
    const satser: Readonly<Record<string, number>> = { '2023-01-01': 7, '2024-01-01': 9 };
    const values = sag(ansaettelse({
      indtaegtsoplysningerTableData: [januar2023, januar2024],
      loenindkomstSatsTableData: datoer.map((dato) => satsRaekke(`sats-${dato}`, dato, { fritvalgPct: satser[dato]! })),
    }));

    expect(collectLoenindkomstSatsTabelIssues(values, STAMDATA)).toEqual([]);
    expect(raekkeberegning(values, januar2023).fpFvShSo).toBe(700);
    expect(raekkeberegning(values, januar2024).fpFvShSo).toBe(900);
  });

  it('efterlyser ingen satser for måneder uden løn', () => {
    const values = sag(ansaettelse({
      indtaegtsoplysningerTableData: [maanedsRaekke('uden-loen', 1, 2023, 0), januar2024],
      loenindkomstSatsTableData: [satsRaekke('sats-2024', '2024-01-01', { fritvalgPct: 9 })],
    }));
    expect(collectLoenindkomstSatsTabelIssues(values, STAMDATA)).toEqual([]);
  });

  it('kræver satser fra lønrækkens første dag, også ved ansættelse midt i måneden', () => {
    const values = sag(ansaettelse({
      indtaegtsoplysningerTableData: [maanedsRaekke('marts', 3, 2024, 10000)],
      loenindkomstSatsTableData: [satsRaekke('sats', '2024-03-15', { feriePct: 12.5 })],
    }));
    expect(collectLoenindkomstSatsTabelIssues(values, STAMDATA).map((issue) => issue.message)).toEqual([
      'Satserne gælder først fra 15-03-2024. Der mangler satser for 01-03-2024 til 14-03-2024',
    ]);
  });

  it('giver præcis samme beløb med en ekstra række med uændrede satser', () => {
    const een = sag(ansaettelse({
      indtaegtsoplysningerTableData: [januar2024],
      loenindkomstSatsTableData: [satsRaekke('a', '2023-01-01', { feriePct: 12.5, fritvalgPct: 9, pensionPct: 10 })],
    }));
    const to = sag(ansaettelse({
      indtaegtsoplysningerTableData: [januar2024],
      loenindkomstSatsTableData: [
        satsRaekke('a', '2023-01-01', { feriePct: 12.5, fritvalgPct: 9, pensionPct: 10 }),
        satsRaekke('b', '2024-01-15', { feriePct: 12.5, fritvalgPct: 9, pensionPct: 10 }),
      ],
    }));
    expect(raekkeberegning(to, januar2024)).toEqual(raekkeberegning(een, januar2024));
  });
});

describe('satstabellens rækkeregler', () => {
  it('placerer beskeden på den tomme indtastningsrækkes dato i en tom tabel', () => {
    const values = sag(ansaettelse({ indtaegtsoplysningerTableData: [maanedsRaekke('l', 1, 2023, 10000)] }));
    const issues = collectLoenindkomstSatsTabelIssues(values, STAMDATA);
    expect(issues.map((issue) => issue.message)).toEqual(['Der mangler satser for 01-01-2023 til 31-01-2023']);
    expect(issues[0]!.field.address.path.at(-1)).toMatchObject({ entityId: resolveFoersteSatsRaekkeId('af-1') });
  });

  it('giver ingen fejl for en udateret række, før der er løn – og placerer beskeden på den, når der kommer løn', () => {
    const udenLoen = sag(ansaettelse({ loenindkomstSatsTableData: [satsRaekke('u', undefined, { feriePct: 12.5 })] }));
    expect(collectLoenindkomstSatsTabelIssues(udenLoen, STAMDATA)).toEqual([]);

    const medLoen = sag(ansaettelse({
      indtaegtsoplysningerTableData: [maanedsRaekke('l', 1, 2023, 10000)],
      loenindkomstSatsTableData: [satsRaekke('u', undefined, { feriePct: 12.5 })],
    }));
    const issues = collectLoenindkomstSatsTabelIssues(medLoen, STAMDATA);
    expect(issues).toHaveLength(1);
    expect(issues[0]!.field.address.path.at(-1)).toMatchObject({ entityId: 'u' });
  });

  it('gør den senere af to rækker med samme dato rød', () => {
    const values = sag(ansaettelse({
      loenindkomstSatsTableData: [satsRaekke('a', '2024-01-01'), satsRaekke('b', '2024-01-01')],
    }));
    const issues = collectLoenindkomstSatsTabelIssues(values, STAMDATA);
    expect(issues.map((issue) => [issue.message, issue.field.address.path.at(-1)])).toEqual([
      ['Der er allerede en række pr. 01-01-2024', expect.objectContaining({ entityId: 'b' })],
    ]);
  });

  it('kræver en udfyldt kolonne udfyldt i alle rækker, men tillader en helt tom kolonne', () => {
    const values = sag(ansaettelse({
      loenindkomstSatsTableData: [
        { id: 'a', dato: iso('2023-01-01'), feriePct: 12.5, pensionPct: 10 },
        { id: 'b', dato: iso('2024-01-01'), feriePct: 12.5 },
      ],
    }));
    const issues = collectLoenindkomstSatsTabelIssues(values, STAMDATA);
    expect(issues.map((issue) => [issue.field.address.field, issue.message])).toEqual([
      ['pensionPct', 'Angiv satsen – skriv 0 %, hvis den ikke længere gælder'],
    ]);
  });

  it('lader overenskomstens låste celler ude af kolonnereglen', () => {
    // Bygge-/anlægsoverenskomsten er privat og leverer alle tre tillæg: cellerne er låste.
    const values = sag(ansaettelse({
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      loenindkomstSatsTableData: [
        { id: 'a', dato: iso('2023-01-01'), feriePct: 12.5, pensionPct: 10 },
        { id: 'b', dato: iso('2024-01-01'), feriePct: 12.5 },
      ],
    }));
    expect(collectLoenindkomstSatsTabelIssues(values, STAMDATA)).toEqual([]);
  });

  it('kontrollerer intet ved «Beregningsperiode» eller i Beløb-tilstand', () => {
    const af = ansaettelse({ indtaegtsoplysningerTableData: [maanedsRaekke('l', 1, 2023, 10000)] });
    expect(collectLoenindkomstSatsTabelIssues(sag(af, { beregnesUdFra: 'Beregningsperiode' }), STAMDATA)).toEqual([]);
    expect(collectLoenindkomstSatsTabelIssues(sag({ ...af, tillaegAngivesSom: 'beloeb' }), STAMDATA)).toEqual([]);
  });
});

describe('behovet og den udækkede periode', () => {
  it('slår sammenhængende løn sammen og melder første udækkede periode uden mellemliggende måneder', () => {
    const values = sag(ansaettelse({
      indtaegtsoplysningerTableData: [maanedsRaekke('a', 1, 2023, 1), maanedsRaekke('b', 2, 2023, 1), maanedsRaekke('c', 6, 2023, 1)],
    }));
    const behov = resolveLoenindkomstSatsbehov(values, STAMDATA).get('af-1') ?? [];
    expect(behov).toEqual([
      { fra: iso('2023-01-01'), til: iso('2023-02-28') },
      { fra: iso('2023-06-01'), til: iso('2023-06-30') },
    ]);
    expect(resolveUdaekketSatsperiode(behov, []))
      .toEqual({ fra: iso('2023-01-01'), til: iso('2023-02-28') });
    expect(resolveUdaekketSatsperiode(behov, [satsRaekke('s', '2023-02-01')]))
      .toEqual({ fra: iso('2023-01-01'), til: iso('2023-01-31') });
    expect(resolveUdaekketSatsperiode(behov, [satsRaekke('s', '2023-01-01')])).toBeUndefined();
  });
});

describe('Store Bededagstillæg følger satsperioderne (R2)', () => {
  const af = (satser: readonly LoenindkomstSatsRow[], rows: readonly StandardLoenTableRow[]) => ansaettelse({
    loenperiode: 'dag',
    loenPaaHelligdage: 'Almindelig løn',
    beregnStoreBededagstillaeg: true,
    indtaegtsoplysningerTableData: [...rows],
    loenindkomstSatsTableData: [...satser],
  });
  const ferie = [satsRaekke('ferie', '2023-01-01', { feriePct: 12.5 })];
  const samlet = (values: ErstatningsopgoerelseValues) => values.loenindkomstAnsaettelsesforhold[0]!.indtaegtsoplysningerTableData
    .reduce((sum, row) => sum + raekkeberegning(values, row).samlet, 0);

  it('giver 11.272,50 kr. for 27-12-2023 til 05-01-2024, tastet som én eller to rækker', () => {
    const een = sag(af(ferie, [dagsRaekke('een', '2023-12-27', '2024-01-05', 10000)]));
    const to = sag(af(ferie, [
      dagsRaekke('foer', '2023-12-27', '2023-12-31', 5000),
      dagsRaekke('efter', '2024-01-01', '2024-01-05', 5000),
    ]));
    expect(samlet(een)).toBe(11272.5);
    expect(samlet(to)).toBe(11272.5);
  });

  it('lader et fritvalgsskift 03-01-2024 være uden betydning for, hvornår tillægget begynder', () => {
    const medSkift = [...ferie, satsRaekke('fritvalg', '2024-01-03', { feriePct: 12.5, fritvalgPct: 0 })];
    expect(samlet(sag(af(medSkift, [dagsRaekke('een', '2023-12-27', '2024-01-05', 10000)])))).toBe(11272.5);
  });

  it('deler også en række ved «Beregningsperiode» uden overenskomst', () => {
    const values = sag(ansaettelse({
      loenperiode: 'dag',
      loenPaaHelligdage: 'Almindelig løn',
      beregnStoreBededagstillaeg: true,
      feriePct: 1, retTilSjetteFerieuge: 'Nej',
      indtaegtsoplysningerTableData: [dagsRaekke('een', '2023-12-27', '2024-01-05', 10000)],
    }), { beregnesUdFra: 'Beregningsperiode' });
    const segments = buildLoenindkomstRateSegments({
      ansaettelsesforhold: values.loenindkomstAnsaettelsesforhold[0]!,
      beregnesUdFra: 'Beregningsperiode',
      loenpakker: konstantLoenpakke('feriegodtgoerelse'),
      skadedato: undefined,
      fra: iso('2023-12-27'),
      til: iso('2024-01-05'),
    });
    expect(segments?.map((segment) => [segment.fra, segment.satser.storeBededagPct])).toEqual([
      [iso('2023-12-27'), 0],
      [iso('2024-01-01'), 0.45],
    ]);
  });

  it('viser valget ved angivet løn efter lønnen, ikke efter en skjult reguleringsform', () => {
    const valg = {
      beregnesUdFra: 'Angivet månedsløn' as const,
      loenPaaHelligdage: 'Almindelig løn',
      reguleringsform: 'Overenskomst',
      reguleringsdato: undefined,
      tillaegAngivesSom: 'procent',
      offentligeRegler: false,
    };
    expect(erStoreBededagstillaegRelevant({ ...valg, ansaettelsesforholdVedAngivetLoen: { harLoenFraStart: false } })).toBe(false);
    expect(erStoreBededagstillaegRelevant({ ...valg, reguleringsform: undefined, ansaettelsesforholdVedAngivetLoen: { harLoenFraStart: true } })).toBe(true);
    expect(erStoreBededagstillaegRelevant({ ...valg, tillaegAngivesSom: 'beloeb', ansaettelsesforholdVedAngivetLoen: { harLoenFraStart: true } })).toBe(false);
  });
});

describe('bilagets satsperioder', () => {
  it('viser kun perioder med løn, slår ens satser sammen og gør ophør ved 0 % synligt', () => {
    const perioder = resolveAnvendteSatsperioder({
      ansaettelsesforhold: ansaettelse({
        loenindkomstSatsTableData: [
          satsRaekke('a', '2023-01-01', { feriePct: 12.5, fritvalgPct: 7 }),
          satsRaekke('b', '2023-03-01', { feriePct: 12.5, fritvalgPct: 7 }),
          satsRaekke('c', '2024-01-01', { feriePct: 12.5, fritvalgPct: 0 }),
        ],
      }),
      beregnesUdFra: 'Angivet månedsløn',
      loenpakker: konstantLoenpakke('feriegodtgoerelse'),
      loenIntervaller: [
        { fra: iso('2023-03-01'), til: iso('2023-04-30') },
        { fra: iso('2023-01-01'), til: iso('2023-03-31') },
        { fra: iso('2024-02-01'), til: iso('2024-02-29') },
      ],
    });
    expect(perioder?.map((periode) => [periode.fra, periode.til, periode.satser.fritvalgPct])).toEqual([
      [iso('2023-01-01'), iso('2023-04-30'), 7],
      [iso('2024-02-01'), iso('2024-02-29'), 0],
    ]);
  });
});
