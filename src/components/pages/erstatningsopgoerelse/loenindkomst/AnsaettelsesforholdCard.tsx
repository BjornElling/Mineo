import { erStoreBededagstillaegRelevant } from '../../../../domain/loen/storeBededagstillaeg';
import { Box, MenuItem, Typography } from '@mui/material';
import OverenskomstVaelger from '../../../common/OverenskomstVaelger';
import { AnsaettelsesformRow, ArbejdsgiverRow, OffentligtOmraadeRow } from '../../../common/loenregler/LoenregelRows';
import OffentligeSatsfelter, { type Feltfeedback, type OffentligeSatsbindinger } from '../../../common/loenregler/OffentligeSatsfelter';
import Loenoversigt from '../../../common/loenregler/Loenoversigt';
import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DeleteIcon from '@mui/icons-material/Delete';
import TextField from '../../../../inputCore/react/fields/TextField';
import DateField from '../../../../inputCore/react/fields/DateField';
import ChoiceField from '../../../../inputCore/react/fields/ChoiceField';
import PercentField, { DerivedPercentField } from '../../../../inputCore/react/fields/PercentField';
import RadioField from '../../../../inputCore/react/fields/RadioField';
import ToggleField from '../../../../inputCore/react/fields/ToggleField';
import MappedToggleField from '../../../../inputCore/react/fields/MappedToggleField';
import StandardLoenTable from '../../../tables/StandardLoenTable';
import {
  eoEmploymentFields,
  eoEmploymentFilterFields,
  eoEmploymentManual,
  loenindkomstSatsRowsOf,
} from '../../../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import LoenindkomstSatsTable from '../../../tables/LoenindkomstSatsTable';
import {
  erLoenindkomstSatsTabelAktiv,
  harFaktiskLoenFraStoreBededagStart,
  resolveFoersteSatsRaekkeId,
} from '../../../../domain/erstatningsopgoerelse/helpers/loenindkomstSatsTabel';
import { serializeFieldAddress, type CollectionRef } from '../../../../inputCore/fieldAddress';
import type { FieldRef } from '../../../../inputCore/fieldDescriptor';
import { createEoStandardLoenFieldSet } from '../../../../domain/erstatningsopgoerelse/eoStandardLoenFieldSet';
import FloatingActionButton from '../../../ui/FloatingActionButton';
import ContentBox from '../../../layout/ContentBox';
import LabeledControlRow from '../../../layout/LabeledControlRow';
import type { ErstatningsopgoerelseValues } from '../../../../schemas/formSchemas';
import { LOENPERIODE_LABELS } from '../../../../schemas/formSchemas';
import { TILLAEG_ANGIVES_SOM } from '../../../../types/loen';
import InfoTooltipIcon from '../../../common/InfoTooltipIcon';
import {
  formatAnvendtReguleringsdatoInfoTooltip,
  resolveAnvendtReguleringsdatoReferenceText,
  resolveSkadeEllerAnmeldelsesdatoReference,
} from '../../../../domain/erstatningsopgoerelse/helpers/eoDateReferenceText';
import {
  getReguleringsDatoIntervalForOverenskomst,
  isOffentligOverenskomstId,
} from '../../../../data/overenskomstRates';
import { getReguleringsDatoIntervalForStatistikModel } from '../../../../data/statistiskeRates';
import { getReguleringsDatoIntervalForKRL, type KRLSatstabelId } from '../../../../data/krlRates';
import { getReguleringsDatoIntervalForKlLoenaftaler } from '../../../../data/klLoenaftaler';
import {
  resolveLockedOverenskomstSatsTooltip,
  resolveOverenskomstSatsBindings,
  resolvePrivatOverenskomstDaekning,
  type OverenskomstSatsField,
} from '../../../../domain/loen/overenskomstSatser';
import LoenudviklingFields from '../loenudvikling/LoenudviklingFields';
import AnciennitetstillaegFields from '../loenudvikling/AnciennitetstillaegFields';
import SygeferiegodtgoerelseSection from './SygeferiegodtgoerelseSection';
import { useLoenindkomstVm } from './loenindkomstContext';
import { useReguleringDocumentAction } from '../../../../domain/erstatningsopgoerelse/react/useReguleringDocumentAction';
import { APP_ROUTES } from '../../../../config/pageNavigation';
import { EO_TAB_KEYS } from '../../../../config/eoTabKeys';
import { capitalizeFirstCharDa } from '../../../../utils/formatUtils';
import { foelgerOffentligeRegler, resolveRelevanteLoenregelfelter } from '../../../../domain/loen/loenpakkeregler';
import { OFFENTLIG_BELOEB_HJAELP } from '../../../../domain/loen/offentligeLoentekster';
import { harEgneLoentrin } from '../../../../domain/loen/offentligeYdelserForSag';
import { createOverenskomstskiftCommit } from '../../../../domain/loen/overenskomstskiftCommit';
import { createFieldWarning } from '../../../../inputCore/fieldWarning';
import { activeFieldIssue } from '../../../../inputCore/inputIssue';
import { erLoenudviklingFeltRelevant } from '../../../../domain/erstatningsopgoerelse/helpers/eoInputRelevance';
import { formatAnsaettelsesforholdKortOverskrift } from '../../../../domain/erstatningsopgoerelse/helpers/indtaegtPerioder';
import { useInputReadPort } from '../../../../inputCore/react/inputRuntimeContext';
import { useFieldLabel } from '../../../../inputCore/react/useFieldLabel';
import { TILLAEG_SOM_BELOEB_VED_DELVIS_MESSAGE } from '../../../../domain/erstatningsopgoerelse/validation/tillaegSomBeloebAdvarsel';
import { resolveRetTilSjetteFerieuge, resolveSjetteFerieugeIndeholdtTekst } from '../../../../domain/erstatningsopgoerelse/helpers/retTilSjetteFerieuge';
import {
  erAnsaettelsesforholdOphoertRelevant,
  erSidsteArbejdsdagRelevant,
  erFuldLoenUnderFerieRelevant,
  erRetTilSjetteFerieugeRelevant,
} from '../../../../domain/erstatningsopgoerelse/helpers/eoInputRelevance';

type Ansaettelsesforhold = ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];

type ReguleringsDatoInterval = Readonly<{ fraDato: string; tilDato: string }>;

const formatReguleringsDatoInterval = (interval?: { fraDato: string; tilDato: string }): string => {
  if (!interval) return '';
  return `${interval.fraDato} - ${interval.tilDato}`;
};

const LOCKED_SATS_FIELD_SX = { width: '100px' } as const;

type Props = Readonly<{
  af: Ansaettelsesforhold;
  index: number;
}>;

/**
 * Ét ansættelsesforhold-kort på Loenindkomst-fanen. Forbruger den delte view-model via
 * `useLoenindkomstVm()` (jf. A1 – ingen prop-boring); kun de per-række-værdier `af` og `index`
 * gives som props. Adfærdsbevarende: markup'en er flyttet uændret ud af `LoenindkomstTab`'s
 * tidligere inline-`.map`-krop.
 */
export default function AnsaettelsesforholdCard({ af, index }: Props) {
  const {
    beregnesUdFra,
    tafBeregningsperiodeTil,
    sfggSixMonthWarningEmploymentIds,
    onNavigateToTabtArbejdsfortjeneste,
    skadedato,
    skadestype,
    satsIssues,
    satsWarnings,
    ferieydelseOmregningByAfId,
    offentligSatsvisningByAfId,
    tillaegSomBeloebAdvarselByAfId,
    getSatsTabelLaasning,
    tableCellWarningsByAfId,
    ukendteSatserByAfId,
    loenudviklingWarnings,
    manualBaseRowErrorsByAfId,
    loenudviklingIssues,
    loentrinFinder,
    derivedCalculatorByAfId,
    totalAnsaettelsesforhold,
    addAnsaettelsesforholdGate,
    showDeleteButton,
    handleAdd,
    setDeleteDialogOpen,
    setDeleteTargetId,
    getAnvendtReguleringsdatoForAnsaettelsesforhold,
    getSatserHeadingForAnsaettelsesforhold,
    getLoenudviklingBaseDate,
    resolveOverenskomstLabel,
    getSfggPresentation,
    handleMoveUp,
    handleMoveDown,
    sfggEnhedsskift,
  } = useLoenindkomstVm();

  /**
   * Reguleringssats-downloaden for NETOP dette ansættelsesforhold. Requesten er ren
   * identitet (`af.id`); alle værdier – grundlag, overenskomst, satsvalg, interval – genlæses friskt
   * i definitionen efter commit-barrieren. Tidligere læste kortet dem ved klik og sendte dem med,
   * så en åben, ikke-settlet editor gav et dokument på de gamle tal.
   */
  const reguleringDocument = useReguleringDocumentAction(
    React.useMemo(() => ({ scope: 'employment' as const, employmentId: af.id }), [af.id])
  );
  // Hvert kort har sin EGEN trigger-ref, nøglet på `af.id`. Alle kort bandt tidligere den samme ref, så
  // React efterlod den på det sidst monterede kort: åbnede man finderen fra et andet kort, vendte fokus
  // ved lukning tilbage til det NEDERSTE korts knap (keyboard-navigation.md §Popup-fokus-restore).
  const loentrinFinderTriggerRef = loentrinFinder.registerTrigger(af.id);
  const gruppeInputRef = React.useRef<HTMLInputElement | null>(null);

  const beregnRaekke = derivedCalculatorByAfId.get(af.id);
  if (beregnRaekke === undefined) throw new Error('Ansættelsesforholdet mangler løntabellens rækkeberegning');

  const field = <T,>(descriptor: { bind: (...ids: readonly string[]) => T }): T => descriptor.bind(af.id);
  const inputRead = useInputReadPort();
  const issueSnapshot = React.useSyncExternalStore(inputRead.subscribe, inputRead.getIssues, inputRead.getIssues);
  const saerligFraDatoReguleringField = field(eoEmploymentFields.saerligFraDatoRegulering);
  const saerligFraDatoReguleringIssue = activeFieldIssue(
    issueSnapshot,
    serializeFieldAddress(saerligFraDatoReguleringField.address)
  );
  const showSaerligFraDatoInfo = af.saerligFraDatoRegulering === undefined
    || saerligFraDatoReguleringIssue !== undefined;
  // route + tabKey er eksplicit navigation-metadata (§2.7); ansættelsesforholdets felter bor på Lønindkomstfanen.
  const location = (name: string) => ({
    locationId: `erstatningsopgoerelse.loenindkomstAnsaettelsesforhold:${af.id}:${name}`,
    route: APP_ROUTES.erstatningsopgoerelse,
    tabKey: EO_TAB_KEYS.LOENINDKOMST,
  });
  const standardLoenFieldSet = React.useMemo(() => createEoStandardLoenFieldSet(af.id), [af.id]);
  const manualCollection = {
    ...eoEmploymentManual.manualCollection.template,
    path: [{ kind: 'entity' as const, collection: 'loenindkomstAnsaettelsesforhold', entityId: af.id }],
  } as CollectionRef;
  const manualPercentCollection = {
    ...eoEmploymentManual.manualPercentCollection.template,
    path: [{ kind: 'entity' as const, collection: 'loenindkomstAnsaettelsesforhold', entityId: af.id }],
  } as CollectionRef;

  /**
   * Slår satsvurderingens kryds-felt-issue op på den SAMME bundne reference, feltet selv bruger. Ét
   * bindingssted: divergerede opslags-adressen fra feltets egen, ville markeringen forsvinde lydløst fra
   * feltet.
   */
  const satsIssueFor = (descriptor: { bind: (...ids: readonly string[]) => FieldRef<number | undefined> }) =>
    satsIssues.get(serializeFieldAddress(field(descriptor).address));
  const feriePctIssue = satsIssueFor(eoEmploymentFields.feriePct);
  // En usædvanlig sats og en sats, der strider mod «Arbejdsgiver», er gule og ikke-blokerende – ringen bæres af
  // `warning`, ikke af fejlkanalen, så den hverken farves rød eller spærrer.
  const warningFor = <T,>(ref: FieldRef<T>) => {
    const warning = satsWarnings.get(serializeFieldAddress(ref.address));
    return warning === undefined ? {} : { warning };
  };
  const offentligSatsvisning = offentligSatsvisningByAfId.get(af.id);
  const loenregelfelter = resolveRelevanteLoenregelfelter(af);
  const offentligeRegler = foelgerOffentligeRegler(af);
  const ferieydelseOmregning = ferieydelseOmregningByAfId.get(af.id);
  const sjetteFerieugeIndeholdt = resolveSjetteFerieugeIndeholdtTekst({ beregnesUdFra }, af, 'felt');
  const tillaegSomBeloebWarning = tillaegSomBeloebAdvarselByAfId.has(af.id)
    ? createFieldWarning(TILLAEG_SOM_BELOEB_VED_DELVIS_MESSAGE)
    : undefined;

  /**
   * Bindingen til den delte Lønudvikling-flade. Adresserne er bundet til NETOP dette
   * ansættelsesforhold (`af.id`), så to kort aldrig kan komme til at dele feltidentitet.
   */
  const loenudviklingBinding = {
    loenudviklingBeregningsgrundlag: {
      field: field(eoEmploymentFields.loenudviklingBeregningsgrundlag),
      location: location('loenudviklingBeregningsgrundlag'),
    },
    loenudviklingStatistikModel: {
      field: field(eoEmploymentFields.loenudviklingStatistikModel),
      location: location('loenudviklingStatistikModel'),
    },
    loenudviklingKRLSatstabel: {
      field: field(eoEmploymentFields.loenudviklingKRLSatstabel),
      location: location('loenudviklingKRLSatstabel'),
    },
    loenudviklingManuelNavn: {
      field: field(eoEmploymentFields.loenudviklingManuelNavn),
      location: location('loenudviklingManuelNavn'),
    },
    offentligLoenType: {
      field: field(eoEmploymentFields.offentligLoenType),
      location: location('offentligLoenType'),
    },
    offentligLoenTrin: {
      field: field(eoEmploymentFields.offentligLoenTrin),
      location: location('offentligLoenTrin'),
    },
    offentligLoenGruppe: {
      field: field(eoEmploymentFields.offentligLoenGruppe),
      location: location('offentligLoenGruppe'),
    },
    offentligLoenEkstraGrundloen: {
      field: field(eoEmploymentFields.offentligLoenEkstraGrundloen),
      location: location('offentligLoenEkstraGrundloen'),
    },
    offentligLoenEkstraGrundloenAngivesPer: {
      field: field(eoEmploymentFields.offentligLoenEkstraGrundloenAngivesPer),
      location: location('offentligLoenEkstraGrundloenAngivesPer'),
    },
  };

  const showOverenskomst = af.harOverenskomst;
  const showMedlemOpsagt = erAnsaettelsesforholdOphoertRelevant(af);
  const showSidsteArbejdsdag = erSidsteArbejdsdagRelevant(af);
  const isLastAnsaettelsesforhold = index === totalAnsaettelsesforhold - 1;
  const anvendtReguleringsdato = getAnvendtReguleringsdatoForAnsaettelsesforhold(af);
  const skadeEllerAnmeldelsesdato = resolveSkadeEllerAnmeldelsesdatoReference(skadestype);
  const anvendtReguleringsdatoReferenceText = resolveAnvendtReguleringsdatoReferenceText({
    anvendtReguleringsdato,
    skadedato,
    skadestype,
    beregnesUdFra,
    beregningsperiodeTil: tafBeregningsperiodeTil,
    saerligFraDatoRegulering: af.saerligFraDatoRegulering,
  });
  const anvendtReguleringsdatoReferenceLabel = capitalizeFirstCharDa(anvendtReguleringsdatoReferenceText);
  const satserHeading = getSatserHeadingForAnsaettelsesforhold(af);
  const satsTabelAktiv = erLoenindkomstSatsTabelAktiv(beregnesUdFra);
  const satsTabelLaasning = getSatsTabelLaasning(af);
  const loenudviklingBasis = af.loenudviklingBeregningsgrundlag;
  /**
   * Satsfelt der er BRUGERINPUT når det er frit, og AFLEDT når overenskomsten låser det.
   *
   * Den låste gren læser `af[satsField]` – altså reader-projektionen, som allerede har kørt
   * `applyAutoSatsFields` og dermed bærer overenskomstens sats. Præcis samme vej som
   * `storeBededagPct`, der hele tiden var koblet rigtigt.
   *
   * Fejlen dette lukker: kortet brugte låsningen KUN til `disabled` og lod `PercentField` hente
   * værdien gennem sin `FieldRef`, dvs. fra input-readeren, hvor brugerens (tomme) input står.
   * Feltet stod derfor blankt og låst, mens beregningen kørte på overenskomstens sats (SH/SO 7 %,
   * pension 10,15 %) – to kilder til ét tal, hvor kun den forkerte var synlig. Et låst felt må
   * aldrig bindes til readeren; det er projektionen der ejer værdien.
   */
  const satsBindings = resolveOverenskomstSatsBindings(af, anvendtReguleringsdato);
  const privatOverenskomstDaekning = resolvePrivatOverenskomstDaekning(af);
  const renderSatsField = (satsField: OverenskomstSatsField) => {
    const shared = {
      name: `${af.id}:${satsField}`,
      sx: LOCKED_SATS_FIELD_SX,
    } as const;
    const lockedTooltip = resolveLockedOverenskomstSatsTooltip(
      satsBindings[satsField], privatOverenskomstDaekning, anvendtReguleringsdato,
      formatAnvendtReguleringsdatoInfoTooltip(anvendtReguleringsdatoReferenceText, undefined),
    );
    return satsBindings[satsField].kind !== 'bruger'
      ? (
        <DerivedPercentField
          value={af[satsField]}
          accessibleName={eoEmploymentFields[satsField].label}
          {...(lockedTooltip === undefined ? {} : { infoTooltipText: lockedTooltip })}
          {...shared}
        />
      )
      : (
        <PercentField
          field={field(eoEmploymentFields[satsField])}
          location={location(satsField)}
          {...warningFor(field(eoEmploymentFields[satsField]))}
          {...shared}
        />
      );
  };
  const erOffentligOverenskomst = Boolean(
    af.overenskomstId && isOffentligOverenskomstId(af.overenskomstId)
  );
  const loenudviklingBaseDate = getLoenudviklingBaseDate(af);
  const openLoentrinFinderForCard = () => {
    loentrinFinder.openFinder({
      overenskomstId: af.overenskomstId,
      offentligLoenType: af.offentligLoenType,
      // Nøglen er kortets egen: knappen er registreret under den, og indtastningen huskes pr. ansættelsesforhold.
      key: af.id,
      // Løntrinnet skal passe til lønnen på reguleringsdatoen, og et valgt resultat sættes ind på kortet.
      ...(anvendtReguleringsdato === undefined ? {} : { reguleringsdato: anvendtReguleringsdato }),
      insert: {
        loentrin: loenudviklingBinding.offentligLoenTrin,
        gruppe: loenudviklingBinding.offentligLoenGruppe,
        gruppeInputRef,
      },
    });
  };
  const anciennitetSatsPerTekst = af.anciennitetstillaegSatsAngivesPer === 'Time' ? 'time' : 'måned';
  // Samme prædikat som felternes relevans, så synlighed og læsning ikke kan drive fra hinanden.
  const showAnciennitetstillaegSection = erLoenudviklingFeltRelevant('anciennitet', {
    blokVist: beregnesUdFra === 'Beregningsperiode',
    grundlag: loenudviklingBasis,
    overenskomstId: af.overenskomstId,
    harAnciennitetstillaeg: Boolean(af.harAnciennitetstillaegEfterSkadedatoen),
  });
  // Lønudviklingens og sygeferiegodtgørelsens projekterede feltfejl og gule ringe slås op på feltets egen bundne
  // adresse.
  const loenudviklingIssueProps = <T,>(ref: FieldRef<T>) => {
    const key = serializeFieldAddress(ref.address);
    const issue = activeFieldIssue(loenudviklingIssues, key);
    const warning = loenudviklingWarnings.get(key);
    return {
      ...(issue === undefined ? {} : { crossFieldIssue: issue }),
      ...(warning === undefined ? {} : { warning }),
    };
  };
  const shouldShowReguleringsDatoInterval =
    loenudviklingBasis === 'Overenskomst' ||
    (loenudviklingBasis === 'Statistik' && Boolean(af.loenudviklingStatistikModel)) ||
    (loenudviklingBasis === 'KRL satstabel' && Boolean(af.loenudviklingKRLSatstabel)) ||
    loenudviklingBasis === 'KL-lønaftaler';

  const reguleringsDatoIntervalData: ReguleringsDatoInterval | undefined = (() => {
    if (!shouldShowReguleringsDatoInterval) return undefined;
    if (loenudviklingBasis === 'Overenskomst') {
      return getReguleringsDatoIntervalForOverenskomst(af.overenskomstId ?? '');
    }
    if (loenudviklingBasis === 'Statistik') {
      return getReguleringsDatoIntervalForStatistikModel(af.loenudviklingStatistikModel ?? '');
    }
    if (loenudviklingBasis === 'KRL satstabel' && af.loenudviklingKRLSatstabel) {
      return getReguleringsDatoIntervalForKRL(af.loenudviklingKRLSatstabel as KRLSatstabelId);
    }
    if (loenudviklingBasis === 'KL-lønaftaler') {
      return getReguleringsDatoIntervalForKlLoenaftaler();
    }
    return undefined;
  })();
  const reguleringsDatoInterval = formatReguleringsDatoInterval(reguleringsDatoIntervalData);

  const binding = <T,>(descriptor: { bind: (...ids: readonly string[]) => FieldRef<T> }, name: string) =>
    ({ field: field(descriptor), location: location(name), name: `${af.id}:${name}` });
  const satsbindinger: OffentligeSatsbindinger = {
    pensionSatsvalg: binding(eoEmploymentFields.pensionSatsvalg, 'pensionSatsvalg'),
    pensionPct: binding(eoEmploymentFields.pensionPct, 'pensionPct'),
    fritvalgSatsvalg: binding(eoEmploymentFields.fritvalgSatsvalg, 'fritvalgSatsvalg'),
    fritvalgPct: binding(eoEmploymentFields.fritvalgPct, 'fritvalgPct'),
    ferietillaegSatsvalg: binding(eoEmploymentFields.ferietillaegSatsvalg, 'ferietillaegSatsvalg'),
    feriePct: binding(eoEmploymentFields.feriePct, 'feriePct'),
    shSo: { shSoPct: binding(eoEmploymentFields.shSoPct, 'shSoPct'), storeBededagName: `${af.id}:storeBededagPct` },
  };
  /** Satsfelternes røde fejl fra satsvurderingen og lønudviklingen og deres gule ringe. */
  const satsFeedbackFor = <T,>(ref: FieldRef<T>): Feltfeedback => {
    const key = serializeFieldAddress(ref.address);
    const issue = satsIssues.get(key) ?? activeFieldIssue(loenudviklingIssues, key);
    return { ...(issue === undefined ? {} : { crossFieldIssue: issue }), ...warningFor(ref) };
  };

  /**
   * «Fuld løn under ferie», «Løn på helligdage» og de valg, der afgør lønreglerne, indgår i den sagsbrede TAF-enhed og kan
   * dermed skifte fraværsdagenes enhed i sygeferiegodtgørelsen – også på de andre kort. Et sådant skift bekræftes først.
   */
  const arbejdsgiverBinding = binding(eoEmploymentFields.arbejdsgiver, 'arbejdsgiver');
  const arbejdsgiverCommit = sfggEnhedsskift.choiceOverride({
    ...arbejdsgiverBinding,
    efter: (arbejdsgiver) => sfggEnhedsskift.efterKortvalg(af.id, { arbejdsgiver }),
  });
  const omraadeBinding = binding(eoEmploymentFields.offentligtOmraade, 'offentligtOmraade');
  const ansaettelsesformBinding = binding(eoEmploymentFields.ansaettelsesform, 'ansaettelsesform');
  const ansaettelsesformCommit = sfggEnhedsskift.choiceOverride({
    ...ansaettelsesformBinding,
    efter: (ansaettelsesform) => sfggEnhedsskift.efterKortvalg(af.id, { ansaettelsesform }),
  });
  const harOverenskomstField = field(eoEmploymentFields.harOverenskomst);
  const harOverenskomstCommit = sfggEnhedsskift.toggleOverride({
    field: harOverenskomstField,
    location: location('harOverenskomst'),
    efter: (harOverenskomst) => sfggEnhedsskift.efterKortvalg(af.id, { harOverenskomst }),
  });
  const overenskomstBinding = binding(eoEmploymentFields.overenskomstId, 'overenskomstId');
  const overenskomstCommit = sfggEnhedsskift.choiceOverride({
    ...overenskomstBinding,
    efter: (overenskomstId) => sfggEnhedsskift.efterKortvalg(af.id, { overenskomstId }),
    base: createOverenskomstskiftCommit({
      ...overenskomstBinding,
      nuvaerende: af.overenskomstId,
      satsfelter: {
        pensionSatsvalg: satsbindinger.pensionSatsvalg.field,
        fritvalgSatsvalg: satsbindinger.fritvalgSatsvalg.field,
        ferietillaegSatsvalg: satsbindinger.ferietillaegSatsvalg.field,
        feriePct: satsbindinger.feriePct.field,
      },
    }),
  });
  const fuldLoenUnderFerieField = field(eoEmploymentFields.fuldLoenUnderFerie);
  const feriePctLabel = useFieldLabel(field(eoEmploymentFields.feriePct));
  const loenPaaHelligdageField = field(eoEmploymentFields.loenPaaHelligdage);
  const fuldLoenUnderFerieCommit = sfggEnhedsskift.toggleOverride({
    field: fuldLoenUnderFerieField,
    location: location('fuldLoenUnderFerie'),
    efter: (fuldLoenUnderFerie) => sfggEnhedsskift.efterKortvalg(af.id, { fuldLoenUnderFerie }),
  });
  const loenPaaHelligdageCommit = sfggEnhedsskift.choiceOverride({
    field: loenPaaHelligdageField,
    location: location('loenPaaHelligdage'),
    efter: (loenPaaHelligdage) => sfggEnhedsskift.efterKortvalg(af.id, { loenPaaHelligdage }),
  });

  const headerText = formatAnsaettelsesforholdKortOverskrift(af.navnPaaArbejdssted, index);
  // Hele SFGG-visningsafledningen kommer fra VM'en; kortet afleder ikke selv domæneflag.
  const sfgg = getSfggPresentation(af);
  // Advarslen er en snapshot-observation (ikke en ren af-afledning), så den kommer stadig som prop.
  const showSfggSixMonthWarning = sfggSixMonthWarningEmploymentIds.includes(af.id);

  return (
    <ContentBox
      className="content-box"
      data-mineo-row-id={af.id}
      sx={{ position: 'relative', marginBottom: isLastAnsaettelsesforhold ? '60px' : '40px' }}
    >
      <Typography className="section-header">{headerText}</Typography>

      <Box className="row--label-right-hover">
        <Typography className="row--text">Navn på arbejdssted</Typography>
        <Box className="row--label-right-hover__content">
          <TextField
            field={field(eoEmploymentFields.navnPaaArbejdssted)}
            location={location('navnPaaArbejdssted')}
            name={`${af.id}:navnPaaArbejdssted`}
            width={300}
          />
        </Box>
      </Box>

      <ArbejdsgiverRow
        {...arbejdsgiverBinding}
        valg={af}
        commit={arbejdsgiverCommit}
        {...loenudviklingIssueProps(arbejdsgiverBinding.field)}
      />
      {loenregelfelter.offentligtOmraade ? (
        <OffentligtOmraadeRow {...omraadeBinding} {...loenudviklingIssueProps(omraadeBinding.field)} />
      ) : null}

      <LabeledControlRow label={`Ansat på ${skadeEllerAnmeldelsesdato.labelLower}`}>
        {({ labelledBy, controlId }) => (
          <ToggleField
            field={field(eoEmploymentFields.ansatPaaSkadestidspunktet)}
            location={location('ansatPaaSkadestidspunktet')}
            name={`${af.id}:ansatPaaSkadestidspunktet`}
            id={controlId}
            labelledBy={labelledBy}
          />
        )}
      </LabeledControlRow>

      {showMedlemOpsagt ? (
        <LabeledControlRow label="Opsagt fra stillingen">
          {({ labelledBy, controlId }) => (
            <ToggleField
              field={field(eoEmploymentFields.ansaettelsesforholdOphoert)}
              location={location('ansaettelsesforholdOphoert')}
              name={`${af.id}:ansaettelsesforholdOphoert`}
              id={controlId}
              labelledBy={labelledBy}
            />
          )}
        </LabeledControlRow>
      ) : null}

      <Box sx={{ display: showSidsteArbejdsdag ? 'block' : 'none' }}>
        <Box className="row--label-right-hover">
          <Typography className="row--text">Sidste dag i ansættelsesforholdet</Typography>
          <Box className="row--label-right-hover__content">
            <DateField field={field(eoEmploymentFields.sidsteArbejdsdag)} location={location('sidsteArbejdsdag')} name={`${af.id}:sidsteArbejdsdag`} />
          </Box>
        </Box>
      </Box>

      <Typography className="row--subheading">Lønforhold</Typography>

      <LabeledControlRow label="Overenskomst">
        {({ labelledBy, controlId }) => (
          <ToggleField
            field={harOverenskomstField}
            commit={harOverenskomstCommit}
            location={location('harOverenskomst')}
            name={`${af.id}:harOverenskomst`}
            id={controlId}
            labelledBy={labelledBy}
          />
        )}
      </LabeledControlRow>

      <Box sx={{ display: showOverenskomst ? 'block' : 'none' }}>
        <OverenskomstVaelger
          namePrefix={af.id}
          overenskomst={{
            field: overenskomstBinding.field,
            location: overenskomstBinding.location,
            commit: overenskomstCommit,
            ...loenudviklingIssueProps(overenskomstBinding.field),
          }}
          valg={af}
          flade="ansaettelsesforhold"
          loenmodtager={{
            field: field(eoEmploymentFilterFields.loenmodtager),
            location: location('overenskomstFilter.loenmodtager'),
            value: af.overenskomstFilter.loenmodtager,
          }}
          arbejdsgiver={{
            field: field(eoEmploymentFilterFields.arbejdsgiver),
            location: location('overenskomstFilter.arbejdsgiver'),
            value: af.overenskomstFilter.arbejdsgiver,
          }}
        />
      </Box>

      {loenregelfelter.ansaettelsesform ? (
        <AnsaettelsesformRow {...ansaettelsesformBinding} valg={af} commit={ansaettelsesformCommit} />
      ) : null}

      {/* Kun ved beregningsperiode: ved angivet løn ændrer valget intet (`erFuldLoenUnderFerieRelevant`). */}
      {erFuldLoenUnderFerieRelevant({ beregnesUdFra }, af) && (
        <LabeledControlRow label="Fuld løn under ferie:">
          {({ labelledBy, controlId }) => (
            <MappedToggleField
              field={fuldLoenUnderFerieField}
              location={location('fuldLoenUnderFerie')}
              checkedValue="Ja"
              uncheckedValue="Nej"
              commit={fuldLoenUnderFerieCommit}
              {...warningFor(fuldLoenUnderFerieField)}
              name={`${af.id}:fuldLoenUnderFerie`}
              id={controlId}
              labelledBy={labelledBy}
            />
          )}
        </LabeledControlRow>
      )}
      {erRetTilSjetteFerieugeRelevant({ beregnesUdFra }, af) && (
        <LabeledControlRow label="Ret til 6. ferieuge:">
          {({ labelledBy, controlId }) => (
            <MappedToggleField
              field={field(eoEmploymentFields.retTilSjetteFerieuge)}
              location={location('retTilSjetteFerieuge')}
              checkedValue="Ja"
              uncheckedValue="Nej"
              // Uden et valg følger svaret «Overenskomst»; kun brugerens eget klik gemmes.
              shownValue={resolveRetTilSjetteFerieuge(af)}
              {...warningFor(field(eoEmploymentFields.retTilSjetteFerieuge))}
              name={`${af.id}:retTilSjetteFerieuge`}
              id={controlId}
              labelledBy={labelledBy}
            />
          )}
        </LabeledControlRow>
      )}
      {/* Er ugen betalt gennem fritvalgs- eller SH/SO-satsen, ændrer svaret intet; forklaringen står i stedet. */}
      {sjetteFerieugeIndeholdt === undefined ? null : (
        <Box className="row--label-right-hover">
          <Typography className="row--text">{sjetteFerieugeIndeholdt}</Typography>
        </Box>
      )}

      <Box className="row--label-right-hover">
        <Typography className="row--text">Løn på helligdage:</Typography>
        <Box className="row--label-right-hover__content">
          <ChoiceField
            field={loenPaaHelligdageField}
            location={location('loenPaaHelligdage')}
            immediateCommitOverride={loenPaaHelligdageCommit}
            name={`${af.id}:loenPaaHelligdage`}
            width={185}
            allowEmpty={false}
            {...loenudviklingIssueProps(loenPaaHelligdageField)}
          >
            <MenuItem value="Almindelig løn">Almindelig løn</MenuItem>
            <MenuItem value="SH-udbetaling">SH-udbetaling</MenuItem>
            <MenuItem value="Ingen">Ingen</MenuItem>
          </ChoiceField>
        </Box>
      </Box>

      {erStoreBededagstillaegRelevant({
        beregnesUdFra, loenPaaHelligdage: af.loenPaaHelligdage,
        reguleringsform: af.loenudviklingBeregningsgrundlag,
        reguleringsdato: af.saerligFraDatoRegulering ?? tafBeregningsperiodeTil,
        tillaegAngivesSom: af.tillaegAngivesSom,
        ansaettelsesforholdVedAngivetLoen: satsTabelAktiv
          ? { harLoenFraStart: harFaktiskLoenFraStoreBededagStart(af) }
          : undefined,
        offentligeRegler,
      }) ? (
        <LabeledControlRow label="Beregn Store Bededagstillæg fra 1. januar 2024:">
          {({ labelledBy, controlId }) => (
            <ToggleField
              field={field(eoEmploymentFields.beregnStoreBededagstillaeg)}
              location={location('beregnStoreBededagstillaeg')}
              name={`${af.id}:beregnStoreBededagstillaeg`}
              id={controlId}
              labelledBy={labelledBy}
            />
          )}
        </LabeledControlRow>
      ) : null}

      {beregnesUdFra === 'Beregningsperiode' && (
        <Box className="row--label-right-hover">
          <Typography className="row--text">
            Evt. særlig fra-dato for regulering
            {showSaerligFraDatoInfo ? (
              <InfoTooltipIcon
                title={formatAnvendtReguleringsdatoInfoTooltip(
                  anvendtReguleringsdatoReferenceText,
                  anvendtReguleringsdato,
                )}
              />
            ) : null}
          </Typography>
          <Box className="row--label-right-hover__content">
            <DateField
              field={saerligFraDatoReguleringField}
              {...loenudviklingIssueProps(saerligFraDatoReguleringField)}
              location={location('saerligFraDatoRegulering')}
              name={`${af.id}:saerligFraDatoRegulering`}
            />
          </Box>
        </Box>
      )}

      <Box className="row--label-right-hover">
        <Typography className="row--text">
          Tillæg angives som
          {offentligeRegler ? <InfoTooltipIcon title={OFFENTLIG_BELOEB_HJAELP} /> : null}
        </Typography>
        <Box className="row--label-right-hover__content">
          <ChoiceField
            field={field(eoEmploymentFields.tillaegAngivesSom)}
            location={location('tillaegAngivesSom')}
            name={`${af.id}:tillaegAngivesSom`}
            width={185}
            allowEmpty={false}
            {...(tillaegSomBeloebWarning === undefined ? {} : { warning: tillaegSomBeloebWarning })}
          >
            <MenuItem value={TILLAEG_ANGIVES_SOM.PROCENT}>Procent</MenuItem>
            <MenuItem value={TILLAEG_ANGIVES_SOM.BELOEB}>Beløb</MenuItem>
          </ChoiceField>
        </Box>
      </Box>

      {offentligSatsvisning === undefined ? null : (
        <>
          <Typography className="row--subheading">{satserHeading}</Typography>
          <OffentligeSatsfelter
            visning={offentligSatsvisning}
            bindinger={satsbindinger}
            feedbackFor={satsFeedbackFor}
          />
          <Loenoversigt oversigt={offentligSatsvisning.oversigt} />
        </>
      )}

      {af.tillaegAngivesSom !== TILLAEG_ANGIVES_SOM.BELOEB && !satsTabelAktiv && offentligSatsvisning === undefined ? (
        <>
          <Typography className="row--subheading">{satserHeading}</Typography>

          {/* Første række: 3 felter */}
          <Box className="row--label-right-hover">
            <Box
              sx={{
                display: 'flex',
                gap: 10,
                alignItems: 'center',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography className="row--text" sx={{ minWidth: '160px' }}>
                  {`${feriePctLabel}:`}
                </Typography>
                <PercentField
                  field={field(eoEmploymentFields.feriePct)}
                  location={location('feriePct')}
                  name={`${af.id}:feriePct`}
                  {...(feriePctIssue === undefined ? {} : { crossFieldIssue: feriePctIssue })}
                  {...warningFor(field(eoEmploymentFields.feriePct))}
                  sx={{ width: '100px' }}
                />
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography className="row--text" sx={{ minWidth: '60px' }}>Fritvalg:</Typography>
                {renderSatsField('fritvalgPct')}
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography className="row--text" sx={{ minWidth: '140px' }}>
                  SH/SO-sats:
                </Typography>
                {renderSatsField('shSoPct')}
              </Box>
            </Box>
          </Box>

          {ferieydelseOmregning === undefined ? null : (
            <Box className="row--label-right-hover">
              <Typography className="row--text">{ferieydelseOmregning}</Typography>
            </Box>
          )}

          {/* Anden række: 2 felter */}
          <Box className="row--label-right-hover">
            <Box
              sx={{
                display: 'flex',
                gap: 10,
                alignItems: 'center',
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography className="row--text" sx={{ minWidth: '160px' }}>
                  Store Bededagstillæg:
                </Typography>
                <DerivedPercentField
                  value={af.storeBededagPct}
                  accessibleName="Store Bededagstillæg"
                  name={`${af.id}:storeBededagPct`}
                  sx={LOCKED_SATS_FIELD_SX}
                />
              </Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography className="row--text" sx={{ minWidth: '190px' }}>
                  Arbejdsgivers pensionsbidrag:
                </Typography>
                {renderSatsField('pensionPct')}
              </Box>
            </Box>
          </Box>
        </>
      ) : null}

      <Typography className="row--subheading">Indtægtsoplysninger</Typography>
      {/* Lønperioden styrer kun tabellens kolonner og står derfor lige over tabellen. */}
      <Box className="row--label-right-hover">
        <Typography className="row--text">Løn indtastes som:</Typography>
        <Box className="row--label-right-hover__content">
          <RadioField
            field={field(eoEmploymentFields.loenperiode)}
            location={location('loenperiode')}
            name={`${af.id}:loenperiode`}
            row={true}
            options={LOENPERIODE_LABELS.options}
          />
        </Box>
      </Box>
      <StandardLoenTable
        fieldSet={standardLoenFieldSet}
        loenperiode={af.loenperiode}
        tillaegAngivesSom={af.tillaegAngivesSom}
        satserUkendte={ukendteSatserByAfId.has(af.id)}
        calculateDerivedRow={beregnRaekke}
        cellWarnings={tableCellWarningsByAfId.get(af.id)}
        useSmallFont={true}
        saveOrderPath={`erstatningsopgoerelse.loenindkomstAnsaettelsesforhold.${af.id}.indtaegtsoplysningerTableData`}
        // route + tabKey er eksplicit navigation-metadata (§2.7); tabellen bor på Lønindkomstfanen.
        locationNav={{ route: APP_ROUTES.erstatningsopgoerelse, tabKey: EO_TAB_KEYS.LOENINDKOMST }}
      />

      {/* Ved angivet løn følger satserne tiden: de gælder den faktisk optjente løn ovenfor, ikke den angivne løns
          dato. Tabellen erstatter derfor de faste satsfelter og står under lønindkomsten. */}
      {satsTabelAktiv && af.tillaegAngivesSom !== TILLAEG_ANGIVES_SOM.BELOEB ? (
        <Box data-mineo-row-id={`${af.id}:satstabel`}>
          <Typography className="row--subheading">{satserHeading}</Typography>
          <LoenindkomstSatsTable
            collection={loenindkomstSatsRowsOf(af.id)}
            committedRows={af.loenindkomstSatsTableData}
            foersteRaekkeId={resolveFoersteSatsRaekkeId(af.id)}
            ruleIssues={loenudviklingIssues}
            cellWarnings={satsWarnings}
            erCelleLaast={satsTabelLaasning.erCelleLaast}
            erKolonneLaast={satsTabelLaasning.erKolonneLaast}
            useSmallFont={true}
            saveOrderPath={`erstatningsopgoerelse.loenindkomstAnsaettelsesforhold.${af.id}.loenindkomstSatsTableData`}
            locationNav={{ route: APP_ROUTES.erstatningsopgoerelse, tabKey: EO_TAB_KEYS.LOENINDKOMST }}
          />
        </Box>
      ) : null}

      {beregnesUdFra === 'Beregningsperiode' ? (
        <LoenudviklingFields
          binding={loenudviklingBinding}
          manualBindings={eoEmploymentManual}
          manualCollection={manualCollection}
          manualPercentCollection={manualPercentCollection}
          manualRows={af.loenudviklingManuelTableData}
          manualPercentRows={af.loenudviklingManuelProcentsatsTableData}
          loenudviklingIssues={loenudviklingIssues}
          manualCellWarnings={loenudviklingWarnings}
          manualLocationPrefix={`erstatningsopgoerelse.loenindkomstAnsaettelsesforhold:${af.id}:loenudviklingManuelTableData`}
          manualPercentLocationPrefix={`erstatningsopgoerelse.loenindkomstAnsaettelsesforhold:${af.id}:loenudviklingManuelProcentsatsTableData`}
          // route + tabKey er eksplicit navigation-metadata (§2.7); tabellerne bor på Lønindkomstfanen.
          locationNav={{ route: APP_ROUTES.erstatningsopgoerelse, tabKey: EO_TAB_KEYS.LOENINDKOMST }}
          loenudviklingBasis={loenudviklingBasis}
          statistikModel={af.loenudviklingStatistikModel}
          erOffentligOverenskomst={erOffentligOverenskomst}
          overenskomstHarEgneLoentrin={harEgneLoentrin(af.overenskomstId)}
          overenskomstSlot={
            <Box className="row--label-right-hover">
              <Typography className="row--text">Overenskomst</Typography>
              <Box className="row--label-right-hover__content">
                <Typography className="row--text">{resolveOverenskomstLabel(af.overenskomstId)}</Typography>
              </Box>
            </Box>
          }
          onOpenLoentrinFinder={openLoentrinFinderForCard}
          loentrinFinderTriggerRef={loentrinFinderTriggerRef}
          gruppeInputRef={gruppeInputRef}
          baseDateDisplay={loenudviklingBaseDate.display}
          baseDateISO={loenudviklingBaseDate.iso}
          baseDateErrorMessage={loenudviklingBaseDate.errorMessage}
          baseDateInfoTooltipText={
            loenudviklingBaseDate.display === '' || !anvendtReguleringsdato
              ? undefined
              : anvendtReguleringsdatoReferenceLabel
          }
          manualNavnWidth={350}
          shouldShowReguleringsDatoInterval={shouldShowReguleringsDatoInterval}
          reguleringsDatoIntervalDisplay={reguleringsDatoInterval}
          reguleringDocument={reguleringDocument}
          hasManualBaseRow={af.loenudviklingManuelTableData.length > 0}
          hasManualPercentBaseRow={af.loenudviklingManuelProcentsatsTableData.length > 0}
          // Procent-tilstand spejler satsfelterne ovenfor. I Beløb-tilstand er de skjulte,
          // og brugeren indtaster basisrækkens tillægsprocenter direkte i tabellen.
          readOnlyBaseRowPercentFields={af.tillaegAngivesSom !== TILLAEG_ANGIVES_SOM.BELOEB}
          baseRowPercentErrors={manualBaseRowErrorsByAfId[af.id]}
          fieldNamePrefix={`${af.id}:`}
        />
      ) : null}

      {showAnciennitetstillaegSection ? (
        <AnciennitetstillaegFields
          binding={{
            anciennitetstillaegDato: {
              field: field(eoEmploymentFields.anciennitetstillaegDato),
              location: location('anciennitetstillaegDato'),
            },
            anciennitetstillaegSatsAngivesPer: {
              field: field(eoEmploymentFields.anciennitetstillaegSatsAngivesPer),
              location: location('anciennitetstillaegSatsAngivesPer'),
            },
            anciennitetstillaegSats: {
              field: field(eoEmploymentFields.anciennitetstillaegSats),
              location: location('anciennitetstillaegSats'),
            },
          }}
          toggleSlot={({ labelledBy, controlId }) => (
            <ToggleField
              field={field(eoEmploymentFields.harAnciennitetstillaegEfterSkadedatoen)}
              location={location('harAnciennitetstillaegEfterSkadedatoen')}
              name={`${af.id}:harAnciennitetstillaegEfterSkadedatoen`}
              // Etiketten ejes af AnciennitetstillaegFields, som leverer bindingen her.
              id={controlId}
              labelledBy={labelledBy}
            />
          )}
          harAnciennitetstillaeg={Boolean(af.harAnciennitetstillaegEfterSkadedatoen)}
          datoFeedback={loenudviklingIssueProps(field(eoEmploymentFields.anciennitetstillaegDato))}
          referenceText={anvendtReguleringsdatoReferenceText}
          satsPerTekst={anciennitetSatsPerTekst}
          fieldNamePrefix={`${af.id}:`}
        />
      ) : null}

      <SygeferiegodtgoerelseSection
        af={af}
        sfgg={sfgg}
        showSfggSixMonthWarning={showSfggSixMonthWarning}
        onNavigateToTabtArbejdsfortjeneste={onNavigateToTabtArbejdsfortjeneste}
        feedbackFor={loenudviklingIssueProps}
      />

      {/* Handlingsknapper – flex-container der fylder ud fra højre */}
      <Box sx={{ position: 'absolute', bottom: -28, right: 44, display: 'flex', gap: '14px' }}>
        {isLastAnsaettelsesforhold && (
          <FloatingActionButton
            icon={<AddIcon />}
            color="primary"
            disabled={addAnsaettelsesforholdGate.disabled}
            tooltip="Tilføj nyt ansættelsesforhold"
            disabledReason={addAnsaettelsesforholdGate.disabledReason}
            onClick={handleAdd}
          />
        )}

        {/* Flyt op (kun synlig hvis >1 Ansættelsesforhold og ikke det første) */}
        {totalAnsaettelsesforhold > 1 && index > 0 && (
          <FloatingActionButton
            icon={<ArrowUpwardIcon />}
            color="primary"
            tooltip="Flyt ansættelsesforhold op"
            onClick={() => handleMoveUp(af.id)}
          />
        )}

        {/* Flyt ned (kun synlig hvis >1 Ansættelsesforhold og ikke det sidste) */}
        {totalAnsaettelsesforhold > 1 && !isLastAnsaettelsesforhold && (
          <FloatingActionButton
            icon={<ArrowDownwardIcon />}
            color="primary"
            tooltip="Flyt ansættelsesforhold ned"
            onClick={() => handleMoveDown(af.id)}
          />
        )}

        {/* Slet (kun synlig hvis der er mere end ét Ansættelsesforhold) */}
        {showDeleteButton && (
          <FloatingActionButton
            icon={<DeleteIcon />}
            color="error"
            tooltip="Slet ansættelsesforhold"
            onClick={() => {
              setDeleteTargetId(af.id);
              setDeleteDialogOpen(true);
            }}
          />
        )}

      </Box>
    </ContentBox>
  );
}
import * as React from 'react';
