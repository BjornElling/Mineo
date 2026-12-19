import type {
  LoenindkomstAnsaettelsesforhold,
  StamdataValues,
  SygeferiegodtgoerelseAnsaettelsesforholdRow,
} from '../../../schemas/formSchemas';
import type { ISODateString } from '../../../types/branded';
import { sortIsoDates } from '../../../utils/isoDateHelpers';
import { getOverenskomstSfggPolicy } from '../../../data/overenskomstRates';
import type { TafCalculationValues } from './tafCalculationInput';
import type { IsoRange } from '../validation/tafPeriodConstraints';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM, type TafBeregningsenhed } from '../helpers/tafBeregningsenhed';
import { erDetteFoersteErstatningsopgoerelse } from '../validation/eoNummerValidering';
import { resolveSfggFoerstEfterSygeloen } from '../helpers/sygeferiegodtgoerelseTexts';
import { buildDateSetFromRanges, buildSingleDateRange, mergeIsoDateRanges } from './isoRangeAlgebra';
import { buildLoenArbejdsdageSet } from './periodiseringsMotor';
import { buildSfggPeriode, resolveSfggCapCutoffDate } from './sfggPeriodisering';
import { resolveSfggDayBasis, resolveSfggSource, type SfggDayBasis } from './sfggKilde';

/**
 * Hvilke dage sygeferiegodtgørelsen regnes for – som et smalt modul, så både beregningen (`sfggEngine.ts`,
 * `sfggAnsaettelsesforhold.ts`) og lønindkomstens satsbehov (`loenindkomstSatsBehov.ts`) kan spørge uden at
 * importere hele SFGG-beregningen. Samme periodepipeline for begge, så de ikke kan svare forskelligt.
 */

const getSfggRowForEmployment = (
  values: TafCalculationValues,
  ansaettelsesforholdId: string
): SygeferiegodtgoerelseAnsaettelsesforholdRow | undefined =>
  values.sfggAnsaettelsesforhold.find((row) => row.ansaettelsesforholdId === ansaettelsesforholdId);

/** Dagene, 4-månedersgrænsen tæller – i TAF-enhedens dage. Første sygedag tælles altid med her. */
const buildSfggCapCountedDates = (
  ranges: readonly IsoRange[],
  ferieperioder: TafCalculationValues['ferieperioder'],
  tafBeregningsenhed: ReturnType<typeof computeTafBeregningsenhed>,
): ISODateString[] => {
  if (tafBeregningsenhed === TAF_BEREGNES_SOM.MAANEDER) return sortIsoDates(buildDateSetFromRanges(ranges));
  const arbejdsdage = new Set<ISODateString>();
  for (const range of ranges) {
    for (const iso of buildLoenArbejdsdageSet(range, ferieperioder ?? [])) arbejdsdage.add(iso);
  }
  return sortIsoDates(arbejdsdage);
};

type SfggFaellesKontekst = Readonly<{
  firstExcludedDate: ISODateString | null;
  capReachedDate: ISODateString | null;
  tafDateSet: ReadonlySet<ISODateString>;
  tafDateSetIncludingFirstExcluded: ReadonlySet<ISODateString>;
  tafArbejdsdageSetIncludingFirstExcluded: ReadonlySet<ISODateString>;
  tafBeregningsenhed: ReturnType<typeof computeTafBeregningsenhed>;
}>;

/** Den del af sygeferiegodtgørelsen, der er fælles for alle ansættelsesforhold: første sygedag, loftet og TAF-dagene. */
export const buildSfggFaellesKontekst = (args: Readonly<{
  values: TafCalculationValues;
  stamdata: Pick<StamdataValues, 'skadedato'>;
  tafRanges: readonly IsoRange[];
  tafRangesSidenSkaden: readonly IsoRange[];
}>): SfggFaellesKontekst => {
  const { values, stamdata, tafRanges } = args;
  const tafDateSetIncludingFirstExcluded = buildDateSetFromRanges(tafRanges);
  const firstExcludedDate =
    stamdata.skadedato !== undefined
    && stamdata.skadedato >= '2015-01-01'
    && erDetteFoersteErstatningsopgoerelse(values.eoNummer)
      ? sortIsoDates(tafDateSetIncludingFirstExcluded)[0] ?? null
      : null;
  const tafDateSet = new Set<ISODateString>(tafDateSetIncludingFirstExcluded);
  if (firstExcludedDate) tafDateSet.delete(firstExcludedDate);

  const tafBeregningsenhed = computeTafBeregningsenhed(values);
  const tafArbejdsdageSetIncludingFirstExcluded = new Set<ISODateString>();
  for (const range of tafRanges) {
    for (const iso of buildLoenArbejdsdageSet(range, values.ferieperioder ?? [])) {
      if (tafDateSetIncludingFirstExcluded.has(iso)) tafArbejdsdageSetIncludingFirstExcluded.add(iso);
    }
  }
  const capReachedDate =
    stamdata.skadedato !== undefined && stamdata.skadedato < '2015-01-01'
      ? resolveSfggCapCutoffDate(
        buildSfggCapCountedDates(args.tafRangesSidenSkaden, values.ferieperioder, tafBeregningsenhed),
        tafBeregningsenhed
      )
      : null;
  return {
    firstExcludedDate,
    capReachedDate,
    tafDateSet,
    tafDateSetIncludingFirstExcluded,
    tafArbejdsdageSetIncludingFirstExcluded,
    tafBeregningsenhed,
  };
};

export const buildEligibleDatesForSfggRange = (args: Readonly<{
  range: IsoRange;
  sfggDayBasis: SfggDayBasis;
  ferieperioder: TafCalculationValues['ferieperioder'];
}>): readonly ISODateString[] => {
  if (args.sfggDayBasis === 'kalenderdage') {
    return sortIsoDates(buildDateSetFromRanges([args.range]));
  }

  return sortIsoDates(buildLoenArbejdsdageSet(args.range, args.ferieperioder ?? []));
};

/**
 * De dage, hvert ansættelsesforholds sygeferiegodtgørelse regnes for – og dermed de sygedage, der skal have en
 * pensionssats (`loenindkomstSatsBehov.ts`). Samme periodepipeline som beregningen nedenfor. Kun ansættelsesforhold
 * med en beregnet sygeferiegodtgørelse er med.
 */
export const resolveSfggDageForAnsaettelser = (args: Readonly<{
  values: TafCalculationValues;
  stamdata: Pick<StamdataValues, 'skadedato'>;
  tafRanges: readonly IsoRange[];
  tafRangesSidenSkaden: readonly IsoRange[];
}>): ReadonlyMap<string, readonly IsoRange[]> => {
  const result = new Map<string, readonly IsoRange[]>();
  if (args.tafRanges.length === 0) return result;
  const kontekst = buildSfggFaellesKontekst(args);
  if (kontekst.tafDateSet.size === 0) return result;
  for (const employment of args.values.loenindkomstAnsaettelsesforhold ?? []) {
    if (!employment.ansatPaaSkadestidspunktet) continue;
    const periode = resolveSfggPeriodeForAnsaettelse({
      values: args.values,
      employment,
      tafRanges: args.tafRanges,
      tafBeregningsenhed: kontekst.tafBeregningsenhed,
      firstExcludedDate: kontekst.firstExcludedDate,
      capReachedDate: kontekst.capReachedDate,
      tafDateSetIncludingFirstExcluded: kontekst.tafDateSetIncludingFirstExcluded,
      tafArbejdsdageSetIncludingFirstExcluded: kontekst.tafArbejdsdageSetIncludingFirstExcluded,
    });
    if (periode === null) continue;
    // Periodens ydergrænser kan falde i en weekend uden krav på sygeferiegodtgørelse.
    const ranges = periode.sfggDayBasis === 'kalenderdage'
      ? periode.periode.eligibleRanges
      : mergeIsoDateRanges(periode.periode.eligibleRanges.flatMap((range) =>
        buildEligibleDatesForSfggRange({
          range,
          sfggDayBasis: periode.sfggDayBasis,
          ferieperioder: args.values.ferieperioder,
        }).map(buildSingleDateRange)));
    if (ranges.length > 0) result.set(employment.id, ranges);
  }
  return result;
};

/** Den del af konteksten, der afgør, hvilke dage sygeferiegodtgørelsen regnes for. */
export type SfggPeriodeKontekst = Readonly<{
  values: TafCalculationValues;
  employment: LoenindkomstAnsaettelsesforhold;
  tafRanges: readonly IsoRange[];
  tafBeregningsenhed: TafBeregningsenhed;
  firstExcludedDate: ISODateString | null;
  capReachedDate: ISODateString | null;
  tafDateSetIncludingFirstExcluded: ReadonlySet<ISODateString>;
  tafArbejdsdageSetIncludingFirstExcluded: ReadonlySet<ISODateString>;
}>;

/**
 * Sygeferiegodtgørelsens periode for ét ansættelsesforhold: kilden, dagenes enhed og de dage, kravet regnes for.
 * `null`, når der ingen sygeferiegodtgørelse beregnes. Både beregningen og satstabellens behovsfunktion
 * (`loenindkomstSatsBehov.ts`) læser perioden herfra, så de to ikke kan svare forskelligt på, hvilke sygedage
 * der skal have en pensionssats.
 */
export const resolveSfggPeriodeForAnsaettelse = (context: SfggPeriodeKontekst) => {
  const {
    values,
    employment,
    tafRanges,
    tafBeregningsenhed,
    firstExcludedDate,
    capReachedDate,
    tafDateSetIncludingFirstExcluded,
    tafArbejdsdageSetIncludingFirstExcluded,
  } = context;
  const sfggRow = getSfggRowForEmployment(values, employment.id);
  const sfggSource = resolveSfggSource(sfggRow, employment);
  if (sfggSource.kind === 'ingen') return null;

  const sfggDayBasis = resolveSfggDayBasis(sfggSource, tafBeregningsenhed);
  const ansaettelsesophorDate =
    employment.ansaettelsesforholdOphoert && employment.sidsteArbejdsdag
      ? employment.sidsteArbejdsdag
      : null;
  const employmentHadFirstExcludedDate =
    firstExcludedDate !== null
    && (
      sfggDayBasis === 'kalenderdage'
        ? tafDateSetIncludingFirstExcluded.has(firstExcludedDate)
        : tafArbejdsdageSetIncludingFirstExcluded.has(firstExcludedDate)
    );

  const overenskomstPolicy = employment.overenskomstId ? getOverenskomstSfggPolicy(employment.overenskomstId) : undefined;
  const manualFoerstEfterSygeloen = sfggSource.kind === 'manuel' && sfggRow?.sfggManuelFoerstEfterSygeloen === 'Ja';
  const foerstEfterSygeloen = resolveSfggFoerstEfterSygeloen({
    sfggSourceKind: sfggSource.kind,
    manualFoerstEfterSygeloen,
    overenskomstBortfalderUnderArbejdsgiverbetaltSygeloen:
      overenskomstPolicy?.bortfalderUnderArbejdsgiverbetaltSygeloen === true,
  });

  // Perioden bygges af én navngiven pipeline med fast, betydningsbærende rækkefølge (G3-G5);
  // se buildSfggPeriode. Læse-siden formatterer de strukturerede afkortninger – den genudleder dem ikke.
  const periode = buildSfggPeriode({
    tafRanges,
    firstExcludedDate,
    employmentHadFirstExcludedDate,
    capReachedDate,
    ansaettelsesophorDate,
    foerstEfterSygeloen,
    employment,
    ferieperioder: values.ferieperioder ?? [],
  });
  return {
    sfggRow,
    sfggSource,
    sfggDayBasis,
    overenskomstPolicy,
    manualFoerstEfterSygeloen,
    foerstEfterSygeloen,
    periode,
  };
};

