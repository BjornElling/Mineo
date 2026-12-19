import * as React from 'react';
import { StandardGridHeaderCell, StandardGridTable } from './StandardGridTable';
import { RowDeleteButton, rowDeleteLaneStyle } from './RowDeleteButton';
import { GridReadOnlyLockedCell } from './GridReadOnlyLockedCell';
import { getStandardGridBodyRowStyle, getStandardGridCellStyle } from './gridCore/standardGridStyles';
import { collectionLocationPrefix } from '../../inputCore/react/cellSpecBuilder';
import type { TableSaveOrderPath } from '../../utils/tableSaveOrderRegistry';
import { usePersistSortedCollectionOrder, useSortedCollectionTable } from './useSortedCollectionTable';
import { useCollectionTable } from './useCollectionTable';
import { GridDateCell, GridPercentCell } from '../../inputCore/react/fields/gridCells';
import { eoLoenindkomstSatsFields } from '../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import type { CollectionRef } from '../../inputCore/fieldAddress';
import { serializeFieldAddress, type FieldAddress, type SerializedFieldAddress } from '../../inputCore/fieldAddress';
import { activeFieldIssue, type FieldIssueSet } from '../../inputCore/inputIssue';
import type { FieldWarning } from '../../inputCore/fieldWarning';
import type { LoenindkomstSatsRow } from '../../schemas/formSchemas';
import { generateLoenindkomstSatsRowId } from '../../domain/erstatningsopgoerelse/helpers/eoRowInitialValues';
import {
  erSatsKolonneIBrug,
  type LoenindkomstSatsKolonne,
  type LoenindkomstSatsTillaegKolonne,
} from '../../domain/erstatningsopgoerelse/helpers/loenindkomstSatsTabel';

const createEmptyRow = (id: string): LoenindkomstSatsRow => ({
  id,
  dato: undefined,
  feriePct: undefined,
  fritvalgPct: undefined,
  shSoPct: undefined,
  pensionPct: undefined,
});

/** Teksten i en celle, overenskomsten leverer. Satserne pr. periode står i bilaget. */
const OVERENSKOMST_CELLE_TEKST = 'Overenskomst';

export type LoenindkomstSatsTableProps = Readonly<{
  collection: CollectionRef;
  committedRows: readonly LoenindkomstSatsRow[];
  /**
   * Id'et, tabellens første tomme indtastningsrække får, så længe det ikke er en gemt række: en fejl i en tom tabel
   * (manglende satser) adresseres til netop den rækkes dato (`resolveFoersteSatsRaekkeId`).
   */
  foersteRaekkeId: string;
  /** Satstabellens projekterede regler (manglende satser, dubletdato, tom celle i en udfyldt kolonne). */
  ruleIssues: FieldIssueSet;
  /** Gule celler: en usædvanlig feriesats. */
  cellWarnings?: ReadonlyMap<SerializedFieldAddress, FieldWarning>;
  /** Er cellen låst, fordi overenskomsten leverer satsen i hele rækkens periode? */
  erCelleLaast: (row: LoenindkomstSatsRow, kolonne: LoenindkomstSatsTillaegKolonne) => boolean;
  /** Leverer overenskomsten satsen for kolonnen på alle datoer? Låser også den tomme indtastningsrække. */
  erKolonneLaast: (kolonne: LoenindkomstSatsTillaegKolonne) => boolean;
  useSmallFont?: boolean;
  saveOrderPath: TableSaveOrderPath;
  locationNav: Readonly<{ route: string; tabKey: string | null }>;
}>;

/**
 * Satstabellen for den faktisk optjente løn ved angivet dags- eller månedsløn. Hver række gælder fra og med sin dato
 * til dagen før næste række; sidste række fortsætter fremad. Rækkerne kan tastes i vilkårlig rækkefølge og sorteres
 * med kolonneoverskrifterne – som den manuelle lønudvikling, men uden en låst basisrække.
 */
export default function LoenindkomstSatsTable({
  collection,
  committedRows,
  foersteRaekkeId,
  ruleIssues,
  cellWarnings,
  erCelleLaast,
  erKolonneLaast,
  useSmallFont = false,
  saveOrderPath,
  locationNav,
}: LoenindkomstSatsTableProps) {
  // Første id skal være først i tabellens sekvens, også når rækken allerede findes ved mount.
  // Ellers får den tomme række efter sletning en anden adresse end linket fra «Fejl og advarsler».
  const [createRowId] = React.useState(() => {
    let first = true;
    return () => {
      if (!first) return generateLoenindkomstSatsRowId();
      first = false;
      return foersteRaekkeId;
    };
  });
  const table = useCollectionTable({
    collection,
    committedRows,
    createRowId,
    createEmptyRow,
    locationPrefix: collectionLocationPrefix(collection),
    locationNav,
  });
  const persistSortedOrder = usePersistSortedCollectionOrder(collection);
  const columns = React.useMemo(() => [
    { colId: 'dato', getSortValue: (row: LoenindkomstSatsRow) => row.dato },
    { colId: 'feriePct', getSortValue: (row: LoenindkomstSatsRow) => row.feriePct },
    { colId: 'fritvalgPct', getSortValue: (row: LoenindkomstSatsRow) => row.fritvalgPct },
    { colId: 'shSoPct', getSortValue: (row: LoenindkomstSatsRow) => row.shSoPct },
    { colId: 'pensionPct', getSortValue: (row: LoenindkomstSatsRow) => row.pensionPct },
  ], []);
  const getRowId = React.useCallback((row: LoenindkomstSatsRow) => row.id, []);
  const sort = useSortedCollectionTable({
    committedRows,
    getRowId,
    isRowEmpty: (row) => table.isRowEmpty(row.id),
    columns,
    persistSortedOrder,
    saveOrderPath,
  });
  const orderedRows = React.useMemo(() => table.buildRenderRows(sort.sortedRows), [sort.sortedRows, table]);

  const keys = ['dato', 'feriePct', 'fritvalgPct', 'shSoPct', 'pensionPct'] as const satisfies readonly ('dato' | LoenindkomstSatsKolonne)[];

  return (
    <StandardGridTable tableWidth="770px" useSmallFont={useSmallFont}>
      <colgroup>{[140, 150, 140, 140, 200].map((width, index) => <col key={index} style={{ width }} />)}</colgroup>
      <thead><tr>{keys.map((key) => (
        <StandardGridHeaderCell key={key} {...sort.sortableHeader(key)}>
          <span style={{ whiteSpace: 'pre-line' }}>{eoLoenindkomstSatsFields[key].label.replace('/-', '/\n-').replace('Arbejdsgivers ', 'Arbejdsgivers\n')}</span>
        </StandardGridHeaderCell>
      ))}</tr></thead>
      <tbody>{orderedRows.map((renderRow, rowIndex) => {
        const row = renderRow.kind === 'existing' ? table.committedById.get(renderRow.rowId) : undefined;
        const gc = (colIndex: number) => ({ rowId: renderRow.rowId, colIndex });
        const cellProps = (address: FieldAddress) => {
          const key = serializeFieldAddress(address);
          const ruleIssue = activeFieldIssue(ruleIssues, key);
          const warning = cellWarnings?.get(key);
          return {
            ...(ruleIssue === undefined ? {} : { collectionRuleIssue: ruleIssue }),
            ...(warning === undefined ? {} : { warning }),
          };
        };
        // En tom celle i en kolonne, der er udfyldt andre steder, er en manglende sats – ikke 0 %. Pladsholderen må
        // ikke ligne en værdi, der regnes med.
        const placeholderFor = (kolonne: LoenindkomstSatsKolonne): { placeholder?: string } =>
          erSatsKolonneIBrug(committedRows, kolonne) ? { placeholder: '' } : {};
        const percentCell = (kolonne: LoenindkomstSatsKolonne, colIndex: number) => {
          const cell = table.buildCellSpec(renderRow, eoLoenindkomstSatsFields[kolonne], colIndex);
          return <GridPercentCell gridCell={gc(colIndex)} cell={cell} {...placeholderFor(kolonne)} {...cellProps(cell.field.address)} />;
        };
        const tillaegCelle = (kolonne: LoenindkomstSatsTillaegKolonne, colIndex: number) => {
          const laast = row === undefined ? erKolonneLaast(kolonne) : erCelleLaast(row, kolonne);
          return laast
            ? <GridReadOnlyLockedCell gridCell={gc(colIndex)} displayValue={OVERENSKOMST_CELLE_TEKST} align="right" infoTooltipText="Fastsat af overenskomsten – satserne pr. periode står i bilaget" />
            : percentCell(kolonne, colIndex);
        };
        const dateCell = table.buildCellSpec(renderRow, eoLoenindkomstSatsFields.dato, 0);
        return <tr key={renderRow.rowId} data-mineo-row-id={renderRow.rowId} style={getStandardGridBodyRowStyle(rowIndex)}>
          <td style={getStandardGridCellStyle({ align: 'center' })}>
            <GridDateCell
              gridCell={gc(0)}
              cell={dateCell}
              {...cellProps(dateCell.field.address)}
            />
          </td>
          <td style={getStandardGridCellStyle({ align: 'right' })}>{percentCell('feriePct', 1)}</td>
          {(['fritvalgPct', 'shSoPct'] as const).map((kolonne, index) => (
            <td key={kolonne} style={getStandardGridCellStyle({ align: 'right' })}>{tillaegCelle(kolonne, index + 2)}</td>
          ))}
          <td style={rowDeleteLaneStyle(getStandardGridCellStyle({ align: 'right' }))}>
            {tillaegCelle('pensionPct', 4)}
            {renderRow.kind === 'existing' && row !== undefined && !table.isRowEmpty(row.id)
              ? <RowDeleteButton onDelete={() => table.removeRow(row.id)} />
              : null}
          </td>
        </tr>;
      })}</tbody>
    </StandardGridTable>
  );
}
