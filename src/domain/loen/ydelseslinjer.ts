/**
 * Lønpakken for en offentligt ansat, som brugeren og modparten ser den: én linje for hver ydelse med navn, sats, grundlag og
 * beløb. Siden, beregningsgrundlaget og dokumenterne læser alle linjerne her, så de ikke kan sige noget forskelligt.
 */

import { joinMedOg } from '../../utils/formatUtils';
import { roundByMethod } from '../../utils/rounding';
import { round2 } from '../../utils/roundingShortcuts';
import { beregnKlLoenpakke, type OffentligeLoendele } from './kl/klLoenpakke';
import type { GaeldendeYdelse, Loendel } from './kl/klRegelsaetOpslag';
import { loenPctTekst, navnISaetning } from './offentligeLoentekster';

export type Ydelseslinje = Readonly<{
  ydelse: string;
  /** Lønrækkernes kolonne. Pension, der er udbetalt som løn, hører til de øvrige. */
  kolonne: 'pension' | 'oevrige';
  pct: number;
  sats: string;
  grundlag: string;
  /** Afrundet til øre. */
  beloeb: number;
  /** Til en sum over flere rækker, som først afrundes til sidst. */
  uafrundet: number;
}>;

/** Grundlagets navn afhænger ikke af beløbet, men et udbetalt fritvalg skal være over 0 kr. for at blive nævnt. */
const EKSEMPELLOEN: OffentligeLoendele = { pensionsgivende: 10_000, ikkePensionsgivende: 1_000 };

const udbetaltPensionPct = (ydelser: readonly GaeldendeYdelse[]): number =>
  ydelser.reduce((sum, ydelse) => sum + (ydelse.art === 'pension' ? ydelse.udbetalesSomLoenPct : 0), 0);

/**
 * Linjerne lagt sammen med lønnen er lønpakken på øren. En pension, der delvist udbetales som løn, er to linjer: pensionen
 * og den udbetalte del. En ydelse på 0 % har ingen linje, og pension af arbejdstidstillæg har kun en, når der er tillæg.
 */
export const resolveYdelseslinjer = (
  loendele: OffentligeLoendele,
  ydelser: readonly GaeldendeYdelse[],
): readonly Ydelseslinje[] => {
  const udbetaltPct = udbetaltPensionPct(ydelser);
  return beregnKlLoenpakke(loendele, ydelser).linjer.flatMap((linje): readonly Ydelseslinje[] => {
    if (linje.art === 'pensionAfArbejdstidstillaeg' && linje.grundlagsbeloeb === 0) return [];
    const udbetales = linje.art === 'pension' ? udbetaltPct : 0;
    const udbetalt = round2((linje.grundlagsbeloeb * udbetales) / 100);
    const pct = roundByMethod(linje.pct - udbetales, 6, 'halfAwayFromZero');
    const grundlag = linje.grundlagstekst;
    const erPension = linje.art === 'pension' || linje.art === 'pensionAfArbejdstidstillaeg';
    const linjer: readonly Ydelseslinje[] = [
      {
        ydelse: linje.betegnelse, kolonne: erPension ? 'pension' : 'oevrige',
        pct, sats: loenPctTekst(pct), grundlag,
        beloeb: round2(linje.beloeb - udbetalt), uafrundet: (linje.grundlagsbeloeb * pct) / 100,
      },
      {
        ydelse: 'Pension udbetalt som løn', kolonne: 'oevrige',
        pct: udbetales, sats: loenPctTekst(udbetales), grundlag,
        beloeb: udbetalt, uafrundet: (linje.grundlagsbeloeb * udbetales) / 100,
      },
    ];
    return linjer.filter((post) => post.pct !== 0);
  });
};

/** Satser og grundlag uden sagens løn. `harIkkePensionsgivendeLoen` er kun nej, når lønnen er kendt. */
export const beskrivYdelser = (ydelser: readonly GaeldendeYdelse[], harIkkePensionsgivendeLoen = true): readonly Ydelseslinje[] =>
  resolveYdelseslinjer(harIkkePensionsgivendeLoen ? EKSEMPELLOEN : { ...EKSEMPELLOEN, ikkePensionsgivende: 0 }, ydelser);

/** «Feriegodtgørelse: 15,00 % af al løn og en tredjedel af pensionen», når linjen ikke står i en tabel. */
export const ydelseMedSats = ({ ydelse, sats, grundlag }: Pick<Ydelseslinje, 'ydelse' | 'sats' | 'grundlag'>): string =>
  `${ydelse}: ${sats} af ${navnISaetning(grundlag)}`;

/** Programmets egen note om, hvor teksten er læst. Henvisningen gælder aftalen selv. */
const LAESNINGSNOTE = / \((?:kopi|læst i gengivelse)\)$/u;

/**
 * Aftalerne bag satserne med paragraf, én linje for hver aftale. En sats uden en kontrolleret aftale bag sig nævnes ikke; en
 * tom liste betyder derfor ikke, at satserne er forkerte.
 */
export const resolveKildetekster = (ydelser: readonly GaeldendeYdelse[]): readonly string[] => {
  const stederPrAftale = new Map<string, Set<string>>();
  for (const { kilde } of ydelser.flatMap(({ dele }) => dele)) {
    if (kilde === undefined || kilde.status === 'ikkeGenkontrolleret') continue;
    const aftale = kilde.dokument.replace(LAESNINGSNOTE, '');
    stederPrAftale.set(aftale, (stederPrAftale.get(aftale) ?? new Set()).add(kilde.sted));
  }
  return [...stederPrAftale].map(([aftale, steder]) => `${aftale}: ${[...steder].join('; ')}`);
};

/** Ydelserne, der bliver større, når noget af pensionen udbetales som løn. De øvrige regnes af begge dele eller af ingen af dem. */
const ydelserMedVirkningAfUdbetaling = (ydelser: readonly GaeldendeYdelse[]): string =>
  // Ydelserne kan komme fra flere datoer, så samme navn kan optræde flere gange.
  joinMedOg([...new Set(ydelser
    .filter(({ pct, grundlag }) => {
      const har = (del: Loendel): boolean => (grundlag as readonly Loendel[]).includes(del);
      return pct !== 0 && har('udbetaltFritvalg') && !har('arbejdsgiverbidrag');
    })
    .map(({ betegnelse }) => navnISaetning(betegnelse)))]);

/** Hvad det betyder for lønnen, at pension over tærsklen udbetales. `delvis` er kun med, når sagen har begge tilstande. */
const udbetalingensVirkning = (
  ydelser: readonly GaeldendeYdelse[],
  delvis: readonly GaeldendeYdelse[] | undefined,
): string => {
  const virkning = ydelserMedVirkningAfUdbetaling(ydelser);
  const virkningVedDelvis = delvis === undefined ? virkning : ydelserMedVirkningAfUdbetaling(delvis);
  if (virkning === virkningVedDelvis) {
    return virkning === '' ? 'Det ændrer ikke den samlede løn.' : `Det giver lidt højere ${virkning}.`;
  }
  const led = (indledning: string, navne: string): string =>
    navne === '' ? `${indledning} ændrer det ikke den samlede løn` : `${indledning} giver det lidt højere ${navne}`;
  return `${led('Ved uarbejdsdygtighed', virkning)}, og ${led('ved delvis uarbejdsdygtighed', virkningVedDelvis)}.`;
};

/** Teksterne under satserne. `taerskelPct` er den pension, der skal være tilbage, når resten kan udbetales som løn. */
export const buildYdelsesnoter = (
  { ydelser, delvis, taerskelPct }: Readonly<{
    ydelser: readonly GaeldendeYdelse[];
    delvis?: readonly GaeldendeYdelse[] | undefined;
    taerskelPct: number | undefined;
  }>,
): readonly string[] => [
  'Tillæggene beregnes hver for sig. Der beregnes ikke pension af fritvalg eller ferieydelser.',
  ...(ydelser.some(({ art, pct }) => art === 'pension' && pct !== 0) ? ['Arbejdsgiveren betaler hele pensionsbidraget.'] : []),
  ...(taerskelPct === undefined
    ? []
    : [`Pension over ${loenPctTekst(taerskelPct)} kan udbetales som løn. ${udbetalingensVirkning(ydelser, delvis)}`]),
];
