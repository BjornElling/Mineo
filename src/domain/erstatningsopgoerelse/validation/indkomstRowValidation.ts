import { resolveFordelingensFerieperioder } from '../helpers/indkomstFerieperioder';
import type { OffentligeYdelserRow, StandardLoenTableRow, ErstatningsopgoerelseValues, Loenperiode, TillaegAngivesSom } from '../../../schemas/formSchemas';
import { dateToISO, isISODateString } from '../../../types/branded';
import { parseWeekString } from '../../../utils/dateUtils';
import { MIN_YEAR, getCurrentYear } from '../../../config/dateRanges';
import { getStandardLoenTableValidation, isStandardLoenTableValueEffectivelyEmptyForValidation } from '../../standardLoen/standardLoenTableValidation';
import type { StandardLoenTableColumnKey } from '../../../types/table';
import {
  getOffentligeYdelserTableValidation,
  isOffentligeYdelserAmountValueValidForValidation,
  isOffentligeYdelserTableValueEffectivelyEmptyForValidation,
  buildOffentligeYdelserCellKey,
} from './offentligeYdelserTableValidation';
import { amountValueToNumber } from '../../../utils/expressionAmount';
import { hasAarsloenPeriodOrderError, parseAarsloenRowInterval } from '../../aarsloen/aarsloenRowInterval';
import { buildLoenArbejdsdageSet } from '../engines/periodiseringsMotor';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM } from '../helpers/tafBeregningsenhed';
import { formatDanishDate } from '../../../utils/dateUtils';

const AARSLOEN_AMOUNT_COLUMN_KEYS = ['col2', 'col3', 'col4', 'col5'] as const satisfies ReadonlyArray<StandardLoenTableColumnKey>;

export type AarsloenZeroArbejdsdageValidationInput = Pick<
  ErstatningsopgoerelseValues,
  | 'beregnesUdFra'
  | 'tafBeregningsperiodeFra'
  | 'tafBeregningsperiodeTil'
  | 'loenindkomstAnsaettelsesforhold'
  | 'ferieperioder'
  | 'fravaerPerioder'
  | 'tafPerioder'
>;

export const buildLoenindkomstZeroArbejdsdageMessage = (fra: Date, til: Date): string => {
  // Ikke-blokerende advarsel: perioden har ingen arbejdsdage (fx hel ferie). Lønnen medregnes
  // alligevel i indkomsten via fald-tilbage-fordeling (jf. periodisering-contract.md §3A), men
  // dagene tælles ikke som arbejdsdage. Download må derfor ikke spærres.
  return `Perioden (${formatDanishDate(fra)} - ${formatDanishDate(til)}) indeholder løn, men ingen arbejdsdage. Lønnen medregnes i indkomsten, men perioden forøger ikke antallet af arbejdsdage.`;
};

type AarsloenZeroArbejdsdageIssue = Readonly<{
  rowId: string;
  colKeys: readonly StandardLoenTableColumnKey[];
  message: string;
}>;

const isValidMonthValue = (value: string | undefined): boolean => {
  if (isStandardLoenTableValueEffectivelyEmptyForValidation(value)) return true;
  const parsed = Number.parseInt((value ?? '').trim(), 10);
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 12;
};

const isValidYearValue = (value: string | undefined): boolean => {
  if (isStandardLoenTableValueEffectivelyEmptyForValidation(value)) return true;
  const trimmed = (value ?? '').trim();
  if (!/^\d{4}$/.test(trimmed)) return false;
  const year = Number.parseInt(trimmed, 10);
  return Number.isFinite(year) && year >= MIN_YEAR && year <= getCurrentYear();
};

const isValidWeekValue = (value: string | undefined): boolean => {
  if (isStandardLoenTableValueEffectivelyEmptyForValidation(value)) return true;
  const trimmed = (value ?? '').trim();
  const parts = trimmed.split('/');
  if (parts.length !== 2) return false;
  const week = Number.parseInt(parts[0] ?? '', 10);
  const year = Number.parseInt(parts[1] ?? '', 10);
  if (!Number.isFinite(week) || !Number.isFinite(year)) return false;
  if (week < 1 || week > 53) return false;
  if (year < MIN_YEAR || year > getCurrentYear()) return false;
  return parseWeekString(trimmed) !== null;
};

const isValidDateValue = (value: string | undefined): boolean => {
  if (isStandardLoenTableValueEffectivelyEmptyForValidation(value)) return true;
  return isISODateString(value);
};

export const buildStandardLoenCellErrors = (rows: readonly StandardLoenTableRow[], loenperiode: Loenperiode): Record<string, true> => {
  const errors: Record<string, true> = {};
  for (const row of rows) {
    if (loenperiode === 'maaned') {
      if (!isValidMonthValue(row.col0_maaned)) errors[`${row.id}:col0_maaned`] = true;
      if (!isValidYearValue(row.col1_maaned)) errors[`${row.id}:col1_maaned`] = true;
    } else if (loenperiode === 'uge') {
      if (!isValidWeekValue(row.col0_uge)) errors[`${row.id}:col0_uge`] = true;
      if (!isValidWeekValue(row.col1_uge)) errors[`${row.id}:col1_uge`] = true;
      if (hasAarsloenPeriodOrderError(row, loenperiode)) {
        errors[`${row.id}:col0_uge`] = true;
        errors[`${row.id}:col1_uge`] = true;
      }
    } else {
      if (!isValidDateValue(row.col0_dag)) errors[`${row.id}:col0_dag`] = true;
      if (!isValidDateValue(row.col1_dag)) errors[`${row.id}:col1_dag`] = true;
      if (hasAarsloenPeriodOrderError(row, loenperiode)) {
        errors[`${row.id}:col0_dag`] = true;
        errors[`${row.id}:col1_dag`] = true;
      }
    }
  }
  return errors;
};

const isValidOffentligDatoValue = (value: string | undefined): boolean => {
  if (isOffentligeYdelserTableValueEffectivelyEmptyForValidation(value)) return true;
  return isISODateString(value);
};

export const buildOffentligeYdelserCellErrors = (rows: readonly OffentligeYdelserRow[]): Record<string, true> => {
  const errors: Record<string, true> = {};
  for (const row of rows) {
    if (!isValidOffentligDatoValue(row.fraDato)) errors[buildOffentligeYdelserCellKey(row.id, 'fraDato')] = true;
    if (!isValidOffentligDatoValue(row.tilDato)) errors[buildOffentligeYdelserCellKey(row.id, 'tilDato')] = true;
    if (row.ydelse !== undefined && !isOffentligeYdelserAmountValueValidForValidation(row.ydelse)) {
      errors[buildOffentligeYdelserCellKey(row.id, 'ydelse')] = true;
    }
    if (row.tillaeg !== undefined && !isOffentligeYdelserAmountValueValidForValidation(row.tillaeg)) {
      errors[buildOffentligeYdelserCellKey(row.id, 'tillaeg')] = true;
    }
  }
  return errors;
};

export const getStandardLoenErrorRowIdSet = (
  rows: readonly StandardLoenTableRow[],
  loenperiode: Loenperiode,
  tillaegAngivesSom: TillaegAngivesSom = 'procent'
): ReadonlySet<string> => {
  const cellErrors = buildStandardLoenCellErrors(rows, loenperiode);
  const validation = getStandardLoenTableValidation({ rows, loenperiode, cellErrorsByCellKey: cellErrors, tillaegAngivesSom });
  return new Set(validation.summary.rowIssues.filter((issue) => issue.level === 'error').map((issue) => issue.rowId));
};

const hasPositiveAmountInput = (row: StandardLoenTableRow): boolean => {
  return AARSLOEN_AMOUNT_COLUMN_KEYS.some((colKey) => {
    // Zero beløb giver ikke denne fejl. Reglen gælder kun rækker med faktisk positiv lønindtastning.
    const value = amountValueToNumber(row[colKey]);
    return typeof value === 'number' && Number.isFinite(value) && value > 0;
  });
};

const getFilledAmountColumnKeys = (row: StandardLoenTableRow): readonly StandardLoenTableColumnKey[] => {
  return AARSLOEN_AMOUNT_COLUMN_KEYS.filter((colKey) => !isStandardLoenTableValueEffectivelyEmptyForValidation(row[colKey]));
};

export const buildStandardLoenZeroArbejdsdageIssues = (
  values: AarsloenZeroArbejdsdageValidationInput,
  employmentId: string
): ReadonlyArray<AarsloenZeroArbejdsdageIssue> => {
  if (computeTafBeregningsenhed(values) !== TAF_BEREGNES_SOM.ARBEJDSDAGE) return [];

  const employment = (values.loenindkomstAnsaettelsesforhold ?? []).find((af) => af.id === employmentId);
  if (!employment) return [];

  // Med løn under ferie udgår en ferierækkes løn; advarslens «Lønnen medregnes i indkomsten» gælder da ikke.
  const ferieOgFravaersperioder = resolveFordelingensFerieperioder(values, employment);
  const issues: AarsloenZeroArbejdsdageIssue[] = [];

  for (const row of employment.indtaegtsoplysningerTableData ?? []) {
    if (!hasPositiveAmountInput(row)) continue;

    const interval = parseAarsloenRowInterval(row, employment.loenperiode);
    if (!interval) continue;

    const fra = dateToISO(interval.start);
    const til = dateToISO(interval.end);
    if (!fra || !til) continue;

    const arbejdsdageSet = buildLoenArbejdsdageSet({ fra, til }, ferieOgFravaersperioder);
    if (arbejdsdageSet.size > 0) continue;

    const colKeys = getFilledAmountColumnKeys(row);
    if (colKeys.length === 0) continue;

    issues.push({
      rowId: row.id,
      colKeys,
      message: buildLoenindkomstZeroArbejdsdageMessage(interval.start, interval.end),
    });
  }

  return issues;
};

export const getOffentligeYdelserErrorRowIdSet = (rows: readonly OffentligeYdelserRow[]): ReadonlySet<string> => {
  const cellErrors = buildOffentligeYdelserCellErrors(rows);
  const validation = getOffentligeYdelserTableValidation({ rows, cellErrorsByCellKey: cellErrors });
  return new Set(validation.summary.rowIssues.filter((issue) => issue.level === 'error').map((issue) => issue.rowId));
};
