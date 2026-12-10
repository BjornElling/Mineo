import type * as React from 'react';
import { isDateLikeDraftAllowed } from '../../utils/dateDraftNormalization';
import { isFractionDraftAllowed } from '../../utils/fraction';
import { parseDanishNumberString } from '../../utils/numberParsing';
import {
  isAmountExpressionDraftAllowed,
  isPercentDraftAllowed,
  isWeekDraftAllowed,
  isYearDraftAllowed,
} from '../../utils/numericDraftAdmission';

/**
 * Feltfamiliernes tegn- og længdeværn som ÉT prædikat pr. familie (`input-field-behavior-contract.md` §1.2).
 *
 * **Hvorfor dette modul findes.** Et rent `keydown`-filter (`filterDateLikeKeyDown` og dens søskende), der
 * beregner den kommende draft ud fra `e.key` og kalder `preventDefault()`, virker på et fysisk tastatur, hvor
 * hvert tegn har en `keydown` med et brugbart `key` – og KUN dér.
 *
 * Et mobilt skærmtastatur (Android/GBoard er det målte tilfælde) skriver derimod tegnet direkte i `<input>` og
 * fyrer et `input`-event. Den `keydown`, der eventuelt følger med, bærer `key === 'Unidentified'`, som filtrenes
 * `isBypassKeyEvent` med vilje lader passere – IME/composition må ikke forstyrres. Med et rent keydown-filter
 * er HELE tegn- og længdeværnet fraværende på mobil: `21-1111111-2026` i et datofelt – præcis den form,
 * `isDateLikeDraftAllowed` afviser ved tastning på desktop – går uændret ind i feltet.
 *
 * **Derfor er PRÆDIKATET primært, og keydown-filteret afledt.** Værnet flyttes til `onDraftChange` – den ene
 * kanal, ENHVER indtastningsmodalitet passerer (tastatur, skærmtastatur, autofyld, stemmeinput, IME-commit).
 * Et keydown-filter kan aldrig blive udtømmende, fordi det forudsætter en tast; et draft-prædikat forudsætter
 * kun, at draften ændrer sig.
 *
 * `keyFilterFromAdmission` bevarer keydown-benet, fordi det stadig har en egen værdi: det forhindrer tegnet i
 * overhovedet at nå DOM'en, så caret'en ikke flytter sig og springer tilbage. Men de to kan ikke drifte
 * fra hinanden, for de læser det SAMME prædikat.
 *
 * **Grænsen for prædikatet er uændret §1.2:** tegnsæt og længde, ikke talværdi. En værdi, der bryder en range-,
 * kronologi- eller domænegrænse, skal fortsat kunne tastes og bevares canonical med rød ring (§1.1).
 */
export type DraftAdmission = (draft: string) => boolean;

/** Et fælles længdeværn for alle input-events, også når browseren omgår HTML-attributten. */
export const isDraftWithinMaxLength = (draft: string, maxLength: number | undefined): boolean => {
  if (typeof maxLength !== 'number' || !Number.isFinite(maxLength) || maxLength <= 0) return true;
  return draft.length <= maxLength;
};

/** Det redigerbare tekstelement, et keydown-filter ser som `currentTarget`. */
export type DraftTextElement = HTMLInputElement | HTMLTextAreaElement;

/**
 * Det, værnene nedenfor læser og skriver: kladdens tekst og markering. Både feltets `<input>` og den udvidede
 * formellinjes `<textarea>` er deres eget mål.
 */
export type DraftTextTarget = {
  value: string;
  readonly selectionStart: number | null;
  readonly selectionEnd: number | null;
  readonly selectionDirection?: 'forward' | 'backward' | 'none' | null;
  setSelectionRange(start: number, end: number, direction?: 'forward' | 'backward' | 'none'): void;
  focus(options?: FocusOptions): void;
  select(): void;
};

type KeyDownEvent = React.KeyboardEvent<DraftTextElement>;

const isComposingKeyEvent = (e: KeyDownEvent): boolean => {
  const native = e.nativeEvent as unknown as { isComposing?: boolean };
  return native.isComposing === true || e.key === 'Process' || e.key === 'Unidentified';
};

const isBypassKeyEvent = (e: KeyDownEvent): boolean => {
  // IME/composition og kommandoer på OS-/browser-niveau må ikke forstyrres.
  if (isComposingKeyEvent(e)) return true;
  if (e.ctrlKey || e.metaKey || e.altKey) return true;
  return false;
};

const hasSelection = (input: DraftTextTarget): boolean =>
  typeof input.selectionStart === 'number'
  && typeof input.selectionEnd === 'number'
  && input.selectionStart !== input.selectionEnd;

const isNonCharacterKey = (e: KeyDownEvent): boolean => {
  // Tillad navigations-/redigeringstaster.
  const nonCharKeys = new Set([
    'Backspace',
    'Delete',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
    'Home',
    'End',
    'Tab',
  ]);
  return nonCharKeys.has(e.key);
};

const getNextValueFromInsertion = (input: DraftTextTarget, insertion: string): string => {
  const current = input.value ?? '';
  const start = typeof input.selectionStart === 'number' ? input.selectionStart : current.length;
  const end = typeof input.selectionEnd === 'number' ? input.selectionEnd : start;
  return current.slice(0, start) + insertion + current.slice(end);
};

/**
 * Den kladde, en enkel Backspace/Delete ville give: en markering slettes; ellers tegnet før (Backspace) eller
 * efter (Delete) markøren. `null`, når tasten intet sletter (markøren står ved kanten).
 */
const getNextValueFromDeletion = (input: DraftTextTarget, key: 'Backspace' | 'Delete'): string | null => {
  const current = input.value ?? '';
  const start = typeof input.selectionStart === 'number' ? input.selectionStart : current.length;
  const end = typeof input.selectionEnd === 'number' ? input.selectionEnd : start;
  if (start !== end) return current.slice(0, start) + current.slice(end);
  if (key === 'Backspace') return start > 0 ? current.slice(0, start - 1) + current.slice(start) : null;
  return start < current.length ? current.slice(0, start) + current.slice(start + 1) : null;
};

/**
 * Den kladde, et tastetryk ville give i `target`, eller `null` for en tast, der ikke ændrer teksten
 * (navigation, genveje, IME). Dækker både et indsat tegn og en enkel Backspace/Delete: også en sletning kan
 * give en kladde, feltet ikke kan rumme (`+` slettet ud af `1234+5678` → otte heltalscifre i ét led), og den
 * skal afvises, FØR browseren ændrer teksten – ellers er markeringen allerede væk, når afvisningen kommer, og
 * næste ciffer lander et andet sted, end brugeren regner med. Ord-sletning (Ctrl+Backspace) er en genvej og
 * vurderes af `onDraftChange` bagefter – undtagen over en markering, hvor den sletter præcis markeringen.
 */
export const nextDraftFromKeyDown = (e: KeyDownEvent, target: DraftTextTarget): string | null => {
  // Hver tast i et åbent felt passerer her, FØR browseren ændrer teksten – også de genveje og
  // skærmtastaturtaster, forhåndsprøven ikke selv kan vurdere. Se `trackPreEditSelection`.
  trackPreEditSelection();
  // En ordsletning (Ctrl/Alt/Cmd+Backspace/Delete) over en MARKERING sletter præcis markeringen i alle
  // browsere; kun med en markør afhænger resultatet af browserens ordgrænser. Med markering kan den derfor
  // prøves her, og en afvist sletning stoppes, før browseren ændrer noget: markeringen står med sin retning,
  // og browserens fortrydelseshistorik er urørt.
  if ((e.key === 'Backspace' || e.key === 'Delete') && hasSelection(target) && !isComposingKeyEvent(e)) {
    return getNextValueFromDeletion(target, e.key);
  }
  if (isBypassKeyEvent(e)) return null;
  if (e.key === 'Backspace' || e.key === 'Delete') return getNextValueFromDeletion(target, e.key);
  if (isNonCharacterKey(e)) return null;
  if (e.key.length !== 1) return null;
  return getNextValueFromInsertion(target, e.key);
};

/**
 * Afleder et keydown-filter af et draft-prædikat.
 *
 * Filteret er et EKSTRA værn, ikke det bærende: det blokerer ændringen før DOM'en, så hverken markør eller
 * markering flytter sig. Går ændringen alligevel ind (skærmtastatur, autofyld, IME-commit), fanger
 * `onDraftChange` den med samme prædikat.
 */
export const keyFilterFromAdmission = (admits: DraftAdmission) => (e: KeyDownEvent): void => {
  const next = nextDraftFromKeyDown(e, e.currentTarget);
  if (next === null || admits(next)) return;
  e.preventDefault();
  e.stopPropagation();
};

type SelectionDirection = 'forward' | 'backward' | 'none';
type PreEditSnapshot = Readonly<{
  value: string;
  start: number | null;
  end: number | null;
  /** Markeringens retning: hvilken ende Shift+pil flytter. Uden den opløses en genskabt markering af næste Shift+pil. */
  direction: SelectionDirection | null;
}>;

/** Teksten og markeringen i hvert tekstfelt lige før browserens seneste ændring. */
const preEditSnapshots = new WeakMap<EventTarget, PreEditSnapshot>();
let preEditTrackingInstalled = false;

/**
 * Notér tekst og markering lige før HVER browserændring i et tekstfelt (`beforeinput`). Forhåndsprøven kan
 * ikke vurdere alle ændringer – en ordsletning (Ctrl+Backspace/Ctrl+Delete) afhænger af browserens
 * ordgrænser, og et skærmtastatur melder ikke sin tast – så de afvises først bagefter. Uden snapshot ville
 * tilbageskrivningen kun kunne gætte en markør, og en markering, brugeren stadig regner med, var væk: næste
 * ciffer landede et andet sted end i den – og uden retningen ville næste Shift+pil opløse den i stedet for at
 * udvide den. Lytteren installeres dovent (ingen bivirkning ved import) og én
 * gang for hele dokumentet.
 */
const trackPreEditSelection = (): void => {
  if (preEditTrackingInstalled || typeof document === 'undefined') return;
  preEditTrackingInstalled = true;
  document.addEventListener('beforeinput', (e) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement) && !(target instanceof HTMLTextAreaElement)) return;
    preEditSnapshots.set(target, {
      value: target.value,
      start: target.selectionStart,
      end: target.selectionEnd,
      direction: target.selectionDirection,
    });
  }, true);
};

/** Markeringen lige før browserens seneste ændring i `element`, hvis den blev noteret for teksten `value`. */
export const readPreEditSelection = (
  element: DraftTextTarget | null,
  value: string
): Readonly<{ start: number; end: number; direction: SelectionDirection }> | null => {
  if (element === null) return null;
  const snapshot = preEditSnapshots.get(element as unknown as EventTarget);
  if (snapshot === undefined || snapshot.value !== value || snapshot.start === null || snapshot.end === null) {
    return null;
  }
  return { start: snapshot.start, end: snapshot.end, direction: snapshot.direction ?? 'none' };
};

/**
 * Skriver den senest ACCEPTEREDE draft tilbage i `<input>` efter en afvist ændring.
 *
 * Nødvendigt fordi elementet er styret af surfacens `displayText`: afviser vi ændringen, er den rendrede
 * værdi uændret, og React skriver derfor ikke elementet tilbage – det afviste tegn ville blive stående i
 * DOM'en med en draft i motoren, der ikke indeholdt det. Altså to samtidige sandheder om feltets indhold.
 *
 * Markeringen genskabes, som den stod før ændringen, når browserens `beforeinput` har noteret den for netop
 * den accepterede tekst (se `trackPreEditSelection`). Ellers sættes caret'en til den position, browseren
 * allerede havde flyttet den til, MINUS de tegn, der ikke kom med, så markøren ikke hopper til feltets slutning.
 */
export const restoreDomValueAfterRejectedDraft = (
  element: DraftTextTarget | null,
  admittedDraft: string
): void => {
  if (element === null) return;
  const snapshot = readPreEditSelection(element, admittedDraft);
  if (snapshot !== null) {
    element.value = admittedDraft;
    try {
      element.setSelectionRange(snapshot.start, snapshot.end, snapshot.direction);
    } catch {
      // no-op: elementtyper uden selection-API.
    }
    return;
  }
  const rejectedLength = element.value.length;
  const caret = element.selectionStart ?? rejectedLength;
  element.value = admittedDraft;
  const restoredCaret = Math.max(
    0,
    Math.min(caret - (rejectedLength - admittedDraft.length), admittedDraft.length)
  );
  try {
    element.setSelectionRange(restoredCaret, restoredCaret);
  } catch {
    // no-op: elementtyper uden selection-API.
  }
};

/**
 * Skriver en NORMALISERET, men ellers accepteret draft tilbage i `<input>` og bevarer markeringen.
 *
 * Bruges, når indtastningsvejen har erstattet tegn med en ækvivalent af samme længde (typografisk minus
 * → ASCII '-', se `normalizeInputCharactersForCodec`). Skrives elementet ikke her, ville React selv
 * overskrive værdien ved næste render og flytte caret'en til feltets slutning i flere browsere.
 */
export const syncDomValueAfterNormalizedDraft = (
  element: DraftTextTarget | null,
  normalizedDraft: string
): void => {
  if (element === null || element.value === normalizedDraft) return;
  const start = element.selectionStart;
  const end = element.selectionEnd;
  element.value = normalizedDraft;
  if (start === null || end === null) return;
  try {
    element.setSelectionRange(Math.min(start, normalizedDraft.length), Math.min(end, normalizedDraft.length));
  } catch {
    // no-op: elementtyper uden selection-API.
  }
};

export type IntegerDraftConstraints = Readonly<{
  maxDigits?: number;
  maxValue?: number;
  allowNegative?: boolean;
}>;

export const isIntegerDraftAllowed = (input: string, options?: IntegerDraftConstraints): boolean => {
  const allowNegative = options?.allowNegative === true;
  const pattern = allowNegative ? /^-?\d*$/ : /^\d*$/;
  if (!pattern.test(input)) return false;

  if (typeof options?.maxDigits === 'number') {
    const withoutSign = input.startsWith('-') ? input.slice(1) : input;
    if (withoutSign.length > options.maxDigits) return false;
  }

  if (typeof options?.maxValue === 'number' && /^-?\d+$/.test(input)) {
    const numeric = Number.parseInt(input, 10);
    if (Number.isFinite(numeric) && numeric > options.maxValue) return false;
  }

  return true;
};

/** Heltal: kun cifre, med feltets valgfrie ciffer-/værdiloft og fortegnspolitik. */
export const integerAdmission = (options?: IntegerDraftConstraints): DraftAdmission =>
  (draft) => isIntegerDraftAllowed(draft, options);

/**
 * År: kun cifre, højst 4 (`YYYY`).
 *
 * Prædikatet bor i `utils/numericDraftAdmission`, fordi pastens `normalizeYearPaste` skal læse præcis
 * det samme (§1.2a: paste = tastning). Skriv ikke en selvstændig kopi af regexet her.
 */
export const yearAdmission = (): DraftAdmission => isYearDraftAllowed;

/** Brøk: cifre og '/', højst én skråstreg. */
export const fractionAdmission = (
  options?: Readonly<{ maxDigits?: number; allowNegative?: boolean }>
): DraftAdmission => (draft) => isFractionDraftAllowed(draft, options);

/** Beløbsudtryk: cifre, ét komma og operatorer/parenteser, med ciffergrænser pr. talled (§2.2). */
export const amountExpressionAdmission = (
  options?: Readonly<{
    allowNegative?: boolean;
    allowDecimals?: boolean;
    maxDecimalDigits?: number;
    maxIntegerDigits?: number;
  }>
): DraftAdmission => (draft) => isAmountExpressionDraftAllowed(draft, options);

/**
 * Procent: cifre og komma efter feltets decimal-/cifferpolitik (§2.3), plus de valgfrie
 * heltalsdels- og værdilofter.
 *
 * Værdilofterne (`maxIntegerPart`/`maxValue`) er bevidst bevaret fra keydown-filteret: de er de eneste
 * steder i familien, hvor et TAL og ikke blot tegnsættet afgør adgangen. Delvise decimaler ("10,") skal
 * fortsat passere under redigering; den endelige værdi afgøres ved commit.
 */
export const percentAdmission = (
  options?: Readonly<{
    allowNegative?: boolean;
    maxIntegerDigits?: number;
    maxIntegerPart?: number;
    allowDecimals?: boolean;
    maxValue?: number;
  }>
): DraftAdmission => (draft) => {
  if (!isPercentDraftAllowed(draft, options)) return false;

  const normalized = draft.startsWith('-') ? draft.slice(1) : draft;
  const [intPart] = normalized.split(',') as [string, string?];
  const intNum = Number.parseInt(intPart, 10);
  if (
    typeof options?.maxIntegerPart === 'number'
    && Number.isFinite(intNum)
    && intNum > options.maxIntegerPart
  ) {
    return false;
  }

  if (typeof options?.maxValue === 'number') {
    const compact = draft.replace(/\s+/g, '');
    // Partial decimal input (fx "10,") må passere under typing; commit-validering håndterer endelig værdi.
    if (compact === '' || compact === '-' || compact.endsWith(',')) return true;

    const numeric = parseDanishNumberString(compact, {
      precision: options.allowDecimals === false ? 0 : 2,
    });
    if (numeric !== undefined && numeric > options.maxValue) return false;
  }

  return true;
};

/**
 * Dato: cifre og separatortegn med segmentværnet `DD`-`MM`-`YYYY` (2-2-4).
 *
 * Tilladte separatorer: ethvert ikke-alfanumerisk tegn. Gentagne separatorer afvises efter den første –
 * det er PRÆCIS den regel, mobilbrugeren kunne omgå, fordi den kun blev håndhævet på keydown.
 */
export const dateLikeAdmission = (): DraftAdmission =>
  (draft) => isDateLikeDraftAllowed(draft, [2, 2, 4]);

/**
 * Uge: cifre + én separator, begrænset til `WW-YYYY` efter segmentlængde (2-4).
 *
 * Samme flytning som {@link yearAdmission}: prædikatet deles nu med `normalizeWeekPaste`.
 */
export const weekAdmission = (): DraftAdmission => isWeekDraftAllowed;
