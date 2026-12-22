import { ensureSvieRows } from '../tables/svieSmerteTableModel';
import { ensureTafRows } from '../tables/tafTableModel';
import { ensureFravaerRows, ensureTafFerieRows } from '../tables/ferieTableModel';
import { ensureOevrigeKravRows } from '../tables/oevrigeKravTableModel';
import { generateAnsaettelsesforholdId } from './eoRowInitialValues';
import { resolveDefaultOverenskomstFilter, type AppSettings } from '../../../settings/appSettingsSchema';
import { resolveAppSettings } from '../../../settings/appSettingsParse';
import { resolveErstatningsopgoerelseNewCaseDefaults } from '../erstatningsopgoerelseNewCaseSeed';
import {
  erstatningsopgoerelseSchema,
  type PersistedLoenindkomstAnsaettelsesforhold,
  type ErstatningsopgoerelseValues,
} from '../../../schemas/formSchemas';
import { TILLAEG_ANGIVES_SOM } from '../../../types/loen';

export const DEFAULT_ANCIENNITET_FIELDS = {
  harAnciennitetstillaegEfterSkadedatoen: false as const,
  anciennitetstillaegDato: undefined,
  anciennitetstillaegSatsAngivesPer: 'Måned' as const,
  anciennitetstillaegSats: undefined,
};

/**
 * Opretter et nyt tomt ansættelsesforhold med standardværdier fra settings.
 *
 * Validering:
 * - AppSettings valideres via resolveAppSettings ved grænsefladen til sagsdata
 * - Ved invalid/manglende settings bruges defaults som fallback
 * - Dette sikrer at ugyldige device-lokale settings aldrig påvirker sagsdata
 *
 * KONTRAKT: Må kun anvendes ved oprettelse af NYE ansættelsesforhold,
 * aldrig ved load/merge af eksisterende data.
 */
export const createDefaultLoenindkomstAnsaettelsesforhold = (
  settings?: AppSettings
): PersistedLoenindkomstAnsaettelsesforhold => {
  const safeSettings = resolveAppSettings(settings);
  return {
    id: generateAnsaettelsesforholdId(),
    navnPaaArbejdssted: undefined,
    // Intet forvalg: «Privat» ville give en offentligt ansat en forkert beregning uden varsel.
    arbejdsgiver: undefined,
    offentligtOmraade: undefined,
    ansaettelsesform: undefined,
    pensionSatsvalg: undefined,
    fritvalgSatsvalg: undefined,
    ferietillaegSatsvalg: undefined,
    harOverenskomst: true,
    overenskomstId: undefined,
    ansatPaaSkadestidspunktet: true,
    ansaettelsesforholdOphoert: false,
    sidsteArbejdsdag: undefined,
    ...DEFAULT_ANCIENNITET_FIELDS,
    feriePct: undefined,
    fritvalgPct: undefined,
    shSoPct: undefined,
    // Ingen `storeBededagPct`: den er afledt af dato og det udtrykkelige Store Bededag-valg og hører
    // ikke i det persisterede ansættelsesforhold. Reader-projektionen udleder den før første consumer-read.
    pensionPct: undefined,
    tillaegAngivesSom: TILLAEG_ANGIVES_SOM.PROCENT,
    loenperiode: safeSettings.defaultLoenIndtastesSom,
    indtaegtsoplysningerTableData: [],
    // Tom: et nyt kort viser én tom indtastningsrække, og der opfindes ingen dato (`loenindkomstSatsTabel.ts`).
    loenindkomstSatsTableData: [],
    fuldLoenUnderFerie: safeSettings.defaultFuldLoenUnderFerie ? 'Ja' : 'Nej',
    // Intet valg: svaret følger «Overenskomst», indtil brugeren selv vælger.
    retTilSjetteFerieuge: undefined,
    loenPaaHelligdage: safeSettings.defaultLoenPaaHelligdage,
    // Altid slået TIL på et nyt kort – også når «Løn på helligdage» starter som SH-udbetaling, hvor knappen er
    // skjult og værdien ikke læses (`harValgtStoreBededagstillaeg` kræver almindelig løn). Vælges «Almindelig løn»
    // senere, dukker knappen da op som på et kort, der blev oprettet med almindelig løn, i stedet for slået fra
    // med en advarsel om et valg, brugeren aldrig traf. Slår brugeren den selv fra, bevares fravalget
    // ved skift frem og tilbage (`indskudte-loentillaeg-contract.md` §2a pkt. 3).
    beregnStoreBededagstillaeg: true,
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
    // Følger «Ansættelse» ovenfor (Månedsløn), så et nyt kort viser beløbet i løntrinssatsens enhed.
    offentligLoenEkstraGrundloenAngivesPer: 'Måned',
    overenskomstFilter: resolveDefaultOverenskomstFilter(safeSettings),
  };
};

/**
 * Opretter initial values for erstatningsopgørelse med settings-baserede standardværdier.
 *
 * Fabrikken er en TESTFIXTURE-bekvemmelighed, ikke produktionens vej til en ny sag: den levende sag bygges af
 * ny-sags-seeden (`erstatningsopgoerelseNewCaseSeed.ts`) gennem inputkernen. Derfor bygger fabrikken på præcis
 * de samme defaults; alt andet ville gøre suitens fixtures til en anden sag, end brugeren møder (§2.11).
 *
 * De ENESTE tilføjelser er tabellernes pladsholderrækker: inputkernens pladsholderrække er virtuel og findes
 * ikke i den persisterede sag, men fixturene har brug for en materialiseret række at skrive i.
 *
 * VIGTIGT: Må kun anvendes ved oprettelse af NY sagsdata (ikke ved load/redigering).
 */
export const createErstatningsopgoerelseInitialValues = (
  settings?: AppSettings
): ErstatningsopgoerelseValues => erstatningsopgoerelseSchema.parse({
  ...resolveErstatningsopgoerelseNewCaseDefaults(settings),
  svieSmertePerioder: ensureSvieRows(undefined),
  tafPerioder: ensureTafRows(undefined),
  ferieperioder: ensureTafFerieRows(undefined),
  fravaerPerioder: ensureFravaerRows(undefined),
  oevrigeKravPerioder: ensureOevrigeKravRows(undefined),
});
