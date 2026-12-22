import { createDefaultLoenindkomstAnsaettelsesforhold } from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { anvendtFeriesats } from '../../../domain/erstatningsopgoerelse/helpers/loenpakke';
import {
  laeggesSjetteFerieugeTil,
  resolveRetTilSjetteFerieuge,
  resolveSjetteFerieugeIndeholdtTekst,
} from '../../../domain/erstatningsopgoerelse/helpers/retTilSjetteFerieuge';
import type { LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';

const job = (patch: Partial<LoenindkomstAnsaettelsesforhold>): LoenindkomstAnsaettelsesforhold => ({
  ...createDefaultLoenindkomstAnsaettelsesforhold(),
  harOverenskomst: true, fuldLoenUnderFerie: 'Ja', loenPaaHelligdage: 'Almindelig løn', tillaegAngivesSom: 'procent', ...patch,
});

describe('resolveRetTilSjetteFerieuge', () => {
  it('følger «Overenskomst», så længe brugeren ikke har valgt', () => {
    expect(resolveRetTilSjetteFerieuge({ fuldLoenUnderFerie: 'Ja', harOverenskomst: true, retTilSjetteFerieuge: undefined })).toBe('Ja');
    expect(resolveRetTilSjetteFerieuge({ fuldLoenUnderFerie: 'Ja', harOverenskomst: false, retTilSjetteFerieuge: undefined })).toBe('Nej');
  });

  it('lader brugerens eget valg stå, også når det afviger fra «Overenskomst»', () => {
    expect(resolveRetTilSjetteFerieuge({ fuldLoenUnderFerie: 'Ja', harOverenskomst: true, retTilSjetteFerieuge: 'Nej' })).toBe('Nej');
    expect(resolveRetTilSjetteFerieuge({ fuldLoenUnderFerie: 'Ja', harOverenskomst: false, retTilSjetteFerieuge: 'Ja' })).toBe('Ja');
  });
});

describe('6. ferieuge tæller kun med én gang', () => {
  const sats = (patch: Partial<LoenindkomstAnsaettelsesforhold>, loenpakke: 'feriegodtgoerelse' | 'ferietillaeg' = 'feriegodtgoerelse') =>
    anvendtFeriesats(job(patch), 'Beregningsperiode', 1, loenpakke);

  it('lægges ikke til, når fritvalget indeholder den – heller ikke efter et tidligere gemt Ja', () => {
    expect(sats({ overenskomstId: 'industri-og-vvs-overenskomsten' })).toBe(12.5);
    expect(sats({ overenskomstId: 'industri-og-vvs-overenskomsten', retTilSjetteFerieuge: 'Ja' })).toBe(12.5);
    expect(laeggesSjetteFerieugeTil(job({ overenskomstId: 'industri-og-vvs-overenskomsten', retTilSjetteFerieuge: 'Ja' }))).toBe('Nej');
  });

  it('lægges til, når overenskomstens satser ikke indeholder den, medmindre brugeren har svaret Nej', () => {
    expect(sats({ overenskomstId: 'industriens-overenskomst' })).toBe(15);
    expect(sats({ overenskomstId: 'industriens-overenskomst', retTilSjetteFerieuge: 'Nej' })).toBe(12.5);
  });

  it('følger løn på helligdage, når feriefridagene udgår af satsen sammen med SH-betalingen', () => {
    expect(sats({ overenskomstId: 'bygge-anlaeg', loenPaaHelligdage: 'SH-udbetaling' })).toBe(12.5);
    expect(sats({ overenskomstId: 'bygge-anlaeg', loenPaaHelligdage: 'Almindelig løn' })).toBe(15);
  });

  it('en overenskomst, der er slået fra, har ingen betydning', () => {
    expect(sats({ overenskomstId: 'industri-og-vvs-overenskomsten', harOverenskomst: false, retTilSjetteFerieuge: 'Ja' })).toBe(15);
  });

  it('ferietillægget er uændret', () => {
    expect(sats({ overenskomstId: 'industri-og-vvs-overenskomsten' }, 'ferietillaeg')).toBe(1);
  });
});

describe('forklaringen på, at 6. ferieuge er indeholdt i en sats', () => {
  const tekst = (
    patch: Partial<LoenindkomstAnsaettelsesforhold>, flade: 'felt' | 'dokument',
    beregnesUdFra: 'Beregningsperiode' | 'Angivet månedsløn' = 'Beregningsperiode',
  ) => resolveSjetteFerieugeIndeholdtTekst({ beregnesUdFra }, job({ overenskomstId: 'vvs-overenskomsten', ...patch }), flade);
  const LAEGGES_IKKE_TIL = '6. ferieuge er indeholdt i overenskomstens SH/SO-sats og lægges derfor ikke til feriegodtgørelsen.';

  it('siger ved løn under ferie, hvad programmet gør', () => {
    expect(tekst({}, 'felt')).toBe(LAEGGES_IKKE_TIL);
    expect(tekst({}, 'dokument')).toBe(LAEGGES_IKKE_TIL);
  });

  it('vejleder uden løn under ferie, hvor brugeren selv skriver satsen, og påstår intet om den i dokumentet', () => {
    expect(tekst({ fuldLoenUnderFerie: 'Nej' }, 'felt'))
      .toBe('6. ferieuge er indeholdt i overenskomstens SH/SO-sats og skal ikke regnes med i feriegodtgørelsen.');
    expect(tekst({ fuldLoenUnderFerie: 'Nej' }, 'dokument')).toBe('6. ferieuge er indeholdt i overenskomstens SH/SO-sats.');
  });

  it('er tom, når ugen ikke er indeholdt, og når overenskomstens satser ikke bruges', () => {
    expect(tekst({ overenskomstId: 'industriens-overenskomst' }, 'felt')).toBeUndefined();
    expect(tekst({ tillaegAngivesSom: 'beloeb' }, 'felt')).toBeUndefined();
    expect(tekst({}, 'felt', 'Angivet månedsløn')).toBeUndefined();
  });
});
