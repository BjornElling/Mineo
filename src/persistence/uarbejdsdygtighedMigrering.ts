import { persistedDataVersionsBefore } from '../config/persistenceVersion';
import { isTafRowEmpty } from '../domain/erstatningsopgoerelse/helpers/rowEmpty';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM } from '../domain/erstatningsopgoerelse/helpers/tafBeregningsenhed';
import { deserializeFieldAddress, type SerializedFieldAddress } from '../inputCore/fieldAddress';
import type { RejectedInputs } from '../inputCore/settledInput';
import type { TafPeriodeRow } from '../schemas/formSchemas';
import type { EoOmlaegningInput, EoOmlaegningResultat } from './eoOmlaegningTyper';

/**
 * Kildeversionerne fra før TAF-perioderne fik en «Tilstand».
 *
 * Omlægningen styres KUN af kildens version, aldrig af værdierne: i en nyere fil betyder en manglende tilstand, at
 * brugeren endnu ikke har valgt, og den skal blive ved med at mangle.
 */
const VERSIONS_BEFORE_TAF_TILSTAND = persistedDataVersionsBefore('3.19');

/** TAF-rækker, hvor sessionen gemmer en afvist indtastning; de har indhold, selv om alle canonical felter er tomme. */
const raekkerMedAfvistIndtastning = (
  rejectedInputs: RejectedInputs | undefined,
  loeseDageVises: boolean,
): ReadonlySet<string> =>
  new Set(Object.keys(rejectedInputs ?? {}).flatMap((adresse) => {
    const felt = deserializeFieldAddress(adresse as SerializedFieldAddress);
    if (felt?.section !== 'erstatningsopgoerelse') return [];
    if (felt.field === 'loseFeriedage' && !loeseDageVises) return [];
    return felt.path.flatMap((trin) => (trin.kind === 'entity' && trin.collection === 'tafPerioder' ? [trin.entityId] : []));
  }));

/**
 * Omlægger en ældre sag til tilstande i TAF-perioden: hver eksisterende TAF-række bliver «Uarbejdsdygtig», også en
 * ufuldstændig. Det sker tavst; sagen regnes som før.
 *
 * En helt tom række er tabellens pladsholder og ikke en periode. Den får ingen tilstand, for så ville den fremstå
 * som en påbegyndt række, der mangler datoer. Det samme gælder en række, hvis eneste indhold er løse feriedage, når
 * sagen opgøres i måneder: dagene er skjult og uden virkning, så rækken står tom for brugeren.
 */
export const omlaegUarbejdsdygtighed = (input: EoOmlaegningInput): EoOmlaegningResultat => {
  const { erstatningsopgoerelse: eo, rejectedInputs } = input;
  if (!VERSIONS_BEFORE_TAF_TILSTAND.has(input.sourceVersion)) return { erstatningsopgoerelse: eo, rejectedInputs };
  const loeseDageVises = computeTafBeregningsenhed(eo) === TAF_BEREGNES_SOM.ARBEJDSDAGE;
  const afvist = raekkerMedAfvistIndtastning(rejectedInputs, loeseDageVises);
  const staarTom = (row: TafPeriodeRow): boolean =>
    isTafRowEmpty(loeseDageVises ? row : { ...row, loseFeriedage: undefined }) && !afvist.has(row.id);
  return {
    erstatningsopgoerelse: {
      ...eo,
      tafPerioder: eo.tafPerioder.map((row) =>
        staarTom(row) ? row : { ...row, tilstand: 'uarbejdsdygtig' as const }),
    },
    rejectedInputs,
  };
};
