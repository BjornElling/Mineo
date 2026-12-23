/**
 * Hvor mangler svaret på «Arbejdsgiver» eller «Offentligt område»?
 *
 * Uden svaret kan programmet ikke vide, om tillæggene beregnes hver for sig eller oven på hinanden. Det er en manglende
 * indtastning: ingen rød ring, men en blokerende linje. Kravet gælder kun, hvor svaret ændrer et beløb.
 */

import { resolveSfggSource } from '../engines/sfggKilde';
import type { TafCalculationValues } from '../engines/tafCalculationInput';
import { resolveGaeldendeLoenregler } from '../../loen/loenpakkeregler';
import { manglendeLoenregelsvarBesked, type Loenregelsvarfelt } from '../../loen/loenregelsvar';
import { hasIndtastetLoenoplysninger } from '../../standardLoen/loenoplysningerInput';
import { EO_ANGIVET_LOEN_ID } from './angivetLoenHelpers';
import { erAngivetLoenLoenudviklingRelevant, erBeregningsperiodeValgt, erTabtArbejdsfortjenesteSektionAktiv } from './eoInputRelevance';
import { erLoenindkomstSatsTabelAktiv } from './loenindkomstSatsTabel';
import { shouldRequireSygeferiegodtgoerelseInput } from './sygeferiegodtgoerelseEligibility';

export type ManglendeLoenregelsvar = Readonly<{
  /** Ansættelsesforholdets id eller {@link EO_ANGIVET_LOEN_ID}. */
  ejerId: string;
  felt: Loenregelsvarfelt;
  besked: string;
}>;

type Ansaettelsesforhold = TafCalculationValues['loenindkomstAnsaettelsesforhold'][number];

/** Kun en privat ansat får arbejdsgiverpension af sygeferiegodtgørelsen. Svaret ændrer den derfor, også uden lønrækker. */
const harPensionAfSygeferiegodtgoerelse = (values: TafCalculationValues, af: Ansaettelsesforhold): boolean => {
  if (af.tillaegAngivesSom === 'beloeb' || !shouldRequireSygeferiegodtgoerelseInput(values, af)) return false;
  const sfggRow = values.sfggAnsaettelsesforhold.find((row) => row.ansaettelsesforholdId === af.id);
  if (resolveSfggSource(sfggRow, af).kind === 'ingen') return false;
  const pensionssatser = erLoenindkomstSatsTabelAktiv(values.beregnesUdFra)
    ? (af.loenindkomstSatsTableData ?? []).map(({ pensionPct }) => pensionPct)
    : [af.pensionPct];
  return pensionssatser.some((sats) => (sats ?? 0) > 0);
};

/** Med tillæg i beløb bruges reglerne kun til at regne en manuel lønudvikling ud. */
const brugerReglerne = (values: TafCalculationValues, af: Ansaettelsesforhold): boolean =>
  (hasIndtastetLoenoplysninger(af.indtaegtsoplysningerTableData ?? [])
    && (af.tillaegAngivesSom !== 'beloeb'
      || (erBeregningsperiodeValgt(values) && af.loenudviklingBeregningsgrundlag === 'Manuelt angivet')))
  || harPensionAfSygeferiegodtgoerelse(values, af);

export const findManglendeLoenregelsvarFor = (
  values: TafCalculationValues,
  af: Ansaettelsesforhold,
): ManglendeLoenregelsvar | undefined => {
  if (!erTabtArbejdsfortjenesteSektionAktiv(values) || !brugerReglerne(values, af)) return undefined;
  const regler = resolveGaeldendeLoenregler(af);
  return regler.slags === 'mangler'
    ? { ejerId: af.id, felt: regler.felt, besked: manglendeLoenregelsvarBesked(regler.felt, af.navnPaaArbejdssted) }
    : undefined;
};

export const findManglendeLoenregelsvar = (values: TafCalculationValues): readonly ManglendeLoenregelsvar[] => {
  const paaKortene = (values.loenindkomstAnsaettelsesforhold ?? [])
    .flatMap((af) => findManglendeLoenregelsvarFor(values, af) ?? []);
  const angivet = values.eoAngivetLoenLoenudvikling;
  // Satserne i den manuelle lønudvikling er det eneste ved en angivet løn, som svaret kan ændre uden en overenskomst.
  if (!erAngivetLoenLoenudviklingRelevant(values) || angivet.loenudviklingBeregningsgrundlag !== 'Manuelt angivet') return paaKortene;
  const regler = resolveGaeldendeLoenregler({ ...angivet, harOverenskomst: false });
  return regler.slags === 'mangler'
    ? [...paaKortene, { ejerId: EO_ANGIVET_LOEN_ID, felt: regler.felt, besked: manglendeLoenregelsvarBesked(regler.felt) }]
    : paaKortene;
};
