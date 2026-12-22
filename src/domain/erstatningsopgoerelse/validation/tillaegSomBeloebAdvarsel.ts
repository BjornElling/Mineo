import type { ErstatningsopgoerelseValues } from '../../../schemas/formSchemas';
import type { ISODateString } from '../../../types/branded';
import { TILLAEG_ANGIVES_SOM } from '../../../types/loen';
import { hasIndtastetLoenoplysninger } from '../../standardLoen/loenoplysningerInput';
import { erBeregningsperiodeValgt, erTabtArbejdsfortjenesteSektionAktiv, resolveFuldLoenUnderFerie } from '../helpers/eoInputRelevance';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM } from '../helpers/tafBeregningsenhed';
import { clampTafRow, resolveTafConstraintBounds, type TafConstraintSource } from './tafPeriodConstraints';

export const TILLAEG_SOM_BELOEB_VED_DELVIS_MESSAGE = 'Tillæggene er angivet som beløb. Programmet kan derfor ikke fjerne '
  + 'feriegodtgørelsen, når skadelidte er delvist uarbejdsdygtig. Angiv tillæggene i procent, hvis beløbene indeholder '
  + 'feriegodtgørelse.';

/**
 * De ansættelsesforhold, hvor feriegodtgørelsen kan stå i et beløb, programmet ikke kan skille ad. Kun i måneder og kun,
 * når en delvis periode faktisk beregnes: i arbejdsdage og ved fuld uarbejdsdygtighed skal feriegodtgørelsen ikke fjernes.
 * Beregningen er uændret; advarslen beder brugeren tage stilling.
 */
export const resolveTillaegSomBeloebVedDelvis = (
  values: TafConstraintSource & Pick<
    ErstatningsopgoerelseValues,
    | 'kravPaaTabtArbejdsfortjeneste' | 'beregnesUdFra' | 'tafBeregningsperiodeFra' | 'tafBeregningsperiodeTil'
    | 'loenindkomstAnsaettelsesforhold' | 'tafPerioder'
  >,
  context: Readonly<{ skadedatoISO: ISODateString | undefined }>,
): ReadonlySet<string> => {
  if (!erTabtArbejdsfortjenesteSektionAktiv(values) || !erBeregningsperiodeValgt(values)
    || computeTafBeregningsenhed(values) !== TAF_BEREGNES_SOM.MAANEDER) return new Set();
  const bounds = resolveTafConstraintBounds(values, context);
  const harDelvisPeriode = values.tafPerioder.some((row) =>
    row.tilstand === 'delvist-uarbejdsdygtig' && clampTafRow(row, bounds) !== null);
  if (!harDelvisPeriode) return new Set();
  return new Set(values.loenindkomstAnsaettelsesforhold
    .filter((af) => af.tillaegAngivesSom === TILLAEG_ANGIVES_SOM.BELOEB && resolveFuldLoenUnderFerie(af) === 'Ja'
      && hasIndtastetLoenoplysninger(af.indtaegtsoplysningerTableData ?? []))
    .map((af) => af.id));
};
