import * as React from 'react';
import { Box, InputBase, Popper, type PopperProps } from '@mui/material';
import { CONTENT_SCALE_CSS_VARIABLE } from '../../../utils/uiScale';
import { EXPANDED_FORMULA_EDITOR_MARKER } from '../../../components/inputs/expandedFormulaEditorMarker';
import { assignRef } from '../../../utils/refUtils';
import type { ExpandedFormulaEditorBinding } from '../expandedFormula/useExpandedFormulaEditing';
import { nextDraftFromKeyInsertion } from '../../../components/inputs/draftAdmission';
import {
  FORMULA_BREAK,
  createFormulaLineTarget,
  displayToDraftOffset,
  draftToDisplayOffset,
  stripFormulaBreaks,
  withFormulaBreaks,
} from '../expandedFormula/formulaLineBreaks';

// Den udvidede formellinje (`input-field-behavior-contract.md` §2.2a): en større visning af et åbent
// beløbsfelts draft, som lægger sig OVEN PÅ feltet uden at flytte noget på siden.
//
// Linjen portaleres til `document.body`. Det er nødvendigt, fordi tabelcellerne, tabellens afrundede
// ramme og sidens scroll-container alle klipper deres indhold: en linje, der blot blev gjort bredere på
// stedet, ville blive skåret af netop i de smalle celler, hvor den gør gavn. Al redigering går gennem
// `binding`, som er feltets egen surface – linjen ejer kun geometri og visning.

/**
 * Linjens faste indholdsbredde i tegnbredder. Bredden følger IKKE formlen: en linje, der voksede og skrumpede
 * med hvert tegn, ville hoppe under markøren. En længere formel ombrydes i stedet over flere linjer.
 */
const FIXED_WIDTH_CH = 40;
/** Mindsteafstand til vinduets kant. Samme luft som tooltips og menuer holder. */
const VIEWPORT_MARGIN_PX = 8;
/** Vandret indre luft i linjen; skal stå i `width`-beregningen, fordi bredden er den ydre. */
const HORIZONTAL_PADDING_PX = 10;
/** Over så mange linjer får formlen en lodret scrollbar i stedet for at vokse ud af vinduet. */
const MAX_VISIBLE_ROWS = 8;

/**
 * Tegn, der fortsætter et tal. En række af dem, tastet ét ad gangen, fortrydes samlet – som browserens egen
 * fortrydelse samler et ord. Et regnetegn begynder et nyt trin.
 */
const OPERAND_TYPING_CHAR = /[0-9,]/;

/**
 * Hvor to kladder adskiller sig: den fælles begyndelse (`prefix`) og hvor den ændrede del slutter i hver af
 * dem, efter den fælles slutning er trukket fra.
 */
const diffDrafts = (previous: string, next: string) => {
  let prefix = 0;
  while (prefix < previous.length && prefix < next.length && previous[prefix] === next[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < previous.length - prefix
    && suffix < next.length - prefix
    && previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]
  ) suffix += 1;
  return { prefix, previousEnd: previous.length - suffix, nextEnd: next.length - suffix };
};

type Geometry = Readonly<{
  /** Feltets egen bredde og højde i layout-px – linjen må aldrig være mindre end det felt, den dækker. */
  minWidthPx: number;
  minHeightPx: number;
  /** Vinduets brugbare bredde omregnet til linjens egne (zoomede) px. */
  maxWidthPx: number;
}>;

/**
 * Feltets mål, omregnet til de px, linjen selv tegnes i.
 *
 * Arbejdsfladen er skaleret med CSS `zoom`, og linjen bærer samme zoom, så dens tekst står i feltets
 * størrelse. `offsetWidth` er feltets UZOOMEDE layoutbredde – netop linjens egen enhed – mens
 * `getBoundingClientRect` er den synlige bredde. Forholdet mellem de to ER den anvendte skala; den måles
 * her frem for at blive læst af CSS-variablen, så resultatet også passer, hvor en flade har sin egen skala.
 */
const measureGeometry = (anchor: HTMLElement | null): Geometry | null => {
  if (anchor === null) return null;
  const rect = anchor.getBoundingClientRect();
  const layoutWidth = anchor.offsetWidth;
  const layoutHeight = anchor.offsetHeight;
  const scale = layoutWidth > 0 && rect.width > 0 ? rect.width / layoutWidth : 1;
  const viewportWidth = typeof window === 'undefined' ? 0 : window.innerWidth;
  const usableViewportPx = Math.max(0, viewportWidth - 2 * VIEWPORT_MARGIN_PX);
  const maxWidthPx = usableViewportPx > 0 ? usableViewportPx / scale : Number.POSITIVE_INFINITY;
  return {
    // Et felt bredere end vinduet (meget smalt vindue) kan ikke dækkes helt; vinduet vinder.
    minWidthPx: Math.min(layoutWidth, maxWidthPx),
    minHeightPx: layoutHeight,
    maxWidthPx,
  };
};

/**
 * Linjen DÆKKER feltet i stedet for at stå under det: den forskydes præcis feltets højde tilbage langs
 * placeringsaksen. Vendes placeringen til «over» (ingen plads under feltet), virker samme forskydning
 * modsat vej, så linjens bund flugter med feltets bund – den dækker stadig feltet.
 */
const COVER_ANCHOR_MODIFIER = {
  name: 'offset',
  options: {
    offset: ({ reference }: Readonly<{ reference: Readonly<{ height: number }> }>): [number, number] =>
      [0, -reference.height],
  },
};

type Alignment = 'start' | 'end';

/**
 * Hvilken kant linjen flugter med. Den vokser mod vinduets midte: et felt i vinduets højre halvdel (typisk
 * formularfelterne, der står yderst til højre) får linjen forankret i sin HØJRE kant, så den vokser mod
 * venstre; et felt i venstre halvdel (typisk tabellernes første kolonner) forankres i sin VENSTRE kant. Ellers
 * ville en celle tæt på sidemenuen sende linjen hen over menuen i stedet for hen over sin egen række.
 */
const resolveAlignment = (anchor: HTMLElement): Alignment => {
  const rect = anchor.getBoundingClientRect();
  const viewportWidth = typeof window === 'undefined' ? 0 : window.innerWidth;
  return rect.left + rect.width / 2 > viewportWidth / 2 ? 'end' : 'start';
};

/**
 * Er der ikke plads, flyttes linjen ind i vinduet frem for at blive klippet. `tether: false` gælder også, når
 * brugeren ruller feltet ud af syne under redigeringen: linjen bliver ved vinduets kant, så brugeren aldrig
 * skriver i en åben linje, der ikke kan ses.
 */
const PREVENT_OVERFLOW_MODIFIER = {
  name: 'preventOverflow',
  options: { padding: VIEWPORT_MARGIN_PX, altAxis: true, tether: false },
};

const POPPER_MODIFIERS_BY_ALIGNMENT: Readonly<Record<Alignment, NonNullable<PopperProps['modifiers']>>> = {
  start: [
    COVER_ANCHOR_MODIFIER,
    { name: 'flip', options: { fallbackPlacements: ['top-start'] } },
    PREVENT_OVERFLOW_MODIFIER,
  ],
  end: [
    COVER_ANCHOR_MODIFIER,
    { name: 'flip', options: { fallbackPlacements: ['top-end'] } },
    PREVENT_OVERFLOW_MODIFIER,
  ],
};

export type ExpandedFormulaEditorProps = Readonly<{
  binding: ExpandedFormulaEditorBinding;
  /** Feltets tilgængelige navn – linjen er det samme felt og skal hedde det samme. */
  accessibleName: string;
  /** Feltets afsluttede input har en rød fejl (§1.8). Vises uændret under redigering, som i feltet. */
  error: boolean;
  inputMode?: React.HTMLAttributes<HTMLTextAreaElement>['inputMode'];
}>;

export const ExpandedFormulaEditor = ({
  binding,
  accessibleName,
  error,
  inputMode = 'decimal',
}: ExpandedFormulaEditorProps): React.ReactElement | null => {
  const { getAnchorElement, elementRef } = binding;
  // Kun `update()` bruges; Poppers instans gemmes gennem en callback-ref, så typen ikke skal hentes fra
  // Popper-biblioteket, som kun er en indirekte afhængighed gennem MUI.
  const popperRef = React.useRef<Readonly<{ update: () => unknown }> | null>(null);
  const assignPopperInstance = React.useCallback((instance: Readonly<{ update: () => unknown }> | null) => {
    popperRef.current = instance;
  }, []);
  const [geometry, setGeometry] = React.useState<Geometry | null>(() => measureGeometry(getAnchorElement()));
  // Retningen afgøres én gang ved åbningen; skiftede den under redigeringen, ville linjen springe sidelæns.
  const [alignment] = React.useState<Alignment>(() => {
    const anchor = getAnchorElement();
    return anchor === null ? 'end' : resolveAlignment(anchor);
  });

  // Mål igen, når vinduet ændrer størrelse: et smallere vindue skal give en smallere linje, ikke en, der
  // står ud over kanten. Rullning flytter kun feltet; den følger Popper selv.
  React.useEffect(() => {
    const remeasure = () => setGeometry(measureGeometry(getAnchorElement()));
    window.addEventListener('resize', remeasure);
    return () => window.removeEventListener('resize', remeasure);
  }, [getAnchorElement]);

  // Den aktuelle binding til handlere, der lever længere end én render (dokumentlyttere, afmontering).
  const bindingRef = React.useRef(binding);
  bindingRef.current = binding;

  // Højden vokser, men skrumper ikke, mens linjen er åben: åbningen giver den højde, formlen kræver; skriver
  // brugeren en ny linje til, vokser den; sletter brugeren, bliver højden stående, så linjen ikke hopper op og
  // ned under redigeringen. Næste åbning er en ny montering og tilpasser sig igen efter indholdet.
  //
  // Højden låses FØR hver ændring linjen selv sender (`holdHeight`), mens tekstfeltet endnu har sin hidtidige
  // højde. En måling EFTER ændringen kommer for sent: autosize har da allerede gjort feltet lavere, og første
  // rettelse i en lang formel (markér alt, tast ét ciffer) ville få linjen til at skrumpe.
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const holdHeight = () => {
    const node = textareaRef.current;
    if (node === null) return;
    const height = node.offsetHeight;
    if (height > (Number.parseFloat(node.style.minHeight) || 0)) node.style.minHeight = `${height}px`;
  };
  React.useLayoutEffect(() => {
    // Popper måler kun ved scroll/resize; vokser linjen, mens den er åbnet opad, skal den flyttes.
    void popperRef.current?.update();
  }, [binding.draft, geometry]);

  // ── Ombrydning ved regnetegn (`formulaLineBreaks.ts`) ──
  // Tekstfeltet viser kladden med usynlige brudpunkter efter regnetegnene, så en lang formel brydes mellem
  // to led og aldrig midt i et tal. Kladden selv indeholder dem aldrig; nedenfor holdes de to adskilt. Linjen
  // ejer derfor selv ALT, hvor browserens egen tekstbehandling ville se brudpunkterne: afviste tegn, markering,
  // kopiér/klip/træk og fortryd.
  const displayValue = withFormulaBreaks(binding.draft);

  // Markeringen fra seneste indtastning i KLADDENS positioner. React skriver tekstfeltet om, når
  // brudpunkterne flytter sig (fx når et nyt led skrives efter et regnetegn), og browseren sætter så
  // markøren til sidst; den sættes tilbage her, før der males.
  const pendingSelectionRef = React.useRef<Readonly<{ start: number; end: number }> | null>(null);

  // ── Fortryd/gentag i linjen ──
  // Browserens tekstfortrydelse kan ikke følge linjen: React skriver tekstfeltet om, hver gang brudpunkterne
  // flytter sig, og sådanne programmatiske skrivninger bryder browserens historik (et klip lod sig fx ikke
  // fortryde). Linjen fører derfor sin egen tekstfortrydelse over kladdens tilstande i DENNE redigering. Den
  // erstatter browserens for linjen og rører aldrig programmets fortrydelse (§1.4).
  const historyRef = React.useRef<{ past: string[]; future: string[] }>({ past: [], future: [] });
  const recordedDraftRef = React.useRef(binding.draft);
  /** Slutpositionen for en igangværende række tastede cifre, som fortrydes samlet; ellers `null`. */
  const typingRunEndRef = React.useRef<number | null>(null);
  const applyingHistoryRef = React.useRef(false);
  React.useLayoutEffect(() => {
    const previous = recordedDraftRef.current;
    const next = binding.draft;
    if (previous === next) return;
    recordedDraftRef.current = next;
    if (applyingHistoryRef.current) {
      applyingHistoryRef.current = false;
      typingRunEndRef.current = null;
      return;
    }
    const change = diffDrafts(previous, next);
    const typedOperandChar = change.previousEnd === change.prefix
      && change.nextEnd === change.prefix + 1
      && OPERAND_TYPING_CHAR.test(next[change.prefix] ?? '');
    const history = historyRef.current;
    if (!(typedOperandChar && typingRunEndRef.current === change.prefix)) history.past.push(previous);
    history.future = [];
    typingRunEndRef.current = typedOperandChar ? change.prefix + 1 : null;
  }, [binding.draft]);

  const stepHistory = (direction: 'undo' | 'redo') => {
    const history = historyRef.current;
    const from = direction === 'undo' ? history.past : history.future;
    const to = direction === 'undo' ? history.future : history.past;
    const target = from.pop();
    if (target === undefined) return;
    const current = bindingRef.current.draft;
    to.push(current);
    // Markøren sættes efter det, der kom tilbage (eller hvor det fortrudte stod) – som browserens egen fortryd.
    const caret = diffDrafts(current, target).nextEnd;
    holdHeight();
    applyingHistoryRef.current = true;
    pendingSelectionRef.current = { start: caret, end: caret };
    bindingRef.current.restoreDraft(target);
  };

  React.useLayoutEffect(() => {
    const node = textareaRef.current;
    const pending = pendingSelectionRef.current;
    pendingSelectionRef.current = null;
    if (node === null || pending === null) return;
    node.setSelectionRange(
      draftToDisplayOffset(binding.draft, pending.start),
      draftToDisplayOffset(binding.draft, pending.end)
    );
  }, [displayValue, binding.draft]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const node = e.target as HTMLTextAreaElement;
    const raw = node.value;
    const nextDraft = stripFormulaBreaks(raw);
    const selection = {
      start: displayToDraftOffset(raw, node.selectionStart),
      end: displayToDraftOffset(raw, node.selectionEnd),
    };
    if (nextDraft === binding.draft) {
      // Kun et brudpunkt forsvandt (fx slettet med en tast, der ikke gik gennem `handleKeyDown`). Kladden
      // er uændret, så React renderer ikke; den viste tekst genskabes her.
      node.value = displayValue;
      node.setSelectionRange(
        draftToDisplayOffset(nextDraft, selection.start),
        draftToDisplayOffset(nextDraft, selection.end)
      );
      return;
    }
    holdHeight();
    pendingSelectionRef.current = selection;
    binding.onDraftChange(nextDraft);
    // Afviste surfacen tegnet eller normaliserede det, har den selv skrevet tekstfeltet og markøren tilbage.
    if (node.value !== raw) pendingSelectionRef.current = null;
  };

  // Den seneste tast, så et skridt hen over et usynligt brudpunkt kan fuldføres i tastens retning.
  const lastKeyRef = React.useRef<string | null>(null);
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    lastKeyRef.current = e.key;
    const node = e.currentTarget;

    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || key === 'y')) {
      // Linjens egen tekstfortrydelse (se `stepHistory`). Programmets globale fortryd er et no-op, mens en
      // editor er åben, og ser derfor bort fra tasten.
      e.preventDefault();
      stepHistory(key === 'y' || e.shiftKey ? 'redo' : 'undo');
      return;
    }

    // Tegnværnet prøves FØR browseren ændrer teksten – samme forhåndsprøve som feltets keydown-filter, men i
    // kladdens positioner. Ellers ville browseren først erstatte en markering med det afviste tegn, og efter
    // afvisningen stod kun en markør tilbage: næste ciffer blev så sat ind ved markøren i stedet for at
    // erstatte markeringen, og formlen fik et andet beløb end tiltænkt.
    const nextDraft = nextDraftFromKeyInsertion(e, createFormulaLineTarget(node));
    if (nextDraft !== null && !binding.admitsDraft(nextDraft)) {
      e.preventDefault();
      return;
    }

    const caret = node.selectionStart;
    if (caret === node.selectionEnd) {
      // Backspace lige efter et regnetegn skal slette regnetegnet, ikke det usynlige brudpunkt bag det.
      if (e.key === 'Backspace' && node.value[caret - 1] === FORMULA_BREAK) node.setSelectionRange(caret - 1, caret - 1);
      if (e.key === 'Delete' && node.value[caret] === FORMULA_BREAK) node.setSelectionRange(caret + 1, caret + 1);
    }
    binding.onKeyDown(e);
  };

  // Hverken markøren eller en markerings ender må blive stående mellem et regnetegn og dets brudpunkt: dér er
  // den usynligt «det samme sted» som efter brudpunktet, så næste piletast tilsyneladende intet gør, og
  // Shift+pil ville markere brudpunktet alene. Den ende, der står dér, flyttes videre i tastens retning –
  // venstre pil til før regnetegnet (som så kommer med i markeringen), alt andet (højre pil, klik) til efter
  // brudpunktet.
  React.useEffect(() => {
    const onSelectionChange = () => {
      const node = textareaRef.current;
      if (node === null || document.activeElement !== node) return;
      const { selectionStart: start, selectionEnd: end, selectionDirection: direction, value } = node;
      const leftward = lastKeyRef.current === 'ArrowLeft';
      const settle = (offset: number) => (value[offset] !== FORMULA_BREAK ? offset : leftward ? offset - 1 : offset + 1);
      const nextStart = settle(start);
      const nextEnd = settle(end);
      if (nextStart === start && nextEnd === end) return;
      node.setSelectionRange(Math.min(nextStart, nextEnd), Math.max(nextStart, nextEnd), direction ?? 'none');
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, []);

  /** Markeringen i kladdens positioner. */
  const readDraftSelection = (node: HTMLTextAreaElement) => ({
    start: displayToDraftOffset(node.value, node.selectionStart),
    end: displayToDraftOffset(node.value, node.selectionEnd),
  });

  // Kopiering, klip og træk giver kladdens tekst, uden brudpunkter. En markering af brudpunkter alene er
  // ingen tekst og kopieres ikke.
  const handleCopy = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const { start, end } = readDraftSelection(e.currentTarget);
    e.preventDefault();
    if (start < end) e.clipboardData.setData('text/plain', binding.draft.slice(start, end));
  };
  // Klip er en ændring af kladden og prøves af tegnværnet, FØR noget lægges i udklipsholderen: et klip, der
  // ville give en kladde, feltet ikke kan rumme (fx `+` ud af `1234+5678` → otte heltalscifre i ét led),
  // afvises tavst og lader både feltet og udklipsholderen urørt.
  const handleCut = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const { start, end } = readDraftSelection(e.currentTarget);
    e.preventDefault();
    if (start >= end) return;
    const nextDraft = binding.draft.slice(0, start) + binding.draft.slice(end);
    if (!binding.admitsDraft(nextDraft)) return;
    e.clipboardData.setData('text/plain', binding.draft.slice(start, end));
    holdHeight();
    pendingSelectionRef.current = { start, end: start };
    binding.onDraftChange(nextDraft);
  };
  const handleDragStart = (e: React.DragEvent<HTMLTextAreaElement>) => {
    const { start, end } = readDraftSelection(e.currentTarget);
    e.dataTransfer.setData('text/plain', binding.draft.slice(start, end));
  };
  const handlePaste = (e: React.ClipboardEvent<HTMLElement>) => {
    holdHeight();
    binding.onPaste(e);
  };

  // Fokus og caret sættes, når tekstfeltet FAKTISK er monteret. Portalens indhold monteres en render efter
  // komponenten selv, så en almindelig effect her ville løbe, før der var noget at fokusere.
  const hasFocusedRef = React.useRef(false);
  const assignTextarea = React.useCallback((node: HTMLTextAreaElement | null) => {
    assignRef(elementRef, node === null ? null : createFormulaLineTarget(node));
    if (node !== null) textareaRef.current = node;
    if (node === null || hasFocusedRef.current) return;
    hasFocusedRef.current = true;
    node.focus({ preventScroll: true });
    const end = node.value.length;
    try {
      node.setSelectionRange(end, end);
    } catch {
      // no-op: elementtyper uden selection-API.
    }
  }, [elementRef]);

  // Lukkes linjen, mens den har fokus, uden at brugeren har flyttet fokus – fx når Gem afslutter
  // redigeringen – ville fokus falde til siden: næste Tab ramte sidens første mål, og Gem kunne ikke give
  // fokus tilbage til et tekstfelt, der ikke længere findes. Fokus føres i stedet tilbage til feltet.
  // Oprydningen løber, før tekstfeltet fjernes fra dokumentet, så det stadig kan ses, om det havde fokus.
  // Fokus følges med egne hændelser, fordi en browser ikke nødvendigvis melder blur, når et fokuseret element
  // fjernes, og fordi React kan have løsnet tekstfeltets ref, før oprydningen løber.
  const hasFocusRef = React.useRef(false);
  React.useLayoutEffect(() => () => {
    if (!hasFocusRef.current) return;
    const active = document.activeElement;
    if (active === null || active === document.body || active === textareaRef.current) {
      bindingRef.current.returnFocusToField();
    }
  }, []);

  const anchorEl = getAnchorElement();
  if (anchorEl === null || geometry === null) return null;

  return (
    <Popper
      open
      anchorEl={anchorEl}
      placement={alignment === 'end' ? 'bottom-end' : 'bottom-start'}
      modifiers={POPPER_MODIFIERS_BY_ALIGNMENT[alignment]}
      popperRef={assignPopperInstance}
      // MUI giver som standard popper-roden `role="tooltip"`; linjen er et redigerbart felt, ikke en tooltip.
      role="presentation"
      // Over sidens indhold og sticky overskrifter, men under dialoger: en bekræftelsesdialog, der åbner
      // under redigeringen, skal dække linjen.
      sx={{ zIndex: (theme) => theme.zIndex.modal - 1 }}
    >
      <Box
        {...{ [EXPANDED_FORMULA_EDITOR_MARKER]: 'true' }}
        // Et klik på linjens kant eller luft må ikke tage fokus fra tekstfeltet: blur'et ville afslutte
        // redigeringen midt i en ufærdig formel.
        onMouseDown={(e: React.MouseEvent) => {
          if (e.target !== textareaRef.current) e.preventDefault();
        }}
        sx={{
          // Linjen er portaleret uden for arbejdsfladens zoom-rod og skal følge dens skala, ligesom
          // tooltips og menuer. Zoom sættes på BOKSEN og ikke på popper-roden, som bærer Poppers
          // positionerings-transform; Popper måler boksens zoomede størrelse, så ankeret forbliver rigtigt.
          zoom: `var(${CONTENT_SCALE_CSS_VARIABLE}, 1)`,
          boxSizing: 'border-box',
          width: `calc(${FIXED_WIDTH_CH}ch + ${2 * HORIZONTAL_PADDING_PX + 2}px)`,
          minWidth: `${geometry.minWidthPx}px`,
          maxWidth: `${geometry.maxWidthPx}px`,
          minHeight: `${geometry.minHeightPx}px`,
          display: 'flex',
          alignItems: 'center',
          backgroundColor: 'var(--color-input-bg)',
          border: '1px solid',
          borderColor: error ? 'var(--color-input-border-error)' : 'var(--color-input-border-focus)',
          borderRadius: '10px',
          boxShadow: 4,
          px: `${HORIZONTAL_PADDING_PX}px`,
          py: '4px',
        }}
      >
        <InputBase
          multiline
          maxRows={MAX_VISIBLE_ROWS}
          fullWidth
          value={displayValue}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onMouseDown={() => { lastKeyRef.current = null; }}
          onPaste={handlePaste}
          onFocus={() => { hasFocusRef.current = true; }}
          onBlur={(e: React.FocusEvent<HTMLTextAreaElement | HTMLInputElement>) => {
            hasFocusRef.current = false;
            binding.onBlur(e as React.FocusEvent<HTMLTextAreaElement>);
          }}
          inputRef={assignTextarea}
          // Intet `maxLength`: det ville tælle de usynlige brudpunkter med. Længdeværnet ligger i draft-kanalen.
          inputProps={{
            'aria-label': accessibleName,
            'aria-invalid': error,
            ...(binding.describedBy === undefined ? {} : { 'aria-describedby': binding.describedBy }),
            inputMode,
            spellCheck: false,
            autoComplete: 'off',
            onCopy: handleCopy,
            onCut: handleCut,
            onDragStart: handleDragStart,
          }}
          sx={{
            p: 0,
            '& textarea': {
              fontVariantNumeric: 'tabular-nums',
              // Formlen brydes ved brudpunkterne efter regnetegnene. Kun et enkelt led, der i sig selv er
              // bredere end linjen, brydes inde i tallet – ellers ville det løbe ud over kanten.
              overflowWrap: 'anywhere',
            },
          }}
        />
      </Box>
    </Popper>
  );
};
