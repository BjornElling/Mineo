import type { ErstatningsopgoerelseValues } from '../../schemas/formSchemas';
import { loenPaaHelligdageEnum } from '../../schemas/formSchemas/enumSchemas';
import { toISODateString } from '../../types/branded';
import { createDefaultLoenindkomstAnsaettelsesforhold, createErstatningsopgoerelseInitialValues } from '../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { erstatningsopgoerelseValidator } from '../../validators/erstatningsopgoerelseValidator';
import type { AmountValue } from '../../schemas/amountExpressionSchema';
import { calculateTafArbejdsdageBreakdown } from '../../domain/erstatningsopgoerelse/engines/tafCalculations';
import { aarsloenAslMax } from '../../data/lovbestemteRates';

const iso = (value: string) => toISODateString(value);
const asAmount = (value: number): AmountValue => ({ kind: 'number', value });

type ValidationOptions = Parameters<typeof erstatningsopgoerelseValidator.validateParsed>[1];

const makeValues = (patch: Partial<ErstatningsopgoerelseValues>): ErstatningsopgoerelseValues => {
  const base = structuredClone(createErstatningsopgoerelseInitialValues());
  return { ...base, ...patch };
};

const hasError = (
  values: ErstatningsopgoerelseValues,
  messagePart: string,
  options?: ValidationOptions
): boolean => {
  const result = options === undefined
    ? erstatningsopgoerelseValidator.validate(values)
    : erstatningsopgoerelseValidator.validateParsed(values, options);
  return result.errors.some((e) => e.message.includes(messagePart));
};

const oevrigeKravErrors = (values: ErstatningsopgoerelseValues) =>
  erstatningsopgoerelseValidator.validate(values).errors.filter((error) => error.path.startsWith('oevrigeKravPerioder'));

const isValid = (values: ErstatningsopgoerelseValues): boolean => {
  return erstatningsopgoerelseValidator.validate(values).isValid;
};

const errorPathsForMessage = (values: ErstatningsopgoerelseValues, message: string): string[] =>
  erstatningsopgoerelseValidator.validateParsed(values).errors
    .filter((error) => error.message === message)
    .map((error) => error.path)
    .sort();

describe('canonical rangevalidering', () => {
  it('validerer alle EO-procentfelter centralt med deres præcise paths', () => {
    const manualRow = {
      id: 'manuel-1',
      dato: iso('2024-01-01'),
      grundloen: asAmount(1000),
      feriepenge: -1,
      shSoSats: 101,
      fritvalg: -1,
      agPension: 101,
    };
    const manualPercentageRow = { id: 'procent-1', dato: iso('2024-01-01'), procent: 101 };
    const employment = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      id: 'af-1',
      fritvalgPct: -1,
      shSoPct: 101,
      storeBededagPct: -1,
      pensionPct: 101,
      feriePct: -1,
      loenudviklingManuelTableData: [manualRow],
      loenudviklingManuelProcentsatsTableData: [manualPercentageRow],
    };
    const eoLoenudvikling = {
      ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
      feriePct: 101,
      loenudviklingManuelTableData: [{ ...manualRow, id: 'eo-manuel-1' }],
      loenudviklingManuelProcentsatsTableData: [{ ...manualPercentageRow, id: 'eo-procent-1', procent: -1 }],
    };
    const values = makeValues({
      forligAnsvarsgradProcent: 101,
      loenindkomstAnsaettelsesforhold: [employment],
      eoAngivetLoenLoenudvikling: eoLoenudvikling,
    });

    expect(errorPathsForMessage(values, 'Procent skal være mellem 0 og 100')).toEqual([
      'eoAngivetLoenLoenudvikling.feriePct',
      'eoAngivetLoenLoenudvikling.loenudviklingManuelProcentsatsTableData[0].procent',
      'eoAngivetLoenLoenudvikling.loenudviklingManuelTableData[0].agPension',
      'eoAngivetLoenLoenudvikling.loenudviklingManuelTableData[0].feriepenge',
      'eoAngivetLoenLoenudvikling.loenudviklingManuelTableData[0].fritvalg',
      'eoAngivetLoenLoenudvikling.loenudviklingManuelTableData[0].shSoSats',
      'forligAnsvarsgradProcent',
      'loenindkomstAnsaettelsesforhold[0].feriePct',
      'loenindkomstAnsaettelsesforhold[0].fritvalgPct',
      'loenindkomstAnsaettelsesforhold[0].loenudviklingManuelProcentsatsTableData[0].procent',
      'loenindkomstAnsaettelsesforhold[0].loenudviklingManuelTableData[0].agPension',
      'loenindkomstAnsaettelsesforhold[0].loenudviklingManuelTableData[0].feriepenge',
      'loenindkomstAnsaettelsesforhold[0].loenudviklingManuelTableData[0].fritvalg',
      'loenindkomstAnsaettelsesforhold[0].loenudviklingManuelTableData[0].shSoSats',
      'loenindkomstAnsaettelsesforhold[0].pensionPct',
      'loenindkomstAnsaettelsesforhold[0].shSoPct',
      'loenindkomstAnsaettelsesforhold[0].storeBededagPct',
    ].sort());
  });

  it('bevarer 0 og 100 som gyldige procenter, herunder forlig på 0', () => {
    const employment = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      id: 'af-1',
      fritvalgPct: 0,
      shSoPct: 100,
      storeBededagPct: 0,
      pensionPct: 100,
      feriePct: 0,
      loenudviklingManuelTableData: [{
        id: 'manuel-1',
        dato: iso('2024-01-01'),
        grundloen: asAmount(1000),
        feriepenge: 0,
        shSoSats: 100,
        fritvalg: 0,
        agPension: 100,
      }],
      loenudviklingManuelProcentsatsTableData: [{ id: 'procent-1', dato: iso('2024-01-01'), procent: 0 }],
    };
    const values = makeValues({
      forligAnsvarsgradProcent: 0,
      loenindkomstAnsaettelsesforhold: [employment],
    });

    expect(errorPathsForMessage(values, 'Procent skal være mellem 0 og 100')).toEqual([]);
    expect(hasError(values, 'ansvarsgrad')).toBe(false);
  });

  it('validerer alle tidligere ikke-negative beløb uafhængigt af aktive formularfelter', () => {
    const employment = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      id: 'af-1',
      offentligLoenEkstraGrundloen: asAmount(-1),
      anciennitetstillaegSats: asAmount(-1),
    };
    const eoLoenudvikling = {
      ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
      offentligLoenEkstraGrundloen: asAmount(-1),
      anciennitetstillaegSats: asAmount(-1),
    };
    const values = makeValues({
      svieSmerteTidligereTotal: asAmount(-1),
      svieSmerteAktuelPeriode: asAmount(-1),
      tidligereModtagetTaf: asAmount(-1),
      maanedsloenenUdgoer: asAmount(-1),
      dagsloenenUdgoer: asAmount(-1),
      sfggAnsaettelsesforhold: [{
        ansaettelsesforholdId: 'af-1',
        sfggBeregningskilde: 'Ingen',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: undefined,
        sfggManuelDagssats: asAmount(-1),
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: asAmount(-1),
      }],
      loenindkomstAnsaettelsesforhold: [employment],
      eoAngivetLoenLoenudvikling: eoLoenudvikling,
    });

    expect(errorPathsForMessage(values, 'Beløb kan ikke være negativt')).toEqual([
      'dagsloenenUdgoer',
      'eoAngivetLoenLoenudvikling.anciennitetstillaegSats',
      'eoAngivetLoenLoenudvikling.offentligLoenEkstraGrundloen',
      'loenindkomstAnsaettelsesforhold[0].anciennitetstillaegSats',
      'loenindkomstAnsaettelsesforhold[0].offentligLoenEkstraGrundloen',
      'maanedsloenenUdgoer',
      'sfggAnsaettelsesforhold[0].sfggAlleredeBetaltBeloeb',
      'sfggAnsaettelsesforhold[0].sfggManuelDagssats',
      'svieSmerteAktuelPeriode',
      'svieSmerteTidligereTotal',
      'tidligereModtagetTaf',
    ].sort());
  });

  it('validerer faste daggrænser samt offentlig løntrin og løngruppe', () => {
    const employment = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      id: 'af-1',
      offentligLoenTrin: 56,
      offentligLoenGruppe: -1,
    };
    const eoLoenudvikling = {
      ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
      offentligLoenTrin: 0,
      offentligLoenGruppe: 5,
    };
    const values = makeValues({
      uspecificeredeFerieFridage: -1,
      oevrigeFravaersdage: 367,
      tafPerioder: [{ id: 'taf-1', fra: undefined, til: undefined, tilstand: 'uarbejdsdygtig', loseFeriedage: 1000 }],
      sfggAnsaettelsesforhold: [{
        ansaettelsesforholdId: 'af-1',
        sfggBeregningskilde: 'Ingen',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 367,
        sfggManuelDagssats: undefined,
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: undefined,
      }],
      loenindkomstAnsaettelsesforhold: [employment],
      eoAngivetLoenLoenudvikling: eoLoenudvikling,
    });
    const errors = erstatningsopgoerelseValidator.validateParsed(values).errors;

    // Beregningsgrundlagets dagfelter og SFGG-fraværsdagene bærer selv loftet på descriptoren;
    // validatoren melder dem ikke.
    expect(errors.some((error) => error.path === 'uspecificeredeFerieFridage' || error.path === 'oevrigeFravaersdage'
      || error.path === 'sfggAnsaettelsesforhold[0].sfggReferenceperiodeFravaersdageUdenLoen')).toBe(false);
    expect(errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: 'tafPerioder[0].loseFeriedage', message: 'Antal dage skal være mellem 0 og 999' }),
      expect.objectContaining({ path: 'loenindkomstAnsaettelsesforhold[0].offentligLoenTrin', message: 'Løntrin skal være mellem 1 og 55' }),
      expect.objectContaining({ path: 'loenindkomstAnsaettelsesforhold[0].offentligLoenGruppe', message: 'Løngruppe skal være mellem 0 og 4' }),
      expect.objectContaining({ path: 'eoAngivetLoenLoenudvikling.offentligLoenTrin', message: 'Løntrin skal være mellem 1 og 55' }),
      expect.objectContaining({ path: 'eoAngivetLoenLoenudvikling.offentligLoenGruppe', message: 'Løngruppe skal være mellem 0 og 4' }),
    ]));
  });

  it('afviser fortsat et negativt beløb for øvrige krav – nulreglen ejes af feltet selv', () => {
    const zero = makeValues({
      kravPaaOevrigeErstatningskrav: 'Ja',
      oevrigeKravPerioder: [{ id: 'krav-0', dato: iso('2024-01-01'), udgiftTil: 'Transport', beloeb: asAmount(0) }],
    });
    const negative = makeValues({
      kravPaaOevrigeErstatningskrav: 'Ja',
      oevrigeKravPerioder: [{ id: 'krav-negativ', dato: iso('2024-01-01'), udgiftTil: 'Transport', beloeb: asAmount(-1) }],
    });

    expect(oevrigeKravErrors(zero)).toEqual([]);
    expect(errorPathsForMessage(negative, 'Beløb kan ikke være negativt')).toEqual(['oevrigeKravPerioder[0].beloeb']);
  });
});

// =============================================================================
// FORLIG ANSVARSGRAD
// =============================================================================

describe('forlig ansvarsgrad', () => {
  it('accepterer gyldig brøk', () => {
    const values = makeValues({ forligAnsvarsgradBroek: '1/3' });
    expect(hasError(values, 'Brøk')).toBe(false);
  });

  it('afviser brøk med nævner 0', () => {
    const values = makeValues({ forligAnsvarsgradBroek: '1/0' });
    expect(hasError(values, 'Nævner kan ikke være 0')).toBe(true);
  });

  it('afviser brøk med tæller 0', () => {
    const values = makeValues({ forligAnsvarsgradBroek: '0/3' });
    expect(hasError(values, 'Tæller kan ikke være 0')).toBe(true);
  });

  it('afviser brøk hvor tæller > nævner', () => {
    const values = makeValues({ forligAnsvarsgradBroek: '5/3' });
    expect(hasError(values, 'Brøk kan ikke overstige 1')).toBe(true);
  });

  it('afviser ugyldigt brøk-format', () => {
    const values = makeValues({ forligAnsvarsgradBroek: 'abc' });
    expect(hasError(values, 'Brøk skal angives som fx "1/3"')).toBe(true);
  });

  it('afviser negativ brøk', () => {
    const values = makeValues({ forligAnsvarsgradBroek: '-1/3' });
    expect(hasError(values, 'Negative brøker er ikke tilladt')).toBe(true);
  });

  it('accepterer decimal-brøk med op til to decimaler', () => {
    const values = makeValues({ forligAnsvarsgradBroek: '1,5/2,5' });
    expect(hasError(values, 'Brøk')).toBe(false);
  });

  it('afviser samtidig procent og brøk', () => {
    const values = makeValues({
      forligAnsvarsgradProcent: 50,
      forligAnsvarsgradBroek: '1/3',
    });
    expect(hasError(values, 'enten procent eller brøk')).toBe(true);
  });

  it('tillader forlig-dato uden ansvarsgrad og behandler det som intet forlig', () => {
    const values = makeValues({
      forligDato: iso('2024-01-10'),
      forligAnsvarsgradProcent: undefined,
      forligAnsvarsgradBroek: undefined,
    });
    expect(hasError(values, 'Dato for forlig kræver')).toBe(false);
  });
});

// =============================================================================
// SVIE/SMERTE
// =============================================================================

describe('svie/smerte validering', () => {
  it('fanger overlappende perioder', () => {
    const values = makeValues({
      svieSmertePerioder: [
        { id: '1', fra: iso('2024-01-01'), til: iso('2024-01-15'), tilstand: 'sygemeldt' },
        { id: '2', fra: iso('2024-01-10'), til: iso('2024-01-20'), tilstand: 'sygemeldt' },
      ],
      vedroererPeriodeFra: iso('2024-01-01'),
      vedroererPeriodeTil: iso('2024-01-31'),
      svieSmerteSatserAar: 2024,
      svieSmerteDelvisSygemeldingSats: 'fuld',
    });
    expect(hasError(values, 'overlapper')).toBe(true);
  });

  it('fanger manglende satser-år', () => {
    const values = makeValues({
      svieSmertePerioder: [
        { id: '1', fra: iso('2024-01-01'), til: iso('2024-01-10'), tilstand: 'sygemeldt' },
      ],
      vedroererPeriodeFra: iso('2024-01-01'),
      vedroererPeriodeTil: iso('2024-01-31'),
      svieSmerteSatserAar: undefined as unknown as number,
      svieSmerteDelvisSygemeldingSats: 'fuld',
    });
    expect(hasError(values, 'sats mangler')).toBe(true);
  });

  it('fanger satser-år udenfor 2005-2026', () => {
    const values = makeValues({
      svieSmertePerioder: [
        { id: '1', fra: iso('2024-01-01'), til: iso('2024-01-10'), tilstand: 'sygemeldt' },
      ],
      vedroererPeriodeFra: iso('2024-01-01'),
      vedroererPeriodeTil: iso('2024-01-31'),
      svieSmerteSatserAar: 2030,
      svieSmerteDelvisSygemeldingSats: 'fuld',
    });
    expect(hasError(values, 'Satser findes ikke')).toBe(true);
  });

  it('fanger manglende vedrører-periode', () => {
    const values = makeValues({
      svieSmertePerioder: [
        { id: '1', fra: iso('2024-01-01'), til: iso('2024-01-10'), tilstand: 'sygemeldt' },
      ],
      vedroererPeriodeFra: undefined,
      vedroererPeriodeTil: undefined,
      svieSmerteSatserAar: 2024,
      svieSmerteDelvisSygemeldingSats: 'fuld',
    });
    expect(hasError(values, 'Vedrører-perioden')).toBe(true);
  });

  it('fanger delvist udfyldt periode-række', () => {
    const values = makeValues({
      svieSmertePerioder: [
        { id: '1', fra: iso('2024-01-01'), til: undefined, tilstand: 'sygemeldt' },
      ],
    });
    expect(hasError(values, 'Til-dato mangler')).toBe(true);
  });

  it('fanger manglende delvis sygemelding sats', () => {
    const values = makeValues({
      svieSmertePerioder: [
        { id: '1', fra: iso('2024-01-01'), til: iso('2024-01-10'), tilstand: 'delvist-sygemeldt' },
      ],
      vedroererPeriodeFra: iso('2024-01-01'),
      vedroererPeriodeTil: iso('2024-01-31'),
      svieSmerteSatserAar: 2024,
      svieSmerteDelvisSygemeldingSats: undefined,
    });
    expect(hasError(values, 'delvis sygemelding')).toBe(true);
  });
});

// =============================================================================
// TAF
// =============================================================================

describe('TAF validering', () => {
  it('fanger delvist udfyldt TAF-periode', () => {
    const values = makeValues({
      tafPerioder: [
        { id: '1', fra: iso('2024-01-01'), til: undefined, tilstand: 'uarbejdsdygtig' },
      ],
    });
    expect(hasError(values, 'Til-dato er ikke angivet')).toBe(true);
  });

  it('fanger fra > til i TAF-periode', () => {
    const values = makeValues({
      tafPerioder: [
        { id: '1', fra: iso('2024-01-20'), til: iso('2024-01-01'), tilstand: 'uarbejdsdygtig' },
      ],
    });
    expect(hasError(values, 'Til-dato skal være på eller efter fra-dato')).toBe(true);
  });

  it('fanger offentlig ydelsesregulering før 1. januar 2005', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2004-01-01'),
      tafBeregningsperiodeTil: iso('2004-12-31'),
      loenindkomstAnsaettelsesforhold: [],
      tafPerioder: [
        { id: 'taf-1', fra: iso('2005-01-01'), til: iso('2005-01-31'), tilstand: 'uarbejdsdygtig' },
      ],
      offentligeYdelserRows: [{
        id: 'ydelse-1',
        fraDato: toISODateString('2004-01-01'),
        tilDato: toISODateString('2004-12-31'),
        ydelse: asAmount(1000),
        tillaeg: undefined,
        ydelsestype: 'dagpenge',
      }],
      regulerOffentligeYdelser: 'Ja',
    });

    const result = erstatningsopgoerelseValidator.validateParsed(values);

    expect(result.errors).toContainEqual(expect.objectContaining({
      path: 'regulerOffentligeYdelser',
      message: 'Der kan ikke indtastes datoer før 1. januar 2005 ved regulering af offentlige ydelser.',
      severity: 'error',
    }));
  });

  // Satsdækning for "TAF opreguleret til beregningsåret" valideres IKKE i den rå-values-validator.
  // Den hører hjemme i compute-laget (buildTafPerYearOpreguleretBuildOutcome), der er eneste
  // sandhed for hvilke år der reelt opreguleres (kun år med nettobeløb ≠ 0) og som fail-closer
  // via en invariant der KUN blokerer TAF-opreguleret-PDF'en.
  it('emitterer IKKE en pre-compute satsdæknings-fejl for TAF-opreguleringens startår', () => {
    const values = makeValues({
      tafPerioder: [
        { id: 'taf-1', fra: iso('2004-01-01'), til: iso('2004-01-31'), tilstand: 'uarbejdsdygtig' },
      ],
      opgørelseLavetDen: iso('2024-01-01'),
    });

    const result = erstatningsopgoerelseValidator.validateParsed(values);

    expect(result.errors.some((error) =>
      error.message.includes('TAF opreguleret til beregningsåret kan ikke beregnes')
    )).toBe(false);
  });

  it('emitterer IKKE en pre-compute satsdæknings-fejl for TAF-opreguleringens slutår', () => {
    const values = makeValues({
      tafPerioder: [
        { id: 'taf-1', fra: iso('2026-01-01'), til: iso('2026-01-31'), tilstand: 'uarbejdsdygtig' },
      ],
      opgørelseLavetDen: iso('2027-01-01'),
    });

    const result = erstatningsopgoerelseValidator.validateParsed(values);

    expect(result.errors.some((error) =>
      error.message.includes('TAF opreguleret til beregningsåret kan ikke beregnes')
    )).toBe(false);
  });
});

// =============================================================================
// REGULERING AF OFFENTLIGE YDELSER – SATSDÆKNING (fail-closed)
// =============================================================================

describe('regulering af offentlige ydelser – satsdækning', () => {
  const makeRegulerValues = (patch: Partial<ErstatningsopgoerelseValues>): ErstatningsopgoerelseValues =>
    makeValues({
      beregnesUdFra: 'Beregningsperiode',
      regulerOffentligeYdelser: 'Ja',
      loenindkomstAnsaettelsesforhold: [],
      ...patch,
    });

  it('fanger TAF-slutår efter reguleringssatsens dækning (2027)', () => {
    const values = makeRegulerValues({
      tafBeregningsperiodeFra: iso('2028-01-01'),
      tafBeregningsperiodeTil: iso('2028-12-31'),
      tafPerioder: [
        { id: 'taf-1', fra: iso('2028-01-01'), til: iso('2028-12-31'), tilstand: 'uarbejdsdygtig' },
      ],
      offentligeYdelserRows: [{
        id: 'ydelse-1',
        fraDato: toISODateString('2028-01-01'),
        tilDato: toISODateString('2028-12-31'),
        ydelse: asAmount(1000),
        tillaeg: undefined,
        ydelsestype: 'dagpenge',
      }],
    });

    const result = erstatningsopgoerelseValidator.validateParsed(values);

    expect(result.errors).toContainEqual(expect.objectContaining({
      path: 'regulerOffentligeYdelser',
      message: 'Regulering af offentlige ydelser kan ikke beregnes, fordi der mangler reguleringssats for 2028. Der kan ikke beregnes regulering efter 2027.',
      severity: 'error',
    }));
  });

  it('giver ingen reguleringssats-fejl når både base- og slutår er inden for dækningen', () => {
    const values = makeRegulerValues({
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2024-12-31'),
      tafPerioder: [
        { id: 'taf-1', fra: iso('2024-01-01'), til: iso('2024-12-31'), tilstand: 'uarbejdsdygtig' },
      ],
      offentligeYdelserRows: [{
        id: 'ydelse-1',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-12-31'),
        ydelse: asAmount(1000),
        tillaeg: undefined,
        ydelsestype: 'dagpenge',
      }],
    });

    const result = erstatningsopgoerelseValidator.validateParsed(values);

    expect(
      result.errors.some((e) => e.path === 'regulerOffentligeYdelser' && e.message.includes('reguleringssats'))
    ).toBe(false);
  });

  it('springer reguleringssats-validering over når regulering er slået fra', () => {
    const values = makeRegulerValues({
      regulerOffentligeYdelser: 'Nej',
      tafBeregningsperiodeFra: iso('2027-01-01'),
      tafBeregningsperiodeTil: iso('2027-12-31'),
      tafPerioder: [
        { id: 'taf-1', fra: iso('2027-01-01'), til: iso('2027-12-31'), tilstand: 'uarbejdsdygtig' },
      ],
      offentligeYdelserRows: [{
        id: 'ydelse-1',
        fraDato: toISODateString('2027-01-01'),
        tilDato: toISODateString('2027-12-31'),
        ydelse: asAmount(1000),
        tillaeg: undefined,
        ydelsestype: 'dagpenge',
      }],
    });

    const result = erstatningsopgoerelseValidator.validateParsed(values);

    expect(
      result.errors.some((e) => e.path === 'regulerOffentligeYdelser')
    ).toBe(false);
  });
});

describe('SFGG validering', () => {
  it('fanger manglende valg af beregningsgrundlag for SFGG', () => {
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Ja',
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Ingen',
      },
      loenindkomstAnsaettelsesforhold: [{ ...createDefaultLoenindkomstAnsaettelsesforhold(), id: 'af-1', harOverenskomst: false, pensionPct: 0 }],
      sfggAnsaettelsesforhold: [],
    });

    expect(hasError(values, "'Sygeferiegodtgørelse beregnes ud fra' er ikke valgt")).toBe(true);
  });

  it('kræver ikke beregningsgrundlag for SFGG når TAF ikke beregnes', () => {
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Nej',
      loenindkomstAnsaettelsesforhold: [{ ...createDefaultLoenindkomstAnsaettelsesforhold(), id: 'af-1', ansatPaaSkadestidspunktet: true, harOverenskomst: false, pensionPct: 0 }],
      sfggAnsaettelsesforhold: [],
    });

    expect(hasError(values, "'Sygeferiegodtgørelse beregnes ud fra' er ikke valgt")).toBe(false);
  });

  it('kræver ikke beregningsgrundlag for SFGG når ansættelsesforholdet ikke var aktivt på skadestidspunktet', () => {
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Ja',
      loenindkomstAnsaettelsesforhold: [{ ...createDefaultLoenindkomstAnsaettelsesforhold(), id: 'af-1', ansatPaaSkadestidspunktet: false, harOverenskomst: false, pensionPct: 0 }],
      sfggAnsaettelsesforhold: [],
    });

    expect(hasError(values, "'Sygeferiegodtgørelse beregnes ud fra' er ikke valgt")).toBe(false);
  });

  it('tillader eksplicit valg af Ingen uden fejl', () => {
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Ja',
      loenindkomstAnsaettelsesforhold: [{ ...createDefaultLoenindkomstAnsaettelsesforhold(), id: 'af-1', harOverenskomst: false, pensionPct: 0 }],
      sfggAnsaettelsesforhold: [{
        ansaettelsesforholdId: 'af-1',
        sfggBeregningskilde: 'Ingen',
        sfggManuelDagssats: undefined,
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: undefined,
      }],
    });

    expect(hasError(values, "'Sygeferiegodtgørelse beregnes ud fra' er ikke valgt")).toBe(false);
  });

  // Grænsen ejes af `collectSfggReferenceperiodeIssues` (rød ring og én linje med link); validatoren
  // må ikke også melde den, ellers står samme fejl to gange i «Fejl og advarsler».
  it('overlader grænsen før første TAF-periode til referenceperiode-reglerne', () => {
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Ja',
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Ingen',
      },
      loenindkomstAnsaettelsesforhold: [{ ...createDefaultLoenindkomstAnsaettelsesforhold(), id: 'af-1', harOverenskomst: false, pensionPct: 0 }],
      tafPerioder: [
        { id: 'taf-1', fra: iso('2024-05-01'), til: iso('2024-05-31'), tilstand: 'uarbejdsdygtig' },
      ],
      sfggAnsaettelsesforhold: [{
        ansaettelsesforholdId: 'af-1',
        sfggBeregningskilde: 'Ferieloven',
        sfggManuelDagssats: undefined,
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: iso('2024-05-01'),
        sfggReferenceperiodeTil: iso('2024-05-15'),
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: undefined,
      }],
    });

    expect(hasError(values, 'før første TAF-periode')).toBe(false);
  });

  it('ignorerer skjulte referenceperiodefelter og satsvalg når SFGG beregnes manuelt', () => {
    // Felterne sfggReferenceperiodeFra/Til, sfggReferenceperiodeFravaersdageUdenLoen og
    // sfggSatsvalg er udfyldt med stale værdier fra et tidligere beregningskilde-valg.
    // Validatoren skal gate på beregningskilden og ignorere disse skjulte felter.
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Ja',
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Ingen',
      },
      loenindkomstAnsaettelsesforhold: [{ ...createDefaultLoenindkomstAnsaettelsesforhold(), id: 'af-1', harOverenskomst: false, pensionPct: 0 }],
      tafPerioder: [
        { id: 'taf-1', fra: iso('2024-05-01'), til: iso('2024-05-31'), tilstand: 'uarbejdsdygtig' },
      ],
      sfggAnsaettelsesforhold: [{
        ansaettelsesforholdId: 'af-1',
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: asAmount(500),
        sfggManuelBeloebIHenholdTil: 'Overenskomstens tabel 3.2',
        sfggManuelFoerstEfterSygeloen: 'Ja',
        sfggReferenceperiodeFra: iso('2024-05-01'),
        sfggReferenceperiodeTil: iso('2024-05-15'),
        sfggReferenceperiodeFravaersdageUdenLoen: 99,
        sfggSatsvalg: 'Faglaert-Koebenhavn',
        sfggAlleredeBetaltBeloeb: undefined,
      }],
    });

    const result = erstatningsopgoerelseValidator.validate(values);

    expect(
      result.errors.some((error) =>
        error.path.startsWith('sfggAnsaettelsesforhold[0].sfggReferenceperiode')
        || error.path === 'sfggAnsaettelsesforhold[0].sfggSatsvalg'
      )
    ).toBe(false);
    expect(result.isValid).toBe(true);
  });

  it('kræver sfggManuelDagssats når beregningskilde er manuelt angivet', () => {
    const values = makeValues({
      loenindkomstAnsaettelsesforhold: [{ ...createDefaultLoenindkomstAnsaettelsesforhold(), id: 'af-1', harOverenskomst: false, pensionPct: 0 }],
      sfggAnsaettelsesforhold: [{
        ansaettelsesforholdId: 'af-1',
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: undefined,
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: undefined,
      }],
    });

    expect(hasError(values, "'Dagssats for sygeferiegodtgørelse' er ikke angivet")).toBe(true);
  });

  it('behandler hængende privat direkte-sats-overenskomst som ferielov-spor når harOverenskomst er slået fra', () => {
    // Regressionsværn: brugeren valgte en privat differentieret direkte-sats-overenskomst
    // ('bygge-anlaeg') med SFGG-kilde 'Overenskomst' og slog derefter harOverenskomst fra;
    // overenskomst-ID'et blev hængende. resolveSfggSource behandler dette som overenskomst_ferielov
    // (referenceperiode-sporet), og validatoren skal følge samme kildeopløsning: IKKE kræve
    // satsvalg. Referenceperioden kræves heller ikke, fordi sektionen skjuler den uden aktiv overenskomst. Genudleder
    // validatoren policyen uden harOverenskomst-betingelsen, giver den selvmodsigende beskeder (satsvalg
    // krævet, referenceperiode sprunget over) i uoverensstemmelse med motoren.
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Ja',
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Ingen',
      },
      loenindkomstAnsaettelsesforhold: [{
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        id: 'af-1',
        harOverenskomst: false,
        overenskomstId: 'bygge-anlaeg',
        pensionPct: 0,
      }],
      tafPerioder: [
        { id: 'taf-1', fra: iso('2024-05-01'), til: iso('2024-05-31'), tilstand: 'uarbejdsdygtig' },
      ],
      sfggAnsaettelsesforhold: [{
        ansaettelsesforholdId: 'af-1',
        sfggBeregningskilde: 'Overenskomst',
        sfggManuelDagssats: undefined,
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: undefined,
      }],
    });

    // Intet satsvalg-krav. Referenceperioden er skjult på skærmen, så længe der ikke er en aktiv overenskomst:
    // et skjult felt er ikke udfyldt og kræves derfor ikke.
    expect(hasError(values, 'Uddannelse og arbejdssted for sygeferiegodtgørelse er ikke valgt')).toBe(false);
    expect(hasError(values, 'Referenceperiode fra-dato mangler')).toBe(false);
    // Den primære blokerende besked står stadig, fordi der ikke er en aktiv overenskomst.
    expect(hasError(values, "Sygeferiegodtgørelse beregnes ud fra overenskomst, men ansættelsesforholdet har ingen overenskomst – slå 'Overenskomst' til, eller vælg 'Ferieloven'")).toBe(true);
  });
});

// =============================================================================
// ØVRIGE KRAV
// =============================================================================

describe('øvrige krav validering', () => {
  it('fanger delvist udfyldt øvrige krav-række', () => {
    const values = makeValues({
      kravPaaOevrigeErstatningskrav: 'Ja',
      oevrigeKravPerioder: [
        { id: '1', dato: iso('2024-01-01'), udgiftTil: '', beloeb: asAmount(100) },
      ],
    });
    expect(hasError(values, "'Udgift til' er ikke udfyldt")).toBe(true);
  });

  it('behandler en tilstedeværende, men tom tekstværdi som en delvis række', () => {
    const values = makeValues({
      kravPaaOevrigeErstatningskrav: 'Ja',
      oevrigeKravPerioder: [
        { id: 'tom-tekst', dato: undefined, udgiftTil: '', beloeb: undefined },
      ],
    });

    expect(errorPathsForMessage(values, "'Udgift til' er ikke udfyldt")).toEqual(['oevrigeKravPerioder[0].udgiftTil']);
    expect(errorPathsForMessage(values, "'Beløb' er ikke udfyldt")).toEqual(['oevrigeKravPerioder[0].beloeb']);
  });

  it('bruger rækkens fælles vurdering, men bevarer én validatorfejl pr. manglende felt', () => {
    const values = makeValues({
      kravPaaOevrigeErstatningskrav: 'Ja',
      oevrigeKravPerioder: [
        { id: '1', dato: iso('2024-01-01'), udgiftTil: undefined, beloeb: undefined },
      ],
    });

    expect(oevrigeKravErrors(values)).toEqual([
      {
        path: 'oevrigeKravPerioder[0].udgiftTil',
        message: "'Udgift til' er ikke udfyldt",
        severity: 'error',
      },
      {
        path: 'oevrigeKravPerioder[0].beloeb',
        message: "'Beløb' er ikke udfyldt",
        severity: 'error',
      },
    ]);
  });

  it.each(['Nej', 'Skjul'] as const)('validerer ikke rækkerne, når kravvalget er «%s»', (kravvalg) => {
    const values = makeValues({
      kravPaaOevrigeErstatningskrav: kravvalg,
      oevrigeKravPerioder: [
        { id: '1', dato: undefined, udgiftTil: 'Medicin', beloeb: undefined },
      ],
    });
    expect(oevrigeKravErrors(values)).toEqual([]);
  });

  it('fanger negativt beløb', () => {
    const values = makeValues({
      kravPaaOevrigeErstatningskrav: 'Ja',
      oevrigeKravPerioder: [
        { id: '1', dato: iso('2024-01-01'), udgiftTil: 'Test', beloeb: asAmount(-100) },
      ],
    });
    expect(hasError(values, 'negativt')).toBe(true);
  });

  it('springer tomme rækker over', () => {
    const values = makeValues({
      oevrigeKravPerioder: [
        { id: '1', dato: undefined, udgiftTil: undefined, beloeb: undefined },
      ],
    });
    expect(hasError(values, "'Udgift til' er ikke udfyldt")).toBe(false);
  });
});

// =============================================================================
// TAF LØNUDVIKLINGSKRAV
// =============================================================================

describe('TAF lønudviklingskrav for aktiv kilde', () => {
  it('fanger manglende overenskomst ved angivet løn med overenskomstregulering', () => {
    const values = makeValues({
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(1000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Overenskomst',
        overenskomstId: undefined,
      },
    });
    expect(hasError(values, 'Overenskomst skal vælges')).toBe(true);
  });

  // Her stod en test af reglen "Løn på helligdage skal vælges". Den kunne kun blive grøn, fordi
  // fixturen satte feltet til `undefined` – en tilstand schemaet nu ikke kan producere. Reglen er derfor
  // fjernet sammen med testen; kontrakten er i stedet, at feltet ALTID bærer en konkret sats.
  it('angivet løn med overenskomstregulering har altid en konkret sats for løn på helligdage', () => {
    const angivetLoen = createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling;
    expect(loenPaaHelligdageEnum.options).toContain(angivetLoen.loenPaaHelligdage);

    const values = makeValues({
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(1000),
      eoAngivetLoenLoenudvikling: {
        ...angivetLoen,
        loenudviklingBeregningsgrundlag: 'Overenskomst',
        overenskomstId: 'some-overenskomst-id',
      },
    });
    expect(hasError(values, 'helligdage')).toBe(false);
  });

  it('kræver feriegodtgørelse ved beregningsperiode når der er indtastede lønoplysninger', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2024-12-31'),
      loenindkomstAnsaettelsesforhold: [
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          loenudviklingBeregningsgrundlag: 'Overenskomst',
          overenskomstId: 'bygge-anlaeg',
          loenPaaHelligdage: 'Almindelig løn',
          feriePct: undefined,
          indtaegtsoplysningerTableData: [
            {
              id: 'row-1',
              col0_maaned: '',
              col1_maaned: '',
              col0_uge: '',
              col1_uge: '',
              col0_dag: undefined,
              col1_dag: undefined,
              col2: asAmount(1000),
              col3: undefined,
              col4: undefined,
              col5: undefined,
            },
          ],
        },
      ],
    });

    expect(hasError(values, 'Feriegodtgørelse/-tillæg er ikke udfyldt')).toBe(true);
  });

  it('kræver ikke feriegodtgørelse ved beregningsperiode uden indtastede lønoplysninger', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2024-12-31'),
      loenindkomstAnsaettelsesforhold: [
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          loenudviklingBeregningsgrundlag: 'Overenskomst',
          overenskomstId: 'bygge-anlaeg',
          loenPaaHelligdage: 'Almindelig løn',
          feriePct: undefined,
          indtaegtsoplysningerTableData: [],
        },
      ],
    });

    expect(hasError(values, 'Feriegodtgørelse/-tillæg er ikke udfyldt')).toBe(false);
  });
});

// =============================================================================
// STANDALONE REGLER
// =============================================================================

describe('standalone regler (vedroererPeriode)', () => {
  it('fanger vedroererPeriodeFra > vedroererPeriodeTil', () => {
    const values = makeValues({
      vedroererPeriodeFra: iso('2024-02-01'),
      vedroererPeriodeTil: iso('2024-01-01'),
    });
    expect(hasError(values, 'Til-dato skal være på eller efter fra-dato')).toBe(true);
  });

  it('ingen fejl når fra == til', () => {
    const values = makeValues({
      vedroererPeriodeFra: iso('2024-01-01'),
      vedroererPeriodeTil: iso('2024-01-01'),
    });
    const result = erstatningsopgoerelseValidator.validate(values);
    const hasFraTilError = result.errors.some(
      (e) => e.path === 'vedroererPeriodeFra' && e.message.includes('Til-dato skal være på eller efter fra-dato'),
    );
    expect(hasFraTilError).toBe(false);
  });
});

// =============================================================================
// SVIE/SMERTE EKSTRA CASES
// =============================================================================

describe('svie/smerte – ekstra valideringscases', () => {
  it('springer validering over når kravPaaSvieSmerteGodtgoerelse = Nej', () => {
    const values = makeValues({
      kravPaaSvieSmerteGodtgoerelse: 'Nej',
      svieSmertePerioder: [
        { id: '1', fra: iso('2024-01-10'), til: iso('2024-01-01'), tilstand: 'sygemeldt' },
      ],
    });
    // Fra > til i perioden burde give fejl – men kun hvis beregning er aktiv
    expect(hasError(values, 'Til-dato skal være på eller efter fra-dato')).toBe(false);
  });

  it('springer validering over når tidligereSsMax = Ja', () => {
    const values = makeValues({
      kravPaaSvieSmerteGodtgoerelse: 'Ja',
      tidligereSsMax: 'Ja',
      svieSmertePerioder: [
        { id: '1', fra: undefined, til: undefined, tilstand: undefined },
      ],
    });
    // Perioden er ufuldstændig – men validering springes over ved tidligereSsMax=Ja
    expect(hasError(values, 'Fra-dato mangler')).toBe(false);
  });

  it('fanger manglende fra-dato i svie/smerte-række', () => {
    const values = makeValues({
      svieSmertePerioder: [
        { id: '1', fra: undefined, til: iso('2024-01-10'), tilstand: 'sygemeldt' },
      ],
    });
    expect(hasError(values, 'Fra-dato mangler')).toBe(true);
  });

  it('fanger manglende tilstand i svie/smerte-række', () => {
    const values = makeValues({
      svieSmertePerioder: [
        { id: '1', fra: iso('2024-01-01'), til: iso('2024-01-10'), tilstand: undefined },
      ],
    });
    expect(hasError(values, 'Tilstand mangler')).toBe(true);
  });

  it('fanger fra > til i svie/smerte-række', () => {
    const values = makeValues({
      svieSmertePerioder: [
        { id: '1', fra: iso('2024-01-10'), til: iso('2024-01-01'), tilstand: 'sygemeldt' },
      ],
    });
    expect(hasError(values, 'Til-dato skal være på eller efter fra-dato')).toBe(true);
  });
});

describe('TAF – clampede feriedage', () => {
  it('validerer løse feriedage mod den clampede TAF-periode', () => {
    const values = makeValues({
      vedroererPeriodeFra: iso('2024-01-01'),
      vedroererPeriodeTil: iso('2024-01-05'),
      tafPerioder: [
        { id: 'taf-1', fra: iso('2024-01-01'), til: iso('2024-01-10'), tilstand: 'uarbejdsdygtig', loseFeriedage: 5 },
      ],
      loenindkomstAnsaettelsesforhold: [
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          loenudviklingBeregningsgrundlag: 'Ingen',
        },
      ],
      tafBeregningsperiodeFra: iso('2023-01-01'),
      tafBeregningsperiodeTil: iso('2023-12-31'),
    });

    const result = erstatningsopgoerelseValidator.validate(values);
    expect(
      result.errors.some((error) =>
        error.path === 'tafPerioder[0].loseFeriedage' &&
        error.message === 'Løse ferie-/feriefridage overstiger mulige arbejdsdage i den del af perioden, der indgår i opgørelsen (01-01-2024 - 05-01-2024, maksimalt 4)'
      )
    ).toBe(true);
  });

  it('ignorerer løse feriedage når en ellers gyldig TAF-periode clampes helt bort', () => {
    const values = makeValues({
      vedroererPeriodeFra: iso('2024-01-01'),
      vedroererPeriodeTil: iso('2024-01-05'),
      tafPerioder: [
        { id: 'taf-1', fra: iso('2024-01-10'), til: iso('2024-01-12'), tilstand: 'uarbejdsdygtig', loseFeriedage: 5 },
      ],
      loenindkomstAnsaettelsesforhold: [
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          loenudviklingBeregningsgrundlag: 'Ingen',
        },
      ],
      tafBeregningsperiodeFra: iso('2023-01-01'),
      tafBeregningsperiodeTil: iso('2023-12-31'),
    });

    const result = erstatningsopgoerelseValidator.validate(values);
    expect(
      result.errors.some((error) => error.path === 'tafPerioder[0].loseFeriedage')
    ).toBe(false);
  });

  it('validerer løse feriedage mod midlertidig EET-clamp for skader før 16-06-2011', () => {
    const unclampedBreakdown = calculateTafArbejdsdageBreakdown(
      iso('2010-01-01'),
      iso('2011-12-31'),
      [],
      9999,
      { kind: 'taf' }
    );
    const clampedBreakdown = calculateTafArbejdsdageBreakdown(
      iso('2010-01-01'),
      iso('2011-06-30'),
      [],
      9999,
      { kind: 'taf' }
    );
    expect(unclampedBreakdown).not.toBeNull();
    expect(clampedBreakdown).not.toBeNull();
    const loseFeriedageWithinRawRange = (clampedBreakdown?.loseFeriedage ?? 0) + 1;
    expect(loseFeriedageWithinRawRange).toBeLessThanOrEqual(unclampedBreakdown?.loseFeriedage ?? 0);

    const values = makeValues({
      tafPerioder: [
        { id: 'taf-1', fra: iso('2010-01-01'), til: iso('2011-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: loseFeriedageWithinRawRange },
      ],
      midlertidigtEETAfgorelse: 'Ja',
      midlertidigEETVirkningsdato: iso('2011-07-01'),
      loenindkomstAnsaettelsesforhold: [
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          loenudviklingBeregningsgrundlag: 'Ingen',
        },
      ],
      tafBeregningsperiodeFra: iso('2009-01-01'),
      tafBeregningsperiodeTil: iso('2009-12-31'),
    });

    const resultWithoutSkadedatoClamp = erstatningsopgoerelseValidator.validateParsed(values);
    expect(
      resultWithoutSkadedatoClamp.errors.some((error) => error.path === 'tafPerioder[0].loseFeriedage')
    ).toBe(false);

    const resultWithSkadedatoClamp = erstatningsopgoerelseValidator.validateParsed(values, {
      skadedatoISO: iso('2010-01-01'),
    });

    expect(
      resultWithSkadedatoClamp.errors.some((error) =>
        error.path === 'tafPerioder[0].loseFeriedage' &&
        error.message.startsWith('Løse ferie-/feriefridage overstiger mulige arbejdsdage i den del af perioden, der indgår i opgørelsen (01-01-2010 - 30-06-2011, maksimalt ')
      )
    ).toBe(true);
  });
});

// =============================================================================
// TAF – EKSTRA CASES
// =============================================================================

describe('TAF – fanger manglende fra-dato alene', () => {
  it('fanger manglende fra-dato med til-dato til stede', () => {
    const values = makeValues({
      tafPerioder: [
        { id: '1', fra: undefined, til: iso('2024-01-31'), tilstand: 'uarbejdsdygtig' },
      ],
    });
    expect(hasError(values, 'Fra-dato er ikke angivet')).toBe(true);
  });

  it('melder en række med kun løse feriedage som én mangel', () => {
    const values = makeValues({
      tafPerioder: [
        { id: '1', fra: undefined, til: undefined, tilstand: 'uarbejdsdygtig', loseFeriedage: 3 },
      ],
    });
    expect(hasError(values, 'Fra- og til-dato er ikke angivet')).toBe(true);
    expect(hasError(values, 'Til-dato er ikke angivet')).toBe(false);
  });
});

// =============================================================================
// BEREGNES UD FRA
// =============================================================================

describe('validateBeregnesUdFra', () => {
  it('fanger manglende dagsløn ved "Angivet dagsløn"', () => {
    const values = makeValues({
      beregnesUdFra: 'Angivet dagsløn',
      dagsloenenUdgoer: undefined,
    });
    expect(hasError(values, 'Dagsløn skal udfyldes')).toBe(true);
  });

  it('ingen fejl ved udfyldt dagsløn (TAF slået fra)', () => {
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Nej',
      beregnesUdFra: 'Angivet dagsløn',
      dagsloenenUdgoer: asAmount(500),
    });
    expect(hasError(values, 'Dagsløn skal udfyldes')).toBe(false);
  });

  it('fanger manglende til-dato i beregningsperiode', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: undefined,
    });
    expect(hasError(values, 'Der mangler indtastninger i perioden til beregning af før-løn')).toBe(true);
  });

  it('fanger beregningsperiode fra > til', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-06-01'),
      tafBeregningsperiodeTil: iso('2024-01-01'),
    });
    expect(hasError(values, 'Til-dato skal være på eller efter fra-dato')).toBe(true);
  });

  it('ingen fejl ved beregningsperiode fra == til', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2024-01-01'),
    });
    expect(hasError(values, 'Til-dato skal være på eller efter fra-dato')).toBe(false);
  });
});

// =============================================================================
// LØNUDVIKLING KONSISTENS (validateLoenudviklingKonsistens)
// =============================================================================

describe('validateLoenudviklingKonsistens', () => {
  const makeAF = (overrides: Record<string, unknown> = {}) => ({
    ...createDefaultLoenindkomstAnsaettelsesforhold(),
    ...overrides,
  });

  it('ingen fejl med ét ansættelsesforhold (enkelt-AF kræver ingen konsistens)', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2024-12-31'),
      loenindkomstAnsaettelsesforhold: [
        makeAF({ loenudviklingBeregningsgrundlag: 'Overenskomst', overenskomstId: 'bygge-anlaeg', loenPaaHelligdage: 'Almindelig løn' }),
      ],
    });
    expect(hasError(values, 'ens på tværs af ansættelsesforhold')).toBe(false);
  });

  it('tillader forskelligt beregningsgrundlag på tværs af AF', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2024-12-31'),
      loenindkomstAnsaettelsesforhold: [
        makeAF({ loenudviklingBeregningsgrundlag: 'Overenskomst', overenskomstId: 'bygge-anlaeg', loenPaaHelligdage: 'Almindelig løn' }),
        makeAF({ loenudviklingBeregningsgrundlag: 'Statistik', loenudviklingStatistikModel: 'DA/LO', loenPaaHelligdage: 'Almindelig løn' }),
      ],
    });
    expect(hasError(values, 'Lønudviklingsgrundlag skal være ens')).toBe(false);
  });

  it('tillader uens overenskomst på tværs af AF', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2024-12-31'),
      loenindkomstAnsaettelsesforhold: [
        makeAF({ loenudviklingBeregningsgrundlag: 'Overenskomst', overenskomstId: 'bygge-anlaeg', loenPaaHelligdage: 'Almindelig løn' }),
        makeAF({ loenudviklingBeregningsgrundlag: 'Overenskomst', overenskomstId: 'handel', loenPaaHelligdage: 'Almindelig løn' }),
      ],
    });
    expect(hasError(values, 'Overenskomst skal være ens')).toBe(false);
  });

  it('tillader uens statistikmodel på tværs af AF', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2024-12-31'),
      loenindkomstAnsaettelsesforhold: [
        makeAF({ loenudviklingBeregningsgrundlag: 'Statistik', loenudviklingStatistikModel: 'DA/LO' }),
        makeAF({ loenudviklingBeregningsgrundlag: 'Statistik', loenudviklingStatistikModel: 'KL-gruppen' }),
      ],
    });
    expect(hasError(values, 'Statistikmodel skal være ens')).toBe(false);
  });

  it('ingen fejl når alle AF har samme beregningsgrundlag og overenskomst', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2024-12-31'),
      loenindkomstAnsaettelsesforhold: [
        makeAF({ loenudviklingBeregningsgrundlag: 'Overenskomst', overenskomstId: 'bygge-anlaeg', loenPaaHelligdage: 'Almindelig løn' }),
        makeAF({ loenudviklingBeregningsgrundlag: 'Overenskomst', overenskomstId: 'bygge-anlaeg', loenPaaHelligdage: 'Almindelig løn' }),
      ],
    });
    expect(hasError(values, 'ens på tværs af ansættelsesforhold')).toBe(false);
  });
});

// =============================================================================
// LØNUDVIKLING KRAV FOR AKTIV KILDE (validateLoenudviklingsKravForAktivKilde)
// =============================================================================

describe('validateLoenudviklingsKravForAktivKilde – Statistik og KRL', () => {
  it.each([
    ['Angivet månedsløn', 'månedsløn'],
    ['Angivet dagsløn', 'dagsløn'],
  ] as const)('fanger manglende dato for aktiv %s', (beregnesUdFra, loenLabel) => {
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Ja',
      beregnesUdFra,
      maanedsloenenUdgoer: beregnesUdFra === 'Angivet månedsløn' ? asAmount(30000) : undefined,
      dagsloenenUdgoer: beregnesUdFra === 'Angivet dagsløn' ? asAmount(1000) : undefined,
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Overenskomst',
        overenskomstId: 'kl-overenskomst',
      },
    });

    expect(hasError(values, `Datoen for den angivne ${loenLabel} skal udfyldes`, {
      stamdataContext: { skadedato: undefined, skadestype: undefined },
    })).toBe(true);
  });

  it('accepterer Stamdatas dato som fælles basis for aktiv lønregulering', () => {
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Ja',
      beregnesUdFra: 'Angivet dagsløn',
      dagsloenenUdgoer: asAmount(1000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Overenskomst',
        overenskomstId: 'kl-overenskomst',
      },
    });

    expect(hasError(values, 'Datoen for den angivne dagsløn skal udfyldes', {
      stamdataContext: { skadedato: undefined, skadestype: undefined },
    })).toBe(true);
    expect(erstatningsopgoerelseValidator.validateParsed(values, {
      skadedatoISO: iso('2022-01-01'),
      stamdataContext: { skadedato: iso('2022-01-01'), skadestype: undefined },
    }).errors)
      .not.toContainEqual(expect.objectContaining({
        path: 'eoAngivetLoenLoenudvikling.angivetDagsloenOpreguleresFraDato',
        message: 'Datoen for den angivne dagsløn skal udfyldes, når skadedatoen ikke er udfyldt',
      }));
  });

  it('kræver ikke en reguleringsdato, når lønudvikling er Ingen', () => {
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Ja',
      beregnesUdFra: 'Angivet dagsløn',
      dagsloenenUdgoer: asAmount(1000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Ingen',
      },
    });

    expect(hasError(values, 'Datoen for den angivne dagsløn skal udfyldes')).toBe(false);
  });

  it('fanger manglende statistikmodel ved grundlag=Statistik', () => {
    const values = makeValues({
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Statistik',
        loenudviklingStatistikModel: undefined,
      },
    });
    expect(hasError(values, 'Statistisk beregningsmodel skal vælges')).toBe(true);
  });

  it('accepterer ASL-årslønsmaksimum som gyldig statistikmodel', () => {
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Nej',
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Statistik',
        loenudviklingStatistikModel: 'ASL-årslønsmaksimum',
      },
    });

    expect(hasError(values, 'Statistisk beregningsmodel skal vælges')).toBe(false);
  });

  it('fanger ASL-årslønsmaksimum-regulering før første tilgængelige indeksår', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2004-01-01'),
      tafBeregningsperiodeTil: iso('2004-01-31'),
      loenindkomstAnsaettelsesforhold: [
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          loenudviklingBeregningsgrundlag: 'Statistik',
          loenudviklingStatistikModel: 'ASL-årslønsmaksimum',
        },
      ],
    });

    const result = erstatningsopgoerelseValidator.validateParsed(values);

    expect(result.errors).toContainEqual(expect.objectContaining({
      path: 'tafBeregningsperiodeTil',
      message: expect.stringContaining('ligger før den første sats i ASL-årslønsmaksimum, som er fra 01-01-2005'),
      severity: 'error',
    }));
  });

  it('fanger ASL-årslønsmaksimum-regulering efter sidste tilgængelige indeksår', () => {
    // Modstykke til før-første-år-testen: en TAF-periode i året efter ASL-tabellens
    // sidste år har intet indeks. Motoren slår eksakt år op (ingen carry-forward), så
    // det SKAL fanges af den blokerende dæknings-validering – ikke ende som en tavs
    // runtime_exception i compute-motoren.
    const maxYear = Math.max(...Object.keys(aarsloenAslMax).map(Number));
    const efterMax = maxYear + 1;
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso(`${efterMax}-01-01`),
      tafBeregningsperiodeTil: iso(`${efterMax}-01-31`),
      loenindkomstAnsaettelsesforhold: [
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          loenudviklingBeregningsgrundlag: 'Statistik',
          loenudviklingStatistikModel: 'ASL-årslønsmaksimum',
        },
      ],
    });

    const result = erstatningsopgoerelseValidator.validateParsed(values);

    expect(result.errors).toContainEqual(expect.objectContaining({
      path: 'tafBeregningsperiodeTil',
      message: expect.stringContaining(`ASL-maks-sats mangler for ${efterMax}`),
      severity: 'error',
    }));
  });

  it('fanger manglende KRL satstabel ved grundlag=KRL satstabel', () => {
    const values = makeValues({
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'KRL satstabel',
        loenudviklingKRLSatstabel: undefined,
      },
    });
    expect(hasError(values, 'KRL satstabel skal vælges')).toBe(true);
  });

  it('fanger anciennitetstillæg på beregningsperiodens udløb', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2024-01-31'),
      loenindkomstAnsaettelsesforhold: [
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          loenudviklingBeregningsgrundlag: 'Overenskomst',
          overenskomstId: 'bygge-anlaeg',
          loenPaaHelligdage: 'Almindelig løn',
          feriePct: 12.5,
          harAnciennitetstillaegEfterSkadedatoen: true,
          anciennitetstillaegDato: iso('2024-01-31'),
          anciennitetstillaegSats: asAmount(1000),
          anciennitetstillaegSatsAngivesPer: 'Måned',
        },
      ],
    });

    const result = erstatningsopgoerelseValidator.validateParsed(values, { skadedatoISO: iso('2024-01-01') });

    expect(result.errors).toContainEqual(expect.objectContaining({
      path: 'loenindkomstAnsaettelsesforhold[0].anciennitetstillaegDato',
      message: expect.stringContaining('efter beregningsperiodens udløb (31-01-2024)'),
      severity: 'error',
    }));
  });

  it('fanger statistikregulering efter datagrundlagets seneste dato', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2026-10-01'),
      loenindkomstAnsaettelsesforhold: [
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          loenudviklingBeregningsgrundlag: 'Statistik',
          loenudviklingStatistikModel: 'ILON12 (Danmarks Statistik)',
        },
      ],
    });

    const result = erstatningsopgoerelseValidator.validateParsed(values);

    expect(result.errors).toContainEqual(expect.objectContaining({
      path: 'tafBeregningsperiodeTil',
      message: expect.stringContaining('har kun satser, der dækker til og med 30-09-2026'),
      severity: 'error',
    }));
  });

  it('fanger KRL-regulering efter datagrundlagets seneste dato', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2026-10-01'),
      loenindkomstAnsaettelsesforhold: [
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          loenudviklingBeregningsgrundlag: 'KRL satstabel',
          loenudviklingKRLSatstabel: 'KTO (kommuner)',
        },
      ],
    });

    const result = erstatningsopgoerelseValidator.validateParsed(values);

    expect(result.errors).toContainEqual(expect.objectContaining({
      path: 'tafBeregningsperiodeTil',
      message: expect.stringContaining('har kun satser, der dækker til og med 30-09-2026'),
      severity: 'error',
    }));
  });

  it('fanger KL-lønaftaler-regulering efter datagrundlagets seneste dato', () => {
    // KL-lønaftalerne dækker til 31-03-2027 (nyeste sats + 6 mdr − 1 dag). Bindes via samme
    // delte kilde-opslag (resolveKildeReguleringsIntervalIso) som statistik/KRL ovenfor, så
    // validatorens "efter sidste sats"-grænse deler kilde med row-gaten (R4).
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2024-01-01'),
      tafBeregningsperiodeTil: iso('2027-04-01'),
      loenindkomstAnsaettelsesforhold: [
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          loenudviklingBeregningsgrundlag: 'KL-lønaftaler',
        },
      ],
    });

    const result = erstatningsopgoerelseValidator.validateParsed(values);

    expect(result.errors).toContainEqual(expect.objectContaining({
      path: 'tafBeregningsperiodeTil',
      message: expect.stringContaining('har kun satser, der dækker til og med 31-03-2027'),
      severity: 'error',
    }));
  });

  it('fanger manglende manuel reguleringsrække ved grundlag=Manuelt angivet', () => {
    const values = makeValues({
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Manuelt angivet',
        loenudviklingManuelTableData: [],
      },
    });
    expect(hasError(values, 'Mindst én manuel reguleringsrække')).toBe(true);
  });

  it('fanger manglende grundløn på manuel reguleringsrække', () => {
    const values = makeValues({
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Manuelt angivet',
        loenudviklingManuelTableData: [
          { id: 'row-1', dato: toISODateString('2024-01-01'), grundloen: undefined, feriepenge: undefined, shSoSats: undefined, fritvalg: undefined, agPension: undefined },
        ],
      },
    });
    expect(hasError(values, 'Grundløn skal udfyldes')).toBe(true);
  });

  it('fanger nul i grundløn på manuel reguleringsrække', () => {
    const values = makeValues({
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Manuelt angivet',
        loenudviklingManuelTableData: [
          { id: 'row-1', dato: toISODateString('2024-01-01'), grundloen: asAmount(0), feriepenge: undefined, shSoSats: undefined, fritvalg: undefined, agPension: undefined },
        ],
      },
    });
    expect(hasError(values, 'Grundløn skal være større end 0')).toBe(true);
  });

  it('validerer manuel reguleringsrække i Beløb-tilstand uden skjult feriePct-krav', () => {
    const loenoplysningsRow = {
      id: 'row-1',
      col0_maaned: '',
      col1_maaned: '',
      col0_uge: '',
      col1_uge: '',
      col0_dag: undefined,
      col1_dag: undefined,
      col2: asAmount(1000),
      col3: undefined,
      col4: undefined,
      col5: undefined,
    };
    const makeBeloebManual = (
      grundloen: ReturnType<typeof asAmount> | undefined,
      options?: Readonly<{ feriePct?: number; medLoenoplysninger?: boolean }>
    ): ErstatningsopgoerelseValues =>
      makeValues({
        beregnesUdFra: 'Beregningsperiode',
        tafBeregningsperiodeFra: iso('2023-01-01'),
        tafBeregningsperiodeTil: iso('2023-12-31'),
        loenindkomstAnsaettelsesforhold: [
          {
            ...createDefaultLoenindkomstAnsaettelsesforhold(),
            id: 'af-1',
            tillaegAngivesSom: 'beloeb',
            feriePct: options?.feriePct,
            loenudviklingBeregningsgrundlag: 'Manuelt angivet',
            loenudviklingManuelTableData: [
              { id: 'base', dato: toISODateString('2023-01-01'), grundloen, feriepenge: 12.5, shSoSats: undefined, fritvalg: undefined, agPension: undefined },
            ],
            indtaegtsoplysningerTableData: options?.medLoenoplysninger ? [loenoplysningsRow] : [],
          },
        ],
      });

    // Udfyldt grundløn: ingen top-satsfejl, selv om skjult feriePct ikke er udfyldt.
    const okValues = makeBeloebManual(asAmount(30000), { medLoenoplysninger: true });
    expect(hasError(okValues, 'Grundløn skal udfyldes')).toBe(false);
    expect(hasError(okValues, 'Feriegodtgørelse/-tillæg er ikke udfyldt')).toBe(false);

    // Manglende grundløn: fanges også i Beløb-tilstand.
    expect(hasError(makeBeloebManual(undefined), 'Grundløn skal udfyldes')).toBe(true);

    // Skjult feriePct er ikke et krav i Beløb-tilstand; relevante satser hentes fra første
    // manuelle tabelrække.
    expect(hasError(makeBeloebManual(asAmount(30000), { medLoenoplysninger: true }), 'Feriegodtgørelse/-tillæg er ikke udfyldt')).toBe(false);
    expect(hasError(makeBeloebManual(asAmount(30000), { medLoenoplysninger: false }), 'Feriegodtgørelse/-tillæg er ikke udfyldt')).toBe(false);
  });

  it('kræver dato på alle aktive manuelle reguleringsrækker efter basisrækken', () => {
    const makeManualMedRaekke = (
      row: ErstatningsopgoerelseValues['eoAngivetLoenLoenudvikling']['loenudviklingManuelTableData'][number]
    ): ErstatningsopgoerelseValues => makeValues({
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Manuelt angivet',
        loenudviklingManuelTableData: [
          // Basisrækken har låst dato (= reguleringsdatoen) og er undtaget dato-kravet.
          { id: 'base', dato: undefined, grundloen: asAmount(30000), feriepenge: undefined, shSoSats: undefined, fritvalg: undefined, agPension: undefined },
          row,
        ],
      },
    });

    // Række med grundløn men uden dato ville ellers blive droppet stille af motoren
    // (reguleringen udebliver) – den SKAL blokeres.
    expect(hasError(
      makeManualMedRaekke({ id: 'no-date', dato: undefined, grundloen: asAmount(32000), feriepenge: undefined, shSoSats: undefined, fritvalg: undefined, agPension: undefined }),
      'Dato skal udfyldes på alle manuelle reguleringsrækker'
    )).toBe(true);

    expect(hasError(
      makeManualMedRaekke({ id: 'with-date', dato: toISODateString('2025-01-01'), grundloen: asAmount(32000), feriepenge: undefined, shSoSats: undefined, fritvalg: undefined, agPension: undefined }),
      'Dato skal udfyldes på alle manuelle reguleringsrækker'
    )).toBe(false);
  });

  it('tillader manuel procentsats uden ekstra reguleringsrækker', () => {
    const values = makeValues({
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Manuel procentsats',
        loenudviklingManuelProcentsatsTableData: [
          { id: 'base', dato: undefined, procent: 0 },
        ],
      },
    });

    expect(hasError(values, 'manuel procentsats')).toBe(false);
  });

  it('fanger delvist udfyldte manuelle procentsatsrækker', () => {
    const makeManualProcentsats = (
      row: ErstatningsopgoerelseValues['eoAngivetLoenLoenudvikling']['loenudviklingManuelProcentsatsTableData'][number]
    ): ErstatningsopgoerelseValues => makeValues({
      beregnesUdFra: 'Angivet månedsløn',
      maanedsloenenUdgoer: asAmount(30000),
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Manuel procentsats',
        loenudviklingManuelProcentsatsTableData: [
          { id: 'base', dato: undefined, procent: 0 },
          row,
        ],
      },
    });

    expect(hasError(makeManualProcentsats({ id: 'missing-date', dato: undefined, procent: 10 }), 'Dato skal udfyldes')).toBe(true);
    expect(hasError(makeManualProcentsats({ id: 'missing-pct', dato: toISODateString('2025-01-01'), procent: undefined }), 'Procent skal udfyldes')).toBe(true);
    expect(hasError(makeManualProcentsats({ id: 'ok', dato: toISODateString('2025-01-01'), procent: 10 }), 'procentsatsrækker')).toBe(false);
  });

  it.each(['Manuelt angivet', 'Manuel procentsats'] as const)(
    'kræver dato strengt efter den låste basisdato for %s',
    (basis) => {
      const initial = createErstatningsopgoerelseInitialValues();
      const values = makeValues({
        beregnesUdFra: 'Angivet månedsløn',
        maanedsloenenUdgoer: asAmount(30000),
        angivetMaanedsloenOpreguleresFraDato: iso('2024-01-01'),
        eoAngivetLoenLoenudvikling: {
          ...initial.eoAngivetLoenLoenudvikling,
          loenudviklingBeregningsgrundlag: basis,
          loenudviklingManuelTableData: [
            { id: 'base', dato: undefined, grundloen: asAmount(30000), feriepenge: 12.5, shSoSats: 0, fritvalg: 0, agPension: 0 },
            { id: 'lig', dato: iso('2024-01-01'), grundloen: asAmount(31000), feriepenge: 12.5, shSoSats: 0, fritvalg: 0, agPension: 0 },
          ],
          loenudviklingManuelProcentsatsTableData: [
            { id: 'base', dato: undefined, procent: 0 },
            { id: 'lig', dato: iso('2024-01-01'), procent: 2.5 },
          ],
        },
      });

      expect(hasError(
        values,
        'Datoen skal være senere end datoen i den låste første række (01-01-2024)'
      )).toBe(true);
    }
  );

  it('tillader særskilt startdato for regulering pr. ansættelsesforhold', () => {
    const values = makeValues({
      beregnesUdFra: 'Beregningsperiode',
      tafBeregningsperiodeFra: iso('2023-01-01'),
      tafBeregningsperiodeTil: iso('2023-12-31'),
      loenindkomstAnsaettelsesforhold: [
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          id: 'af-1',
          loenudviklingBeregningsgrundlag: 'Overenskomst',
          overenskomstId: 'bygge-anlaeg',
          loenPaaHelligdage: 'Almindelig løn',
          saerligFraDatoRegulering: iso('2024-01-01'),
        },
        {
          ...createDefaultLoenindkomstAnsaettelsesforhold(),
          id: 'af-2',
          loenudviklingBeregningsgrundlag: 'Overenskomst',
          overenskomstId: 'bygge-anlaeg',
          loenPaaHelligdage: 'Almindelig løn',
          saerligFraDatoRegulering: iso('2024-02-01'),
        },
      ],
    });

    expect(hasError(values, 'Startdato for regulering skal være ens')).toBe(false);
  });

  it('ingen fejl ved grundlag=Ingen (springes over)', () => {
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Nej',
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
        loenudviklingBeregningsgrundlag: 'Ingen',
      },
    });
    expect(hasError(values, 'skal vælges')).toBe(false);
  });
});

// =============================================================================
// ØVRIGE KRAV – EKSTRA CASES
// =============================================================================

describe('øvrige krav – ekstra valideringscases', () => {
  it('godtager en række uden dato – datoen er valgfri', () => {
    const values = makeValues({
      kravPaaOevrigeErstatningskrav: 'Ja',
      oevrigeKravPerioder: [
        { id: '1', dato: undefined, udgiftTil: 'Transport', beloeb: asAmount(500) },
      ],
    });
    expect(oevrigeKravErrors(values)).toEqual([]);
  });

  it('fanger manglende beloeb med dato og udgiftTil til stede', () => {
    const values = makeValues({
      kravPaaOevrigeErstatningskrav: 'Ja',
      oevrigeKravPerioder: [
        { id: '1', dato: iso('2024-01-01'), udgiftTil: 'Transport', beloeb: undefined },
      ],
    });
    expect(hasError(values, "'Beløb' er ikke udfyldt")).toBe(true);
  });
});

// =============================================================================
// SAMLET
// =============================================================================

describe('samlet validering', () => {
  it('er valid med default-værdier når TAF er slået fra', () => {
    const values = makeValues({ kravPaaTabtArbejdsfortjeneste: 'Nej' });
    expect(isValid(values)).toBe(true);
  });

  it('default-værdier med TAF giver fejl pga. manglende beregningsperiode', () => {
    const values = makeValues({});
    expect(hasError(values, 'Der mangler indtastninger i perioden til beregning af før-løn')).toBe(true);
  });

  it('er valid med komplet svie/smerte (TAF slået fra)', () => {
    const values = makeValues({
      kravPaaTabtArbejdsfortjeneste: 'Nej',
      svieSmertePerioder: [
        { id: '1', fra: iso('2024-01-01'), til: iso('2024-01-10'), tilstand: 'sygemeldt' },
      ],
      vedroererPeriodeFra: iso('2024-01-01'),
      vedroererPeriodeTil: iso('2024-01-31'),
      svieSmerteSatserAar: 2024,
      svieSmerteDelvisSygemeldingSats: 'fuld',
    });
    expect(isValid(values)).toBe(true);
  });
});
