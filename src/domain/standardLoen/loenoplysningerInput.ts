import type { StandardLoenTableRow } from '../../schemas/formSchemas';
import { parseAmount } from '../../utils/numberParsing';
import { isStandardLoenTableValueEffectivelyEmptyForValidation } from './standardLoenTableValidation';

const AMOUNT_KEYS = ['col2', 'col3', 'col4', 'col5'] as const satisfies ReadonlyArray<keyof StandardLoenTableRow>;

/**
 * Om løntabellen har mindst ét indtastet beløb. Delt af Årsløn og EO's ansættelsesforhold, fordi begge flader
 * bruger samme løntabel og samme svar på «er der lønoplysninger?» (fx feriesatsens krav, `domain/loen/feriePctKrav.ts`).
 */
export const hasIndtastetLoenoplysninger = (rows: readonly StandardLoenTableRow[]): boolean => {
  return rows.some((row) => AMOUNT_KEYS.some((key) => !isStandardLoenTableValueEffectivelyEmptyForValidation(row[key])));
};

/** Om rækken har et beløb, der skal regnes tillæg af. Et indtastet 0 er en lønoplysning, men giver ingen tillæg. */
export const harLoenIRaekken = (row: StandardLoenTableRow): boolean => AMOUNT_KEYS.some((key) => parseAmount(row[key]) !== 0);
