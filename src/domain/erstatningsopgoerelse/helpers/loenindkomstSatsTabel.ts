import type { Beregningsmetode } from '../../../schemas/formSchemas/enumSchemas';
import type { Loenperiode, LoenindkomstSatsRow, StandardLoenTableRow } from '../../../schemas/formSchemas';
import { coerceToISODateString, dateToISO, type ISODateString } from '../../../types/branded';
import { findLatestByDateKeyInSortedList } from '../engines/reguleringSeriesLookup';
import { parseAarsloenRowInterval, type AarsloenRowPeriodColumns } from '../../aarsloen/aarsloenRowInterval';
import { parseAmount } from '../../../utils/numberParsing';
import { STORE_BEDEDAG_START } from '../../../data/indskudteLoentillaeg';

/**
 * Ansættelsesforholdets satstabel ved angivet dags- eller månedsløn.
 *
 * Ved angivet løn har ansættelsesforholdets satser kun én opgave: tillæggene på den faktisk optjente løn. De skal
 * derfor følge tiden – en lønrække fra 2023 regnes med 2023-satserne, også når den angivne løn er fra 2017. Hver
 * række gælder fra og med sin dato til dagen før næste række; sidste række fortsætter fremad. Overenskomstens
 * satser følger allerede tiden (`buildLoenindkomstRateSegments`); tabellen giver brugerens egne satser samme
 * tidsdimension. Ved «Beregningsperiode» bruges de faste satsfelter, og tabellen er skjult og ulæst.
 *
 * Reglerne for selve tabellen (§18 i `eo-snapshot-contract.md`):
 * - Hver række er et komplet sæt. En tom celle betyder «satstypen har aldrig været aktuel» og regnes som 0 %; den
 *   er kun gyldig, når hele kolonnen er tom. Er kolonnen udfyldt i én række, er en tom celle en rød fejl.
 * - Feriegodtgørelse/-tillæg skal altid udfyldes, som det faste felt.
 * - Celler, overenskomsten leverer på rækkens datoer, er låste og indgår ikke i kolonnereglen.
 */

/** Satstabellens fire indtastede kolonner. Store Bededagstillægget er automatisk og har ingen kolonne. */
export const LOENINDKOMST_SATS_KOLONNER = ['feriePct', 'fritvalgPct', 'shSoPct', 'pensionPct'] as const;
export type LoenindkomstSatsKolonne = typeof LOENINDKOMST_SATS_KOLONNER[number];

/** Kolonnerne, en overenskomst kan levere. Feriegodtgørelsen angives altid af brugeren. */
export type LoenindkomstSatsTillaegKolonne = Exclude<LoenindkomstSatsKolonne, 'feriePct'>;

/** Bruges satstabellen? Ved angivet dags- eller månedsløn – ellers gælder de faste satsfelter. */
export const erLoenindkomstSatsTabelAktiv = (beregnesUdFra: Beregningsmetode | undefined): boolean =>
  beregnesUdFra === 'Angivet dagsløn' || beregnesUdFra === 'Angivet månedsløn';

export type DateretSatsRaekke = Readonly<{ row: LoenindkomstSatsRow; startDato: ISODateString }>;

/**
 * Tabellens daterede rækker i datoorden. Sorteringen er stabil, så to rækker med samme dato (en rød dubletfejl)
 * står i tabellens rækkefølge, og opslaget bruger den senere – samme rækkefølge som fejlen udpeger.
 */
export const sortDateredeSatsRaekker = (
  rows: readonly LoenindkomstSatsRow[]
): readonly DateretSatsRaekke[] => rows
  .map((row) => {
    const startDato = coerceToISODateString(row.dato);
    return startDato ? { row, startDato } : null;
  })
  .filter((entry): entry is DateretSatsRaekke => entry !== null)
  .sort((left, right) => left.startDato.localeCompare(right.startDato));

/**
 * Rækken, der gælder på datoen: den seneste med `dato <= iso`. `undefined`, når datoen ligger før første række –
 * datoen er da ikke dækket, og beregningen må hverken gætte en sats eller bruge 0 %.
 */
export const findSatsRaekkeForDato = (
  sorted: readonly DateretSatsRaekke[],
  iso: ISODateString,
): LoenindkomstSatsRow | undefined =>
  findLatestByDateKeyInSortedList(sorted, iso, (entry) => entry.startDato, 'loenindkomstSatsTabel')?.row;

/** Datoerne, hvor brugerens satser skifter: hver dateret rækkes dato. */
export const resolveSatsSkiftDatoer = (rows: readonly LoenindkomstSatsRow[]): readonly ISODateString[] =>
  Array.from(new Set(sortDateredeSatsRaekker(rows).map((entry) => entry.startDato)));

/** Er kolonnen i brug – udfyldt i mindst én række? Ellers har satstypen aldrig været aktuel. */
export const erSatsKolonneIBrug = (
  rows: readonly LoenindkomstSatsRow[],
  kolonne: LoenindkomstSatsKolonne,
): boolean => rows.some((row) => row[kolonne] !== undefined);

/**
 * Det faste række-id for tabellens første række: den tomme indtastningsrække i en tom tabel og den række, en
 * ældre sag får ved indlæsning. Id'et er en ren funktion af ansættelsesforholdet, så en fejl i en tom tabel kan
 * adresseres til netop den celle, brugeren ser, og ikke kun til tabellen.
 */
export const resolveFoersteSatsRaekkeId = (employmentId: string): string => `${employmentId}-satsraekke`;

/** Et sammenhængende datointerval (begge dage inklusive). */
export type SatsbehovInterval = Readonly<{ fra: ISODateString; til: ISODateString }>;

type LoenraekkeForBehov = AarsloenRowPeriodColumns & Pick<StandardLoenTableRow, 'col2' | 'col3' | 'col4'>;

// Ikke-pensionsgivende løn kan udligne den øvrige løn uden at fjerne pensionsgrundlaget.
export const kraeverLoenraekkenSatser = (row: Pick<StandardLoenTableRow, 'col2' | 'col3' | 'col4'>): boolean =>
  parseAmount(row.col2) + parseAmount(row.col3) !== 0 || parseAmount(row.col4) !== 0;

/**
 * De dage, ansættelsesforholdets lønrækker kræver satser for: hver lønrækkes hele periode, når rækken har en løn,
 * som tillæggene regnes af (løn, løn 2 eller ikke-pensionsgivende løn). Lønrækkens periode er afgørende – en
 * martsrække kræver satser fra 01-03, også når ansættelsen først begyndte midt i måneden. En række uden gyldig
 * periode giver intet behov; den har sin egen fejl, og der gættes ingen dato. En række kun med ATP har intet
 * tillæg og dermed intet behov.
 */
export const resolveLoenraekkernesSatsbehov = (af: Readonly<{
  loenperiode: Loenperiode;
  indtaegtsoplysningerTableData: Iterable<LoenraekkeForBehov>;
}>): readonly SatsbehovInterval[] => {
  const intervals: SatsbehovInterval[] = [];
  for (const row of af.indtaegtsoplysningerTableData) {
    const interval = parseAarsloenRowInterval(row, af.loenperiode);
    if (interval === null) continue;
    if (!kraeverLoenraekkenSatser(row)) continue;
    const fra = dateToISO(interval.start);
    const til = dateToISO(interval.end);
    if (fra !== undefined && til !== undefined && fra <= til) intervals.push({ fra, til });
  }
  return intervals;
};

/**
 * Er der faktisk løn fra Store Bededagstillæggets startdato (01-01-2024) eller senere? Afgør ved angivet løn, om
 * ansættelsesforholdets valg om tillægget vises og læses (`erStoreBededagstillaegRelevant`).
 */
export const harFaktiskLoenFraStoreBededagStart = (af: Parameters<typeof resolveLoenraekkernesSatsbehov>[0]): boolean =>
  resolveLoenraekkernesSatsbehov(af).some((interval) => interval.til >= STORE_BEDEDAG_START);
