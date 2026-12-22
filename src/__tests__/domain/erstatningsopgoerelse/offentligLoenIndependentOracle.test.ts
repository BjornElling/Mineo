import { getOffentligLoenForDato } from '../../../data/offentligLoenLookup';
import { toLoentrin } from '../../../data/offentligLoenTypes';
import { isoToDanish, toISODateString } from '../../../types/branded';
import {
  datoraekke,
  lavOffentligEo,
  maanedsraekke,
  naesteMaaned,
  regnOffentligEo,
  sidsteDag,
  type OffentligSag,
  type Tilstand,
} from './helpers/offentligEoSag';

type Ansaettelse = OffentligSag['af'];

beforeEach(() => {
  // Datoer efter dags dato afvises, og reglerne skal prøves til og med 2028.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2028-06-15T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const LAERER: Ansaettelse = { overenskomstId: 'laerer-overenskomsten' };
const HK: Ansaettelse = { overenskomstId: 'hk-kl-administration-it' };
const PAEDAGOG: Ansaettelse = { overenskomstId: 'paedagog-overenskomsten' };
const MEDHJAELPER: Ansaettelse = { overenskomstId: 'paedagogmedhjaelper-overenskomsten' };
const SOSU: Ansaettelse = { overenskomstId: 'sosu-overenskomsten' };
const SYGEPLEJERSKE: Ansaettelse = { overenskomstId: 'sygeplejerske-overenskomsten' };
const AKADEMIKER: Ansaettelse = { overenskomstId: 'akademiker-overenskomsten' };
const HK_TIME: Ansaettelse = { ...HK, ansaettelsesform: 'Timelønnet', fuldLoenUnderFerie: 'Nej' };
const uden = (offentligtOmraade: 'Kommune' | 'Region' | 'Stat', satser: Ansaettelse): Ansaettelse =>
  ({ harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade, retTilSjetteFerieuge: 'Ja', ...satser });

const iMaaned = (af: Ansaettelse, maaned: string, tilstand: Tilstand, loen: number, ikkePensionsgivende?: number) => {
  const naeste = naesteMaaned(maaned);
  return regnOffentligEo(lavOffentligEo({
    af: { ...af, indtaegtsoplysningerTableData: [maanedsraekke(maaned, loen, ikkePensionsgivende)] },
    beregningsperiode: [maaned, maaned],
    taf: [{ fra: `${naeste}-01`, til: sidsteDag(naeste), tilstand }],
  }));
};

const DELVIST: Tilstand = 'delvist-uarbejdsdygtig';
const SYG: Tilstand = 'uarbejdsdygtig';

describe('facit regnet uden for programmet, gennem hele opgørelsen', () => {
  it.each<[string, Ansaettelse, string, Tilstand, number, number | undefined, number]>([
    ['1. lærer, april 2024', LAERER, '2024-04', DELVIST, 40_000, undefined, 48_545.62],
    ['2. lærer, maj 2024', LAERER, '2024-05', DELVIST, 40_000, undefined, 48_544.00],
    ['3. lærer, december 2026', LAERER, '2026-12', DELVIST, 40_000, undefined, 48_648.00],
    ['4. lærer, juni 2027', LAERER, '2027-06', DELVIST, 40_000, undefined, 49_718.09],
    ['5. lærer, januar 2028', LAERER, '2028-01', DELVIST, 40_000, undefined, 49_743.93],
    ['6. lærer med ikke-pensionsgivende løn', LAERER, '2026-12', DELVIST, 40_000, 2_000, 50_701.60],
    ['7. HK, december 2026', HK, '2026-12', DELVIST, 35_000, undefined, 41_818.00],
    ['8. HK, juni 2027', HK, '2027-06', DELVIST, 35_000, undefined, 43_441.06],
    ['9. HK, januar 2028', HK, '2028-01', DELVIST, 35_000, undefined, 43_470.35],
    ['11. HK, timelønnet', HK_TIME, '2026-12', SYG, 35_000, undefined, 46_663.93],
    ['12. HK, sygemeldt', HK, '2026-12', SYG, 35_000, undefined, 47_015.50],
    ['13. HK, sygemeldt, marts 2024', HK, '2024-03', SYG, 35_000, undefined, 46_896.17],
    ['14. lærer, sygemeldt', LAERER, '2026-12', SYG, 40_000, undefined, 54_692.40],
    ['15. HK, valgt ferietillæg fremført', { ...HK, ferietillaegSatsvalg: 'ferietillaeg-standard' }, '2026-12', SYG, 35_000, undefined, 47_015.50],
    ['16. HK, sygemeldt, juni 2027', HK, '2027-06', SYG, 35_000, undefined, 47_777.56],
    ['17. lærer, fritvalg til pension', { ...LAERER, fritvalgSatsvalg: 'gaarTilPension' }, '2026-12', SYG, 40_000, undefined, 54_626.80],
    ['18. UU-vejleder, juni 2027', { ...HK, pensionSatsvalg: '30.11-uu-vejledere' }, '2027-06', DELVIST, 35_000, undefined, 43_772.64],
    ['pædagog, marts 2025', PAEDAGOG, '2025-03', DELVIST, 36_000, undefined, 42_084.00],
    ['pædagogmedhjælper, sygemeldt, december 2025', MEDHJAELPER, '2025-12', SYG, 28_000, undefined, 36_788.92],
    ['pædagogmedhjælper, sygemeldt, januar 2026', MEDHJAELPER, '2026-01', SYG, 28_000, undefined, 36_777.44],
    ['SOSU med ikke-pensionsgivende løn, april 2024', SOSU, '2024-04', DELVIST, 30_000, 3_000, 38_098.29],
    ['SOSU med ikke-pensionsgivende løn, sygemeldt, december 2026', SOSU, '2026-12', SYG, 30_000, 2_800, 43_021.79],
    ['sygeplejerske med ikke-pensionsgivende løn, sygemeldt, december 2026', SYGEPLEJERSKE, '2026-12', SYG, 35_000, 4_000, 51_088.10],
    ['akademiker, sygemeldt, december 2026', AKADEMIKER, '2026-12', SYG, 45_000, undefined, 62_338.50],
    ['akademiker, juni 2027', AKADEMIKER, '2027-06', DELVIST, 45_000, undefined, 57_821.33],
    ['regional akademiker', uden('Region', { pensionPct: 20.57, feriePct: 2.49 }), '2026-12', DELVIST, 40_000, undefined, 49_224.00],
    ['statslig akademiker', uden('Stat', { pensionPct: 18.07, feriePct: 2.02 }), '2026-12', DELVIST, 40_000, undefined, 48_036.00],
    ['uden overenskomst med samme satser som nr. 12', uden('Kommune', { pensionPct: 17, feriePct: 2.48 }), '2026-12', SYG, 35_000, undefined, 47_015.50],
  ])('%s', (_navn, af, maaned, tilstand, loen, ikkePensionsgivende, facit) => {
    const resultat = iMaaned(af, maaned, tilstand, loen, ikkePensionsgivende);
    expect(resultat.fejl).toEqual([]);
    expect(resultat.foerLoenKr).toBe(facit);
    // Siden viser den samme løn i rækken. Dér afrundes hele lønpakken og ikke hver ydelse.
    expect(Math.abs((resultat.visteRaekker[0] ?? 0) - facit)).toBeLessThan(0.02);
  });
});

// ─── Uafhængig efterregning ───────────────────────────────────────

type Trin = readonly (readonly [string, number])[];
const paa = (trin: Trin, dato: string): number => trin.filter(([fra]) => fra <= dato).at(-1)?.[1] ?? 0;
type Tavle = Readonly<{
  pension: Trin; fritvalg: Trin; ferietillaeg: Trin; storeBededagTil: string; aarligt: number;
  /** Den del af pensionen, der er løn, når den ansatte intet har valgt. */
  udbetales?: Trin;
}>;
/** Aftalernes satser, skrevet i hånden. Testen læser ikke programmets data. */
const TAVLER: Readonly<Record<string, Tavle>> = {
  laerer: {
    pension: [['2015-04-01', 17.3], ['2027-04-01', 17.45]],
    fritvalg: [['2019-04-01', 0.83], ['2022-04-01', 1.38], ['2025-04-01', 1.64]],
    ferietillaeg: [['2015-04-01', 2.15], ['2024-05-01', 2.68]],
    storeBededagTil: '2024-05-01', aarligt: 2.35,
  },
  hk: {
    pension: [['2016-04-01', 15.95], ['2022-04-01', 16.68], ['2025-04-01', 17], ['2027-04-01', 18]],
    // 1,12 % er det midlertidige løntillæg, som følger fritvalgets regneregel.
    fritvalg: [['2027-04-01', 1.12]],
    ferietillaeg: [['2015-04-01', 1.95], ['2024-05-01', 2.48]],
    storeBededagTil: '2024-05-01', aarligt: 2.35,
  },
  paedagog: {
    pension: [['2022-04-01', 14.42], ['2025-04-01', 15]], fritvalg: [],
    ferietillaeg: [['2015-04-01', 1.95], ['2024-05-01', 2.48]], storeBededagTil: '2024-05-01', aarligt: 2.35,
  },
  medhjaelper: {
    pension: [['2024-04-01', 13.72], ['2025-04-01', 14.16], ['2027-04-01', 15.41]], fritvalg: [],
    udbetales: [['2024-04-01', 0.41], ['2026-01-01', 0]],
    ferietillaeg: [['2015-04-01', 1.95], ['2024-05-01', 2.48]], storeBededagTil: '2024-05-01', aarligt: 2.35,
  },
  sosu: {
    pension: [['2022-04-01', 14.29], ['2025-04-01', 15.29], ['2027-04-01', 16]], fritvalg: [],
    udbetales: [['2022-04-01', 1.29], ['2026-01-01', 0]],
    ferietillaeg: [['2015-04-01', 1.95], ['2024-05-01', 2.48]], storeBededagTil: '2024-05-01', aarligt: 2.35,
  },
  sygeplejerske: {
    pension: [['2022-04-01', 14.27], ['2025-04-01', 15], ['2027-04-01', 16]], fritvalg: [],
    udbetales: [['2016-04-01', 0.34], ['2027-04-01', 0]],
    ferietillaeg: [['2015-04-01', 2.3], ['2024-05-01', 2.83]], storeBededagTil: '2024-05-01', aarligt: 2.35,
  },
  akademiker: {
    // 2,44 % er det midlertidige løntillæg.
    pension: [['2022-04-01', 18.78], ['2025-04-01', 21]], fritvalg: [['2027-04-01', 2.44]],
    ferietillaeg: [['2015-04-01', 1.95], ['2024-05-01', 2.48]], storeBededagTil: '2024-05-01', aarligt: 2.35,
  },
  kommune: { pension: [['2000-01-01', 12.5]], fritvalg: [['2000-01-01', 1.2]], ferietillaeg: [['2000-01-01', 2.1]], storeBededagTil: '2024-05-01', aarligt: 2.35 },
  region: { pension: [['2000-01-01', 12.5]], fritvalg: [['2000-01-01', 1.2]], ferietillaeg: [['2000-01-01', 2.1]], storeBededagTil: '2024-05-01', aarligt: 2.35 },
  stat: { pension: [['2000-01-01', 12.5]], fritvalg: [['2000-01-01', 1.2]], ferietillaeg: [['2000-01-01', 2.1]], storeBededagTil: '2024-04-01', aarligt: 2.6 },
};
const SKREVNE: Ansaettelse = { pensionPct: 12.5, fritvalgPct: 1.2, feriePct: 2.1 };
const ANSAETTELSER: Readonly<Record<string, Ansaettelse>> = {
  laerer: LAERER,
  hk: HK,
  paedagog: PAEDAGOG,
  medhjaelper: MEDHJAELPER,
  sosu: SOSU,
  sygeplejerske: SYGEPLEJERSKE,
  akademiker: AKADEMIKER,
  kommune: { overenskomstId: 'kl-overenskomst', ...SKREVNE },
  region: { overenskomstId: 'rltn-overenskomst', ...SKREVNE },
  stat: uden('Stat', SKREVNE),
};

const oere = (beloeb: number): number => Math.round((beloeb + 1e-9) * 100) / 100;

/**
 * Lønpakken før 2028, skrevet direkte efter reglerne: Ydelserne lægges side om side, og kun en tredjedel af pensionen er med.
 * `rund` afrunder hver ydelse, som en opgørelse med linjer gør.
 */
const efterregn = (tavle: Tavle, dato: string, tilstand: Tilstand, loen: number, andenLoen: number, rund = oere): number => {
  const pension = loen * paa(tavle.pension, dato) / 100;
  const fritvalg = loen * paa(tavle.fritvalg, dato) / 100;
  const ferietillaeg = paa(tavle.ferietillaeg, dato);
  const udbetales = loen * paa(tavle.udbetales ?? [], dato) / 100;
  const bredtGrundlag = loen + andenLoen + fritvalg + udbetales + (pension - udbetales) / 3;
  const i2027 = dato >= '2027-01-01';
  const linjer = [
    pension,
    fritvalg,
    ...(tilstand === DELVIST ? [(loen + andenLoen) * ferietillaeg / 100] : [
      bredtGrundlag * (i2027 ? 12.5 : 15) / 100,
      (loen + andenLoen) * (ferietillaeg - 1) / 100,
    ]),
    dato >= '2024-01-01' && dato < tavle.storeBededagTil ? (loen + andenLoen + pension + fritvalg) * 0.45 / 100 : 0,
    i2027 ? bredtGrundlag * tavle.aarligt / 100 : 0,
  ];
  return linjer.reduce((sum, linje) => sum + rund(linje), loen + andenLoen);
};

describe('uafhængig efterregning', () => {
  const MAANEDER = ['2023-12', '2024-01', '2024-03', '2024-04', '2024-05', '2025-03', '2025-04', '2026-12', '2027-01', '2027-03', '2027-04', '2027-12'];
  it.each(Object.keys(ANSAETTELSER).flatMap((navn) => [[navn, SYG], [navn, DELVIST]] as const))('%s, %s: hver måned omkring et satsskift', (navn, tilstand) => {
    const { pension: [pensionFra] } = TAVLER[navn];
    const kendte = MAANEDER.filter((maaned) => `${maaned}-01` >= (pensionFra?.[0] ?? ''));
    expect(kendte.length).toBeGreaterThanOrEqual(9);
    kendte.forEach((maaned, index) => {
      const [loen, andenLoen] = [28_750 + index * 1_111, index % 2 === 1 ? 1_430 : 0];
      const resultat = iMaaned(ANSAETTELSER[navn], maaned, tilstand, loen, andenLoen);
      expect(resultat.fejl, maaned).toEqual([]);
      const facit = efterregn(TAVLER[navn], `${maaned}-01`, tilstand, loen, andenLoen);
      expect(resultat.foerLoenKr, maaned).toBeCloseTo(facit, 6);
      expect(Math.abs((resultat.visteRaekker[0] ?? 0) - facit), maaned).toBeLessThan(0.03);
      // Parallel og kumulativ beregning må ikke kunne forveksles.
      const p = 1 + paa(TAVLER[navn].pension, `${maaned}-01`) / 100;
      expect(Math.abs(facit - (loen * p + andenLoen) * (1 + paa(TAVLER[navn].ferietillaeg, `${maaned}-01`) / 100))).toBeGreaterThan(1);
    });
  });

  it.each([
    ['1. maj 2024', '2024-04-15', '2024-05-14', '2024-05-01', 16, 30],
    ['1. januar 2027', '2026-12-20', '2027-01-08', '2027-01-01', 12, 20],
  ] as const)('deler en lønrække hen over %s ved datoen', (_navn, fra, til, skift, dageFoer, dage) => {
    const resultat = regnOffentligEo(lavOffentligEo({
      af: { ...LAERER, loenperiode: 'dag', indtaegtsoplysningerTableData: [datoraekke(fra, til, 30_000)] },
      beregningsperiode: [fra.slice(0, 7), til.slice(0, 7)],
      taf: [{ fra: `${naesteMaaned(til.slice(0, 7))}-01`, til: sidsteDag(naesteMaaned(til.slice(0, 7))), tilstand: SYG }],
    }));
    const uafrundet = (beloeb: number): number => beloeb;
    const facit = efterregn(TAVLER.laerer, fra, SYG, 30_000, 0, uafrundet) * dageFoer / dage
      + efterregn(TAVLER.laerer, skift, SYG, 30_000, 0, uafrundet) * (dage - dageFoer) / dage;
    expect(resultat.visteRaekker[0]).toBeCloseTo(facit, 2);
    // Lønnen før skaden regnes i satserne på reguleringsdatoen, her beregningsperiodens sidste dag.
    expect(resultat.foerLoenKr).toBeCloseTo(efterregn(TAVLER.laerer, skift, SYG, 30_000, 0), 6);
  });
});

// ─── Reguleringsformer med deres egen sats ────────────────────────

describe('KL-lønaftaler, KRL satstabel og statistik er den eneste reguleringssats på hele lønnen', () => {
  // SOSU i marts 2025: 33.000 + 4.287 i pension + 15 % af 33.000 + 387 + 3.900 / 3 (5.203,05) + 1,48 % af 33.000 (488,40).
  const FOER_SKADEN = 42_978.45;
  // 1. april 2025 stiger pensionen fra 14,29 til 15,29 %, og 1. januar 2026 går den hele til pension. Ingen af delene må ses.
  const MED_NYE_SATSER = 43_293.45;

  it.each<[string, Ansaettelse, readonly (readonly [string, number])[]]>([
    // 0,30 % i oktober og 0,75 % i november 2025 og 2,40 % i april 2026, hver lagt på lønnen fra trinnet før.
    ['KL-lønaftaler', { loenudviklingBeregningsgrundlag: 'KL-lønaftaler' },
      [['2025-04-01', 42_978.45], ['2025-10-01', 43_107.39], ['2025-11-01', 43_430.70], ['2026-04-01', 44_473.04]]],
    // 160,2921, 161,4627 og 165,3378 divideret med 159,8159 er 0,30, 1,03 og 3,46 %.
    ['KRL satstabel', { loenudviklingBeregningsgrundlag: 'KRL satstabel', loenudviklingKRLSatstabel: 'KTO (kommuner)' },
      [['2025-04-01', 42_978.45], ['2025-10-01', 43_107.39], ['2025-11-01', 43_421.13], ['2026-04-01', 44_465.50]]],
    // 129,3 / 125,4 er 3,11 %.
    ['Statistik', { loenudviklingBeregningsgrundlag: 'Statistik', loenudviklingStatistikModel: 'SBLON2 (Danmarks Statistik)' },
      [['2025-04-01', 42_978.45], ['2026-01-01', 44_315.08]]],
  ])('%s: satser, der ændres efter reguleringsdatoen, føres ikke med', (_navn, regulering, facit) => {
    const { fejl, foerLoenKr, netto } = regnOffentligEo(lavOffentligEo({
      af: { ...SOSU, ...regulering, indtaegtsoplysningerTableData: [maanedsraekke('2025-03', 30_000, 3_000)] },
      beregningsperiode: ['2025-03', '2025-03'],
      taf: [{ fra: '2025-04-01', til: '2026-04-30', tilstand: SYG }],
    }));
    expect(fejl).toEqual([]);
    expect(foerLoenKr).toBe(FOER_SKADEN);
    const segmenter = netto?.loenudvikling?.beregnedeSegmenter ?? [];
    expect(segmenter.map((segment) => [
      segment.fra, segment.kind === 'maaneder' ? oere(segment.amountOre / 100 / segment.maaneder) : Number.NaN,
    ])).toEqual(facit);
  });

  it('kan skelne: den samme løn i april 2025 er større med overenskomstens nye satser', () => {
    expect(iMaaned(SOSU, '2025-04', SYG, 30_000, 3_000).foerLoenKr).toBe(MED_NYE_SATSER);
  });
});

// ─── Samme løn før og efter skaden ────────────────────────────────

describe('fuld løn under sygdom giver intet tab', () => {
  const maaneder = (fra: string, antal: number): string[] => {
    const ud = [fra];
    while (ud.length < antal) ud.push(naesteMaaned(ud.at(-1) as string));
    return ud;
  };

  const trinloen = (maaned: string): number => {
    const loen = getOffentligLoenForDato('KL', isoToDanish(toISODateString(`${maaned}-01`)) as never, toLoentrin(30), 1)?.maanedsLoen;
    if (loen === undefined) throw new Error(`Løntrinnet kendes ikke i ${maaned}`);
    return loen;
  };

  // Før-lønnen er fra måneden før skiftet, og reguleringen fører den frem med løntrin og lønpakke. Tabet kan højst være
  // reguleringsprocentens afrunding til to decimaler: 0,005 % af lønnen.
  it.each((['2024-02', '2024-04', '2025-10', '2026-10'] as const).flatMap((start) =>
    ([LAERER, HK, PAEDAGOG, MEDHJAELPER, SOSU, SYGEPLEJERSKE, AKADEMIKER] as const)
      // Pædagogmedhjælpernes satser er først kendt fra april 2024. I oktober 2025 er det kun deres og SOSU's standard, der skifter.
      .filter((af) => start === '2026-10' || (start === '2024-02' ? af !== MEDHJAELPER : af === MEDHJAELPER || (start === '2025-10' && af === SOSU)))
      .flatMap((af) => ([[SYG], [DELVIST], [SYG, DELVIST]] as const)
      .map((tilstande) => [start, af.overenskomstId, tilstande.join(' og '), af, tilstande] as const))))(
    'fra %s, %s, %s', (start, _navn, _tilstand, af, tilstande) => {
      const [foerste, ...taf] = maaneder(start, 7);
      const halvvejs = Math.ceil(taf.length / tilstande.length);
      const resultat = regnOffentligEo(lavOffentligEo({
        af: {
          ...af,
          loenudviklingBeregningsgrundlag: 'Overenskomst',
          offentligLoenType: 'Månedsløn', offentligLoenTrin: 30, offentligLoenGruppe: 1,
          indtaegtsoplysningerTableData: [foerste as string, ...taf].map((maaned) => maanedsraekke(maaned, trinloen(maaned))),
        },
        beregningsperiode: [foerste as string, foerste as string],
        taf: tilstande.map((tilstand, index) => {
          const del = taf.slice(index * halvvejs, (index + 1) * halvvejs);
          return { fra: `${del[0]}-01`, til: sidsteDag(del.at(-1) as string), tilstand };
        }),
      }));
      expect(resultat.fejl).toEqual([]);
      const { loenudvikling, tafIndtaegter } = resultat.netto ?? {};
      expect(tafIndtaegter).toBeDefined();
      const forventet = loenudvikling?.loenudviklingTotal.status === 'ok' ? loenudvikling.loenudviklingTotal.value : Number.NaN;
      expect(forventet).toBeGreaterThan(6 * 3_500_000);
      expect(resultat.netto?.tabtArbejdsfortjenesteOre ?? Number.NaN).toBeLessThanOrEqual(forventet * 0.00005 + 12);
    });
});
