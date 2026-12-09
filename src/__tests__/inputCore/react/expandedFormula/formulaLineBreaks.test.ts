// @vitest-environment jsdom
import {
  FORMULA_BREAK as B,
  createFormulaLineTarget,
  displayToDraftOffset,
  draftToDisplayOffset,
  stripFormulaBreaks,
  withFormulaBreaks,
} from '../../../../inputCore/react/expandedFormula/formulaLineBreaks';

// Formellinjens usynlige brudpunkter (`input-field-behavior-contract.md` §2.2a): en formel brydes mellem to
// led, aldrig inde i et tal, og kladden ser aldrig brudpunkterne.

describe('withFormulaBreaks', () => {
  it('sætter et brudpunkt efter hvert regnetegn mellem to led', () => {
    expect(withFormulaBreaks('1234+5678')).toBe(`1234+${B}5678`);
    expect(withFormulaBreaks('1,5*2-3/4x5')).toBe(`1,5*${B}2-${B}3/${B}4x${B}5`);
    expect(withFormulaBreaks('(1+2)*3')).toBe(`(1+${B}2)*${B}3`);
  });

  it('bryder aldrig inde i et tal eller mellem fortegn og tal', () => {
    expect(withFormulaBreaks('123456')).toBe('123456');
    expect(withFormulaBreaks('-5+3')).toBe(`-5+${B}3`);
    expect(withFormulaBreaks('5*-3')).toBe(`5*${B}-3`);
    expect(withFormulaBreaks('(-5)')).toBe('(-5)');
  });

  it('sætter intet brudpunkt efter et regnetegn til sidst', () => {
    expect(withFormulaBreaks('1000+')).toBe('1000+');
  });

  it('er ombyttelig med stripFormulaBreaks', () => {
    for (const draft of ['', '1', '1000+250', '5*-3', '(1+2)*3-4', '1000+']) {
      expect(stripFormulaBreaks(withFormulaBreaks(draft))).toBe(draft);
    }
  });
});

describe('positioner mellem kladde og visning', () => {
  const draft = '12+34';
  const display = withFormulaBreaks(draft); // '12+' B '34'

  it('en kladdeposition efter et regnetegn står efter brudpunktet', () => {
    expect(draftToDisplayOffset(draft, 0)).toBe(0);
    expect(draftToDisplayOffset(draft, 2)).toBe(2);
    expect(draftToDisplayOffset(draft, 3)).toBe(4);
    expect(draftToDisplayOffset(draft, 5)).toBe(display.length);
  });

  it('begge sider af et brudpunkt er samme kladdeposition', () => {
    expect(displayToDraftOffset(display, 3)).toBe(3);
    expect(displayToDraftOffset(display, 4)).toBe(3);
    expect(displayToDraftOffset(display, display.length)).toBe(draft.length);
  });
});

describe('createFormulaLineTarget', () => {
  it('læser og skriver værdi og markering i kladdens positioner', () => {
    const node = document.createElement('textarea');
    document.body.appendChild(node);
    const target = createFormulaLineTarget(node);

    target.value = '12+34';
    expect(node.value).toBe(`12+${B}34`);
    expect(target.value).toBe('12+34');

    target.setSelectionRange(3, 5);
    expect(node.selectionStart).toBe(4);
    expect(node.selectionEnd).toBe(6);
    expect(target.selectionStart).toBe(3);
    expect(target.selectionEnd).toBe(5);
    node.remove();
  });
});
