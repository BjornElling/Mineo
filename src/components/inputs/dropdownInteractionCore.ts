import type React from 'react';

/**
 * Interaktions-primitiver for dropdownens tastatur-adfærd: typeahead-matchningsalgoritmen
 * (første-bogstav, dansk locale, cirkulær wrap), søgningen på overenskomstens nummer og de to tastatur-prædikater.
 *
 * `StyledDropdown` er den ene dropdown-implementering – både formularvarianten (`ChoiceField`) og
 * cellevarianten (`GridChoiceCell`) renderer den. Primitiverne er rene/stateless funktioner, så typeahead-reglen kan
 * testes uden at mounte kontrollen. Popup-KLASSIFIKATIONEN (er dette en popup, er den åben?) ligger i
 * `popupWidgetSemantics`, som Container og grid-navigationen deler.
 */

/**
 * Finder næste option-indeks hvis første bogstav matcher `key` (dansk locale), med cirkulær wrap fra
 * `currentIndex`. `labels` er en parallel-array hvor ikke-matchbare pladser (dividers, disabled,
 * tomme) gives som tom streng – de springes over. Returnerer -1 hvis intet matcher.
 *
 * Algoritmen er `StyledDropdown`s ene typeahead-regel, udtrykt som en ren funktion.
 */
export const findTypeaheadMatchIndex = (
  labels: readonly string[],
  key: string,
  currentIndex: number
): number => {
  const normalizedKey = normalizeDropdownLabel(key);
  const matchingIndices: number[] = [];

  labels.forEach((label, index) => {
    const normalizedLabel = normalizeDropdownLabel(label);
    if (normalizedLabel.length === 0) return;
    const firstChar = normalizedLabel.charAt(0);
    if (firstChar === normalizedKey) {
      matchingIndices.push(index);
    }
  });

  if (matchingIndices.length === 0) return -1;

  const currentPos = matchingIndices.indexOf(currentIndex);
  if (currentPos === -1) return matchingIndices[0];

  const nextPos = (currentPos + 1) % matchingIndices.length;
  return matchingIndices[nextPos];
};

/** Så længe hører tastede cifre til samme nummer. */
const NUMMER_SEKVENS_MS = 1500;

/** Cifrene, der er tastet i træk. `tidspunkt` er det seneste tastetryks `timeStamp`. */
export type NumberTypeahead = Readonly<{ cifre: string; tidspunkt: number }>;

/** Overenskomstens nummer står mellem navnet og parterne: «SOSU-overenskomsten, 73.01 (FOA / KL)». */
const NUMMER_I_LABEL = /, (\d{2})\.(\d{2}) \(/u;

/**
 * Søgning på overenskomstens nummer: `7` giver alle, der begynder med 7, og `73` eller `73.01` giver én. Uden et nummer i
 * labelen er der intet match, så øvrige dropdowns følger alene {@link findTypeaheadMatchIndex}. `null`, når tasten ikke
 * hører til et nummer på listen.
 */
export const findNumberMatches = (
  labels: readonly string[],
  key: string,
  tidspunkt: number,
  forrige: NumberTypeahead | null
): Readonly<{ indices: readonly number[]; sekvens: NumberTypeahead }> | null => {
  if (!/^[\d.]$/u.test(key)) return null;
  const ciffer = key === '.' ? '' : key;
  const fortsat = forrige !== null && tidspunkt - forrige.tidspunkt <= NUMMER_SEKVENS_MS ? forrige.cifre + ciffer : ciffer;
  for (const cifre of fortsat === ciffer ? [ciffer] : [fortsat, ciffer]) {
    if (cifre === '') continue;
    const indices = labels.flatMap((label, index) => {
      const nummer = NUMMER_I_LABEL.exec(label);
      return nummer !== null && `${nummer[1]}${nummer[2]}`.startsWith(cifre) ? [index] : [];
    });
    if (indices.length > 0) return { indices, sekvens: { cifre, tidspunkt } };
  }
  return null;
};

/**
 * Normaliserer en label til dropdownens eneste tekstmatch-regel.
 *
 * Paste og typeahead må ikke have hver sin fortolkning af danske labels. Ydre mellemrum og linjeskift er
 * ikke en del af den viste valgmulighed, og flere whitespace-tegn mellem ord er samme label i en clipboard-
 * tekst. `da-DK` bevarer den forventede sammenligning for æ, ø og å.
 */
export const normalizeDropdownLabel = (label: string): string =>
  label.trim().replace(/\s+/gu, ' ').toLocaleLowerCase('da-DK');

/**
 * Sandt hvis tastetrykket er et enkelt skrivbart tegn uden modifikator – kandidat til typeahead.
 * (Modifier-kombinationer og ikke-tegn-taster som piletaster/Enter springes over.)
 */
export const isTypeaheadCharKey = (event: React.KeyboardEvent<HTMLElement>): boolean => {
  if (event.altKey || event.ctrlKey || event.metaKey) return false;
  if (event.key.length !== 1) return false;
  return event.key.trim().length === 1;
};

/** Sandt hvis tastetrykket er Delete/Backspace (rydde-tasterne). */
export const isClearKey = (event: React.KeyboardEvent<HTMLElement>): boolean =>
  event.key === 'Backspace' || event.key === 'Delete';
