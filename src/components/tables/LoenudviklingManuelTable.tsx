import * as React from 'react';
import { StandardGridHeaderCell, StandardGridTable } from './StandardGridTable';
import { RowDeleteButton, rowDeleteLaneStyle } from './RowDeleteButton';
import { GridReadOnlyLockedCell } from './GridReadOnlyLockedCell';
import { getStandardGridBodyRowStyle, getStandardGridCellStyle } from './gridCore/standardGridStyles';
import { bindSortableHeader, useTableSort } from './useTableSort';
import { usePersistSortedCollectionOrder } from './useSortedCollectionTable';
import { useCollectionTable } from './useCollectionTable';
import {
  GridAmountCell,
  GridDateCell,
  GridPercentCell,
} from '../../inputCore/react/fields/gridCells';
import { useFieldLabel } from '../../inputCore/react/useFieldLabel';
import type { CollectionRef } from '../../inputCore/fieldAddress';
import type { ManualBindings } from '../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import type { LoenudviklingManuelRow } from '../../schemas/formSchemas';
import { amountValueToNumber } from '../../utils/expressionAmount';
import { formatPercentDisplay } from '../../utils/percentDraftCore';
import { INPUT_UNIT_SUFFIX, appendInputUnitSuffix, withInputUnitPlaceholderSuffix } from '../../utils/inputUnit';
import { TWO_DECIMAL_PERCENT_PLACEHOLDER } from '../../utils/percentInputUtils';
import {
  generateLoenudviklingRowId,
  initialLoenudviklingManuelRow,
} from '../../domain/erstatningsopgoerelse/helpers/eoRowInitialValues';
import { resolveManualRegulationBasisRowId } from '../../domain/erstatningsopgoerelse/manualRegulationBasisCommit';
import { activeFieldIssue, type FieldIssueSet } from '../../inputCore/inputIssue';
import { serializeFieldAddress, type FieldAddress, type SerializedFieldAddress } from '../../inputCore/fieldAddress';
import type { FieldWarning } from '../../inputCore/fieldWarning';

const LOCKED_PERCENT_PLACEHOLDER = withInputUnitPlaceholderSuffix(
  TWO_DECIMAL_PERCENT_PLACEHOLDER,
  INPUT_UNIT_SUFFIX.percent
);
const formatLockedPercent = (value: number | undefined) =>
  appendInputUnitSuffix(formatPercentDisplay(value, true), INPUT_UNIT_SUFFIX.percent);
const createEmptyRow = (id: string): LoenudviklingManuelRow => ({ ...initialLoenudviklingManuelRow, id });

export type LoenudviklingManuelTableProps = Readonly<{
  bindings: ManualBindings;
  collection: CollectionRef;
  committedRows: readonly LoenudviklingManuelRow[];
  /** Projekterede celleregler (dato før basisdatoen, dublet-dato, feriesatsen) – rød ring på cellen. */
  ruleIssues: FieldIssueSet;
  /** Gule celler: ingen ændringer i lang tid, en grundløn over ti gange rækken før, en usædvanlig feriesats. */
  cellWarnings?: ReadonlyMap<SerializedFieldAddress, FieldWarning>;
  baseDateDisplay: string;
  baseDateISO?: string;
  baseDateErrorMessage?: string;
  baseDateInfoTooltipText?: string;
  baseRowPercentErrors?: Partial<Record<'feriepenge' | 'shSoSats' | 'fritvalg' | 'agPension', string>>;
  readOnlyBaseRowPercentFields?: boolean;
  useSmallFont?: boolean;
  locationPrefix: string;
  /**
   * route + tabKey er eksplicit navigation-metadata (§2.7). Tabellen renderes i to fane-kontekster
   * (Lønindkomst under et ansættelsesforhold og EO-oplysninger under "Indtægt før skaden"), så
   * kalderen leverer den korrekte fane – den kan ikke udledes af `locationPrefix`.
   */
  locationNav: Readonly<{ route: string; tabKey: string | null }>;
}>;

export default function LoenudviklingManuelTable({
  bindings,
  collection,
  committedRows,
  ruleIssues,
  cellWarnings,
  baseDateDisplay,
  baseDateISO,
  baseDateErrorMessage,
  baseDateInfoTooltipText,
  baseRowPercentErrors,
  readOnlyBaseRowPercentFields = false,
  useSmallFont = false,
  locationPrefix,
  locationNav,
}: LoenudviklingManuelTableProps) {
  const baseRowId = committedRows[0]?.id;
  const table = useCollectionTable({
    collection,
    committedRows,
    createRowId: generateLoenudviklingRowId,
    createEmptyRow,
    locationPrefix,
    locationNav,
  });
  const persistSortedOrder = usePersistSortedCollectionOrder(collection);
  const columns = React.useMemo(() => [
    { colId: 'dato', getSortValue: (row: LoenudviklingManuelRow) => row.id === baseRowId ? baseDateISO : row.dato },
    { colId: 'grundloen', getSortValue: (row: LoenudviklingManuelRow) => amountValueToNumber(row.grundloen) },
    { colId: 'feriepenge', getSortValue: (row: LoenudviklingManuelRow) => row.feriepenge },
    { colId: 'shSoSats', getSortValue: (row: LoenudviklingManuelRow) => row.shSoSats },
    { colId: 'fritvalg', getSortValue: (row: LoenudviklingManuelRow) => row.fritvalg },
    { colId: 'agPension', getSortValue: (row: LoenudviklingManuelRow) => row.agPension },
  ], [baseDateISO, baseRowId]);
  const getRowId = React.useCallback((row: LoenudviklingManuelRow) => row.id, []);
  const sort = useTableSort({
    rows: committedRows,
    anchorRowId: baseRowId,
    getRowId,
    isRowEmpty: (row) => table.isRowEmpty(row.id),
    columns,
    onSortedRowsChange: (next) => persistSortedOrder(next.map(getRowId)),
  });
  // Basisrækken er programstyret og ankres først; resten følger sorteringen. Den orden er
  // tabellens visningsorden, og render-modellen bygges af den ÉT sted (`buildRenderRows`) –
  // ikke ved at permutere en færdigbygget model på plads bagefter.
  const orderedRows = React.useMemo(
    () => table.buildRenderRows(sort.sortedRows),
    [sort.sortedRows, table]
  );
  // Fail-closed for ældre/ufuldstændig state: selv uden en canonical basisrække er den første synlige række
  // programstyret. Datoen må aldrig falde tilbage til en redigerbar placeholder.
  const visibleBaseRowId = resolveManualRegulationBasisRowId(committedRows, orderedRows);
  // Kolonnen er et INDTASTNINGSFELT for satsen og bærer derfor feltets eget navn, der følger «Fuld løn under ferie»
  // og ikke indtastningen (`feriepenge-begreber-contract.md` §2a) – ikke fællesbetegnelsen «Feriepenge».
  // Navnet er feltets, så tabelhoved og feltfejl ikke kan kalde samme celle to ting; linjeskiftet i det
  // generiske navn er ren layout for den 140 px brede kolonne, præcis som i løntabellens overskrifter.
  // Alle rækker har samme navn; den første er der altid, om ikke andet som tom indtastningsrække.
  const ferieLabel = useFieldLabel(table.buildCellSpec(orderedRows[0]!, bindings.manualFields.feriepenge, 2).field);
  const headers = [
    'Dato',
    'Grundløn',
    ferieLabel.replace('/-', '/\n-'),
    'SH/SO-sats',
    'Fritvalg',
    'AG-pension',
  ] as const;
  const keys = ['dato', 'grundloen', 'feriepenge', 'shSoSats', 'fritvalg', 'agPension'] as const;

  return (
    <StandardGridTable tableWidth="1130px" useSmallFont={useSmallFont}>
      <colgroup>{[140, 140, 140, 140, 140, 150].map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
      <thead><tr>{headers.map((header, index) => (
        <StandardGridHeaderCell key={header} {...bindSortableHeader(sort, keys[index]!)}>
          {/* `pre-line` gør overskriftens linjeskift virksomt; headercellen er ellers `nowrap` med
              ellipsis, så et langt navn ville blive afkortet i stedet for ombrudt. Samme form som
              `StandardLoenTable`s overskrifter. */}
          <span style={{ whiteSpace: 'pre-line' }}>{header}</span>
        </StandardGridHeaderCell>
      ))}</tr></thead>
      <tbody>{orderedRows.map((renderRow, rowIndex) => {
        const row = table.committedById.get(renderRow.rowId);
        const isBase = renderRow.rowId === visibleBaseRowId;
        const gc = (colIndex: number) => ({ rowId: renderRow.rowId, colIndex });
        const dateCell = table.buildCellSpec(renderRow, bindings.manualFields.dato, 0);
        const grundloenCell = table.buildCellSpec(renderRow, bindings.manualFields.grundloen, 1);
        // Den projekterede regel og den gule advarsel slås op på cellens EGEN bundne adresse (hele ejerstien
        // er med), så de ikke kan ramme et andet kort.
        const cellProps = (address: FieldAddress) => {
          const key = serializeFieldAddress(address);
          const ruleIssue = activeFieldIssue(ruleIssues, key);
          const warning = cellWarnings?.get(key);
          return {
            ...(ruleIssue === undefined ? {} : { collectionRuleIssue: ruleIssue }),
            ...(warning === undefined ? {} : { warning }),
          };
        };
        const lockedPercent = (key: 'feriepenge' | 'shSoSats' | 'fritvalg' | 'agPension', colIndex: number) => (
          <GridReadOnlyLockedCell gridCell={gc(colIndex)} displayValue={formatLockedPercent(row?.[key])} align="right" errorMessage={baseRowPercentErrors?.[key]} infoTooltipText="Værdien angives ovenfor" placeholder={LOCKED_PERCENT_PLACEHOLDER} />
        );
        return <tr key={renderRow.rowId} data-mineo-row-id={renderRow.rowId} style={getStandardGridBodyRowStyle(rowIndex)}>
          <td style={getStandardGridCellStyle({ align: 'center' })}>{isBase
            ? <GridReadOnlyLockedCell gridCell={gc(0)} displayValue={baseDateDisplay} align="center" errorMessage={baseDateErrorMessage} infoTooltipText={baseDateInfoTooltipText} />
            : <GridDateCell gridCell={gc(0)} cell={dateCell} {...cellProps(dateCell.field.address)} />}</td>
          <td style={getStandardGridCellStyle({ align: 'right' })}><GridAmountCell gridCell={gc(1)} cell={grundloenCell} {...cellProps(grundloenCell.field.address)} /></td>
          {(['feriepenge', 'shSoSats', 'fritvalg'] as const).map((key, index) => {
            const cell = table.buildCellSpec(renderRow, bindings.manualFields[key], index + 2);
            return <td key={key} style={getStandardGridCellStyle({ align: 'right' })}>{isBase && readOnlyBaseRowPercentFields ? lockedPercent(key, index + 2) : <GridPercentCell gridCell={gc(index + 2)} cell={cell} {...cellProps(cell.field.address)} />}</td>;
          })}
          <td style={rowDeleteLaneStyle(getStandardGridCellStyle({ align: 'right' }))}>{isBase && readOnlyBaseRowPercentFields ? lockedPercent('agPension', 5) : <GridPercentCell gridCell={gc(5)} cell={table.buildCellSpec(renderRow, bindings.manualFields.agPension, 5)} />}{renderRow.kind === 'existing' && !isBase && row !== undefined && !table.isRowEmpty(row.id) ? <RowDeleteButton onDelete={() => table.removeRow(row.id)} /> : null}</td>
        </tr>;
      })}</tbody>
    </StandardGridTable>
  );
}
