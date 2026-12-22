import type { EoOmlaegning } from './eoOmlaegningTyper';
import { omlaegFeriesatser } from './feriesatsMigrering';
import { omlaegLoenindkomstSatsTabel } from './loenindkomstSatsTabelMigrering';
import { omlaegUarbejdsdygtighed } from './uarbejdsdygtighedMigrering';

/**
 * De omlægninger af en ældre erstatningsopgørelse, der kræver hele den validerede sag. `.eo`-load og den aktive
 * session bruger denne ene kæde, så samme sag ikke kan få to forskellige resultater.
 *
 * Rækkefølgen er bindende: satstabellen læser ansættelsesforholdets faste satser, som de blev gemt, og skal derfor
 * omlægges, før feriesatserne omregnes.
 */
const TRIN: readonly EoOmlaegning[] = [omlaegLoenindkomstSatsTabel, omlaegFeriesatser, omlaegUarbejdsdygtighed];

export const omlaegErstatningsopgoerelse: EoOmlaegning = (input) =>
  TRIN.reduce((resultat, trin) => trin({ ...input, ...resultat }), {
    erstatningsopgoerelse: input.erstatningsopgoerelse,
    rejectedInputs: input.rejectedInputs,
  });
