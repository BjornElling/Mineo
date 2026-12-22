import type { ErstatningsopgoerelseValues } from '../../schemas/formSchemas';
import { erstatningsopgoerelseValidator } from '../../validators/erstatningsopgoerelseValidator';
import { toISODateString } from '../../types/branded';

// Håndskrevet typed runtime-input uden schema-defaults eller produktionsfabrikker.
// Reguleringsbasen ligger før første tilgængelige satsår, mens TAF-perioden og ydelsen
// er til stede, så netop den fail-closed-validatorgren bliver observerbar.
const INDEPENDENT_OFFENTLIGE_YDELSER_REGULERINGS_VALUES: ErstatningsopgoerelseValues = {
  eoNummer: undefined,
  eoLedsagetekst: undefined,
  'opgørelseLavetDen': undefined,
  indsaetUdkastStempel: 'Nej',
  vedroererPeriodeFra: undefined,
  vedroererPeriodeTil: undefined,
  revideretOpgoerelse: 'Nej',
  midlertidigtEetFraEetSiden: 'Nej',
  regulerOffentligeYdelser: 'Ja',
  erstatningsopgoerelseAfsluttesMed: 'Ingen',
  forligAnsvarsgradProcent: undefined,
  forligAnsvarsgradBroek: undefined,
  forligDato: undefined,
  kravPaaOevrigeErstatningskrav: 'Nej',
  oevrigeKravPerioder: [],
  offentligeYdelserRows: [{
    id: 'ydelse-1',
    fraDato: toISODateString('2004-01-01'),
    tilDato: toISODateString('2004-12-31'),
    ydelse: { kind: 'number', value: 1000 },
    tillaeg: undefined,
    ydelsestype: 'dagpenge',
  }],
  offentligeYdelserKommentarer: undefined,
  saerligeKommentarer: undefined,
  eoBilagSelection: {
    opgoerelse: false,
    loenindkomst: false,
    offentligeYdelser: false,
    midlertidigEet: false,
    shDage: false,
    regulering: false,
    okSatser: false,
    sygeferiegodtgoerelse: false,
  },
  eoBilagLoenindkomstOgOffentligeYdelserIndgaar: 'Perioden',
  varigeMenAfgorelse: 'Nej',
  menAfgoerelseDato: undefined,
  verserendeKlageMen: 'Nej',
  midlertidigtEETAfgorelse: 'Nej',
  midlertidigEETAfgoerelseDato: undefined,
  midlertidigEETVirkningsdato: undefined,
  endeligtEETAfgorelse: 'Nej',
  endeligEETAfgoerelseDato: undefined,
  endeligEETVirkningsdato: undefined,
  verserendeKlageEet: 'Nej',
  differencekravDato: undefined,
  kravPaaSvieSmerteGodtgoerelse: 'Nej',
  svieSmerteHelbredsstatus: undefined,
  tidligereSsMax: 'Nej',
  svieSmertePerioder: [],
  svieSmerteSatserAar: undefined,
  svieSmerteDelvisSygemeldingSats: 'halv',
  svieSmerteTidligereTotal: undefined,
  svieSmerteAktuelPeriode: undefined,
  kravPaaTabtArbejdsfortjeneste: 'Ja',
  tafArbejdsstatus: 'Uarbejdsdygtig',
  tafPerioder: [{
    id: 'taf-1',
    fra: toISODateString('2003-01-01'),
    til: toISODateString('2003-01-31'),
    tilstand: 'uarbejdsdygtig',
    loseFeriedage: undefined,
  }],
  ferieperioder: [],
  sidsteDagAnsaettelsesforhold: undefined,
  tidligereModtagetTaf: undefined,
  komprimerBeregningEfterFoersteOpgoerelse: 'Ja',
  beregnesUdFra: 'Beregningsperiode',
  tafBeregningsperiodeFra: toISODateString('2004-01-01'),
  tafBeregningsperiodeTil: toISODateString('2004-12-31'),
  fravaerPerioder: [],
  uspecificeredeFerieFridage: undefined,
  oevrigtFravaerUdenLoen: 'Nej',
  oevrigeFravaersdage: undefined,
  oevrigeFravaersdageBeskrivelse: undefined,
  maanedsloenenUdgoer: undefined,
  dagsloenenUdgoer: undefined,
  angivetMaanedsloenBaseretPaa: undefined,
  angivetMaanedsloenOpreguleresFraDato: undefined,
  angivetDagsloenBaseretPaa: undefined,
  angivetDagsloenOpreguleresFraDato: undefined,
  sfggAnsaettelsesforhold: [],
  loenindkomstAnsaettelsesforhold: [],
  eoAngivetLoenLoenudvikling: {
    overenskomstId: undefined,
    harAnciennitetstillaegEfterSkadedatoen: false,
    anciennitetstillaegDato: undefined,
    anciennitetstillaegSatsAngivesPer: 'Måned',
    anciennitetstillaegSats: undefined,
    feriePct: undefined,
    loenPaaHelligdage: 'Almindelig løn',
    beregnStoreBededagstillaeg: false,
    saerligFraDatoRegulering: undefined,
    loenudviklingBeregningsgrundlag: undefined,
    loenudviklingStatistikModel: undefined,
    loenudviklingKRLSatstabel: undefined,
    loenudviklingManuelNavn: undefined,
    loenudviklingManuelTableData: [],
    loenudviklingManuelProcentsatsTableData: [],
    offentligLoenType: 'Månedsløn',
    offentligLoenTrin: undefined,
    offentligLoenGruppe: undefined,
    offentligLoenEkstraGrundloen: undefined,
    offentligLoenEkstraGrundloenAngivesPer: 'Måned',
    overenskomstFilter: { loenmodtager: undefined, arbejdsgiver: undefined },
  },
  visBilagsnumre: 'Nej',
  bilagsnumreMenAfgoerelse: undefined,
  bilagsnumreEetAfgoerelser: undefined,
  bilagsnumreSvieSmerteDokumentation: undefined,
  bilagsnumreBeregningsgrundlagTaf: undefined,
  bilagsnumreLoenISygeperioden: undefined,
  bilagsnumreOffentligeYdelser: undefined,
  bilagsnumreOevrigeErstatningskrav: undefined,
};

const INDEPENDENT_OFFENTLIGE_YDELSER_REGULERINGS_MAX_YEAR_VALUES: ErstatningsopgoerelseValues = {
  ...INDEPENDENT_OFFENTLIGE_YDELSER_REGULERINGS_VALUES,
  offentligeYdelserRows: [{
    id: 'ydelse-1',
    fraDato: toISODateString('2028-01-01'),
    tilDato: toISODateString('2028-12-31'),
    ydelse: { kind: 'number', value: 1000 },
    tillaeg: undefined,
    ydelsestype: 'dagpenge',
  }],
  tafPerioder: [{
    id: 'taf-1',
    fra: toISODateString('2028-01-01'),
    til: toISODateString('2028-12-31'),
    tilstand: 'uarbejdsdygtig',
    loseFeriedage: undefined,
  }],
  tafBeregningsperiodeFra: toISODateString('2028-01-01'),
  tafBeregningsperiodeTil: toISODateString('2028-12-31'),
};

describe('offentlig ydelsesregulering uden schema-fixture', () => {
  it('rapporterer reguleringsbase før første satsår med præcis feltsti, besked og severity', () => {
    const result = erstatningsopgoerelseValidator.validateParsed(INDEPENDENT_OFFENTLIGE_YDELSER_REGULERINGS_VALUES);

    expect(result).toEqual({
      isValid: false,
      errors: [{
        path: 'regulerOffentligeYdelser',
        message: 'Der kan ikke indtastes datoer før 1. januar 2005 ved regulering af offentlige ydelser.',
        severity: 'error',
      }],
    });
  });

  it('rapporterer TAF-slutår efter sidste satsår med præcis feltsti, besked og severity', () => {
    const result = erstatningsopgoerelseValidator.validateParsed(
      INDEPENDENT_OFFENTLIGE_YDELSER_REGULERINGS_MAX_YEAR_VALUES,
    );

    expect(result).toEqual({
      isValid: false,
      errors: [{
        path: 'regulerOffentligeYdelser',
        message: 'Regulering af offentlige ydelser kan ikke beregnes, fordi der mangler reguleringssats for 2028. Der kan ikke beregnes regulering efter 2027.',
        severity: 'error',
      }],
    });
  });

  it('rapporterer TAF-år efter sidste satsår uden en manglende mellemårsliste', () => {
    const result = erstatningsopgoerelseValidator.validateParsed({
      ...INDEPENDENT_OFFENTLIGE_YDELSER_REGULERINGS_MAX_YEAR_VALUES,
      offentligeYdelserRows: [{
        id: 'ydelse-1',
        fraDato: toISODateString('2029-01-01'),
        tilDato: toISODateString('2029-12-31'),
        ydelse: { kind: 'number', value: 1000 },
        tillaeg: undefined,
        ydelsestype: 'dagpenge',
      }],
      tafBeregningsperiodeFra: toISODateString('2029-01-01'),
      tafBeregningsperiodeTil: toISODateString('2029-12-31'),
    });

    expect(result).toEqual({
      isValid: false,
      errors: [{
        path: 'regulerOffentligeYdelser',
        message: 'Regulering af offentlige ydelser kan ikke beregnes efter 2027, fordi reguleringssatsen mangler.',
        severity: 'error',
      }],
    });
  });
});
