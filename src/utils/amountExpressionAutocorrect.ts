import { normalizeAmountOperatorCharacters, normalizeMinusCharacters } from './draftNormalization';

/**
 * Retter de skrivefejl i et beløbsudtryk, hvor hensigten er åbenlys, så udtrykket kan beregnes
 * (`input-field-behavior-contract.md` §2.2). Ren tekst-til-tekst: ingen parse, ingen afvisning.
 *
 * Rækkefølgen er bindende – hvert trin forudsætter, at de foregående er udført:
 *
 * 1. Typografiske minustegn bliver ASCII `-`, og `X`/`×`/`÷`/`∗` bliver `x`/`/`/`*`, så de efterfølgende trin
 *    kun skal kende ét tegn pr. operator. Indtastningsvejen oversætter dem allerede
 *    (`normalizeInputCharactersForCodec`); trinnet her gør rettelsen uafhængig af, hvor teksten kommer fra.
 * 2. Et komma, der afslutter et tal, udgår (`4,+3` → `4+3`), som det afsluttende komma i et enkelt tal. Kun
 *    efter et ciffer: et komma uden tal (`,` alene) er ikke et tal med en overflødig separator, og fjernes
 *    det, bliver teksten tom og rydder feltet. Trinnet skal ske før trin 3 og 5: ellers står kommaet mellem to
 *    fortegn (`4,-+3`) eller mellem tal og parentes (`4,(2)`) og skjuler mønstret.
 * 3. En række af plus og minus bliver ét tegn: minus, hvis rækken rummer et minus, ellers plus
 *    (`+-`, `--`, `-+` → `-`; `++` → `+`). Udviklerens afgørelse: et dobbelt minus er et dobbelttryk, ikke
 *    et fortegn på subtrahenden.
 * 4. Et overflødigt plus foran et tal udgår: forrest og efter `(`, `*`, `x` og `/` (`+4` → `4`, `2*+3` → `2*3`).
 * 5. Et underforstået gangetegn indsættes mellem et tal eller `)` og `(`, og mellem `)` og et tal
 *    (`13(4+3)` → `13*(4+3)`, `(1)(2)` → `(1)*(2)`) – undtagen efter en division, se
 *    {@link insertImplicitMultiplication}.
 *
 * Funktionen ved ikke, om resultatet er gyldigt; det afgør {@link resolveAutocorrectedDraft}.
 */
export const autocorrectAmountExpression = (raw: string): string => {
  const charactersNormalized = normalizeAmountOperatorCharacters(normalizeMinusCharacters(raw));
  const withoutDanglingCommas = charactersNormalized.replace(/(?<=\d),(?!\d)/g, '');
  const signsCollapsed = withoutDanglingCommas.replace(
    /[+-](?:\s*[+-])+/g,
    (run) => (run.includes('-') ? '-' : '+')
  );
  const redundantPlusRemoved = signsCollapsed.replace(/(^|[(*x/])(\s*)\+/g, '$1$2');
  return insertImplicitMultiplication(redundantPlusRemoved);
};

const isNumberCharacter = (ch: string | undefined): boolean => ch !== undefined && /[\d,]/.test(ch);

/** Indekset før `index`, der ikke er mellemrum, eller -1. */
const previousNonSpace = (text: string, index: number): number => {
  let i = index;
  while (i >= 0 && /\s/.test(text[i])) i -= 1;
  return i;
};

/** Starten af den faktor (et tal eller en parentesgruppe), der slutter på `end`, eller -1 ved ubalance. */
const factorStart = (text: string, end: number): number => {
  if (text[end] === ')') {
    let depth = 0;
    for (let i = end; i >= 0; i -= 1) {
      if (text[i] === ')') depth += 1;
      if (text[i] === '(') depth -= 1;
      if (depth === 0) return i;
    }
    return -1;
  }
  let i = end;
  while (i > 0 && isNumberCharacter(text[i - 1])) i -= 1;
  return i;
}

/**
 * Om det underforståede produkt, hvis venstre faktor slutter på `end`, står efter en division.
 *
 * `12/3(2+2)` kan læses som `12/3*(2+2)` = 16 og som `12/(3*(2+2))` = 1; begge læsninger er udbredte, så
 * hensigten er ikke åbenlys, og udtrykket skal stå med rød fejl, til brugeren skriver operatoren eller
 * parentesen. Hele kæden af faktorer uden operator imellem (`3(4)(5)`) hører til samme produkt, og et fortegn
 * på første faktor (`12/-3(2)`) ændrer ikke, at produktet står efter divisionen.
 */
const followsDivision = (text: string, end: number): boolean => {
  let factorEnd = end;
  for (;;) {
    const start = factorStart(text, factorEnd);
    if (start < 0) return false;
    let before = previousNonSpace(text, start - 1);
    if (before < 0) return false;
    if (text[before] === ')' || isNumberCharacter(text[before])) {
      factorEnd = before;
      continue;
    }
    if (text[before] === '-') before = previousNonSpace(text, before - 1);
    return before >= 0 && text[before] === '/';
  }
};

/**
 * Trin 5: indsæt `*` mellem et tal eller `)` og `(`, og mellem `)` og et tal – men ikke efter en division
 * ({@link followsDivision}). Gennemløbes bagfra, så en indsættelse ikke flytter de positioner, der endnu skal
 * vurderes, og vurderingen altid læser den uændrede tekst foran.
 */
const insertImplicitMultiplication = (text: string): string => {
  let result = text;
  for (let right = result.length - 1; right > 0; right -= 1) {
    const ch = result[right];
    const left = previousNonSpace(result, right - 1);
    if (left < 0) continue;
    const leftCh = result[left];
    // Et tal, der fortsætter (`12`), er ikke to faktorer: kun overgangen fra tal/`)` til `(` og fra `)` til tal.
    const adjacent = (ch === '(' && (leftCh === ')' || /\d/.test(leftCh)))
      || (isNumberCharacter(ch) && leftCh === ')');
    if (!adjacent || followsDivision(result, left)) continue;
    result = `${result.slice(0, left + 1)}*${result.slice(left + 1)}`;
  }
  return result;
};

/**
 * Den ENE beslutning om, hvilken tekst en ændret draft settles med, når feltet har en skrivefejlsrettelse.
 * Deles af sagsfelterne (`resolveSettleRaw`) og de transiente beløbsfelter, så de ikke kan svare forskelligt.
 *
 * - Det rettede kan beregnes → det rettede.
 * - Hverken det rettede eller brugerens tekst kan beregnes → brugerens egen tekst som fejltekst, ikke en
 *   omskrevet version af den.
 * - Kun brugerens tekst kan beregnes → det rettede som fejltekst. Rettelsen er den gældende læsning: regnede
 *   feltet i stedet på råteksten, ville `100/(3--2)` læse `--` som ét minus (100) og `100/(2--2)` som to
 *   (25 uden fejl, fordi `100/(2-2)` dividerer med 0). Samme tegnfølge skal have samme betydning.
 * - Rettelsen må aldrig gøre en ikke-tom tekst tom: en tom draft er en bevidst rydning af feltet.
 */
export const resolveAutocorrectedDraft = (
  draft: string,
  corrected: string,
  isValid: (text: string) => boolean
): string => {
  if (corrected === draft) return draft;
  if (corrected.trim() === '' && draft.trim() !== '') return draft;
  if (isValid(corrected)) return corrected;
  return isValid(draft) ? corrected : draft;
};
