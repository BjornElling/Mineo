import * as React from 'react';
import type { FieldRef } from '../../fieldDescriptor';
import type { FieldEditorController } from '../useFieldEditor';
import type { DraftTextElement } from '../../../components/inputs/draftAdmission';
import { hasExpressionOperators } from '../../../utils/expressionAmount';
import { isTranslatedSignKey } from '../fields/signPolicy';
import { isFocusTransferIntoConfirmationDialog } from '../modalFocusTransfer';
import { useExpandedFormulaPreference } from './expandedFormulaPreference';

// Den udvidede formellinje (Indstillinger → «Vis udvidet formellinje»). Normativ beskrivelse:
// `input-field-behavior-contract.md` §2.2a.
//
// Formellinjen er IKKE en ny editor. Den er en anden, større visning af det ÅBNE felts egen draft: samme
// `FieldEditorController`, samme tegn- og længdeværn, samme paste-splice og samme settle/cancel. Alt, der
// afgør feltets værdi, passerer derfor stadig den ene motor (§2.5); denne hook ejer kun, HVORNÅR visningen
// vises, og hvordan fokus og taster vandrer mellem feltet og formellinjen.

/** Det, `ExpandedFormulaEditor` skal bruge for at vise og redigere den åbne draft. */
export type ExpandedFormulaEditorBinding = Readonly<{
  /** Den åbne draft – den samme tekst, feltets eget `<input>` er bundet til. */
  draft: string;
  /** Formlens længde ved åbningen. Formellinjens bredde dimensioneres efter den, så den ikke hopper. */
  openedDraftLength: number;
  elementRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Feltets synlige ramme, som formellinjen lægger sig oven på. */
  getAnchorElement: () => HTMLElement | null;
  maxDraftLength: number | undefined;
  onDraftChange: (rawDraft: string) => void;
  onPaste: (e: React.ClipboardEvent<HTMLElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onBlur: (e: React.FocusEvent<HTMLTextAreaElement>) => void;
}>;

export type UseExpandedFormulaEditingArgs<T> = Readonly<{
  field: FieldRef<T>;
  controller: FieldEditorController<T>;
  /** Feltets eget `<input>`: anker for formellinjen og modtager af de taster, der afslutter redigeringen. */
  inputElementRef: React.RefObject<HTMLInputElement | null>;
  /** Formellinjens `<textarea>`. Ejes af surfacen, som også bruger den til caret/paste/fokus, mens den er åben. */
  expandedElementRef: React.RefObject<HTMLTextAreaElement | null>;
  maxDraftLength: number | undefined;
  /** Surfacens egen draft-kanal (tegn- og længdeværn, §1.2). */
  onDraftChange: (rawDraft: string) => void;
  /** Surfacens egen paste-vej (§1.2a). */
  onPaste: (e: React.ClipboardEvent<HTMLElement>) => void;
  /** Feltfamiliens keydown-tegnfilter, afledt af samme prædikat som draft-kanalen. */
  keyFilter: ((e: React.KeyboardEvent<DraftTextElement>) => void) | undefined;
  /**
   * Afslut redigeringen, når fokus forlader formellinjen til noget andet end feltet – samme udfald som et
   * blur fra feltets eget `<input>` (settle, og for en tabelcelle også lukning af cellens redigering).
   */
  commitOnBlur: () => void;
}>;

/**
 * Tasterne, der AFSLUTTER eller FLYTTER redigeringen. De udføres ikke i formellinjen, men af feltet selv, så
 * Enter, Tab og Escape gør nøjagtig det samme, som de gør i feltet – også feltets egen navigation videre
 * (formularens «Enter = næste felt», tabellens celle-navigation). Se {@link handOffKeyToField}.
 */
const FIELD_OWNED_KEYS: ReadonlySet<string> = new Set(['Enter', 'Tab', 'Escape']);

/**
 * Indeholder feltets afsluttede input en formel? Både en gyldig formel (canonical udtryk) og en formel, der
 * blev afsluttet som ugyldig råtekst, tæller: det er netop den ugyldige formel, brugeren har brug for at se
 * i sin helhed for at rette den. `copyText` er den genindsættelige tekst i begge tilfælde.
 */
const settledInputIsFormula = <T>(controller: FieldEditorController<T>): boolean =>
  hasExpressionOperators(controller.copyText);

/**
 * Feltets synlige ramme. Formellinjen skal dække RAMMEN (inkl. enhedsmærket), ikke kun tekstfeltet inden
 * i den, ellers står feltets kant og «kr.» og stikker ud under den.
 */
const resolveAnchorElement = (input: HTMLInputElement | null): HTMLElement | null => {
  if (input === null) return null;
  const root = input.closest('.MuiInputBase-root');
  return root instanceof HTMLElement ? root : input;
};

/**
 * Overlever et åbent editor-forløb. `null` = editoren er lukket. `expanded` afgøres ÉN gang, ved åbningen,
 * og holder resten af forløbet: retter brugeren formlen til et rent tal undervejs, må linjen ikke forsvinde
 * under markøren.
 */
type ExpansionSession = Readonly<{ expanded: boolean; openedDraftLength: number }>;

export const useExpandedFormulaEditing = <T>(
  args: UseExpandedFormulaEditingArgs<T>
): ExpandedFormulaEditorBinding | null => {
  const {
    field,
    controller,
    inputElementRef,
    expandedElementRef,
    maxDraftLength,
    onDraftChange,
    onPaste,
    keyFilter,
    commitOnBlur,
  } = args;
  const preferenceEnabled = useExpandedFormulaPreference();
  const formulaCapable = field.descriptor.codec.family === 'amount';

  // Forløbet afledes UNDER render ved åbningen (Reacts «tilstand fra forrige render»-mønster) og ikke i en
  // effect: så vises formellinjen i SAMME frame som den åbne editor, og feltet blinker aldrig kort op med en
  // afkortet formel, før linjen lægger sig over det.
  const [session, setSession] = React.useState<ExpansionSession | null>(null);
  let current = session;
  if (controller.isOpen && session === null) {
    current = {
      // Kun en åbning, der viser den eksisterende formel. En tast-initieret åbning erstatter feltets
      // indhold med tasten (§1.3) – formlen er så ikke længere det, der redigeres – og et paste i et lukket
      // felt settler straks. Ingen af dem skal åbne formellinjen. Begge kendes på, at draften ved åbningen
      // ikke er feltets genindsættelige tekst.
      expanded: preferenceEnabled
        && formulaCapable
        && controller.displayText === controller.copyText
        && settledInputIsFormula(controller),
      openedDraftLength: controller.displayText.length,
    };
    setSession(current);
  } else if (!controller.isOpen && session !== null) {
    current = null;
    setSession(null);
  }

  const collapse = React.useCallback(() => {
    setSession((prev) => (prev === null || !prev.expanded ? prev : { ...prev, expanded: false }));
  }, []);

  // Sand, mens formellinjen selv flytter fokus tilbage til feltet. Den blur må hverken settle eller lukke.
  const handingOffRef = React.useRef(false);

  const latest = React.useRef({ controller, keyFilter, commitOnBlur, collapse });
  latest.current = { controller, keyFilter, commitOnBlur, collapse };

  /**
   * Giv en afsluttende/navigerende tast videre til feltet.
   *
   * Fokus føres tilbage til feltets eget `<input>` (editoren er stadig åben med den samme draft), og tasten
   * afleveres dér som et keydown. Dermed kører PRÆCIS de handlere, der ville have kørt, hvis brugeren havde
   * trykket i feltet: formularfeltets Enter-settle og sidens «Enter = næste felt», tabellens Enter/Tab-
   * navigation og Escape-annullering. At efterligne dem her ville være en anden implementering af samme
   * tastaturkontrakt, som kunne drifte fra den rigtige (`keyboard-navigation.md`).
   *
   * Hændelsen er programmatisk og har derfor ingen browser-standardhandling. Det er uden betydning, fordi
   * felterne og navigationen udfører al fokusflytning selv (`preventDefault` + `focus()`). Bliver tasten
   * alligevel ikke brugt, står brugeren i feltet med redigeringen åben – aldrig med et tabt input.
   */
  const handOffKeyToField = React.useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const input = inputElementRef.current;
    latest.current.collapse();
    if (input === null) {
      latest.current.commitOnBlur();
      return;
    }
    handingOffRef.current = true;
    try {
      input.focus({ preventScroll: true });
    } finally {
      handingOffRef.current = false;
    }
    try {
      const end = input.value.length;
      input.setSelectionRange(end, end);
    } catch {
      // no-op: elementtyper uden selection-API.
    }
    input.dispatchEvent(new KeyboardEvent('keydown', {
      key: e.key,
      code: e.code,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      metaKey: e.metaKey,
      bubbles: true,
      cancelable: true,
    }));
  }, [inputElementRef]);

  const onKeyDown = React.useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const native = e.nativeEvent as unknown as { isComposing?: boolean };
    if (native.isComposing === true) return;
    if (FIELD_OWNED_KEYS.has(e.key)) {
      // Enter må aldrig blive et linjeskift: formellinjen ombryder kun en lang formel visuelt.
      e.preventDefault();
      e.stopPropagation();
      handOffKeyToField(e);
      return;
    }
    // Samme tegnværn som i feltet. En tast, der oversættes (typografisk minus), vurderes i stedet af
    // draft-kanalen på den oversatte draft – præcis som i feltets egen surface.
    if (isTranslatedSignKey(field.descriptor.codec, e.key)) return;
    latest.current.keyFilter?.(e);
  }, [field, handOffKeyToField]);

  const onBlur = React.useCallback((e: React.FocusEvent<HTMLTextAreaElement>) => {
    if (handingOffRef.current) return;
    const related = e.relatedTarget;
    // En bekræftelsesdialog afslutter ikke redigeringen (samme regel som feltets eget blur).
    if (isFocusTransferIntoConfirmationDialog(related)) return;
    // Fokus tilbage i selve feltet (fx et klik på den del af feltet, linjen ikke dækker): redigeringen
    // fortsætter i feltet med den samme draft.
    if (related !== null && related === inputElementRef.current) {
      latest.current.collapse();
      return;
    }
    latest.current.commitOnBlur();
  }, [inputElementRef]);

  const getAnchorElement = React.useCallback(
    () => resolveAnchorElement(inputElementRef.current),
    [inputElementRef]
  );

  if (current === null || !current.expanded || !controller.isOpen) return null;
  return {
    draft: controller.displayText,
    openedDraftLength: current.openedDraftLength,
    elementRef: expandedElementRef,
    getAnchorElement,
    maxDraftLength,
    onDraftChange,
    onPaste,
    onKeyDown,
    onBlur,
  };
};
