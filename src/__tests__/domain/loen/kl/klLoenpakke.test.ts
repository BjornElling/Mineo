import { OFFENTLIGE_LOENREGLER } from '../../../../data/offentligeLoenreglerRegister';
import type { Kilde, Regelsaet } from '../../../../data/offentligeLoenregler';
import { beregnKlLoenpakke, beregnOffentligeTillaeg, type OffentligeLoendele } from '../../../../domain/loen/kl/klLoenpakke';
import {
  ANDEN_SATS,
  gaeldendeYdelserSchema,
  hentSkaeringsdatoer,
  resolveOffentligeYdelser,
  type GaeldendeYdelse,
  type Ydelsesforhold,
} from '../../../../domain/loen/kl/klRegelsaetOpslag';
import { beregnLoenpakke } from '../../../../domain/loen/loenpakkeregler';
import { calculateStandardLoenDerivedFromAmounts } from '../../../../domain/aarsloen/standardLoenRowCalculations';
import { getDayAfterIso } from '../../../../utils/isoDateHelpers';
import { toISODateString as iso } from '../../../../types/branded';

const LAERER = OFFENTLIGE_LOENREGLER.overenskomster['laerer-overenskomsten'];
const HK = OFFENTLIGE_LOENREGLER.overenskomster['hk-kl-administration-it'];
const KL = OFFENTLIGE_LOENREGLER.overenskomster['kl-overenskomst'];
const RLTN = OFFENTLIGE_LOENREGLER.overenskomster['rltn-overenskomst'];
const { Kommune, Region, Stat } = OFFENTLIGE_LOENREGLER.udenOverenskomst;

const RASK: Ydelsesforhold = { ferieform: 'loenUnderFerie', loenpakke: 'ferietillaeg', retTilSjetteFerieuge: 'Ja' };
const SYG: Ydelsesforhold = { ...RASK, loenpakke: 'feriegodtgoerelse' };
const TIMELOENNET: Ydelsesforhold = { ferieform: 'timeloennet', loenpakke: 'feriegodtgoerelse' };
const PARAGRAF_24: Ydelsesforhold = { ferieform: 'feriegodtgoerelseEfterValg', loenpakke: 'feriegodtgoerelse' };

const ydelserFor = (regelsaet: Regelsaet, dato: string, forhold: Ydelsesforhold): readonly GaeldendeYdelse[] => {
  const opslag = resolveOffentligeYdelser(regelsaet, iso(dato), forhold);
  if (opslag.status !== 'ok') throw new Error(JSON.stringify(opslag.mangler));
  return opslag.ydelser;
};
const pakke = (regelsaet: Regelsaet, dato: string, forhold: Ydelsesforhold, loen: number | OffentligeLoendele) =>
  beregnKlLoenpakke(
    typeof loen === 'number' ? { pensionsgivende: loen, ikkePensionsgivende: 0 } : loen,
    ydelserFor(regelsaet, dato, forhold),
  );
const mangler = (regelsaet: Regelsaet, dato: string, forhold: Ydelsesforhold) => {
  const opslag = resolveOffentligeYdelser(regelsaet, iso(dato), forhold);
  return opslag.status === 'mangler' ? opslag.mangler : [];
};
const satser = (regelsaet: Regelsaet, dato: string, forhold: Ydelsesforhold): Record<string, number> =>
  Object.fromEntries(ydelserFor(regelsaet, dato, forhold).map(({ art, pct }) => [art, pct]));

/** Pakken, hvis ydelserne blev beregnet oven på hinanden som i den private formel. */
const kumulativ = (loen: number, tillaegPct: number, pensionPct: number): number =>
  Math.round(loen * (1 + tillaegPct / 100) * (1 + pensionPct / 100) * 100) / 100;

describe('facit regnet uden for programmet', () => {
  const uu: Ydelsesforhold = { ...RASK, pension: { valgt: '30.11-uu-vejledere' } };
  const pensionMarts2024 = { pension: { valgt: ANDEN_SATS, egenSats: 16.68 } };

  it.each<[number, string, Regelsaet, string, Ydelsesforhold, number | OffentligeLoendele, number]>([
    [1, 'lærer, april 2024', LAERER, '2024-04-15', RASK, 40_000, 48_545.62],
    [2, 'lærer, maj 2024', LAERER, '2024-05-15', RASK, 40_000, 48_544],
    [3, 'lærer, december 2026', LAERER, '2026-12-01', RASK, 40_000, 48_648],
    [4, 'lærer, juni 2027', LAERER, '2027-06-01', RASK, 40_000, 49_718.09],
    [5, 'lærer, januar 2028', LAERER, '2028-01-01', RASK, 40_000, 49_743.93],
    [6, 'lærer med ikke-pensionsgivende løn', LAERER, '2026-12-01', RASK, { pensionsgivende: 40_000, ikkePensionsgivende: 2_000 }, 50_701.6],
    [7, 'HK, december 2026', HK, '2026-12-01', RASK, 35_000, 41_818],
    [8, 'HK, juni 2027', HK, '2027-06-01', RASK, 35_000, 43_441.06],
    [9, 'HK, januar 2028', HK, '2028-01-01', RASK, 35_000, 43_470.35],
    [11, 'HK timelønnet, december 2026', HK, '2026-12-01', TIMELOENNET, 35_000, 46_663.93],
    [12, 'HK sygemeldt, december 2026', HK, '2026-12-01', SYG, 35_000, 47_015.5],
    // Overenskomstens 16,68 % er først belagt fra 1. april 2024, så satsen skrives selv i marts.
    [13, 'HK sygemeldt, marts 2024', HK, '2024-03-15', { ...SYG, ...pensionMarts2024 }, 35_000, 46_896.17],
    [14, 'lærer sygemeldt, december 2026', LAERER, '2026-12-01', SYG, 40_000, 54_692.4],
    [15, 'HK, gruppen valgt til 1,95 % i marts 2024 og fremført', HK, '2026-12-01', { ...SYG, ferieydelse: { valgt: 'ferietillaeg-standard' } }, 35_000, 47_015.5],
    [16, 'HK sygemeldt, juni 2027', HK, '2027-06-01', SYG, 35_000, 47_777.56],
    [17, 'lærer sygemeldt, fritvalg går til pension', LAERER, '2026-12-01', { ...SYG, fritvalgsvalg: 'gaarTilPension' }, 40_000, 54_626.8],
    [18, 'UU-vejleder, valgt til 17,00 % og fremført til juni 2027', HK, '2027-06-01', uu, 35_000, 43_772.64],
  ])('nr. %i: %s', (_nr, _navn, regelsaet, dato, forhold, loen, facit) => {
    expect(pakke(regelsaet, dato, forhold, loen).ialt).toBe(facit);
  });

  it('nr. 10: timelønnedes feriegodtgørelse for de første fem ferieuger alene er 12,95 %', () => {
    const udenSjetteFerieuge = ydelserFor(HK, '2026-12-01', TIMELOENNET).map((ydelse): GaeldendeYdelse => {
      if (ydelse.art !== 'feriegodtgoerelse') return ydelse;
      const [grundsats, forhoejelse, sjette] = ydelse.dele;
      expect(sjette).toMatchObject({ betegnelse: '6. ferieuge', pct: 2.5 });
      return { ...ydelse, pct: 12.95, dele: [grundsats, forhoejelse] };
    });
    expect(beregnKlLoenpakke({ pensionsgivende: 35_000, ikkePensionsgivende: 0 }, udenSjetteFerieuge).ialt).toBe(45_739.34);
  });

  it('kan skelne beregning side om side fra kumulativ beregning', () => {
    expect(kumulativ(40_000, 1.64 + 2.68, 17.3)).toBe(48_946.94);
    expect(pakke(LAERER, '2026-12-01', RASK, 40_000).ialt).not.toBe(48_946.94);
  });
});

describe('områderne', () => {
  const regionalAkademiker = { ...RASK, pension: { egenSats: 20.57 }, ferieydelse: { valgt: 'rltn-ferietillaeg-standard' } };
  const statsligAkademiker = { ...RASK, pension: { egenSats: 18.07 } };

  it('beregner regionale og statslige akademikere efter områdets egen sats', () => {
    expect(pakke(Region, '2026-12-01', regionalAkademiker, 40_000).ialt).toBe(49_224);
    expect(pakke(Stat, '2026-12-01', statsligAkademiker, 40_000).ialt).toBe(48_036);
  });

  it('giver samme beløb med RLTN-overenskomsten som med «Region» uden overenskomst, og tilsvarende for KL', () => {
    expect(pakke(RLTN, '2026-12-01', regionalAkademiker, 40_000)).toEqual(pakke(Region, '2026-12-01', regionalAkademiker, 40_000));
    const hkSatser = { ...SYG, pension: { egenSats: 17 }, ferieydelse: { valgt: 'ferietillaeg-standard' } };
    expect(pakke(Kommune, '2026-12-01', hkSatser, 35_000).ialt).toBe(47_015.5);
    expect(pakke(KL, '2026-12-01', hkSatser, 35_000)).toEqual(pakke(Kommune, '2026-12-01', hkSatser, 35_000));
  });

  it('regner en sygemeldt statsansat med 16,02 %', () => {
    const forhold = { ...statsligAkademiker, loenpakke: 'feriegodtgoerelse' as const };
    expect(satser(Stat, '2026-12-01', forhold)).toEqual({ pension: 18.07, feriegodtgoerelse: 15, saerligFeriegodtgoerelse: 1.02 });
    expect(satser(Stat, '2026-12-01', { ...forhold, retTilSjetteFerieuge: 'Nej' })).toMatchObject({ feriegodtgoerelse: 12.5 });
  });

  it('holder løn under ferie ude af statens fritvalgsbidrag, men ikke af kommunernes', () => {
    const loendele = { pensionsgivende: 40_000, ikkePensionsgivende: 0, loenUnderFerie: 10_000 };
    const kilde: Kilde = { dokument: 'Test', sted: 'Test', link: 'https://example.test', status: 'forlig' };
    const medSupplement = (regelsaet: Regelsaet): Regelsaet => ({
      ...regelsaet,
      supplement: [{ ferieformer: ['loenUnderFerie'], serie: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 0.81, kilde }] } }],
    });
    const grundlag = (regelsaet: Regelsaet, art: string) =>
      pakke(medSupplement(regelsaet), '2028-01-01', statsligAkademiker, loendele).linjer.find((linje) => linje.art === art)?.grundlagsbeloeb;
    expect(pakke(medSupplement(Stat), '2028-01-01', statsligAkademiker, 40_000).ialt).toBe(49_649.57);
    for (const art of ['fritvalgsbidrag', 'aarligtFritvalgsbidrag']) {
      expect(grundlag(Kommune, art)! - grundlag(Stat, art)!).toBeCloseTo(10_000, 6);
    }
  });

  it('giver statsligt timelønnede hverken forhøjelse eller 6. ferieuge uden ret til den', () => {
    const forhold = { ...TIMELOENNET, pension: { egenSats: 15 } };
    expect(satser(Stat, '2026-12-01', forhold)).toMatchObject({ feriegodtgoerelse: 12.5 });
    expect(satser(Stat, '2026-12-01', { ...forhold, retTilSjetteFerieuge: 'Ja' })).toMatchObject({ feriegodtgoerelse: 15 });
    expect(satser(Stat, '2027-01-01', forhold)).toEqual({ pension: 15, feriegodtgoerelse: 12.5 });
    expect(satser(Region, '2026-12-01', { ...forhold, ferieydelse: { valgt: 'rltn-timeloen-forhoejelse' } }))
      .toMatchObject({ feriegodtgoerelse: 15.45 });
  });
});

describe('skæringsdatoer: dagen før og dagen efter', () => {
  const kommune = { ...RASK, pension: { egenSats: 17 }, ferieydelse: { valgt: 'ferietillaeg-standard' } };
  const region = { ...RASK, pension: { egenSats: 17 }, ferieydelse: { valgt: 'rltn-ferietillaeg-standard' } };
  const stat = { ...RASK, pension: { egenSats: 17 } };
  const region24 = { ...PARAGRAF_24, pension: { egenSats: 17 }, ferieydelse: { valgt: 'rltn-paragraf-24-forhoejelse' } };

  it.each<[string, Regelsaet, Ydelsesforhold, string, string, string, number | undefined, number | undefined]>([
    ['Store Bededag begynder i kommunerne', Kommune, kommune, 'storeBededag', '2023-12-31', '2024-01-01', undefined, 0.45],
    ['Store Bededag ophører i kommunerne', Kommune, kommune, 'storeBededag', '2024-04-30', '2024-05-01', 0.45, undefined],
    ['Store Bededag ophører i regionerne', Region, region, 'storeBededag', '2024-04-30', '2024-05-01', 0.45, undefined],
    ['Store Bededag ophører i staten', Stat, stat, 'storeBededag', '2024-03-31', '2024-04-01', 0.45, undefined],
    ['ferietillægget stiger i kommunerne', Kommune, kommune, 'saerligFeriegodtgoerelse', '2024-04-30', '2024-05-01', 1.95, 2.48],
    ['ferietillægget stiger i regionerne', Region, region, 'saerligFeriegodtgoerelse', '2024-04-30', '2024-05-01', 1.95, 2.49],
    ['ferietillægget stiger i staten', Stat, stat, 'saerligFeriegodtgoerelse', '2024-03-31', '2024-04-01', 1.5, 2.02],
    ['forhøjelsen efter § 24 stiger i kommunerne', HK, PARAGRAF_24, 'feriegodtgoerelse', '2024-04-30', '2024-05-01', 12.45, 12.98],
    ['forhøjelsen efter § 24 stiger i regionerne', Region, region24, 'feriegodtgoerelse', '2024-04-30', '2024-05-01', 12.45, 12.99],
    ['timelønnedes forhøjelse stiger ikke', HK, TIMELOENNET, 'feriegodtgoerelse', '2024-04-30', '2024-05-01', 15.45, 15.45],
    ['lærernes fritvalgstillæg stiger', LAERER, RASK, 'fritvalgstillaeg', '2025-03-31', '2025-04-01', 1.38, 1.64],
    ['HK-pensionen stiger i 2025', HK, RASK, 'pension', '2025-03-31', '2025-04-01', 16.68, 17],
    ['6. ferieuge falder ud af sygemeldtes grundsats', HK, SYG, 'feriegodtgoerelse', '2026-12-31', '2027-01-01', 15, 12.5],
    ['det årlige bidrag begynder', HK, SYG, 'aarligtFritvalgsbidrag', '2026-12-31', '2027-01-01', undefined, 2.35],
    ['timelønnedes 6. ferieuge falder ud', HK, TIMELOENNET, 'feriegodtgoerelse', '2026-12-31', '2027-01-01', 15.45, 12.95],
    ['det årlige bidrag begynder for timelønnede', HK, TIMELOENNET, 'aarligtFritvalgsbidrag', '2026-12-31', '2027-01-01', undefined, 2.35],
    ['det årlige bidrag begynder i staten', Stat, stat, 'aarligtFritvalgsbidrag', '2026-12-31', '2027-01-01', undefined, 2.6],
    ['lærernes pension stiger i 2027', LAERER, RASK, 'pension', '2027-03-31', '2027-04-01', 17.3, 17.45],
    ['HK-pensionen stiger i 2027', HK, RASK, 'pension', '2027-03-31', '2027-04-01', 17, 18],
    ['det midlertidige løntillæg begynder', HK, RASK, 'midlertidigtLoentillaeg', '2027-03-31', '2027-04-01', undefined, 1.12],
    ['det midlertidige løntillæg ophører', HK, RASK, 'midlertidigtLoentillaeg', '2027-12-31', '2028-01-01', 1.12, undefined],
    ['lærernes fritvalgstillæg ophører', LAERER, RASK, 'fritvalgstillaeg', '2027-12-31', '2028-01-01', 1.64, undefined],
    ['ferietillægget ophører', HK, RASK, 'saerligFeriegodtgoerelse', '2027-12-31', '2028-01-01', 2.48, undefined],
    ['det månedlige bidrag begynder', LAERER, RASK, 'fritvalgsbidrag', '2027-12-31', '2028-01-01', undefined, 4.18],
  ])('%s', (_navn, regelsaet, forhold, art, foer, efter, satsFoer, satsEfter) => {
    expect(satser(regelsaet, foer, forhold)[art]).toBe(satsFoer);
    expect(satser(regelsaet, efter, forhold)[art]).toBe(satsEfter);
    if (satsFoer !== satsEfter) expect(hentSkaeringsdatoer(regelsaet)).toContain(efter);
  });

  it.each([
    ['lærere', LAERER], ['HK', HK], ['KL', KL], ['RLTN', RLTN], ['staten', Stat],
  ] as const)('har alle skæringsdatoer med: satserne ændrer sig aldrig på en anden dag (%s)', (_navn, regelsaet) => {
    const datoer = new Set<string>(hentSkaeringsdatoer(regelsaet));
    const ferieformer: Ydelsesforhold[] = [
      { ...RASK, pension: { egenSats: 17 }, ferieydelse: { egenSats: 2 } }, SYG, TIMELOENNET, PARAGRAF_24,
    ];
    const uventede: string[] = [];
    let skift = 0;
    for (const forhold of ferieformer) {
      let forrige: string | undefined;
      for (let dag = iso('2019-12-01'); dag <= '2028-12-31'; dag = getDayAfterIso(dag)) {
        const opslag = JSON.stringify(resolveOffentligeYdelser(regelsaet, dag, forhold));
        if (forrige !== undefined && opslag !== forrige) {
          skift += 1;
          if (!datoer.has(dag)) uventede.push(dag);
        }
        forrige = opslag;
      }
    }
    expect(uventede).toEqual([]);
    expect(skift).toBeGreaterThan(3);
  });

  it('henter dagene i hver af overenskomstens egne satser, også når ingen anden sats skifter samme dag', () => {
    const kilde: Kilde = { dokument: 'Test', sted: 'Test', link: 'https://example.test', status: 'faerdigTekst' };
    const ferieformer = ['loenUnderFerie'] as const;
    const trin = (fraOgMed: string) => [{ fraOgMed: iso(fraOgMed), pct: 1, kilde }] as const;
    const datoer = hentSkaeringsdatoer({
      ...HK,
      midlertidigtLoentillaeg: [{ ferieformer, serie: { trin: trin('2027-05-04'), ophoer: { sidsteDag: iso('2027-06-14'), kilde } } }],
      supplement: [{ ferieformer, serie: { trin: trin('2028-02-07') } }],
    });
    expect(datoer).toEqual(expect.arrayContaining(['2027-05-04', '2027-06-15', '2028-02-07']));
    expect(datoer).toEqual([...new Set(datoer)].sort());
  });
});

describe('invarianter', () => {
  const datoer = ['2024-04-15', '2024-05-01', '2025-04-01', '2026-12-31', '2027-06-01', '2028-01-01'];

  it('lader valget mellem løn og pension være uden betydning for totalen ved løn under ferie, til ferieydelserne beregnes af pensionen', () => {
    for (const regelsaet of [LAERER, HK]) {
      for (const dato of datoer.filter((kandidat) => kandidat < '2027')) {
        const loen = pakke(regelsaet, dato, { ...RASK, fritvalgsvalg: 'udbetalesSomLoen' }, 38_123.45);
        const tilPension = pakke(regelsaet, dato, { ...RASK, fritvalgsvalg: 'gaarTilPension' }, 38_123.45);
        // De to linjer afrundes hver for sig, når fritvalget står på sin egen linje.
        expect(Math.abs(loen.ialt - tilPension.ialt)).toBeLessThan(0.011);
        const bidrag = (valg: typeof loen) => valg.linjer
          .filter(({ art }) => art === 'pension' || art === 'fritvalgstillaeg')
          .reduce((sum, { pct }) => sum + pct, 0);
        expect(bidrag(loen)).toBeCloseTo(bidrag(tilPension), 10);
      }
    }
  });

  it('lægger aldrig pension over tærsklen oven i pensionen, men lader den udbetalte del indgå i feriegodtgørelsen', () => {
    const tilPension = pakke(HK, '2026-12-01', SYG, 35_000);
    const somLoen = pakke(HK, '2026-12-01', { ...SYG, fritvalgsvalg: 'udbetalesSomLoen' }, 35_000);
    expect(somLoen.linjer.map(({ art }) => art)).toEqual(tilPension.linjer.map(({ art }) => art));
    expect(somLoen.linjer[0]).toEqual(tilPension.linjer[0]);
    // 700 kr. udbetales: grundlaget vokser med 2/3 heraf, og 15 % af 466,67 er 70,00.
    expect(somLoen.ialt - tilPension.ialt).toBeCloseTo(70, 6);
  });

  it('beregner hver linje som grundlag gange sats og totalen som summen af de viste beløb', () => {
    const loendele = { pensionsgivende: 33_333.33, ikkePensionsgivende: 1_111.11, loenUnderFerie: 500 };
    for (const regelsaet of [LAERER, HK]) {
      for (const dato of datoer) {
        const resultat = pakke(regelsaet, dato, RASK, loendele);
        for (const linje of resultat.linjer) {
          expect(linje.beloeb).toBeCloseTo((linje.grundlagsbeloeb * linje.pct) / 100, 1);
          expect(Math.round(linje.beloeb * 100) / 100).toBe(linje.beloeb);
          expect(linje.dele.reduce((sum, { pct }) => sum + pct, 0)).toBeCloseTo(linje.pct, 10);
        }
        expect(resultat.ialt).toBeCloseTo(resultat.loen + resultat.linjer.reduce((sum, { beloeb }) => sum + beloeb, 0), 6);
      }
    }
  });

  it('er uafhængig af ydelsernes rækkefølge og har altid pension og fritvalg først', () => {
    const ydelser = ydelserFor(LAERER, '2024-04-15', SYG);
    const loendele = { pensionsgivende: 40_000, ikkePensionsgivende: 0 };
    const forfra = beregnKlLoenpakke(loendele, ydelser);
    const bagfra = beregnKlLoenpakke(loendele, [...ydelser].reverse());
    expect(bagfra.ialt).toBe(forfra.ialt);
    expect(forfra.linjer.map(({ art }) => art))
      .toEqual(['pension', 'fritvalgstillaeg', 'feriegodtgoerelse', 'saerligFeriegodtgoerelse', 'storeBededag']);
    expect(bagfra.linjer.slice(0, 2).map(({ art }) => art).sort()).toEqual(['fritvalgstillaeg', 'pension']);
  });

  it('trækker løn under ferie fra feriegodtgørelsens grundlag, men ikke fra ferietillæggets', () => {
    const loendele = { pensionsgivende: 40_000, ikkePensionsgivende: 0, loenUnderFerie: 4_000 };
    const [, , feriegodtgoerelse, forhoejelse] = pakke(LAERER, '2026-12-01', SYG, loendele).linjer;
    expect(feriegodtgoerelse.grundlagsbeloeb).toBeCloseTo(40_000 + 656 + 6_920 / 3 - 4_000, 6);
    expect(forhoejelse.grundlagsbeloeb).toBe(40_000);
  });

  it('beskriver grundlaget, som det er beregnet', () => {
    const tekster = (forhold: Ydelsesforhold, dato: string) =>
      Object.fromEntries(pakke(LAERER, dato, forhold, 40_000).linjer.map(({ art, grundlagstekst }) => [art, grundlagstekst]));
    expect(tekster(SYG, '2024-04-15')).toEqual({
      pension: 'Pensionsgivende løn',
      fritvalgstillaeg: 'Pensionsgivende løn',
      feriegodtgoerelse: 'Al løn, udbetalt fritvalg og en tredjedel af pensionen',
      saerligFeriegodtgoerelse: 'Al løn',
      storeBededag: 'Al løn, udbetalt fritvalg og hele pensionen',
    });
    expect(tekster(RASK, '2028-01-01')).toMatchObject({ fritvalgsbidrag: 'Al løn og en tredjedel af pensionen' });
  });
});

describe('manglende satser er en tilstand, aldrig 0', () => {
  it.each<[string, Regelsaet, string, Ydelsesforhold, string, string]>([
    ['pension før overenskomstens satser', HK, '2004-12-31', RASK, 'pension', 'foerSatserne'],
    ['en gruppe, der begynder senere', HK, '2025-03-31', { ...RASK, pension: { valgt: '30.11-uu-vejledere' } }, 'pension', 'foerSatserne'],
    ['en gruppe, programmet ikke kender', HK, '2026-12-01', { ...RASK, pension: { valgt: '30.11-ukendt' } }, 'pension', 'ukendtGruppe'],
    ['et ferietillæg, området ikke har', LAERER, '2026-12-01', { ...RASK, ferieydelse: { valgt: 'rltn-ferietillaeg-standard' } }, 'ferieydelse', 'ukendtGruppe'],
    ['ferietillæg før 2009', LAERER, '2008-12-31', { ...RASK, pension: { valgt: ANDEN_SATS, egenSats: 17 } }, 'ferieydelse', 'foerSatserne'],
    ['tom pension', Kommune, '2026-12-01', { ...RASK, ferieydelse: { valgt: 'ferietillaeg-standard' } }, 'pension', 'ikkeValgt'],
    ['«Anden sats» uden et tal', HK, '2026-12-01', { ...RASK, pension: { valgt: ANDEN_SATS } }, 'pension', 'ikkeValgt'],
    ['ferietillæg uden forvalg i kommunen', KL, '2026-12-01', { ...RASK, pension: { egenSats: 17 } }, 'ferieydelse', 'ikkeValgt'],
    ['ferietillæg uden forvalg i regionen', RLTN, '2026-12-01', { ...RASK, pension: { egenSats: 17 } }, 'ferieydelse', 'ikkeValgt'],
    ['supplementet ved § 24-valg fra 2028', LAERER, '2028-01-01', PARAGRAF_24, 'regler', 'uafklaret'],
    ['supplementet uden en bestemt overenskomst', Kommune, '2028-01-01', { ...RASK, pension: { egenSats: 17 } }, 'regler', 'uafklaret'],
    ['sygemeldte fra 2028', HK, '2028-01-01', SYG, 'regler', 'uafklaret'],
  ])('%s', (_navn, regelsaet, dato, forhold, felt, aarsag) => {
    expect(mangler(regelsaet, dato, forhold)).toContainEqual(expect.objectContaining({ felt, aarsag }));
  });

  it('siger, hvornår satsen begynder', () => {
    const forhold = { ...RASK, pension: { valgt: '30.11-trin-43-49' } };
    expect(mangler(HK, '2024-03-31', forhold)).toEqual([expect.objectContaining({ foersteDag: '2024-04-01' })]);
  });
});

describe('satsvalg', () => {
  it('fører to grupper med samme sats på valgdatoen frem hver for sig', () => {
    const valgt = (id: string): Ydelsesforhold => ({ ...RASK, pension: { valgt: id } });
    expect(satser(HK, '2026-12-01', valgt('30.11-uu-vejledere')).pension).toBe(satser(HK, '2026-12-01', valgt('30.11-trin-14-42')).pension);
    expect(satser(HK, '2027-04-01', valgt('30.11-uu-vejledere')).pension).toBe(18.94);
    expect(satser(HK, '2027-04-01', valgt('30.11-trin-14-42')).pension).toBe(18);
  });

  it('læser en gemt procent uden et valg som brugerens egen sats, uændret i alle perioder til ferietillægget ophører', () => {
    const forhold = { ...RASK, ferieydelse: { egenSats: 2.95 } };
    for (const dato of ['2024-04-01', '2024-05-01', '2027-12-31']) {
      expect(satser(HK, dato, forhold).saerligFeriegodtgoerelse).toBe(2.95);
    }
    expect(satser(HK, '2028-01-01', forhold)).not.toHaveProperty('saerligFeriegodtgoerelse');
  });

  it('lægger ikke 6. ferieuge eller dens afløser oven i en timelønnets egen, samlede sats', () => {
    const forhold = { ...TIMELOENNET, ferieydelse: { valgt: ANDEN_SATS, egenSats: 15.45 } };
    expect(satser(HK, '2026-12-01', forhold)).toEqual({ pension: 17, feriegodtgoerelse: 15.45 });
    expect(satser(HK, '2027-01-01', forhold)).toEqual({ pension: 17, feriegodtgoerelse: 15.45 });
  });

  it('bruger overenskomstens forvalg, når valget hører til en anden ansættelsesform', () => {
    const forhold = { ...TIMELOENNET, ferieydelse: { valgt: 'ferietillaeg-standard', egenSats: 2.48 } };
    expect(satser(HK, '2026-12-01', forhold).feriegodtgoerelse).toBe(15.45);
  });

  it('bruger den indtastede pension og det indtastede fritvalg i de generelle regelsæt', () => {
    const forhold = { ...RASK, pension: { egenSats: 15 }, fritvalgPct: 2, ferieydelse: { valgt: 'ferietillaeg-standard' } };
    expect(satser(Kommune, '2026-12-01', forhold)).toEqual({ pension: 15, fritvalgstillaeg: 2, saerligFeriegodtgoerelse: 2.48 });
  });
});

describe('der er kun to slags indtastet løn, og kun den pensionsgivende giver pension', () => {
  const alle = [...Object.values(OFFENTLIGE_LOENREGLER.overenskomster), ...Object.values(OFFENTLIGE_LOENREGLER.udenOverenskomst)];
  const grupperI = ({ pension }: Regelsaet): readonly (string | undefined)[] =>
    pension.slags === 'satsgrupper' ? pension.grupper.map(({ id }) => id) : [undefined];
  /** Uden en gruppe har regelsættet brugerens egen sats. */
  const pensionsvalg = (id: string | undefined): NonNullable<Ydelsesforhold['pension']> => (id === undefined ? { egenSats: 17 } : { valgt: id });

  it.each(alle.map((regelsaet) => [regelsaet.navn, regelsaet] as const))('%s', (_navn, regelsaet) => {
    let antal = 0;
    for (const id of grupperI(regelsaet)) {
      for (const grundforhold of [RASK, SYG, TIMELOENNET, PARAGRAF_24]) {
        for (const fritvalgsvalg of [undefined, 'udbetalesSomLoen', 'gaarTilPension'] as const) {
          const forhold = { ...grundforhold, pension: pensionsvalg(id), ...(fritvalgsvalg && { fritvalgsvalg }) };
          for (const dato of hentSkaeringsdatoer(regelsaet)) {
            const opslag = resolveOffentligeYdelser(regelsaet, dato, forhold);
            const ydelser = opslag.status === 'ok' ? opslag.ydelser : opslag.kendteYdelser;
            const { pension } = beregnOffentligeTillaeg({ pensionsgivende: 30_000, ikkePensionsgivende: 0 }, ydelser);
            expect(beregnOffentligeTillaeg({ pensionsgivende: 30_000, ikkePensionsgivende: 5_000 }, ydelser).pension).toBe(pension);
            // Hver ydelse har ét grundlag: den pensionsgivende løn eller al løn, aldrig den ikke-pensionsgivende alene.
            for (const { art, grundlag } of ydelser) {
              expect([art, grundlag[0], grundlag[1]]).toEqual(
                art === 'pension' || art === 'fritvalgstillaeg' || art === 'midlertidigtLoentillaeg'
                  ? [art, 'pensionsgivende', undefined]
                  : [art, 'pensionsgivende', 'ikkePensionsgivende'],
              );
            }
            // Én pensionssats og ét fritvalg på hver dag.
            expect(new Set(ydelser.map(({ art }) => art)).size).toBe(ydelser.length);
            if (pension > 0) antal += 1;
          }
        }
      }
    }
    expect(antal).toBeGreaterThan(10);
  });

  it('kan ikke udtrykkes på andre måder i typen eller i reguleringsbeviset', () => {
    const [pension] = ydelserFor(HK, '2026-12-01', RASK);
    const feriegodtgoerelse = ydelserFor(HK, '2026-12-01', SYG).find(({ art }) => art === 'feriegodtgoerelse');
    if (pension?.art !== 'pension' || feriegodtgoerelse?.art !== 'feriegodtgoerelse') throw new Error('HK har begge ydelser');
    expect(gaeldendeYdelserSchema.safeParse([pension, feriegodtgoerelse]).success).toBe(true);
    // @ts-expect-error Pension kan ikke beregnes af ikke-pensionsgivende løn.
    const pensionAfAndenLoen: GaeldendeYdelse = { ...pension, grundlag: ['ikkePensionsgivende'] };
    // @ts-expect-error Ingen ydelse kan beregnes af den ikke-pensionsgivende løn alene.
    const kunAndenLoen: GaeldendeYdelse = { ...feriegodtgoerelse, grundlag: ['ikkePensionsgivende'] };
    expect(gaeldendeYdelserSchema.safeParse([pensionAfAndenLoen]).success).toBe(false);
    expect(gaeldendeYdelserSchema.safeParse([kunAndenLoen]).success).toBe(false);
  });
});

describe('den fælles indgang', () => {
  const satserPrivat = { feriePct: 12.5, fritvalgPct: 1.64, shSoPct: 0, pensionPct: 17.3, storeBededagPct: 0.45 };

  it('beregner private ansatte præcis som lønrækkerne gør', () => {
    const raekke = calculateStandardLoenDerivedFromAmounts(
      { loen: 40_000, loen2: 0, ikkePensionsgivende: 2_000, atp: 0, fpFvShSoBeloeb: 0, pensionBeloeb: 0 },
      satserPrivat,
    );
    const resultat = beregnLoenpakke({ pensionsgivende: 40_000, ikkePensionsgivende: 2_000 }, { slags: 'privat', satser: satserPrivat });
    expect(resultat.slags).toBe('privat');
    expect(resultat.ialt).toBeCloseTo(raekke.samlet, 8);
  });

  it('beregner offentligt ansatte med ydelser side om side', () => {
    const ydelser = ydelserFor(LAERER, '2026-12-01', RASK);
    expect(beregnLoenpakke({ pensionsgivende: 40_000, ikkePensionsgivende: 0 }, { slags: 'offentlig', ydelser }))
      .toMatchObject({ slags: 'offentlig', ialt: 48_648 });
  });
});
