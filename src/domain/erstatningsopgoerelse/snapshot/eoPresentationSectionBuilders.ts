import type { TafRangeMedTilstand } from '../engines/tafRanges';
import { buildTilstandLinjer, formatTilstandSuffiks, type TilstandVirkning } from '../helpers/tafTilstandTekst';
import { EET_KLAGE_FORBEHOLD_LINJE, resolveTafYdelsesforbeholdLinje } from '../helpers/tafForbehold';
import type { ErstatningsopgoerelseValues, StamdataValues } from '../../../schemas/formSchemas';
import { resolveFritvalgsbidragslinje } from '../engines/reguleringsPresentation';
import { resolveStamdataDatoReference } from '../../policies/stamdataCalculations';
import type { ISODateString } from '../../../types/branded';
import { isoToDanish } from '../../../types/branded';
import { TAF_MIDLERTIDIG_EET_SKAERINGSDATO } from '../engines/periodiseringsMotor';
import { isoDateToDate } from '../../dates/isoDate';
import { isTafRowEmpty } from '../helpers/rowEmpty';
import type { SvieSmerteEngineOutput } from '../engines/svieSmerteEngine';
import { skalKomprimereIndkomstBeregning as resolveSkalKomprimereIndkomstBeregning } from '../validation/eoNummerValidering';
import { buildTafArbejdsstatusLinje } from '../tables/tafArbejdsstatusConfig';
import type { Calculable, OevrigeKravCanonicalInput, SvieSmerteIngenBeloebAarsag, SvieSmerteSectionPresentation, TabtArbejdsfortjenesteSectionPresentation } from '../shared/eoTypes';
import type { MoneyOre } from '../../money/money';
import { moneyOre, zeroMoneyOre } from '../../money/money';
import { asCalculable } from '../shared/eoTypes';
import { getDayAfterIso, perioderCoverDate } from '../helpers/eoSharedUtils';
import { erEETKlageRelevant } from '../helpers/eoInputRelevance';
import { erSvieSmerteMaksimumOpbrugt } from '../helpers/svieSmerteMaksimum';
import { vaelgTafOphoersgrund, type TafCutoffKilde } from '../validation/tafPeriodConstraints';
import { resolveSvieSmerteOphoer } from '../validation/svieSmerteConstraints';
import { formatISOToDanish as formatDateShort, formatIsoDateLong as formatDateLong } from '../../../utils/dateFormatting';
import { parseOevrigeKravBeloeb } from '../helpers/oevrigeKravAmountParser';
import type { TafNettoBeregningResult } from '../engines/tafNettoBeregning';
import { buildTafFerieFravaerSummary } from '../engines/tafDaySets';
import { formatCountWithUnit } from '../../../utils/formatUtils';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM } from '../helpers/tafBeregningsenhed';
import { harTafPeriodeIngenArbejdsdage } from '../validation/tafRowRules';
import { getDayBeforeIso } from '../../../utils/isoDateHelpers';
import { roundByMethod } from '../../../utils/rounding';
import { formatDanishList } from '../../../utils/danishListFormatting';

const notCalculable = <T>(reason: string): Calculable<T> => ({ status: 'not_calculable', reason });
const notCalculableMoney = (reason: string): Calculable<MoneyOre> => notCalculable<MoneyOre>(reason);


const buildTafFerieFravaerLinje = (
  values: ErstatningsopgoerelseValues,
  tafRanges: readonly { fra: ISODateString; til: ISODateString }[]
): string | null => {
  const summary = buildTafFerieFravaerSummary(values.tafPerioder ?? [], values.ferieperioder ?? [], tafRanges);
  if (summary.totalFeriedage <= 0) return null;

  const periodTexts = summary.ferieperioder.map((range) => `${formatDateShort(range.fra)} - ${formatDateShort(range.til)}`);
  // Ferieperioderne står direkte efter «ferie»; «… afholdt ferie i perioden …» ville ellers sige «i perioden»
  // to gange om to forskellige perioder.
  const periodPart = periodTexts.length === 0
    ? null
    : `ferie ${formatDanishList(periodTexts)}`;
  const loosePart = summary.loseFeriedage > 0
    ? `${formatCountWithUnit(summary.loseFeriedage, 'løs ferie-/feriefridag', 'løse ferie-/feriefridage')}`
    : null;

  if (periodPart && loosePart) {
    return `I perioden blev der afholdt ${periodPart} samt ${loosePart}.`;
  }
  if (periodPart) {
    return `I perioden blev der afholdt ${periodPart}.`;
  }
  if (loosePart) {
    return `I perioden blev der afholdt ${loosePart}.`;
  }
  return null;
};

export const buildSvieSmerteModel = (
  values: ErstatningsopgoerelseValues,
  options: Readonly<{ engine: SvieSmerteEngineOutput }>
): SvieSmerteSectionPresentation => {
  const beregnes = values.kravPaaSvieSmerteGodtgoerelse === 'Ja' && values.tidligereSsMax === 'Nej';
  const skjul = values.kravPaaSvieSmerteGodtgoerelse === 'Skjul';
  // «Der rejses ikke krav» og «kravet er udtømt» er to forskellige juridiske udsagn og må ikke begge
  // gengives som «Ingen». Årsagen bæres derfor med.
  //
  // Den udtømte ramme har to veje – brugerens egen afkrydsning og programmets beregning ud fra et
  // indtastet beløb, der æder hele maksimum. De er beregningsteknisk og forventningsmæssigt samme
  // tilstand og får derfor samme årsag og samme sætning i papiret.
  const maksimumOpbrugt = erSvieSmerteMaksimumOpbrugt(values, options.engine.maksimumOpbrugtFoerPerioden);
  const ingenBeloebAarsag: SvieSmerteIngenBeloebAarsag | null = maksimumOpbrugt
    ? 'maksimumOpbrugt'
    : beregnes
      ? null
      : 'ikkeRejst';
  const statusLinjer: string[] = [];
  const periodeTilISO = values.vedroererPeriodeTil;

  const engine = options.engine;

  const varigeMenAfgorelse = values.varigeMenAfgorelse;
  const opgLavetDen = values.opgørelseLavetDen;
  const menDato = values.menAfgoerelseDato;
  const verserendeKlageMen = values.verserendeKlageMen;
  const opgjortFremTilPeriodeTil = engine.opgjortFremTilPeriodeTil;

  if (values.svieSmerteHelbredsstatus && periodeTilISO) {
    const dagenEfter = formatDateLong(getDayAfterIso(periodeTilISO));
    if (values.svieSmerteHelbredsstatus === 'Sygemeldt') {
      statusLinjer.push(`Den ${dagenEfter} var skadelidte fortsat sygemeldt.`);
    } else if (values.svieSmerteHelbredsstatus === 'Delvist Sygemeldt') {
      statusLinjer.push(`Den ${dagenEfter} var skadelidte fortsat delvist sygemeldt.`);
    } else if (values.svieSmerteHelbredsstatus === 'Raskmeldt') {
      statusLinjer.push(
        opgjortFremTilPeriodeTil
          ? `Den ${dagenEfter} blev skadelidte raskmeldt.`
          : `Den ${dagenEfter} var skadelidte raskmeldt.`
      );
    }
  }

  if (varigeMenAfgorelse === 'Nej' && opgLavetDen) {
    const dato = formatDateLong(opgLavetDen);
    // «Verserende klage over ménafgørelse» vises kun, når der ER truffet en ménafgørelse
    // (`erVarigeMenAfgoerelseAktiv`). I denne gren er feltet altså skjult og dermed pr. definition
    // ikke udfyldt, så en stale «Ja» må ikke tale: papiret skrev ellers «Der er ikke truffet
    // afgørelse om varige mén. Afgørelsen er påklaget.» – en sætning, der modsiger sig selv om en
    // afgørelse, der ikke findes. Reglen: et skjult felt er ikke udfyldt.
    statusLinjer.push(`Der er den ${dato} ikke truffet afgørelse om varige mén.`);
  } else if (varigeMenAfgorelse === 'Ja') {
    // Uden dato er afgørelsen stadig truffet og skal oplyses – med sin klage, som netop forklarer, hvorfor
    // svie/smerte løber videre. Samme form som de datoløse EET-linjer nedenfor.
    const tekst = menDato
      ? `Der er den ${formatDateLong(menDato)} truffet afgørelse om varige mén.`
      : 'Der er truffet afgørelse om varige mén.';
    statusLinjer.push(verserendeKlageMen === 'Ja' ? `${tekst} Afgørelsen er påklaget.` : tekst);
  }

  // Ophørsgrunden følger motorens afkortede perioder.
  const senesteSvieSmerteDag = engine.constrainedPeriods.reduce<ISODateString | undefined>(
    (seneste, p) => (!seneste || p.til > seneste ? p.til : seneste),
    undefined
  );
  if (resolveSvieSmerteOphoer(values, senesteSvieSmerteDag).menafgoerelse) {
    statusLinjer.push('Afgørelsen bringer retten til svie- og smertegodtgørelse til ophør.');
  }

  const periodeLinjer = engine.constrainedPeriods.flatMap((p) => {
    const fraDisplay = isoToDanish(p.fra);
    const tilDisplay = isoToDanish(p.til);
    if (!fraDisplay || !tilDisplay) return [];
    const suffix = p.isDelvist ? ' (delvist syg)' : '';
    if (fraDisplay === tilDisplay) return [`${fraDisplay}${suffix}`];
    return [`${fraDisplay} - ${tilDisplay}${suffix}`];
  });

  // Delvis-dagssatsen = per-dag-satsen (i øre) × delvisFaktor, afrundet til hel øre.
  // Beregnes her i præsentationslaget (ikke i PDF-/UI-rendereren), så den viste
  // delvis-dagssats er konsistent på tværs af kanaler og med totalberegningen.
  const roundDelvisSatsOre = (perDagOre: number): MoneyOre =>
    moneyOre(roundByMethod(perDagOre * engine.delvisFaktor, 0, 'halfAwayFromZero'));

  const satserPerDag: Calculable<MoneyOre> = engine.satserPerDagOre === null
    ? notCalculableMoney('Satser kan ikke beregnes')
    : asCalculable(engine.satserPerDagOre);
  const delvisSatsPerDag: Calculable<MoneyOre> = engine.satserPerDagOre === null
    ? notCalculableMoney('Satser kan ikke beregnes')
    : asCalculable(roundDelvisSatsOre(engine.satserPerDagOre));
  const satserMax: Calculable<MoneyOre> = engine.satserMaxOre === null
    ? notCalculableMoney('Satser kan ikke beregnes')
    : asCalculable(engine.satserMaxOre);
  const satserPerDagFoerForlig: Calculable<MoneyOre> = engine.satserPerDagFoerForligOre === null
    ? notCalculableMoney('Satser kan ikke beregnes')
    : asCalculable(engine.satserPerDagFoerForligOre);
  const delvisSatsPerDagFoerForlig: Calculable<MoneyOre> = engine.satserPerDagFoerForligOre === null
    ? notCalculableMoney('Satser kan ikke beregnes')
    : asCalculable(roundDelvisSatsOre(engine.satserPerDagFoerForligOre));
  const satserMaxFoerForlig: Calculable<MoneyOre> = engine.satserMaxFoerForligOre === null
    ? notCalculableMoney('Satser kan ikke beregnes')
    : asCalculable(engine.satserMaxFoerForligOre);
  // Et indtastet 0 er IKKE et svar for "opgjort i tidligere opgørelser": samme prøve som advarslen
  // i eoRowSvieSmerteRows (`> 0`), fordi brugeren ved tvivl taster 0. Uden spejlingen ville papiret
  // trykke "med 0 kr." om et beløb, skærmen samtidig siger mangler. Beløbsmæssigt er det
  // uden virkning: 0 fradrages ikke i maksimum.
  const tidligere: Calculable<MoneyOre> = engine.tidligereOre === null || engine.tidligereOre <= zeroMoneyOre()
    ? notCalculableMoney('Ikke angivet')
    : asCalculable(engine.tidligereOre);
  // Et modtaget beløb på 0 er intet fradrag. Uden prøven trykte papiret «á 230 kr. - 0 kr. =» og «Der er
  // tidligere modtaget 0 kr. for denne periode.», mod den fælles regel om, at et nul ikke vises som fradrag,
  // som TAF-linjen nedenfor følger. Beløbsmæssigt uden virkning: 0 fradrager intet.
  const aktuel: Calculable<MoneyOre> = engine.aktuelOre === null || engine.aktuelOre <= zeroMoneyOre()
    ? notCalculableMoney('Ikke angivet')
    : asCalculable(engine.aktuelOre);

  const periodeHeading =
    engine.constrainedPeriods.length > 1
      ? 'Sygeperioder med svie- og smertegodtgørelse'
      : 'Sygeperiode med svie- og smertegodtgørelse';

  return {
    beregnes,
    ingenBeloebAarsag,
    skjul,
    statusLinjer,
    opgjortFremTilPeriodeTil,
    periodeHeading,
    periodeLinjer,
    harPerioder: engine.harPerioder,
    satserAar: engine.satserAar,
    satserPerDag,
    delvisSatsPerDag,
    satserMax,
    forligLabel: engine.forligLabel,
    forligSatserSuffix: engine.forligSatserSuffix,
    forligFactor: engine.forligFactor,
    satserPerDagFoerForlig,
    delvisSatsPerDagFoerForlig,
    satserMaxFoerForlig,
    tidligere,
    aktuel,
    sygedage: engine.sygedage,
    delviseSygedage: engine.delviseSygedage,
    delvisFaktor: engine.delvisFaktor,
    maxApplied: engine.maxApplied,
    // totalOre bæres bevidst IKKE her: canonical (`buildEoComputedTotals`) udleder svie/smerte-totalen
    // fra engine-outputtet, og PDF-modellen injicerer den derfra (B8-grænsen, eo-snapshot-contract.md §1).
  };
};

const buildTafPerioderLinjer = (
  values: ErstatningsopgoerelseValues,
  tafRanges: readonly TafRangeMedTilstand[]
): string[] => {
  const rows = values.tafPerioder ?? [];
  const nonEmpty = rows.filter((row) => !isTafRowEmpty(row));
  if (nonEmpty.length === 0) return [];

  // En periode uden én arbejdsdag indgår ikke i regnestykket i arbejdsdage; papiret siger det frem for at
  // liste den som krævet uden at regne på den.
  const visIngenArbejdsdage = computeTafBeregningsenhed(values) === TAF_BEREGNES_SOM.ARBEJDSDAGE;
  // Er hele opgørelsen «Uarbejdsdygtig», nævnes tilstanden ikke.
  const visTilstand = tafRanges.some((range) => range.tilstand === 'delvist-uarbejdsdygtig');
  const lines: string[] = [];
  for (const range of tafRanges) {
    const fraText = formatDateShort(range.fra);
    const tilText = formatDateShort(range.til);
    if (fraText && tilText) {
      const ingenArbejdsdage = visIngenArbejdsdage && harTafPeriodeIngenArbejdsdage(range);
      const tilstand = visTilstand ? formatTilstandSuffiks(range.tilstand) : '';
      lines.push(`${fraText} - ${tilText}${tilstand}${ingenArbejdsdage ? ' (0 arbejdsdage)' : ''}`);
    }
  }
  return lines;
};

const resolveTilstandVirkning = (tafNetto: TafNettoBeregningResult): TilstandVirkning => {
  if (tafNetto.tafBeregningsenhed === TAF_BEREGNES_SOM.ARBEJDSDAGE) return 'ferie';
  const indkomst = tafNetto.indkomstSkadestidspunkt;
  return indkomst?.vedDelvisUarbejdsdygtighed || indkomst?.kunMedFerietillaeg ? 'ferietillaeg' : 'ingen';
};

export const buildTabtArbejdsfortjenesteModel = (
  values: ErstatningsopgoerelseValues,
  options: Readonly<{
    tafNetto: TafNettoBeregningResult;
    tafRanges: readonly TafRangeMedTilstand[];
    skadedatoISO?: ISODateString;
    skadestype?: StamdataValues['skadestype'];
  }>
): TabtArbejdsfortjenesteSectionPresentation => {
  const beregnes = values.kravPaaTabtArbejdsfortjeneste === 'Ja';
  const skjul = values.kravPaaTabtArbejdsfortjeneste === 'Skjul';
  if (!beregnes) {
    return {
      beregnes,
      skjul,
      statusLinjer: [],
      eetLinjer: [],
      forbeholdLinjer: [],
      differencekravLinje: null,
      ferieFravaerLinje: null,
      fritvalgsbidragslinje: null,
      tafPerioderLinjer: [],
      tilstandLinjer: [],
      harTafPerioder: false,
      tafBeregningsenhed: options.tafNetto.tafBeregningsenhed,
      skalKomprimereIndkomstBeregning: false,
      indkomstSkadestidspunkt: null,
      loenudvikling: null,
      offentligeYdelserUdvikling: null,
      tafIndtaegter: null,
      tidligereModtagetTaf: asCalculable(zeroMoneyOre()),
      sygeferiegodtgoerelse: { totalOre: zeroMoneyOre(), perAnsaettelsesforhold: [], perYear: [], firstExcludedDate: null },
    };
  }

  const statusLinjer: string[] = [];
  const periodeTilISO = values.vedroererPeriodeTil;
  const tafRanges = options.tafRanges;
  const tafRangesAsDates = tafRanges.map((range) => ({
    fra: isoDateToDate(range.fra),
    til: isoDateToDate(range.til),
  }));
  const tafOpgjortFremTilPeriodeTil = Boolean(periodeTilISO && perioderCoverDate(tafRangesAsDates, periodeTilISO));
  if (values.tafArbejdsstatus && periodeTilISO) {
    const dagenEfter = formatDateLong(getDayAfterIso(periodeTilISO));
    statusLinjer.push(
      buildTafArbejdsstatusLinje(dagenEfter, values.tafArbejdsstatus, {
        opgjortFremTilPeriodeTil: tafOpgjortFremTilPeriodeTil,
      })
    );
  }

  const eetLinjer: string[] = [];

  // Klagefeltet læses gennem sin egen synlighed: er det skjult, er det ikke udfyldt, og en stale
  // «Ja» må ikke kunne slukke en TAF-afgrænsning. Her er `midlertidigtEETAfgorelse
  // === 'Ja'` i forvejen et af de to vilkår, der gør feltet synligt, så guarden ændrer intet i
  // praksis – den gør afhængigheden eksplicit, så prædikatet ikke kan drive fra feltets synlighed.
  const klageEetAngivet = erEETKlageRelevant(values) && values.verserendeKlageEet === 'Ja';

  // Afgør om midlertidig EET er aktiv som TAF-afgrænsning (skadedato < 2011-06-16).
  const midlertidigEetErTafRelevant =
    !klageEetAngivet &&
    values.midlertidigtEETAfgorelse === 'Ja' &&
    !!options.skadedatoISO &&
    options.skadedatoISO < TAF_MIDLERTIDIG_EET_SKAERINGSDATO;

  const harTafDagenFoer = (dato: ISODateString | undefined): boolean => {
    if (!dato) return false;
    const dagenFoer = getDayBeforeIso(dato);
    return Boolean(dagenFoer && perioderCoverDate(tafRangesAsDates, dagenFoer));
  };

  // Byg de potentielle afgrænsningskilder med beregnede referencedatoer og linjetekster.
  let endeligtEetLinje: string | null = null;
  let endeligtEetReferenceDato: ISODateString | undefined;
  if (values.endeligtEETAfgorelse === 'Ja') {
    if (values.endeligEETVirkningsdato) {
      const dato = formatDateLong(values.endeligEETVirkningsdato);
      const tekst = `Der er truffet endelig erhvervsevnetabsafgørelse med virkning fra ${dato}.`;
      endeligtEetLinje = values.verserendeKlageEet === 'Ja' ? `${tekst} Afgørelsen er påklaget.` : tekst;
      endeligtEetReferenceDato = values.endeligEETVirkningsdato;
    } else if (values.endeligEETAfgoerelseDato) {
      const dato = formatDateLong(values.endeligEETAfgoerelseDato);
      const tekst = `Der er den ${dato} truffet endelig erhvervsevnetabsafgørelse.`;
      endeligtEetLinje = values.verserendeKlageEet === 'Ja' ? `${tekst} Afgørelsen er påklaget.` : tekst;
      endeligtEetReferenceDato = values.endeligEETAfgoerelseDato;
    } else {
      // Uden dato kan afgørelsen ikke afgrænse TAF (ingen referencedato), men den ER truffet
      // og skal derfor stadig oplyses – ellers påstår dokumentet det modsatte.
      const tekst = 'Der er truffet endelig afgørelse om erhvervsevnetab med 15 % eller derover.';
      endeligtEetLinje = values.verserendeKlageEet === 'Ja' ? `${tekst} Afgørelsen er påklaget.` : tekst;
    }
  }

  let midlertidigEetLinje: string | null = null;
  let midlertidigEetReferenceDato: ISODateString | undefined;
  if (values.midlertidigtEETAfgorelse === 'Ja') {
    if (values.midlertidigEETVirkningsdato) {
      const dato = formatDateLong(values.midlertidigEETVirkningsdato);
      const tekst = `Der er truffet midlertidig erhvervsevnetabsafgørelse med virkning fra ${dato}.`;
      midlertidigEetLinje = values.verserendeKlageEet === 'Ja' ? `${tekst} Afgørelsen er påklaget.` : tekst;
      midlertidigEetReferenceDato = values.midlertidigEETVirkningsdato;
    } else if (values.midlertidigEETAfgoerelseDato) {
      const dato = formatDateLong(values.midlertidigEETAfgoerelseDato);
      const tekst = `Der er den ${dato} truffet midlertidig erhvervsevnetabsafgørelse.`;
      midlertidigEetLinje = values.verserendeKlageEet === 'Ja' ? `${tekst} Afgørelsen er påklaget.` : tekst;
      midlertidigEetReferenceDato = values.midlertidigEETAfgoerelseDato;
    } else {
      // Se kommentaren i den endelige blok ovenfor: datoløs afgørelse oplyses uden referencedato.
      const tekst = 'Der er truffet midlertidig afgørelse om erhvervsevnetab med 15 % eller derover.';
      midlertidigEetLinje = values.verserendeKlageEet === 'Ja' ? `${tekst} Afgørelsen er påklaget.` : tekst;
    }
  }

  const differencekravLinjeBase = values.differencekravDato
    // «pr.»: datoen er den, kravet er opgjort PR. (feltet «Evt. differencekrav opgjort per»), ikke den
    // dag, det blev udregnet, som programmet ikke kender.
    ? `Der er opgjort differencekrav i sagen pr. ${formatDateLong(values.differencekravDato)}.`
    : null;
  const differencekravReferenceDato = values.differencekravDato;

  const tafMonetary = options.tafNetto;
  const tafPerioderLinjer = buildTafPerioderLinjer(values, tafRanges);
  const ferieFravaerLinje = tafMonetary.tafBeregningsenhed === TAF_BEREGNES_SOM.ARBEJDSDAGE
    ? buildTafFerieFravaerLinje(values, tafRanges)
    : null;
  const harTafPerioder = tafMonetary.harTafPerioder;

  const endeligtEetBringTilOphoer =
    !klageEetAngivet && harTafDagenFoer(endeligtEetReferenceDato);
  const midlertidigEetBringTilOphoer =
    midlertidigEetErTafRelevant && harTafDagenFoer(midlertidigEetReferenceDato);
  const differencekravBringTilOphoer = harTafDagenFoer(differencekravReferenceDato);

  // Valget mellem kandidaterne deles med markøren i dagsgrundlaget.
  const ophoersgrundKandidater: Array<Readonly<{ kilde: TafCutoffKilde; referenceDato: ISODateString }>> = [];
  if (differencekravBringTilOphoer && differencekravReferenceDato) {
    ophoersgrundKandidater.push({ kilde: 'differencekrav', referenceDato: differencekravReferenceDato });
  }
  if (endeligtEetBringTilOphoer && endeligtEetReferenceDato) {
    ophoersgrundKandidater.push({ kilde: 'endeligEet', referenceDato: endeligtEetReferenceDato });
  }
  if (midlertidigEetBringTilOphoer && midlertidigEetReferenceDato) {
    ophoersgrundKandidater.push({ kilde: 'midlertidigEet', referenceDato: midlertidigEetReferenceDato });
  }

  const valgtOphoersgrund = vaelgTafOphoersgrund(ophoersgrundKandidater)?.kilde;

  let differencekravLinje: string | null = null;

  const appendEetLinje = (
    kilde: Extract<TafCutoffKilde, 'endeligEet' | 'midlertidigEet'>,
    linje: string | null
  ): void => {
    if (!linje) return;
    eetLinjer.push(linje);
    if (kilde === 'endeligEet' && valgtOphoersgrund === 'endeligEet' && endeligtEetBringTilOphoer) {
      eetLinjer.push('Afgørelsen bringer retten til tabt arbejdsfortjeneste til ophør.');
    }
    if (kilde === 'midlertidigEet' && valgtOphoersgrund === 'midlertidigEet' && midlertidigEetBringTilOphoer) {
      eetLinjer.push(`Da ${resolveStamdataDatoReference(options.skadestype).skadenErSket} før 16. juni 2011, bringer afgørelsen retten til tabt arbejdsfortjeneste til ophør.`);
    }
  };

  if (valgtOphoersgrund === 'differencekrav' && differencekravLinjeBase) {
    differencekravLinje = `${differencekravLinjeBase} Differencekravet bringer retten til tabt arbejdsfortjeneste til ophør.`;
  } else if (valgtOphoersgrund === 'endeligEet') {
    appendEetLinje('endeligEet', endeligtEetLinje);
  } else if (valgtOphoersgrund === 'midlertidigEet') {
    appendEetLinje('midlertidigEet', midlertidigEetLinje);
  }

  const harMidlertidigEetAfgorelse = midlertidigEetLinje !== null;
  const harEndeligtEetAfgorelse = endeligtEetLinje !== null;
  const skalViseInformativEetLinje =
    (harMidlertidigEetAfgorelse || harEndeligtEetAfgorelse)
    && valgtOphoersgrund !== 'endeligEet'
    && valgtOphoersgrund !== 'midlertidigEet';

  if (skalViseInformativEetLinje) {
    eetLinjer.push(endeligtEetLinje ?? midlertidigEetLinje ?? '');
  } else if (!harEndeligtEetAfgorelse && !harMidlertidigEetAfgorelse && values.opgørelseLavetDen) {
    const dato = formatDateLong(values.opgørelseLavetDen);
    // Klagefeltet er skjult, når INGEN EET-afgørelse er truffet (`erEETKlageRelevant`) – og det er
    // netop denne gren. En stale «Ja» gav ellers «Der er ikke truffet afgørelse … Afgørelsen er
    // påklaget.» Samme selvmodsigelse som ménlinjen ovenfor.
    eetLinjer.push(`Der er den ${dato} ikke truffet afgørelse om erhvervsevnetab med 15 % eller derover.`);
  }

  // Klageforbeholdet kræver en dateret afgørelse.
  const harDateretEetAfgoerelse =
    (values.midlertidigtEETAfgorelse === 'Ja' &&
      (values.midlertidigEETVirkningsdato !== undefined || values.midlertidigEETAfgoerelseDato !== undefined)) ||
    (values.endeligtEETAfgorelse === 'Ja' &&
      (values.endeligEETVirkningsdato !== undefined || values.endeligEETAfgoerelseDato !== undefined));
  const ydelsesforbeholdLinje = resolveTafYdelsesforbeholdLinje(
    tafMonetary.tafIndtaegter?.forbeholdYdelsestyper ?? []
  );
  const forbeholdLinjer = [
    klageEetAngivet && harDateretEetAfgoerelse ? EET_KLAGE_FORBEHOLD_LINJE : null,
    ydelsesforbeholdLinje,
  ].filter((linje): linje is string => linje !== null);

  const skalKomprimereIndkomstBeregning = resolveSkalKomprimereIndkomstBeregning(values);

  return {
    beregnes,
    skjul,
    statusLinjer,
    eetLinjer,
    forbeholdLinjer,
    differencekravLinje,
    ferieFravaerLinje,
    fritvalgsbidragslinje: resolveFritvalgsbidragslinje(tafMonetary.loenudvikling?.beregnedeSegmenter ?? []),
    tafPerioderLinjer,
    tilstandLinjer: buildTilstandLinjer(tafRanges, resolveTilstandVirkning(tafMonetary)),
    harTafPerioder,
    tafBeregningsenhed: tafMonetary.tafBeregningsenhed,
    skalKomprimereIndkomstBeregning,
    indkomstSkadestidspunkt: tafMonetary.indkomstSkadestidspunkt,
    loenudvikling: tafMonetary.loenudvikling,
    offentligeYdelserUdvikling: tafMonetary.offentligeYdelserUdvikling,
    tafIndtaegter: tafMonetary.tafIndtaegter,
    tidligereModtagetTaf: tafMonetary.tidligereModtagetTaf,
    sygeferiegodtgoerelse: tafMonetary.sygeferiegodtgoerelse,
    // TAF-totalerne (FoerForlig + post-forlig) ejes udelukkende af canonical (buildEoComputedTotals)
    // og injiceres i PDF-modellen af buildErstatningsopgoerelsePdfModelFromComputed. Section-byggeren
    // bærer dem derfor IKKE – returtypen er TabtArbejdsfortjenesteSectionPresentation (Omit), så et
    // section-afledt total ikke kan lække til output (B8, jf. eo-snapshot-contract.md §1).
  };
};

export const buildOevrigeKravModel = (
  values: Pick<ErstatningsopgoerelseValues, 'kravPaaOevrigeErstatningskrav' | 'oevrigeKravPerioder'>
): OevrigeKravCanonicalInput => {
  const beregnes = values.kravPaaOevrigeErstatningskrav === 'Ja';
  const skjul = values.kravPaaOevrigeErstatningskrav === 'Skjul';
  if (!beregnes) {
    return { beregnes, skjul, entries: [], totalFoerForligOre: zeroMoneyOre() };
  }

  const parsed = parseOevrigeKravBeloeb(values.oevrigeKravPerioder ?? []);
  if (!parsed) {
    return { beregnes, skjul, entries: [], totalFoerForligOre: zeroMoneyOre() };
  }

  const entries: Array<{ dateText: string; udgiftTil: string; amountOre: MoneyOre }> = [];
  for (const row of parsed.rows) {
    const dateText = row.original.dato ? formatDateShort(row.original.dato) : '';
    const udgiftTil = (row.original.udgiftTil ?? '').trim();
    // Datoen er valgfri: en udateret post trykkes uden datopræfiks. Ellers ville den mangle i listen, men
    // indgå i «I alt», så papiret viste en total, der var større end sine linjer.
    // En post uden «Udgift til» blokerer download (`assessOevrigeKravRow`) og når derfor aldrig papiret.
    if (udgiftTil === '') continue;
    entries.push({ dateText, udgiftTil, amountOre: row.amountOre });
  }

  // Kun pre-forlig-totalen bæres som canonical-input; post-forlig-totalen re-deriveres af canonical.
  return { beregnes, skjul, entries, totalFoerForligOre: parsed.totalOre };
};
