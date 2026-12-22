import * as React from 'react';
import type { ErstatningsopgoerelseValues, StamdataValues } from '../../../../schemas/formSchemas';
import { useAppSettings } from '../../../../contexts/useAppSettings';
import { useInputEditPort } from '../../../../inputCore/react/inputRuntimeContext';
import {
  buildRowHistoryOrigin,
  useCollectionRows,
  type CollectionRowOrigin,
} from '../../../../inputCore/react/useCollectionRows';
import {
  deleteRow,
  inputTransactionStep,
  structuralInputTransaction,
} from '../../../../inputCore/inputReducer';
import type { CollectionRef } from '../../../../inputCore/fieldAddress';
import { APP_ROUTES } from '../../../../config/pageNavigation';
import { EO_TAB_KEYS } from '../../../../config/eoTabKeys';
import {
  eoLoenindkomstAnsaettelsesforholdCollection,
  eoEmploymentFields,
  eoLoenindkomstSatsFields,
} from '../../../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import { eoSfggAnsaettelsesforholdCollection } from '../../../../inputCore/catalog/erstatningsopgoerelseDescriptors';
import { createDefaultLoenindkomstAnsaettelsesforhold } from '../../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { assessLoenindkomstSatser } from '../../../../domain/erstatningsopgoerelse/validation/loenindkomstSatsAssessment';
import { resolveTillaegSomBeloebVedDelvis } from '../../../../domain/erstatningsopgoerelse/validation/tillaegSomBeloebAdvarsel';
import { resolveFerieydelseOmregningTekst } from '../../../../domain/erstatningsopgoerelse/helpers/ferieydelseOmregning';
import { resolveArbejdsgiveradvarsler } from '../../../../domain/erstatningsopgoerelse/helpers/arbejdsgiverkontrol';
import { findManglendeLoenregelsvarFor } from '../../../../domain/erstatningsopgoerelse/helpers/manglendeLoenregelsvar';
import { resolveOffentligSatsvisningForKort } from '../../../../domain/erstatningsopgoerelse/helpers/offentligSatsvisning';
import type { OffentligSatsvisning } from '../../../../domain/loen/loenpakkeOversigt';
import { manglerLoenraekkerneSatser } from '../../../../domain/erstatningsopgoerelse/helpers/offentligeSatsmangler';
import { selectLoenindkomstSatsTabelFieldIssues } from '../../../../domain/erstatningsopgoerelse/eoInputIssues';
import { buildFieldIssueSet, type FieldIssue, type FieldIssueSet } from '../../../../inputCore/inputIssue';
import { toAnyFieldRef, toAnyFieldRefWithLabel, type AnyFieldRef } from '../../../../inputCore/fieldDescriptor';
import { deriveLoenindkomstVm } from '../../../../domain/erstatningsopgoerelse/viewModel/loenindkomstDerivations';
import { scrollTargetIntoView } from '../../../../utils/scrollTargetIntoView';
import { useLoentrinFinder } from '../shared/useLoentrinFinder';
import { resolveActionGate } from '../../../inputs/actionGate';
import type { SerializedFieldAddress } from '../../../../inputCore/fieldAddress';
import { buildFieldWarningMap, type FieldWarning } from '../../../../inputCore/fieldWarning';
import { resolveLoenindkomstRowWarnings } from '../../../../domain/erstatningsopgoerelse/validation/eoIncomeRowWarnings';
import { resolveLoenudviklingFieldWarnings } from '../../../../domain/erstatningsopgoerelse/loenudviklingFieldWarnings';
import { getToday } from '../../../../config/dateRanges';
import { isISODateString } from '../../../../types/branded';
import { formatAnsaettelsesforholdKortOverskrift } from '../../../../domain/erstatningsopgoerelse/helpers/indtaegtPerioder';
import { useSfggEnhedsskiftBekraeftelse } from '../../../../domain/erstatningsopgoerelse/react/useSfggEnhedsskiftBekraeftelse';
import { medAnsaettelsesforholdValg } from '../../../../domain/erstatningsopgoerelse/sfggFravaersdageEnhedsskift';

type Employment = ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];
const MAX_ANSAETTELSESFORHOLD = 10;
const employmentCollection = eoLoenindkomstAnsaettelsesforholdCollection.template as CollectionRef;
const sfggCollection = eoSfggAnsaettelsesforholdCollection.template as CollectionRef;

/**
 * Ansættelsesforholdenes lokation. ÉT sted, fordi både hookens rækkehandlinger og den direkte
 * slette-transaktion nedenfor skal give SAMME destination – ellers ville en undo af "tilføj" og en undo af
 * "slet" navigere forskelligt (§2.7).
 */
const EMPLOYMENT_ROW_ORIGIN: CollectionRowOrigin = {
  locationId: 'erstatningsopgoerelse.loenindkomstAnsaettelsesforhold',
  route: APP_ROUTES.erstatningsopgoerelse,
  tabKey: EO_TAB_KEYS.LOENINDKOMST,
};

export type LoenindkomstViewModelParams = Readonly<{
  eoValues: ErstatningsopgoerelseValues;
  eoErrors: FieldIssueSet;
  stamdataValues: StamdataValues;
}>;

/** EO-lønindkomst: reader-afledt visning og kun typed række-/feltcommands som write-grænse. */
export function useLoenindkomstViewModel({ eoValues, eoErrors, stamdataValues }: LoenindkomstViewModelParams) {
  const { settings } = useAppSettings();
  const edit = useInputEditPort();
  // Ansættelsesforholdene bor på lønindkomst-fanen; destinationen følger rækkehandlingen, så en undo af
  // tilføj/slet ansættelsesforhold navigerer tilbage hertil (§2.7).
  const rows = useCollectionRows<Employment>(employmentCollection, EMPLOYMENT_ROW_ORIGIN);
  const employments = eoValues.loenindkomstAnsaettelsesforhold;
  const derived = React.useMemo(() => deriveLoenindkomstVm({
    loenindkomstAnsaettelsesforhold: employments,
    beregnesUdFra: eoValues.beregnesUdFra,
    tafBeregningsperiodeFra: eoValues.tafBeregningsperiodeFra,
    tafBeregningsperiodeTil: eoValues.tafBeregningsperiodeTil,
    ferieperioder: eoValues.ferieperioder,
    fravaerPerioder: eoValues.fravaerPerioder,
    eoValues,
    skadedato: stamdataValues.skadedato,
    skadestype: stamdataValues.skadestype,
  }), [employments, eoValues, stamdataValues.skadedato, stamdataValues.skadestype]);

  // Én vurdering pr. ansættelsesforhold giver både feltmarkeringer og afgørelsen om at skjule afledte beløb.
  const { satsIssues, ukendteSatserByAfId, satsWarnings } = React.useMemo(() => {
    const issues: FieldIssue[] = [];
    // Både cellens egne fejl og dækningsfejl gør tillæggene ukendte.
    const mangler = new Set(Object.keys(selectLoenindkomstSatsTabelFieldIssues(eoErrors)));
    // Feriesatsens advarsler og de satser, der strider mod «Arbejdsgiver», deler felt og dermed ring.
    const advarsler: { cells: readonly AnyFieldRef[]; cellMessage: string }[] = resolveArbejdsgiveradvarsler(eoValues, stamdataValues)
      .flatMap(({ fund }) => fund.map(({ felt, besked }) => ({ cells: [felt], cellMessage: besked })));
    for (const employment of employments) {
      if (manglerLoenraekkerneSatser(eoValues, employment) || findManglendeLoenregelsvarFor(eoValues, employment) !== undefined) {
        mangler.add(employment.id);
      }
      const fund = assessLoenindkomstSatser(employment, { beregnesUdFra: eoValues.beregnesUdFra });
      for (const finding of fund) {
        if (finding.kind === 'missing') {
          // En manglende feriesats blokerer i «Fejl og advarsler» uden selv at få en ring.
          mangler.add(employment.id);
          continue;
        }
        if (finding.kind === 'unusual') {
          const field = finding.satsRaekkeId === undefined
            ? eoEmploymentFields.feriePct.bind(employment.id)
            : eoLoenindkomstSatsFields.feriePct.bind(employment.id, finding.satsRaekkeId);
          advarsler.push({ cells: [toAnyFieldRef(field)], cellMessage: finding.message });
          continue;
        }
        // En rød sats er ukendt som alle andre røde satser: tabellens afledte kolonner viser «—» og ikke beløb regnet
        // med en sats, der spærrer dokumenterne.
        mangler.add(employment.id);
        // Kun ved «Beregningsperiode» kan svaret på «Fuld løn under ferie» gøre satsen rød.
        issues.push(Object.freeze({
          kind: 'field' as const,
          code: `erstatningsopgoerelse.loenindkomstSatser.${finding.field}.${finding.kind}`,
          severity: 'error' as const,
          field: toAnyFieldRefWithLabel(eoEmploymentFields[finding.field].bind(employment.id), finding.label),
          reason: 'rule' as const,
          message: finding.message,
        }));
      }
    }
    return {
      satsIssues: buildFieldIssueSet(issues),
      ukendteSatserByAfId: mangler,
      satsWarnings: buildFieldWarningMap(advarsler),
    };
  }, [employments, eoValues, eoErrors, stamdataValues]);

  /**
   * Indtægtstabellens gule ring pr. ansættelsesforhold: identisk række, periode efter dags dato og negativ
   * samlet løn. Samme domæneregel giver linjerne i «Fejl og advarsler».
   */
  const tableCellWarningsByAfId = React.useMemo<ReadonlyMap<string, ReadonlyMap<SerializedFieldAddress, FieldWarning>>>(() => {
    const today = getToday();
    const skadedato = isISODateString(stamdataValues.skadedato) ? stamdataValues.skadedato : undefined;
    return new Map(employments.map((employment) => [
      employment.id,
      buildFieldWarningMap(resolveLoenindkomstRowWarnings(eoValues, employment, skadedato, today)),
    ]));
  }, [employments, eoValues, stamdataValues.skadedato]);

  // Sættes af domænet, som også giver linjen i «Fejl og advarsler».
  const tillaegSomBeloebAdvarselByAfId = React.useMemo(
    () => resolveTillaegSomBeloebVedDelvis(eoValues, { skadedatoISO: stamdataValues.skadedato }),
    [eoValues, stamdataValues.skadedato]
  );
  const { getAnvendtReguleringsdatoForAnsaettelsesforhold } = derived;
  const ferieydelseOmregningByAfId = React.useMemo<ReadonlyMap<string, string>>(
    () => new Map(employments.flatMap((employment) => {
      const tekst = resolveFerieydelseOmregningTekst(
        eoValues, employment, getAnvendtReguleringsdatoForAnsaettelsesforhold(employment),
      );
      return tekst === undefined ? [] : [[employment.id, tekst] as const];
    })),
    [employments, eoValues, getAnvendtReguleringsdatoForAnsaettelsesforhold]
  );
  /** Satslisterne og «Sådan beregnes lønnen» på kortene, hvor de offentlige lønregler gælder. */
  const offentligSatsvisningByAfId = React.useMemo<ReadonlyMap<string, OffentligSatsvisning>>(
    () => new Map(employments.flatMap((employment) => {
      const visning = resolveOffentligSatsvisningForKort(
        eoValues, stamdataValues, employment, getAnvendtReguleringsdatoForAnsaettelsesforhold(employment),
      );
      return visning === undefined ? [] : [[employment.id, visning] as const];
    })),
    [employments, eoValues, stamdataValues, getAnvendtReguleringsdatoForAnsaettelsesforhold]
  );

  /**
   * Lønudviklingens gule ringe (de manuelle tabeller og anciennitetsdatoen). Tolerancen er Indstillingernes, som i
   * rækkebyggeren, der giver linjerne i «Fejl og advarsler».
   */
  const loenudviklingWarnings = React.useMemo(
    () => resolveLoenudviklingFieldWarnings(eoValues, stamdataValues, settings.allowReguleringMedUdloebMedMaaneder),
    [eoValues, stamdataValues, settings.allowReguleringMedUdloebMedMaaneder]
  );

  // De overenskomst-/lovbundne satser skrives IKKE herfra. Reader-projektionen udleder dem før denne
  // viewmodel, så de aldrig bliver persisteret brugerinput eller et selvstændigt history-trin.

  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [deleteTargetId, setDeleteTargetId] = React.useState<string | null>(null);
  const [scrollTargetId, setScrollTargetId] = React.useState<string | null>(null);
  // Dialogen nævner kortets egen overskrift (nummer + navn), så to kort med samme navn kan skelnes.
  const deleteTargetIndex = employments.findIndex((employment) => employment.id === deleteTargetId);
  const deleteTargetHeading = deleteTargetIndex < 0
    ? null
    : formatAnsaettelsesforholdKortOverskrift(employments[deleteTargetIndex]?.navnPaaArbejdssted, deleteTargetIndex);
  const loentrinFinder = useLoentrinFinder();
  // Kortenes valg, der kan skifte fraværsdagenes enhed på ET HVILKET SOM HELST kort, deler én bekræftelse.
  const sfggEnhedsskiftBekraeftelse = useSfggEnhedsskiftBekraeftelse(eoValues);
  const sfggEnhedsskift = {
    ...sfggEnhedsskiftBekraeftelse,
    /** Sagen, som den ser ud efter et valg på ét kort – det, bekræftelsen sammenligner med. */
    efterKortvalg: (ansaettelsesforholdId: string, aendring: Partial<Employment>) =>
      medAnsaettelsesforholdValg(eoValues, ansaettelsesforholdId, aendring),
  };

  /**
   * Tilføj sker uden bekræftelse – Ctrl+Z fortryder handlingen, så en dialog beskytter ikke mod noget – og
   * det nye kort rulles frem som ved «Flyt op/ned». Ellers kan det nye korts top ligge under skærmens kant,
   * så brugeren ikke kan se, at handlingen lykkedes.
   */
  const handleAdd = React.useCallback(() => {
    if (rows.rowIds.length >= MAX_ANSAETTELSESFORHOLD) return;
    const employment = createDefaultLoenindkomstAnsaettelsesforhold(settings);
    rows.insert(employment);
    setScrollTargetId(employment.id);
  }, [rows, settings]);
  const handleDeleteConfirm = React.useCallback(() => {
    if (deleteTargetId === null) return;
    const steps = [inputTransactionStep(deleteRow(employmentCollection, deleteTargetId))];
    if (eoValues.sfggAnsaettelsesforhold.some((row) => row.ansaettelsesforholdId === deleteTargetId)) {
      steps.push(inputTransactionStep(deleteRow(sfggCollection, deleteTargetId)));
    }
    // Transaktionen sletter i TO collections, men destinationen er den brugerudløste primære: tabellen over
    // ansættelsesforhold. SFGG-rækken er en afledt konsekvens, ikke stedet brugeren handlede (§2.7).
    edit.dispatch(
      structuralInputTransaction(steps),
      buildRowHistoryOrigin(employmentCollection, EMPLOYMENT_ROW_ORIGIN)
    );
    setDeleteDialogOpen(false);
    setDeleteTargetId(null);
  }, [deleteTargetId, eoValues.sfggAnsaettelsesforhold, edit]);
  const move = React.useCallback((employmentId: string, offset: -1 | 1) => {
    const index = rows.rowIds.indexOf(employmentId);
    const target = index + offset;
    if (index < 0 || target < 0 || target >= rows.rowIds.length) return;
    const ordered = [...rows.rowIds];
    [ordered[index], ordered[target]] = [ordered[target]!, ordered[index]!];
    rows.reorder(ordered);
    setScrollTargetId(employmentId);
  }, [rows]);
  React.useEffect(() => {
    if (scrollTargetId === null) return;
    const handle = window.requestAnimationFrame(() => {
      scrollTargetIntoView(document.querySelector<HTMLElement>(`[data-mineo-row-id="${scrollTargetId}"]`), { force: true });
      setScrollTargetId(null);
    });
    return () => window.cancelAnimationFrame(handle);
  }, [employments, scrollTargetId]);

  // Reguleringssats-downloaden ligger IKKE her: den er pr. ansættelsesforhold, og dens
  // aktiveringsidentitet er `af.id`. `AnsaettelsesforholdCard` komponerer derfor sin egen
  // `useReguleringDocumentAction` pr. kort.

  return {
    ...derived,
    skadedato: stamdataValues.skadedato,
    skadestype: stamdataValues.skadestype,
    satsIssues,
    satsWarnings,
    ferieydelseOmregningByAfId,
    offentligSatsvisningByAfId,
    tillaegSomBeloebAdvarselByAfId,
    tableCellWarningsByAfId,
    ukendteSatserByAfId,
    loenudviklingWarnings,
    loentrinFinder,
    sfggEnhedsskift,
    deleteDialogOpen,
    setDeleteDialogOpen,
    setDeleteTargetId,
    deleteTargetHeading,
    totalAnsaettelsesforhold: employments.length,
    cannotAddMore: employments.length >= MAX_ANSAETTELSESFORHOLD,
    /**
     * Tilføj-knappens gate, udledt ÉT sted. Både `AnsaettelsesforholdCard` og den tomme flades knap i
     * `LoenindkomstTab` tegner samme handling; ville de hver især parre `cannotAddMore` med en
     * håndskrevet tekst, kunne grænsen og dens forklaring drifte fra hinanden (og gjorde det: begge
     * havde `10` skrevet i hånden ved siden af konstanten, der håndhæver grænsen).
     */
    addAnsaettelsesforholdGate: resolveActionGate(
      employments.length >= MAX_ANSAETTELSESFORHOLD
        ? [{
          kind: 'limit',
          message: `Maksimalt ${String(MAX_ANSAETTELSESFORHOLD)} ansættelsesforhold`,
        }]
        : []
    ),
    showDeleteButton: employments.length > 0,
    handleAdd,
    handleDeleteConfirm,
    handleMoveUp: (id: string) => move(id, -1),
    handleMoveDown: (id: string) => move(id, 1),
  };
}
