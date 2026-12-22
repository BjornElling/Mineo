import type { ErstatningsopgoerelseValues } from '../../../schemas/formSchemas';
import { amountValueToNumber } from '../../../utils/expressionAmount';
import { erMaanedsloenVedDelvisRelevant } from '../helpers/eoInputRelevance';

/**
 * Beregningsgrundlagets IKKE-blokerende feltadvarsler – én tekst for feltets gule ring og linjen i «Fejl og
 * advarsler», så de aldrig siger to forskellige ting (samme form som AES-datoernes advarsel).
 *
 * Værdierne er readerens: et skjult felt er tomt og giver ingen advarsel.
 */

// ── Øvrigt fravær uden løn ─────────────────────────────────────────────────────────────────────

export const OEVRIGE_FRAVAERSDAGE_IKKE_ANGIVET_MESSAGE = 'Antal fraværsdage er ikke angivet';
export const OEVRIGE_FRAVAERSDAGE_ER_NUL_MESSAGE = 'Antal fraværsdage er sat til 0';
export const OEVRIGT_FRAVAER_AARSAG_IKKE_UDFYLDT_MESSAGE = 'Årsag til fravær er ikke udfyldt';

type OevrigtFravaerInput = Pick<
  ErstatningsopgoerelseValues,
  'beregnesUdFra' | 'oevrigtFravaerUdenLoen' | 'oevrigeFravaersdage' | 'oevrigeFravaersdageBeskrivelse'
>;

const erOevrigtFravaerAktivt = (values: OevrigtFravaerInput): boolean =>
  values.beregnesUdFra === 'Beregningsperiode' && values.oevrigtFravaerUdenLoen === 'Ja';

/**
 * «Antal fraværsdage» sat til 0 er en oplysning, ikke en mangel, men forekommer tvivlsomt, når togglen er
 * slået til. En TOM værdi er derimod en mangel og spærrer: den får ingen ring, som programmets øvrige manglende
 * input, men står i boksen.
 */
export const resolveOevrigeFravaersdageAdvarsel = (values: OevrigtFravaerInput): string | undefined =>
  erOevrigtFravaerAktivt(values) && values.oevrigeFravaersdage === 0 ? OEVRIGE_FRAVAERSDAGE_ER_NUL_MESSAGE : undefined;

export const resolveOevrigtFravaerAarsagAdvarsel = (values: OevrigtFravaerInput): string | undefined =>
  erOevrigtFravaerAktivt(values) && (values.oevrigeFravaersdageBeskrivelse?.trim() ?? '') === ''
    ? OEVRIGT_FRAVAER_AARSAG_IKKE_UDFYLDT_MESSAGE
    : undefined;

// ── Angivet løn: rimelighedsadvarsler ──────────────────────────────────────────────────────────

/**
 * Bevidst valgte grænser: en dagsløn OVER 10.000 kr. og en månedsløn UNDER 2.500 kr. ligner den
 * anden lønform. Felterne står samme sted og ser ens ud, og forvekslingen koster en faktor 21 – som skærmen ikke
 * viser, så kun papiret ville afsløre den.
 */
export const ANGIVET_DAGSLOEN_ADVARSEL_OVER_KR = 10_000;
export const ANGIVET_MAANEDSLOEN_ADVARSEL_UNDER_KR = 2_500;
/**
 * En positiv dagsløn UNDER 100 kr. ligner en tastefejl i kroner og øre (bevidst valgt grænse).
 * Lave lønninger forekommer i bijob, så det er en kontrolbesked, ikke en fejl; 100,00 kr. advares ikke.
 */
export const ANGIVET_DAGSLOEN_ADVARSEL_UNDER_KR = 100;

export const ANGIVET_DAGSLOEN_HOEJ_MESSAGE = 'Dagslønnen er usædvanlig høj – er det en månedsløn?';
export const ANGIVET_DAGSLOEN_LAV_MESSAGE = 'Dagslønnen er usædvanlig lav – kontrollér kroner og øre';
export const ANGIVET_MAANEDSLOEN_LAV_MESSAGE = 'Månedslønnen er usædvanlig lav – er det en dagsløn?';

export const resolveAngivetLoenAdvarsel = (
  values: Pick<ErstatningsopgoerelseValues, 'beregnesUdFra' | 'maanedsloenenUdgoer' | 'dagsloenenUdgoer'>,
): string | undefined => {
  if (values.beregnesUdFra === 'Angivet dagsløn') {
    const dagsloen = amountValueToNumber(values.dagsloenenUdgoer);
    if (dagsloen === undefined) return undefined;
    if (dagsloen > ANGIVET_DAGSLOEN_ADVARSEL_OVER_KR) return ANGIVET_DAGSLOEN_HOEJ_MESSAGE;
    // 0 kr. er en rød fejl og advares ikke oveni.
    return dagsloen > 0 && dagsloen < ANGIVET_DAGSLOEN_ADVARSEL_UNDER_KR ? ANGIVET_DAGSLOEN_LAV_MESSAGE : undefined;
  }
  if (values.beregnesUdFra === 'Angivet månedsløn') {
    const maanedsloen = amountValueToNumber(values.maanedsloenenUdgoer);
    // 0 kr. er en rød fejl og advares ikke oveni.
    return maanedsloen !== undefined && maanedsloen > 0 && maanedsloen < ANGIVET_MAANEDSLOEN_ADVARSEL_UNDER_KR
      ? ANGIVET_MAANEDSLOEN_LAV_MESSAGE
      : undefined;
  }
  return undefined;
};

// ── Månedslønnen ved delvis uarbejdsdygtighed ──────────────────────────────────────────────────

export const MAANEDSLOEN_VED_DELVIS_TOM_MESSAGE = 'Månedslønnen ved delvis uarbejdsdygtighed er ikke udfyldt. '
  + 'Den almindelige månedsløn bruges derfor også, når skadelidte er delvist uarbejdsdygtig';
export const MAANEDSLOEN_VED_DELVIS_HOEJERE_MESSAGE = 'Månedslønnen ved delvis uarbejdsdygtighed er højere end den almindelige '
  + 'månedsløn – kontrollér beløbene';

/**
 * Den almindelige månedsløn kan indeholde feriegodtgørelse, som ikke skal med ved delvis uarbejdsdygtighed. Programmet
 * kan ikke skille den ud af ét samlet beløb. Et tomt felt og et højere beløb regnes derfor med, som de står, men med
 * besked. Et rødt beløb (fx 0 kr.) læses som tomt; kalderen lader da feltets egen fejl stå alene.
 */
export const resolveMaanedsloenVedDelvisAdvarsel = (
  values: Pick<
    ErstatningsopgoerelseValues,
    'kravPaaTabtArbejdsfortjeneste' | 'beregnesUdFra' | 'tafPerioder' | 'maanedsloenenUdgoer'
    | 'maanedsloenenVedDelvisUarbejdsdygtighedUdgoer'
  >,
): string | undefined => {
  if (!erMaanedsloenVedDelvisRelevant(values)) return undefined;
  const vedDelvis = amountValueToNumber(values.maanedsloenenVedDelvisUarbejdsdygtighedUdgoer);
  if (vedDelvis === undefined) return MAANEDSLOEN_VED_DELVIS_TOM_MESSAGE;
  const almindelig = amountValueToNumber(values.maanedsloenenUdgoer);
  return almindelig !== undefined && vedDelvis > almindelig ? MAANEDSLOEN_VED_DELVIS_HOEJERE_MESSAGE : undefined;
};
