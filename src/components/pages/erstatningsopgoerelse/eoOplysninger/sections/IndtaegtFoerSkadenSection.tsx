import { useRef } from 'react';
import { erStoreBededagstillaegRelevant } from '../../../../../domain/loen/storeBededagstillaeg';
import { Box, MenuItem, Typography } from '@mui/material';
import OverenskomstVaelger from '../../../../common/OverenskomstVaelger';
import { AnsaettelsesformRow, ArbejdsgiverRow, OffentligtOmraadeRow } from '../../../../common/loenregler/LoenregelRows';
import OffentligeSatsfelter, { type OffentligeSatsbindinger } from '../../../../common/loenregler/OffentligeSatsfelter';
import Loenoversigt from '../../../../common/loenregler/Loenoversigt';
import { foelgerOffentligeRegler } from '../../../../../domain/loen/loenpakkeregler';
import { harEgneLoentrin } from '../../../../../domain/loen/offentligeYdelserForSag';
import { createOverenskomstskiftCommit } from '../../../../../domain/loen/overenskomstskiftCommit';
import { SATSER_VED_ANGIVET_LOEN_TEKST } from '../../../../../domain/erstatningsopgoerelse/helpers/offentligSatsvisning';
import InfoTooltipIcon from '../../../../common/InfoTooltipIcon';
import ContentBox from '../../../../layout/ContentBox';
import LabeledControlRow from '../../../../layout/LabeledControlRow';
import MappedToggleField from '../../../../../inputCore/react/fields/MappedToggleField';
import ToggleField from '../../../../../inputCore/react/fields/ToggleField';
import ChoiceField from '../../../../../inputCore/react/fields/ChoiceField';
import DateField from '../../../../../inputCore/react/fields/DateField';
import IntegerField from '../../../../../inputCore/react/fields/IntegerField';
import TextField from '../../../../../inputCore/react/fields/TextField';
import AmountField from '../../../../../inputCore/react/fields/AmountField';
import {
  eoAngivetDagsloenBaseretPaaField,
  eoAngivetDagsloenOpreguleresFraDatoField,
  eoAngivetMaanedsloenBaseretPaaField,
  eoAngivetMaanedsloenOpreguleresFraDatoField,
  eoBeregnesUdFraField,
  eoDagsloenenUdgoerField,
  eoKomprimerBeregningField,
  eoMaanedsloenenUdgoerField,
  eoMaanedsloenenVedDelvisUarbejdsdygtighedUdgoerField,
  eoOevrigeFravaersdageBeskrivelseField,
  eoOevrigeFravaersdageField,
  eoOevrigtFravaerUdenLoenField,
  eoTafBeregningsperiodeFraField,
  eoTafBeregningsperiodeTilField,
  eoUspecificeredeFerieFridageField,
} from '../../../../../inputCore/catalog/erstatningsopgoerelseDescriptors';
import {
  eoAngivetLoenFields,
  eoAngivetLoenFilterFields,
  eoAngivetLoenManual,
} from '../../../../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import { serializeFieldAddress, type CollectionRef } from '../../../../../inputCore/fieldAddress';
import type { FieldRef } from '../../../../../inputCore/fieldDescriptor';
import { activeFieldIssue } from '../../../../../inputCore/inputIssue';
import FerieperiodeTable from '../../../../tables/FerieperiodeTable';
import LoenudviklingFields from '../../loenudvikling/LoenudviklingFields';
import AnciennitetstillaegFields from '../../loenudvikling/AnciennitetstillaegFields';
import { capitalizeFirstCharDa } from '../../../../../utils/formatUtils';
import { erTabtArbejdsfortjenesteSektionAktiv } from '../../../../../domain/erstatningsopgoerelse/helpers/eoInputRelevance';
import { useEoOplysningerVm } from '../eoOplysningerContext';
import { EO_OPLYSNINGER_LOENTRIN_FINDER_KEY } from '../../shared/useLoentrinFinder';
import { APP_ROUTES } from '../../../../../config/pageNavigation';
import { EO_TAB_KEYS } from '../../../../../config/eoTabKeys';
import { createEoBeregningsgrundlagCommitOverride } from '../../../../../domain/erstatningsopgoerelse/angivetLoenBeregningsgrundlagCommit';
import ConfirmationDialog from '../../../../ui/ConfirmationDialog';
import {
  SFGG_ENHEDSSKIFT_CONFIRM_TEXT,
  SFGG_ENHEDSSKIFT_DIALOG_TITLE,
  useSfggEnhedsskiftBekraeftelse,
} from '../../../../../domain/erstatningsopgoerelse/react/useSfggEnhedsskiftBekraeftelse';

// route + tabKey er eksplicit navigation-metadata (§2.7); alle felter i denne sektion bor på EO-oplysningerfanen.
const eoOplyLocation = (locationId: string) => ({
  locationId,
  route: APP_ROUTES.erstatningsopgoerelse,
  tabKey: EO_TAB_KEYS.EO_OPLYSNINGER,
});

/**
 * Sektion 5: indtægt før stamdatadatoen (beregningsmetode, beregningsperiode/ferie/fravær eller
 * angivet løn, lønudvikling og anciennitetstillæg). Hele sektionen er kun synlig når der beregnes tabt
 * arbejdsfortjeneste.
 */
export default function IndtaegtFoerSkadenSection() {
  const {
    values,
    eoLoenudvikling,
    skjulIndtaegtFoerSkadenBeregning,
    indtaegtFoerSkadenSectionTitle,
    fravaerFeriedageById,
    harBeregningsperiodeFerieRamme,
    angivetLoenOpreguleringLabel,
    visLoenudviklingFraEO,
    loenudviklingBasis,
    erOffentligOverenskomst,
    loenudviklingBaseDateDisplay,
    loenudviklingBaseDateISO,
    loenudviklingBaseDateErrorMessage,
    loenudviklingBaseDateReferenceText,
    shouldShowReguleringsDatoInterval,
    reguleringsDatoIntervalDisplay,
    reguleringDocument,
    showEoAnciennitetstillaegSection,
    visLoenPaaHelligdage,
    loenregelfelter,
    loenregelvalg,
    offentligSatsvisning,
    loenudviklingWarnings,
    eoAnciennitetSatsPerTekst,
    loentrinFinder,
    eoErrors,
    loenudviklingIssues,
    tafCellIssues,
    visBeregningsperiodeFerie,
    beregningsgrundlagAdvarsler,
    visMaanedsloenVedDelvis,
  } = useEoOplysningerVm();

  // Gruppefeltets input – fokus lander her, når et resultat fra løntrin-finderen er sat ind.
  const gruppeInputRef = useRef<HTMLInputElement | null>(null);
  // «Beregnes ud fra» bestemmer TAF-enheden og dermed enheden for sygeferiegodtgørelsens fraværsdage på
  // Lønindkomst; et skift af et indtastet antal bekræftes først.
  const sfggEnhedsskift = useSfggEnhedsskiftBekraeftelse(values);

  if (!erTabtArbejdsfortjenesteSektionAktiv(values)) return null;

  const beregnesUdFraField = eoBeregnesUdFraField.bind();
  const beregnesUdFraLocation = eoOplyLocation('erstatningsopgoerelse.beregnesUdFra');
  const beregnesUdFraCommit = sfggEnhedsskift.choiceOverride({
    field: beregnesUdFraField,
    location: beregnesUdFraLocation,
    efter: (beregnesUdFra) => ({ ...values, beregnesUdFra }),
    base: createEoBeregningsgrundlagCommitOverride({
      field: beregnesUdFraField,
      storeBededagField: eoAngivetLoenFields.beregnStoreBededagstillaeg.bind(),
      location: beregnesUdFraLocation,
    }),
  });

  // Beregningsgrundlagets regler, der afhænger af perioden og de andre fradrag (overlap med en TAF-periode,
  // mindst én arbejdsdag tilbage), projekteres fra domænet og gives til feltet her.
  // Feltets eget issue har forrang i feltet selv (§1.8).
  const crossFieldIssueFor = <T,>(field: FieldRef<T>) => {
    const issue = tafCellIssues.get(serializeFieldAddress(field.address));
    return issue === undefined ? {} : { crossFieldIssue: issue };
  };
  const eoFieldIssueFor = <T,>(field: FieldRef<T>) => {
    const issue = eoErrors.get(serializeFieldAddress(field.address));
    return issue === undefined ? {} : { crossFieldIssue: issue };
  };
  // Lønudviklingens projekterede regel og gule ring på feltets egen adresse.
  const loenudviklingFeedbackFor = <T,>(field: FieldRef<T>) => {
    const key = serializeFieldAddress(field.address);
    const issue = activeFieldIssue(loenudviklingIssues, key);
    const warning = loenudviklingWarnings.get(key);
    return {
      ...(issue === undefined ? {} : { crossFieldIssue: issue }),
      ...(warning === undefined ? {} : { warning }),
    };
  };
  const warningProp = (warning: (typeof beregningsgrundlagAdvarsler)[keyof typeof beregningsgrundlagAdvarsler]) =>
    warning === undefined ? {} : { warning };

  // «Angivet løn» har ÉN `Find løntrin`-knap, så finderen behøver ingen nøgle: den åbnes for sagens ene
  // overenskomst og husker bevidst ikke indtastningen mellem åbninger (modsat Lønindkomst).
  const loentrinFinderTriggerRef = loentrinFinder.registerTrigger(EO_OPLYSNINGER_LOENTRIN_FINDER_KEY);

  /**
   * Bindingen til den delte Lønudvikling-flade. «Angivet løn» har én forekomst pr. sag, så
   * adresserne er statiske – modsat Lønindkomst, der binder pr. ansættelsesforhold.
   */
  const loenudviklingBinding = {
    loenudviklingBeregningsgrundlag: {
      field: eoAngivetLoenFields.loenudviklingBeregningsgrundlag.bind(),
      location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.loenudviklingBeregningsgrundlag'),
    },
    loenudviklingStatistikModel: {
      field: eoAngivetLoenFields.loenudviklingStatistikModel.bind(),
      location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.loenudviklingStatistikModel'),
    },
    loenudviklingKRLSatstabel: {
      field: eoAngivetLoenFields.loenudviklingKRLSatstabel.bind(),
      location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.loenudviklingKRLSatstabel'),
    },
    loenudviklingManuelNavn: {
      field: eoAngivetLoenFields.loenudviklingManuelNavn.bind(),
      location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.loenudviklingManuelNavn'),
    },
    offentligLoenType: {
      field: eoAngivetLoenFields.offentligLoenType.bind(),
      location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.offentligLoenType'),
    },
    offentligLoenTrin: {
      field: eoAngivetLoenFields.offentligLoenTrin.bind(),
      location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.offentligLoenTrin'),
    },
    offentligLoenGruppe: {
      field: eoAngivetLoenFields.offentligLoenGruppe.bind(),
      location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.offentligLoenGruppe'),
    },
    offentligLoenEkstraGrundloen: {
      field: eoAngivetLoenFields.offentligLoenEkstraGrundloen.bind(),
      location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.offentligLoenEkstraGrundloen'),
    },
    offentligLoenEkstraGrundloenAngivesPer: {
      field: eoAngivetLoenFields.offentligLoenEkstraGrundloenAngivesPer.bind(),
      location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.offentligLoenEkstraGrundloenAngivesPer'),
    },
  };

  const angivetLoenBinding = <T,>(descriptor: { bind: () => FieldRef<T> }, name: string) => ({
    field: descriptor.bind(),
    location: eoOplyLocation(`erstatningsopgoerelse.eoAngivetLoenLoenudvikling.${name}`),
    name,
  });
  const arbejdsgiverBinding = angivetLoenBinding(eoAngivetLoenFields.arbejdsgiver, 'arbejdsgiver');
  const omraadeBinding = angivetLoenBinding(eoAngivetLoenFields.offentligtOmraade, 'offentligtOmraade');
  const ansaettelsesformBinding = angivetLoenBinding(eoAngivetLoenFields.ansaettelsesform, 'ansaettelsesform');
  const satsbindinger: OffentligeSatsbindinger = {
    pensionSatsvalg: angivetLoenBinding(eoAngivetLoenFields.pensionSatsvalg, 'pensionSatsvalg'),
    pensionPct: angivetLoenBinding(eoAngivetLoenFields.pensionPct, 'pensionPct'),
    fritvalgSatsvalg: angivetLoenBinding(eoAngivetLoenFields.fritvalgSatsvalg, 'fritvalgSatsvalg'),
    fritvalgPct: angivetLoenBinding(eoAngivetLoenFields.fritvalgPct, 'fritvalgPct'),
    ferietillaegSatsvalg: angivetLoenBinding(eoAngivetLoenFields.ferietillaegSatsvalg, 'ferietillaegSatsvalg'),
    feriePct: angivetLoenBinding(eoAngivetLoenFields.feriePct, 'feriePct'),
  };
  const overenskomstBinding = angivetLoenBinding(eoAngivetLoenFields.overenskomstId, 'overenskomstId');
  const overenskomstCommit = createOverenskomstskiftCommit({
    ...overenskomstBinding,
    nuvaerende: eoLoenudvikling.overenskomstId,
    satsfelter: {
      pensionSatsvalg: satsbindinger.pensionSatsvalg.field,
      fritvalgSatsvalg: satsbindinger.fritvalgSatsvalg.field,
      ferietillaegSatsvalg: satsbindinger.ferietillaegSatsvalg.field,
      feriePct: satsbindinger.feriePct.field,
    },
  });

  const openLoentrinFinder = () => {
    loentrinFinder.openFinder({
      overenskomstId: eoLoenudvikling.overenskomstId,
      offentligLoenType: eoLoenudvikling.offentligLoenType,
      // Samme nøgle som knappens registrering: fokus vender tilbage hertil, og indtastningen huskes.
      key: EO_OPLYSNINGER_LOENTRIN_FINDER_KEY,
      // Løntrinnet skal passe til lønnen på reguleringsdatoen, og et valgt resultat sættes ind.
      ...(loenudviklingBaseDateISO === undefined ? {} : { reguleringsdato: loenudviklingBaseDateISO }),
      insert: {
        loentrin: loenudviklingBinding.offentligLoenTrin,
        gruppe: loenudviklingBinding.offentligLoenGruppe,
        gruppeInputRef,
      },
    });
  };

  return (
      <>
        <ContentBox className="content-box" data-section-id="taf-beregningsgrundlag">
        <Typography className="section-header">{indtaegtFoerSkadenSectionTitle}</Typography>

        <LabeledControlRow label="Skjul beregning efter første opgørelse">
          {({ labelledBy, controlId }) => (
            <MappedToggleField
              field={eoKomprimerBeregningField.bind()}
              location={eoOplyLocation('erstatningsopgoerelse.komprimerBeregningEfterFoersteOpgoerelse')}
              checkedValue="Ja"
              uncheckedValue="Nej"
              name="komprimerBeregningEfterFoersteOpgoerelse"
              id={controlId}
              labelledBy={labelledBy}
            />
          )}
        </LabeledControlRow>

        {/* Kun et gyldigt grundlag skjules, og aldrig midt i et besøg (`useIndtaegtFoerSkadenSkjult`). */}
        {!skjulIndtaegtFoerSkadenBeregning && (
          <>
            <Box className="row--label-right-hover">
              <Typography className="row--text">Beregnes ud fra</Typography>
              <Box className="row--label-right-hover__content">
                <ChoiceField
                  field={beregnesUdFraField}
                  location={beregnesUdFraLocation}
                  immediateCommitOverride={beregnesUdFraCommit}
                  name="beregnesUdFra"
                  width={200}
                  allowEmpty={false}
                >
                  <MenuItem value="Beregningsperiode">Beregningsperiode</MenuItem>
                  <MenuItem value="Angivet månedsløn">Angivet månedsløn</MenuItem>
                  <MenuItem value="Angivet dagsløn">Angivet dagsløn</MenuItem>
                </ChoiceField>
              </Box>
            </Box>

            {values.beregnesUdFra === 'Beregningsperiode' && (
              <>
                <Box className="row--label-right-hover">
                  <Typography className="row--text">Periode til beregning af før-løn:</Typography>
                  <Box className="row--label-right-hover__content">
                    <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
                      <DateField
                        field={eoTafBeregningsperiodeFraField.bind()}
                        location={eoOplyLocation('erstatningsopgoerelse.tafBeregningsperiodeFra')}
                        name="tafBeregningsperiodeFra"
                        {...crossFieldIssueFor(eoTafBeregningsperiodeFraField.bind())}
                      />
                      <Typography sx={{ minWidth: 'auto' }}>til:</Typography>
                      <DateField
                        field={eoTafBeregningsperiodeTilField.bind()}
                        location={eoOplyLocation('erstatningsopgoerelse.tafBeregningsperiodeTil')}
                        name="tafBeregningsperiodeTil"
                        {...crossFieldIssueFor(eoTafBeregningsperiodeTilField.bind())}
                      />
                    </Box>
                  </Box>
                </Box>

                {/*
                  «Offentlige ydelser i beregningsperioden reguleres» hører sagligt til de offentlige
                  ydelser og har sin editorlokation på Offentlige ydelser-fanen – den fane,
                  fokusnavigationen fører brugeren til (§2.2).
                */}

                {/*
                  Ferie og løse dage fradrages kun, når TAF opgøres i arbejdsdage; i måneder skjules de uden en
                  forklarende linje (som TAF-tabellens løse dage). Værdierne bevares og kommer tilbage med enheden.
                */}
                {visBeregningsperiodeFerie && (
                  <>
                    <Typography className="row--subheading">Ferie i beregningsperioden:</Typography>
                    <FerieperiodeTable
                      kind="beregningsperiode"
                      committedRows={values.fravaerPerioder}
                      feriedageById={fravaerFeriedageById}
                      harPeriodeRamme={harBeregningsperiodeFerieRamme}
                      saveOrderPath="erstatningsopgoerelse.fravaerPerioder"
                      cellIssues={tafCellIssues}
                    />

                    <Box className="row--label-right-hover">
                      <Typography className="row--text">Løse ferie-/feriefridage</Typography>
                      <Box className="row--label-right-hover__content">
                        <IntegerField
                          field={eoUspecificeredeFerieFridageField.bind()}
                          location={eoOplyLocation('erstatningsopgoerelse.uspecificeredeFerieFridage')}
                          name="uspecificeredeFerieFridage"
                          width={80}
                          {...crossFieldIssueFor(eoUspecificeredeFerieFridageField.bind())}
                          {...warningProp(beregningsgrundlagAdvarsler.loseFeriedage)}
                        />
                      </Box>
                    </Box>
                  </>
                )}

                <Typography className="row--subheading">Øvrigt fravær i beregningsperioden:</Typography>

                <LabeledControlRow label="Øvrigt fravær uden løn">
                  {({ labelledBy, controlId }) => (
                    <MappedToggleField
                      field={eoOevrigtFravaerUdenLoenField.bind()}
                      location={eoOplyLocation('erstatningsopgoerelse.oevrigtFravaerUdenLoen')}
                      checkedValue="Ja"
                      uncheckedValue="Nej"
                      name="oevrigtFravaerUdenLoen"
                      id={controlId}
                      labelledBy={labelledBy}
                    />
                  )}
                </LabeledControlRow>

                {values.oevrigtFravaerUdenLoen === 'Ja' && (
                  <>
                    <Box className="row--label-right-hover">
                      <Typography className="row--text">Antal fraværsdage (mandag-fredag)</Typography>
                      <Box className="row--label-right-hover__content">
                        <IntegerField
                          field={eoOevrigeFravaersdageField.bind()}
                          location={eoOplyLocation('erstatningsopgoerelse.oevrigeFravaersdage')}
                          name="oevrigeFravaersdage"
                          width={80}
                          {...crossFieldIssueFor(eoOevrigeFravaersdageField.bind())}
                          {...warningProp(beregningsgrundlagAdvarsler.fravaersdage)}
                        />
                      </Box>
                    </Box>

                    <Box className="row--label-right-hover">
                      <Typography className="row--text">Årsag til fravær</Typography>
                      <Box className="row--label-right-hover__content">
                        <TextField
                          field={eoOevrigeFravaersdageBeskrivelseField.bind()}
                          location={eoOplyLocation('erstatningsopgoerelse.oevrigeFravaersdageBeskrivelse')}
                          name="oevrigeFravaersdageBeskrivelse"
                          width={300}
                          {...warningProp(beregningsgrundlagAdvarsler.aarsag)}
                          sx={{
                            '& .MuiInputBase-input': {
                              textAlign: 'right',
                            },
                          }}
                        />
                      </Box>
                    </Box>
                  </>
                )}
              </>
            )}

            {values.beregnesUdFra === 'Angivet månedsløn' && (
              <Box className="row--label-right-hover">
                <Typography className="row--text">Månedslønnen udgør</Typography>
                <Box className="row--label-right-hover__content">
                <AmountField
                  field={eoMaanedsloenenUdgoerField.bind()}
                  location={eoOplyLocation('erstatningsopgoerelse.maanedsloenenUdgoer')}
                  name="maanedsloenenUdgoer"
                  width={150}
                  {...warningProp(beregningsgrundlagAdvarsler.angivetLoen)}
                />
                </Box>
              </Box>
            )}

            {visMaanedsloenVedDelvis && (
              <Box className="row--label-right-hover">
                <Typography className="row--text">
                  Månedslønnen ved delvis uarbejdsdygtighed udgør
                  <InfoTooltipIcon title="Løn med ferietillæg, men uden feriegodtgørelse" />
                </Typography>
                <Box className="row--label-right-hover__content">
                  <AmountField
                    field={eoMaanedsloenenVedDelvisUarbejdsdygtighedUdgoerField.bind()}
                    location={eoOplyLocation('erstatningsopgoerelse.maanedsloenenVedDelvisUarbejdsdygtighedUdgoer')}
                    name="maanedsloenenVedDelvisUarbejdsdygtighedUdgoer"
                    width={150}
                    {...warningProp(beregningsgrundlagAdvarsler.maanedsloenVedDelvis)}
                  />
                </Box>
              </Box>
            )}

            {values.beregnesUdFra === 'Angivet dagsløn' && (
              <Box className="row--label-right-hover">
                <Typography className="row--text">Dagslønnen udgør</Typography>
                <Box className="row--label-right-hover__content">
                <AmountField
                  field={eoDagsloenenUdgoerField.bind()}
                  location={eoOplyLocation('erstatningsopgoerelse.dagsloenenUdgoer')}
                  name="dagsloenenUdgoer"
                  width={150}
                  {...warningProp(beregningsgrundlagAdvarsler.angivetLoen)}
                />
                </Box>
              </Box>
            )}

            {(values.beregnesUdFra === 'Angivet månedsløn' || values.beregnesUdFra === 'Angivet dagsløn') && (
              <Box className="row--label-right-hover">
                <Typography className="row--text">- baseret på</Typography>
                <Box className="row--label-right-hover__content">
                  <TextField
                    field={values.beregnesUdFra === 'Angivet månedsløn'
                      ? eoAngivetMaanedsloenBaseretPaaField.bind()
                      : eoAngivetDagsloenBaseretPaaField.bind()}
                    location={eoOplyLocation(values.beregnesUdFra === 'Angivet månedsløn'
                      ? 'erstatningsopgoerelse.angivetMaanedsloenBaseretPaa'
                      : 'erstatningsopgoerelse.angivetDagsloenBaseretPaa')}
                    name={
                      values.beregnesUdFra === 'Angivet månedsløn'
                        ? 'angivetMaanedsloenBaseretPaa'
                        : 'angivetDagsloenBaseretPaa'
                    }
                    width={300}
                    // Teksten indsættes i papirets sætning «På baggrund af … lægges en månedsløn til grund»;
                    // pladsholderen viser formen, så den ikke selv begynder med «baseret på».
                    placeholder="fx lønsedler for 2017"
                  />
                </Box>
              </Box>
            )}

            {(values.beregnesUdFra === 'Angivet månedsløn' || values.beregnesUdFra === 'Angivet dagsløn') && (
              <Box className="row--label-right-hover">
                <Typography className="row--text">{angivetLoenOpreguleringLabel}</Typography>
                <Box className="row--label-right-hover__content">
                  <DateField
                    field={values.beregnesUdFra === 'Angivet månedsløn'
                      ? eoAngivetMaanedsloenOpreguleresFraDatoField.bind()
                      : eoAngivetDagsloenOpreguleresFraDatoField.bind()}
                    location={eoOplyLocation(values.beregnesUdFra === 'Angivet månedsløn'
                      ? 'erstatningsopgoerelse.angivetMaanedsloenOpreguleresFraDato'
                      : 'erstatningsopgoerelse.angivetDagsloenOpreguleresFraDato')}
                    name={
                      values.beregnesUdFra === 'Angivet månedsløn'
                        ? 'angivetMaanedsloenOpreguleresFraDato'
                        : 'angivetDagsloenOpreguleresFraDato'
                    }
                    {...eoFieldIssueFor(values.beregnesUdFra === 'Angivet månedsløn'
                      ? eoAngivetMaanedsloenOpreguleresFraDatoField.bind()
                      : eoAngivetDagsloenOpreguleresFraDatoField.bind())}
                  />
                </Box>
              </Box>
            )}

            {visLoenudviklingFraEO && (
              <>
                <ArbejdsgiverRow {...arbejdsgiverBinding} valg={loenregelvalg} {...loenudviklingFeedbackFor(arbejdsgiverBinding.field)} />
                {loenregelfelter.offentligtOmraade ? (
                  <OffentligtOmraadeRow {...omraadeBinding} {...loenudviklingFeedbackFor(omraadeBinding.field)} />
                ) : null}
                {visLoenPaaHelligdage ? <Box className="row--label-right-hover">
                  <Typography className="row--text">Løn på helligdage:</Typography>
                  <Box className="row--label-right-hover__content">
                    <ChoiceField
                      field={eoAngivetLoenFields.loenPaaHelligdage.bind()}
                      location={eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.loenPaaHelligdage')}
                      name="loenPaaHelligdage"
                      width={185}
                      allowEmpty={false}
                      {...loenudviklingFeedbackFor(eoAngivetLoenFields.loenPaaHelligdage.bind())}
                    >
                      <MenuItem value="Almindelig løn">Almindelig løn</MenuItem>
                      <MenuItem value="SH-udbetaling">SH-udbetaling</MenuItem>
                      <MenuItem value="Ingen">Ingen</MenuItem>
                    </ChoiceField>
                  </Box>
                </Box> : null}

                {/* Aldrig krav på tillægget ved angivet dagsløn (`indskudte-loentillaeg-contract.md` §2b). */}
                {erStoreBededagstillaegRelevant({
                  beregnesUdFra: values.beregnesUdFra, loenPaaHelligdage: eoLoenudvikling.loenPaaHelligdage,
                  reguleringsform: eoLoenudvikling.loenudviklingBeregningsgrundlag, reguleringsdato: undefined,
                  offentligeRegler: foelgerOffentligeRegler(loenregelvalg),
                }) ? (
                  <LabeledControlRow label="Beregn Store Bededagstillæg fra 1. januar 2024:">
                    {({ labelledBy, controlId }) => (
                      <ToggleField
                        field={eoAngivetLoenFields.beregnStoreBededagstillaeg.bind()}
                        location={eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.beregnStoreBededagstillaeg')}
                        name="beregnStoreBededagstillaeg"
                        id={controlId}
                        labelledBy={labelledBy}
                      />
                    )}
                  </LabeledControlRow>
                ) : null}

                <LoenudviklingFields
                binding={loenudviklingBinding}
                manualBindings={eoAngivetLoenManual}
                manualCollection={eoAngivetLoenManual.manualCollection.template as CollectionRef}
                manualPercentCollection={eoAngivetLoenManual.manualPercentCollection.template as CollectionRef}
                manualRows={eoLoenudvikling.loenudviklingManuelTableData}
                manualPercentRows={eoLoenudvikling.loenudviklingManuelProcentsatsTableData}
                loenudviklingIssues={loenudviklingIssues}
                manualCellWarnings={loenudviklingWarnings}
                manualLocationPrefix="erstatningsopgoerelse.eoAngivetLoenLoenudvikling.loenudviklingManuelTableData"
                manualPercentLocationPrefix="erstatningsopgoerelse.eoAngivetLoenLoenudvikling.loenudviklingManuelProcentsatsTableData"
                // route + tabKey er eksplicit navigation-metadata (§2.7); her bor tabellerne på EO-oplysningerfanen.
                locationNav={{ route: APP_ROUTES.erstatningsopgoerelse, tabKey: EO_TAB_KEYS.EO_OPLYSNINGER }}
                loenudviklingBasis={loenudviklingBasis}
          statistikModel={eoLoenudvikling.loenudviklingStatistikModel}
                erOffentligOverenskomst={erOffentligOverenskomst}
                overenskomstHarEgneLoentrin={harEgneLoentrin(eoLoenudvikling.overenskomstId)}
                overenskomstSlot={
                  // Samme fælles vælger som Lønindkomst og Årslønsberegning (filtre, tooltips, «ingen match»-linjen).
                  <OverenskomstVaelger
                    overenskomst={{
                      field: overenskomstBinding.field,
                      location: overenskomstBinding.location,
                      commit: overenskomstCommit,
                      ...loenudviklingFeedbackFor(overenskomstBinding.field),
                    }}
                    valg={loenregelvalg}
                    flade="oevrige"
                    loenmodtager={{
                      field: eoAngivetLoenFilterFields.loenmodtager.bind(),
                      location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.overenskomstFilter.loenmodtager'),
                      value: eoLoenudvikling.overenskomstFilter.loenmodtager,
                    }}
                    arbejdsgiver={{
                      field: eoAngivetLoenFilterFields.arbejdsgiver.bind(),
                      location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.overenskomstFilter.arbejdsgiver'),
                      value: eoLoenudvikling.overenskomstFilter.arbejdsgiver,
                    }}
                  />
                }
                ansaettelsesformSlot={loenregelfelter.ansaettelsesform
                  ? <AnsaettelsesformRow {...ansaettelsesformBinding} valg={loenregelvalg} />
                  : null}
                satserSlot={offentligSatsvisning === undefined ? null : (
                  <>
                    <Typography className="row--subheading">Satser til lønudviklingen</Typography>
                    <Box className="row--label-right-hover">
                      <Typography className="row--text">{SATSER_VED_ANGIVET_LOEN_TEKST}</Typography>
                    </Box>
                    <OffentligeSatsfelter
                      visning={offentligSatsvisning}
                      bindinger={satsbindinger}
                      feedbackFor={loenudviklingFeedbackFor}
                    />
                    <Loenoversigt oversigt={offentligSatsvisning.oversigt} />
                  </>
                )}
                onOpenLoentrinFinder={openLoentrinFinder}
                loentrinFinderTriggerRef={loentrinFinderTriggerRef}
                gruppeInputRef={gruppeInputRef}
                baseDateDisplay={loenudviklingBaseDateDisplay}
                baseDateISO={loenudviklingBaseDateISO}
                baseDateErrorMessage={loenudviklingBaseDateErrorMessage}
                /*
                  Forklaringen bag basisdatoen manglede tidligere på DENNE overflade, selv om VM'en
                  allerede beregnede `loenudviklingBaseDateReferenceText`. Tabellen viste derfor
                  låst basisdato uden at kunne forklare hvor datoen kom fra – modsat Lønindkomst.
                */
                baseDateInfoTooltipText={
                  loenudviklingBaseDateDisplay === '' || loenudviklingBaseDateReferenceText === ''
                    ? undefined
                    : capitalizeFirstCharDa(loenudviklingBaseDateReferenceText)
                }
                manualNavnWidth={350}
                shouldShowReguleringsDatoInterval={shouldShowReguleringsDatoInterval}
                reguleringsDatoIntervalDisplay={reguleringsDatoIntervalDisplay}
                reguleringDocument={reguleringDocument}
                hasManualBaseRow={eoLoenudvikling.loenudviklingManuelTableData.length > 0}
                hasManualPercentBaseRow={eoLoenudvikling.loenudviklingManuelProcentsatsTableData.length > 0}
                /*
                  «Angivet løn» har ingen satsfelter over tabellen, så basisrækkens procentfelter
                  er altid brugerens egne – der er intet at spejle og intet at låse.
                */
                readOnlyBaseRowPercentFields={false}
                baseRowPercentErrors={undefined}
                fieldNamePrefix=""
                />
              </>
            )}

            {showEoAnciennitetstillaegSection ? (
              <AnciennitetstillaegFields
                binding={{
                  anciennitetstillaegDato: {
                    field: eoAngivetLoenFields.anciennitetstillaegDato.bind(),
                    location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.anciennitetstillaegDato'),
                  },
                  anciennitetstillaegSatsAngivesPer: {
                    field: eoAngivetLoenFields.anciennitetstillaegSatsAngivesPer.bind(),
                    location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.anciennitetstillaegSatsAngivesPer'),
                  },
                  anciennitetstillaegSats: {
                    field: eoAngivetLoenFields.anciennitetstillaegSats.bind(),
                    location: eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.anciennitetstillaegSats'),
                  },
                }}
                toggleSlot={({ labelledBy, controlId }) => (
                  <MappedToggleField
                    field={eoAngivetLoenFields.harAnciennitetstillaegEfterSkadedatoen.bind()}
                    location={eoOplyLocation('erstatningsopgoerelse.eoAngivetLoenLoenudvikling.harAnciennitetstillaegEfterSkadedatoen')}
                    checkedValue={true}
                    uncheckedValue={false}
                    name="harAnciennitetstillaegEfterSkadedatoen"
                    // Etiketten ejes af AnciennitetstillaegFields, som leverer bindingen her.
                    id={controlId}
                    labelledBy={labelledBy}
                  />
                )}
                harAnciennitetstillaeg={Boolean(eoLoenudvikling.harAnciennitetstillaegEfterSkadedatoen)}
                datoFeedback={loenudviklingFeedbackFor(eoAngivetLoenFields.anciennitetstillaegDato.bind())}
                referenceText={loenudviklingBaseDateReferenceText}
                satsPerTekst={eoAnciennitetSatsPerTekst}
                fieldNamePrefix=""
              />
            ) : null}
          </>
        )}
      </ContentBox>
      <ConfirmationDialog
        {...sfggEnhedsskift.dialogProps}
        title={SFGG_ENHEDSSKIFT_DIALOG_TITLE}
        confirmText={SFGG_ENHEDSSKIFT_CONFIRM_TEXT}
        cancelText="Annuller"
      />
      </>
  );
}
