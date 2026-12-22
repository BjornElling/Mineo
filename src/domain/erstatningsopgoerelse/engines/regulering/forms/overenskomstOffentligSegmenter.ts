import type { IsoRange } from '../../../helpers/indtaegtPerioder';
import { buildReguleringsbevis } from '../reguleringsbevis';
import type { DanishDateString, ISODateString } from '../../../../../types/branded';
import { isoToDanish } from '../../../../../types/branded';
import { getOffentligLoenForDato, getOffentligLoenForPeriode } from '../../../../../data/offentligLoenLookup';
import { resolveOffentligLoenEnhed } from '../../../../../data/offentligLoenTypes';
import { beregnPakkevaerdi } from '../../../../loen/loenpakkeregler';
import { parseDanishToIso, resolveOffentligLoenEkstraGrundloen } from '../../../helpers/eoSharedUtils';
import { resolveOffentligPakke, resolvePakkeskift, resolveSenestePakkeskift } from '../../../helpers/offentligRegulering';
import { buildSegmentsFromStartDates, ensurePositiveFiniteNumber } from '../reguleringFormPrimitives';
import type { LoenreguleringsSegment } from '../reguleringForm';
import type { KonsolideretOverenskomst, OverenskomstSegmentContext } from './overenskomstSegmentContext';

type OffentligLoenSelection = NonNullable<KonsolideretOverenskomst['offentlig']>;

/**
 * Offentlig overenskomst (KL/RLTN løntrin). Slår grundløn op i løntrins-tabellerne og bygger
 * relative deltaPct-segmenter mod basispakken på reguleringsdatoen. Pakkens ydelser kommer fra regelsættet på hver dato.
 */
export const buildOffentligOverenskomstSegmenter = (
  konsolideret: KonsolideretOverenskomst,
  offentlig: OffentligLoenSelection,
  ctx: OverenskomstSegmentContext,
  segmentRanges: readonly IsoRange[] = konsolideret.tafRanges
): ReadonlyArray<LoenreguleringsSegment> => {
  const { reguleringsdatoIso, reguleringsdatoDa, anciennitetForIndex } = ctx;
  const regler = konsolideret.offentligeRegler;
  if (regler === undefined) {
    throw new Error('Loenudvikling kan ikke beregnes: den offentlige overenskomst mangler sine lønregler');
  }

  // Pakkens enhed er løntrinssatsens enhed («Ansættelse»). Beløbet regnes om fra den enhed, brugeren har
  // angivet det i – aldrig fra TAF-enheden, som intet siger om beløbets enhed.
  const wageUnit = resolveOffentligLoenEnhed(offentlig.loenType);
  const offentligLoenEkstraGrundloen = resolveOffentligLoenEkstraGrundloen(
    konsolideret.offentligLoenEkstraGrundloen,
    konsolideret.offentligLoenEkstraGrundloenAngivesPer,
    wageUnit
  );
  const loenPaa = (datoDa: DanishDateString): Readonly<{ beloeb: number; satsdato: ISODateString | undefined }> | undefined => {
    const resultat = getOffentligLoenForDato(offentlig.overenskomstType, datoDa, offentlig.loentrin, offentlig.loengruppe);
    return resultat && {
      beloeb: offentlig.loenType === 'maanedsLoen' ? resultat.maanedsLoen : resultat.timeLoen,
      satsdato: parseDanishToIso(resultat.effectiveDate),
    };
  };
  // Den samlede pakkes dato følger også ydelser, der først ændrer sig efter grundlønnens satsdato.
  const seneste = (datoer: readonly (ISODateString | undefined)[]): ISODateString | undefined =>
    datoer.filter((dato): dato is ISODateString => dato !== undefined).sort().at(-1);

  const basis = loenPaa(reguleringsdatoDa);
  if (!basis) throw new Error('Loenudvikling kan ikke beregnes: basissats mangler');
  const baseLoen = ensurePositiveFiniteNumber(
    basis.beloeb + offentligLoenEkstraGrundloen, 'Loenudvikling kan ikke beregnes: ugyldig basisgrundloen');
  const basePackageComponents = resolveOffentligPakke(regler, reguleringsdatoIso, baseLoen);
  const basePackage = beregnPakkevaerdi(basePackageComponents);
  if (!Number.isFinite(basePackage) || basePackage <= 0) {
    throw new Error('Loenudvikling kan ikke beregnes: basispakke er ugyldig');
  }
  const referenceDate = seneste([basis.satsdato ?? reguleringsdatoIso, resolveSenestePakkeskift(regler, reguleringsdatoIso)]);

  const segments: LoenreguleringsSegment[] = [];
  for (const range of segmentRanges) {
    const fraDa = isoToDanish(range.fra);
    const tilDa = isoToDanish(range.til);
    if (!fraDa || !tilDa) {
      throw new Error('Loenudvikling kan ikke beregnes: ugyldigt segmentinterval');
    }

    const satser = getOffentligLoenForPeriode(
      offentlig.overenskomstType,
      fraDa,
      tilDa,
      offentlig.loentrin,
      offentlig.loengruppe
    );
    const starts = new Set<ISODateString>(resolvePakkeskift(regler, range.fra, range.til));
    for (const sats of satser) {
      const startIso = parseDanishToIso(sats.effectiveDate);
      if (startIso && startIso > range.fra && startIso <= range.til) starts.add(startIso);
    }
    if (anciennitetForIndex && anciennitetForIndex.activeFromIso > range.fra && anciennitetForIndex.activeFromIso <= range.til) {
      starts.add(anciennitetForIndex.activeFromIso);
    }

    for (const segment of buildSegmentsFromStartDates(range, starts)) {
      const segmentDa = isoToDanish(segment.fra);
      if (!segmentDa) {
        throw new Error('Loenudvikling kan ikke beregnes: ugyldig segmentdato');
      }
      const loen = loenPaa(segmentDa);
      if (!loen) throw new Error('Loenudvikling kan ikke beregnes: mangler sats for segment');
      const segmentLoen = ensurePositiveFiniteNumber(loen.beloeb, 'Loenudvikling kan ikke beregnes: ugyldig segmentgrundloen');
      const anciennitetAktiv = Boolean(anciennitetForIndex && segment.fra >= anciennitetForIndex.activeFromIso);
      const grundloenForSegmentBase = segmentLoen + offentligLoenEkstraGrundloen;
      const grundloenForSegment = anciennitetAktiv && anciennitetForIndex
        ? grundloenForSegmentBase + anciennitetForIndex.supplementValue
        : grundloenForSegmentBase;
      const segmentComponents = resolveOffentligPakke(regler, segment.fra, grundloenForSegment);
      const packageValue = beregnPakkevaerdi(segmentComponents);
      if (!Number.isFinite(packageValue) || packageValue <= 0) {
        throw new Error('Loenudvikling kan ikke beregnes: ugyldig pakkevaerdi for segment');
      }
      const regulering = buildReguleringsbevis(basePackage, packageValue, {
        kind: 'pakke', wageUnit, referenceDate,
        periodRateDate: seneste([
          loen.satsdato,
          resolveSenestePakkeskift(regler, segment.fra),
          anciennitetAktiv ? anciennitetForIndex?.activeFromIso : undefined,
        ]),
        referenceComponents: basePackageComponents, periodComponents: segmentComponents,
        referenceWageBaseValue: basis.beloeb,
        referenceWageSupplement: offentligLoenEkstraGrundloen,
        wageBaseValue: segmentLoen,
        wageSupplement: grundloenForSegment - segmentLoen,
      });
      segments.push({ ...segment, deltaPct: regulering.appliedDeltaPct, regulering });
    }
  }
  if (segments.length === 0) {
    throw new Error('Loenudvikling kan ikke beregnes: ingen overenskomstsegmenter');
  }
  return segments;
};
