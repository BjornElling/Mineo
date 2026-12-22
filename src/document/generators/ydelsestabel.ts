/**
 * Lønpakken for en offentligt ansat i dokumenterne: én linje for hver ydelse med sats, grundlag og beløb, og noterne og
 * aftalerne under tabellen. Erstatningsopgørelsens bilag og årslønnen bruger den samme opstilling.
 */

import { formatAsAmount } from '../../utils/formatUtils';
import type { DocumentComposer } from '../model/documentModel';
import { PDF_CONTENT_WIDTH_MM } from '../layout/pdfConfig';
import type { CellSpec, ColumnSpec, RowSpec, TableSpec } from '../layout/tableSpec';

export type Ydelsestabelraekke = Readonly<{ navn: string; sats?: string; grundlag?: string; beloeb?: number }>;

/** Linjerne, der gælder fra samme dato. Datoerne står kun ved den første af dem. */
export type Ydelsestabelgruppe = Readonly<{
  datoer: readonly string[];
  raekker: readonly Ydelsestabelraekke[];
  /** Summen af gruppens beløb. */
  ialt?: number;
}>;

/**
 * Faste bredder, så den længste ydelse står på én linje i både PDF og Word, og to opstillinger under hinanden flugter.
 * Word måler ikke teksten og ville ellers dele kolonnerne lige og brække navnene midt i et ord.
 */
const BREDDE_MM = { dato: 18, ydelse: 50, sats: 15, beloeb: 24 } as const;

const formatBeloeb = (beloeb: number): string => formatAsAmount(beloeb, 2);

export const buildYdelsestabel = ({ datooverskrifter, grupper, medBeloeb, ialt }: Readonly<{
  datooverskrifter: readonly string[];
  grupper: readonly Ydelsestabelgruppe[];
  medBeloeb: boolean;
  /** Den sidste linje, når tabellen har én samlet sum. */
  ialt?: number;
}>): TableSpec => {
  const grundlagsbredde = PDF_CONTENT_WIDTH_MM
    - datooverskrifter.length * BREDDE_MM.dato
    - BREDDE_MM.ydelse
    - BREDDE_MM.sats
    - (medBeloeb ? BREDDE_MM.beloeb : 0);
  const columns: readonly ColumnSpec[] = [
    ...datooverskrifter.map((): ColumnSpec => ({ width: { kind: 'fixed', mm: BREDDE_MM.dato }, align: 'center' })),
    { width: { kind: 'fixed', mm: BREDDE_MM.ydelse }, align: 'left' },
    { width: { kind: 'fixed', mm: BREDDE_MM.sats }, align: 'right' },
    { width: { kind: 'fixed', mm: grundlagsbredde }, align: 'left' },
    ...(medBeloeb ? [{ width: { kind: 'fixed', mm: BREDDE_MM.beloeb }, align: 'right' } satisfies ColumnSpec] : []),
  ];
  const tomme = (antal: number): readonly CellSpec[] => Array.from({ length: antal }, () => ({ text: '' }));
  const sumraekke = (sum: number): RowSpec => ({
    kind: 'total',
    cells: [
      ...tomme(datooverskrifter.length),
      { text: 'I alt', align: 'left', bold: true },
      ...tomme(2),
      { text: formatBeloeb(sum), align: 'right', bold: true, separatorAbove: true },
    ],
  });
  return {
    columns,
    hasHeaderRow: true,
    rows: [
      {
        kind: 'header',
        cells: [
          ...datooverskrifter.map((text): CellSpec => ({ text, align: 'center' })),
          { text: 'Ydelse', align: 'left' },
          { text: 'Sats', align: 'right' },
          { text: 'Beregnes af', align: 'left' },
          ...(medBeloeb ? [{ text: 'Beløb', align: 'right' } satisfies CellSpec] : []),
        ],
      },
      ...grupper.flatMap(({ datoer, raekker, ialt: gruppesum }): readonly RowSpec[] => [
        ...raekker.map(({ navn, sats, grundlag, beloeb }, index): RowSpec => ({
          cells: [
            ...(index === 0 ? datoer.map((text) => ({ text })) : tomme(datooverskrifter.length)),
            { text: navn },
            { text: sats ?? '' },
            { text: grundlag ?? '' },
            ...(medBeloeb ? [{ text: beloeb === undefined ? '' : formatBeloeb(beloeb) }] : []),
          ],
        })),
        ...(gruppesum === undefined ? [] : [sumraekke(gruppesum)]),
      ]),
      ...(ialt === undefined ? [] : [sumraekke(ialt)]),
    ],
  };
};

/** Noterne til satserne og derefter de aftaler, satserne står i. */
export const skrivYdelsesnoter = (
  writer: Pick<DocumentComposer, 'addSectionSpacer' | 'writeWrappedText'>,
  { noter, kilder }: Readonly<{ noter: readonly string[]; kilder: readonly string[] }>,
): void => {
  if (noter.length > 0) {
    writer.addSectionSpacer();
    noter.forEach((note) => writer.writeWrappedText(note));
  }
  if (kilder.length > 0) {
    writer.addSectionSpacer();
    // En sats, brugeren selv har skrevet, har ingen kilde. Overskriften må derfor ikke love, at alle satserne er nævnt.
    writer.writeWrappedText('Kilder til satserne:', { keepWithNext: true });
    kilder.forEach((kilde) => writer.writeWrappedText(kilde));
  }
};
