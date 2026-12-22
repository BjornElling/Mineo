import type { ErstatningsopgoerelseValues, JaNej, LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';
import { resolveFerieform, resolveOffentligSjetteFerieuge } from '../../loen/kl/klRegelsaetOpslag';
import type { Ansaettelsesvalg } from '../../loen/loenpakkeregler';
import { resolveOffentligtRegelsaet } from '../../loen/offentligeYdelserForSag';
import {
  formatSjetteFerieugeIndeholdt,
  resolveSatsMedSjetteFerieuge,
  type SjetteFerieugeValg,
} from '../../loen/sjetteFerieuge';
import { resolveFeriesatsSvar } from './eoInputRelevance';

type RetAnsaettelsesforhold = Pick<LoenindkomstAnsaettelsesforhold, 'retTilSjetteFerieuge' | 'harOverenskomst' | 'fuldLoenUnderFerie'>
  & Ansaettelsesvalg;

/**
 * Svaret på «Ret til 6. ferieuge» for ansættelsesforholdet, som feltet viser det.
 *
 * Kun brugerens eget valg gemmes. Uden et valg følger svaret «Overenskomst»: Ja, når ansættelsesforholdet har en
 * overenskomst, ellers Nej. Offentligt ansatte følger {@link resolveOffentligSjetteFerieuge}. Beregningen læser ikke
 * svaret direkte, men {@link laeggesSjetteFerieugeTil}.
 */
export const resolveRetTilSjetteFerieuge = (employment: RetAnsaettelsesforhold): JaNej => {
  const regelsaet = resolveOffentligtRegelsaet(employment);
  return regelsaet === undefined
    ? employment.retTilSjetteFerieuge ?? (employment.harOverenskomst ? 'Ja' : 'Nej')
    : resolveOffentligSjetteFerieuge(regelsaet.omraade, resolveFerieform(employment), employment.retTilSjetteFerieuge).ret;
};

/**
 * Skal de 2,5 % for 6. ferieuge lægges til feriegodtgørelsen? Nej, når overenskomstens fritvalgs- eller SH/SO-sats allerede
 * indeholder dem, uanset et tidligere gemt valg. Ellers følger det retten til ugen.
 */
export const laeggesSjetteFerieugeTil = (employment: RetAnsaettelsesforhold & SjetteFerieugeValg): JaNej =>
  resolveSatsMedSjetteFerieuge(employment) === undefined ? resolveRetTilSjetteFerieuge(employment) : 'Nej';

/**
 * Forklaringen på, at 6. ferieuge ikke er regnet med i feriegodtgørelsen. Tom, når ugen ikke er indeholdt i en sats, og når
 * overenskomstens satser ikke er ansættelsesforholdets satser: ved angivet løn og med tillæg i beløb.
 *
 * `dokument` siger, hvad der er gjort. Uden løn under ferie har brugeren selv skrevet feriegodtgørelsen, så dér påstår
 * dokumentet intet om den; feltets tekst vejleder i stedet.
 */
export const resolveSjetteFerieugeIndeholdtTekst = (
  values: Pick<ErstatningsopgoerelseValues, 'beregnesUdFra'>,
  employment: SjetteFerieugeValg & Ansaettelsesvalg & Pick<LoenindkomstAnsaettelsesforhold, 'fuldLoenUnderFerie' | 'tillaegAngivesSom'>,
  flade: 'felt' | 'dokument',
): string | undefined => {
  if (values.beregnesUdFra !== 'Beregningsperiode' || employment.tillaegAngivesSom === 'beloeb') return undefined;
  const sats = resolveSatsMedSjetteFerieuge(employment);
  if (sats === undefined) return undefined;
  const indeholdt = formatSjetteFerieugeIndeholdt(sats);
  if (resolveFeriesatsSvar(values, employment) === 'Ja') return `${indeholdt} og lægges derfor ikke til feriegodtgørelsen.`;
  return flade === 'felt' ? `${indeholdt} og skal ikke regnes med i feriegodtgørelsen.` : `${indeholdt}.`;
};
