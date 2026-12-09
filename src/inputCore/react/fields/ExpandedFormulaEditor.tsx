import * as React from 'react';
import { Box, InputBase, Popper, type PopperProps } from '@mui/material';
import { CONTENT_SCALE_CSS_VARIABLE } from '../../../utils/uiScale';
import { EXPANDED_FORMULA_EDITOR_MARKER } from '../../../components/inputs/expandedFormulaEditorMarker';
import { assignRef } from '../../../utils/refUtils';
import type { ExpandedFormulaEditorBinding } from '../expandedFormula/useExpandedFormulaEditing';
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

const POPPER_MODIFIERS_BY_ALIGNMENT: Readonly<Record<Alignment, NonNullable<PopperProps['modifiers']>>> = {
  start: [
    COVER_ANCHOR_MODIFIER,
    { name: 'flip', options: { fallbackPlacements: ['top-start'] } },
    { name: 'preventOverflow', options: { padding: VIEWPORT_MARGIN_PX, altAxis: true } },
  ],
  end: [
    COVER_ANCHOR_MODIFIER,
    { name: 'flip', options: { fallbackPlacements: ['top-end'] } },
    // Er der ikke plads, flyttes linjen ind i vinduet frem for at blive klippet.
    { name: 'preventOverflow', options: { padding: VIEWPORT_MARGIN_PX, altAxis: true } },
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

  // Højden vokser, men skrumper ikke, mens linjen er åben: åbningen giver den højde, formlen kræver; skriver
  // brugeren en ny linje til, vokser den; sletter brugeren, bliver højden stående, så linjen ikke hopper op og
  // ned under redigeringen. Næste åbning er en ny montering og tilpasser sig igen efter indholdet.
  // Højvandsmærket måles på tekstfeltets egen højde (som autosize har sat i samme enhed) og lægges på som
  // `min-height` direkte på noden – en layout-effekt, så det sker før maling og uden en ekstra render.
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const heightHighWaterRef = React.useRef(0);
  React.useLayoutEffect(() => {
    const node = textareaRef.current;
    if (node !== null) {
      const height = node.offsetHeight;
      if (height > heightHighWaterRef.current) {
        heightHighWaterRef.current = height;
        node.style.minHeight = `${height}px`;
      }
    }
    // Popper måler kun ved scroll/resize; vokser linjen, mens den er åbnet opad, skal den flyttes.
    void popperRef.current?.update();
  }, [binding.draft, geometry]);

  // ── Ombrydning ved regnetegn (`formulaLineBreaks.ts`) ──
  // Tekstfeltet viser kladden med usynlige brudpunkter efter regnetegnene, så en lang formel brydes mellem
  // to led og aldrig midt i et tal. Kladden selv indeholder dem aldrig; nedenfor holdes de to adskilt.
  const displayValue = withFormulaBreaks(binding.draft);

  // Markeringen fra seneste indtastning i KLADDENS positioner. React skriver tekstfeltet om, når
  // brudpunkterne flytter sig (fx når et nyt led skrives efter et regnetegn), og browseren sætter så
  // markøren til sidst; den sættes tilbage her, før der males.
  const pendingSelectionRef = React.useRef<Readonly<{ start: number; end: number }> | null>(null);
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
    const caret = node.selectionStart;
    if (caret === node.selectionEnd) {
      // Backspace lige efter et regnetegn skal slette regnetegnet, ikke det usynlige brudpunkt bag det.
      if (e.key === 'Backspace' && node.value[caret - 1] === FORMULA_BREAK) node.setSelectionRange(caret - 1, caret - 1);
      if (e.key === 'Delete' && node.value[caret] === FORMULA_BREAK) node.setSelectionRange(caret + 1, caret + 1);
    }
    binding.onKeyDown(e);
  };

  // Markøren må aldrig blive stående mellem et regnetegn og dets brudpunkt: dér er den usynligt «det samme
  // sted» som efter brudpunktet, og næste piletast ville tilsyneladende intet gøre. Den flyttes videre i
  // tastens retning – venstre pil til før regnetegnet, alt andet (højre pil, klik) til efter brudpunktet.
  React.useEffect(() => {
    const onSelectionChange = () => {
      const node = textareaRef.current;
      if (node === null || document.activeElement !== node) return;
      const caret = node.selectionStart;
      if (caret !== node.selectionEnd || node.value[caret] !== FORMULA_BREAK) return;
      const target = lastKeyRef.current === 'ArrowLeft' ? caret - 1 : caret + 1;
      node.setSelectionRange(target, target);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, []);

  // Kopiering og klip giver kladdens tekst, uden brudpunkter.
  const writeSelectionToClipboard = (e: React.ClipboardEvent<HTMLTextAreaElement>): boolean => {
    const node = e.currentTarget;
    if (node.selectionStart === node.selectionEnd) return false;
    e.clipboardData.setData('text/plain', stripFormulaBreaks(node.value.slice(node.selectionStart, node.selectionEnd)));
    e.preventDefault();
    return true;
  };
  const handleCut = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const node = e.currentTarget;
    const start = displayToDraftOffset(node.value, node.selectionStart);
    const end = displayToDraftOffset(node.value, node.selectionEnd);
    if (!writeSelectionToClipboard(e)) return;
    pendingSelectionRef.current = { start, end: start };
    binding.onDraftChange(binding.draft.slice(0, start) + binding.draft.slice(end));
  };

  // Fokus og caret sættes, når tekstfeltet FAKTISK er monteret. Portalens indhold monteres en render efter
  // komponenten selv, så en almindelig effect her ville løbe, før der var noget at fokusere.
  const hasFocusedRef = React.useRef(false);
  const assignTextarea = React.useCallback((node: HTMLTextAreaElement | null) => {
    assignRef(elementRef, node === null ? null : createFormulaLineTarget(node));
    textareaRef.current = node;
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

  const anchorEl = getAnchorElement();
  if (anchorEl === null || geometry === null) return null;

  return (
    <Popper
      open
      anchorEl={anchorEl}
      placement={alignment === 'end' ? 'bottom-end' : 'bottom-start'}
      modifiers={POPPER_MODIFIERS_BY_ALIGNMENT[alignment]}
      popperRef={assignPopperInstance}
      // Over sidens indhold og sticky overskrifter, men under dialoger: en bekræftelsesdialog, der åbner
      // under redigeringen, skal dække linjen.
      sx={{ zIndex: (theme) => theme.zIndex.modal - 1 }}
    >
      <Box
        {...{ [EXPANDED_FORMULA_EDITOR_MARKER]: 'true' }}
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
          onPaste={binding.onPaste}
          onBlur={binding.onBlur}
          inputRef={assignTextarea}
          // Intet `maxLength`: det ville tælle de usynlige brudpunkter med. Længdeværnet ligger i draft-kanalen.
          inputProps={{
            'aria-label': accessibleName,
            'aria-invalid': error,
            inputMode,
            spellCheck: false,
            autoComplete: 'off',
            onCopy: (e: React.ClipboardEvent<HTMLTextAreaElement>) => { writeSelectionToClipboard(e); },
            onCut: handleCut,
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
