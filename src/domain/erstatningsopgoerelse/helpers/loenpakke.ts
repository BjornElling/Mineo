import type { ErstatningsopgoerelseValues, LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';
import type { Beregningsmetode } from '../../../schemas/formSchemas/enumSchemas';
import type { ISODateString } from '../../../types/branded';
import type { IsoRange } from '../../../utils/isoDateHelpers';
import { resolveFerieydelse, type Loenpakke } from '../../loen/ferieydelse';
import { erFeriesatsBrugerens } from '../../loen/loenpakkeregler';
import { offentligeSatserFraOpslag, resolveYdelserForSag } from '../../loen/offentligeYdelserForSag';
import { mergeIsoDateRanges } from '../engines/isoRangeAlgebra';
import { mergeTafRanges } from '../engines/tafRanges';
import { buildClampedTafRanges, resolveTafEoPeriodeBounds } from '../validation/tafPeriodConstraints';
import { resolveFeriesatsSvar } from './eoInputRelevance';
import { laeggesSjetteFerieugeTil } from './retTilSjetteFerieuge';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM } from './tafBeregningsenhed';

export type FerieydelseAnsaettelsesforhold = Pick<
  LoenindkomstAnsaettelsesforhold,
  'fuldLoenUnderFerie' | 'retTilSjetteFerieuge' | 'harOverenskomst' | 'overenskomstId' | 'loenPaaHelligdage' | 'tillaegAngivesSom'
>;

/**
 * Omregnes ansættelsesforholdets feriesats efter tilstanden? Ja, når den indtastede sats er et ferietillæg
 * (`resolveFeriesatsSvar`). Satstabellen ved angivet løn og den manuelle lønudvikling med tillæg i beløb indeholder
 * brugerens egne satser og omregnes aldrig.
 */
export const omregnesFeriesats = (
  af: Pick<FerieydelseAnsaettelsesforhold, 'fuldLoenUnderFerie' | 'tillaegAngivesSom'>,
  beregnesUdFra: Beregningsmetode | undefined,
): boolean =>
  resolveFeriesatsSvar({ beregnesUdFra }, af) === 'Ja';

/** Kortets feriesats på datoen: den skrevne eller for en offentligt ansat den valgte gruppes. */
export const resolveKortetsFeriePct = (af: LoenindkomstAnsaettelsesforhold, dato: ISODateString | undefined): number | undefined => {
  if (dato === undefined || erFeriesatsBrugerens(af)) return af.feriePct;
  const opslag = resolveYdelserForSag(af, dato, 'ferietillaeg', af.fuldLoenUnderFerie);
  return opslag === null ? af.feriePct : offentligeSatserFraOpslag(opslag)?.feriePct;
};

/**
 * ENESTE vej fra en indtastet feriesats på et ansættelsesforhold – det faste felt eller en række i den manuelle
 * lønudvikling – til den sats, der regnes med (`domain/eo-raw-feriesats-boundary`). Et tomt felt forbliver tomt.
 */
export const anvendtFeriesats = (
  af: FerieydelseAnsaettelsesforhold,
  beregnesUdFra: Beregningsmetode | undefined,
  sats: number | undefined,
  loenpakke: Loenpakke,
): number | undefined => sats === undefined ? undefined : resolveFerieydelse({
  sats,
  fuldLoenUnderFerie: omregnesFeriesats(af, beregnesUdFra) ? 'Ja' : 'Nej',
  retTilSjetteFerieuge: laeggesSjetteFerieugeTil(af),
  loenpakke,
}).sats;

/** {@link anvendtFeriesats} for kortets faste felt. */
export const resolveAnvendtFeriesats = (
  af: FerieydelseAnsaettelsesforhold & Pick<LoenindkomstAnsaettelsesforhold, 'feriePct'>,
  beregnesUdFra: Beregningsmetode | undefined,
  loenpakke: Loenpakke,
): number | undefined => anvendtFeriesats(af, beregnesUdFra, af.feriePct, loenpakke);

/**
 * Hvilken lønpakke der gælder på hver dag. `standard` gælder alle dage uden for `ferietillaegPerioder` – også dage uden for
 * TAF-perioderne.
 */
export type LoenpakkeFordeling = Readonly<{
  standard: Loenpakke;
  ferietillaegPerioder: readonly IsoRange[];
}>;

/** Samme lønpakke alle dage. Bruges, hvor pakken er givet, fx i beregningsperioden, som ingen tilstand har. */
export const konstantLoenpakke = (loenpakke: Loenpakke): LoenpakkeFordeling =>
  ({ standard: loenpakke, ferietillaegPerioder: [] });

export type LoenpakkeFordelingInput = Pick<
  ErstatningsopgoerelseValues,
  | 'beregnesUdFra' | 'tafBeregningsperiodeFra' | 'tafBeregningsperiodeTil' | 'loenindkomstAnsaettelsesforhold'
  | 'tafPerioder' | 'vedroererPeriodeFra' | 'vedroererPeriodeTil'
>;

/**
 * Opgørelsens lønpakker (`periodisering-contract.md` §6A). Den forventede og den faktiske løn læser begge fordelingen
 * her, så en dag aldrig kan have feriegodtgørelse på den ene side og ferietillæg på den anden.
 *
 * I arbejdsdage er der én lønpakke uanset tilstand; dér stopper den registrerede ferie overkompensationen. I måneder
 * regnes dage med delvis uarbejdsdygtighed med ferietillæg. Dage uden for TAF-perioderne følger feriegodtgørelsen, når
 * opgørelsen har mindst én periode med fuld uarbejdsdygtighed, ellers ferietillægget.
 */
export const resolveLoenpakkeFordeling = (values: LoenpakkeFordelingInput): LoenpakkeFordeling => {
  if (computeTafBeregningsenhed(values) !== TAF_BEREGNES_SOM.MAANEDER) return konstantLoenpakke('feriegodtgoerelse');
  const perioder = mergeTafRanges(buildClampedTafRanges(values.tafPerioder ?? [], resolveTafEoPeriodeBounds(values)));
  const delvise = perioder.filter((periode) => periode.tilstand === 'delvist-uarbejdsdygtig');
  if (delvise.length === 0) return konstantLoenpakke('feriegodtgoerelse');
  if (delvise.length === perioder.length) return konstantLoenpakke('ferietillaeg');
  return {
    standard: 'feriegodtgoerelse',
    ferietillaegPerioder: mergeIsoDateRanges(delvise.map(({ fra, til }) => ({ fra, til }))),
  };
};

/** Regnes mindst én af TAF-periodernes dage fra `fra` til og med `til` med feriegodtgørelse? */
export const harDageMedFeriegodtgoerelse = (
  values: LoenpakkeFordelingInput,
  fra: ISODateString,
  til: ISODateString | undefined,
): boolean => {
  const regnesIMaaneder = computeTafBeregningsenhed(values) === TAF_BEREGNES_SOM.MAANEDER;
  return buildClampedTafRanges(values.tafPerioder ?? [], resolveTafEoPeriodeBounds(values)).some((periode) =>
    periode.til >= fra && (til === undefined || periode.fra <= til)
    && !(regnesIMaaneder && periode.tilstand === 'delvist-uarbejdsdygtig'));
};

/** Lønpakkerne, opgørelsen regner med, og feriegodtgørelsen først. */
export const resolveBrugteLoenpakker = ({ standard, ferietillaegPerioder }: LoenpakkeFordeling): readonly Loenpakke[] =>
  standard === 'feriegodtgoerelse' && ferietillaegPerioder.length > 0 ? [standard, 'ferietillaeg'] : [standard];

export const loenpakkePaaDato = (fordeling: LoenpakkeFordeling, dato: ISODateString): Loenpakke =>
  fordeling.ferietillaegPerioder.some((periode) => dato >= periode.fra && dato <= periode.til)
    ? 'ferietillaeg'
    : fordeling.standard;
