import { tafTilstandEnum } from '../../schemas/formSchemas/enumSchemas';
import type {
  AfsluttesMed,
  Arbejdsstatus,
  Beregningsmetode,
  EoBilagLoenindkomstOgOffentligeYdelserIndgaar,
  Helbredsstatus,
  JaNej,
  JaNejSkjul,
  SvieSmerteDelvisSygemeldingSats,
  SygeferiegodtgoerelseBeregningskilde,
  SygeferiegodtgoerelseSatsvalg,
  TafTilstand,
  Tilstand,
} from '../../schemas/formSchemas/enumSchemas';
import type { AmountValue } from '../../schemas/amountExpressionSchema';
import { createEmptyErstatningsopgoerelseSection } from './erstatningsopgoerelseEmptySection';
import {
  type FerieperiodeRow,
  type OevrigeKravRow,
  type OffentligeYdelserRow,
  type SvieSmertePeriodeRow,
  type SygeferiegodtgoerelseAnsaettelsesforholdRow,
  type TafPeriodeRow,
} from '../../schemas/formSchemas/sections/erstatningsopgoerelseSchemas';
import {
  computeSkadedatoMinRule,
  getCurrentYear,
  getToday,
  dateRanges_erstatningsopgoerelse,
  MIN_SVIESMERTE_YEAR,
} from '../../config/dateRanges';
import { DEFAULT_FRACTION_MAX_DIGITS } from '../../utils/fraction';
import type { ISODateString } from '../../types/branded';
import { EO_MIDLERTIDIGT_EET_FRA_EET_SIDEN_LABEL } from '../../domain/erstatningsopgoerelse/eoLabels';
import { findLatestSvieSmerteSatsAarAtOrBefore } from '../../domain/erstatningsopgoerelse/helpers/svieSmerteSatsAar';
import {
  createBooleanFieldCodec,
  createAmountFieldCodec,
  createChoiceFieldCodec,
  createDateFieldCodec,
  createFractionFieldCodec,
  createIntegerFieldCodec,
  createOptionalTextFieldCodec,
  createPercentFieldCodec,
  createRequiredChoiceFieldCodec,
  createTextFieldCodec,
  createYearFieldCodec,
} from '../fieldCodecs';
import { catalogCollections, catalogFields } from '../fieldCatalog';
import { resolveYdelsestype } from '../../data/ydelsestyper';
import { entityIdForCollection, type CollectionRef } from '../fieldAddress';
import {
  BILAGSNUMMER_MAX_LENGTH,
  COMMENT_TEXT_MAX_LENGTH,
  SHORT_TEXT_MAX_LENGTH,
  UNBOUNDED_DAY_COUNT_MAX_DIGITS,
  digitsRequiredFor,
} from './fieldLengthLimits';
import type {
  CanonicalView,
  FieldControlKind,
  FieldAddressTemplate,
  FieldDescriptor,
  FieldRef,
  FieldValidator,
  RelevanceRule,
} from '../fieldDescriptor';
import { memoizeRelevancePerView } from '../fieldRelevance';
import {
  erAngivetLoenGrenRelevant,
  erMaanedsloenVedDelvisRelevant,
  erBeregningsperiodeFerieRelevant,
  erBilagsnumreRelevant,
  erEETKlageRelevant,
  erEndeligtEETAfgoerelseAktiv,
  erMidlertidigtEETAfgoerelseAktiv,
  erBeregningsperiodeInputRelevant,
  erOevrigeKravSektionAktiv,
  erOevrigtFravaerRelevant,
  erSvieSmertePeriodeInputRelevant,
  erSvieSmerteTidligereMaxRelevant,
  erSvieSmerteTidligereTotalRelevant,
  erTabtArbejdsfortjenesteSektionAktiv,
  erTafLoseFeriedageRelevant,
  erVarigeMenAfgoerelseAktiv,
} from '../../domain/erstatningsopgoerelse/helpers/eoInputRelevance';
import { erSfggFeltRelevant, type SfggFelt } from '../../domain/erstatningsopgoerelse/helpers/eoLoenindkomstRelevance';
import {
  eoEmploymentFields,
  eoLoenindkomstAnsaettelsesforholdCollection,
  readTafBeregningsenhedEmployments,
} from './erstatningsopgoerelseLoenDescriptors';
import { dateOrderValidator, type DatePairBinding } from './dateOrderValidators';
import { dateBounds, originWhenNarrowed, systemrammeSpec, systemrammeTilDagsDatoSpec } from './dateBoundsValidators';
import type { DateBoundsContext, DateBoundsSpec } from '../dateBoundsDeclaration';
import type { FieldCodec } from '../fieldCodec';
import {
  defineStructuralCollection,
  defineStructuralField,
  isUndefined,
} from '../structuralDescriptors';
import {
  amountBoundsValidator,
  positiveAmountBoundsValidator,
  integerBoundsValidator,
  percentBoundsValidator,
  yearBoundsValidator,
} from './boundsValidators';
import {
  resolveStamdataDatoReferenceFromView,
  stamdataSkadedatoField,
  stamdataSkadestypeField,
  withSkadelidtesFoedselsdatoMin,
  withStamdataDatoReference,
} from './stamdataDescriptors';
import { evaluateForligAnsvarsgradRules } from '../../domain/erstatningsopgoerelse/validation/forligAnsvarsgradRules';
import { evaluateForligsgrad } from '../../domain/erstatningsopgoerelse/engines/forligsgrad';
import {
  isFerieRowEmpty,
  isOffentligeYdelserRowEmpty,
  isOevrigeKravRowEmpty,
  isSvieSmerteRowEmpty,
  isTafRowEmpty,
} from '../../domain/erstatningsopgoerelse/helpers/rowEmpty';

// Produkt-descriptors for `erstatningsopgoerelse`-sektionen (§2.2): top-level skalarer (incl. nested
// bilagsvalgs-booleans) og de rene top-level samlinger med deres rækkefelter. Lønindkomstens/EO-angivet løns
// nested træ ligger i `erstatningsopgoerelseLoenDescriptors.ts`.

const S = 'erstatningsopgoerelse' as const;

/**
 * Erklærede tegnlængder for EO's fritekstfelter (`input-field-behavior-contract.md` §3.4, §4.1, §4.2).
 * De står som navngivne konstanter, fordi kontrakten angiver dem præcist – et bart tal på kaldsstedet
 * ville ikke kunne spores tilbage til den regel, det stammer fra.
 */
export const EO_NUMMER_MAX_LENGTH = 7;
export const EO_LEDSAGETEKST_MAX_LENGTH = 64;

// ── Generiske top-level felt-hjælpere ────────────────────────────────────────────
/**
 * `maxLength` er feltets erklærede maksimale tegnlængde (`input-field-behavior-contract.md` §2.5).
 * Den erklæres HER – på descriptoren – så både formularfeltet og en eventuel tabelcelle håndhæver
 * samme tal ved tastning OG paste.
 *
 * Parameteren er PÅKRÆVET: var den valgfri, kunne et fritekstfelt oprettes uden nogen grænse og tage imod
 * en vilkårligt lang indsat tekst. Som for `dateField`s datogrænser nedenfor er udeladelse derfor en
 * typefejl, ikke en forglemmelse.
 */
const optionalTextField = (
  field: string,
  label: string,
  maxLength: number,
  preservesLineBreaks = false,
  relevance?: RelevanceRule<string | undefined>,
): FieldDescriptor<string | undefined> =>
  defineStructuralField<string | undefined>({
    id: `eo.${field}`,
    template: { section: S, path: [], field },
    codec: createOptionalTextFieldCodec({ maxLength, preservesLineBreaks }),
    emptyValue: undefined,
    isEmpty: isUndefined,
    label,
    controlKind: 'text',
    createEmptySection: createEmptyErstatningsopgoerelseSection,
    ...(relevance === undefined ? {} : { relevance }),
  });

/**
 * Et EO-datofelt. Grænserne er PÅKRÆVEDE og leveres som en `dateBounds(...)`-spredning, der bærer både
 * erklæringen og dens validator. Den valgfrie `validators?`-parameter, der stod her før, var netop det, der
 * lod 14 EO-datofelter blive oprettet helt uden grænser; nu er udeladelse en typefejl.
 */
type DateFieldBounds = Readonly<{
  dateBounds: DateBoundsSpec;
  validators: readonly FieldValidator<ISODateString | undefined>[];
}>;

const dateField = (
  field: string,
  label: string,
  bounds: DateFieldBounds,
  relevance?: RelevanceRule<ISODateString | undefined>,
): FieldDescriptor<ISODateString | undefined> =>
  defineStructuralField<ISODateString | undefined>({
    id: `eo.${field}`,
    template: { section: S, path: [], field },
    codec: createDateFieldCodec({ twoDigitYearPolicy: 'infer' }),
    emptyValue: undefined,
    isEmpty: isUndefined,
    label,
    controlKind: 'text',
    createEmptySection: createEmptyErstatningsopgoerelseSection,
    ...bounds,
    ...(relevance === undefined ? {} : { relevance }),
  });

// ── EO's datogrænser: fra deklaration til håndhævelse ────────────────────────────
//
// EO var det værste tilfælde af det strukturelle hul (se `dateBoundsValidators.ts`): `dateRanges.ts`
// deklarerede grænser for periodefelterne, de fem AES-datoer, differencekravsdatoen og alle tabellernes
// dato-par, men INGEN af dem havde en bounds-validator. Kun Forligsdato og Øvrige krav havde én, og de var
// skrevet i hånden hver for sig. Byggeklodserne nedenfor gør de tre tilbagevendende grænseformer til data,
// så et nyt EO-datofelt arver dem frem for at genopfinde dem – eller glemme dem.

/** Skadedato + Skadestype → EO's tilbagevendende nedre grænse (skadedatoen, eller anmeldelsesdato minus 5 år). */
const skadedatoMinRuleFor = (
  context: DateBoundsContext,
  fallbackMin: ISODateString
): ReturnType<typeof computeSkadedatoMinRule> =>
  computeSkadedatoMinRule({
    skadedatoISO: context.view.readCanonical(stamdataSkadedatoField.bind()),
    erErhvervssygdom: context.view.readCanonical(stamdataSkadestypeField.bind()) === 'Erhvervssygdom',
    fallbackMin,
  });

/**
 * Grænseformen «tidligst skadedatoen, senest <max>» – EO's mest udbredte datoregel.
 *
 * Forligsdato, Øvrige krav, de fem AES-datoer, opgørelsesdatoen og differencekravsdatoen deler den. Uden
 * håndhævelse her kan datoer før skadedagen afsluttes canonical og nå hele vejen til PDF.
 */
const skadedatoBoundedSpec = (
  range: Readonly<{ fallbackMin: ISODateString; max: ISODateString }>,
  options: Readonly<{ issuePriority?: 'context' }> = {},
): DateBoundsSpec => ({
  min: () => range.fallbackMin,
  max: () => range.max,
  narrowMin: (context) => skadedatoMinRuleFor(context, range.fallbackMin).minDate,
  ...(options.issuePriority === undefined ? {} : { issuePriority: options.issuePriority }),
  special: (context) => {
    const rule = skadedatoMinRuleFor(context, range.fallbackMin);
    // Max-erklæringen står for sig og gælder uanset min-skærpelsen. «Dags dato»-grenen må ikke genkendes på
    // `origin.kind === 'static'`: en aktiv MIN-skærpelse gør origin `'derived'`, så et felt med udfyldt
    // skadedato ville miste sin dags dato-tekst og falde tilbage på en bar intervaltekst.
    const maxSpecial = range.max === getToday()
      ? ({ maxBoundKind: 'dagsDato' } as const)
      : undefined;
    const minSpecial = rule.minBoundKind === undefined || rule.minDate <= range.fallbackMin
      ? undefined
      : withStamdataDatoReference(context, {
        minBoundKind: rule.minBoundKind,
        minBoundReferenceISO: rule.minBoundReferenceISO,
      });
    if (minSpecial === undefined && maxSpecial === undefined) return undefined;
    return { ...(minSpecial ?? {}), ...(maxSpecial ?? {}) };
  },
  // Skadedato kan i sig selv gøre intervallet umuligt (fx en skadedato efter konfigurationens max), og
  // Skadestype afgør hvilken af de to min-regler der gælder. Begge navngives derfor som årsag.
  origin: originWhenNarrowed(
    (context) => `${resolveStamdataDatoReferenceFromView(context.view).label} og Skadestype`,
    (context) => skadedatoMinRuleFor(context, range.fallbackMin).minDate > range.fallbackMin
  ),
});

// Overlap-regler læser begge canonical datoer, også når en dato har en rød bounds-fejl. Den ejergren optager
// context-issuet i sit dependency-read-set og blokerer beregningen; andre consumers må ikke omgå den gate.
const systemrammeRelationalSpec: DateBoundsSpec = {
  ...systemrammeSpec,
  issuePriority: 'context',
};

/**
 * Beløbsfelt på EO's øverste niveau. Nedre grænse er 0 – inklusiv, medmindre `positiveSubject` er givet:
 * så er 0 heller ikke et svar, og grænsen erklæres EKSKLUSIV med beskeden «<subjekt> skal være større end
 * 0 kr.» (én erklæring, ikke en inklusiv grænse plus en separat «> 0»-regel).
 */
const amountField = (
  field: string,
  label: string,
  relevance?: RelevanceRule<AmountValue | undefined>,
  positiveSubject?: string,
): FieldDescriptor<AmountValue | undefined> =>
  defineStructuralField<AmountValue | undefined>({
    id: `eo.${field}`,
    template: { section: S, path: [], field },
    codec: createAmountFieldCodec({ allowNegative: false, allowDecimals: true }),
    emptyValue: undefined,
    isEmpty: isUndefined,
    label,
    controlKind: 'text',
    createEmptySection: createEmptyErstatningsopgoerelseSection,
    validators: [positiveSubject === undefined
      ? amountBoundsValidator(`eo.${field}.bounds`, 0, undefined)
      : positiveAmountBoundsValidator(`eo.${field}.bounds`, positiveSubject)],
    ...(relevance === undefined ? {} : { relevance }),
  });

/**
 * EO's heltalsfelter er alle «antal dage»-felter. Uden et øvre domænemaksimum er cifferloftet den fælles grænse
 * for kategorien (§1.2); har feltet et maksimum, afledes loftet af det (`digitsRequiredFor`) – aldrig et tal
 * skrevet i hånden pr. felt.
 */
const integerField = (
  field: string,
  label: string,
  validators: readonly FieldValidator<number | undefined>[] = [integerBoundsValidator(`eo.${field}.bounds`, 0, undefined)],
  relevance?: RelevanceRule<number | undefined>,
  maxDigits: number = UNBOUNDED_DAY_COUNT_MAX_DIGITS,
): FieldDescriptor<number | undefined> =>
  defineStructuralField<number | undefined>({
    id: `eo.${field}`,
    template: { section: S, path: [], field },
    codec: createIntegerFieldCodec({
      allowNegative: false,
      maxDigits,
    }),
    emptyValue: undefined,
    isEmpty: isUndefined,
    label,
    controlKind: 'text',
    createEmptySection: createEmptyErstatningsopgoerelseSection,
    validators,
    ...(relevance === undefined ? {} : { relevance }),
  });

const choiceField = <T extends string>(
  field: string,
  label: string,
  values: readonly T[],
  controlKind: FieldControlKind = 'choice',
): FieldDescriptor<T | undefined> =>
  defineStructuralField<T | undefined>({
    id: `eo.${field}`,
    template: { section: S, path: [], field },
    codec: createChoiceFieldCodec<T>(values),
    emptyValue: undefined,
    isEmpty: isUndefined,
    label,
    controlKind,
    createEmptySection: createEmptyErstatningsopgoerelseSection,
  });

const requiredChoiceField = <T extends string>(
  field: string,
  label: string,
  values: readonly T[],
  emptyValue: T,
  controlKind: FieldControlKind = 'choice',
  relevance?: RelevanceRule<T>,
): FieldDescriptor<T> =>
  defineStructuralField<T>({
    id: `eo.${field}`,
    template: { section: S, path: [], field },
    codec: createRequiredChoiceFieldCodec(values, emptyValue),
    emptyValue,
    isEmpty: () => false,
    label,
    controlKind,
    createEmptySection: createEmptyErstatningsopgoerelseSection,
    ...(relevance === undefined ? {} : { relevance }),
  });

const requiredJaNejField = (
  field: string,
  label: string,
  emptyValue: JaNej,
  relevance?: RelevanceRule<JaNej>,
): FieldDescriptor<JaNej> =>
  requiredChoiceField(field, label, ['Ja', 'Nej'], emptyValue, 'toggle', relevance);

const requiredJaNejSkjulField = (
  field: string,
  label: string,
  emptyValue: JaNejSkjul
): FieldDescriptor<JaNejSkjul> =>
  requiredChoiceField(field, label, ['Ja', 'Nej', 'Skjul'], emptyValue);

// ── Relevans: felter bag et valg (form-contract.md §7.3) ──────────────────────────
//
// Et skjult felt er ikke udfyldt og må hverken påvirke beregning eller fejlmeddelelser. Spejler hvert
// læsested sektionens valg for sig, får motorerne neutraliserede værdier, mens validatoren får de rå: en
// halvudfyldt række bag «Nej»/«Skjul» spærrer da opgørelsen med en linje uden link, og et rødt felt bag et
// valg bliver ved med at spærre uden for skærmen.
//
// Reglerne her er inputCores egen læsegrænse og gælder derfor ALLE læsere på én gang: readeren giver
// feltets tomværdi, der dannes ingen rød ring, og et valg, der skjuler et rødt felt, rydder det (§7.5).
// De kalder prædikaterne i `eoInputRelevance.ts`, så UI'ens synlighed og felternes relevans har ét sted.
// Hver regel SKAL svare præcis til den betingelse, sektionskomponenten viser feltet under: er relevansen
// smallere end synligheden, forsvinder en synlig indtastning tavst.
//
// Beregningsgrundlagets mode-felter følger GRENEN under «Beregnes ud fra» – ikke komprimeringen ved EO 2+,
// som skjuler dem i UI'en, mens de forbliver aktive input (se `eoInputRelevance.ts`). Deres synlighed ved
// komprimering er derfor ikke deres relevans; deres gren er.
const readEo = <T>(view: CanonicalView, descriptor: FieldDescriptor<T>): T => view.readCanonical(descriptor.bind());

const whenEo = <T>(isRelevant: (view: CanonicalView) => boolean): RelevanceRule<T> =>
  (_field, view) => isRelevant(view);

const svieSmerteTidligereMaxRelevant = (view: CanonicalView): boolean =>
  erSvieSmerteTidligereMaxRelevant({ kravPaaSvieSmerteGodtgoerelse: readEo(view, eoKravPaaSvieSmerteGodtgoerelseField) });
const svieSmertePeriodeInputRelevant = (view: CanonicalView): boolean =>
  erSvieSmertePeriodeInputRelevant({
    kravPaaSvieSmerteGodtgoerelse: readEo(view, eoKravPaaSvieSmerteGodtgoerelseField),
    tidligereSsMax: readEo(view, eoTidligereSsMaxField),
  });
const svieSmerteTidligereTotalRelevant = (view: CanonicalView): boolean =>
  erSvieSmerteTidligereTotalRelevant({
    kravPaaSvieSmerteGodtgoerelse: readEo(view, eoKravPaaSvieSmerteGodtgoerelseField),
    tidligereSsMax: readEo(view, eoTidligereSsMaxField),
    eoNummer: readEo(view, eoNummerField),
  });
const tafSektionAktiv = (view: CanonicalView): boolean =>
  erTabtArbejdsfortjenesteSektionAktiv({ kravPaaTabtArbejdsfortjeneste: readEo(view, eoKravPaaTabtArbejdsfortjenesteField) });
// Enheden læser hele lønindkomsttræet, og reglen kaldes for hver TAF-række; svaret huskes derfor pr. view,
// som er bundet til én uændrelig inputtilstand. `memoizeRelevancePerView` – ikke et rå `WeakMap` – så et svar,
// der byggede på afvist råtekst (fx en afvist slutdato), også ved et cache-hit vurderes som `ubestemt`.
const tafLoseFeriedageRelevant = memoizeRelevancePerView((view) => erTafLoseFeriedageRelevant({
  kravPaaTabtArbejdsfortjeneste: readEo(view, eoKravPaaTabtArbejdsfortjenesteField),
  beregnesUdFra: readEo(view, eoBeregnesUdFraField),
  tafBeregningsperiodeFra: readEo(view, eoTafBeregningsperiodeFraField),
  tafBeregningsperiodeTil: readEo(view, eoTafBeregningsperiodeTilField),
  loenindkomstAnsaettelsesforhold: readTafBeregningsenhedEmployments(view),
}));
// Beregningsgrundlagets grene. Enheden for ferie/løse dage læser hele lønindkomsttræet og huskes
// pr. view som TAF-rækkernes løse feriedage ovenfor.
const beregningsperiodeInputRelevant = (view: CanonicalView): boolean =>
  erBeregningsperiodeInputRelevant({
    kravPaaTabtArbejdsfortjeneste: readEo(view, eoKravPaaTabtArbejdsfortjenesteField),
    beregnesUdFra: readEo(view, eoBeregnesUdFraField),
  });
const beregningsperiodeFerieRelevant = memoizeRelevancePerView((view) => erBeregningsperiodeFerieRelevant({
  kravPaaTabtArbejdsfortjeneste: readEo(view, eoKravPaaTabtArbejdsfortjenesteField),
  beregnesUdFra: readEo(view, eoBeregnesUdFraField),
  tafBeregningsperiodeFra: readEo(view, eoTafBeregningsperiodeFraField),
  tafBeregningsperiodeTil: readEo(view, eoTafBeregningsperiodeTilField),
  loenindkomstAnsaettelsesforhold: readTafBeregningsenhedEmployments(view),
}));
const oevrigtFravaerRelevant = (view: CanonicalView): boolean =>
  erOevrigtFravaerRelevant({
    kravPaaTabtArbejdsfortjeneste: readEo(view, eoKravPaaTabtArbejdsfortjenesteField),
    beregnesUdFra: readEo(view, eoBeregnesUdFraField),
    oevrigtFravaerUdenLoen: readEo(view, eoOevrigtFravaerUdenLoenField),
  });
const angivetLoenGrenRelevant = (gren: 'Angivet månedsløn' | 'Angivet dagsløn') => (view: CanonicalView): boolean =>
  erAngivetLoenGrenRelevant({
    kravPaaTabtArbejdsfortjeneste: readEo(view, eoKravPaaTabtArbejdsfortjenesteField),
    beregnesUdFra: readEo(view, eoBeregnesUdFraField),
  }, gren);
const maanedsloenVedDelvisRelevant = (view: CanonicalView): boolean =>
  erMaanedsloenVedDelvisRelevant({
    kravPaaTabtArbejdsfortjeneste: readEo(view, eoKravPaaTabtArbejdsfortjenesteField),
    beregnesUdFra: readEo(view, eoBeregnesUdFraField),
    tafPerioder: view.listEntityIds(eoTafPerioderCollection.template as CollectionRef)
      .map((rowId) => ({ tilstand: view.readCanonical(eoTafPeriodeTilstandField.bind(rowId)) })),
  });
const oevrigeKravSektionAktiv = (view: CanonicalView): boolean =>
  erOevrigeKravSektionAktiv({ kravPaaOevrigeErstatningskrav: readEo(view, eoKravPaaOevrigeErstatningskravField) });
const varigeMenAfgoerelseAktiv = (view: CanonicalView): boolean =>
  erVarigeMenAfgoerelseAktiv({ varigeMenAfgorelse: readEo(view, eoVarigeMenAfgorelseField) });
const midlertidigtEetAfgoerelseAktiv = (view: CanonicalView): boolean =>
  erMidlertidigtEETAfgoerelseAktiv({ midlertidigtEETAfgorelse: readEo(view, eoMidlertidigtEETAfgorelseField) });
const endeligtEetAfgoerelseAktiv = (view: CanonicalView): boolean =>
  erEndeligtEETAfgoerelseAktiv({ endeligtEETAfgorelse: readEo(view, eoEndeligtEETAfgorelseField) });
const eetKlageRelevant = (view: CanonicalView): boolean =>
  erEETKlageRelevant({
    midlertidigtEETAfgorelse: readEo(view, eoMidlertidigtEETAfgorelseField),
    endeligtEETAfgorelse: readEo(view, eoEndeligtEETAfgorelseField),
  });
const bilagsnumreRelevant = (view: CanonicalView): boolean =>
  erBilagsnumreRelevant({ visBilagsnumre: readEo(view, eoVisBilagsnumreField) });

// ── Base-blok ─────────────────────────────────────────────────────────────────────
// Længderne er kontraktens egne (§4.1: 7 tegn; §4.2: 64 tegn), ikke skønnede.
//
// Labels er feltets SYNLIGE navn (§2.2 via `useFieldLabel`): de er derfor rækkens egen tekst, ikke et
// internt kaldenavn; ellers navngiver oplæsning og fejltekster et felt, brugeren ikke kan finde.
// Hvor det synlige navn er delt over to tekster, er det sammensatte navn det rigtige.
export const eoNummerField = optionalTextField('eoNummer', 'Erstatningsopgørelse nummer', EO_NUMMER_MAX_LENGTH);
// «+ evt.» er rækkens visuelle sammenkædning til nabofeltet, ikke en del af navnet: et felt kan ikke
// hedde «+ evt. ledsagetekst» i en oplæsning eller en fejltekst («'+ evt. ledsagetekst' er ikke angivet»).
export const eoLedsagetekstField = optionalTextField(
  'eoLedsagetekst', 'Ledsagetekst', EO_LEDSAGETEKST_MAX_LENGTH
);
export const eoOpgørelseLavetDenField = dateField(
  'opgørelseLavetDen', 'Opgørelse lavet den',
  dateBounds(skadedatoBoundedSpec(dateRanges_erstatningsopgoerelse.opgoerelse)),
);
export const eoIndsaetUdkastStempelField = requiredJaNejField('indsaetUdkastStempel', 'Indsæt udkast-stempel', 'Nej');
// «Vedrører perioden» er et skalar-dato-par. Kronologien bor på descriptoren som alle andre regler:
// rækkeoversigten (`buildEoErstatningsopgoerelseRows`) læser udelukkende core-feltissues, så en regel uden
// for descriptoren ville lade fra > til stå med normal formatering i oversigten.
const vedroererPeriodePair: DatePairBinding = {
  fra: () => eoVedroererPeriodeFraField,
  til: () => eoVedroererPeriodeTilField,
};
// Grænserne clampes bevidst IKKE mod modparten (jf. `dateOrderValidators.ts`): gjorde de det, ville
// bounds-reglen spise kronologireglen, og beskeden ville skifte til en intervaltekst, der ikke nævner
// den modgående dato. Kronologien ejes af `dateOrderValidator`, den ydre ramme af `dateBounds`.
//
// Begge periodefelter bruger `skadedatoBoundedSpec` som fladens øvrige otte datoer. En ren statisk ramme
// (1-1-2005 … 31-12 ét år frem) ville lade en periode otte år FØR sagens egen skade afslutte canonical uden
// nogen reaktion – og perioden afgrænser samtlige krav. Specen bærer
// samtidig erhvervssygdoms-reglen (anmeldelsesdato minus 5 år), så den ydre ramme ikke skal gentages her.
export const eoVedroererPeriodeFraField = dateField(
  'vedroererPeriodeFra', 'Vedrører periode fra',
  dateBounds(
    skadedatoBoundedSpec({
      fallbackMin: dateRanges_erstatningsopgoerelse.periodeFra.min,
      get max() { return dateRanges_erstatningsopgoerelse.periodeFra.fallbackMax; },
    }),
    [dateOrderValidator('fra', vedroererPeriodePair)],
  ),
);
export const eoVedroererPeriodeTilField = dateField(
  'vedroererPeriodeTil', 'Vedrører periode til',
  dateBounds(
    skadedatoBoundedSpec({
      fallbackMin: dateRanges_erstatningsopgoerelse.periodeTil.fallbackMin,
      get max() { return dateRanges_erstatningsopgoerelse.periodeTil.max; },
    }),
    [dateOrderValidator('til', vedroererPeriodePair)],
  ),
);
export const eoRevideretOpgoerelseField = requiredJaNejField('revideretOpgoerelse', 'Revideret opgørelse', 'Nej');
// Hører til Offentlige ydelser-fanen og dermed til TAF-kravet (se `offentligeYdelserDates`).
export const eoMidlertidigtEetFraEetSidenField = requiredJaNejField('midlertidigtEetFraEetSiden', EO_MIDLERTIDIGT_EET_FRA_EET_SIDEN_LABEL, 'Nej', whenEo(tafSektionAktiv));
export const eoRegulerOffentligeYdelserField = requiredJaNejField('regulerOffentligeYdelser', 'Regulér offentlige ydelser', 'Ja');

export const eoForligAnsvarsgradProcentField: FieldDescriptor<number | undefined> = defineStructuralField<number | undefined>({
  id: 'eo.forligAnsvarsgradProcent',
  template: { section: S, path: [], field: 'forligAnsvarsgradProcent' },
  // Decimaler SKAL kunne indtastes (12,5 % er et virkeligt forlig), men visningen må ikke påstå en
  // præcision, brugeren ikke har givet: `50` vises som «50», `12,5` som «12,5».
  codec: createPercentFieldCodec(
    { allowNegative: false, allowDecimals: true },
    { trimTrailingDecimals: true }
  ),
  emptyValue: undefined,
  isEmpty: isUndefined,
  // Rækkens synlige navn er sammensat: «Forlig om ansvarsgrad» + «Procent». Parentesformen «(%)» bruges
  // bevidst ikke; ingen tekst på skærmen bruger den.
  label: 'Forlig om ansvarsgrad, procent',
  controlKind: 'text',
  createEmptySection: createEmptyErstatningsopgoerelseSection,
  validators: [percentBoundsValidator('eo.forligAnsvarsgradProcent.bounds', {
    minValue: 1,
    maxValue: 100,
    allowDecimals: true,
    // Grænseteksten følger feltets egen visningsform: uden den lyder den «mellem 1,00 og 100,00» og får
    // decimalerne til at se påkrævede ud (samme regel som EET's %-tekster).
    message: 'Procent skal være mellem 1 og 100',
  }), (value, _field, view) => {
    const message = evaluateForligAnsvarsgradRules({
      forligAnsvarsgradProcent: value,
      forligAnsvarsgradBroek: view.readCanonical(eoForligAnsvarsgradBroekField.bind()),
      forligDato: view.readCanonical(eoForligDatoField.bind()),
    }).beggeUdfyldtFejl;
    return message === undefined ? undefined : { reason: 'rule', code: 'eo.forlig.beggeUdfyldt', message };
  }],
});

// Brøk-controllen bruges med standard-props; schematypen forbliver optionalString (tom brøk = undefined).
export const eoForligAnsvarsgradBroekField: FieldDescriptor<string | undefined> = defineStructuralField<string | undefined>({
  id: 'eo.forligAnsvarsgradBroek',
  template: { section: S, path: [], field: 'forligAnsvarsgradBroek' },
  codec: createFractionFieldCodec({
    maxDigits: DEFAULT_FRACTION_MAX_DIGITS,
    allowNegative: false,
    allowZeroNumerator: false,
    canonicalizeOnCommit: false,
    requireIntegerFraction: false,
  }),
  emptyValue: undefined,
  isEmpty: isUndefined,
  label: 'Forlig om ansvarsgrad, brøk',
  controlKind: 'text',
  createEmptySection: createEmptyErstatningsopgoerelseSection,
  validators: [(value, _field, view) => {
    const forligAnsvarsgradProcent = view.readCanonical(eoForligAnsvarsgradProcentField.bind());
    const rulesMessage = evaluateForligAnsvarsgradRules({
      forligAnsvarsgradProcent,
      forligAnsvarsgradBroek: value,
      forligDato: view.readCanonical(eoForligDatoField.bind()),
    }).beggeUdfyldtFejl;
    if (rulesMessage !== undefined) {
      return { reason: 'rule', code: 'eo.forlig.beggeUdfyldt', message: rulesMessage };
    }
    const evaluation = evaluateForligsgrad({ forligAnsvarsgradProcent, forligAnsvarsgradBroek: value });
    if (evaluation.status !== 'invalid') return undefined;
    // Under 1 % er en domænegrænse som procentfeltets 1–100: værdien committes og bevares,
    // feltet bliver rødt og blokerer – også for en ældre .eo-fil, der loades med fx 1/200.
    if (evaluation.reason === 'broekUnderMinimum') {
      return { reason: 'bounds', code: 'eo.forligAnsvarsgradBroek.bounds', message: evaluation.message };
    }
    return evaluation.reason === 'broek'
      ? { reason: 'rule', code: 'eo.forlig.broek', message: evaluation.message }
      : undefined;
  }],
});

const forligDatoBoundsSpec = skadedatoBoundedSpec(dateRanges_erstatningsopgoerelse.forligDato);
const forligDatoBounds = dateBounds(forligDatoBoundsSpec);

export const eoForligDatoField: FieldDescriptor<ISODateString | undefined> = defineStructuralField<ISODateString | undefined>({
  id: 'eo.forligDato',
  template: { section: S, path: [], field: 'forligDato' },
  codec: createDateFieldCodec({ twoDigitYearPolicy: 'infer' }),
  emptyValue: undefined,
  isEmpty: isUndefined,
  label: 'Forligsdato',
  controlKind: 'text',
  createEmptySection: createEmptyErstatningsopgoerelseSection,
  // Bounds deler spec med de øvrige EO-datoer; ansvarsgrad-reglen er feltets egen. Forrangen er bounds
  // FØRST, ansvarsgrad-reglen derefter: en dato uden for intervallet når aldrig ansvarsgrad-kontrollen.
  // `forligDatoBounds` holder erklæringen og bounds-validatoren samlet, mens den feltlokale regel tilføjes
  // efter den.
  ...forligDatoBounds,
  validators: [
    ...forligDatoBounds.validators,
    (value, _field, view) => {
      if (value === undefined) return undefined;
      const message = evaluateForligAnsvarsgradRules({
        forligAnsvarsgradProcent: view.readCanonical(eoForligAnsvarsgradProcentField.bind()),
        forligAnsvarsgradBroek: view.readCanonical(eoForligAnsvarsgradBroekField.bind()),
        forligDato: value,
      }).forligDatoFejl;
      return message === undefined ? undefined : { reason: 'rule', code: 'eo.forligDato.ansvarsgradMangler', message };
    },
  ],
});
export const eoKravPaaOevrigeErstatningskravField = requiredJaNejSkjulField('kravPaaOevrigeErstatningskrav', 'Er der øvrige krav i erstatningsperioden', 'Ja');
// input-field-behavior-contract.md §3.4: «Maksimumlængden er 512 tegn.»
export const eoOffentligeYdelserKommentarerField = optionalTextField(
  'offentligeYdelserKommentarer', 'Kommentarer', COMMENT_TEXT_MAX_LENGTH, true, whenEo(tafSektionAktiv)
);
// Feltet, sektionen og dokumentets overskrift bruger ét navn: «Særlige bemærkninger». «Eventuelle» bevares
// kun som sektionens valgfrihedssignal på indtastningsfladen.
export const eoSaerligeKommentarerField = optionalTextField(
  'saerligeKommentarer', 'Særlige bemærkninger', COMMENT_TEXT_MAX_LENGTH, true
);

export const eoAfsluttesMedField = requiredChoiceField<AfsluttesMed>(
  'erstatningsopgoerelseAfsluttesMed',
  'Erstatningsopgørelse afsluttes med',
  ['Bekræftet godkendt', 'Underskrift-linje', 'Ingen'],
  'Bekræftet godkendt'
);

export const eoBilagIndgaarField = requiredChoiceField<EoBilagLoenindkomstOgOffentligeYdelserIndgaar>(
  'eoBilagLoenindkomstOgOffentligeYdelserIndgaar',
  'Bilag: lønindkomst/off. ydelser indgår',
  ['Alle', 'Perioden'],
  'Perioden',
);

// ── Nested bilagsvalg (eoBilagSelection, 8 booleans) ──────────────────────────────
const bilagToggle = (field: string, label: string, emptyValue: boolean): FieldDescriptor<boolean> =>
  defineStructuralField<boolean>({
    id: `eo.eoBilagSelection.${field}`,
    template: { section: S, path: [{ kind: 'property', name: 'eoBilagSelection' }], field },
    codec: createBooleanFieldCodec(emptyValue),
    emptyValue,
    isEmpty: () => false,
    label,
    controlKind: 'toggle',
    createEmptySection: createEmptyErstatningsopgoerelseSection,
  });

export const eoBilagSelectionOpgoerelseField = bilagToggle('opgoerelse', 'Bilag: opgørelse', true);
export const eoBilagSelectionLoenindkomstField = bilagToggle('loenindkomst', 'Bilag: lønindkomst', true);
export const eoBilagSelectionOffentligeYdelserField = bilagToggle('offentligeYdelser', 'Bilag: offentlige ydelser', true);
export const eoBilagSelectionMidlertidigEetField = bilagToggle('midlertidigEet', 'Bilag: midlertidigt EET', true);
export const eoBilagSelectionShDageField = bilagToggle('shDage', 'Bilag: SH-dage', false);
export const eoBilagSelectionReguleringField = bilagToggle('regulering', 'Bilag: regulering', true);
export const eoBilagSelectionOkSatserField = bilagToggle('okSatser', 'Bilag: OK-satser', true);
export const eoBilagSelectionSygeferiegodtgoerelseField = bilagToggle('sygeferiegodtgoerelse', 'Bilag: sygeferiegodtgørelse', false);

// ── AES afgørelser (skalarer) ─────────────────────────────────────────────────────
export const eoVarigeMenAfgorelseField = requiredJaNejField('varigeMenAfgorelse', 'Varige mén-afgørelse', 'Nej');
// De fem AES-datoer og differencekravsdatoen deler grænseformen «tidligst skadedatoen, senest <max>».
// Uden validator kan datoer før skadedatoen – og efter dags dato – afsluttes canonical og nå hele vejen til
// en aktiv PDF-knap. Kun `max` skiller dem: afgørelsesdatoer kan ikke ligge
// i fremtiden, mens virkningsdatoer kan række et år frem.
//
// Labels er rækkens SYNLIGE tekst; de to «Virkningsdato (hvis forskellig fra afgørelsesdatoen)» er ens på
// skærmen, så deres navn er sammensat med afgørelsen, de hører til. «Fejl og advarsler» og oplæsningen må
// ikke bruge et navn, skærmen ikke skriver (fx «Mén-afgørelsesdato»).
export const eoMenAfgoerelseDatoField = dateField(
  'menAfgoerelseDato', 'Dato for første ménafgørelse',
  dateBounds(skadedatoBoundedSpec(dateRanges_erstatningsopgoerelse.menAfgoerelseDato)),
  whenEo(varigeMenAfgoerelseAktiv),
);
export const eoVerserendeKlageMenField = requiredJaNejField(
  'verserendeKlageMen', 'Verserende klage (mén)', 'Nej', whenEo(varigeMenAfgoerelseAktiv),
);
export const eoMidlertidigtEETAfgorelseField = requiredJaNejField('midlertidigtEETAfgorelse', 'Midlertidigt EET-afgørelse', 'Nej');
export const eoMidlertidigEETAfgoerelseDatoField = dateField(
  'midlertidigEETAfgoerelseDato', 'Dato for første midlertidige erhvervsevnetabsafgørelse',
  dateBounds(skadedatoBoundedSpec(dateRanges_erstatningsopgoerelse.midlertidigEETAfgoerelseDato)),
  whenEo(midlertidigtEetAfgoerelseAktiv),
);
export const eoMidlertidigEETVirkningsdatoField = dateField(
  'midlertidigEETVirkningsdato', 'Virkningsdato for den midlertidige afgørelse',
  dateBounds(skadedatoBoundedSpec(dateRanges_erstatningsopgoerelse.midlertidigEETVirkningsdato)),
  whenEo(midlertidigtEetAfgoerelseAktiv),
);
export const eoEndeligtEETAfgorelseField = requiredJaNejField('endeligtEETAfgorelse', 'Endeligt EET-afgørelse', 'Nej');
export const eoEndeligEETAfgoerelseDatoField = dateField(
  'endeligEETAfgoerelseDato', 'Dato for endelig erhvervsevnetabsafgørelse',
  dateBounds(skadedatoBoundedSpec(dateRanges_erstatningsopgoerelse.endeligEETAfgoerelseDato)),
  whenEo(endeligtEetAfgoerelseAktiv),
);
export const eoEndeligEETVirkningsdatoField = dateField(
  'endeligEETVirkningsdato', 'Virkningsdato for den endelige afgørelse',
  dateBounds(skadedatoBoundedSpec(dateRanges_erstatningsopgoerelse.endeligEETVirkningsdato)),
  whenEo(endeligtEetAfgoerelseAktiv),
);
export const eoVerserendeKlageEetField = requiredJaNejField(
  'verserendeKlageEet', 'Verserende klage (EET)', 'Nej', whenEo(eetKlageRelevant),
);
export const eoDifferencekravDatoField = dateField(
  'differencekravDato', 'Evt. differencekrav opgjort per',
  dateBounds(skadedatoBoundedSpec(dateRanges_erstatningsopgoerelse.differencekravDato)),
);

// ── Svie/smerte (skalarer) ──────────────────────────────────────────────────────
export const eoKravPaaSvieSmerteGodtgoerelseField = requiredJaNejSkjulField('kravPaaSvieSmerteGodtgoerelse', 'Er der krav på svie- og smertegodtgørelse i erstatningsperioden', 'Ja');
export const eoSvieSmerteHelbredsstatusField = choiceField<Helbredsstatus>(
  'svieSmerteHelbredsstatus', 'Helbredsforhold', ['Sygemeldt', 'Delvist Sygemeldt', 'Raskmeldt'],
);
export const eoTidligereSsMaxField = requiredJaNejField(
  'tidligereSsMax', 'Tidligere svie/smerte-max nået', 'Nej', whenEo(svieSmerteTidligereMaxRelevant),
);
/**
 * Satsårets loft: indeværende år eller det seneste år med fulde svie/smerte-satser, hvis det ligger senere.
 *
 * «Indsæt årstal» vælger satsåret én måned efter opgørelsesdatoen. I december med næste års satser
 * indlagt giver knappen derfor et år efter indeværende år. Bevidst valg: feltet følger satsdækningen. Loftet kan kun hæves, så ingen gemt værdi bliver ny rød.
 */
const resolveSvieSmerteSatserAarMax = (): number =>
  Math.max(getCurrentYear(), findLatestSvieSmerteSatsAarAtOrBefore(Number.POSITIVE_INFINITY) ?? getCurrentYear());

// Årsfelt: tocifrede år infereres; MIN_SVIESMERTE_YEAR..resolveSvieSmerteSatserAarMax er det afledte bounds-issue.
export const eoSvieSmerteSatserAarField = defineStructuralField<number | undefined>({
  id: 'eo.svieSmerteSatserAar',
  template: { section: S, path: [], field: 'svieSmerteSatserAar' },
  codec: createYearFieldCodec({ twoDigitYearPolicy: 'infer', minYear: MIN_SVIESMERTE_YEAR, maxYear: resolveSvieSmerteSatserAarMax() }),
  emptyValue: undefined,
  isEmpty: isUndefined,
  label: 'Hvilket års svie/smerte-satser lægges til grund?',
  controlKind: 'text',
  createEmptySection: createEmptyErstatningsopgoerelseSection,
  validators: [yearBoundsValidator('eo.svieSmerteSatserAar.bounds', MIN_SVIESMERTE_YEAR, resolveSvieSmerteSatserAarMax)],
  relevance: whenEo(svieSmertePeriodeInputRelevant),
});
export const eoSvieSmerteDelvisSygemeldingSatsField = requiredChoiceField<SvieSmerteDelvisSygemeldingSats>(
  'svieSmerteDelvisSygemeldingSats', 'Svie/smerte-sats ved delvis sygemelding', ['fuld', 'halv'], 'halv',
  'choice', whenEo(svieSmertePeriodeInputRelevant),
);
// Tidligere PERIODER opgøres; hvad der faktisk blev betalt for dem er uden betydning, fordi beløbet
// fradrages i MAKSIMUM (svieSmerteEngine: restPlads = max - tidligere). Derfor "opgjort", ikke
// "udbetalt" – label, advarsel og dokument bruger samme ord om samme tal.
export const eoSvieSmerteTidligereTotalField = amountField(
  'svieSmerteTidligereTotal', 'Svie/smerte opgjort i tidligere erstatningsopgørelser', whenEo(svieSmerteTidligereTotalRelevant),
);
// Den AKTUELLE periode er den omvendte regel: kun det faktisk betalte tæller, fordi beløbet
// fradrages i det opgjorte krav for perioden (svieSmerteEngine: beloeb - allerede).
export const eoSvieSmerteAktuelPeriodeField = amountField(
  'svieSmerteAktuelPeriode', 'Evt. allerede modtaget svie/smerte for nuværende erstatningsperiode', whenEo(svieSmertePeriodeInputRelevant),
);

// ── TAF (skalarer) ──────────────────────────────────────────────────────────────
export const eoKravPaaTabtArbejdsfortjenesteField = requiredJaNejSkjulField('kravPaaTabtArbejdsfortjeneste', 'Krav på tabt arbejdsfortjeneste', 'Ja');
export const eoTafArbejdsstatusField = choiceField<Arbejdsstatus>('tafArbejdsstatus', 'Arbejdssituation', [
  'Uarbejdsdygtig', 'Delvist raskmeldt', 'Fuldt arbejdsdygtig', 'Fleksjob', 'Revalidering', 'Uddannelse',
  'Førtidspension', 'Seniorpension', 'Folkepension', 'Efterløn', 'Kontanthjælp',
]);
// Uden en kendt domæneregel: systemets ydre ramme. Den fanger et forkert århundrede uden at påstå en
// juridisk grænse, feltet ikke har.
export const eoSidsteDagAnsaettelsesforholdField = dateField(
  'sidsteDagAnsaettelsesforhold', 'Sidste dag i ansættelsesforhold', dateBounds(systemrammeSpec),
);
// Skærmens tekst, som svie/smertes tvillingefelt: «Tidligere modtaget TAF» kan læses som tidligere
// opgørelser, som feltet netop ikke handler om.
export const eoTidligereModtagetTafField = amountField(
  'tidligereModtagetTaf',
  'Evt. allerede modtaget tabt arbejdsfortjeneste for nuværende erstatningsperiode',
  whenEo(tafSektionAktiv),
);

// ── Indtægt før skaden (skalarer, fanen lønindkomst) ──────────────────────────────
// Labels er skærmens tekst: oplæsning og fejltekster må ikke navngive felter, brugeren ikke kan genfinde.
export const eoKomprimerBeregningField = requiredJaNejField('komprimerBeregningEfterFoersteOpgoerelse', 'Skjul beregning efter første opgørelse', 'Ja');
export const eoBeregnesUdFraField = requiredChoiceField<Beregningsmetode>(
  'beregnesUdFra', 'Beregnes ud fra', ['Beregningsperiode', 'Angivet månedsløn', 'Angivet dagsløn'], 'Beregningsperiode',
);
// Beregningsperioden er ligeledes et dato-par. Den vises kun med TAF-sektionen aktiv, og uden TAF er den ikke
// udfyldt: ellers spærrer en rød dato dér hele opgørelsen – også svie/smerte – fra et afsnit, der ikke står på
// skærmen, og lønindkomst-bilaget slår overenskomstsatser op på dens slutdato.
const tafBeregningsperiodePair: DatePairBinding = {
  fra: () => eoTafBeregningsperiodeFraField,
  til: () => eoTafBeregningsperiodeTilField,
};
const BEREGNINGSPERIODE_LABEL = 'Periode til beregning af før-løn';
export const eoTafBeregningsperiodeFraField = dateField(
  'tafBeregningsperiodeFra', `${BEREGNINGSPERIODE_LABEL}, fra`,
  // Perioden kan ikke starte før skadelidtes fødsel; til-datoen følger af datoordenen.
  dateBounds(withSkadelidtesFoedselsdatoMin(systemrammeRelationalSpec), [dateOrderValidator('fra', tafBeregningsperiodePair)]),
  whenEo(beregningsperiodeInputRelevant),
);
export const eoTafBeregningsperiodeTilField = dateField(
  'tafBeregningsperiodeTil', `${BEREGNINGSPERIODE_LABEL}, til`,
  dateBounds(systemrammeRelationalSpec, [dateOrderValidator('til', tafBeregningsperiodePair)]),
  whenEo(beregningsperiodeInputRelevant),
);

/**
 * Dagfelternes faste loft (beregningsgrundlaget og SFGG-referenceperiodens fraværsdage). Feltet bærer det selv
 * med validatorens ordlyd; stod det kun i validatoren, ville det spærre uden rød celle. Den skarpere
 * grænse – at der skal være noget af perioden tilbage – afhænger af perioden og de andre fradrag og projekteres
 * derfor i `beregningsgrundlagFradragRules.ts` (SFGG: i validatoren mod referenceperiodens dage).
 */
const DAGANTAL_MAX = 366;
/** Cifferloftet følger loftet (§2.8): det fjerde ciffer kan ikke tastes. */
const DAGANTAL_MAX_DIGITS = digitsRequiredFor(DAGANTAL_MAX);
const dagAntalValidators = (field: string): readonly FieldValidator<number | undefined>[] => [
  integerBoundsValidator(`eo.${field}.bounds`, 0, undefined),
  (value) => value === undefined || value <= DAGANTAL_MAX
    ? undefined
    : {
      reason: 'bounds',
      code: `eo.${field}.bounds`,
      message: `Antal dage skal være mellem 0 og ${DAGANTAL_MAX}`,
    },
];

// «Løse ferie-/feriefridage» er det faglige navn for dagene – samme navn som TAF-tabellens kolonne. Skjult i
// måneder; se `erBeregningsperiodeFerieRelevant`.
export const eoUspecificeredeFerieFridageField = integerField(
  'uspecificeredeFerieFridage', 'Løse ferie-/feriefridage',
  dagAntalValidators('uspecificeredeFerieFridage'),
  whenEo(beregningsperiodeFerieRelevant),
  DAGANTAL_MAX_DIGITS,
);
export const eoOevrigtFravaerUdenLoenField = requiredJaNejField(
  'oevrigtFravaerUdenLoen', 'Øvrigt fravær uden løn', 'Nej', whenEo(beregningsperiodeInputRelevant),
);
export const eoOevrigeFravaersdageField = integerField(
  'oevrigeFravaersdage', 'Antal fraværsdage (mandag-fredag)',
  dagAntalValidators('oevrigeFravaersdage'),
  whenEo(oevrigtFravaerRelevant),
  DAGANTAL_MAX_DIGITS,
);
export const eoOevrigeFravaersdageBeskrivelseField = optionalTextField(
  'oevrigeFravaersdageBeskrivelse', 'Årsag til fravær', SHORT_TEXT_MAX_LENGTH, false, whenEo(oevrigtFravaerRelevant),
);

// Et beløb på 0 kr. er et grundlag på 0, som beregningen ikke kan bruge. Bevidst valg: rød ring frem for at
// opgøre kravet til 0 kr.
export const eoMaanedsloenenUdgoerField = amountField(
  'maanedsloenenUdgoer', 'Månedslønnen udgør', whenEo(angivetLoenGrenRelevant('Angivet månedsløn')),
  'Månedslønnen',
);
export const eoMaanedsloenenVedDelvisUarbejdsdygtighedUdgoerField = amountField(
  'maanedsloenenVedDelvisUarbejdsdygtighedUdgoer', 'Månedslønnen ved delvis uarbejdsdygtighed udgør',
  whenEo(maanedsloenVedDelvisRelevant), 'Månedslønnen',
);
export const eoDagsloenenUdgoerField = amountField(
  'dagsloenenUdgoer', 'Dagslønnen udgør', whenEo(angivetLoenGrenRelevant('Angivet dagsløn')),
  'Dagslønnen',
);

/**
 * Datoen for det angivne beløb kan ikke ligge efter dags dato: et beløb kan ikke afspejle en løn, der endnu
 * ikke er udbetalt.
 */
const angivetLoenDatoSpec: DateBoundsSpec = systemrammeTilDagsDatoSpec;
// De to sæt felter har ordret samme tekst på skærmen; kun den aktive gren er relevant. Labelen er
// skærmens tekst uden den visuelle tankestreg.
export const eoAngivetMaanedsloenBaseretPaaField = optionalTextField(
  'angivetMaanedsloenBaseretPaa', 'Baseret på', SHORT_TEXT_MAX_LENGTH, false,
  whenEo(angivetLoenGrenRelevant('Angivet månedsløn')),
);
export const eoAngivetMaanedsloenOpreguleresFraDatoField = dateField(
  'angivetMaanedsloenOpreguleresFraDato', 'Det angivne beløb afspejler månedslønnen per dato',
  dateBounds(angivetLoenDatoSpec), whenEo(angivetLoenGrenRelevant('Angivet månedsløn')),
);
export const eoAngivetDagsloenBaseretPaaField = optionalTextField(
  'angivetDagsloenBaseretPaa', 'Baseret på', SHORT_TEXT_MAX_LENGTH, false,
  whenEo(angivetLoenGrenRelevant('Angivet dagsløn')),
);
export const eoAngivetDagsloenOpreguleresFraDatoField = dateField(
  'angivetDagsloenOpreguleresFraDato', 'Det angivne beløb afspejler dagslønnen per dato',
  dateBounds(angivetLoenDatoSpec), whenEo(angivetLoenGrenRelevant('Angivet dagsløn')),
);

// ── Bilagsnumre (skalarer) ────────────────────────────────────────────────────────
// Alle syv har `BILAGSNUMMER_MAX_LENGTH` og ikke den generelle korttekst-kategori: felterne er 130 px
// brede og centrerede, så et 60-tegns loft ville tillade en værdi, brugeren kun kan se midten af.
export const eoVisBilagsnumreField = requiredJaNejField('visBilagsnumre', 'Vis bilagsnumre', 'Nej');
export const eoBilagsnumreMenAfgoerelseField = optionalTextField('bilagsnumreMenAfgoerelse', 'Bilagsnr. mén-afgørelse', BILAGSNUMMER_MAX_LENGTH, false, whenEo(bilagsnumreRelevant));
export const eoBilagsnumreEetAfgoerelserField = optionalTextField('bilagsnumreEetAfgoerelser', 'Bilagsnr. EET-afgørelser', BILAGSNUMMER_MAX_LENGTH, false, whenEo(bilagsnumreRelevant));
export const eoBilagsnumreSvieSmerteDokumentationField = optionalTextField('bilagsnumreSvieSmerteDokumentation', 'Bilagsnr. svie/smerte-dokumentation', BILAGSNUMMER_MAX_LENGTH, false, whenEo(bilagsnumreRelevant));
export const eoBilagsnumreBeregningsgrundlagTafField = optionalTextField('bilagsnumreBeregningsgrundlagTaf', 'Bilagsnr. beregningsgrundlag TAF', BILAGSNUMMER_MAX_LENGTH, false, whenEo(bilagsnumreRelevant));
export const eoBilagsnumreLoenISygeperiodenField = optionalTextField('bilagsnumreLoenISygeperioden', 'Bilagsnr. løn i sygeperioden', BILAGSNUMMER_MAX_LENGTH, false, whenEo(bilagsnumreRelevant));
export const eoBilagsnumreOffentligeYdelserField = optionalTextField('bilagsnumreOffentligeYdelser', 'Bilagsnr. offentlige ydelser', BILAGSNUMMER_MAX_LENGTH, false, whenEo(bilagsnumreRelevant));
export const eoBilagsnumreOevrigeErstatningskravField = optionalTextField('bilagsnumreOevrigeErstatningskrav', 'Bilagsnr. øvrige erstatningskrav', BILAGSNUMMER_MAX_LENGTH, false, whenEo(bilagsnumreRelevant));

// ── Rene top-level samlinger + rækkefelter ─────────────────────────────────────────
const rowTemplate = (collection: string, field: string): FieldAddressTemplate => ({
  section: S, path: [{ kind: 'entity', collection }], field,
});

const rowDate = (
  collection: string,
  field: string,
  label: string,
  bounds: DateFieldBounds,
  relevance?: RelevanceRule<ISODateString | undefined>,
): FieldDescriptor<ISODateString | undefined> =>
  defineStructuralField<ISODateString | undefined>({
    id: `eo.${collection}.${field}`,
    template: rowTemplate(collection, field),
    codec: createDateFieldCodec({ twoDigitYearPolicy: 'infer' }),
    emptyValue: undefined,
    isEmpty: isUndefined,
    label,
    controlKind: 'text',
    createEmptySection: createEmptyErstatningsopgoerelseSection,
    ...bounds,
    ...(relevance === undefined ? {} : { relevance }),
  });

/**
 * Bygger fra/til-parret for en rækkekollektion som ÉN enhed.
 *
 * Parret dannes samlet, fordi de to halvdele refererer hinanden: registreres de hver for sig, kan et
 * kaldssted glemme den ene validator, og kronologien ville da kun være markeret fra den ene side –
 * præcis den halve dækning, fundet handler om. `rowIdOf` binder modparten i SAMME række.
 */
const rowDatePair = (
  collection: string,
  fraField: string,
  tilField: string,
  fraLabel: string,
  tilLabel: string,
  specs: Readonly<{ fra: DateBoundsSpec; til: DateBoundsSpec }>,
  relevance?: RelevanceRule<ISODateString | undefined>,
): Readonly<{
  fra: FieldDescriptor<ISODateString | undefined>;
  til: FieldDescriptor<ISODateString | undefined>;
}> => {
  const rowIdOf = <T>(field: FieldRef<T>): string =>
    entityIdForCollection(field.address, collection, field.descriptor.id);
  const pair: DatePairBinding = {
    fra: () => fra,
    til: () => til,
    bindIds: (field) => [rowIdOf(field)],
  };
  const fra = rowDate(collection, fraField, fraLabel, dateBounds(specs.fra, [dateOrderValidator('fra', pair)]), relevance);
  const til = rowDate(collection, tilField, tilLabel, dateBounds(specs.til, [dateOrderValidator('til', pair)]), relevance);
  return { fra, til };
};

const topLevelCollection = <TEntity extends Readonly<Record<string, unknown>>>(
  collection: string,
  isEntityEmpty?: (entity: TEntity, index: number) => boolean
) =>
  defineStructuralCollection<TEntity>({
    id: `eo.${collection}`,
    template: { section: S, path: [], collection },
    createEmptySection: createEmptyErstatningsopgoerelseSection,
    ...(isEntityEmpty === undefined ? {} : { isEntityEmpty }),
  });

// tafPerioder
export const eoTafPerioderCollection = topLevelCollection<TafPeriodeRow>('tafPerioder', isTafRowEmpty);
// TAF-periodernes min = skadedato bor på descriptoren: rækkeevaluerings-motoren producerer kun et
// kolonne-hint uden feltadresse, så teksten ville stå i "Fejl og advarsler", mens cellen aldrig blev rød.
const tafPeriodeDates = rowDatePair('tafPerioder', 'fra', 'til', 'Fra o.m.', 'Til o.m.', {
  fra: skadedatoBoundedSpec({
    fallbackMin: dateRanges_erstatningsopgoerelse.tabelTAFFra.fallbackMin,
    // Bevar getterens dagsaktuelle grænse, også når kataloget overlever et årsskifte.
    get max() { return dateRanges_erstatningsopgoerelse.tabelTAFFra.fallbackMax; },
  }, { issuePriority: 'context' }),
  til: skadedatoBoundedSpec({
    fallbackMin: dateRanges_erstatningsopgoerelse.tabelTAFTil.fallbackMin,
    get max() { return dateRanges_erstatningsopgoerelse.tabelTAFTil.fallbackMax; },
  }, { issuePriority: 'context' }),
}, whenEo(tafSektionAktiv));
export const eoTafPeriodeFraField = tafPeriodeDates.fra;
export const eoTafPeriodeTilField = tafPeriodeDates.til;
export const eoTafPeriodeTilstandField = defineStructuralField<TafTilstand | undefined>({
  id: 'eo.tafPerioder.tilstand',
  template: rowTemplate('tafPerioder', 'tilstand'),
  codec: createChoiceFieldCodec<TafTilstand>(tafTilstandEnum.options),
  emptyValue: undefined,
  isEmpty: isUndefined,
  label: 'Tilstand',
  controlKind: 'choice',
  createEmptySection: createEmptyErstatningsopgoerelseSection,
  relevance: whenEo(tafSektionAktiv),
});
export const eoTafPeriodeLoseFeriedageField = defineStructuralField<number | undefined>({
  id: 'eo.tafPerioder.loseFeriedage',
  template: rowTemplate('tafPerioder', 'loseFeriedage'),
  codec: createIntegerFieldCodec({
    allowNegative: false,
    maxDigits: UNBOUNDED_DAY_COUNT_MAX_DIGITS,
  }),
  emptyValue: undefined,
  isEmpty: isUndefined,
  // Kolonnens tekst: dagene kan være både feriedage og feriefridage.
  label: 'Løse ferie-/feriefridage',
  controlKind: 'text',
  createEmptySection: createEmptyErstatningsopgoerelseSection,
  validators: [integerBoundsValidator('eo.tafPerioder.loseFeriedage.bounds', 0, undefined)],
  // Skjult, når TAF opgøres i måneder; se `erTafLoseFeriedageRelevant`.
  relevance: whenEo(tafLoseFeriedageRelevant),
});

// ferieperioder
export const eoFerieperioderCollection = topLevelCollection<FerieperiodeRow>('ferieperioder', isFerieRowEmpty);
// Ferieperioderne er erklæret `unconstrained` i konfigurationen (optjeningsår kan ligge før skaden), så de
// får systemets ydre ramme frem for en skadedato-grænse – nok til at fange et forkert århundrede.
const ferieperiodeDates = rowDatePair('ferieperioder', 'fra', 'til', 'Fra o.m.', 'Til o.m.', {
  fra: systemrammeRelationalSpec,
  til: systemrammeRelationalSpec,
}, whenEo(tafSektionAktiv));
export const eoFerieperiodeFraField = ferieperiodeDates.fra;
export const eoFerieperiodeTilField = ferieperiodeDates.til;

// fravaerPerioder (samme rækkeform som ferieperioder)
export const eoFravaerPerioderCollection = topLevelCollection<FerieperiodeRow>('fravaerPerioder', isFerieRowEmpty);
// Skjult i måneder og uden for en beregningsperiode; se `erBeregningsperiodeFerieRelevant`.
const fravaerPeriodeDates = rowDatePair('fravaerPerioder', 'fra', 'til', 'Fra o.m.', 'Til o.m.', {
  fra: systemrammeRelationalSpec,
  til: systemrammeRelationalSpec,
}, whenEo(beregningsperiodeFerieRelevant));
export const eoFravaerPeriodeFraField = fravaerPeriodeDates.fra;
export const eoFravaerPeriodeTilField = fravaerPeriodeDates.til;

// svieSmertePerioder
export const eoSvieSmertePerioderCollection = topLevelCollection<SvieSmertePeriodeRow>(
  'svieSmertePerioder',
  isSvieSmerteRowEmpty
);
const svieSmertePeriodeDates = rowDatePair('svieSmertePerioder', 'fra', 'til', 'Fra o.m.', 'Til o.m.', {
  // Lad rækkevurderingen se den canonical dato før skadedatoen, så den kan samle grænsefejl og overlap.
  // S/S-grenen gates fortsat af begge røde issues i snapshot-projektionen.
  fra: skadedatoBoundedSpec({
    fallbackMin: dateRanges_erstatningsopgoerelse.tabelSvieSmerteFra.fallbackMin,
    // Et åbent program skal læse den nye dags dato ved næste evaluering efter midnat.
    get max() { return dateRanges_erstatningsopgoerelse.tabelSvieSmerteFra.fallbackMax; },
  }, { issuePriority: 'context' }),
  til: skadedatoBoundedSpec({
    fallbackMin: dateRanges_erstatningsopgoerelse.tabelSvieSmerteTil.fallbackMin,
    get max() { return dateRanges_erstatningsopgoerelse.tabelSvieSmerteTil.max; },
  }, { issuePriority: 'context' }),
}, whenEo(svieSmertePeriodeInputRelevant));
export const eoSvieSmertePeriodeFraField = svieSmertePeriodeDates.fra;
export const eoSvieSmertePeriodeTilField = svieSmertePeriodeDates.til;
export const eoSvieSmertePeriodeTilstandField = defineStructuralField<Tilstand | undefined>({
  id: 'eo.svieSmertePerioder.tilstand',
  template: rowTemplate('svieSmertePerioder', 'tilstand'),
  codec: createChoiceFieldCodec<Tilstand>(['sygemeldt', 'delvist-sygemeldt']),
  emptyValue: undefined,
  isEmpty: isUndefined,
  label: 'Tilstand',
  controlKind: 'choice',
  createEmptySection: createEmptyErstatningsopgoerelseSection,
  relevance: whenEo(svieSmertePeriodeInputRelevant),
});

// oevrigeKravPerioder
export const eoOevrigeKravPerioderCollection = topLevelCollection<OevrigeKravRow>(
  'oevrigeKravPerioder',
  isOevrigeKravRowEmpty
);
// Datoens dynamiske grænser (min=skadedatoMinRule / max=i dag) er en canonical
// bounds-feltvalidator (§1.6). Den krydslæser skadedato og
// skadestype via `view.readCanonical` (ingen recursion – validators læser canonical, ikke issues).
export const eoOevrigeKravDatoField: FieldDescriptor<ISODateString | undefined> = defineStructuralField<ISODateString | undefined>({
  id: 'eo.oevrigeKravPerioder.dato',
  template: rowTemplate('oevrigeKravPerioder', 'dato'),
  codec: createDateFieldCodec({ twoDigitYearPolicy: 'infer' }),
  emptyValue: undefined,
  isEmpty: isUndefined,
  label: 'Dato',
  controlKind: 'text',
  createEmptySection: createEmptyErstatningsopgoerelseSection,
  // Deler skadedato-spec med de øvrige EO-datoer.
  ...dateBounds(skadedatoBoundedSpec(dateRanges_erstatningsopgoerelse.tabelOevrigeKravDato)),
  relevance: whenEo(oevrigeKravSektionAktiv),
});
export const eoOevrigeKravUdgiftTilField = defineStructuralField<string>({
  id: 'eo.oevrigeKravPerioder.udgiftTil',
  template: rowTemplate('oevrigeKravPerioder', 'udgiftTil'),
  codec: createTextFieldCodec({ maxLength: SHORT_TEXT_MAX_LENGTH }),
  emptyValue: '',
  isEmpty: (value) => value === '',
  label: 'Udgift til',
  controlKind: 'text',
  createEmptySection: createEmptyErstatningsopgoerelseSection,
  relevance: whenEo(oevrigeKravSektionAktiv),
});
export const eoOevrigeKravBeloebField = defineStructuralField<AmountValue | undefined>({
  id: 'eo.oevrigeKravPerioder.beloeb',
  template: rowTemplate('oevrigeKravPerioder', 'beloeb'),
  codec: createAmountFieldCodec({ allowNegative: false, allowDecimals: true }),
  emptyValue: undefined,
  isEmpty: isUndefined,
  label: 'Beløb',
  controlKind: 'text',
  createEmptySection: createEmptyErstatningsopgoerelseSection,
  // En udgift på 0 kr. er ikke et krav. Reglen står på feltet, ikke kun i validatoren (`> 0`); ellers tager
  // feltet imod 0 med neutral kant, og opgørelsen spærres af en linje uden link og uden rød celle.
  // Grænsen er EKSKLUSIV, så også et negativt udtryksresultat (`100-200`) får «større end 0 kr.».
  validators: [positiveAmountBoundsValidator('eo.oevrigeKravPerioder.beloeb.bounds')],
  relevance: whenEo(oevrigeKravSektionAktiv),
});

// offentligeYdelserRows (ydelse/tillaeg tillader negative jf. TableAmountInput-default)
export const eoOffentligeYdelserRowsCollection = topLevelCollection<OffentligeYdelserRow>(
  'offentligeYdelserRows',
  isOffentligeYdelserRowEmpty
);
// Ydelsesrækkerne følger sagens ydre ramme – som lønrækkerne, der også kan ligge i beregningsperioden før skaden.
// De må ikke låses til sygedagpengesatsernes dækning: så bliver alle 15 ydelsestyper røde fra satstabellens sidste
// dato, og en sag, hvis TAF-periode når forbi den, kan ikke registrere en eneste ydelse, før satserne er udvidet i
// koden. Kun hjælperens to datofelter er bundet til satsdækningen (`dateRanges_sygedagpengeIndsaettelse`).
//
// Hele fanen hører til kravet på tabt arbejdsfortjeneste: ved TAF «Nej» bruges intet fra den, og en ufærdig række må
// hverken spærre opgørelsen eller trykkes – heller ikke med bilagsvalget «Alle». Relevansen
// står derfor på hvert af fanens felter (rækkerne, midlertidigt-EET-togglen og kommentaren), og fanen viser kun en
// forklaring, så længe der ikke er krav.
const offentligeYdelserDates = rowDatePair(
  'offentligeYdelserRows', 'fraDato', 'tilDato', 'Fra dato', 'Til dato',
  { fra: systemrammeSpec, til: systemrammeSpec },
  whenEo(tafSektionAktiv),
);
export const eoOffentligeYdelserFraDatoField = offentligeYdelserDates.fra;
export const eoOffentligeYdelserTilDatoField = offentligeYdelserDates.til;
const offentligYdelseAmount = (field: string, label: string): FieldDescriptor<AmountValue | undefined> =>
  defineStructuralField<AmountValue | undefined>({
    id: `eo.offentligeYdelserRows.${field}`,
    template: rowTemplate('offentligeYdelserRows', field),
    codec: createAmountFieldCodec({ allowNegative: true, allowDecimals: true }),
    emptyValue: undefined,
    isEmpty: isUndefined,
    label,
    controlKind: 'text',
    createEmptySection: createEmptyErstatningsopgoerelseSection,
    relevance: whenEo(tafSektionAktiv),
  });
export const eoOffentligeYdelserYdelseField = offentligYdelseAmount('ydelse', 'Ydelse');
export const eoOffentligeYdelserTillaegField = offentligYdelseAmount('tillaeg', 'Tillæg');
// ydelsestype er et frit valg fra ydelsestype-kataloget; registreres som fritekst (valgmængden bor i data-laget).
export const eoOffentligeYdelserYdelsestypeField = defineStructuralField<string | undefined>({
  id: 'eo.offentligeYdelserRows.ydelsestype',
  template: rowTemplate('offentligeYdelserRows', 'ydelsestype'),
  // Værdien vælges i en dropdown og skrives canonical; længden er kun et værn mod en TASTET/indsat
  // værdi i en fremtidig fri indtastning. Kataloget bor i data-laget (se kommentaren ovenfor).
  codec: createOptionalTextFieldCodec({ maxLength: SHORT_TEXT_MAX_LENGTH }),
  emptyValue: undefined,
  isEmpty: isUndefined,
  label: 'Ydelsestype',
  controlKind: 'choice',
  createEmptySection: createEmptyErstatningsopgoerelseSection,
  relevance: whenEo(tafSektionAktiv),
  // En `.eo`-fil kan bære en type, kataloget ikke kender (håndrettet fil eller en type, der er fjernet). Rækken
  // tæller ikke med i fradraget; uden en rød celle ville brugeren ikke få det at vide. Værdien bevares og bliver
  // rød, så brugeren vælger en kendt type.
  validators: [(value) => {
    const trimmed = value?.trim() ?? '';
    if (trimmed === '' || resolveYdelsestype(trimmed) !== null) return undefined;
    return {
      reason: 'rule',
      code: 'eo.offentligeYdelserRows.ydelsestype.ukendt',
      message: `Ukendt ydelsestype '${trimmed}' – vælg en ydelsestype`,
    };
  }],
});

// sfggAnsaettelsesforhold – samling med custom entity-id (`ansaettelsesforholdId`).
const SFGG = 'sfggAnsaettelsesforhold';
const sfggEntityIdProps = { [SFGG]: 'ansaettelsesforholdId' } as const;

export const eoSfggAnsaettelsesforholdCollection = defineStructuralCollection<SygeferiegodtgoerelseAnsaettelsesforholdRow>({
  id: 'eo.sfggAnsaettelsesforhold',
  template: { section: S, path: [], collection: SFGG },
  createEmptySection: createEmptyErstatningsopgoerelseSection,
  entityIdProperty: 'ansaettelsesforholdId',
});

/** SFGG-rækkens entity-id – ansættelsesforholdets id, som rækken hører til. */
const sfggEntityIdOf = <T>(field: FieldRef<T>): string => {
  const entity = field.address.path.find(
    (segment) => segment.kind === 'entity' && segment.collection === SFGG
  );
  if (entity?.kind !== 'entity') {
    throw new Error(`EO-feltet ${field.descriptor.id} mangler ${SFGG}-entity`);
  }
  return entity.entityId;
};

/**
 * SFGG-felternes relevans: sektionen vises kun ved TAF-krav «Ja» for et ansættelsesforhold, der var ansat på
 * skadestidspunktet, og hvert felt kun under sin beregningskilde. Står det kun i `SygeferiegodtgoerelseSection`,
 * spærrer en rød referenceperiode bag «Manuelt angivet» opgørelsen uden for skærmen. Prædikatet er det samme, som sektionen viser felterne under (`eoLoenindkomstRelevance.ts`).
 *
 * De styrende felter læses rå; prædikatet tjekker selv deres relevans (sektionen før kilden). En SFGG-række uden
 * ansættelsesforhold vises ingen steder og er derfor irrelevant.
 */
const sfggRelevance = <T>(felt: SfggFelt): RelevanceRule<T> => (field, view) => {
  const employmentId = sfggEntityIdOf(field);
  const employmentExists = view
    .listEntityIds(eoLoenindkomstAnsaettelsesforholdCollection.template as CollectionRef)
    .includes(employmentId);
  const e = eoEmploymentFields;
  return erSfggFeltRelevant(felt, {
    kravPaaTabtArbejdsfortjeneste: readEo(view, eoKravPaaTabtArbejdsfortjenesteField),
    employment: employmentExists
      ? {
        ansatPaaSkadestidspunktet: view.readCanonical(e.ansatPaaSkadestidspunktet.bind(employmentId)),
        harOverenskomst: view.readCanonical(e.harOverenskomst.bind(employmentId)),
        overenskomstId: view.readCanonical(e.overenskomstId.bind(employmentId)),
      }
      : undefined,
    sfggBeregningskilde: view.readCanonical(eoSfggBeregningskildeField.bind(employmentId)),
  });
};

const sfggField = <T>(
  field: string,
  label: string,
  codec: FieldCodec<T>,
  emptyValue: T,
  isEmpty: (value: T) => boolean,
  controlKind: FieldControlKind,
  validators?: readonly FieldValidator<T>[],
  relevance?: RelevanceRule<T>,
): FieldDescriptor<T> =>
  defineStructuralField<T>({
    id: `eo.sfggAnsaettelsesforhold.${field}`,
    template: rowTemplate(SFGG, field),
    codec,
    emptyValue,
    isEmpty,
    label,
    controlKind,
    createEmptySection: createEmptyErstatningsopgoerelseSection,
    entityIdProperties: sfggEntityIdProps,
    ...(validators === undefined ? {} : { validators }),
    ...(relevance === undefined ? {} : { relevance }),
  });

export const eoSfggBeregningskildeField = sfggField<SygeferiegodtgoerelseBeregningskilde | undefined>(
  'sfggBeregningskilde', 'Beregningskilde',
  createChoiceFieldCodec<SygeferiegodtgoerelseBeregningskilde>(['Overenskomst', 'Manuelt angivet', 'Ferieloven', 'Ingen']),
  undefined, isUndefined, 'choice',
);
// SFGG-referenceperioden er også et dato-par og skal derfor bære samme kronologiregel som de øvrige
//. Parret bindes gennem SFGG-samlingens egen entity, ikke `rowDatePair`, fordi rækkerne
// identificeres af `ansaettelsesforholdId` frem for det generiske række-id.
const sfggReferenceperiodePair: DatePairBinding = {
  fra: () => eoSfggReferenceperiodeFraField,
  til: () => eoSfggReferenceperiodeTilField,
  bindIds: (field) => [sfggEntityIdOf(field)],
};
export const eoSfggReferenceperiodeFraField = defineStructuralField<ISODateString | undefined>({
  id: 'eo.sfggAnsaettelsesforhold.sfggReferenceperiodeFra',
  template: rowTemplate(SFGG, 'sfggReferenceperiodeFra'),
  codec: createDateFieldCodec({ twoDigitYearPolicy: 'infer' }),
  emptyValue: undefined, isEmpty: isUndefined, label: 'Referenceperiode, fra', controlKind: 'text',
  createEmptySection: createEmptyErstatningsopgoerelseSection, entityIdProperties: sfggEntityIdProps,
  ...dateBounds(systemrammeSpec, [dateOrderValidator('fra', sfggReferenceperiodePair)]),
  relevance: sfggRelevance('referenceperiode'),
});
export const eoSfggReferenceperiodeTilField = defineStructuralField<ISODateString | undefined>({
  id: 'eo.sfggAnsaettelsesforhold.sfggReferenceperiodeTil',
  template: rowTemplate(SFGG, 'sfggReferenceperiodeTil'),
  codec: createDateFieldCodec({ twoDigitYearPolicy: 'infer' }),
  emptyValue: undefined, isEmpty: isUndefined, label: 'Referenceperiode, til', controlKind: 'text',
  createEmptySection: createEmptyErstatningsopgoerelseSection, entityIdProperties: sfggEntityIdProps,
  ...dateBounds(systemrammeSpec, [dateOrderValidator('til', sfggReferenceperiodePair)]),
  relevance: sfggRelevance('referenceperiode'),
});
// Feltet bærer selv loftet på 366 dage med validatorens ordlyd, som beregningsgrundlagets dagfelter; stod det kun i
// validatoren, ville det spærre uden rød ring – også bag «Manuelt angivet», hvor feltet ikke vises.
export const eoSfggReferenceperiodeFravaersdageUdenLoenField = sfggField<number | undefined>(
  'sfggReferenceperiodeFravaersdageUdenLoen', 'Ferie- og fraværsdage uden løn i referenceperioden',
  createIntegerFieldCodec({ allowNegative: false, maxDigits: DAGANTAL_MAX_DIGITS }),
  undefined, isUndefined, 'text',
  dagAntalValidators('sfggAnsaettelsesforhold.sfggReferenceperiodeFravaersdageUdenLoen'),
  sfggRelevance('referenceperiode'),
);
export const eoSfggManuelDagssatsField = sfggField<AmountValue | undefined>(
  'sfggManuelDagssats', 'Dagssats for sygeferiegodtgørelse',
  createAmountFieldCodec({ allowNegative: false, allowDecimals: true }), undefined, isUndefined, 'text',
  [amountBoundsValidator('eo.sfggAnsaettelsesforhold.sfggManuelDagssats.bounds', 0, undefined)],
  sfggRelevance('manuel'),
);
export const eoSfggManuelBeloebIHenholdTilField = sfggField<string | undefined>(
  'sfggManuelBeloebIHenholdTil', 'Beløb i henhold til',
  createOptionalTextFieldCodec({ maxLength: SHORT_TEXT_MAX_LENGTH }), undefined, isUndefined, 'text',
  undefined, sfggRelevance('manuel'),
);
export const eoSfggManuelFoerstEfterSygeloenField = sfggField<JaNej>(
  'sfggManuelFoerstEfterSygeloen', 'Først efter sygeløn',
  createRequiredChoiceFieldCodec<JaNej>(['Ja', 'Nej'], 'Nej'), 'Nej', () => false, 'choice',
  undefined, sfggRelevance('manuel'),
);
export const eoSfggSatsvalgField = sfggField<SygeferiegodtgoerelseSatsvalg | undefined>(
  'sfggSatsvalg', 'Satsvalg',
  createChoiceFieldCodec<SygeferiegodtgoerelseSatsvalg>([
    'Faglaert-Koebenhavn', 'Faglaert-Provinsen', 'Ufaglaert-Koebenhavn', 'Ufaglaert-Provinsen',
  ]), undefined, isUndefined, 'choice',
  undefined, sfggRelevance('satsvalg'),
);
export const eoSfggAlleredeBetaltBeloebField = sfggField<AmountValue | undefined>(
  'sfggAlleredeBetaltBeloeb', 'Allerede betalt beløb',
  createAmountFieldCodec({ allowNegative: false, allowDecimals: true }), undefined, isUndefined, 'text',
  [amountBoundsValidator('eo.sfggAnsaettelsesforhold.sfggAlleredeBetaltBeloeb.bounds', 0, undefined)],
  sfggRelevance('alleredeBetalt'),
);

export const erstatningsopgoerelseFields = catalogFields(
  eoNummerField,
  eoLedsagetekstField,
  eoOpgørelseLavetDenField,
  eoIndsaetUdkastStempelField,
  eoVedroererPeriodeFraField,
  eoVedroererPeriodeTilField,
  eoRevideretOpgoerelseField,
  eoMidlertidigtEetFraEetSidenField,
  eoRegulerOffentligeYdelserField,
  eoAfsluttesMedField,
  eoForligAnsvarsgradProcentField,
  eoForligAnsvarsgradBroekField,
  eoForligDatoField,
  eoKravPaaOevrigeErstatningskravField,
  eoOffentligeYdelserKommentarerField,
  eoSaerligeKommentarerField,
  eoBilagIndgaarField,
  eoBilagSelectionOpgoerelseField,
  eoBilagSelectionLoenindkomstField,
  eoBilagSelectionOffentligeYdelserField,
  eoBilagSelectionMidlertidigEetField,
  eoBilagSelectionShDageField,
  eoBilagSelectionReguleringField,
  eoBilagSelectionOkSatserField,
  eoBilagSelectionSygeferiegodtgoerelseField,
  eoVarigeMenAfgorelseField,
  eoMenAfgoerelseDatoField,
  eoVerserendeKlageMenField,
  eoMidlertidigtEETAfgorelseField,
  eoMidlertidigEETAfgoerelseDatoField,
  eoMidlertidigEETVirkningsdatoField,
  eoEndeligtEETAfgorelseField,
  eoEndeligEETAfgoerelseDatoField,
  eoEndeligEETVirkningsdatoField,
  eoVerserendeKlageEetField,
  eoDifferencekravDatoField,
  eoKravPaaSvieSmerteGodtgoerelseField,
  eoSvieSmerteHelbredsstatusField,
  eoTidligereSsMaxField,
  eoSvieSmerteSatserAarField,
  eoSvieSmerteDelvisSygemeldingSatsField,
  eoSvieSmerteTidligereTotalField,
  eoSvieSmerteAktuelPeriodeField,
  eoKravPaaTabtArbejdsfortjenesteField,
  eoTafArbejdsstatusField,
  eoSidsteDagAnsaettelsesforholdField,
  eoTidligereModtagetTafField,
  eoKomprimerBeregningField,
  eoBeregnesUdFraField,
  eoTafBeregningsperiodeFraField,
  eoTafBeregningsperiodeTilField,
  eoUspecificeredeFerieFridageField,
  eoOevrigtFravaerUdenLoenField,
  eoOevrigeFravaersdageField,
  eoOevrigeFravaersdageBeskrivelseField,
  eoMaanedsloenenUdgoerField,
  eoMaanedsloenenVedDelvisUarbejdsdygtighedUdgoerField,
  eoDagsloenenUdgoerField,
  eoAngivetMaanedsloenBaseretPaaField,
  eoAngivetMaanedsloenOpreguleresFraDatoField,
  eoAngivetDagsloenBaseretPaaField,
  eoAngivetDagsloenOpreguleresFraDatoField,
  eoVisBilagsnumreField,
  eoBilagsnumreMenAfgoerelseField,
  eoBilagsnumreEetAfgoerelserField,
  eoBilagsnumreSvieSmerteDokumentationField,
  eoBilagsnumreBeregningsgrundlagTafField,
  eoBilagsnumreLoenISygeperiodenField,
  eoBilagsnumreOffentligeYdelserField,
  eoBilagsnumreOevrigeErstatningskravField,
  eoTafPeriodeFraField,
  eoTafPeriodeTilField,
  eoTafPeriodeTilstandField,
  eoTafPeriodeLoseFeriedageField,
  eoFerieperiodeFraField,
  eoFerieperiodeTilField,
  eoSfggBeregningskildeField,
  eoSfggReferenceperiodeFraField,
  eoSfggReferenceperiodeTilField,
  eoSfggReferenceperiodeFravaersdageUdenLoenField,
  eoSfggManuelDagssatsField,
  eoSfggManuelBeloebIHenholdTilField,
  eoSfggManuelFoerstEfterSygeloenField,
  eoSfggSatsvalgField,
  eoSfggAlleredeBetaltBeloebField,
  eoFravaerPeriodeFraField,
  eoFravaerPeriodeTilField,
  eoSvieSmertePeriodeFraField,
  eoSvieSmertePeriodeTilField,
  eoSvieSmertePeriodeTilstandField,
  eoOevrigeKravDatoField,
  eoOevrigeKravUdgiftTilField,
  eoOevrigeKravBeloebField,
  eoOffentligeYdelserFraDatoField,
  eoOffentligeYdelserTilDatoField,
  eoOffentligeYdelserYdelseField,
  eoOffentligeYdelserTillaegField,
  eoOffentligeYdelserYdelsestypeField,
);

export const erstatningsopgoerelseCollections = catalogCollections(
  eoTafPerioderCollection,
  eoFerieperioderCollection,
  eoSfggAnsaettelsesforholdCollection,
  eoFravaerPerioderCollection,
  eoSvieSmertePerioderCollection,
  eoOevrigeKravPerioderCollection,
  eoOffentligeYdelserRowsCollection,
);
