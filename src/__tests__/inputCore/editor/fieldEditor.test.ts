// @vitest-environment jsdom
import { __createSlimInputTestStore } from '../../../inputCore/runtime/slimInputStore';
import {
  createClosedEditor,
  openEditor,
  changeDraft,
  settleEditor,
  cancelEditor,
  isEditorOpen,
  deriveSettledFieldView,
  formatSettledFieldText,
  activeFieldIssueFor,
  settleIntentToCommand,
  immediateCommitCommand,
  immediateClearCommand,
  isSettleStale,
  hasDraftChanged,
  type EditorLocation,
} from '../../../inputCore/editor';
import {
  dispatchInput,
  initializeInputRuntime,
  captureStableInputEvaluation,
  type SlimInputStore,
} from '../../../inputCore/runtime';
import {
  insertRow,
  settleField,
  clearCase,
  serializeFieldAddress,
  type FieldRef,
  type InputCatalog,
} from '../../../inputCore';
import { getCurrentInputEnvelopeStorageKey } from '../../../config/storageManifest';
import {
  createTestCatalog,
  aargangField,
  beregningsdatoField,
  belobField,
  enhedField,
  makeRow,
  rentekravRowsRef,
  testRowOrigin, testLocation } from '../testCatalog';

const key = getCurrentInputEnvelopeStorageKey();
void key;
const LOC: EditorLocation = testLocation('form:test');

// Statiske felter bindes én gang til en konkret FieldRef; editoren opererer altid på refs, aldrig descriptors.
const aargangRef = aargangField.bind();
const beregningsdatoRef = beregningsdatoField.bind();

let store: SlimInputStore;
let catalog: InputCatalog;

beforeEach(() => {
  window.sessionStorage.clear();
  store = __createSlimInputTestStore();
  catalog = createTestCatalog();
  initializeInputRuntime(store, catalog);
});

/** Læser feltets aktuelle view fra den afsluttede revision (som editoren og adapteren ville). */
const viewOf = <T>(field: FieldRef<T>) => deriveSettledFieldView(store.getState().input, field);

/** Committer et settle-intent gennem den ene write-grænse, præcis som runtime-bindingen ville. */
const dispatchSettle = <T>(state: ReturnType<typeof settleEditor<T>>): void => {
  const translated = settleIntentToCommand(state.intent);
  if (translated === null) return;
  dispatchInput(store, catalog, translated.command, { origin: translated.origin });
};

const evaluate = () => captureStableInputEvaluation(store, catalog);

describe('felt-editor-state-machine (§2.5, §1.2, §1.3)', () => {
  it('åben draft ændrer intet afsluttet input eller revision (§1.2)', () => {
    // Afsæt en gyldig værdi.
    dispatchInput(store, catalog, settleIntentToCommand(
      settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().replacementGeneration), '2010')).intent
    )!.command, {});
    const revisionEfterCommit = store.getState().revision;

    // Åbn igen og tast – intet må ændre sig i runtime.
    let editor = openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision);
    editor = changeDraft(editor, '9999');
    editor = changeDraft(editor, 'abc');

    expect(store.getState().revision).toBe(revisionEfterCommit);
    expect(aargangRef.descriptor.readCanonical(store.getState().input.sections, aargangRef.address)).toBe(2010);
    expect(isEditorOpen(editor)).toBe(true);
    expect(editor.open?.draft).toBe('abc');
  });

  it('åbner draften fra en canonical værdi via formatForEdit, og fra rejected råtekst ordret (§2.5)', () => {
    // Gyldigt settle → canonical; genåbning viser formatForEdit.
    let editor = openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision);
    editor = changeDraft(editor, '2010');
    dispatchSettle(settleEditor(editor));
    editor = openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision);
    expect(editor.open?.draft).toBe('2010');

    // Ugyldigt settle → rejected; genåbning viser den rå tekst ordret. '12x34' er ikke-parsebart format (ikke
    // blot et tal uden for interval, som nu ville committe canonical).
    editor = changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision), '12x34');
    dispatchSettle(settleEditor(editor));
    editor = openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision);
    expect(editor.open?.draft).toBe('12x34');
  });

  it('tast-initieret åbning seeder med tasten; genåbning på lukket felt beholder ikke tidligere draft', () => {
    const editor = openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision, '5');
    expect(editor.open?.draft).toBe('5');
  });

  it('gyldigt settle skriver canonical og fjerner rejected; ugyldigt settle er XOR (§1.5)', () => {
    // ugyldigt settle – '9x9' er ikke-parsebart format (interiør bogstav), ikke blot out-of-bounds.
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision), '9x9')));
    let view = viewOf(aargangRef);
    expect(view.kind).toBe('rejected');
    expect(aargangRef.descriptor.readCanonical(store.getState().input.sections, aargangRef.address)).toBeUndefined();

    // derefter gyldigt settle: rejected forsvinder, canonical skrives
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision), '2010')));
    view = viewOf(aargangRef);
    expect(view).toEqual({ kind: 'canonical', value: 2010 });
    expect(store.getState().input.rejectedInputs[serializeFieldAddress(aargangRef.address)]).toBeUndefined();
  });

  it('tomt settle rydder feltet uden at efterlade rejected (§1.5)', () => {
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision), '2010')));
    // ryd via tom draft
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision), '   ')));
    expect(viewOf(aargangRef)).toEqual({ kind: 'canonical', value: undefined });
    expect(store.getState().input.rejectedInputs[serializeFieldAddress(aargangRef.address)]).toBeUndefined();
  });

  it('no-op settle (uændret draft) skriver ikke en ny revision (§2.6)', () => {
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision), '2010')));
    const revisionEfter = store.getState().revision;
    // åbn, rør ikke draften, settle igen
    dispatchSettle(settleEditor(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision)));
    expect(store.getState().revision).toBe(revisionEfter);
  });

  // Escape skal dække alle TRE udgangspunkter. Kun det gyldige var
  // dækket. De to andre er ikke symmetrisk pynt – de rammer hver sin invariant, som en Escape-fejl kan bryde
  // usynligt: fra TOMT må Escape ikke fabrikere et felt (§1.7 "tomhed giver aldrig rød feltfejl"), og fra
  // FEJLENDE må den ikke tavst rydde den afviste råtekst, brugeren skal vende tilbage til (§1.3 sidste led).

  it('Escape fra et TOMT udgangspunkt efterlader feltet tomt uden revision eller fejl (§1.3/§1.7)', () => {
    const revisionFoer = store.getState().revision;
    expect(formatSettledFieldText(aargangRef, viewOf(aargangRef))).toBe('');

    let editor = openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision);
    editor = changeDraft(editor, '2010'); // ville ellers committe en værdi
    editor = cancelEditor(editor); // Escape
    expect(isEditorOpen(editor)).toBe(false);

    // Et efterfølgende blur må ikke settle den annullerede draft.
    const settled = settleEditor(editor);
    expect(settled.intent.kind).toBe('none');
    dispatchSettle(settled);

    // Ingen revision, ingen canonical værdi, ingen rejected råtekst – og ingen rød fejl på et tomt felt.
    expect(store.getState().revision).toBe(revisionFoer);
    expect(aargangRef.descriptor.readCanonical(store.getState().input.sections, aargangRef.address)).toBeUndefined();
    expect(store.getState().input.rejectedInputs[serializeFieldAddress(aargangRef.address)]).toBeUndefined();
    expect(evaluate().reader.read(aargangRef).status).not.toBe('error');
  });

  it('Escape fra et FEJLENDE afsluttet udgangspunkt bevarer den afviste råtekst uændret (§1.3)', () => {
    // Udgangspunkt: et afsluttet, FEJLENDE input (uparselig råtekst → rejected, canonical fjernet).
    dispatchSettle(settleEditor(changeDraft(
      openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision),
      'ikke-et-årstal'
    )));
    const revisionEfter = store.getState().revision;
    const rejectedFoer = store.getState().input.rejectedInputs[serializeFieldAddress(aargangRef.address)];
    expect(rejectedFoer?.raw).toBe('ikke-et-årstal');
    expect(evaluate().reader.read(aargangRef).status).toBe('error');

    // Editoren åbnes på den fejlende tekst (§1.3: rå tekst genåbnes ORDRET), ændres og annulleres.
    let editor = openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision);
    expect(editor.open?.draft).toBe('ikke-et-årstal');
    editor = changeDraft(editor, '2010'); // en RETTELSE, der ville have fjernet fejlen
    editor = cancelEditor(editor); // Escape → rettelsen kasseres
    expect(isEditorOpen(editor)).toBe(false);

    const settled = settleEditor(editor);
    expect(settled.intent.kind).toBe('none');
    dispatchSettle(settled);

    // Den fejlende tilstand står uændret – Escape rettede ikke, men ryddede heller ikke.
    expect(store.getState().revision).toBe(revisionEfter);
    expect(store.getState().input.rejectedInputs[serializeFieldAddress(aargangRef.address)]).toEqual(rejectedFoer);
    expect(evaluate().reader.read(aargangRef).status).toBe('error');
    // Og feltet genåbner fortsat på den samme rå tekst, brugeren forlod.
    expect(formatSettledFieldText(aargangRef, viewOf(aargangRef))).toBe('ikke-et-årstal');
  });

  it('Escape lukker uden command, og et efterfølgende blur settler ikke (§1.3)', () => {
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision), '2010')));
    const revisionEfter = store.getState().revision;

    let editor = openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision);
    editor = changeDraft(editor, '3000'); // ville ellers committe
    editor = cancelEditor(editor); // Escape
    expect(isEditorOpen(editor)).toBe(false);

    // efterfølgende blur → settle på lukket editor = no-op intent
    const settled = settleEditor(editor);
    expect(settled.intent.kind).toBe('none');
    dispatchSettle(settled);

    expect(store.getState().revision).toBe(revisionEfter);
    expect(aargangRef.descriptor.readCanonical(store.getState().input.sections, aargangRef.address)).toBe(2010);
  });

  it('eksisterende rød fejl bliver stående uændret under redigering; ny fejl vises først efter settle (§1.2)', () => {
    // afsæt en rejected format-fejl (ren ikke-parsebar tekst)
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().replacementGeneration), 'abc')));
    const issueFoer = activeFieldIssueFor(evaluate().issues, aargangRef);
    expect(issueFoer?.reason).toBe('format');

    // åbn og tast en gyldig værdi – issue må IKKE forsvinde, før settle
    openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision);
    const issueUnderRedigering = activeFieldIssueFor(evaluate().issues, aargangRef);
    expect(issueUnderRedigering?.reason).toBe('format');

    // efter settle af en gyldig værdi forsvinder issuet
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision), '2010')));
    expect(activeFieldIssueFor(evaluate().issues, aargangRef)).toBeUndefined();
  });
});

describe('felt-editor-engine – visning, issues og immediate commit', () => {
  it('formatSettledFieldText viser rejected råtekst ordret og canonical via codec.format', () => {
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision), '2010')));
    expect(formatSettledFieldText(aargangRef, viewOf(aargangRef))).toBe('2010');

    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision), '7z7')));
    expect(formatSettledFieldText(aargangRef, viewOf(aargangRef))).toBe('7z7');
  });

  it('canonical bounds-fejl skjuler værdien for readeren men bevarer den canonical (§1.6)', () => {
    // beregningsdato < 2000 er en canonical bounds-fejl (værdien forbliver, issue afledes)
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(beregningsdatoRef, LOC), viewOf(beregningsdatoRef), store.getState().revision), '01-01-1999')));
    const issue = activeFieldIssueFor(evaluate().issues, beregningsdatoRef);
    expect(issue?.reason).toBe('bounds');
    // værdien er stadig canonical i input (ikke rejected)
    expect(store.getState().input.rejectedInputs[serializeFieldAddress(beregningsdatoRef.address)]).toBeUndefined();
    expect(beregningsdatoRef.descriptor.readCanonical(store.getState().input.sections, beregningsdatoRef.address)).toBe('1999-01-01');
    // men den offentlige reader skjuler den bag issuet
    expect(evaluate().reader.read(beregningsdatoRef).status).toBe('error');
  });

  it('immediate commit for choice committer straks (§1.3)', () => {
    // opret en række så enhed-feltet findes
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { origin: testRowOrigin() });
    const enhed = enhedField.bind('r1');
    const { command, origin } = immediateCommitCommand(enhed, 'uger', LOC);
    dispatchInput(store, catalog, command, { origin });
    expect(enhed.descriptor.readCanonical(store.getState().input.sections, enhed.address)).toBe('uger');
    expect(origin.editorLocationId).toBe('form:test');
    // Invariant: et FELT-commit bærer ALTID sin feltadresse. `HistoryOrigin.field` er valgfri udelukkende for
    // strukturelle rækkehandlinger (insert/delete/reorder), som ikke har ét felt – aldrig for et feltcommit.
    expect(origin.kind).toBe('field');
    if (origin.kind !== 'field') throw new Error('feltcommit skal give en field-origin');
    expect(origin.field).toEqual(enhed.address);
  });

  it('immediate clear på et lukket felt rydder til tomværdien (§1.3)', () => {
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision), '2010')));
    const translated = immediateClearCommand(aargangRef, viewOf(aargangRef), LOC);
    expect(translated).not.toBeNull();
    dispatchInput(store, catalog, translated!.command, { origin: translated!.origin });
    expect(aargangRef.descriptor.readCanonical(store.getState().input.sections, aargangRef.address)).toBeUndefined();
  });

  it('immediate clear på et allerede tomt felt er guardet no-op (ingen command, ingen revision) (§2.6)', () => {
    const revisionFoer = store.getState().revision;
    // Feltet er aldrig rørt (canonical tomt, ingen rejected) → engine udsteder INGEN command.
    const translated = immediateClearCommand(aargangRef, viewOf(aargangRef), LOC);
    expect(translated).toBeNull();
    expect(store.getState().revision).toBe(revisionFoer);
  });

  it('immediate clear på et rejected felt rydder den rå tekst (§1.3)', () => {
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().revision), 'abc')));
    const translated = immediateClearCommand(aargangRef, viewOf(aargangRef), LOC);
    expect(translated).not.toBeNull();
    dispatchInput(store, catalog, translated!.command, { origin: translated!.origin });
    expect(store.getState().input.rejectedInputs[serializeFieldAddress(aargangRef.address)]).toBeUndefined();
    expect(viewOf(aargangRef)).toEqual({ kind: 'canonical', value: undefined });
  });

  it('en tom-draft settle-intent oversættes til clearField, ikke en rå tom settle', () => {
    const translated = settleIntentToCommand({ kind: 'settle', field: aargangRef, raw: '   ', location: LOC });
    expect(translated?.command.kind).toBe('clearField');
  });

  it('replacement-generationen fastholdes ved åbning', () => {
    const editor = openEditor(
      createClosedEditor(aargangRef, LOC),
      viewOf(aargangRef),
      store.getState().replacementGeneration
    );
    expect(editor.open?.openedAtReplacementGeneration).toBe(store.getState().replacementGeneration);
  });

  it('isSettleStale opdager en autoritativ replacement, mens editoren er åben (§2.5)', () => {
    const editor = changeDraft(openEditor(
      createClosedEditor(aargangRef, LOC),
      viewOf(aargangRef),
      store.getState().replacementGeneration
    ), '2010');
    expect(isSettleStale(editor, store.getState().replacementGeneration)).toBe(false);

    // Et almindeligt commit må ikke ligne en replacement.
    dispatchInput(store, catalog, settleField(aargangRef, '2020'), {});
    expect(isSettleStale(editor, store.getState().replacementGeneration)).toBe(false);

    // En autoritativ hel-sags-replacement hæver kun replacement-generationen.
    dispatchInput(store, catalog, clearCase(), {});
    expect(isSettleStale(editor, store.getState().replacementGeneration)).toBe(true);

    // En lukket editor er aldrig stale.
    expect(isSettleStale(cancelEditor(editor), store.getState().replacementGeneration)).toBe(false);
  });
});

describe('felt-editor i dynamisk række – placeholder-first-invalid overlever (§1.11)', () => {
  it('første fejlende settle i en ny række promoverer rækken og bevarer den rå tekst', () => {
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('row-a')), { origin: testRowOrigin() });
    const belob = belobField.bind('row-a');
    dispatchSettle(settleEditor(changeDraft(openEditor(createClosedEditor(belob, testLocation('grid:belob:row-a')), deriveSettledFieldView(store.getState().input, belob), store.getState().replacementGeneration), 'ikke-et-beløb')));

    const view = deriveSettledFieldView(store.getState().input, belob);
    expect(view.kind).toBe('rejected');
    expect(view.kind === 'rejected' && view.rejected.raw).toBe('ikke-et-beløb');
    // rækken findes stadig
    expect(catalog.listEntityIds(store.getState().input.sections, rentekravRowsRef())).toContain('row-a');
  });
});

describe('hasDraftChanged (åben tekst som arbejde, der kan mistes)', () => {
  it('skelner en uændret åbning fra en faktisk ændret draft og glemmer en annulleret rettelse', () => {
    const opened = openEditor(createClosedEditor(aargangRef, LOC), viewOf(aargangRef), store.getState().replacementGeneration);
    expect(hasDraftChanged(createClosedEditor(aargangRef, LOC), viewOf(aargangRef))).toBe(false);
    expect(hasDraftChanged(opened, viewOf(aargangRef))).toBe(false);

    const typed = changeDraft(opened, '2024');
    expect(hasDraftChanged(typed, viewOf(aargangRef))).toBe(true);
    // Tilbage til åbningsteksten er ikke længere en ændring.
    expect(hasDraftChanged(changeDraft(typed, ''), viewOf(aargangRef))).toBe(false);
    expect(hasDraftChanged(cancelEditor(typed), viewOf(aargangRef))).toBe(false);
  });
});

describe('skrivefejlsrettelse ved settle (input-field-behavior-contract.md §2.2)', () => {
  const settleBelob = (draft: string): void => {
    const belob = belobField.bind('row-a');
    dispatchSettle(settleEditor(changeDraft(
      openEditor(createClosedEditor(belob, testLocation('grid:belob:row-a')), viewOf(belob), store.getState().replacementGeneration),
      draft
    )));
  };

  beforeEach(() => {
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('row-a')), { origin: testRowOrigin() });
  });

  it('gemmer den rettede formel som udtryk', () => {
    settleBelob('13(4+3)');
    expect(viewOf(belobField.bind('row-a'))).toEqual({
      kind: 'canonical',
      value: { kind: 'expression', expression: '13*(4+3)', value: 91 },
    });
  });

  it('bevarer brugerens egen tekst som fejl, når heller ikke det rettede kan beregnes', () => {
    settleBelob('13(4+');
    const view = viewOf(belobField.bind('row-a'));
    expect(view.kind === 'rejected' && view.rejected.raw).toBe('13(4+');
  });

  it('retter ikke en formel, der åbnes og lukkes uden ændring', () => {
    // En gemt formel fra før reglen (5000--200 = 5.200) må ikke skifte værdi ved et klik i feltet.
    const belob = belobField.bind('row-a');
    const legacy = { kind: 'expression' as const, expression: '5000--200', value: 5200 };
    const legacyView = { kind: 'canonical' as const, value: legacy };
    const opened = openEditor(createClosedEditor(belob, LOC), legacyView, store.getState().replacementGeneration);
    const { intent } = settleEditor(opened);
    expect(intent.kind === 'settle' && intent.raw).toBe('5000--200');

    const edited = settleEditor(changeDraft(opened, '5000--200+0'));
    expect(edited.intent.kind === 'settle' && edited.intent.raw).toBe('5000-200+0');
  });

  it('retter en tast-initieret åbning, selv om den rammer åbningsteksten', () => {
    const belob = belobField.bind('row-a');
    const opened = openEditor(createClosedEditor(belob, LOC), viewOf(belob), store.getState().replacementGeneration, '+');
    const { intent } = settleEditor(changeDraft(opened, '+4'));
    expect(intent.kind === 'settle' && intent.raw).toBe('4');
  });

  it('rydder ikke feltet, når draften er et komma eller et plus alene', () => {
    settleBelob('100');
    for (const draft of [',', '+']) {
      settleBelob(draft);
      const view = viewOf(belobField.bind('row-a'));
      expect(view.kind === 'rejected' && view.rejected.raw).toBe(draft);
    }
  });

  it('regner aldrig -- som to minus, heller ikke når den rettede formel dividerer med 0', () => {
    settleBelob('100/(3--2)');
    expect(viewOf(belobField.bind('row-a'))).toEqual({
      kind: 'canonical',
      value: { kind: 'expression', expression: '100/(3-2)', value: 100 },
    });
    settleBelob('100/(2--2)');
    const view = viewOf(belobField.bind('row-a'));
    expect(view.kind === 'rejected' && view.rejected.raw).toBe('100/(2-2)');
    expect(view.kind === 'rejected' && view.rejected.detail).toBeDefined();
  });

  it('bevarer brugerens tekst, når det indsatte gangetegn ville gøre formlen længere end 512 tegn', () => {
    const draft = `${'1+'.repeat(254)}2(3)`;
    expect(draft).toHaveLength(512);
    settleBelob(draft);
    const view = viewOf(belobField.bind('row-a'));
    expect(view.kind === 'rejected' && view.rejected.raw).toBe(draft);
  });
});
