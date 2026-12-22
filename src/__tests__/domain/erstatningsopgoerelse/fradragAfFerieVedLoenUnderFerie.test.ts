import type { ErstatningsopgoerelseValues } from '../../../schemas/formSchemas';
import { buildTafArbejdsdageSet } from '../../../domain/erstatningsopgoerelse/engines/loenudviklingBeregning';
import { computeTafNettoBeregning } from '../../../domain/erstatningsopgoerelse/engines/tafNettoBeregning';
import {
  erBeregningsperiodeFerieRelevant,
  erTafLoseFeriedageRelevant,
} from '../../../domain/erstatningsopgoerelse/helpers/eoInputRelevance';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { resolveFradragneIndkomstFerieperioder } from '../../../domain/erstatningsopgoerelse/helpers/indkomstFerieperioder';
import {
  fradragesFerieITafArbejdsdage,
  TAF_BEREGNES_SOM,
} from '../../../domain/erstatningsopgoerelse/helpers/tafBeregningsenhed';
import { buildTabtArbejdsfortjenesteModel } from '../../../domain/erstatningsopgoerelse/snapshot/eoPresentationSectionBuilders';
import { STAMDATA_INITIAL_VALUES } from '../../../domain/stamdata/stamdataInitialValues';
import { toISODateString } from '../../../types/branded';

type Employment = ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];

const iso = (value: string) => toISODateString(value);
const TAF_AAR = { fra: iso('2025-01-01'), til: iso('2025-12-31') };

const loenUnderFerieMedSh = { fuldLoenUnderFerie: 'Ja', loenPaaHelligdage: 'SH-udbetaling' } as const;
const loenUnderFerieIMaaneder = { fuldLoenUnderFerie: 'Ja', loenPaaHelligdage: 'Almindelig løn' } as const;
const udenLoenUnderFerie = { fuldLoenUnderFerie: 'Nej', loenPaaHelligdage: 'Almindelig løn' } as const;

const buildEmployment = (id: string, maanedsloen: number, patch: Partial<Employment>): Employment => ({
  ...createDefaultLoenindkomstAnsaettelsesforhold(),
  id,
  navnPaaArbejdssted: id,
  harOverenskomst: false,
  feriePct: 12.5,
  pensionPct: 0,
  loenudviklingBeregningsgrundlag: 'Ingen',
  beregnStoreBededagstillaeg: false,
  storeBededagPct: 0,
  indtaegtsoplysningerTableData: Array.from({ length: 12 }, (_, index) => ({
    id: `${id}-${index}`,
    col0_maaned: String(index + 1), col1_maaned: '2024', col0_uge: '', col1_uge: '',
    col0_dag: undefined, col1_dag: undefined,
    col2: { kind: 'number' as const, value: maanedsloen },
    col3: undefined, col4: undefined, col5: undefined,
  })),
  ...patch,
});

/** Løn i hele 2024, fuld sygemelding i hele 2025. */
const buildValues = (
  employments: readonly Employment[],
  patch: Partial<ErstatningsopgoerelseValues> = {},
): ErstatningsopgoerelseValues => ({
  ...createErstatningsopgoerelseInitialValues(),
  beregnesUdFra: 'Beregningsperiode',
  kravPaaTabtArbejdsfortjeneste: 'Ja',
  tafBeregningsperiodeFra: iso('2024-01-01'),
  tafBeregningsperiodeTil: iso('2024-12-31'),
  vedroererPeriodeFra: TAF_AAR.fra,
  vedroererPeriodeTil: TAF_AAR.til,
  tafPerioder: [{ id: 'taf', ...TAF_AAR, loseFeriedage: undefined }],
  loenindkomstAnsaettelsesforhold: [...employments],
  ...patch,
});

const ferieIBeregningsperioden = { fravaerPerioder: [{ id: 'f', fra: iso('2024-07-01'), til: iso('2024-08-02') }] };
const ferieITafPerioden = { ferieperioder: [{ id: 'g', fra: iso('2025-06-30'), til: iso('2025-08-01') }] };

const beregnNetto = (values: ErstatningsopgoerelseValues) => computeTafNettoBeregning(
  values,
  { ...STAMDATA_INITIAL_VALUES, skadedato: TAF_AAR.fra },
  { tafRanges: [TAF_AAR] },
);

const beregn = (values: ErstatningsopgoerelseValues) => {
  const resultat = beregnNetto(values);
  const { loenudvikling } = resultat;
  if (loenudvikling?.loenudviklingTotal?.status !== 'ok') throw new Error('Lønudviklingen blev ikke beregnet');
  return {
    enhed: resultat.tafBeregningsenhed,
    arbejdsdage: resultat.indkomstSkadestidspunkt?.arbejdsdage,
    forventetIndkomst: loenudvikling.loenudviklingTotal.value / 100,
  };
};

describe('ferie i arbejdsdage, når lønnen omfatter løn under ferie', () => {
  it('giver samme forventede indkomst med og uden registreret ferie', () => {
    const uden = beregn(buildValues([buildEmployment('a', 35_000, loenUnderFerieMedSh)]));
    expect(uden).toEqual({ enhed: TAF_BEREGNES_SOM.ARBEJDSDAGE, arbejdsdage: 254, forventetIndkomst: 470_640.72 });

    for (const ferie of [
      ferieIBeregningsperioden,
      ferieITafPerioden,
      { ...ferieIBeregningsperioden, ...ferieITafPerioden },
      { uspecificeredeFerieFridage: 25 },
      { tafPerioder: [{ id: 'taf', ...TAF_AAR, loseFeriedage: 25 }] },
    ]) {
      expect(beregn(buildValues([buildEmployment('a', 35_000, loenUnderFerieMedSh)], ferie))).toEqual(uden);
    }
  });

  it('ligger på niveau med samme løn opgjort i måneder', () => {
    const maaneder = beregn(buildValues(
      [buildEmployment('a', 35_000, loenUnderFerieIMaaneder)], ferieIBeregningsperioden));
    const arbejdsdage = beregn(buildValues(
      [buildEmployment('a', 35_000, loenUnderFerieMedSh)], ferieIBeregningsperioden));

    expect(maaneder).toMatchObject({ enhed: TAF_BEREGNES_SOM.MAANEDER, forventetIndkomst: 472_500 });
    // Forskellen er alene antallet af hverdage i de to år, ikke feriens 25 dage.
    expect(Math.abs(arbejdsdage.forventetIndkomst - maaneder.forventetIndkomst)).toBeLessThan(2_000);
  });

  it('fradrager fortsat ferien uden løn under ferie', () => {
    expect(beregn(buildValues([buildEmployment('a', 35_000, udenLoenUnderFerie)], ferieIBeregningsperioden)))
      .toEqual({ enhed: TAF_BEREGNES_SOM.ARBEJDSDAGE, arbejdsdage: 229, forventetIndkomst: 522_019.96 });
  });
});

describe('opgørelsens linje om ferie', () => {
  const ferielinje = (patch: Partial<Employment>) => {
    const values = buildValues([buildEmployment('a', 35_000, patch)], ferieITafPerioden);
    return buildTabtArbejdsfortjenesteModel(values, { tafNetto: beregnNetto(values), tafRanges: [TAF_AAR] }).ferieFravaerLinje;
  };

  it('står kun, når ferien er fradraget', () => {
    expect(ferielinje(loenUnderFerieMedSh)).toBeNull();
    expect(ferielinje(udenLoenUnderFerie)).toBe('I perioden blev der afholdt ferie 30-06-2025 - 01-08-2025.');
  });
});

describe('fradragesFerieITafArbejdsdage', () => {
  const a = buildEmployment('a', 35_000, loenUnderFerieMedSh);
  const udenLoen = { indtaegtsoplysningerTableData: [] };

  it.each([
    ['måneder', buildValues([buildEmployment('a', 35_000, loenUnderFerieIMaaneder)]), false],
    ['løn under ferie og SH-udbetaling', buildValues([a]), false],
    ['ingen løn under ferie', buildValues([buildEmployment('a', 35_000, udenLoenUnderFerie)]), true],
    ['ubesvaret løn under ferie', buildValues([buildEmployment('a', 35_000, { ...loenUnderFerieMedSh, fuldLoenUnderFerie: undefined })]), true],
    ['ét af to med løn under ferie', buildValues([a, buildEmployment('b', 5_000, udenLoenUnderFerie)]), true],
    ['ansættelse uden løn i beregningsperioden tæller ikke med', buildValues([a, buildEmployment('b', 0, { ...udenLoenUnderFerie, ...udenLoen })]), false],
    ['angivet dagsløn', buildValues([a], { beregnesUdFra: 'Angivet dagsløn' }), true],
    ['angivet månedsløn', buildValues([a], { beregnesUdFra: 'Angivet månedsløn' }), false],
  ])('%s', (_navn, values, forventet) => {
    expect(fradragesFerieITafArbejdsdage(values)).toBe(forventet);
    // Felterne, fordelingen og dagtællingen følger samme svar.
    const medFerie = {
      ...values, ...ferieITafPerioden, ...ferieIBeregningsperioden,
      tafPerioder: [{ id: 'taf', ...TAF_AAR, loseFeriedage: 3 }],
    };
    expect(erTafLoseFeriedageRelevant(medFerie)).toBe(forventet);
    expect(erBeregningsperiodeFerieRelevant(medFerie)).toBe(forventet && values.beregnesUdFra === 'Beregningsperiode');
    expect(resolveFradragneIndkomstFerieperioder(medFerie).length > 0).toBe(forventet);
    const fradragneDage = buildTafArbejdsdageSet(values, [TAF_AAR]).size - buildTafArbejdsdageSet(medFerie, [TAF_AAR]).size;
    expect(fradragneDage).toBe(forventet ? 28 : 0);
  });
});
