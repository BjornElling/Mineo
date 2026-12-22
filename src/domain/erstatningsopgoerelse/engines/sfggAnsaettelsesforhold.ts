import type { LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';
import type { TafCalculationValues } from './tafCalculationInput';
import { erLoenindkomstSatsTabelAktiv } from '../helpers/loenindkomstSatsTabel';
import { resolveAnvendtFeriesats } from '../helpers/loenpakke';
import type { StamdataValues } from '../../policies/stamdataCalculations';
import { amountValueToNumber } from '../../../utils/expressionAmount';
import { parseISODate, type ISODateString } from '../../../types/branded';
import { countInclusiveUtcDays } from '../../../utils/utcDayMath';
import {
  addMoneyOre,
  clampMoneyOreToZero,
  fromKroner,
  roundKroner,
  subtractMoneyOre,
  sumMoneyOre,
  zeroMoneyOre,
  type MoneyOre,
} from '../../money/money';
import type { IsoRange } from '../validation/tafPeriodConstraints';
import type { TafBeregningsenhed } from '../helpers/tafBeregningsenhed';
import { optaelArbejdsdage } from './periodiseringsMotor';
import type { ReguleringOpslag } from './regulering/reguleringOpslag';
import { splitRangesAtBoundaryStarts } from './isoRangeAlgebra';
import {
  getSfggKildeSpec,
  sfggKildeUsesReferenceperiode,
  type SfggSourceKind,
} from './sfggKilde';
import { getOverenskomstSfggPolicy } from '../../../data/overenskomstRates';
import { ansaettelsesforholdNavne, resolveAnsaettelsesforholdNavn } from '../helpers/indtaegtPerioder';
import {
  SFGG_LOVBESTEMT_FERIEPENGE_PCT,
  notCalculableSfggReferencesats,
  resolveSfggBaseRate,
} from './sfggReferencesats';
import { type SfggAfkortning } from './sfggPeriodisering';
import { buildEligibleDatesForSfggRange, resolveSfggPeriodeForAnsaettelse } from './sfggBeregningsdage';
import {
  allocateOreByWeights,
  buildSfggGrossOre,
  buildYearAllocationsForGroupedSegment,
  resolveSfggSegmentBoundaryStarts,
  resolveSfggReguleringFraDato,
  resolveSfggSegmentRateForDate,
  sumLoenPlusLoen2PlusIkkePensLoenForEligibleDatesKroner,
  type EmploymentSfggCalculator,
  type SfggFeriepengeFradrag,
  type SfggFradragKrav,
} from './sfggSegmentering';
import type {
  SygeferiegodtgoerelseAnsaettelsesforholdResult,
  SygeferiegodtgoerelseSegment,
} from './sfggResult';
import {
  buildSfggAfterEmployerSickPayText,
  buildSfggLovbestemtFeriepengeNote,
  buildSfggFirstTafDayExcludedText,
  buildSfggIntroText,
  resolveSfggDifferentieretSatsLabel,
  resolveSfggReferenceperiodeAuthorityText,
} from '../helpers/sygeferiegodtgoerelseTexts';

const resolveSfggOphoerVerb = (
  ophoersdato: ISODateString,
  opgoerelsesdato: ISODateString
): 'bortfaldt' | 'bortfalder' => (
  ophoersdato <= opgoerelsesdato ? 'bortfaldt' : 'bortfalder'
);

const getEmploymentName = (
  values: TafCalculationValues,
  employment: LoenindkomstAnsaettelsesforhold
): string => resolveAnsaettelsesforholdNavn(
  employment.navnPaaArbejdssted,
  (values.loenindkomstAnsaettelsesforhold ?? []).findIndex((entry) => entry.id === employment.id),
  ansaettelsesforholdNavne(values.loenindkomstAnsaettelsesforhold)
);

const assertNever = (value: never): never => {
  throw new Error(`Uventet SFGG-kildeværdi: ${String(value)}`);
};

const resolveSfggAfterEmployerSickPayText = (args: Readonly<{
  excludedAny: boolean;
  sfggSourceKind: SfggSourceKind;
  manualFoerstEfterSygeloen: boolean;
  overenskomstPolicy: ReturnType<typeof getOverenskomstSfggPolicy> | undefined;
}>): string | null => {
  const { afterSickPayModel } = getSfggKildeSpec(args.sfggSourceKind);
  switch (afterSickPayModel) {
    case 'ingen':
      return null;
    case 'manuel':
      return args.excludedAny && args.manualFoerstEfterSygeloen
        ? buildSfggAfterEmployerSickPayText({ kind: 'manual' })
        : null;
    case 'overenskomst':
      return args.overenskomstPolicy?.bortfalderUnderArbejdsgiverbetaltSygeloen === true
        ? buildSfggAfterEmployerSickPayText({ kind: 'overenskomst' })
        : null;
    default:
      return assertNever(afterSickPayModel);
  }
};

export type SfggAnsaettelsesforholdContext = Readonly<{
  values: TafCalculationValues;
  employment: LoenindkomstAnsaettelsesforhold;
  tafRanges: readonly IsoRange[];
  opgoerelsesdato: ISODateString;
  tafBeregningsenhed: TafBeregningsenhed;
  firstExcludedDate: ISODateString | null;
  capReachedDate: ISODateString | null;
  tafDateSetIncludingFirstExcluded: ReadonlySet<ISODateString>;
  tafArbejdsdageSetIncludingFirstExcluded: ReadonlySet<ISODateString>;
  employmentCalculator: EmploymentSfggCalculator;
  /** Lønnens reguleringsopslag; `undefined`, når ansættelsesforholdet ingen lønudvikling har. */
  reguleringOpslag: ReguleringOpslag | undefined;
  /** Afgør formuleringen af tekster om sagens dato («skaden er …»/«skaden er anmeldt …»). */
  skadestype: StamdataValues['skadestype'] | undefined;
}>;

// Fradraget for modtagne feriepenge afhænger af de øvrige SFGG-krav (se buildSfggFeriepengeFradrag).
// Beregningen planlægges derfor først pr. ansættelsesforhold og afsluttes, når alle krav kendes.
export type SfggAnsaettelsesforholdComputation =
  | Readonly<{ status: 'skipped' }>
  | Readonly<{ status: 'computed'; result: SygeferiegodtgoerelseAnsaettelsesforholdResult }>
  | Readonly<{
    status: 'planned';
    krav: SfggFradragKrav;
    complete: (fradrag: SfggFeriepengeFradrag) => SygeferiegodtgoerelseAnsaettelsesforholdResult;
  }>;

const computedResult = (
  result: SygeferiegodtgoerelseAnsaettelsesforholdResult
): SfggAnsaettelsesforholdComputation => ({ status: 'computed', result });

export const planSfggForAnsaettelsesforhold = (
  context: SfggAnsaettelsesforholdContext
): SfggAnsaettelsesforholdComputation => {
  const {
    values,
    employment,
    opgoerelsesdato,
    capReachedDate,
    employmentCalculator,
    reguleringOpslag,
    skadestype,
  } = context;

  const sfggPeriode = resolveSfggPeriodeForAnsaettelse(context);
  if (sfggPeriode === null) return { status: 'skipped' };
  const {
    sfggRow,
    sfggSource,
    sfggDayBasis,
    overenskomstPolicy,
    manualFoerstEfterSygeloen,
    foerstEfterSygeloen,
    periode,
  } = sfggPeriode;
  const sfggVisningsperiode = periode.visningsperiode;
  const eligibleRanges = periode.eligibleRanges;
  const afterEmployerSickPayExcludedAny = periode.afkortninger.some((afkortning) => afkortning.aarsag === 'sygeloen');
  // Præsentations-afkortningerne (kun loft/ophør bæres med verbum + dato i bilaget) udledes af
  // pipelinens strukturerede liste – der er højst én, jf. gensidig udelukkelse i buildSfggPeriode.
  const sfggAfkortninger: SfggAfkortning[] = periode.afkortninger.flatMap((afkortning) =>
    afkortning.aarsag === 'cap4mdr' || afkortning.aarsag === 'ansaettelsesophoer'
      ? [{
        aarsag: afkortning.aarsag,
        verbum: resolveSfggOphoerVerb(afkortning.dato, opgoerelsesdato),
        dato: afkortning.dato,
      }]
      : []
  );

  const sfggIntroText = buildSfggIntroText(sfggRow, employment, sfggSource);
  const sfggReferenceperiodeAuthorityText = resolveSfggReferenceperiodeAuthorityText(sfggSource.kind);
  const sfggDirectRateLabel = getSfggKildeSpec(sfggSource.kind).rateModel === 'per_periode_overenskomst'
    ? resolveSfggDifferentieretSatsLabel(sfggRow?.sfggSatsvalg)
    : null;
  // Afledt af pipelinens strukturerede afkortninger – samme mønster som sygeløn (sygeloen) og
  // loft/ophør (cap4mdr/ansaettelsesophoer): læse-siden formatterer det, motoren genudleder det ikke.
  // (foersteSygedag pushes præcis når employmentHadFirstExcludedDate er sand, jf. buildSfggPeriode.)
  const sfggFirstTafDayExcludedText = periode.afkortninger.some((afkortning) => afkortning.aarsag === 'foersteSygedag')
    ? buildSfggFirstTafDayExcludedText(skadestype)
    : null;
  const sfggAfterEmployerSickPayText = resolveSfggAfterEmployerSickPayText({
    excludedAny: afterEmployerSickPayExcludedAny,
    sfggSourceKind: sfggSource.kind,
    manualFoerstEfterSygeloen,
    overenskomstPolicy,
  });
  // Note til beregningsdokumentet: når SFGG beregnes som en procentdel af lønnen
  // (ferielov-/overenskomst-efter-ferielov-sporet), og brugeren har indtastet en
  // feriepengesats for lønindkomsten, der afviger fra de lovbestemte 12,5 %, oplyses
  // det udtrykkeligt, at SFGG uanset den indtastede sats beregnes med 12,5 %.
  const sfggBeregnesSomProcentAfLoen = sfggKildeUsesReferenceperiode(sfggSource.kind);
  // Et indtastet ferietillæg sammenlignes med den feriegodtgørelse, det omregnes til. Ellers ville noten dukke op,
  // blot fordi feltet indeholder et ferietillæg.
  // Ved angivet løn står feriesatsen i satstabellen (én pr. række); en afvigelse i én af dem udløser noten.
  const fastFeriesats = resolveAnvendtFeriesats(employment, values.beregnesUdFra, 'feriegodtgoerelse');
  const feriesatser = erLoenindkomstSatsTabelAktiv(values.beregnesUdFra)
    ? (employment.loenindkomstSatsTableData ?? []).flatMap((row) => row.feriePct === undefined ? [] : [row.feriePct])
    : fastFeriesats === undefined ? [] : [fastFeriesats];
  const harAfvigendeFeriepengesats = feriesatser
    .some((feriePct) => Math.abs(feriePct - SFGG_LOVBESTEMT_FERIEPENGE_PCT) > 1e-9);
  const sfggLovbestemtFeriepengeNote =
    sfggBeregnesSomProcentAfLoen && harAfvigendeFeriepengesats
      ? buildSfggLovbestemtFeriepengeNote()
      : null;

  const hasEligibleDays = eligibleRanges.some((range) => {
    if (sfggDayBasis === 'kalenderdage') {
      const start = parseISODate(range.fra);
      const end = parseISODate(range.til);
      return Boolean(start && end && start <= end && (countInclusiveUtcDays(start, end) ?? 0) > 0);
    }
    return (optaelArbejdsdage({
      fra: range.fra,
      til: range.til,
      ferieperioder: values.ferieperioder ?? [],
      loseFeriedage: 0,
      context: { kind: 'taf' },
    }) ?? 0) > 0;
  });

  if (!hasEligibleDays) {
    return computedResult({
      ansaettelsesforholdId: employment.id,
      ansaettelsesforholdNavn: getEmploymentName(values, employment),
      sfggSourceLabel: sfggSource.label,
      sfggSourceKind: sfggSource.kind,
      sfggDayBasis,
      sfggIntroText,
      sfggReferenceperiodeAuthorityText,
      sfggDirectRateLabel,
      sfggFirstTafDayExcludedText,
      sfggAfterEmployerSickPayText,
      sfggLovbestemtFeriepengeNote,
      foerstEfterSygeloen,
      sygeloenFratrukket: afterEmployerSickPayExcludedAny,
      sfggAfkortninger,
      segments: [],
      perYear: [],
      feriepengekravTotalOre: zeroMoneyOre(),
      totalOre: zeroMoneyOre(),
      alleredeBetaltOre: zeroMoneyOre(),
      sfggVisningsperiode,
      sfggReferenceperiode: null,
      sfggReguleringsdatoForReference: null,
      sfggReferencesats: notCalculableSfggReferencesats(
        sfggDayBasis === 'kalenderdage' ? 'no_calendar_days' : 'no_workdays'
      ),
      sfggReferencesatsFormula: null,
      feriepengeModtagetFormula: null,
      capReachedDate,
    });
  }

  const sfggBaseRate = resolveSfggBaseRate(values, employment, sfggRow, sfggSource, employmentCalculator);
  let foersteDagUdenSats: ISODateString | undefined;
  const groupedWithEligibleDays = splitRangesAtBoundaryStarts(
    eligibleRanges,
    resolveSfggSegmentBoundaryStarts({
      ranges: eligibleRanges,
      employment,
      sfggSource,
      reguleringOpslag,
      beregnesUdFra: values.beregnesUdFra,
    })
  ).flatMap((range) => {
    const dates = buildEligibleDatesForSfggRange({
      range,
      sfggDayBasis,
      ferieperioder: values.ferieperioder ?? [],
    });
    const foerste = dates[0];
    if (foerste === undefined) return [];
    const rate = resolveSfggSegmentRateForDate({
      iso: foerste,
      employment,
      sfggRow,
      sfggSource,
      sfggBaseRate,
      reguleringOpslag,
      beregnesUdFra: values.beregnesUdFra,
    });
    if (rate === null) {
      // Dagene har krav, men ingen sats. De kan ikke regnes, og de må ikke forsvinde uden besked.
      if (foersteDagUdenSats === undefined || foerste < foersteDagUdenSats) {
        foersteDagUdenSats = foerste;
      }
      return [];
    }

    return [{
      ...range,
      reguleringsindeks: rate.reguleringsindeks,
      reguleringsgrundlag: rate.reguleringsgrundlag,
      klTrin: rate.klTrin,
      satsOre: rate.satsOre,
      agPensionPct: rate.agPensionPct,
      dates,
    }];
  });

  const complete = (fradrag: SfggFeriepengeFradrag): SygeferiegodtgoerelseAnsaettelsesforholdResult => {
    const loenPlusLoen2PlusIkkePensLoenBySegment = new Map<string, number>();
    const feriepengeBySegment = new Map<string, MoneyOre>();
    groupedWithEligibleDays.forEach((group, index) => {
      const loenPlusLoen2PlusIkkePensLoenKroner =
        sumLoenPlusLoen2PlusIkkePensLoenForEligibleDatesKroner(group.dates, employmentCalculator);
      loenPlusLoen2PlusIkkePensLoenBySegment.set(`${group.fra}:${index}`, loenPlusLoen2PlusIkkePensLoenKroner);
      feriepengeBySegment.set(
        `${group.fra}:${index}`,
        fradrag.forDates(employment.id, group.dates)
      );
    });

    const alreadyPaidOre = fromKroner(
      roundKroner(amountValueToNumber(sfggRow?.sfggAlleredeBetaltBeloeb) ?? 0)
    );
    const grossWeights = groupedWithEligibleDays.map((group, index) => ({
      key: `${group.fra}:${index}`,
      weight: buildSfggGrossOre(group.satsOre, group.agPensionPct, group.dates.length),
    }));
    const allocatedAlreadyPaid = allocateOreByWeights(alreadyPaidOre, grossWeights);
    const employmentPerYear = new Map<number, MoneyOre>();

    const segments: SygeferiegodtgoerelseSegment[] = groupedWithEligibleDays.map((group, index) => {
      const key = `${group.fra}:${index}`;
      const grossOre = buildSfggGrossOre(group.satsOre, group.agPensionPct, group.dates.length);
      const loenPlusLoen2PlusIkkePensLoenKroner = loenPlusLoen2PlusIkkePensLoenBySegment.get(key) ?? 0;
      const feriepengeOreAlle = feriepengeBySegment.get(key) ?? zeroMoneyOre();
      const alreadyPaidSegmentOre = allocatedAlreadyPaid.get(key) ?? zeroMoneyOre();
      // feriepengeAfSygeloenOre vises som "Feriepenge modtaget i perioden" og indgår i ligningen:
      // gross - feriepengeAfSygeloen - alleredeBetalt = beregnetSfggoere
      // Fradraget kan ikke overstige gross (minus allerede betalt) – cap sikrer at
      // sum(feriepengeAfSygeloenOre) + sum(beregnetSfggoereOre) = sum(grossOre) holder præcist.
      const availableAfterAlreadyPaidOre = clampMoneyOreToZero(
        subtractMoneyOre(grossOre, alreadyPaidSegmentOre)
      );
      const feriepengeOre = feriepengeOreAlle < availableAfterAlreadyPaidOre
        ? feriepengeOreAlle
        : availableAfterAlreadyPaidOre;
      const segmentTotalOre = clampMoneyOreToZero(subtractMoneyOre(
        subtractMoneyOre(grossOre, feriepengeOre),
        alreadyPaidSegmentOre
      ));

      const yearDates = new Map<number, ISODateString[]>();
      group.dates.forEach((iso) => {
        const year = Number.parseInt(iso.slice(0, 4), 10);
        const dates = yearDates.get(year) ?? [];
        dates.push(iso);
        yearDates.set(year, dates);
      });
      const yearAllocations = buildYearAllocationsForGroupedSegment({
        yearDates,
        satsOre: group.satsOre,
        agPensionPct: group.agPensionPct,
        alreadyPaidSegmentOre,
        segmentTotalOre,
        feriepengeOreByYear: fradrag.byYear(employment.id, group.dates),
      });
      yearAllocations.forEach((amountOre, year) => {
        employmentPerYear.set(
          year,
          addMoneyOre(employmentPerYear.get(year) ?? zeroMoneyOre(), amountOre)
        );
      });

      return {
        ansaettelsesforholdId: employment.id,
        ansaettelsesforholdNavn: getEmploymentName(values, employment),
        fra: group.fra,
        til: group.til,
        reguleringsindeks: group.reguleringsindeks,
        reguleringsgrundlag: group.reguleringsgrundlag,
        klTrin: group.klTrin,
        satsOre: group.satsOre,
        agPensionPct: group.agPensionPct,
        antalDage: group.dates.length,
        feriepengekravOre: grossOre,
        beregnetSfggoereOre: segmentTotalOre,
        loenPlusLoen2PlusIkkePensLoenKroner,
        feriepengeAfSygeloenOre: feriepengeOre,
        alleredeBetaltOre: alreadyPaidSegmentOre,
      };
    });

    const reguleringFra = reguleringOpslag !== undefined && sfggBaseRate.sfggReferenceperiode !== null
      && sfggKildeUsesReferenceperiode(sfggSource.kind)
      ? resolveSfggReguleringFraDato(reguleringOpslag, sfggBaseRate.sfggReferenceperiode.til)
      : undefined;
    const sfggReguleringsdatoForReference = reguleringFra?.fraReguleringsdato === true ? reguleringFra.dato : null;

    const feriepengeModtagetOre = sumMoneyOre(
      segments.map((segment) => segment.feriepengeAfSygeloenOre)
    );
    const feriepengeModtagetFormula = feriepengeModtagetOre > 0 || segments.some((segment) => segment.loenPlusLoen2PlusIkkePensLoenKroner > 0)
      ? { totalOre: feriepengeModtagetOre }
      : null;

    return {
      ansaettelsesforholdId: employment.id,
      ansaettelsesforholdNavn: getEmploymentName(values, employment),
      sfggSourceLabel: sfggSource.label,
      sfggSourceKind: sfggSource.kind,
      sfggDayBasis,
      sfggIntroText,
      sfggReferenceperiodeAuthorityText,
      sfggDirectRateLabel,
      sfggFirstTafDayExcludedText,
      sfggAfterEmployerSickPayText,
      sfggLovbestemtFeriepengeNote,
      foerstEfterSygeloen,
      sygeloenFratrukket: afterEmployerSickPayExcludedAny,
      sfggAfkortninger,
      segments,
      perYear: [...employmentPerYear.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([year, amountOre]) => ({ year, amountOre })),
      feriepengekravTotalOre: sumMoneyOre(segments.map((segment) => segment.feriepengekravOre)),
      totalOre: sumMoneyOre(segments.map((segment) => segment.beregnetSfggoereOre)),
      alleredeBetaltOre: alreadyPaidOre,
      sfggVisningsperiode,
      sfggReferenceperiode: sfggBaseRate.sfggReferenceperiode,
      sfggReguleringsdatoForReference,
      sfggReferencesats: sfggBaseRate.sfggReferencesatsOre,
      sfggReferencesatsFormula: sfggBaseRate.sfggReferencesatsFormula,
      feriepengeModtagetFormula,
      capReachedDate,
      ...(foersteDagUdenSats !== undefined ? { foersteDagUdenSats } : {}),
    };
  };

  return {
    status: 'planned',
    krav: { ansaettelsesforholdId: employment.id, groups: groupedWithEligibleDays },
    complete,
  };
};
