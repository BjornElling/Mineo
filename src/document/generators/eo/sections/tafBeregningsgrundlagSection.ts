/**
 * Delt rendering af TAF-"Beregningsgrundlag" + "Forventet indkomst"-introtekst.
 *
 * Udtrukket fra `opgoerelseSection.ts` så både den almindelige erstatningsopgørelse
 * og "TAF opreguleret til beregningsåret"-PDF'en kan vise præcis samme beregnings-
 * grundlag (dagsløn/månedsløn ved stamdatadatoen) og samme introtekst til
 * forventet indkomst.
 *
 * Funktionerne her holder de to dokumenters beregningsgrundlag og introtekst konsistente.
 */

import { TAF_BEREGNES_SOM } from '../../../../domain/erstatningsopgoerelse/helpers/tafBeregningsenhed';
import {
  getAngivetLoenOpreguleresFraDato,
  resolveAktivEllerFoersteLoenudviklingKilde,
} from '../../../../domain/erstatningsopgoerelse/helpers/angivetLoenHelpers';
import { resolveAnvendtReguleringsdato } from '../../../../domain/erstatningsopgoerelse/engines/reguleringsPresentation';
import type { Calculable, EoModel } from '../../../../domain/erstatningsopgoerelse/snapshot/eoPresentationModel';
import type { IndkomstSkadestidspunktModel } from '../../../../domain/erstatningsopgoerelse/shared/eoTypes';
import { subtractMoneyOre, zeroMoneyOre, type MoneyOre } from '../../../../domain/money/money';
import type { ErstatningsopgoerelseValues, StamdataValues } from '../../../../schemas/formSchemas';
import type { ISODateString } from '../../../../types/branded';
import {
  buildLoenGrundlagSaetning,
  resolveAnvendtReguleringsdatoReference,
  resolveAnvendtReguleringsdatoReferenceText,
  resolveLoenReguleringsforloeb,
  resolveLoenReguleringsTillaeg,
  resolveSkadeEllerAnmeldelsesdatoReference,
} from '../../../../domain/erstatningsopgoerelse/helpers/eoDateReferenceText';
import type { DocumentComposer, DocumentLabelValueOptions } from '../../../model/documentModel';
import { formatDanishList } from '../../../../utils/danishListFormatting';
import {
  formatCountWithUnit,
  formatCurrencyFromOre,
  formatMaanederTrimmed,
  formatMoneyOreWithKr,
  isSingularCount,
  NBSP,
} from '../../../layout/documentFormatUtils';
import { renderMoneyWithKr } from '../eoMoneyText';
import { formatIsoDateLong as formatDateLong } from '../../../../utils/dateFormatting';
import { parseOptionalIsoDate } from '../../../../domain/erstatningsopgoerelse/helpers/eoSharedUtils';
import { resolveLoenSkadedatoText } from '../../../../domain/erstatningsopgoerelse/engines/reguleringsPresentation';

/**
 * «- baseret på»-feltets tekst som sætningsled i «På baggrund af … lægges en månedsløn til grund». Feltets
 * etiket lægger op til at skrive «baseret på lønsedler», og papiret ville da skrive «På baggrund af baseret
 * på lønsedler». Et indledende «baseret på» fjernes derfor. Brugerens store og små bogstaver bevares
 * bevidst: programmet kan ikke skelne et egennavn fra et almindeligt ord.
 */
const toBaseretPaaSaetningsled = (tekst: string | null | undefined): string => {
  const trimmed = tekst?.trim() ?? '';
  return trimmed.replace(/^baseret\s+på\s*:?\s*/iu, '').trim();
};

export type TafBeregningsgrundlagDeps = Readonly<{
  model: EoModel;
  lineHeight: number;
  rightColumnWidth: number;
  rightMaxWidth: number;
  // Beregningsgrundlag-lønnens uberegnelige udfald håndteres FORSKELLIGT af de to kaldere,
  // og forskellen er bevidst: EO-dokumentet viser «Fejl (…)», mens TAF-opreguleret-dokumentet
  // kaster, fordi lønnen dér er gated fail-closed i projektionen og aldrig kan være uberegnelig.
  // Derfor sender hver kalder sin egen renderMoneyWithKrOrError ind.
  renderMoneyWithKrOrError: (value: Calculable<MoneyOre>) => string;
  renderSubheader: (text: string, options?: Readonly<{ addTopSpacing?: boolean }>) => void;
  safeAddWrappedText: (text: string) => void;
  // Kalder-bestemt minimumsbredde på højre kolonne, som composeren ikke selv kender.
  safeAddLeftRightText: (
    leftText: string,
    rightText: string,
    rightMaxWidth: number,
    options?: DocumentLabelValueOptions
  ) => void;
  writer: Readonly<{
    addSectionSpacer: () => void;
    keepWithNext: (minimumHeight: number) => void;
    writeUnderlinedSubheader: (text: string) => void;
  }>;
}>;

/** Forklaringen af tilstanden, adskilt fra periodelisten med den kanoniske afstand. */
export const renderTilstandLinjer = (
  writer: Pick<DocumentComposer, 'addSectionSpacer' | 'writeWrappedText'>,
  linjer: readonly string[]
): void => {
  if (linjer.length === 0) return;
  writer.addSectionSpacer();
  linjer.forEach((linje) => writer.writeWrappedText(linje));
};

const VED_UARBEJDSDYGTIGHED = ' ved uarbejdsdygtighed';
const VED_DELVIS_UARBEJDSDYGTIGHED = ' ved delvis uarbejdsdygtighed';

/** De viste arbejdssted- og ydelsestotaler, som månedsindkomsten eller dagsindkomsten er summen af. */
const resolveAddends = (indkomst: IndkomstSkadestidspunktModel): readonly string[] => [
  ...indkomst.arbejdssteder.map((arbejdssted) => formatCurrencyFromOre(arbejdssted.breakdown.samletOre)),
  ...(indkomst.offentligeYdelserTotalOre > 0 ? [formatCurrencyFromOre(indkomst.offentligeYdelserTotalOre)] : []),
];

/**
 * Renderer "Beregningsgrundlag"-underafsnittet (dagsløn/månedsløn ved stamdatadatoen).
 * Identisk med blokken i `opgoerelseSection.ts`.
 */
export const renderTafBeregningsgrundlag = (deps: TafBeregningsgrundlagDeps): void => {
  const {
    model,
    lineHeight,
    rightColumnWidth,
    rightMaxWidth,
    renderMoneyWithKrOrError,
    renderSubheader,
    safeAddWrappedText,
    safeAddLeftRightText,
    writer,
  } = deps;

  renderSubheader('Beregningsgrundlag');
  const indkomst = model.tabtArbejdsfortjeneste.indkomstSkadestidspunkt;

  if (model.tabtArbejdsfortjeneste.skalKomprimereIndkomstBeregning && indkomst) {
    const erArbejdsdage = model.tabtArbejdsfortjeneste.tafBeregningsenhed === TAF_BEREGNES_SOM.ARBEJDSDAGE;
    // Ved beregningsperiode er beløbet hele indkomsten inkl. offentlige ydelser – samme tal og navn som
    // linjen «Månedsindkomst:»/«Dagsindkomst:» nedenfor. Ved angivet løn er det brugerens løn.
    const erIndkomst = indkomst.beregnesUdFra === 'Beregningsperiode';
    const loenLabel = erArbejdsdage
      ? (erIndkomst ? 'Dagsindkomst' : 'Løn per arbejdsdag')
      : (erIndkomst ? 'Månedsindkomst' : 'Månedsløn');
    const beloebDisplay = erArbejdsdage
      ? renderMoneyWithKr(indkomst.dagsloen)
      : renderMoneyWithKr(indkomst.maanedsloen);
    const delvis = indkomst.vedDelvisUarbejdsdygtighed;
    // Programmet kan ikke vide, om lønnen ved delvis uarbejdsdygtighed er brugt i en tidligere opgørelse eller er ny.
    // Den står derfor som et resultat uden den påstand, også når den er opgørelsens eneste løn.
    if (indkomst.kunMedFerietillaeg) {
      safeAddLeftRightText(
        `${loenLabel}${VED_DELVIS_UARBEJDSDYGTIGHED} udgør`,
        beloebDisplay,
        rightMaxWidth,
        { rightFontStyle: 'normal' }
      );
      return;
    }
    safeAddLeftRightText(
      `${loenLabel}${delvis ? VED_UARBEJDSDYGTIGHED : ''} er i tidligere erstatningsopgørelse beregnet til`,
      beloebDisplay,
      rightMaxWidth,
      { rightFontStyle: 'normal' }
    );
    if (delvis) {
      safeAddLeftRightText(
        `${loenLabel}${VED_DELVIS_UARBEJDSDYGTIGHED} udgør`,
        renderMoneyWithKr(delvis.maanedsloen),
        rightMaxWidth,
        { rightFontStyle: 'normal' }
      );
    }
    return;
  }

  if (indkomst?.beregningsperiodeLabel) {
    safeAddWrappedText(indkomst.beregningsperiodeLabel);
  }
  const udskydMellemregningVedBeregningsperiode =
    indkomst?.beregnesUdFra === 'Beregningsperiode';
  if (!udskydMellemregningVedBeregningsperiode) {
    if (indkomst?.beregningsgrundlagMellemregningLabel && indkomst?.beregningsgrundlagMellemregningResultat) {
      safeAddLeftRightText(
        indkomst.beregningsgrundlagMellemregningLabel,
        indkomst.beregningsgrundlagMellemregningResultat,
        rightMaxWidth,
        { rightFontStyle: 'normal' }
      );
      writer.addSectionSpacer();
    } else if (indkomst?.beregningsgrundlagMellemregningLabel) {
      safeAddWrappedText(indkomst.beregningsgrundlagMellemregningLabel);
      writer.addSectionSpacer();
    } else if (indkomst?.beregningsgrundlagMellemregningResultat) {
      safeAddWrappedText(indkomst.beregningsgrundlagMellemregningResultat);
    }
  }

  const renderArbejdssteder = (
    arbejdssteder: IndkomstSkadestidspunktModel['arbejdssteder'],
    navnSuffiks: string
  ): void => {
    for (const arbejdssted of arbejdssteder) {
      const loenOre = arbejdssted.loenUnderFerie?.loenFoerFradragOre
        ?? arbejdssted.breakdown.loenPlusLoen2PlusIkkePensLoenOre;
      const { offentlig } = arbejdssted;
      const componentRows: ReadonlyArray<Readonly<{ label: string; amountOre: MoneyOre }>> = [
        // Pensionen beregnes kun af den pensionsgivende løn, så de to dele skal kunne ses hver for sig.
        ...(offentlig === undefined || offentlig.ikkePensionsgivendeOre === 0
          ? [{ label: 'Løn i beregningsperioden', amountOre: loenOre }]
          : [
            { label: 'Pensionsgivende løn i beregningsperioden', amountOre: subtractMoneyOre(loenOre, offentlig.ikkePensionsgivendeOre) },
            { label: 'Ikke-pensionsgivende løn i beregningsperioden', amountOre: offentlig.ikkePensionsgivendeOre },
          ]),
        // Arbejdsstedets navn står i underoverskriften, så linjen er entydig også med flere ansættelsesforhold.
        ...(arbejdssted.loenUnderFerie
          ? [{
            label: `Heraf udgår løn for ${formatCountWithUnit(arbejdssted.loenUnderFerie.feriedage, 'feriedag', 'feriedage')}`,
            amountOre: subtractMoneyOre(zeroMoneyOre(), arbejdssted.loenUnderFerie.fradragOre),
          }]
          : []),
        ...(offentlig?.linjer ?? [
          { label: arbejdssted.fpLabel, amountOre: arbejdssted.breakdown.fpFvShSoOre },
          { label: arbejdssted.pensionLabel, amountOre: arbejdssted.breakdown.pensionOre },
        ]),
        {
          label: arbejdssted.atpLabel,
          amountOre: arbejdssted.breakdown.atpOre,
        },
      ];
      const visibleComponentRows = componentRows.filter((row) => row.amountOre !== 0);
      if (visibleComponentRows.length > 0) {
        writer.keepWithNext(lineHeight * 2);
      }

      writer.writeUnderlinedSubheader(`${arbejdssted.navn}${navnSuffiks}`);

      for (const row of visibleComponentRows) {
        safeAddLeftRightText(
          row.label,
          formatMoneyOreWithKr(row.amountOre),
          rightMaxWidth,
          { rightFontStyle: 'normal' }
        );
      }

      if (visibleComponentRows.length > 1) {
        safeAddLeftRightText('I alt:', formatMoneyOreWithKr(arbejdssted.breakdown.samletOre), rightMaxWidth,
          { rightFontStyle: 'normal', separatorAboveValue: { widthMm: rightColumnWidth, gapMm: 4 } }
        );
      }
    }
  };

  const renderMaanedsindkomst = (model: IndkomstSkadestidspunktModel, suffiks: string): void => {
    if (!model.maaneder || model.samletBeregningsgrundlagOre === null) return;
    const addends = resolveAddends(model);
    const maanederText = formatMaanederTrimmed(model.maaneder);
    const maanederMedEnhed = `${maanederText} ${isSingularCount(model.maaneder) ? 'måned' : 'måneder'}`;
    const basisText = addends.length > 1
      ? `Månedsindkomst${suffiks}: (${addends.join(' + ')}${NBSP}kr.) / ${maanederMedEnhed} =`
      : `Månedsindkomst${suffiks}: ${formatMoneyOreWithKr(model.samletBeregningsgrundlagOre)} / ${maanederMedEnhed} =`;
    safeAddLeftRightText(
      basisText,
      renderMoneyWithKr(model.maanedsloen),
      rightMaxWidth,
      { rightFontStyle: 'normal' }
    );
  };

  if (indkomst?.beregnesUdFra === 'Beregningsperiode') {
    renderArbejdssteder(indkomst.arbejdssteder, '');
    if (indkomst.offentligeYdelser.length > 0) {
      // Underoverskriften "Offentlige ydelser" har selv den kanoniske top-afstand (B5.1/B6) –
      // den adskiller fra det foregående arbejdssted-/I alt-afsnit. En manuel spacer ville
      // give en tom linje før overskriften i Word (Heading-typografiens before-spacing oveni).
      writer.keepWithNext(lineHeight * 2);
      writer.writeUnderlinedSubheader('Offentlige ydelser');
      for (const ydelse of indkomst.offentligeYdelser) {
        safeAddLeftRightText(
          ydelse.label,
          formatMoneyOreWithKr(ydelse.amountOre),
          rightMaxWidth,
          { rightFontStyle: 'normal' }
        );
      }
      if (indkomst.offentligeYdelser.length > 1) {
        safeAddLeftRightText(
          'I alt:',
          formatMoneyOreWithKr(indkomst.offentligeYdelserTotalOre),
          rightMaxWidth,
          { rightFontStyle: 'normal', separatorAboveValue: { widthMm: rightColumnWidth, gapMm: 4 } }
        );
      }
    }

    if (indkomst.samletBeregningsgrundlagOre !== null) {
      // Linjeafstand der adskiller komponent-/I alt-afsnittet (arbejdssted + evt. offentlige
      // ydelser) fra mellemregningen ("I perioden var der N måneder.") og den efterfølgende
      // månedsløns-/dagsindkomst-linje. Ét samlet sted, uafhængigt af om der var offentlige
      // ydelser (i Beregningsperiode-tilstand følger der altid en mellemregning her).
      writer.addSectionSpacer();
      if (udskydMellemregningVedBeregningsperiode) {
        if (indkomst.beregningsgrundlagMellemregningLabel && indkomst.beregningsgrundlagMellemregningResultat) {
          safeAddLeftRightText(
            indkomst.beregningsgrundlagMellemregningLabel,
            indkomst.beregningsgrundlagMellemregningResultat,
            rightMaxWidth,
            { rightFontStyle: 'normal' }
          );
        } else if (indkomst.beregningsgrundlagMellemregningLabel) {
          safeAddWrappedText(indkomst.beregningsgrundlagMellemregningLabel);
        } else if (indkomst.beregningsgrundlagMellemregningResultat) {
          safeAddWrappedText(indkomst.beregningsgrundlagMellemregningResultat);
        }
      }
      if (indkomst.beregningsenhed === TAF_BEREGNES_SOM.ARBEJDSDAGE && indkomst.arbejdsdage) {
        const addends = resolveAddends(indkomst);
        const arbejdsdageText = formatCountWithUnit(indkomst.arbejdsdage, 'arbejdsdag', 'arbejdsdage');
        const basisText = addends.length > 1
          ? `Dagsindkomst: (${addends.join(' + ')}${NBSP}kr.) / ${arbejdsdageText} =`
          : `Dagsindkomst: ${formatMoneyOreWithKr(indkomst.samletBeregningsgrundlagOre)} / ${arbejdsdageText} =`;
        safeAddLeftRightText(
          basisText,
          renderMoneyWithKr(indkomst.dagsloen),
          rightMaxWidth,
          { rightFontStyle: 'normal' }
        );
      } else if (indkomst.maaneder) {
        const delvis = indkomst.vedDelvisUarbejdsdygtighed;
        renderMaanedsindkomst(indkomst, delvis ? VED_UARBEJDSDYGTIGHED : '');
        if (delvis) {
          // Samme løn med ferietillæg i stedet for feriegodtgørelse. Udregningen vises helt, så beløbet kan
          // efterprøves; de offentlige ydelser er de samme og står allerede ovenfor. Underoverskriften bærer selv
          // sin øvre afstand.
          renderArbejdssteder(delvis.arbejdssteder, VED_DELVIS_UARBEJDSDYGTIGHED);
          writer.addSectionSpacer();
          renderMaanedsindkomst(delvis, VED_DELVIS_UARBEJDSDYGTIGHED);
        }
      }
    }
  } else if (indkomst?.beregnesUdFra === 'Angivet månedsløn') {
    const baseretPaa = toBaseretPaaSaetningsled(indkomst.loenBaseretPaa);
    const venstreTekst = baseretPaa
      ? `På baggrund af ${baseretPaa} lægges en månedsløn til grund på`
      : 'Der lægges en månedsløn til grund på';
    safeAddLeftRightText(
      venstreTekst,
      renderMoneyWithKrOrError(indkomst.maanedsloen),
      rightMaxWidth,
      { rightFontStyle: 'normal' }
    );
    if (indkomst.vedDelvisUarbejdsdygtighed) {
      safeAddLeftRightText(
        'Ved delvis uarbejdsdygtighed lægges en månedsløn til grund på',
        renderMoneyWithKrOrError(indkomst.vedDelvisUarbejdsdygtighed.maanedsloen),
        rightMaxWidth,
        { rightFontStyle: 'normal' }
      );
    }
  } else if (indkomst?.beregnesUdFra === 'Angivet dagsløn') {
    const baseretPaa = toBaseretPaaSaetningsled(indkomst.loenBaseretPaa);
    const venstreTekst = baseretPaa
      ? `På baggrund af ${baseretPaa} lægges en dagsløn til grund på`
      : 'Der lægges en dagsløn til grund på';
    safeAddLeftRightText(
      venstreTekst,
      renderMoneyWithKrOrError(indkomst.dagsloen),
      rightMaxWidth,
      { rightFontStyle: 'normal' }
    );
  }
};

export type TafForventetIndkomstIntroDeps = Readonly<{
  model: EoModel;
  eoValues: ErstatningsopgoerelseValues;
  stamdataValues: StamdataValues;
}>;

/**
 * Beregner introteksten til "Forventet indkomst" (kan være flere linjer adskilt af \n).
 * Identisk med `resolveIndkomstBeregningsText` i `opgoerelseSection.ts`.
 */
export const resolveTafForventetIndkomstIntroText = (deps: TafForventetIndkomstIntroDeps): string => {
  const { model, eoValues, stamdataValues } = deps;

  const loenudvikling = model.tabtArbejdsfortjeneste.loenudvikling;
  const aktivLoenudviklingAf = resolveAktivEllerFoersteLoenudviklingKilde(eoValues);
  const skadedatoIso = parseOptionalIsoDate(stamdataValues.skadedato);
  const anvendtReguleringsdatoForOpgoerelse = aktivLoenudviklingAf
    ? resolveAnvendtReguleringsdato(stamdataValues, eoValues, aktivLoenudviklingAf)
    : undefined;
  const loenSkadedatoText = resolveLoenSkadedatoText({
    subject: 'lønnen',
    anvendtReguleringsdato: anvendtReguleringsdatoForOpgoerelse,
    skadedato: skadedatoIso,
    skadestype: stamdataValues.skadestype,
    beregnesUdFra: eoValues.beregnesUdFra,
    beregningsperiodeTil: eoValues.tafBeregningsperiodeTil,
    saerligFraDatoRegulering: aktivLoenudviklingAf?.saerligFraDatoRegulering,
    angivetLoenMetodeOpreguleresFraDato: getAngivetLoenOpreguleresFraDato(eoValues),
    useUntilWordingForImplicitBeregningsperiodeDate:
      eoValues.beregnesUdFra === 'Beregningsperiode'
      && !aktivLoenudviklingAf?.saerligFraDatoRegulering
      && Boolean(
        aktivLoenudviklingAf
        && eoValues.tafBeregningsperiodeTil
        && anvendtReguleringsdatoForOpgoerelse === eoValues.tafBeregningsperiodeTil
      ),
  });
  const offentligeYdelserUdvikling = model.tabtArbejdsfortjeneste.offentligeYdelserUdvikling;
  const harOffentligeYdelserUdvikling = Boolean(offentligeYdelserUdvikling && offentligeYdelserUdvikling.entries.length > 0);
  const offentligeYdelserReguleringText =
    offentligeYdelserUdvikling?.reguleringsLabel === 'Ingen'
      ? 'uden statslig regulering per 1. januar'
      : 'med statslig regulering per 1. januar';
  const offentligeYdelserBaseText = offentligeYdelserUdvikling?.reguleringsBaseIso
    ? ` per ${formatDateLong(offentligeYdelserUdvikling.reguleringsBaseIso)}`
    : '';
  const resolveLoenDatoFragment = (params: Readonly<{
    anvendtReguleringsdato: ISODateString | undefined;
    ansaettelsesforhold: ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number] | undefined;
  }>): string => {
    if (!params.anvendtReguleringsdato) {
      return `på ${resolveSkadeEllerAnmeldelsesdatoReference(stamdataValues.skadestype).labelLower}`;
    }
    const reference = resolveAnvendtReguleringsdatoReference({
      anvendtReguleringsdato: params.anvendtReguleringsdato,
      skadedato: skadedatoIso,
      skadestype: stamdataValues.skadestype,
      beregnesUdFra: eoValues.beregnesUdFra,
      beregningsperiodeTil: eoValues.tafBeregningsperiodeTil,
      saerligFraDatoRegulering: params.ansaettelsesforhold?.saerligFraDatoRegulering,
      angivetLoenMetodeOpreguleresFraDato: getAngivetLoenOpreguleresFraDato(eoValues),
    });
    const referenceText = resolveAnvendtReguleringsdatoReferenceText({
      anvendtReguleringsdato: params.anvendtReguleringsdato,
      skadedato: skadedatoIso,
      skadestype: stamdataValues.skadestype,
      beregnesUdFra: eoValues.beregnesUdFra,
      beregningsperiodeTil: eoValues.tafBeregningsperiodeTil,
      saerligFraDatoRegulering: params.ansaettelsesforhold?.saerligFraDatoRegulering,
      angivetLoenMetodeOpreguleresFraDato: getAngivetLoenOpreguleresFraDato(eoValues),
    });
    return `${reference.kind === 'beregningsperiodeSlutdato' ? 'ved' : 'på'} ${referenceText}`;
  };
  const resolvePerAnsaettelseLoenTekst = (): string | undefined => {
    if (!loenudvikling || loenudvikling.perAnsaettelse.length <= 1) return undefined;
    const ansaettelserById = new Map(
      eoValues.loenindkomstAnsaettelsesforhold.map((af) => [af.id, af] as const)
    );
    const fragmenter = loenudvikling.perAnsaettelse.map((entry) => {
      const af = ansaettelserById.get(entry.ansaettelsesforholdId);
      const anvendtReguleringsdato = af
        ? resolveAnvendtReguleringsdato(stamdataValues, eoValues, af)
        : undefined;
      const datoFragment = resolveLoenDatoFragment({ anvendtReguleringsdato, ansaettelsesforhold: af });
      const tillaeg = entry.loenudviklingLabel === 'Ingen'
        ? ''
        : resolveLoenReguleringsTillaeg(resolveLoenReguleringsforloeb(entry.beregnedeSegmenter, anvendtReguleringsdato));
      return `${entry.ansaettelsesforholdNavn} ${datoFragment}${tillaeg}`;
    });
    const sammensat = formatDanishList(fragmenter);
    return `Beregnes som lønnen opgjort således: ${sammensat}.`;
  };
  const perAnsaettelseTekst = resolvePerAnsaettelseLoenTekst();
  const loenTekst = perAnsaettelseTekst ?? buildLoenGrundlagSaetning(
    loenSkadedatoText,
    loenudvikling?.loenudviklingLabel === 'Ingen' || !loenudvikling
      ? 'ingen'
      : resolveLoenReguleringsforloeb(
        loenudvikling.perAnsaettelse.length > 0
          ? loenudvikling.perAnsaettelse.flatMap((entry) => entry.beregnedeSegmenter)
          : loenudvikling.beregnedeSegmenter,
        anvendtReguleringsdatoForOpgoerelse
      )
  );
  if (!harOffentligeYdelserUdvikling) return loenTekst;
  return `${loenTekst}\nOffentlige ydelser beregnes${offentligeYdelserBaseText} ${offentligeYdelserReguleringText}.`;
};
