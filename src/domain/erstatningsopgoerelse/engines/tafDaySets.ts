import type { FerieperiodeRow, TafPeriodeRow } from '../../../schemas/formSchemas';
import type { ISODateString } from '../../../types/branded';
import { dateToISO } from '../../../types/branded';
import { isoDateToDate } from '../../dates/isoDate';
import { iterateDatesInclusive, type IsoRange } from '../../../utils/isoDateHelpers';
import { buildSHDageSetForDatoSet, buildSHDageSetForIsoRange } from '../../dates/shDageBeregning';
import { toNonNegativeInt } from '../../../utils/numberParsing';
import { getValidTafRange } from '../validation/tafPeriodConstraints';
import { mergeIsoDateRanges } from './isoRangeAlgebra';
import { mergeTafRanges } from './tafRanges';
import { rangesOverlap } from '../../../utils/closedDateRange';

export type TafFerieFravaerSummary = Readonly<{
  ferieperioder: readonly IsoRange[];
  feriedage: number;
  loseFeriedage: number;
  totalFeriedage: number;
}>;

export const isWeekdayUtc = (date: Date): boolean => {
  const dayOfWeek = date.getUTCDay();
  return dayOfWeek >= 1 && dayOfWeek <= 5;
};

const toIsoOrThrow = (date: Date, context: string): ISODateString => {
  const iso = dateToISO(date);
  if (!iso) {
    throw new Error(`Kunne ikke formatere ISO-dato (${context}).`);
  }
  return iso;
};

export const buildDatoSetInclusiveFromDates = (fraDate: Date, tilDate: Date): Set<ISODateString> => {
  if (fraDate > tilDate) {
    throw new Error('buildDatoSetInclusiveFromDates: fraDate > tilDate');
  }
  const datoSet = new Set<ISODateString>();
  iterateDatesInclusive(fraDate, tilDate, (date) => {
    datoSet.add(toIsoOrThrow(date, 'datoSet'));
  });
  return datoSet;
};

export const buildDatoSetInclusive = (fra: ISODateString, til: ISODateString): Set<ISODateString> => {
  const fraDate = isoDateToDate(fra);
  const tilDate = isoDateToDate(til);
  return buildDatoSetInclusiveFromDates(fraDate, tilDate);
};

export const buildFerieDageSet = (
  ferieperioder: readonly { fra?: ISODateString; til?: ISODateString }[],
  datoSet: ReadonlySet<ISODateString>,
  options: Readonly<{ includeWeekends?: boolean }> = {}
): Set<ISODateString> => {
  const ferieDageSet = new Set<ISODateString>();
  const includeWeekends = options.includeWeekends === true;
  if (datoSet.size === 0) return ferieDageSet;
  const sortedDates = Array.from(datoSet).sort();
  const rangeFra = sortedDates[0];
  const rangeTil = sortedDates[sortedDates.length - 1];
  const shDageSet = buildShDageSet(isoDateToDate(rangeFra), isoDateToDate(rangeTil), datoSet);
  for (const periode of ferieperioder) {
    if (!periode.fra || !periode.til) continue;
    if (periode.fra > periode.til) continue;
    const constrainedFra = periode.fra > rangeFra ? periode.fra : rangeFra;
    const constrainedTil = periode.til < rangeTil ? periode.til : rangeTil;
    if (constrainedFra > constrainedTil) continue;
    const ferieFra = isoDateToDate(constrainedFra);
    const ferieTil = isoDateToDate(constrainedTil);
    iterateDatesInclusive(ferieFra, ferieTil, (ferieCurrent) => {
      const isoStr = toIsoOrThrow(ferieCurrent, 'ferieperiode');
      // SH-dage omfatter kun hverdagshelligdage. Ved kalenderdage skal helligdage på weekend
      // derfor fortsat tælle som kalenderdage og må ikke filtreres bort her.
      if (datoSet.has(isoStr) && !shDageSet.has(isoStr) && (includeWeekends || isWeekdayUtc(ferieCurrent))) {
        ferieDageSet.add(isoStr);
      }
    });
  }
  return ferieDageSet;
};

export const buildShDageSet = (
  fraDate: Date,
  tilDate: Date,
  datoSet: ReadonlySet<ISODateString>
): Set<ISODateString> => {
  if (fraDate > tilDate || datoSet.size === 0) {
    return new Set<ISODateString>();
  }
  return new Set(buildSHDageSetForDatoSet(datoSet));
};

export const buildShDageSetFromIsoRange = (fra: ISODateString, til: ISODateString): Set<ISODateString> => {
  const fraDate = isoDateToDate(fra);
  const tilDate = isoDateToDate(til);
  if (fraDate > tilDate) return new Set<ISODateString>();
  return new Set(buildSHDageSetForIsoRange(fra, til));
};

export const placeLoseFeriedage = (
  fra: ISODateString,
  til: ISODateString,
  count: number,
  blocked: ReadonlySet<ISODateString>
): Set<ISODateString> => {
  const fraDate = isoDateToDate(fra);
  const tilDate = isoDateToDate(til);
  if (fraDate > tilDate) return new Set<ISODateString>();

  const selected = new Set<ISODateString>();
  let remaining = toNonNegativeInt(count);
  if (remaining === 0) return selected;

  iterateDatesInclusive(fraDate, tilDate, (candidate) => {
    const iso = toIsoOrThrow(candidate, 'lose feriedage');
    if (isWeekdayUtc(candidate) && !blocked.has(iso)) {
      selected.add(iso);
      remaining -= 1;
    }
    return remaining > 0 ? undefined : false;
  });

  return selected;
};

/**
 * Alle feriedage i én periode: de daterede og de løse, placeret på de første ledige hverdage. Dagtællingen trækker
 * netop disse dage fra, og lønnen for dem er den, der udgår ved løn under ferie.
 */
export const buildFeriedageSetForRange = (
  range: IsoRange,
  ferieperioder: readonly { fra?: ISODateString; til?: ISODateString }[],
  loseFeriedage: number
): Set<ISODateString> => {
  const fraDate = isoDateToDate(range.fra);
  const tilDate = isoDateToDate(range.til);
  if (fraDate > tilDate) return new Set<ISODateString>();
  const datoSet = buildDatoSetInclusiveFromDates(fraDate, tilDate);
  const ferieDageSet = buildFerieDageSet(ferieperioder, datoSet);
  const blockedLoseFerie = new Set<ISODateString>([...ferieDageSet, ...buildShDageSet(fraDate, tilDate, datoSet)]);
  return new Set<ISODateString>([
    ...ferieDageSet,
    ...placeLoseFeriedage(range.fra, range.til, loseFeriedage, blockedLoseFerie),
  ]);
};

export const buildTafArbejdsdageSetForRange = (
  fra: ISODateString,
  til: ISODateString,
  ferieperioder: readonly { fra?: ISODateString; til?: ISODateString }[],
  loseFeriedage: number
): Set<ISODateString> => {
  const fraDate = isoDateToDate(fra);
  const tilDate = isoDateToDate(til);
  if (fraDate > tilDate) {
    if (import.meta.env.DEV) {
      console.warn('TAF-arbejdsdage: ugyldigt dato-interval ignoreret.', { fra, til });
    }
    return new Set<ISODateString>();
  }
  const datoSet = buildDatoSetInclusiveFromDates(fraDate, tilDate);
  const feriedage = buildFeriedageSetForRange({ fra, til }, ferieperioder, loseFeriedage);
  const shDageSet = buildShDageSet(fraDate, tilDate, datoSet);

  const arbejdsdage = new Set<ISODateString>();
  for (const isoStr of datoSet) {
    const date = isoDateToDate(isoStr);
    if (!isWeekdayUtc(date)) continue;
    if (feriedage.has(isoStr)) continue;
    if (shDageSet.has(isoStr)) continue;
    arbejdsdage.add(isoStr);
  }

  return arbejdsdage;
};

const intersectIsoRange = (left: IsoRange, right: IsoRange): IsoRange | null => {
  const fra = left.fra > right.fra ? left.fra : right.fra;
  const til = left.til < right.til ? left.til : right.til;
  return fra <= til ? { fra, til } : null;
};

/**
 * De løse feriedage i én autoritativ TAF-periode, placeret i rækkens egen tilstand.
 *
 * Rækkerne er kilden til tilstanden, ikke `range`: perioden kan være lagt sammen på tværs af et skift i tilstand,
 * uden at dagene fra den ene tilstand derved havner i den anden. Inden for samme tilstand er dagene additive pr.
 * række – validerede rækker overlapper ikke – og placeres fra den sammenhængende periodes første ledige hverdag.
 */
const placeLoseFeriedageForRows = (
  rows: ReadonlyArray<TafPeriodeRow>,
  ferieperioder: ReadonlyArray<FerieperiodeRow>,
  range: IsoRange
): Set<ISODateString> => {
  const raekker = rows.flatMap((row) => {
    const validRange = getValidTafRange(row);
    const iPerioden = validRange && intersectIsoRange(validRange, range);
    return iPerioden ? [{ ...iPerioden, tilstand: row.tilstand, loseFeriedage: row.loseFeriedage ?? 0 }] : [];
  });
  if (raekker.every((row) => row.loseFeriedage <= 0)) return new Set<ISODateString>();
  return new Set(mergeTafRanges(raekker.map(({ fra, til, tilstand }) => ({ fra, til, tilstand }))).flatMap((periode) => {
    const antal = raekker
      .filter((row) => row.tilstand === periode.tilstand && rangesOverlap(row, periode))
      .reduce((sum, row) => sum + row.loseFeriedage, 0);
    const datoSet = buildDatoSetInclusive(periode.fra, periode.til);
    const optaget = new Set<ISODateString>([
      ...buildFerieDageSet(ferieperioder, datoSet),
      ...buildShDageSet(isoDateToDate(periode.fra), isoDateToDate(periode.til), datoSet),
    ]);
    return [...placeLoseFeriedage(periode.fra, periode.til, antal, optaget)];
  }));
};

/** Feriedagene i de autoritative TAF-perioder – de dage, `buildTafArbejdsdageSetFromRows` ikke tæller. */
export const buildTafFeriedageSet = (
  rows: ReadonlyArray<TafPeriodeRow>,
  ferieperioder: ReadonlyArray<FerieperiodeRow>,
  authoritativeRanges: readonly IsoRange[]
): ReadonlySet<ISODateString> => new Set(authoritativeRanges.flatMap((range) =>
  [
    ...buildFerieDageSet(ferieperioder, buildDatoSetInclusive(range.fra, range.til)),
    ...placeLoseFeriedageForRows(rows, ferieperioder, range),
  ]));

/**
 * De feriedage i ÉN ferierække, der ligger inden for `ranges` – dagene, beregningen faktisk fradrager, talt
 * på samme måde som `buildTafFerieFravaerSummary` (hverdage minus SH-dage i fællesmængden).
 *
 * Ferietabellernes kolonne viser dette tal og ikke rækkens egen længde: kolonnen er det eneste, brugeren
 * kontrollerer sit arbejde mod, og en ferie, der delvist ligger uden for TAF- eller beregningsperioden, må
 * ikke tælles med dage, som ingen del af opgørelsen bruger. `null` for en række uden to
 * gyldige datoer i rigtig orden.
 */
export const countFeriedageInRanges = (
  ferieperiode: Readonly<{ fra?: ISODateString | undefined; til?: ISODateString | undefined }>,
  ranges: readonly IsoRange[]
): number | null => {
  if (!ferieperiode.fra || !ferieperiode.til || ferieperiode.fra > ferieperiode.til) return null;
  const ferieRange = { fra: ferieperiode.fra, til: ferieperiode.til };
  const dates = new Set<ISODateString>();
  for (const range of ranges) {
    const constrained = intersectIsoRange(ferieRange, range);
    if (!constrained) continue;
    for (const dato of buildFerieDageSet([constrained], buildDatoSetInclusive(constrained.fra, constrained.til))) {
      dates.add(dato);
    }
  }
  return dates.size;
};

export const buildTafFerieFravaerSummary = (
  rows: ReadonlyArray<TafPeriodeRow>,
  ferieperioder: ReadonlyArray<FerieperiodeRow>,
  authoritativeRanges: readonly IsoRange[]
): TafFerieFravaerSummary => {
  if (authoritativeRanges.length === 0) {
    return { ferieperioder: [], feriedage: 0, loseFeriedage: 0, totalFeriedage: 0 };
  }

  const ferieDates = new Set<ISODateString>();
  const constrainedFerieperioder: IsoRange[] = [];

  for (const ferieperiode of ferieperioder) {
    if (!ferieperiode.fra || !ferieperiode.til || ferieperiode.fra > ferieperiode.til) continue;
    const ferieRange = { fra: ferieperiode.fra, til: ferieperiode.til };
    for (const tafRange of authoritativeRanges) {
      const constrained = intersectIsoRange(ferieRange, tafRange);
      if (!constrained) continue;
      const datoSet = buildDatoSetInclusive(constrained.fra, constrained.til);
      const datesInConstrainedRange = buildFerieDageSet([constrained], datoSet);
      if (datesInConstrainedRange.size === 0) continue;
      constrainedFerieperioder.push(constrained);
      for (const dato of datesInConstrainedRange) {
        ferieDates.add(dato);
      }
    }
  }

  const loseFerieDates = new Set<ISODateString>();
  for (const range of authoritativeRanges) {
    for (const dato of placeLoseFeriedageForRows(rows, ferieperioder, range)) {
      loseFerieDates.add(dato);
    }
  }

  const feriedage = ferieDates.size;
  const loseFeriedage = loseFerieDates.size;

  return {
    ferieperioder: mergeIsoDateRanges(constrainedFerieperioder, { mergeAdjacent: true }),
    feriedage,
    loseFeriedage,
    totalFeriedage: feriedage + loseFeriedage,
  };
};

export const buildTafArbejdsdageSetFromRows = (
  rows: ReadonlyArray<TafPeriodeRow>,
  ferieperioder: ReadonlyArray<FerieperiodeRow>,
  options: Readonly<{ authoritativeRanges?: readonly IsoRange[] }> = {}
): ReadonlySet<ISODateString> => {
  // undefined = ikke leveret (brug rå TAF-rækker som basis).
  // [] = leveret men tom (ingen TAF-dage i perioden – returner tomt sæt straks).
  const authoritativeRanges = options.authoritativeRanges;
  if (authoritativeRanges !== undefined && authoritativeRanges.length === 0) {
    return new Set<ISODateString>();
  }
  const useAuthoritativeRanges = authoritativeRanges !== undefined && authoritativeRanges.length > 0;
  const arbejdsdage = new Set<ISODateString>();

  if (useAuthoritativeRanges) {
    for (const range of authoritativeRanges) {
      const loseFeriedage = placeLoseFeriedageForRows(rows, ferieperioder, range);
      for (const dato of buildTafArbejdsdageSetForRange(range.fra, range.til, ferieperioder, 0)) {
        if (!loseFeriedage.has(dato)) arbejdsdage.add(dato);
      }
    }
    return arbejdsdage;
  }

  for (const row of rows) {
    const validRange = getValidTafRange(row);
    if (!validRange) continue;
    const loseFeriedage = typeof row.loseFeriedage === 'number' ? row.loseFeriedage : 0;
    const set = buildTafArbejdsdageSetForRange(validRange.fra, validRange.til, ferieperioder, loseFeriedage);
    for (const dato of set) {
      arbejdsdage.add(dato);
    }
  }

  return arbejdsdage;
};
