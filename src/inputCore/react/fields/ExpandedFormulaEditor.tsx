import * as React from 'react';
import { Box, InputBase, Popper, Tooltip, type PopperProps } from '@mui/material';
import { CONTENT_SCALE_CSS_VARIABLE } from '../../../utils/uiScale';
import { EXPANDED_FORMULA_EDITOR_MARKER } from '../../../components/inputs/expandedFormulaEditorMarker';
import { assignRef } from '../../../utils/refUtils';
import type { ExpandedFormulaEditorBinding } from '../expandedFormula/useExpandedFormulaEditing';
import { nextDraftFromKeyDown } from '../../../components/inputs/draftAdmission';
import { readClipboardText } from '../../../utils/clipboardUtils';

// Den udvidede formellinje (`input-field-behavior-contract.md` §2.2a): en større visning af et åbent
// beløbsfelts draft, som lægger sig OVEN PÅ feltet uden at flytte noget på siden.
//
// Linjen portaleres til `document.body`. Det er nødvendigt, fordi tabelcellerne, tabellens afrundede
// ramme og sidens scroll-container alle klipper deres indhold: en linje, der blot blev gjort bredere på
// stedet, ville blive skåret af netop i de smalle celler, hvor den gør gavn. Alt, der afgør kladden, går
// gennem `binding`, som er feltets egen surface – linjen ejer geometri, visning og tegnværnets forhåndsprøve.

/**
 * Linjens faste indholdsbredde i tegnbredder. Bredden følger IKKE formlen: en linje, der voksede og skrumpede
 * med hvert tegn, ville hoppe under markøren. En længere formel ombrydes i stedet over flere linjer – ved
 * linjens kant, også inde i et tal. Et særligt brudpunkt efter regnetegnene ville kræve tegn i tekstfeltet,
 * som ikke er en del af kladden, og dermed at linjen selv overtog markering, kopiering og fortrydelse fra
 * browseren; det har vist sig at koste mere, end pænere linjeskift er værd.
 */
const FIXED_WIDTH_CH = 40;
/** Mindsteafstand til vinduets kant. Samme luft som tooltips og menuer holder. */
const VIEWPORT_MARGIN_PX = 8;
/** Vandret indre luft i linjen; skal stå i `width`-beregningen, fordi bredden er den ydre. */
const HORIZONTAL_PADDING_PX = 10;
/** Over så mange linjer får formlen en lodret scrollbar i stedet for at vokse ud af vinduet. */
const MAX_VISIBLE_ROWS = 8;

/**
 * Indsæt tekst over markeringen som browserens egen redigering, så den kommer med i browserens
 * fortrydelseshistorik. `execCommand` er forældet, men stadig den eneste måde at gøre netop det i et
 * tekstfelt. Returnerer `false`, hvis browseren ikke kunne.
 */
const insertTextAsUserEdit = (node: HTMLTextAreaElement, text: string): boolean => {
  if (typeof document.execCommand !== 'function') return false;
  const before = node.value;
  try {
    return document.execCommand('insertText', false, text) && node.value !== before;
  } catch {
    return false;
  }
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
  /**
   * Feltets hover-tekst (fejlens eller advarslens forklaring). Vises på linjen, hvor brugeren retter, mens
   * feltet under linjen ikke viser sin egen. Tom tekst: ingen tooltip.
   */
  tooltip?: string;
  inputMode?: React.HTMLAttributes<HTMLTextAreaElement>['inputMode'];
}>;

export const ExpandedFormulaEditor = ({
  binding,
  accessibleName,
  error,
  tooltip = '',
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

  // ── Redigering ──
  // Tekstfeltet viser kladden, som den er, og al almindelig redigering er browserens egen. Det er bevidst:
  // så længe teksten kun ændres af browseren, fører browseren selv en hel fortrydelseshistorik – tastede cifre
  // samles, et paste er sit eget trin, og markøren kommer tilbage, hvor ændringen stod – og dens egne
  // fortrydelseskommandoer (tastatur, kontekstmenu) går samme vej. Linjen skriver derfor aldrig selv i
  // tekstfeltet: en ændring, feltet ikke kan rumme, stoppes, FØR browseren udfører den.

  /** Markeringen efter en ændring, som ikke kunne gå gennem browserens egen redigering (se `handlePaste`). */
  const pendingSelectionRef = React.useRef<number | null>(null);
  React.useLayoutEffect(() => {
    const node = textareaRef.current;
    const pending = pendingSelectionRef.current;
    pendingSelectionRef.current = null;
    if (node === null || pending === null) return;
    node.setSelectionRange(pending, pending);
  }, [binding.draft]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const nextDraft = e.target.value;
    holdHeight();
    const inputType = (e.nativeEvent as Partial<InputEvent>).inputType;
    // Browserens fortryd/gentag fører kladden tilbage til en tilstand, den allerede har haft i denne redigering.
    if (inputType === 'historyUndo' || inputType === 'historyRedo') {
      binding.restoreDraft(nextDraft);
      return;
    }
    binding.onDraftChange(nextDraft);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Tegnværnet prøves FØR browseren ændrer teksten – samme forhåndsprøve som feltets keydown-filter. Ellers
    // ville browseren først erstatte eller slette markeringen, og efter afvisningen stod kun en markør
    // tilbage: næste ciffer blev så sat ind ved markøren i stedet for at erstatte markeringen.
    const nextDraft = nextDraftFromKeyDown(e, e.currentTarget);
    if (nextDraft !== null && !binding.admitsDraft(nextDraft)) {
      e.preventDefault();
      return;
    }
    binding.onKeyDown(e);
  };

  // Klip prøves af tegnværnet, FØR noget lægges i udklipsholderen: et klip, der ville give en kladde, feltet
  // ikke kan rumme (fx `+` ud af `1234+5678`), afvises tavst og lader både feltet og udklipsholderen urørt.
  // Et tilladt klip er browserens eget.
  const handleCut = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const { value, selectionStart: start, selectionEnd: end } = e.currentTarget;
    if (start < end && !binding.admitsDraft(value.slice(0, start) + value.slice(end))) e.preventDefault();
  };

  // Paste følger feltets egen paste-vej (§1.2a): normalisering, afkortning og tegnværn. Resultatet indsættes
  // som browserens egen tekstindsættelse, så det bliver ét fortrydelsestrin for sig. Kom intet med, er
  // ændringen afvist, og markeringen står urørt.
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const node = e.currentTarget;
    e.preventDefault();
    e.stopPropagation();
    const { selectionStart: start, selectionEnd: end } = node;
    const plan = binding.planPaste(readClipboardText(e), start, end);
    if (plan.acceptedLength === 0) return;
    // Er resultatet den tekst, der allerede står (fx `10` sat ind over en markering af `10`), ændres intet:
    // markøren sættes efter det indsatte i SAMME handling. En ventende markørplacering ville ellers først blive
    // brugt ved næste reelle ændring og flytte det næste ciffer et andet sted hen.
    if (plan.draft === node.value) {
      node.setSelectionRange(plan.caret, plan.caret);
      return;
    }
    const inserted = plan.draft.slice(start, plan.caret);
    holdHeight();
    if (insertTextAsUserEdit(node, inserted)) return;
    // Uden browserens tekstindsættelse (ældre eller testmiljøer) går resultatet direkte gennem draft-kanalen.
    pendingSelectionRef.current = plan.caret;
    binding.onDraftChange(plan.draft);
  };

  // Tekst, browseren selv indsætter (tastatur, skærmtastatur, IME-afslutning, autokorrektur), prøves, FØR den
  // står i teksten: en afvist indsættelse stoppes, så markeringen står urørt, og et tegn, indtastningsvejen
  // oversætter (typografisk minus → `-`), indsættes oversat som browserens egen redigering. Ellers skulle
  // draft-kanalen skrive den oversatte tekst tilbage, og en programmatisk skrivning bryder browserens
  // fortrydelseshistorik. Lytteren er en DOM-lytter, fordi React ikke giver den rigtige `beforeinput`.
  const beforeInputRef = React.useRef<(e: InputEvent) => void>(() => undefined);
  beforeInputRef.current = (e: InputEvent) => {
    if (e.isComposing) return;
    if (e.inputType !== 'insertText' && e.inputType !== 'insertReplacementText') return;
    const data = e.data ?? e.dataTransfer?.getData('text/plain') ?? null;
    const node = textareaRef.current;
    if (data === null || node === null) return;
    const current = bindingRef.current;
    const normalized = current.normalizeInsertedText(data);
    const next = node.value.slice(0, node.selectionStart) + normalized + node.value.slice(node.selectionEnd);
    if (!current.admitsDraft(next)) {
      e.preventDefault();
      return;
    }
    if (normalized === data) return;
    e.preventDefault();
    holdHeight();
    if (insertTextAsUserEdit(node, normalized)) return;
    pendingSelectionRef.current = node.selectionStart + normalized.length;
    current.onDraftChange(next);
  };
  const beforeInputListener = React.useCallback((e: Event) => beforeInputRef.current(e as InputEvent), []);

  // Fokus og caret sættes, når tekstfeltet FAKTISK er monteret. Portalens indhold monteres en render efter
  // komponenten selv, så en almindelig effect her ville løbe, før der var noget at fokusere.
  const hasFocusedRef = React.useRef(false);
  const assignTextarea = React.useCallback((node: HTMLTextAreaElement | null) => {
    assignRef(elementRef, node);
    textareaRef.current?.removeEventListener('beforeinput', beforeInputListener);
    if (node !== null) {
      textareaRef.current = node;
      node.addEventListener('beforeinput', beforeInputListener);
    }
    if (node === null || hasFocusedRef.current) return;
    hasFocusedRef.current = true;
    node.focus({ preventScroll: true });
    const end = node.value.length;
    try {
      node.setSelectionRange(end, end);
    } catch {
      // no-op: elementtyper uden selection-API.
    }
  }, [beforeInputListener, elementRef]);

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
      {/* Kun ved hover: fokus i linjen er en redigering, ikke et ønske om at se forklaringen. */}
      <Tooltip title={tooltip} arrow placement="top" disableFocusListener describeChild>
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
            value={binding.draft}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onFocus={() => { hasFocusRef.current = true; }}
            onBlur={(e: React.FocusEvent<HTMLTextAreaElement | HTMLInputElement>) => {
              hasFocusRef.current = false;
              binding.onBlur(e as React.FocusEvent<HTMLTextAreaElement>);
            }}
            inputRef={assignTextarea}
            // Intet `maxLength`: længdeværnet er en del af tegnværnet (`admitsDraft`/draft-kanalen).
            inputProps={{
              'aria-label': accessibleName,
              'aria-invalid': error,
              ...(binding.describedBy === undefined ? {} : { 'aria-describedby': binding.describedBy }),
              inputMode,
              spellCheck: false,
              autoComplete: 'off',
              onCut: handleCut,
              onPaste: handlePaste,
            }}
            sx={{
              p: 0,
              '& textarea': {
                fontVariantNumeric: 'tabular-nums',
                // En formel er ét langt «ord» uden mellemrum; uden dette ville den løbe ud over kanten.
                overflowWrap: 'anywhere',
              },
            }}
          />
        </Box>
      </Tooltip>
    </Popper>
  );
};
