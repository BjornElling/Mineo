import type { StandardLoenTableRow } from '../../schemas/formSchemas';
import { FERIE_SATS_FELTNAVN } from './feriePctYdelse';
import { hasIndtastetLoenoplysninger } from '../standardLoen/loenoplysningerInput';

/**
 * ÉT sandt sted for «skal Feriegodtgørelse/-tillæg være udfyldt?» – på BEGGE lønflader. De to skal følges
 * ad: ændres forudsætningen, ændres den begge steder.
 *
 * Et tomt felt er en manglende indtastning, ikke en forkert: ingen rød ring (brugeren har ikke skrevet noget),
 * men en blokerende linje i «Fejl og advarsler» med {@link feriePctManglerBesked}.
 * Ellers regnes et tomt felt stille som 0 %, mens en indtastet `1` giver en advarsel.
 *
 * Kravet gælder, når tre ting er sande:
 * - satserne er i brug – tillæggene angives i procent (Procent eller Overenskomst), ikke som beløb i tabellen;
 * - løntabellen har indtastede beløb;
 * - satsen OPGØRES som feriegodtgørelse.
 *
 * Det tredje er den ene, bevidste forskel mellem fladerne (`feriepenge-begreber-contract.md` regel 2–3):
 * EO omregner ferietillægget til feriegodtgørelse, mens skadelidte er uarbejdsdygtig, så dér er kravet
 * ubetinget. Årsløn regner med den faktiske ydelse: ved fuld løn under ferie er satsen ferietillægget, som kan
 * være 0, så feltet må stå tomt dér.
 */
export type FeriePctKravInput = Readonly<{
  satserErIBrug: boolean;
  loenraekker: readonly StandardLoenTableRow[];
  satsenOpgoeresSomFeriegodtgoerelse: boolean;
}>;

export const erFeriePctPaakraevet = (input: FeriePctKravInput): boolean =>
  input.satserErIBrug
  && input.satsenOpgoeresSomFeriegodtgoerelse
  && hasIndtastetLoenoplysninger(input.loenraekker);

/** Linjen i «Fejl og advarsler» med feltets eget navn, som brugeren ser det. */
export const feriePctManglerBesked = (feltnavn: string = FERIE_SATS_FELTNAVN): string => `${feltnavn} er ikke udfyldt`;
