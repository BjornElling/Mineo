import * as React from 'react';
import { MenuItem, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import InfoTooltipIcon from '../common/InfoTooltipIcon';
import StandardLooseTable, { StandardLooseHeaderCell } from './StandardLooseTable';
import { RowDeleteButton, RowDeleteLaneCell } from './RowDeleteButton';
import { GridDateCell, GridIntegerCell } from '../../inputCore/react/fields/gridCells';
import GridChoiceCell from '../../inputCore/react/fields/GridChoiceCell';
import {
  eoTafPeriodeFraField,
  eoTafPeriodeLoseFeriedageField,
  eoTafPeriodeTilField,
  eoTafPeriodeTilstandField,
  eoTafPerioderCollection,
} from '../../inputCore/catalog/erstatningsopgoerelseDescriptors';
import { serializeFieldAddress, type CollectionRef, type SerializedFieldAddress } from '../../inputCore/fieldAddress';
import type { FieldIssue, FieldIssueSet } from '../../inputCore/inputIssue';
import type { FieldWarning } from '../../inputCore/fieldWarning';
import { TAF_LOSE_FERIEDAGE_LABEL } from '../../domain/erstatningsopgoerelse/validation/tafRowRules';
import { TAF_TILSTAND_LABELS, type TafPeriodeRow } from '../../schemas/formSchemas';
import { createEmptyTafCommittedRow, createTafRowId } from '../../domain/erstatningsopgoerelse/tables/tafTableModel';
import { formatAsAmountTrimmed } from '../../utils/formatUtils';
import { useCollectionTable } from './useCollectionTable';
import { usePersistSortedCollectionOrder, useSortedCollectionTable } from './useSortedCollectionTable';
import type { TableSaveOrderPath } from '../../utils/tableSaveOrderRegistry';
import { APP_ROUTES } from '../../config/pageNavigation';
import { EO_TAB_KEYS } from '../../config/eoTabKeys';

export type TafPeriodeTableProps = Readonly<{
  committedRows: readonly TafPeriodeRow[];
  derivedById: Readonly<Record<string, number | null>>;
  derivedColumnHeader: string;
  saveOrderPath?: TableSaveOrderPath;
  /**
   * Rækkereglerne, der ikke kan ligge på descriptoren – cutoff mod differencekrav/EET, overlap og for mange
   * løse feriedage (projekteret fra domænet, se `tafCutoffDateIssues.ts` og `tafRowCellIssues.ts`). Leveres
   * pr. celle på feltets EGEN adresse, så cellen behandler dem som enhver anden rød feltfejl.
   */
  cellIssues?: FieldIssueSet;
  /**
   * «Løse ferie-/feriefridage» vises kun, når TAF opgøres i arbejdsdage; i måneder fradrages de ikke.
   * Skjult er ikke udfyldt: værdierne bevares og kommer tilbage, hvis enheden skifter.
   */
  visLoseFeriedage: boolean;
  /**
   * Gule ringe pr. celle: på datoerne en periode uden arbejdsdage og en sammenhængende periode skrevet i to rækker,
   * på «Tilstand» de oplysninger, der taler imod den valgte tilstand. Ikke-blokerende.
   */
  cellWarnings?: ReadonlyMap<SerializedFieldAddress, FieldWarning>;
}>;

/** Overgangen fra fuld til delvis er en grænse i dagene, og derfor står datoreglen ved kolonnen. */
const TILSTAND_TOOLTIP = 'Vælg \'Delvist uarbejdsdygtig\' fra den dag, skadelidte ikke længere er fuldt sygemeldt – også ved fleksjob. '
  + 'Fra den dato beregnes der ikke længere feriegodtgørelse oven i løn under ferie.';

const createEmptyRow = (id: string): TafPeriodeRow => createEmptyTafCommittedRow(id);
const collection = eoTafPerioderCollection.template as CollectionRef;

const TafPeriodeTable = React.memo(({
  committedRows,
  derivedById,
  derivedColumnHeader,
  saveOrderPath,
  cellIssues,
  visLoseFeriedage,
  cellWarnings,
}: TafPeriodeTableProps) => {
  const columns = React.useMemo(() => [
    { colId: 'fra', getSortValue: (row: TafPeriodeRow) => row.fra },
    { colId: 'til', getSortValue: (row: TafPeriodeRow) => row.til },
    { colId: 'tilstand', getSortValue: (row: TafPeriodeRow) => row.tilstand },
    { colId: 'loseFeriedage', getSortValue: (row: TafPeriodeRow) => row.loseFeriedage },
    { colId: 'beregnet', getSortValue: (row: TafPeriodeRow) => derivedById[row.id] ?? undefined },
  ], [derivedById]);
  const table = useCollectionTable({
    collection,
    committedRows,
    createRowId: createTafRowId,
    createEmptyRow,
    locationPrefix: 'erstatningsopgoerelse.tafPerioder',
    // route + tabKey er eksplicit navigation-metadata (§2.7); TAF-perioderne bor på EO-oplysningerfanen.
    locationNav: { route: APP_ROUTES.erstatningsopgoerelse, tabKey: EO_TAB_KEYS.EO_OPLYSNINGER },
  });
  const persistSortedOrder = usePersistSortedCollectionOrder(collection);
  const { sortedRows, sortableHeader } = useSortedCollectionTable({
    committedRows,
    getRowId: (row) => row.id,
    isRowEmpty: (row) => table.isRowEmpty(row.id),
    columns,
    persistSortedOrder,
    saveOrderPath,
  });
  const renderOrder = table.buildRenderRows(sortedRows);

  return (
    <StandardLooseTable sx={{ width: visLoseFeriedage ? '1080px' : '880px', tableLayout: 'fixed', mb: 3, '& .MuiTableCell-root': { textAlign: 'center', whiteSpace: 'nowrap' }, '& thead th': { textAlign: 'center' } }}>
      <TableHead><TableRow>
        <StandardLooseHeaderCell sx={{ width: 180 }} {...sortableHeader('fra')}>Fra o.m.</StandardLooseHeaderCell>
        <StandardLooseHeaderCell sx={{ width: 180 }} {...sortableHeader('til')}>Til o.m.</StandardLooseHeaderCell>
        <StandardLooseHeaderCell sx={{ width: 260 }} {...sortableHeader('tilstand')}>
          Tilstand
          <InfoTooltipIcon title={TILSTAND_TOOLTIP} />
        </StandardLooseHeaderCell>
        {visLoseFeriedage ? (
          <StandardLooseHeaderCell sx={{ width: 200 }} {...sortableHeader('loseFeriedage')}>{TAF_LOSE_FERIEDAGE_LABEL}</StandardLooseHeaderCell>
        ) : null}
        <StandardLooseHeaderCell sx={{ width: 260 }} {...sortableHeader('beregnet')}>
          {derivedColumnHeader}
          <InfoTooltipIcon title={`Kun ${derivedColumnHeader} i EO-perioden fremgår`} />
        </StandardLooseHeaderCell>
      </TableRow></TableHead>
      <TableBody>{renderOrder.map((row) => {
        const committed = table.committedById.get(row.rowId);
        const calculated = committed === undefined ? null : (derivedById[committed.id] ?? null);
        // Cutoff-issuet slås op på cellens EGEN, allerede bundne feltadresse. Spec'ets `field` er bundet
        // med hele ejerstien (§2.2), så opslaget kan ikke ramme en anden række end den, cellen redigerer.
        const fraCell = table.buildCellSpec(row, eoTafPeriodeFraField, 0);
        const tilCell = table.buildCellSpec(row, eoTafPeriodeTilField, 1);
        const tilstandCell = table.buildCellSpec(row, eoTafPeriodeTilstandField, 2);
        const loseCell = table.buildCellSpec(row, eoTafPeriodeLoseFeriedageField, 3);
        const issueFor = (cell: { field: { address: Parameters<typeof serializeFieldAddress>[0] } }):
          FieldIssue | undefined =>
          cellIssues?.get(serializeFieldAddress(cell.field.address));
        const fraIssue = issueFor(fraCell);
        const tilIssue = issueFor(tilCell);
        const loseIssue = issueFor(loseCell);
        const fraWarning = cellWarnings?.get(serializeFieldAddress(fraCell.field.address));
        const tilWarning = cellWarnings?.get(serializeFieldAddress(tilCell.field.address));
        const tilstandWarning = cellWarnings?.get(serializeFieldAddress(tilstandCell.field.address));
        return <TableRow key={row.rowId} data-mineo-row-id={row.rowId}>
          <TableCell><GridDateCell
            gridCell={{ rowId: row.rowId, colIndex: 0 }}
            cell={fraCell}
            {...(fraIssue === undefined ? {} : { collectionRuleIssue: fraIssue })}
            {...(fraWarning === undefined ? {} : { warning: fraWarning })}
          /></TableCell>
          <TableCell><GridDateCell
            gridCell={{ rowId: row.rowId, colIndex: 1 }}
            cell={tilCell}
            {...(tilIssue === undefined ? {} : { collectionRuleIssue: tilIssue })}
            {...(tilWarning === undefined ? {} : { warning: tilWarning })}
          /></TableCell>
          <TableCell><GridChoiceCell
            gridCell={{ rowId: row.rowId, colIndex: 2 }}
            cell={tilstandCell}
            placeholder="Vælg tilstand"
            {...(tilstandWarning === undefined ? {} : { warning: tilstandWarning })}
          >
            {TAF_TILSTAND_LABELS.options.map(({ value, label }) => (
              <MenuItem key={value} value={value}>{label}</MenuItem>
            ))}
          </GridChoiceCell></TableCell>
          {visLoseFeriedage ? (
            <TableCell><GridIntegerCell
              gridCell={{ rowId: row.rowId, colIndex: 3 }}
              cell={loseCell}
              {...(loseIssue === undefined ? {} : { collectionRuleIssue: loseIssue })}
            /></TableCell>
          ) : null}
          <RowDeleteLaneCell>
            <Typography variant="body1">{calculated === null ? '' : formatAsAmountTrimmed(calculated)}</Typography>
            {committed !== undefined && !table.isRowEmpty(committed.id) ? <RowDeleteButton onDelete={() => table.removeRow(committed.id)} /> : null}
          </RowDeleteLaneCell>
        </TableRow>;
      })}</TableBody>
    </StandardLooseTable>
  );
});

TafPeriodeTable.displayName = 'TafPeriodeTable';
export default TafPeriodeTable;
