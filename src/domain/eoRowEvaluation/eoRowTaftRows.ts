import type { ISODateString } from '../../types/branded';
import { isoToDanish } from '../../types/branded';
import { formatCurrency } from '../../utils/formatUtils';
import { toKroner } from '../money/money';
import { amountValueToNumber } from '../../utils/expressionAmount';
import { resolveEoRowDisplay } from './eoRowCommon';
import type { EoRowModel, EoRowStatus } from './eoRowTypes';
import { getDayBeforeIso } from '../../utils/isoDateHelpers';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM } from '../erstatningsopgoerelse/helpers/tafBeregningsenhed';
import { calculateTafArbejdsdageBreakdown, calculateTafAntalMaanederPraecis } from '../erstatningsopgoerelse/engines/tafCalculations';
import {
  clampTafRange,
  getValidTafRange,
  resolveTafConstraintBounds,
  resolveMidlertidigEetDatoHvisAktiv,
  resolveTafAfskaeringerDerKanGaelde,
  resolveTafCutoffDates,
  vaelgTafOphoersgrund,
  type TafConstraintSource,
  type TafCutoffKilde,
} from '../erstatningsopgoerelse/validation/tafPeriodConstraints';
import { evaluateTafPerioder } from '../erstatningsopgoerelse/validation/tafPeriodeValidation';
import { evaluateFerieperioder, resolveFerieperiodeDatoMangel } from '../erstatningsopgoerelse/validation/ferieperiodeValidation';
import { getFolkepensionsdato } from '../../data/folkepensionAlderRates';
import type { EoCanonicalOutput } from '../erstatningsopgoerelse/snapshot/eoCanonicalOutput';
import type { ErstatningsopgoerelseValues, ErstatningsopgoerelseFieldIssues } from './eoRowShared';
import {
  focusOnSenesteTil,
  formatRowCount,
  formatRowMonths,
  kanDaekningIkkeVurderesPgaAfvistInput,
  resolveSenestSluttendePeriodeId,
} from './eoRowShared';
import { erDetteFoersteErstatningsopgoerelse } from '../erstatningsopgoerelse/validation/eoNummerValidering';
import { topLevelFieldIssue } from '../erstatningsopgoerelse/eoInputIssues';
import { activeFieldIssue } from '../../inputCore/inputIssue';
import { serializeFieldAddress } from '../../inputCore/fieldAddress';
import type { FieldDescriptor } from '../../inputCore/fieldDescriptor';
import {
  eoDifferencekravDatoField,
  eoEndeligEETAfgoerelseDatoField,
  eoEndeligEETVirkningsdatoField,
  eoFerieperiodeFraField,
  eoFerieperiodeTilField,
  eoMidlertidigEETAfgoerelseDatoField,
  eoMidlertidigEETVirkningsdatoField,
  eoTafPeriodeFraField,
  eoTafPeriodeLoseFeriedageField,
  eoTafPeriodeTilField,
} from '../../inputCore/catalog/erstatningsopgoerelseDescriptors';
import {
  buildPeriodeRaekkeNavn,
  harTafPeriodeIngenArbejdsdage,
  TAF_PERIODE_UDEN_ARBEJDSDAGE_MESSAGE,
} from '../erstatningsopgoerelse/validation/tafRowRules';
import { resolveTafTilstandAdvarsler } from '../erstatningsopgoerelse/validation/tafTilstandAdvarsler';
import { resolveTafSammenhaengendePerioder } from '../erstatningsopgoerelse/validation/sammenhaengendePerioderAdvarsler';

const resolveFolkepensionsdato = (
  fodselsdato: ISODateString | undefined,
  controlDate: ISODateString | undefined
): ISODateString | undefined => {
  if (!fodselsdato || !controlDate) return undefined;
  return getFolkepensionsdato(fodselsdato, controlDate);
};

/** Rækkens navn for hver afskæringskilde i «TAF-ophør skyldes». */
const TAF_OPHOER_LABEL: Readonly<Record<TafCutoffKilde, string>> = {
  differencekrav: 'Differencekrav opgjort',
  endeligEet: 'Endelig EET-afgørelse',
  midlertidigEet: 'Midlertidig EET-afgørelse',
};


export const buildEoTaftRows = (
  values: ErstatningsopgoerelseValues,
  errors: ErstatningsopgoerelseFieldIssues,
  context: Readonly<{
    skadedatoISO: ISODateString | undefined;
    skadelidteFodselsdato: ISODateString | undefined;
    erErhvervssygdom: boolean;
    endeligEETBeregnetDato: ISODateString | undefined;
    midlertidigEETBeregnetDato: ISODateString | undefined;
    differencekravDato: ISODateString | undefined;
    verserendeKlageEet: boolean;
  }>,
  canonicalOutput?: EoCanonicalOutput
): EoRowModel[] => {
  const rows: EoRowModel[] = [];
  const tafBeregnesSom = computeTafBeregningsenhed(values);
  const perioder = values.tafPerioder ?? [];
  // Cellernes aktive feltissues: en celle med en rød værdi er udfyldt – forkert – selv om readeren giver
  // den som tom, og den meldes med sin egen tekst frem for som manglende.
  const cellIssue = <T,>(descriptor: FieldDescriptor<T>, rowId: string) =>
    activeFieldIssue(errors, serializeFieldAddress(descriptor.bind(rowId).address));

  // Blokering (komplethed, dato-grænser, cutoff, overlap, rækkefølge, røde celler) afgøres af den delte,
  // autoritative TAF-periode-validering i domænets validerings-lag (`tafPeriodeValidation`) – ÉN
  // sandhedskilde. Denne builder RENDERER kun resultatet; dens `error`-rækker gater PDF.
  const aktivMidlertidigEETBeregnetDato = resolveMidlertidigEetDatoHvisAktiv({
    ...values,
    skadedatoISO: context.skadedatoISO,
  });
  const tafEvaluations = evaluateTafPerioder(perioder, {
    skadedatoISO: context.skadedatoISO,
    erErhvervssygdom: context.erErhvervssygdom,
    differencekravDato: context.differencekravDato,
    endeligEETBeregnetDato: context.endeligEETBeregnetDato,
    midlertidigEETBeregnetDato: context.midlertidigEETBeregnetDato,
    aktivMidlertidigEETBeregnetDato,
    verserendeKlageEet: context.verserendeKlageEet,
  }, (rowId) => ({
    fra: cellIssue(eoTafPeriodeFraField, rowId),
    til: cellIssue(eoTafPeriodeTilField, rowId),
    loseFeriedage: cellIssue(eoTafPeriodeLoseFeriedageField, rowId),
  }));
  const synligeTafPerioder = perioder.filter((periode) => tafEvaluations.get(periode.id)?.kind !== 'skip');
  const harPerioder = synligeTafPerioder.length > 0;
  const periodeLabel = synligeTafPerioder.length === 1 ? 'Periode' : 'Perioder';

  if (!harPerioder) {
    // Uden TAF-række indgår ferien ikke, og en påbegyndt ferierække blokerer ikke. Dens manglende dato vises
    // alligevel som gul linje med link til feltet, så den ikke forsvinder tavst.
    const ferieDatoMangler: EoRowModel[] = (values.ferieperioder ?? []).flatMap((periode) => {
      const mangel = resolveFerieperiodeDatoMangel(periode, {
        fra: cellIssue(eoFerieperiodeFraField, periode.id),
        til: cellIssue(eoFerieperiodeTilField, periode.id),
      });
      if (mangel === undefined) return [];
      const felt = mangel.field === 'fra' ? eoFerieperiodeFraField : eoFerieperiodeTilField;
      return [{
        id: `taf.ferieDatoMangler.${periode.id}`,
        label: 'Ferieperiode',
        displayValue: `Advarsel (${mangel.message})`,
        status: 'warning',
        message: mangel.message,
        summaryDisplay: 'messageOnly',
        focusTarget: { kind: 'fieldAddress', address: felt.bind(periode.id).address },
      }];
    });
    return [
      {
        id: 'taf.ingenTafIEoPerioden',
        label: 'Periode',
        displayValue: 'Advarsel (Der er ikke angivet nogen TAF-periode i EO-perioden)',
        status: 'warning',
        summaryDisplay: 'messageOnly',
      },
      {
        id: 'taf.periode.empty',
        label: periodeLabel,
        displayValue: 'Ingen',
        status: 'ok',
      },
      ...ferieDatoMangler,
    ];
  }

  const tafBounds = resolveTafConstraintBounds(values, { skadedatoISO: context.skadedatoISO });
  const clampedTafById = new Map<string, { fra: ISODateString; til: ISODateString }>();
  const tafIkkeRejstLabel = 'Der er ikke rejst TAF-krav for hele EO-perioden';
  const authoritativeTafRanges = canonicalOutput?.periodiseringer.tafPerioder;
  const hasValidTafPerioder = perioder.some((periode) => Boolean(getValidTafRange(periode)));
  if (authoritativeTafRanges && authoritativeTafRanges.length === 0 && hasValidTafPerioder) {
    rows.push({
      id: 'taf.perioder.clampedAway',
      label: 'Perioder',
      displayValue: 'Advarsel (Der er indtastet TAF-perioder, men ingen af perioderne ligger inden for EO-perioden. TAF beregnes derfor til 0 kr.)',
      status: 'warning',
      summaryDisplay: 'messageOnly',
    });
  }
  const folkepensionsdato = resolveFolkepensionsdato(
    context.skadelidteFodselsdato,
    values.opgørelseLavetDen
  );

  const tafKravDatoer = (() => {
    let earliest: ISODateString | undefined = undefined;
    let latest: ISODateString | undefined = undefined;
    for (const periode of values.tafPerioder ?? []) {
      const valid = getValidTafRange(periode);
      if (!valid) continue;
      const clamped = clampTafRange(valid, tafBounds);
      if (!clamped) continue;
      clampedTafById.set(periode.id, clamped);
      if (!earliest || clamped.fra < earliest) earliest = clamped.fra;
      if (!latest || clamped.til > latest) latest = clamped.til;
    }
    return { first: earliest, last: latest };
  })();
  const firstTafKravDato = tafKravDatoer.first;
  const lastTafKravDato = tafKravDatoer.last;
  const manglerTafVedStartAfIkkeFoersteEo =
    !erDetteFoersteErstatningsopgoerelse(values.eoNummer) &&
    firstTafKravDato !== undefined &&
    values.vedroererPeriodeFra !== undefined &&
    firstTafKravDato > values.vedroererPeriodeFra;

  // Afskæringsdatoerne hentes fra SAMME opslag, som rød-celle-valideringen og motorens clamping bruger.
  // Rækken havde før sin egen kopi af klage-betingelsen og lagde den også på differencekravet, som klagen
  // IKKE ophæver: med en verserende EET-klage blev et TAF-ophør ved differencekravet til advarslen «Der er
  // ikke rejst TAF-krav for hele EO-perioden», som ingen lovlig indtastning kunne rydde.
  const tafCutoffSource: TafConstraintSource = {
    ...values,
    skadedatoISO: context.skadedatoISO,
    verserendeKlageEet: context.verserendeKlageEet ? 'Ja' : 'Nej',
  };
  const tafCutoffs = resolveTafCutoffDates(tafCutoffSource);

  // Dækningsadvarslen venter, mens en dato, den hviler på, er afvist: rækkernes egne datoer og de afskæringer,
  // der kunne flytte TAF-kravets slutning. Kalenderfejlen står allerede med sit link.
  const afskaeringerDerKanGaelde = resolveTafAfskaeringerDerKanGaelde(tafCutoffSource);
  const tafDaekningKanIkkeVurderes = kanDaekningIkkeVurderesPgaAfvistInput(errors, [
    ...perioder.flatMap((periode) => [eoTafPeriodeFraField.bind(periode.id), eoTafPeriodeTilField.bind(periode.id)]),
    eoDifferencekravDatoField.bind(),
    ...(afskaeringerDerKanGaelde.endeligEet
      ? [eoEndeligEETAfgoerelseDatoField.bind(), eoEndeligEETVirkningsdatoField.bind()]
      : []),
    ...(afskaeringerDerKanGaelde.midlertidigEet
      ? [eoMidlertidigEETAfgoerelseDatoField.bind(), eoMidlertidigEETVirkningsdatoField.bind()]
      : []),
  ]);

  // `taf.ophoerSkyldes` beregnes kun, når der er TAF inden for EO-perioden.
  // Er der ingen TAF i EO-perioden (lastTafKravDato === undefined), vises
  // i stedet taf.perioder.clampedAway og taf.ophoerSkyldes emitteres ikke.
  const tafOphoer = ((): Readonly<{ label: string; datoISO?: ISODateString | undefined }> | undefined => {
    if (!lastTafKravDato) return undefined;
    // Ved EO 2+ er manglende TAF i starten af EO-perioden også et fravalg af TAF
    // for hele perioden. Første EO beholder den hidtidige ophørsbaserede advarsel.
    if (manglerTafVedStartAfIkkeFoersteEo) return tafDaekningKanIkkeVurderes ? undefined : { label: tafIkkeRejstLabel };

    // Kandidaterne er de afskæringer, TAF faktisk slutter dagen før. Valget mellem dem – også ved samme dato –
    // er dokumentets eget (`vaelgTafOphoersgrund`), så kontrol og papir nævner samme grund.
    const kandidater: Array<Readonly<{ kilde: TafCutoffKilde; referenceDato: ISODateString }>> = [];
    for (const [kilde, datoISO] of [
      ['differencekrav', tafCutoffs.differencekravDato],
      ['endeligEet', tafCutoffs.endeligEETDato],
      ['midlertidigEet', tafCutoffs.midlertidigEETDato],
    ] as const) {
      if (datoISO !== undefined && getDayBeforeIso(datoISO) === lastTafKravDato) {
        kandidater.push({ kilde, referenceDato: datoISO });
      }
    }
    const afskaering = vaelgTafOphoersgrund(kandidater);
    if (afskaering) return { label: TAF_OPHOER_LABEL[afskaering.kilde], datoISO: afskaering.referenceDato };

    if (values.vedroererPeriodeTil && values.vedroererPeriodeTil <= lastTafKravDato) {
      return { label: 'Erstatningsperiodens ophør', datoISO: values.vedroererPeriodeTil };
    }

    return tafDaekningKanIkkeVurderes ? undefined : { label: tafIkkeRejstLabel };
  })();

  if (tafOphoer !== undefined) {
    const dateDanish = tafOphoer.datoISO ? isoToDanish(tafOphoer.datoISO) : undefined;
    rows.push({
      id: 'taf.ophoerSkyldes',
      label: 'TAF-ophør skyldes',
      displayValue: dateDanish ? `${tafOphoer.label} (${dateDanish})` : tafOphoer.label,
      status: tafOphoer.label === tafIkkeRejstLabel ? 'warning' : 'ok',
      // Forlængelsen sker i den senest sluttende periode, ikke nødvendigvis i tabellens første række.
      ...(tafOphoer.label === tafIkkeRejstLabel
        ? focusOnSenesteTil(resolveSenestSluttendePeriodeId(perioder), eoTafPeriodeTilField)
        : {}),
    });
  }

  // 1) Periode-rækker fra tabellen.
  const ferieperioder = values.ferieperioder ?? [];

  // En periode uden én arbejdsdag bidrager med nul og er næsten altid en tastefejl. Advarslen
  // blokerer ikke, og samme tekst står som gul ring ved rækkens datoceller (samme prædikat som tabellen).
  const pushIngenArbejdsdageAdvarsel = (periode: (typeof perioder)[number]): void => {
    if (tafBeregnesSom === TAF_BEREGNES_SOM.MAANEDER) return;
    if (!harTafPeriodeIngenArbejdsdage(clampedTafById.get(periode.id) ?? null)) return;
    const message = `${buildPeriodeRaekkeNavn('TAF-perioden', periode)}: ${TAF_PERIODE_UDEN_ARBEJDSDAGE_MESSAGE}`;
    rows.push({
      id: `taf.ingenArbejdsdage.${periode.id}`,
      label: 'Periode',
      displayValue: `Advarsel (${message})`,
      status: 'warning',
      message,
      summaryDisplay: 'messageOnly',
      focusTarget: { kind: 'fieldAddress', address: eoTafPeriodeFraField.bind(periode.id).address },
    });
  };

  perioder.forEach((periode) => {
    const evaluation = tafEvaluations.get(periode.id) ?? { kind: 'ok' as const };
    // Helt tom række springes over.
    if (evaluation.kind === 'skip') return;

    // Visnings-label bruger de clampede datoer (falder tilbage til den rene label, fx for
    // ufuldstændige rækker uden gyldig clamp – så error-rækkernes label er uændret).
    const clamped = clampedTafById.get(periode.id);
    const displayFra = clamped?.fra;
    const displayTil = clamped?.til;
    const displayFraDanish = displayFra ? isoToDanish(displayFra) : undefined;
    const displayTilDanish = displayTil ? isoToDanish(displayTil) : undefined;
    const periodeRowLabel =
      displayFraDanish && displayTilDanish ? `${periodeLabel} (${displayFraDanish} - ${displayTilDanish})` : periodeLabel;

    if (evaluation.kind === 'error') {
      rows.push({
        id: `taf.periode.${periode.id}`,
        label: periodeRowLabel,
        displayValue: `Fejl (${evaluation.message})`,
        status: 'error',
        focusFieldHint: evaluation.field,
        ...(evaluation.summaryDeduplicationGroup === undefined
          ? {}
          : { summaryDeduplicationGroup: evaluation.summaryDeduplicationGroup }),
      });
      // Den gule ring står ved cellerne uanset rækkens andre fejl; linjen skal derfor også.
      pushIngenArbejdsdageAdvarsel(periode);
      return;
    }

    if (!displayFra || !displayTil || !displayFraDanish || !displayTilDanish) {
      rows.push({
        id: `taf.periode.${periode.id}`,
        label: periodeRowLabel,
        displayValue: '-',
        status: 'ok',
      });
      return;
    }

    const loseFeriedage = typeof periode.loseFeriedage === 'number' ? periode.loseFeriedage : 0;
    const breakdown = calculateTafArbejdsdageBreakdown(
      displayFra,
      displayTil,
      ferieperioder,
      loseFeriedage,
      { kind: 'taf' }
    );

    const antalMaaneder = calculateTafAntalMaanederPraecis(
      displayFra,
      displayTil,
      0
    );
    const maanederDisplay = antalMaaneder === null ? '-' : `${formatRowMonths(antalMaaneder)} måneder`;
    const arbejdsdageDisplay = breakdown
      ? `${formatRowCount(breakdown.arbejdsdage)} hverdage - ${formatRowCount(breakdown.shDage)} SH-dage - ${formatRowCount(breakdown.feriedage)} feriedage - ${formatRowCount(breakdown.loseFeriedage)} løse ferie-/feriefridage = ${formatRowCount(breakdown.tafDage)} arbejdsdage`
      : '-';

    const visMaaneder = tafBeregnesSom === TAF_BEREGNES_SOM.MAANEDER;
    const displayValue = visMaaneder ? maanederDisplay : arbejdsdageDisplay;
    const status: EoRowStatus = visMaaneder
      ? (antalMaaneder === null ? 'error' : 'ok')
      : (breakdown ? 'ok' : 'error');

    rows.push({
      id: `taf.periode.${periode.id}`,
      label: periodeRowLabel,
      displayValue,
      status,
    });

    pushIngenArbejdsdageAdvarsel(periode);

    if (folkepensionsdato && displayTil >= folkepensionsdato) {
      rows.push({
        id: `taf.folkepensionsalder.${periode.id}`,
        label: 'Periode',
        displayValue: `Advarsel (TAF-perioden løber til eller efter skadelidtes folkepensionsdato (${isoToDanish(folkepensionsdato)}).)`,
        status: 'warning',
        summaryDisplay: 'messageOnly',
      });
    }

  });

  // En sammenhængende periode skrevet i to rækker: ikke-blokerende, samme tekst som de gule ringe.
  for (const advarsel of resolveTafSammenhaengendePerioder(values)) {
    rows.push({
      id: `taf.sammenhaengende.${advarsel.rowId}`,
      label: 'Periode',
      displayValue: `Advarsel (${advarsel.summaryMessage})`,
      status: 'warning',
      message: advarsel.summaryMessage,
      summaryDisplay: 'messageOnly',
      focusTarget: { kind: 'fieldAddress', address: advarsel.focusField.address },
    });
  }

  // Oplysninger, der taler imod «Tilstand»: højst én linje pr. række pr. emne.
  for (const advarsel of resolveTafTilstandAdvarsler(values, context)) {
    rows.push({
      id: `taf.tilstand.${advarsel.emne}.${advarsel.rowId}`,
      label: 'Tilstand',
      displayValue: `Advarsel (${advarsel.summaryMessage})`,
      status: 'warning',
      message: advarsel.summaryMessage,
      summaryDisplay: 'messageOnly',
      focusTarget: { kind: 'fieldAddress', address: advarsel.focusField.address },
    });
  }

  // 2) Ferieperiode-rækker fra tabellen
  // Ferieperiodens linje samler rækkens røde celler (vinduet og overlappet projekteres til cellerne i
  // `tafRowCellIssues.ts`) og dens manglende datoer; kontrollaget RENDERER kun resultatet.
  const ferieEvaluations = evaluateFerieperioder(ferieperioder, (rowId) => ({
    fra: cellIssue(eoFerieperiodeFraField, rowId),
    til: cellIssue(eoFerieperiodeTilField, rowId),
  }));
  const synligeFerieperioder = ferieperioder.filter((periode) => ferieEvaluations.get(periode.id)?.kind !== 'skip');
  const harFerieperioder = synligeFerieperioder.length > 0;
  const ferieperiodeLabel = synligeFerieperioder.length === 1 ? 'Ferieperiode' : 'Ferieperioder';

  if (!harFerieperioder) {
    rows.push({
      id: 'taf.ferie.empty',
      label: ferieperiodeLabel,
      displayValue: 'Ingen',
      status: 'ok',
    });
  } else {
    ferieperioder.forEach((periode) => {
      const evaluation = ferieEvaluations.get(periode.id) ?? { kind: 'ok' as const };
      if (evaluation.kind === 'skip') return;

      if (evaluation.kind === 'error') {
        rows.push({
          id: `taf.ferie.${periode.id}`,
          label: ferieperiodeLabel,
          displayValue: `Fejl (${evaluation.message})`,
          status: 'error',
          focusFieldHint: evaluation.field,
          ...(evaluation.summaryDeduplicationGroup === undefined
            ? {}
            : { summaryDeduplicationGroup: evaluation.summaryDeduplicationGroup }),
        });
        return;
      }

      // evaluation.kind === 'ok': formatér visning. isoToDanish-tjekket er rent display-
      // defensivt (kan i praksis ikke fejle på schema-validerede datoer).
      const fraISO = periode.fra;
      const tilISO = periode.til;
      const fraDanish = fraISO ? isoToDanish(fraISO) : undefined;
      const tilDanish = tilISO ? isoToDanish(tilISO) : undefined;
      if (!fraDanish || !tilDanish) {
        rows.push({
          id: `taf.ferie.${periode.id}`,
          label: ferieperiodeLabel,
          displayValue: 'Fejl (Ugyldig dato)',
          status: 'error',
        });
        return;
      }

      // Formater displayValue som "fra-dato - til-dato"
      const periodeDisplay = `${fraDanish} - ${tilDanish}`;

      rows.push({
        id: `taf.ferie.${periode.id}`,
        label: ferieperiodeLabel,
        displayValue: periodeDisplay,
        status: 'ok',
      });

    });
  }

  // 3) Evt. allerede modtaget tabt arbejdsfortjeneste for nuværende erstatningsperiode
  const tidligereModtagetTafDisplay =
    canonicalOutput?.taf.tidligereModtagetTafOre !== null &&
    canonicalOutput?.taf.tidligereModtagetTafOre !== undefined
      ? formatCurrency(toKroner(canonicalOutput.taf.tidligereModtagetTafOre))
      : formatCurrency(amountValueToNumber(values.tidligereModtagetTaf));
  rows.push({
    id: 'taf.tidligereModtagetTaf',
    label: 'Evt. allerede modtaget tabt arbejdsfortjeneste for nuværende erstatningsperiode',
    ...resolveEoRowDisplay({ value: tidligereModtagetTafDisplay, issue: topLevelFieldIssue(errors, 'erstatningsopgoerelse', 'tidligereModtagetTaf'), emptyState: 'ok' }),
  });

  return rows;
};
