import type { AmountValue } from '../../../schemas/amountExpressionSchema';
import type { ErstatningsopgoerelseValues, StandardLoenTableRow } from '../../../schemas/formSchemas';
import { buildTafArbejdsdageSet } from '../../../domain/erstatningsopgoerelse/engines/loenudviklingBeregning';
import { computeTafNettoBeregning } from '../../../domain/erstatningsopgoerelse/engines/tafNettoBeregning';
import {
  buildLoenindkomstDelvisePerioderLinjer,
  type EoBilagDelvisPeriode,
} from '../../../domain/erstatningsopgoerelse/helpers/eoBilagDelvisePerioder';
import {
  erBeregningsperiodeFerieRelevant,
  erTafLoseFeriedageRelevant,
} from '../../../domain/erstatningsopgoerelse/helpers/eoInputRelevance';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { calculateLoenindkomstRowDerived } from '../../../domain/erstatningsopgoerelse/helpers/loenindkomstRowDerived';
import { TAF_BEREGNES_SOM } from '../../../domain/erstatningsopgoerelse/helpers/tafBeregningsenhed';
import { buildTabtArbejdsfortjenesteModel } from '../../../domain/erstatningsopgoerelse/snapshot/eoPresentationSectionBuilders';
import { computeEoSnapshot } from '../../../domain/erstatningsopgoerelse/snapshot/eoSnapshot';
import { eoSnapshotToTafKravGrafDocument } from '../../../domain/erstatningsopgoerelse/snapshot/eoSnapshotToTafKravGrafDocument';
import { buildStandardLoenZeroArbejdsdageIssues } from '../../../domain/erstatningsopgoerelse/validation/indkomstRowValidation';
import { STAMDATA_INITIAL_VALUES } from '../../../domain/stamdata/stamdataInitialValues';
import { toISODateString } from '../../../types/branded';
import { medSatstabelFraFasteSatser } from '../../utils/loenindkomstSatsTabelTestSupport';
import { withSfggIngenForEmployments } from '../../utils/sfggTestSupport';

type Employment = ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];
type Values = ErstatningsopgoerelseValues;

const iso = (value: string) => toISODateString(value);
const amount = (value: number): AmountValue => ({ kind: 'number', value });
const TAF_AAR = { fra: iso('2025-01-01'), til: iso('2025-12-31') };
const BEREGNINGSPERIODE = { fra: iso('2024-01-01'), til: iso('2024-12-31') };

// Ferietillæg 1 % uden ret til 6. ferieuge regnes som feriegodtgørelse på 12,5 %.
const loenUnderFerie = {
  fuldLoenUnderFerie: 'Ja', feriePct: 1, retTilSjetteFerieuge: 'Nej', loenPaaHelligdage: 'SH-udbetaling',
} as const;
const loenUnderFerieIMaaneder = { ...loenUnderFerie, loenPaaHelligdage: 'Almindelig løn' } as const;
const udenLoenUnderFerie = { fuldLoenUnderFerie: 'Nej', feriePct: 12.5, loenPaaHelligdage: 'Almindelig løn' } as const;

/** Én månedslønseddel pr. måned fra og med `fra` til og med `til`. */
const maaneder = (aar: number, fra: number, til: number, loen: number, patch: Partial<StandardLoenTableRow> = {}) =>
  Array.from({ length: til - fra + 1 }, (_, index): StandardLoenTableRow => ({
    id: `${aar}-${fra + index}`,
    col0_maaned: String(fra + index), col1_maaned: String(aar), col0_uge: '', col1_uge: '',
    col0_dag: undefined, col1_dag: undefined,
    col2: amount(loen), col3: undefined, col4: undefined, col5: undefined,
    ...patch,
  }));

const buildEmployment = (id: string, rows: readonly StandardLoenTableRow[], patch: Partial<Employment>): Employment => ({
  ...createDefaultLoenindkomstAnsaettelsesforhold(), arbejdsgiver: 'Privat',
  id,
  navnPaaArbejdssted: id,
  harOverenskomst: false,
  pensionPct: 0,
  loenudviklingBeregningsgrundlag: 'Ingen',
  beregnStoreBededagstillaeg: false,
  storeBededagPct: 0,
  indtaegtsoplysningerTableData: [...rows],
  ...patch,
});

/** 35.000 kr. om måneden i 2024 med løn under ferie; hele 2025 er sygemelding. */
const jobA = (patch: Partial<Employment> = {}, ekstra: readonly StandardLoenTableRow[] = []) =>
  buildEmployment('A', [...maaneder(2024, 1, 12, 35_000), ...ekstra], { ...loenUnderFerie, ...patch });
/** Bijob uden løn under ferie. */
const jobB = (maanedsloen: number) => buildEmployment('B', maaneder(2024, 1, 12, maanedsloen), udenLoenUnderFerie);

const buildValues = (employments: readonly Employment[], patch: Partial<Values> = {}): Values => ({
  ...createErstatningsopgoerelseInitialValues(),
  beregnesUdFra: 'Beregningsperiode',
  kravPaaTabtArbejdsfortjeneste: 'Ja',
  tafBeregningsperiodeFra: BEREGNINGSPERIODE.fra,
  tafBeregningsperiodeTil: BEREGNINGSPERIODE.til,
  vedroererPeriodeFra: TAF_AAR.fra,
  vedroererPeriodeTil: TAF_AAR.til,
  tafPerioder: [{ id: 'taf', ...TAF_AAR, tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }],
  loenindkomstAnsaettelsesforhold: [...employments],
  ...patch,
});

// Begge ferier er på 25 arbejdsdage.
const ferieFoer = { fravaerPerioder: [{ id: 'f', fra: iso('2024-07-01'), til: iso('2024-08-02') }] };
const ferieITaf = { ferieperioder: [{ id: 'g', fra: iso('2025-06-30'), til: iso('2025-08-01') }] };

const stamdata = { ...STAMDATA_INITIAL_VALUES, skadedato: TAF_AAR.fra };
const beregnNetto = (values: Values, tafRanges = [TAF_AAR]) =>
  computeTafNettoBeregning(values, stamdata, { tafRanges });

const kroner = (values: Values) => {
  const { tafIndtaegter, tabtArbejdsfortjenesteOre } = beregnNetto(values);
  if (tafIndtaegter?.total.status !== 'ok') throw new Error('Indtægterne blev ikke beregnet');
  return { tab: tabtArbejdsfortjenesteOre / 100, indtaegt: tafIndtaegter.total.value / 100 };
};
const tab = (values: Values) => kroner(values).tab;

describe('løn under ferie i arbejdsdage: tabet', () => {
  // Dagslønnen er 420.000 x 1,125 / 254 = 1.860,24 kr., uanset om 25 dage og deres løn udgår sammen.
  it.each([
    ['ferie registreret før skaden', ferieFoer, 470_640.72],
    ['ingen ferie registreret', {}, 470_640.72],
    ['ferie i TAF-perioden', { ...ferieFoer, ...ferieITaf }, 424_134.72],
  ])('ét job, %s', (_navn, ferie, forventet) => {
    expect(tab(buildValues([jobA()], ferie))).toBe(forventet);
  });

  it('løse feriedage giver samme tab som daterede', () => {
    const loeseFoer = { uspecificeredeFerieFridage: 25 };
    const loeseITaf = { tafPerioder: [{ id: 'taf', ...TAF_AAR, tilstand: 'uarbejdsdygtig' as const, loseFeriedage: 25 }] };
    expect(tab(buildValues([jobA()], loeseFoer))).toBe(470_640.72);
    expect(tab(buildValues([jobA()], { ...loeseFoer, ...loeseITaf }))).toBe(424_134.72);
    expect(tab(buildValues([jobA(), jobB(5_000)], { ...loeseFoer, ...loeseITaf }))).toBe(491_340);
  });

  describe('løse feriedage i en senere række', () => {
    // Job A er 35.000 kr. om måneden før skaden. 1. juli begynder et nyt job med 10.000 kr. om måneden, begge med løn under
    // ferie. 253 - 5 = 248 dage x 1.860,24 er 461.339,52. Lønnen i det nye job er 6 x 11.250 = 67.500, og for de fem
    // feriedage i juli udgår 5/23 x 11.250 = 2.445,65.
    const FORAAR = { id: 'foraar', fra: iso('2025-01-01'), til: iso('2025-06-30'), loseFeriedage: undefined };
    const EFTERAAR = { id: 'efteraar', fra: iso('2025-07-01'), til: iso('2025-12-31') };
    const sag = (tilstand: 'uarbejdsdygtig' | 'delvist-uarbejdsdygtig', loseFeriedage: number | undefined, patch: Partial<Values> = {}) =>
      buildValues([jobA(), buildEmployment('B', maaneder(2025, 7, 12, 10_000), loenUnderFerie)], {
        tafPerioder: [{ ...FORAAR, tilstand: 'uarbejdsdygtig' }, { ...EFTERAAR, tilstand, loseFeriedage }], ...patch,
      });

    it.each([
      ['samme tilstand', sag('uarbejdsdygtig', 5)],
      ['forskellig tilstand', sag('delvist-uarbejdsdygtig', 5)],
      ['de samme dage med datoer', sag('uarbejdsdygtig', undefined, { ferieperioder: [{ id: 'g', fra: iso('2025-07-01'), til: iso('2025-07-07') }] })],
    ])('%s: kravet er 461.339,52 - 65.054,35', (_navn, values) => {
      expect(kroner(values)).toEqual({ tab: 396_285.17, indtaegt: 65_054.35 });
    });

    it.each([
      ['begge uarbejdsdygtig', 'uarbejdsdygtig', 'uarbejdsdygtig'],
      ['kun første række delvist', 'delvist-uarbejdsdygtig', 'uarbejdsdygtig'],
      ['kun anden række delvist', 'uarbejdsdygtig', 'delvist-uarbejdsdygtig'],
      ['begge delvist', 'delvist-uarbejdsdygtig', 'delvist-uarbejdsdygtig'],
    ] as const)('%s: tilstanden ændrer ikke beløbet, når kun det nye job har løn under ferie', (_navn, foraar, efteraar) => {
      // 253 - 15 = 238 dage x 1.860,24 er 442.737,12. Nyt job: 6 x 22.500 - 15/23 x 22.500 = 120.326,09.
      const values = buildValues([
        jobA(udenLoenUnderFerie),
        buildEmployment('B', maaneder(2025, 7, 12, 20_000), loenUnderFerieIMaaneder),
      ], {
        tafPerioder: [{ ...FORAAR, tilstand: foraar }, { ...EFTERAAR, tilstand: efteraar, loseFeriedage: 15 }],
      });
      expect(kroner(values)).toEqual({ tab: 322_411.03, indtaegt: 120_326.09 });
    });

    it('i én række for hele året ligger dagene i januar, og hele lønnen fra juli trækkes fra', () => {
      const values = sag('uarbejdsdygtig', undefined, {
        tafPerioder: [{ id: 'taf', ...TAF_AAR, tilstand: 'uarbejdsdygtig', loseFeriedage: 5 }],
      });
      expect(kroner(values)).toEqual({ tab: 393_839.52, indtaegt: 67_500 });
    });

    it('har rækken ikke plads til dagene, spærrer opgørelsen, også når naborækken har plads', () => {
      const opgoerelse = (loseFeriedage: number) => computeEoSnapshot({
        revision: 'plads-i-raekken',
        stamdataValues: { ...stamdata, skadestype: 'Arbejdsulykke' },
        eoValues: medSatstabelFraFasteSatser(withSfggIngenForEmployments(buildValues([jobA()], {
          tafPerioder: [
            { id: 'kort', fra: iso('2025-01-01'), til: iso('2025-01-05'), tilstand: 'uarbejdsdygtig', loseFeriedage },
            { id: 'nabo', fra: iso('2025-01-06'), til: TAF_AAR.til, tilstand: 'uarbejdsdygtig', loseFeriedage: undefined },
          ],
        }))),
        dagsDatoISO: iso('2026-01-15'),
      });
      // Nytårsdag og weekenden den 4.-5. giver kun den 2. og 3. januar.
      expect(opgoerelse(2).data).not.toBeNull();
      expect(eoSnapshotToTafKravGrafDocument(opgoerelse(2)).kind).toBe('ok');
      expect(opgoerelse(3).data).toBeNull();
      expect(JSON.stringify(opgoerelse(3).invariants)).toContain('overstiger mulige arbejdsdage i perioden (maksimalt 2)');
      expect(eoSnapshotToTafKravGrafDocument(opgoerelse(3)).kind).toBe('blocked');
    });
  });

  it('et bijob uden løn under ferie flytter ikke hovedjobbets dagsløn', () => {
    // Bijobbets 67.500 kr. er tjent på 229 dage: 294,76 kr. pr. dag oven i 1.860,24 kr.
    expect(tab(buildValues([jobA(), jobB(5_000)], ferieFoer))).toBe(545_215);
    expect(tab(buildValues([jobA(), jobB(5_000)], { ...ferieFoer, ...ferieITaf }))).toBe(491_340);
    // Én krone om måneden lægger 253 x 0,06 kr. til og hverken mere eller mindre.
    expect(tab(buildValues([jobA(), jobB(1)], ferieFoer))).toBe(470_655.9);
  });

  it('fuld sygeløn giver intet tab, også når der holdes ferie i TAF-perioden', () => {
    const sygeloen = maaneder(2025, 1, 12, 35_000);
    for (const ferie of [ferieFoer, { ...ferieFoer, ...ferieITaf }]) {
      expect(tab(buildValues([jobA({}, sygeloen), jobB(1)], ferie))).toBe(0);
    }
  });

  it('nedsætter kun efter de dage, jobbets egne lønrækker dækker', () => {
    const ferie = { fravaerPerioder: [{ id: 'f', fra: iso('2024-03-04'), til: iso('2024-04-10') }] };
    const foerste = buildEmployment('A', maaneder(2024, 1, 6, 35_000), loenUnderFerie);
    const andet = buildEmployment('B', maaneder(2024, 7, 12, 35_000), udenLoenUnderFerie);
    expect(tab(buildValues([foerste, andet], ferie))).toBe(469_395.96);

    // Ligger ferien i det andet jobs tid, er der ingen ferieløn at tage ud af det første.
    const model = beregnNetto(buildValues([foerste, andet], ferieFoer)).indkomstSkadestidspunkt;
    expect(model?.arbejdssteder.map((sted) => [sted.loenUnderFerie, sted.breakdown.samletOre / 100]))
      .toEqual([[null, 236_250], [null, 236_250]]);
  });

  it('regner en lønrække på 0 kr. som udækket: ferien i den blev ikke betalt', () => {
    const rows = (juli: number) => [...maaneder(2024, 1, 6, 35_000), ...maaneder(2024, 7, 7, juli)];
    const loen = (juli: number) => {
      const values = buildValues([buildEmployment('A', rows(juli), loenUnderFerie)], ferieFoer);
      return beregnNetto(values).indkomstSkadestidspunkt?.arbejdssteder[0].breakdown.loenPlusLoen2PlusIkkePensLoenOre;
    };
    expect(loen(0)).toBe(21_000_000);
    // Med løn i juli dækker rækkerne 124 + 23 arbejdsdage, og 23 af dem er ferie: 245.000 x 124/147.
    expect(loen(35_000)).toBe(20_666_667);
  });

  it('medregner fortsat løn på en ren weekend, også midt i ferien', () => {
    const weekend: StandardLoenTableRow = {
      ...maaneder(2025, 7, 7, 1_000)[0], id: 'weekend', col0_maaned: '', col1_maaned: '',
      col0_dag: iso('2025-07-05'), col1_dag: iso('2025-07-06'),
    };
    const hverdage: StandardLoenTableRow = { ...weekend, id: 'hverdage', col0_dag: iso('2025-07-07'), col1_dag: iso('2025-07-08') };
    const indtaegt = (row: StandardLoenTableRow) => kroner(buildValues(
      [jobA(), buildEmployment('B', [row], { ...loenUnderFerie, loenperiode: 'dag' })], { ...ferieFoer, ...ferieITaf })).indtaegt;
    expect(indtaegt(weekend)).toBe(1_125);
    expect(indtaegt(hverdage)).toBe(0);
  });

  it('tager feriedagenes løn ud af det nye job, når ferien holdes i TAF-perioden', () => {
    const tidligere = buildEmployment('A', maaneder(2024, 1, 12, 35_000), udenLoenUnderFerie);
    const nyt = buildEmployment('B', maaneder(2025, 1, 12, 20_000), loenUnderFerie);
    // 22.500 kr. om måneden. Juli (23 dage) udgår helt, 1 af 20 dage i juni og 1 af 21 i august.
    expect(kroner(buildValues([tidligere, nyt], { ...ferieFoer, ...ferieITaf }))).toEqual({
      tab: 225_133.39, indtaegt: 245_303.57,
    });
  });

  it('holder helligdagsløn i indkomsten og de øvrige job uændret', () => {
    // Uden løn under ferie: 472.500 / 229 = 2.063,32 kr. pr. dag, og julis løn fordeles på fald-tilbage-dage.
    const uden = buildEmployment('A', [...maaneder(2024, 1, 12, 35_000), ...maaneder(2025, 7, 7, 10_000)], udenLoenUnderFerie);
    expect(kroner(buildValues([uden], { ...ferieFoer, ...ferieITaf }))).toEqual({
      tab: 470_436.96 - 11_250, indtaegt: 11_250,
    });
    // Et år med løn under ferie uden registreret ferie: alle 12 måneders løn medregnes trods 8 SH-dage.
    expect(kroner(buildValues([jobA({}, maaneder(2025, 1, 12, 35_000))], ferieFoer)).indtaegt).toBe(472_500);
  });

  it('er uændret i måneder', () => {
    const job = jobA(loenUnderFerieIMaaneder, maaneder(2025, 7, 7, 10_000));
    const values = buildValues([job], { ...ferieFoer, ...ferieITaf });
    expect(beregnNetto(values).tafBeregningsenhed).toBe(TAF_BEREGNES_SOM.MAANEDER);
    expect(kroner(values)).toEqual({ tab: 472_500 - 11_250, indtaegt: 11_250 });
  });

  it('er uændret ved angivet dagsløn, hvor spørgsmålet om løn under ferie ikke stilles', () => {
    // Ved angivet løn er satstabellens sats brugerens egen og omregnes ikke.
    const job = jobA({ feriePct: 12.5 }, maaneder(2025, 7, 7, 10_000));
    const values = medSatstabelFraFasteSatser(buildValues([job], {
      ...ferieITaf,
      beregnesUdFra: 'Angivet dagsløn',
      dagsloenenUdgoer: amount(1_000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Ingen',
      },
    }));
    expect(kroner(values)).toEqual({ tab: 228_000 - 11_250, indtaegt: 11_250 });
  });
});

describe('løn under ferie i arbejdsdage: beregningsgrundlagets linjer', () => {
  const sted = (values: Values) => beregnNetto(values).indkomstSkadestidspunkt?.arbejdssteder[0];

  it('viser lønnen, det udgåede beløb og tillæg af resten, og linjerne summer til I alt', () => {
    expect(sted(buildValues([jobA()], ferieFoer))).toMatchObject({
      loenUnderFerie: { feriedage: 25, loenFoerFradragOre: 42_000_000, fradragOre: 4_133_858 },
      breakdown: {
        loenPlusLoen2PlusIkkePensLoenOre: 37_866_142,
        fpFvShSoOre: 4_733_268,
        pensionOre: 0,
        atpOre: 0,
        samletOre: 42_599_410,
      },
    });
  });

  it('nedsætter også ATP og indtastede tillæg og siger det på linjen', () => {
    const rows = maaneder(2024, 1, 12, 35_000, {
      col5: amount(254), fpFvShSoBeloeb: amount(2_540), pensionBeloeb: amount(3_810),
    });
    const job = buildEmployment('A', rows, { ...loenUnderFerie, tillaegAngivesSom: 'beloeb' });
    // 12 x 254, 12 x 2.540 og 12 x 3.810 kr. ganget med 229/254.
    expect(sted(buildValues([job], ferieFoer))).toMatchObject({
      fpLabel: 'Feriepenge m.v. (uden feriedage)',
      pensionLabel: 'Arbejdsgivers pensionsbidrag (uden feriedage)',
      atpLabel: expect.stringMatching(/ \(uden feriedage\)$/u),
      breakdown: { atpOre: 274_800, fpFvShSoOre: 2_748_000, pensionOre: 4_122_000 },
    });
    expect(sted(buildValues([job]))).toMatchObject({
      fpLabel: 'Feriepenge m.v.', loenUnderFerie: null, breakdown: { atpOre: 304_800 },
    });
  });

  it('har ingen ferielinje uden løn under ferie, selv om dagene udgår', () => {
    const values = buildValues([jobA(udenLoenUnderFerie)], ferieFoer);
    expect(sted(values)?.loenUnderFerie).toBeNull();
    expect(beregnNetto(values).indkomstSkadestidspunkt?.arbejdsdage).toBe(229);
  });

  it('oplyser ferien i TAF-perioden i arbejdsdage, men ikke i måneder', () => {
    const linje = (patch: Partial<Employment>) => {
      const values = buildValues([jobA(patch)], ferieITaf);
      return buildTabtArbejdsfortjenesteModel(values, { tafNetto: beregnNetto(values), tafRanges: [{ ...TAF_AAR, tilstand: 'uarbejdsdygtig' }] }).ferieFravaerLinje;
    };
    expect(linje(loenUnderFerie)).toBe('I perioden blev der afholdt ferie 30-06-2025 - 01-08-2025.');
    expect(linje(loenUnderFerieIMaaneder)).toBeNull();
  });
});

describe('ferien virker i alle sager i arbejdsdage', () => {
  it.each([
    ['måneder', [jobA(loenUnderFerieIMaaneder)], {}, false],
    ['løn under ferie og SH-udbetaling', [jobA()], {}, true],
    ['ingen løn under ferie', [jobA(udenLoenUnderFerie)], {}, true],
    ['angivet dagsløn', [jobA()], { beregnesUdFra: 'Angivet dagsløn' }, true],
    ['angivet månedsløn', [jobA()], { beregnesUdFra: 'Angivet månedsløn' }, false],
  ] as const)('%s', (_navn, employments, patch, forventet) => {
    const values = buildValues([...employments], {
      ...patch, ...ferieITaf, ...ferieFoer, tafPerioder: [{ id: 'taf', ...TAF_AAR, tilstand: 'uarbejdsdygtig', loseFeriedage: 3 }],
    });
    expect(erTafLoseFeriedageRelevant(values)).toBe(forventet);
    expect(erBeregningsperiodeFerieRelevant(values)).toBe(forventet && values.beregnesUdFra === 'Beregningsperiode');
    // Årets 253 arbejdsdage minus 25 daterede og 3 løse feriedage.
    expect(buildTafArbejdsdageSet(values, [TAF_AAR]).size).toBe(225);
  });
});

describe('alle visninger følger samme indkomst', () => {
  const TO_AAR = { fra: iso('2025-01-01'), til: iso('2026-12-31') };
  // Tre løse dage falder på 2., 3. og 6. januar 2025, så også placeringen skal være fælles for årene.
  const values = medSatstabelFraFasteSatser(withSfggIngenForEmployments(buildValues(
    [jobA({}, [...maaneder(2025, 1, 12, 10_000), ...maaneder(2026, 1, 3, 10_000)])],
    {
      ...ferieFoer, ...ferieITaf,
      vedroererPeriodeTil: TO_AAR.til,
      tafPerioder: [{ id: 'taf', ...TO_AAR, tilstand: 'uarbejdsdygtig', loseFeriedage: 3 }],
    },
  )));
  const snapshot = computeEoSnapshot({
    revision: 'loen-under-ferie',
    stamdataValues: { ...stamdata, skadestype: 'Arbejdsulykke' },
    eoValues: values,
    dagsDatoISO: iso('2027-01-15'),
  });
  if (!snapshot.data) throw new Error('Opgørelsen blev ikke beregnet');
  const { engines, pdfModel } = snapshot.data;
  // 11.250 kr. om måneden i 15 måneder minus 3/22 (januar), 1/20 (juni), hele juli og 1/21 (august).
  const INDTAEGT = 154_867.69;

  it('årsfordelingen har samme fradrag som opgørelsen', () => {
    expect(pdfModel.tabtArbejdsfortjeneste.tafIndtaegter?.total).toEqual({ status: 'ok', value: INDTAEGT * 100 });
    const aar = engines.tafPerYear?.years.map((entry) =>
      entry.deductions.reduce((sum, deduction) => sum + deduction.amountOre, 0) / 100);
    // 2026: tre hele måneder uden ferie.
    expect(aar).toEqual([121_117.69, 33_750]);
  });

  it('CSV-filens dage summer til de samme beløb', () => {
    const { dagsgrundlag } = snapshot;
    const kolonne = (header: string) => {
      const column = dagsgrundlag?.columns.find((entry) => entry.header === header);
      if (!column) throw new Error(`Kolonnen ${header} mangler`);
      const tal = (value: string) => Math.round(Number(value.replaceAll('.', '').replace(',', '.')) * 100);
      return {
        sum: ([...column.values.values()].reduce((sum, value) => sum + tal(value), 0) + (column.adjustment ?? 0)) / 100,
        dage: column.values,
      };
    };
    const foer = kolonne('A – Samlet løn (beregningsperiode)');
    expect(foer.sum).toBe(425_994.1);
    // Hver dag bærer sin nedsatte andel (39.375 / 23 x 229/254), så afrundingslinjen ikke skjuler ferielønnen.
    expect(foer.dage.get(iso('2024-07-15'))).toBe('1.543,46');
    const taf = kolonne('A – Samlet løn');
    expect(taf.sum).toBe(INDTAEGT);
    // Feriedagene er hverken arbejdsdage eller bærer løn; naboerne gør begge dele.
    for (const [dag, arbejdsdag] of [
      ['2025-01-02', false], ['2025-01-06', false], ['2025-01-07', true],
      ['2025-06-27', true], ['2025-06-30', false], ['2025-07-15', false], ['2025-08-01', false], ['2025-08-04', true],
    ] as const) {
      expect([dag, dagsgrundlag?.workdays.has(iso(dag)), taf.dage.has(iso(dag))]).toEqual([dag, arbejdsdag, arbejdsdag]);
    }
  });

  it('bilaget forklarer de lønrækker, hvor feriedage udgår', () => {
    const perioder: readonly EoBilagDelvisPeriode[] = [
      { navn: 'beregningsperioden', ranges: [BEREGNINGSPERIODE] },
      { navn: 'erstatningsperioden', ranges: [TO_AAR] },
    ];
    const linjer = buildLoenindkomstDelvisePerioderLinjer({
      eoValues: values,
      ansaettelsesforholdIndex: 0,
      trykteRaekkeIds: values.loenindkomstAnsaettelsesforhold[0].indtaegtsoplysningerTableData.map((row) => row.id),
      perioder,
      skadedato: undefined,
    });
    expect(linjer.slice(1).map((linje) => linje.slice(linje.indexOf(': ') + 2))).toEqual([
      '19 af 22 arbejdsdage i erstatningsperioden, 9.715,91 af 11.250,00 kr.; løn for 3 feriedage udgår',
      '19 af 20 arbejdsdage i erstatningsperioden, 10.687,50 af 11.250,00 kr.; løn for 1 feriedag udgår',
      '0 af 23 arbejdsdage i erstatningsperioden, 0,00 af 11.250,00 kr.; løn for 23 feriedage udgår',
      '20 af 21 arbejdsdage i erstatningsperioden, 10.714,29 af 11.250,00 kr.; løn for 1 feriedag udgår',
    ]);
  });

  it('grafen viser lønniveauet uden dyk eller feriebånd', () => {
    const projection = eoSnapshotToTafKravGrafDocument(snapshot);
    if (projection.kind !== 'ok') throw new Error(projection.message);
    expect(projection.document.ferieAbsenceMarkers).toEqual([]);
    const niveau = (dag: string) => projection.document.series[0].segments
      .find((segment) => segment.fra <= iso(dag) && iso(dag) <= segment.til)?.amountOre;
    // 39.375 kr. på 23 hverdage før skaden og 11.250 kr. på 23 hverdage i ferien i juli 2025.
    expect(niveau('2024-07-15')).toBe(171_196);
    expect(niveau('2025-07-15')).toBe(48_913);
  });

  it('lønrækken vises med hele lønsedlens beløb og uden advarslen om, at lønnen medregnes', () => {
    const job = values.loenindkomstAnsaettelsesforhold[0];
    const row = job.indtaegtsoplysningerTableData.find((entry) => entry.id === '2025-7');
    if (!row) throw new Error('Rækken mangler');
    expect(calculateLoenindkomstRowDerived({ row, ansaettelsesforhold: job, context: values }).samlet).toBe(11_250);
    expect(buildStandardLoenZeroArbejdsdageIssues(values, 'A')).toEqual([]);

    // Uden løn under ferie medregnes rækken, og advarslen er sand.
    const uden = { ...values, loenindkomstAnsaettelsesforhold: [{ ...job, ...udenLoenUnderFerie }] };
    expect(buildStandardLoenZeroArbejdsdageIssues(uden, 'A').map((issue) => issue.rowId)).toEqual(['2024-7', '2025-7']);
  });
});
