import type { ErstatningsopgoerelseValues } from '../../../schemas/formSchemas';
import type { TafCalculationValues } from '../engines/tafCalculationInput';
import type { ISODateString } from '../../../types/branded';
import { amountValueToNumber } from '../../../utils/expressionAmount';
import type { Loenpakke } from '../../loen/ferieydelse';
import { ANDEN_SATS } from '../../loen/kl/klRegelsaetOpslag';
import { LOENPERIODE, TILLAEG_ANGIVES_SOM } from '../../../types/loen';

export const EO_ANGIVET_LOEN_ID = 'eo-angivet-loen';

export type LoenudviklingKildeErrorCode = 'invalid_beregnes_udfra';

export class LoenudviklingKildeError extends Error {
  public readonly code: LoenudviklingKildeErrorCode;

  public constructor(code: LoenudviklingKildeErrorCode, message: string) {
    super(message);
    this.name = 'LoenudviklingKildeError';
    this.code = code;
  }
}

export type LoenudviklingSource = ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];

export const getAngivetLoenBaseretPaa = (
  values: TafCalculationValues
): string | undefined => {
  if (values.beregnesUdFra === 'Angivet månedsløn') return values.angivetMaanedsloenBaseretPaa;
  if (values.beregnesUdFra === 'Angivet dagsløn') return values.angivetDagsloenBaseretPaa;
  return undefined;
};

export const getAngivetLoenOpreguleresFraDato = (
  values: TafCalculationValues
): ISODateString | undefined => {
  if (values.beregnesUdFra === 'Angivet månedsløn') return values.angivetMaanedsloenOpreguleresFraDato;
  if (values.beregnesUdFra === 'Angivet dagsløn') return values.angivetDagsloenOpreguleresFraDato;
  return undefined;
};

/**
 * Den angivne månedsløn, der regnes med. Ved delvis uarbejdsdygtighed bruges beløbet uden feriegodtgørelse, når det er
 * udfyldt, ellers den almindelige månedsløn.
 */
export const resolveAngivetMaanedsloen = (
  values: Pick<TafCalculationValues, 'maanedsloenenUdgoer' | 'maanedsloenenVedDelvisUarbejdsdygtighedUdgoer'>,
  loenpakke: Loenpakke
): number | undefined => {
  const almindelig = amountValueToNumber(values.maanedsloenenUdgoer);
  if (loenpakke === 'feriegodtgoerelse') return almindelig;
  return amountValueToNumber(values.maanedsloenenVedDelvisUarbejdsdygtighedUdgoer) ?? almindelig;
};

export const resolveLoenudviklingKilde = (
  values: TafCalculationValues
): readonly LoenudviklingSource[] => {
  const assertNever = (value: never): never => {
    throw new LoenudviklingKildeError(
      'invalid_beregnes_udfra',
      `Ukendt beregnesUdFra-værdi: ${String(value)}`
    );
  };

  switch (values.beregnesUdFra) {
    case 'Beregningsperiode':
      return values.loenindkomstAnsaettelsesforhold ?? [];
    case 'Angivet månedsløn':
    case 'Angivet dagsløn':
      break;
    default:
      return assertNever(values.beregnesUdFra);
  }

  const eo = values.eoAngivetLoenLoenudvikling;
  // Lønudviklingsmotoren arbejder på månedlig regulering; angivet dagsløn er kun input-reference.
  const loenudviklingErOverenskomst = eo.loenudviklingBeregningsgrundlag === 'Overenskomst';
  // `loenPaaHelligdage` er required-with-default i det persisterede schema OG i inputdescriptoren, så der
  // findes ingen manglende/ugyldig værdi at kaste på.
  const loenPaaHelligdage = eo.loenPaaHelligdage;

  return [{
    id: EO_ANGIVET_LOEN_ID,
    navnPaaArbejdssted: 'EO-oplysninger',
    arbejdsgiver: eo.arbejdsgiver,
    offentligtOmraade: eo.offentligtOmraade,
    ansaettelsesform: eo.ansaettelsesform,
    pensionSatsvalg: eo.pensionSatsvalg,
    fritvalgSatsvalg: eo.fritvalgSatsvalg,
    ferietillaegSatsvalg: eo.ferietillaegSatsvalg,
    harOverenskomst: loenudviklingErOverenskomst,
    overenskomstId: eo.overenskomstId,
    ansatPaaSkadestidspunktet: true,
    ansaettelsesforholdOphoert: false,
    sidsteArbejdsdag: undefined,
    harAnciennitetstillaegEfterSkadedatoen: eo.harAnciennitetstillaegEfterSkadedatoen,
    anciennitetstillaegDato: eo.anciennitetstillaegDato,
    // Brugerens eget enhedsvalg. Filer uden valget får enheden efter «Beregnes ud fra» ved indlæsning
    // (`persistedLoadAdapter.ts`), så her udledes intet af et andet felt.
    anciennitetstillaegSatsAngivesPer: eo.anciennitetstillaegSatsAngivesPer,
    anciennitetstillaegSats: eo.anciennitetstillaegSats,
    // Kun de offentlige regler har satsfelter ved angivet løn, og de vises ved «Overenskomst». Under «Manuelt angivet» er
    // basisrækkens celle brugerens feriesats, og en tom celle er 0 %. Den persisterede `feriePct` (fælles shape med
    // ansættelsesforholdet) læses kun ved et udtrykkeligt «Anden sats», så en ældre værdi i filen ikke kan indgå usynligt.
    feriePct: loenudviklingErOverenskomst && eo.ferietillaegSatsvalg === ANDEN_SATS ? eo.feriePct : undefined,
    fritvalgPct: loenudviklingErOverenskomst ? eo.fritvalgPct : undefined,
    shSoPct: undefined,
    storeBededagPct: undefined,
    pensionPct: loenudviklingErOverenskomst ? eo.pensionPct : undefined,
    // Angivet løn bruger ikke lønindkomst-tabellen; Beløb-tilstand er irrelevant her.
    tillaegAngivesSom: TILLAEG_ANGIVES_SOM.PROCENT,
    loenperiode: LOENPERIODE.MAANED,
    fuldLoenUnderFerie: 'Ja',
    loenPaaHelligdage,
    beregnStoreBededagstillaeg: eo.beregnStoreBededagstillaeg,
    saerligFraDatoRegulering: eo.saerligFraDatoRegulering,
    indtaegtsoplysningerTableData: [],
    // Angivet løn har ingen faktisk lønindkomst og dermed ingen satstabel.
    loenindkomstSatsTableData: [],
    loenudviklingBeregningsgrundlag: eo.loenudviklingBeregningsgrundlag,
    loenudviklingStatistikModel: eo.loenudviklingStatistikModel,
    loenudviklingKRLSatstabel: eo.loenudviklingKRLSatstabel,
    loenudviklingManuelNavn: eo.loenudviklingManuelNavn,
    loenudviklingManuelTableData: eo.loenudviklingManuelTableData,
    loenudviklingManuelProcentsatsTableData: eo.loenudviklingManuelProcentsatsTableData,
    offentligLoenType: eo.offentligLoenType,
    offentligLoenTrin: eo.offentligLoenTrin,
    offentligLoenGruppe: eo.offentligLoenGruppe,
    offentligLoenEkstraGrundloen: eo.offentligLoenEkstraGrundloen,
    offentligLoenEkstraGrundloenAngivesPer: eo.offentligLoenEkstraGrundloenAngivesPer,
    overenskomstFilter: {
      loenmodtager: eo.overenskomstFilter?.loenmodtager,
      arbejdsgiver: eo.overenskomstFilter?.arbejdsgiver,
    },
  }];
};

export const resolveAktivEllerFoersteLoenudviklingKilde = (
  values: TafCalculationValues
): LoenudviklingSource | undefined => {
  const kilder = resolveLoenudviklingKilde(values);
  return kilder.find((kilde) =>
    kilde.loenudviklingBeregningsgrundlag !== undefined &&
    kilde.loenudviklingBeregningsgrundlag !== 'Ingen'
  ) ?? kilder[0];
};
