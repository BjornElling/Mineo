import type { AarsloenValues, Loenperiode, StandardLoenTableRow, TillaegAngivesSom } from '../../schemas/formSchemas';
import {
  aarsloenAnsaettelsesformField,
  aarsloenAntalFeriedageField,
  aarsloenArbejdsgiverField,
  aarsloenFeriePctField,
  aarsloenFerietillaegSatsvalgField,
  aarsloenFritvalgPctField,
  aarsloenFritvalgSatsvalgField,
  aarsloenFuldLoenUnderFerieField,
  aarsloenLoenPaaHelligdageField,
  aarsloenLoenperiodeField,
  aarsloenOffentligtOmraadeField,
  aarsloenOmregningTilFuldtAarField,
  aarsloenPensionPctField,
  aarsloenPensionSatsvalgField,
  aarsloenRetTilSjetteFerieugeField,
  aarsloenShSoPctField,
  aarsloenStoreBededagPctField,
  aarsloenTillaegAngivesSomField,
} from '../../inputCore/catalog/aarsloenDescriptors';
import { toAnyFieldRef, toAnyFieldRefWithLabel, type FieldRef } from '../../inputCore/fieldDescriptor';
import type { FieldIssue, ConsumerIssue } from '../../inputCore/inputIssue';
import type { InputReader } from '../../inputCore/inputReader';
import type { EvaluationSourceToken } from '../../inputCore/evaluationSource';
import { computeAarsloenBeregning, computeAarsloenPeriodeOgShDage, type AarsloenBeregningState } from './aarsloenBeregning';
import { getStandardLoenPeriodKeys } from '../standardLoen/standardLoenTableValidation';
import { resolveAarsloenFeltadvarsler, type AarsloenFeltadvarsel } from './aarsloenAdvarsler';
import { resolveOffentligSatsvisning, type OffentligSatsvisning } from '../loen/loenpakkeOversigt';
import { resolveAarsloenLoenregler, type AarsloenLoenregler } from './aarsloenLoenregler';
import { beskrivSatsmangler, erManglendeSatsvalg, erOffentligtLoenreguleret } from '../loen/offentligeYdelserForSag';
import { erFeriesatsBrugerens, manglerOffentligtOmraade, resolveGaeldendeLoenregler } from '../loen/loenpakkeregler';
import { manglendeLoenregelsvarBesked } from '../loen/loenregelsvar';
import {
  resolveAarsloenFeriedageOverskriderPeriodenIssue,
  resolveAarsloenOmregningGate,
  type AarsloenOmregningGate,
} from './aarsloenValidationPolicies';
import { hasIndtastetLoenoplysninger } from '../standardLoen/loenoplysningerInput';
import { type StandardLoenTableValidationResult } from '../standardLoen/standardLoenTableValidation';
import {
  readStandardLoenTableRows,
  resolveStandardLoenInvalidCellIssues,
  resolveStandardLoenTableValidationFromReader,
} from '../standardLoen/standardLoenTableFieldSet';
import { aarsloenStandardLoenFieldSet } from './aarsloenStandardLoenFieldSet';
import {
  resolveStandardLoenRowWarnings,
  type StandardLoenRowWarning,
} from '../standardLoen/standardLoenRowWarnings';
import type { SerializedFieldAddress } from '../../inputCore/fieldAddress';
import { buildFieldWarningMap, type FieldWarning } from '../../inputCore/fieldWarning';
import { getToday } from '../../config/dateRanges';
import { erFeriePctPaakraevet, feriePctManglerBesked } from '../loen/feriePctKrav';
import { ferieYdelseNavn, resolveFerieYdelse } from '../loen/feriePctYdelse';
import { formatPercent } from '../../utils/formatUtils';
import { erAarsloenLoenforholdValgRelevante, erAarsloenSatsFelterRelevante, resolveAarsloenFuldLoenUnderFerie } from '../policies/aarsloenPolicy';
import { aarsloenOverenskomstIdField, aarsloenOverenskomstLoenmodtagerField, aarsloenOverenskomstArbejdsgiverField, aarsloenReguleringsdatoField, aarsloenBeregnStoreBededagstillaegField } from '../../inputCore/catalog/aarsloenDescriptors';
import { applyAarsloenOverenskomstSatser, erAarsloenOverenskomstSatserUkendte, resolveAarsloenOverenskomstValg, resolveAarsloenTillaegsMode } from './aarsloenTillaeg';

// Årsløn-projektionen samler afsluttet input, afledte satser, validering og beregning fra samme revision.
// Consumerne læser udelukkende denne projektion; overenskomstens satser skrives aldrig tilbage i inputtet.
//
// To komplementære reads (begge rene, ingen rå sektioner):
//  - `readAarsloenValues(reader)`: rekonstruerer `AarsloenValues` UDEN at blokere. En rød feltfejl skjules,
//    og cellen/feltet falder tilbage til sin tomværdi. Dette er kildeobjektet til visning og beregning.
//  - `resolveAarsloenFieldErrorGate(reader)`: samler RØDE feltfejl på de fatale beregningsinput
//    (satsprocenter + antalFeriedage). Den skjulte værdi må ikke give et misvisende beregnet resultat.
//    Tabelcellefejl isoleres pr. række (§1.10) og indgår derfor ikke i gaten.

const scalarRefs = {
  arbejdsgiver: aarsloenArbejdsgiverField.bind(),
  offentligtOmraade: aarsloenOffentligtOmraadeField.bind(),
  ansaettelsesform: aarsloenAnsaettelsesformField.bind(),
  pensionSatsvalg: aarsloenPensionSatsvalgField.bind(),
  fritvalgSatsvalg: aarsloenFritvalgSatsvalgField.bind(),
  ferietillaegSatsvalg: aarsloenFerietillaegSatsvalgField.bind(),
  overenskomstId: aarsloenOverenskomstIdField.bind(),
  overenskomstLoenmodtager: aarsloenOverenskomstLoenmodtagerField.bind(),
  overenskomstArbejdsgiver: aarsloenOverenskomstArbejdsgiverField.bind(),
  reguleringsdato: aarsloenReguleringsdatoField.bind(),
  beregnStoreBededagstillaeg: aarsloenBeregnStoreBededagstillaegField.bind(),
  feriePct: aarsloenFeriePctField.bind(),
  fritvalgPct: aarsloenFritvalgPctField.bind(),
  shSoPct: aarsloenShSoPctField.bind(),
  storeBededagPct: aarsloenStoreBededagPctField.bind(),
  pensionPct: aarsloenPensionPctField.bind(),
  loenperiode: aarsloenLoenperiodeField.bind(),
  tillaegAngivesSom: aarsloenTillaegAngivesSomField.bind(),
  loenPaaHelligdage: aarsloenLoenPaaHelligdageField.bind(),
  omregningTilFuldtAar: aarsloenOmregningTilFuldtAarField.bind(),
  fuldLoenUnderFerie: aarsloenFuldLoenUnderFerieField.bind(),
  retTilSjetteFerieuge: aarsloenRetTilSjetteFerieugeField.bind(),
  antalFeriedage: aarsloenAntalFeriedageField.bind(),
} as const;

/**
 * Ikke-blokerende read: canonical værdi eller feltets tomværdi. Falder tilbage til `emptyValue` både når værdien
 * er skjult bag en rød feltfejl OG når en null-sektion giver `undefined` for et felt, hvis tomværdi ikke er
 * `undefined` (fx en required-choice som loenperiode='maaned') – så defaulten svarer til descriptorens kontrakt.
 */
const readOrEmpty = <T>(reader: InputReader, field: FieldRef<T>, emptyValue: T): T => {
  const result = reader.read(field);
  if (result.status !== 'usable') return emptyValue;
  return result.value === undefined && emptyValue !== undefined ? emptyValue : result.value;
};

/**
 * Rekonstruerer løntabellens rækker (ikke-blokerende) i den afsluttede rækkefølge. Bruges af den
 * StandardLoenTable til sortering, afledte kolonner og tomheds-vurdering – celleredigeringen går derimod
 * DIREKTE på cellens `FieldRef` via grid-adapteren (§1.10 pr-række-isolation).
 *
 * Rekonstruktionen er den FÆLLES over feltsættet: modulet havde tidligere sin egen kopi, ordret
 * identisk med EO's bortset fra ejer-id'et i `bind`.
 */
export const readAarsloenTableRows = (reader: InputReader): StandardLoenTableRow[] =>
  readStandardLoenTableRows(aarsloenStandardLoenFieldSet, reader);

/**
 * Rekonstruerer det komplette `AarsloenValues` fra readeren (ikke-blokerende). Erstatter `usePersistedForm`s
 * `values`. Skjulte (rød-fejl) felter/celler falder tilbage til deres tomværdi.
 */
export const readAarsloenValues = (reader: InputReader): AarsloenValues => {
  const tableData = readAarsloenTableRows(reader);

  const laest: AarsloenValues = {
    arbejdsgiver: readOrEmpty(reader, scalarRefs.arbejdsgiver, undefined),
    offentligtOmraade: readOrEmpty(reader, scalarRefs.offentligtOmraade, undefined),
    ansaettelsesform: readOrEmpty(reader, scalarRefs.ansaettelsesform, undefined),
    pensionSatsvalg: readOrEmpty(reader, scalarRefs.pensionSatsvalg, undefined),
    fritvalgSatsvalg: readOrEmpty(reader, scalarRefs.fritvalgSatsvalg, undefined),
    ferietillaegSatsvalg: readOrEmpty(reader, scalarRefs.ferietillaegSatsvalg, undefined),
    overenskomstId: readOrEmpty(reader, scalarRefs.overenskomstId, undefined),
    overenskomstLoenmodtager: readOrEmpty(reader, scalarRefs.overenskomstLoenmodtager, undefined),
    overenskomstArbejdsgiver: readOrEmpty(reader, scalarRefs.overenskomstArbejdsgiver, undefined),
    reguleringsdato: readOrEmpty(reader, scalarRefs.reguleringsdato, undefined),
    beregnStoreBededagstillaeg: readOrEmpty(reader, scalarRefs.beregnStoreBededagstillaeg, false),
    feriePct: readOrEmpty(reader, scalarRefs.feriePct, aarsloenFeriePctField.emptyValue),
    fritvalgPct: readOrEmpty(reader, scalarRefs.fritvalgPct, aarsloenFritvalgPctField.emptyValue),
    shSoPct: readOrEmpty(reader, scalarRefs.shSoPct, aarsloenShSoPctField.emptyValue),
    storeBededagPct: readOrEmpty(reader, scalarRefs.storeBededagPct, aarsloenStoreBededagPctField.emptyValue),
    pensionPct: readOrEmpty(reader, scalarRefs.pensionPct, aarsloenPensionPctField.emptyValue),
    // Required-choice/toggle-felter: `readOrEmpty` giver descriptorens tomværdi ved null-sektion (fx 'maaned').
    loenperiode: readOrEmpty(reader, scalarRefs.loenperiode, aarsloenLoenperiodeField.emptyValue),
    tillaegAngivesSom: readOrEmpty(reader, scalarRefs.tillaegAngivesSom, aarsloenTillaegAngivesSomField.emptyValue),
    loenPaaHelligdage: readOrEmpty(reader, scalarRefs.loenPaaHelligdage, aarsloenLoenPaaHelligdageField.emptyValue),
    omregningTilFuldtAar: readOrEmpty(reader, scalarRefs.omregningTilFuldtAar, aarsloenOmregningTilFuldtAarField.emptyValue),
    fuldLoenUnderFerie: readOrEmpty(reader, scalarRefs.fuldLoenUnderFerie, aarsloenFuldLoenUnderFerieField.emptyValue),
    retTilSjetteFerieuge: readOrEmpty(reader, scalarRefs.retTilSjetteFerieuge, aarsloenRetTilSjetteFerieugeField.emptyValue),
    antalFeriedage: readOrEmpty(reader, scalarRefs.antalFeriedage, aarsloenAntalFeriedageField.emptyValue),
    tableData,
  };
  // Et skjult «Fuld løn under ferie» må ikke bestemme ferieydelsen.
  return applyAarsloenOverenskomstSatser({ ...laest, fuldLoenUnderFerie: resolveAarsloenFuldLoenUnderFerie(laest) });
};

/**
 * Den tomme, påkrævede feriesats som mangel uden rød ring. Kravet er den FÆLLES regel med EO; et rødt felt
 * har allerede sin egen fejl i feltgaten. «Fuld løn under ferie» læses kun, når valget vises – skjult
 * tæller det som sin tomværdi, så et usynligt valg aldrig kræver feltet.
 *
 * Feltgaten og løntabellens afledte kolonner (`tabelSatserUkendte`) læser begge denne funktion, så
 * tabellen viser «—» på præcis samme betingelse, som gaten nægter at beregne.
 */
export const resolveAarsloenFeriePctManglerIssue = (
  reader: InputReader,
  values: AarsloenValues,
  options: Readonly<{ omregningAktiveret: boolean }>
): ConsumerIssue | null => {
  const fuldLoenUnderFerie = erAarsloenLoenforholdValgRelevante(values, options.omregningAktiveret)
    ? values.fuldLoenUnderFerie
    : aarsloenFuldLoenUnderFerieField.emptyValue;
  // Mens «Offentligt område» mangler, kan satslisten ikke give satsen; området har sin egen linje.
  if (values.tillaegAngivesSom === 'procent' && manglerOffentligtOmraade(resolveAarsloenOverenskomstValg(values))) return null;
  const loenregler = resolveAarsloenLoenregler(values);
  if (!erFeriePctPaakraevet({
    satserErIBrug: erAarsloenSatsFelterRelevante(values.tillaegAngivesSom),
    loenraekker: values.tableData,
    // For en offentligt ansat er en tom sats aldrig 0 %, heller ikke ved løn under ferie.
    satsenOpgoeresSomFeriegodtgoerelse: loenregler.erOffentlig ? loenregler.kraeverFeriesats : !fuldLoenUnderFerie,
  })) return null;
  const result = reader.read(scalarRefs.feriePct);
  if (result.status !== 'usable' || result.value !== undefined) return null;
  const label = reader.labelOf(scalarRefs.feriePct);
  if (loenregler.erOffentlig && !erFeriesatsBrugerens(values)) {
    // En offentligt ansat vælger satsen fra listen.
    return { kind: 'consumer', consumerId: 'aarsloen', severity: 'error', reason: 'missing', code: `${scalarRefs.ferietillaegSatsvalg.descriptor.id}.missing`, field: toAnyFieldRefWithLabel(scalarRefs.ferietillaegSatsvalg, label), message: `${label} er ikke valgt` };
  }
  return { kind: 'consumer', consumerId: 'aarsloen', severity: 'error', reason: 'missing', code: `${scalarRefs.feriePct.descriptor.id}.missing`, field: toAnyFieldRefWithLabel(scalarRefs.feriePct, label), message: feriePctManglerBesked(label) };
};

/**
 * «Arbejdsgiver» eller «Offentligt område» mangler. Uden svaret er det ukendt, om tillæggene lægges oven på hinanden. I
 * Overenskomst bestemmer overenskomsten det, og den har sin egen mangel.
 */
const resolveManglendeLoenregelsvarIssues = (values: AarsloenValues): readonly ConsumerIssue[] => {
  if (values.tillaegAngivesSom !== 'procent' || !hasIndtastetLoenoplysninger(values.tableData)) return [];
  const regler = resolveGaeldendeLoenregler(resolveAarsloenOverenskomstValg(values));
  if (regler.slags !== 'mangler') return [];
  const ref = regler.felt === 'arbejdsgiver' ? toAnyFieldRef(scalarRefs.arbejdsgiver) : toAnyFieldRef(scalarRefs.offentligtOmraade);
  return [{
    kind: 'consumer', consumerId: 'aarsloen', severity: 'error', reason: 'missing',
    code: `${ref.descriptor.id}.missing`, field: ref, message: manglendeLoenregelsvarBesked(regler.felt),
  }];
};

/** De offentlige satser, rækkerne har brug for, men som ingen kender. De spærrer; en ukendt sats regnes aldrig som 0 %. */
const resolveSatsmangelIssues = (
  reader: InputReader,
  values: AarsloenValues,
  loenregler: AarsloenLoenregler,
): readonly ConsumerIssue[] => beskrivSatsmangler(loenregler.ansaettelse, loenregler.mangler, true)
  // Den tomme feriesats har allerede sin egen linje.
  .filter((mangel) => !((mangel.felt === 'feriePct' || mangel.felt === 'ferietillaegSatsvalg') && erManglendeSatsvalg(mangel)))
  .map(({ felt, aarsag, kode, besked }) => {
    const ref = felt !== 'regler'
      ? toAnyFieldRef(scalarRefs[felt] as FieldRef<unknown>)
      : values.tillaegAngivesSom === 'overenskomst'
        ? toAnyFieldRef(scalarRefs.overenskomstId)
        : toAnyFieldRef(scalarRefs.arbejdsgiver);
    return {
      kind: 'consumer', consumerId: 'aarsloen', severity: 'error',
      reason: erManglendeSatsvalg({ aarsag }) ? 'missing' : 'rule',
      code: `aarsloen.${kode}`, field: ref, message: besked,
    };
  });

/**
 * Feriegodtgørelse OG fuld løn under ferie (`feriepenge-begreber-contract.md` §2c).
 *
 * Lønmodtageren får enten ferietillæg (løn under ferie) eller feriegodtgørelse – aldrig begge (regel 1). En sats på
 * 12 % eller derover er feriegodtgørelse, og lagt oven i en løn, der allerede dækker ferien, bliver årslønnen ca.
 * 11,5 % for høj. Det er derfor en rød feltfejl på satsen, som standser beregningen og spærrer download – ikke en
 * advarselslinje. Erstatningsopgørelsens tvungne både-og (regel 3) gælder ikke her.
 *
 * Valget læses kun, når det vises; skjult tæller det ikke, og satsen er da blot den indtastede ydelse.
 */
export const resolveAarsloenFeriegodtgoerelseVedFuldLoenIssue = (
  reader: InputReader,
  values: AarsloenValues,
  options: Readonly<{ omregningAktiveret: boolean }>
): FieldIssue | null => {
  if (!erAarsloenSatsFelterRelevante(values.tillaegAngivesSom)) return null;
  if (!erAarsloenLoenforholdValgRelevante(values, options.omregningAktiveret) || !values.fuldLoenUnderFerie) return null;
  if (values.feriePct === undefined || resolveFerieYdelse(values.feriePct) !== 'feriegodtgoerelse') return null;
  return Object.freeze({
    kind: 'field' as const,
    code: `${scalarRefs.feriePct.descriptor.id}.feriegodtgoerelseVedFuldLoen`,
    severity: 'error' as const,
    field: toAnyFieldRefWithLabel(scalarRefs.feriePct, reader.labelOf(scalarRefs.feriePct)),
    reason: 'rule' as const,
    message: `${ferieYdelseNavn(values.feriePct)} på ${formatPercent(values.feriePct)} kan ikke kombineres med fuld løn `
      + `under ferie – angiv ferietillægget (${erOffentligtLoenreguleret(resolveAarsloenOverenskomstValg(values)) ? 'se satslisten' : 'typisk 1 %'}), `
      + "eller vælg Nej til 'Fuld løn under ferie'",
  });
};

/**
 * Samler de RØDE feltfejl på de fatale beregningsinput (satsprocenter + antalFeriedage) og
 * undertrykker et misvisende beregnet resultat. Betingelserne spejler
 * `resolveAarsloenCanonicalRangeIssues` PRÆCIST (§1.9: et
 * skjult/irrelevant felt overblokerer ikke): satsprocenter tæller kun i procent-tilstand; antalFeriedage kun når
 * omregning er aktiv og der ikke er fuld løn under ferie. Tabelcellefejl isoleres pr. række (§1.10).
 * `omregningAktiveret` er det samme effektive flag, som beregningshookene bruger.
 */
export const resolveAarsloenFieldErrorGate = (
  reader: InputReader,
  values: AarsloenValues,
  options: Readonly<{ omregningAktiveret: boolean }>
): readonly (FieldIssue | ConsumerIssue)[] => {
  const issues: (FieldIssue | ConsumerIssue)[] = [];

  // Satsfelterne er løntabellens (`satsRefs`), så tabellens afledte kolonner og denne gate læser samme felter.
  if (values.tillaegAngivesSom !== 'beloeb') {
    for (const ref of aarsloenStandardLoenFieldSet.satsRefs) {
      const result = reader.read(ref);
      if (result.status === 'error') issues.push(result.issue);
    }
  }

  if (values.tillaegAngivesSom === 'overenskomst') {
    const checkRequired = <T,>(ref: FieldRef<T>, message: string): void => {
      const result = reader.read(ref);
      if (result.status === 'error') {
        issues.push(result.issue);
      } else if (typeof result.value === 'string' ? result.value.trim() === '' : !result.value) {
        // Tomt opslag må aldrig ligne kendte satser på 0 %.
        issues.push({ kind: 'consumer', consumerId: 'aarsloen', severity: 'error', reason: 'missing', code: `${ref.descriptor.id}.missing`, field: toAnyFieldRef(ref), message });
      }
    };
    checkRequired(scalarRefs.overenskomstId, 'Overenskomst mangler');
    checkRequired(scalarRefs.reguleringsdato, 'Reguleringsdato mangler');
  }

  issues.push(...resolveManglendeLoenregelsvarIssues(values));
  const feriePctMangler = resolveAarsloenFeriePctManglerIssue(reader, values, options);
  if (feriePctMangler !== null) issues.push(feriePctMangler);
  issues.push(...resolveSatsmangelIssues(reader, values, resolveAarsloenLoenregler(values)));
  const feriegodtgoerelseVedFuldLoen = resolveAarsloenFeriegodtgoerelseVedFuldLoenIssue(reader, values, options);
  if (feriegodtgoerelseVedFuldLoen !== null) issues.push(feriegodtgoerelseVedFuldLoen);

  if (options.omregningAktiveret && !values.fuldLoenUnderFerie) {
    const result = reader.read(scalarRefs.antalFeriedage);
    if (result.status === 'error') issues.push(result.issue);
  }

  return Object.freeze(issues);
};

// ── Reader-afledt tabelvalidering (input-architecture.md §2.4) ────────────────────────
// Legacy StandardLoenTable samlede tre celle-fejl-kilder i `cellErrorsByCellKey` og fodrede dem til den rene
// `getStandardLoenTableValidation`: (1) input-fejl via imperativt `onErrorChange`, (2) periode-rækkefølge-fejl,

/**
 * Den ENE kilde til løntabellens valideringssummary. Cellernes røde issues indsamles af den FÆLLES afledning
 * over feltsættet og køres gennem den rene tabelsummary – så tabellen, omregning-gaten og
 * dokumentgaten ikke kan se forskellige cellefejl.
 */
export const resolveStandardLoenTableValidation = (
  reader: InputReader,
  loenperiode: Loenperiode,
  tillaegAngivesSom: TillaegAngivesSom
): StandardLoenTableValidationResult =>
  resolveStandardLoenTableValidationFromReader(
    aarsloenStandardLoenFieldSet,
    reader,
    loenperiode,
    tillaegAngivesSom,
    'error'
  );

/**
 * Årslønnens komplette, tokenbundne consumer-projektion. Den samler præcis de reader-afledninger, som side,
 * beregning og dokumentpreflight deler, så de ikke hver især kan rekonstruere eller gate input forskelligt.
 */
export type AarsloenReaderProjection = Readonly<{
  values: AarsloenValues;
  /** Rækkernes tillæg og de viste satser – fælles for tabel, beregning, advarsler og dokument. */
  loenregler: AarsloenLoenregler;
  tableValidation: StandardLoenTableValidationResult;
  omregningGate: AarsloenOmregningGate;
  /**
   * Beregningen – `null` når projektionen er blokeret (§2.9: motoren kaldes KUN i `ready`-grenen).
   *
   * En rød feltfejl skjuler værdien i readeren, og et resultat beregnet på den skjulte tomværdi ville være
   * misvisende. Det gælder BÅDE de beregningskritiske skalarer (satsprocent/antalFeriedage) OG en ugyldig
   * celle i en medregnet tabelrække: rækkeisolationen (§1.10) beskytter naborækkerne, men den gør ikke
   * summen autoritativ, når én af de summerede rækker har en ukendt værdi. Derfor findes der intet resultat,
   * mens gaten er rød – hverken på siden eller i dokumentpreflighten.
   */
  calculation: AarsloenBeregningState | null;
  /**
   * SH-dage-dokumentets eget grundlag: periodedata og antal SH-dage. Afgøres af SH-dagenes egne felter – en rød
   * periodecelle eller et rødt «Løn på helligdage» – og ikke af årslønnens satser, overenskomst eller beløb.
   * `null`, når et af disse felter er rødt (`shDageBlockingIssues`/`shDagePeriodCellErrors`).
   */
  shDage: Readonly<{ periodeData: AarsloenBeregningState['periodeData']; shDageAntal: number | null }> | null;
  /** Feltfejl, der spærrer SH-dage: kun «Løn på helligdage» (den eneste skalar, SH-dage læser). */
  shDageBlockingIssues: readonly (FieldIssue | ConsumerIssue)[];
  fieldIssues: readonly (FieldIssue | ConsumerIssue)[];
  /**
   * En sats, løntabellen regner med, er ukendt, uden at feltets egen grænse siger det: den påkrævede feriesats er tom,
   * satsen er en feriegodtgørelse ved fuld løn under ferie, eller overenskomstens satser kan ikke slås op. Alle spærrer
   * feltgaten. Løntabellens afledte kolonner viser da «—» og ikke beløb regnet med en ugyldig sats eller 0 %.
   */
  tabelSatserUkendte: boolean;
  /** Satsfeltets røde regel – feriegodtgørelse ved fuld løn under ferie – til feltets ring; også i `fieldIssues`. */
  feriePctRuleIssue: FieldIssue | undefined;
  /**
   * Løntabellens IKKE-blokerende rækkeadvarsler: en række, der gentager en tidligere ordret, og
   * en periode efter dags dato. Identiske rækker spærrer bevidst ikke – dobbelt løn for samme periode kan være reel – men giver gul ring og en linje i «Advarsler».
   */
  tableRowWarnings: readonly StandardLoenRowWarning[];
  /** Advarslerne som gul ring pr. celle (`StandardLoenTable.cellWarnings`). */
  tableCellWarnings: ReadonlyMap<SerializedFieldAddress, FieldWarning>;
  /**
   * Den AFLEDTE grænse for «Antal feriedage»: feltet kan ikke overstige periodens egne hverdage.
   *
   * Grænsen kan ikke bo i en descriptor-validator, fordi den udledes af TABELLENS rækker, og
   * `CanonicalView` kun kan læse ét felt ad gangen. Issuet bærer feltets egen adresse, så det gør feltet
   * rødt med den konkrete grænse i tooltippen – og blokerer dokumentet gennem gaten.
   */
  feriedageFieldIssues: readonly FieldIssue[];
  /** De ugyldige tabelcellers feltissues (`rowId:colKey`), så «Fejl og advarsler» kan sige årsagen. */
  tableCellIssues: ReadonlyMap<string, FieldIssue>;
  /** Satslisterne og oversigten for en offentligt ansat. `undefined`, når de private regler gælder. */
  offentligSatsvisning: OffentligSatsvisning | undefined;
  /** Gule advarsler på et bestemt felt (`aarsloenAdvarsler.ts`): linjerne og felternes ringe. */
  feltadvarsler: readonly AarsloenFeltadvarsel[];
  feltringe: ReadonlyMap<SerializedFieldAddress, FieldWarning>;
  sourceToken: EvaluationSourceToken;
}>;

/** Bygger den kanoniske reader-projektion for Årsløn fra én afsluttet inputrevision. */
export const buildAarsloenReaderProjection = (reader: InputReader): AarsloenReaderProjection => {
  const values = readAarsloenValues(reader);
  const tableMode = resolveAarsloenTillaegsMode(values.tillaegAngivesSom);
  const tableValidation = resolveStandardLoenTableValidation(reader, values.loenperiode, tableMode);
  const omregningGate = resolveAarsloenOmregningGate({
    requestedEnabled: values.omregningTilFuldtAar,
    tableData: values.tableData,
    loenperiode: values.loenperiode,
    validationSummary: tableValidation.summary,
  });
  // Feltgaten afgøres FØR motoren, så beregningen kun kaldes med input readeren vurderer brugbart (§2.9).
  const fieldIssues = resolveAarsloenFieldErrorGate(reader, values, {
    omregningAktiveret: omregningGate.effectiveEnabled,
  });
  const feriePctRuleIssue = resolveAarsloenFeriegodtgoerelseVedFuldLoenIssue(reader, values, {
    omregningAktiveret: omregningGate.effectiveEnabled,
  }) ?? undefined;
  const loenregler = resolveAarsloenLoenregler(values);
  const manglerLoenregelsvar = resolveManglendeLoenregelsvarIssues(values).length > 0;
  const tabelSatserUkendte = erAarsloenOverenskomstSatserUkendte(values)
    || loenregler.satserUkendte
    || manglerLoenregelsvar
    || resolveAarsloenFeriePctManglerIssue(reader, values, { omregningAktiveret: omregningGate.effectiveEnabled }) !== null
    || feriePctRuleIssue !== undefined;
  // Aggregatet afhænger af ALLE medregnede rækker, også de celler §1.10 isolerer.
  //
  // Rækkeisolationen er stadig rigtig: en fejl i række 2 må ikke ødelægge række 2's naboer, og cellen skal
  // kunne rettes uden at resten forsvinder. Men isolationen gør ikke SUMMEN af række 1 og række 2
  // autoritativ, når række 2's værdi er ukendt. Readeren skjuler den røde celle bag sin tomværdi, så et
  // beregnet tal ville stille udelade den – en deltotal fremstillet som "Beregnet årsløn".
  //
  // Kun `invalid` gater, ikke `partial_period`. Sondringen er bevidst: en ufuldstændig periode er en helt
  // almindelig mellemtilstand, mens brugeren skriver rækken færdig, og at skjule totalen der ville være en
  // langt bredere adfærdsændring end den godkendte. En `invalid`-celle er derimod en aktiv rød fejl, hvis
  // værdi er ukendt. Dokumentgaten blokerer bredere (på hele `tableValidation.errors`) – det er den
  // eksisterende, uændrede regel for hvornår et DOKUMENT må produceres.
  const hasInvalidCell = tableValidation.errors.some(
    (error) => error.kind === 'cell' && error.issue === 'invalid'
  );
  const calculation = fieldIssues.length > 0 || hasInvalidCell || loenregler.satserUkendte
    ? null
    : computeAarsloenBeregning({ values, omregningAktiveret: omregningGate.effectiveEnabled });

  // SH-dage læser kun periodecellerne og «Løn på helligdage» (et dokument blokeres kun af de felter, det selv
  // bruger).
  const periodKeys: readonly string[] = getStandardLoenPeriodKeys(values.loenperiode);
  const hasInvalidPeriodCell = tableValidation.errors.some(
    (error) => error.kind === 'cell' && error.issue === 'invalid' && periodKeys.includes(error.colKey)
  );
  const shDageBlockingIssues = fieldIssues.filter((issue) => issue.field?.descriptor.id === 'aarsloen.loenPaaHelligdage');
  const shDage = hasInvalidPeriodCell || shDageBlockingIssues.length > 0
    ? null
    : computeAarsloenPeriodeOgShDage({
      tableData: values.tableData,
      loenperiode: values.loenperiode,
      loenPaaHelligdage: values.loenPaaHelligdage,
      omregningAktiveret: omregningGate.effectiveEnabled,
    });

  // Rækkeadvarslerne nuller ikke beregningen og spærrer ikke dokumentet: en gentagen række eller en fremtidig
  // periode har kendte værdier og kan være rigtig. En række med en rød fejl får ingen gul advarsel oveni.
  const aarsloenRowTotal = (row: (typeof values.tableData)[number]): number => loenregler.beregnRaekke(row).samlet;
  const tableRowWarnings = resolveStandardLoenRowWarnings({
    fieldSet: aarsloenStandardLoenFieldSet,
    rows: values.tableData,
    loenperiode: values.loenperiode,
    tillaegAngivesSom: tableMode,
    today: getToday(),
    errorRowIds: new Set(tableValidation.summary.rowIssues
      .filter((issue) => issue.level === 'error')
      .map((issue) => issue.rowId)),
    // En negativ række får samme gule advarsel som på EO.
    rowTotal: aarsloenRowTotal,
    // Rimelighedskontrollen: Årsløn har ingen beregnings- og erstatningsperiode, så hele tabellen er én
    // gruppe. Beløbet er rækkens «Samlet løn», som tabellen viser den.
    amountOutlier: {
      rowTotal: aarsloenRowTotal,
      group: () => 'tabellen',
      sammenligning: 'tabellens øvrige lønrækker',
    },
  });
  const tableCellWarnings = buildFieldWarningMap(tableRowWarnings);

  // Den AFLEDTE feriedage-grænse udledes af det hverdagstal, motoren netop har beregnet – ikke af en
  // selvstændig genberegning, som kunne komme ud af trit med det tal, siden viser i samme linje. Reglen
  // nuller ikke beregningen af samme grund som dubletterne: værdien er kendt, resultatet er blot forkert,
  // og et tomt resultat ville skjule den fejl, den røde ring peger på.
  const beregningsData = calculation?.beregningsData;
  const feriedageIssue = beregningsData === undefined || beregningsData.metode === 'ingen'
    ? null
    : resolveAarsloenFeriedageOverskriderPeriodenIssue(values, {
        omregningAktiveret: omregningGate.effectiveEnabled,
        beregningsData,
      });
  const feriedageFieldIssues: readonly FieldIssue[] = feriedageIssue === null ? [] : [Object.freeze({
    kind: 'field' as const,
    code: 'aarsloen.antalFeriedage.overstigerPerioden',
    severity: 'error' as const,
    field: toAnyFieldRef(scalarRefs.antalFeriedage),
    reason: 'rule' as const,
    message: feriedageIssue.message,
  })];

  const feltadvarsler = resolveAarsloenFeltadvarsler(values, { omregningAktiveret: omregningGate.effectiveEnabled });

  return Object.freeze({
    offentligSatsvisning: loenregler.erOffentlig
      ? resolveOffentligSatsvisning(
        { ...loenregler.ansaettelse, loenPaaHelligdage: values.loenPaaHelligdage },
        { dato: loenregler.dage?.fra, til: loenregler.dage?.til, svar: loenregler.svar, harLoenudvikling: false, loenpakker: ['ferietillaeg'] },
      )
      : undefined,
    feltadvarsler,
    feltringe: buildFieldWarningMap(feltadvarsler
      .flatMap(({ felter }) => felter.map(({ felt, besked }) => ({ cells: [felt], cellMessage: besked })))),
    values,
    loenregler,
    tableValidation,
    omregningGate,
    calculation,
    shDage,
    shDageBlockingIssues,
    fieldIssues,
    tabelSatserUkendte,
    feriePctRuleIssue,
    tableRowWarnings,
    tableCellWarnings,
    feriedageFieldIssues,
    tableCellIssues: resolveStandardLoenInvalidCellIssues(aarsloenStandardLoenFieldSet, reader, tableValidation.errors),
    sourceToken: reader.sourceToken,
  });
};
