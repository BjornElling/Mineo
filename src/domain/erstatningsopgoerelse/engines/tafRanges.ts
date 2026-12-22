import type { TafTilstand } from '../../../schemas/formSchemas';
import { getDayAfterIso, maxISO, type IsoRange } from '../../../utils/isoDateHelpers';

/**
 * En TAF-periode med den tilstand, brugeren har angivet for den. `buildTafRanges` danner dem, og de er den ene
 * repræsentation af «hvornår var skadelidte i hvilken tilstand».
 *
 * `tilstand` er `undefined`, så længe brugeren ikke har valgt. Nøglen er påkrævet, så en ren datoperiode ikke kan
 * gå for at være en TAF-periode. Beregningen og dokumenterne får først perioderne, når tilstanden er valgt
 * (`TafRangeMedTilstand`).
 */
export type TafRange = IsoRange & Readonly<{ tilstand: TafTilstand | undefined }>;

export type TafRangeMedTilstand = IsoRange & Readonly<{ tilstand: TafTilstand }>;

/**
 * Lægger overlappende og tilstødende perioder sammen, når tilstanden er ens. Et skift i tilstand er altid en grænse.
 *
 * Perioder med forskellig tilstand kan kun overlappe i en opgørelse, som valideringen spærrer. Den senere beskæres
 * da, så ingen dag ligger i to perioder.
 *
 * Skal kun datoerne bruges – fx fordi et beløb afrundes pr. periode, og tilstanden ikke må ændre det – lægges
 * perioderne sammen med `mergeIsoDateRanges`, der ser bort fra tilstanden.
 */
export const mergeTafRanges = (ranges: readonly TafRange[]): TafRange[] => {
  const sorted = [...ranges].sort((a, b) => a.fra.localeCompare(b.fra) || a.til.localeCompare(b.til));
  const merged: TafRange[] = [];
  for (const range of sorted) {
    const forrige = merged.at(-1);
    if (forrige === undefined) {
      merged.push({ ...range });
      continue;
    }
    const naesteDag = getDayAfterIso(forrige.til);
    if (range.tilstand === forrige.tilstand && range.fra <= naesteDag) {
      merged[merged.length - 1] = { ...forrige, til: maxISO(forrige.til, range.til) };
      continue;
    }
    const fra = maxISO(range.fra, naesteDag);
    if (fra <= range.til) merged.push({ ...range, fra });
  }
  return merged;
};

/**
 * Indsnævrer til perioder med valgt tilstand. En manglende tilstand spærrer opgørelsen i validatoren, så når
 * beregningen den alligevel, er det en programfejl og ikke en manglende indtastning.
 */
export const kraevTafTilstand = (ranges: readonly TafRange[]): readonly TafRangeMedTilstand[] =>
  ranges.map(({ fra, til, tilstand }) => {
    if (tilstand === undefined) throw new Error(`TAF-perioden ${fra} – ${til} har ingen tilstand`);
    return { fra, til, tilstand };
  });
