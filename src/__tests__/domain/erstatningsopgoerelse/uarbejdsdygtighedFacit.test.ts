import type { AmountValue } from '../../../schemas/amountExpressionSchema';
import type {
  ErstatningsopgoerelseValues,
  LoenudviklingManuelRow,
  StandardLoenTableRow,
  TafPeriodeRow,
} from '../../../schemas/formSchemas';
import { computeTafNettoBeregning } from '../../../domain/erstatningsopgoerelse/engines/tafNettoBeregning';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { TAF_BEREGNES_SOM } from '../../../domain/erstatningsopgoerelse/helpers/tafBeregningsenhed';
import { computeEoSnapshot } from '../../../domain/erstatningsopgoerelse/snapshot/eoSnapshot';
import { STAMDATA_INITIAL_VALUES } from '../../../domain/stamdata/stamdataInitialValues';
import { toISODateString } from '../../../types/branded';
import { withSfggIngenForEmployments } from '../../utils/sfggTestSupport';

/**
 * Facit er regnet uden for programmet. Et afvigende tal er derfor en fejl i beregningen, ikke i testen.
 */
type Values = ErstatningsopgoerelseValues;
type Employment = Values['loenindkomstAnsaettelsesforhold'][number];

const iso = toISODateString;
const amount = (value: number): AmountValue => ({ kind: 'number', value });
const FULD = 'uarbejdsdygtig';
const DELVIS = 'delvist-uarbejdsdygtig';
const SKADEDATO = iso('2025-01-01');
const stamdata = { ...STAMDATA_INITIAL_VALUES, skadedato: SKADEDATO, skadestype: 'Arbejdsulykke' as const };

const taf = (fra: string, til: string, tilstand: TafPeriodeRow['tilstand']): TafPeriodeRow =>
  ({ id: `${fra}-${til}`, fra: iso(fra), til: iso(til), tilstand, loseFeriedage: undefined });
const HELT_AAR = (tilstand: TafPeriodeRow['tilstand']) => [taf('2025-01-01', '2025-12-31', tilstand)];
const HALVT_AF_HVER = [taf('2025-01-01', '2025-06-30', FULD), taf('2025-07-01', '2025-12-31', DELVIS)];

const maaneder = (aar: number, fra: number, til: number, loen: number): StandardLoenTableRow[] =>
  Array.from({ length: til - fra + 1 }, (_, index) => ({
    id: `${aar}-${fra + index}`,
    col0_maaned: String(fra + index), col1_maaned: String(aar), col0_uge: '', col1_uge: '',
    col0_dag: undefined, col1_dag: undefined, col2: amount(loen), col3: undefined, col4: undefined, col5: undefined,
  }));

const dage = (fra: string, til: string, loen: number): StandardLoenTableRow => ({
  ...maaneder(2024, 1, 1, loen)[0], id: fra, col0_maaned: '', col1_maaned: '', col0_dag: iso(fra), col1_dag: iso(til),
});

/** Løn under ferie, ferietillæg 1 % og – medmindre andet er angivet – ret til 6. ferieuge. */
const job = (raekker: readonly StandardLoenTableRow[], patch: Partial<Employment> = {}): Employment => ({
  ...createDefaultLoenindkomstAnsaettelsesforhold(), arbejdsgiver: 'Privat',
  id: 'A',
  navnPaaArbejdssted: 'A',
  harOverenskomst: false,
  fuldLoenUnderFerie: 'Ja',
  retTilSjetteFerieuge: 'Ja',
  loenPaaHelligdage: 'Almindelig løn',
  feriePct: 1,
  pensionPct: 0,
  loenudviklingBeregningsgrundlag: 'Ingen',
  beregnStoreBededagstillaeg: false,
  indtaegtsoplysningerTableData: [...raekker],
  ...patch,
});

const sag = (tafPerioder: TafPeriodeRow[], employments: readonly Employment[], patch: Partial<Values> = {}): Values =>
  withSfggIngenForEmployments({
    ...createErstatningsopgoerelseInitialValues(),
    beregnesUdFra: 'Beregningsperiode',
    kravPaaTabtArbejdsfortjeneste: 'Ja',
    tafBeregningsperiodeFra: iso('2024-01-01'),
    tafBeregningsperiodeTil: iso('2024-12-31'),
    vedroererPeriodeFra: tafPerioder[0]?.fra,
    vedroererPeriodeTil: tafPerioder.at(-1)?.til,
    tafPerioder,
    loenindkomstAnsaettelsesforhold: [...employments],
    ...patch,
  });

const FOER = maaneder(2024, 1, 12, 35_000);
const maanedssag = (tafPerioder: TafPeriodeRow[], patch: Partial<Employment> = {}, faktisk: StandardLoenTableRow[] = []) =>
  sag(tafPerioder, [job([...FOER, ...faktisk], patch)]);

/** Hele snapshottet, så valideringen, projektionen og dokumentmodellen også skal godtage sagen. */
const beregn = (values: Values) => {
  const snapshot = computeEoSnapshot({ revision: 'facit', stamdataValues: stamdata, eoValues: values, dagsDatoISO: iso('2026-02-01') });
  if (!snapshot.data) throw new Error(`Opgørelsen blev ikke beregnet: ${JSON.stringify(snapshot)}`.slice(0, 600));
  const { engines, pdfModel } = snapshot.data;
  const netto = engines.tafNetto;
  if (!netto) throw new Error('Tabet blev ikke beregnet');
  return { netto, tab: netto.tabtArbejdsfortjenesteOre / 100, engines, pdfModel };
};
const segmenter = (values: Values) => beregn(values).netto.loenudvikling?.beregnedeSegmenter
  .map((segment) => [segment.fra, segment.til, segment.amountOre / 100, segment.tilstand]);

describe('facit i måneder', () => {
  it.each([
    ['1: 6. ferieuge, 12 måneder fuldt', HELT_AAR(FULD), {}, 483_000],
    ['2: uden 6. ferieuge', HELT_AAR(FULD), { retTilSjetteFerieuge: 'Nej' }, 472_500],
    ['3: 6 måneder fuldt og 6 delvist', HALVT_AF_HVER, {}, 453_600],
    ['4: 12 måneder delvist', HELT_AAR(DELVIS), {}, 424_200],
  ] as const)('%s', (_navn, perioder, patch, facit) => {
    expect(beregn(maanedssag([...perioder], patch)).tab).toBe(facit);
  });

  it('5: halv løn udbetalt ved delvis uarbejdsdygtighed giver et tab på 17.675 kr. pr. måned', () => {
    const halvLoen = maaneder(2025, 1, 12, 17_500);
    expect(beregn(maanedssag(HELT_AAR(DELVIS), {}, halvLoen)).tab).toBe(12 * 17_675);
    expect(beregn(maanedssag([taf('2025-01-01', '2025-01-31', DELVIS)], {}, halvLoen.slice(0, 1))).tab).toBe(17_675);
  });

  it('6: fuld sygeløn giver intet tab i nogen tilstand, heller ikke i den måned, hvor tilstanden skifter', () => {
    const sygeloen = maaneder(2025, 1, 12, 35_000);
    const midtIMaaneden = [taf('2025-01-01', '2025-06-14', FULD), taf('2025-06-15', '2025-12-31', DELVIS)];
    for (const perioder of [HELT_AAR(FULD), HELT_AAR(DELVIS), HALVT_AF_HVER, midtIMaaneden]) {
      expect(beregn(maanedssag([...perioder], {}, sygeloen)).tab).toBe(0);
    }
  });

  it('en sag med kun «Uarbejdsdygtig» deles aldrig, og to rækker med samme tilstand er én', () => {
    const samlet = maanedssag(HELT_AAR(FULD));
    expect(segmenter(samlet)).toEqual([['2025-01-01', '2025-12-31', 483_000, undefined]]);
    for (const tilstand of [FULD, DELVIS] as const) {
      const toRaekker = maanedssag([taf('2025-01-01', '2025-04-30', tilstand), taf('2025-05-01', '2025-12-31', tilstand)]);
      expect(segmenter(toRaekker)).toEqual(segmenter(maanedssag(HELT_AAR(tilstand))));
    }
  });

  it('skiftedatoen: dagen før følger den gamle tilstand, dagen selv den nye', () => {
    expect(segmenter(maanedssag(HALVT_AF_HVER))).toEqual([
      ['2025-01-01', '2025-06-30', 241_500, FULD],
      ['2025-07-01', '2025-12-31', 212_100, DELVIS],
    ]);
    // Den faktiske løn deles ved samme dato: juni har 15 %, juli 1 %.
    const loen = [...maaneder(2025, 6, 6, 10_000), ...maaneder(2025, 7, 7, 10_000)];
    const { netto } = beregn(maanedssag(HALVT_AF_HVER, {}, loen));
    expect(netto.tafIndtaegter?.total).toEqual({ status: 'ok', value: 1_150_000 + 1_010_000 });
  });

  it('en lønrække hen over skiftet får hver dags egen ferieydelse', () => {
    const paaTvaers = dage('2025-06-16', '2025-07-14', 21_000);
    const { netto } = beregn(sag(HALVT_AF_HVER, [
      job(FOER), job([paaTvaers], { id: 'B', navnPaaArbejdssted: 'B', loenperiode: 'dag' }),
    ]));
    // I måneder fordeles løn på kalenderdage: 15 af rækkens 29 dage ligger i juni, 14 i juli.
    expect(netto.tafIndtaegter?.total).toEqual({ status: 'ok', value: Math.round(2_100_000 * (15 * 1.15 + 14 * 1.01) / 29) });
  });

  it('årsfordelingen summer til det samme ved et skift midt i året', () => {
    const { engines, tab } = beregn(maanedssag(HALVT_AF_HVER, {}, maaneder(2025, 1, 12, 5_000)));
    expect(engines.tafPerYear?.years.map((aar) => aar.year)).toEqual([2025]);
    expect(engines.tafPerYear?.years.reduce((sum, aar) => sum + aar.yearTafOre, 0)).toBe(tab * 100);
  });
});

describe('facit for reguleringen', () => {
  const raekke = (id: string, dato: string, fritvalg: number): LoenudviklingManuelRow =>
    ({ id, dato: iso(dato), grundloen: amount(35_000), feriepenge: 1, shSoSats: 0, fritvalg, agPension: 0 });
  const regulering: Partial<Employment> = {
    // Uden 6. ferieuge er feriegodtgørelsen 12,5 %.
    retTilSjetteFerieuge: 'Nej',
    fritvalgPct: 5,
    loenudviklingBeregningsgrundlag: 'Manuelt angivet',
    loenudviklingManuelNavn: 'Egen aftale',
    loenudviklingManuelTableData: [raekke('base', '2025-01-01', 5), raekke('ny', '2025-05-01', 7)],
  };
  const procenter = (tafPerioder: TafPeriodeRow[]) => beregn(maanedssag(tafPerioder, regulering))
    .netto.loenudvikling?.beregnedeSegmenter.map((segment) => [segment.fra, segment.deltaPct]);

  it('9–10: fritvalg fra 5 til 7 % er 1,70 % med feriegodtgørelse og 1,89 % med ferietillæg', () => {
    expect(procenter(HELT_AAR(FULD))).toEqual([['2025-01-01', 0], ['2025-05-01', 1.7]]);
    expect(procenter(HELT_AAR(DELVIS))).toEqual([['2025-01-01', 0], ['2025-05-01', 1.89]]);
  });

  it('skiftet i ferieydelse er ikke selv en lønudvikling', () => {
    expect(procenter(HALVT_AF_HVER)).toEqual([['2025-01-01', 0], ['2025-05-01', 1.7], ['2025-07-01', 1.89]]);
    const uaendret = { ...regulering, loenudviklingManuelTableData: [raekke('base', '2025-01-01', 5)] };
    expect(beregn(maanedssag(HALVT_AF_HVER, uaendret)).netto.loenudvikling?.beregnedeSegmenter.map((s) => s.deltaPct))
      .toEqual([0, 0]);
  });
});

describe('facit i arbejdsdage', () => {
  // 254 arbejdsdage i 2024 à 1.400 kr.; perioden til og med 28. december 2025 har 250.
  const dagsjob = (patch: Partial<Employment> = {}) => job([dage('2024-01-01', '2024-12-31', 254 * 1_400)], {
    loenperiode: 'dag', loenPaaHelligdage: 'SH-udbetaling', retTilSjetteFerieuge: 'Nej', ...patch,
  });
  const perioder = (tilstand: TafPeriodeRow['tilstand']) => [taf('2025-01-01', '2025-12-28', tilstand)];
  const ferie = { ferieperioder: [{ id: 'f', fra: iso('2025-06-30'), til: iso('2025-08-01') }] };

  it('7: 1.400 kr. om dagen med 12,5 % i 250 arbejdsdage', () => {
    const { netto, tab } = beregn(sag(perioder(FULD), [dagsjob()]));
    expect(netto.tafBeregningsenhed).toBe(TAF_BEREGNES_SOM.ARBEJDSDAGE);
    expect(tab).toBe(393_750);
  });

  it('8: delvist uarbejdsdygtig med 25 feriedage', () => {
    expect(beregn(sag(perioder(DELVIS), [dagsjob()], ferie)).tab).toBe(354_375);
  });

  it('skift af tilstand ændrer ikke beløbet, når den registrerede ferie er den samme', () => {
    const skift = [taf('2025-01-01', '2025-05-31', FULD), taf('2025-06-01', '2025-12-28', DELVIS)];
    for (const patch of [{}, ferie]) {
      const tab = [perioder(FULD), perioder(DELVIS), skift].map((valgt) => beregn(sag(valgt, [dagsjob()], patch)).tab);
      expect(new Set(tab).size).toBe(1);
    }
  });
});

describe('sager, hvor tilstanden ikke ændrer satsen', () => {
  it('tillæg i beløb regnes ens i begge tilstande', () => {
    const raekker = FOER.map((row) => ({ ...row, fpFvShSoBeloeb: amount(4_375), pensionBeloeb: amount(0) }));
    const tab = [HELT_AAR(FULD), HELT_AAR(DELVIS), HALVT_AF_HVER].map((perioder) =>
      beregn(sag([...perioder], [job(raekker, { tillaegAngivesSom: 'beloeb', feriePct: undefined })])).tab);
    expect(tab).toEqual([472_500, 472_500, 472_500]);
  });

  it('angivet månedsløn: det ekstra beløb gælder kun de delvise dage, og et tomt felt giver den almindelige månedsløn', () => {
    const angivet = (perioder: TafPeriodeRow[], delvisLoen?: number) => computeTafNettoBeregning(sag(perioder, [], {
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: amount(40_000),
      maanedsloenenVedDelvisUarbejdsdygtighedUdgoer: delvisLoen === undefined ? undefined : amount(delvisLoen),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling, loenudviklingBeregningsgrundlag: 'Ingen',
      },
    }), stamdata, { tafRanges: perioder.map(({ fra, til }) => ({ fra: fra!, til: til! })) }).tabtArbejdsfortjenesteOre / 100;

    expect(angivet(HELT_AAR(FULD), 35_000)).toBe(480_000);
    expect(angivet(HELT_AAR(DELVIS), 35_000)).toBe(420_000);
    expect(angivet(HALVT_AF_HVER, 35_000)).toBe(450_000);
    expect(angivet(HALVT_AF_HVER)).toBe(480_000);
  });
});

describe('dokumentmodellen bærer begge lønpakker', () => {
  it('ved et skift findes den delvise løn ved siden af den fulde', () => {
    const { netto } = beregn(maanedssag(HALVT_AF_HVER));
    const model = netto.indkomstSkadestidspunkt;
    expect(model?.samletBeregningsgrundlagOre).toBe(48_300_000);
    expect(model?.vedDelvisUarbejdsdygtighed?.samletBeregningsgrundlagOre).toBe(42_420_000);
  });

  it('med én tilstand bærer modellen selv tilstandens løn', () => {
    const delvis = beregn(maanedssag(HELT_AAR(DELVIS))).netto.indkomstSkadestidspunkt;
    expect([delvis?.samletBeregningsgrundlagOre, delvis?.vedDelvisUarbejdsdygtighed]).toEqual([42_420_000, undefined]);
    const fuld = beregn(maanedssag(HELT_AAR(FULD))).netto.indkomstSkadestidspunkt;
    expect([fuld?.samletBeregningsgrundlagOre, fuld?.vedDelvisUarbejdsdygtighed]).toEqual([48_300_000, undefined]);
  });
});
