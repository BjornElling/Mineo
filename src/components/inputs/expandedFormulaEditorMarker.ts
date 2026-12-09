/**
 * Markør for den udvidede formellinje (`ExpandedFormulaEditor`).
 *
 * Formellinjen er en portaleret forlængelse af et ÅBENT felt: den redigerer feltets egen draft gennem
 * samme editor-motor, men ligger under `document.body`, så den kan lægge sig oven på tabellens og
 * sidens klipning. Fysisk forlader fokus derfor feltet og tabellen, når formellinjen åbner, og når
 * brugeren klikker i den – uden at redigeringen er afsluttet.
 *
 * De flader, der ellers ville tolke den fokus- eller klikovergang som «brugeren gik videre» (feltets
 * blur-settle, tabellens blur-capture og tabellens klik-udenfor-commit), spørger derfor denne ene
 * markør. Samme mønster som `CONFIRMATION_DIALOG_FOCUS_MARKER`: en eksplicit erklæring fra fladen
 * selv frem for en udledning af, hvor i DOM'en den tilfældigvis er monteret.
 */
export const EXPANDED_FORMULA_EDITOR_MARKER = 'data-mineo-expanded-formula-editor';

const EXPANDED_FORMULA_EDITOR_SELECTOR = `[${EXPANDED_FORMULA_EDITOR_MARKER}="true"]`;

/** Ligger målet inde i en åben udvidet formellinje? */
export const isInsideExpandedFormulaEditor = (target: EventTarget | null): boolean => {
  if (typeof Element === 'undefined' || !(target instanceof Element)) return false;
  return target.closest(EXPANDED_FORMULA_EDITOR_SELECTOR) !== null;
};
