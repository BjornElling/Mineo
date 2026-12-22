import type { RowId } from '../../../utils/rowId';
import { tafTilstandEnum, type TafPeriodeRow } from '../../../schemas/formSchemas';
import { createRowId } from '../../../utils/rowId';
import { commitIsoDateFromDraftString } from '../../dates/dateCommit';
import { ensureRowsWithTrailingEmpty } from '../../../utils/tableRows';
import { isTafRowEmpty } from '../helpers/rowEmpty';
import type { TafDraftRow } from './tableDraftRows';
import { parseOptionalIntegerFromString } from '../../../utils/numberParsing';

export const createTafRowId = (): RowId => createRowId('taf_row');

export const createEmptyTafCommittedRow = (id: RowId): TafPeriodeRow => ({
  id,
  fra: undefined,
  til: undefined,
  tilstand: undefined,
  loseFeriedage: undefined,
});

export const ensureTafRows = (rows: TafPeriodeRow[] | undefined): TafPeriodeRow[] => {
  const normalized: TafPeriodeRow[] =
    Array.isArray(rows) && rows.length > 0
      ? rows.map((row) => ({
          id: row.id || createTafRowId(),
          fra: row.fra,
          til: row.til,
          tilstand: row.tilstand,
          loseFeriedage: row.loseFeriedage,
        }))
      : [createEmptyTafCommittedRow(createTafRowId())];

  return ensureRowsWithTrailingEmpty(normalized, isTafRowEmpty, () => createEmptyTafCommittedRow(createTafRowId()));
};

export const committedToTafDraftRows = (rows: TafPeriodeRow[]): TafDraftRow[] => {
  return rows.map((row) => ({
    id: row.id,
    fra: row.fra ?? '',
    til: row.til ?? '',
    tilstand: row.tilstand ?? '',
    loseFeriedage: typeof row.loseFeriedage === 'number' ? String(row.loseFeriedage) : '',
  }));
};

export const tafDraftToCommittedRow = (draft: TafDraftRow): TafPeriodeRow => {
  const parsedTilstand = tafTilstandEnum.safeParse(draft.tilstand.trim());
  return {
    id: draft.id,
    fra: commitIsoDateFromDraftString(draft.fra),
    til: commitIsoDateFromDraftString(draft.til),
    tilstand: parsedTilstand.success ? parsedTilstand.data : undefined,
    loseFeriedage: parseOptionalIntegerFromString(draft.loseFeriedage),
  };
};
