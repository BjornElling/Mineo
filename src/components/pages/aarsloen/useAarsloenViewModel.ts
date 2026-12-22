import { aarsloenAnsaettelsesformField, aarsloenArbejdsgiverField, aarsloenFerietillaegSatsvalgField, aarsloenFritvalgSatsvalgField, aarsloenOffentligtOmraadeField, aarsloenPensionSatsvalgField, aarsloenOverenskomstIdField, aarsloenOverenskomstLoenmodtagerField, aarsloenOverenskomstArbejdsgiverField, aarsloenReguleringsdatoField, aarsloenBeregnStoreBededagstillaegField } from '../../../inputCore/catalog/aarsloenDescriptors';
import type { AarsloenTillaegsgrundlag } from '../../../schemas/formSchemas/sections/aarsloenSchemas';
import * as React from 'react';

import { APP_ROUTES } from '../../../config/pageNavigation';
import { useInputEvaluation } from '../../../inputCore/react/useInputEvaluation';
import { useOmregningToggle } from '../../../hooks/useOmregningToggle';
import {
  aarsloenDocumentDefinition,
  shDageDocumentDefinition,
} from '../../../domain/aarsloen/aarsloenDocumentDefinitions';
import {
  useMineoDocumentOutputWithContext,
  useMineoDocumentSourceContext,
} from '../../../document/runtime/react/useMineoDocumentOutput';
import {
  aarsloenAntalFeriedageField,
  aarsloenFeriePctField,
  aarsloenFritvalgPctField,
  aarsloenFuldLoenUnderFerieField,
  aarsloenLoenPaaHelligdageField,
  aarsloenLoenperiodeField,
  aarsloenOmregningTilFuldtAarField,
  aarsloenPensionPctField,
  aarsloenRetTilSjetteFerieugeField,
  aarsloenShSoPctField,
  aarsloenStoreBededagPctField,
  aarsloenTillaegAngivesSomField,
} from '../../../inputCore/catalog/aarsloenDescriptors';
import { buildAarsloenReaderProjection } from '../../../domain/aarsloen/aarsloenProjection';
import { AARSLOEN_BEREGNING_INGEN } from '../../../types/calculation';
import type { FieldRef } from '../../../inputCore/fieldDescriptor';
import type { EditorLocation } from '../../../inputCore/editor/fieldEditorState';
import { resolveAarsloenIndtastetEnhedSummary } from '../../../domain/aarsloen/aarsloenPeriodDisplay';
import { createAarsloenLoenforholdCommit } from '../../../domain/aarsloen/aarsloenLoenforholdCommit';
import { resolveAarsloenOverenskomstValg } from '../../../domain/aarsloen/aarsloenTillaeg';
import { createOverenskomstskiftCommit } from '../../../domain/loen/overenskomstskiftCommit';
import { serializeFieldAddress } from '../../../inputCore/fieldAddress';
import {
  erAarsloenFuldLoenUnderFerieRelevant,
  erAarsloenLoenforholdValgRelevante,
  erAarsloenLoenregelfeltRelevant,
  erAarsloenSjetteFerieugeISatsen,
  foelgerAarsloenOffentligeRegler,
  shouldShowAarsloenFerieFields,
  shouldShowAarsloenShDageFields,
} from '../../../domain/policies/aarsloenPolicy';
import type { StandardLoenTableHandle } from '../../../types/handles';
import type { LoenPaaHelligdage } from '../../../schemas/formSchemas/enumSchemas';
import { firstPageMessage, hasPageMessage, pageMessage, withPageMessages } from '../../layout/pageMessage';
import { buildAarsloenIssueRows } from '../../../domain/aarsloen/aarsloenIssueRows';

/**
 * Årslønsberegnings ene kanoniske viewmodel (`page-component-contract.md` §4.4).
 *
 * Hele siden kører på inputCore: Satser-blokken, løntabellen (`StandardLoenTable` over grid-adapteren) OG
 * beregningsprincip-blokken skriver/læser gennem den offentlige `InputReader` + den ene write-grænse. Alle
 * `values` til calc/render læses via reader-projektionen, og løntabellens valideringssummary er reader-afledt, så
 * omregning-gaten og dokumentgaten deler præcis samme sandhed som cellernes røde issues.
 *
 * Modellen orkestrerer – den genberegner ikke: beregningskernen ligger i `buildAarsloenReaderProjection`.
 */

// Stabile felt-refs + editorlokationer (§2.2): locationId er editor-metadata, ikke dataidentitet.
const feriePctRef = aarsloenFeriePctField.bind();
const fritvalgPctRef = aarsloenFritvalgPctField.bind();
const shSoPctRef = aarsloenShSoPctField.bind();
const storeBededagPctRef = aarsloenStoreBededagPctField.bind();
const pensionPctRef = aarsloenPensionPctField.bind();
const loenperiodeRef = aarsloenLoenperiodeField.bind();
// Påkrævet valg (allowEmpty=false): descriptorens værditype er ikke-optionel, men Choice-/radio-skallen
// er typet på `TValue | undefined`. Værdien er altid defineret (tomværdi 'procent'/'maaned'); widening er sikker.
const tillaegAngivesSomRef = aarsloenTillaegAngivesSomField.bind() as FieldRef<AarsloenTillaegsgrundlag | undefined>;
const loenPaaHelligdageRef = aarsloenLoenPaaHelligdageField.bind() as FieldRef<LoenPaaHelligdage | undefined>;
const fuldLoenUnderFerieRef = aarsloenFuldLoenUnderFerieField.bind();
const retTilSjetteFerieugeRef = aarsloenRetTilSjetteFerieugeField.bind();
const antalFeriedageRef = aarsloenAntalFeriedageField.bind();
const omregningTilFuldtAarRef = aarsloenOmregningTilFuldtAarField.bind();

// route er eksplicit navigation-metadata (§2.7); Årsløn er en side uden faner (tabKey: null).
const loc = (field: string): EditorLocation =>
  ({ locationId: `aarsloen:${field}`, route: APP_ROUTES.aarsloen, tabKey: null });

const FIELDS = Object.freeze({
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
  feriePct: feriePctRef,
  fritvalgPct: fritvalgPctRef,
  shSoPct: shSoPctRef,
  storeBededagPct: storeBededagPctRef,
  pensionPct: pensionPctRef,
  loenperiode: loenperiodeRef,
  tillaegAngivesSom: tillaegAngivesSomRef,
  loenPaaHelligdage: loenPaaHelligdageRef,
  fuldLoenUnderFerie: fuldLoenUnderFerieRef,
  retTilSjetteFerieuge: retTilSjetteFerieugeRef,
  antalFeriedage: antalFeriedageRef,
  omregningTilFuldtAar: omregningTilFuldtAarRef,
});

const LOCATIONS = Object.freeze({
  arbejdsgiver: loc('arbejdsgiver'),
  offentligtOmraade: loc('offentligtOmraade'),
  ansaettelsesform: loc('ansaettelsesform'),
  pensionSatsvalg: loc('pensionSatsvalg'),
  fritvalgSatsvalg: loc('fritvalgSatsvalg'),
  ferietillaegSatsvalg: loc('ferietillaegSatsvalg'),
  overenskomstId: loc('overenskomstId'),
  overenskomstLoenmodtager: loc('overenskomstLoenmodtager'),
  overenskomstArbejdsgiver: loc('overenskomstArbejdsgiver'),
  reguleringsdato: loc('reguleringsdato'),
  beregnStoreBededagstillaeg: loc('beregnStoreBededagstillaeg'),
  feriePct: loc('feriePct'),
  fritvalgPct: loc('fritvalgPct'),
  shSoPct: loc('shSoPct'),
  storeBededagPct: loc('storeBededagPct'),
  pensionPct: loc('pensionPct'),
  loenperiode: loc('loenperiode'),
  tillaegAngivesSom: loc('tillaegAngivesSom'),
  loenPaaHelligdage: loc('loenPaaHelligdage'),
  fuldLoenUnderFerie: loc('fuldLoenUnderFerie'),
  retTilSjetteFerieuge: loc('retTilSjetteFerieuge'),
  antalFeriedage: loc('antalFeriedage'),
  omregningTilFuldtAar: loc('omregningTilFuldtAar'),
});

/** Løntabellens navigationslokation – tabellen bygger selv sine celle-lokationer af den. */
const TABLE_LOCATION_NAV = Object.freeze({ route: APP_ROUTES.aarsloen, tabKey: null });


export function useAarsloenViewModel() {
  const evaluation = useInputEvaluation();

  const readerProjection = React.useMemo(
    () => buildAarsloenReaderProjection(evaluation.reader),
    [evaluation]
  );
  const { values, tableValidation, omregningGate, tableRowWarnings, tableCellWarnings, feriedageFieldIssues, tabelSatserUkendte, feriePctRuleIssue, feltadvarsler, feltringe } = readerProjection;

  const tabelRef = React.useRef<StandardLoenTableHandle | null>(null);

  // Omregning-toggle: den persisterede canonical værdi + den centrale gate. Toggle-visning og skjult indhold
  // reagerer på samme committed forudsætninger (gate). Togglen er et ALMINDELIGT persisteret felt gennem
  // `ToggleField` (§2.2/§2.7) – gaten leveres som dens `commit`-override, så en ugyldig aktivering afvises uden
  // at feltbindingen eller undo/redo-fokusmetadataen falder væk.

  const {
    checked: omregningChecked,
    effectiveEnabled: omregningAktiveret,
    decideToggle: decideOmregningToggle,
  } = useOmregningToggle({ gate: omregningGate, tabelRef });

  // Fatal-gate (§1.6/§2.9): et satsinput uden for 0–100 (eller antalFeriedage uden for 0–99) er en RØD
  // feltfejl. Projektionen kalder da IKKE motoren (`calculation === null`), så der findes intet resultat at
  // vise – en beregning på den skjulte tomværdi ville være misvisende.
  const { calculation } = readerProjection;
  const harFatalBeregningsFejl = calculation === null || calculation.harFatalBeregningsFejl;

  // Beregningsfelterne læses kun når der ER et resultat; ellers viser siden '—' (harFatalBeregningsFejl).
  const periodeData = calculation?.periodeData ?? null;
  // SH-dage har sit eget grundlag (perioderne), så antallet vises, selv om årslønnen er spærret af en sats.
  const shDageAntal = readerProjection.shDage?.shDageAntal ?? null;
  const beregnetAarsloen = calculation?.beregnetAarsloen ?? 0;
  // `metode: 'ingen'` er modellens kanoniske "ingen beregning" – samme variant motoren selv returnerer, når
  // input ikke rækker til en metode. Ingen opdigtede tal.
  const beregningsData = calculation?.beregningsData ?? AARSLOEN_BEREGNING_INGEN;
  // Løntabellens rækkeadvarsler (identisk række, periode efter dags dato) står først i «Advarsler»: de navngiver
  // rækken, den gule ring sidder på. De er sidens egne og når ikke dokumentet.
  const advarsler = React.useMemo(
    () => [
      // Den første markerede celle er linkets mål (StandardLoenRowWarning.cells).
      ...tableRowWarnings.map((warning) => ({
        message: warning.summaryMessage,
        ...(warning.cells[0] === undefined ? {} : { address: warning.cells[0].address }),
      })),
      // Advarslerne på et bestemt felt fører til det første af felterne.
      ...feltadvarsler.map(({ tekst, felter }) => ({
        message: tekst,
        ...(felter[0] === undefined ? {} : { address: felter[0].felt.address, fieldId: felter[0].felt.descriptor.id }),
      })),
      ...(calculation?.fejlmeddelelser ?? []).map((message) => ({ message })),
    ],
    [calculation, feltadvarsler, tableRowWarnings]
  );
  // Den kritiske beregningsfejl som `PageMessage`, ikke som rå streng: rækken må ikke kunne vises uden indhold.
  // Her stod tidligere `?? []` på et `string | null`-felt – et tomt array er truthy, så "Kritisk Fejl"-boksen
  // stod permanent øverst på siden UDEN tekst. `pageMessage()` normaliserer null/tom/whitespace til ÉN
  // fraværs-variant, og `hasPageMessage` afgør, om den står i «Fejl og advarsler». Se `components/layout/pageMessage.ts`.
  const beregningsFejl = pageMessage(calculation?.beregningsFejl);

  // Dokument-download. Begge outputs deler ÉN kildekontekst, så årsløns-projektionen kun bygges én gang pr.
  // revision, uanset at siden tegner to knapper. Hele preflighten – settle, frisk capture, token-lighed, gate –
  // ejes af definitionerne; her er kun blokerings-FEEDBACKEN tilbage (flash af den fejlende celle).
  const documentContext = useMineoDocumentSourceContext();
  const aarsloenDownload = useMineoDocumentOutputWithContext(aarsloenDocumentDefinition, undefined, documentContext);
  const shDageDownload = useMineoDocumentOutputWithContext(shDageDocumentDefinition, undefined, documentContext);

  const runAarsloenDownload = React.useCallback(async () => {
    const outcome = await aarsloenDownload.download(undefined);
    if (outcome.status === 'rejected' && outcome.rejection.kind === 'gate-blocked') {
      // En blokeret knap ryster ikke (kun toggles gør, page-component-contract §11.1); celle-flashet
      // PEGER derimod et sted hen. Knappen er en bevidst handling, så cellen må gerne scrolles frem.
      const firstError = tableValidation.errors[0];
      if (firstError?.kind === 'cell') tabelRef.current?.flashError(firstError, 'scrollIntoView');
    }
  }, [aarsloenDownload, tableValidation.errors]);

  const runShDageDownload = React.useCallback(async () => {
    await shDageDownload.download(undefined);
  }, [shDageDownload]);

  // De to outputs deler én linje i «Fejl og advarsler». Gate-blokeringer bærer ingen besked (felt- og cellefejl
  // står allerede i boksen; en helt tom tabel er ikke en fejl), så linjen viser kun et stale-afbrud eller en død DEV-server.
  // En blokeret årsløn-download besvares desuden med celle-flash.
  const downloadErrorMessage = firstPageMessage(
    pageMessage(aarsloenDownload.errorMessage),
    pageMessage(shDageDownload.errorMessage)
  );

  const canShowOmregning = omregningAktiveret && periodeData !== null;
  // «Fuld løn under ferie» og «Løn på helligdage» vises kun, når de læses – samme prædikat som advarslerne
  // og feltgaten (`resolveAarsloenFeriePctManglerIssue`): omregningens EFFEKTIVE tilstand, ikke om der findes et
  // resultat. Hang synligheden på resultatet, ville en blokerende mangel, som valget selv udløser (tom feriesats ved
  // «Fuld løn under ferie» fra), skjule netop det valg – en blindgyde, hvor fejlen ikke kan rettes.
  const visLoenforholdValg = erAarsloenLoenforholdValgRelevante(values, omregningAktiveret);
  const foelgerOffentligeRegler = foelgerAarsloenOffentligeRegler(values);
  // …og dér, hvor de læses: placeringen afgøres alene af tillægsgrundlaget og arbejdsgiveren øverst på siden, så omregningen
  // længere nede aldrig får valgene til at dukke op i Lønforhold ovenfor (siden udfyldes oppefra og ned).
  const loenforholdValgPlacering: 'loenforhold' | 'beregningsprincipper' | null = !visLoenforholdValg
    ? null
    : values.tillaegAngivesSom === 'overenskomst' || foelgerOffentligeRegler ? 'loenforhold' : 'beregningsprincipper';
  const loenregelvalg = resolveAarsloenOverenskomstValg(values);
  const visSjetteFerieugeILoenforhold = erAarsloenSjetteFerieugeISatsen(values);

  // Valgene, der kan ændre udgangspunktet for «Ret til 6. ferieuge», i ét fortryd-trin.
  const commits = {
    arbejdsgiver: createAarsloenLoenforholdCommit({
      values, field: FIELDS.arbejdsgiver, location: LOCATIONS.arbejdsgiver, efter: (arbejdsgiver) => ({ arbejdsgiver }),
    }),
    offentligtOmraade: createAarsloenLoenforholdCommit({
      values, field: FIELDS.offentligtOmraade, location: LOCATIONS.offentligtOmraade, efter: (offentligtOmraade) => ({ offentligtOmraade }),
    }),
    ansaettelsesform: createAarsloenLoenforholdCommit({
      values, field: FIELDS.ansaettelsesform, location: LOCATIONS.ansaettelsesform, efter: (ansaettelsesform) => ({ ansaettelsesform }),
    }),
    tillaegAngivesSom: createAarsloenLoenforholdCommit({
      values,
      field: FIELDS.tillaegAngivesSom,
      location: LOCATIONS.tillaegAngivesSom,
      efter: (tillaegAngivesSom) => tillaegAngivesSom === undefined ? {} : { tillaegAngivesSom },
    }),
    overenskomstId: createAarsloenLoenforholdCommit({
      values,
      field: FIELDS.overenskomstId,
      location: LOCATIONS.overenskomstId,
      efter: (overenskomstId) => ({ overenskomstId }),
      base: createOverenskomstskiftCommit({
        field: FIELDS.overenskomstId,
        location: LOCATIONS.overenskomstId,
        nuvaerende: values.overenskomstId,
        satsfelter: FIELDS,
      }),
    }),
  };
  /** Den gule ring ved et felt, som «Fejl og advarsler» har en linje om. */
  const warningFor = <T,>(field: FieldRef<T>) => {
    const warning = feltringe.get(serializeFieldAddress(field.address));
    return warning === undefined ? {} : { warning };
  };

  // «Fejl og advarsler» samler alle blokerende fejl og mangler samt advarslerne.
  const issueRows = React.useMemo(() => buildAarsloenIssueRows({
    beregningsFejl: hasPageMessage(beregningsFejl) ? beregningsFejl.text : null,
    fieldIssues: readerProjection.fieldIssues,
    feriedageIssues: feriedageFieldIssues,
    tableErrors: tableValidation.errors,
    tableCellIssues: readerProjection.tableCellIssues,
    tableRowIds: values.tableData.map((row) => row.id),
    downloadError: hasPageMessage(downloadErrorMessage) ? downloadErrorMessage.text : null,
    warnings: advarsler,
  }), [advarsler, beregningsFejl, downloadErrorMessage, feriedageFieldIssues, readerProjection.fieldIssues, readerProjection.tableCellIssues, tableValidation.errors, values.tableData]);
  // Ved aktiv omregning – også for et helt år – står knappen på den afsluttende «Beregnet årsløn»-række.
  const visDownloadVedSammentaelling = !omregningAktiveret;
  const shouldShowFerieFields = shouldShowAarsloenFerieFields(values);
  const shouldShowShDageFields = React.useMemo(() => shouldShowAarsloenShDageFields(values), [values]);
  const indtastetEnhedSummary = React.useMemo(
    () => resolveAarsloenIndtastetEnhedSummary({
      tableData: values.tableData,
      periodeData,
      beregningsData,
      loenperiode: values.loenperiode,
    }),
    [beregningsData, periodeData, values.loenperiode, values.tableData]
  );

  return withPageMessages<'beregningsFejl' | 'downloadErrorMessage'>()({
    fields: FIELDS,
    locations: LOCATIONS,
    tableLocationNav: TABLE_LOCATION_NAV,
    tabelRef,
    values,
    /** Løntabellens beregnede kolonner – samme regler som beregningen og dokumentet. */
    beregnRaekke: readerProjection.loenregler.beregnRaekke,
    /**
     * En sats er ukendt – tom påkrævet feriesats eller overenskomstsatser, der ikke kan slås op:
     * tabellens afledte kolonner viser «—» som sammentællingen.
     */
    tabelSatserUkendte,
    /** Kryds-række-dubletter som feltissues – gør de gentagne rækkers celler røde. */
    tableCellWarnings,
    /** Den afledte feriedage-grænse (feltet må ikke overstige periodens egne hverdage). */
    feriedageIssue: feriedageFieldIssues[0],
    /** Feriegodtgørelse ved fuld løn under ferie – satsfeltets røde ring (`feriepenge-begreber-contract.md` §2c). */
    feriePctRuleIssue,
    // Omregning
    omregningChecked,
    omregningAktiveret,
    decideOmregningToggle,
    canShowOmregning,
    loenforholdValgPlacering,
    visFuldLoenUnderFerie: erAarsloenFuldLoenUnderFerieRelevant(values, omregningAktiveret),
    // Private eller offentlige lønregler
    loenregelvalg,
    foelgerOffentligeRegler,
    visOffentligtOmraade: erAarsloenLoenregelfeltRelevant('offentligtOmraade', values),
    visAnsaettelsesform: erAarsloenLoenregelfeltRelevant('ansaettelsesform', values),
    visSjetteFerieugeILoenforhold,
    offentligSatsvisning: readerProjection.offentligSatsvisning,
    commits,
    warningFor,
    // Beregning
    harFatalBeregningsFejl,
    beregnetAarsloen,
    beregningsData,
    beregningsFejl,
    issueRows,
    shDageAntal,
    indtastetEnhedSummary,
    visDownloadVedSammentaelling,
    // Synlighed
    shouldShowFerieFields,
    shouldShowShDageFields,
    // Dokumenter
    aarsloenDownload,
    shDageDownload,
    downloadErrorMessage,
    runAarsloenDownload,
    runShDageDownload,
    // `withPageMessages` KONTROLLERER besked-felterne mod `PageMessage` gennem sin `TVm extends
    // PageMessageFields<TKeys>`-constraint, mens `TVm` infereres, så alle øvrige felter beholder deres præcise
    // type. Det er den grænse, den tomme "Kritisk Fejl"-boks manglede: uden den er sidens context-type
    // inferensen selv, og en forkert typet besked har intet at afvige fra. Et efterstillet `satisfies
    // PageMessageFields<…>` ville derimod indsnævre literalen til KUN besked-felterne, så `fields`/`locations`
    // blev excess-property-fejl – constrainten er det rigtige sted for kontrollen.
  });
}
