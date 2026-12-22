/**
 * Hvilke indtægtskilder findes i beregningsperioden?
 *
 * Spørgsmålet stilles af kontroller og visninger, som kører uden for den spærrede beregning. Svaret afhænger af
 * beløbene i rækkerne og ikke af satserne, så det skal også kunne gives, når en offentlig sats mangler. Funktionerne her
 * er derfor de eneste, der må regne en offentligt ansats rækker uden overenskomstens satser, og de afleverer aldrig et beløb.
 */

import type { ISODateString } from '../../../types/branded';
import type { TafCalculationValues } from '../engines/tafCalculationInput';
import { buildIncomeForBeregningsperiode, type IsoRange } from './indtaegtPerioder';
import { manglerLoenraekkerneSatser } from './offentligeSatsmangler';

/** Ansættelsesforholdene, hvis lønrækker har dage med en ukendt offentlig sats. Deres løn kan ikke regnes. */
export const resolveAnsaettelserMedSatsmangel = (values: TafCalculationValues): ReadonlySet<string> =>
  new Set((values.loenindkomstAnsaettelsesforhold ?? [])
    .filter((af) => manglerLoenraekkerneSatser(values, af))
    .map(({ id }) => id));

export type Indkomstforekomst = Readonly<{
  /** Ansættelsesforhold med samlet positiv løn i perioden. */
  arbejdsgivere: ReadonlySet<string>;
  harOffentligeYdelser: boolean;
  harNegativKilde: boolean;
}>;

export const resolveIndkomstforekomst = (
  values: TafCalculationValues,
  beregningsperiode: IsoRange,
  skadedato?: ISODateString,
): Indkomstforekomst => {
  const udenSatser = resolveAnsaettelserMedSatsmangel(values);
  const income = buildIncomeForBeregningsperiode(udenSatser.size === 0 ? values : {
    ...values,
    loenindkomstAnsaettelsesforhold: values.loenindkomstAnsaettelsesforhold.map((af) => (
      udenSatser.has(af.id) ? { ...af, harOverenskomst: false, arbejdsgiver: undefined } : af)),
  }, beregningsperiode, { skadedato });
  return {
    arbejdsgivere: new Set(income.employers.map(({ id }) => id)),
    harOffentligeYdelser: income.benefits.length > 0,
    harNegativKilde: income.negativeSources.length > 0,
  };
};
