import * as React from 'react';
import type { FieldRef } from '../../fieldDescriptor';
import type { FieldEditorController } from '../useFieldEditor';
import { hasExpressionOperators } from '../../../utils/expressionAmount';
import { isFocusTransferIntoConfirmationDialog } from '../modalFocusTransfer';
import { scrollTargetIntoView } from '../../../utils/scrollTargetIntoView';
import { isMousePointerAction, trackLastPointerType } from '../../../utils/clientDevice';

// Den udvidede formellinje. Normativ beskrivelse: `input-field-behavior-contract.md` §2.2a.
//
// Formellinjen er IKKE en ny editor. Den er en anden, større visning af det ÅBNE felts egen draft: samme
// `FieldEditorController`, samme tegn- og længdeværn, samme paste-splice og samme settle/cancel. Alt, der
// afgør feltets værdi, passerer derfor stadig den ene motor (§2.5); denne hook ejer kun, HVORNÅR visningen
// vises, og hvordan fokus og taster vandrer mellem feltet og formellinjen.

/** Det, `ExpandedFormulaEditor` skal bruge for at vise og redigere den åbne draft. */
export type ExpandedFormulaEditorBinding = Readonly<{
  /** Den åbne draft – den samme tekst, feltets eget `<input>` er bundet til. */
  draft: string;
  /** Linjens tekstfelt; sættes af `ExpandedFormulaEditor`, mens linjen er monteret. */
  elementRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Feltets synlige ramme, som formellinjen lægger sig oven på. */
  getAnchorElement: () => HTMLElement | null;
  /** Feltets beskrivelse (fejl-/advarselstekst) til skærmlæser: linjen er det samme felt og peger på den samme. */
  describedBy: string | undefined;
  /**
   * Feltets samlede tegn- og længdeværn på en rå kladde – det SAMME prædikat, `onDraftChange` håndhæver. Linjen
   * prøver et tastetryk og et klip med det, FØR browseren ændrer teksten, så en afvist ændring hverken flytter
   * markøren eller opløser markeringen, og så browserens egen fortrydelseshistorik forbliver hel.
   */
  admitsDraft: (rawDraft: string) => boolean;
  onDraftChange: (rawDraft: string) => void;
  /**
   * Indtastningsvejens oversættelse af indsat tekst (typografisk minus → `-`), så linjen kan indsætte den
   * oversatte tekst som browserens egen redigering i stedet for at lade draft-kanalen skrive den tilbage.
   */
  normalizeInsertedText: (text: string) => string;
  /**
   * Sæt kladden tilbage til en tidligere tilstand fra SAMME redigering (browserens fortryd/gentag i linjen). Går
   * uden om tegnværnet: tilstanden har allerede været feltets kladde, og den første kan være en indlæst formel,
   * som værnet ikke ville lade brugeren taste fra bunden.
   */
  restoreDraft: (draft: string) => void;
  /**
   * Feltets egen paste-vej (§1.2a) som PLAN: kladden efter at have indsat `raw` over markeringen, og hvor mange
   * tegn der kom med. Linjen indsætter selv resultatet som browserens egen redigering, så paste bliver ét
   * fortrydelsestrin for sig.
   */
  planPaste: (raw: string, selectionStart: number, selectionEnd: number) =>
    Readonly<{ draft: string; caret: number; acceptedLength: number }>;
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  onBlur: (e: React.FocusEvent<HTMLTextAreaElement>) => void;
  /**
   * Linjen lukkes, mens den har fokus, uden at brugeren har flyttet fokus (fx Gem, der afslutter redigeringen).
   * Fokus føres tilbage til feltet, så det ikke ender på siden og sender næste Tab til sidens begyndelse. Er
   * feltet rullet ud af syne, rulles det frem: brugeren skal kunne se, hvor næste tast lander.
   */
  returnFocusToField: () => void;
}>;

export type UseExpandedFormulaEditingArgs<T> = Readonly<{
  field: FieldRef<T>;
  controller: FieldEditorController<T>;
  /** Feltets eget `<input>`: anker for formellinjen og modtager af de taster, der afslutter redigeringen. */
  inputElementRef: React.RefObject<HTMLInputElement | null>;
  /**
   * Formellinjens tekstfelt. Ejes af surfacen, som også bruger det til caret/paste/fokus, mens linjen er åben.
   */
  expandedElementRef: React.RefObject<HTMLTextAreaElement | null>;
  /** Surfacens samlede tegn- og længdeværn – det prædikat, `onDraftChange` håndhæver. */
  admitsDraft: (rawDraft: string) => boolean;
  /** Surfacens egen draft-kanal (tegn- og længdeværn, §1.2). */
  onDraftChange: (rawDraft: string) => void;
  /** Se `ExpandedFormulaEditorBinding.normalizeInsertedText`. */
  normalizeInsertedText: (text: string) => string;
  /** Surfacens egen paste-vej (§1.2a) som plan – se `ExpandedFormulaEditorBinding.planPaste`. */
  planPaste: ExpandedFormulaEditorBinding['planPaste'];
  /**
   * Afslut redigeringen, når fokus forlader formellinjen til noget andet end feltet – samme udfald som et
   * blur fra feltets eget `<input>` (settle, og for en tabelcelle også lukning af cellens redigering).
   */
  commitOnBlur: () => void;
}>;

/**
 * Attributter på feltets eget `<input>`, mens formellinjen dækker det. Linjen er det samme felt med samme navn;
 * stod det tildækkede felt stadig i tilgængelighedstræet, mødte en skærmlæser to felter med samme navn og to
 * forskellige visninger af kladden. Feltet tages derfor ud af træet, så længe linjen er åben. Det forbliver
 * fokuserbart: fokus kommer kun dertil gennem linjens egen overlevering ({@link focusField}), som fjerner
 * attributten først, eller ved et klik på den synlige del af feltet, som lukker linjen.
 */
export const COVERED_BY_EXPANDED_FORMULA_ATTRIBUTES: Readonly<{ 'aria-hidden': true }> = { 'aria-hidden': true };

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
type ExpansionSession = Readonly<{ expanded: boolean }>;

export const useExpandedFormulaEditing = <T>(
  args: UseExpandedFormulaEditingArgs<T>
): ExpandedFormulaEditorBinding | null => {
  const {
    field,
    controller,
    inputElementRef,
    expandedElementRef,
    admitsDraft,
    onDraftChange,
    normalizeInsertedText,
    planPaste,
    commitOnBlur,
  } = args;
  const formulaCapable = field.descriptor.codec.family === 'amount';

  // Forløbet afledes UNDER render ved åbningen (Reacts «tilstand fra forrige render»-mønster) og ikke i en
  // effect: så vises formellinjen i SAMME frame som den åbne editor, og feltet blinker aldrig kort op med en
  // afkortet formel, før linjen lægger sig over det.
  const [session, setSession] = React.useState<ExpansionSession | null>(null);
  // Åbningstrykkets pegeredskab skal være kendt, når feltet åbnes; lytteren installeres, før det kan ske.
  React.useEffect(() => {
    if (formulaCapable) trackLastPointerType();
  }, [formulaCapable]);
  let current = session;
  if (controller.isOpen && session === null) {
    current = {
      // Kun en åbning, der viser den eksisterende formel. En tast-initieret åbning erstatter feltets
      // indhold med tasten (§1.3) – formlen er så ikke længere det, der redigeres – og et paste i et lukket
      // felt settler straks. Ingen af dem skal åbne formellinjen. Begge kendes på, at draften ved åbningen
      // ikke er feltets genindsættelige tekst.
      // Kun med mus (udviklerens beslutning 2026-12-09): på en telefon dækker linjen næsten hele bredden og
      // nabofelterne, og feltet med skærmtastaturet er det bedre sted at rette. Det er selve åbningstrykket, der
      // afgør det: på en computer med både mus og berøringsskærm åbner et museklik linjen, et fingertryk ikke.
      expanded: formulaCapable
        && isMousePointerAction()
        && controller.displayText === controller.copyText
        && settledInputIsFormula(controller),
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

  const latest = React.useRef({ controller, commitOnBlur, collapse });
  latest.current = { controller, commitOnBlur, collapse };

  /**
   * Giv fokus tilbage til feltets eget `<input>` uden at afslutte noget. Linjen blev stående ved vinduets kant,
   * hvis brugeren rullede feltet ud af syne; fokus må ikke lande i et felt, brugeren ikke kan se, så det rulles
   * frem, hvis det er nødvendigt.
   */
  const focusField = React.useCallback((input: HTMLInputElement) => {
    handingOffRef.current = true;
    // Linjen lukkes i samme hændelse, men React fjerner først `aria-hidden` ved næste render; fokus må ikke
    // lande i et felt, der stadig er skjult for skærmlæseren.
    input.removeAttribute('aria-hidden');
    try {
      input.focus({ preventScroll: true });
    } finally {
      handingOffRef.current = false;
    }
    scrollTargetIntoView(resolveAnchorElement(input), { behavior: 'auto' });
  }, []);

  /**
   * Giv en afsluttende/navigerende tast videre til feltet.
   *
   * Fokus føres tilbage til feltets eget `<input>` (editoren er stadig åben med den samme draft), og tasten
   * afleveres dér som et keydown. Dermed kører PRÆCIS de handlere, der ville have kørt, hvis brugeren havde
   * trykket i feltet: formularfeltets Enter-settle og sidens «Enter = næste felt», tabellens Enter/Tab-
   * navigation og Escape-annullering. At efterligne dem her ville være en anden implementering af samme
   * tastaturkontrakt, som kunne drifte fra den rigtige (`keyboard-navigation.md`).
   *
   * Hændelsen er programmatisk og har derfor ingen browser-standardhandling. Returværdien siger, om en af
   * feltets handlere brugte tasten (`preventDefault`). Gjorde ingen det, kan kalderen lade den ORIGINALE
   * tasts standardhandling løbe – for Tab betyder det browserens egen Tab-rækkefølge, regnet fra feltet, som
   * nu har fokus. Bliver Enter eller Escape ikke brugt, står brugeren i feltet med redigeringen åben – aldrig
   * med et tabt input.
   */
  const handOffKeyToField = React.useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>): boolean => {
    const input = inputElementRef.current;
    latest.current.collapse();
    if (input === null) {
      latest.current.commitOnBlur();
      return true;
    }
    focusField(input);
    try {
      const end = input.value.length;
      input.setSelectionRange(end, end);
    } catch {
      // no-op: elementtyper uden selection-API.
    }
    const notCancelled = input.dispatchEvent(new KeyboardEvent('keydown', {
      key: e.key,
      code: e.code,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      metaKey: e.metaKey,
      bubbles: true,
      cancelable: true,
    }));
    return !notCancelled;
  }, [focusField, inputElementRef]);

  const onKeyDown = React.useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const native = e.nativeEvent as unknown as { isComposing?: boolean };
    if (native.isComposing === true) return;
    if (FIELD_OWNED_KEYS.has(e.key)) {
      // Linjen er portaleret, men React lader dens hændelser boble op gennem FELTETS forfædre. Tasten må ikke
      // nå dem to gange – den afleveres til feltet nedenfor.
      e.stopPropagation();
      const handled = handOffKeyToField(e);
      // Enter må aldrig blive et linjeskift: formellinjen ombryder kun en lang formel visuelt. En Tab, som intet
      // i feltet brugte, får browserens egen Tab-rækkefølge fra feltet, der nu har fokus.
      if (handled || e.key !== 'Tab') e.preventDefault();
    }
  }, [handOffKeyToField]);

  // Se `ExpandedFormulaEditorBinding.returnFocusToField`. Fokusflytningen er linjens egen og må ikke afslutte noget.
  const returnFocusToField = React.useCallback(() => {
    const input = inputElementRef.current;
    if (input === null || !input.isConnected) return;
    focusField(input);
  }, [focusField, inputElementRef]);

  const restoreDraft = React.useCallback((draft: string) => {
    if (latest.current.controller.isOpen) latest.current.controller.changeDraft(draft);
  }, []);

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
    elementRef: expandedElementRef,
    getAnchorElement,
    describedBy: inputElementRef.current?.getAttribute('aria-describedby') ?? undefined,
    admitsDraft,
    onDraftChange,
    normalizeInsertedText,
    restoreDraft,
    planPaste,
    onKeyDown,
    onBlur,
    returnFocusToField,
  };
};
