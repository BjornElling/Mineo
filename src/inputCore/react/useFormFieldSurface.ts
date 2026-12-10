import * as React from 'react';
import type { FieldRef } from '../fieldDescriptor';
import type { FieldIssue } from '../inputIssue';
import type { EditorLocation } from '../editor/fieldEditorState';
import { useFieldEditor, type FieldEditorController } from './useFieldEditor';
import { readClipboardText } from '../../utils/clipboardUtils';
import type { InputSelectionSnapshot } from '../../utils/inputSelectionUtils';
import { buildRestoreTargetAttributes, type RestoreTargetAttributes } from './historyRestoreTarget';
import { serializeFieldAddress } from '../fieldAddress';
import {
  normalizePasteForDraft,
  planPasteIntoOpenDraft,
  resolvePasteContextDraft,
  spliceDraftWithPaste,
} from './pasteSplice';
import {
  isDraftWithinMaxLength,
  restoreDomValueAfterRejectedDraft,
  syncDomValueAfterNormalizedDraft,
  type DraftAdmission,
  type DraftTextElement,
  type DraftTextTarget,
} from '../../components/inputs/draftAdmission';
import { isFocusTransferKeepingEditorOpen } from './modalFocusTransfer';
import {
  useExpandedFormulaEditing,
  type ExpandedFormulaEditorBinding,
} from './expandedFormula/useExpandedFormulaEditing';
import type { FieldCodec } from '../fieldCodec';
import { isTranslatedInputKey, normalizeInputCharactersForCodec } from './fields/signPolicy';

// React-laget (§2.5): den ENE UI-mekanik-lag for et persisteret single-`<input>` formularfelt.
// Den parrer `useFieldEditor`-controlleren (som ejer draft/settle/cancel/clear/commit + dispatch, §2.6) med
// den rene DOM-glue, der IKKE hører til datamodellen: to-trins-aktivering, keydown-skelet, paste-splice,
// caret-genetablering og blur-settle. Denne hook parser ALDRIG, persisterer ALDRIG og holder ingen fejlstate;
// al den logik ligger i codec'et, editor-engine og runner (§2.4).
//
// Én sandhed for "redigeres nu": editorens `isOpen`. Der er INGEN konkurrerende to-trins-open-flag (§2.5 –
// intet lukket draftkopi/epoch/resync). `readOnly = !isOpen` styrer det redigerbare element.

/** Én-tegns tastfilter delegeret til codec'et: må denne tast åbne editoren som første tegn (§1.3)? */
const isPrintableActivationKey = <T>(
  e: React.KeyboardEvent<HTMLInputElement>,
  codec: FieldCodec<T>
): boolean => {
  const native = e.nativeEvent as unknown as { isComposing?: boolean };
  if (native.isComposing === true || e.key === 'Process' || e.key === 'Unidentified') return false;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.key.length !== 1) return false;
  return codec.acceptsInitialKey(normalizeInputCharactersForCodec(codec, e.key));
};

export type FormFieldSurfaceConfig = Readonly<{
  disabled?: boolean;
  /** Åbn editoren ved første klik uden forudgående fokus (touch/mobil). */
  singleStageClick?: boolean;
  /** Tegnfilter i åben editor (fx dato: kun cifre/separatorer). Kaldes efter Enter/Escape-håndtering. */
  keyFilter?: (e: React.KeyboardEvent<DraftTextElement>) => void;
  /**
   * Feltfamiliens tegn- og længdeprædikat (§1.2). Håndhæves i `onDraftChange` og er derved uafhængigt af
   * indtastningsmodaliteten.
   *
   * `keyFilter` alene var utilstrækkeligt: et mobilt skærmtastatur skriver tegnet direkte i `<input>` og
   * fyrer kun et `input`-event – den eventuelle `keydown` bærer `key === 'Unidentified'`, som filteret med
   * vilje lader passere for ikke at forstyrre IME/composition. Hele tegnværnet var derfor fraværende på
   * mobil (målt: `21-1111111-2026` gik uændret ind i et datofelt). `onDraftChange` er den ene kanal,
   * ENHVER modalitet passerer, og er derfor det bærende værn; `keyFilter` bevares som et ekstra,
   * caret-bevarende værn afledt af det SAMME prædikat (`draftAdmission.ts`).
   */
  draftAdmission?: DraftAdmission;
  /**
   * Feltets rå maksimale draft-længde. Håndhæves ved PASTE i en åben editor, hvor `<input>`-elementets
   * eget `maxLength` ikke virker, fordi `onPaste` kalder `preventDefault()` og selv skriver draften
   * (§1.2a – paste skal afgrænses som tastning). Skal være det SAMME tal, kaldsstedet giver
   * `<input>` som `maxLength`, ellers har feltet to forskellige lofter.
   */
  maxDraftLength?: number;
  /** Flerlinjede tekstfelter indsætter linjeskift; enkeltlinjefelter settler på Enter. */
  settleOnEnter?: boolean;

  onFocus?: (e: React.FocusEvent<HTMLInputElement>) => void;
  onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}>;

export type FormFieldSurface<T> = Readonly<{
  /** Draften i åben tilstand, ellers lukket-visning fra den afsluttede revision (§2.5). Bindes til `<input>`. */
  displayText: string;
  /** Genindsættelig tekst fra den afsluttede værdi, fx et fuldt beløbsudtryk. */
  copyText: string;
  isOpen: boolean;
  /** Feltets aktive røde issue fra det tokenbundne snapshot (§1.8). Vises UÆNDRET under redigering (§1.2). */
  issue: FieldIssue | undefined;
  value: T | undefined;
  inputElementRef: React.RefObject<HTMLInputElement | null>;
  /** `readOnly`-flag til det redigerbare element: sandt når editoren er lukket. */
  readOnly: boolean;
  /**
   * DOM-attributter, det redigerbare `<input>` SKAL bære, så undo/redo-fokusrestoren kan lokalisere præcis denne
   * editorlokation (§2.7). Feltkomponenten spreder dem på inputtet (via `htmlInputAttributes`). Alle felt-
   * kommitterende feltfamilier skal videreføre dem – en arkitekturtest håndhæver det.
   */
  restoreTargetAttributes: RestoreTargetAttributes;

  onDraftChange: (nextDraft: string, selection?: InputSelectionSnapshot) => void;
  onFocus: (e: React.FocusEvent<HTMLInputElement>) => void;
  onBlur: (e: React.FocusEvent<HTMLInputElement>) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onMouseDown: (e: React.MouseEvent<HTMLElement>) => void;
  onClick: (e: React.MouseEvent<HTMLElement>) => void;
  onPaste: (e: React.ClipboardEvent<HTMLElement>) => void;

  /**
   * Den udvidede formellinje for den åbne draft, eller `null`. Feltkomponenten renderer
   * `ExpandedFormulaEditor` med den, når den er sat (`input-field-behavior-contract.md` §2.2a).
   */
  expandedFormula: ExpandedFormulaEditorBinding | null;

  /** Den underliggende editor-controller – til immediate-commit-controls (dropdown/toggle) og imperativ brug. */
  controller: FieldEditorController<T>;
}>;

/**
 * Den delte form-felt-surface. `focusTarget` gives til `useFieldEditor`, så en kritisk handling kan
 * fokusere feltet ved fail-closed. Alt DOM-arbejde her er ren UI-mekanik; datamodellen ejes af controlleren.
 */
export const useFormFieldSurface = <T>(
  field: FieldRef<T>,
  location: EditorLocation,
  config: FormFieldSurfaceConfig = {}
): FormFieldSurface<T> => {
  const {
    disabled = false,
    singleStageClick = false,
    keyFilter,
    draftAdmission,
    settleOnEnter = true,
    maxDraftLength,
  } = config;

  const inputElementRef = React.useRef<HTMLInputElement>(null);
  // Den udvidede formellinjes tekstfelt, mens den er åben. Så længe den findes, er DEN stedet, brugeren
  // skriver: caret, paste, afviste tegn og programmatisk fokus skal ramme den – ikke det skjulte felt under.
  const expandedElementRef = React.useRef<HTMLTextAreaElement>(null);
  const getEditingElement = React.useCallback(
    (): DraftTextTarget | null => expandedElementRef.current ?? inputElementRef.current,
    []
  );
  const focusTarget = React.useMemo(
    () => ({ focus: () => getEditingElement()?.focus({ preventScroll: true }) }),
    [getEditingElement]
  );
  const controller = useFieldEditor(field, location, focusTarget);
  const { isOpen } = controller;

  // Undo/redo-fokusrestore-mål (§2.7): serialiseret feltadresse + editorlokation. Memoiseret pr. felt/lokation,
  // så attribut-objektet er referentielt stabilt mellem renders.
  // Memoiseret på lokationens PRIMITIVE felter: kaldssteder konstruerer typisk en frisk `loc(...)` pr. render.
  const restoreTargetAttributes = React.useMemo(
    () => buildRestoreTargetAttributes(
      serializeFieldAddress(field.address), location.locationId, location.route, location.tabKey
    ),
    [field, location.locationId, location.route, location.tabKey]
  );

  // To-trins-aktivering: mousedown noterer om elementet allerede var fokuseret; klik på et allerede-fokuseret
  // felt åbner editoren (klik 1 fokuserer, klik 2 åbner). `singleStageClick` åbner ved første mousedown.
  const mouseDownWasFocusedRef = React.useRef(false);
  // Sand mens vi udfører vores egen programmatiske blur()+focus() for at etablere caret ved åbning; det blur
  // må ikke settle feltet.
  const ignoreBlurRef = React.useRef(false);

  // En stabil ref til det aktuelle {controller, config-callbacks}, så event-handlerne kan være stabile uden at
  // churne på hver render (controlleren giver friske callbacks pr. render).
  const latest = React.useRef({
    controller,
    config,
    keyFilter,
    draftAdmission,
    disabled,
    singleStageClick,
    settleOnEnter,
    maxDraftLength,
  });
  latest.current = {
    controller,
    config,
    keyFilter,
    draftAdmission,
    disabled,
    singleStageClick,
    settleOnEnter,
    maxDraftLength,
  };

  // Draft-ændring er ren draft-mutation (§1.2): ingen normalisering under redigering, så browserens egen caret
  // holder. Feltfamilier, der normaliserer draften løbende (fx beløbs-tusindpunktummer), tilføjer den mapping
  // i deres egen codec/adapter ved migreringen – den generiske surface holder ingen caret-genskabelse, som
  // ellers ville kunne genskabe en forældet caret ved en senere ekstern revisionsændring.
  // Feltets samlede tegn- og længdeværn på en rå kladde. Delt af `onDraftChange` og formellinjens forhåndsprøve
  // af et tastetryk, så de to aldrig kan vurdere samme kladde forskelligt.
  const admitsDraft = React.useCallback((rawDraft: string): boolean => {
    const { draftAdmission: admits, maxDraftLength } = latest.current;
    // Typografisk minus → '-' FØR tegnværnet, så tegnet møder præcis samme regler som '-'.
    const nextDraft = normalizeInputCharactersForCodec(field.descriptor.codec, rawDraft);
    return isDraftWithinMaxLength(nextDraft, maxDraftLength) && (admits === undefined || admits(nextDraft));
  }, [field]);

  const onDraftChange = React.useCallback((rawDraft: string, _selection?: InputSelectionSnapshot) => {
    const { controller: ctl } = latest.current;
    const nextDraft = normalizeInputCharactersForCodec(field.descriptor.codec, rawDraft);
    if (!admitsDraft(rawDraft)) {
      // §1.2: tegnet blev aldrig en del af værdien. Blokeringen er TAVS – ingen rød ring, ingen fejltekst.
      // `<input>` er styret af `displayText`, men React skriver ikke elementet tilbage, når den rendrede
      // værdi er uændret. Uden denne linje ville et afvist tegn blive stående i DOM'en, mens draften i
      // motoren var uden det – altså to forskellige sandheder om hvad feltet indeholder.
      restoreDomValueAfterRejectedDraft(getEditingElement(), ctl.displayText);
      return;
    }
    if (nextDraft !== rawDraft) syncDomValueAfterNormalizedDraft(getEditingElement(), nextDraft);
    ctl.changeDraft(nextDraft);
  }, [admitsDraft, field, getEditingElement]);

  // ⚠️ FJERN IKKE – caret-limbo-fixet. Ved editor-åbning på et
  // ALLEREDE-fokuseret element etablerer visse browsere (specifikt <textarea>, men vi gør det ensartet)
  // ikke en redigerbar caret. Et programmatisk blur()+focus() tvinger caret'en frem. `ignoreBlurRef`
  // undertrykker det tilhørende blur, så feltet ikke fejlagtigt settler.
  const prevOpenRef = React.useRef(isOpen);
  React.useLayoutEffect(() => {
    const justOpened = !prevOpenRef.current && isOpen;
    prevOpenRef.current = isOpen;
    if (!justOpened) return;
    const el = inputElementRef.current;
    if (!el || el.readOnly) return;
    if (document.activeElement !== el) return;
    const end = el.value.length;
    const caret = el.selectionStart ?? end;
    ignoreBlurRef.current = true;
    try {
      el.blur();
      el.focus({ preventScroll: true });
      el.setSelectionRange(caret, caret);
    } finally {
      ignoreBlurRef.current = false;
    }
  }, [isOpen]);

  const onMouseDown = React.useCallback((e: React.MouseEvent<HTMLElement>) => {
    if (latest.current.disabled) return;
    if (latest.current.singleStageClick) {
      latest.current.controller.open();
      e.stopPropagation();
      return;
    }
    const active = document.activeElement;
    mouseDownWasFocusedRef.current =
      active instanceof Node && e.currentTarget instanceof Node && e.currentTarget.contains(active);
  }, []);

  const onClick = React.useCallback((_e: React.MouseEvent<HTMLElement>) => {
    if (latest.current.disabled) return;
    const shouldOpen = mouseDownWasFocusedRef.current;
    mouseDownWasFocusedRef.current = false;
    if (!shouldOpen) return;
    latest.current.controller.open();
  }, []);

  const onFocus = React.useCallback((e: React.FocusEvent<HTMLInputElement>) => {
    if (ignoreBlurRef.current) return;
    latest.current.config.onFocus?.(e);
  }, []);

  const onBlur = React.useCallback((e: React.FocusEvent<HTMLInputElement>) => {
    if (ignoreBlurRef.current) return;
    // En bekræftelsesdialog flytter bevidst fokus væk fra editoren, men må ikke settle draften. Ved Annuller
    // genopretter dialogen fokus til feltet; ved bekræftelse kasserer replacement-flowet editoren atomisk.
    // Det samme gælder fokus ind i feltets egen udvidede formellinje: den redigerer den samme åbne draft.
    if (isFocusTransferKeepingEditorOpen(e.relatedTarget)) return;
    // Blur er en settle-sti (§1.3): en åben editor settler; en lukket editor er no-op (controlleren guarder).
    latest.current.controller.settle();
    latest.current.config.onBlur?.(e);
  }, []);

  const onKeyDown = React.useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    const { controller: ctl, config: cfg, keyFilter: filter, disabled: dis } = latest.current;
    if (dis) return;

    if (!ctl.isOpen) {
      if (e.key === 'Backspace' || e.key === 'Delete') {
        // §1.3: Delete/Backspace på et lukket, fokuseret felt rydder og committer straks.
        e.preventDefault();
        e.stopPropagation();
        ctl.clearImmediate();
        return;
      }
      if (isPrintableActivationKey(e, field.descriptor.codec)) {
        // Tast-initieret åbning (§1.3): editoren seedes med det første tegn – normaliseret som enhver
        // anden indtastning, så et typografisk minus åbner og seeder som '-'.
        e.preventDefault();
        e.stopPropagation();
        ctl.open(normalizeInputCharactersForCodec(field.descriptor.codec, e.key));
        return;
      }
      cfg.onKeyDown?.(e);
      return;
    }

    if (e.key === 'Enter' && latest.current.settleOnEnter) {
      e.preventDefault();
      ctl.settle();
      cfg.onKeyDown?.(e);
      return;
    }
    if (e.key === 'Escape') {
      // Escape lukker uden command; et efterfølgende blur settler ikke (editoren er da lukket, §1.3).
      e.preventDefault();
      ctl.cancel();
      return;
    }
    // En afsluttet format- eller bounds-fejl må aldrig slå tegn- og længdeværnet fra.
    // Ellers kunne et felt med rød ring bruges til at indtaste værdier, som samme felt afviser normalt.
    //
    // En tast, indtastningsvejen oversætter (typografisk minus → '-'), kan keydown-filteret ikke vurdere,
    // fordi det ser det uoversatte tegn. Den vurderes i stedet af `onDraftChange` på den oversatte draft
    // – med det SAMME prædikat – så værnet er intakt.
    if (!isTranslatedInputKey(field.descriptor.codec, e.key)) filter?.(e);
    cfg.onKeyDown?.(e);
  }, [field]);

  const onPaste = React.useCallback((e: React.ClipboardEvent<HTMLElement>) => {
    const { controller: ctl, disabled: dis } = latest.current;
    if (dis) return;
    const raw = readClipboardText(e);
    // Markeringen læses FØR normaliseringen: dækker den hele draften, erstatter paste'en alt, og
    // konteksten er tom – samme situation som et lukket felt (se `resolvePasteContextDraft`).
    const contextInput = getEditingElement();
    const contextDraftText = ctl.isOpen ? ctl.displayText : '';
    const contextStart = typeof contextInput?.selectionStart === 'number'
      ? contextInput.selectionStart
      : contextDraftText.length;
    const contextEnd = typeof contextInput?.selectionEnd === 'number'
      ? contextInput.selectionEnd
      : contextStart;
    const pasteContextDraft = resolvePasteContextDraft(
      ctl.isOpen,
      contextDraftText,
      contextStart,
      contextEnd
    );
    const normalized = normalizePasteForDraft(raw, field.descriptor.codec, pasteContextDraft);
    e.preventDefault();
    e.stopPropagation();
    if (!ctl.isOpen) {
      // Lukket paste er en afsluttet inputhandling: commit straks gennem samme codec/settle-sti som grid.
      // Editorens åbne draft må ikke efterlades som en skjult mellemtilstand efter clipboard-handlingen.
      //
      // Længden afkortes også her. Et lukket paste erstatter hele værdien, så der er ingen eksisterende
      // tekst at gøre plads til – men uden afkortningen ville en for lang indsættelse blive committet i
      // fuld længde ad netop denne vej, mens tastning og åben paste afviste de samme tegn (§1.2a).
      const spliced = spliceDraftWithPaste(
        '',
        normalized,
        0,
        0,
        latest.current.maxDraftLength,
        latest.current.draftAdmission
      );
      // Et paste med kun afviste tegn må ikke blive en skjult slettehandling. Rydning kræver
      // Delete/Backspace, så clipboard-indhold uden ét eneste accepteret tegn er et no-op.
      if (spliced.acceptedLength === 0) return;
      ctl.open(spliced.draft);
      ctl.settle();
      return;
    }

    // Åben paste: splice ind i draften på caret-positionen – afgrænset af feltets erklærede længde,
    // fordi `<input maxLength>` ikke kan gælde her (se `spliceDraftWithPaste`). Markeringen er den
    // SAMME, konteksten ovenfor blev afgjort af; læstes den om her, kunne de to falde fra hinanden.
    const spliced = spliceDraftWithPaste(
      contextDraftText,
      normalized,
      contextStart,
      contextEnd,
      latest.current.maxDraftLength,
      latest.current.draftAdmission
    );
    // Intet af det indsatte kunne komme med. `preventDefault()` ovenfor har allerede holdt teksten urørt, så
    // der er intet at skrive tilbage – og en tilbageskrivning ville opløse markeringen, så næste ciffer
    // landede et andet sted end i den markering, brugeren stadig ser.
    if (spliced.acceptedLength === 0) return;
    ctl.changeDraft(spliced.draft);

    // Caret'en sættes ALTID efter det indsatte – som i grid-cellen, og ikke som et opt-in (`setPasteCaret`).
    // Ellers springer markøren i et tekstfelt til slutningen, når brugeren indsætter midt i teksten, fordi
    // `<input>` er styret af `displayText`. Samme
    // handling må ikke opføre sig forskelligt afhængigt af feltfamilie (§1.2a).
    const nextCaret = spliced.caret;
    requestAnimationFrame(() => {
      const el = getEditingElement();
      if (!el) return;
      try {
        el.setSelectionRange(nextCaret, nextCaret);
      } catch {
        // no-op: elementtyper uden selection-API.
      }
    });
  }, [field, getEditingElement]);

  // Et blur fra formellinjen til noget andet end feltet afslutter redigeringen – samme udfald som et blur
  // fra feltet selv. Controlleren er en no-op, hvis editoren allerede er lukket.
  const commitOnExpandedBlur = React.useCallback(() => {
    latest.current.controller.settle();
  }, []);
  const normalizeInsertedText = React.useCallback(
    (text: string) => normalizeInputCharactersForCodec(field.descriptor.codec, text),
    [field]
  );
  const planPaste = React.useCallback((raw: string, selectionStart: number, selectionEnd: number) =>
    planPasteIntoOpenDraft(
      raw,
      field.descriptor.codec,
      latest.current.controller.displayText,
      selectionStart,
      selectionEnd,
      latest.current.maxDraftLength,
      latest.current.draftAdmission
    ), [field]);
  const expandedFormula = useExpandedFormulaEditing({
    field,
    controller,
    inputElementRef,
    expandedElementRef,
    admitsDraft,
    onDraftChange,
    normalizeInsertedText,
    planPaste,
    commitOnBlur: commitOnExpandedBlur,
  });

  return {
    displayText: controller.displayText,
    copyText: controller.copyText,
    isOpen,
    issue: controller.issue,
    value: controller.value,
    inputElementRef,
    readOnly: !isOpen,
    restoreTargetAttributes,
    onDraftChange,
    onFocus,
    onBlur,
    onKeyDown,
    onMouseDown,
    onClick,
    onPaste,
    expandedFormula,
    controller,
  };
};
