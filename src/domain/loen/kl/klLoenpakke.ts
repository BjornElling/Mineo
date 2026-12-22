/**
 * Lønpakken for en offentligt ansat: Hver ydelse beregnes for sig af sit eget grundlag, og ingen ydelse beregnes oven på en
 * anden, medmindre grundlaget udtrykkeligt siger det.
 *
 * Hver ydelse beregnes uden mellemafrunding og afrundes til øre. Totalen er summen af de viste beløb
 * (`amount-contract.md` §5).
 */

import { joinMedOg } from '../../../utils/formatUtils';
import { round2, sumRoundedValues } from '../../../utils/roundingShortcuts';
import type { GaeldendeYdelse, Grundydelse, Loendel, Satsdel } from './klRegelsaetOpslag';

export type OffentligeLoendele = Readonly<{
  pensionsgivende: number;
  ikkePensionsgivende: number;
  /** Den del af lønnen, der er udbetalt under ferie. Trækkes kun ud, hvor ydelsens grundlag er uden løn under ferie. */
  loenUnderFerie?: number;
}>;

export type Loenpakkelinje = Readonly<{
  art: GaeldendeYdelse['art'];
  betegnelse: string;
  /** Uafrundet, så linjen kan efterregnes: `beloeb` er grundlaget gange satsen, afrundet til øre. */
  grundlagsbeloeb: number;
  grundlagstekst: string;
  pct: number;
  beloeb: number;
  dele: readonly Satsdel[];
}>;

export type OffentligLoenpakke = Readonly<{
  loen: number;
  linjer: readonly Loenpakkelinje[];
  ialt: number;
}>;

const erGrundydelse = (ydelse: GaeldendeYdelse): ydelse is Grundydelse => !('udenLoenUnderFerie' in ydelse);

const andel = (beloeb: number, pct: number): number => (beloeb * pct) / 100;

/** Løn under ferie nævnes kun, når der er trukket noget fra; ellers ville teksten sige andet, end der er regnet. */
const grundlagstekst = (ydelse: GaeldendeYdelse, beloeb: Readonly<Record<Loendel, number>>, loenUnderFerie: number): string => {
  const har = (del: Loendel): boolean => (ydelse.grundlag as readonly Loendel[]).includes(del);
  const loen = har('pensionsgivende')
    ? (har('ikkePensionsgivende') ? 'Al løn' : 'Pensionsgivende løn')
    : 'Ikke-pensionsgivende løn';
  const udenFerie = !erGrundydelse(ydelse) && ydelse.udenLoenUnderFerie && loenUnderFerie !== 0;
  return joinMedOg([
    udenFerie ? `${loen} (uden løn under ferie)` : loen,
    ...(har('udbetaltFritvalg') && beloeb.udbetaltFritvalg !== 0 ? ['udbetalt fritvalg'] : []),
    ...(har('arbejdsgiverbidrag') ? ['hele pensionen'] : har('egetbidrag') ? ['en tredjedel af pensionen'] : []),
  ]);
};

const beregnGrundlag = (
  loendele: OffentligeLoendele,
  ydelser: readonly GaeldendeYdelse[],
): Readonly<{
  pension: number;
  beloebPrDel: Readonly<Record<Loendel, number>>;
  grundlagsbeloeb: (ydelse: GaeldendeYdelse) => number;
}> => {
  const grundlagFor = (dele: readonly Loendel[], beloeb: Readonly<Record<Loendel, number>>): number =>
    dele.reduce((sum, del) => sum + beloeb[del], 0);

  // Pension og fritvalg først: De beregnes kun af den indtastede løn og indgår derefter selv i de øvrige grundlag.
  const indtastet: Record<Loendel, number> = {
    pensionsgivende: loendele.pensionsgivende,
    ikkePensionsgivende: loendele.ikkePensionsgivende,
    udbetaltFritvalg: 0,
    egetbidrag: 0,
    arbejdsgiverbidrag: 0,
  };
  let pension = 0;
  let udbetaltFritvalg = 0;
  for (const ydelse of ydelser.filter(erGrundydelse)) {
    const grundlag = grundlagFor(ydelse.grundlag, indtastet);
    const beloeb = andel(grundlag, ydelse.pct);
    if (ydelse.art === 'pension') {
      const udbetalt = andel(grundlag, ydelse.udbetalesSomLoenPct);
      pension += beloeb - udbetalt;
      udbetaltFritvalg += udbetalt;
    } else if (ydelse.art === 'pensionAfArbejdstidstillaeg') {
      pension += beloeb;
    } else {
      udbetaltFritvalg += beloeb;
    }
  }
  const beloebPrDel: Readonly<Record<Loendel, number>> = {
    ...indtastet,
    udbetaltFritvalg,
    egetbidrag: pension / 3,
    arbejdsgiverbidrag: (pension * 2) / 3,
  };

  return {
    pension,
    beloebPrDel,
    grundlagsbeloeb: (ydelse) => {
      const fradrag = !erGrundydelse(ydelse) && ydelse.udenLoenUnderFerie ? loendele.loenUnderFerie ?? 0 : 0;
      return grundlagFor(ydelse.grundlag, beloebPrDel) - fradrag;
    },
  };
};

export type OffentligeTillaeg = Readonly<{ pension: number; oevrige: number }>;

/**
 * Tillæggene uden afrunding, delt som lønrækkernes to kolonner. Fritvalg, der er udbetalt som løn, hører til de øvrige.
 * En lønrække lægges sammen af mange dage og en regulering er et forhold, så dér afrundes først til sidst.
 */
export const beregnOffentligeTillaeg = (
  loendele: OffentligeLoendele,
  ydelser: readonly GaeldendeYdelse[],
): OffentligeTillaeg => {
  const { pension, beloebPrDel, grundlagsbeloeb } = beregnGrundlag(loendele, ydelser);
  const oevrige = ydelser
    .filter((ydelse) => !erGrundydelse(ydelse))
    .reduce((total, ydelse) => total + andel(grundlagsbeloeb(ydelse), ydelse.pct), beloebPrDel.udbetaltFritvalg);
  return { pension, oevrige };
};

export const beregnKlLoenpakke = (
  loendele: OffentligeLoendele,
  ydelser: readonly GaeldendeYdelse[],
): OffentligLoenpakke => {
  const { beloebPrDel, grundlagsbeloeb } = beregnGrundlag(loendele, ydelser);
  const linjer = [...ydelser.filter(erGrundydelse), ...ydelser.filter((ydelse) => !erGrundydelse(ydelse))]
    .map((ydelse): Loenpakkelinje => {
      const grundlag = grundlagsbeloeb(ydelse);
      return {
        art: ydelse.art,
        betegnelse: ydelse.betegnelse,
        grundlagsbeloeb: grundlag,
        grundlagstekst: grundlagstekst(ydelse, beloebPrDel, loendele.loenUnderFerie ?? 0),
        pct: ydelse.pct,
        beloeb: round2(andel(grundlag, ydelse.pct)),
        dele: ydelse.dele,
      };
    });
  const loen = round2(loendele.pensionsgivende + loendele.ikkePensionsgivende);
  return { loen, linjer, ialt: sumRoundedValues([loen, ...linjer.map(({ beloeb }) => beloeb)], round2) };
};
