import { buildStandardLoenAutofillModel } from '../../../components/tables/autofill/standardLoenAutofillModel';
import { createEoStandardLoenFieldSet } from '../../../domain/erstatningsopgoerelse/eoStandardLoenFieldSet';
import { createEmptyStandardLoenRow } from '../../../domain/aarsloen/standardLoenRowInitialValues';
import { resolveAutofillSuggestion } from '../../../inputCore/autofill/autofillSuggestEngine';
import type { StandardLoenTableRow } from '../../../schemas/formSchemas';

// Måned og år er ÉN serie, men to celler, og brugeren ser dem side om side. Modsagde de hinanden, ville
// rækken være forkert uanset hvilken af de to ghosts brugeren accepterede – og det er en fejl, en test af
// hver kolonne for sig ikke kan fange. Hver tabeltilstand har derfor et fælles facit for de to celler.

const fieldSet = createEoStandardLoenFieldSet('af-1');
const row = (id: string, r: Partial<StandardLoenTableRow>) => ({ ...createEmptyStandardLoenRow(id), ...r });

const build = (pairs: readonly (readonly [string, string])[]) => buildStandardLoenAutofillModel({
  rowIds: [...pairs.map((_, i) => `r${String(i)}`), 'ny'],
  committedById: new Map(pairs.map(([mo, yr], i) => [`r${String(i)}`, row(`r${String(i)}`, {
    col0_maaned: mo, col1_maaned: yr,
  })])),
  fieldSet,
  loenperiode: 'maaned',
  beloebMode: false,
});

const ghost = (m: ReturnType<typeof build>, colIndex: number): string | null =>
  resolveAutofillSuggestion(m, 'ny', colIndex)?.displayText ?? null;

describe('måneds- og årsforslaget følger samme kalender', () => {
  it.each([
    [[['1', '2026'], ['2', '2026']], ['3', '2026']],
    [[['11', '2025'], ['12', '2025']], ['1', '2026']],
    [[['12', '2025'], ['1', '2026']], ['2', '2026']],
    [[['2', '2026'], ['1', '2026']], ['12', '2025']],
    [[['3', '2026'], ['2', '2026'], ['1', '2026']], ['12', '2025']],
    [[['1', '2026'], ['2', ''], ['3', '2026']], ['4', '2026']],
    [[['1', ''], ['2', ''], ['3', '2026']], ['4', '2026']],
    // Månedsserien fortsætter, men en tom årscelle spærrer for et forslag direkte nedenunder.
    [[['12', '2025'], ['1', ''], ['2', '']], ['3', null]],
    [[['11', '2025'], ['12', '2025'], ['1', '']], ['2', null]],
    [[['5', '2026'], ['6', '2026'], ['7', ''], ['8', '']], ['9', null]],
    [[['12', '2025'], ['11', '2025'], ['10', '']], ['9', null]],
    // En enkelt prøve, en gentagelse eller spring over måneder giver ingen månedsserie.
    [[['12', '2026']], [null, null]],
    [[['1', '2026']], [null, null]],
    [[['1', '2026'], ['1', '2026']], [null, null]],
    [[['1', '2026'], ['4', '2026'], ['7', '2026'], ['10', '2026']], [null, null]],
    [[['10', '2026'], ['1', '2027']], [null, null]],
    [[['6', '2026'], ['12', '2026']], [null, null]],
    [[['1', '2026'], ['2', '2030']], [null, null]],
  ] as const)('giver for rækkerne %j forslaget %j', (pairs, expected) => {
    const built = build(pairs);
    expect([ghost(built, 0), ghost(built, 1)]).toEqual(expected);
  });
});

describe('et spring i måned/år-serien giver intet månedsforslag', () => {
  it('12/2010 og 1/2018 foreslår hverken måned eller år', () => {
    const built = build([['12', '2010'], ['1', '2018']]);
    expect(ghost(built, 0)).toBeNull();
    expect(ghost(built, 1)).toBeNull();
  });

  it('uden et eneste årstal fortsætter måneden stadig alene', () => {
    expect(ghost(build([['12', ''], ['1', '']]), 0)).toBe('2');
  });

  it('en sammenhængende serie over årsskiftet foreslår fortsat både måned og år', () => {
    const built = build([['12', '2017'], ['1', '2018']]);
    expect(ghost(built, 0)).toBe('2');
    expect(ghost(built, 1)).toBe('2018');
  });
});
