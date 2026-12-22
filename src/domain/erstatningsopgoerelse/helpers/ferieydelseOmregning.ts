import type { ErstatningsopgoerelseValues, LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';
import { formatAsAmount } from '../../../utils/formatUtils';
import type { ISODateString } from '../../../types/branded';
import type { Loenpakke } from '../../loen/ferieydelse';
import {
  erOffentligtLoenreguleret,
  offentligeSatserFraOpslag,
  resolveYdelserForSag,
  type OffentligLoenejer,
} from '../../loen/offentligeYdelserForSag';
import { opdelFeriegodtgoerelse } from '../../loen/ferieydelse';
import { vurderEoFeriesats } from '../validation/loenindkomstSatsAssessment';
import { formatPercentFixed2 } from './eoSharedUtils';
import { omregnesFeriesats, resolveAnvendtFeriesats, type FerieydelseAnsaettelsesforhold } from './loenpakke';
import { laeggesSjetteFerieugeTil } from './retTilSjetteFerieuge';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM } from './tafBeregningsenhed';

/** Feriesatserne på datoen, som beregningen bruger dem. Tom, når en sats mangler, eller ferietillægget er ophørt. */
const resolveOffentligeFeriesatser = (
  af: OffentligLoenejer,
  dato: ISODateString | undefined,
): Readonly<{ ferietillaeg: number; feriegodtgoerelse: number }> | undefined => {
  if (dato === undefined) return undefined;
  const feriesats = (loenpakke: Loenpakke): number | undefined => {
    const opslag = resolveYdelserForSag(af, dato, loenpakke, 'Ja');
    const satser = opslag === null ? null : offentligeSatserFraOpslag(opslag);
    return satser?.feriePct;
  };
  const [ferietillaeg, feriegodtgoerelse] = [feriesats('ferietillaeg'), feriesats('feriegodtgoerelse')];
  return ferietillaeg === undefined || feriegodtgoerelse === undefined || ferietillaeg === 0
    ? undefined
    : { ferietillaeg, feriegodtgoerelse };
};

const forhoejelseTekst = (forhoejelse: number): string =>
  forhoejelse === 0 ? '' : ` ${forhoejelse > 0 ? '+' : '-'} ${formatAsAmount(Math.abs(forhoejelse), 2)} %`;

/**
 * Linjen under satsfeltet: hvad programmet gør ved det indtastede ferietillæg (`feriepenge-begreber-contract.md` §2b).
 *
 * Tom, når satsen ikke omregnes, mangler eller er rød – en ugyldig sats må ikke forklares som et resultat. Opgøres der i
 * arbejdsdage, er satsen den samme i begge tilstande; der må linjen ikke påstå, at tilstanden skifter den.
 *
 * En offentligt ansats satser slås op på `dato`. Følger feriegodtgørelsen den dag ikke grundsatsen og forhøjelsen, står kun
 * resultatet.
 */
export const resolveFerieydelseOmregningTekst = (
  values: Pick<
    ErstatningsopgoerelseValues,
    'beregnesUdFra' | 'tafBeregningsperiodeFra' | 'tafBeregningsperiodeTil' | 'loenindkomstAnsaettelsesforhold'
  >,
  af: FerieydelseAnsaettelsesforhold & Pick<LoenindkomstAnsaettelsesforhold, 'feriePct'> & OffentligLoenejer,
  dato: ISODateString | undefined,
): string | undefined => {
  if (!omregnesFeriesats(af, values.beregnesUdFra)) return undefined;
  const offentlige = erOffentligtLoenreguleret(af) ? resolveOffentligeFeriesatser(af, dato) : undefined;
  const ferietillaeg = erOffentligtLoenreguleret(af)
    ? offentlige?.ferietillaeg
    : resolveAnvendtFeriesats(af, values.beregnesUdFra, 'ferietillaeg');
  if (ferietillaeg === undefined || vurderEoFeriesats(ferietillaeg, 'Ja')?.kind === 'deviation') return undefined;

  const { grundsats, forhoejelse, sats } = opdelFeriegodtgoerelse(ferietillaeg, laeggesSjetteFerieugeTil(af));
  const sum = forhoejelse === 0 ? '' : ` = ${formatPercentFixed2(sats)}`;
  const feriegodtgoerelse = offentlige !== undefined && offentlige.feriegodtgoerelse !== sats
    ? `${formatPercentFixed2(offentlige.feriegodtgoerelse)} feriegodtgørelse`
    : `${formatPercentFixed2(grundsats)}${forhoejelseTekst(forhoejelse)}${sum} feriegodtgørelse`;
  return computeTafBeregningsenhed(values) === TAF_BEREGNES_SOM.MAANEDER
    ? `Uarbejdsdygtig: ${feriegodtgoerelse}. Delvist uarbejdsdygtig: ${formatPercentFixed2(ferietillaeg)} ferietillæg.`
    : `Uarbejdsdygtig og delvist uarbejdsdygtig: ${feriegodtgoerelse}.`;
};
