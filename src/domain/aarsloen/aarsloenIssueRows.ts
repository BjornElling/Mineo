import type { FieldAddress } from '../../inputCore/fieldAddress';
import type { ConsumerIssue, FieldIssue } from '../../inputCore/inputIssue';
import { prefixFieldLabel, resolveFieldIssueSummaryText } from '../../inputCore/inputIssue';
import { STANDARD_LOEN_COLUMN_LABELS, type TableError } from '../../types/table';

/**
 * Årslønnens «Fejl og advarsler»: ALLE blokerende fejl og mangler samles i
 * én boks magen til de øvrige siders – ingen af dem står som tekst ved de enkelte felter (dér er der kun rød ring
 * og tooltip). Advarslerne står efter fejlene.
 *
 * Rækkerne bygges her som rene data, så boksen kun renderer. Et mål peger på feltet eller lønrækkens celle.
 */
export type AarsloenIssueTarget =
  | Readonly<{ kind: 'field'; address: FieldAddress; sectionName: string }>
  | Readonly<{ kind: 'cell'; error: Extract<TableError, { kind: 'cell' }>; sectionName: string }>;

export type AarsloenIssueRow = Readonly<{
  id: string;
  severity: 'error' | 'warning';
  message: string;
  target?: AarsloenIssueTarget;
}>;

const LOENFORHOLD = 'Lønforhold';
const SATSER = 'Satser';
const BEREGNINGSPRINCIPPER = 'Beregningsprincipper';
const INDTAEGTSOPLYSNINGER = 'Indtægtsoplysninger';

const SECTION_BY_FIELD: Readonly<Record<string, string>> = {
  'aarsloen.arbejdsgiver': LOENFORHOLD,
  'aarsloen.offentligtOmraade': LOENFORHOLD,
  'aarsloen.ansaettelsesform': LOENFORHOLD,
  'aarsloen.tillaegAngivesSom': LOENFORHOLD,
  'aarsloen.overenskomstId': LOENFORHOLD,
  'aarsloen.overenskomstLoenmodtager': LOENFORHOLD,
  'aarsloen.overenskomstArbejdsgiver': LOENFORHOLD,
  'aarsloen.reguleringsdato': LOENFORHOLD,
  'aarsloen.fuldLoenUnderFerie': LOENFORHOLD,
  'aarsloen.loenPaaHelligdage': LOENFORHOLD,
  'aarsloen.beregnStoreBededagstillaeg': LOENFORHOLD,
  'aarsloen.feriePct': SATSER,
  'aarsloen.fritvalgPct': SATSER,
  'aarsloen.shSoPct': SATSER,
  'aarsloen.storeBededagPct': SATSER,
  'aarsloen.pensionPct': SATSER,
  'aarsloen.pensionSatsvalg': SATSER,
  'aarsloen.fritvalgSatsvalg': SATSER,
  'aarsloen.ferietillaegSatsvalg': SATSER,
  'aarsloen.antalFeriedage': BEREGNINGSPRINCIPPER,
  'aarsloen.retTilSjetteFerieuge': BEREGNINGSPRINCIPPER,
};

/**
 * Feltets navn står foran beskeden, fordi boksen læses uden feltet foran sig – som på EO's beregningsfane.
 * Beskeden skal selv navngive feltet, fordi downloadknappens tooltip citerer den ordret.
 */
const formatFieldIssueMessage = (issue: FieldIssue | ConsumerIssue): string => {
  if (issue.kind === 'consumer' || issue.field === undefined) return issue.message;
  return prefixFieldLabel(issue.field.descriptor.label, issue.message);
};

const CELL_ISSUE_TEXT: Readonly<Record<Extract<TableError, { kind: 'cell' }>['issue'], string>> = {
  invalid: 'ugyldig værdi',
  partial_period: 'perioden er ikke udfyldt',
  missing_amount: 'beløbet mangler',
};

const cellIssueText = (
  error: Extract<TableError, { kind: 'cell' }>,
  cellIssues: ReadonlyMap<string, FieldIssue> | undefined
): string => {
  const issue = error.issue === 'invalid' ? cellIssues?.get(`${error.rowId}:${error.colKey}`) : undefined;
  return issue === undefined ? CELL_ISSUE_TEXT[error.issue] : resolveFieldIssueSummaryText(issue);
};

export const buildAarsloenIssueRows = (input: Readonly<{
  beregningsFejl: string | null;
  fieldIssues: readonly (FieldIssue | ConsumerIssue)[];
  feriedageIssues: readonly FieldIssue[];
  tableErrors: readonly TableError[];
  /** De ugyldige cellers egne feltissues (`rowId:colKey`); en konkret årsag erstatter «ugyldig værdi». */
  tableCellIssues?: ReadonlyMap<string, FieldIssue>;
  tableRowIds: readonly string[];
  downloadError: string | null;
  /** En advarsel om et felt eller en lønrække bærer adressen, så linjen fører dertil som EO's. `fieldId` siger feltets boks. */
  warnings: readonly Readonly<{ message: string; address?: FieldAddress; fieldId?: string }>[];
}>): readonly AarsloenIssueRow[] => {
  const rows: AarsloenIssueRow[] = [];
  const seen = new Set<string>();
  const push = (row: AarsloenIssueRow): void => {
    if (seen.has(row.id)) return;
    seen.add(row.id);
    rows.push(row);
  };

  for (const issue of [...input.fieldIssues, ...input.feriedageIssues]) {
    const field = issue.field;
    push({
      id: `field:${issue.code}`,
      severity: 'error',
      message: formatFieldIssueMessage(issue),
      ...(field === undefined ? {} : {
        target: { kind: 'field', address: field.address, sectionName: SECTION_BY_FIELD[field.descriptor.id] ?? LOENFORHOLD },
      }),
    });
  }

  // Rækkenummeret er rækkens plads i tabellen; flere celler i samme række med samme problem er én linje.
  for (const error of input.tableErrors) {
    if (error.kind !== 'cell') continue;
    const index = input.tableRowIds.indexOf(error.rowId);
    const raekke = index < 0 ? 'Lønrække' : `Lønrække ${index + 1}`;
    const kolonne = error.issue === 'partial_period' ? '' : `, ${STANDARD_LOEN_COLUMN_LABELS[error.colKey]}`;
    push({
      id: `cell:${error.rowId}:${error.issue}${error.issue === 'partial_period' ? '' : `:${error.colKey}`}`,
      severity: 'error',
      message: `${raekke}${kolonne}: ${cellIssueText(error, input.tableCellIssues)}`,
      target: { kind: 'cell', error, sectionName: INDTAEGTSOPLYSNINGER },
    });
  }

  if (input.beregningsFejl !== null && input.beregningsFejl.trim() !== '') {
    push({ id: 'beregning', severity: 'error', message: input.beregningsFejl });
  }
  if (input.downloadError !== null && input.downloadError.trim() !== '') {
    push({ id: 'download', severity: 'error', message: input.downloadError });
  }
  input.warnings.forEach(({ message, address, fieldId }, index) => push({
    id: `warning:${index}:${message}`,
    severity: 'warning',
    message,
    ...(address === undefined ? {} : { target: {
      kind: 'field', address, sectionName: SECTION_BY_FIELD[fieldId ?? ''] ?? INDTAEGTSOPLYSNINGER,
    } }),
  }));
  return rows;
};
