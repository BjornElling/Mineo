/**
 * En lønrække, der ikke kan parses til en periode, men ikke er markeret som fejl, er en uenighed mellem validering
 * og parser. Den kaster i udvikling og udelades fail-closed i produktion. Begge grene testes, så produktionsgrenen
 * ikke kan rådne uset.
 */

import type { AmountValue } from '../../../schemas/amountExpressionSchema';
import { toISODateString } from '../../../types/branded';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import {
  buildIncomeCalculationContext,
  buildIncomeForRanges,
} from '../../../domain/erstatningsopgoerelse/helpers/indtaegtPerioder';

const asAmount = (value: number): AmountValue => ({ kind: 'number', value });
const iso = (value: string) => toISODateString(value);
const juli = [{ fra: iso('2024-07-01'), til: iso('2024-07-31') }];

const makeValuesWithUnparseableLoenRow = () => {
  const values = createErstatningsopgoerelseInitialValues();
  values.loenindkomstAnsaettelsesforhold = [createDefaultLoenindkomstAnsaettelsesforhold()];
  const af = values.loenindkomstAnsaettelsesforhold[0];
  af.loenperiode = 'maaned';
  af.harOverenskomst = false;
  af.tillaegAngivesSom = 'procent';
  af.feriePct = 0;
  af.fritvalgPct = 0;
  af.shSoPct = 0;
  af.storeBededagPct = 0;
  af.pensionPct = 0;
  af.indtaegtsoplysningerTableData = [
    { id: 'loen-juli', col0_maaned: '7', col1_maaned: '2024', col2: asAmount(10000) },
    { id: 'loen-ugyldig', col0_maaned: '13', col1_maaned: '2024', col2: asAmount(5000) },
  ];
  const context = buildIncomeCalculationContext(values, juli);
  if (!context) throw new Error('Testopsætning: ingen beregningskontekst.');
  // Valideringen og parseren er uenige: rækken er ikke markeret som fejl.
  const mismatchContext = {
    ...context,
    loenErrorRowIdsByEmploymentId: new Map([[af.id, new Set<string>()]]),
  };
  return { values, mismatchContext };
};

describe('indtaegtPerioder – udvikling og produktion', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('kaster i udvikling, når en lønrække ikke kan parses uden at være markeret som fejl', () => {
    vi.stubEnv('DEV', true);
    const { values, mismatchContext } = makeValuesWithUnparseableLoenRow();
    expect(() => buildIncomeForRanges(values, juli, mismatchContext)).toThrow('kan ikke parses til periode');
  });

  it('udelader den uparsbare lønrække i produktion og medregner resten', () => {
    vi.stubEnv('DEV', false);
    const { values, mismatchContext } = makeValuesWithUnparseableLoenRow();
    const result = buildIncomeForRanges(values, juli, mismatchContext);

    const af = values.loenindkomstAnsaettelsesforhold?.[0];
    if (!af) throw new Error('Testopsætning: intet ansættelsesforhold.');
    af.indtaegtsoplysningerTableData = af.indtaegtsoplysningerTableData?.filter((row) => row.id === 'loen-juli');
    const kunGyldigRaekke = buildIncomeForRanges(values, juli);

    expect(result.employers).toHaveLength(1);
    expect(result.employers[0]?.amount).toBeGreaterThan(0);
    expect(result.employers).toEqual(kunGyldigRaekke.employers);
  });
});
