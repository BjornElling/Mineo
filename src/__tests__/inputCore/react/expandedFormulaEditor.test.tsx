// @vitest-environment jsdom
import { __createSlimInputTestStore } from '../../../inputCore/runtime/slimInputStore';
import * as React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { dispatchInput, ActiveEditorRegistry, type SlimInputStore } from '../../../inputCore/runtime';
import { createInputRuntimeBinding, InputRuntimeProvider, type InputRuntimeBinding } from '../../../inputCore/react';
import { AmountField, GridAmountCell } from '../../../inputCore/react/fields';
import { createInputEvaluation, createValidationReader } from '../../../inputCore/inputReader';
import { insertRow } from '../../../inputCore/inputReducer';
import { createEvaluationSourceToken, settleField, type FieldRef, type InputCatalog } from '../../../inputCore';
import {
  createTestCatalog,
  belobField,
  makeRow,
  rentekravRowsRef,
  testRowOrigin,
  testLocation,
} from '../testCatalog';
import { stripFormulaBreaks, withFormulaBreaks } from '../../../inputCore/react/expandedFormula/formulaLineBreaks';
import { ExpandedFormulaPreferenceContext } from '../../../inputCore/react/expandedFormula/expandedFormulaPreference';
import { useGridCoreController } from '../../../components/tables/useGridCoreController';
import { GridCoreProvider } from '../../../components/tables/gridCore/gridCoreContext';
import {
  handleTableBlurCapture,
  handleTableClickCapture,
  handleTableFocusCapture,
  handleTableKeyDownCapture,
  handleTablePointerDownCapture,
} from '../../../components/tables/gridCore/tableKeyboardNavigation';
import type { GridCellCoord } from '../../../components/tables/gridCore/gridCoreTypes';

// Den udvidede formellinje (`input-field-behavior-contract.md` §1.12). Invarianterne, der pinnes:
//  - linjen åbner KUN ved åbning af et felt, hvis afsluttede input er en formel (gyldig ELLER ugyldig), og
//    kun når indstillingen er slået til – aldrig ved tast-initieret åbning;
//  - fokusovergangen felt → linje afslutter IKKE redigeringen (formular, celle og tabellens blur-capture);
//  - linjen redigerer feltets EGEN draft gennem samme tegnværn; settle/cancel giver samme udfald som i feltet.

let catalog: InputCatalog;
let store: SlimInputStore;
let registry: ActiveEditorRegistry;

beforeEach(() => {
  sessionStorage.clear();
  catalog = createTestCatalog();
  store = __createSlimInputTestStore();
  registry = new ActiveEditorRegistry();
  dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { origin: testRowOrigin() });
});

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

const makeBinding = (): InputRuntimeBinding =>
  createInputRuntimeBinding(store, catalog, registry, () => {
    const state = store.getState();
    return createInputEvaluation({
      input: state.input,
      catalog,
      sourceToken: createEvaluationSourceToken(state.revision, state.settingsRevision),
    });
  });

const settledView = <T,>(field: FieldRef<T>) => {
  const reader = createValidationReader(store.getState().input, catalog);
  return { canonical: reader.readCanonical(field), rejected: reader.readRejected(field) };
};

const field = () => belobField.bind('r1');

const settle = (raw: string) => dispatchInput(store, catalog, settleField(field(), raw));

const renderForm = (enabled: boolean) => render(
  <InputRuntimeProvider binding={makeBinding()}>
    <ExpandedFormulaPreferenceContext.Provider value={enabled}>
      <AmountField field={field()} location={testLocation('formula-form')} name="belob" />
      <button type="button">Andet sted</button>
    </ExpandedFormulaPreferenceContext.Provider>
  </InputRuntimeProvider>
);

const fieldInput = () => screen.getAllByRole('textbox').find((el) => el.tagName === 'INPUT') as HTMLInputElement;
const formulaLine = () => document.querySelector('textarea') as HTMLTextAreaElement | null;
/** Linjens tekst, som kladden ser den – uden de usynlige brudpunkter. */
const lineDraft = () => stripFormulaBreaks(formulaLine()?.value ?? '');

/** Formularfeltets to-trins-aktivering: klik 1 fokuserer, klik 2 på det fokuserede felt åbner editoren. */
const openFormFieldByClick = () => {
  const input = fieldInput();
  act(() => input.focus());
  act(() => {
    fireEvent.mouseDown(input);
    fireEvent.click(input);
  });
};

describe('udvidet formellinje – formularfelt', () => {
  it('åbner ikke, når indstillingen er slået fra', () => {
    settle('1000+250');
    renderForm(false);
    openFormFieldByClick();
    expect(fieldInput().readOnly).toBe(false);
    expect(formulaLine()).toBeNull();
  });

  it('åbner med hele formlen og fokus, og overgangen afslutter ikke redigeringen', () => {
    settle('1000+250');
    renderForm(true);
    openFormFieldByClick();

    const line = formulaLine();
    expect(line).not.toBeNull();
    expect(lineDraft()).toBe('1000+250');
    // Linjen VISER formlen med et usynligt brudpunkt efter regnetegnet; kladden har det ikke.
    expect(line).toHaveValue(withFormulaBreaks('1000+250'));
    expect(document.activeElement).toBe(line);
    // Feltet er stadig åbent med samme draft – fokusovergangen var ikke et settle.
    expect(fieldInput().readOnly).toBe(false);
    expect(fieldInput()).toHaveValue('1000+250');
    expect(registry.getEditing()).not.toBeNull();
  });

  it('åbner også for en formel, der er afsluttet som ugyldig råtekst', () => {
    settle('1000+');
    expect(settledView(field()).rejected).toBeDefined();
    renderForm(true);
    openFormFieldByClick();
    expect(lineDraft()).toBe('1000+');
  });

  it('åbner ikke for et almindeligt beløb', () => {
    settle('1250');
    renderForm(true);
    openFormFieldByClick();
    expect(fieldInput().readOnly).toBe(false);
    expect(formulaLine()).toBeNull();
  });

  it('åbner ikke, når en tast erstatter formlen (tast-initieret åbning)', () => {
    settle('1000+250');
    renderForm(true);
    const input = fieldInput();
    act(() => input.focus());
    act(() => {
      fireEvent.keyDown(input, { key: '7' });
    });
    expect(fieldInput()).toHaveValue('7');
    expect(formulaLine()).toBeNull();
  });

  it('redigerer feltets draft gennem samme tegnværn og settler ved blur væk fra linjen', () => {
    settle('1000+250');
    renderForm(true);
    openFormFieldByClick();
    const line = formulaLine()!;

    // Et bogstav er ikke et lovligt tegn i et beløbsfelt og må heller ikke komme ind via linjen.
    fireEvent.change(line, { target: { value: '1000+250a' } });
    expect(lineDraft()).toBe('1000+250');

    fireEvent.change(line, { target: { value: '1000+250+5' } });
    expect(fieldInput()).toHaveValue('1000+250+5');
    // Den åbne draft er inert (§1.2): intet er committet endnu.
    expect(settledView(field()).canonical).toMatchObject({ kind: 'expression', value: 1250 });

    act(() => screen.getByRole('button', { name: 'Andet sted' }).focus());

    expect(formulaLine()).toBeNull();
    expect(settledView(field()).canonical).toMatchObject({ kind: 'expression', expression: '1000+250+5', value: 1255 });
    expect(registry.getEditing()).toBeNull();
  });

  it('Enter i linjen afslutter redigeringen præcis som Enter i feltet', () => {
    settle('1000+250');
    renderForm(true);
    openFormFieldByClick();
    const line = formulaLine()!;
    fireEvent.change(line, { target: { value: '2000+1' } });

    act(() => {
      fireEvent.keyDown(line, { key: 'Enter' });
    });

    expect(formulaLine()).toBeNull();
    expect(settledView(field()).canonical).toMatchObject({ kind: 'expression', value: 2001 });
    expect(fieldInput().readOnly).toBe(true);
  });

  it('Escape i linjen annullerer og lader feltets værdi stå uændret', () => {
    settle('1000+250');
    renderForm(true);
    openFormFieldByClick();
    const line = formulaLine()!;
    fireEvent.change(line, { target: { value: '9+9' } });

    act(() => {
      fireEvent.keyDown(line, { key: 'Escape' });
    });

    expect(formulaLine()).toBeNull();
    expect(settledView(field()).canonical).toMatchObject({ kind: 'expression', value: 1250 });
    expect(fieldInput().readOnly).toBe(true);
    expect(registry.getEditing()).toBeNull();
  });

  it('Backspace lige efter et regnetegn rammer regnetegnet, ikke det usynlige brudpunkt', () => {
    settle('1000+250');
    renderForm(true);
    openFormFieldByClick();
    const line = formulaLine()!;
    const afterBreak = withFormulaBreaks('1000+').length + 1;
    line.setSelectionRange(afterBreak, afterBreak);
    fireEvent.keyDown(line, { key: 'Backspace' });
    // Markøren står nu mellem regnetegnet og brudpunktet, så browserens sletning tager regnetegnet.
    expect(line.selectionStart).toBe(afterBreak - 1);
  });

  it('kopiering giver formlen uden brudpunkter', () => {
    settle('1000+250');
    renderForm(true);
    openFormFieldByClick();
    const line = formulaLine()!;
    line.setSelectionRange(0, line.value.length);
    const setData = vi.fn();
    fireEvent.copy(line, { clipboardData: { setData } });
    expect(setData).toHaveBeenCalledWith('text/plain', '1000+250');
  });

  it('et afvist tegn bevarer markeringen, så næste ciffer erstatter den', () => {
    settle('10+200');
    renderForm(true);
    openFormFieldByClick();
    const line = formulaLine()!;
    line.setSelectionRange(0, line.value.length);

    // Tegnværnet prøves FØR browseren ændrer teksten: tasten blokeres, og markeringen står uændret.
    const notPrevented = fireEvent.keyDown(line, { key: 'a' });
    expect(notPrevented).toBe(false);
    expect(line.selectionStart).toBe(0);
    expect(line.selectionEnd).toBe(line.value.length);
    // Et lovligt ciffer passerer forhåndsprøven og må gerne nå browseren.
    expect(fireEvent.keyDown(line, { key: '1' })).toBe(true);
  });

  it('et klip, tegnværnet ville afvise, lader både kladden og udklipsholderen urørt', () => {
    settle('1234+5678');
    renderForm(true);
    openFormFieldByClick();
    const line = formulaLine()!;
    const plus = line.value.indexOf('+');
    line.setSelectionRange(plus, plus + 1);
    const setData = vi.fn();
    fireEvent.cut(line, { clipboardData: { setData } });
    expect(setData).not.toHaveBeenCalled();
    expect(lineDraft()).toBe('1234+5678');
  });

  it('klip og tastning kan fortrydes og gentages i linjen', () => {
    settle('1000+250');
    renderForm(true);
    openFormFieldByClick();
    const line = formulaLine()!;

    line.setSelectionRange(0, line.value.length);
    const setData = vi.fn();
    fireEvent.cut(line, { clipboardData: { setData } });
    expect(setData).toHaveBeenCalledWith('text/plain', '1000+250');
    expect(lineDraft()).toBe('');

    // Tastede cifre i træk fortrydes samlet; regnetegnet er sit eget trin.
    fireEvent.change(line, { target: { value: '5' } });
    fireEvent.change(line, { target: { value: '56' } });
    fireEvent.change(line, { target: { value: '56+' } });
    expect(lineDraft()).toBe('56+');

    fireEvent.keyDown(line, { key: 'z', ctrlKey: true });
    expect(lineDraft()).toBe('56');
    fireEvent.keyDown(line, { key: 'z', ctrlKey: true });
    expect(lineDraft()).toBe('');
    fireEvent.keyDown(line, { key: 'z', ctrlKey: true });
    expect(lineDraft()).toBe('1000+250');
    expect(fieldInput()).toHaveValue('1000+250');

    fireEvent.keyDown(line, { key: 'y', ctrlKey: true });
    expect(lineDraft()).toBe('');
    fireEvent.keyDown(line, { key: 'Z', ctrlKey: true, shiftKey: true });
    expect(lineDraft()).toBe('56');
    // Fortrydelsen er linjens egen; programmets afsluttede værdi er urørt.
    expect(settledView(field()).canonical).toMatchObject({ value: 1250 });
  });

  it('Shift+Venstre markerer regnetegnet, ikke det usynlige brudpunkt alene', () => {
    settle('10+200');
    renderForm(true);
    openFormFieldByClick();
    const line = formulaLine()!;
    const afterBreak = withFormulaBreaks('10+200').indexOf('2');
    fireEvent.keyDown(line, { key: 'ArrowLeft', shiftKey: true });
    // Browseren har flyttet markeringens ende ét tegn – ind mellem regnetegnet og brudpunktet.
    line.setSelectionRange(afterBreak - 1, afterBreak, 'backward');
    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(line.selectionStart).toBe(afterBreak - 2);
    expect(line.selectionEnd).toBe(afterBreak);
    expect(line.selectionDirection).toBe('backward');
  });

  it('et klik på linjens kant tager ikke fokus fra tekstfeltet', () => {
    settle('1000+');
    renderForm(true);
    openFormFieldByClick();
    const line = formulaLine()!;
    const frame = line.closest('[data-mineo-expanded-formula-editor]')!;
    expect(fireEvent.mouseDown(frame)).toBe(false);
    expect(fireEvent.mouseDown(line)).toBe(true);
  });

  it('lukkes linjen udefra, mens den har fokus, får feltet fokus tilbage', async () => {
    settle('1000+250');
    renderForm(true);
    openFormFieldByClick();
    expect(document.activeElement).toBe(formulaLine());

    // Som Gem: den kritiske handling afslutter den åbne editor uden at flytte fokus.
    await act(async () => {
      await registry.getEditing()?.settle();
    });

    expect(formulaLine()).toBeNull();
    expect(document.activeElement).toBe(fieldInput());
  });

  it('linjen peger på feltets fejlbeskrivelse og er ikke en tooltip', () => {
    settle('1000+');
    renderForm(true);
    openFormFieldByClick();
    const describedBy = fieldInput().getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(formulaLine()!.getAttribute('aria-describedby')).toBe(describedBy);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('fokus tilbage i selve feltet lukker kun linjen; redigeringen fortsætter i feltet', () => {
    settle('1000+250');
    renderForm(true);
    openFormFieldByClick();
    fireEvent.change(formulaLine()!, { target: { value: '1000+251' } });

    act(() => fieldInput().focus());

    expect(formulaLine()).toBeNull();
    expect(fieldInput().readOnly).toBe(false);
    expect(fieldInput()).toHaveValue('1000+251');
    expect(settledView(field()).canonical).toMatchObject({ value: 1250 });
  });
});

// ── Tabelcelle ──────────────────────────────────────────────────────────────────────────────────────────────

const AMOUNT_CELL: GridCellCoord = { rowId: 'r1', colIndex: 0 };
let gridController: ReturnType<typeof useGridCoreController>['controller'] | null = null;

const GridHarness: React.FC = () => {
  const { internalTableRef, contextValue, controller } = useGridCoreController();
  gridController = controller;
  return (
    <GridCoreProvider value={contextValue}>
      <table
        ref={internalTableRef}
        onFocusCapture={handleTableFocusCapture}
        onBlurCapture={handleTableBlurCapture}
        onPointerDownCapture={handleTablePointerDownCapture}
        onClickCapture={handleTableClickCapture}
        onKeyDownCapture={handleTableKeyDownCapture}
      >
        <tbody>
          <tr data-mineo-row-id="r1">
            <td>
              <GridAmountCell
                gridCell={AMOUNT_CELL}
                cell={{ kind: 'existing', field: field(), location: testLocation('r1:belob') }}
              />
            </td>
          </tr>
        </tbody>
      </table>
    </GridCoreProvider>
  );
};

const renderGrid = () => {
  // Navigationens celleopslag filtrerer på synlighed, og jsdom giver alle elementer nul dimensioner.
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue(
    [{ width: 120, height: 24 } as DOMRect] as unknown as DOMRectList
  );
  return render(
    <InputRuntimeProvider binding={makeBinding()}>
      <ExpandedFormulaPreferenceContext.Provider value>
        <GridHarness />
        <button type="button">Andet sted</button>
      </ExpandedFormulaPreferenceContext.Provider>
    </InputRuntimeProvider>
  );
};

const openCellByPointer = async () => {
  await act(async () => {
    fieldInput().focus();
    gridController?.openEditing(AMOUNT_CELL, 'pointer');
    await Promise.resolve();
  });
};

describe('udvidet formellinje – tabelcelle', () => {
  it('holder cellens redigering åben, når fokus går til linjen, og ved klik i linjen', async () => {
    settle('100*3');
    renderGrid();
    await openCellByPointer();

    const line = formulaLine();
    expect(lineDraft()).toBe('100*3');
    expect(document.activeElement).toBe(line);
    // Tabellens blur-capture lukker en celle i en microtask, og grid-core bekræfter fokuscellens DOM-fokus i
    // en animationsframe. Ingen af dem må lukke redigeringen eller trække fokus tilbage til cellen.
    await act(async () => {
      await Promise.resolve();
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    });
    expect(document.activeElement).toBe(line);
    expect(gridController?.getEditingCell()).toEqual(AMOUNT_CELL);

    // Klik-udenfor-commit på dokumentet må ikke ramme et klik i cellens egen formellinje.
    await act(async () => {
      fireEvent.pointerDown(line!);
      await Promise.resolve();
    });
    expect(gridController?.getEditingCell()).toEqual(AMOUNT_CELL);
    expect(formulaLine()).not.toBeNull();
  });

  it('settler og lukker cellens redigering, når fokus forlader linjen', async () => {
    settle('100*3');
    renderGrid();
    await openCellByPointer();
    fireEvent.change(formulaLine()!, { target: { value: '100*4' } });

    await act(async () => {
      screen.getByRole('button', { name: 'Andet sted' }).focus();
      await Promise.resolve();
    });

    expect(formulaLine()).toBeNull();
    expect(settledView(field()).canonical).toMatchObject({ kind: 'expression', value: 400 });
    expect(gridController?.getEditingCell()).toBeNull();
    expect(fieldInput().readOnly).toBe(true);
  });

  it('markér-alt (dobbeltklik) rammer linjen og trækker ikke fokus tilbage til cellen', async () => {
    settle('100*3');
    renderGrid();
    await openCellByPointer();
    const line = formulaLine()!;

    await act(async () => {
      gridController?.getEditor(AMOUNT_CELL)?.selectAll();
      await Promise.resolve();
    });

    expect(document.activeElement).toBe(line);
    expect(line.selectionStart).toBe(0);
    expect(line.selectionEnd).toBe(withFormulaBreaks('100*3').length);
    expect(gridController?.getEditingCell()).toEqual(AMOUNT_CELL);
  });

  it('Escape i linjen annullerer cellen gennem tabellens egen tastaturvej', async () => {
    settle('100*3');
    renderGrid();
    await openCellByPointer();
    fireEvent.change(formulaLine()!, { target: { value: '1' } });

    await act(async () => {
      fireEvent.keyDown(formulaLine()!, { key: 'Escape' });
      await Promise.resolve();
    });

    expect(formulaLine()).toBeNull();
    expect(settledView(field()).canonical).toMatchObject({ value: 300 });
    expect(gridController?.getEditingCell()).toBeNull();
  });
});
