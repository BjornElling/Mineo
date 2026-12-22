import {
  assessPeriodeDatoMangler,
  buildPeriodeRaekkeNavn,
  buildTafLoseFeriedageMaxMessage,
  harTafPeriodeIngenArbejdsdage,
  resolveTafLoseFeriedageMaksimum,
} from '../../../domain/erstatningsopgoerelse/validation/tafRowRules';
import { toISODateString } from '../../../types/branded';

const iso = (value: string) => toISODateString(value);

describe('buildPeriodeRaekkeNavn', () => {
  it('navngiver en helt tom række uden datoer eller løse feriedage', () => {
    expect(buildPeriodeRaekkeNavn('TAF-perioden', {})).toBe('TAF-perioden uden datoer');
  });

  it('navngiver dato- og løse-feriedage-partitionerne', () => {
    expect(buildPeriodeRaekkeNavn('Ferieperioden', { fra: iso('2024-01-01'), til: iso('2024-01-31') })).toBe('Ferieperioden 01-01-2024 - 31-01-2024');
    expect(buildPeriodeRaekkeNavn('TAF-perioden', { fra: iso('2024-01-01') })).toBe('TAF-perioden fra 01-01-2024');
    expect(buildPeriodeRaekkeNavn('TAF-perioden', { til: iso('2024-01-31') })).toBe('TAF-perioden til 31-01-2024');
    expect(buildPeriodeRaekkeNavn('TAF-perioden', { loseFeriedage: 1 })).toBe('TAF-perioden med 1 løs ferie-/feriefridag');
    expect(buildPeriodeRaekkeNavn('TAF-perioden', { loseFeriedage: 2 })).toBe('TAF-perioden med 2 løse ferie-/feriefridage');
  });
});

describe('TAF-rækkens direkte regler', () => {
  it('bygger max-beskeden og finder maksimum for løse feriedage', () => {
    const row = { id: 'taf-1', fra: iso('2024-01-08'), til: iso('2024-01-12'), tilstand: 'uarbejdsdygtig' as const, loseFeriedage: 6 };
    const values = {
      ferieperioder: [],
      vedroererPeriodeFra: iso('2024-01-01'),
      vedroererPeriodeTil: iso('2024-01-31'),
    };

    const overskridelse = resolveTafLoseFeriedageMaksimum(row, values, iso('2024-01-01'));
    expect(overskridelse).toEqual({ maksimum: 5 });
    expect(buildTafLoseFeriedageMaxMessage({ maksimum: 5 })).toBe('Løse ferie-/feriefridage overstiger mulige arbejdsdage i perioden (maksimalt 5)');
  });

  it('navngiver den talte del, når erstatningsperioden afgrænser rækken', () => {
    // Sagen: TAF 01-01-2024 – 05-01-2024 med to løse dage; erstatningsperioden er kun fredag 05-01-2024.
    const row = { id: 'taf-1', fra: iso('2024-01-01'), til: iso('2024-01-05'), tilstand: 'uarbejdsdygtig' as const, loseFeriedage: 2 };
    const values = { ferieperioder: [], vedroererPeriodeFra: iso('2024-01-05'), vedroererPeriodeTil: iso('2024-01-05') };

    const overskridelse = resolveTafLoseFeriedageMaksimum(row, values, iso('2024-01-01'));
    expect(overskridelse).toEqual({ maksimum: 1, talteDel: { fra: iso('2024-01-05'), til: iso('2024-01-05') } });
    expect(buildTafLoseFeriedageMaxMessage(overskridelse!)).toBe(
      'Løse ferie-/feriefridage overstiger mulige arbejdsdage i den del af perioden, der indgår i opgørelsen '
        + '(05-01-2024 - 05-01-2024, maksimalt 1)',
    );
  });

  it('navngiver den talte del, når en afskæring afgrænser rækken', () => {
    const row = { id: 'taf-1', fra: iso('2024-01-08'), til: iso('2024-01-19'), tilstand: 'uarbejdsdygtig' as const, loseFeriedage: 9 };
    const values = {
      ferieperioder: [],
      vedroererPeriodeFra: iso('2024-01-01'),
      vedroererPeriodeTil: iso('2024-01-31'),
      differencekravDato: iso('2024-01-13'),
    };

    expect(resolveTafLoseFeriedageMaksimum(row, values, iso('2024-01-01'))).toEqual({
      maksimum: 5,
      talteDel: { fra: iso('2024-01-08'), til: iso('2024-01-12') },
    });
  });

  it('returnerer ingen maksimumsfejl for tom, ugyldig eller gyldig størrelse', () => {
    const values = { ferieperioder: [], vedroererPeriodeFra: iso('2024-01-01'), vedroererPeriodeTil: iso('2024-01-31') };

    expect(resolveTafLoseFeriedageMaksimum({ id: 'tom', fra: iso('2024-01-08'), til: iso('2024-01-12'), tilstand: 'uarbejdsdygtig' as const, loseFeriedage: undefined }, values, undefined)).toBeUndefined();
    expect(resolveTafLoseFeriedageMaksimum({ id: 'ugyldig', fra: iso('2024-02-01'), til: iso('2024-01-31'), tilstand: 'uarbejdsdygtig' as const, loseFeriedage: 2 }, values, undefined)).toBeUndefined();
    expect(resolveTafLoseFeriedageMaksimum({ id: 'gyldig', fra: iso('2024-01-08'), til: iso('2024-01-12'), tilstand: 'uarbejdsdygtig' as const, loseFeriedage: 2 }, values, undefined)).toBeUndefined();
  });

  it('skelner mellem weekend, hverdag og manglende clamp', () => {
    expect(harTafPeriodeIngenArbejdsdage(null)).toBe(false);
    expect(harTafPeriodeIngenArbejdsdage({ fra: iso('2024-01-06'), til: iso('2024-01-07') })).toBe(true);
    expect(harTafPeriodeIngenArbejdsdage({ fra: iso('2024-01-08'), til: iso('2024-01-08') })).toBe(false);
  });

  it('samler manglende fra- og til-datoer i den rigtige celle', () => {
    expect(assessPeriodeDatoMangler(true, true)).toBeUndefined();
    expect(assessPeriodeDatoMangler(false, false)).toEqual({ message: 'Fra- og til-dato er ikke angivet', field: 'fra' });
    expect(assessPeriodeDatoMangler(true, false)).toEqual({ message: 'Til-dato er ikke angivet', field: 'til' });
    expect(assessPeriodeDatoMangler(false, true)).toEqual({ message: 'Fra-dato er ikke angivet', field: 'fra' });
  });
});
