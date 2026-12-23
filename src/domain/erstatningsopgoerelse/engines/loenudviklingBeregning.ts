import type { StamdataValues, TafTilstand } from '../../../schemas/formSchemas';
import type { TafCalculationValues } from './tafCalculationInput';
import type { ISODateString } from '../../../types/branded';
import { isISODateString } from '../../../types/branded';
import { amountValueToNumber } from '../../../utils/expressionAmount';
import { buildBeregningsperiodeRange, buildIncomeForBeregningsperiode, ansaettelsesforholdNavne, resolveAnsaettelsesforholdNavn, type IncomePeriodResult, type IsoRange } from '../helpers/indtaegtPerioder';
import { TAF_BEREGNES_SOM, type TafBeregningsenhed } from '../helpers/tafBeregningsenhed';
import { beregnArbejdsdageOgMaaneder } from './arbejdsdageMaaneder';
import { resolveBeregningsperiodeEmployerAtReguleringsdato } from './indkomstSkadestidspunktBeregning';
import { getAngivetLoenOpreguleresFraDato, resolveAngivetMaanedsloen, resolveLoenudviklingKilde, type LoenudviklingSource } from '../helpers/angivetLoenHelpers';
import { omregnesFeriesats, resolveLoenpakkeFordeling } from '../helpers/loenpakke';
import type { Loenpakke } from '../../loen/ferieydelse';
import { intersectIsoDateRanges, subtractIsoDateRanges } from './isoRangeAlgebra';
import { buildTafArbejdsdageSetFromRows } from './tafDaySets';
import { hasIndtastetLoenoplysninger } from '../../standardLoen/loenoplysningerInput';
import type { Calculable, IndkomstSkadestidspunktModel, LoenudviklingModel, LoenudviklingSegment } from '../shared/eoTypes';
import type { MoneyOre } from '../../money/money';
import { clampMoneyOreToZero, fromKroner, roundKroner, sumMoneyOre, toKroner, zeroMoneyOre } from '../../money/money';
import { asCalculable } from '../shared/eoTypes';
import { resolveAnvendtReguleringsdato as resolveAnvendtReguleringsdatoShared } from '../helpers/eoSharedUtils';
import type { ReguleringForloeb } from './reguleringForloeb';
import { assertUniform } from './regulering/reguleringFormPrimitives';
import { FORM_REGISTRY } from './regulering/reguleringFormRegistry';
import type { FormKonsoliderContext, KildeReguleringsInterval, ResolvedStrategi } from './regulering/reguleringForm';
import { buildReguleringOpslag, buildUreguleretOpslag, type ReguleringOpslag, type ReguleringOpslagSegment } from './regulering/reguleringOpslag';
import { klLoenMedFritvalgsbidrag, medFritvalgsbidrag } from './regulering/reguleringsbevis';
import { buildFritvalgsbidragsforloeb, type Fritvalgsbidragstrin } from './regulering/fritvalgsbidrag';
import { resolveSfggSource, sfggKildeUsesReferenceperiode } from './sfggKilde';

// =============================================================================
// INVARIANT-NOTE: Alle throw new Error() i denne fil er defensive invarianter.
// De kan kun nås hvis erstatningsopgoerelseValidator har fejlet i at afvise
// input, der burde have blokeret beregningen. Under normal udførelse er samtlige
// throw-stier dækket af validator-/preflight-checks i snapshot-orchestreringen.
// Uventede throws fanges af computeEoSnapshot og resulterer i fail_closed med
// failClosedReason: 'runtime_exception'. Se eo-snapshot-contract.md §3.4.
// =============================================================================

export const resolveLoenudviklingRows = (
  values: TafCalculationValues
): ReadonlyArray<LoenudviklingSource> => {
  return resolveLoenudviklingKilde(values);
};

export const segmentAmountOre = (baseLoenKronerRounded: number, quantity: number, deltaPct: number): MoneyOre => {
  const amountKroner = baseLoenKronerRounded * quantity * (1 + deltaPct / 100);
  return fromKroner(roundKroner(amountKroner));
};

export const buildTafArbejdsdageSet = (
  values: TafCalculationValues,
  tafRanges: readonly IsoRange[]
): ReadonlySet<ISODateString> => {
  return buildTafArbejdsdageSetFromRows(values.tafPerioder ?? [], values.ferieperioder ?? [], tafRanges);
};

// Scanner hele sættet pr. kald (O(sæt)). Kaldes i segment-løkker, men sættet er præbygget (ikke
// gen-materialiseret pr. segment, jf. docs/architecture/date-interval-performance-architecture.md), og
// segmenter stammer fra regulerings-brudpunkter (få pr. år) – en amortiseret binær-søgnings-tæller
// ville kræve threading gennem alle kaldsteder for marginal gevinst og er bevidst undladt.
export const countTafArbejdsdageInRange = (arbejdsdage: ReadonlySet<ISODateString>, fra: ISODateString, til: ISODateString): number => {
  let count = 0;
  for (const iso of arbejdsdage) {
    if (iso >= fra && iso <= til) {
      count += 1;
    }
  }
  return count;
};

type AnvendtReguleringsdatoInput = Readonly<{ saerligFraDatoRegulering?: string }>;

// Reguleringsformen "er" defineret ét sted pr. form (FORM_REGISTRY / engines/regulering/), der
// samler konsolidering + segment-byggeri + dæknings-interval. Orkestratoren her udregner de
// fælles, form-agnostiske værdier én gang og dispatcher til formens `konsolider`; de per-form
// grene (uniformitet, konsolideret-konstruktion, segment-byggeri) bor i form-modulet (jf. R1).
// Den resolvede strategi og kildens dækning (til reguleringsopslaget uden for TAF-perioden).
type ResolvedReguleringsgrundlag = Readonly<{
  strategiData: ResolvedStrategi;
  kildeDaekning: KildeReguleringsInterval | undefined;
}>;

const resolveReguleringsStrategi = (
  values: TafCalculationValues,
  stamdataValues: StamdataValues,
  options: Readonly<{ tafRanges: readonly IsoRange[]; loenpakke: Loenpakke }>
): ResolvedReguleringsgrundlag => {
  const ansaettelser = resolveLoenudviklingRows(values);
  const alleIngen = ansaettelser.length > 0 && ansaettelser.every((af) => af.loenudviklingBeregningsgrundlag === 'Ingen');
  if (alleIngen) return { strategiData: { strategi: 'ingen', label: 'Ingen', konsolideret: null }, kildeDaekning: undefined };

  const active = ansaettelser.filter((af) => af.loenudviklingBeregningsgrundlag && af.loenudviklingBeregningsgrundlag !== 'Ingen');
  if (active.length === 0) {
    throw new Error('Loenudviklingsstrategi er ikke valgt');
  }
  const angivetLoen =
    values.beregnesUdFra === 'Angivet månedsløn' || values.beregnesUdFra === 'Angivet dagsløn';

  assertUniform(active, (af) => af.loenudviklingBeregningsgrundlag ?? '', 'beregningsgrundlag');
  const basis = active[0].loenudviklingBeregningsgrundlag;
  if (!basis) {
    throw new Error('Loenudviklingsstrategi er ikke valgt');
  }

  const kraeverFeriePctVedBeregningsperiode =
    values.beregnesUdFra === 'Beregningsperiode'
    && active.some((af) => af.tillaegAngivesSom !== 'beloeb' && hasIndtastetLoenoplysninger(af.indtaegtsoplysningerTableData ?? []));

  const activeMedLoenoplysninger = active.filter((af) => hasIndtastetLoenoplysninger(af.indtaegtsoplysningerTableData ?? []));
  const activeMedSynligeSatserOgLoenoplysninger = activeMedLoenoplysninger.filter((af) => af.tillaegAngivesSom !== 'beloeb');

  const skadedato = isISODateString(stamdataValues.skadedato) ? stamdataValues.skadedato : undefined;
  const anvendtReguleringsdato = resolveAnvendtReguleringsdato(
    values,
    { saerligFraDatoRegulering: active[0].saerligFraDatoRegulering },
    skadedato
  );

  const ctx: FormKonsoliderContext = {
    active,
    angivetLoen,
    beregnesUdFra: values.beregnesUdFra,
    loenpakke: options.loenpakke,
    anvendtReguleringsdato,
    tafRanges: options.tafRanges,
    kraeverFeriePctVedBeregningsperiode,
    activeMedSynligeSatserOgLoenoplysninger,
  };
  const form = FORM_REGISTRY[basis];
  return { strategiData: form.konsolider(ctx), kildeDaekning: form.coverageInterval(active[0]) };
};

/** Reguleringsgrundlaget og den uafrundede enhedsløn for én lønpakke. */
type Loenpakkegrundlag = Readonly<{
  grundlag: ResolvedReguleringsgrundlag;
  baseLoen: number;
  /** Se `fritvalgsbidrag.ts`. Tomt, når reguleringen selv rummer bidraget, eller ansættelsen ikke har det. */
  fritvalgsbidrag?: readonly Fritvalgsbidragstrin[];
}>;
type Loenpakkeberegning = Readonly<{
  baseLoenRounded: number;
  opslag: ReguleringOpslag;
  /** Opslagets segmenter med fritvalgsbidraget. Sygeferiegodtgørelsen læser opslaget uden, for bidraget giver ikke feriegodtgørelse. */
  segmenter: readonly ReguleringOpslagSegment[];
}>;

/**
 * Opslagets segmenter i de givne perioder. Et KL-trin vises kun på det stykke, hvor trinnet indtræder; et stykke, der
 * begynder ved et skift i tilstand, har ingen egen lønstigning.
 */
const beskaerOpslagSegmenter = (
  segmenter: readonly ReguleringOpslagSegment[],
  ranges: readonly IsoRange[]
): readonly ReguleringOpslagSegment[] => segmenter.flatMap((segment) =>
  intersectIsoDateRanges([segment], ranges).map(({ fra, til }) => ({
    fra,
    til,
    vaerdi: fra === segment.fra
      ? segment.vaerdi
      : { ...segment.vaerdi, regulering: { ...segment.vaerdi.regulering, periodePct: undefined } },
  })));

/** Lægger fritvalgsbidraget oven i formens regulering fra den dag, det gælder. */
const laegFritvalgsbidragTil = (
  segmenter: readonly ReguleringOpslagSegment[],
  forloeb: readonly Fritvalgsbidragstrin[],
): readonly ReguleringOpslagSegment[] => forloeb.length === 0 ? segmenter : forloeb.flatMap((trin) =>
  beskaerOpslagSegmenter(segmenter, [trin]).map((segment): ReguleringOpslagSegment => {
    if (trin.pct === 0) return segment;
    const { vaerdi } = segment;
    return {
      ...segment,
      vaerdi: {
        ...vaerdi,
        regulering: medFritvalgsbidrag(vaerdi.regulering, trin.pct),
        ...(vaerdi.klKaedeloen === undefined ? {} : {
          klKaedeloen: {
            ...vaerdi.klKaedeloen,
            reguleretLoenOre: klLoenMedFritvalgsbidrag(toKroner(vaerdi.klKaedeloen.reguleretLoenOre), trin.pct),
          },
        }),
      },
    };
  })).sort((a, b) => a.fra.localeCompare(b.fra));

type LoenudviklingOptions = Readonly<{
  tafRanges: readonly IsoRange[];
  incomeForBeregningsperiode?: IncomePeriodResult | null;
}>;

/**
 * Lønudviklingens samlede resultat: TAF-modellen og reguleringsopslaget pr. dato, som TAF-segmenterne
 * er bygget af, og som sygeferiegodtgørelsen slår op i.
 */
export type LoenudviklingBeregning = Readonly<{
  model: LoenudviklingModel;
  reguleringOpslag: Readonly<{
    /**
     * Ét opslag pr. ansættelsesforhold ved «Beregningsperiode». SFGG kan kræve et opslag,
     * selv om jobbet kun har løn i SFGG-referenceperioden og ikke i beregningsperioden.
     */
    perAnsaettelse: ReadonlyMap<string, ReguleringOpslag>;
    /**
     * Et fælles opslag, når lønudviklingen ikke er opdelt pr. ansættelsesforhold: angivet løn, eller
     * «Beregningsperiode» uden lønindkomst i perioden.
     */
    faelles: ReguleringOpslag | null;
  }>;
}>;

export const buildLoenudviklingBeregning = (
  values: TafCalculationValues,
  stamdataValues: StamdataValues,
  tafBeregningsenhed: TafBeregningsenhed,
  indkomstSkadestidspunkt: IndkomstSkadestidspunktModel | null,
  options: LoenudviklingOptions
): LoenudviklingBeregning => {
  const tafRanges = options.tafRanges;
  const loenpakker = resolveLoenpakkeFordeling(values);
  const delviseRanges = intersectIsoDateRanges(tafRanges, loenpakker.ferietillaegPerioder);
  const tafArbejdageSet = tafBeregningsenhed === TAF_BEREGNES_SOM.ARBEJDSDAGE
    ? buildTafArbejdsdageSet(values, tafRanges)
    : null;

  // Reguleringsopslaget evaluerer formen ét sted: satser, reference, periode og (for KL-lønaftaler)
  // kædelønnen. Det rummer ALLE reguleringstrin i TAF-perioden – også trin uden TAF-arbejdsdage, som
  // sygeferiegodtgørelsen skal kunne slå op i. TAF-beløbet nedenfor frasorterer først
  // bagefter de trin, der har mængde 0. Reguleringsbeviset følger det anvendte delta til alle visninger;
  // forløbet bærer kun de selvstændige kildeserier.
  const buildPakke = ({ grundlag, baseLoen, fritvalgsbidrag = [] }: Loenpakkegrundlag): Loenpakkeberegning => {
    if (!Number.isFinite(baseLoen) || baseLoen <= 0 || tafRanges.length === 0) {
      throw new Error('Loenudvikling kan ikke beregnes: mangler beregningsgrundlag');
    }
    const baseLoenRounded = roundKroner(baseLoen);
    const opslag = buildReguleringOpslag({
      strategi: grundlag.strategiData,
      baseLoenRounded,
      tafRanges,
      kildeDaekning: grundlag.kildeDaekning,
    });
    return { baseLoenRounded, opslag, segmenter: laegFritvalgsbidragTil(opslag.segmenter, fritvalgsbidrag) };
  };

  const buildLoensegment = (
    segment: ReguleringOpslagSegment,
    baseLoenRounded: number,
    tilstand: TafTilstand | undefined
  ): LoenudviklingSegment | null => {
    const { regulering, klKaedeloen } = segment.vaerdi;
    const deltaPct = regulering.appliedDeltaPct;
    const baseLoenOre = fromKroner(baseLoenRounded);
    // KL-lønaftalernes beløb regnes af den regulerede løn i hele øre. Procenten kan give en øre til forskel ved en halv øre.
    const amountOreFor = (antal: number) => klKaedeloen === undefined
      ? segmentAmountOre(baseLoenRounded, antal, deltaPct)
      : segmentAmountOre(toKroner(klKaedeloen.reguleretLoenOre), antal, 0);
    const faelles = {
      fra: segment.fra,
      til: segment.til,
      deltaPct,
      regulering,
      // KL-lønaftaler: den opregulerede, afrundede enhedsløn for perioden – bæres med på segmentet,
      // så indkomst-linjerne kan vise "antal á reguleret løn = beløb" uden faktor-tekst.
      ...(klKaedeloen !== undefined ? { reguleretLoenOre: klKaedeloen.reguleretLoenOre } : {}),
      ...(tilstand !== undefined ? { tilstand } : {}),
    };
    if (tafBeregningsenhed === TAF_BEREGNES_SOM.MAANEDER) {
      const maanederRaw = beregnArbejdsdageOgMaaneder(
        segment.fra,
        segment.til,
        new Set<ISODateString>(),
        new Set<ISODateString>()
      ).maaneder;
      if (!Number.isFinite(maanederRaw) || maanederRaw <= 0) {
        throw new Error('Loenudvikling kan ikke beregnes: ugyldigt maanedssegment');
      }
      return {
        kind: 'maaneder',
        ...faelles,
        maaneder: maanederRaw,
        maanedsloenOre: baseLoenOre,
        amountOre: amountOreFor(maanederRaw),
      };
    }
    if (!tafArbejdageSet) {
      throw new Error('Loenudvikling kan ikke beregnes: arbejdsdagegrundlag mangler');
    }
    const arbejdsdage = countTafArbejdsdageInRange(tafArbejdageSet, segment.fra, segment.til);
    if (!Number.isFinite(arbejdsdage)) {
      throw new Error('Loenudvikling kan ikke beregnes: ugyldigt arbejdsdagesegment');
    }
    // Kun TAF-beløbet frasorterer trin uden arbejdsdage; reguleringsopslaget beholder dem.
    if (arbejdsdage <= 0) return null;
    return {
      kind: 'arbejdsdage',
      ...faelles,
      arbejdsdage,
      dagsloenOre: baseLoenOre,
      amountOre: amountOreFor(arbejdsdage),
    };
  };

  /**
   * Lønudviklingen for ét grundlag. Uden `delvis` gælder `standard` i hele TAF-perioden, og et skift i tilstand deler
   * ingen segmenter. Med `delvis` regnes de to tilstande hver med sin egen lønpakke i netop deres dage.
   */
  const buildFraPakker = (standard: Loenpakkegrundlag, delvis: Loenpakkegrundlag | undefined): Readonly<{
    loenudviklingLabel: string;
    beregnedeSegmenter: readonly LoenudviklingSegment[];
    loenudviklingTotal: Calculable<MoneyOre>;
    forloeb?: ReguleringForloeb;
    reguleringOpslag: ReguleringOpslag;
  }> => {
    const standardPakke = buildPakke(standard);
    const byg = (
      pakke: Loenpakkeberegning,
      segmenter: readonly ReguleringOpslagSegment[],
      tilstand?: TafTilstand
    ): readonly LoenudviklingSegment[] => segmenter.flatMap((segment) => {
      const loensegment = buildLoensegment(segment, pakke.baseLoenRounded, tilstand);
      return loensegment === null ? [] : [loensegment];
    });
    const delvisPakke = delvis === undefined || delviseRanges.length === 0 ? undefined : buildPakke(delvis);
    const beregnedeSegmenter = delvisPakke === undefined
      ? byg(standardPakke, standardPakke.segmenter)
      : [
        ...byg(
          standardPakke,
          beskaerOpslagSegmenter(standardPakke.segmenter, subtractIsoDateRanges(tafRanges, delviseRanges)),
          'uarbejdsdygtig'
        ),
        ...byg(delvisPakke, beskaerOpslagSegmenter(delvisPakke.segmenter, delviseRanges), 'delvist-uarbejdsdygtig'),
      ].sort((a, b) => a.fra.localeCompare(b.fra));

    return {
      loenudviklingLabel: standard.grundlag.strategiData.label,
      loenudviklingTotal: asCalculable(beregnedeSegmenter.length === 0
        ? zeroMoneyOre()
        : clampMoneyOreToZero(sumMoneyOre(beregnedeSegmenter.map((segment) => segment.amountOre)))),
      beregnedeSegmenter,
      forloeb: standardPakke.opslag.forloeb,
      reguleringOpslag: standardPakke.opslag,
    };
  };

  const buildPerAnsaettelseModel = (): LoenudviklingBeregning => {
    const beregningsperiodeRange = buildBeregningsperiodeRange(values);
    if (!beregningsperiodeRange) {
      throw new Error('Loenudvikling kan ikke beregnes: mangler beregningsgrundlag');
    }
    const ansaettelser = values.loenindkomstAnsaettelsesforhold ?? [];
    const resolveGrundlag = (
      ansaettelsesforhold: TafCalculationValues['loenindkomstAnsaettelsesforhold'][number],
      loenpakke: Loenpakke
    ): ResolvedReguleringsgrundlag => resolveReguleringsStrategi({
      ...values,
      loenindkomstAnsaettelsesforhold: [ansaettelsesforhold],
    }, stamdataValues, { tafRanges, loenpakke });
    const income =
      options.incomeForBeregningsperiode
      ?? buildIncomeForBeregningsperiode(values, beregningsperiodeRange, { skadedato: stamdataValues.skadedato });
    const opslagPerAnsaettelse = new Map<string, ReguleringOpslag>();
    const medLoenIGrundlaget = new Set(income.employers.map((employer) => employer.index));
    ansaettelser.forEach((employment, index) => {
      if (medLoenIGrundlaget.has(index)) return;
      const grundlag = resolveGrundlag(employment, 'feriegodtgoerelse');
      const sfggRow = values.sfggAnsaettelsesforhold.find((row) => row.ansaettelsesforholdId === employment.id);
      if (sfggKildeUsesReferenceperiode(resolveSfggSource(sfggRow, employment).kind)) {
        // Indeks- og pakkeformer afhænger kun af kildens forhold, ikke af lønbeløbet.
        // SFGG følger derfor jobbets valgte form, også uden løn i TAF-beregningsperioden.
        opslagPerAnsaettelse.set(employment.id, buildReguleringOpslag({
          // KL har ingen TAF-løn her. SFGG regulerer sin egen referencesats i en selvstændig KL-kæde.
          strategi: grundlag.strategiData, baseLoenRounded: 0, tafRanges, kildeDaekning: grundlag.kildeDaekning,
        }));
      } else {
        opslagPerAnsaettelse.set(employment.id, buildUreguleretOpslag(tafRanges,
          grundlag.strategiData.strategi === 'ingen' ? 'ikke-valgt' : 'intet-loengrundlag'));
      }
    });
    if (income.employers.length === 0) {
      const alleIngen = ansaettelser.every((employment) =>
        resolveGrundlag(employment, loenpakker.standard).strategiData.strategi === 'ingen');
      if (alleIngen || income.benefits.length > 0) {
        // Uden lønindkomst i beregningsperioden er der ingen TAF-løn at regulere.
        // SFGG beholder sine selvstændige opslag pr. job ovenfor.
        const reguleringOpslag = buildUreguleretOpslag(tafRanges, alleIngen ? 'ikke-valgt' : 'intet-loengrundlag');
        // Arbejdsdage-grundlaget afhænger kun af (values, tafRanges) og er dermed loop-invariant.
        // Byg det ÉN gang frem for pr. range – ellers gen-materialiseres hele arbejdsdage-sættet
        // (som selv itererer alle ranges) for hver eneste range = O(ranges² × dage).
        const ingenArbejdsdageSet =
          tafBeregningsenhed === TAF_BEREGNES_SOM.MAANEDER
            ? null
            : buildTafArbejdsdageSet(values, tafRanges);
        const beregnedeSegmenter = reguleringOpslag.segmenter.map<LoenudviklingSegment>((segment) => (
          tafBeregningsenhed === TAF_BEREGNES_SOM.MAANEDER || ingenArbejdsdageSet === null
            ? {
              kind: 'maaneder',
              fra: segment.fra,
              til: segment.til,
              maaneder: beregnArbejdsdageOgMaaneder(
                segment.fra,
                segment.til,
                new Set<ISODateString>(),
                new Set<ISODateString>()
              ).maaneder,
              maanedsloenOre: zeroMoneyOre(),
              deltaPct: segment.vaerdi.regulering.appliedDeltaPct,
              regulering: segment.vaerdi.regulering,
              amountOre: zeroMoneyOre(),
            }
            : {
              kind: 'arbejdsdage',
              fra: segment.fra,
              til: segment.til,
              arbejdsdage: countTafArbejdsdageInRange(
                ingenArbejdsdageSet,
                segment.fra,
                segment.til
              ),
              dagsloenOre: zeroMoneyOre(),
              deltaPct: segment.vaerdi.regulering.appliedDeltaPct,
              regulering: segment.vaerdi.regulering,
              amountOre: zeroMoneyOre(),
            }
        ));
        return {
          model: {
            loenudviklingLabel: 'Ingen',
            loenudviklingTotal: asCalculable(zeroMoneyOre()),
            beregningsenhed: tafBeregningsenhed,
            beregnedeSegmenter,
            perAnsaettelse: [],
          },
          reguleringOpslag: { perAnsaettelse: opslagPerAnsaettelse, faelles: reguleringOpslag },
        };
      }
      throw new Error('Loenudvikling kan ikke beregnes: mangler beregningsgrundlag');
    }

    const divisor = tafBeregningsenhed === TAF_BEREGNES_SOM.MAANEDER
      ? indkomstSkadestidspunkt?.maaneder
      : indkomstSkadestidspunkt?.arbejdsdage;
    if (!Number.isFinite(divisor) || !divisor || divisor <= 0) {
      throw new Error('Loenudvikling kan ikke beregnes: mangler beregningsgrundlag');
    }

    const perAnsaettelse: Array<LoenudviklingModel['perAnsaettelse'][number]> = [];

    for (const employer of income.employers) {
      const ansaettelsesforhold = ansaettelser[employer.index];
      if (!ansaettelsesforhold) continue;
      const resolvePakke = (loenpakke: Loenpakke): Loenpakkegrundlag => {
        const grundlag = resolveGrundlag(ansaettelsesforhold, loenpakke);
        // Grundlønnen bruger samme reguleringsdato-satser som visningen af «Indtægt før skadedatoen».
        const loenIPerioden = (fritvalgsbidragPaa?: ISODateString): number => resolveBeregningsperiodeEmployerAtReguleringsdato(
          values,
          ansaettelsesforhold,
          employer,
          isISODateString(stamdataValues.skadedato) ? stamdataValues.skadedato : null,
          loenpakke,
          fritvalgsbidragPaa
        ).breakdown.samlet;
        return {
          grundlag,
          baseLoen: loenIPerioden() / divisor,
          fritvalgsbidrag: buildFritvalgsbidragsforloeb({
            ansaettelsesforhold, strategi: grundlag.strategiData.strategi, tafRanges, loenMedBidragPaa: loenIPerioden,
          }),
        };
      };
      const harToPakker = omregnesFeriesats(ansaettelsesforhold, values.beregnesUdFra);
      const modelForAf = buildFraPakker(
        resolvePakke(loenpakker.standard),
        harToPakker && loenpakker.ferietillaegPerioder.length > 0 ? resolvePakke('ferietillaeg') : undefined
      );
      const ansaettelsesforholdNavn = resolveAnsaettelsesforholdNavn(
        ansaettelsesforhold.navnPaaArbejdssted,
        employer.index,
        ansaettelsesforholdNavne(values.loenindkomstAnsaettelsesforhold)
      );

      perAnsaettelse.push({
        ansaettelsesforholdId: ansaettelsesforhold.id,
        ansaettelsesforholdNavn,
        loenudviklingLabel: modelForAf.loenudviklingLabel,
        loenudviklingTotal: modelForAf.loenudviklingTotal,
        beregnedeSegmenter: modelForAf.beregnedeSegmenter,
        forloeb: modelForAf.forloeb,
      });
      // Sygeferiegodtgørelsen reguleres altid med lønpakken med feriegodtgørelse, uanset tilstand. Pakken dannes kun, når
      // sygeferiegodtgørelsen læser den: For offentligt ansatte findes den ikke fra 2028.
      const sfggRow = values.sfggAnsaettelsesforhold.find((row) => row.ansaettelsesforholdId === ansaettelsesforhold.id);
      const sfggLaeserOpslaget = sfggKildeUsesReferenceperiode(resolveSfggSource(sfggRow, ansaettelsesforhold).kind);
      opslagPerAnsaettelse.set(ansaettelsesforhold.id, harToPakker && loenpakker.standard === 'ferietillaeg' && sfggLaeserOpslaget
        ? buildPakke(resolvePakke('feriegodtgoerelse')).opslag
        : modelForAf.reguleringOpslag);
    }

    if (perAnsaettelse.length === 0) {
      throw new Error('Loenudvikling kan ikke beregnes: mangler beregningsgrundlag');
    }

    const beregnedeSegmenter = perAnsaettelse
      .flatMap((entry) => entry.beregnedeSegmenter)
      .slice()
      .sort((a, b) => (a.fra < b.fra ? -1 : a.fra > b.fra ? 1 : 0));
    const totalOre = clampMoneyOreToZero(sumMoneyOre(perAnsaettelse.map((entry) => {
      if (entry.loenudviklingTotal.status !== 'ok') {
        throw new Error('Loenudvikling kan ikke beregnes for den valgte opsætning.');
      }
      return entry.loenudviklingTotal.value;
    })));
    const labels = Array.from(new Set(perAnsaettelse.map((entry) => entry.loenudviklingLabel)));
    const loenudviklingLabel = labels.length === 1 ? labels[0] : 'Flere reguleringstyper';

    return {
      model: {
        loenudviklingLabel,
        loenudviklingTotal: asCalculable(totalOre),
        beregningsenhed: tafBeregningsenhed,
        beregnedeSegmenter,
        perAnsaettelse,
      },
      reguleringOpslag: { perAnsaettelse: opslagPerAnsaettelse, faelles: null },
    };
  };

  if (values.beregnesUdFra === 'Beregningsperiode') {
    return buildPerAnsaettelseModel();
  }

  // Satserne i den angivne løns regulering er brugerens egne og omregnes ikke; begge månedslønninger reguleres med
  // samme procent. Pakkerne adskiller sig derfor kun i grundlønnen.
  const grundlag = resolveReguleringsStrategi(values, stamdataValues, { tafRanges, loenpakke: loenpakker.standard });
  const resolveAngivetPakke = (loenpakke: Loenpakke): Loenpakkegrundlag => {
    const baseLoen = tafBeregningsenhed === TAF_BEREGNES_SOM.MAANEDER
      ? resolveAngivetMaanedsloen(values, loenpakke)
      : amountValueToNumber(values.dagsloenenUdgoer);
    if (baseLoen === undefined) {
      throw new Error('Loenudvikling kan ikke beregnes: mangler beregningsgrundlag');
    }
    return { grundlag, baseLoen };
  };
  const almindelig = resolveAngivetPakke('feriegodtgoerelse');
  const delvis = resolveAngivetPakke('ferietillaeg');
  const harToMaanedsloenninger = tafBeregningsenhed === TAF_BEREGNES_SOM.MAANEDER && almindelig.baseLoen !== delvis.baseLoen;
  const model = buildFraPakker(
    loenpakker.standard === 'ferietillaeg' ? delvis : almindelig,
    harToMaanedsloenninger ? delvis : undefined
  );
  return {
    model: {
      loenudviklingLabel: model.loenudviklingLabel,
      loenudviklingTotal: model.loenudviklingTotal,
      beregningsenhed: tafBeregningsenhed,
      beregnedeSegmenter: model.beregnedeSegmenter,
      forloeb: model.forloeb,
      perAnsaettelse: [],
    },
    // Angivet løn har ét fælles lønudviklingsgrundlag for alle ansættelsesforhold.
    reguleringOpslag: {
      perAnsaettelse: new Map(),
      faelles: harToMaanedsloenninger && loenpakker.standard === 'ferietillaeg'
        ? buildPakke(almindelig).opslag
        : model.reguleringOpslag,
    },
  };
};

/** TAF-modellen alene, når reguleringsopslaget ikke skal bruges. */
export const buildLoenudviklingModel = (
  values: TafCalculationValues,
  stamdataValues: StamdataValues,
  tafBeregningsenhed: TafBeregningsenhed,
  indkomstSkadestidspunkt: IndkomstSkadestidspunktModel | null,
  options: LoenudviklingOptions
): LoenudviklingModel => buildLoenudviklingBeregning(
  values,
  stamdataValues,
  tafBeregningsenhed,
  indkomstSkadestidspunkt,
  options
).model;

const resolveAnvendtReguleringsdato = (
  eoValues: TafCalculationValues,
  af: AnvendtReguleringsdatoInput | undefined,
  skadedato: ISODateString | undefined
): ISODateString | undefined => resolveAnvendtReguleringsdatoShared({
  beregnesUdFra: eoValues.beregnesUdFra,
  angivetLoenMetodeOpreguleresFraDato: getAngivetLoenOpreguleresFraDato(eoValues),
  saerligFraDatoRegulering: isISODateString(af?.saerligFraDatoRegulering) ? af.saerligFraDatoRegulering : undefined,
  beregningsperiodeTil: eoValues.tafBeregningsperiodeTil,
  skadedato,
});
