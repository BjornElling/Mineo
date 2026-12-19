import type { LoenindkomstAnsaettelsesforhold, LoenindkomstSatsRow } from '../../schemas/formSchemas';
import { toISODateString } from '../../types/branded';

/**
 * Testfixtures med angivet løn har tit satserne i de faste satsfelter. Ved angivet løn læses de fra satstabellen
 * (`loenindkomstSatsTabel.ts`), så fixturen får én række, der gælder fra en dato før alle testenes lønrækker og
 * sygedage – samme satser, nu med en dato. Ved «Beregningsperiode» læses tabellen ikke.
 */
export const SATS_TABEL_TEST_START = toISODateString('2005-01-01');

export const satsRaekkerFraFasteSatser = (
  af: Pick<LoenindkomstAnsaettelsesforhold, 'id' | 'feriePct' | 'fritvalgPct' | 'shSoPct' | 'pensionPct'>,
): LoenindkomstSatsRow[] => [{
  id: `${af.id}-satsraekke`,
  dato: SATS_TABEL_TEST_START,
  feriePct: af.feriePct,
  fritvalgPct: af.fritvalgPct,
  shSoPct: af.shSoPct,
  pensionPct: af.pensionPct,
}];

/**
 * Giver hvert ansættelsesforhold uden satsrækker én række med de faste satser (se {@link satsRaekkerFraFasteSatser}).
 * Til fixtures, der bygger hele sagen og kører den ved angivet løn.
 */
export const medSatstabelFraFasteSatser = <T extends Readonly<{
  loenindkomstAnsaettelsesforhold: readonly (Pick<LoenindkomstAnsaettelsesforhold, 'id' | 'feriePct' | 'fritvalgPct' | 'shSoPct' | 'pensionPct'>
    & Readonly<{ loenindkomstSatsTableData: readonly LoenindkomstSatsRow[] }>)[];
}>>(values: T): T => ({
  ...values,
  loenindkomstAnsaettelsesforhold: values.loenindkomstAnsaettelsesforhold.map((af) =>
    af.loenindkomstSatsTableData.length > 0 ? af : { ...af, loenindkomstSatsTableData: satsRaekkerFraFasteSatser(af) }),
});
