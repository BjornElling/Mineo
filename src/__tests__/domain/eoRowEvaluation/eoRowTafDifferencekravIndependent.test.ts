import { EMPTY_FIELD_ISSUE_SET } from '../../../inputCore/inputIssue';
import { buildEoTaftRows } from '../../../domain/eoRowEvaluation/eoRowTaftRows';
import type { ErstatningsopgoerelseValues } from '../../../schemas/formSchemas';
import { toISODateString } from '../../../types/branded';

const iso = (value: string) => toISODateString(value);

// Håndskrevet typed fixture uden schema-defaults eller produktionsfabrikker.
// TAF slutter 05-01-2024, og et differencekrav gælder fra 06-01-2024.
const INDEPENDENT_DIFFERENCEKRAV_VALUES: ErstatningsopgoerelseValues = {
  eoNummer: undefined,
  eoLedsagetekst: undefined,
  'opgørelseLavetDen': undefined,
  indsaetUdkastStempel: 'Nej',
  vedroererPeriodeFra: iso('2024-01-01'),
  vedroererPeriodeTil: iso('2024-01-31'),
  revideretOpgoerelse: 'Nej',
  midlertidigtEetFraEetSiden: 'Nej',
  regulerOffentligeYdelser: 'Nej',
  erstatningsopgoerelseAfsluttesMed: 'Ingen',
  forligAnsvarsgradProcent: undefined,
  forligAnsvarsgradBroek: undefined,
  forligDato: undefined,
  kravPaaOevrigeErstatningskrav: 'Nej',
  oevrigeKravPerioder: [],
  offentligeYdelserRows: [],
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
  differencekravDato: iso('2024-01-06'),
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
    id: 'taf-difference-facit',
    fra: iso('2024-01-01'),
    til: iso('2024-01-05'),
    tilstand: 'uarbejdsdygtig',
    loseFeriedage: 0,
  }],
  ferieperioder: [],
  sidsteDagAnsaettelsesforhold: undefined,
  tidligereModtagetTaf: undefined,
  komprimerBeregningEfterFoersteOpgoerelse: 'Ja',
  beregnesUdFra: 'Angivet dagsløn',
  tafBeregningsperiodeFra: undefined,
  tafBeregningsperiodeTil: undefined,
  fravaerPerioder: [],
  uspecificeredeFerieFridage: undefined,
  oevrigtFravaerUdenLoen: 'Nej',
  oevrigeFravaersdage: undefined,
  oevrigeFravaersdageBeskrivelse: undefined,
  maanedsloenenUdgoer: undefined,
  dagsloenenUdgoer: { kind: 'number', value: 1000 },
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
    loenudviklingBeregningsgrundlag: 'Ingen',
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

describe('uafhængigt TAF-ophørsfacit for differencekrav', () => {
  it('viser differencekrav som ophørsårsag når TAF slutter dagen før kravet', () => {
    const rows = buildEoTaftRows(INDEPENDENT_DIFFERENCEKRAV_VALUES, EMPTY_FIELD_ISSUE_SET, {
      skadedatoISO: iso('2023-01-01'),
      skadelidteFodselsdato: undefined,
      erErhvervssygdom: false,
      endeligEETBeregnetDato: undefined,
      midlertidigEETBeregnetDato: undefined,
      differencekravDato: INDEPENDENT_DIFFERENCEKRAV_VALUES.differencekravDato,
      verserendeKlageEet: false,
    });

    expect(rows.find((row) => row.id === 'taf.ophoerSkyldes')).toEqual({
      id: 'taf.ophoerSkyldes',
      label: 'TAF-ophør skyldes',
      displayValue: 'Differencekrav opgjort (06-01-2024)',
      status: 'ok',
    });
  });

  // Klagen ophæver EET-afskæringerne, IKKE differencekravets – præcis som rød-celle-valideringen. Ellers
  // falder rækken igennem til en advarsel, ingen lovlig indtastning kan rydde.
  it.each([
    ['efter differencekravet', '2024-03-01'],
    ['før differencekravet', '2024-01-03'],
  ])('viser differencekravet som ophørsårsag trods verserende EET-klage (endelig afgørelse %s)', (_navn, endeligDato) => {
    const values: ErstatningsopgoerelseValues = {
      ...INDEPENDENT_DIFFERENCEKRAV_VALUES,
      endeligtEETAfgorelse: 'Ja',
      endeligEETAfgoerelseDato: iso(endeligDato),
      verserendeKlageEet: 'Ja',
    };
    const rows = buildEoTaftRows(values, EMPTY_FIELD_ISSUE_SET, {
      skadedatoISO: iso('2023-01-01'),
      skadelidteFodselsdato: undefined,
      erErhvervssygdom: false,
      endeligEETBeregnetDato: iso(endeligDato),
      midlertidigEETBeregnetDato: undefined,
      differencekravDato: values.differencekravDato,
      verserendeKlageEet: true,
    });

    expect(rows.find((row) => row.id === 'taf.ophoerSkyldes')).toEqual({
      id: 'taf.ophoerSkyldes',
      label: 'TAF-ophør skyldes',
      displayValue: 'Differencekrav opgjort (06-01-2024)',
      status: 'ok',
    });
    expect(rows.filter((row) => row.status !== 'ok')).toEqual([]);
  });
});
