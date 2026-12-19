import type { AmountValue } from '../../../schemas/amountExpressionSchema';
import { toISODateString } from '../../../types/branded';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { buildIncomeCalculationContext, buildIncomeForRanges } from '../../../domain/erstatningsopgoerelse/helpers/indtaegtPerioder';
import { medSatstabelFraFasteSatser } from '../../utils/loenindkomstSatsTabelTestSupport';

const asAmount = (value: number): AmountValue => ({ kind: 'number', value });
const iso = (value: string) => toISODateString(value);

describe('buildIncomeForRanges fail-closed', () => {
  it('beregner kun de valgte dage med dagsaktuelle satser ved satsændring midt i rækken', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.beregnesUdFra = 'Angivet månedsløn';
    values.loenindkomstAnsaettelsesforhold = [createDefaultLoenindkomstAnsaettelsesforhold()];
    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.harOverenskomst = true;
    af.overenskomstId = 'glasoverenskomsten';
    af.loenperiode = 'dag';
    af.loenPaaHelligdage = 'Almindelig løn';
    af.beregnStoreBededagstillaeg = true;
    af.feriePct = 16.95;
    af.fritvalgPct = 0;
    af.shSoPct = 6.9;
    af.storeBededagPct = 0;
    af.pensionPct = 8.15;
    af.indtaegtsoplysningerTableData = [
      {
        id: 'loen-med-regulering',
        col0_maaned: '',
        col1_maaned: '',
        col0_uge: '',
        col1_uge: '',
        col0_dag: toISODateString('2024-02-26'),
        col1_dag: toISODateString('2024-03-05'),
        col2: asAmount(900),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      },
    ];

    const income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), [{ fra: iso('2024-03-01'), til: iso('2024-03-05') }]);
    expect(income.employers).toHaveLength(1);
    expect(income.employers[0]?.amount).toBeCloseTo(727.54075, 8);
  });

  it('kaster ikke fejl for rækker med data i inaktiv lønperiodekolonne', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createDefaultLoenindkomstAnsaettelsesforhold()];
    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenperiode = 'uge';
    af.indtaegtsoplysningerTableData = [
      {
        id: 'loen-inaktiv-periode-data',
        col0_maaned: '',
        col1_maaned: '',
        col0_uge: '',
        col1_uge: '',
        col0_dag: toISODateString('2024-01-01'),
        col1_dag: toISODateString('2024-01-31'),
        col2: undefined,
        col3: undefined,
        col4: undefined,
        col5: undefined,
      },
    ];

    const ranges = [{ fra: iso('2024-01-01'), til: iso('2024-01-31') }] as const;
    expect(() => buildIncomeForRanges(medSatstabelFraFasteSatser(values), ranges)).not.toThrow();
    const income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), ranges);
    expect(income.employers).toHaveLength(0);
  });

  it('medregner ikke dag-rækker med fra-dato efter til-dato', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createDefaultLoenindkomstAnsaettelsesforhold()];
    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenperiode = 'dag';
    af.indtaegtsoplysningerTableData = [
      {
        id: 'loen-fejl-omvendt-dato',
        col0_maaned: '',
        col1_maaned: '',
        col0_uge: '',
        col1_uge: '',
        col0_dag: toISODateString('2024-01-31'),
        col1_dag: toISODateString('2024-01-01'),
        col2: asAmount(1000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      },
    ];

    const ranges = [{ fra: iso('2024-01-01'), til: iso('2024-01-31') }] as const;
    expect(() => buildIncomeForRanges(medSatstabelFraFasteSatser(values), ranges)).not.toThrow();
    const income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), ranges);
    expect(income.employers).toHaveLength(0);
  });

  it('medregner kun løn-/ydelsesrækker med gyldig fra/til og uden fejl', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createDefaultLoenindkomstAnsaettelsesforhold()];
    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenperiode = 'dag';
    af.loenPaaHelligdage = 'SH-udbetaling';
    af.indtaegtsoplysningerTableData = [
      {
        id: 'loen-ok',
        col0_maaned: '',
        col1_maaned: '',
        col0_uge: '',
        col1_uge: '',
        col0_dag: toISODateString('2024-01-01'),
        col1_dag: toISODateString('2024-01-31'),
        col2: asAmount(100),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      },
      {
        id: 'loen-fejl-mangler-til',
        col0_maaned: '',
        col1_maaned: '',
        col0_uge: '',
        col1_uge: '',
        col0_dag: toISODateString('2024-01-01'),
        col1_dag: undefined,
        col2: asAmount(500),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      },
    ];

    values.offentligeYdelserRows = [
      {
        id: 'ydelse-ok',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-01-31'),
        ydelse: asAmount(200),
        tillaeg: undefined,
        ydelsestype: 'sygedagpenge',
      },
      {
        id: 'ydelse-fejl-mangler-type',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-01-31'),
        ydelse: asAmount(400),
        tillaeg: undefined,
        ydelsestype: '',
      },
    ];

    const ranges = [{ fra: iso('2024-01-01'), til: iso('2024-01-31') }] as const;
    const income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), ranges);

    expect(income.employers).toHaveLength(1);
    expect(income.employers[0]?.amount).toBeCloseTo(100, 8);

    expect(income.benefits).toHaveLength(1);
    expect(income.benefits[0]?.amount).toBe(200);
    expect(income.benefits[0]?.typeKey).toBe('sygedagpenge');
  });

  it('dobbelttæller ikke ved overlappende input-ranges', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createDefaultLoenindkomstAnsaettelsesforhold()];
    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenperiode = 'dag';
    af.loenPaaHelligdage = 'SH-udbetaling';
    af.indtaegtsoplysningerTableData = [
      {
        id: 'loen-overlap',
        col0_maaned: '',
        col1_maaned: '',
        col0_uge: '',
        col1_uge: '',
        col0_dag: toISODateString('2024-01-01'),
        col1_dag: toISODateString('2024-01-31'),
        col2: asAmount(310),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      },
    ];

    const income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), [
      { fra: iso('2024-01-01'), til: iso('2024-01-15') },
      { fra: iso('2024-01-10'), til: iso('2024-01-20') },
    ]);

    // 310 over 31 dage => 10 pr dag, samlet overlap 20 dage (1-20) => 200
    expect(income.employers[0]?.amount).toBe(200);
  });

  it('medregner Store Bededag i arbejdsgiverbeløbet fra 01-01-2024 ved aktivt valgt tillæg', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createDefaultLoenindkomstAnsaettelsesforhold()];
    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenperiode = 'dag';
    af.loenPaaHelligdage = 'Almindelig løn';
    af.beregnStoreBededagstillaeg = true;
    af.indtaegtsoplysningerTableData = [
      {
        id: 'loen-store-bededag',
        col0_maaned: '',
        col1_maaned: '',
        col0_uge: '',
        col1_uge: '',
        col0_dag: toISODateString('2024-01-01'),
        col1_dag: toISODateString('2024-01-01'),
        col2: asAmount(100),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      },
    ];

    const income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), [{ fra: iso('2024-01-01'), til: iso('2024-01-01') }]);

    expect(income.employers).toHaveLength(1);
    expect(income.employers[0]?.amount).toBeCloseTo(100.45, 8);
  });

  it('medregner ikke Store Bededag ved Almindelig løn, når brugeren fravælger tillægget', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createDefaultLoenindkomstAnsaettelsesforhold()];
    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenperiode = 'dag';
    af.loenPaaHelligdage = 'Almindelig løn';
    af.beregnStoreBededagstillaeg = false;
    af.indtaegtsoplysningerTableData = [{
      id: 'loen-fravalgt-store-bededag',
      col0_maaned: '', col1_maaned: '', col0_uge: '', col1_uge: '',
      col0_dag: toISODateString('2024-01-01'), col1_dag: toISODateString('2024-01-01'),
      col2: asAmount(100), col3: undefined, col4: undefined, col5: undefined,
    }];

    const income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), [{ fra: iso('2024-01-01'), til: iso('2024-01-01') }]);

    expect(income.employers[0]?.amount).toBeCloseTo(100, 8);
  });

  it('medregner ikke Store Bededag i arbejdsgiverbeløbet ved SH-udbetaling', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createDefaultLoenindkomstAnsaettelsesforhold()];
    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenperiode = 'dag';
    af.loenPaaHelligdage = 'SH-udbetaling';
    af.indtaegtsoplysningerTableData = [
      {
        id: 'loen-uden-store-bededag',
        col0_maaned: '',
        col1_maaned: '',
        col0_uge: '',
        col1_uge: '',
        col0_dag: toISODateString('2024-01-01'),
        col1_dag: toISODateString('2024-01-01'),
        col2: asAmount(100),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      },
    ];

    const income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), [{ fra: iso('2024-01-01'), til: iso('2024-01-01') }]);

    expect(income.employers).toHaveLength(1);
    expect(income.employers[0]?.amount).toBeCloseTo(100, 8);
  });

  it('medregner ikke ikke-finite afledte lønbeløb', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createDefaultLoenindkomstAnsaettelsesforhold()];
    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenperiode = 'dag';
    af.indtaegtsoplysningerTableData = [
      {
        id: 'loen-nan',
        col0_maaned: '',
        col1_maaned: '',
        col0_uge: '',
        col1_uge: '',
        col0_dag: toISODateString('2024-01-01'),
        col1_dag: toISODateString('2024-01-31'),
        col2: asAmount(Number.POSITIVE_INFINITY),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      },
    ];

    const income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), [{ fra: iso('2024-01-01'), til: iso('2024-01-31') }]);
    expect(income.employers).toHaveLength(0);
  });

  it('ekskluderer rækker uden ydelsestype (fail-closed)', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.offentligeYdelserRows = [
      {
        id: 'oy-u1',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-01-31'),
        ydelse: asAmount(100),
        tillaeg: undefined,
        ydelsestype: '',
      },
      {
        id: 'oy-u2',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-01-31'),
        ydelse: asAmount(200),
        tillaeg: undefined,
        ydelsestype: '',
      },
    ];

    const income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), [{ fra: iso('2024-01-01'), til: iso('2024-01-31') }]);
    expect(income.benefits).toHaveLength(0);
  });

  it('kaster ikke fejl for offentlig ydelse med ufuldstaendig periode (fail-closed)', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.offentligeYdelserRows = [
      {
        id: 'oy-missing-til',
        fraDato: toISODateString('2024-01-01'),
        tilDato: undefined,
        ydelse: asAmount(100),
        tillaeg: undefined,
        ydelsestype: 'sygedagpenge',
      },
    ];

    const ranges = [{ fra: iso('2024-01-01'), til: iso('2024-01-31') }] as const;
    expect(() => buildIncomeForRanges(medSatstabelFraFasteSatser(values), ranges)).not.toThrow();
    const income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), ranges);
    expect(income.benefits).toHaveLength(0);
  });

  it('resolver ydelsestype case-insensitivt ud fra label', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.offentligeYdelserRows = [
      {
        id: 'oy-label',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-01-31'),
        ydelse: asAmount(100),
        tillaeg: undefined,
        ydelsestype: 'sYgEdAgPeNgE',
      },
    ];

    const income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), [{ fra: iso('2024-01-01'), til: iso('2024-01-31') }]);
    expect(income.benefits).toHaveLength(1);
    expect(income.benefits[0]?.typeKey).toBe('sygedagpenge');
    expect(income.benefits[0]?.label).toBe('Sygedagpenge');
  });

  it('bevarer sygedagpenge-total ved årssplit uden lønintervaller', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [];
    values.offentligeYdelserRows = [
      {
        id: 'oy-cross-year',
        fraDato: toISODateString('2024-12-23'),
        tilDato: toISODateString('2025-01-10'),
        ydelse: asAmount(11210),
        tillaeg: asAmount(248),
        ydelsestype: 'Sygedagpenge',
      },
    ];

    const fullRange = [{ fra: iso('2024-12-23'), til: iso('2025-01-10') }] as const;
    const context = buildIncomeCalculationContext(values, fullRange);
    const fullRangeIncome = buildIncomeForRanges(medSatstabelFraFasteSatser(values), fullRange, context);
    const year2024Income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), [{ fra: iso('2024-12-23'), til: iso('2024-12-31') }], context);
    const year2025Income = buildIncomeForRanges(medSatstabelFraFasteSatser(values), [{ fra: iso('2025-01-01'), til: iso('2025-01-10') }], context);

    const fullAmount = fullRangeIncome.benefits[0]?.amount ?? 0;
    const splitAmount = (year2024Income.benefits[0]?.amount ?? 0) + (year2025Income.benefits[0]?.amount ?? 0);

    expect(fullAmount).toBeGreaterThan(0);
    expect(Math.abs(splitAmount - fullAmount)).toBeLessThan(1e-9);
  });
});
