import type {
  Arbejdsstatus,
  ErstatningsopgoerelseValues,
  LoenindkomstAnsaettelsesforhold,
  Loenperiode,
  TafPeriodeRow,
  TafTilstand,
  Tilstand,
} from '../../../schemas/formSchemas';
import { dateToISO, isoToDanish, type ISODateString } from '../../../types/branded';
import { canonicalYdelsestypeKey, type YdelsestypeKey } from '../../../data/ydelsestyper';
import { toAnyFieldRef, type AnyFieldRef } from '../../../inputCore/fieldDescriptor';
import { eoTafPeriodeTilstandField } from '../../../inputCore/catalog/erstatningsopgoerelseDescriptors';
import { isValidClosedDateRange, rangesOverlap } from '../../../utils/closedDateRange';
import { addDays, addMonths } from '../../../utils/dateUtils';
import { amountValueToNumber } from '../../../utils/expressionAmount';
import { joinMedOg } from '../../../utils/formatUtils';
import { getDayAfterIso, maxISO, minISO, type IsoRange } from '../../../utils/isoDateHelpers';
import { diffUtcDays } from '../../../utils/utcDayMath';
import { parseAarsloenRowInterval } from '../../aarsloen/aarsloenRowInterval';
import { isoDateToDate } from '../../dates/isoDate';
import { resolveStamdataDatoReference } from '../../policies/stamdataCalculations';
import { intersectIsoDateRanges, mergeIsoDateRanges } from '../engines/isoRangeAlgebra';
import { countFeriedageInRanges } from '../engines/tafDaySets';
import { mergeTafRanges, type TafRange } from '../engines/tafRanges';
import { erSvieSmertePeriodeInputRelevant, erTabtArbejdsfortjenesteSektionAktiv } from '../helpers/eoInputRelevance';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM } from '../helpers/tafBeregningsenhed';
import { getOffentligeYdelserErrorRowIdSet, getStandardLoenErrorRowIdSet } from './indkomstRowValidation';
import { clampTafRow, getValidTafRange, resolveTafConstraintBounds, type TafConstraintSource } from './tafPeriodConstraints';
import { buildPeriodeRaekkeNavn } from './tafRowRules';

// Oplysninger, der kan tyde på, at «Tilstand» i en TAF-periode er forkert – eller at ferien mangler
// (`eo-snapshot-contract.md` §2.5). Alle er gule og blokerer ikke: programmet kan ikke vide, hvad der er rigtigt, og
// beregningen følger altid brugerens valg.
//
// Kun de dage, beregningen bruger, tæller: perioden er beskåret til opgørelsens grænser og afskæringer. Hver række får
// højst én linje pr. emne, og linjen nævner alle emnets fund.

export type TafTilstandAdvarselEmne = 'offentligeYdelser' | 'loenindkomst' | 'ferie' | 'svieSmerte' | 'arbejdssituation';

export type TafTilstandAdvarsel = Readonly<{
  rowId: string;
  emne: TafTilstandAdvarselEmne;
  /** Linjen i «Fejl og advarsler», med periodens datoer foran. */
  summaryMessage: string;
  focusField: AnyFieldRef;
  /** Den gule ring på «Tilstand». */
  cellWarnings: readonly Readonly<{ cells: readonly AnyFieldRef[]; cellMessage: string }>[];
}>;

/**
 * Ydelser, der tyder på, at skadelidte er kommet delvist i arbejde. Listen er udtømmende og bevidst kort: de øvrige
 * ydelser er forventelige ved fuld uarbejdsdygtighed eller siger intet om, at arbejdet er genoptaget. Feriepenge
 * behandles som ferie.
 */
const YDELSER_MED_ADVARSEL = {
  flextilskud: 'flekstilskud',
  ledighedsydelse: 'ledighedsydelse',
  dagpenge: 'dagpenge',
  kontanthjaelp: 'kontanthjælp',
} as const satisfies Partial<Record<YdelsestypeKey, string>>;

/** Den tilstand, «Arbejdssituation» svarer til. De udeladte valg siger intet om tilstanden og kontrolleres ikke. */
const TILSTAND_EFTER_ARBEJDSSITUATION: Readonly<Partial<Record<Arbejdsstatus, TafTilstand>>> = {
  Uarbejdsdygtig: 'uarbejdsdygtig',
  Førtidspension: 'uarbejdsdygtig',
  'Delvist raskmeldt': 'delvist-uarbejdsdygtig',
  Fleksjob: 'delvist-uarbejdsdygtig',
};

const TILSTAND_EFTER_SVIE_SMERTE: Readonly<Record<Tilstand, TafTilstand>> = {
  sygemeldt: 'uarbejdsdygtig',
  'delvist-sygemeldt': 'delvist-uarbejdsdygtig',
};

const TILSTAND_TEKST: Readonly<Record<TafTilstand, string>> = {
  uarbejdsdygtig: 'uarbejdsdygtig',
  'delvist-uarbejdsdygtig': 'delvist uarbejdsdygtig',
};

const SVIE_SMERTE_TILSTAND_TEKST: Readonly<Record<Tilstand, string>> = {
  sygemeldt: 'sygemeldt',
  'delvist-sygemeldt': 'delvist sygemeldt',
};

const INGEN_FERIE_MESSAGE = 'Der er ikke registreret ferie i perioden. Skadelidte har ikke krav på erstatning under ferie, '
  + 'når uarbejdsdygtigheden er delvis.';

/** En kortere delvis periode kan let være uden ferie; der advares først herfra. */
const INGEN_FERIE_MIN_MAANEDER = 3;

const danish = (iso: ISODateString): string => isoToDanish(iso) ?? iso;
const fraTil = ({ fra, til }: IsoRange): string => `fra ${danish(fra)} til ${danish(til)}`;
const fraTilListe = (ranges: readonly IsoRange[]): string => joinMedOg(ranges.map(fraTil));
const requireIso = (date: Date): ISODateString => {
  const iso = dateToISO(date);
  if (iso === undefined) throw new Error('tafTilstandAdvarsler: datoen kunne ikke formateres');
  return iso;
};
const forskydMaaneder = (iso: ISODateString, maaneder: number): ISODateString =>
  requireIso(addMonths(isoDateToDate(iso), maaneder));
const forskydDage = (iso: ISODateString, dage: number): ISODateString => requireIso(addDays(isoDateToDate(iso), dage));

/** Én TAF-række med tilstand, beskåret til de dage, der beregnes. `sammenhaengende` er perioden på tværs af rækker. */
type Raekke = Readonly<{ row: TafPeriodeRow; range: TafRange & Readonly<{ tilstand: TafTilstand }>; sammenhaengende: IsoRange }>;

const buildRaekker = (
  values: Pick<ErstatningsopgoerelseValues, 'tafPerioder'> & TafConstraintSource,
  skadedatoISO: ISODateString | undefined,
): readonly Raekke[] => {
  const bounds = resolveTafConstraintBounds(values, { skadedatoISO });
  const raekker = values.tafPerioder.flatMap((row) => {
    const beregnet = clampTafRow(row, bounds);
    return beregnet === null || row.tilstand === undefined ? [] : [{ row, range: { ...beregnet, tilstand: row.tilstand } }];
  });
  const perioder = mergeTafRanges(raekker.map(({ range }) => range));
  return raekker.flatMap(({ row, range }) => {
    // En række, der helt overlappes af en periode med den anden tilstand, er en rød fejl og ligger i ingen periode.
    const sammenhaengende = perioder.find((periode) => periode.tilstand === range.tilstand && rangesOverlap(periode, range));
    return sammenhaengende === undefined ? [] : [{ row, range, sammenhaengende }];
  });
};

// ── Offentlige ydelser ─────────────────────────────────────────────────────────────────────────

/** Ydelsesperioderne pr. type: gyldige rækker, hvor der samlet er udbetalt noget. */
const buildYdelsesperioder = (values: Pick<ErstatningsopgoerelseValues, 'offentligeYdelserRows'>): ReadonlyMap<string, readonly IsoRange[]> => {
  const fejlraekker = getOffentligeYdelserErrorRowIdSet(values.offentligeYdelserRows);
  const perioder = new Map<string, IsoRange[]>();
  for (const row of values.offentligeYdelserRows) {
    const range = { fra: row.fraDato, til: row.tilDato };
    if (fejlraekker.has(row.id) || !isValidClosedDateRange(range)) continue;
    if ((amountValueToNumber(row.ydelse) ?? 0) + (amountValueToNumber(row.tillaeg) ?? 0) <= 0) continue;
    const type = canonicalYdelsestypeKey(row.ydelsestype);
    perioder.set(type, [...(perioder.get(type) ?? []), { fra: range.fra, til: range.til }]);
  }
  return perioder;
};

const vurderOffentligeYdelser = ({ range }: Raekke, ydelser: ReadonlyMap<string, readonly IsoRange[]>): string | undefined => {
  if (range.tilstand !== 'uarbejdsdygtig') return undefined;
  const fund = Object.entries(YDELSER_MED_ADVARSEL).flatMap(([type, navn]) => {
    const iPerioden = mergeIsoDateRanges(intersectIsoDateRanges(ydelser.get(type) ?? [], [range]));
    return iPerioden.length === 0 ? [] : [`${navn} ${fraTilListe(iPerioden)}`];
  });
  return fund.length === 0
    ? undefined
    : `Der er registreret ${joinMedOg(fund)}, men skadelidte er angivet som uarbejdsdygtig. Kontrollér tilstanden.`;
};

// ── Lønindkomst ────────────────────────────────────────────────────────────────────────────────

const LOENBELOEB_KOLONNER = ['col2', 'col3', 'col4', 'col5'] as const;

type Loenperioder = Readonly<{ ansaettelsesforhold: LoenindkomstAnsaettelsesforhold; perioder: readonly IsoRange[]; harFejl: boolean }>;

/** Rækker med positiv løn. Negative reguleringer og 0 kr. er ikke løn for et arbejde. */
const buildLoenperioder = (ansaettelsesforhold: LoenindkomstAnsaettelsesforhold): Loenperioder => {
  const rows = ansaettelsesforhold.indtaegtsoplysningerTableData ?? [];
  const fejlraekker = getStandardLoenErrorRowIdSet(rows, ansaettelsesforhold.loenperiode, ansaettelsesforhold.tillaegAngivesSom);
  const perioder = rows.flatMap((row) => {
    if (fejlraekker.has(row.id)) return [];
    const interval = parseAarsloenRowInterval(row, ansaettelsesforhold.loenperiode);
    const beloeb = LOENBELOEB_KOLONNER.reduce((sum, kolonne) => sum + (amountValueToNumber(row[kolonne]) ?? 0), 0);
    return interval === null || beloeb <= 0 ? [] : [{ fra: requireIso(interval.start), til: requireIso(interval.end) }];
  });
  return { ansaettelsesforhold, perioder, harFejl: fejlraekker.size > 0 };
};

/** Sidste dag i den lønperiode, der begynder `fra`. */
const slutPaaFoersteLoenperiode = (fra: ISODateString, loenperiode: Loenperiode): ISODateString => {
  if (loenperiode === 'maaned') return forskydDage(forskydMaaneder(fra, 1), -1);
  return loenperiode === 'uge' ? forskydDage(fra, 6) : fra;
};

/**
 * Den del af en lønrække, der med sikkerhed ligger i perioden. En måneds- eller ugeløn siger ikke, hvilke dage der er
 * arbejdet: Er skadelidte delvist raskmeldt den 16., kan hele månedens løn være tjent bagefter. En sådan delt måned
 * eller uge tæller derfor ikke. Rækker med datoer er præcise og tæller for deres egne dage.
 */
const loenISikkerDel = (loen: IsoRange, periode: IsoRange, loenperiode: Loenperiode): IsoRange | undefined => {
  // En ugerække kan dække flere uger; begynd ved den første hele uge i perioden. En månedsrække er altid én måned og
  // falder bort nedenfor, når den er begyndt før perioden: der er ikke en hel måned tilbage af den.
  const dageFoer = loen.fra < periode.fra ? diffUtcDays(isoDateToDate(loen.fra), isoDateToDate(periode.fra)) : 0;
  const fra = forskydDage(loen.fra, loenperiode === 'uge' ? dageFoer + ((7 - (dageFoer % 7)) % 7) : dageFoer);
  const til = minISO(loen.til, periode.til);
  return fra <= til && slutPaaFoersteLoenperiode(fra, loenperiode) <= til ? { fra, til } : undefined;
};

/**
 * Hvor lønnen begynder igen: dagen, og kun når arbejdsgiveren ikke har betalt løn i mindst en hel måned forinden.
 *
 * Hullet måles tidligst fra den sammenhængende periodes første dag. Uden den grænse ville sygeløn, der begynder med
 * TAF-perioden, blive kaldt genoptaget, blot fordi lønnen mellem beregningsperioden og skaden ikke er indtastet.
 */
const findGenoptagetLoen = (loen: Loenperioder, periode: IsoRange): readonly ISODateString[] => {
  // En lønrække med fejl kan netop være den, der lukker hullet; fejlen står allerede med sin egen linje.
  if (loen.harFejl) return [];
  const blokke = mergeIsoDateRanges(loen.perioder);
  return blokke.flatMap((blok, index) => {
    const forrige = blokke[index - 1];
    const hulFra = forrige === undefined ? periode.fra : maxISO(getDayAfterIso(forrige.til), periode.fra);
    const begynderIPerioden = blok.fra >= periode.fra
      && slutPaaFoersteLoenperiode(blok.fra, loen.ansaettelsesforhold.loenperiode) <= periode.til;
    return begynderIPerioden && forskydMaaneder(hulFra, 1) <= blok.fra ? [blok.fra] : [];
  });
};

const navnIParentes = (navn: string | undefined): string => {
  const trimmet = navn?.trim() ?? '';
  return trimmet === '' ? '' : ` (${trimmet})`;
};

const vurderLoenindkomst = (
  { range, sammenhaengende }: Raekke,
  loenindkomst: readonly Loenperioder[],
  erErhvervssygdom: boolean,
): string | undefined => {
  if (range.tilstand !== 'uarbejdsdygtig') return undefined;
  const tidspunkt = resolveStamdataDatoReference(erErhvervssygdom ? 'Erhvervssygdom' : 'Arbejdsulykke').tidspunktBestemt;
  const fund = loenindkomst.flatMap((loen) => {
    const { loenperiode, ansatPaaSkadestidspunktet, navnPaaArbejdssted } = loen.ansaettelsesforhold;
    const navn = navnIParentes(navnPaaArbejdssted);
    if (ansatPaaSkadestidspunktet) {
      return findGenoptagetLoen(loen, sammenhaengende)
        .filter((dato) => dato >= range.fra && dato <= range.til)
        .map((dato) => `løn, der begynder igen den ${danish(dato)} efter mindst en måned uden løn${navn}`);
    }
    const iPerioden = mergeIsoDateRanges(intersectIsoDateRanges(
      loen.perioder.flatMap((periode) => loenISikkerDel(periode, sammenhaengende, loenperiode) ?? []),
      [range],
    ));
    return iPerioden.length === 0
      ? []
      : [`løn ${fraTilListe(iPerioden)} fra et job, skadelidte ikke havde på ${tidspunkt}${navn}`];
  });
  return fund.length === 0
    ? undefined
    : `Der er registreret ${joinMedOg(fund)}, men skadelidte er angivet som uarbejdsdygtig. Kontrollér tilstanden.`;
};

// ── Ferie ──────────────────────────────────────────────────────────────────────────────────────

const vurderFerie = (
  raekke: Raekke,
  alle: readonly Raekke[],
  values: Pick<ErstatningsopgoerelseValues, 'ferieperioder'>,
  context: Readonly<{ iArbejdsdage: boolean; feriepengePerioder: readonly IsoRange[] }>,
): string | undefined => {
  const { row, range, sammenhaengende } = raekke;
  // Kun ferie, der tæller mindst én feriedag i perioden; en ferie på en weekend ændrer intet.
  const harFerieI = (periode: IsoRange): boolean =>
    values.ferieperioder.some((ferie) => (countFeriedageInRanges(ferie, [periode]) ?? 0) > 0);
  // Løse feriedage er skjult og uden virkning, når der opgøres i måneder.
  const harLoeseFeriedage = (raekker: readonly TafPeriodeRow[]): boolean =>
    context.iArbejdsdage && raekker.some((taf) => (taf.loseFeriedage ?? 0) > 0);

  if (range.tilstand === 'uarbejdsdygtig') {
    const fund = [
      ...(harFerieI(range) || harLoeseFeriedage([row]) ? ['ferie'] : []),
      ...(context.feriepengePerioder.some((periode) => rangesOverlap(periode, range)) ? ['feriepenge'] : []),
    ];
    return fund.length === 0
      ? undefined
      : `Der er registreret ${joinMedOg(fund)}, mens skadelidte er angivet som uarbejdsdygtig. Kontrollér tilstanden og ferien.`;
  }

  // I måneder indeholder lønnen kun ferietillægget, så glemt ferie gør ikke kravet for højt.
  if (!context.iArbejdsdage) return undefined;
  const iSammePeriode = alle.filter((anden) => anden.sammenhaengende === sammenhaengende);
  // Én sammenhængende periode kan stå i flere rækker; manglen gælder den samlede periode og meldes på den første.
  const foerste = iSammePeriode.reduce((a, b) => (b.range.fra < a.range.fra ? b : a), raekke);
  if (foerste !== raekke) return undefined;
  const erLang = forskydMaaneder(sammenhaengende.fra, INGEN_FERIE_MIN_MAANEDER) <= getDayAfterIso(sammenhaengende.til);
  return erLang && !harFerieI(sammenhaengende) && !harLoeseFeriedage(iSammePeriode.map((anden) => anden.row))
    ? INGEN_FERIE_MESSAGE
    : undefined;
};

// ── Svie/smerte og «Arbejdssituation» ──────────────────────────────────────────────────────────

const vurderSvieSmerte = (
  { range }: Raekke,
  values: Pick<ErstatningsopgoerelseValues, 'kravPaaSvieSmerteGodtgoerelse' | 'tidligereSsMax' | 'svieSmertePerioder'>,
): string | undefined => {
  if (!erSvieSmertePeriodeInputRelevant(values)) return undefined;
  const modstrid = values.svieSmertePerioder.filter((periode) =>
    periode.tilstand !== undefined && TILSTAND_EFTER_SVIE_SMERTE[periode.tilstand] !== range.tilstand);
  const tilstand = modstrid[0]?.tilstand;
  if (tilstand === undefined) return undefined;
  const dage = mergeIsoDateRanges(intersectIsoDateRanges(
    modstrid.flatMap((periode) => getValidTafRange(periode) ?? []),
    [range],
  ));
  return dage.length === 0
    ? undefined
    : `Under svie/smerte er skadelidte angivet som ${SVIE_SMERTE_TILSTAND_TEKST[tilstand]} ${fraTilListe(dage)}, `
      + `men her som ${TILSTAND_TEKST[range.tilstand]}. Kontrollér tilstanden.`;
};

const vurderArbejdssituation = (
  { range }: Raekke,
  values: Pick<ErstatningsopgoerelseValues, 'tafArbejdsstatus' | 'vedroererPeriodeTil'>,
): string | undefined => {
  const arbejdssituation = values.tafArbejdsstatus;
  if (arbejdssituation === undefined || range.til !== values.vedroererPeriodeTil) return undefined;
  const forventet = TILSTAND_EFTER_ARBEJDSSITUATION[arbejdssituation];
  return forventet === undefined || forventet === range.tilstand
    ? undefined
    : `'Arbejdssituation' er angivet som ${arbejdssituation}, men skadelidte er ${TILSTAND_TEKST[range.tilstand]} ved periodens udløb. `
      + 'Kontrollér tilstanden.';
};

export type TafTilstandAdvarslerInput = TafConstraintSource & Pick<
  ErstatningsopgoerelseValues,
  | 'kravPaaTabtArbejdsfortjeneste' | 'tafPerioder' | 'ferieperioder' | 'offentligeYdelserRows' | 'loenindkomstAnsaettelsesforhold'
  | 'beregnesUdFra' | 'tafBeregningsperiodeFra' | 'tafBeregningsperiodeTil'
  | 'kravPaaSvieSmerteGodtgoerelse' | 'tidligereSsMax' | 'svieSmertePerioder' | 'tafArbejdsstatus'
>;

/** Alle advarsler om «Tilstand», i tabellens rækkefølge. Tavs uden TAF-krav og for rækker uden datoer eller tilstand. */
export const resolveTafTilstandAdvarsler = (
  values: TafTilstandAdvarslerInput,
  context: Readonly<{ skadedatoISO: ISODateString | undefined; erErhvervssygdom: boolean }>,
): readonly TafTilstandAdvarsel[] => {
  if (!erTabtArbejdsfortjenesteSektionAktiv(values)) return [];
  const raekker = buildRaekker(values, context.skadedatoISO);
  if (raekker.length === 0) return [];

  const ydelser = buildYdelsesperioder(values);
  const loenindkomst = values.loenindkomstAnsaettelsesforhold.map(buildLoenperioder);
  const ferieContext = {
    iArbejdsdage: computeTafBeregningsenhed(values) === TAF_BEREGNES_SOM.ARBEJDSDAGE,
    feriepengePerioder: ydelser.get('feriepenge') ?? [],
  };

  return Object.freeze(raekker.flatMap((raekke) => {
    const beskeder: readonly (readonly [TafTilstandAdvarselEmne, string | undefined])[] = [
      ['offentligeYdelser', vurderOffentligeYdelser(raekke, ydelser)],
      ['loenindkomst', vurderLoenindkomst(raekke, loenindkomst, context.erErhvervssygdom)],
      ['ferie', vurderFerie(raekke, raekker, values, ferieContext)],
      ['svieSmerte', vurderSvieSmerte(raekke, values)],
      ['arbejdssituation', vurderArbejdssituation(raekke, values)],
    ];
    const focusField = toAnyFieldRef(eoTafPeriodeTilstandField.bind(raekke.row.id));
    return beskeder.flatMap(([emne, message]) => (message === undefined ? [] : [Object.freeze({
      rowId: raekke.row.id,
      emne,
      summaryMessage: `${buildPeriodeRaekkeNavn('TAF-perioden', raekke.row)}: ${message}`,
      focusField,
      cellWarnings: Object.freeze([{ cells: [focusField], cellMessage: message }]),
    })]));
  }));
};
