/**
 * TAF fordelt på kalenderår – afledt beregningslag
 *
 * Dette modul fordeler det autoritative samlet TAF-krav (fra EO-modellen)
 * på kalenderår. Det er et afledt beregningslag, ikke blot præsentation:
 * - Segmenter splittes ved kalenderårsskift → nye mængder (dage/måneder) beregnes
 * - Fradrag prorateres per år via overlap med TAF-ranges
 * - Sub-segmenter afrundes individuelt via segmentAmountOre
 *
 * PRINCIP:
 *   Årsværdier må gerne være negative; summering og afrunding skal stadig være konsistente
 *   med det autoritative samlede TAF-krav.
 *   Afrunding mellem summen af år og samlet TAF-krav accepteres kun op til 1 kr. (100 øre).
 *   Overstiger afvigelsen 1 kr., returneres null (fail-closed) i stedet for en misvisende fordeling.
 *
 * samletTafKravOre beregnes ALDRIG her – det modtages fra EoModel
 * og bruges kun som facit for afrundingslinjen.
 */

import type { ISODateString } from '../../../types/branded';
import type { TafCalculationValues } from './tafCalculationInput';
import type { TafNettoBeregningResult } from './tafNettoBeregning';
import type {
  LoenudviklingSegment,
  Calculable,
  LoenudviklingModel,
  OffentligeYdelserUdviklingModel,
  TafIndtaegterModel,
} from '../shared/eoTypes';
import type { MoneyOre } from '../../money/money';
import type { SygeferiegodtgoerelseResult } from './sfggResult';
import {
  buildTafArbejdsdageSet,
  countTafArbejdsdageInRange,
  segmentAmountOre,
} from './loenudviklingBeregning';
import { mergeIsoDateRanges } from './isoRangeAlgebra';
import { beregnArbejdsdageOgMaaneder } from './arbejdsdageMaaneder';
import { buildIncomeCalculationContext } from '../helpers/indtaegtPerioder';
import { buildTafIndtaegterBeregning } from './tafIndtaegterBeregning';
import type { MidlertidigtEetAfgoerelseGroup } from '../helpers/midlertidigtEetInsertRows';
import { TAF_BEREGNES_SOM, type TafBeregningsenhed } from '../helpers/tafBeregningsenhed';
import { roundByMethod } from '../../../utils/rounding';
import {
  addMoneyOre,
  clampMoneyOreToZero,
  fromKroner,
  moneyOre,
  roundKroner,
  scaleMoneyOre,
  subtractMoneyOre,
  sumMoneyOre,
  toKroner,
  zeroMoneyOre,
} from '../../money/money';
import { splitIsoRangeByCalendarYearsInclusive } from './periodRangeGroups';
import { startOfYearIso, endOfYearIso } from '../../../utils/isoDateHelpers';

const MAX_AFRUNDING_AFVIGELSE_ORE = moneyOre(100);

/**
 * Beregner præcist antal måneder i et inklusivt range uden SH-/feriedagsjusteringer.
 * Semantisk identisk med EO-modellen (beregnArbejdsdageOgMaaneder med tomme sets),
 * men med en eksplicit navn der ejer kontrakten, så ændringer i
 * beregnArbejdsdageOgMaaneder fanges af tests her.
 */
const beregnMaanederUdenFridage = (fra: ISODateString, til: ISODateString): number => {
  const stats = beregnArbejdsdageOgMaaneder(
    fra,
    til,
    new Set<ISODateString>(),
    new Set<ISODateString>()
  );
  return stats.maaneder;
};

// ─── Types ──────────────────────────────────────────────────────────────

export type TafYearSegment = Readonly<{
  fra: ISODateString;
  til: ISODateString;
  kind: 'arbejdsdage' | 'maaneder';
  quantity: number;
  sourceLabel: string;
  unitAmountOre: MoneyOre;
  deltaPct: number;
  amountOre: MoneyOre;
  // KL-lønaftaler: den opregulerede, afrundede enhedsløn for perioden (jf.
  // LoenudviklingSegment.reguleretLoenOre og docs/domain/taf/kl-loenaftaler-regulering.md).
  // Vises i stedet for unitAmountOre × faktor.
  reguleretLoenOre?: MoneyOre;
  /** Følger `LoenudviklingSegment.tilstand`: kun sat, når lønnen er forskellig i opgørelsens to tilstande. */
  tilstand?: LoenudviklingSegment['tilstand'];
}>;

export type TafYearDeduction = Readonly<{
  label: string;
  amountOre: MoneyOre;
}>;

export type TafYearEntry = Readonly<{
  year: number;
  segments: readonly TafYearSegment[];
  // Kun indtægter i erstatningsperioden (løn, ydelser, sygeferiegodtgørelse). "Allerede betalt TAF"
  // indgår IKKE her – den trækkes fra UDEN FOR forlig-faktoren og bæres separat i
  // `yearTidligereModtagetTafOre`, så "Beregnet krav"-ligningen er aritmetisk korrekt.
  deductions: readonly TafYearDeduction[];
  yearIncomeOre: MoneyOre;
  yearDeductionsOre: MoneyOre;
  yearTidligereModtagetTafOre: MoneyOre;
  yearTafFoerForligOre: MoneyOre;
  yearTafOre: MoneyOre;
}>;

export type TafPerYearResult = Readonly<{
  years: readonly TafYearEntry[];
  sumYearTafOre: MoneyOre;
  afrundingOre: MoneyOre;
  samletTafKravOre: MoneyOre;
}>;

export type TafPerYearSource = Readonly<{
  loenudvikling: LoenudviklingModel | null;
  offentligeYdelserUdvikling: OffentligeYdelserUdviklingModel | null;
  tafIndtaegter: TafIndtaegterModel | null;
  tidligereModtagetTaf: Calculable<MoneyOre>;
  sygeferiegodtgoerelse: SygeferiegodtgoerelseResult;
  tabtArbejdsfortjenesteOre: MoneyOre;
  tafBeregningsenhed: TafBeregningsenhed;
  forligFactor: number | null;
}>;

export type TafPerYearBuildOutcome =
  | Readonly<{ kind: 'ok'; result: TafPerYearResult }>
  | Readonly<{ kind: 'not_applicable'; reason: 'missing_loenudvikling' | 'missing_taf_indtaegter' }>
  | Readonly<{
    kind: 'error';
    reason: 'afrunding_over_100';
    afrundingOre: MoneyOre;
    sumYearTafOre: MoneyOre;
    samletTafKravOre: MoneyOre;
  }>;

export const buildTafPerYearSourceFromComputed = (args: Readonly<{
  tafNetto: TafNettoBeregningResult;
  tabtArbejdsfortjenesteOre: MoneyOre;
  forligFactor: number | null;
}>): TafPerYearSource => ({
  loenudvikling: args.tafNetto.loenudvikling,
  offentligeYdelserUdvikling: args.tafNetto.offentligeYdelserUdvikling,
  tafIndtaegter: args.tafNetto.tafIndtaegter,
  tidligereModtagetTaf: args.tafNetto.tidligereModtagetTaf,
  sygeferiegodtgoerelse: args.tafNetto.sygeferiegodtgoerelse,
  tabtArbejdsfortjenesteOre: args.tabtArbejdsfortjenesteOre,
  tafBeregningsenhed: args.tafNetto.tafBeregningsenhed,
  forligFactor: args.forligFactor,
});

// ─── Utilities ──────────────────────────────────────────────────────────

// ─── Builder ────────────────────────────────────────────────────────────

const buildSubSegment = (
  original: LoenudviklingSegment,
  subFra: ISODateString,
  subTil: ISODateString,
  tafArbejdsdageSet: ReadonlySet<ISODateString> | null,
  sourceLabel: string
): TafYearSegment | null => {
  if (original.kind === 'arbejdsdage') {
    if (!tafArbejdsdageSet) return null;
    const quantity = countTafArbejdsdageInRange(tafArbejdsdageSet, subFra, subTil);
    if (quantity <= 0) return null;
    const baseLoenKroner = toKroner(original.dagsloenOre);
    const amountOre = original.reguleretLoenOre !== undefined
      ? fromKroner(roundKroner(toKroner(original.reguleretLoenOre) * quantity))
      : segmentAmountOre(baseLoenKroner, quantity, original.deltaPct);
    return {
      fra: subFra,
      til: subTil,
      kind: 'arbejdsdage',
      quantity,
      sourceLabel,
      unitAmountOre: original.dagsloenOre,
      deltaPct: original.deltaPct,
      amountOre,
      ...(original.reguleretLoenOre !== undefined ? { reguleretLoenOre: original.reguleretLoenOre } : {}),
      ...(original.tilstand !== undefined ? { tilstand: original.tilstand } : {}),
    };
  }

  const quantity = beregnMaanederUdenFridage(subFra, subTil);
  if (quantity <= 0) return null;
  const baseLoenKroner = toKroner(original.maanedsloenOre);
  const amountOre = original.reguleretLoenOre !== undefined
    ? fromKroner(roundKroner(toKroner(original.reguleretLoenOre) * quantity))
    : segmentAmountOre(baseLoenKroner, quantity, original.deltaPct);
  return {
    fra: subFra,
    til: subTil,
    kind: 'maaneder',
    quantity,
    sourceLabel,
    unitAmountOre: original.maanedsloenOre,
    deltaPct: original.deltaPct,
    amountOre,
    ...(original.reguleretLoenOre !== undefined ? { reguleretLoenOre: original.reguleretLoenOre } : {}),
    ...(original.tilstand !== undefined ? { tilstand: original.tilstand } : {}),
  };
};

const buildYearClippedRanges = (
  year: number,
  tafRanges: readonly { fra: ISODateString; til: ISODateString }[]
): readonly { fra: ISODateString; til: ISODateString }[] => {
  const yearStart = startOfYearIso(year);
  const yearEnd = endOfYearIso(year);
  return tafRanges.flatMap((range) => {
    const clippedFra = range.fra > yearStart ? range.fra : yearStart;
    const clippedTil = range.til < yearEnd ? range.til : yearEnd;
    if (clippedFra > clippedTil) return [];
    return [{ fra: clippedFra, til: clippedTil }];
  });
};

const allocateOreByWeight = (
  totalOre: MoneyOre,
  sortedYears: readonly number[],
  weightByYear: ReadonlyMap<number, number>
): ReadonlyMap<number, MoneyOre> => {
  const result = new Map<number, MoneyOre>();
  if (totalOre <= 0 || sortedYears.length === 0) return result;

  const positiveWeights = sortedYears
    .map((year) => ({ year, weight: Math.max(0, weightByYear.get(year) ?? 0) }))
    .filter((entry) => entry.weight > 0);

  if (positiveWeights.length === 0) {
    result.set(sortedYears[0], totalOre);
    return result;
  }

  const totalWeight = positiveWeights.reduce((sum, entry) => sum + entry.weight, 0);
  if (totalWeight <= 0) {
    result.set(sortedYears[0], totalOre);
    return result;
  }

  const baseByYear = new Map<number, number>();
  const remainders: Array<{ year: number; remainder: number }> = [];
  let sumBase = 0;

  for (const entry of positiveWeights) {
    const raw = (totalOre * entry.weight) / totalWeight;
    const base = roundByMethod(raw, 0, 'floor');
    sumBase += base;
    baseByYear.set(entry.year, base);
    remainders.push({ year: entry.year, remainder: raw - base });
  }

  let remainingOre = totalOre - sumBase;
  remainders.sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.year - b.year;
  });

  for (let i = 0; i < remainingOre; i += 1) {
    const idx = i % remainders.length;
    const year = remainders[idx].year;
    baseByYear.set(year, (baseByYear.get(year) ?? 0) + 1);
  }

  for (const [year, ore] of baseByYear) {
    if (ore > 0) {
      result.set(year, moneyOre(ore));
    }
  }
  return result;
};

export const buildTafPerYearBuildOutcome = (
  source: TafPerYearSource,
  eoValues: TafCalculationValues,
  options: Readonly<{
    tafRanges: readonly { fra: ISODateString; til: ISODateString }[];
    midlertidigtEetGroups?: readonly MidlertidigtEetAfgoerelseGroup[];
  }>
): TafPerYearBuildOutcome => {
  const midlertidigtEetGroups = options.midlertidigtEetGroups ?? [];
  // Samme sammenlægning som i hovedopgørelsen (`computeTafNettoBeregning`), så årene afrundes af de samme perioder.
  const tafRanges = mergeIsoDateRanges(options.tafRanges);
  const loenudvikling = source.loenudvikling;
  if (!loenudvikling || loenudvikling.beregnedeSegmenter.length === 0) {
    return { kind: 'not_applicable', reason: 'missing_loenudvikling' };
  }
  if (loenudvikling.loenudviklingTotal.status !== 'ok') {
    return { kind: 'not_applicable', reason: 'missing_loenudvikling' };
  }

  const samletTafKravOre = clampMoneyOreToZero(source.tabtArbejdsfortjenesteOre);
  const tafIndtaegterTotalOre =
    source.tafIndtaegter?.total.status === 'ok'
      ? source.tafIndtaegter.total.value
      : null;
  if (tafIndtaegterTotalOre === null) {
    return { kind: 'not_applicable', reason: 'missing_taf_indtaegter' };
  }
  const tidligereModtagetTafOre = source.tidligereModtagetTaf.status === 'ok'
    ? source.tidligereModtagetTaf.value
    : zeroMoneyOre();

  const forligFactor = source.forligFactor;
  const isArbejdsdage = source.tafBeregningsenhed === TAF_BEREGNES_SOM.ARBEJDSDAGE;
  const tafArbejdsdageSet = isArbejdsdage
    ? buildTafArbejdsdageSet(eoValues, tafRanges)
    : null;
  const sygeferiegodtgoerelseByYear = new Map(
    source.sygeferiegodtgoerelse.perYear.map((entry) => [entry.year, entry.amountOre] as const)
  );
  const harValgtSygeferiegodtgoerelse = source.sygeferiegodtgoerelse.perAnsaettelsesforhold.length > 0;

  // 1. Split segmenter per kalenderår
  const yearSegmentsMap = new Map<number, TafYearSegment[]>();

  const pushYearSegment = (segment: LoenudviklingSegment, sourceLabel: string): void => {
    const subRanges = splitIsoRangeByCalendarYearsInclusive(segment.fra, segment.til);
    for (const sub of subRanges) {
      const subSeg = buildSubSegment(segment, sub.fra, sub.til, tafArbejdsdageSet, sourceLabel);
      if (!subSeg) continue;
      let arr = yearSegmentsMap.get(sub.year);
      if (!arr) {
        arr = [];
        yearSegmentsMap.set(sub.year, arr);
      }
      arr.push(subSeg);
    }
  };

  if (loenudvikling.perAnsaettelse.length > 0) {
    for (const entry of loenudvikling.perAnsaettelse) {
      for (const segment of entry.beregnedeSegmenter) {
        pushYearSegment(segment, entry.ansaettelsesforholdNavn);
      }
    }
  } else {
    for (const segment of loenudvikling.beregnedeSegmenter) {
      pushYearSegment(segment, 'Løn');
    }
  }

  for (const entry of source.offentligeYdelserUdvikling?.entries ?? []) {
    for (const segment of entry.beregnedeSegmenter) {
      pushYearSegment(segment, entry.label);
    }
  }

  // 2. Byg TAF-ranges og bestem alle relevante årstal
  const incomeContext = buildIncomeCalculationContext(eoValues, tafRanges);

  // Samler årstal fra segmenter OG TAF-ranges (fradrag kan dække år uden segmenter)
  const allYearsSet = new Set<number>(yearSegmentsMap.keys());
  for (const range of tafRanges) {
    const rangeStartYear = Number.parseInt(range.fra.slice(0, 4), 10);
    const rangeEndYear = Number.parseInt(range.til.slice(0, 4), 10);
    for (let y = rangeStartYear; y <= rangeEndYear; y++) {
      allYearsSet.add(y);
    }
  }

  const sortedYears = [...allYearsSet].sort((a, b) => a - b);
  if (sortedYears.length === 0) {
    return { kind: 'not_applicable', reason: 'missing_loenudvikling' };
  }

  const yearClippedRangesByYear = new Map<number, readonly { fra: ISODateString; til: ISODateString }[]>();
  for (const year of sortedYears) {
    yearClippedRangesByYear.set(year, buildYearClippedRanges(year, tafRanges));
  }

  const weightByYear = new Map<number, number>();
  for (const year of sortedYears) {
    const yearRanges = yearClippedRangesByYear.get(year) ?? [];
    const weight = isArbejdsdage
      ? yearRanges.reduce((sum, range) => sum + countTafArbejdsdageInRange(tafArbejdsdageSet ?? new Set<ISODateString>(), range.fra, range.til), 0)
      : yearRanges.reduce((sum, range) => sum + beregnMaanederUdenFridage(range.fra, range.til), 0);
    weightByYear.set(year, Math.max(0, weight));
  }
  const tidligereModtagetTafByYear = allocateOreByWeight(tidligereModtagetTafOre, sortedYears, weightByYear);

  // 3. Byg TafYearEntry for hvert år
  const years: TafYearEntry[] = [];

  for (const year of sortedYears) {
    const segments = yearSegmentsMap.get(year) ?? [];
    // Segmenter sorteret efter fra-dato
    segments.sort((a, b) => (a.fra < b.fra ? -1 : a.fra > b.fra ? 1 : 0));

    // Klip TAF-ranges til det pågældende kalenderår for fradragsberegning
    const yearClippedRanges = yearClippedRangesByYear.get(year) ?? [];

    // En kilde kan være positiv over hele erstatningsperioden og negativ inden for ét år; året skal da have
    // et negativt fradrag, så årene summer til opgørelsen.
    const income = buildTafIndtaegterBeregning(eoValues, yearClippedRanges, {
      midlertidigtEetGroups,
      incomeContext,
      negativeSourceHandling: 'include',
    });
    const deductions: TafYearDeduction[] = income.entries
      // Årsdokumentet udelader importeret EET, når bilagets periodeafrunding giver 0 kr.
      // Hovedopgørelsen beholder nul-linjen. Kun præsentationen er forskellig; beløbet beregnes fælles.
      .filter((entry) => !(entry.kind === 'ydelse' && entry.imported && entry.amountOre <= 0))
      .map(({ label, amountOre }) => ({ label, amountOre }));
    if (harValgtSygeferiegodtgoerelse && sygeferiegodtgoerelseByYear.has(year)) {
      deductions.push({
        label: 'Sygeferiegodtgørelse',
        amountOre: sygeferiegodtgoerelseByYear.get(year) ?? zeroMoneyOre(),
      });
    }
    const yearIncomeOre = sumMoneyOre(segments.map((segment) => segment.amountOre));
    // `deductions` = kun indtægter i erstatningsperioden. "Allerede betalt TAF" holdes UDE af
    // fradragslisten og bæres separat, fordi den trækkes fra uden for forlig-faktoren.
    const yearDeductionsOre = sumMoneyOre(deductions.map((deduction) => deduction.amountOre));
    const yearTidligereModtagetTafOre = tidligereModtagetTafByYear.get(year) ?? zeroMoneyOre();
    const yearTafFoerForligOre = subtractMoneyOre(yearIncomeOre, yearDeductionsOre);
    const yearTafEfterForligOre = forligFactor !== null
      ? scaleMoneyOre(yearTafFoerForligOre, forligFactor)
      : yearTafFoerForligOre;
    const yearTafOre = subtractMoneyOre(yearTafEfterForligOre, yearTidligereModtagetTafOre);

    years.push({
      year,
      segments,
      deductions,
      yearIncomeOre,
      yearDeductionsOre,
      yearTidligereModtagetTafOre,
      yearTafFoerForligOre,
      yearTafOre,
    });
  }

  const reconciledYears = samletTafKravOre === 0
    ? years.map((year) => {
      // TAF erstatter kun manglende indtægt. Når det samlede krav er 0, er også hvert års
      // viste krav 0, mens indtægter og fradrag bevares – fx giver lønfremgang intet krav.
      // Dette er tilsigtet domæneadfærd, ikke en afrundingsfejl (eo-snapshot-contract.md §10.4).
      const yearTafEfterForligOre = forligFactor !== null
        ? scaleMoneyOre(year.yearTafFoerForligOre, forligFactor)
        : year.yearTafFoerForligOre;
      // Skyldes nullet allerede betalt TAF, og dækker årets andel det forlig-skalerede krav, vises årets
      // regnestykke helt: «I alt (50 % af 23.000) 11.500 / Allerede betalt TAF – 11.500 / I alt 0». Det
      // allerede betalte vises da med den del, der modregnes i året – ellers står «50 % af 0,00 kr.» over
      // årets andel af det betalte, fx 9.523,81 kr.
      if (yearTafEfterForligOre > 0 && year.yearTidligereModtagetTafOre >= yearTafEfterForligOre) {
        return {
          ...year,
          yearTidligereModtagetTafOre: yearTafEfterForligOre,
          yearTafOre: zeroMoneyOre(),
        };
      }
      return {
        ...year,
        yearTafFoerForligOre: zeroMoneyOre(),
        // Ved forlig regnes subtotalen som årets krav plus det betalte; med et nulstillet krav ville
        // den ellers vise det betalte som «50 % af 0,00 kr.».
        yearTidligereModtagetTafOre: forligFactor !== null ? zeroMoneyOre() : year.yearTidligereModtagetTafOre,
        yearTafOre: zeroMoneyOre(),
      };
    })
    // Ét år behandles som flere år: årets beregnede yearTafOre bevares, og en evt. residual
    // mod den autoritative total vises ærligt via afrundingslinjen (jf. eo-snapshot-contract.md §10).
    // Ét-års-totalen må ikke lydløst overskrives til facit: så går dellinjerne ikke op, og
    // ingen afrundingslinje afslører forskellen.
    : years;

  const sumYearTafOre = sumMoneyOre(reconciledYears.map((year) => year.yearTafOre));
  const afrundingOre = subtractMoneyOre(samletTafKravOre, sumYearTafOre);
  if (Math.abs(afrundingOre) > MAX_AFRUNDING_AFVIGELSE_ORE) {
    return {
      kind: 'error',
      reason: 'afrunding_over_100',
      afrundingOre,
      sumYearTafOre,
      samletTafKravOre,
    };
  }

  if (import.meta.env.DEV) {
    const check = addMoneyOre(sumYearTafOre, afrundingOre);
    if (check !== samletTafKravOre) {
      console.error(
        `[TAF per år] Invariant brudt: sum(yearTafOre) + afrunding (${check}) !== samletTafKravOre (${samletTafKravOre})`
      );
    }
  }

  return {
    kind: 'ok',
    result: {
      years: reconciledYears,
      sumYearTafOre,
      afrundingOre,
      samletTafKravOre,
    },
  };
};
