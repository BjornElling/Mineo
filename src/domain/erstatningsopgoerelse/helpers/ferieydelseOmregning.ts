import type { ErstatningsopgoerelseValues, LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';
import { formatAsAmount } from '../../../utils/formatUtils';
import { erOffentligtLoenreguleret, type OffentligLoenejer } from '../../loen/offentligeYdelserForSag';
import { opdelFeriegodtgoerelse } from '../../loen/ferieydelse';
import { vurderEoFeriesats } from '../validation/loenindkomstSatsAssessment';
import { formatPercentFixed2 } from './eoSharedUtils';
import { omregnesFeriesats, resolveAnvendtFeriesats, type FerieydelseAnsaettelsesforhold } from './loenpakke';
import { laeggesSjetteFerieugeTil } from './retTilSjetteFerieuge';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM } from './tafBeregningsenhed';

const forhoejelseTekst = (forhoejelse: number): string =>
  forhoejelse === 0 ? '' : ` ${forhoejelse > 0 ? '+' : '-'} ${formatAsAmount(Math.abs(forhoejelse), 2)} %`;

/**
 * Linjen under satsfeltet: hvad programmet gør ved det indtastede ferietillæg (`feriepenge-begreber-contract.md` §2b).
 *
 * Tom, når satsen ikke omregnes, mangler eller er rød – en ugyldig sats må ikke forklares som et resultat. Opgøres der i
 * arbejdsdage, er satsen den samme i begge tilstande; der må linjen ikke påstå, at tilstanden skifter den.
 *
 * Hos offentligt ansatte beregnes feriegodtgørelsen og forhøjelsen af hver sit grundlag, så satserne kan ikke lægges sammen.
 * De står linje for linje i «Sådan beregnes lønnen».
 */
export const resolveFerieydelseOmregningTekst = (
  values: Pick<
    ErstatningsopgoerelseValues,
    'beregnesUdFra' | 'tafBeregningsperiodeFra' | 'tafBeregningsperiodeTil' | 'loenindkomstAnsaettelsesforhold'
  >,
  af: FerieydelseAnsaettelsesforhold & Pick<LoenindkomstAnsaettelsesforhold, 'feriePct'> & OffentligLoenejer,
): string | undefined => {
  if (!omregnesFeriesats(af, values.beregnesUdFra) || erOffentligtLoenreguleret(af)) return undefined;
  const ferietillaeg = resolveAnvendtFeriesats(af, values.beregnesUdFra, 'ferietillaeg');
  if (ferietillaeg === undefined || vurderEoFeriesats(ferietillaeg, 'Ja', false)?.kind === 'deviation') return undefined;

  const { grundsats, forhoejelse, sats } = opdelFeriegodtgoerelse(ferietillaeg, laeggesSjetteFerieugeTil(af));
  const sum = forhoejelse === 0 ? '' : ` = ${formatPercentFixed2(sats)}`;
  const feriegodtgoerelse = `${formatPercentFixed2(grundsats)}${forhoejelseTekst(forhoejelse)}${sum} feriegodtgørelse`;
  return computeTafBeregningsenhed(values) === TAF_BEREGNES_SOM.MAANEDER
    ? `Uarbejdsdygtig: ${feriegodtgoerelse}. Delvist uarbejdsdygtig: ${formatPercentFixed2(ferietillaeg)} ferietillæg.`
    : `Uarbejdsdygtig og delvist uarbejdsdygtig: ${feriegodtgoerelse}.`;
};
