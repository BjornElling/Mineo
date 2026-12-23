/**
 * Satsfelterne og oversigten for de offentlige lønregler i erstatningsopgørelsen: på hvert ansættelsesforhold og ved den
 * angivne løn. Indholdet dannes i `domain/loen/loenpakkeOversigt.ts`; her findes kun de datoer og svar, sagen giver.
 */

import type { StamdataValues } from '../../../schemas/formSchemas';
import { dateToISO, type ISODateString } from '../../../types/branded';
import { parseAarsloenRowInterval } from '../../aarsloen/aarsloenRowInterval';
import { resolveOffentligSatsvisning, type OffentligSatsvisning } from '../../loen/loenpakkeOversigt';
import type { TafCalculationValues } from '../engines/tafCalculationInput';
import { resolveLoenudviklingKilde } from './angivetLoenHelpers';
import { erAngivetLoenLoenudviklingRelevant, erBeregningsperiodeValgt, resolveFuldLoenUnderFerie } from './eoInputRelevance';
import { buildTafRanges } from './indtaegtPerioder';
import { resolveBrugteLoenpakker, resolveLoenpakkeFordeling } from './loenpakke';

type Ansaettelsesforhold = TafCalculationValues['loenindkomstAnsaettelsesforhold'][number];

const senesteDag = (
  values: TafCalculationValues,
  stamdata: Pick<StamdataValues, 'skadedato'>,
  loenraekker: Pick<Ansaettelsesforhold, 'indtaegtsoplysningerTableData' | 'loenperiode'> | undefined,
): ISODateString | undefined => [
  ...buildTafRanges(values, { skadedatoISO: stamdata.skadedato }).map(({ til }) => til),
  ...(loenraekker?.indtaegtsoplysningerTableData ?? []).flatMap((row) => {
    const interval = parseAarsloenRowInterval(row, loenraekker?.loenperiode ?? 'maaned');
    return interval === null ? [] : dateToISO(interval.end) ?? [];
  }),
].sort().at(-1);

/** `undefined`, når kortet ikke har de offentlige satsfelter. */
export const resolveOffentligSatsvisningForKort = (
  values: TafCalculationValues,
  stamdata: Pick<StamdataValues, 'skadedato'>,
  af: Ansaettelsesforhold,
  dato: ISODateString | undefined,
): OffentligSatsvisning | undefined => !erBeregningsperiodeValgt(values) || af.tillaegAngivesSom === 'beloeb'
  ? undefined
  : resolveOffentligSatsvisning(af, {
    dato,
    til: senesteDag(values, stamdata, af),
    svar: resolveFuldLoenUnderFerie(af),
    harLoenudvikling: true,
    loenpakker: resolveBrugteLoenpakker(resolveLoenpakkeFordeling(values)),
  });

/** Ved den angivne løn har kun «Overenskomst» satsfelter. */
export const resolveOffentligSatsvisningVedAngivetLoen = (
  values: TafCalculationValues,
  stamdata: Pick<StamdataValues, 'skadedato'>,
  dato: ISODateString | undefined,
): OffentligSatsvisning | undefined => {
  if (!erAngivetLoenLoenudviklingRelevant(values)) return undefined;
  const [kilde] = resolveLoenudviklingKilde(values);
  return kilde?.loenudviklingBeregningsgrundlag !== 'Overenskomst'
    ? undefined
    : resolveOffentligSatsvisning(kilde, {
      dato,
      til: senesteDag(values, stamdata, undefined),
      svar: kilde.fuldLoenUnderFerie,
      harLoenudvikling: true,
      loenpakker: resolveBrugteLoenpakker(resolveLoenpakkeFordeling(values)),
    });
};

/** Satserne ved en angivet løn må stå tomme (`medReguleringssatser`). */
export const SATSER_VED_ANGIVET_LOEN_TEKST =
  'Satserne bruges kun til at beregne, hvor meget lønnen stiger. Kendes pensionen eller ferietillægget ikke, kan feltet stå tomt.';
