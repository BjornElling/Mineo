/**
 * Det årlige fritvalgsbidrag i den forventede løn.
 *
 * Offentligt ansatte får fra 1. januar 2027 et årligt fritvalgsbidrag, der afløser 6. ferieuge. Bidraget indgår i den faktiske
 * løn, efterhånden som det optjenes. «Overenskomst» og «Manuelt angivet» regulerer med hele lønpakken og har derfor bidraget
 * med. De øvrige former regulerer med en procent, der ikke kender det. Uden et tillæg her ville fradraget stige og kravet
 * falde, alene fordi bidraget blev indført.
 *
 * Tillægget er lønpakkens ændring på reguleringsdatoen, når kun bidraget og 6. ferieuge skifter. Alle andre satser står fast.
 */

import type { LoenindkomstAnsaettelsesforhold } from '../../../../schemas/formSchemas';
import type { ISODateString } from '../../../../types/branded';
import { getDayBeforeIso } from '../../../../utils/isoDateHelpers';
import { round2 } from '../../../../utils/roundingShortcuts';
import { resolveOffentligeSkaeringsdatoer } from '../../../loen/offentligeYdelserForSag';
import type { IsoRange } from '../../helpers/indtaegtPerioder';
import type { LoenudviklingStrategi } from './reguleringForm';

export type Fritvalgsbidragstrin = Readonly<IsoRange & {
  /** Lønpakkens ændring i procent med to decimaler, som den vises. */
  pct: number;
}>;

/** Tomt, når bidraget intet ændrer i perioden. Ellers dækker trinnene hele TAF-perioden. */
export const buildFritvalgsbidragsforloeb = ({ ansaettelsesforhold, strategi, tafRanges, loenMedBidragPaa }: Readonly<{
  ansaettelsesforhold: LoenindkomstAnsaettelsesforhold;
  strategi: LoenudviklingStrategi;
  tafRanges: readonly IsoRange[];
  /** Lønnen med reguleringsdatoens satser og bidraget på dagen; uden dag er bidraget også reguleringsdatoens. */
  loenMedBidragPaa: (dato?: ISODateString) => number;
}>): readonly Fritvalgsbidragstrin[] => {
  // Med tillæg i beløb kender programmet ikke ydelserne bag, hverken før eller efter skaden.
  if (strategi === 'overenskomst' || strategi === 'manual' || ansaettelsesforhold.tillaegAngivesSom === 'beloeb') return [];
  const loen = loenMedBidragPaa();
  if (loen <= 0) return [];
  const trin = tafRanges.flatMap(({ fra, til }) => {
    const starts = [fra, ...resolveOffentligeSkaeringsdatoer(ansaettelsesforhold, fra, til)];
    return starts.reduce<Fritvalgsbidragstrin[]>((samlet, start, index) => {
      const naeste = starts[index + 1];
      const slut = naeste === undefined ? til : getDayBeforeIso(naeste);
      const pct = round2((loenMedBidragPaa(start) / loen - 1) * 100);
      const forrige = samlet.at(-1);
      if (forrige?.pct === pct) samlet[samlet.length - 1] = { ...forrige, til: slut };
      else samlet.push({ fra: start, til: slut, pct });
      return samlet;
    }, []);
  });
  return trin.some(({ pct }) => pct !== 0) ? trin : [];
};
