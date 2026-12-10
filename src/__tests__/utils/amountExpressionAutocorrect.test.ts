import { autocorrectAmountExpression, resolveAutocorrectedDraft } from '../../utils/amountExpressionAutocorrect';
import { parseAmountInput } from '../../utils/expressionAmount';

const valueOf = (raw: string): number | undefined => {
  const parsed = parseAmountInput(autocorrectAmountExpression(raw), { precision: 2, allowNegative: true });
  return parsed.ok ? parsed.value?.value : undefined;
};

describe('autocorrectAmountExpression (input-field-behavior-contract.md §2.2)', () => {
  it.each([
    ['4+-3', '4-3'],
    ['4--3', '4-3'],
    ['4-+3', '4-3'],
    ['4++3', '4+3'],
    ['4+-+-3', '4-3'],
    ['--5', '-5'],
    ['+-5', '-5'],
  ])('samler fortegnsrækken i %s til ét tegn', (raw, expected) => {
    expect(autocorrectAmountExpression(raw)).toBe(expected);
  });

  it.each([
    ['+4+3', '4+3'],
    ['(+4)', '(4)'],
    ['2*+3', '2*3'],
    ['2x+3', '2x3'],
    ['8/+2', '8/2'],
  ])('fjerner det overflødige plus i %s', (raw, expected) => {
    expect(autocorrectAmountExpression(raw)).toBe(expected);
  });

  it.each([
    ['13(4+3)', '13*(4+3)'],
    ['(4+3)13', '(4+3)*13'],
    ['(1)(2)', '(1)*(2)'],
    ['2,5(2)', '2,5*(2)'],
    ['(2),5', '(2)*,5'],
  ])('indsætter det underforståede gangetegn i %s', (raw, expected) => {
    expect(autocorrectAmountExpression(raw)).toBe(expected);
  });

  it.each([
    ['4,+3', '4+3'],
    ['1+4,', '1+4'],
    ['4,(2)', '4*(2)'],
    ['4,-+3', '4-3'],
  ])('fjerner kommaet uden efterfølgende ciffer i %s, før de øvrige regler', (raw, expected) => {
    expect(autocorrectAmountExpression(raw)).toBe(expected);
  });

  it('retter typografisk minus først, så det indgår i fortegnsrækken', () => {
    expect(autocorrectAmountExpression('4+−3')).toBe('4-3');
  });

  it('gør X og × til gangetegnet x, så et efterfølgende plus kan udgå', () => {
    expect(autocorrectAmountExpression('2X3')).toBe('2x3');
    expect(autocorrectAmountExpression('2×+3')).toBe('2x3');
  });

  it.each(['2*-3', '2x-3', '4/-2', '(-4)', '-(4)', '1,5+2,5', '5000-200', '5000-', '(5000', '2*'])(
    'lader %s urørt',
    (raw) => {
      expect(autocorrectAmountExpression(raw)).toBe(raw);
    }
  );

  it('giver de tilsigtede værdier efter rettelse', () => {
    expect(valueOf('13(4+3)')).toBe(91);
    expect(valueOf('5000--200')).toBe(4800);
    expect(valueOf('5000+-200')).toBe(4800);
    expect(valueOf('+4+3')).toBe(7);
    expect(valueOf('4,+3')).toBe(7);
  });

  it.each([',', '4+,5'])('lader et komma uden foranstående tal stå i %s', (raw) => {
    expect(autocorrectAmountExpression(raw)).toBe(raw);
  });

  it.each([
    ['2\u00f73', '2/3'],
    ['2\u22173', '2*3'],
  ])('oversætter regneoperatoren i %s', (raw, expected) => {
    expect(autocorrectAmountExpression(raw)).toBe(expected);
  });

  it.each(['12/3(2+2)', '12/(3)(4)', '12/3(4)(5)', '12/-3(2)', '12/(3)2', '12 / 3 (2+2)'])(
    'indsætter intet gangetegn efter en division i %s, fordi læsningen er tvetydig',
    (raw) => {
      expect(autocorrectAmountExpression(raw)).toBe(raw);
    }
  );

  it.each([
    ['13(4+3)/2', '13*(4+3)/2'],
    ['12/3+2(2)', '12/3+2*(2)'],
    ['12/(3)+(4)(5)', '12/(3)+(4)*(5)'],
  ])('indsætter gangetegnet i %s, når produktet ikke står efter en division', (raw, expected) => {
    expect(autocorrectAmountExpression(raw)).toBe(expected);
  });
});

describe('resolveAutocorrectedDraft', () => {
  const isValid = (text: string): boolean =>
    parseAmountInput(text, { precision: 2, allowNegative: true, maxRawLength: 512 }).ok
    && text.trim() !== '';

  it('bruger det rettede, når det kan beregnes', () => {
    expect(resolveAutocorrectedDraft('13(4+3)', '13*(4+3)', isValid)).toBe('13*(4+3)');
  });

  it('bevarer brugerens tekst, når hverken den eller det rettede kan beregnes', () => {
    expect(resolveAutocorrectedDraft('13(4+', '13*(4+', isValid)).toBe('13(4+');
  });

  it('giver det rettede som fejltekst, når kun råteksten kan beregnes, så -- altid betyder ét minus', () => {
    expect(resolveAutocorrectedDraft('100/(2--2)', '100/(2-2)', isValid)).toBe('100/(2-2)');
  });

  it('gør aldrig en ikke-tom tekst tom', () => {
    expect(resolveAutocorrectedDraft('+', '', () => true)).toBe('+');
  });
});
