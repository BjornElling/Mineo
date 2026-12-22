import { resolveFordelingensFerieperioder } from './indkomstFerieperioder';
import type { ErstatningsopgoerelseValues, StandardLoenTableRow } from '../../../schemas/formSchemas';
import type { ISODateString } from '../../../types/branded';
import { dateToISO } from '../../../types/branded';
import {
  calculateStandardLoenProjectedAmounts,
  calculateStandardLoenRowDerived,
  roundStandardLoenAmountToTwoDecimals,
  type StandardLoenRowDerived,
} from '../../aarsloen/standardLoenRowCalculations';
import { buildLoenArbejdsdageSet, resolveIncomeAllocationDays } from '../engines/periodiseringsMotor';
import { parseAarsloenRowInterval } from '../../aarsloen/aarsloenRowInterval';
import { erOffentligtLoenreguleret } from '../../loen/offentligeYdelserForSag';
import { buildLoenindkomstRateSegments } from './loenindkomstSatser';
import { resolveAnvendtFeriesats, resolveLoenpakkeFordeling } from './loenpakke';
import { kraeverLoenraekkenSatser } from './loenindkomstSatsTabel';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM } from './tafBeregningsenhed';
import { iterateDatesInclusive } from '../../../utils/isoDateHelpers';
import { round6 } from '../../../utils/roundingShortcuts';

type LoenindkomstAnsaettelsesforhold = ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];
type LoenindkomstDerivedContext = Pick<
  ErstatningsopgoerelseValues,
  'beregnesUdFra' | 'tafBeregningsperiodeFra' | 'tafBeregningsperiodeTil' | 'loenindkomstAnsaettelsesforhold' | 'ferieperioder' | 'fravaerPerioder' | 'tafPerioder'
  | 'vedroererPeriodeFra' | 'vedroererPeriodeTil'
>;

const buildKalenderdage = (row: StandardLoenTableRow, ansaettelsesforhold: LoenindkomstAnsaettelsesforhold): readonly ISODateString[] => {
  const interval = parseAarsloenRowInterval(row, ansaettelsesforhold.loenperiode);
  if (!interval) return [];

  const dates: ISODateString[] = [];
  iterateDatesInclusive(interval.start, interval.end, (date) => {
    const iso = dateToISO(date);
    if (iso) dates.push(iso);
  });
  return dates;
};

const buildAllocationDates = (
  row: StandardLoenTableRow,
  ansaettelsesforhold: LoenindkomstAnsaettelsesforhold,
  context: LoenindkomstDerivedContext
): readonly ISODateString[] => {
  const interval = parseAarsloenRowInterval(row, ansaettelsesforhold.loenperiode);
  if (!interval) return [];

  const fra = dateToISO(interval.start);
  const til = dateToISO(interval.end);
  if (!fra || !til) return [];

  const tafBeregningsenhed = computeTafBeregningsenhed({
    beregnesUdFra: context.beregnesUdFra,
    tafBeregningsperiodeFra: context.tafBeregningsperiodeFra,
    tafBeregningsperiodeTil: context.tafBeregningsperiodeTil,
    loenindkomstAnsaettelsesforhold: context.loenindkomstAnsaettelsesforhold ?? [],
  });

  if (tafBeregningsenhed === TAF_BEREGNES_SOM.ARBEJDSDAGE) {
    // Samme fald-tilbage som beregningen (`indtaegtPerioder.ts`), CSV-filen og sygeferiegodtgørelsen
    // (periodisering-contract.md §3A): en række uden arbejdsdage – en weekend, en periode helt i ferie – fordeles
    // på fald-tilbage-dage. Uden den viser tabellen og bilaget rækken som 0,00 kr., mens grundlaget regner
    // dens løn med.
    const { days } = resolveIncomeAllocationDays(
      { fra, til },
      buildLoenArbejdsdageSet({ fra, til }, resolveFordelingensFerieperioder(context, ansaettelsesforhold))
    );
    return Array.from(days).sort();
  }

  return buildKalenderdage(row, ansaettelsesforhold);
};

const UKENDT_ROW_DERIVED: StandardLoenRowDerived = Object.freeze({
  loenPlusLoen2: 0,
  loenPlusLoen2PlusIkkePensLoen: 0,
  fpFvShSo: 0,
  pension: 0,
  samlet: 0,
});

export const calculateLoenindkomstRowDerived = (args: Readonly<{
  row: StandardLoenTableRow;
  ansaettelsesforhold: LoenindkomstAnsaettelsesforhold;
  context: LoenindkomstDerivedContext;
  skadedato?: ISODateString;
}>): StandardLoenRowDerived => {
  const { row, ansaettelsesforhold, context, skadedato } = args;
  const mode = ansaettelsesforhold.tillaegAngivesSom;
  // Rækken viser den ferieydelse, beregningen bruger: ligger den hen over et skift i tilstand, deles den ved datoen.
  const loenpakker = resolveLoenpakkeFordeling(context);
  const satser = {
    feriePct: resolveAnvendtFeriesats(ansaettelsesforhold, context.beregnesUdFra, loenpakker.standard),
    fritvalgPct: ansaettelsesforhold.fritvalgPct,
    shSoPct: ansaettelsesforhold.shSoPct,
    storeBededagPct: ansaettelsesforhold.storeBededagPct,
    pensionPct: ansaettelsesforhold.pensionPct,
  };
  const interval = parseAarsloenRowInterval(row, ansaettelsesforhold.loenperiode);
  const fra = interval ? dateToISO(interval.start) : undefined;
  const til = interval ? dateToISO(interval.end) : undefined;
  const rateSegments = fra && til && mode !== 'beloeb' && kraeverLoenraekkenSatser(row)
    ? buildLoenindkomstRateSegments({
      ansaettelsesforhold,
      beregnesUdFra: context.beregnesUdFra,
      loenpakker,
      skadedato,
      fra,
      til,
    })
    : [];

  // Dage uden satser: tabellen viser «—» for ansættelsesforholdet (`satserUkendte`), og kontrollen melder
  // de manglende satser. Et tal regnet med 0 % eller med en sats fra et andet tidspunkt ville være misvisende.
  if (rateSegments === null) return UKENDT_ROW_DERIVED;

  if (!interval || rateSegments.length === 0) {
    // De offentlige satser følger datoen, så en række uden en hel periode har endnu ingen.
    if (mode !== 'beloeb' && erOffentligtLoenreguleret(ansaettelsesforhold)) return UKENDT_ROW_DERIVED;
    return calculateStandardLoenRowDerived(row, satser, { mode });
  }

  const allocationDates = buildAllocationDates(row, ansaettelsesforhold, context);
  if (allocationDates.length === 0) {
    return {
      loenPlusLoen2: 0,
      loenPlusLoen2PlusIkkePensLoen: 0,
      fpFvShSo: 0,
      pension: 0,
      samlet: 0,
    };
  }

  const projected = calculateStandardLoenProjectedAmounts(row, satser, {
    loenperiode: ansaettelsesforhold.loenperiode,
    allocationDates,
    rateSegments,
    mode,
  });

  // Kun de offentlige regler renser støjen fra dagsummen. De private rækkers viste beløb skal være uændrede i gemte sager.
  const erOffentlig = erOffentligtLoenreguleret(ansaettelsesforhold);
  const afrund = (kroner: number): number => roundStandardLoenAmountToTwoDecimals(erOffentlig ? round6(kroner) : kroner);
  return {
    loenPlusLoen2: afrund(projected.loenPlusLoen2),
    loenPlusLoen2PlusIkkePensLoen: afrund(projected.loenPlusLoen2PlusIkkePensLoen),
    fpFvShSo: afrund(projected.fpFvShSo),
    pension: afrund(projected.pension),
    samlet: afrund(projected.samlet),
  };
};
