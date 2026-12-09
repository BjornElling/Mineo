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
import { __resetLastPointerTypeForTests } from '../../../utils/clientDevice';

// Den udvidede formellinje (`input-field-behavior-contract.md` §1.12). Invarianterne, der pinnes:
//  - linjen åbner KUN ved åbning af et felt, hvis afsluttede input er en formel (gyldig ELLER ugyldig) –
//    aldrig ved tast-initieret åbning;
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
  __resetLastPointerTypeForTests();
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

const renderForm = () => render(
  <InputRuntimeProvider binding={makeBinding()}>
    <AmountField field={field()} location={testLocation('formula-form')} name="belob" />
    <button type="button">Andet sted</button>
  </InputRuntimeProvider>
);

// `hidden: true`: mens linjen er åben, er feltet under den taget ud af tilgængelighedstræet.
const fieldInput = () =>
  screen.getAllByRole('textbox', { hidden: true }).find((el) => el.tagName === 'INPUT') as HTMLInputElement;
const formulaLine = () => document.querySelector('textarea') as HTMLTextAreaElement | null;
const lineDraft = () => formulaLine()?.value ?? '';

/** Browserens egen tekstændring i linjen, med den `inputType`, browseren ville give den. */
const nativeInput = (el: HTMLTextAreaElement, value: string, inputType: string) => {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
  });
};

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
  it('åbner med hele formlen og fokus, og overgangen afslutter ikke redigeringen', () => {
    settle('1000+250');
    renderForm();
    openFormFieldByClick();

    const line = formulaLine();
    expect(line).not.toBeNull();
    expect(lineDraft()).toBe('1000+250');
    expect(document.activeElement).toBe(line);
    // Feltet er stadig åbent med samme draft – fokusovergangen var ikke et settle.
    expect(fieldInput().readOnly).toBe(false);
    expect(fieldInput()).toHaveValue('1000+250');
    expect(registry.getEditing()).not.toBeNull();
  });

  it('åbner også for en formel, der er afsluttet som ugyldig råtekst', () => {
    settle('1000+');
    expect(settledView(field()).rejected).toBeDefined();
    renderForm();
    openFormFieldByClick();
    expect(lineDraft()).toBe('1000+');
  });

  it('åbner ikke på en berøringsskærm', () => {
    // jsdom kender hverken berøringspunkter eller medieforespørgsler; begge sættes som på en telefon.
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => 5 });
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)', media: query }));
    try {
      settle('1000+250');
      renderForm();
      openFormFieldByClick();
      expect(fieldInput().readOnly).toBe(false);
      expect(fieldInput()).toHaveValue('1000+250');
      expect(formulaLine()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(navigator, 'maxTouchPoints');
    }
  });

  it('åbningstrykket afgør det på en enhed med både mus og berøring', () => {
    settle('1000+250');
    renderForm();
    // Musen er enhedens primære pegeredskab, men åbningen sker med fingeren: feltet åbner som før.
    const input = fieldInput();
    act(() => input.focus());
    act(() => {
      fireEvent.pointerDown(input, { pointerType: 'touch' });
      fireEvent.mouseDown(input);
      fireEvent.click(input);
    });
    expect(fieldInput().readOnly).toBe(false);
    expect(formulaLine()).toBeNull();
  });

  it('et museklik åbner linjen, også når berøring er enhedens primære pegeredskab', () => {
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => 5 });
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)', media: query }));
    try {
      settle('1000+250');
      renderForm();
      const input = fieldInput();
      act(() => input.focus());
      act(() => {
        fireEvent.pointerDown(input, { pointerType: 'mouse' });
        fireEvent.mouseDown(input);
        fireEvent.click(input);
      });
      expect(formulaLine()).not.toBeNull();
    } finally {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(navigator, 'maxTouchPoints');
    }
  });

  it('åbner ikke for et almindeligt beløb', () => {
    settle('1250');
    renderForm();
    openFormFieldByClick();
    expect(fieldInput().readOnly).toBe(false);
    expect(formulaLine()).toBeNull();
  });

  it('åbner ikke, når en tast erstatter formlen (tast-initieret åbning)', () => {
    settle('1000+250');
    renderForm();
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
    renderForm();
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
    renderForm();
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
    renderForm();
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

  it('et afvist tegn bevarer markeringen, så næste ciffer erstatter den', () => {
    settle('10+200');
    renderForm();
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
    renderForm();
    openFormFieldByClick();
    const line = formulaLine()!;
    const plus = line.value.indexOf('+');
    line.setSelectionRange(plus, plus + 1);
    const setData = vi.fn();
    fireEvent.cut(line, { clipboardData: { setData } });
    expect(setData).not.toHaveBeenCalled();
    expect(lineDraft()).toBe('1234+5678');
  });

  it('en afvist sletning bevarer markeringen, så næste ciffer erstatter den', () => {
    settle('1234+5678');
    renderForm();
    openFormFieldByClick();
    const line = formulaLine()!;
    line.setSelectionRange(4, 5);
    // `+` ud af `1234+5678` ville give otte heltalscifre i ét led: afvist, FØR browseren sletter noget.
    expect(fireEvent.keyDown(line, { key: 'Delete' })).toBe(false);
    expect(line.selectionStart).toBe(4);
    expect(line.selectionEnd).toBe(5);
    expect(fireEvent.keyDown(line, { key: 'Backspace' })).toBe(false);
    // En sletning, feltet kan rumme, er browserens egen.
    line.setSelectionRange(9, 9);
    expect(fireEvent.keyDown(line, { key: 'Backspace' })).toBe(true);
  });

  it('fortryd og klip er browserens egne; fortryd kan føre en indlæst formel tilbage forbi tegnværnet', () => {
    // Otte heltalscifre i ét led: tegnværnet ville ikke lade formlen tastes fra bunden.
    settle('12345678+1');
    renderForm();
    openFormFieldByClick();
    const line = formulaLine()!;
    // Linjen overtager ikke fortryd-tasten: browserens egen tekstfortrydelse skal virke.
    expect(fireEvent.keyDown(line, { key: 'z', ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(line, { key: 'y', ctrlKey: true })).toBe(true);
    // Et tilladt klip er browserens eget.
    line.setSelectionRange(0, line.value.length);
    expect(fireEvent.cut(line, { clipboardData: { setData: vi.fn() } })).toBe(true);

    // En tilladt ændring, og browserens fortryd tilbage til åbningens formel: den var feltets kladde i denne
    // redigering og prøves derfor ikke af tegnværnet.
    nativeInput(line, '2345678+1', 'deleteContentBackward');
    expect(fieldInput()).toHaveValue('2345678+1');
    nativeInput(line, '12345678+1', 'historyUndo');
    expect(fieldInput()).toHaveValue('12345678+1');
    // En fortrydelsestilstand, feltet aldrig har haft, kommer ikke ind.
    nativeInput(line, '123456789+1', 'historyRedo');
    expect(fieldInput()).toHaveValue('12345678+1');
    // Heller ikke en almindelig indtastning af den.
    nativeInput(line, '123456789+1', 'insertText');
    expect(fieldInput()).toHaveValue('12345678+1');
  });

  it('paste i linjen følger feltets paste-vej og indsætter over markeringen', () => {
    settle('10+25');
    renderForm();
    openFormFieldByClick();
    const line = formulaLine()!;
    line.setSelectionRange(3, 5);
    fireEvent.paste(line, { clipboardData: { getData: () => '7' } });
    expect(lineDraft()).toBe('10+7');
    expect(fieldInput()).toHaveValue('10+7');
  });

  it('paste af den tekst, der allerede står, flytter ikke et senere ciffer', () => {
    settle('10+25');
    renderForm();
    openFormFieldByClick();
    const line = formulaLine()!;
    line.setSelectionRange(0, 2);
    fireEvent.paste(line, { clipboardData: { getData: () => '10' } });
    expect(line.selectionStart).toBe(2);
    expect(line.selectionEnd).toBe(2);
    // Næste ændring står for sig selv: ingen ventende markørplacering fra paste'en flytter markøren tilbage.
    fireEvent.change(line, { target: { value: '10+251' } });
    expect(line.selectionStart).toBe(6);
  });

  it('en ordsletning over en markering prøves, før browseren sletter', () => {
    settle('1234+5678');
    renderForm();
    openFormFieldByClick();
    const line = formulaLine()!;
    // Markeret baglæns (Shift+Venstre): retningen skal også stå, så næste Shift+Venstre udvider markeringen.
    line.setSelectionRange(4, 5, 'backward');
    for (const key of ['Delete', 'Backspace']) {
      expect(fireEvent.keyDown(line, { key, ctrlKey: true })).toBe(false);
      expect([line.selectionStart, line.selectionEnd, line.selectionDirection]).toEqual([4, 5, 'backward']);
    }
    expect(lineDraft()).toBe('1234+5678');
  });

  it('en afvist ordsletning med markør genskaber kladden og markøren', () => {
    settle('1234+5678');
    renderForm();
    openFormFieldByClick();
    const line = formulaLine()!;
    line.setSelectionRange(5, 5);
    // Med markør afhænger udfaldet af browserens ordgrænser; den når browseren og afvises bagefter.
    expect(fireEvent.keyDown(line, { key: 'Backspace', ctrlKey: true })).toBe(true);
    act(() => {
      line.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'deleteWordBackward' }));
    });
    line.setSelectionRange(4, 4);
    nativeInput(line, '12345678', 'deleteWordBackward');
    expect(lineDraft()).toBe('1234+5678');
    expect([line.selectionStart, line.selectionEnd]).toEqual([5, 5]);
  });

  it('et typografisk minus indsættes oversat, og en afvist indsættelse stoppes før teksten ændres', () => {
    settle('10+25');
    renderForm();
    openFormFieldByClick();
    const line = formulaLine()!;
    line.setSelectionRange(5, 5);
    const rejected = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: 'a' });
    act(() => {
      line.dispatchEvent(rejected);
    });
    expect(rejected.defaultPrevented).toBe(true);
    expect(lineDraft()).toBe('10+25');

    const minus = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: '−' });
    act(() => {
      line.dispatchEvent(minus);
    });
    expect(minus.defaultPrevented).toBe(true);
    expect(lineDraft()).toBe('10+25-');
    expect(fieldInput()).toHaveValue('10+25-');
  });

  it('et typografisk minus over det minus, der allerede står, flytter ikke et senere ciffer', () => {
    settle('10000-25');
    renderForm();
    openFormFieldByClick();
    const line = formulaLine()!;
    line.setSelectionRange(5, 6);
    const minus = new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: '−' });
    act(() => {
      line.dispatchEvent(minus);
    });
    expect(minus.defaultPrevented).toBe(true);
    expect([line.selectionStart, line.selectionEnd]).toEqual([6, 6]);
    // Næste ændring står for sig selv: ingen ventende markørplacering flytter markøren tilbage.
    line.setSelectionRange(9, 9);
    nativeInput(line, '10000-251', 'insertText');
    expect(line.selectionStart).toBe(9);
    expect(lineDraft()).toBe('10000-251');
  });

  it('et afvist paste bevarer markeringen, så næste ciffer erstatter den', () => {
    settle('10+25');
    renderForm();
    openFormFieldByClick();
    const line = formulaLine()!;
    line.setSelectionRange(0, line.value.length);
    expect(fireEvent.paste(line, { clipboardData: { getData: () => 'a' } })).toBe(false);
    expect(lineDraft()).toBe('10+25');
    expect(line.selectionStart).toBe(0);
    expect(line.selectionEnd).toBe(5);
  });

  it('et klik på linjens kant tager ikke fokus fra tekstfeltet', () => {
    settle('1000+');
    renderForm();
    openFormFieldByClick();
    const line = formulaLine()!;
    const frame = line.closest('[data-mineo-expanded-formula-editor]')!;
    expect(fireEvent.mouseDown(frame)).toBe(false);
    expect(fireEvent.mouseDown(line)).toBe(true);
  });

  it('lukkes linjen udefra, mens den har fokus, får feltet fokus tilbage', async () => {
    settle('1000+250');
    renderForm();
    openFormFieldByClick();
    expect(document.activeElement).toBe(formulaLine());

    // Som Gem: den kritiske handling afslutter den åbne editor uden at flytte fokus.
    await act(async () => {
      await registry.getEditing()?.settle();
    });

    expect(formulaLine()).toBeNull();
    expect(document.activeElement).toBe(fieldInput());
  });

  it('skærmlæseren møder kun ét felt med feltets navn, mens linjen er åben', () => {
    settle('1000+250');
    renderForm();
    const name = fieldInput().getAttribute('aria-label');
    expect(name).toBeTruthy();
    openFormFieldByClick();

    const named = screen.getAllByRole('textbox', { name: name! });
    expect(named).toEqual([formulaLine()]);
    expect(fieldInput()).toHaveAttribute('aria-hidden', 'true');

    // Fokus tilbage i feltet: feltet er igen synligt for skærmlæseren, allerede når det får fokus.
    let hiddenAtFocus: string | null = 'unset';
    fieldInput().addEventListener('focus', (e) => {
      hiddenAtFocus = (e.target as HTMLElement).getAttribute('aria-hidden');
    }, { once: true });
    fireEvent.keyDown(formulaLine()!, { key: 'Escape' });
    expect(formulaLine()).toBeNull();
    expect(hiddenAtFocus).toBeNull();
    expect(fieldInput()).not.toHaveAttribute('aria-hidden');
    expect(screen.getAllByRole('textbox', { name: name! })).toEqual([fieldInput()]);
  });

  it('linjen peger på feltets fejlbeskrivelse, og feltet under den viser ingen tooltip', async () => {
    settle('1000+');
    renderForm();
    openFormFieldByClick();
    const describedBy = fieldInput().getAttribute('aria-describedby');
    expect(describedBy).toBeTruthy();
    expect(formulaLine()!.getAttribute('aria-describedby')).toBe(describedBy);
    fireEvent.mouseOver(fieldInput());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('fejlens forklaring vises ved hover på linjen, hvor brugeren retter', async () => {
    settle('10/0');
    renderForm();
    openFormFieldByClick();
    const frame = formulaLine()!.closest('[data-mineo-expanded-formula-editor]')!;
    fireEvent.mouseOver(frame);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(screen.getByRole('tooltip')).toHaveTextContent(/divideres med 0/);
  });

  it('fokus tilbage i selve feltet lukker kun linjen; redigeringen fortsætter i feltet', () => {
    settle('1000+250');
    renderForm();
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
      <GridHarness />
      <button type="button">Andet sted</button>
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

  it('cellen under linjen er skjult for skærmlæseren, mens linjen er åben', async () => {
    settle('100*3');
    renderGrid();
    await openCellByPointer();
    expect(fieldInput()).toHaveAttribute('aria-hidden', 'true');
    const name = formulaLine()!.getAttribute('aria-label');
    expect(screen.getAllByRole('textbox', { name: name! })).toEqual([formulaLine()]);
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
    expect(line.selectionEnd).toBe('100*3'.length);
    expect(gridController?.getEditingCell()).toEqual(AMOUNT_CELL);
  });

  it('Gem (registrets settle) lukker også tabellens redigering, så cellen kan redigeres igen', async () => {
    settle('10+25');
    renderGrid();
    await openCellByPointer();
    fireEvent.change(formulaLine()!, { target: { value: '10+251' } });

    await act(async () => {
      await registry.getEditing()?.settle();
    });

    expect(formulaLine()).toBeNull();
    expect(settledView(field()).canonical).toMatchObject({ value: 261 });
    expect(gridController?.getEditingCell()).toBeNull();
    expect(document.activeElement).toBe(fieldInput());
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
