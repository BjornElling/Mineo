import type { DraftTextTarget } from '../../../components/inputs/draftAdmission';

// Ombrydning af en formel i den udvidede formellinje (`input-field-behavior-contract.md` §2.2a).
//
// Et tekstfelt ombryder kun ved et brudpunkt, browseren selv finder. I en formel som `1234+5678` finder den
// intet: efter Unicodes linjebrudsregler er tal og regnetegn ét udeleligt ord. Uden hjælp kan linjen derfor
// kun vælge mellem at lade formlen løbe ud over kanten og at bryde midt i et tal («1» / «234»).
//
// Løsningen er et usynligt brudpunkt (nulbredde-mellemrum) efter hvert regnetegn mellem to led. Det findes
// KUN i linjens visning: kladden – det, feltet, motoren, længdeværnet og udklipsholderen ser – indeholder det
// aldrig. Oversættelsen mellem de to sker ét sted, i {@link createFormulaLineTarget}, så resten af
// indtastningsvejen fortsat arbejder i kladdens egne positioner.

/** Det usynlige brudpunkt. Findes kun i linjens viste tekst, aldrig i kladden. */
export const FORMULA_BREAK = '​';

const BINARY_OPERATORS: ReadonlySet<string> = new Set(['+', '-', '*', '/', 'x']);
const OPERAND_END = /[0-9,)]/;

/**
 * Står der et brudpunkt efter tegnet på `index`? Kun efter et regnetegn, der står MELLEM to led: et
 * fortegn (`-5`, `5*-3`) skal blive ved sit tal, og et regnetegn til sidst har intet at bryde før.
 */
const hasBreakAfter = (draft: string, index: number): boolean =>
  BINARY_OPERATORS.has(draft[index] ?? '')
  && index > 0
  && OPERAND_END.test(draft[index - 1] ?? '')
  && index < draft.length - 1;

/** Kladden, som linjen viser den: med et brudpunkt efter hvert regnetegn mellem to led. */
export const withFormulaBreaks = (draft: string): string => {
  let display = '';
  for (let i = 0; i < draft.length; i += 1) {
    display += draft[i];
    if (hasBreakAfter(draft, i)) display += FORMULA_BREAK;
  }
  return display;
};

/** Den viste tekst tilbage til kladden. */
export const stripFormulaBreaks = (display: string): string => display.split(FORMULA_BREAK).join('');

/** En position i den viste tekst som position i kladden: antallet af synlige tegn før den. */
export const displayToDraftOffset = (display: string, offset: number): number => {
  let draftOffset = 0;
  const end = Math.min(offset, display.length);
  for (let i = 0; i < end; i += 1) {
    if (display[i] !== FORMULA_BREAK) draftOffset += 1;
  }
  return draftOffset;
};

/**
 * En position i kladden som position i den viste tekst. Følger der et brudpunkt, står markøren EFTER det –
 * altså foran næste led. Ombrydes linjen netop dér, står markøren derfor i starten af næste linje, hvor det
 * næste tegn kommer til at stå.
 */
export const draftToDisplayOffset = (draft: string, offset: number): number => {
  let displayOffset = 0;
  const end = Math.min(offset, draft.length);
  for (let i = 0; i < end; i += 1) {
    displayOffset += hasBreakAfter(draft, i) ? 2 : 1;
  }
  return displayOffset;
};

/** Linjens redigerbare element, set i kladdens positioner. `element` er det egentlige tekstfelt. */
export type FormulaLineTarget = DraftTextTarget & Readonly<{ element: HTMLTextAreaElement }>;

/**
 * Tekstfeltet set gennem kladdens øjne. Surfacens værn (afviste tegn, paste-splice, markering efter paste)
 * læser og skriver værdi og markering her og ser derfor aldrig et brudpunkt.
 */
export const createFormulaLineTarget = (node: HTMLTextAreaElement): FormulaLineTarget => ({
  element: node,
  get value() {
    return stripFormulaBreaks(node.value);
  },
  set value(draft: string) {
    node.value = withFormulaBreaks(draft);
  },
  get selectionStart() {
    return node.selectionStart === null ? null : displayToDraftOffset(node.value, node.selectionStart);
  },
  get selectionEnd() {
    return node.selectionEnd === null ? null : displayToDraftOffset(node.value, node.selectionEnd);
  },
  setSelectionRange(start: number, end: number) {
    const draft = stripFormulaBreaks(node.value);
    node.setSelectionRange(draftToDisplayOffset(draft, start), draftToDisplayOffset(draft, end));
  },
  focus(options?: FocusOptions) {
    node.focus(options);
  },
  select() {
    node.select();
  },
});
