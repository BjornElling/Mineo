import type { AmountValue } from '../../schemas/amountExpressionSchema';
import {
  ansaettelsesformEnum,
  arbejdsgiverEnum,
  fritvalgSatsvalgEnum,
  offentligtOmraadeEnum,
  type LoenPaaHelligdage,
  type Loenperiode,
} from '../../schemas/formSchemas/enumSchemas';
import type { StandardLoenTableRow } from '../../schemas/formSchemas/sections/aarsloenSchemas';
import { aarsloenTillaegsgrundlagEnum, type AarsloenTillaegsgrundlag } from '../../schemas/formSchemas/sections/aarsloenSchemas';
import { resolvePrivatOverenskomstDaekning, erDatoUdenOverenskomstSatser, formatReguleringsdatoUdenOverenskomstSatserBesked } from '../../domain/loen/overenskomstSatser';
import { resolveAarsloenOverenskomstValg, resolveAarsloenSatsBindings } from '../../domain/aarsloen/aarsloenTillaeg';
import { FERIE_PCT_MAKS, FERIE_PCT_OVER_MAKS_BESKED, FERIE_SATS_FELTNAVN, ferieSatsFeltnavn } from '../../domain/loen/feriePctYdelse';
import { erProcentfeltRelevant, type RelevanteLoenregelfelter } from '../../domain/loen/loenpakkeregler';
import { erAarsloenFuldLoenUnderFerieRelevant, erAarsloenLoenregelfeltRelevant, foelgerAarsloenOffentligeRegler, resolveAarsloenFuldLoenUnderFerie } from '../../domain/policies/aarsloenPolicy';
import type { ISODateString } from '../../types/branded';
import { getCurrentYear, dateRanges_aarsloen, dateRange_systemramme, MIN_YEAR } from '../../config/dateRanges';
import { STATIC_DATE_BOUNDS } from '../../utils/dateRangeErrorMessages';
import { isStandardLoenRowPersistenceEmpty } from '../../domain/aarsloen/standardLoenRowInitialValues';
import { STANDARD_LOEN_COLUMN_LABELS } from '../../types/table';
import { dateBounds } from './dateBoundsValidators';
import { withSkadelidtesFoedselsdatoMin } from './stamdataDescriptors';
import { dateOrderValidator, weekOrderValidator, type DatePairBinding, type WeekPairBinding } from './dateOrderValidators';
import type { DateBoundsSpec } from '../dateBoundsDeclaration';
import {
  booleanFieldCodec,
  createBooleanFieldCodec,
  createAmountFieldCodec,
  createChoiceFieldCodec,
  createDateFieldCodec,
  createIntegerFieldCodec,
  createOptionalTextFieldCodec,
  createPercentFieldCodec,
  createRequiredChoiceFieldCodec,
  createStringBackedFieldCodec,
  createWeekFieldCodec,
  createYearFieldCodec,
} from '../fieldCodecs';
import { catalogCollections, catalogFields } from '../fieldCatalog';
import { entityIdForCollection } from '../fieldAddress';
import { digitsRequiredFor, SHORT_TEXT_MAX_LENGTH } from './fieldLengthLimits';
import type {
  CanonicalView,
  ContextualLabelRule,
  FieldAddressTemplate,
  FieldDescriptor,
  FieldRef,
  FieldValidator,
  RelevanceRule,
} from '../fieldDescriptor';
import type { FieldCodec } from '../fieldCodec';
import {
  defineStructuralCollection,
  defineStructuralField,
  isEmptyString,
  isUndefined,
} from '../structuralDescriptors';
import {
  canonicalStringCodecValidator,
  integerStringBoundsValidator,
  percentBoundsValidator,
  weekYearBoundsValidator,
  yearStringBoundsValidator,
} from './boundsValidators';

// Produkt-descriptors for `aarsloen`-sektionen (§2.2). Måned/år bevarer schemaets historiske
// canonical strengrepræsentation via string-backed codec; ugefelterne er allerede canonical strenge.

// En materialiseret sektion og descriptorens tomværdi skal være enige; ny-sags-seeden tilvælger særskilt.
const createEmptyAarsloenSection = (): unknown => ({ tableData: [], beregnStoreBededagstillaeg: false });

const isPercentMode = <T>(_field: FieldRef<T>, view: CanonicalView): boolean =>
  view.readCanonical(aarsloenTillaegAngivesSomField.bind()) !== 'beloeb';

const isAmountMode = <T>(_field: FieldRef<T>, view: CanonicalView): boolean =>
  view.readCanonical(aarsloenTillaegAngivesSomField.bind()) === 'beloeb';

const periodIs = <T>(period: Loenperiode): RelevanceRule<T> =>
  (_field, view) => view.readCanonical(aarsloenLoenperiodeField.bind()) === period;

const rowIdOf = <T>(field: FieldRef<T>): string =>
  entityIdForCollection(field.address, 'tableData', field.descriptor.id);

/** Valgene, der afgør, om de private eller de offentlige regler gælder, og om de spørgsmål, der følger af dem, stilles. */
const laesLoenforhold = (view: CanonicalView): Parameters<typeof resolveAarsloenOverenskomstValg>[0] => ({
  tillaegAngivesSom: view.readCanonical(aarsloenTillaegAngivesSomField.bind()),
  overenskomstId: view.readCanonical(aarsloenOverenskomstIdField.bind()),
  loenPaaHelligdage: view.readCanonical(aarsloenLoenPaaHelligdageField.bind()),
  arbejdsgiver: view.readCanonical(aarsloenArbejdsgiverField.bind()),
  offentligtOmraade: view.readCanonical(aarsloenOffentligtOmraadeField.bind()),
  ansaettelsesform: view.readCanonical(aarsloenAnsaettelsesformField.bind()),
  pensionSatsvalg: view.readCanonical(aarsloenPensionSatsvalgField.bind()),
  fritvalgSatsvalg: view.readCanonical(aarsloenFritvalgSatsvalgField.bind()),
  ferietillaegSatsvalg: view.readCanonical(aarsloenFerietillaegSatsvalgField.bind()),
});

const percentField = (field: string, label: string, contextualLabel?: ContextualLabelRule): FieldDescriptor<number | undefined> =>
  defineStructuralField<number | undefined>({
    id: `aarsloen.${field}`,
    template: { section: 'aarsloen', path: [], field },
    codec: createPercentFieldCodec({ allowNegative: false, allowDecimals: true, minValue: 0, maxValue: 100 }),
    emptyValue: undefined,
    isEmpty: isUndefined,
    label,
    ...(contextualLabel === undefined ? {} : { contextualLabel }),
    controlKind: 'text',
    createEmptySection: createEmptyAarsloenSection,
    relevance: (ref, view) => {
      if (!isPercentMode(ref, view)) return false;
      const loenforhold = laesLoenforhold(view);
      if (field === 'feriePct' || field === 'pensionPct' || field === 'fritvalgPct') {
        const procentfeltet = erProcentfeltRelevant(field, {
          ...resolveAarsloenOverenskomstValg(loenforhold),
          feriePct: view.readCanonical(aarsloenFeriePctField.bind()),
        });
        if (!procentfeltet) return false;
      }
      // Offentligt ansattes Store Bededagstillæg følger områdets aftale.
      if (field === 'storeBededagPct' && foelgerAarsloenOffentligeRegler(loenforhold)) return false;
      if (loenforhold.tillaegAngivesSom !== 'overenskomst' || field === 'feriePct') return true;
      if (field === 'storeBededagPct') return false;
      if (field !== 'fritvalgPct' && field !== 'shSoPct' && field !== 'pensionPct') return false;
      return resolveAarsloenSatsBindings({
        ...loenforhold,
        reguleringsdato: view.readCanonical(aarsloenReguleringsdatoField.bind()),
      })[field].kind === 'bruger';
    },
    validators: [field === 'feriePct'
      // Feriegodtgørelse er aldrig over 25 % (`feriepenge-begreber-contract.md` §2d) – samme grænse som Lønindkomst.
      ? percentBoundsValidator(`aarsloen.${field}.bounds`, { minValue: 0, maxValue: FERIE_PCT_MAKS, allowDecimals: true, message: FERIE_PCT_OVER_MAKS_BESKED })
      : percentBoundsValidator(`aarsloen.${field}.bounds`, { minValue: 0, maxValue: 100, allowDecimals: true })],
  });

/**
 * Satsfeltets navn følger «Fuld løn under ferie», når brugeren har valgt overenskomst eller helårsomregning. Ellers er
 * intet svar givet, og satsen kan være begge ydelser; navnet er da det generiske. En fejl i løntabellen, der midlertidigt
 * spærrer omregningen, ændrer ikke navnet.
 */
export const aarsloenFeriePctField = percentField('feriePct', FERIE_SATS_FELTNAVN, (view) => {
  const loenforhold = laesLoenforhold(view);
  const svaretBruges = foelgerAarsloenOffentligeRegler(loenforhold)
    || erAarsloenFuldLoenUnderFerieRelevant(loenforhold, view.readCanonical(aarsloenOmregningTilFuldtAarField.bind()));
  if (!svaretBruges) return FERIE_SATS_FELTNAVN;
  return ferieSatsFeltnavn(resolveAarsloenFuldLoenUnderFerie({
    ...loenforhold, fuldLoenUnderFerie: view.readCanonical(aarsloenFuldLoenUnderFerieField.bind()),
  }) ? 'Ja' : 'Nej');
});
export const aarsloenFritvalgPctField = percentField('fritvalgPct', 'Fritvalg');
export const aarsloenShSoPctField = percentField('shSoPct', 'SH/SO-sats');
export const aarsloenStoreBededagPctField = percentField('storeBededagPct', 'Store Bededagstillæg');
export const aarsloenPensionPctField = percentField('pensionPct', 'Arbejdsgivers pensionsbidrag');

export const aarsloenLoenperiodeField = defineStructuralField<Loenperiode>({
  id: 'aarsloen.loenperiode',
  template: { section: 'aarsloen', path: [], field: 'loenperiode' },
  codec: createRequiredChoiceFieldCodec<Loenperiode>(['maaned', 'uge', 'dag'], 'maaned'),
  emptyValue: 'maaned',
  isEmpty: () => false,
  label: 'Løn indtastes som',
  controlKind: 'choice',
  createEmptySection: createEmptyAarsloenSection,
});

export const aarsloenTillaegAngivesSomField = defineStructuralField<AarsloenTillaegsgrundlag>({
  id: 'aarsloen.tillaegAngivesSom',
  template: { section: 'aarsloen', path: [], field: 'tillaegAngivesSom' },
  codec: createRequiredChoiceFieldCodec(aarsloenTillaegsgrundlagEnum.options, 'procent'),
  emptyValue: 'procent',
  isEmpty: () => false,
  label: 'Tillæg beregnes på baggrund af',
  controlKind: 'choice',
  createEmptySection: createEmptyAarsloenSection,
});

export const aarsloenLoenPaaHelligdageField = defineStructuralField<LoenPaaHelligdage>({
  id: 'aarsloen.loenPaaHelligdage',
  template: { section: 'aarsloen', path: [], field: 'loenPaaHelligdage' },
  codec: createRequiredChoiceFieldCodec<LoenPaaHelligdage>(
    ['Almindelig løn', 'SH-udbetaling', 'Ingen'],
    'Almindelig løn'
  ),
  emptyValue: 'Almindelig løn',
  isEmpty: () => false,
  label: 'Løn på helligdage',
  controlKind: 'choice',
  createEmptySection: createEmptyAarsloenSection,
});

const toggle = (field: string, label: string, emptyValue: boolean): FieldDescriptor<boolean> =>
  defineStructuralField<boolean>({
    id: `aarsloen.${field}`,
    template: { section: 'aarsloen', path: [], field },
    codec: emptyValue ? createBooleanFieldCodec(true) : booleanFieldCodec,
    emptyValue,
    isEmpty: () => false,
    label,
    controlKind: 'toggle',
    createEmptySection: createEmptyAarsloenSection,
  });

export const aarsloenOmregningTilFuldtAarField = toggle('omregningTilFuldtAar', 'Omregning til fuldt år', false);
export const aarsloenFuldLoenUnderFerieField = toggle('fuldLoenUnderFerie', 'Fuld løn under ferie', true);
export const aarsloenRetTilSjetteFerieugeField = toggle('retTilSjetteFerieuge', 'Ret til 6. ferieuge', true);

const isOverenskomstMode = <T>(_field: FieldRef<T>, view: CanonicalView): boolean =>
  view.readCanonical(aarsloenTillaegAngivesSomField.bind()) === 'overenskomst';

const overenskomstText = (field: string, label: string): FieldDescriptor<string | undefined> =>
  defineStructuralField<string | undefined>({
    id: `aarsloen.${field}`,
    template: { section: 'aarsloen', path: [], field },
    codec: createOptionalTextFieldCodec({ maxLength: SHORT_TEXT_MAX_LENGTH }),
    emptyValue: undefined, isEmpty: isEmptyString, label, controlKind: 'choice',
    createEmptySection: createEmptyAarsloenSection, relevance: isOverenskomstMode,
  });

export const aarsloenOverenskomstIdField = overenskomstText('overenskomstId', 'Vælg overenskomst');
export const aarsloenOverenskomstLoenmodtagerField = overenskomstText('overenskomstLoenmodtager', 'Lønmodtagerorganisation');
export const aarsloenOverenskomstArbejdsgiverField = overenskomstText('overenskomstArbejdsgiver', 'Arbejdsgiverorganisation');
export const aarsloenReguleringsdatoField = defineStructuralField<ISODateString | undefined>({
  id: 'aarsloen.reguleringsdato',
  template: { section: 'aarsloen', path: [], field: 'reguleringsdato' },
  codec: createDateFieldCodec({ twoDigitYearPolicy: 'infer' }),
  emptyValue: undefined, isEmpty: isUndefined, label: 'Reguleringsdato', controlKind: 'text',
  createEmptySection: createEmptyAarsloenSection, relevance: isOverenskomstMode,
  ...dateBounds({ min: () => dateRange_systemramme.min, max: () => dateRange_systemramme.max, origin: STATIC_DATE_BOUNDS }, [
    (value, field, view) => {
      if (value === undefined) return undefined;
      const daekning = resolvePrivatOverenskomstDaekning({ harOverenskomst: true, overenskomstId: view.readCanonical(aarsloenOverenskomstIdField.bind()) });
      if (daekning === null || !erDatoUdenOverenskomstSatser(daekning, value)) return undefined;
      return { reason: 'rule', code: `${field.descriptor.id}.overenskomstDaekning`, message: formatReguleringsdatoUdenOverenskomstSatserBesked(daekning) };
    },
  ]),
});

// Optional bevarer gamle sager uden et nyt automatisk tilvalg. Kun den nye overenskomsttilstand læser valget.
export const aarsloenBeregnStoreBededagstillaegField = defineStructuralField<boolean>({
  id: 'aarsloen.beregnStoreBededagstillaeg',
  template: { section: 'aarsloen', path: [], field: 'beregnStoreBededagstillaeg' },
  codec: booleanFieldCodec, emptyValue: false, isEmpty: () => false,
  label: 'Beregn Store Bededagstillæg fra 1. januar 2024', controlKind: 'toggle',
  createEmptySection: createEmptyAarsloenSection,
  relevance: (field, view) => isOverenskomstMode(field, view)
    && view.readCanonical(aarsloenLoenPaaHelligdageField.bind()) === 'Almindelig løn'
    && !foelgerAarsloenOffentligeRegler(laesLoenforhold(view)),
});

// ── Private eller offentlige lønregler (`domain/loen/loenpakkeregler.ts`) ──

const loenregelfeltRelevant = <T>(felt: keyof RelevanteLoenregelfelter): RelevanceRule<T> => (_field, view) =>
  erAarsloenLoenregelfeltRelevant(felt, laesLoenforhold(view));

const loenregelvalg = <T extends string>(
  field: string,
  label: string,
  codec: FieldCodec<T | undefined>,
  relevance?: RelevanceRule<T | undefined>,
): FieldDescriptor<T | undefined> =>
  defineStructuralField<T | undefined>({
    id: `aarsloen.${field}`,
    template: { section: 'aarsloen', path: [], field },
    codec,
    emptyValue: undefined,
    isEmpty: isUndefined,
    label,
    controlKind: 'choice',
    createEmptySection: createEmptyAarsloenSection,
    ...(relevance === undefined ? {} : { relevance }),
  });

const satsgruppeCodec = createOptionalTextFieldCodec({ maxLength: SHORT_TEXT_MAX_LENGTH });

export const aarsloenArbejdsgiverField = loenregelvalg('arbejdsgiver', 'Arbejdsgiver', createChoiceFieldCodec(arbejdsgiverEnum.options));
export const aarsloenOffentligtOmraadeField = loenregelvalg('offentligtOmraade', 'Offentligt område', createChoiceFieldCodec(offentligtOmraadeEnum.options), loenregelfeltRelevant('offentligtOmraade'));
export const aarsloenAnsaettelsesformField = loenregelvalg('ansaettelsesform', 'Månedslønnet eller timelønnet', createChoiceFieldCodec(ansaettelsesformEnum.options), loenregelfeltRelevant('ansaettelsesform'));
export const aarsloenPensionSatsvalgField = loenregelvalg('pensionSatsvalg', 'Pensionssats', satsgruppeCodec, loenregelfeltRelevant('pensionSatsvalg'));
export const aarsloenFritvalgSatsvalgField = loenregelvalg('fritvalgSatsvalg', 'Fritvalg som løn eller pension', createChoiceFieldCodec(fritvalgSatsvalgEnum.options), loenregelfeltRelevant('fritvalgSatsvalg'));
export const aarsloenFerietillaegSatsvalgField = loenregelvalg('ferietillaegSatsvalg', 'Sats for ferietillæg eller feriegodtgørelse', satsgruppeCodec, loenregelfeltRelevant('ferietillaegSatsvalg'));

// Cifferloftet UDLEDES af maksimum, så indtastningsgrænsen og talværdigrænsen ikke kan komme fra hinanden.
const ANTAL_FERIEDAGE_MIN = 0;
const ANTAL_FERIEDAGE_MAX = 99;

// 0..99 er en afledt bounds-issue (feltvalidator), ikke codec-config: antalFeriedage forbliver canonical med et
// rødt afledt issue uden for [0,99] (§1.6), i modsætning til et format/range-rejected råtekst-felt. Reglen er
// KUN relevant, når omregning er valgt OG der ikke er fuld løn under ferie – udtrykt som en ren relevansregel
// over de canonical toggle-felter (§2.1: relevans må aldrig afhænge af mounted state/settings). Et skjult/
// irrelevant felt overblokerer ikke (§1.9).
export const aarsloenAntalFeriedageField = defineStructuralField<number | undefined>({
  id: 'aarsloen.antalFeriedage',
  template: { section: 'aarsloen', path: [], field: 'antalFeriedage' },
  codec: createIntegerFieldCodec({
    allowNegative: false,
    maxDigits: digitsRequiredFor(ANTAL_FERIEDAGE_MAX),
  }),
  emptyValue: undefined,
  isEmpty: isUndefined,
  label: 'Antal feriedage (mandag-fredag) i de indtastede perioder',
  controlKind: 'text',
  createEmptySection: createEmptyAarsloenSection,
  relevance: (_field, view) => {
    const omregning = view.readCanonical(aarsloenOmregningTilFuldtAarField.bind());
    const fuldLoen = resolveAarsloenFuldLoenUnderFerie({
      ...laesLoenforhold(view), fuldLoenUnderFerie: view.readCanonical(aarsloenFuldLoenUnderFerieField.bind()),
    });
    return omregning === true && fuldLoen !== true;
  },
  validators: [
    (value) => {
      if (value === undefined) return undefined;
      if (value < ANTAL_FERIEDAGE_MIN || value > ANTAL_FERIEDAGE_MAX) {
        return {
          reason: 'bounds',
          code: 'aarsloen.antalFeriedage.bounds',
          message: `Antal feriedage skal være mellem ${ANTAL_FERIEDAGE_MIN} og ${ANTAL_FERIEDAGE_MAX}.`,
        };
      }
      return undefined;
    },
  ],
});

// ── Samlingen tableData ────────────────────────────────────────────────────────
export const aarsloenTableDataCollection = defineStructuralCollection<StandardLoenTableRow>({
  id: 'aarsloen.tableData',
  template: { section: 'aarsloen', path: [], collection: 'tableData' },
  createEmptySection: createEmptyAarsloenSection,
  isEntityEmpty: (row) => isStandardLoenRowPersistenceEmpty(row),
});

const rowTemplate = (field: string): FieldAddressTemplate => ({
  section: 'aarsloen',
  path: [{ kind: 'entity', collection: 'tableData' }],
  field,
});

/**
 * Årslønstabellens datokolonner – samme form som EO-tvillingen (`erstatningsopgoerelseLoenDescriptors.ts`):
 * konfigurationens ydre grænser som bounds og kronologien som den fælles `dateOrderValidator`, der markerer
 * begge celler med modpartens dato. Rækkens modpart clamper bevidst ikke grænsen her; ellers får begge celler
 * den fælles «Til-dato skal være efter fra-dato» uden dato.
 */
const dateBoundsSpecFor = (role: 'fra' | 'til'): DateBoundsSpec => ({
  min: () => role === 'fra'
    ? dateRanges_aarsloen.tabelAarsloenFra.min
    : dateRanges_aarsloen.tabelAarsloenTil.fallbackMin,
  max: () => role === 'fra'
    ? dateRanges_aarsloen.tabelAarsloenFra.fallbackMax
    : dateRanges_aarsloen.tabelAarsloenTil.max,
  origin: STATIC_DATE_BOUNDS,
});

const rowIds = <T,>(field: FieldRef<T>): readonly string[] => [rowIdOf(field)];

const dagPair: DatePairBinding = {
  fra: () => aarsloenTableCol0DagField,
  til: () => aarsloenTableCol1DagField,
  bindIds: rowIds,
};

const ugePair: WeekPairBinding = {
  fra: () => aarsloenTableCol0UgeField,
  til: () => aarsloenTableCol1UgeField,
  bindIds: rowIds,
};

const rowDate = (
  field: string,
  label: string,
  role: 'fra' | 'til'
): FieldDescriptor<ISODateString | undefined> =>
  defineStructuralField<ISODateString | undefined>({
    id: `aarsloen.tableData.${field}`,
    template: rowTemplate(field),
    codec: createDateFieldCodec({ twoDigitYearPolicy: 'infer' }),
    emptyValue: undefined,
    isEmpty: isUndefined,
    label,
    controlKind: 'text',
    createEmptySection: createEmptyAarsloenSection,
    relevance: periodIs('dag'),
    // Fra-datoen kan ikke ligge før skadelidtes fødsel; til-datoen følger af datoordenen.
    ...dateBounds(
      role === 'fra' ? withSkadelidtesFoedselsdatoMin(dateBoundsSpecFor(role)) : dateBoundsSpecFor(role),
      [dateOrderValidator(role, dagPair)],
    ),
  });

const rowString = (
  field: string,
  label: string,
  codec: FieldCodec<string | undefined>,
  relevance: RelevanceRule<string | undefined>,
  validators?: readonly FieldValidator<string | undefined>[]
): FieldDescriptor<string | undefined> =>
  defineStructuralField<string | undefined>({
    id: `aarsloen.tableData.${field}`,
    template: rowTemplate(field),
    codec,
    emptyValue: '',
    isEmpty: isEmptyString,
    label,
    controlKind: 'text',
    createEmptySection: createEmptyAarsloenSection,
    relevance,
    validators: [
      canonicalStringCodecValidator(`aarsloen.${field}.schema`, codec),
      ...(validators ?? []),
    ],
  });

// Tabellens beløbskolonner tillader negative (canBeNegative-default i TableAmountInput).
const rowAmount = (
  field: string,
  label: string,
  relevance?: RelevanceRule<AmountValue | undefined>
): FieldDescriptor<AmountValue | undefined> =>
  defineStructuralField<AmountValue | undefined>({
    id: `aarsloen.tableData.${field}`,
    template: rowTemplate(field),
    codec: createAmountFieldCodec({ allowNegative: true, allowDecimals: true }),
    emptyValue: undefined,
    isEmpty: isUndefined,
    label,
    controlKind: 'text',
    createEmptySection: createEmptyAarsloenSection,
    ...(relevance === undefined ? {} : { relevance }),
  });

// Årsløn og EO-lønindkomst viser SAMME tabel med samme overskrifter, men har hvert sit descriptor-sæt.
// Navnene kommer derfor fra det neutrale `STANDARD_LOEN_COLUMN_LABELS` (§2.2) – ellers kunne samme kolonne
// hedde to ting afhængigt af hvilken side, brugeren stod på.
const stdLabel = STANDARD_LOEN_COLUMN_LABELS;

export const aarsloenTableCol0DagField = rowDate('col0_dag', stdLabel.col0_dag, 'fra');
export const aarsloenTableCol1DagField = rowDate('col1_dag', stdLabel.col1_dag, 'til');
export const aarsloenTableCol0MaanedField = rowString(
  'col0_maaned', stdLabel.col0_maaned,
  createStringBackedFieldCodec(createIntegerFieldCodec({ allowNegative: false, maxDigits: 2, minValue: 1, maxValue: 12 })),
  periodIs('maaned'),
  [integerStringBoundsValidator('aarsloen.tableData.col0_maaned.bounds', 1, 12)],
);
export const aarsloenTableCol1MaanedField = rowString(
  'col1_maaned', stdLabel.col1_maaned,
  createStringBackedFieldCodec(createYearFieldCodec({ twoDigitYearPolicy: 'infer', minYear: MIN_YEAR, maxYear: getCurrentYear() })),
  periodIs('maaned'),
  [yearStringBoundsValidator('aarsloen.tableData.col1_maaned.bounds', MIN_YEAR, getCurrentYear)],
);
export const aarsloenTableCol0UgeField = rowString(
  'col0_uge', stdLabel.col0_uge,
  createStringBackedFieldCodec(createWeekFieldCodec({ twoDigitYearPolicy: 'infer', minYear: MIN_YEAR, maxYear: getCurrentYear(), maxDraftLength: 8 })),
  periodIs('uge'),
  [weekYearBoundsValidator('aarsloen.tableData.col0_uge.bounds', MIN_YEAR, getCurrentYear), weekOrderValidator('fra', ugePair)],
);
export const aarsloenTableCol1UgeField = rowString(
  'col1_uge', stdLabel.col1_uge,
  createStringBackedFieldCodec(createWeekFieldCodec({ twoDigitYearPolicy: 'infer', minYear: MIN_YEAR, maxYear: getCurrentYear(), maxDraftLength: 8 })),
  periodIs('uge'),
  [weekYearBoundsValidator('aarsloen.tableData.col1_uge.bounds', MIN_YEAR, getCurrentYear), weekOrderValidator('til', ugePair)],
);
// Årsløn og EO-lønindkomst har hver sit descriptor-sæt, men viser SAMME tabel med samme overskrifter.
// Navnene tages derfor fra det ene sted, `STANDARD_LOEN_COLUMN_LABELS` udleder overskrifterne fra – ellers
// kunne samme kolonne hedde to ting afhængigt af hvilken side, brugeren stod på.
export const aarsloenTableCol2Field = rowAmount('col2', stdLabel.col2);
export const aarsloenTableCol3Field = rowAmount('col3', stdLabel.col3);
export const aarsloenTableCol4Field = rowAmount('col4', stdLabel.col4);
export const aarsloenTableCol5Field = rowAmount('col5', stdLabel.col5);
export const aarsloenTableFpFvShSoBeloebField = rowAmount('fpFvShSoBeloeb', stdLabel.fpFvShSoBeloeb, isAmountMode);
export const aarsloenTablePensionBeloebField = rowAmount('pensionBeloeb', stdLabel.pensionBeloeb, isAmountMode);

export const aarsloenFields = catalogFields(
  aarsloenArbejdsgiverField,
  aarsloenOffentligtOmraadeField,
  aarsloenAnsaettelsesformField,
  aarsloenPensionSatsvalgField,
  aarsloenFritvalgSatsvalgField,
  aarsloenFerietillaegSatsvalgField,
  aarsloenOverenskomstIdField,
  aarsloenOverenskomstLoenmodtagerField,
  aarsloenOverenskomstArbejdsgiverField,
  aarsloenReguleringsdatoField,
  aarsloenBeregnStoreBededagstillaegField,
  aarsloenFeriePctField,
  aarsloenFritvalgPctField,
  aarsloenShSoPctField,
  aarsloenStoreBededagPctField,
  aarsloenPensionPctField,
  aarsloenLoenperiodeField,
  aarsloenTillaegAngivesSomField,
  aarsloenLoenPaaHelligdageField,
  aarsloenOmregningTilFuldtAarField,
  aarsloenFuldLoenUnderFerieField,
  aarsloenRetTilSjetteFerieugeField,
  aarsloenAntalFeriedageField,
  aarsloenTableCol0MaanedField,
  aarsloenTableCol1MaanedField,
  aarsloenTableCol0UgeField,
  aarsloenTableCol1UgeField,
  aarsloenTableCol0DagField,
  aarsloenTableCol1DagField,
  aarsloenTableCol2Field,
  aarsloenTableCol3Field,
  aarsloenTableCol4Field,
  aarsloenTableCol5Field,
  aarsloenTableFpFvShSoBeloebField,
  aarsloenTablePensionBeloebField,
);
export const aarsloenCollections = catalogCollections(aarsloenTableDataCollection);
