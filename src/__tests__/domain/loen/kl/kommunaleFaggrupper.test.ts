/**
 * Pædagoger (60.01), pædagogmedhjælpere og -assistenter (61.01), social- og sundhedspersonale (73.01), sygeplejersker m.fl.
 * (70.01) og akademikere (31.01). Beløb og procenter er regnet i hånden ud fra overenskomsterne og ikke læst af programmet.
 */

import { OFFENTLIGE_LOENREGLER } from '../../../../data/offentligeLoenreglerRegister';
import type { Regelsaet } from '../../../../data/offentligeLoenregler';
import { beregnKlLoenpakke, type OffentligeLoendele } from '../../../../domain/loen/kl/klLoenpakke';
import {
  ANDEN_SATS,
  hentSkaeringsdatoer,
  resolveOffentligeYdelser,
  type GaeldendeYdelse,
  type Satsmangel,
  type Ydelsesforhold,
} from '../../../../domain/loen/kl/klRegelsaetOpslag';
import { toISODateString as iso } from '../../../../types/branded';
import { getDayAfterIso, getDayBeforeIso } from '../../../../utils/isoDateHelpers';

const { overenskomster } = OFFENTLIGE_LOENREGLER;
const REGELSAET = {
  '60.01': overenskomster['paedagog-overenskomsten'],
  '61.01': overenskomster['paedagogmedhjaelper-overenskomsten'],
  '73.01': overenskomster['sosu-overenskomsten'],
  '70.01': overenskomster['sygeplejerske-overenskomsten'],
  '31.01': overenskomster['akademiker-overenskomsten'],
} as const satisfies Record<string, Regelsaet>;
type Nummer = keyof typeof REGELSAET;
const NUMRE = ['60.01', '61.01', '73.01', '70.01', '31.01'] as const satisfies readonly Nummer[];

const RASK: Ydelsesforhold = { ferieform: 'loenUnderFerie', loenpakke: 'ferietillaeg', retTilSjetteFerieuge: 'Ja' };
const SYG: Ydelsesforhold = { ...RASK, loenpakke: 'feriegodtgoerelse' };
const TIMELOENNET: Ydelsesforhold = { ferieform: 'timeloennet', loenpakke: 'feriegodtgoerelse' };

const gruppe = (id: string, forhold: Ydelsesforhold = RASK): Ydelsesforhold => ({ ...forhold, pension: { valgt: id } });
const somLoen = (forhold: Ydelsesforhold): Ydelsesforhold => ({ ...forhold, fritvalgsvalg: 'udbetalesSomLoen' });

const kendte = (nummer: Nummer, dato: string, forhold: Ydelsesforhold): readonly GaeldendeYdelse[] => {
  const opslag = resolveOffentligeYdelser(REGELSAET[nummer], iso(dato), forhold);
  return opslag.status === 'ok' ? opslag.ydelser : opslag.kendteYdelser;
};
const mangler = (nummer: Nummer, dato: string, forhold: Ydelsesforhold): readonly Satsmangel[] => {
  const opslag = resolveOffentligeYdelser(REGELSAET[nummer], iso(dato), forhold);
  return opslag.status === 'mangler' ? opslag.mangler : [];
};
const pakke = (nummer: Nummer, dato: string, forhold: Ydelsesforhold, loen: OffentligeLoendele) => {
  expect(mangler(nummer, dato, forhold)).toEqual([]);
  return beregnKlLoenpakke(loen, kendte(nummer, dato, forhold));
};

describe('håndregnede facit', () => {
  const loen = (pensionsgivende: number, ikkePensionsgivende = 0): OffentligeLoendele => ({ pensionsgivende, ikkePensionsgivende });

  it.each<[string, Nummer, string, Ydelsesforhold, OffentligeLoendele, number]>([
    // 36.000 + 14,42 % pension (5.191,20) + 2,48 % ferietillæg (892,80)
    ['pædagog, marts 2025', '60.01', '2025-03-31', RASK, loen(36_000), 42_084],
    // Pensionen er 15,00 % (5.400)
    ['pædagog, april 2025', '60.01', '2025-04-01', RASK, loen(36_000), 42_292.8],
    // 6.120 i pension + 15 % af 38.040 (5.706) + 1,48 % (532,80)
    ['pædagog med 15 år, sygemeldt december 2026', '60.01', '2026-12-01', gruppe('60.01-15-aar', SYG), loen(36_000), 48_358.8],
    // De 2 % over 15 % (720) er løn: 15 % af 36.000 + 720 + 1.800
    ['pædagog med 15 år, sygemeldt, pension over 15 % som løn', '60.01', '2026-12-01', somLoen(gruppe('60.01-15-aar', SYG)), loen(36_000), 48_430.8],
    // 5.400 + 15,45 % af 37.800 (5.840,10)
    ['pædagog, timelønnet december 2026', '60.01', '2026-12-01', TIMELOENNET, loen(36_000), 47_240.1],
    // 5.400 + 2,42 % (914,76) og 2,35 % (888,30) af 37.800
    ['pædagog, januar 2028', '60.01', '2028-01-01', RASK, loen(36_000), 43_203.06],

    // 28.000 + 13,72 % (3.841,60) + 2,48 % (694,40)
    ['pædagogmedhjælper, marts 2025', '61.01', '2025-03-31', RASK, loen(28_000), 32_536],
    // Pensionen er 14,16 % (3.964,80)
    ['pædagogmedhjælper, april 2025', '61.01', '2025-04-01', RASK, loen(28_000), 32_659.2],
    // 0,41 % over grænsen på 13,75 % (114,80) er løn: 15 % af 28.000 + 114,80 + 3.850 / 3 = 4.409,72. Hertil 414,40
    ['pædagogmedhjælper, sygemeldt december 2025', '61.01', '2025-12-31', SYG, loen(28_000), 36_788.92],
    // Hele bidraget går til pension: 15 % af 28.000 + 3.964,80 / 3 = 4.398,24
    ['pædagogmedhjælper, sygemeldt januar 2026', '61.01', '2026-01-01', SYG, loen(28_000), 36_777.44],
    // 15,91 % (4.454,80) + 694,40 + 2,35 % af 28.000 + 1.484,93 (692,90)
    ['pædagogisk assistent, april 2027', '61.01', '2027-04-01', gruppe('61.01-assistenter'), loen(28_000), 33_842.1],

    // 4.287 + 2 % af 3.000 (60) + 1,95 % af 33.000 (643,50) + 0,45 % af 37.347 (168,06)
    ['SOSU med aften-/nattillæg, april 2024', '73.01', '2024-04-30', RASK, loen(30_000, 3_000), 38_158.56],
    // Ferietillægget er 2,48 % (818,40), og Store Bededagstillægget er ophørt
    ['SOSU med aften-/nattillæg, maj 2024', '73.01', '2024-05-01', RASK, loen(30_000, 3_000), 38_165.4],
    // 387 er løn: 15 % af 33.000 + 387 + (3.900 + 60) / 3 = 5.206,05. Hertil 4.287 + 60 + 488,40
    ['SOSU med aften-/nattillæg, sygemeldt december 2024', '73.01', '2024-12-31', SYG, loen(30_000, 3_000), 43_041.45],
    // 4.587 + 7,23 % af 3.000 (216,90) + 818,40
    ['SOSU med aften-/nattillæg, december 2025', '73.01', '2025-12-31', RASK, loen(30_000, 3_000), 38_622.3],
    // 4.587 + 8,15 % af 2.800 (228,20) + 15 % af 32.800 + 4.815,20 / 3 (5.160,76) + 485,44
    ['SOSU med aften-/nattillæg, sygemeldt december 2026', '73.01', '2026-12-01', SYG, loen(30_000, 2_800), 43_261.4],
    // Ingen pension af tillæggene: 4.587 + 15,45 % af 34.529 (5.334,73)
    ['SOSU, timelønnet december 2026', '73.01', '2026-12-01', TIMELOENNET, loen(30_000, 3_000), 42_921.73],
    // 4.800 + 244,50 + 2,42 % (839,29) og 2,35 % (815,02) af 34.681,50
    ['SOSU med aften-/nattillæg, januar 2028', '73.01', '2028-01-01', RASK, loen(30_000, 3_000), 39_698.81],

    // 14,27 % (4.994,50) + 7,67 % af 4.000 (306,80) + 2,83 % af 39.000 (1.103,70)
    ['sygeplejerske med tillæg, marts 2025', '70.01', '2025-03-31', RASK, loen(35_000, 4_000), 45_405],
    // Pensionen er 15,00 % (5.250)
    ['sygeplejerske med tillæg, april 2025', '70.01', '2025-04-01', RASK, loen(35_000, 4_000), 45_660.5],
    // 0,34 % (119) er løn: 15 % af 39.000 + 119 + (5.131 + 326) / 3 = 6.140,70. Hertil 5.250 + 326 + 1,83 % (713,70)
    ['sygeplejerske med tillæg, sygemeldt december 2026', '70.01', '2026-12-01', SYG, loen(35_000, 4_000), 51_430.4],
    // 5.600 + 326 + 12,5 % (5.121,92) og 2,35 % (962,92) af 40.975,33 + 713,70
    ['sygeplejerske med tillæg, sygemeldt juni 2027', '70.01', '2027-06-01', SYG, loen(35_000, 4_000), 51_724.54],
    // 5.250 + 15,80 % af 36.750 (5.806,50)
    ['sygeplejerske, timelønnet december 2026', '70.01', '2026-12-01', TIMELOENNET, loen(35_000), 46_056.5],
    // 7.350 + 2,44 % (854) + 2,48 % (868) + 2,35 % af 38.304 (900,14)
    ['kandidat på 70.01, juni 2027', '70.01', '2027-06-01', gruppe('70.01-kandidater'), loen(35_000), 44_972.14],
    // 7.560 + 4,75 % (1.829,70) og 2,35 % (905,22) af 38.520
    ['kandidat på 70.01, januar 2028', '70.01', '2028-01-01', gruppe('70.01-kandidater'), loen(36_000), 46_294.92],

    // 18,78 % (8.451) + 2,48 % (1.116)
    ['akademiker, marts 2025', '31.01', '2025-03-31', RASK, loen(45_000), 54_567],
    // Pensionen er 21,00 % (9.450)
    ['akademiker, april 2025', '31.01', '2025-04-01', RASK, loen(45_000), 55_566],
    // 9.450 + 15 % af 48.150 (7.222,50) + 666
    ['akademiker, sygemeldt december 2026', '31.01', '2026-12-01', SYG, loen(45_000), 62_338.5],
    // De 6 % over 15 % (2.700) er løn: 15 % af 45.000 + 2.700 + 2.250
    ['akademiker, sygemeldt, pension over 15 % som løn', '31.01', '2026-12-01', somLoen(SYG), loen(45_000), 62_608.5],
    // 9.450 + 2,44 % (1.098) + 1.116 + 2,35 % af 49.248 (1.157,33)
    ['akademiker, juni 2027', '31.01', '2027-06-01', RASK, loen(45_000), 57_821.33],
    // 9.450 + 2,42 % (1.089) + 12,95 % (6.376,45) og 2,35 % (1.157,12) af 49.239
    ['akademiker, timelønnet juni 2027', '31.01', '2027-06-01', TIMELOENNET, loen(45_000), 63_072.57],
    // 9.240 + 4,75 % (2.236,30) og 2,35 % (1.106,38) af 47.080
    ['akademiker, januar 2028', '31.01', '2028-01-01', RASK, loen(44_000), 56_582.68],
  ])('%s', (_navn, nummer, dato, forhold, loendele, facit) => {
    expect(pakke(nummer, dato, forhold, loendele).ialt).toBe(facit);
  });

  it('viser pensionen af aften-/nattillæg på sin egen linje med tillæggene som grundlag', () => {
    const linje = pakke('73.01', '2026-12-01', SYG, loen(30_000, 2_800)).linjer.find(({ art }) => art === 'pensionAfArbejdstidstillaeg');
    expect(linje).toMatchObject({
      betegnelse: 'Pension af arbejdstidstillæg', grundlagstekst: 'Ikke-pensionsgivende løn', grundlagsbeloeb: 2_800, pct: 8.15, beloeb: 228.2,
    });
  });
});

describe('pensionen dagen før og dagen efter hver skæringsdato', () => {
  const tal = (pct: number): string => pct.toFixed(2).replace('.', ',');
  /** «samlet/heraf som løn», eller «ukendt». */
  const pensionPaa = (nummer: Nummer, dato: string, forhold: Ydelsesforhold): string => {
    if (mangler(nummer, dato, forhold).some(({ felt }) => felt === 'pension' || felt === 'fritvalg')) return 'ukendt';
    const pension = kendte(nummer, dato, forhold).find(({ art }) => art === 'pension');
    if (pension?.art !== 'pension') throw new Error('Ingen pension');
    return `${tal(pension.pct)}/${tal(pension.udbetalesSomLoenPct)}`;
  };

  it.each<[string, string, string, string]>([
    ['60.01-almindelig', '2022-04-01', 'ukendt', '14,42/0,00'],
    ['60.01-almindelig', '2025-04-01', '14,42/0,00', '15,00/0,00'],
    ['60.01-15-aar', '2022-04-01', 'ukendt', '14,42/0,00'],
    ['60.01-15-aar', '2025-04-01', '14,42/0,00', '17,00/0,00'],
    ['60.01-15-aar', '2027-04-01', '17,00/0,00', '18,00/0,00'],
    ['60.01-15-aar-mellemledere-specialister', '2025-04-01', 'ukendt', '15,00/0,00'],
    ['60.01-15-aar-mellemledere-specialister', '2027-04-01', '15,00/0,00', '18,00/0,00'],
    ['61.01-medhjaelpere', '2024-04-01', 'ukendt', '13,72/0,41'],
    ['61.01-medhjaelpere', '2025-04-01', '13,72/0,41', '14,16/0,41'],
    ['61.01-medhjaelpere', '2026-01-01', '14,16/0,41', '14,16/0,00'],
    ['61.01-medhjaelpere', '2027-04-01', '14,16/0,00', '15,41/0,00'],
    ['61.01-assistenter', '2024-04-01', 'ukendt', '13,72/0,41'],
    ['61.01-assistenter', '2025-04-01', '13,72/0,41', '14,16/0,41'],
    ['61.01-assistenter', '2026-01-01', '14,16/0,41', '14,16/0,00'],
    ['61.01-assistenter', '2027-04-01', '14,16/0,00', '15,91/0,00'],
    ['61.01-medhjaelpere-55-pension', '2024-04-01', 'ukendt', '16,01/0,00'],
    ['61.01-medhjaelpere-55-pension', '2025-04-01', '16,01/0,00', '16,45/0,00'],
    ['61.01-medhjaelpere-55-pension', '2027-04-01', '16,45/0,00', '17,29/0,00'],
    ['61.01-medhjaelpere-55-pension', '2028-01-01', '17,29/0,00', '15,00/0,00'],
    ['61.01-assistenter-55-pension', '2024-04-01', 'ukendt', '16,01/0,00'],
    ['61.01-assistenter-55-pension', '2025-04-01', '16,01/0,00', '16,45/0,00'],
    ['61.01-assistenter-55-pension', '2027-04-01', '16,45/0,00', '17,79/0,00'],
    ['61.01-assistenter-55-pension', '2028-01-01', '17,79/0,00', '15,50/0,00'],
    ['61.01-medhjaelpere-55-dage', '2024-04-01', 'ukendt', '13,72/0,00'],
    ['61.01-medhjaelpere-55-dage', '2025-04-01', '13,72/0,00', '14,16/0,00'],
    ['61.01-medhjaelpere-55-dage', '2027-04-01', '14,16/0,00', '15,00/0,00'],
    ['61.01-assistenter-55-dage', '2024-04-01', 'ukendt', '13,72/0,00'],
    ['61.01-assistenter-55-dage', '2025-04-01', '13,72/0,00', '14,16/0,00'],
    ['61.01-assistenter-55-dage', '2027-04-01', '14,16/0,00', '15,50/0,00'],
    ['73.01-sosu', '2022-04-01', 'ukendt', '14,29/1,29'],
    ['73.01-sosu', '2025-04-01', '14,29/1,29', '15,29/1,29'],
    ['73.01-sosu', '2026-01-01', '15,29/1,29', '15,29/0,00'],
    ['73.01-sosu', '2027-04-01', '15,29/0,00', '16,00/0,00'],
    ['73.01-hjemmehjaelpere-mfl-maaned', '2022-04-01', 'ukendt', '14,29/1,29'],
    ['73.01-hjemmehjaelpere-mfl-maaned', '2025-04-01', '14,29/1,29', '14,29/1,29'],
    ['73.01-hjemmehjaelpere-mfl-maaned', '2026-01-01', '14,29/1,29', '14,29/0,00'],
    ['73.01-hjemmehjaelpere-mfl-maaned', '2027-04-01', '14,29/0,00', '16,00/0,00'],
    ['70.01-sygeplejersker', '2016-04-01', 'ukendt', '13,94/0,34'],
    ['70.01-sygeplejersker', '2019-04-01', '13,94/0,34', '14,18/0,34'],
    ['70.01-sygeplejersker', '2022-04-01', '14,18/0,34', '14,27/0,34'],
    ['70.01-sygeplejersker', '2025-04-01', '14,27/0,34', '15,00/0,34'],
    ['70.01-sygeplejersker', '2027-04-01', '15,00/0,34', '16,00/0,00'],
    ['70.01-psykomotoriske-terapeuter', '2016-04-01', 'ukendt', '17,22/0,52'],
    ['70.01-psykomotoriske-terapeuter', '2027-04-01', '17,22/0,52', '18,00/0,00'],
    ['70.01-psykomotoriske-terapeuter', '2028-01-01', '18,00/0,00', 'ukendt'],
    ['70.01-fodterapeuter', '2016-04-01', 'ukendt', '17,22/0,52'],
    ['70.01-fodterapeuter', '2027-04-01', '17,22/0,52', '17,22/0,00'],
    ['70.01-oekonomaer', '2016-04-01', 'ukendt', '13,97/0,34'],
    ['70.01-oekonomaer', '2019-04-01', '13,97/0,34', '14,37/0,34'],
    ['70.01-oekonomaer', '2027-04-01', '14,37/0,34', '15,00/0,00'],
    ['70.01-ernaering-diaetister', '2016-04-01', 'ukendt', '14,36/0,34'],
    ['70.01-ernaering-diaetister', '2027-04-01', '14,36/0,34', '15,00/0,00'],
    ['70.01-ernaering-eget-valg', '2016-04-01', 'ukendt', '17,87/0,34'],
    ['70.01-ernaering-eget-valg', '2027-04-01', '17,87/0,34', '17,87/0,00'],
    ['70.01-ernaeringsassistenter', '2016-04-01', 'ukendt', '13,63/0,34'],
    ['70.01-ernaeringsassistenter', '2019-04-01', '13,63/0,34', '13,93/0,34'],
    ['70.01-ernaeringsassistenter', '2027-04-01', '13,93/0,34', '15,00/0,00'],
    ['70.01-kostfagligt-eneansvarlige', '2016-04-01', 'ukendt', '14,01/0,34'],
    ['70.01-kostfagligt-eneansvarlige', '2027-04-01', '14,01/0,34', '15,00/0,00'],
    ['70.01-ernaeringsteknologer', '2021-04-01', 'ukendt', '14,37/0,34'],
    ['70.01-ernaeringsteknologer', '2027-04-01', '14,37/0,34', '15,00/0,00'],
    ['70.01-farmakonomer', '2016-04-01', 'ukendt', '17,80/0,34'],
    ['70.01-farmakonomer', '2019-04-01', '17,80/0,34', '18,00/0,34'],
    ['70.01-farmakonomer', '2027-04-01', '18,00/0,34', '18,00/0,00'],
    ['70.01-tandplejere', '2016-04-01', 'ukendt', '14,74/0,34'],
    ['70.01-tandplejere', '2025-04-01', '14,74/0,34', '15,01/0,34'],
    ['70.01-tandplejere', '2027-04-01', '15,01/0,34', '17,19/0,00'],
    ['70.01-kandidater', '2016-04-01', 'ukendt', '18,30/0,00'],
    ['70.01-kandidater', '2022-04-01', '18,30/0,00', '18,78/0,00'],
    ['70.01-kandidater', '2025-04-01', '18,78/0,00', '21,00/0,00'],
    ['31.01-akademikere', '2022-04-01', 'ukendt', '18,78/0,00'],
    ['31.01-akademikere', '2025-04-01', '18,78/0,00', '21,00/0,00'],
  ])('uden et valg: %s den %s', (id, dato, foer, efter) => {
    const nummer = id.slice(0, 5) as Nummer;
    expect(pensionPaa(nummer, getDayBeforeIso(iso(dato)), gruppe(id))).toBe(foer);
    expect(pensionPaa(nummer, dato, gruppe(id))).toBe(efter);
  });

  it.each<[string, string, string, string]>([
    ['60.01-15-aar', '2025-04-01', '14,42/0,00', '17,00/2,00'],
    ['60.01-15-aar', '2027-04-01', '17,00/2,00', '18,00/3,00'],
    ['60.01-15-aar', '2028-01-01', '18,00/3,00', '18,00/0,00'],
    ['60.01-15-aar-mellemledere-specialister', '2027-04-01', '15,00/0,00', '18,00/3,00'],
    ['61.01-medhjaelpere', '2024-04-01', 'ukendt', '13,72/0,41'],
    ['61.01-medhjaelpere', '2026-01-01', '14,16/0,41', '14,16/0,41'],
    ['61.01-medhjaelpere', '2027-04-01', '14,16/0,41', '15,41/0,41'],
    ['61.01-medhjaelpere', '2028-01-01', '15,41/0,41', '15,41/0,00'],
    ['61.01-assistenter', '2027-04-01', '14,16/0,41', '15,91/0,91'],
    ['73.01-sosu', '2027-04-01', '15,29/1,29', '16,00/1,29'],
    ['73.01-hjemmehjaelpere-mfl-maaned', '2027-04-01', '14,29/1,29', '16,00/1,29'],
    ['70.01-sygeplejersker', '2027-04-01', '15,00/0,34', 'ukendt'],
    ['70.01-sygeplejersker', '2028-01-01', 'ukendt', '16,00/0,00'],
    ['70.01-kandidater', '2018-04-01', 'ukendt', '18,30/1,90'],
    ['70.01-kandidater', '2022-04-01', '18,30/1,90', 'ukendt'],
    ['70.01-kandidater', '2025-04-01', 'ukendt', '21,00/6,00'],
    ['31.01-akademikere', '2024-04-01', 'ukendt', '18,78/2,38'],
    ['31.01-akademikere', '2025-04-01', '18,78/2,38', '21,00/6,00'],
    ['31.01-akademikere', '2028-01-01', '21,00/6,00', '21,00/0,00'],
  ])('når pension over grænsen er valgt som løn: %s den %s', (id, dato, foer, efter) => {
    const nummer = id.slice(0, 5) as Nummer;
    expect(pensionPaa(nummer, getDayBeforeIso(iso(dato)), somLoen(gruppe(id)))).toBe(foer);
    expect(pensionPaa(nummer, dato, somLoen(gruppe(id)))).toBe(efter);
  });

  it.each<[string, string, string, string]>([
    ['60.01-almindelig', '2025-04-01', '14,42/0,00', '15,00/0,00'],
    ['61.01-medhjaelpere', '2025-04-01', '13,72/0,00', '14,16/0,00'],
    ['73.01-sosu', '2025-04-01', '14,29/0,00', '15,29/0,00'],
    ['70.01-sygeplejersker', '2019-04-01', '13,60/0,00', '14,18/0,00'],
    ['70.01-psykomotoriske-terapeuter', '2019-04-01', '16,70/0,00', '17,22/0,00'],
    ['70.01-farmakonomer', '2019-04-01', '17,46/0,00', '18,00/0,00'],
    ['70.01-kandidater', '2019-04-01', '18,30/0,00', '18,30/0,00'],
    ['31.01-akademikere', '2025-04-01', '18,78/0,00', '21,00/0,00'],
  ])('timelønnede kan ikke få pension som løn, heller ikke når det er valgt: %s den %s', (id, dato, foer, efter) => {
    const nummer = id.slice(0, 5) as Nummer;
    for (const forhold of [gruppe(id, TIMELOENNET), somLoen(gruppe(id, TIMELOENNET))]) {
      expect(pensionPaa(nummer, getDayBeforeIso(iso(dato)), forhold)).toBe(foer);
      expect(pensionPaa(nummer, dato, forhold)).toBe(efter);
    }
  });
});

describe('de øvrige satser dagen før og dagen efter', () => {
  it.each<[string, Nummer, Ydelsesforhold, GaeldendeYdelse['art'], string, number | undefined, number | undefined]>([
    ['pension af tillæg begynder at være kendt på 73.01', '73.01', RASK, 'pensionAfArbejdstidstillaeg', '2024-04-01', undefined, 2],
    ['pension af tillæg på 73.01', '73.01', RASK, 'pensionAfArbejdstidstillaeg', '2025-01-01', 2, 7.23],
    ['pension af tillæg på 73.01', '73.01', RASK, 'pensionAfArbejdstidstillaeg', '2026-01-01', 7.23, 8.15],
    ['pension af tillæg på 70.01', '70.01', RASK, 'pensionAfArbejdstidstillaeg', '2018-04-01', undefined, 3],
    ['pension af tillæg på 70.01', '70.01', RASK, 'pensionAfArbejdstidstillaeg', '2019-04-01', 3, 5],
    ['pension af tillæg på 70.01', '70.01', RASK, 'pensionAfArbejdstidstillaeg', '2025-01-01', 5, 7.67],
    ['pension af tillæg på 70.01', '70.01', RASK, 'pensionAfArbejdstidstillaeg', '2026-01-01', 7.67, 8.15],
    ['ferietillægget på 73.01', '73.01', RASK, 'saerligFeriegodtgoerelse', '2024-05-01', 1.95, 2.48],
    ['ferietillægget på 70.01', '70.01', RASK, 'saerligFeriegodtgoerelse', '2024-05-01', 2.3, 2.83],
    ['kandidaternes ferietillæg bliver ukendt', '70.01', gruppe('70.01-kandidater'), 'saerligFeriegodtgoerelse', '2016-01-01', 2.3, undefined],
    ['kandidaternes ferietillæg bliver kendt igen', '70.01', gruppe('70.01-kandidater'), 'saerligFeriegodtgoerelse', '2017-01-01', undefined, 1.95],
    ['kandidaternes ferietillæg', '70.01', gruppe('70.01-kandidater'), 'saerligFeriegodtgoerelse', '2024-05-01', 1.95, 2.48],
    ['kandidaternes midlertidige tillæg begynder', '70.01', gruppe('70.01-kandidater'), 'midlertidigtLoentillaeg', '2027-04-01', undefined, 2.44],
    ['kandidaternes midlertidige tillæg ophører', '70.01', gruppe('70.01-kandidater'), 'midlertidigtLoentillaeg', '2028-01-01', 2.44, undefined],
    ['akademikernes midlertidige tillæg', '31.01', RASK, 'midlertidigtLoentillaeg', '2027-04-01', undefined, 2.44],
    ['timelønnede akademikeres midlertidige tillæg', '31.01', TIMELOENNET, 'midlertidigtLoentillaeg', '2027-04-01', undefined, 2.42],
    ['sygeplejerskernes månedlige bidrag', '70.01', RASK, 'fritvalgsbidrag', '2028-01-01', undefined, 2.77],
    ['pædagogernes månedlige bidrag', '60.01', RASK, 'fritvalgsbidrag', '2028-01-01', undefined, 2.42],
  ])('%s', (_navn, nummer, forhold, art, dato, foer, efter) => {
    const satsPaa = (dag: string) => kendte(nummer, dag, forhold).find((ydelse) => ydelse.art === art)?.pct;
    expect(satsPaa(getDayBeforeIso(iso(dato)))).toBe(foer);
    expect(satsPaa(dato)).toBe(efter);
    expect(hentSkaeringsdatoer(REGELSAET[nummer])).toContain(dato);
  });

  it('giver ikke sygeplejersker det midlertidige tillæg, som kun kandidaterne har', () => {
    expect(kendte('70.01', '2027-06-01', RASK).map(({ art }) => art)).not.toContain('midlertidigtLoentillaeg');
  });

  it.each(NUMRE)('har alle gruppernes skæringsdatoer med (%s)', (nummer) => {
    const regelsaet = REGELSAET[nummer];
    const datoer = new Set<string>(hentSkaeringsdatoer(regelsaet));
    const { pension } = regelsaet;
    if (pension.slags !== 'satsgrupper') throw new Error(nummer);
    const uventede = new Set<string>();
    for (const { id } of pension.grupper) {
      for (const forhold of [gruppe(id, SYG), somLoen(gruppe(id)), gruppe(id, TIMELOENNET)]) {
        let forrige: string | undefined;
        for (let dag = iso('2015-12-31'); dag <= '2028-02-01'; dag = getDayAfterIso(dag)) {
          const opslag = JSON.stringify(resolveOffentligeYdelser(regelsaet, dag, forhold));
          if (forrige !== undefined && opslag !== forrige && !datoer.has(dag)) uventede.add(`${id} ${dag}`);
          forrige = opslag;
        }
      }
    }
    expect([...uventede]).toEqual([]);
  });
});

describe('ukendte satser er en mangel, aldrig 0 %', () => {
  it.each<[string, Nummer, string, Ydelsesforhold, Satsmangel['felt'], Satsmangel['aarsag']]>([
    ['SOSU med aften-/nattillæg før april 2024', '73.01', '2024-03-31', RASK, 'arbejdstidstillaeg', 'foerSatserne'],
    ['sygeplejerske med tillæg før april 2018', '70.01', '2018-03-31', RASK, 'arbejdstidstillaeg', 'foerSatserne'],
    ['psykomotorisk terapeut fra 2028', '70.01', '2028-01-01', gruppe('70.01-psykomotoriske-terapeuter'), 'pension', 'uafklaret'],
    ['kandidat i 2016', '70.01', '2016-06-01', { ...gruppe('70.01-kandidater'), udenIkkePensionsgivendeLoen: true }, 'ferieydelse', 'uafklaret'],
    ['kandidat, der får pension som løn i 2023', '70.01', '2023-06-01', somLoen(gruppe('70.01-kandidater')), 'fritvalg', 'uafklaret'],
    ['sygeplejerske, der får pension som løn i juni 2027', '70.01', '2027-06-01', somLoen(RASK), 'fritvalg', 'uafklaret'],
    ['timelønnet hjemmehjælper', '73.01', '2026-06-01', gruppe('73.01-hjemmehjaelpere-mfl-maaned', TIMELOENNET), 'pension', 'ukendtGruppe'],
    ['timelønnet pædagog med 15 år', '60.01', '2026-06-01', gruppe('60.01-15-aar', TIMELOENNET), 'pension', 'ukendtGruppe'],
    ['«Anden sats» på 70.01 uden valgt ferietillæg', '70.01', '2026-06-01', { ...RASK, pension: { valgt: ANDEN_SATS, egenSats: 12 } }, 'ferieydelse', 'ikkeValgt'],
  ])('%s', (_navn, nummer, dato, forhold, felt, aarsag) => {
    expect(mangler(nummer, dato, forhold)).toEqual([expect.objectContaining({ felt, aarsag })]);
  });

  it('spærrer ikke en SOSU-ansat uden aften-/nattillæg, fordi satsen for dem er ukendt', () => {
    expect(mangler('73.01', '2024-03-31', { ...RASK, udenIkkePensionsgivendeLoen: true })).toEqual([]);
  });

  it('giver ingen pension af tillæggene, når den ansatte ikke har pension', () => {
    const uden = { ...RASK, pension: { valgt: ANDEN_SATS, egenSats: 0 } };
    expect(kendte('73.01', '2026-12-01', uden).map(({ art }) => art)).not.toContain('pensionAfArbejdstidstillaeg');
  });

  it('kan måle lønstigningen hen over dagen, hvor en sats først kendes', () => {
    expect(mangler('73.01', '2023-01-01', { ...RASK, maalerKunStigningen: true })).toEqual([]);
  });
});
