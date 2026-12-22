import { z } from 'zod';
import {
  entityId,
  amountValue,
  optionalIsoDateString,
  optionalString,
  decimalNumber,
  tableAmountCellValue,
  tableCellString,
  tableIsoDateCellString,
  wholeNumber,
  normalizeEmptyToUndefined
} from '../baseSchemas';
import {
  afsluttesMedEnum,
  anciennitetSatsPerEnum,
  arbejdsstatusEnum,
  beregningsmetodeEnum,
  helbredsstatusEnum,
  jaNejEnum,
  jaNejSkjulEnum,
  krlSatstabelEnum,
  loenPaaHelligdageEnum,
  loenperiodeEnum,
  svieSmerteDelvisSygemeldingSatsEnum,
  loenudviklingBeregningsgrundlagEnum,
  loenudviklingStatistikModelEnum,
  offentligLoenTypeEnum,
  sygeferiegodtgoerelseBeregningskildeEnum,
  sygeferiegodtgoerelseSatsvalgEnum,
  tafTilstandEnum,
  tilstandEnum,
  tillaegAngivesSomEnum,
  eoBilagLoenindkomstOgOffentligeYdelserIndgaarSchema,
} from '../enumSchemas';
// Genbrug af årsløn-row-schemaet er bevidst: EO-lønindkomstrækker deler samme persisted table-kontrakt,
// herunder at col2 og col3 er to visuelt adskilte lønfelter med identisk beregningsmæssig betydning.
import { standardLoenTableRowSchema } from './aarsloenSchemas';
import { loenregelvalgShape } from './loenregelvalgSchemas';

export const svieSmertePeriodeRowSchema = z.object({
  id: entityId(),
  fra: optionalIsoDateString,
  til: optionalIsoDateString,
  tilstand: z.preprocess(normalizeEmptyToUndefined, tilstandEnum.optional()),
}).strict();

export type SvieSmertePeriodeRow = z.infer<typeof svieSmertePeriodeRowSchema>;

export const tafPeriodeRowSchema = z.object({
  id: entityId(),
  fra: optionalIsoDateString,
  til: optionalIsoDateString,
  // Uden valg er tilstanden en manglende indtastning; den har bevidst intet default.
  tilstand: z.preprocess(normalizeEmptyToUndefined, tafTilstandEnum.optional()),
  loseFeriedage: wholeNumber,
}).strict();

export type TafPeriodeRow = z.infer<typeof tafPeriodeRowSchema>;

export const ferieperiodeRowSchema = z.object({
  id: entityId(),
  fra: optionalIsoDateString,
  til: optionalIsoDateString,
}).strict();

export type FerieperiodeRow = z.infer<typeof ferieperiodeRowSchema>;

export const sygeferiegodtgoerelseAnsaettelsesforholdRowSchema = z.object({
  ansaettelsesforholdId: entityId('Ansættelsesforhold-ID'),
  sfggBeregningskilde: z.preprocess(normalizeEmptyToUndefined, sygeferiegodtgoerelseBeregningskildeEnum.optional()),
  sfggReferenceperiodeFra: optionalIsoDateString,
  sfggReferenceperiodeTil: optionalIsoDateString,
  sfggReferenceperiodeFravaersdageUdenLoen: wholeNumber,
  sfggManuelDagssats: amountValue,
  sfggManuelBeloebIHenholdTil: optionalString,
  sfggManuelFoerstEfterSygeloen: jaNejEnum.default('Nej'),
  sfggSatsvalg: z.preprocess(normalizeEmptyToUndefined, sygeferiegodtgoerelseSatsvalgEnum.optional()),
  sfggAlleredeBetaltBeloeb: amountValue,
}).strict();

export type SygeferiegodtgoerelseAnsaettelsesforholdRow =
  z.infer<typeof sygeferiegodtgoerelseAnsaettelsesforholdRowSchema>;

export const oevrigeKravRowSchema = z.object({
  id: entityId(),
  dato: optionalIsoDateString,
  udgiftTil: optionalString,
  beloeb: amountValue,
}).strict();

export type OevrigeKravRow = z.infer<typeof oevrigeKravRowSchema>;

export const offentligeYdelserRowSchema = z.object({
  id: entityId(),
  fraDato: tableIsoDateCellString,
  tilDato: tableIsoDateCellString,
  // `ydelse` og `tillaeg` er to visuelt adskilte ydelsesfelter med identisk domænebetydning.
  // Beregninger må ikke skelne mellem dem; de lægges blot sammen til én samlet ydelse.
  ydelse: tableAmountCellValue,
  tillaeg: tableAmountCellValue,
  ydelsestype: tableCellString,
}).strict();

export type OffentligeYdelserRow = z.infer<typeof offentligeYdelserRowSchema>;

export const loenudviklingManuelRowSchema = z.object({
  id: entityId(),
  dato: tableIsoDateCellString,
  grundloen: tableAmountCellValue,
  feriepenge: decimalNumber,
  shSoSats: decimalNumber,
  fritvalg: decimalNumber,
  agPension: decimalNumber,
}).strict();

export type LoenudviklingManuelRow = z.infer<typeof loenudviklingManuelRowSchema>;

export const loenudviklingManuelProcentsatsRowSchema = z.object({
  id: entityId(),
  dato: tableIsoDateCellString,
  procent: decimalNumber,
}).strict();

export type LoenudviklingManuelProcentsatsRow = z.infer<typeof loenudviklingManuelProcentsatsRowSchema>;

/**
 * Én række i ansættelsesforholdets satstabel ved angivet dags- eller månedsløn: satserne for den faktisk
 * optjente løn fra og med `dato` til dagen før næste række. Hver række er et komplet sæt; en tom celle betyder
 * «satstypen har aldrig været aktuel» og er kun gyldig, når hele kolonnen er tom (`loenindkomstSatsTabel.ts`).
 */
export const loenindkomstSatsRowSchema = z.object({
  id: entityId(),
  dato: tableIsoDateCellString,
  feriePct: decimalNumber,
  fritvalgPct: decimalNumber,
  shSoPct: decimalNumber,
  pensionPct: decimalNumber,
}).strict();

export type LoenindkomstSatsRow = z.infer<typeof loenindkomstSatsRowSchema>;

const aesAfgoerelserSchema = z.object({
  varigeMenAfgorelse: jaNejEnum.default('Nej'),
  menAfgoerelseDato: optionalIsoDateString,
  verserendeKlageMen: jaNejEnum.default('Nej'),
  midlertidigtEETAfgorelse: jaNejEnum.default('Nej'),
  midlertidigEETAfgoerelseDato: optionalIsoDateString,
  midlertidigEETVirkningsdato: optionalIsoDateString,
  endeligtEETAfgorelse: jaNejEnum.default('Nej'),
  endeligEETAfgoerelseDato: optionalIsoDateString,
  endeligEETVirkningsdato: optionalIsoDateString,
  verserendeKlageEet: jaNejEnum.default('Nej'),
  differencekravDato: optionalIsoDateString,
}).strict();

const svieSmerteSchema = z.object({
  // Det aktuelle canonical navn er et tre-tilstands-valg. Ældre `.eo`-filer med
  // `beregnesSvieSmerteGodtgoerelse` oversættes af load-migratoren, så den gamle
  // Ja/Nej-værdi ikke bliver strippet eller erstattet af defaulten.
  kravPaaSvieSmerteGodtgoerelse: jaNejSkjulEnum.default('Ja'),
  svieSmerteHelbredsstatus: z.preprocess(normalizeEmptyToUndefined, helbredsstatusEnum.optional()),
  tidligereSsMax: jaNejEnum.default('Nej'),
  svieSmertePerioder: z.array(svieSmertePeriodeRowSchema).default([]),
  svieSmerteSatserAar: wholeNumber,
  svieSmerteDelvisSygemeldingSats: svieSmerteDelvisSygemeldingSatsEnum.default('halv'),
  svieSmerteTidligereTotal: amountValue,
  svieSmerteAktuelPeriode: amountValue,
}).strict();

const tafSchema = z.object({
  // Ældre `.eo`-filer med `beregnesTabtArbejdsfortjeneste` oversættes af
  // load-migratoren til dette aktuelle tre-tilstands-felt.
  kravPaaTabtArbejdsfortjeneste: jaNejSkjulEnum.default('Ja'),
  tafArbejdsstatus: z.preprocess(normalizeEmptyToUndefined, arbejdsstatusEnum.optional()),
  tafPerioder: z.array(tafPeriodeRowSchema).default([]),
  ferieperioder: z.array(ferieperiodeRowSchema).default([]),
  sidsteDagAnsaettelsesforhold: optionalIsoDateString,
  tidligereModtagetTaf: amountValue,
}).strict();

const indtaegtFoerSkadenSchema = z.object({
  komprimerBeregningEfterFoersteOpgoerelse: jaNejEnum.default('Ja'),
  beregnesUdFra: beregningsmetodeEnum.default('Beregningsperiode'),
  tafBeregningsperiodeFra: optionalIsoDateString,
  tafBeregningsperiodeTil: optionalIsoDateString,
  fravaerPerioder: z.array(ferieperiodeRowSchema).default([]),
  uspecificeredeFerieFridage: wholeNumber,
  oevrigtFravaerUdenLoen: jaNejEnum.default('Nej'),
  oevrigeFravaersdage: wholeNumber,
  oevrigeFravaersdageBeskrivelse: optionalString,
  maanedsloenenUdgoer: amountValue,
  // Kun relevant, når mindst én TAF-periode er «Delvist uarbejdsdygtig» (`erMaanedsloenVedDelvisRelevant`).
  maanedsloenenVedDelvisUarbejdsdygtighedUdgoer: amountValue,
  dagsloenenUdgoer: amountValue,
  angivetMaanedsloenBaseretPaa: optionalString,
  angivetMaanedsloenOpreguleresFraDato: optionalIsoDateString,
  angivetDagsloenBaseretPaa: optionalString,
  angivetDagsloenOpreguleresFraDato: optionalIsoDateString,
}).strict();

const sygeferiegodtgoerelseSchema = z.object({
  sfggAnsaettelsesforhold: z.array(sygeferiegodtgoerelseAnsaettelsesforholdRowSchema).default([]),
}).strict();

const eoBilagSelectionSchema = z.object({
  opgoerelse: z.boolean().default(true),
  loenindkomst: z.boolean().default(true),
  offentligeYdelser: z.boolean().default(true),
  midlertidigEet: z.boolean().default(true),
  shDage: z.boolean().default(false),
  regulering: z.boolean().default(true),
  okSatser: z.boolean().default(true),
  sygeferiegodtgoerelse: z.boolean().default(false),
}).strict();

const bilagsnumreSchema = z.object({
  visBilagsnumre: jaNejEnum.default('Nej'),
  bilagsnumreMenAfgoerelse: optionalString,
  bilagsnumreEetAfgoerelser: optionalString,
  bilagsnumreSvieSmerteDokumentation: optionalString,
  bilagsnumreBeregningsgrundlagTaf: optionalString,
  bilagsnumreLoenISygeperioden: optionalString,
  bilagsnumreOffentligeYdelser: optionalString,
  bilagsnumreOevrigeErstatningskrav: optionalString,
}).strict();

const erstatningsopgoerelseBaseSchema = z.object({
  eoNummer: optionalString,
  eoLedsagetekst: optionalString,
  opgørelseLavetDen: optionalIsoDateString,
  indsaetUdkastStempel: jaNejEnum.default('Nej'),
  vedroererPeriodeFra: optionalIsoDateString,
  vedroererPeriodeTil: optionalIsoDateString,
  revideretOpgoerelse: jaNejEnum.default('Nej'),
  midlertidigtEetFraEetSiden: jaNejEnum.default('Nej'),
  regulerOffentligeYdelser: jaNejEnum.default('Ja'),
  erstatningsopgoerelseAfsluttesMed: afsluttesMedEnum.default('Bekræftet godkendt'),
  forligAnsvarsgradProcent: decimalNumber,
  forligAnsvarsgradBroek: optionalString,
  forligDato: optionalIsoDateString,
  // Tre-tilstands-valg magen til kravPaaSvieSmerteGodtgoerelse/kravPaaTabtArbejdsfortjeneste.
  // 'Ja' = krav medregnes og vises; 'Nej' = medregnes ikke, vises som "Ingen" i PDF;
  // 'Skjul' = medregnes ikke og udelades helt fra erstatningsopgørelse-PDF'en.
  kravPaaOevrigeErstatningskrav: jaNejSkjulEnum.default('Ja'),
  oevrigeKravPerioder: z.array(oevrigeKravRowSchema).default([]),
  offentligeYdelserRows: z.array(offentligeYdelserRowSchema).default([]),
  offentligeYdelserKommentarer: optionalString,
  saerligeKommentarer: optionalString,
  // Zod 4 .default() returnerer output-værdien direkte (re-parser den ikke), så defaulten skal være
  // det fulde objekt. Vi udleder det fra schemaets egne felt-defaults via parse({}) i stedet for at
  // gentage en håndskrevet litteral, der ellers kunne drive ud af sync med felt-defaultsene.
  eoBilagSelection: eoBilagSelectionSchema.default(() => eoBilagSelectionSchema.parse({})),
  eoBilagLoenindkomstOgOffentligeYdelserIndgaar: eoBilagLoenindkomstOgOffentligeYdelserIndgaarSchema.default('Perioden'),
}).strict();

const overenskomstFilterSchema = z.object({
  loenmodtager: optionalString,
  arbejdsgiver: optionalString,
}).strict();

// Fælles lønudviklingsfelter for de to persisted ejere (ansættelsesforhold og EO-angivet løn).
//
// ⚠️ `loenPaaHelligdage` er påkrævet for begge ejere. Gøres feltet valgfrit for én af dem, bliver `undefined` –
// en værdi, motoren erklærer umulig – den tilstand, en nyoprettet sag har. Load-tolerance og "må mangle" er ikke
// det samme krav: en `.default()` giver ældre `.eo`-filer uden feltet en gyldig værdi OG holder typen påkrævet,
// så den umulige tilstand ikke kan repræsenteres. Indfør ikke `.optional()` her.
const loenudviklingOgSatserShape = {
  ...loenregelvalgShape,
  feriePct: decimalNumber,
  loenPaaHelligdage: loenPaaHelligdageEnum.default('Almindelig løn'),
  // Store Bededagstillæg er et udtrykkeligt sagsvalg. Det må aldrig udledes alene af
  // "Løn på helligdage", så den passive default er bevidst false.
  beregnStoreBededagstillaeg: z.boolean().default(false),
  saerligFraDatoRegulering: optionalIsoDateString,
  loenudviklingBeregningsgrundlag: z.preprocess(normalizeEmptyToUndefined, loenudviklingBeregningsgrundlagEnum.optional()),
  loenudviklingStatistikModel: z.preprocess(normalizeEmptyToUndefined, loenudviklingStatistikModelEnum.optional()),
  loenudviklingKRLSatstabel: z.preprocess(normalizeEmptyToUndefined, krlSatstabelEnum.optional()),
  loenudviklingManuelNavn: optionalString,
  loenudviklingManuelTableData: z.array(loenudviklingManuelRowSchema).default([]),
  loenudviklingManuelProcentsatsTableData: z.array(loenudviklingManuelProcentsatsRowSchema).default([]),
  // «Ansættelse» kan ikke være tom: Månedsløn er feltets standardværdi, som ved `loenPaaHelligdage` ovenfor. Som
  // `.optional()` ville en tom værdi spærre opgørelsen med «Ansættelse er ikke valgt», mens feltet viser
  // «Månedsløn». En ældre fil uden feltet indlæses som det, skærmen viste.
  offentligLoenType: z.preprocess(normalizeEmptyToUndefined, offentligLoenTypeEnum.default('Månedsløn')),
  offentligLoenTrin: wholeNumber,
  offentligLoenGruppe: wholeNumber,
  offentligLoenEkstraGrundloen: amountValue,
  // Enheden, beløbet ovenfor er angivet i. Gemmes med beløbet og udledes aldrig af et andet felt. Ældre filer uden feltet
  // får ikke denne default, men «Ansættelse»-enheden af load-adapteren (`persistedLoadAdapter.ts`), fordi
  // det er den enhed, feltet altid har vist.
  offentligLoenEkstraGrundloenAngivesPer: anciennitetSatsPerEnum.default('Måned'),
  overenskomstFilter: overenskomstFilterSchema.default({}),
} as const;

export const loenudviklingOgSatserSchema = z.object(loenudviklingOgSatserShape).strict();
export type LoenudviklingOgSatser = z.infer<typeof loenudviklingOgSatserSchema>;

const loenindkomstAnsaettelsesforholdBaseSchema = z.object({
  id: entityId('ID'),
  navnPaaArbejdssted: optionalString,
  harOverenskomst: z.boolean().default(false),
  overenskomstId: optionalString,
  ansatPaaSkadestidspunktet: z.boolean().default(false),
  ansaettelsesforholdOphoert: z.boolean().default(false),
  sidsteArbejdsdag: optionalIsoDateString,
  fritvalgPct: decimalNumber,
  shSoPct: decimalNumber,
  pensionPct: decimalNumber,
  // 'procent' = nuværende adfærd (default, passiv load-fallback for ældre .eo); 'beloeb' =
  // tillægsbeløb angives direkte i lønindkomst-tabellen, sats-blokken og 'Manuelt angivet'
  // lønudvikling skjules. Defineres her ét sted (sammen med de fire satser den styrer).
  tillaegAngivesSom: tillaegAngivesSomEnum.default('procent'),
  loenperiode: loenperiodeEnum.default('maaned'),
  indtaegtsoplysningerTableData: z.array(standardLoenTableRowSchema).default([]),
  // Satserne for den faktisk optjente løn ved angivet dags- eller månedsløn. De faste satsfelter ovenfor gælder
  // ved «Beregningsperiode» og bevares urørte, når denne tabel er i brug.
  loenindkomstSatsTableData: z.array(loenindkomstSatsRowSchema).default([]),
  fuldLoenUnderFerie: jaNejEnum.default('Nej'),
  // Kun et udtrykkeligt valg gemmes. Uden valg følger svaret «Overenskomst» (`resolveRetTilSjetteFerieuge`).
  retTilSjetteFerieuge: z.preprocess(normalizeEmptyToUndefined, jaNejEnum.optional()),
}).strict();

const loenindkomstAnciennitetSchema = z.object({
  harAnciennitetstillaegEfterSkadedatoen: z.boolean().default(false),
  anciennitetstillaegDato: optionalIsoDateString,
  anciennitetstillaegSatsAngivesPer: anciennitetSatsPerEnum.default('Måned'),
  anciennitetstillaegSats: amountValue,
}).strict();

const loenindkomstAnsaettelsesforholdShape = {
  // Feltejerskab: base ejer ansættelsesidentitet og løntabel, anciennitet ejer anciennitetsfelter,
  // og lønudvikling ejer satser/reguleringsvalg. Shape-spread må kun bruges her, hvor felterne er disjunkte.
  ...loenindkomstAnsaettelsesforholdBaseSchema.shape,
  ...loenindkomstAnciennitetSchema.shape,
  ...loenudviklingOgSatserShape,
} as const;

/**
 * Runtime-domænemodellen indeholder den altid låste Store Bededagssats. Den persisterede model nedenfor
 * gør ikke; værdien udledes af dato og "Løn på helligdage" før første consumer-read.
 */
export const loenindkomstAnsaettelsesforholdSchema = z.object({
  ...loenindkomstAnsaettelsesforholdShape,
  storeBededagPct: decimalNumber,
}).strict();

/**
 * Den persisterede ansættelsesform bærer IKKE den afledte Store Bededagssats.
 *
 * Slottet fjernes af load-adapteren (`persistedLoadAdapter.ts`), IKKE af en `.transform()` på schemaet.
 * En transform ville gøre schemaet uigennemsigtigt for `z.toJSONSchema`: Zod ville udsende en tom
 * `items: {}` for ansættelses-arrayet, og hele det nestede løntræ ville forsvinde ud af de maskinelle
 * felt-/collection-udledninger (ledger-coverage, consumerinventar og schema-fingerprint) – værn, der
 * netop skal kunne SE hvert persisteret felt, ville da stå grønne af tomhed.
 */
const persistedLoenindkomstAnsaettelsesforholdSchema = z.object(
  loenindkomstAnsaettelsesforholdShape
).strict();

export type LoenindkomstAnsaettelsesforhold = z.infer<typeof loenindkomstAnsaettelsesforholdSchema>;

const loenindkomstSchema = z.object({
  loenindkomstAnsaettelsesforhold: z.array(loenindkomstAnsaettelsesforholdSchema),
}).strict();

const persistedLoenindkomstSchema = z.object({
  loenindkomstAnsaettelsesforhold: z.array(persistedLoenindkomstAnsaettelsesforholdSchema),
}).strict();

export const eoAngivetLoenLoenudviklingSchema = z.object({
  overenskomstId: optionalString,
  // Kun for offentligt ansatte. Den private lønudvikling har sine satser i «Manuelt angivet»-tabellen.
  fritvalgPct: decimalNumber,
  pensionPct: decimalNumber,
  harAnciennitetstillaegEfterSkadedatoen: z.boolean().default(false),
  anciennitetstillaegDato: optionalIsoDateString,
  // Før version 3.15 blev værdien hverken vist eller læst ved angivet løn; enheden blev tvunget efter
  // «Beregnes ud fra». Load-adapteren overskriver derfor den historiske default for ældre filer.
  anciennitetstillaegSatsAngivesPer: anciennitetSatsPerEnum.default('Måned'),
  anciennitetstillaegSats: amountValue,
  ...loenudviklingOgSatserShape,
}).strict();

export type EOAngivetLoenLoenudvikling = z.infer<typeof eoAngivetLoenLoenudviklingSchema>;

const eoAngivetLoenSchema = z.object({
  // Som eoBilagSelection: udled hele default-objektet fra underschemaets egne felt-defaults via parse({}).
  eoAngivetLoenLoenudvikling: eoAngivetLoenLoenudviklingSchema.default(() => eoAngivetLoenLoenudviklingSchema.parse({})),
}).strict();

export const erstatningsopgoerelseSchema = z.object({
  ...erstatningsopgoerelseBaseSchema.shape,
  ...aesAfgoerelserSchema.shape,
  ...svieSmerteSchema.shape,
  ...tafSchema.shape,
  ...indtaegtFoerSkadenSchema.shape,
  ...sygeferiegodtgoerelseSchema.shape,
  ...loenindkomstSchema.shape,
  ...eoAngivetLoenSchema.shape,
  ...bilagsnumreSchema.shape,
}).strict();

export type ErstatningsopgoerelseValues = z.infer<typeof erstatningsopgoerelseSchema>;

/** Den aktuelle `.eo`-/inputaggregate-form uden rent afledte satsfelter. */
export const persistedErstatningsopgoerelseSchema = z.object({
  ...erstatningsopgoerelseBaseSchema.shape,
  ...aesAfgoerelserSchema.shape,
  ...svieSmerteSchema.shape,
  ...tafSchema.shape,
  ...indtaegtFoerSkadenSchema.shape,
  ...sygeferiegodtgoerelseSchema.shape,
  ...persistedLoenindkomstSchema.shape,
  ...eoAngivetLoenSchema.shape,
  ...bilagsnumreSchema.shape,
}).strict();

export type PersistedErstatningsopgoerelseValues = z.infer<typeof persistedErstatningsopgoerelseSchema>;
export type PersistedLoenindkomstAnsaettelsesforhold =
  PersistedErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];
