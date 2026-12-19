import { getToday } from '../../../config/dateRanges';
import type { StamdataValues } from '../../../schemas/formSchemas';
import type { TafCalculationValues } from './tafCalculationInput';
import { addMoneyOre, sumMoneyOre, zeroMoneyOre, type MoneyOre } from '../../money/money';
import type { IsoRange } from '../validation/tafPeriodConstraints';
import { planSfggForAnsaettelsesforhold } from './sfggAnsaettelsesforhold';
import { buildSfggFaellesKontekst } from './sfggBeregningsdage';
import {
  buildEmploymentSfggCalculator,
  buildSfggFeriepengeFradrag,
  type EmploymentSfggCalculator,
} from './sfggSegmentering';
import type { ReguleringOpslag } from './regulering/reguleringOpslag';
import type {
  SygeferiegodtgoerelseAnsaettelsesforholdResult,
  SygeferiegodtgoerelseResult,
} from './sfggResult';

const EMPTY_RESULT: SygeferiegodtgoerelseResult = {
  totalOre: zeroMoneyOre(),
  perAnsaettelsesforhold: [],
  perYear: [],
  firstExcludedDate: null,
};

export const computeSygeferiegodtgoerelse = (args: Readonly<{
  values: TafCalculationValues;
  stamdata: StamdataValues;
  tafRanges: readonly IsoRange[];
  /**
   * ALLE indtastede TAF-perioder siden skaden – også dem før denne opgørelses periode (`buildTafRangesUdenEoPeriode`).
   * Kun 4-månedersgrænsen ved skader før 2015 læser dem: retten er sammenlagt 4 måneder fra tilskadekomsten, og en
   * ny opgørelse starter ikke en ny periode. Talte grænsen kun `tafRanges`, ville opgørelse nr. 2 begynde forfra.
   */
  tafRangesSidenSkaden: readonly IsoRange[];
  /** Lønnens reguleringsopslag pr. ansættelsesforhold (jf. buildSfggReguleringOpslagMap). */
  reguleringOpslagPerAnsaettelse?: ReadonlyMap<string, ReguleringOpslag>;
}>): SygeferiegodtgoerelseResult => {
  const { values, stamdata, tafRanges } = args;
  if (tafRanges.length === 0) return EMPTY_RESULT;

  const {
    firstExcludedDate,
    capReachedDate,
    tafDateSet,
    tafDateSetIncludingFirstExcluded,
    tafArbejdsdageSetIncludingFirstExcluded,
    tafBeregningsenhed,
  } = buildSfggFaellesKontekst(args);
  if (tafDateSet.size === 0) return { ...EMPTY_RESULT, firstExcludedDate };

  // Fradraget "feriepenge modtaget" bruger alle arbejdsgivere, men kun én gang på tværs af kravene.
  // Kalkulatorerne etableres én gang globalt, og fradraget fordeles først, når alle krav er planlagt.
  const kalkulatorer = new Map<string, EmploymentSfggCalculator>(
    (values.loenindkomstAnsaettelsesforhold ?? []).map((employment) => [
      employment.id,
      buildEmploymentSfggCalculator(employment, values.ferieperioder ?? [], values.beregnesUdFra),
    ])
  );

  const computations = (values.loenindkomstAnsaettelsesforhold ?? [])
    .filter((entry) => entry.ansatPaaSkadestidspunktet)
    .map((employment) => planSfggForAnsaettelsesforhold({
      values,
      employment,
      tafRanges,
      opgoerelsesdato: values.opgørelseLavetDen ?? getToday(),
      tafBeregningsenhed,
      firstExcludedDate,
      capReachedDate,
      tafDateSetIncludingFirstExcluded,
      tafArbejdsdageSetIncludingFirstExcluded,
      employmentCalculator: buildEmploymentSfggCalculator(employment, values.ferieperioder ?? [], values.beregnesUdFra),
      reguleringOpslag: args.reguleringOpslagPerAnsaettelse?.get(employment.id),
      skadestype: stamdata.skadestype,
    }));
  const fradrag = buildSfggFeriepengeFradrag({
    kalkulatorer,
    krav: computations.flatMap((computation) => computation.status === 'planned' ? [computation.krav] : []),
  });

  const perAnsaettelsesforhold: SygeferiegodtgoerelseAnsaettelsesforholdResult[] = [];
  const perYear = new Map<number, MoneyOre>();
  for (const computation of computations) {
    if (computation.status === 'skipped') continue;
    const result = computation.status === 'planned' ? computation.complete(fradrag) : computation.result;

    perAnsaettelsesforhold.push(result);
    for (const entry of result.perYear) {
      perYear.set(entry.year, addMoneyOre(perYear.get(entry.year) ?? zeroMoneyOre(), entry.amountOre));
    }
  }

  return {
    totalOre: sumMoneyOre(perAnsaettelsesforhold.map((entry) => entry.totalOre)),
    perAnsaettelsesforhold,
    perYear: [...perYear.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([year, amountOre]) => ({ year, amountOre })),
    firstExcludedDate,
  };
};
