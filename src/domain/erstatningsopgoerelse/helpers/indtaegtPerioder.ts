import { resolveIndkomstFerieperioder, udgaarLoenUnderFerie } from './indkomstFerieperioder';
import type {
  ErstatningsopgoerelseValues,
  StandardLoenTableRow,
  Loenperiode,
  OffentligeYdelserRow,
} from '../../../schemas/formSchemas';
import type { TafCalculationValues } from '../engines/tafCalculationInput';
import type { ISODateString } from '../../../types/branded';
import { coerceToISODateString, dateToISO, isISODateString, parseISODate } from '../../../types/branded';
import { calculateStandardLoenProjectedAmounts, type StandardLoenProjectedAmounts } from '../../aarsloen/standardLoenRowCalculations';
import { parseAmount } from '../../../utils/numberParsing';
import { createDate } from '../../../utils/dateUtils';
import { resolveYdelsestype } from '../../../data/ydelsestyper';
import { type DateInterval, type IsoRange, validateIsoRange } from '../../../utils/isoDateHelpers';
import { mergeIsoDateRanges } from '../engines/isoRangeAlgebra';
import { mergeTafRanges, type TafRange } from '../engines/tafRanges';
import {
  buildClampedTafRanges,
  clampTafRange,
  resolveTafEoPeriodeBounds,
  resolveTafFejlgivendeBounds,
} from '../validation/tafPeriodConstraints';
import { getStandardLoenErrorRowIdSet } from '../validation/indkomstRowValidation';
import { isStandardLoenTableValueEffectivelyEmptyForValidation } from '../../standardLoen/standardLoenTableValidation';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM } from './tafBeregningsenhed';
import { parseAarsloenRowInterval } from '../../aarsloen/aarsloenRowInterval';
import { buildFeriedageSetForRange, buildShDageSetFromIsoRange, buildTafFeriedageSet } from '../engines/tafDaySets';
import { buildLoenindkomstRateSegments } from './loenindkomstSatser';
import {
  konstantLoenpakke,
  resolveAnvendtFeriesats,
  resolveLoenpakkeFordeling,
  type LoenpakkeFordeling,
} from './loenpakke';
import { kraeverLoenraekkenSatser } from './loenindkomstSatsTabel';
import {
  buildOffentligYdelsePeriodiseringsGrundlag,
  buildFallbackAllocationDaysForInterval,
  countOffentligYdelseOverlapDage,
  buildLoenArbejdsdageSet,
  periodiserBeloebForOffentligYdelseMedGrundlag,
  SYGEDAGPENGE_SH_CUTOFF,
} from '../engines/periodiseringsMotor';
import { iterateDatesInclusive } from '../../../utils/isoDateHelpers';
import { roundHeleKroner, roundKroner } from '../../money/money';

export type { IsoRange } from '../../../utils/isoDateHelpers';
export { parseAarsloenRowInterval } from '../../aarsloen/aarsloenRowInterval';

export type IncomeEmployerAmount = Readonly<{
  id: string;
  index: number;
  name: string;
  amount: number;
  breakdown: Readonly<{
    loenPlusLoen2: number;
    loenPlusLoen2PlusIkkePensLoen: number;
    fpFvShSo: number;
    pension: number;
    atp: number;
    samlet: number;
  }>;
  /** Sat, når ansættelsesforholdet har løn under ferie, og TAF opgøres i arbejdsdage. */
  loenUnderFerie?: IncomeLoenUnderFerie;
}>;

/**
 * Lønnen for feriedage i beregningsperioden, som er taget ud af `amount` og `breakdown`. Uden for beregningsperioden
 * er fradraget 0 her: i TAF-perioderne udgår lønnen dag for dag, før rækkerne summeres.
 */
export type IncomeLoenUnderFerie = Readonly<{
  /** Feriedagene blandt de arbejdsdage, ansættelsesforholdets egne lønrækker dækker. */
  feriedage: number;
  /** Feriedagenes andel af de dækkede arbejdsdage – samme andel er taget ud af alle dele af indkomsten. */
  andel: number;
  /** Lønnen (inkl. ikke-pensionsgivende løn, før tillæg og pension), før feriedagenes andel blev taget ud. */
  loenFoerFradrag: number;
}>;

export type IncomeBenefitAmount = Readonly<{
  typeKey: string;
  label: string;
  amount: number;
}>;

export type IncomePeriodResult = Readonly<{
  employers: readonly IncomeEmployerAmount[];
  benefits: readonly IncomeBenefitAmount[];
}>;

/**
 * En indtægtskilde (ansættelsesforhold eller ydelsestype), hvis rækker i perioden SAMLET er negative.
 *
 * Negative rækker regnes med og modregnes i kildens øvrige indtægt (bevidst valg). Er
 * kildens samlede indtægt i perioden negativ, er der ingen positiv indtægt at modregne i, og motorerne
 * (lønudviklingens basisløn, indkomstgrundlaget, fradragets sum) forudsætter en ikke-negativ indtægt pr. kilde.
 * Kilden indgår derfor IKKE i `employers`/`benefits`, men meldes her, så validatoren kan spærre med en
 * navngiven fejl i stedet for, at kilden forsvinder tavst. En samlet negativ kilde spærrer i begge perioder.
 */
export type IncomeNegativeSource = Readonly<
  | { kind: 'employer'; id: string; index: number; name: string; amount: number }
  // `sourceRowId`: den række, fejllinket skal pege på – første negative række af typen, ellers første række.
  | { kind: 'benefit'; typeKey: string; label: string; amount: number; sourceRowId: string }
>;

export type IncomePeriodResultDetailed = IncomePeriodResult & Readonly<{
  negativeSources: readonly IncomeNegativeSource[];
}>;

/**
 * Under denne grænse er en sum nul. Positive og negative rækker, der går lige op (+x og −x), kan efterlade
 * flydende-komma-støj som ±1e-13, der ellers ville blive en post på «-0,00 kr.».
 */
const INCOME_ZERO_EPSILON = 1e-9;
const isEffectivelyZero = (amount: number): boolean => Math.abs(amount) < INCOME_ZERO_EPSILON;

/**
 * ENESTE navn for et ansættelsesforhold i dokumenter, bilag og beregningstekster: det indtastede
 * arbejdsstednavn, ellers kortets egen overskrift på Lønindkomst, «Ansættelsesforhold N» (1-indekseret
 * position i `loenindkomstAnsaettelsesforhold`).
 *
 * Én fælles reserve er nødvendig: med en reserve pr. modul kan samme unavngivne ansættelsesforhold hedde to
 * ting i ét dokument, og to unavngivne kan hedde det samme. `index` er positionen i HELE listen, aldrig i en filtreret
 * delmængde – ellers flytter nummeret sig væk fra skærmens.
 */
export const resolveAnsaettelsesforholdNavn = (
  navn: string | undefined,
  index: number,
  /**
   * Alle ansættelsesforholds arbejdsstednavne i skærmens rækkefølge. Rammer navnet et andet ansættelsesforholds
   * navn – også dets standardnavn «Ansættelsesforhold N» – bruges Lønindkomsts kortoverskrift, så to ens
   * overskrifter kan skelnes. Udelades kun, hvor listen ikke er kendt.
   */
  alleNavne?: readonly (string | undefined)[]
): string => {
  const trimmet = (navn ?? '').trim();
  if (trimmet === '') return `Ansættelsesforhold ${index + 1}`;
  const ens = alleNavne?.some((andet, andenIndex) => {
    if (andenIndex === index) return false;
    const andetTrimmet = (andet ?? '').trim();
    return (andetTrimmet === '' ? `Ansættelsesforhold ${andenIndex + 1}` : andetTrimmet) === trimmet;
  }) ?? false;
  return ens ? formatAnsaettelsesforholdKortOverskrift(trimmet, index) : trimmet;
};

/**
 * ENESTE kortoverskrift for et ansættelsesforhold på Lønindkomst: «Ansættelsesforhold N» og, når et arbejdsstednavn
 * er indtastet, «Ansættelsesforhold N (navn)». Kortet og sletedialogen deler den, så dialogen nævner præcis det kort,
 * brugeren klikkede på – også når to kort har samme navn. `index` er positionen i hele listen.
 */
export const formatAnsaettelsesforholdKortOverskrift = (navn: string | undefined, index: number): string => {
  const trimmet = (navn ?? '').trim();
  const nummer = `Ansættelsesforhold ${index + 1}`;
  return trimmet === '' ? nummer : `${nummer} (${trimmet})`;
};

/** Arbejdsstednavnene til {@link resolveAnsaettelsesforholdNavn}s skelnen. */
export const ansaettelsesforholdNavne = (
  ansaettelsesforhold: readonly Readonly<{ navnPaaArbejdssted?: string | undefined }>[] | undefined
): readonly (string | undefined)[] => (ansaettelsesforhold ?? []).map((af) => af.navnPaaArbejdssted);

/**
 * Hvordan lønnen for feriedage behandles hos de ansættelsesforhold, der har løn under ferie, når TAF opgøres i
 * arbejdsdage (periodisering-contract.md §6). Uden løn under ferie, i måneder og for ydelser har valget ingen virkning.
 *
 * - `'taf'`: hver feriedags løn udgår af den lønrække, den ligger i. En række helt i ferie udgår dermed.
 * - `'beregningsperiode'`: indkomsten nedsættes med feriedagenes andel af de arbejdsdage, ansættelsesforholdets
 *   egne rækker dækker, så resultatet ikke afhænger af, hvornår i perioden ferien lå.
 * - `'medregnes'`: lønnen for feriedage bliver stående. Kun til grafens indtægtsniveau.
 */
export type LoenUnderFerieRegel = 'taf' | 'beregningsperiode' | 'medregnes';

export type LoenUnderFerieGrundlag = Readonly<{
  regel: LoenUnderFerieRegel;
  /** Hverdage uden SH-dage, inklusive feriedage: de dage, lønnen for ansættelsesforhold med løn under ferie dækker. */
  hverdage: ReadonlySet<ISODateString>;
  /** Feriedagene i de perioder, konteksten er bygget til – daterede og løse. */
  feriedage: ReadonlySet<ISODateString>;
}>;

export type IncomeCalculationContext = Readonly<{
  boundsFra: ISODateString;
  boundsTil: ISODateString;
  arbejdsdageSet: ReadonlySet<ISODateString>;
  regel: LoenUnderFerieRegel;
  /** Ferieydelsen, hver løndag regnes med. */
  loenpakker: LoenpakkeFordeling;
  /** Findes kun i arbejdsdage, når mindst ét ansættelsesforhold har løn under ferie. */
  loenUnderFerie?: LoenUnderFerieGrundlag;
  shDaysForYdelser: ReadonlySet<ISODateString>;
  loenErrorRowIdsByEmploymentId: ReadonlyMap<string, ReadonlySet<string>>;
}>;

type RowEligibility = 'empty' | 'invalid' | 'valid';

/**
 * TAF-perioderne, beskåret til «Vedrører perioden»: første og sidste dag med TAF i erstatningsperioden. Det er de
 * grænser, reguleringens dækning måles mod (kontrolrækkerne og de manuelle tabellers advarsel om udløb).
 */
export const resolveTafBoundaryDatesInSkadetPeriode = (
  values: Pick<ErstatningsopgoerelseValues, 'vedroererPeriodeFra' | 'vedroererPeriodeTil' | 'tafPerioder'>
): Readonly<{ first?: ISODateString; last?: ISODateString }> => {
  const periodeTil = isISODateString(values.vedroererPeriodeTil) ? values.vedroererPeriodeTil : undefined;
  if (!periodeTil) return {};
  const periodeFra = isISODateString(values.vedroererPeriodeFra) ? values.vedroererPeriodeFra : undefined;
  const periodRange = periodeFra && periodeFra <= periodeTil ? { fra: periodeFra, til: periodeTil } : null;

  let first: ISODateString | undefined;
  let last: ISODateString | undefined;

  for (const row of values.tafPerioder ?? []) {
    if (!isISODateString(row.fra) || !isISODateString(row.til)) continue;
    if (row.fra > row.til) continue;

    if (periodRange) {
      if (row.til < periodRange.fra || row.fra > periodRange.til) continue;
      const firstCandidate = row.fra < periodRange.fra ? periodRange.fra : row.fra;
      const lastCandidate = row.til > periodRange.til ? periodRange.til : row.til;
      if (!first || firstCandidate < first) first = firstCandidate;
      if (!last || lastCandidate > last) last = lastCandidate;
      continue;
    }

    if (!first || row.fra < first) first = row.fra;
    if (!last || row.til > last) last = row.til;
  }

  return { first, last };
};

/**
 * Afrunding af benefit-beløb til "Indtægter i erstatningsperioden"-linjen og TAF-fordeling.
 *
 * `useWholeKronerForMidlertidigtEet` skal sættes når togglen
 * `midlertidigtEetFraEetSiden === 'Ja'` er aktiv, og runder importeret midlertidigt EET i
 * hele kroner (øvrige benefits/manuelle rækker: 2 decimaler).
 *
 * VIGTIGT: Denne funktion runder den urundede TOTALSUM én gang og bruges kun på de RÅ stier
 * (dagsgrundlaget og beregningsperiode-projektionen). Det
 * AUTORITATIVE midlertidigt EET-FRADRAG bruger IKKE denne funktion – det hentes fra den
 * kanoniske, pr.-periode-afrundede bilagskilde via
 * `sumMidlertidigtEetBeregnetEetKronerForTafRanges`, så fradraget matcher "Midlertidig EET"-
 * bilagets sammentælling bit for bit (jf. `midlertidigtEetBilagGroups.ts`). Bland ikke de to:
 * total-runding her ≠ pr.-periode-runding i bilaget, og dét var netop 42.790/42.791-fejlen.
 */
export const roundIncomeBenefitAmountKroner = (
  typeKey: string,
  amount: number,
  useWholeKronerForMidlertidigtEet: boolean
): number =>
  typeKey === 'midlertidigt_eet' && useWholeKronerForMidlertidigtEet
    ? roundHeleKroner(amount)
    : roundKroner(amount);

const isLoenRowEffectivelyEmptyForLoenperiode = (row: StandardLoenTableRow, loenperiode: Loenperiode): boolean => {
  const periodKeys: ReadonlyArray<keyof StandardLoenTableRow> = loenperiode === 'maaned'
    ? ['col0_maaned', 'col1_maaned']
    : loenperiode === 'uge'
      ? ['col0_uge', 'col1_uge']
      : ['col0_dag', 'col1_dag'];

  const keys: ReadonlyArray<keyof StandardLoenTableRow> = [...periodKeys, 'col2', 'col3', 'col4', 'col5'];
  return keys.every((key) => isStandardLoenTableValueEffectivelyEmptyForValidation(row[key]));
};

const parseOffentligInterval = (row: OffentligeYdelserRow): DateInterval | null => {
  const fraIso = coerceToISODateString(row.fraDato);
  const tilIso = coerceToISODateString(row.tilDato);
  if (!fraIso || !tilIso) return null;
  const fra = parseISODate(fraIso);
  const til = parseISODate(tilIso);
  if (!fra || !til) return null;
  if (fra > til) return null;
  return {
    start: createDate(fra.getUTCFullYear(), fra.getUTCMonth(), fra.getUTCDate()),
    end: createDate(til.getUTCFullYear(), til.getUTCMonth(), til.getUTCDate()),
  };
};

// Opslaget bor i `data/ydelsestyper`, så dagsgrundlaget bruger samme ydelsestype som
// indtægtssiden gør. Lå de hver sit sted, kunne de to sider af sammentællingen se forskellige
// ydelser – se resolverens egen kommentar.

/**
 * Alle indtastede TAF-perioder efter trin 1 og 2 i `buildTafRanges` – altså UDEN den stille clamping til
 * EO-perioden. Bruges kun af sygeferiegodtgørelsens 4-månedersgrænse ved skader før 2015: retten gælder
 * sammenlagt 4 måneder fra skaden, uanset hvor mange opgørelser forløbet er delt på, så perioder før denne
 * opgørelses periode skal tælles med (bevidst valg). Kravet selv regnes fortsat kun
 * for opgørelsens periode.
 */
export const buildTafRangesUdenEoPeriode = (
  values: TafCalculationValues,
  options?: Readonly<{ skadedatoISO?: ISODateString }>
): TafRange[] => {
  // 1. Clamp mod fejlgivende øvre grænser (differencekrav, endelig EET, og ved skader
  //    opstået før 2011-06-16 tillige midlertidig EET) – validator rapporterer violation
  const constraintSource = { ...values, skadedatoISO: options?.skadedatoISO };
  const fejlgivendeBounds = resolveTafFejlgivendeBounds(constraintSource);
  const afterFejlgivende = buildClampedTafRanges(values.tafPerioder ?? [], fejlgivendeBounds);
  // 2. Merge overlappende og tilstødende ranges med samme tilstand
  return mergeTafRanges(afterFejlgivende);
};

/**
 * TAF-perioderne i opgørelsen, hver med sin tilstand. En sammenhængende periode med et skift i tilstand er to
 * perioder. En læser, hvis tal eller tekst ikke må ændre sig ved et skift, lægger dem sammen med `mergeIsoDateRanges`.
 */
export const buildTafRanges = (
  values: TafCalculationValues,
  options?: Readonly<{ skadedatoISO?: ISODateString }>
): TafRange[] => {
  // Tre-trins clamping (jf. eo-snapshot-contract.md §2.3); trin 1 og 2 i `buildTafRangesUdenEoPeriode`.
  const merged = buildTafRangesUdenEoPeriode(values, options);
  // 3. Stille clamping mod EO-perioden (ingen fejlindikation)
  const eoBounds = resolveTafEoPeriodeBounds(values);
  const result: TafRange[] = [];
  for (const range of merged) {
    const clamped = clampTafRange(range, eoBounds);
    if (clamped) result.push(clamped);
  }
  return result;
};

export const buildBeregningsperiodeRange = (
  values: TafCalculationValues
): IsoRange | undefined => {
  if (!isISODateString(values.tafBeregningsperiodeFra) || !isISODateString(values.tafBeregningsperiodeTil)) {
    return undefined;
  }
  return validateIsoRange(values.tafBeregningsperiodeFra, values.tafBeregningsperiodeTil);
};

export const buildIncomeSourceRanges = (
  values: TafCalculationValues
): IsoRange[] => {
  const ranges: IsoRange[] = [];

  for (const af of values.loenindkomstAnsaettelsesforhold ?? []) {
    for (const row of af.indtaegtsoplysningerTableData ?? []) {
      if (isLoenRowEffectivelyEmptyForLoenperiode(row, af.loenperiode)) continue;
      const interval = parseAarsloenRowInterval(row, af.loenperiode);
      const fra = interval ? dateToISO(interval.start) : undefined;
      const til = interval ? dateToISO(interval.end) : undefined;
      if (fra && til) ranges.push({ fra, til });
    }
  }

  for (const row of values.offentligeYdelserRows ?? []) {
    const interval = parseOffentligInterval(row);
    const fra = interval ? dateToISO(interval.start) : undefined;
    const til = interval ? dateToISO(interval.end) : undefined;
    if (fra && til) ranges.push({ fra, til });
  }

  return ranges.sort((a, b) => (a.fra < b.fra ? -1 : a.fra > b.fra ? 1 : a.til < b.til ? -1 : a.til > b.til ? 1 : 0));
};

export const buildIncomeInputRanges = (
  values: TafCalculationValues
): IsoRange[] => mergeIsoDateRanges(buildIncomeSourceRanges(values), { mergeAdjacent: true });

const resolveIncomeBounds = (
  values: TafCalculationValues,
  ranges: readonly IsoRange[]
): Readonly<{ boundsFra: ISODateString; boundsTil: ISODateString } | null> => {
  const ansaettelser = values.loenindkomstAnsaettelsesforhold ?? [];
  const allLoenIntervals: DateInterval[] = [];
  ansaettelser.forEach((af) => {
    (af.indtaegtsoplysningerTableData ?? []).forEach((row) => {
      const interval = parseAarsloenRowInterval(row, af.loenperiode);
      if (!interval) return;
      allLoenIntervals.push(interval);
    });
  });
  const allOffentligIntervals: DateInterval[] = [];
  (values.offentligeYdelserRows ?? []).forEach((row) => {
    const interval = parseOffentligInterval(row);
    if (!interval) return;
    allOffentligIntervals.push(interval);
  });

  const rangeBoundFra = ranges.reduce<ISODateString | undefined>((acc, range) => (acc ? (acc < range.fra ? acc : range.fra) : range.fra), undefined);
  const rangeBoundTil = ranges.reduce<ISODateString | undefined>((acc, range) => (acc ? (acc > range.til ? acc : range.til) : range.til), undefined);
  const intervalBoundFra = allLoenIntervals.reduce<ISODateString | undefined>((acc, interval) => {
    const iso = dateToISO(interval.start);
    if (!iso) return acc;
    return acc ? (acc < iso ? acc : iso) : iso;
  }, undefined);
  const intervalBoundTil = allLoenIntervals.reduce<ISODateString | undefined>((acc, interval) => {
    const iso = dateToISO(interval.end);
    if (!iso) return acc;
    return acc ? (acc > iso ? acc : iso) : iso;
  }, undefined);
  const offentligIntervalBoundFra = allOffentligIntervals.reduce<ISODateString | undefined>((acc, interval) => {
    const iso = dateToISO(interval.start);
    if (!iso) return acc;
    return acc ? (acc < iso ? acc : iso) : iso;
  }, undefined);
  const offentligIntervalBoundTil = allOffentligIntervals.reduce<ISODateString | undefined>((acc, interval) => {
    const iso = dateToISO(interval.end);
    if (!iso) return acc;
    return acc ? (acc > iso ? acc : iso) : iso;
  }, undefined);

  const boundsFraCandidates = [rangeBoundFra, intervalBoundFra, offentligIntervalBoundFra, values.tafBeregningsperiodeFra].filter(
    (value): value is ISODateString => isISODateString(value)
  );
  const boundsTilCandidates = [rangeBoundTil, intervalBoundTil, offentligIntervalBoundTil, values.tafBeregningsperiodeTil].filter(
    (value): value is ISODateString => isISODateString(value)
  );
  const boundsFra = boundsFraCandidates.reduce<ISODateString | undefined>((acc, iso) => (acc ? (acc < iso ? acc : iso) : iso), undefined);
  const boundsTil = boundsTilCandidates.reduce<ISODateString | undefined>((acc, iso) => (acc ? (acc > iso ? acc : iso) : iso), undefined);
  if (!boundsFra || !boundsTil || boundsFra > boundsTil) return null;
  return { boundsFra, boundsTil };
};

const areRangesWithinBounds = (
  ranges: readonly IsoRange[],
  boundsFra: ISODateString,
  boundsTil: ISODateString
): boolean => ranges.every((range) => range.fra >= boundsFra && range.til <= boundsTil);

const isDateInRanges = (iso: ISODateString, ranges: readonly IsoRange[]): boolean =>
  ranges.some((range) => iso >= range.fra && iso <= range.til);

const buildLoenUnderFerieGrundlag = (
  values: TafCalculationValues,
  ranges: readonly IsoRange[],
  bounds: IsoRange,
  regel: LoenUnderFerieRegel
): LoenUnderFerieGrundlag | undefined => {
  if (!(values.loenindkomstAnsaettelsesforhold ?? []).some((af) => udgaarLoenUnderFerie(values, af))) return undefined;
  const feriedage = regel === 'taf'
    ? buildTafFeriedageSet(values.tafPerioder ?? [], values.ferieperioder ?? [], ranges)
    : regel === 'beregningsperiode'
      ? new Set(ranges.flatMap((range) =>
        [...buildFeriedageSetForRange(range, values.fravaerPerioder ?? [], values.uspecificeredeFerieFridage ?? 0)]))
      : new Set<ISODateString>();
  return { regel, hverdage: buildLoenArbejdsdageSet(bounds, []), feriedage };
};

/**
 * `rawRanges` skal være HELE perioden (alle TAF-perioder eller beregningsperioden), også når konteksten bagefter
 * bruges på en del af den: de løse feriedage placeres fra periodens start.
 */
export const buildIncomeCalculationContext = (
  values: TafCalculationValues,
  rawRanges: readonly IsoRange[],
  loenUnderFerieRegel: LoenUnderFerieRegel = 'taf'
): IncomeCalculationContext | null => {
  const ranges = mergeIsoDateRanges(rawRanges, { mergeAdjacent: true });
  if (ranges.length === 0) return null;
  const bounds = resolveIncomeBounds(values, ranges);
  if (!bounds) return null;

  const beregningsenhed = computeTafBeregningsenhed(values);
  const iArbejdsdage = beregningsenhed === TAF_BEREGNES_SOM.ARBEJDSDAGE;
  const boundsRange = { fra: bounds.boundsFra, til: bounds.boundsTil };
  const arbejdsdageSet = iArbejdsdage
    // Hver ferietabel i sin egen periode (`resolveIndkomstFerieperioder`).
    ? buildLoenArbejdsdageSet(boundsRange, resolveIndkomstFerieperioder(values))
    : new Set<ISODateString>();
  const loenUnderFerie = iArbejdsdage
    ? buildLoenUnderFerieGrundlag(values, ranges, boundsRange, loenUnderFerieRegel)
    : undefined;
  const shDaysForYdelser = buildShDageSetFromIsoRange(bounds.boundsFra, bounds.boundsTil);
  const fordeling = resolveLoenpakkeFordeling(values);
  const ansaettelser = values.loenindkomstAnsaettelsesforhold ?? [];
  const loenErrorRowIdsByEmploymentId = new Map<string, ReadonlySet<string>>(
    ansaettelser.map((af) => [af.id, getStandardLoenErrorRowIdSet(af.indtaegtsoplysningerTableData ?? [], af.loenperiode, af.tillaegAngivesSom)])
  );

  return {
    boundsFra: bounds.boundsFra,
    boundsTil: bounds.boundsTil,
    arbejdsdageSet,
    regel: loenUnderFerieRegel,
    // Beregningsperioden ligger før skaden og har ingen tilstand. Den får opgørelsens standardpakke, også hvor den
    // overlapper en TAF-periode; grundlønnens ferieydelse vælges udtrykkeligt, når satserne genberegnes på
    // reguleringsdatoen (`resolveBeregningsperiodeEmployerAtReguleringsdato`).
    loenpakker: loenUnderFerieRegel === 'beregningsperiode' ? konstantLoenpakke(fordeling.standard) : fordeling,
    ...(loenUnderFerie === undefined ? {} : { loenUnderFerie }),
    shDaysForYdelser,
    loenErrorRowIdsByEmploymentId,
  };
};

/** Den givne kontekst, når den dækker perioderne; ellers en ny med samme regel for løn under ferie. */
const resolveIncomeCalculationContext = (
  values: TafCalculationValues,
  ranges: readonly IsoRange[],
  context: IncomeCalculationContext | null | undefined
): IncomeCalculationContext | null =>
  context && areRangesWithinBounds(ranges, context.boundsFra, context.boundsTil)
    ? context
    : buildIncomeCalculationContext(values, ranges, context?.regel);

/** Den del af én lønrække, der ligger i perioderne – samme tal, som indgår i ansættelsesforholdets sum. */
export type LoenRowRangeShare = Readonly<{
  employmentIndex: number;
  row: StandardLoenTableRow;
  /** Dage, rækkens beløb fordeles på: arbejdsdage eller kalenderdage efter beregningsenheden. */
  allocationDayCount: number;
  /** Heraf dage i perioderne, hvis løn medregnes. */
  selectedDayCount: number;
  /** Alle fordelingsdage i perioderne – også feriedage, hvis løn udgår (`LoenUnderFerieRegel` `'taf'`). */
  dageIPerioderne: readonly ISODateString[];
  /** Rækken har ingen arbejdsdage og fordeles på fald-tilbage-dage (periodisering-contract.md §3A). */
  usesFallbackDays: boolean;
  projected: StandardLoenProjectedAmounts;
}>;

/** Den del af én ydelsesrække, der ligger i perioderne. */
export type YdelseRowRangeShare = Readonly<{
  row: OffentligeYdelserRow;
  typeKey: string;
  label: string;
  /** Rækkens samlede beløb (ydelse + tillæg). */
  amount: number;
  periodiseretAmount: number;
  periodisering: 'kalenderdage' | 'arbejdsdage';
  /** Dage, rækkens beløb fordeles på, og heraf dagene i perioderne. */
  periodiseringsDage: number;
  overlapDage: number;
  usesFallbackDays: boolean;
}>;

export type IncomeRowRangeShares = Readonly<{
  loenRows: readonly LoenRowRangeShare[];
  ydelseRows: readonly YdelseRowRangeShare[];
}>;

export type IncomeDayReceiver = Readonly<{
  loen: (employmentId: string, date: ISODateString, amounts: StandardLoenProjectedAmounts) => void;
  ydelse: (typeKey: string, date: ISODateString, amount: number) => void;
}>;

/**
 * Hver løn- og ydelsesrækkes andel i perioderne – rækkerne bag `buildIncomeForRanges`' summer.
 *
 * Beregningen summerer netop disse andele, og bilagets linje om delvist medregnede perioder læser dem
 * herfra. Der er derfor kun én fordelingsregel: linjen kan ikke vise et andet antal dage eller et andet beløb, end
 * beregningen bruger. Kun rækker med mindst én dag i perioderne kommer med – også når dagene alle er feriedage, hvis
 * løn udgår, og andelen derfor er 0. Nedsættelsen i beregningsperioden sker på ansættelsesforholdets sum og ikke her.
 */
export const buildIncomeRowSharesForRanges = (
  values: TafCalculationValues,
  rawRanges: readonly IsoRange[],
  context?: IncomeCalculationContext | null,
  skadedato?: ISODateString
): IncomeRowRangeShares => {
  const ranges = mergeIsoDateRanges(rawRanges, { mergeAdjacent: true });
  const areRangesDisjoint = ranges.every((range, index) => {
    const previousRange = index === 0 ? undefined : ranges[index - 1];
    return previousRange ? previousRange.til < range.fra : true;
  });
  if (ranges.length === 0 || !areRangesDisjoint) return { loenRows: [], ydelseRows: [] };
  return buildIncomeRowSharesForMergedRanges(values, ranges, context, skadedato);
};

const buildIncomeRowSharesForMergedRanges = (
  values: TafCalculationValues,
  ranges: readonly IsoRange[],
  context: IncomeCalculationContext | null | undefined,
  skadedato: ISODateString | undefined,
  onDay?: IncomeDayReceiver
): IncomeRowRangeShares => {
  const beregningsenhed = computeTafBeregningsenhed(values);
  const ansaettelser = values.loenindkomstAnsaettelsesforhold ?? [];
  const resolvedContext = resolveIncomeCalculationContext(values, ranges, context);
  const arbejdsdageSet = resolvedContext?.arbejdsdageSet ?? new Set<ISODateString>();
  const shDaysForYdelser = resolvedContext?.shDaysForYdelser ?? new Set<ISODateString>();
  const loenErrorRowIdsByEmploymentId = resolvedContext?.loenErrorRowIdsByEmploymentId
    ?? new Map<string, ReadonlySet<string>>(
      ansaettelser.map((af) => [af.id, getStandardLoenErrorRowIdSet(af.indtaegtsoplysningerTableData ?? [], af.loenperiode, af.tillaegAngivesSom)])
    );

  const loenUnderFerie = resolvedContext?.loenUnderFerie;
  const loenpakker = resolvedContext?.loenpakker ?? resolveLoenpakkeFordeling(values);

  const buildAllocationDates = (
    interval: DateInterval,
    fordelingsdage: ReadonlySet<ISODateString>
  ): Readonly<{ dates: readonly ISODateString[]; usesFallbackDays: boolean }> => {
    const allocationDates: ISODateString[] = [];
    iterateDatesInclusive(interval.start, interval.end, (date) => {
      const iso = dateToISO(date);
      if (!iso) return;
      if (beregningsenhed === TAF_BEREGNES_SOM.ARBEJDSDAGE && !fordelingsdage.has(iso)) return;
      allocationDates.push(iso);
    });
    if (allocationDates.length === 0 && beregningsenhed === TAF_BEREGNES_SOM.ARBEJDSDAGE) {
      // Fald-tilbage: en lønperiode der udelukkende består af feriedage har ingen arbejdsdage at
      // fordele på. Indkomsten må ikke forsvinde – fordel på fald-tilbage-dage, så beløbet fanges.
      // Dagene tælles ALDRIG som arbejdsdage (nævneren `arbejdsdageSet` er uændret; denne fald-tilbage
      // gælder kun beløbsfordelingen for netop denne post). Jf. periodisering-contract.md §3A.
      // Med løn under ferie er feriedagene selv fordelingsdage, så kun weekend-/SH-rækker når hertil.
      const fraISO = dateToISO(interval.start);
      const tilISO = dateToISO(interval.end);
      if (fraISO && tilISO) {
        return {
          dates: Array.from(buildFallbackAllocationDaysForInterval({ fra: fraISO, til: tilISO })).sort(),
          usesFallbackDays: true,
        };
      }
    }
    return { dates: allocationDates, usesFallbackDays: false };
  };

  const loenRows: LoenRowRangeShare[] = [];
  for (let index = 0; index < ansaettelser.length; index += 1) {
    const af = ansaettelser[index];
    const errorRowIds = loenErrorRowIdsByEmploymentId.get(af.id) ?? new Set<string>();
    const ferieloen = loenUnderFerie && udgaarLoenUnderFerie(values, af) ? loenUnderFerie : undefined;
    const udgaaedeFeriedage = ferieloen?.regel === 'taf' ? ferieloen.feriedage : undefined;
    const classifyLoenRow = (row: StandardLoenTableRow): RowEligibility => {
      if (isLoenRowEffectivelyEmptyForLoenperiode(row, af.loenperiode)) return 'empty';
      if (errorRowIds.has(row.id)) return 'invalid';
      const interval = parseAarsloenRowInterval(row, af.loenperiode);
      if (!interval && import.meta.env.DEV) {
        throw new Error(
          `Indkomst-række ${row.id} kan ikke parses til periode, men er ikke markeret som fejl. ` +
          'Validation/parsing mismatch i fail-closed pipeline.'
        );
      }
      return interval ? 'valid' : 'invalid';
    };
    const satser = {
      feriePct: resolveAnvendtFeriesats(af, values.beregnesUdFra, loenpakker.standard),
      fritvalgPct: af.fritvalgPct,
      shSoPct: af.shSoPct,
      storeBededagPct: af.storeBededagPct,
      pensionPct: af.pensionPct,
    };
    for (const row of af.indtaegtsoplysningerTableData ?? []) {
      if (classifyLoenRow(row) !== 'valid') continue;
      const interval = parseAarsloenRowInterval(row, af.loenperiode);
      if (!interval) continue; // defensiv: eligibility 'valid' kræver interval
      const fra = dateToISO(interval.start);
      const til = dateToISO(interval.end);
      const allocation = buildAllocationDates(interval, ferieloen?.hverdage ?? arbejdsdageSet);
      if (allocation.dates.length === 0) continue;
      const dageIPerioderne = allocation.dates.filter((iso) => isDateInRanges(iso, ranges));
      if (dageIPerioderne.length === 0) continue;
      const selectedDates = udgaaedeFeriedage
        ? dageIPerioderne.filter((iso) => !udgaaedeFeriedage.has(iso))
        : dageIPerioderne;

      const rateSegments = fra && til && af.tillaegAngivesSom !== 'beloeb' && kraeverLoenraekkenSatser(row)
        ? buildLoenindkomstRateSegments({
          ansaettelsesforhold: af,
          beregnesUdFra: values.beregnesUdFra,
          loenpakker,
          skadedato,
          fra,
          til,
        })
        : undefined;
      if (rateSegments === null) {
        // Dækningskontrollen (`loenindkomstSatsBehov.ts`) spærrer beregningen, når en løndag mangler satser.
        // Når vi alligevel er her, er den invariant brudt: regn ikke videre på en gættet sats.
        throw new Error(`Lønrække ${row.id} har dage uden satser – dækningskontrollen burde have spærret beregningen.`);
      }
      const projected = calculateStandardLoenProjectedAmounts(row, satser, {
        loenperiode: af.loenperiode,
        allocationDates: allocation.dates,
        selectedDates,
        mode: af.tillaegAngivesSom,
        onDay: onDay && ((date, amounts) => onDay.loen(af.id, date, amounts)),
        rateSegments,
      });
      loenRows.push({
        employmentIndex: index,
        row,
        allocationDayCount: allocation.dates.length,
        selectedDayCount: selectedDates.length,
        dageIPerioderne,
        usesFallbackDays: allocation.usesFallbackDays,
        projected,
      });
    }
  }

  const classifyOffentligRow = (row: OffentligeYdelserRow): RowEligibility => {
    const hasAnyFilled =
      row.fraDato !== undefined ||
      row.tilDato !== undefined ||
      (row.ydelsestype?.trim() ?? '') !== '' ||
      row.ydelse !== undefined ||
      row.tillaeg !== undefined;
    if (!hasAnyFilled) return 'empty';
    // NOTE: Fail-closed efter design.
    // Offentlige ydelser indgår kun med udfyldt ydelsestype og gyldig periode.
    if ((row.ydelsestype?.trim() ?? '') === '') return 'invalid';
    const interval = parseOffentligInterval(row);
    if (!interval) return 'invalid';
    return 'valid';
  };
  const ydelseRows: YdelseRowRangeShare[] = [];
  for (const row of values.offentligeYdelserRows ?? []) {
    if (classifyOffentligRow(row) !== 'valid') continue;
    const interval = parseOffentligInterval(row);
    if (!interval) continue;
    const amount = parseAmount(row.ydelse) + parseAmount(row.tillaeg);
    if (import.meta.env.DEV) {
      const hasAmountInput = row.ydelse !== undefined || row.tillaeg !== undefined;
      if (hasAmountInput && !Number.isFinite(amount)) {
        throw new Error(`Offentlig ydelse-række ${row.id} har ikke-finite beløb.`);
      }
    }
    // Negative ydelser regnes med som negative lønrækker; kun 0 kr. bidrager intet.
    if (!Number.isFinite(amount) || amount === 0) continue;
    const resolvedType = resolveYdelsestype(row.ydelsestype?.trim() ?? '');
    if (!resolvedType) continue;
    const periodiseringsGrundlag = buildOffentligYdelsePeriodiseringsGrundlag({
      interval,
      periodisering: resolvedType.config.periodisering,
      ydelsestypeKey: resolvedType.key,
      shDays: shDaysForYdelser,
      sygedagpengeShCutoff: SYGEDAGPENGE_SH_CUTOFF,
    });
    if (!periodiseringsGrundlag) continue;
    const periodiseretAmount = ranges.reduce((sum, range) => {
      return sum + periodiserBeloebForOffentligYdelseMedGrundlag({
        totalBeloeb: amount,
        range,
        grundlag: periodiseringsGrundlag,
        onDay: onDay && ((date) => onDay.ydelse(resolvedType.key, date, amount / periodiseringsGrundlag.periodiseringsDage)),
      });
    }, 0);
    if (!Number.isFinite(periodiseretAmount) || isEffectivelyZero(periodiseretAmount)) continue;
    ydelseRows.push({
      row,
      typeKey: resolvedType.key,
      label: resolvedType.config.label,
      amount,
      periodiseretAmount,
      periodisering: periodiseringsGrundlag.periodisering,
      periodiseringsDage: periodiseringsGrundlag.periodiseringsDage,
      overlapDage: ranges.reduce(
        (sum, range) => sum + countOffentligYdelseOverlapDage({ range, grundlag: periodiseringsGrundlag }),
        0
      ),
      usesFallbackDays: periodiseringsGrundlag.fallbackAllocationDays !== undefined,
    });
  }

  return { loenRows, ydelseRows };
};

export const buildIncomeForRanges = (
  values: TafCalculationValues,
  rawRanges: readonly IsoRange[],
  context?: IncomeCalculationContext | null,
  skadedato?: ISODateString,
  negativeSourceHandling: IncomeNegativeSourceHandling = 'separate',
  onDay?: IncomeDayReceiver
): IncomePeriodResult => {
  const { employers, benefits } = buildIncomeForRangesDetailed(values, rawRanges, context, skadedato, negativeSourceHandling, onDay);
  return { employers, benefits };
};

/**
 * Hvordan en kilde, der samlet er negativ i de valgte ranges, afleveres.
 *
 * - `'separate'` (standard): kilden holdes ude af `employers`/`benefits` og meldes i `negativeSources`. Det er
 *   reglen for hele beregnings- og erstatningsperioden, hvor en samlet negativ kilde spærrer.
 * - `'include'`: kilden står i `employers`/`benefits` med sit negative beløb. Bruges af årsfordelingen, hvor en
 *   kilde kan være positiv over hele erstatningsperioden, men negativ inden for ét kalenderår; ellers får året
 *   et for stort fradrag, og årene kan ikke afstemmes med opgørelsen.
 */
export type IncomeNegativeSourceHandling = 'separate' | 'include';

/**
 * Feriedagenes andel af de arbejdsdage i beregningsperioden, ansættelsesforholdets egne lønrækker dækker.
 *
 * Kun rækker med løn dækker dage: en række på 0 kr. eller en ren tilbagebetaling siger ikke, at ferien blev betalt.
 * Fald-tilbage-dage er ikke arbejdsdage og tæller ikke med.
 */
const resolveFerieandel = (
  loenRows: readonly LoenRowRangeShare[],
  feriedage: ReadonlySet<ISODateString>
): Readonly<{ feriedage: number; andel: number }> => {
  const daekket = new Set<ISODateString>();
  for (const share of loenRows) {
    if (share.usesFallbackDays || !(share.projected.samlet > 0)) continue;
    for (const iso of share.dageIPerioderne) daekket.add(iso);
  }
  const antal = [...daekket].filter((iso) => feriedage.has(iso)).length;
  return { feriedage: antal, andel: antal === 0 ? 0 : antal / daekket.size };
};

/**
 * Indkomsten i beregningsperioden. Har et ansættelsesforhold løn under ferie, og opgøres TAF i arbejdsdage, er
 * lønnen for feriedagene taget ud (`LoenUnderFerieRegel` `'beregningsperiode'`). Enhver beregning, kontrol og
 * visning af beregningsgrundlaget går herigennem, så de ikke kan regne med hver sin indkomst.
 *
 * `onDay` modtager dagsbeløbene FØR nedsættelsen; modtageren ganger dem med restandelen fra `loenUnderFerie`.
 */
export const buildIncomeForBeregningsperiode = (
  values: TafCalculationValues,
  beregningsperiode: IsoRange,
  options?: Readonly<{ skadedato?: ISODateString | undefined; onDay?: IncomeDayReceiver | undefined }>
): IncomePeriodResultDetailed => {
  const ranges = [beregningsperiode];
  return buildIncomeForRangesDetailed(
    values,
    ranges,
    buildIncomeCalculationContext(values, ranges, 'beregningsperiode'),
    options?.skadedato,
    'separate',
    options?.onDay
  );
};

/** Som `buildIncomeForRanges`, men med de kilder, der samlet er negative i perioden. */
export const buildIncomeForRangesDetailed = (
  values: TafCalculationValues,
  rawRanges: readonly IsoRange[],
  context?: IncomeCalculationContext | null,
  skadedato?: ISODateString,
  negativeSourceHandling: IncomeNegativeSourceHandling = 'separate',
  onDay?: IncomeDayReceiver
): IncomePeriodResultDetailed => {
  const ranges = mergeIsoDateRanges(rawRanges, { mergeAdjacent: true });
  if (ranges.length === 0) return { employers: [], benefits: [], negativeSources: [] };
  const areRangesDisjoint = ranges.every((range, index) => {
    if (index === 0) return true;
    const previousRange = ranges[index - 1];
    return previousRange ? previousRange.til < range.fra : true;
  });
  if (!areRangesDisjoint) {
    // NOTE: Fail-closed efter design.
    // Uventede overlappende ranges må ikke kunne give dobbelttælling.
    if (import.meta.env.DEV) {
      console.warn('Indkomstberegning: overlap i beregnings-ranges; beregning afbrydes fail-closed.');
    }
    return { employers: [], benefits: [], negativeSources: [] };
  }
  const ansaettelser = values.loenindkomstAnsaettelsesforhold ?? [];
  const resolvedContext = resolveIncomeCalculationContext(values, ranges, context);
  const ferieloen = resolvedContext?.loenUnderFerie;
  const shares = buildIncomeRowSharesForMergedRanges(values, ranges, resolvedContext, skadedato, onDay);
  const employers: IncomeEmployerAmount[] = [];
  const negativeSources: IncomeNegativeSource[] = [];

  for (let index = 0; index < ansaettelser.length; index += 1) {
    const af = ansaettelser[index];
    const loenRows = shares.loenRows.filter((share) => share.employmentIndex === index);
    const breakdown = { loenPlusLoen2: 0, loenPlusLoen2PlusIkkePensLoen: 0, fpFvShSo: 0, pension: 0, atp: 0, samlet: 0 };
    for (const share of loenRows) {
      const projected = share.projected;
      if (
        !Number.isFinite(projected.loenPlusLoen2) ||
        !Number.isFinite(projected.loenPlusLoen2PlusIkkePensLoen) ||
        !Number.isFinite(projected.fpFvShSo) ||
        !Number.isFinite(projected.pension) ||
        !Number.isFinite(projected.atp) ||
        !Number.isFinite(projected.samlet)
      ) {
        continue;
      }
      // En negativ række (en tilbagebetaling, en efterregulering) regnes med og modregnes i ansættelsesforholdets
      // øvrige løn. Et filter på positive rækkebeløb ville fjerne efterreguleringen fra opgørelsen.
      breakdown.loenPlusLoen2 += projected.loenPlusLoen2;
      breakdown.loenPlusLoen2PlusIkkePensLoen += projected.loenPlusLoen2PlusIkkePensLoen;
      breakdown.fpFvShSo += projected.fpFvShSo;
      breakdown.pension += projected.pension;
      breakdown.atp += projected.atp;
      breakdown.samlet += projected.samlet;
    }
    const loenUnderFerie = ferieloen && udgaarLoenUnderFerie(values, af)
      ? {
        ...(ferieloen.regel === 'beregningsperiode'
          ? resolveFerieandel(loenRows, ferieloen.feriedage)
          : { feriedage: 0, andel: 0 }),
        loenFoerFradrag: breakdown.loenPlusLoen2PlusIkkePensLoen,
      }
      : undefined;
    if (loenUnderFerie) {
      const restandel = 1 - loenUnderFerie.andel;
      breakdown.loenPlusLoen2 *= restandel;
      breakdown.loenPlusLoen2PlusIkkePensLoen *= restandel;
      breakdown.fpFvShSo *= restandel;
      breakdown.pension *= restandel;
      breakdown.atp *= restandel;
      breakdown.samlet *= restandel;
    }
    if (Number.isFinite(breakdown.samlet) && !isEffectivelyZero(breakdown.samlet)) {
      const name = (af.navnPaaArbejdssted ?? '').trim();
      if (breakdown.samlet > 0 || negativeSourceHandling === 'include') {
        employers.push({
          id: af.id,
          index,
          name,
          amount: breakdown.samlet,
          breakdown,
          ...(loenUnderFerie === undefined ? {} : { loenUnderFerie }),
        });
      } else {
        negativeSources.push({ kind: 'employer', id: af.id, index, name, amount: breakdown.samlet });
      }
    }
  }

  const benefitsMap = new Map<string, { label: string; typeKey: string; amount: number; sourceRowId: string; harNegativKilde: boolean }>();
  for (const share of shares.ydelseRows) {
    // NOTE: Fail-closed semantics kræver sporbar aggregation.
    // Rækker uden type må ikke sammenklappes via label.
    const key = share.typeKey !== '' ? `type:${share.typeKey}` : `row:${share.row.id}`;
    const existing = benefitsMap.get(key);
    const negativ = share.periodiseretAmount < 0;
    if (existing) {
      existing.amount += share.periodiseretAmount;
      if (negativ && !existing.harNegativKilde) {
        existing.sourceRowId = share.row.id;
        existing.harNegativKilde = true;
      }
    } else {
      benefitsMap.set(key, {
        label: share.label,
        typeKey: share.typeKey,
        amount: share.periodiseretAmount,
        sourceRowId: share.row.id,
        harNegativKilde: negativ,
      });
    }
  }

  const benefits: IncomeBenefitAmount[] = [];
  for (const entry of benefitsMap.values()) {
    if (isEffectivelyZero(entry.amount)) continue;
    if (entry.amount > 0 || negativeSourceHandling === 'include') {
      benefits.push({ typeKey: entry.typeKey, label: entry.label, amount: entry.amount });
    } else {
      negativeSources.push({
        kind: 'benefit',
        typeKey: entry.typeKey,
        label: entry.label,
        amount: entry.amount,
        sourceRowId: entry.sourceRowId,
      });
    }
  }

  return { employers, benefits, negativeSources };
};
