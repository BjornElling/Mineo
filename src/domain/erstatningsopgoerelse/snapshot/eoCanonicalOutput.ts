import { z } from 'zod';
import { isoDateString } from '../../../schemas/formSchemas/baseSchemas';
import { tafTilstandEnum } from '../../../schemas/formSchemas/enumSchemas';
import {
  clampMoneyOreToZero,
  fromKroner,
  moneyOreSchema,
  roundKroner,
  scaleMoneyOre,
  subtractMoneyOre,
  sumMoneyOre,
  toKroner,
  zeroMoneyOre,
} from '../../money/money';
import type { SvieSmerteEngineOutput } from '../engines/svieSmerteEngine';
import type { TafNettoBeregningResult } from '../engines/tafNettoBeregning';
import type { TafRangeMedTilstand } from '../engines/tafRanges';
import type { Calculable, LoenudviklingSegment } from '../shared/eoTypes';
import type { MoneyOre } from '../../money/money';
import type { OevrigeKravCanonicalInput } from './eoPresentationModel';
import { isKlNulbasis, reguleringsbevisSchema } from '../engines/regulering/reguleringsbevis';
import { roundReguleringDeltaPct } from '../engines/reguleringFormulaUtils';
import { beregnPakkevaerdi } from '../../loen/loenpakkeregler';
import { segmentAmountOre } from '../engines/loenudviklingBeregning';
import { isWithinTolerance } from '../../../utils/numberComparison';
import { roundByMethod } from '../../../utils/rounding';

const isoDateSchema = isoDateString;

// reguleretLoenOre er valgfrit og sættes kun for KL-lønaftaler (trinvis kæde-opregulering).
// Se docs/domain/taf/kl-loenaftaler-regulering.md.
// tilstand sættes kun, når lønnen er forskellig ved fuld og delvis uarbejdsdygtighed (se `LoenudviklingSegment`).
const loenudviklingSegmentSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('maaneder'),
    fra: isoDateSchema,
    til: isoDateSchema,
    maaneder: z.number(),
    maanedsloenOre: moneyOreSchema,
    deltaPct: z.number(),
    amountOre: moneyOreSchema,
    reguleretLoenOre: moneyOreSchema.optional(),
    regulering: reguleringsbevisSchema,
    tilstand: tafTilstandEnum.optional(),
  }).strict(),
  z.object({
    kind: z.literal('arbejdsdage'),
    fra: isoDateSchema,
    til: isoDateSchema,
    arbejdsdage: z.number(),
    dagsloenOre: moneyOreSchema,
    deltaPct: z.number(),
    amountOre: moneyOreSchema,
    reguleretLoenOre: moneyOreSchema.optional(),
    regulering: reguleringsbevisSchema,
    tilstand: tafTilstandEnum.optional(),
  }).strict(),
]).superRefine((segment, ctx) => {
  const quantity = segment.kind === 'maaneder' ? segment.maaneder : segment.arbejdsdage;
  const unitLoenOre = segment.kind === 'maaneder' ? segment.maanedsloenOre : segment.dagsloenOre;
  const bevis = segment.regulering;
  if (bevis) {
    const rawFactor = isKlNulbasis(bevis) ? 1 : bevis.periodValue / bevis.referenceValue;
    const expectedDeltaPct = bevis.kind === 'klLoenaftaler'
      ? roundByMethod(bevis.rawDeltaPct, 8, 'halfAwayFromZero')
      : roundReguleringDeltaPct(bevis.rawDeltaPct);
    const componentsMatch = (!bevis.referenceComponents || isWithinTolerance(beregnPakkevaerdi(bevis.referenceComponents), bevis.referenceValue))
      && (!bevis.periodComponents || isWithinTolerance(beregnPakkevaerdi(bevis.periodComponents), bevis.periodValue));
    const wageDisplayMatches = (baseValue: number | undefined, supplement: number | undefined, components: typeof bevis.periodComponents): boolean =>
      baseValue === undefined || (components !== undefined
        && isWithinTolerance(baseValue + (supplement ?? 0), components.baseValue));
    const sourceWageMatches = wageDisplayMatches(bevis.wageBaseValue, bevis.wageSupplement, bevis.periodComponents)
      && wageDisplayMatches(bevis.referenceWageBaseValue, bevis.referenceWageSupplement, bevis.referenceComponents);
    const klLoenMatch = bevis.kind !== 'klLoenaftaler' || (
      segment.reguleretLoenOre !== undefined
      && bevis.referenceValue === toKroner(unitLoenOre)
      && bevis.periodValue === toKroner(segment.reguleretLoenOre)
    );
    if (!componentsMatch || !sourceWageMatches || !klLoenMatch || rawFactor !== bevis.rawFactor
      || !isWithinTolerance((rawFactor - 1) * 100, bevis.rawDeltaPct)
      || expectedDeltaPct !== bevis.appliedDeltaPct
      || segment.deltaPct !== bevis.appliedDeltaPct) {
      ctx.addIssue({ code: 'custom', path: ['regulering'], message: 'Reguleringsgrundlag og anvendt reguleringsprocent stemmer ikke overens' });
    }
  }
  const expectedAmountOre = segment.reguleretLoenOre !== undefined
    ? fromKroner(roundKroner(toKroner(segment.reguleretLoenOre) * quantity))
    : segmentAmountOre(toKroner(unitLoenOre), quantity, segment.deltaPct);
  if (segment.amountOre !== expectedAmountOre) {
    ctx.addIssue({
      code: 'custom',
      path: [segment.reguleretLoenOre !== undefined ? 'reguleretLoenOre' : 'amountOre'],
      message: segment.reguleretLoenOre !== undefined
        ? 'reguleretLoenOre kræver at amountOre er beregnet fra den regulerede enhedsløn'
        : 'Segmentbeløbet skal svare til enhedsløn, periode og anvendt reguleringsprocent',
    });
  }
});

const eoCanonicalOutputSchema = z.object({
  totals: z.object({
    svieSmerteOre: moneyOreSchema,
    tabtArbejdsfortjenesteFoerForligOre: moneyOreSchema,
    tabtArbejdsfortjenesteOre: moneyOreSchema,
    oevrigeKravFoerForligOre: moneyOreSchema,
    oevrigeKravOre: moneyOreSchema,
    samletTotalOre: moneyOreSchema,
  }).strict().superRefine((totals, ctx) => {
    const expected = sumMoneyOre([totals.svieSmerteOre, totals.tabtArbejdsfortjenesteOre, totals.oevrigeKravOre]);
    if (totals.samletTotalOre !== expected) {
      ctx.addIssue({
        code: 'custom',
        path: ['samletTotalOre'],
        message: 'Det samlede krav skal svare til summen af delkravene',
      });
    }
  }),
  svieSmerte: z.object({
    maxApplied: z.boolean(),
    // Maksimumstilstandene bruges ved forklaring af svie/smerte-ophør.
    maksimumOpbrugtFoerPerioden: z.boolean(),
    maksimumNaaet: z.boolean(),
  }).strict(),
  taf: z.object({
    harTafPerioder: z.boolean(),
    offentligeYdelserUdviklingOre: moneyOreSchema.nullable(),
    tafIndtaegterOre: moneyOreSchema.nullable(),
    tidligereModtagetTafOre: moneyOreSchema.nullable(),
    sygeferiegodtgoerelseOre: moneyOreSchema,
  }).strict(),
  periodiseringer: z.object({
    tafPerioder: z.array(z.object({
      fra: isoDateSchema,
      til: isoDateSchema,
      tilstand: tafTilstandEnum,
    }).strict()),
  }).strict(),
  regulering: z.object({
    loenudviklingTotalFoerForligOre: moneyOreSchema.nullable(),
    loenudviklingSegmenter: z.array(loenudviklingSegmentSchema),
    perAnsaettelse: z.array(z.object({
      ansaettelsesforholdId: z.string(),
      loenudviklingTotalFoerForligOre: moneyOreSchema.nullable(),
      loenudviklingSegmenter: z.array(loenudviklingSegmentSchema),
    }).strict()),
  }).strict(),
}).strict();

export type EoCanonicalOutput = z.infer<typeof eoCanonicalOutputSchema>;
export const EoCanonicalOutputSchema = eoCanonicalOutputSchema;

export type EoComputedTotals = Readonly<{
  svieSmerteOre: MoneyOre;
  tabtArbejdsfortjenesteFoerForligOre: MoneyOre;
  tabtArbejdsfortjenesteOre: MoneyOre;
  oevrigeKravFoerForligOre: MoneyOre;
  oevrigeKravOre: MoneyOre;
  samletTotalOre: MoneyOre;
  tidligereModtagetTafOre: MoneyOre;
  forligFactor: number | null;
}>;

const formatZodIssuePath = (path: readonly (string | number | symbol)[]): string =>
  path.length > 0 ? path.map(String).join('.') : '<root>';

const buildCanonicalValidationErrorMessage = (
  context: string,
  issues: readonly z.ZodIssue[]
): string => {
  const details = issues
    .map((issue) => `${formatZodIssuePath(issue.path)}: ${issue.message}`)
    .join('; ');
  return `EO canonical output invariant failed (${context}): ${details}`;
};

const calculableMoneyToNullable = (value: Calculable<MoneyOre> | null | undefined): MoneyOre | null => {
  if (!value || value.status !== 'ok') return null;
  return value.value;
};

const toCanonicalSegment = (segment: LoenudviklingSegment): z.infer<typeof loenudviklingSegmentSchema> => {
  const result = loenudviklingSegmentSchema.safeParse(segment);
  if (!result.success) {
    throw new Error(buildCanonicalValidationErrorMessage('loenudviklingSegment', result.error.issues));
  }
  return result.data;
};

export const buildEoComputedTotals = (args: Readonly<{
  svieSmerte: SvieSmerteEngineOutput;
  tafNetto: TafNettoBeregningResult;
  oevrige: OevrigeKravCanonicalInput;
  forligFactor: number | null;
}>): EoComputedTotals => {
  // Rækkefølge: clamp(tafNetto) → forlig-skalering → fradrag tidligereModtagetTaf → clamp.
  // `tabtArbejdsfortjenesteEfterForligOre` clampes ikke til nul efter skalering – det er tilstrækkeligt
  // at det ydre `clampMoneyOreToZero` håndterer det, da subtraktionen aldrig kan gøre resultatet positivt
  // hvis skaleringen allerede har produceret nul.
  const tabtArbejdsfortjenesteFoerForligOre = clampMoneyOreToZero(args.tafNetto.tabtArbejdsfortjenesteOre);
  const tidligereModtagetTafOre = args.tafNetto.tidligereModtagetTaf.status === 'ok'
    ? args.tafNetto.tidligereModtagetTaf.value
    : zeroMoneyOre();
  const tabtArbejdsfortjenesteEfterForligOre = args.forligFactor !== null
    ? scaleMoneyOre(tabtArbejdsfortjenesteFoerForligOre, args.forligFactor)
    : tabtArbejdsfortjenesteFoerForligOre;
  const tabtArbejdsfortjenesteOre = clampMoneyOreToZero(
    subtractMoneyOre(tabtArbejdsfortjenesteEfterForligOre, tidligereModtagetTafOre)
  );

  const oevrigeKravFoerForligOre = clampMoneyOreToZero(args.oevrige.totalFoerForligOre);
  const oevrigeKravOre = args.forligFactor !== null
    ? clampMoneyOreToZero(scaleMoneyOre(oevrigeKravFoerForligOre, args.forligFactor))
    : oevrigeKravFoerForligOre;

  const svieSmerteOre = clampMoneyOreToZero(args.svieSmerte.totalOre);
  const samletTotalOre = clampMoneyOreToZero(
    sumMoneyOre([svieSmerteOre, tabtArbejdsfortjenesteOre, oevrigeKravOre])
  );

  return {
    svieSmerteOre,
    tabtArbejdsfortjenesteFoerForligOre,
    tabtArbejdsfortjenesteOre,
    oevrigeKravFoerForligOre,
    oevrigeKravOre,
    samletTotalOre,
    tidligereModtagetTafOre,
    forligFactor: args.forligFactor,
  };
};

export const buildEoCanonicalOutputFromComputed = (args: Readonly<{
  tafRanges: readonly TafRangeMedTilstand[];
  svieSmerte: SvieSmerteEngineOutput;
  tafNetto: TafNettoBeregningResult;
  totals: EoComputedTotals;
}>): EoCanonicalOutput => {
  const sfgg = args.tafNetto.sygeferiegodtgoerelse;
  if (sfgg.totalOre !== sumMoneyOre(sfgg.perAnsaettelsesforhold.map((entry) => entry.totalOre))) {
    throw new Error('Sygeferiegodtgørelsens total skal svare til summen pr. ansættelsesforhold');
  }
  const loenudviklingSegmenter = (args.tafNetto.loenudvikling?.beregnedeSegmenter ?? []).map(toCanonicalSegment);
  const perAnsaettelse = (args.tafNetto.loenudvikling?.perAnsaettelse ?? []).map((entry) => ({
    ansaettelsesforholdId: entry.ansaettelsesforholdId,
    loenudviklingTotalFoerForligOre: calculableMoneyToNullable(entry.loenudviklingTotal),
    loenudviklingSegmenter: entry.beregnedeSegmenter.map(toCanonicalSegment),
  }));

  const output = {
    totals: {
      svieSmerteOre: args.totals.svieSmerteOre,
      tabtArbejdsfortjenesteFoerForligOre: args.totals.tabtArbejdsfortjenesteFoerForligOre,
      tabtArbejdsfortjenesteOre: args.totals.tabtArbejdsfortjenesteOre,
      oevrigeKravFoerForligOre: args.totals.oevrigeKravFoerForligOre,
      oevrigeKravOre: args.totals.oevrigeKravOre,
      samletTotalOre: args.totals.samletTotalOre,
    },
    svieSmerte: {
      maxApplied: args.svieSmerte.maxApplied,
      maksimumOpbrugtFoerPerioden: args.svieSmerte.maksimumOpbrugtFoerPerioden,
      maksimumNaaet: args.svieSmerte.maksimumNaaet,
    },
    taf: {
      harTafPerioder: args.tafNetto.harTafPerioder,
      offentligeYdelserUdviklingOre: calculableMoneyToNullable(args.tafNetto.offentligeYdelserUdvikling?.total),
      tafIndtaegterOre: calculableMoneyToNullable(args.tafNetto.tafIndtaegter?.total),
      tidligereModtagetTafOre: calculableMoneyToNullable(args.tafNetto.tidligereModtagetTaf),
      sygeferiegodtgoerelseOre: sfgg.totalOre,
    },
    periodiseringer: {
      tafPerioder: args.tafRanges,
    },
    regulering: {
      loenudviklingTotalFoerForligOre: calculableMoneyToNullable(args.tafNetto.loenudvikling?.loenudviklingTotal),
      loenudviklingSegmenter,
      perAnsaettelse,
    },
  };
  const result = eoCanonicalOutputSchema.safeParse(output);
  if (!result.success) {
    throw new Error(buildCanonicalValidationErrorMessage('eoCanonicalOutput', result.error.issues));
  }
  return result.data;
};
