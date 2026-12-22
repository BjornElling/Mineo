import type {
  ErstatningsopgoerelseValues,
  LoenindkomstAnsaettelsesforhold,
  SygeferiegodtgoerelseAnsaettelsesforholdRow,
} from '../../../schemas/formSchemas';
import { roundByMethod } from '../../../utils/rounding';
import { formatDanishDate } from '../../../utils/dateFormatting';
import { dateToISO, isoToDanish, parseISODate, toDanishDateString, type ISODateString } from '../../../types/branded';
import { getDayBeforeIso } from '../../../utils/isoDateHelpers';
import { calculateStandardLoenRowDerived } from '../../aarsloen/standardLoenRowCalculations';
import {
  addMoneyOre,
  clampMoneyOreToZero,
  fromKroner,
  moneyOre,
  roundKroner,
  subtractMoneyOre,
  sumMoneyOre,
  toKroner,
  zeroMoneyOre,
  type MoneyOre,
} from '../../money/money';
import { parseAarsloenRowInterval } from '../helpers/indtaegtPerioder';
import { resolvePctDecimalFromSatsOrInput } from '../helpers/eoSharedUtils';
import { buildLoenindkomstRateSegments, resolveOverenskomstSatsStarts } from '../helpers/loenindkomstSatser';
import { konstantLoenpakke } from '../helpers/loenpakke';
import { resolveOverenskomstSatsBindings } from '../../loen/overenskomstSatser';
import { resolveAktivOverenskomst } from '../../loen/aktivOverenskomst';
import { erOffentligtLoenreguleret } from '../../loen/offentligeYdelserForSag';
import { erLoenindkomstSatsTabelAktiv, resolveSatsSkiftDatoer } from '../helpers/loenindkomstSatsTabel';
import type { Beregningsmetode } from '../../../schemas/formSchemas/enumSchemas';
import { isKlNulbasis } from './regulering/reguleringsbevis';
import { kraevReguleringPaaDato, type ReguleringOpslag, type ReguleringsVaerdi } from './regulering/reguleringOpslag';
import { buildKlLoenaftalerReguleretLoenResolver } from './klLoenaftalerReguleretLoen';
import type { SygeferiegodtgoerelseSegment } from './sfggResult';
import type { IsoRange } from '../validation/tafPeriodConstraints';
import { buildLoenArbejdsdageSet, resolveIncomeAllocationDays } from './periodiseringsMotor';
import {
  getSfggKildeSpec,
  sfggKildeUsesReferenceperiode,
  type SfggSourceKind,
} from './sfggKilde';
import {
  getEffektiveSatserForDato,
  getOffentligOverenskomstTypeById,
  getOverenskomstSfggPolicy,
  resolveOverenskomstRef,
} from '../../../data/overenskomstRates';
import {
  SFGG_LOVBESTEMT_FERIEPENGE_DECIMAL,
  type SfggReferencesatsCalculable,
  type SfggReferencesatsFormula,
} from './sfggReferencesats';

export type EmploymentSfggCalculator = Readonly<{
  sumLoenInRangesKroner: (ranges: readonly IsoRange[]) => number;
  sumLoenForDatesKroner: (dates: readonly ISODateString[]) => number;
  buildFeriepengeOreForDates: (dates: readonly ISODateString[]) => MoneyOre;
  buildFeriepengeOreByYear: (dates: readonly ISODateString[]) => ReadonlyMap<number, MoneyOre>;
}>;

const calculateSfggFeriepengeMedPensionOreFromLoenKroner = (
  loenPlusLoen2PlusIkkePensLoenKroner: number,
  employment: LoenindkomstAnsaettelsesforhold,
  iso: ISODateString,
  beregnesUdFra: Beregningsmetode | undefined,
): MoneyOre => {
  if (loenPlusLoen2PlusIkkePensLoenKroner <= 0) return zeroMoneyOre();
  // SFGG bruger altid den lovbestemte feriepengesats (12,5 %), aldrig employment.feriePct.
  const feriepengeKroner = loenPlusLoen2PlusIkkePensLoenKroner * SFGG_LOVBESTEMT_FERIEPENGE_DECIMAL;
  const pensionMultiplier = 1 + resolveSfggAgPensionPctDecimalForDate(employment, iso, beregnesUdFra);
  return fromKroner(roundKroner(feriepengeKroner * pensionMultiplier));
};

export const buildEmploymentSfggCalculator = (
  employment: LoenindkomstAnsaettelsesforhold,
  ferieperioder: ErstatningsopgoerelseValues['ferieperioder'],
  beregnesUdFra: Beregningsmetode | undefined,
): EmploymentSfggCalculator => {
  const feriepengeOreByDate = new Map<ISODateString, MoneyOre>();
  const precomputedRows: Array<Readonly<{
    loenPlusLoen2PlusIkkePensLoen: number;
    arbejdsdageSet: ReadonlySet<ISODateString>;
    totalArbejdsdage: number;
  }>> = [];
  const satser = {
    // Kun lønnen før tillæg læses nedenfor; feriesatsen har ingen virkning her.
    feriePct: undefined,
    fritvalgPct: employment.fritvalgPct,
    shSoPct: employment.shSoPct,
    storeBededagPct: employment.storeBededagPct,
    pensionPct: employment.pensionPct,
  };

  for (const row of employment.indtaegtsoplysningerTableData ?? []) {
    const interval = parseAarsloenRowInterval(row, employment.loenperiode);
    if (!interval) continue;
    const derived = calculateStandardLoenRowDerived(row, satser);
    // En negativ lønseddel (en tilbagebetaling, en efterregulering) modregnes også her, så sygeferiegodtgørelsen
    // bygger på samme løn som den tabte arbejdsfortjeneste. Rækken må derfor ikke springes over ved `<= 0`;
    // kun en række på 0 kr. bidrager intet. Dagens feriepenge (`buildFeriepengeOreForDate`)
    // forbliver ikke-negative: en dag, hvis rækker samlet er negative, giver 0 kr. i modtagne feriepenge.
    if (!Number.isFinite(derived.loenPlusLoen2PlusIkkePensLoen) || derived.loenPlusLoen2PlusIkkePensLoen === 0) continue;
    const intervalFra = dateToISO(interval.start);
    const intervalTil = dateToISO(interval.end);
    if (!intervalFra || !intervalTil) continue;
    // Fald-tilbage (jf. periodisering-contract.md §3A) sikrer, at indkomst fra en lønrække
    // uden normale arbejdsdage stadig indgår i referencelønnen. Dagene er fortsat feriedage
    // og indgår derfor aldrig i SFGG's dag-baserede
    // feriepenge-udbetaling (buildFeriepengeOreForDate slår kun op på ferie-EKSKLUDEREDE dage);
    // de bidrager kun til reference-lønnen via sumRanges.
    const { days: rowArbejdsdageSet } = resolveIncomeAllocationDays(
      { fra: intervalFra, til: intervalTil },
      buildLoenArbejdsdageSet({ fra: intervalFra, til: intervalTil }, ferieperioder ?? [])
    );
    const totalArbejdsdage = rowArbejdsdageSet.size;
    if (totalArbejdsdage <= 0) continue;
    precomputedRows.push({
      loenPlusLoen2PlusIkkePensLoen: derived.loenPlusLoen2PlusIkkePensLoen,
      arbejdsdageSet: rowArbejdsdageSet,
      totalArbejdsdage,
    });
  }

  const sumSingleDate = (iso: ISODateString): number => {
    let sum = 0;
    for (const row of precomputedRows) {
      if (!row.arbejdsdageSet.has(iso)) continue;
      sum += row.loenPlusLoen2PlusIkkePensLoen * (1 / row.totalArbejdsdage);
    }
    return sum;
  };

  const sumDates = (dates: Iterable<ISODateString>): number => {
    const includedDates = new Set<ISODateString>(dates);
    if (includedDates.size === 0) return 0;
    let sum = 0;
    for (const row of precomputedRows) {
      let overlapArbejdsdage = 0;
      for (const iso of includedDates) {
        if (row.arbejdsdageSet.has(iso)) {
          overlapArbejdsdage += 1;
        }
      }
      if (overlapArbejdsdage <= 0) continue;
      sum += row.loenPlusLoen2PlusIkkePensLoen * (overlapArbejdsdage / row.totalArbejdsdage);
    }
    return sum;
  };

  const sumRanges = (ranges: readonly IsoRange[]): number => {
    const validRanges = ranges.filter((range) => range.fra <= range.til);
    if (validRanges.length === 0) return 0;
    let sum = 0;
    for (const row of precomputedRows) {
      let overlapArbejdsdage = 0;
      for (const iso of row.arbejdsdageSet) {
        if (validRanges.some((range) => iso >= range.fra && iso <= range.til)) {
          overlapArbejdsdage += 1;
        }
      }
      if (overlapArbejdsdage <= 0) continue;
      sum += row.loenPlusLoen2PlusIkkePensLoen * (overlapArbejdsdage / row.totalArbejdsdage);
    }
    return sum;
  };

  const buildFeriepengeOreForDate = (iso: ISODateString): MoneyOre => {
    const cached = feriepengeOreByDate.get(iso);
    if (cached !== undefined) return cached;

    const result = calculateSfggFeriepengeMedPensionOreFromLoenKroner(sumSingleDate(iso), employment, iso, beregnesUdFra);
    feriepengeOreByDate.set(iso, result);
    return result;
  };

  return {
    sumLoenInRangesKroner: (ranges) => {
      if (ranges.length === 0) return 0;
      return sumRanges(ranges);
    },
    sumLoenForDatesKroner: (dates) => {
      if (dates.length === 0) return 0;
      return sumDates(dates);
    },
    buildFeriepengeOreForDates: (dates) => sumMoneyOre(
      dates.map((iso) => buildFeriepengeOreForDate(iso))
    ),
    buildFeriepengeOreByYear: (dates) => {
      const byYear = new Map<number, MoneyOre>();
      for (const iso of dates) {
        const year = Number.parseInt(iso.slice(0, 4), 10);
        byYear.set(
          year,
          addMoneyOre(byYear.get(year) ?? zeroMoneyOre(), buildFeriepengeOreForDate(iso))
        );
      }
      return byYear;
    },
  };
};

const resolveSfggDirectSatsValue = (
  sfggSatsvalg: SygeferiegodtgoerelseAnsaettelsesforholdRow['sfggSatsvalg'],
  direkteSatsErDifferentieret: boolean,
  satser: Readonly<{
    sfgg: number | null;
    sfggFaglKbh: number | null;
    sfggFaglProv: number | null;
    sfggUfaglKbh: number | null;
    sfggUfaglProv: number | null;
  }>
): number | null => {
  if (!direkteSatsErDifferentieret) return satser.sfgg;
  switch (sfggSatsvalg) {
    case 'Faglaert-Koebenhavn':
      return satser.sfggFaglKbh;
    case 'Faglaert-Provinsen':
      return satser.sfggFaglProv;
    case 'Ufaglaert-Koebenhavn':
      return satser.sfggUfaglKbh;
    case 'Ufaglaert-Provinsen':
      return satser.sfggUfaglProv;
    default:
      return satser.sfgg;
  }
};

const resolveOverenskomstDagssatsOre = (
  employment: LoenindkomstAnsaettelsesforhold,
  iso: ISODateString,
  sfggSatsvalg: SygeferiegodtgoerelseAnsaettelsesforholdRow['sfggSatsvalg']
): MoneyOre | null => {
  if (!employment.overenskomstId || getOffentligOverenskomstTypeById(employment.overenskomstId)) return null;
  const overenskomstRef = resolveOverenskomstRef(employment.overenskomstId);
  if (!overenskomstRef) return null;
  const date = parseISODate(iso);
  if (!date) return null;
  const satser = getEffektiveSatserForDato({
    overenskomstId: overenskomstRef.baseId,
    dato: toDanishDateString(formatDanishDate(date)),
    applyAlmindeligLoenPaaShDageRegel: employment.loenPaaHelligdage === 'Almindelig løn',
  });
  if (!satser) return null;
  const sfggPolicy = getOverenskomstSfggPolicy(employment.overenskomstId);
  // Ved skift fra en differentieret SFGG-overenskomst til en ikke-differentieret
  // kan et gammelt sfggSatsvalg lovligt blive hængende i formstate. Det må ikke gøre
  // en standard direkte SFGG-sats uberegnelig; i det spor er kun den samlede sfgg relevant.
  const value = resolveSfggDirectSatsValue(
    sfggSatsvalg,
    sfggPolicy?.direkteSatsErDifferentieret === true,
    satser
  );
  return typeof value === 'number' && Number.isFinite(value)
    ? fromKroner(roundKroner(value))
    : null;
};

/**
 * Arbejdsgiverpensionen på en sygedag: den sats, der gælder på dagen – uanset om den kommer fra brugerens satser
 * (faste felter, manuel lønudvikling eller satstabellen ved angivet løn) eller fra en privat eller offentlig
 * overenskomst. Opslaget er lønrækkernes eget (`buildLoenindkomstRateSegments`), så sygeferiegodtgørelsen og
 * lønindkomsten ikke kan give to svar på samme spørgsmål. Før en privat overenskomsts første satsperiode regnes
 * pensionen som 0 – samme regel som lønrækkerne.
 */
const findSfggAgPensionPctDecimalForDate = (
  employment: LoenindkomstAnsaettelsesforhold,
  iso: ISODateString,
  beregnesUdFra: Beregningsmetode | undefined,
): number | null => {
  // En offentligt ansat får ingen arbejdsgiverpension af sygeferiegodtgørelsen; der er ingen hjemmel til den.
  if (erOffentligtLoenreguleret(employment)) return 0;
  // Leverer overenskomsten pensionen på dagen, er brugerens satser uden betydning – også når der ingen satsrække er.
  // En privat overenskomsts sats læses som decimaltal direkte fra satsdataene (ingen omregning via procent), og før
  // dens første satsperiode er pensionen 0.
  const aktiv = resolveAktivOverenskomst(employment);
  const privatRef = aktiv.aktiv && !getOffentligOverenskomstTypeById(aktiv.overenskomstId)
    ? resolveOverenskomstRef(aktiv.overenskomstId)
    : undefined;
  const dato = isoToDanish(iso);
  if (privatRef !== undefined && dato !== undefined) {
    const satser = getEffektiveSatserForDato({
      overenskomstId: privatRef.baseId,
      dato,
      applyAlmindeligLoenPaaShDageRegel: employment.loenPaaHelligdage === 'Almindelig løn',
    });
    return resolvePctDecimalFromSatsOrInput(satser?.agPension ?? 0, undefined);
  }
  const binding = resolveOverenskomstSatsBindings(employment, iso).pensionPct;
  if (binding.kind === 'overenskomst') return binding.value / 100;
  if (binding.kind === 'utilgaengelig') return 0;
  const segment = buildLoenindkomstRateSegments({
    ansaettelsesforhold: employment,
    beregnesUdFra,
    // Kun pensionen læses; den er den samme i begge lønpakker.
    loenpakker: konstantLoenpakke('feriegodtgoerelse'),
    skadedato: undefined,
    fra: iso,
    til: iso,
  });
  return segment === null ? null : resolvePctDecimalFromSatsOrInput(undefined, toFinitePct(segment[0]?.satser.pensionPct));
};

const resolveSfggAgPensionPctDecimalForDate = (
  employment: LoenindkomstAnsaettelsesforhold,
  iso: ISODateString,
  beregnesUdFra: Beregningsmetode | undefined,
): number => {
  const pension = findSfggAgPensionPctDecimalForDate(employment, iso, beregnesUdFra);
  if (pension === null) {
    // Dækningskontrollen kræver satser for hver sygedag, der regnes (`loenindkomstSatsBehov.ts`), og spærrer
    // beregningen, før den når hertil.
    throw new Error(`SFGG kan ikke beregnes: ingen satser for ${iso}`);
  }
  return pension;
};

const toFinitePct = (value: string | number | undefined): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

export const buildSfggGrossOre = (
  satsOre: MoneyOre,
  agPensionPct: number,
  antalDage: number
): MoneyOre =>
  fromKroner(roundKroner(toKroner(satsOre) * ((100 + agPensionPct) / 100) * antalDage));

export const sumLoenPlusLoen2PlusIkkePensLoenForEligibleDatesKroner = (
  dates: readonly ISODateString[],
  calculator: EmploymentSfggCalculator
): number => calculator.sumLoenForDatesKroner(dates);

export const allocateOreByWeights = (
  totalOre: MoneyOre,
  segments: readonly Readonly<{ key: string; weight: number }>[]
): ReadonlyMap<string, MoneyOre> => {
  if (totalOre <= 0 || segments.length === 0) return new Map<string, MoneyOre>();
  const positive = segments.filter((segment) => segment.weight > 0);
  if (positive.length === 0) {
    // Beslutningsnote: Når alle vægte er 0, findes der intet fagligt grundlag for en proportional
    // segmentfordeling. Vi lægger derfor hele beløbet på første segment for at bevare totalen
    // deterministisk uden at fejle lukket. Revurdér hvis nul-sats-segmenter senere får en
    // særskilt visningsregel eller anden autoritativ fordelingsnøgle.
    return new Map<string, MoneyOre>([[segments[0].key, totalOre]]);
  }
  const totalWeight = positive.reduce((sum, segment) => sum + segment.weight, 0);
  const allocations = positive.map((segment) => ({
    key: segment.key,
    raw: (totalOre * segment.weight) / totalWeight,
  }));
  const result = new Map<string, MoneyOre>();
  let allocated = 0;
  allocations.forEach((allocation) => {
    const rounded = moneyOre(roundByMethod(allocation.raw, 0, 'floor'));
    result.set(allocation.key, rounded);
    allocated += rounded;
  });
  let remainder = totalOre - allocated;
  for (const allocation of allocations) {
    if (remainder <= 0) break;
    result.set(
      allocation.key,
      addMoneyOre(result.get(allocation.key) ?? zeroMoneyOre(), moneyOre(1))
    );
    remainder -= 1;
  }
  return result;
};

export type SfggFeriepengeFradrag = Readonly<{
  forDates: (ansaettelsesforholdId: string, dates: readonly ISODateString[]) => MoneyOre;
  byYear: (ansaettelsesforholdId: string, dates: readonly ISODateString[]) => ReadonlyMap<number, MoneyOre>;
}>;

export type SfggFradragKrav = Readonly<{
  ansaettelsesforholdId: string;
  groups: readonly Readonly<{ dates: readonly ISODateString[]; satsOre: MoneyOre; agPensionPct: number }>[];
}>;

// "Feriepenge modtaget i perioden" omfatter alle arbejdsgivere, men hver modtaget krone fratrækkes
// kun én gang på tværs af SFGG-kravene. Pr. dag fratrækker hvert krav sine egne feriepenge; feriepenge
// fra arbejdsgivere uden SFGG-krav den dag fordeles mellem dagens krav efter deres dagsbeløb.
export const buildSfggFeriepengeFradrag = (args: Readonly<{
  kalkulatorer: ReadonlyMap<string, EmploymentSfggCalculator>;
  krav: readonly SfggFradragKrav[];
}>): SfggFeriepengeFradrag => {
  const kravByDate = new Map<ISODateString, Array<Readonly<{ key: string; weight: number }>>>();
  for (const krav of args.krav) {
    for (const group of krav.groups) {
      const weight = buildSfggGrossOre(group.satsOre, group.agPensionPct, 1);
      for (const iso of group.dates) {
        const entries = kravByDate.get(iso) ?? [];
        entries.push({ key: krav.ansaettelsesforholdId, weight });
        kravByDate.set(iso, entries);
      }
    }
  }

  const fradragByDate = new Map<ISODateString, ReadonlyMap<string, MoneyOre>>();
  const resolveDate = (iso: ISODateString): ReadonlyMap<string, MoneyOre> => {
    const cached = fradragByDate.get(iso);
    if (cached) return cached;
    const dagensKrav = kravByDate.get(iso) ?? [];
    const kravIds = new Set(dagensKrav.map((entry) => entry.key));
    let pulje = zeroMoneyOre();
    args.kalkulatorer.forEach((calculator, id) => {
      if (!kravIds.has(id)) pulje = addMoneyOre(pulje, calculator.buildFeriepengeOreForDates([iso]));
    });
    const andele = allocateOreByWeights(pulje, dagensKrav);
    const result = new Map<string, MoneyOre>(dagensKrav.map((entry) => [
      entry.key,
      addMoneyOre(
        args.kalkulatorer.get(entry.key)?.buildFeriepengeOreForDates([iso]) ?? zeroMoneyOre(),
        andele.get(entry.key) ?? zeroMoneyOre()
      ),
    ]));
    fradragByDate.set(iso, result);
    return result;
  };
  const forDate = (id: string, iso: ISODateString): MoneyOre => resolveDate(iso).get(id) ?? zeroMoneyOre();

  return {
    forDates: (id, dates) => sumMoneyOre(dates.map((iso) => forDate(id, iso))),
    byYear: (id, dates) => {
      const byYear = new Map<number, MoneyOre>();
      for (const iso of dates) {
        const year = Number.parseInt(iso.slice(0, 4), 10);
        byYear.set(year, addMoneyOre(byYear.get(year) ?? zeroMoneyOre(), forDate(id, iso)));
      }
      return byYear;
    },
  };
};

export const buildYearAllocationsForGroupedSegment = (args: Readonly<{
  yearDates: ReadonlyMap<number, readonly ISODateString[]>;
  satsOre: MoneyOre;
  agPensionPct: number;
  alreadyPaidSegmentOre: MoneyOre;
  segmentTotalOre: MoneyOre;
  feriepengeOreByYear: ReadonlyMap<number, MoneyOre>;
}>): ReadonlyMap<number, MoneyOre> => {
  const { yearDates, satsOre, agPensionPct, alreadyPaidSegmentOre, segmentTotalOre, feriepengeOreByYear } = args;
  const entries = [...yearDates.entries()].sort((a, b) => a[0] - b[0]);
  if (entries.length === 0) return new Map<number, MoneyOre>();

  const alreadyPaidByYear = allocateOreByWeights(
    alreadyPaidSegmentOre,
    entries.map(([year, dates]) => ({
      key: String(year),
      weight: buildSfggGrossOre(satsOre, agPensionPct, dates.length),
    }))
  );

  const weightedYears = entries.map(([year, dates]) => {
    const grossOre = buildSfggGrossOre(satsOre, agPensionPct, dates.length);
    const feriepengeOre = feriepengeOreByYear.get(year) ?? zeroMoneyOre();
    const alreadyPaidYearOre = alreadyPaidByYear.get(String(year)) ?? zeroMoneyOre();
    const remainingOre = clampMoneyOreToZero(subtractMoneyOre(
      subtractMoneyOre(grossOre, feriepengeOre),
      alreadyPaidYearOre
    ));
    const weight = remainingOre;
    return { year, weight: weight > 0 ? weight : dates.length };
  });

  const allocated = allocateOreByWeights(
    segmentTotalOre,
    weightedYears.map((entry) => ({ key: String(entry.year), weight: entry.weight }))
  );

  return new Map<number, MoneyOre>(
    entries.map(([year]) => [year, allocated.get(String(year)) ?? zeroMoneyOre()] as const)
  );
};

const assertKlKaedeloenMatcherRegulering = (vaerdi: ReguleringsVaerdi): void => {
  const kaedeloen = vaerdi.klKaedeloen;
  if (kaedeloen === undefined) return;
  const { regulering } = vaerdi;
  const deltaPct = regulering.appliedDeltaPct;
  // En positiv indtastet løn kan afrundes til nul pr. enhed. Bevidst valg: KL-resolverens
  // nulresultat er gyldigt, når de faktiske nulbeløb og den neutrale regulering stemmer overens.
  if (kaedeloen.basisLoenOre === 0 && kaedeloen.reguleretLoenOre === 0 && deltaPct === 0
    && isKlNulbasis(regulering)
    && regulering.rawFactor === 1 && regulering.rawDeltaPct === 0
    && regulering.appliedDeltaPct === 0) return;
  if (kaedeloen.basisLoenOre <= 0) {
    throw new Error('SFGG kan ikke beregnes: KL-lønaftaler-segment mangler positiv basisløn');
  }
  const reproducedOre = fromKroner(roundKroner(toKroner(kaedeloen.basisLoenOre) * (1 + deltaPct / 100)));
  if (Math.abs(reproducedOre - kaedeloen.reguleretLoenOre) > 0) {
    throw new Error('SFGG kan ikke beregnes: KL-lønaftaler-segmentets interne regulering matcher ikke den regulerede løn');
  }
};

/**
 * Datoen, SFGG-satsen reguleres fra. Manuelle former har intet niveau før deres basisdato (reguleringsdatoen), så en
 * ældre referenceperiode behandles som reguleringsdatoens niveau. Én kilde for beregningen og
 * bilagets tekst, så bilaget ikke siger «fra referenceperiodens slutdato», når der regnes fra reguleringsdatoen.
 */
export const resolveSfggReguleringFraDato = (
  reguleringOpslag: Pick<ReguleringOpslag, 'manuelBasisDato'>,
  referenceTil: ISODateString,
): Readonly<{ dato: ISODateString; fraReguleringsdato: boolean }> =>
  reguleringOpslag.manuelBasisDato !== undefined && referenceTil < reguleringOpslag.manuelBasisDato
    ? { dato: reguleringOpslag.manuelBasisDato, fraReguleringsdato: true }
    : { dato: referenceTil, fraReguleringsdato: false };

type SfggReguleretSats = Pick<SygeferiegodtgoerelseSegment, 'satsOre' | 'reguleringsindeks' | 'reguleringsgrundlag' | 'klTrin'>;

const resolveAdjustedRate = (
  iso: ISODateString,
  baseRateOre: MoneyOre,
  source: Readonly<{ kind: SfggSourceKind }>,
  reguleringOpslag: ReguleringOpslag | undefined,
  referenceTil: ISODateString | undefined
): SfggReguleretSats => {
  if (!sfggKildeUsesReferenceperiode(source.kind)) {
    return { satsOre: baseRateOre, reguleringsindeks: null };
  }
  // Uden lønmateriale findes intet reguleringsgrundlag. Et udtrykkeligt «Ingen»
  // håndteres derimod af opslagets neutrale værdi.
  if (!reguleringOpslag) return { satsOre: baseRateOre, reguleringsindeks: null };
  if (!referenceTil) throw new Error('SFGG kan ikke beregnes: referenceperiodens slutdato mangler');
  const vaerdi = kraevReguleringPaaDato(reguleringOpslag, iso);
  // Manuelle former har intet historisk niveau. En ældre referenceperiode har
  // eksplicit reguleringsdatoens niveau.
  const referenceDato = resolveSfggReguleringFraDato(reguleringOpslag, referenceTil).dato;
  const reference = kraevReguleringPaaDato(reguleringOpslag, referenceDato);
  assertKlKaedeloenMatcherRegulering(vaerdi);
  assertKlKaedeloenMatcherRegulering(reference);
  if (vaerdi.klKaedeloen) {
    // SFGG har sin egen KL-kæde fra referenceperiodens slutdato. Lønnens kædeforhold ville ellers
    // overføre afrundingen af et andet beløb og give slet intet reguleringsgrundlag, når jobbet ingen
    // løn har i beregningsperioden.
    const resolver = buildKlLoenaftalerReguleretLoenResolver(toKroner(baseRateOre), referenceTil);
    return {
      satsOre: fromKroner(resolver.loenAt(iso)),
      reguleringsindeks: null,
      klTrin: resolver.trin.filter((trin) => trin.retning === 'frem'
        ? iso >= referenceTil && trin.dato <= iso
        : iso < referenceTil && trin.dato > iso),
    };
  }
  const referenceValue = reference.regulering.periodValue;
  const periodValue = vaerdi.regulering.periodValue;
  // Forholdet mellem faktiske kildeværdier, aldrig to allerede afrundede TAF-procenter.
  const faktor = periodValue / referenceValue;
  if (!Number.isFinite(faktor) || faktor <= 0) throw new Error('SFGG kan ikke beregnes: ugyldigt reguleringsforhold');
  return {
    satsOre: fromKroner(roundKroner(toKroner(baseRateOre) * faktor)),
    reguleringsindeks: roundByMethod(faktor * 100, 2, 'halfAwayFromZero'),
    reguleringsgrundlag: { referenceValue, periodValue },
  };
};

export const resolveSfggSegmentBoundaryStarts = (args: Readonly<{
  ranges: readonly IsoRange[];
  employment: LoenindkomstAnsaettelsesforhold;
  sfggSource: Readonly<{ kind: SfggSourceKind }>;
  reguleringOpslag: ReguleringOpslag | undefined;
  beregnesUdFra: Beregningsmetode | undefined;
}>): readonly ISODateString[] => {
  const starts = new Set<ISODateString>();

  const { employment, beregnesUdFra, ranges } = args;
  const pensionsdatoer = new Set(erLoenindkomstSatsTabelAktiv(beregnesUdFra)
    ? resolveSatsSkiftDatoer(employment.loenindkomstSatsTableData ?? [])
    : employment.loenudviklingBeregningsgrundlag === 'Manuelt angivet'
      ? employment.loenudviklingManuelTableData.flatMap((row) => row.dato === undefined ? [] : [row.dato])
      : []);
  for (const range of ranges) {
    for (const dato of resolveOverenskomstSatsStarts(employment, range.fra, range.til)) {
      // En direkte dagssats kan skifte uden en samtidig ændring af pensionen.
      if (getSfggKildeSpec(args.sfggSource.kind).rateModel === 'per_periode_overenskomst') starts.add(dato);
      else pensionsdatoer.add(dato);
    }
  }
  // Uændret pension må ikke opdele beløbet ved fx et fritvalgsskift, da hver gruppe afrundes for sig.
  for (const dato of pensionsdatoer) {
    if (!ranges.some((range) => dato > range.fra && dato <= range.til)) continue;
    const foer = findSfggAgPensionPctDecimalForDate(employment, getDayBeforeIso(dato), beregnesUdFra);
    if (foer !== findSfggAgPensionPctDecimalForDate(employment, dato, beregnesUdFra)) starts.add(dato);
  }

  // Reguleringens brudpunkter fra opslaget – alle trin, også trin uden TAF-arbejdsdage.
  if (sfggKildeUsesReferenceperiode(args.sfggSource.kind)) {
    args.reguleringOpslag?.segmenter.forEach((segment) => {
      starts.add(segment.fra);
    });
  }

  return [...starts].sort();
};

export const resolveSfggSegmentRateForDate = (args: Readonly<{
  iso: ISODateString;
  employment: LoenindkomstAnsaettelsesforhold;
  sfggRow: SygeferiegodtgoerelseAnsaettelsesforholdRow | undefined;
  sfggSource: Readonly<{ kind: SfggSourceKind }>;
  sfggBaseRate: Readonly<{
    sfggReferenceperiode: { fra: ISODateString; til: ISODateString } | null;
    sfggReferencesatsOre: SfggReferencesatsCalculable;
    sfggReferencesatsFormula: SfggReferencesatsFormula | null;
  }>;
  reguleringOpslag: ReguleringOpslag | undefined;
  beregnesUdFra: Beregningsmetode | undefined;
}>): SfggReguleretSats & Readonly<{ agPensionPct: number }> | null => {
  const {
    iso,
    employment,
    sfggRow,
    sfggSource,
    sfggBaseRate,
    reguleringOpslag,
    beregnesUdFra,
  } = args;

  if (getSfggKildeSpec(sfggSource.kind).rateModel === 'per_periode_overenskomst') {
    const satsOre = resolveOverenskomstDagssatsOre(employment, iso, sfggRow?.sfggSatsvalg);
    if (satsOre === null) return null;
    const agPensionPctDecimal = resolveSfggAgPensionPctDecimalForDate(employment, iso, beregnesUdFra);
    return {
      satsOre,
      agPensionPct: roundByMethod(agPensionPctDecimal * 100, 2, 'halfAwayFromZero'),
      reguleringsindeks: null,
    };
  }

  if (sfggBaseRate.sfggReferencesatsOre.status !== 'ok') {
    return null;
  }

  const adjusted = resolveAdjustedRate(
    iso,
    sfggBaseRate.sfggReferencesatsOre.value,
    sfggSource,
    reguleringOpslag,
    sfggBaseRate.sfggReferenceperiode?.til
  );
  const agPensionPctDecimal = resolveSfggAgPensionPctDecimalForDate(employment, iso, beregnesUdFra);
  return {
    ...adjusted,
    agPensionPct: roundByMethod(agPensionPctDecimal * 100, 2, 'halfAwayFromZero'),
  };
};
