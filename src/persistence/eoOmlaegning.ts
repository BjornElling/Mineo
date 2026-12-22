import { omlaegAarsloenArbejdsgiver, omlaegArbejdsgiver } from './arbejdsgiverMigrering';
import type { EoOmlaegning, SagsOmlaegning } from './eoOmlaegningTyper';
import { omlaegFeriesatser } from './feriesatsMigrering';
import { omlaegLoenindkomstSatsTabel } from './loenindkomstSatsTabelMigrering';
import { omlaegUarbejdsdygtighed } from './uarbejdsdygtighedMigrering';

/**
 * De omlægninger af en ældre erstatningsopgørelse, der kræver hele den validerede sag.
 *
 * Rækkefølgen er bindende: satstabellen læser ansættelsesforholdets faste satser, som de blev gemt, og skal derfor
 * omlægges, før feriesatserne omregnes.
 */
const TRIN: readonly EoOmlaegning[] = [omlaegLoenindkomstSatsTabel, omlaegFeriesatser, omlaegUarbejdsdygtighed, omlaegArbejdsgiver];

export const omlaegErstatningsopgoerelse: EoOmlaegning = (input) =>
  TRIN.reduce((resultat, trin) => trin({ ...input, ...resultat }), {
    erstatningsopgoerelse: input.erstatningsopgoerelse,
    rejectedInputs: input.rejectedInputs,
  });

/**
 * Alle omlægninger, der sker efter sektionsvalideringen. `.eo`-load og den aktive session bruger denne ene kæde, så samme
 * sag ikke kan få to forskellige resultater. Den hører ikke hjemme i sektionsadapteren (`persistedLoadAdapter.ts`), for den
 * kræver overenskomstlisten, som minProcesrente ikke må hente.
 */
export const omlaegSag: SagsOmlaegning = ({ sourceVersion, erstatningsopgoerelse, aarsloen, stamdata, rejectedInputs }) => {
  const eo = erstatningsopgoerelse && omlaegErstatningsopgoerelse({ sourceVersion, erstatningsopgoerelse, stamdata, rejectedInputs });
  return {
    erstatningsopgoerelse: eo?.erstatningsopgoerelse,
    aarsloen: aarsloen && omlaegAarsloenArbejdsgiver(aarsloen, sourceVersion),
    rejectedInputs: eo?.rejectedInputs ?? rejectedInputs,
  };
};
