import { persistedDataVersionsBefore } from '../config/persistenceVersion';
import { FERIE_PCT_MAKS, FERIEGODTGOERELSE_MIN_PCT } from '../domain/loen/feriePctYdelse';
import {
  erFeriegodtgoerelseMedSjetteFerieuge,
  ferietillaegFraFeriegodtgoerelse,
} from '../domain/loen/ferieydelse';
import type { PersistedLoenindkomstAnsaettelsesforhold } from '../schemas/formSchemas';
import { TILLAEG_ANGIVES_SOM } from '../types/loen';
import type { EoOmlaegning } from './eoOmlaegningTyper';

/**
 * Kildeversionerne, hvor feriesatsen ved løn under ferie blev angivet som en feriegodtgørelse.
 *
 * Omlægningen styres KUN af kildens version, aldrig af værdierne: i en nyere fil er en sats på 12 % eller mere en fejl,
 * som brugeren skal se, og et ferietillæg ville blive omregnet to gange.
 */
const VERSIONS_BEFORE_FERIETILLAEG = persistedDataVersionsBefore('3.19');

/** Satser over feltets loft var røde og er det fortsat; de bliver stående og bestemmer ikke, hvordan resten omregnes. */
const erGemtFeriegodtgoerelse = (sats: number | undefined): sats is number =>
  sats !== undefined && sats >= FERIEGODTGOERELSE_MIN_PCT && sats <= FERIE_PCT_MAKS;

const omlaegAnsaettelsesforhold = (
  af: PersistedLoenindkomstAnsaettelsesforhold,
): PersistedLoenindkomstAnsaettelsesforhold => {
  if (af.fuldLoenUnderFerie !== 'Ja') return af;

  // Med tillæg i beløb er rækkernes satser brugerens egne og omregnes ikke. I procent er rækkerne samme sats som det
  // faste felt fra en senere dato. Den første række er dér en låst kopi af feltet, som ikke gemmes i nye filer.
  const raekkerneFoelgerFeltet = af.tillaegAngivesSom !== TILLAEG_ANGIVES_SOM.BELOEB;
  const raekker = raekkerneFoelgerFeltet
    ? af.loenudviklingManuelTableData.map((row, index) => (index === 0 ? { ...row, feriepenge: undefined } : row))
    : af.loenudviklingManuelTableData;

  const gemteSatser = [af.feriePct, ...(raekkerneFoelgerFeltet ? raekker.map((row) => row.feriepenge) : [])]
    .filter(erGemtFeriegodtgoerelse);
  if (gemteSatser.length === 0) return { ...af, loenudviklingManuelTableData: raekker };

  // Valget gælder hele kortet. Er blot én sats under 15 %, kan kun Nej bevare alle satserne.
  const retTilSjetteFerieuge = gemteSatser.every(erFeriegodtgoerelseMedSjetteFerieuge) ? 'Ja' : 'Nej';
  const omregn = (sats: number | undefined): number | undefined =>
    erGemtFeriegodtgoerelse(sats) ? ferietillaegFraFeriegodtgoerelse(sats, retTilSjetteFerieuge) : sats;
  return {
    ...af,
    retTilSjetteFerieuge,
    feriePct: omregn(af.feriePct),
    loenudviklingManuelTableData: raekkerneFoelgerFeltet
      ? raekker.map((row) => ({ ...row, feriepenge: omregn(row.feriepenge) }))
      : raekker,
  };
};

/**
 * Omlægger en ældre sags feriesatser ved løn under ferie fra feriegodtgørelse til ferietillæg, så sagen regnes med
 * samme sats som før (12,5 % bliver til ferietillæg på 1 % uden ret til 6. ferieuge).
 *
 * - Undtagelse: Indeholder en privat overenskomst selv betalingen for 6. ferieuge, var ugen talt med to gange i en sats på
 *   15 %. Den regnes nu med 12,5 %, og kravet falder uden besked (udviklerens afgørelse).
 * - En sats under 12 % er allerede et ferietillæg og bevares. Har kortet ingen sats på 12 % eller mere, gemmes der
 *   intet valg om 6. ferieuge, for filen siger intet om det.
 * - Det gemte svar på «Fuld løn under ferie» gælder, også når det er skjult ved angivet løn, så et senere skift til
 *   «Beregningsperiode» giver det samme som før.
 * - Satstabellen ved angivet løn og en afvist indtastning i sessionen røres ikke.
 */
export const omlaegFeriesatser: EoOmlaegning = ({ sourceVersion, erstatningsopgoerelse: eo, rejectedInputs }) => ({
  erstatningsopgoerelse: VERSIONS_BEFORE_FERIETILLAEG.has(sourceVersion)
    ? { ...eo, loenindkomstAnsaettelsesforhold: eo.loenindkomstAnsaettelsesforhold.map(omlaegAnsaettelsesforhold) }
    : eo,
  rejectedInputs,
});
