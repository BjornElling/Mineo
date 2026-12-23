import type {
  LoenindkomstAnsaettelsesforhold,
  LoenudviklingManuelRow,
  LoenindkomstSatsRow,
} from '../../../schemas/formSchemas';
import type { ISODateString } from '../../../types/branded';
import { coerceToISODateString, danishToISO, isoToDanish, toDanishDateString } from '../../../types/branded';
import {
  getEffektiveSatserForPeriode,
  resolveOverenskomstRef,
  type OverenskomstPeriodeSats,
} from '../../../data/overenskomstRates';
import { harStoreBededagstillaegIInterval, resolveStoreBededagstillaegPct } from '../../loen/storeBededagstillaeg';
import { STORE_BEDEDAG_START } from '../../../data/indskudteLoentillaeg';
import { parsePercentToDecimal } from '../../../utils/numberParsing';
import type { StandardLoenRateSegment, StandardLoenSatserInput } from '../../aarsloen/standardLoenRowCalculations';
import { mergeIsoDateRanges } from '../engines/isoRangeAlgebra';
import { findLatestByDateKeyInSortedList } from '../engines/reguleringSeriesLookup';
import { getDayAfterIso, getDayBeforeIso } from '../../../utils/isoDateHelpers';
import {
  anvendtFeriesats,
  konstantLoenpakke,
  loenpakkePaaDato,
  omregnesFeriesats,
  resolveKortetsFeriePct,
  type LoenpakkeFordeling,
} from './loenpakke';
import type { Loenpakke } from '../../loen/ferieydelse';
import { round2 } from '../../../utils/roundingShortcuts';
import { generateLoenudviklingRowId, initialLoenudviklingManuelRow } from './eoRowInitialValues';
import { harAktivOverenskomst } from '../../loen/aktivOverenskomst';
import { hasIndtastetLoenoplysninger } from '../../standardLoen/loenoplysningerInput';
import type { Beregningsmetode } from '../../../schemas/formSchemas/enumSchemas';
import {
  offentligeSatserFraOpslag,
  resolveOffentligStoreBededagPct,
  resolveOffentligeSkaeringsdatoer,
  resolveOffentligtRegelsaet,
  resolveYdelserForManuelRaekke,
  resolveYdelserForSag,
  samlSatsmangler,
  type OffentligeSatser,
  type OffentligLoenejer,
  type SatsmangelIPeriode,
} from '../../loen/offentligeYdelserForSag';
import type { Ydelsesopslag } from '../../loen/kl/klRegelsaetOpslag';
import { resolveFeriesatsSvar } from './eoInputRelevance';
import { erLoenindkomstSatsTabelAktiv, findSatsRaekkeForDato, sortDateredeSatsRaekker, type LoenindkomstSatsTillaegKolonne, type SatsbehovInterval } from './loenindkomstSatsTabel';

import {
  resolveOverenskomstSatsBindings,
  resolvePrivatOverenskomstDaekning,
  erDatoUdenOverenskomstSatser,
  resolveSatsForReguleringsdato,
  type OverenskomstSatsBinding,
  type OverenskomstSatsField,
} from '../../loen/overenskomstSatser';

/** Valgene, der afgør, om de private eller de offentlige lønregler gælder, og hvilke satser de giver. */
type Loenregelfelter = Pick<
  LoenindkomstAnsaettelsesforhold,
  | 'arbejdsgiver' | 'offentligtOmraade' | 'ansaettelsesform'
  | 'pensionSatsvalg' | 'fritvalgSatsvalg' | 'ferietillaegSatsvalg'
>;

type AutoSatsFields = Pick<
  LoenindkomstAnsaettelsesforhold,
  'fritvalgPct' | 'shSoPct' | 'storeBededagPct' | 'pensionPct'
>;

/**
 * Satsen, en LØNRÆKKE regner med i et segment. Et utilgængeligt opslag regnes bevidst som 0: lønrækker før
 * overenskomstens første satsperiode får ingen overenskomsttillæg og en gul advarsel. Ligger selve reguleringsdatoen før dækningen, er beregningen i stedet spærret.
 */
const resolveSatsForSegment = (binding: OverenskomstSatsBinding, brugerValue: number | undefined): number | undefined => {
  switch (binding.kind) {
    case 'overenskomst': return binding.value;
    case 'utilgaengelig': return 0;
    case 'bruger': return brugerValue;
  }
};

const resolveStoreBededagPct = (
  af: Pick<LoenindkomstAnsaettelsesforhold, 'loenPaaHelligdage' | 'beregnStoreBededagstillaeg'>,
  anvendtReguleringsdato: ISODateString | undefined
): number => resolveStoreBededagstillaegPct(anvendtReguleringsdato, af);

const resolveManualPercentValue = (
  rowValue: string | number | undefined,
  fallback: number | undefined
): number | undefined => {
  if (typeof rowValue === 'number' && Number.isFinite(rowValue)) return round2(rowValue);
  if (typeof rowValue === 'string' && rowValue.trim() !== '') return round2(parsePercentToDecimal(rowValue) * 100);
  return fallback;
};

/**
 * Carry-forward-opslag i de manuelle lønudviklings-rækker: seneste række med
 * `startDato <= isoDate` gælder frem til næste.
 *
 * Semantikken ejes af `reguleringSeriesLookup` – også sorterings-invarianten, der får et
 * usorteret input til at kaste frem for tavst at give et forkert sats-sæt. Et lokalt
 * `[...rows].reverse().find(...)` ville miste netop den invariant.
 * Feltet heder `startDato` her, derfor nøglevælger-formen frem for et felt-omdøb i skemaet.
 */
const resolveLatestManualRowForDate = (
  rows: readonly Readonly<{ row: LoenudviklingManuelRow; startDato: ISODateString }>[],
  isoDate: ISODateString
): LoenudviklingManuelRow | undefined =>
  findLatestByDateKeyInSortedList(rows, isoDate, (entry) => entry.startDato, 'loenudviklingManuel:satser')?.row;

const buildSegmentsFromPeriodStarts = (
  fra: ISODateString,
  til: ISODateString,
  starts: readonly ISODateString[]
): readonly Readonly<{ fra: ISODateString; til: ISODateString; startDato: ISODateString }>[] => {
  const boundedStarts = Array.from(new Set([fra, ...starts.filter((start) => start >= fra && start <= til)])).sort();
  return boundedStarts.map((startDato, index) => {
    const nextStart = boundedStarts[index + 1];
    const tilDato = nextStart ? getDayBeforeIso(nextStart) : til;
    return {
      fra: startDato,
      til: tilDato && tilDato < til ? tilDato : til,
      startDato,
    };
  }).filter((segment) => segment.fra <= segment.til);
};

const resolvePeriodSatser = (
  af: Pick<LoenindkomstAnsaettelsesforhold, 'overenskomstId' | 'loenPaaHelligdage'>,
  fraDa: ReturnType<typeof toDanishDateString>,
  tilDa: ReturnType<typeof toDanishDateString>
): readonly OverenskomstPeriodeSats[] => {
  const overenskomstId = af.overenskomstId?.trim();
  if (!overenskomstId) return [];
  const applyShRegel = af.loenPaaHelligdage === 'Almindelig løn';
  const ref = resolveOverenskomstRef(overenskomstId);
  if (!ref) return [];
  return getEffektiveSatserForPeriode({
    overenskomstId: ref.baseId,
    fraDato: fraDa,
    tilDato: tilDa,
    applyAlmindeligLoenPaaShDageRegel: applyShRegel,
  });
};

type SatsejerPaaKortet = Pick<
  LoenindkomstAnsaettelsesforhold,
  'harOverenskomst' | 'overenskomstId' | 'loenPaaHelligdage' | 'beregnStoreBededagstillaeg'
  | 'fritvalgPct' | 'shSoPct' | 'storeBededagPct' | 'pensionPct'
> & Partial<Loenregelfelter> & Partial<Pick<LoenindkomstAnsaettelsesforhold, 'fuldLoenUnderFerie'>>;

/** Kortets Store Bededagstillæg: områdets aftale for en offentligt ansat, ellers brugerens valg. */
export const resolveAutoStoreBededagPct = (
  af: Pick<SatsejerPaaKortet, 'harOverenskomst' | 'overenskomstId' | 'loenPaaHelligdage' | 'beregnStoreBededagstillaeg'>
    & Partial<Loenregelfelter> & Partial<Pick<LoenindkomstAnsaettelsesforhold, 'fuldLoenUnderFerie'>>,
  anvendtReguleringsdato: ISODateString | undefined
): number => (anvendtReguleringsdato && resolveOffentligStoreBededagPct(af, anvendtReguleringsdato, af.fuldLoenUnderFerie))
  ?? resolveStoreBededagPct(af, anvendtReguleringsdato);

/**
 * Meldes reguleringsdatoen allerede som uden overenskomstsatser for kortet? Det gør den, når satserne faktisk
 * bruges – procent-tilstand og indtastede lønoplysninger – og en privat overenskomst ikke dækker datoen
 * (`buildOverenskomstSatsDaekningRows`). Lønudviklingens dækningsregel bruger svaret til ikke at melde
 * samme problem en gang til.
 */
export const erReguleringsdatoUdenOverenskomstSatserMeldt = (
  af: Pick<LoenindkomstAnsaettelsesforhold, 'harOverenskomst' | 'overenskomstId' | 'tillaegAngivesSom' | 'indtaegtsoplysningerTableData'>,
  reguleringsdato: ISODateString,
): boolean => {
  if (af.tillaegAngivesSom === 'beloeb' || !hasIndtastetLoenoplysninger(af.indtaegtsoplysningerTableData ?? [])) return false;
  const daekning = resolvePrivatOverenskomstDaekning(af);
  return daekning !== null && erDatoUdenOverenskomstSatser(daekning, reguleringsdato);
};

const resolveAutoSatsFields = (
  af: SatsejerPaaKortet,
  anvendtReguleringsdato: ISODateString | undefined
): AutoSatsFields => {
  const autoStoreBededag = resolveAutoStoreBededagPct(af, anvendtReguleringsdato);
  const autoSatser = resolveOverenskomstSatsBindings(af, anvendtReguleringsdato);

  return {
    fritvalgPct: resolveSatsForReguleringsdato(autoSatser.fritvalgPct, af.fritvalgPct),
    shSoPct: resolveSatsForReguleringsdato(autoSatser.shSoPct, af.shSoPct),
    storeBededagPct: autoStoreBededag,
    pensionPct: resolveSatsForReguleringsdato(autoSatser.pensionPct, af.pensionPct),
  };
};

export const applyAutoSatsFields = <
  T extends SatsejerPaaKortet,
>(
  af: T,
  anvendtReguleringsdato: ISODateString | undefined
): T => ({
  ...af,
  ...resolveAutoSatsFields(af, anvendtReguleringsdato),
});

type OverenskomstSatsAf = Pick<LoenindkomstAnsaettelsesforhold, 'harOverenskomst' | 'overenskomstId' | 'loenPaaHelligdage'>
  & Partial<Loenregelfelter>;

export type LoenindkomstRateSegmentInput = Partial<Loenregelfelter> & Pick<
  LoenindkomstAnsaettelsesforhold,
  | 'feriePct'
  | 'fuldLoenUnderFerie'
  | 'retTilSjetteFerieuge'
  | 'fritvalgPct'
  | 'shSoPct'
  | 'storeBededagPct'
  | 'pensionPct'
  | 'loenudviklingBeregningsgrundlag'
  | 'loenudviklingManuelTableData'
  | 'loenindkomstSatsTableData'
  | 'tillaegAngivesSom'
  | 'harOverenskomst'
  | 'overenskomstId'
  | 'loenPaaHelligdage'
  | 'beregnStoreBededagstillaeg'
>;

export const resolveOverenskomstSatsStarts = (
  af: OverenskomstSatsAf,
  fra: ISODateString,
  til: ISODateString,
): readonly ISODateString[] => {
  if (resolveOffentligtRegelsaet(af) !== undefined) return resolveOffentligeSkaeringsdatoer(af, fra, til);
  if (!harAktivOverenskomst(af)) return [];
  const fraDa = isoToDanish(fra);
  const tilDa = isoToDanish(til);
  if (!fraDa || !tilDa) return [];
  return resolvePeriodSatser(af, fraDa, tilDa)
    .map((sats) => danishToISO(sats.fraDato))
    .filter((start): start is ISODateString => start !== undefined)
    .filter((start) => start >= fra && start <= til);
};

type DateretManuelRaekke = Readonly<{ row: LoenudviklingManuelRow; startDato: ISODateString }>;

const resolveDateredeManuelleRaekker = (af: Pick<LoenindkomstRateSegmentInput, 'loenudviklingManuelTableData'>): readonly DateretManuelRaekke[] =>
  (af.loenudviklingManuelTableData ?? [])
    .flatMap((row) => {
      const startDato = coerceToISODateString(row.dato);
      return startDato ? [{ row, startDato }] : [];
    })
    .sort((left, right) => left.startDato.localeCompare(right.startDato));

/** `opslag` er `undefined` på dage, som satstabellen ikke dækker; dem melder dækningskontrollen. */
type OffentligtSatssegment = Readonly<{ fra: ISODateString; til: ISODateString; opslag: Ydelsesopslag | undefined }>;

/**
 * Satsperioderne for en offentligt ansat. Skæringsdatoerne kommer fra regelsættet, satstabellen eller den manuelle
 * lønudvikling og fra skift i lønpakken.
 */
const buildOffentligeSatssegmenter = (
  af: LoenindkomstRateSegmentInput,
  beregnesUdFra: Beregningsmetode | undefined,
  loenpakker: LoenpakkeFordeling,
  fra: ISODateString,
  til: ISODateString,
): readonly OffentligtSatssegment[] => {
  const ejer: OffentligLoenejer = af;
  const svar = resolveFeriesatsSvar({ beregnesUdFra }, af);
  const satstabel = erLoenindkomstSatsTabelAktiv(beregnesUdFra)
    ? sortDateredeSatsRaekker(af.loenindkomstSatsTableData ?? [])
    : undefined;
  const manuelle = satstabel === undefined && af.loenudviklingBeregningsgrundlag === 'Manuelt angivet'
    ? resolveDateredeManuelleRaekker(af)
    : [];
  const basisraekke = af.loenudviklingManuelTableData?.[0];
  const starts = [
    ...resolveOffentligeSkaeringsdatoer(af, fra, til),
    ...(satstabel ?? manuelle).map(({ startDato }) => startDato),
    ...(omregnesFeriesats(af, beregnesUdFra)
      ? loenpakker.ferietillaegPerioder.flatMap((periode) => [periode.fra, getDayAfterIso(periode.til)])
      : []),
  ];
  const opslagFor = (dato: ISODateString): Ydelsesopslag | undefined => {
    const loenpakke = loenpakkePaaDato(loenpakker, dato);
    if (satstabel !== undefined) {
      const row = findSatsRaekkeForDato(satstabel, dato);
      return row === undefined ? undefined : resolveYdelserForSag({
        ...ejer,
        ferietillaegSatsvalg: undefined,
        feriePct: row.feriePct,
        fritvalgPct: row.fritvalgPct,
        shSoPct: row.shSoPct,
        pensionPct: row.pensionPct,
      }, dato, loenpakke, svar) ?? undefined;
    }
    const row = resolveLatestManualRowForDate(manuelle, dato);
    // Basisrækken gentager kun ansættelsesforholdets satser på reguleringsdatoen. Den følger derfor deres regel.
    if (row === undefined || row === basisraekke) return resolveYdelserForSag(ejer, dato, loenpakke, svar) ?? undefined;
    return resolveYdelserForManuelRaekke(ejer, resolveManuelleSatser(row), dato, loenpakke, svar) ?? undefined;
  };
  return buildSegmentsFromPeriodStarts(fra, til, starts)
    .map((segment) => ({ fra: segment.fra, til: segment.til, opslag: opslagFor(segment.startDato) }));
};

/** Rækkens udfyldte satser hos en offentligt ansat. En tom celle er `undefined` og følger ansættelsesforholdets regel. */
export const resolveManuelleSatser = (
  offentligManuelRaekke: Pick<LoenudviklingManuelRow, 'feriepenge' | 'fritvalg' | 'shSoSats' | 'agPension'>,
) => ({
  feriePct: resolveManualPercentValue(offentligManuelRaekke.feriepenge, undefined),
  fritvalgPct: resolveManualPercentValue(offentligManuelRaekke.fritvalg, undefined),
  shSoPct: resolveManualPercentValue(offentligManuelRaekke.shSoSats, undefined),
  pensionPct: resolveManualPercentValue(offentligManuelRaekke.agPension, undefined),
});

/**
 * Satserne, som ikke kan fastslås for en offentligt ansat i intervallerne, med den periode de mangler i. Samme opslag som
 * beregningen, så den aldrig er spærret uden en besked – og beskeden aldrig vises, hvor beregningen kan gennemføres.
 */
export const findOffentligeSatsmangler = (args: Readonly<{
  ansaettelsesforhold: LoenindkomstRateSegmentInput;
  beregnesUdFra: Beregningsmetode | undefined;
  loenpakker: LoenpakkeFordeling;
  intervaller: readonly Readonly<{ fra: ISODateString; til: ISODateString }>[];
}>): readonly SatsmangelIPeriode[] => {
  const { ansaettelsesforhold: af, beregnesUdFra, loenpakker } = args;
  if (af.tillaegAngivesSom === 'beloeb' || resolveOffentligtRegelsaet(af) === undefined) return [];
  return samlSatsmangler(mergeIsoDateRanges(args.intervaller, { mergeAdjacent: true })
    .flatMap(({ fra, til }) => buildOffentligeSatssegmenter(af, beregnesUdFra, loenpakker, fra, til)));
};

/**
 * Satsperioderne for en lønrække fra `fra` til `til` – det fælles satsopslag for lønrækker, sygeferiegodtgørelsens
 * pension og bilag. Hver periode starter ved et skift i brugerens satser, i overenskomstens satser, ved
 * Store Bededagstillæggets startdato eller ved et skift i lønpakken, og satserne slås op på periodens første dag.
 * Feriesatsen er den anvendte: er den indtastede et ferietillæg, er den omregnet efter dagens lønpakke.
 *
 * Ved angivet dags- eller månedsløn kommer brugerens satser fra satstabellen (`loenindkomstSatsTabel.ts`). Er en
 * dag i intervallet ikke dækket af en satsrække, returneres `null`: beregningen må hverken gætte en sats eller
 * falde tilbage til de faste satsfelter, som gælder et andet tidspunkt. Dækningskontrollen
 * (`loenindkomstSatsBehov.ts`) melder en sådan dag som en rød fejl og spærrer beregningen, før den når hertil.
 */
export const buildLoenindkomstRateSegments = (args: Readonly<{
  ansaettelsesforhold: LoenindkomstRateSegmentInput;
  beregnesUdFra: Beregningsmetode | undefined;
  loenpakker: LoenpakkeFordeling;
  skadedato: ISODateString | undefined;
  fra: ISODateString;
  til: ISODateString;
}>): readonly StandardLoenRateSegment[] | null => {
  const { ansaettelsesforhold: af, beregnesUdFra, loenpakker, skadedato: _skadedato, fra, til } = args;
  if (af.tillaegAngivesSom !== 'beloeb' && resolveOffentligtRegelsaet(af) !== undefined) {
    const segmenter: StandardLoenRateSegment[] = [];
    for (const { opslag, ...segment } of buildOffentligeSatssegmenter(af, beregnesUdFra, loenpakker, fra, til)) {
      const satser = opslag && offentligeSatserFraOpslag(opslag);
      if (!satser) return null;
      segmenter.push({ ...segment, satser });
    }
    // Et ugyldigt interval giver ingen segmenter. Det må ikke blive til en række helt uden tillæg.
    return segmenter.length === 0 ? null : segmenter;
  }
  // Store Bededagstillæggets startdato er en FAST skæringsdato i samme segmentering som brugerens og
  // overenskomstens satsskift. Satsen slås op på segmentets startdato; uden grænsen ville en lønrække, der
  // krydser 01-01-2024, få tillægget efter sin egen startdato – og samme løn ville give forskelligt resultat,
  // alt efter om den er tastet som én eller to rækker.
  // Et skift i lønpakken er en skæringsdato på samme måde, men kun når det ændrer feriesatsen.
  const pakkeStarts = omregnesFeriesats(af, beregnesUdFra)
    ? loenpakker.ferietillaegPerioder.flatMap((periode) => [periode.fra, getDayAfterIso(periode.til)])
      .filter((start) => start > fra && start <= til)
    : [];
  const faesteStarts: readonly ISODateString[] = harStoreBededagstillaegIInterval(fra, til, af)
    && fra < STORE_BEDEDAG_START
    ? [STORE_BEDEDAG_START, ...pakkeStarts]
    : pakkeStarts;
  const anvendtFeriePct = (sats: number | undefined, startDato: ISODateString): number | undefined =>
    anvendtFeriesats(af, beregnesUdFra, sats, loenpakkePaaDato(loenpakker, startDato));
  const baseSatserFor = (startDato: ISODateString): StandardLoenSatserInput => ({
    feriePct: anvendtFeriePct(af.feriePct, startDato),
    fritvalgPct: af.fritvalgPct,
    shSoPct: af.shSoPct,
    // Store Bededag er datoafhængig og udledes fail-closed direkte her ud fra segmentets startdato, så
    // basisstien ikke afhænger af, at kaldestedet har kørt `applyAutoSatsFields` først.
    storeBededagPct: resolveStoreBededagPct(af, startDato),
    pensionPct: af.pensionPct,
  });
  // Uden skæringsdato er intervallet ét segment – også et runtime-ugyldigt interval, som segmenteringen ellers
  // ville filtrere bort og dermed give rækken uden satser.
  const baseSegments = (): readonly StandardLoenRateSegment[] => faesteStarts.length === 0
    ? [{ fra, til, satser: baseSatserFor(fra) }]
    : buildSegmentsFromPeriodStarts(fra, til, faesteStarts).map((segment) => ({
      fra: segment.fra,
      til: segment.til,
      satser: baseSatserFor(segment.startDato),
    }));

  if (erLoenindkomstSatsTabelAktiv(beregnesUdFra)) {
    // I Beløb-tilstand indtastes tillæggene som beløb, og tabellen læses ikke. Kun sygeferiegodtgørelsens pension
    // spørger da: den er overenskomstens sats, hvor en overenskomst leverer den, og ellers 0 – som de skjulte
    // faste felter gav før tabellen.
    if (af.tillaegAngivesSom === 'beloeb') {
      return buildSegmentsFromPeriodStarts(
        fra, til, [...resolveOverenskomstSatsStarts(af, fra, til), ...faesteStarts],
      ).map((segment) => {
        const auto = resolveOverenskomstSatsBindings(af, segment.startDato);
        return {
          fra: segment.fra,
          til: segment.til,
          satser: {
            feriePct: undefined,
            fritvalgPct: resolveSatsForSegment(auto.fritvalgPct, undefined),
            shSoPct: resolveSatsForSegment(auto.shSoPct, undefined),
            storeBededagPct: resolveStoreBededagPct(af, segment.startDato),
            pensionPct: resolveSatsForSegment(auto.pensionPct, undefined),
          },
        };
      });
    }
    const sorted = sortDateredeSatsRaekker(af.loenindkomstSatsTableData ?? []);
    const tabelStarts = sorted
      .map((entry) => entry.startDato)
      .filter((startDato) => startDato >= fra && startDato <= til);
    const segments: StandardLoenRateSegment[] = [];
    for (const segment of buildSegmentsFromPeriodStarts(
      fra, til, [...tabelStarts, ...resolveOverenskomstSatsStarts(af, fra, til), ...faesteStarts],
    )) {
      const row = findSatsRaekkeForDato(sorted, segment.startDato);
      if (row === undefined) return null;
      // Uden aktiv overenskomst er alle tre tillæg brugerens egne (`bruger`).
      const auto = resolveOverenskomstSatsBindings(af, segment.startDato);
      segments.push({
        fra: segment.fra,
        til: segment.til,
        satser: {
          feriePct: row.feriePct,
          fritvalgPct: resolveSatsForSegment(auto.fritvalgPct, row.fritvalgPct),
          shSoPct: resolveSatsForSegment(auto.shSoPct, row.shSoPct),
          storeBededagPct: resolveStoreBededagPct(af, segment.startDato),
          pensionPct: resolveSatsForSegment(auto.pensionPct, row.pensionPct),
        },
      });
    }
    return segments;
  }

  if (af.loenudviklingBeregningsgrundlag === 'Manuelt angivet') {
    const rows = resolveDateredeManuelleRaekker(af);
    const starts = rows
      .map((entry) => entry.startDato)
      .filter((startDato) => startDato >= fra && startDato <= til);
    return buildSegmentsFromPeriodStarts(fra, til, [...starts, ...faesteStarts]).map((segment) => {
      const row = resolveLatestManualRowForDate(rows, segment.startDato);
      return {
        fra: segment.fra,
        til: segment.til,
        satser: {
          feriePct: anvendtFeriePct(resolveManualPercentValue(row?.feriepenge, af.feriePct), segment.startDato),
          fritvalgPct: resolveManualPercentValue(row?.fritvalg, af.fritvalgPct),
          shSoPct: resolveManualPercentValue(row?.shSoSats, af.shSoPct),
          storeBededagPct: resolveStoreBededagPct(af, segment.startDato),
          pensionPct: resolveManualPercentValue(row?.agPension, af.pensionPct),
        },
      };
    });
  }

  if (!harAktivOverenskomst(af) || !isoToDanish(fra) || !isoToDanish(til)) {
    return baseSegments();
  }

  const starts = resolveOverenskomstSatsStarts(af, fra, til);
  return buildSegmentsFromPeriodStarts(fra, til, [...starts, ...faesteStarts]).map((segment) => {
    const auto = resolveOverenskomstSatsBindings(af, segment.startDato);
    return {
      fra: segment.fra,
      til: segment.til,
      satser: {
        feriePct: anvendtFeriePct(af.feriePct, segment.startDato),
        fritvalgPct: resolveSatsForSegment(auto.fritvalgPct, af.fritvalgPct),
        shSoPct: resolveSatsForSegment(auto.shSoPct, af.shSoPct),
        storeBededagPct: resolveStoreBededagPct(af, segment.startDato),
        pensionPct: resolveSatsForSegment(auto.pensionPct, af.pensionPct),
      },
    };
  });
};

/** De offentlige satser på en dato med en bestemt lønpakke. `null`, når de private regler gælder, eller en sats mangler. */
export const resolveOffentligeSatserPaaDato = (
  af: LoenindkomstRateSegmentInput,
  beregnesUdFra: Beregningsmetode | undefined,
  loenpakke: Loenpakke,
  dato: ISODateString,
  fritvalgsbidragPaa?: ISODateString,
): OffentligeSatser | null => {
  if (af.tillaegAngivesSom === 'beloeb' || resolveOffentligtRegelsaet(af) === undefined) return null;
  const ejer = fritvalgsbidragPaa === undefined ? af : { ...af, fritvalgsbidragPaa };
  const [segment] = buildOffentligeSatssegmenter(ejer, beregnesUdFra, konstantLoenpakke(loenpakke), dato, dato);
  return segment?.opslag === undefined ? null : offentligeSatserFraOpslag(segment.opslag);
};

const formatManualBaseRowPercent = (value: number | undefined): number | undefined => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return value;
};

/**
 * Synkroniserer de auto-udledte satser (ferie/SH-SO/fritvalg/pension) ind i den manuelle
 * lønudviklings-baserække, så base-rækken altid afspejler ansættelsesforholdets satser.
 *
 * Domænelogik (ikke præsentation): flyttet fra LoenindkomstTab, så den kan genbruges og
 * testes uafhængigt af UI-laget.
 *
 * `reguleringsdato` bruges kun til en offentligt ansats ferieydelse ({@link resolveKortetsFeriePct}).
 */
export const syncManualBaseRowSatser = (
  af: LoenindkomstAnsaettelsesforhold,
  reguleringsdato?: ISODateString | undefined,
): LoenindkomstAnsaettelsesforhold => {
  if (af.loenudviklingBeregningsgrundlag !== 'Manuelt angivet') return af;
  // Beløb-tilstand: basisrækkens tillægsprocenter er brugerindtastede og erstatter
  // satsfelterne ovenfor, som er skjulte. De må derfor aldrig overskrives af skjulte satsværdier.
  if (af.tillaegAngivesSom === 'beloeb') return af;

  const currentRows = af.loenudviklingManuelTableData ?? [];
  const currentBaseRow = currentRows[0]
    ?? { ...initialLoenudviklingManuelRow, id: generateLoenudviklingRowId() };

  const nextBaseRow = {
    ...currentBaseRow,
    feriepenge: formatManualBaseRowPercent(resolveKortetsFeriePct(af, reguleringsdato)),
    shSoSats: formatManualBaseRowPercent(af.shSoPct),
    fritvalg: formatManualBaseRowPercent(af.fritvalgPct),
    agPension: formatManualBaseRowPercent(af.pensionPct),
  };

  const hasBaseRowChanged =
    currentBaseRow.feriepenge !== nextBaseRow.feriepenge ||
    currentBaseRow.shSoSats !== nextBaseRow.shSoSats ||
    currentBaseRow.fritvalg !== nextBaseRow.fritvalg ||
    currentBaseRow.agPension !== nextBaseRow.agPension;

  if (!hasBaseRowChanged && currentRows.length > 0) return af;

  return {
    ...af,
    loenudviklingManuelTableData: [nextBaseRow, ...currentRows.slice(1)],
  };
};

/**
 * Leverer overenskomsten satsen for kolonnen i HELE perioden? Kilden kan kun skifte ved en af overenskomstens
 * satsdatoer, så bindingen prøves på periodens første dag og på hver satsdato inden for perioden. En privat
 * overenskomst uden satser på datoen (`utilgaengelig`) låser også: den dikterer tillæggene.
 */
const erSatsCelleLaastIPeriode = (
  af: OverenskomstSatsAf,
  kolonne: OverenskomstSatsField,
  periode: Readonly<{ fra: ISODateString; til: ISODateString }>,
): boolean => {
  if (!harAktivOverenskomst(af)) return false;
  const datoer = [periode.fra, ...resolveOverenskomstSatsStarts(af, periode.fra, periode.til)];
  return datoer.every((dato) => resolveOverenskomstSatsBindings(af, dato)[kolonne].kind !== 'bruger');
};

/**
 * Låser overenskomsten kolonnen uanset dato? En privat overenskomst dikterer altid sine tillæg – også før dens første
 * satsperiode – så en række uden dato (og den tomme indtastningsrække) er låst. En offentlig overenskomst leverer
 * kun nogle satser på nogle datoer; dér afgøres låsningen af rækkens periode.
 */
export const erSatsKolonneAltidLaast = (
  af: Pick<LoenindkomstAnsaettelsesforhold, 'harOverenskomst' | 'overenskomstId'>,
): boolean => resolvePrivatOverenskomstDaekning(af) !== null;

/** Rækkens gyldighedsperiode: fra dens dato til dagen før næste række. Sidste række fortsætter fremad. */
const resolveSatsRaekkePeriode = (
  sorted: ReturnType<typeof sortDateredeSatsRaekker>,
  row: LoenindkomstSatsRow,
): SatsbehovInterval | undefined => {
  const index = sorted.findIndex((entry) => entry.row.id === row.id);
  const entry = sorted[index];
  if (entry === undefined) return undefined;
  const naeste = sorted.slice(index + 1).find((candidate) => candidate.startDato > entry.startDato);
  return { fra: entry.startDato, til: naeste === undefined ? SATS_PERIODE_AABEN_TIL : getDayBeforeIso(naeste.startDato) };
};

/** Åben slutdato for sidste satsrække. Overenskomstdata slutter længe før. */
const SATS_PERIODE_AABEN_TIL = '2099-12-31' as ISODateString;

/**
 * Er cellen låst af overenskomsten – leverer aftalen satsen i HELE rækkens periode? Skifter kilden inden for perioden
 * (delvis offentlig dækning), er cellen brugerens. En udateret række har ingen periode; den er kun låst, når
 * overenskomsten låser kolonnen uanset dato (privat overenskomst).
 */
export const erRaekkeCelleLaast = (
  af: OverenskomstSatsAf,
  sorted: ReturnType<typeof sortDateredeSatsRaekker>,
  row: LoenindkomstSatsRow,
  kolonne: LoenindkomstSatsTillaegKolonne,
): boolean => {
  const periode = resolveSatsRaekkePeriode(sorted, row);
  return periode === undefined ? erSatsKolonneAltidLaast(af) : erSatsCelleLaastIPeriode(af, kolonne, periode);
};

export type AnvendtSatsperiode = Readonly<{
  fra: ISODateString;
  til: ISODateString;
  satser: StandardLoenSatserInput;
}>;

const sammeSatser = (left: StandardLoenSatserInput, right: StandardLoenSatserInput): boolean =>
  left.feriePct === right.feriePct && left.fritvalgPct === right.fritvalgPct && left.shSoPct === right.shSoPct
  && left.storeBededagPct === right.storeBededagPct && left.pensionPct === right.pensionPct
  // To offentlige lønpakker kan have samme procenter i kolonnerne og alligevel forskellige grundlag.
  && JSON.stringify(left.offentligeYdelser) === JSON.stringify(right.offentligeYdelser);

/**
 * De satser, lønrækkerne faktisk er regnet med, pr. periode – til bilaget. Perioderne er lønrækkernes egne dage
 * (ingen periode i en pause uden løn), og to tilstødende perioder med samme satser slås sammen. «Fra» er derfor den
 * første løndag med satserne, ikke nødvendigvis datoen, hvor satserne ændrede sig. En dag uden satser giver `null`
 * (dækningskontrollen spærrer dokumentet).
 */
export const resolveAnvendteSatsperioder = (args: Readonly<{
  ansaettelsesforhold: LoenindkomstRateSegmentInput;
  beregnesUdFra: Beregningsmetode | undefined;
  loenpakker: LoenpakkeFordeling;
  loenIntervaller: readonly Readonly<{ fra: ISODateString; til: ISODateString }>[];
}>): readonly AnvendtSatsperiode[] | null => {
  const intervaller = mergeIsoDateRanges(args.loenIntervaller);
  const perioder: AnvendtSatsperiode[] = [];
  for (const interval of intervaller) {
    const segments = buildLoenindkomstRateSegments({
      ansaettelsesforhold: args.ansaettelsesforhold,
      beregnesUdFra: args.beregnesUdFra,
      loenpakker: args.loenpakker,
      skadedato: undefined,
      fra: interval.fra,
      til: interval.til,
    });
    if (segments === null) return null;
    for (const segment of segments) {
      const forrige = perioder.at(-1);
      if (forrige !== undefined && sammeSatser(forrige.satser, segment.satser)
        && getDayBeforeIso(segment.fra) === forrige.til) {
        perioder[perioder.length - 1] = { ...forrige, til: segment.til };
        continue;
      }
      perioder.push({ fra: segment.fra, til: segment.til, satser: segment.satser });
    }
  }
  return perioder;
};
