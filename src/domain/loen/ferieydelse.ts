/**
 * Omregningen mellem ferietillæg og feriegodtgørelse (`feriepenge-begreber-contract.md` §2).
 *
 * Med løn under ferie indtaster brugeren ferietillægget – typisk 1 %. Er skadelidte fuldt uarbejdsdygtig, får
 * vedkommende feriegodtgørelse i stedet for løn under ferie, og forhøjelsen af ferietillægget ud over den ene procent
 * lægges oveni: `grundsats + (ferietillæg − 1)`.
 *
 * Kun dette modul kender grundsatserne. Al anden kode får en `Ferieydelse`, hvor satsen følger ydelsens navn, så et
 * ferietillæg ikke kan bruges som feriegodtgørelse ved en fejl.
 */

import type { JaNej } from '../../schemas/formSchemas';
import { roundByMethod } from '../../utils/rounding';
import type { FerieYdelse } from './feriePctYdelse';

/**
 * Hvilken ferieydelse lønnen regnes med. «feriegodtgoerelse» gælder fuld uarbejdsdygtighed og al opgørelse i
 * arbejdsdage; «ferietillaeg» gælder delvis uarbejdsdygtighed i måneder. Valget pr. dag ejes af
 * `resolveLoenpakkeFordeling`.
 */
export type Loenpakke = FerieYdelse;

export type Feriegodtgoerelse = Readonly<{ ydelse: 'feriegodtgoerelse'; sats: number }>;
export type Ferietillaeg = Readonly<{ ydelse: 'ferietillaeg'; sats: number }>;
export type Ferieydelse = Feriegodtgoerelse | Ferietillaeg;

const GRUNDSATS_PCT = 12.5;
const GRUNDSATS_MED_SJETTE_FERIEUGE_PCT = 15;
/**
 * Grundsatsen for en offentligt ansat, hvis løn ikke omfatter ferien: timelønnede, og månedslønnede, der i stedet for løn
 * under ferie har valgt feriegodtgørelse. 6. ferieuge er ikke med; den er en selvstændig ydelse.
 */
export const GRUNDSATS_UDEN_LOEN_UNDER_FERIE_PCT = { timeloennet: GRUNDSATS_PCT, feriegodtgoerelseEfterValg: 12 } as const;
/** Det almindelige ferietillæg, som allerede er regnet med i grundsatsen. */
const ALMINDELIGT_FERIETILLAEG_PCT = 1;

/**
 * Der regnes i hele milliontedele af en procent. 1,95 giver så præcis 15,95, og en gemt sats med flere end to
 * decimaler omregnes frem og tilbage uden tab.
 */
const SKALA = 1_000_000;
const tilHele = (pct: number): number => roundByMethod(pct * SKALA, 0, 'halfAwayFromZero');

const grundsats = (retTilSjetteFerieuge: JaNej): number =>
  retTilSjetteFerieuge === 'Ja' ? GRUNDSATS_MED_SJETTE_FERIEUGE_PCT : GRUNDSATS_PCT;

const forskel = (retTilSjetteFerieuge: JaNej): number =>
  tilHele(grundsats(retTilSjetteFerieuge)) - tilHele(ALMINDELIGT_FERIETILLAEG_PCT);

/** Satsen, lønnen regnes med. Uden løn under ferie er det altid den indtastede feriegodtgørelse. */
export const resolveFerieydelse = (input: Readonly<{
  sats: number;
  fuldLoenUnderFerie: JaNej | undefined;
  retTilSjetteFerieuge: JaNej;
  loenpakke: Loenpakke;
}>): Ferieydelse => {
  if (input.fuldLoenUnderFerie !== 'Ja') return { ydelse: 'feriegodtgoerelse', sats: input.sats };
  if (input.loenpakke === 'ferietillaeg') return { ydelse: 'ferietillaeg', sats: input.sats };
  return {
    ydelse: 'feriegodtgoerelse',
    sats: (tilHele(input.sats) + forskel(input.retTilSjetteFerieuge)) / SKALA,
  };
};

/**
 * Feriegodtgørelsen ved løn under ferie, delt op, som den vises for brugeren: grundsatsen og det, ferietillægget afviger
 * fra den ene procent. Summen er altid netop satsen fra {@link resolveFerieydelse}.
 */
export const opdelFeriegodtgoerelse = (
  ferietillaeg: number,
  retTilSjetteFerieuge: JaNej,
): Readonly<{ grundsats: number; forhoejelse: number; sats: number }> => ({
  grundsats: grundsats(retTilSjetteFerieuge),
  forhoejelse: (tilHele(ferietillaeg) - tilHele(ALMINDELIGT_FERIETILLAEG_PCT)) / SKALA,
  sats: resolveFerieydelse({ sats: ferietillaeg, fuldLoenUnderFerie: 'Ja', retTilSjetteFerieuge, loenpakke: 'feriegodtgoerelse' }).sats,
});

/** Det modsatte af {@link resolveFerieydelse}: ferietillægget, der giver netop denne feriegodtgørelse. */
export const ferietillaegFraFeriegodtgoerelse = (sats: number, retTilSjetteFerieuge: JaNej): number =>
  (tilHele(sats) - forskel(retTilSjetteFerieuge)) / SKALA;

/** Kan satsen kun forklares med ret til 6. ferieuge – er den mindst grundsatsen med 6. ferieuge? */
export const erFeriegodtgoerelseMedSjetteFerieuge = (sats: number): boolean =>
  sats >= GRUNDSATS_MED_SJETTE_FERIEUGE_PCT;
