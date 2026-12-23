import type { ISODateString } from '../../../types/branded';
import type { ErstatningsopgoerelseValues, StamdataValues } from '../../../schemas/formSchemas';
import type { LoenudviklingSegment } from '../shared/eoTypes';
import { getAngivetLoenOpreguleresFraDato } from '../helpers/angivetLoenHelpers';
import type { TafBeregningsenhed } from '../helpers/tafBeregningsenhed';
import { clampTafRow, resolveTafConstraintBounds } from '../validation/tafPeriodConstraints';
import { getDayBeforeIso, maxISO, minISO } from '../../../utils/isoDateHelpers';
import {
  resolveAnvendtReguleringsdato as resolveAnvendtReguleringsdatoShared,
  isAslStatistikModel,
  resolveStatistikModelId,
} from '../helpers/eoSharedUtils';
import { resolveLoenReferencedatoText } from '../helpers/eoDateReferenceText';
import { formatAsAmount, formatCurrency, joinMedOg } from '../../../utils/formatUtils';
import { toKroner } from '../../money/money';
import { formatIsoDateLong, formatISOToDanish } from '../../../utils/dateFormatting';
import { isEffectivelyZero, isWithinTolerance, isGreaterThanWithTolerance } from '../../../utils/numberComparison';
import { isKRLSatstabelId } from '../../../data/krlRates';
import { STORE_BEDEDAG_START } from '../../../data/indskudteLoentillaeg';
import {
  buildFormulaText, formatPercentCellFromRaw,
  type FormulaVisibility, wrapIndexFormulaAfterSlashWhenLong,
} from './reguleringFormulaUtils';
import type { KlLoenaftalerReguleringTrin } from './klLoenaftalerReguleretLoen';
import type { ReguleringForloeb } from './reguleringForloeb';
import { findLatestByDateInSortedList } from './reguleringSeriesLookup';
import { resolveFaellesFerieYdelse } from '../../loen/feriePctYdelse';
import type { FormulaComponents } from '../../loen/privatLoenpakke';
import type { Pakkekomponenter } from '../../loen/loenpakkeregler';
import type { Loenpakke } from '../../loen/ferieydelse';
import { erOffentligtLoenreguleret } from '../../loen/offentligeYdelserForSag';

export type ReguleringIndexRow = Readonly<{
  fraDato: string;
  tilDato: string;
  indeksberegning: string;
  indeks: string;
  loenudvikling: string;
  // KL-lønaftaler: den kæde-opregulerede, afrundede måneds-/dagsløn for perioden.
  // Kun udfyldt for KL-lønaftaler – øvrige modeller lader den være undefined.
  reguleretLoen?: string;
}>;

export type ReguleringValuesTableData = Readonly<{
  columns: readonly string[];
  /**
   * Rækkerne dækker de satser, der indgår i reguleringen: basisrækken (satsen i kraft på den anvendte
   * reguleringsdato – formlens nævner i "Beregnet regulering"), satsen ved reguleringsvinduets start
   * og hver satsændring frem til slut. Basisrækken vises kun, når dens værdier ikke i forvejen fremgår
   * af de øvrige rækker, og dateres med sin RÅ satsdato fra reguleringsgrundlaget – aldrig med selve
   * reguleringsdatoen (ingen syntetisk reguleringsdato-række). Mellemliggende satsændringer mellem
   * basis og vinduet, som ingen beregning bruger, medtages ikke (jf. "vist = beregnet").
   */
  rows: ReadonlyArray<ReadonlyArray<string>>;
  /**
   * Sat når reguleringskilden ikke har nogen registreret sats på/før reguleringsdatoen, og
   * tabellen derfor tager afsæt i den tidligste registrerede sats (pr. denne dato). Renderlaget
   * viser i så fald en forklarende note. Udeladt i det normale tilfælde, hvor der findes en sats
   * på/før reguleringsdatoen.
   */
  tidligsteSatsGaelderFra?: ISODateString;
  /**
   * De samme rækker delt efter lønpakke, når en offentligt ansat har en månedsløn i hver tilstand. Uden delingen står samme
   * dato to gange, uden at det fremgår, hvilken tilstand rækken gælder.
   */
  tilstandsgrupper?: ReadonlyArray<Readonly<{ loenpakke: Loenpakke; rows: ReadonlyArray<ReadonlyArray<string>> }>>;
}>;

type IndexRowWithIso = ReguleringIndexRow & Readonly<{
  fraIso: ISODateString;
  tilIso: ISODateString;
  signature: string;
}>;

export const resolveStatistikModelIdFromLabel = resolveStatistikModelId;
const formatDateShort = formatISOToDanish;

export const resolveTafDateBounds = (
  eoValues: ErstatningsopgoerelseValues,
  options?: Readonly<{ skadedatoISO?: ISODateString | undefined }>
): Readonly<{ foerste: ISODateString; sidste: ISODateString }> | null => {
  const tafBounds = resolveTafConstraintBounds(eoValues, { skadedatoISO: options?.skadedatoISO });

  let foerste: ISODateString | undefined;
  let sidste: ISODateString | undefined;

  for (const row of eoValues.tafPerioder ?? []) {
    const clamped = clampTafRow(row, tafBounds);
    if (!clamped) continue;
    foerste = foerste ? minISO(foerste, clamped.fra) : clamped.fra;
    sidste = sidste ? maxISO(sidste, clamped.til) : clamped.til;
  }

  if (!foerste || !sidste) return null;
  return { foerste, sidste };
};

/**
 * Kanonisk opslag af de beregnede lønudviklingssegmenter for ét renderet
 * ansættelsesforhold (kilden kommer fra `resolveLoenudviklingKilde`).
 *
 * `perAnsaettelse` er kun udfyldt ved `beregnesUdFra === 'Beregningsperiode'`, hvor
 * hvert ansættelsesforhold har sit eget reguleringsforløb. Ved angivet løn er
 * `perAnsaettelse` tom, og hele forløbet ligger i de globale `beregnedeSegmenter`
 * (kilden er ét syntetisk EO-ansættelsesforhold). Uden global-fallback her ville
 * "Beregnet regulering"-tabellen mangle for angivet løn, selvom forløbet faktisk
 * er beregnet og vises korrekt under "Forventet indkomst".
 *
 * Følger samme global-fallback-princip som `buildSfggReguleringOpslagMap`
 * (tafNettoBeregning.ts): per-ansættelse når den findes, ellers de delte globale
 * segmenter for enkelt-kilde-modeller. Ved en reel per-ansættelse-model uden match
 * (fx et ansættelsesforhold uden indkomst i beregningsperioden) returneres tomt,
 * så et urelateret forløb ikke fejlagtigt vises.
 */
export const resolveLoenudviklingSegmenterForKilde = (
  params: Readonly<{
    perAnsaettelse: readonly Readonly<{
      ansaettelsesforholdId: string;
      beregnedeSegmenter: readonly LoenudviklingSegment[];
    }>[];
    globaleSegmenter: readonly LoenudviklingSegment[];
    ansaettelsesforholdId: string;
  }>
): readonly LoenudviklingSegment[] => {
  const { perAnsaettelse, globaleSegmenter, ansaettelsesforholdId } = params;
  const match = perAnsaettelse.find((entry) => entry.ansaettelsesforholdId === ansaettelsesforholdId);
  if (match) return match.beregnedeSegmenter;
  return perAnsaettelse.length === 0 ? globaleSegmenter : [];
};

export const resolveLoenudviklingSegmentBounds = (
  segments: readonly LoenudviklingSegment[]
): Readonly<{ foerste: ISODateString; sidste: ISODateString }> | null => {
  let foerste: ISODateString | undefined;
  let sidste: ISODateString | undefined;

  for (const segment of segments) {
    foerste = foerste ? minISO(foerste, segment.fra) : segment.fra;
    sidste = sidste ? maxISO(sidste, segment.til) : segment.til;
  }

  if (!foerste || !sidste) return null;
  return { foerste, sidste };
};

export const resolveAnvendtReguleringsdato = (
  stamdataValues: StamdataValues,
  eoValues: ErstatningsopgoerelseValues,
  ansaettelsesforhold: ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number]
): ISODateString | undefined => resolveAnvendtReguleringsdatoShared({
  beregnesUdFra: eoValues.beregnesUdFra,
  angivetLoenMetodeOpreguleresFraDato: getAngivetLoenOpreguleresFraDato(eoValues),
  saerligFraDatoRegulering: ansaettelsesforhold.saerligFraDatoRegulering,
  beregningsperiodeTil: eoValues.tafBeregningsperiodeTil,
  skadedato: stamdataValues.skadedato,
});

/**
 * Producerer den kanoniske tekstbeskrivelse af løn-referencedatoen til brug i PDF.
 *
 * `anvendtReguleringsdato` er den kanoniske sandhed og beregnes via
 * `resolveAnvendtReguleringsdato`; teksten navngiver derefter den konkrete
 * brugerforståelige kilde til datoen.
 *
 * Teksten bliver fx "på skadedatoen (01-01-2024)", "ved beregningsperiodens
 * udløb (31-12-2024)" eller "på den manuelt angivne reguleringsdato
 * (15-03-2024)".
 */
export const resolveLoenSkadedatoText = (params: {
  subject: 'lønnen';
  anvendtReguleringsdato: ISODateString | undefined;
  skadedato: ISODateString | undefined;
  skadestype: StamdataValues['skadestype'] | undefined;
  beregnesUdFra?: ErstatningsopgoerelseValues['beregnesUdFra'] | undefined;
  beregningsperiodeTil?: ISODateString | undefined;
  saerligFraDatoRegulering?: ISODateString | undefined;
  angivetLoenMetodeOpreguleresFraDato?: ISODateString | undefined;
  useUntilWordingForImplicitBeregningsperiodeDate?: boolean;
}): string => resolveLoenReferencedatoText(params);

const formatIndexValue = (value: number): string =>
  formatAsAmount(value, 2);

// KRL-satstabellens reguleringsprocent vises med 4 decimaler (kildens egen præcision), modsat
// indeks/øvrige procenter (2 dec.). Navngivet så decimalantallet ikke driver ved en fremtidig ændring.
const KRL_REGULERING_PCT_DECIMALS = 4;

const formatManuelProcentsatsAkkumuleretPct = (value: number): string => {
  const sign = value >= 0 ? '+ ' : '- ';
  // Altid to decimaler (også ",00") – procentværdierne i Reguleringsværdier-tabellen vises fast med to decimaler.
  return `${sign}${formatAsAmount(Math.abs(value), 2)} %`;
};

const buildIndexFormulaDisplay = (
  numeratorDisplay: string,
  denominatorDisplay: string,
  numeratorValue: number,
  denominatorValue: number,
  isStatistik: boolean
): string => {
  const isPlainValue = isStatistik || (!numeratorDisplay.includes(' x ') && !denominatorDisplay.includes(' x '));
  const isSameNumericValue = isWithinTolerance(numeratorValue, denominatorValue);
  if (isSameNumericValue) {
    return numeratorDisplay;
  }
  const formula = isPlainValue
    ? `(${numeratorDisplay} / ${denominatorDisplay})`
    : `(${numeratorDisplay}) /\n(${denominatorDisplay})`;
  return wrapIndexFormulaAfterSlashWhenLong(formula, 90, !isPlainValue);
};

/**
 * Overskriften over pakkens grundløn. Enheden læses fra reguleringsbeviset, som producenten har mærket med
 * satsens egen enhed («Ansættelse» ved offentlig overenskomst, overenskomstens `grundloenAngivetPer` ved
 * privat). Den må ikke udledes igen af TAF-enheden: en offentlig månedsløn med TAF i arbejdsdage ville
 * da stå som «Timeløn».
 *
 * Uden satsenhed («Manuelt angivet», hvor brugeren taster grundlønnen uden enhed) hedder kolonnen
 * «Grundløn» som på skærmen. Programmet ved ikke, om beløbet er en time- eller månedsløn; overskriften
 * efter TAF-enheden ville påstå det alligevel.
 */
export const resolveReguleringsvaerdierLoenHeader = (
  segments: readonly LoenudviklingSegment[] | undefined
): 'Timeløn' | 'Månedsløn' | 'Grundløn' => {
  const wageUnits = new Set((segments ?? []).flatMap(
    (segment) => segment.regulering?.wageUnit === undefined ? [] : [segment.regulering.wageUnit]
  ));
  if (wageUnits.size > 1) {
    throw new Error('Reguleringsværdier kan ikke vises: lønpakken har flere enheder');
  }
  const [wageUnit] = wageUnits;
  if (wageUnit === 'Time') return 'Timeløn';
  if (wageUnit === 'Måned') return 'Månedsløn';
  return 'Grundløn';
};

const REGULERINGSVAERDIER_FRA_DATO_HEADER = 'Fra-dato';
/**
 * Kolonneoverskrifterne for Store Bededagstillæg og arbejdsgivers pension – samme navne som dokumenternes
 * øvrige tabeller. Eksporteret af samme grund som feriesatsens navn nedenfor: højrejusteringen i
 * UI og PDF matcher på overskriftsstrengen.
 */
export const REGULERINGSVAERDIER_STORE_BEDEDAG_HEADER = 'Store Bededagstillæg';
export const REGULERINGSVAERDIER_PENSION_HEADER = 'AG-pension';

/**
 * Kolonneoverskrifterne for feriesatsen. Kolonnen indeholder en PROCENTSATS, og en sats navngives med den
 * konkrete ydelse, den er (`feriepenge-begreber-contract.md` §2d): «Feriegodtg.» eller «Ferietill.» – den
 * generiske «Feriegodtg./-till.» kun, når tabellens rækker rummer begge ydelser.
 *
 * Højrejusteringen i PDF og Word matcher på overskriftsstrengen, så rendererne læser alle tre former herfra; en håndskrevet kopi ville miste justeringen, så
 * snart en overskrift blev rettet.
 */
export const REGULERINGSVAERDIER_FERIE_HEADERS = Object.freeze({
  feriegodtgoerelse: 'Feriegodtg.',
  ferietillaeg: 'Ferietill.',
  begge: 'Feriegodtg./-till.',
});

const resolveReguleringsvaerdierFerieHeader = (satser: readonly number[]): string =>
  // Et 0 er ingen sats at navngive efter (kolonnen vises også, når kilden har den, men satsen er 0).
  REGULERINGSVAERDIER_FERIE_HEADERS[resolveFaellesFerieYdelse(satser.filter((sats) => !isEffectivelyZero(sats))) ?? 'begge'];

/**
 * Afgør, om Reguleringsværdier-tabellen skal ledsages af en note om, at kilden ikke har satser
 * på/før reguleringsdatoen. Noten sættes kun, når kildens tidligste registrerede sats først gælder
 * EFTER reguleringsdatoen – dvs. reguleringen tager afsæt i en senere sats, fordi der ingen findes
 * på reguleringsdatoen.
 *
 * VIGTIGT: `kildeTidligsteSatsIso` SKAL være kildens reelle, *uscopede* tidligste satsdato (kildens
 * coverage-`fraDato`), ikke en TAF-vindue-scopet delmængde som `relevantRealDates[0]`. Noten er en
 * påstand om selve reguleringsgrundlaget ("indeholder ingen satser før X"); bruger man den scopede
 * første række, hævder noten fejlagtigt manglende ældre satser, når en satsændring ligger mellem
 * reguleringsdatoen og TAF-periodens start. Genindfør derfor ALDRIG `relevantRealDates[0]` her.
 */
const resolveTidligsteSatsGaelderFra = (
  kildeTidligsteSatsIso: ISODateString | undefined,
  anvendtReguleringsdato: ISODateString | undefined
): ISODateString | undefined =>
  kildeTidligsteSatsIso && anvendtReguleringsdato && kildeTidligsteSatsIso > anvendtReguleringsdato
    ? kildeTidligsteSatsIso
    : undefined;

const resolveRelevantRealDatesForTafScope = (
  allDates: readonly ISODateString[],
  tafFra: ISODateString,
  tafTil: ISODateString,
  // Basisanker: den anvendte reguleringsdato. Når sat, medtages ekstra den sats, der var i kraft
  // PÅ reguleringsdatoen (seneste satsdato på/før ankeret) – dvs. selve reguleringsgrundlaget, som
  // "Beregnet regulering" dividerer med (indeks-100-niveauet). Uden den mangler basisrækken i
  // tabellen, når satsen ændrede sig mellem reguleringsdatoen og reguleringsvinduets start, og
  // læseren kan ikke genfinde formlens nævner. Ligger den i kraft værende sats allerede i det
  // viste vindue (samme satsdato som `firstRelevant` eller inde i [tafFra, tafTil]), tilføjer den
  // intet – dubletter fjernes af filteret nedenfor, og en identisk nabo flettes af
  // `mergeConsecutiveValueRows`. Satsrækken dateres med sin RÅ satsdato fra reguleringsgrundlaget,
  // ikke med reguleringsdatoen (ingen syntetisk reguleringsdato-række).
  baseAnchorIso?: ISODateString
): readonly ISODateString[] => {
  if (allDates.length === 0) return [];
  let firstRelevant = allDates.filter((iso) => iso <= tafFra).at(-1);
  if (!firstRelevant) {
    firstRelevant = allDates.find((iso) => iso >= tafFra && iso <= tafTil);
  }
  if (!firstRelevant) return [];
  const baseRelevant = baseAnchorIso
    ? allDates.filter((iso) => iso <= baseAnchorIso).at(-1)
    : undefined;
  return allDates.filter(
    (iso) =>
      iso === firstRelevant ||
      (baseRelevant !== undefined && iso === baseRelevant) ||
      (iso >= tafFra && iso <= tafTil)
  );
};

const mergeConsecutiveValueRows = (
  rows: readonly string[][],
  options?: Readonly<{
    preserveFirstColumnValues?: ReadonlySet<string>;
  }>
): readonly string[][] => {
  if (rows.length <= 1) return rows;
  const preserveFirstColumnValues = options?.preserveFirstColumnValues;
  const merged: string[][] = [];
  for (const row of rows) {
    const last = merged[merged.length - 1];
    const hasSameValues = Boolean(
      last &&
      last.length === row.length &&
      last.slice(1).every((cell, index) => cell === row[index + 1])
    );
    // Hvis en eksplicit markeringsdato skal bevares, beskytter vi begge sider af grænsen.
    // Det sikrer, at hverken den markerede række eller den direkte nabo absorberes væk
    // i en identisk merge og dermed skjuler den brugerrelevante datolinje.
    const shouldPreserveBoundary = Boolean(
      preserveFirstColumnValues &&
      (preserveFirstColumnValues.has(last?.[0] ?? '') || preserveFirstColumnValues.has(row[0] ?? ''))
    );
    if (!hasSameValues || shouldPreserveBoundary) {
      merged.push(row);
    }
  }
  return merged;
};

const buildPreservedDateLabels = (
  anvendtReguleringsdato: ISODateString | undefined
): ReadonlySet<string> | undefined => {
  if (!anvendtReguleringsdato) return undefined;
  return new Set([formatDateShort(anvendtReguleringsdato)]);
};

const mergeConsecutiveRowsWithSameCalculation = (
  rows: readonly IndexRowWithIso[],
  options?: Readonly<{
    preserveStartIsos?: ReadonlySet<ISODateString>;
  }>
): readonly ReguleringIndexRow[] => {
  if (rows.length <= 1) return rows;
  const preserveStartIsos = options?.preserveStartIsos;
  const merged: IndexRowWithIso[] = [];
  for (const row of rows) {
    const last = merged[merged.length - 1];
    const isAdjacent = Boolean(last && getDayBeforeIso(row.fraIso) === last.tilIso);
    const hasSameCalculation = Boolean(last && last.signature === row.signature);
    const shouldPreserveBoundary = Boolean(
      preserveStartIsos &&
      (preserveStartIsos.has(last?.fraIso ?? row.fraIso) || preserveStartIsos.has(row.fraIso))
    );
    if (last && isAdjacent && hasSameCalculation && !shouldPreserveBoundary) {
      const updated: IndexRowWithIso = {
        ...last,
        tilIso: row.tilIso,
        tilDato: formatDateShort(row.tilIso),
      };
      merged[merged.length - 1] = updated;
    } else {
      merged.push(row);
    }
  }
  return merged;
};

/** Segmenterne samlet efter lønpakke: først fuld, så delvis uarbejdsdygtighed. Uden to pakker er det én gruppe. */
const grupperEfterTilstand = (
  segments: readonly LoenudviklingSegment[]
): readonly (readonly LoenudviklingSegment[])[] => [
  segments.filter((segment) => segment.tilstand !== 'delvist-uarbejdsdygtig'),
  segments.filter((segment) => segment.tilstand === 'delvist-uarbejdsdygtig'),
].filter((gruppe) => gruppe.length > 0);

/**
 * Satsrækkerne viser præcis motorens reference- og periodekomponenter. Bruger opgørelsen både feriegodtgørelse og
 * ferietillæg, har samme dato en række for hver, og rækkerne med feriegodtgørelse står samlet først.
 */
const buildEvaluatedPackageTable = (params: Readonly<{
  ansaettelsesforhold: ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];
  anvendtReguleringsdato: ISODateString | undefined;
  segments?: readonly LoenudviklingSegment[];
}>): ReguleringValuesTableData | null => {
  type Entry = Readonly<{ components: Pakkekomponenter; wageBaseValue?: number; wageSupplement?: number }>;
  const grupper = grupperEfterTilstand(params.segments ?? []).map((segments) => {
    const entries = new Map<ISODateString, Entry>();
    for (const { regulering: bevis } of segments) {
      if (!bevis?.referenceComponents || !bevis.periodComponents) continue;
      if (bevis.referenceDate) entries.set(bevis.referenceDate, { components: bevis.referenceComponents, wageBaseValue: bevis.referenceWageBaseValue, wageSupplement: bevis.referenceWageSupplement });
      if (bevis.periodRateDate) entries.set(bevis.periodRateDate, { components: bevis.periodComponents, wageBaseValue: bevis.wageBaseValue, wageSupplement: bevis.wageSupplement });
    }
    return entries;
  });
  const [foerste = new Map<ISODateString, Entry>(), anden = new Map<ISODateString, Entry>()] = grupper;
  const harForskelligeSatser = [...anden].some(([date, entry]) => {
    const modsvar = foerste.get(date);
    return modsvar !== undefined && modsvar.components.feriePct !== entry.components.feriePct;
  });
  const sorteret = (entries: ReadonlyMap<ISODateString, Entry>): (readonly [ISODateString, Entry])[] =>
    [...entries].sort(([a], [b]) => a.localeCompare(b));
  const rows = harForskelligeSatser
    ? [...sorteret(foerste), ...sorteret(anden)]
    : sorteret(new Map([...foerste, ...anden]));
  if (rows.length === 0) return null;
  // Kildens kolonner bevares, også når fx SH-satsen aktuelt er 0 ved almindelig løn på helligdage.
  // Kolonnevalget er producentmetadata; visningen må ikke genindlæse overenskomstens satser.
  const sourceColumns = new Set<keyof FormulaComponents>((params.segments ?? []).flatMap(
    (segment) => segment.regulering?.sourceColumns ?? []
  ));
  const show = (key: keyof FormulaComponents) => sourceColumns.has(key)
    || rows.some(([, value]) => !isEffectivelyZero(value.components[key]));
  const percentageColumns = [
    ['feriePct', resolveReguleringsvaerdierFerieHeader(rows.map(([, value]) => value.components.feriePct))], ['shSoPct', 'SH/SO'],
    ['fritvalgPct', 'Fritvalg'], ['storeBededagPct', REGULERINGSVAERDIER_STORE_BEDEDAG_HEADER],
    ['pensionPct', REGULERINGSVAERDIER_PENSION_HEADER],
  ] as const;
  const visibleColumns = percentageColumns.filter(([key]) => show(key));
  const firstDate = rows.reduce((tidligst, [date]) => date < tidligst ? date : tidligst, rows[0][0]);
  return {
    columns: [REGULERINGSVAERDIER_FRA_DATO_HEADER, resolveReguleringsvaerdierLoenHeader(params.segments),
      ...visibleColumns.map(([, label]) => label)],
    rows: mergeConsecutiveValueRows(rows.map(([date, { components, wageBaseValue, wageSupplement }]) => [
      formatDateShort(date), wageSupplement !== undefined && wageSupplement > 0 && wageBaseValue !== undefined
        ? `${formatCurrency(wageBaseValue)} (+ ${formatCurrency(wageSupplement)} kr.)`
        : formatCurrency(components.baseValue),
      // Alle former viser satserne med to decimaler, så samme sats ikke står som «12,5 %» under én form
      // og «12,50 %» under en anden.
      ...visibleColumns.map(([key]) => formatPercentCellFromRaw(components[key])),
    ]), { preserveFirstColumnValues: buildPreservedDateLabels(params.anvendtReguleringsdato) }),
    tidligsteSatsGaelderFra: resolveTidligsteSatsGaelderFra(firstDate, params.anvendtReguleringsdato),
  };
};

export const buildReguleringsvaerdierTableData = (params: Readonly<{
  ansaettelsesforhold: ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];
  anvendtReguleringsdato: ISODateString | undefined;
  tafFra: ISODateString;
  tafTil: ISODateString;
  segments?: readonly LoenudviklingSegment[];
  // Motorens autoritative kildeserie. Både dokument- og kontrolprojektionen modtager samme model;
  // manglende serie fail-closer den pågældende tabel frem for at genindlæse rå kildedata.
  forloeb?: ReguleringForloeb;
}>): ReguleringValuesTableData | null => {
  const { ansaettelsesforhold, anvendtReguleringsdato, tafFra, tafTil, forloeb } = params;
  const grundlag = ansaettelsesforhold.loenudviklingBeregningsgrundlag;

  if (grundlag === 'Overenskomst' || grundlag === 'Manuelt angivet') {
    return buildEvaluatedPackageTable(params);
  }

  if (grundlag === 'Manuel procentsats') {
    const entries = forloeb?.kind === 'manuelProcentsats' ? forloeb.entries : [];
    const relevantRows = entries.filter((entry) => entry.isBase || entry.startIso <= tafTil);
    if (relevantRows.length === 0) return null;
    return {
      columns: ['Dato', 'Procent', 'Indeks', 'Akkumuleret'],
      rows: relevantRows.map((entry) => [
        formatDateShort(entry.startIso),
        // Fast to decimaler (også ",00") på procentkolonnen.
        `${formatAsAmount(entry.procent, 2)} %`,
        formatIndexValue(entry.anvendtIndeks),
        formatManuelProcentsatsAkkumuleretPct(entry.anvendtPct),
      ]),
    };
  }

  if (grundlag === 'Statistik') {
    const modelLabel = (ansaettelsesforhold.loenudviklingStatistikModel ?? '').trim();
    if (modelLabel === '') return null;

    if (isAslStatistikModel(modelLabel)) {
      const values = new Map<string, number>();
      for (const segment of params.segments ?? []) {
        const bevis = segment.regulering;
        if (bevis?.sourceKind !== 'asl') continue;
        if (bevis.referenceDate) values.set(bevis.referenceDate.slice(0, 4), bevis.referenceValue);
        if (bevis.periodRateDate) values.set(bevis.periodRateDate.slice(0, 4), bevis.periodValue);
      }
      if (values.size === 0) return null;
      return {
        columns: ['År', 'Maksimum årsløn'],
        rows: [...values].sort(([a], [b]) => a.localeCompare(b))
          .map(([year, value]) => [year, formatCurrency(value)]),
      };
    }

    const modelId = resolveStatistikModelIdFromLabel(modelLabel);
    if (!modelId) return null;
    // Statistik-kvartalsserien kommer udelukkende fra motorens forløb.
    const periodStarts = forloeb?.kind === 'statistik' ? forloeb.entries : [];
    if (periodStarts.length === 0) return null;

    const decimals = forloeb?.kind === 'statistik' ? forloeb.displayDecimals : 2;
    const formatIndex = (value: number) =>
      formatAsAmount(value, decimals);

    const relevantRealDates = resolveRelevantRealDatesForTafScope(
      periodStarts.map((period) => period.startIso),
      tafFra,
      tafTil,
      anvendtReguleringsdato
    );
    if (relevantRealDates.length === 0) return null;
    // Basisankeret medtager indeksperioden i kraft på reguleringsdatoen (formlens nævner), hvis den
    // ikke allerede indgår. Ingen syntetisk reguleringsdato-række; tabellen viser indeksperioden ved
    // reguleringsvinduets start og hver efterfølgende periode. Findes ingen periode på/før
    // reguleringsdatoen, viser tabellen den tidligste kendte periode og ledsages af en note.
    const rows: string[][] = relevantRealDates.flatMap((iso) => {
      const period = findLatestByDateInSortedList(periodStarts, iso, 'statistik:presentation');
      if (!period) return [];
      return [[period.kvartal, formatDateShort(iso), formatIndex(period.indeksvaerdi)]];
    });
    return {
      columns: ['Kvartal', 'Startdato', 'Indeksværdi'],
      rows: mergeConsecutiveValueRows(rows),
      // Kildens uscopede tidligste periode (periodStarts er sorteret stigende), IKKE relevantRealDates[0].
      tidligsteSatsGaelderFra: resolveTidligsteSatsGaelderFra(periodStarts[0].startIso, anvendtReguleringsdato),
    };
  }

  if (grundlag === 'KRL satstabel') {
    const krlId = ansaettelsesforhold.loenudviklingKRLSatstabel;
    if (!krlId || !isKRLSatstabelId(krlId)) return null;

    const formatKrlPct = (value: number): string =>
      formatAsAmount(value, KRL_REGULERING_PCT_DECIMALS) + ' %';

    // KRL-periodeserien kommer udelukkende fra motorens forløb.
    const periodStarts = forloeb?.kind === 'krl' ? forloeb.entries : [];
    if (periodStarts.length === 0) return null;

    const relevantRealDates = resolveRelevantRealDatesForTafScope(
      periodStarts.map((period) => period.startIso),
      tafFra,
      tafTil,
      anvendtReguleringsdato
    );
    if (relevantRealDates.length === 0) return null;
    // Basisankeret medtager reguleringsprocenten i kraft på reguleringsdatoen (formlens nævner), hvis
    // den ikke allerede indgår. Ingen syntetisk reguleringsdato-række; tabellen viser
    // reguleringsprocenten ved reguleringsvinduets start og hver efterfølgende ændring. Findes ingen
    // sats på/før reguleringsdatoen, viser tabellen den tidligste kendte sats og ledsages af en note.
    const rows: string[][] = relevantRealDates.flatMap((iso) => {
      const period = findLatestByDateInSortedList(periodStarts, iso, 'krl:presentation');
      if (!period) return [];
      return [[formatDateShort(iso), formatKrlPct(period.reguleringsPct)]];
    });
    return {
      columns: ['Fra-dato', 'Reguleringsprocent'],
      rows: mergeConsecutiveValueRows(rows),
      // Kildens uscopede tidligste sats (periodStarts er sorteret stigende), IKKE relevantRealDates[0].
      tidligsteSatsGaelderFra: resolveTidligsteSatsGaelderFra(periodStarts[0].startIso, anvendtReguleringsdato),
    };
  }

  if (grundlag === 'KL-lønaftaler') {
    // Samme afrundede kædetrin som beløbet, også trin mellem reference og det viste TAF-vindue.
    // Hver månedsløn har sin egen kæde, når opgørelsen har én ved fuld og én ved delvis uarbejdsdygtighed.
    const columns = ['Dato', 'Retning', 'Regulering', 'Løn før', 'Løn efter'];
    const trinraekker = (segments: readonly LoenudviklingSegment[]): string[][] => {
      const trin = new Map<string, KlLoenaftalerReguleringTrin>();
      for (const segment of segments) {
        for (const step of segment.regulering?.klTrin ?? []) trin.set(`${step.retning}:${step.dato}`, step);
      }
      return [...trin.values()].map((step) => [
        formatDateShort(step.dato), step.retning === 'tilbage' ? 'Baglæns' : 'Fremad',
        `${formatAsAmount(step.pct, 2)} %`, formatCurrency(step.loenFoer), formatCurrency(step.loenEfter),
      ]);
    };
    const basisbevis = (segments: readonly LoenudviklingSegment[]) =>
      segments.find((segment) => segment.regulering?.kind === 'klLoenaftaler')?.regulering;
    const ellerBasis = (raekker: string[][], segments: readonly LoenudviklingSegment[]): string[][] => {
      const bevis = basisbevis(segments);
      return raekker.length > 0 || bevis?.referenceDate === undefined
        ? raekker
        : [[formatDateShort(bevis.referenceDate), 'Basis', '-', formatCurrency(bevis.referenceValue), formatCurrency(bevis.referenceValue)]];
    };
    const segments = params.segments ?? [];
    const [fuld = [], delvis = []] = grupperEfterTilstand(segments);
    // Er månedslønnen den samme i begge tilstande, er der kun én kæde at vise.
    if (delvis.length > 0 && erOffentligtLoenreguleret(ansaettelsesforhold)
      && basisbevis(fuld)?.referenceValue !== basisbevis(delvis)?.referenceValue) {
      const [fuldeRaekker, delviseRaekker] = [ellerBasis(trinraekker(fuld), fuld), ellerBasis(trinraekker(delvis), delvis)];
      return {
        columns,
        rows: [...fuldeRaekker, ...delviseRaekker],
        tilstandsgrupper: [{ loenpakke: 'feriegodtgoerelse', rows: fuldeRaekker }, { loenpakke: 'ferietillaeg', rows: delviseRaekker }],
      };
    }
    const rows = ellerBasis([...trinraekker(fuld), ...trinraekker(delvis)], segments);
    return rows.length === 0 ? null : { columns, rows };
  }

  return null;
};

/** Formatterer udelukkende motorens anvendte regulering; der vælges aldrig satser her. */
export const buildReguleringIndexRows = (params: Readonly<{
  segments: readonly LoenudviklingSegment[];
  ansaettelsesforhold: ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];
  anvendtReguleringsdato: ISODateString | undefined;
  tafBeregningsenhed: TafBeregningsenhed;
  forloeb?: ReguleringForloeb;
}>): readonly ReguleringIndexRow[] => {
  const { segments } = params;
  const components = segments.flatMap((segment) => {
    const bevis = segment.regulering;
    return [bevis?.referenceComponents, bevis?.periodComponents].filter(
      (value): value is Pakkekomponenter => value !== undefined
    );
  });
  const visibility: FormulaVisibility = {
    showFritvalg: components.some((value) => !isEffectivelyZero(value.fritvalgPct)),
    showShSo: components.some((value) => !isEffectivelyZero(value.shSoPct)),
    showPension: components.some((value) => !isEffectivelyZero(value.pensionPct)),
    showStoreBededag: components.some((value) => !isEffectivelyZero(value.storeBededagPct)),
  };
  const rows: IndexRowWithIso[] = segments.map((segment) => {
    const bevis = segment.regulering;
    if (!bevis) throw new Error('Motorens reguleringsgrundlag mangler ved visning');
    let indeksberegning = '';
    let indeks = '';
    let loenudvikling: string;
    let reguleretLoen: string | undefined;
    if (bevis.kind === 'klLoenaftaler') {
      if (segment.reguleretLoenOre === undefined) throw new Error('Motorens regulerede KL-løn mangler ved visning');
      reguleretLoen = formatAsAmount(toKroner(segment.reguleretLoenOre), 2);
      loenudvikling = bevis.periodePct === undefined ? '' : `${formatAsAmount(bevis.periodePct, 2)} %`;
    } else {
      // Indekset og procenten viser den faktor, der faktisk anvendes efter formens afrunding.
      // De genberegnes ikke fra en separat inputprojektion: så kunne de afvige fra beløbet.
      indeks = formatIndexValue(100 + bevis.appliedDeltaPct);
      loenudvikling = isEffectivelyZero(bevis.appliedDeltaPct) ? ''
        : `${bevis.appliedDeltaPct > 0 ? '+ ' : '- '}${formatAsAmount(Math.abs(bevis.appliedDeltaPct), 2)} %`;
      if (bevis.referenceComponents && bevis.periodComponents) {
        indeksberegning = buildIndexFormulaDisplay(
          buildFormulaText(bevis.periodComponents, visibility),
          buildFormulaText(bevis.referenceComponents, visibility),
          bevis.periodValue, bevis.referenceValue, false
        );
      } else if (bevis.kind === 'ingen') {
        indeksberegning = '100,00';
      } else {
        const formatValue = bevis.sourceKind === 'asl' ? formatCurrency
          : (value: number) => formatAsAmount(value, bevis.displayDecimals ?? 2);
        indeksberegning = buildIndexFormulaDisplay(
          formatValue(bevis.periodValue), formatValue(bevis.referenceValue),
          bevis.periodValue, bevis.referenceValue, true
        );
      }
      if (bevis.fritvalgsbidragPct !== undefined) {
        indeksberegning = `${indeksberegning} x ${formatAsAmount(100 + bevis.fritvalgsbidragPct, 2)} %`;
      }
    }
    return {
      fraIso: segment.fra, tilIso: segment.til,
      fraDato: formatDateShort(segment.fra), tilDato: formatDateShort(segment.til),
      indeksberegning, indeks, loenudvikling,
      ...(reguleretLoen !== undefined ? { reguleretLoen } : {}),
      signature: `${indeksberegning}|${indeks}|${loenudvikling}|${reguleretLoen ?? ''}`,
    };
  });
  // Store Bededag-grænsen skal fortsat kunne ses, selv når de afrundede faktorer er ens.
  return mergeConsecutiveRowsWithSameCalculation(rows, {
    preserveStartIsos: new Set([STORE_BEDEDAG_START]),
  });
};

/** Forklarer fritvalgsbidraget, når det er lagt til lønnen uden om reguleringen (`regulering/fritvalgsbidrag.ts`). */
export const resolveFritvalgsbidragslinje = (segments: readonly LoenudviklingSegment[]): string | null => {
  const medBidrag = segments.filter(({ regulering }) => regulering?.fritvalgsbidragPct !== undefined);
  if (medBidrag.length === 0) return null;
  const [foerste] = medBidrag.map(({ fra }) => fra).sort();
  const aendringer = Array.from(new Set(medBidrag.map(({ regulering }) => {
    const pct = regulering?.fritvalgsbidragPct ?? 0;
    return `${pct > 0 ? '+' : '-'} ${formatAsAmount(Math.abs(pct), 2)} %`;
  })));
  return `Lønnen er fra den ${formatIsoDateLong(foerste)} reguleret med ${joinMedOg(aendringer)} for det årlige fritvalgsbidrag, som afløser 6. ferieuge.`;
};

/** Forklaringsteksten beskriver kun komponentstigninger, som motoren faktisk anvender mod sin reference. */
export const resolveReguleringTillaegsStigninger = (segments: readonly LoenudviklingSegment[]): readonly string[] => {
  const labels = [
    ['fritvalgPct', 'fritvalg'], ['shSoPct', 'SH/SO'],
    ['storeBededagPct', 'Store Bededagstillæg'], ['pensionPct', 'AG-pension'],
  ] as const;
  return labels.filter(([key]) => segments.some((segment) => {
    const bevis = segment.regulering;
    return bevis?.periodComponents !== undefined && bevis.referenceComponents !== undefined
      && isGreaterThanWithTolerance(bevis.periodComponents[key], bevis.referenceComponents[key]);
  })).map(([, label]) => label);
};
