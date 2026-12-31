import * as React from 'react';
import type { FieldRef } from '../fieldDescriptor';
import type { FieldIssue } from '../inputIssue';
import { useCellEditor, type CellSpec } from './useCellEditor';
import type { FieldEditorController } from './useFieldEditor';
import { useGridCellEditing, useGridCellFocus, useGridCoreApi } from '../../components/tables/useGridCore';
import type { GridCellCoord, GridCellEditorHandle } from '../../components/tables/gridCore/gridCoreTypes';
import { gridCellKey } from '../../components/tables/gridCore/gridCoreUtils';
import { readClipboardText } from '../../utils/clipboardUtils';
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
import { isTranslatedInputKey, normalizeInputCharactersForCodec } from './fields/signPolicy';
import { isFocusTransferKeepingEditorOpen } from './modalFocusTransfer';
import {
  useExpandedFormulaEditing,
  type ExpandedFormulaEditorBinding,
} from './expandedFormula/useExpandedFormulaEditing';
import { useAutofillSuggestion } from './autofillSuggestContext';
import type { AutofillSuggestion } from '../autofill/autofillSuggestModel';

// Grid-celle-surface (§2.5): den ENE UI-mekanik for en persisteret grid-celle. Den
// bro-forbinder de TO redigerings-autoriteter, som en løntabel har:
//
//  1. `GridCoreController` (via StandardGridTable + `tableKeyboardNavigation`, capture-fase) ejer NAVIGATION og
//     edit-ÅBNING: pile/Enter/Tab-celle-nav, to-trins-klik, printbar-tast→edit, Delete-ryd-i-celle og
//     klik-udenfor-commit. Det er en bevidst bevaret surface-mekanik (§2.5 – grid-adapteren ejer navigation),
//     som opererer på DOM + en per-celle `GridCellEditorHandle`.
//  2. `useCellEditor` (den ENE editor-motoren) ejer DRAFT/COMMIT: åben draft, settle→command, cancel,
//     immediate-clear, rejected-visning og det tokenbundne feltissue (§2.5/§1.8).
//
// Broen: grid-core `openEditing(cell)` → editorens `open()`; editorens `settle()` → grid-core `closeEditing()`.
// Cellen registrerer en `GridCellEditorHandle`, hvis metoder udelukkende delegerer til controlleren, så der
// kun er ÉN write-grænse (§2.6) og ÉT sæt draft-state. Dette lag holder ingen parallel draftkopi,
// fingerprint eller epoch-resync; det hører til i motoren/readeren.

/** Familiespecifikt tegnfilter i åben editor (fx `filterIntegerKeyDown`); kaldes efter Enter/Escape/nav. */
export type GridCellKeyFilter = (e: React.KeyboardEvent<DraftTextElement>) => void;

export type GridCellSurfaceConfig = Readonly<{
  /** Familiespecifikt tegnfilter i åben editor. */
  keyFilter?: GridCellKeyFilter;
  /**
   * Cellefamiliens tegn- og længdeprædikat (§1.2). Håndhæves i `onDraftChange` og er derved uafhængigt af
   * indtastningsmodaliteten – se `draftAdmission.ts` for hvorfor `keyFilter` alene ikke rakte (mobile
   * skærmtastaturer skriver i `<input>` uden en brugbar `keydown`).
   */
  draftAdmission?: DraftAdmission;
  /** Låst celle: ingen redigering/commit (fx afledte kolonner renderes ikke som celler, så sjældent brugt). */
  locked?: boolean;
  /**
   * Cellens rå maksimale draft-længde. Håndhæves ved PASTE i en åben celle, hvor `<input maxLength>` ikke
   * virker, fordi `onPaste` kalder `preventDefault()` og selv skriver draften (§1.2a). Skal være det
   * SAMME tal, cellen giver `<input>` som `maxLength`.
   */
  maxDraftLength?: number;
}>;

export type GridCellSurface<T> = Readonly<{
  /** Draften i åben tilstand, ellers lukket-visning fra den afsluttede revision (§2.5). Bindes til `<input>`. */
  displayText: string;
  /** Genindsættelig tekst fra den afsluttede værdi, fx et fuldt beløbsudtryk. */
  copyText: string;
  /** Grid-core redigerer denne celle netop nu (edit-open-autoriteten). Styrer `readOnly`. */
  isEditing: boolean;
  /** Grid-core har fysisk fokus på cellen (til placeholder-visning m.m.). */
  isFocused: boolean;
  /** Feltets aktive røde issue fra det tokenbundne snapshot (§1.8). Vises UÆNDRET under redigering (§1.2). */
  issue: FieldIssue | undefined;
  value: T | undefined;
  inputElementRef: React.RefObject<HTMLInputElement | null>;
  /** `readOnly`-flag: sandt når grid-core ikke redigerer cellen. */
  readOnly: boolean;
  /**
   * DOM-attributter, celle-`<input>`'et SKAL bære, så undo/redo-fokusrestoren kan lokalisere præcis denne celle
   * (§2.7): serialiseret feltadresse + editorlokation. Celle-komponenten spreder dem på inputtet.
   */
  restoreTargetAttributes: RestoreTargetAttributes;
  /**
   * Det SYNLIGE autofill-forslag for cellen, eller `null`.
   *
   * Sat kun når cellen er fokuseret, ulåst og TOM, og kolonnen bærer et mønster. Betingelsen er det, der
   * gør Enter-accept forudsigelig: ghost-teksten er den eneste værdi, Enter kan skrive, og der findes
   * ingen afsluttet værdi at overskrive.
   */
  autofillSuggestion: AutofillSuggestion | null;

  onDraftChange: (nextDraft: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onPaste: (e: React.ClipboardEvent<HTMLElement>) => void;
  onBlur: (e: React.FocusEvent<HTMLInputElement>) => void;
  /**
   * Den udvidede formellinje for den åbne draft, eller `null`. Cellen renderer `ExpandedFormulaEditor` med
   * den, når den er sat (`input-field-behavior-contract.md` §2.2a).
   */
  expandedFormula: ExpandedFormulaEditorBinding | null;

  controller: FieldEditorController<T>;
}>;

/**
 * Den delte grid-celle-surface. `gridCell` er cellens koordinat i grid-core; `cell` er celleeditor-
 * spec'et (eksisterende række eller placeholder, §1.11). Registrerer et `GridCellEditorHandle`, som grid-core-
 * navigationen driver, og oversætter grid-core edit-lifecycle ↔ editor-lifecyclen.
 */
export const useGridCellSurface = <T, TEntity = unknown>(
  gridCell: GridCellCoord,
  cell: CellSpec<T, TEntity>,
  config: GridCellSurfaceConfig = {}
): GridCellSurface<T> => {
  const { keyFilter, draftAdmission, locked = false, maxDraftLength } = config;
  const gridApi = useGridCoreApi();
  const isEditing = useGridCellEditing(gridCell);
  const isFocused = useGridCellFocus(gridCell);

  const inputElementRef = React.useRef<HTMLInputElement>(null);
  // Den udvidede formellinjes tekstfelt, mens den er åben. Så længe den findes, er DEN stedet, brugeren
  // skriver: caret, paste, afviste tegn, markér-alt og programmatisk fokus skal ramme den – ikke cellen under.
  const expandedElementRef = React.useRef<HTMLTextAreaElement>(null);
  const getEditingElement = React.useCallback(
    (): DraftTextTarget | null => expandedElementRef.current ?? inputElementRef.current,
    []
  );
  const focusTarget = React.useMemo(
    () => ({ focus: () => getEditingElement()?.focus({ preventScroll: true }) }),
    [getEditingElement]
  );
  const controller = useCellEditor<T, TEntity>(cell, focusTarget);

  // Autofill-suggest (opt-in pr. tabel gennem `AutofillSuggestProvider`).
  //
  // Ghosten vises KUN i den fokuserede, ulåste celle, der er tom på BEGGE måder: ingen afsluttet værdi
  // (`settledText`) og intet i inputtet (`displayText`). Begge betingelser er load-bearing:
  //
  //  - `settledText` er den, der gør Enter forsvarlig. Havde vi kun set på `displayText`, ville en celle,
  //    hvis draft brugeren netop havde slettet, tælle som tom – og «markér alt, slet, Enter» ville
  //    SKRIVE forslaget i stedet for at rydde cellen. Det er præcis det, `keyboard-navigation.md`
  //    forbyder («Enter overskriver værdi uden brugerens samtykke»).
  //  - `displayText` er den, der gør ghosten sand. Ghosten TEGNES af inputtets `placeholder`, som
  //    browseren skjuler, så snart inputtet har en værdi; uden betingelsen kunne «ENTER»-mærket stå ved
  //    en usynlig ghost.
  //
  // Prøven er `=== ''` og ikke `.trim()`, netop for at følge browserens placeholder-regel.
  const isCellEmptyForSuggest = controller.settledText === '' && controller.displayText === '';
  const candidateSuggestion = useAutofillSuggestion(
    gridCell.rowId,
    gridCell.colIndex,
    !locked && !isEditing && isFocused && isCellEmptyForSuggest
  );
  // Forslaget skal kunne TASTES i cellen. Accept skriver råteksten direkte som draft og går derfor uden om
  // `onDraftChange`, hvor familiens tegn- og længdeprædikat ellers håndhæves (§1.2). Kontrollen sker her
  // – på VEJEN IND – så et forslag, feltet ville have afvist tegn for tegn, hverken kan vises eller
  // accepteres. Ellers var «et forslag kan ikke skrive en værdi, brugeren ikke selv kunne have tastet»
  // en hensigt frem for en garanti.
  const autofillSuggestion = candidateSuggestion !== null
    && isDraftWithinMaxLength(candidateSuggestion.rawText, maxDraftLength)
    && (draftAdmission === undefined || draftAdmission(candidateSuggestion.rawText))
    ? candidateSuggestion
    : null;

  // En stabil ref til aktuelle {controller, isEditing, config}, så event-handlere/handle-metoder er stabile.
  const latest = React.useRef({ controller, isEditing, keyFilter, draftAdmission, locked, maxDraftLength, autofillSuggestion });
  latest.current = { controller, isEditing, keyFilter, draftAdmission, locked, maxDraftLength, autofillSuggestion };

  // Den bundne cellereference (til codec-opslag i paste + tast-initieret åbning). Holdes i en ref, så de
  // stabile handlere altid ser den aktuelle celles felt uden at churne.
  const cellFieldRef = React.useRef<FieldRef<T>>(cellFieldOf(cell));
  cellFieldRef.current = cellFieldOf(cell);

  // Undo/redo-fokusrestore-mål (§2.7): serialiseret celle-feltadresse + editorlokation. Genberegnes kun når
  // celle-spec'et skifter identitet (ny række/kolonne), så attribut-objektet er stabilt mellem renders.
  const restoreTargetAttributes = React.useMemo(
    () => buildRestoreTargetAttributes(
      serializeFieldAddress(cellFieldOf(cell).address),
      cell.location.locationId,
      cell.location.route,
      cell.location.tabKey
    ),
    [cell]
  );

  // Cellens samlede tegn- og længdeværn på en rå kladde. Delt af `onDraftChange` og formellinjens forhåndsprøve
  // af et tastetryk, så de to aldrig kan vurdere samme kladde forskelligt.
  const admitsDraft = React.useCallback((rawDraft: string): boolean => {
    const { draftAdmission: admits, maxDraftLength } = latest.current;
    // Typografisk minus → '-' FØR tegnværnet – samme regel som formularfeltet.
    const nextDraft = normalizeInputCharactersForCodec(cellFieldRef.current.descriptor.codec, rawDraft);
    return isDraftWithinMaxLength(nextDraft, maxDraftLength) && (admits === undefined || admits(nextDraft));
  }, []);

  const onDraftChange = React.useCallback((rawDraft: string) => {
    const { controller: ctl } = latest.current;
    const nextDraft = normalizeInputCharactersForCodec(cellFieldRef.current.descriptor.codec, rawDraft);
    if (!admitsDraft(rawDraft)) {
      // §1.2: tegnet blev aldrig en del af værdien, og blokeringen er tavs. Se
      // `restoreDomValueAfterRejectedDraft` for hvorfor DOM'en skal skrives tilbage eksplicit.
      restoreDomValueAfterRejectedDraft(getEditingElement(), ctl.displayText);
      return;
    }
    if (nextDraft !== rawDraft) syncDomValueAfterNormalizedDraft(getEditingElement(), nextDraft);
    ctl.changeDraft(nextDraft);
  }, [admitsDraft, getEditingElement]);

  // Tegnfilter i åben editor. Enter/Escape ejes af grid-core-navigationen (capture-fase) og når ikke hertil
  // som edit-taster. En aktiv rød fejl ændrer ikke feltets tegn- eller længdepolitik. En tast, der
  // oversættes (typografisk minus), vurderes af `onDraftChange` på den oversatte draft i stedet.
  const onKeyDown = React.useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    const { controller: ctl, keyFilter: filter } = latest.current;
    if (!ctl.isOpen) return;
    if (!filter) return;
    if (isTranslatedInputKey(cellFieldRef.current.descriptor.codec, e.key)) return;
    filter(e);
  }, []);

  // Celle-paste. Bevidst valg: en lukket celle committer det indsatte STRAKS (ingen
  // åbn-med-kladde-fase). En åben celle splicer ind i draften på caret-positionen (som formular-surfacen).
  const onPaste = React.useCallback((e: React.ClipboardEvent<HTMLElement>) => {
    const { controller: ctl, locked: isLocked } = latest.current;
    if (isLocked) return;
    const raw = readClipboardText(e);
    // Markeringen læses FØR normaliseringen: dækker den hele draften, erstatter paste'en alt, og
    // konteksten er tom – samme situation som en lukket celle (se `resolvePasteContextDraft`).
    const contextInput = getEditingElement();
    const contextDraftText = ctl.isOpen ? ctl.displayText : '';
    const contextStart = typeof contextInput?.selectionStart === 'number'
      ? contextInput.selectionStart
      : contextDraftText.length;
    const contextEnd = typeof contextInput?.selectionEnd === 'number'
      ? contextInput.selectionEnd
      : contextStart;
    const normalized = normalizePasteForDraft(
      raw,
      cellFieldRef.current.descriptor.codec,
      resolvePasteContextDraft(ctl.isOpen, contextDraftText, contextStart, contextEnd),
    );
    e.preventDefault();
    e.stopPropagation();
    if (!ctl.isOpen) {
      // Lukket paste = immediate commit: åbn, seed den indsatte tekst som draft, settle straks. Længden
      // afkortes også her, ellers ville netop denne vej committe en for lang værdi i fuld længde, mens
      // tastning og åben paste afviste de samme tegn (§1.2a).
      const spliced = spliceDraftWithPaste(
        '',
        normalized,
        0,
        0,
        latest.current.maxDraftLength,
        latest.current.draftAdmission
      );
      // Et paste med kun afviste tegn må ikke slette cellens afsluttede værdi. Sletning er en
      // eksplicit Delete/Backspace-handling, ikke en bivirkning af clipboard-filteret.
      if (spliced.acceptedLength === 0) return;
      ctl.open(spliced.draft);
      ctl.settle();
      return;
    }

    // Afgrænset af cellens erklærede længde, fordi `<input maxLength>` ikke kan gælde her
    // (se `spliceDraftWithPaste`). Markeringen er den SAMME, konteksten ovenfor blev afgjort af;
    // læstes den om her, kunne de to falde fra hinanden.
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
    const nextCaret = spliced.caret;
    requestAnimationFrame(() => {
      const el = getEditingElement();
      if (!el) return;
      try {
        el.setSelectionRange(nextCaret, nextCaret);
      } catch {
        // no-op
      }
    });
  }, [getEditingElement]);

  /**
   * Accepter cellens synlige autofill-forslag. Returnerer `false`, når der intet er at acceptere, så
   * Enter falder tilbage til den almindelige grid-navigation.
   *
   * Forslaget går ind som RÅTEKST gennem den normale settle-vej – præcis som havde brugeren tastet
   * teksten og trykket Enter (§1.3). Det er samme mekanik, som et paste i en lukket celle bruger, og det
   * er bevidst ikke en canonical skrivning: forslaget skal møde feltets egen parse, XOR-invariant,
   * placeholder-promotion og ét history-trin på lige fod med en indtastning.
   */
  const acceptAutofillSuggestion = React.useCallback((): boolean => {
    const { controller: ctl, locked: isLocked, autofillSuggestion: suggestion } = latest.current;
    if (isLocked || suggestion === null) return false;
    // En åben editor har allerede en draft, der skal erstattes; en lukket åbnes med teksten som seed.
    if (ctl.isOpen) ctl.changeDraft(suggestion.rawText);
    else ctl.open(suggestion.rawText);
    ctl.settle();
    gridApi.closeEditing();
    return true;
  }, [gridApi]);

  // Bro-retning 2: registrér cellens `GridCellEditorHandle`. Navigationen (capture-fase) kalder disse; hver
  // metode delegerer til den ENE controlleren. `commitCurrent`/`clearAndCommit`/`cancelEdit` lukker
  // grid-core-editingen bagefter, så grid-core-lifecyclen og editor-lifecyclen holder trit.
  const editorHandle = React.useMemo<GridCellEditorHandle>(() => ({
    // Grid-core bruger elementet til at BEKRÆFTE DOM-fokus på fokuscellen (en RAF efter fokusskift). Er
    // cellens formellinje åben, er det den, der har fokus; en bekræftelse på cellen under den ville trække
    // fokus væk fra linjen midt i redigeringen.
    getElement: () => expandedElementRef.current ?? inputElementRef.current,
    getIsLocked: () => latest.current.locked,
    openCurrent: () => {
      if (latest.current.locked || latest.current.controller.isOpen) return;
      latest.current.controller.open();
    },
    commitCurrent: () => {
      if (latest.current.locked) return true;
      // Et settle er altid "succesfuldt" ud fra editorens synspunkt: gyldigt/tomt/rejected settle
      // afslutter alle redigeringen (§1.3). En storagefejl holder editoren åben (motoren guarder), men den
      // returnerer ikke et fejlsignal her – grid-core-commit betragtes som gennemført, og en evt. fejl vises
      // via systemfejl-overfladen. Returnér true, så grid-core lukker editingen.
      latest.current.controller.settle();
      gridApi.closeEditing();
      return true;
    },
    clearAndCommit: () => {
      if (latest.current.locked) return;
      // Delete/Backspace på en lukket, fokuseret celle (§1.3): ryd og commit straks.
      latest.current.controller.clearImmediate();
      gridApi.closeEditing();
    },
    cancelEdit: () => {
      if (latest.current.locked) return;
      // Escape (§1.3): luk uden command; den uændrede afsluttede tilstand vises igen.
      latest.current.controller.cancel();
      gridApi.closeEditing();
    },
    prepareEditFromKey: (key: string) => {
      if (latest.current.locked) return false;
      const codec = cellFieldRef.current.descriptor.codec;
      // Første tegn normaliseres som enhver anden indtastning (typografisk minus → '-').
      const seed = normalizeInputCharactersForCodec(codec, key);
      if (!codec.acceptsInitialKey(seed)) return false;
      // Tast-initieret åbning (§1.3): editoren seedes med det første tegn (overwrite-all-semantik).
      latest.current.controller.open(seed);
      requestAnimationFrame(() => {
        const el = inputElementRef.current;
        if (!el) return;
        try {
          el.setSelectionRange(el.value.length, el.value.length);
        } catch {
          // no-op
        }
      });
      return true;
    },
    selectAll: () => {
      // Dobbeltklik markerer alt i det element, brugeren skriver i. Er formellinjen åben, er det DEN; ellers
      // ville markeringen trække fokus tilbage til cellen under linjen, og linjens blur ville afslutte
      // redigeringen.
      const el = getEditingElement();
      if (el) {
        el.focus();
        try {
          el.select();
        } catch {
          // no-op
        }
      }
      requestAnimationFrame(() => {
        // Cellen kan være forladt i mellemtiden (Tab lige efter dobbeltklikket). I Safari flytter `select()`
        // også fokus og ville da trække brugeren tilbage til cellen.
        if (latest.current.controller.isOpen) getEditingElement()?.select();
      });
    },
    acceptAutofillSuggestion,
  }), [acceptAutofillSuggestion, getEditingElement, gridApi]);

  const resolvedGridCellKey = gridCellKey(gridCell);
  React.useEffect(() => {
    gridApi.registerEditor(gridCell, editorHandle);
    return () => {
      gridApi.unregisterEditor(gridCell);
    };
    // resolvedGridCellKey er den stabile streng-repræsentation af gridCell; gridCell udelades bevidst (inline
    // object literal i kalderen = ny reference, samme værdi).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorHandle, gridApi, resolvedGridCellKey]);

  const onBlur = React.useCallback((e: React.FocusEvent<HTMLInputElement>) => {
    if (!latest.current.controller.isOpen) return;
    // Dialogens fokusflyt er ikke en normal redigeringsafslutning. Grid-editoren skal derfor blive åben, så
    // Annuller kan genskabe samme draft, og en bekræftet replacement kan kassere den gennem coordinatoren.
    // Det samme gælder fokus ind i cellens egen udvidede formellinje: den redigerer den samme åbne draft.
    if (isFocusTransferKeepingEditorOpen(e.relatedTarget)) return;
    latest.current.controller.settle();
    gridApi.closeEditing();
  }, [gridApi]);

  // Et blur fra formellinjen til noget andet end cellen afslutter redigeringen præcis som cellens eget blur.
  // Prøven på `isOpen` er load-bearing: har et klik i tabellen allerede committet cellen og åbnet en ANDEN
  // celle, må linjens efterfølgende blur ikke lukke den nye celles redigering.
  const commitOnExpandedBlur = React.useCallback(() => {
    if (!latest.current.controller.isOpen) return;
    latest.current.controller.settle();
    gridApi.closeEditing();
  }, [gridApi]);
  // Lukker feltmotoren redigeringen uden om tabellen – Gem (Ctrl+S) og andre kritiske handlinger afslutter den
  // åbne editor gennem registret – skal tabellens redigeringstilstand lukkes med. Ellers stod cellen som
  // «redigeres» i tabellen med en lukket editor: næste ciffer blev ignoreret, og et klik åbnede intet.
  // Prøven på `isEditing` i SAMME render er load-bearing: har tabellen i mellemtiden åbnet en anden celle,
  // er denne celle ikke længere den redigerende, og den andens redigering må ikke lukkes.
  const wasOpenRef = React.useRef(controller.isOpen);
  React.useLayoutEffect(() => {
    const closedNow = wasOpenRef.current && !controller.isOpen;
    wasOpenRef.current = controller.isOpen;
    if (closedNow && isEditing) gridApi.closeEditing();
  }, [controller.isOpen, gridApi, isEditing]);

  const normalizeInsertedText = React.useCallback(
    (text: string) => normalizeInputCharactersForCodec(cellFieldRef.current.descriptor.codec, text),
    []
  );
  const planPaste = React.useCallback((raw: string, selectionStart: number, selectionEnd: number) =>
    planPasteIntoOpenDraft(
      raw,
      cellFieldRef.current.descriptor.codec,
      latest.current.controller.displayText,
      selectionStart,
      selectionEnd,
      latest.current.maxDraftLength,
      latest.current.draftAdmission
    ), []);
  const expandedFormula = useExpandedFormulaEditing({
    field: cellFieldOf(cell),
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
    isEditing,
    isFocused,
    issue: controller.issue,
    value: controller.value,
    inputElementRef,
    readOnly: !isEditing,
    restoreTargetAttributes,
    autofillSuggestion,
    onDraftChange,
    onKeyDown,
    onPaste,
    onBlur,
    expandedFormula,
    controller,
  };
};

/**
 * Den bundne `FieldRef` for et celle-spec. BEGGE cellearter bærer den færdigt bundne reference (§2.2), så der
 * findes ingen surface-lokal bindingsregel, der kunne drifte fra tabellens egen.
 */
const cellFieldOf = <T, TEntity>(cell: CellSpec<T, TEntity>): FieldRef<T> => cell.field;
