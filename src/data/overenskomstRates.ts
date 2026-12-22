/**
 * Overenskomstmæssige satser for løn og tillæg 2005 ->
 *
 * Denne fil indeholder satser fra kollektive overenskomster mellem
 * lønmodtagerorganisationer og arbejdsgiverorganisationer.
 *
 * Struktur:
 * - Hver overenskomst har metadata (navn, parter) og historiske satser
 * - Satser er organiseret kronologisk med præcis ikrafttrædelsesdato
 * - En PRIVAT overenskomst fastsætter alle tre tillæg (SH/SO, fritvalg, AG-pension) som et tal, herunder
 *   0 for et tillæg, overenskomsten ikke giver: den dikterer, hvilke tillæg der gives, og brugeren kan ikke
 *   tilføje andre. Håndhævet ved modul-load
 *   (`assertPrivatOverenskomstFastsaetterTillaeg`).
 * - Kun de OFFENTLIGE overenskomster kan have null (brugeren angiver selv satsen).
 */

import { danishDateToComparableNumber, toDanishDateString, type DanishDateString } from '../types/branded';
import {
  assertStrictlyMonotonicByDanishDate,
  resolveSeriesCoverageInterval,
  type CoverageInterval,
  type DanishDateOrder,
} from './rateSeriesIntegrity';
import { getReguleringsDatoIntervalForOffentligLoen } from './offentligLoenLookup';
import { resolveOffentligLoenEnhed, type OffentligLoenType, type OffentligOverenskomstType } from './offentligLoenTypes';

// ===== TYPE DEFINITIONER =====

/**
 * Branded type for overenskomst-ID
 */
export type OverenskomstId = string & { readonly __brand: 'OverenskomstId' };

/**
 * Helper-funktion til at oprette valideret OverenskomstId
 */
const toOverenskomstId = (id: string): OverenskomstId => {
  if (!id || id.trim().length === 0) {
    throw new Error(`Ugyldig overenskomst-ID: "${id}"`);
  }
  return id.trim().toLowerCase() as OverenskomstId;
};

export type OverenskomstRef = Readonly<{
  baseId: OverenskomstId;
}>;

// Forældet suffix fra et tidligere dataformat; håndteres stadig for gemte sager der kan indeholde det.
const OBSOLETE_SH_DAGE_LOEN_SUFFIX = '-almindelig-loen-paa-sh-dage';

const resolveOverenskomstRefFromString = (rawId: string): OverenskomstRef | undefined => {
  const normalized = rawId.trim().toLowerCase();
  if (normalized.length === 0) return undefined;

  if (!normalized.endsWith(OBSOLETE_SH_DAGE_LOEN_SUFFIX)) {
    return { baseId: toOverenskomstId(normalized) };
  }

  const baseCandidate = normalized.slice(0, -OBSOLETE_SH_DAGE_LOEN_SUFFIX.length);
  if (baseCandidate.length === 0) return undefined;

  return { baseId: toOverenskomstId(baseCandidate) };
};

/**
 * En enkelt satsperiode med præcis ikrafttrædelsesdato
 */
export interface OverenskomstPeriodeSats {
  readonly fraDato: DanishDateString;           // Ikrafttrædelsesdato, fx '01-03-2024'
  readonly grundloen: number | null;            // Kr./time - null hvis ikke relevant
  readonly shSoSats: number | null;             // SH/SO-procent (0.069 = 6,9%)
  readonly fritvalg: number | null;             // Fritvalg-procent
  readonly agPension: number | null;            // Arbejdsgiver pension-procent
  readonly sfgg: number | null;                 // Standard SFGG kr./time
  readonly sfggFaglKbh: number | null;          // Diff. SFGG: Faglært København
  readonly sfggFaglProv: number | null;         // Diff. SFGG: Faglært provins
  readonly sfggUfaglKbh: number | null;         // Diff. SFGG: Ufaglært København
  readonly sfggUfaglProv: number | null;        // Diff. SFGG: Ufaglært provins
}

/**
 * Metadata for en overenskomst
 */
export interface OverenskomstMeta {
  readonly id: OverenskomstId;
  readonly navn: string;
  readonly loenmodtagerOrg: ReadonlyArray<string>;  // Kan have flere parter
  readonly arbejdsgiverOrg: ReadonlyArray<string>;  // Kan have flere parter
  readonly grundloenAngivetPer: GrundloenAngivetPer;
  readonly sfggPolicy: OverenskomstSfggPolicy;
}

export type OverenskomstSfggPolicy = Readonly<{
  readonly fravigerFerielov: boolean;
  readonly model: 'ferielov' | 'direkte_sats';
  readonly direkteSatsErDifferentieret: boolean;
  readonly bortfalderUnderArbejdsgiverbetaltSygeloen: boolean;
  readonly referenceperiodeLabel: string | null;
}>;

/** Satsen, som 6. ferieuge er en del af. `fritvalgEllerShSo`: den stod som SH/SO i de ældste perioder og siden som fritvalg. */
export type SatsMedSjetteFerieuge = 'fritvalg' | 'shSo' | 'fritvalgEllerShSo';

/**
 * Er værdien af 6. ferieuge (de fem feriefridage) allerede en del af overenskomstens egne satser?
 *
 * Er den det, må den ikke også lægges til feriegodtgørelsen (`feriepenge-begreber-contract.md` §2e). Overenskomstens sats
 * nedsættes aldrig, for den er fastsat som ét tal. `ogsaaVedAlmindeligLoenPaaShDage` er falsk, når den del, der betaler
 * feriefridagene, udgår af satsen sammen med SH-betalingen (`shDageAlmindeligLoenRegel`).
 */
export type SjetteFerieugeISatserne =
  | Readonly<{ indeholdtI: SatsMedSjetteFerieuge; ogsaaVedAlmindeligLoenPaaShDage: boolean }>
  | 'ikkeIndeholdt';

/**
 * Komplet overenskomst med metadata og satser
 */
export interface Overenskomst {
  readonly meta: OverenskomstMeta;
  /** Påkrævet, så en ny overenskomst ikke kan lægges ind uden stillingtagen. */
  readonly sjetteFerieuge: SjetteFerieugeISatserne;
  readonly satser: ReadonlyArray<OverenskomstPeriodeSats>; // Nyeste foerst
  readonly shDageAlmindeligLoenRegel?: ShDageAlmindeligLoenRegel;
}

export type ReguleringsDatoInterval = CoverageInterval;

/**
 * Sorteringsretningen for overenskomsternes satsserier – ét sted, delt af load-guarden
 * (`assertOverenskomstSatserNyesteFoerst`), af carry-forward-opslaget
 * (`getSatserForDatoFromList` returnerer den første sats med `fraDato ≤ dato`) og af det
 * positionelle dæknings-opslag.
 */
const OVERENSKOMST_SERIE_ORDER: DanishDateOrder = 'descending';

export type GrundloenAngivetPer = 'Time' | 'Måned';

type OffentligOverenskomstMeta = OverenskomstMeta & Readonly<{
  offentligType: OffentligOverenskomstType;
}>;

type OffentligOverenskomstSatser = Readonly<{
  id: OverenskomstId;
  satser: ReadonlyArray<OverenskomstPeriodeSats>; // Nyeste foerst
  shDageAlmindeligLoenRegel?: ShDageAlmindeligLoenRegel;
}>;

type ShDageAlmindeligLoenRegel = Readonly<{
  readonly fritvalgDelta?: number;              // Decimal-procentpoint (0.01 = +1,00 %-point)
  readonly shSoDelta?: number;                  // Decimal-procentpoint (0.01 = +1,00 %-point)
  readonly shSoOverride?: number | null;        // Decimal-procent (0.069 = 6,9 %) eller null
}>;

// ===== HELPER FUNKTIONER =====

/**
 * Kort helper til at oprette DanishDateString
 */
const d = (dateStr: string): DanishDateString => toDanishDateString(dateStr);

export const OFFENTLIG_REGULERING_MIN_DATO: DanishDateString = d('01-01-2012');

export const isOffentligReguleringsDatoGyldig = (dato: DanishDateString): boolean =>
  danishDateToComparableNumber(dato) >= danishDateToComparableNumber(OFFENTLIG_REGULERING_MIN_DATO);

export const assertOffentligReguleringsDatoGyldig = (dato: DanishDateString): void => {
  if (isOffentligReguleringsDatoGyldig(dato)) return;
  throw new Error(
    `Offentlig overenskomst kan ikke reguleres før ${OFFENTLIG_REGULERING_MIN_DATO}`
  );
};

/**
 * Type for base properties i satserFromTable
 * Alle properties er optional, da kun de fælles værdier skal angives
 * Inkluderer også kolonner der kan være null i tabellen
 */
type OverenskomstSatsBase = Partial<Omit<
  OverenskomstPeriodeSats,
  | 'fraDato'
  | 'grundloen'
  | 'agPension'
>>;

/**
 * Type for table rows i satserFromTable
 * Variabelt antal felter - kun de kolonner der ikke er i base
 */
type OverenskomstSatsTableRow = readonly [
  fraDato: string,
  grundloen: number | null,
  ...rest: ReadonlyArray<number | null>
];

/**
 * Helper-funktion til at konvertere tabel-format til fulde sats-objekter
 */
const satserFromTable = (
  base: OverenskomstSatsBase,
  rows: ReadonlyArray<OverenskomstSatsTableRow>,
): ReadonlyArray<OverenskomstPeriodeSats> => {
  const baseFieldCount = [
    base.shSoSats,
    base.fritvalg,
    base.sfgg,
    base.sfggFaglKbh,
    base.sfggFaglProv,
    base.sfggUfaglKbh,
    base.sfggUfaglProv,
  ].filter((value) => value !== undefined).length;
  const expectedRowLength = 2 + (8 - baseFieldCount);

  return rows.map((row) => {
    if (row.length !== expectedRowLength) {
      throw new Error(
        `Ugyldigt antal kolonner i overenskomst-tabel. Forventede ${expectedRowLength}, fik ${row.length}. Base: ${JSON.stringify(base)}. Row: ${JSON.stringify(row)}`
      );
    }

    const [fraDatoStr, grundloen, ...rest] = row;

      // Bestem hvilke felter der er inkluderet i rækken baseret på base
      let idx = 0;
      const shSoSats = base.shSoSats !== undefined ? base.shSoSats : (rest[idx++] ?? null);
      const fritvalg = base.fritvalg !== undefined ? base.fritvalg : (rest[idx++] ?? null);
      const agPension = rest[idx++] ?? null;
      const sfgg = base.sfgg !== undefined ? base.sfgg : (rest[idx++] ?? null);
      const sfggFaglKbh = base.sfggFaglKbh !== undefined ? base.sfggFaglKbh : (rest[idx++] ?? null);
      const sfggFaglProv = base.sfggFaglProv !== undefined ? base.sfggFaglProv : (rest[idx++] ?? null);
      const sfggUfaglKbh = base.sfggUfaglKbh !== undefined ? base.sfggUfaglKbh : (rest[idx++] ?? null);
      const sfggUfaglProv = base.sfggUfaglProv !== undefined ? base.sfggUfaglProv : (rest[idx] ?? null);

    return {
      fritvalg,
      sfgg,
      fraDato: d(fraDatoStr),
      grundloen,
      shSoSats,
      agPension,
      sfggFaglKbh,
      sfggFaglProv,
      sfggUfaglKbh,
      sfggUfaglProv,
    };
  });
};

// ===== OVERENSKOMST DATA =====

/**
 * Alle overenskomster med deres satser
 */
const offentligeOverenskomster: ReadonlyArray<OffentligOverenskomstMeta> = [
  {
    offentligType: 'KL',
    id: toOverenskomstId('kl-overenskomst'),
    navn: 'KL-overenskomsten',
    loenmodtagerOrg: ['Forhandlingsfællesskabet'],
    arbejdsgiverOrg: ['KL'],
    grundloenAngivetPer: 'Måned',
    sfggPolicy: {
      fravigerFerielov: false,
      model: 'ferielov',
      direkteSatsErDifferentieret: false,
      bortfalderUnderArbejdsgiverbetaltSygeloen: false,
      referenceperiodeLabel: '4 uger',
    },
  },
  {
    offentligType: 'RLTN',
    id: toOverenskomstId('rltn-overenskomst'),
    navn: 'RLTN-overenskomsten',
    loenmodtagerOrg: ['Forhandlingsfællesskabet'],
    arbejdsgiverOrg: ['RLTN'],
    grundloenAngivetPer: 'Måned',
    sfggPolicy: {
      fravigerFerielov: false,
      model: 'ferielov',
      direkteSatsErDifferentieret: false,
      bortfalderUnderArbejdsgiverbetaltSygeloen: false,
      referenceperiodeLabel: '4 uger',
    },
  },
  {
    offentligType: 'KL',
    id: toOverenskomstId('laerer-overenskomsten'),
    navn: 'Læreroverenskomsten',
    loenmodtagerOrg: ['Lærernes Centralorganisation'],
    arbejdsgiverOrg: ['KL'],
    grundloenAngivetPer: 'Måned',
    sfggPolicy: {
      fravigerFerielov: false,
      model: 'ferielov',
      direkteSatsErDifferentieret: false,
      bortfalderUnderArbejdsgiverbetaltSygeloen: false,
      referenceperiodeLabel: '4 uger',
    },
  },
  {
    offentligType: 'KL',
    id: toOverenskomstId('hk-kl-administration-it'),
    navn: 'Overenskomst for administration og IT mv.',
    loenmodtagerOrg: ['HK'],
    arbejdsgiverOrg: ['KL'],
    grundloenAngivetPer: 'Måned',
    sfggPolicy: {
      fravigerFerielov: false,
      model: 'ferielov',
      direkteSatsErDifferentieret: false,
      bortfalderUnderArbejdsgiverbetaltSygeloen: false,
      referenceperiodeLabel: '4 uger',
    },
  },
];

const offentligeOverenskomstSatser: ReadonlyArray<OffentligOverenskomstSatser> = [
  // KL og RLTN har ikke særskilte tillægssatser i denne tabel.
  // For de to overenskomster betyder manglende entry, at felterne er brugerredigerbare.
  // Læreroverenskomsten og HK/KL's overenskomst for administration og IT er undtagelserne, fordi de har
  // autoritative fritvalg-/pensionssatser.
  // AG-pens. er HELE pensionsbidraget. Overenskomsterne kalder 1/3 af det «egetbidrag», men arbejdsgiveren betaler
  // det hele oven i lønnen, så satsen må ikke nedsættes til 2/3 (docs/domain/taf/kommunalt-egetbidrag.md).
  {
    id: toOverenskomstId('laerer-overenskomsten'),
    satser: satserFromTable(
      {
        shSoSats: null,
        sfgg: null,
        sfggFaglKbh: null,
        sfggFaglProv: null,
        sfggUfaglKbh: null,
        sfggUfaglProv: null,
      },
      [
        // fraDato          │ Grundløn   │ Fritvalg │ AG-pens.
        ['01-04-2025',       null,         0.0164,    0.1730 ],
        ['01-04-2022',       null,         0.0138,    0.1730 ],
        ['01-04-2019',       null,         0.0083,    0.1730 ],
        ['01-01-2012',       null,         0.0064,    0.1730 ],
      ]
    ),
  },
  {
    // KL/HK 30.11 – O.24: § 13 (pension) og § 15 (frit valg); O.26: § 8 (fritvalgslønkonto),
    // § 14 (pension) og § 16 (frit valg).
    // Pensionen afhænger af grundlønstrinnet; tabellen bærer hovedgruppen (trin 14–42) og dens samlede
    // pensionsbidrag (udviklerens historiske oversigt), afgrænset til 1.1.2005 (satsen fra 1.4.2003).
    // Trin 43–49 ligger højere (O.26: 18,71 % → 19,71 %), og 1.4.2019–31.3.2022 havde grundløn 32 til
    // 42 + 3.900 kr. 16,31 % (O.18 § 11, stk. 1); begge dele angives ikke her (bevidst valg).
    // Fritvalg: fritvalgsopsparing sker ved et tilsvarende fradrag i pensionsbidraget (den del, der overstiger
    // 15,10 % / fra 1.1.2022 15,00 %) – allerede indeholdt i pensionssatsen, derfor 0. Tærskelskiftet 1.1.2022
    // ændrer ikke det samlede bidrag og har ingen egen række. 1.4.–31.12.2027 midlertidigt løntillæg 1,12 %
    // (særlig feriegodtgørelse og forhøjet ferietillæg er indeholdt – motoren lægger fritvalg additivt til og
    // beregner ikke ferie af det); fra 1.1.2028 supplerende fritvalgsbidrag 1,08 %.
    // De generelle fritvalgsbidrag efter Aftale om fritvalgsordning (05.17, § 4) medregnes ikke her: det
    // månedlige bidrag på 2,42 % afløser særlig feriegodtgørelse (forhøjet ferietillæg), og det årlige bidrag
    // på 2,35 % afløser 6. ferieuge. Begge er eksisterende ferieydelser, der hører til den særskilte
    // ferieberegning – ikke til overenskomsttabellen.
    // EO'ens forklarende tekster: `HK_KL_FRITVALG_VIA_PENSION_TEKST` og `HK_KL_FRITVALGSTILLAEG_OK26_TEKST`.
    id: toOverenskomstId('hk-kl-administration-it'),
    satser: satserFromTable(
      {
        shSoSats: null,
        sfgg: null,
        sfggFaglKbh: null,
        sfggFaglProv: null,
        sfggUfaglKbh: null,
        sfggUfaglProv: null,
      },
      [
        // fraDato          │ Grundløn   │ Fritvalg │ AG-pens.
        ['01-01-2028',       null,         0.0108,    0.1800 ],
        ['01-04-2027',       null,         0.0112,    0.1800 ],
        ['01-04-2025',       null,         0,         0.1700 ],
        ['01-04-2022',       null,         0,         0.1668 ],
        ['01-04-2016',       null,         0,         0.1595 ],
        ['01-04-2009',       null,         0,         0.1550 ],
        ['01-04-2006',       null,         0,         0.1510 ],
        ['01-01-2005',       null,         0,         0.1430 ],
      ]
    ),
  },
];

export const overenskomster: ReadonlyArray<Overenskomst> = [
  // Bygge-/anlægsoverenskomsten
  {
    meta: {
      id:               toOverenskomstId('bygge-anlaeg'),
      navn:             'Bygge-/anlægsoverenskomsten',
      loenmodtagerOrg:  ['3F'],
      arbejdsgiverOrg:  ['Dansk Industri', 'Dansk Byggeri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'direkte_sats',
        direkteSatsErDifferentieret: true,
        bortfalderUnderArbejdsgiverbetaltSygeloen: true,
        referenceperiodeLabel: null,
      },
    },
    shDageAlmindeligLoenRegel: { shSoDelta: -0.059 },
    // § 70: Særlig Lønopsparing betaler søgnehelligdage og feriefridage. Med løn på SH-dage gives der også løn på feriefridage.
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: false },
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.         │ SFGG Fagl.Kbh    │ SFGG Fagl.Prov   │ SFGG Ufagl.Kbh   │ SFGG Ufagl.Prov
        ['01-03-2027',            153.40,             0.167,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-03-2026',            149.90,             0.157,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-01-2026',            146.40,             0.147,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-05-2025',            146.40,             0.147,            0.1115,            217.20,            202.40,            191.40,            192.45 ],
        ['01-01-2025',            142.65,             0.147,            0.1015,            217.20,            202.40,            191.40,            192.45 ],
        ['01-03-2024',            142.65,             0.147,            0.1015,            207.90,            195.90,            184.45,            186.45 ],
        ['01-01-2024',            138.15,             0.129,            0.1015,            207.90,            195.90,            184.45,            186.45 ],
        ['01-06-2023',            138.15,             0.129,            0.1015,            204.25,            190.75,            185.40,            183.90 ],
        ['01-03-2023',            138.15,             0.129,            0.0815,            204.25,            190.75,            185.40,            183.90 ],
        ['01-01-2023',            133.65,             0.129,            0.0815,            204.25,            190.75,            185.40,            183.90 ],
        ['01-03-2022',            133.65,             0.129,            0.0815,            201.50,            187.20,            179.60,            179.60 ],
        ['01-01-2022',            131.15,             0.119,            0.0815,            201.50,            187.20,            179.60,            179.60 ],
        ['01-01-2021',            131.15,             0.119,            0.0815,            199.75,            184.60,            176.60,            178.45 ],
        ['01-05-2020',            128.65,             0.109,            0.0815,            198.40,            182.90,            173.00,            175.40 ],
        ['01-01-2020',            126.15,             0.099,            0.0815,            198.40,            182.90,            173.00,            175.40 ],
        ['01-03-2019',            126.15,             0.099,            0.0815,            191.60,            178.70,            170.35,            172.50 ],
        ['01-01-2019',            124.15,             0.093,            0.0815,            191.60,            178.70,            170.35,            172.50 ],
        ['01-03-2018',            124.15,             0.093,            0.0815,            186.40,            174.80,            168.50,            170.65 ],
        ['01-01-2018',            122.15,             0.086,            0.0815,            186.40,            174.80,            168.50,            170.65 ],
        ['01-03-2017',            122.15,             0.086,            0.0815,            183.90,            172.05,            166.20,            169.25 ],
        ['01-01-2017',            120.15,             0.079,            0.0815,            183.90,            172.05,            166.20,            169.25 ],
        ['01-03-2016',            120.15,             0.079,            0.0815,            180.25,            168.95,            164.10,            168.30 ],
        ['01-01-2016',            118.35,             0.076,            0.0815,            180.25,            168.95,            164.10,            168.30 ],
        ['01-03-2015',            118.35,             0.076,            0.0815,            182.00,            167.45,            162.70,            167.15 ],
        ['01-01-2015',            116.70,             0.072,            0.0815,            182.00,            167.45,            162.70,            167.15 ],
        ['01-03-2014',            116.70,             0.072,            0.0815,            182.85,            166.50,            167.75,            163.55 ],
        ['01-01-2014',            115.20,             0.069,            0.0815,            182.85,            166.50,            167.75,            163.55 ],
        ['01-03-2013',            115.20,             0.069,            0.0815,            180.15,            164.25,            163.15,            162.25 ],
        ['01-01-2013',            113.85,             0.069,            0.0815,            180.15,            164.25,            163.15,            162.25 ],
        ['01-03-2012',            113.85,             0.069,            0.0815,            179.15,            164.65,            159.30,            156.65 ],
        ['01-01-2012',            112.50,             0.069,            0.0800,            179.15,            164.65,            159.30,            156.65 ],
        ['01-03-2011',            112.50,             0.069,            0.0800,            177.80,            163.95,            157.30,            158.15 ]
      ]
    ),

  },

  // Bygningsoverenskomsten
  {
    meta: {
      id:               toOverenskomstId('bygningsoverenskomsten'),
      navn:             'Bygningsoverenskomsten',
      loenmodtagerOrg:  ['3F'],
      arbejdsgiverOrg:  ['Dansk Industri', 'Dansk Byggeri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'direkte_sats',
        direkteSatsErDifferentieret: true,
        bortfalderUnderArbejdsgiverbetaltSygeloen: true,
        referenceperiodeLabel: null,
      },
    },
    shDageAlmindeligLoenRegel: { shSoDelta: -0.059 },
    // Særlig Lønopsparing betaler søgnehelligdage og feriefridage. § 9, stk. 14: Med løn på SH-dage gives der også løn på feriefridage.
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: false },
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.         │ SFGG Fagl.Kbh    │ SFGG Fagl.Prov   │ SFGG Ufagl.Kbh   │ SFGG Ufagl.Prov
        ['01-03-2027',            153.15,             0.167,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-03-2026',            149.65,             0.157,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-01-2026',            146.15,             0.147,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-05-2025',            146.15,             0.147,            0.1115,            217.20,            202.40,            191.40,            192.45 ],
        ['01-01-2025',            142.40,             0.147,            0.1015,            217.20,            202.40,            191.40,            192.45 ],
        ['01-03-2024',            142.40,             0.147,            0.1015,            207.90,            195.90,            184.45,            186.45 ],
        ['01-01-2024',            137.90,             0.129,            0.1015,            207.90,            195.90,            184.45,            186.45 ],
        ['01-06-2023',            137.90,             0.129,            0.1015,            204.25,            190.75,            185.40,            183.90 ],
        ['01-03-2023',            137.90,             0.129,            0.0815,            204.25,            190.75,            185.40,            183.90 ],
        ['01-01-2023',            133.40,             0.129,            0.0815,            204.25,            190.75,            185.40,            183.90 ],
        ['01-03-2022',            133.40,             0.129,            0.0815,            201.50,            187.20,            179.60,            179.60 ],
        ['01-01-2022',            130.90,             0.119,            0.0815,            201.50,            187.20,            179.60,            179.60 ],
        ['01-01-2021',            130.90,             0.119,            0.0815,            199.75,            184.60,            176.60,            178.45 ],
        ['01-05-2020',            128.40,             0.109,            0.0815,            198.40,            182.90,            173.00,            175.40 ],
        ['01-01-2020',            125.90,             0.099,            0.0815,            198.40,            182.90,            173.00,            175.40 ],
        ['01-03-2019',            125.90,             0.099,            0.0815,            191.60,            178.70,            170.35,            172.50 ],
        ['01-01-2019',            123.90,             0.093,            0.0815,            191.60,            178.70,            170.35,            172.50 ],
        ['01-03-2018',            123.90,             0.093,            0.0815,            186.40,            174.80,            168.50,            170.65 ],
        ['01-01-2018',            121.90,             0.086,            0.0815,            186.40,            174.80,            168.50,            170.65 ],
        ['01-03-2017',            121.90,             0.086,            0.0815,            183.90,            172.05,            166.20,            169.25 ],
        ['01-01-2017',            119.90,             0.079,            0.0815,            183.90,            172.05,            166.20,            169.25 ],
        ['01-03-2016',            119.90,             0.079,            0.0815,            180.25,            168.95,            164.10,            168.30 ],
        ['01-01-2016',            118.10,             0.076,            0.0815,            180.25,            168.95,            164.10,            168.30 ],
        ['01-03-2015',            118.10,             0.076,            0.0815,            182.00,            167.45,            162.70,            167.15 ],
        ['01-01-2015',            116.45,             0.072,            0.0815,            182.00,            167.45,            162.70,            167.15 ],
        ['01-03-2014',            116.45,             0.072,            0.0815,            182.85,            166.50,            167.75,            163.55 ],
        ['01-01-2014',            114.95,             0.069,            0.0815,            182.85,            166.50,            167.75,            163.55 ],
        ['01-03-2013',            114.95,             0.069,            0.0815,            180.15,            164.25,            163.15,            162.25 ],
        ['01-01-2013',            113.60,             0.069,            0.0815,            180.15,            164.25,            163.15,            162.25 ],
        ['01-03-2012',            113.60,             0.069,            0.0815,            179.15,            164.65,            159.30,            156.65 ],
        ['01-01-2012',            112.25,             0.069,            0.0800,            179.15,            164.65,            159.30,            156.65 ],
        ['01-03-2011',            112.25,             0.069,            0.0800,            177.80,            163.95,            157.30,            158.15 ]
      ]
    ),

  },

  // El-overenskomsten
  {
    meta: {
      id:               toOverenskomstId('el-overenskomsten'),
      navn:             'El-overenskomsten',
      loenmodtagerOrg:  ['Dansk El-Forbund'],
      arbejdsgiverOrg:  ['Dansk Industri', 'Dansk Byggeri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'direkte_sats',
        direkteSatsErDifferentieret: true,
        bortfalderUnderArbejdsgiverbetaltSygeloen: true,
        referenceperiodeLabel: null,
      },
    },
    // SH-opsparingen betaler søgnehelligdage og feriefridage.
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: true },
    satser: satserFromTable(
      { sfgg: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ Fritvalg            │ AG-pens.         │ SFGG Fagl.Kbh    │ SFGG Fagl.Prov   │ SFGG Ufagl.Kbh   │ SFGG Ufagl.Prov
        ['01-03-2027',            146.85,             0.099,              0.0700,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-03-2026',            143.35,             0.099,              0.0600,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-01-2026',            139.85,             0.099,              0.0500,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-05-2025',            139.85,             0.099,              0.0500,            0.1115,            217.20,            202.40,            191.40,            192.45 ],
        ['01-03-2024',            136.10,             0.099,              0.0500,            0.1015,            207.90,            195.90,            184.45,            186.45 ],
        ['01-01-2024',            136.10,             0.099,              0.0300,            0.1015,            204.25,            190.75,            185.40,            183.90 ],
        ['01-06-2023',            131.60,             0.099,              0.0300,            0.1015,            204.25,            190.75,            185.40,            183.90 ],
        ['01-05-2023',            131.60,             0.099,              0.0300,            0.0815,            204.25,            190.75,            185.40,            183.90 ],
        ['01-01-2023',            127.10,             0.099,              0.0300,            0.0815,            204.25,            190.75,            185.40,            183.90 ],
        ['01-03-2022',            127.10,             0.099,              0.0300,            0.0815,            201.50,            187.20,            179.60,            179.60 ],
        ['01-01-2022',            124.60,             0.099,              0.0200,            0.0815,            201.50,            187.20,            179.60,            179.60 ],
        ['01-01-2021',            124.60,             0.099,              0.0200,            0.0815,            199.75,            184.60,            176.60,            178.45 ],
        ['01-05-2020',            122.10,             0.099,              0.0100,            0.0815,            198.40,            182.90,            173.00,            175.40 ]
      ]
    ),
  },

  // Elektrikeroverenskomsten
  {
    meta: {
      id:               toOverenskomstId('elektrikeroverenskomsten'),
      navn:             'Elektrikeroverenskomsten',
      loenmodtagerOrg:  ['Dansk El-Forbund'],
      arbejdsgiverOrg:  ['Tekniq'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '3 måneder',
      },
    },
    // De 6,20 % er til «søgnehelligdage, overenskomstmæssige fridage og feriefridage».
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: true },
    satser: satserFromTable(
      { sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ Fritvalg            │ AG-pens.
        ['01-03-2027',            145.75,             0.062,              0.1100,            0.1100 ],
        ['01-03-2026',            142.25,             0.062,              0.1100,            0.1100 ],
        ['01-05-2025',            138.75,             0.062,              0.1000,            0.1100 ],
        ['01-03-2025',            138.75,             0.062,              0.1000,            0.1000 ],
        ['01-03-2024',            135.00,             0.062,              0.0900,            0.1000 ],
        ['01-06-2023',            130.50,             0.062,              0.0700,            0.1000 ],
        ['01-03-2023',            130.50,             0.062,              0.0700,            0.0800 ],
        ['01-03-2022',            126.00,             0.062,              0.0700,            0.0800 ],
        ['01-03-2021',            123.50,             0.062,              0.0600,            0.0800 ],
        ['01-03-2020',            121.00,             0.062,              0.0500,            0.0800 ],
        ['01-03-2019',            118.50,             0.062,              0.0400,            0.0800 ],
        ['01-03-2018',            116.50,             0.062,              0.0340,            0.0800 ],
        ['01-03-2017',            114.50,             0.062,              0.0270,            0.0800 ],
        ['01-03-2016',            112.50,             0.062,              0.0200,            0.0800 ],
        ['01-03-2015',            110.70,             0.062,              0.0170,            0.0800 ],
        ['01-03-2014',            109.05,             0.062,              0.0130,            0.0800 ]
      ]
    ),
  },

  // Emballageoverenskomsten
  // Mindstebetalingsoverenskomst. Søgnehelligdagsbetaling udbetales som løn (§ 30) og indgår ikke i
  // Fritvalgs Lønkontoen, så SH/SO er 0 og fritvalg er den rene fritvalgssats (§ 97 stk. 2).
  // Feriegodtgørelse under sygdom beregnes af sygelønnen (§ 79) – ingen fravigelse af ferieloven.
  // Satser før 2017 er ikke medtaget: overenskomstteksterne 2012–2017 er ikke fundet.
  {
    meta: {
      id:               toOverenskomstId('emballageoverenskomsten'),
      navn:             'Emballageoverenskomsten',
      loenmodtagerOrg:  ['3F', 'HK'],
      arbejdsgiverOrg:  ['Dansk Industri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: false,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '4 uger',
      },
    },
    // § 51: Feriefridage betales som ved sygdom.
    sjetteFerieuge: 'ikkeIndeholdt',
    satser: satserFromTable(
      { shSoSats: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ Fritvalg            │ AG-pens.
        ['01-03-2027',            146.90,            0.1100,            0.1100 ],
        ['01-03-2026',            143.40,            0.1000,            0.1100 ],
        ['01-05-2025',            139.90,            0.0900,            0.1100 ],
        ['01-03-2024',            136.15,            0.0900,            0.1000 ],
        ['01-06-2023',            131.65,            0.0700,            0.1000 ],
        ['01-03-2023',            131.65,            0.0700,            0.0800 ],
        ['01-03-2022',            127.15,            0.0700,            0.0800 ],
        ['01-03-2021',            124.65,            0.0600,            0.0800 ],
        ['01-03-2020',            122.15,            0.0500,            0.0800 ],
        ['01-03-2019',            119.65,            0.0400,            0.0800 ],
        ['01-03-2018',            117.65,            0.0340,            0.0800 ],
        ['01-03-2017',            115.65,            0.0270,            0.0800 ]
      ]
    ),
  },

  // Faglærte-overenskomsten
  {
    meta: {
      id:               toOverenskomstId('faglaerte-overenskomsten'),
      navn:             'Faglærte-overenskomsten',
      loenmodtagerOrg:  ['Dansk Metal', 'Dansk El-Forbund'],
      arbejdsgiverOrg:  ['Dansk Industri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: false,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '4 uger',
      },
    },
    shDageAlmindeligLoenRegel: { shSoDelta: -0.025 },
    // § 2: Feriefridage gives med løn eller betales af en særskilt opsparing på 2,25 %, som ikke er med i satserne.
    sjetteFerieuge: 'ikkeIndeholdt',
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.
        ['01-03-2027',            162.95,             0.110,            0.1100 ],
        ['01-03-2026',            158.45,             0.100,            0.1100 ],
        ['01-05-2025',            153.70,             0.090,            0.1100 ],
        ['01-03-2025',            153.70,             0.090,            0.1000 ],
        ['01-03-2024',            148.70,             0.090,            0.1000 ],
        ['01-06-2023',            142.95,             0.070,            0.1000 ],
        ['01-03-2023',            142.95,             0.070,            0.0800 ],
        ['01-03-2022',            136.95,             0.070,            0.0800 ],
        ['01-03-2021',            133.80,             0.060,            0.0800 ],
        ['01-03-2020',            130.60,             0.050,            0.0800 ],
        ['01-03-2019',            127.40,             0.040,            0.0800 ],
        ['01-03-2018',            124.90,             0.034,            0.0800 ],
        ['01-03-2017',            122.40,             0.027,            0.0800 ],
        ['01-03-2016',            119.90,             0.020,            0.0800 ],
        ['01-03-2015',            117.50,             0.017,            0.0800 ],
        ['01-03-2014',            115.25,             0.013,            0.0800 ]
      ]
    ),
  },

  // Fællesoverenskomsten (DIO II)
  {
    meta: {
      id:               toOverenskomstId('faellesoverenskomsten-dio-ii'),
      navn:             'Fællesoverenskomsten (DIO II)',
      loenmodtagerOrg:  ['3F'],
      arbejdsgiverOrg:  ['Dansk Industri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'direkte_sats',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: null,
      },
    },
    // § 5, stk. 3: De 6,75 % dækker søgnehelligdage og fem feriefridage.
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: true },
    satser: satserFromTable(
      { fritvalg: 0, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.         │ SFGG
        ['01-03-2027',            162.95,            0.0675,            0.1100,            164.70 ],
        ['01-03-2026',            158.45,            0.0675,            0.1100,            160.53 ],
        ['01-05-2025',            153.70,            0.0675,            0.1100,            156.14 ],
        ['01-03-2025',            153.70,            0.0675,            0.1000,            156.14 ],
        ['01-03-2024',            148.70,            0.0675,            0.1000,            151.52 ],
        ['01-06-2023',            142.95,            0.0675,            0.1000,            146.20 ],
        ['01-03-2023',            142.95,            0.0675,            0.0800,            146.20 ],
        ['01-03-2022',            136.95,            0.0675,            0.0800,            140.65 ],
        ['01-03-2021',            133.80,            0.0675,            0.0800,            137.73 ],
        ['01-03-2020',            130.60,            0.0675,            0.0800,            134.77 ],
        ['01-03-2019',            127.40,            0.0675,            0.0800,            131.81 ],
        ['01-03-2018',            124.90,            0.0675,            0.0800,            129.50 ],
        ['01-03-2017',            122.40,            0.0675,            0.0800,            127.19 ],
        ['01-03-2016',            119.90,            0.0675,            0.0800,            124.88 ],
        ['01-03-2015',            117.50,            0.0675,            0.0800,            122.66 ],
        ['01-03-2014',            115.25,            0.0675,            0.0800,            120.57 ],
        ['01-03-2013',            113.15,            0.0675,            0.0800,            118.63 ],
        ['01-03-2012',            111.30,            0.0675,            0.0800,            116.92 ],
        ['01-03-2011',            109.70,            0.0675,            0.0800,            115.44 ]
      ]
    ),
  },

  // Glasoverenskomsten
  {
    meta: {
      id:               toOverenskomstId('glasoverenskomsten'),
      navn:             'Glasoverenskomsten',
      loenmodtagerOrg:  ['3F'],
      arbejdsgiverOrg:  ['Glarmesterlauget'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'direkte_sats',
        direkteSatsErDifferentieret: true,
        bortfalderUnderArbejdsgiverbetaltSygeloen: true,
        referenceperiodeLabel: null,
      },
    },
    // § 38: Særlig lønopsparing betaler søgnehelligdage og feriefridage.
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: true },
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.         │ SFGG Fagl.Kbh    │ SFGG Fagl.Prov   │ SFGG Ufagl.Kbh   │ SFGG Ufagl.Prov
        ['01-03-2027',            153.15,             0.167,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-03-2026',            149.65,             0.157,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-01-2026',            146.15,             0.147,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-05-2025',            146.15,             0.147,            0.1115,            217.20,            202.40,            191.40,            192.45 ],
        ['01-01-2025',            142.40,             0.147,            0.1015,            217.20,            202.40,            191.40,            192.45 ],
        ['01-03-2024',            142.40,             0.147,            0.1015,            207.90,            195.90,            184.45,            186.45 ],
        ['01-01-2024',            137.90,             0.129,            0.1015,            207.90,            195.90,            184.45,            186.45 ],
        ['01-06-2023',            137.90,             0.129,            0.1015,            204.25,            190.75,            185.40,            183.90 ],
        ['01-03-2023',            137.90,             0.129,            0.0815,            204.25,            190.75,            185.40,            183.90 ],
        ['01-01-2023',            133.40,             0.129,            0.0815,            204.25,            190.75,            185.40,            183.90 ],
        ['01-03-2022',            133.40,             0.129,            0.0815,            201.50,            187.20,            179.60,            179.60 ],
        ['01-01-2022',            130.90,             0.119,            0.0815,            201.50,            187.20,            179.60,            179.60 ],
        ['01-01-2021',            130.90,             0.119,            0.0815,            199.75,            184.60,            176.60,            178.45 ],
        ['01-05-2020',            128.40,             0.109,            0.0815,            198.40,            182.90,            173.00,            175.40 ],
        ['01-01-2020',            125.90,             0.099,            0.0815,            198.40,            182.90,            173.00,            175.40 ],
        ['01-03-2019',            125.90,             0.099,            0.0815,            191.60,            178.70,            170.35,            172.50 ],
        ['01-01-2019',            123.90,             0.093,            0.0815,            191.60,            178.70,            170.35,            172.50 ],
        ['01-03-2018',            123.90,             0.093,            0.0815,            186.40,            174.80,            168.50,            170.65 ],
        ['01-01-2018',            121.90,             0.086,            0.0815,            186.40,            174.80,            168.50,            170.65 ],
        ['01-03-2017',            121.90,             0.086,            0.0815,            183.90,            172.05,            166.20,            169.25 ],
        ['01-01-2017',            119.90,             0.079,            0.0815,            183.90,            172.05,            166.20,            169.25 ],
        ['01-03-2016',            119.90,             0.079,            0.0815,            180.25,            168.95,            164.10,            168.30 ],
        ['01-01-2016',            118.10,             0.076,            0.0815,            180.25,            168.95,            164.10,            168.30 ],
        ['01-03-2015',            118.10,             0.076,            0.0815,            182.00,            167.45,            162.70,            167.15 ],
        ['01-01-2015',            116.45,             0.072,            0.0815,            182.00,            167.45,            162.70,            167.15 ],
        ['01-03-2014',            116.45,             0.072,            0.0815,            182.85,            166.50,            167.75,            163.55 ],
        ['01-01-2014',            114.95,             0.069,            0.0815,            182.85,            166.50,            167.75,            163.55 ],
        ['01-03-2013',            114.95,             0.069,            0.0815,            180.15,            164.25,            163.15,            162.25 ],
        ['01-01-2013',            113.60,             0.069,            0.0815,            180.15,            164.25,            163.15,            162.25 ],
        ['01-03-2012',            113.60,             0.069,            0.0815,            179.15,            164.65,            159.30,            156.65 ],
        ['01-01-2012',            112.25,             0.069,            0.0800,            179.15,            164.65,            159.30,            156.65 ],
        ['01-03-2011',            112.25,             0.069,            0.0800,            177.80,            163.95,            157.30,            158.15 ]
      ]
    ),
  },

  // Hoteloverenskomsten
  {
    meta: {
      id:               toOverenskomstId('hoteloverenskomsten'),
      navn:             'Hoteloverenskomsten',
      loenmodtagerOrg:  ['3F'],
      arbejdsgiverOrg:  ['Horesta'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: false,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '4 uger',
      },
    },
    // Stk. 12: Feriefridage gives med fuld løn.
    sjetteFerieuge: 'ikkeIndeholdt',
    satser: satserFromTable(
      { fritvalg: 0, shSoSats: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ AG-pens.
        ['01-03-2027',            168.92,            0.1115 ],
        ['01-03-2026',            165.07,            0.1115 ],
        ['01-05-2025',            161.22,            0.1115 ],
        ['01-03-2024',            157.10,            0.1015 ],
        ['01-06-2023',            152.15,            0.1015 ],
        ['01-03-2023',            152.15,            0.0815 ],
        ['01-03-2022',            147.20,            0.0815 ],
        ['01-03-2021',            144.45,            0.0815 ],
        ['01-03-2020',            141.70,            0.0815 ],
        ['01-03-2019',            138.95,            0.0815 ],
        ['01-03-2018',            136.75,            0.0815 ],
        ['01-03-2017',            134.55,            0.0815 ],
        ['01-03-2016',            132.35,            0.0815 ],
        ['01-03-2015',            130.37,            0.0815 ],
        ['01-03-2014',            128.55,            0.0815 ],
        ['01-03-2013',            126.90,            0.0800 ],
        ['01-03-2012',            125.42,            0.0800 ],
        ['01-03-2011',            123.93,            0.0800 ]
      ]
    ),
  },

  // Industri- og VVS-overenskomsten
  {
    meta: {
      id:               toOverenskomstId('industri-og-vvs-overenskomsten'),
      navn:             'Industri- og VVS-overenskomsten',
      loenmodtagerOrg:  ['Dansk Metal', '3F', 'Blik&Rør'],
      arbejdsgiverOrg:  ['Tekniq'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '3 måneder',
      },
    },
    shDageAlmindeligLoenRegel: { fritvalgDelta: -0.04 },
    // § 31, stk. 2: 2,50 % af fritvalget «dækker betaling for feriefridage».
    sjetteFerieuge: { indeholdtI: 'fritvalg', ogsaaVedAlmindeligLoenPaaShDage: true },
    satser: satserFromTable(
      { shSoSats: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ Fritvalg            │ AG-pens.
        ['01-03-2027',            146.90,            0.1750,            0.1100 ],
        ['01-03-2026',            143.40,            0.1650,            0.1100 ],
        ['01-05-2025',            139.90,            0.1550,            0.1100 ],
        ['01-03-2024',            136.15,            0.1550,            0.1000 ],
        ['01-06-2023',            131.65,            0.1350,            0.1000 ],
        ['01-03-2023',            131.65,            0.1350,            0.0800 ],
        ['01-03-2022',            127.15,            0.1350,            0.0800 ],
        ['01-03-2021',            124.65,            0.1250,            0.0800 ],
        ['01-03-2020',            122.15,            0.1150,            0.0800 ]
      ]
    ),
  },

  // Industri-, træ- og møbeloverenskomsten
  {
    meta: {
      id:               toOverenskomstId('industri-trae-og-moebeloverenskomsten'),
      navn:             'Industri-, træ- og møbeloverenskomsten',
      loenmodtagerOrg:  ['3F'],
      arbejdsgiverOrg:  ['Dansk Industri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: false,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '4 uger',
      },
    },
    shDageAlmindeligLoenRegel: { shSoDelta: -0.049 },
    // § 53: Særlig Lønopsparing betaler søgnehelligdage og feriefridage. § 8: Med løn på SH-dage gives der også løn på feriefridage.
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: false },
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.
        ['01-03-2027',            146.90,             0.169,            0.1115 ],
        ['01-03-2026',            143.40,             0.159,            0.1115 ],
        ['01-05-2025',            139.90,             0.149,            0.1115 ],
        ['01-03-2024',            138.10,             0.149,            0.1015 ],
        ['01-06-2023',            133.60,             0.129,            0.1015 ],
        ['01-03-2023',            133.60,             0.129,            0.0815 ],
        ['01-03-2022',            129.10,             0.129,            0.0815 ],
        ['01-01-2021',            126.60,             0.119,            0.0815 ],
        ['01-05-2020',            124.10,             0.109,            0.0815 ],
        ['01-03-2019',            121.60,             0.099,            0.0815 ],
        ['01-03-2018',            119.60,             0.093,            0.0815 ],
        ['01-03-2017',            117.60,             0.086,            0.0815 ],
        ['01-03-2016',            115.60,             0.079,            0.0815 ],
        ['01-03-2015',            113.80,             0.076,            0.0815 ],
        ['01-03-2014',            112.15,             0.072,            0.0815 ],
        ['01-03-2013',            110.65,             0.069,            0.0815 ],
        ['01-03-2012',            109.30,             0.069,            0.0815 ],
        ['01-03-2011',            107.95,             0.069,            0.0800 ]
      ]
    ),

  },

  // Industriens overenskomst
  {
    meta: {
      id:               toOverenskomstId('industriens-overenskomst'),
      navn:             'Industriens overenskomst',
      loenmodtagerOrg:  ['CO-Industri', '3F', 'Blik&Rør', 'Dansk El-Forbund', 'Dansk Metal', 'HK', 'Malerforbundet', 'Teknisk Landsforbund', 'Serviceforbundet', 'Dansk Jernbaneforbund'],
      arbejdsgiverOrg:  ['Dansk Industri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: true,
        referenceperiodeLabel: '3 måneder',
      },
    },
    shDageAlmindeligLoenRegel: { fritvalgDelta: -0.04 },
    // De 2,5 %, en virksomhed fra 2025 kan indbetale for feriefridage, kommer oven i satserne her.
    sjetteFerieuge: 'ikkeIndeholdt',
    satser: satserFromTable(
      { shSoSats: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.
        ['01-03-2027',            146.90,            0.1500,            0.1100 ],
        ['01-03-2026',            143.40,            0.1400,            0.1100 ],
        ['01-05-2025',            139.90,            0.1300,            0.1100 ],
        ['01-03-2024',            136.15,            0.1300,            0.1000 ],
        ['01-06-2023',            131.65,            0.1100,            0.1000 ],
        ['01-03-2023',            131.65,            0.1100,            0.0800 ],
        ['01-03-2022',            127.15,            0.1100,            0.0800 ],
        ['01-03-2021',            124.65,            0.1000,            0.0800 ],
        ['01-03-2020',            122.15,            0.0900,            0.0800 ],
        ['01-03-2019',            119.65,            0.0800,            0.0800 ],
        ['01-03-2018',            117.65,            0.0740,            0.0800 ],
        ['01-03-2017',            115.65,            0.0670,            0.0800 ],
        ['01-03-2016',            113.65,            0.0600,            0.0800 ],
        ['01-03-2015',            111.85,            0.0570,            0.0800 ],
        ['01-03-2014',            110.20,            0.0530,            0.0800 ],
        ['01-03-2013',            108.70,            0.0500,            0.0800 ],
        ['01-03-2012',            107.35,            0.0500,            0.0800 ],
        ['01-03-2011',            106.00,            0.0500,            0.0800 ]
      ]
    ),

  },

  // Landsoverenskomsten (AKT)
  {
    meta: {
      id:               toOverenskomstId('landsoverenskomsten-akt'),
      navn:             'Landsoverenskomsten (AKT)',
      loenmodtagerOrg:  ['3F'],
      arbejdsgiverOrg:  ['Dansk Industri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: false,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '4 uger',
      },
    },
    // § 18: Feriefridage betales for sig.
    sjetteFerieuge: 'ikkeIndeholdt',
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null, shSoSats: 0, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ AG-pens.
        ['01-03-2027',            176.72,            0.1100 ],
        ['01-03-2026',            172.22,            0.1100 ],
        ['01-05-2025',            167.47,            0.1100 ],
        ['01-03-2025',            167.47,            0.1000 ],
        ['01-03-2024',            162.47,            0.1000 ],
        ['01-06-2023',            156.72,            0.1000 ],
        ['01-03-2022',            150.72,            0.0800 ],
        ['01-03-2021',            147.57,            0.0800 ],
        ['01-03-2020',            144.37,            0.0800 ],
        ['01-03-2019',            142.36,            0.0800 ],
        ['01-03-2018',            139.86,            0.0800 ],
        ['01-03-2017',            137.36,            0.0800 ],
        ['01-03-2016',            134.86,            0.0800 ],
        ['01-03-2015',            132.46,            0.0800 ],
        ['01-03-2014',            130.21,            0.0800 ],
        ['01-03-2013',            126.92,            0.0800 ],
        ['01-03-2012',            125.07,            0.0800 ],
        ['01-03-2011',            124.66,            0.0800 ]
      ]
    ),
  },

  // Låsesmedeoverenskomsten
  {
    meta: {
      id:               toOverenskomstId('laasesmedeoverenskomsten'),
      navn:             'Låsesmedeoverenskomsten',
      loenmodtagerOrg:  ['Dansk Metal', '3F'],
      arbejdsgiverOrg:  ['Låsesmedeforeningen'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '3 måneder',
      },
    },
    shDageAlmindeligLoenRegel: { fritvalgDelta: -0.04 },
    // Fritvalgskontoen, stk. 2: 2,50 % af fritvalget «dækker betaling for feriefridage».
    sjetteFerieuge: { indeholdtI: 'fritvalg', ogsaaVedAlmindeligLoenPaaShDage: true },
    satser: satserFromTable(
      { shSoSats: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ Fritvalg            │ AG-pens.
        ['01-03-2027',            146.90,            0.1750,            0.1100 ],
        ['01-03-2026',            143.40,            0.1650,            0.1100 ],
        ['01-05-2025',            139.90,            0.1550,            0.1100 ],
        ['01-03-2024',            136.15,            0.1550,            0.1000 ],
        ['01-06-2023',            131.65,            0.1350,            0.1000 ],
        ['01-03-2023',            131.65,            0.1350,            0.0800 ]
      ]
    ),
  },

  // Maskinhandler-overenskomsten
  {
    meta: {
      id:               toOverenskomstId('maskinhandler-overenskomsten'),
      navn:             'Maskinhandler-overenskomsten',
      loenmodtagerOrg:  ['Dansk Metal', '3F'],
      arbejdsgiverOrg:  ['DM-Arbejdsgiver'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '3 måneder',
      },
    },
    shDageAlmindeligLoenRegel: { fritvalgDelta: -0.05 },
    // DM-A Fritvalgskonto: Satserne er dem, der gælder, når kontoen betaler feriefridage. Før 2018 står de som SH/SO-sats.
    sjetteFerieuge: { indeholdtI: 'fritvalgEllerShSo', ogsaaVedAlmindeligLoenPaaShDage: true },
    satser: satserFromTable(
      { sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO               │ Fritvalg            │ AG-pens.
        ['01-03-2027',            146.90,            0,                 0.2150,            0.1150 ],
        ['01-03-2026',            143.40,            0,                 0.2050,            0.1150 ],
        ['01-05-2025',            139.90,            0,                 0.1950,            0.1150 ],
        ['01-03-2024',            136.15,            0,                 0.1950,            0.1050 ],
        ['01-06-2023',            131.65,            0,                 0.1750,            0.1050 ],
        ['01-03-2023',            131.65,            0,                 0.1750,            0.0850 ],
        ['01-03-2022',            127.15,            0,                 0.1750,            0.0850 ],
        ['01-03-2021',            124.65,            0,                 0.1650,            0.0850 ],
        ['01-03-2020',            122.15,            0,                 0.1550,            0.0850 ],
        ['01-03-2019',            117.95,            0,                 0.1450,            0.0850 ],
        ['01-03-2018',            115.95,            0,                 0.1330,            0.0850 ],
        ['01-01-2018',            115.40,            0,                 0.1190,            0.0850 ],
        ['01-03-2017',            115.40,            0.1070,            0,                 0.0850 ],
        ['01-03-2016',            115.40,            0.1000,            0,                 0.0850 ],
        ['01-03-2015',            113.60,            0.0970,            0,                 0.0850 ],
        ['01-03-2014',            111.95,            0.0930,            0,                 0.0850 ],
      ]
    ),
  },

  // Mejerioverenskomsten
  {
    meta: {
      id:               toOverenskomstId('mejeribranchens-faellesoverenskomst'),
      navn:             'Mejeribranchens Fællesoverenskomst',
      loenmodtagerOrg:  ['NNF', '3F'],
      arbejdsgiverOrg:  ['Dansk Industri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: false,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '4 uger',
      },
    },
    // Overenskomsten har hverken SH/SO-sats eller fritvalg i satserne her.
    sjetteFerieuge: 'ikkeIndeholdt',
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null, shSoSats: 0, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ AG-pens.
        ['01-03-2027',            201.97,            0.1166 ],
        ['01-03-2026',            190.62,            0.1166 ],
        ['01-03-2025',            185.62,            0.1166 ],
        ['01-03-2024',            180.62,            0.1066 ],
        ['01-06-2023',            174.87,            0.1066 ],
        ['01-03-2023',            174.87,            0.0866 ],
        ['01-03-2022',            168.87,            0.0866 ],
        ['01-03-2021',            165.72,            0.0866 ],
        ['01-03-2020',            162.52,            0.0866 ],
        ['01-03-2019',            159.32,            0.0866 ],
        ['01-03-2018',            156.82,            0.0866 ],
        ['01-03-2017',            154.32,            0.0866 ],
        ['01-03-2016',            151.82,            0.0866 ],
        ['01-03-2015',            149.42,            0.0866 ],
        ['01-03-2014',            147.17,            0.0866 ],
        ['01-03-2013',            145.47,            0.0866 ],
        ['01-03-2012',            143.22,            0.0866 ],
        ['01-03-2011',            140.97,            0.0866 ]
      ]
    ),
  },

  // Mejeribranchens Overenskomst
  {
    meta: {
      id:               toOverenskomstId('mejeribranchens-overenskomst'),
      navn:             'Mejeribranchens Overenskomst',
      loenmodtagerOrg:  ['Dansk Metal', 'Dansk El-Forbund'],
      arbejdsgiverOrg:  ['Dansk Industri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: false,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '4 uger',
      },
    },
    // § 17: Særlig opsparing nævner ikke betaling af feriefridage.
    sjetteFerieuge: 'ikkeIndeholdt',
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.
        ['01-03-2027',            224.15,            0.1342,            0.1181 ],
        ['01-03-2026',            219.65,            0.1242,            0.1181 ],
        ['01-05-2025',            214.90,            0.1142,            0.1181 ],
        ['01-03-2025',            214.90,            0.1142,            0.1081 ],
        ['01-03-2024',            207.04,            0.1142,            0.1081 ],
        ['01-06-2023',            201.29,            0.0942,            0.1081 ],
        ['01-03-2023',            201.29,            0.0942,            0.0881 ],
        ['01-03-2022',            195.37,            0.0942,            0.0881 ],
        ['01-03-2021',            192.22,            0.0842,            0.0881 ],
        ['01-03-2020',            189.02,            0.0742,            0.0881 ],
        ['01-03-2019',            185.02,            0.0550,            0.0881 ],
        ['01-03-2018',            182.52,            0.0490,            0.0881 ],
        ['01-03-2017',            180.02,            0.0420,            0.0881 ],
        ['01-03-2016',            177.90,            0.0350,            0.0881 ],
        ['01-03-2015',            175.50,            0.0350,            0.0881 ],
        ['01-03-2014',            173.25,            0.0350,            0.0881 ]
      ]
    ),
  },

  // Metal, blik- og rør-overenskomsten
  {
    meta: {
      id:               toOverenskomstId('metal-blik-og-roer-overenskomsten'),
      navn:             'Metal, blik- og rør-overenskomsten',
      loenmodtagerOrg:  ['Dansk Metal', 'Blik&Rør'],
      arbejdsgiverOrg:  ['Dansk Industri', 'Dansk Byggeri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'direkte_sats',
        direkteSatsErDifferentieret: true,
        bortfalderUnderArbejdsgiverbetaltSygeloen: true,
        referenceperiodeLabel: null,
      },
    },
    shDageAlmindeligLoenRegel: { shSoDelta: -0.059 },
    // § 39: Særlig lønopsparing betaler søgnehelligdage og feriefridage. § 3: Med løn på SH-dage gives der også løn på feriefridage.
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: false },
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.         │ SFGG Fagl.Kbh    │ SFGG Fagl.Prov   │ SFGG Ufagl.Kbh   │ SFGG Ufagl.Prov
        ['01-03-2027',            146.85,             0.167,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-03-2026',            143.35,             0.157,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-01-2026',            139.85,             0.147,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-05-2025',            139.85,             0.147,            0.1115,            217.20,            202.40,            191.40,            192.45 ],
        ['01-01-2025',            136.10,             0.147,            0.1015,            217.20,            202.40,            191.40,            192.45 ],
        ['01-03-2024',            136.10,             0.147,            0.1015,            207.90,            195.90,            184.45,            186.45 ],
        ['01-01-2024',            131.60,             0.129,            0.1015,            207.90,            195.90,            184.45,            186.45 ],
        ['01-06-2023',            131.60,             0.129,            0.1015,            204.25,            190.75,            185.40,            183.90 ],
        ['01-03-2023',            131.60,             0.129,            0.0815,            204.25,            190.75,            185.40,            183.90 ],
        ['01-01-2023',            127.10,             0.129,            0.0815,            204.25,            190.75,            185.40,            183.90 ],
        ['01-03-2022',            127.10,             0.129,            0.0815,            201.50,            187.20,            179.60,            179.60 ],
        ['01-01-2022',            124.60,             0.119,            0.0815,            201.50,            187.20,            179.60,            179.60 ],
        ['01-03-2021',            124.60,             0.119,            0.0815,            199.75,            184.60,            176.60,            178.45 ],
        ['01-01-2021',            122.10,             0.119,            0.0815,            199.75,            184.60,            176.60,            178.45 ],
        ['01-05-2020',            122.10,             0.109,            0.0815,            198.40,            182.90,            173.00,            175.40 ],
        ['01-01-2020',            119.60,             0.099,            0.0815,            198.40,            182.90,            173.00,            175.40 ],
        ['01-03-2019',            119.60,             0.099,            0.0815,            191.60,            178.70,            170.35,            172.50 ],
        ['01-01-2019',            117.60,             0.093,            0.0815,            191.60,            178.70,            170.35,            172.50 ],
        ['01-03-2018',            117.60,             0.093,            0.0815,            186.40,            174.80,            168.50,            170.65 ],
        ['01-01-2018',            115.60,             0.086,            0.0815,            186.40,            174.80,            168.50,            170.65 ],
        ['01-03-2017',            115.60,             0.086,            0.0815,            183.90,            172.05,            166.20,            169.25 ],
        ['01-01-2017',            113.60,             0.079,            0.0815,            183.90,            172.05,            166.20,            169.25 ],
        ['01-03-2016',            113.60,             0.079,            0.0815,            180.25,            168.95,            164.10,            168.30 ],
        ['01-03-2015',            111.80,             0.076,            0.0815,            182.00,            167.45,            162.70,            167.15 ],
        ['01-03-2014',            110.15,             0.072,            0.0815,            182.85,            166.50,            167.75,            163.55 ]
      ]
    ),
  },

  // Metal-Transport overenskomsten
  {
    meta: {
      id:               toOverenskomstId('metal-transport-overenskomsten'),
      navn:             'Metal-Transport overenskomsten',
      loenmodtagerOrg:  ['Dansk Metal'],
      arbejdsgiverOrg:  ['Dansk Industri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: false,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '4 uger',
      },
    },
    // § 2: Feriefridage gives med løn eller opgøres for sig.
    sjetteFerieuge: 'ikkeIndeholdt',
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.
        ['01-03-2027',            149.64,             0.110,            0.1100 ],
        ['01-03-2026',            146.08,             0.100,            0.1100 ],
        ['01-05-2025',            142.51,             0.090,            0.1100 ],
        ['01-03-2025',            142.51,             0.090,            0.1000 ],
        ['01-03-2024',            138.70,             0.090,            0.1000 ],
        ['01-06-2023',            134.14,             0.070,            0.1000 ],
        ['01-03-2023',            134.14,             0.070,            0.0800 ],
        ['01-03-2022',            129.60,             0.070,            0.0800 ],
        ['01-03-2021',            127.10,             0.060,            0.0800 ],
        ['01-03-2020',            124.60,             0.050,            0.0800 ],
        ['01-03-2019',            122.10,             0.040,            0.0800 ],
        ['01-03-2018',            120.10,             0.034,            0.0800 ],
        ['01-03-2017',            118.10,             0.027,            0.0800 ],
        ['01-03-2016',            116.10,             0.020,            0.0800 ],
        ['01-03-2015',            114.30,             0.017,            0.0800 ],
        ['01-03-2014',            112.65,             0.013,            0.0800 ]
      ]
    ),
  },

  // Mureroverenskomsten
  {
    meta: {
      id:               toOverenskomstId('mureroverenskomsten'),
      navn:             'Mureroverenskomsten',
      loenmodtagerOrg:  ['3F'],
      arbejdsgiverOrg:  ['Dansk Industri', 'Dansk Byggeri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'direkte_sats',
        direkteSatsErDifferentieret: true,
        bortfalderUnderArbejdsgiverbetaltSygeloen: true,
        referenceperiodeLabel: null,
      },
    },
    shDageAlmindeligLoenRegel: { shSoDelta: -0.059 },
    // § 54: Særlig Lønopsparing betaler søgnehelligdage og feriefridage. § 7: Med løn på SH-dage gives der også løn på feriefridage.
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: false },
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.         │ SFGG Fagl.Kbh    │ SFGG Fagl.Prov   │ SFGG Ufagl.Kbh   │ SFGG Ufagl.Prov
        ['01-03-2027',            153.15,             0.167,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-03-2026',            149.65,             0.157,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-01-2026',            146.15,             0.147,            0.1115,            223.75,            208.35,            200.20,            201.50 ],
        ['01-05-2025',            146.15,             0.147,            0.1115,            217.20,            202.40,            191.40,            192.45 ],
        ['01-01-2025',            142.40,             0.147,            0.1015,            217.20,            202.40,            191.40,            192.45 ],
        ['01-03-2024',            142.40,             0.147,            0.1015,            207.90,            195.90,            184.45,            186.45 ],
        ['01-01-2024',            137.90,             0.129,            0.1015,            207.90,            195.90,            184.45,            186.45 ],
        ['01-06-2023',            137.90,             0.129,            0.1015,            204.25,            190.75,            185.40,            183.90 ],
        ['01-03-2023',            137.90,             0.129,            0.0815,            204.25,            190.75,            185.40,            183.90 ],
        ['01-01-2023',            133.40,             0.129,            0.0815,            204.25,            190.75,            185.40,            183.90 ],
        ['01-03-2022',            133.40,             0.129,            0.0815,            201.50,            187.20,            179.60,            179.60 ],
        ['01-01-2022',            130.90,             0.119,            0.0815,            201.50,            187.20,            179.60,            179.60 ],
        ['01-01-2021',            130.90,             0.119,            0.0815,            199.75,            184.60,            176.60,            178.45 ],
        ['01-05-2020',            128.40,             0.109,            0.0815,            198.40,            182.90,            173.00,            175.40 ],
        ['01-01-2020',            125.90,             0.099,            0.0815,            198.40,            182.90,            173.00,            175.40 ],
        ['01-03-2019',            125.90,             0.099,            0.0815,            191.60,            178.70,            170.35,            172.50 ],
        ['01-01-2019',            123.90,             0.093,            0.0815,            191.60,            178.70,            170.35,            172.50 ],
        ['01-03-2018',            123.90,             0.093,            0.0815,            186.40,            174.80,            168.50,            170.65 ],
        ['01-01-2018',            121.90,             0.086,            0.0815,            186.40,            174.80,            168.50,            170.65 ],
        ['01-03-2017',            121.90,             0.086,            0.0815,            183.90,            172.05,            166.20,            169.25 ],
        ['01-01-2017',            119.90,             0.079,            0.0815,            183.90,            172.05,            166.20,            169.25 ],
        ['01-03-2016',            119.90,             0.079,            0.0815,            180.25,            168.95,            164.10,            168.30 ],
        ['01-01-2016',            118.10,             0.076,            0.0815,            180.25,            168.95,            164.10,            168.30 ],
        ['01-03-2015',            118.10,             0.076,            0.0815,            182.00,            167.45,            162.70,            167.15 ],
        ['01-01-2015',            116.45,             0.072,            0.0815,            182.00,            167.45,            162.70,            167.15 ],
        ['01-03-2014',            116.45,             0.072,            0.0815,            182.85,            166.50,            167.75,            163.55 ],
        ['01-01-2014',            114.95,             0.069,            0.0815,            182.85,            166.50,            167.75,            163.55 ],
        ['01-03-2013',            114.95,             0.069,            0.0815,            180.15,            164.25,            163.15,            162.25 ],
        ['01-01-2013',            113.60,             0.069,            0.0815,            180.15,            164.25,            163.15,            162.25 ],
        ['01-03-2012',            113.60,             0.069,            0.0815,            179.15,            164.65,            159.30,            156.65 ],
        ['01-01-2012',            112.25,             0.069,            0.0800,            179.15,            164.65,            159.30,            156.65 ],
        ['01-03-2011',            112.25,             0.069,            0.0800,            177.80,            163.95,            157.30,            158.15 ]
      ]
    ),

  },

  // Postoverenskomsten
  {
    meta: {
      id:               toOverenskomstId('postoverenskomsten'),
      navn:             'Postoverenskomsten',
      loenmodtagerOrg:  ['3F'],
      arbejdsgiverOrg:  ['Postnord'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: true,
        referenceperiodeLabel: '3 måneder',
      },
    },
    shDageAlmindeligLoenRegel: { shSoOverride: 0 },
    // De fem særlige feriedage er en ret for sig. Fritvalget nævner dem ikke.
    sjetteFerieuge: 'ikkeIndeholdt',
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.
        ['01-03-2024',            136.15,            0.0350,            0.1200 ],
        ['01-03-2023',            131.65,            0.0350,            0.1200 ],
        ['01-03-2022',            127.15,            0.0350,            0.1200 ],
        ['01-03-2021',            124.65,            0.0350,            0.1200 ],
        ['01-03-2020',            122.15,            0.0350,            0.1200 ],
        ['01-03-2019',            119.65,            0.0350,            0.1200 ],
        ['01-03-2018',            117.65,            0.0350,            0.1200 ],
        ['01-03-2017',            115.65,            0.0350,            0.1200 ],
        ['01-03-2016',            113.65,            0.0350,            0.1200 ],
        ['01-03-2015',            111.85,            0.0350,            0.1200 ],
        ['01-03-2014',            110.20,            0.0350,            0.1200 ],
        ['01-03-2013',            108.70,            0.0350,            0.1200 ],
        ['01-03-2012',            107.35,            0.0350,            0.1200 ],
        ['01-03-2011',            106.00,            0.0350,            0.1200 ]
      ]
    ),

  },

  // Serviceoverenskomsten
  {
    meta: {
      id:               toOverenskomstId('serviceoverenskomsten-sba'),
      navn:             'Serviceoverenskomsten (SBA)',
      loenmodtagerOrg:  ['3F'],
      arbejdsgiverOrg:  ['Dansk Industri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: false,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '4 uger',
      },
    },
    // § 34-35: SH-opsparingen på 5,25 % er 3,50 % til søgnehelligdage og 1,75 % til feriefridage.
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: true },
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.
        ['15-03-2027',            172.00,             0.052,            0.1115 ],
        ['15-03-2026',            167.50,             0.052,            0.1115 ],
        ['15-03-2025',            162.75,             0.052,            0.1015 ],
        ['01-03-2024',            151.28,             0.052,            0.1015 ],
        ['01-06-2023',            145.53,             0.052,            0.1015 ],
        ['01-03-2023',            145.53,             0.052,            0.0815 ],
        ['01-03-2022',            139.53,             0.052,            0.0815 ],
        ['01-03-2021',            136.38,             0.052,            0.0815 ],
        ['01-03-2020',            133.18,             0.052,            0.0815 ],
        ['01-03-2019',            129.98,             0.052,            0.0815 ],
        ['01-03-2018',            127.48,             0.052,            0.0815 ],
        ['01-03-2017',            124.98,             0.052,            0.0815 ],
        ['01-03-2016',            122.48,             0.052,            0.0815 ],
        ['01-03-2015',            120.08,             0.052,            0.0815 ],
        ['01-03-2014',            117.83,             0.052,            0.0815 ],
        ['01-03-2013',            115.73,             0.052,            0.0815 ],
        ['01-03-2012',            113.88,             0.052,            0.0815 ],
        ['01-03-2011',            112.28,             0.052,            0.0800 ]
      ]
    ),
  },

  // Transportoverenskomsten (ATL)
  {
    meta: {
      id:               toOverenskomstId('transportoverenskomsten-atl'),
      navn:             'Transportoverenskomsten (ATL)',
      loenmodtagerOrg:  ['3F'],
      arbejdsgiverOrg:  ['Dansk Industri'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'direkte_sats',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: null,
      },
    },
    // § 11, stk. 3: De 6,75 % dækker søgnehelligdage og fem feriefridage.
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: true },
    satser: satserFromTable(
      { fritvalg: 0, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.         │ SFGG
        ['01-03-2027',            164.15,            0.0675,            0.1100,            164.70 ],
        ['01-03-2026',            159.65,            0.0675,            0.1100,            160.53 ],
        ['01-05-2025',            154.90,            0.0675,            0.1100,            156.14 ],
        ['01-03-2025',            154.90,            0.0675,            0.1000,            156.14 ],
        ['01-03-2024',            149.90,            0.0675,            0.1000,            151.52 ],
        ['01-06-2023',            144.15,            0.0675,            0.1000,            146.20 ],
        ['01-03-2023',            144.15,            0.0675,            0.0800,            146.20 ],
        ['01-03-2022',            138.15,            0.0675,            0.0800,            140.65 ],
        ['01-03-2021',            135.00,            0.0675,            0.0800,            137.73 ],
        ['01-03-2020',            131.80,            0.0675,            0.0800,            134.77 ],
        ['01-03-2019',            128.60,            0.0675,            0.0800,            131.81 ],
        ['01-03-2018',            126.10,            0.0675,            0.0800,            129.50 ],
        ['01-03-2017',            123.60,            0.0675,            0.0800,            127.19 ],
        ['01-03-2016',            121.10,            0.0675,            0.0800,            124.88 ],
        ['01-03-2015',            118.70,            0.0675,            0.0800,            122.66 ],
        ['01-03-2014',            116.45,            0.0675,            0.0800,            120.57 ],
        ['01-03-2013',            114.35,            0.0675,            0.0800,            118.63 ],
        ['01-03-2012',            112.50,            0.0675,            0.0800,            116.92 ],
        ['01-03-2011',            110.90,            0.0675,            0.0800,            115.44 ]
      ]
    ),
  },

  // Transportoverenskomsten (DTL)
  {
    meta: {
      id:               toOverenskomstId('transportoverenskomsten-dtl'),
      navn:             'Transportoverenskomsten (DTL)',
      loenmodtagerOrg:  ['3F'],
      arbejdsgiverOrg:  ['DTL-A'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: true,
        model: 'direkte_sats',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: null,
      },
    },
    // § 9, stk. 3: De 6,75 % dækker søgnehelligdage og fem feriefridage.
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: true },
    satser: satserFromTable(
      { fritvalg: 0, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.         │ SFGG
        ['01-03-2027',            164.15,            0.0675,            0.1100,            164.70 ],
        ['01-03-2026',            159.65,            0.0675,            0.1100,            160.53 ],
        ['01-05-2025',            154.90,            0.0675,            0.1100,            156.14 ],
        ['01-03-2025',            154.90,            0.0675,            0.1000,            156.14 ],
        ['01-03-2024',            149.90,            0.0675,            0.1000,            151.52 ],
        ['01-06-2023',            144.15,            0.0675,            0.1000,            146.20 ],
        ['01-03-2023',            144.15,            0.0675,            0.0800,            146.20 ],
        ['01-03-2022',            138.15,            0.0675,            0.0800,            140.65 ],
        ['01-03-2021',            135.00,            0.0675,            0.0800,            137.73 ],
        ['01-03-2020',            131.80,            0.0675,            0.0800,            134.77 ],
        ['01-03-2019',            128.60,            0.0675,            0.0800,            131.81 ],
        ['01-03-2018',            126.10,            0.0675,            0.0800,            129.50 ],
        ['01-03-2017',            123.60,            0.0675,            0.0800,            127.19 ],
        ['01-03-2016',            121.10,            0.0675,            0.0800,            124.88 ],
        ['01-03-2015',            118.70,            0.0675,            0.0800,            122.66 ],
        ['01-03-2014',            116.45,            0.0675,            0.0800,            120.57 ],
        ['01-03-2013',            114.35,            0.0675,            0.0800,            118.63 ],
        ['01-03-2012',            112.50,            0.0675,            0.0800,            116.92 ],
        ['01-03-2011',            110.90,            0.0675,            0.0800,            115.44 ]
      ]
    ),
  },

  // VVS-overenskomsten
  {
    meta: {
      id:               toOverenskomstId('vvs-overenskomsten'),
      navn:             'VVS-overenskomsten',
      loenmodtagerOrg:  ['Dansk Metal'],
      arbejdsgiverOrg:  ['Tekniq'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: false,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '4 uger',
      },
    },
    // SH- og fritvalgsopsparingen indeholder 2,5 % til feriefridage.
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: true },
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.
        ['01-03-2027',            146.85,             0.170,            0.1115 ],
        ['01-03-2026',            143.35,             0.160,            0.1115 ],
        ['01-05-2025',            139.85,             0.150,            0.1115 ],
        ['01-03-2024',            136.10,             0.150,            0.1015 ],
        ['01-06-2023',            131.60,             0.140,            0.1015 ],
        ['01-03-2023',            131.60,             0.140,            0.0815 ],
        ['01-03-2022',            127.10,             0.130,            0.0815 ],
        ['01-03-2021',            124.60,             0.120,            0.0815 ],
        ['01-03-2020',            122.10,             0.110,            0.0815 ],
        ['01-03-2019',            119.60,             0.100,            0.0815 ],
        ['01-03-2018',            117.60,             0.094,            0.0815 ],
        ['01-03-2017',            115.60,             0.087,            0.0815 ],
        ['01-03-2016',            113.60,             0.080,            0.0815 ],
        ['01-03-2015',            111.80,             0.077,            0.0815 ],
        ['01-03-2014',            110.15,             0.073,            0.0815 ]
      ]
    ),
  },

];

/**
 * Katalogpayloaden omfatter både private og offentlige overenskomster. De offentlige
 * tillægssatser må ikke golden-låses indirekte gennem løntabellerne, fordi de er en
 * selvstændig beregningskilde og ellers kan ændres uden at katalogets fingerprint reagerer.
 */
export const overenskomstBeregningsdata = Object.freeze({
  privateOverenskomster: overenskomster,
  offentligeOverenskomster,
  offentligeOverenskomstSatser,
});

const overenskomstById = new Map<OverenskomstId, Overenskomst>();
for (const overenskomst of overenskomster) {
  if (overenskomstById.has(overenskomst.meta.id)) {
    throw new Error(`Duplicate overenskomst-ID: "${overenskomst.meta.id}"`);
  }
  overenskomstById.set(overenskomst.meta.id, overenskomst);
}

const offentligOverenskomstTypeById = new Map<OverenskomstId, OffentligOverenskomstType>();
for (const offentligMeta of offentligeOverenskomster) {
  if (offentligOverenskomstTypeById.has(offentligMeta.id)) {
    throw new Error(`Duplicate offentlig overenskomst-ID: "${offentligMeta.id}"`);
  }
  offentligOverenskomstTypeById.set(offentligMeta.id, offentligMeta.offentligType);
}

const offentligOverenskomstSatserById = new Map<OverenskomstId, OffentligOverenskomstSatser>();
const offentligOverenskomstIds = new Set(offentligeOverenskomster.map((meta) => meta.id));
for (const entry of offentligeOverenskomstSatser) {
  if (!offentligOverenskomstIds.has(entry.id)) {
    throw new Error(`Offentlig overenskomst-satser refererer ukendt ID: "${entry.id}"`);
  }
  if (offentligOverenskomstSatserById.has(entry.id)) {
    throw new Error(`Duplicate offentlig overenskomst-satser-ID: "${entry.id}"`);
  }
  offentligOverenskomstSatserById.set(entry.id, entry);
}

const overenskomstMetaById = new Map<OverenskomstId, OverenskomstMeta>();
const registerMeta = (meta: OverenskomstMeta, source: string): void => {
  if (overenskomstMetaById.has(meta.id)) {
    throw new Error(`Duplicate overenskomst-meta (${source}): "${meta.id}"`);
  }
  overenskomstMetaById.set(meta.id, meta);
};
overenskomster.forEach((ok) => registerMeta(ok.meta, 'standard'));
offentligeOverenskomster.forEach((meta) => registerMeta(meta, 'offentlig'));

const overenskomstMetaSortedByNavn: ReadonlyArray<OverenskomstMeta> = (() => {
  const collator = new Intl.Collator('da-DK', { usage: 'sort', sensitivity: 'base', numeric: true });
  return Array.from(overenskomstMetaById.values())
    .slice()
    .sort((a, b) => {
      const byName = collator.compare(a.navn, b.navn);
      if (byName !== 0) return byName;
      return collator.compare(a.id as string, b.id as string);
    });
})();

const hasDirekteSfggSats = (satser: ReadonlyArray<OverenskomstPeriodeSats>): boolean =>
  satser.some((sats) =>
    [sats.sfgg, sats.sfggFaglKbh, sats.sfggFaglProv, sats.sfggUfaglKbh, sats.sfggUfaglProv]
      .some((value) => value !== null)
  );

const hasDifferentieretSfggSats = (satser: ReadonlyArray<OverenskomstPeriodeSats>): boolean =>
  satser.some((sats) =>
    [sats.sfggFaglKbh, sats.sfggFaglProv, sats.sfggUfaglKbh, sats.sfggUfaglProv]
      .some((value) => value !== null)
  );

const inferFravigerFerielovFromPolicy = (policy: OverenskomstSfggPolicy): boolean =>
  policy.model === 'direkte_sats'
  || policy.bortfalderUnderArbejdsgiverbetaltSygeloen
  || (policy.referenceperiodeLabel !== null && policy.referenceperiodeLabel !== '4 uger');

/**
 * Fail-closed dæknings-guard for en overenskomsts SFGG-policy (SFGG-redesign S5, guardrail G8).
 *
 * SFGG-fravigelsen er en eksplicit boolean pr. overenskomst – aldrig en dynamisk formel – og
 * `sfggPolicy` er et obligatorisk felt på `OverenskomstMeta`, så en manglende policy er en
 * compile-fejl. Denne guard håndhæver dertil ved modul-load, at den deklarerede policy er
 * *internt konsistent* (fravigelse følger af model/bortfald/referenceperiode) og *matcher
 * satsdata* (direkte-sats-model ⇔ der findes direkte SFGG-satser; differentiering ⇔ der findes
 * differentierede satser). En selvmodsigende policy ville ellers vælge forkert SFGG-spor uden
 * at fejle.
 *
 * Kaldes ved modul-load for både private og offentlige overenskomster (nedenfor). Eksporteret
 * så vacuous-pass-værnet i `overenskomstRates.test.ts` kan bevise, at guarden faktisk kaster på
 * hver klasse af inkonsistens (og ikke stiltiende passerer alt).
 */
export const assertValidSfggPolicy = (
  meta: OverenskomstMeta,
  satser?: ReadonlyArray<OverenskomstPeriodeSats>
): void => {
  const { sfggPolicy } = meta;

  if (inferFravigerFerielovFromPolicy(sfggPolicy) !== sfggPolicy.fravigerFerielov) {
    throw new Error(`Ugyldig SFGG-policy for overenskomst: "${meta.id}"`);
  }

  if (sfggPolicy.model === 'direkte_sats' && sfggPolicy.referenceperiodeLabel !== null) {
    throw new Error(`Direkte SFGG-sats må ikke have referenceperiode på overenskomst: "${meta.id}"`);
  }

  if (sfggPolicy.model === 'ferielov' && sfggPolicy.referenceperiodeLabel === null) {
    throw new Error(`Ferielovsmodel skal have referenceperiode på overenskomst: "${meta.id}"`);
  }

  if (!satser) return;

  if (hasDirekteSfggSats(satser) !== (sfggPolicy.model === 'direkte_sats')) {
    throw new Error(`SFGG-model matcher ikke satsdata for overenskomst: "${meta.id}"`);
  }

  if (hasDifferentieretSfggSats(satser) !== sfggPolicy.direkteSatsErDifferentieret) {
    throw new Error(`SFGG-differentiering matcher ikke satsdata for overenskomst: "${meta.id}"`);
  }
};

overenskomster.forEach((overenskomst) => assertValidSfggPolicy(overenskomst.meta, overenskomst.satser));
offentligeOverenskomster.forEach((meta) =>
  assertValidSfggPolicy(meta, offentligOverenskomstSatserById.get(meta.id)?.satser)
);

/**
 * Integritets-guard for en overenskomsts satsserie (fail-closed ved ægte datafejl).
 *
 * `getSatserForDatoFromList` returnerer den FØRSTE sats i array-rækkefølge hvor
 * `fraDato ≤ dato` – dvs. den forudsætter strengt nyeste-først sortering for at
 * carry-forwarde den korrekte (nyeste gældende) sats. En mis-sorteret serie ville få
 * opslaget til at returnere en ældre sats for en dato, hvor en nyere gælder → tavs
 * forkert regulering. Desuden udleder `getReguleringsDatoIntervalForOverenskomst`
 * dæknings-intervallet positionelt via `resolveSeriesCoverageInterval` med
 * `OVERENSKOMST_SERIE_ORDER` – samme retning som denne guard håndhæver – og det gater S1/S6
 * i række-laget. Vi håndhæver derfor ved kilden: ikke-tom serie, strengt nyeste-først
 * (faldende), og unikke, parsbare datoer.
 *
 * Tal-neutral for eksisterende data (alle serier er nyeste-først i dag) og fyrer kun
 * ved en faktisk datafejl.
 */
export const assertOverenskomstSatserNyesteFoerst = (
  satser: ReadonlyArray<OverenskomstPeriodeSats>,
  id: OverenskomstId
): void => {
  if (satser.length === 0) {
    throw new Error(`Overenskomst "${id}": satsserien er tom`);
  }
  assertStrictlyMonotonicByDanishDate(satser, {
    getDato: (sats) => sats.fraDato,
    order: OVERENSKOMST_SERIE_ORDER,
    label: `Overenskomst "${id}"`,
  });
};

overenskomster.forEach((overenskomst) =>
  assertOverenskomstSatserNyesteFoerst(overenskomst.satser, overenskomst.meta.id)
);

/**
 * En privat overenskomst skal fastsætte alle tre tillæg i hver satsperiode. Et null betyder «brugeren
 * angiver selv satsen» og åbner feltet for egen indtastning – men en privat overenskomst dikterer, hvilke
 * tillæg der gives, og brugeren må ikke kunne tilføje andre. Et tillæg, overenskomsten ikke giver,
 * skrives derfor som 0.
 */
export const assertPrivatOverenskomstFastsaetterTillaeg = (overenskomst: Overenskomst): void => {
  if (overenskomst.shDageAlmindeligLoenRegel?.shSoOverride === null) {
    throw new Error(`Overenskomst "${overenskomst.meta.id}": SH-dage-reglen må ikke fjerne SH/SO-satsen (null) for en privat overenskomst`);
  }
  for (const sats of overenskomst.satser) {
    if (sats.shSoSats === null || sats.fritvalg === null || sats.agPension === null) {
      throw new Error(
        `Overenskomst "${overenskomst.meta.id}" (${sats.fraDato}): en privat overenskomst skal fastsætte SH/SO, fritvalg og AG-pension – skriv 0 for et tillæg, den ikke giver`
      );
    }
  }
};
overenskomster.forEach(assertPrivatOverenskomstFastsaetterTillaeg);

/**
 * Siges 6. ferieuge at være indeholdt i en sats, skal satsen være der i hver periode – også efter SH-dage-reglen, når
 * den skal gælde dér. Ellers ville de 2,5 % udgå af feriegodtgørelsen uden at være betalt et andet sted.
 */
export const assertSjetteFerieugeFindesISatserne = (overenskomst: Overenskomst): void => {
  const { sjetteFerieuge, shDageAlmindeligLoenRegel: regel, meta, satser } = overenskomst;
  if (sjetteFerieuge === 'ikkeIndeholdt') return;
  const { indeholdtI, ogsaaVedAlmindeligLoenPaaShDage } = sjetteFerieuge;
  if (!ogsaaVedAlmindeligLoenPaaShDage && regel === undefined) {
    throw new Error(`Overenskomst "${meta.id}": 6. ferieuge kan kun udgå ved almindelig løn på SH-dage, når satsen nedsættes dér`);
  }
  for (const raa of satser) {
    const sats = ogsaaVedAlmindeligLoenPaaShDage && regel !== undefined ? applyShDageAlmindeligLoenRegel(raa, regel) : raa;
    const vaerdi = indeholdtI === 'fritvalg' ? sats.fritvalg
      : indeholdtI === 'shSo' ? sats.shSoSats
        : Math.max(sats.fritvalg ?? 0, sats.shSoSats ?? 0);
    if (!vaerdi) {
      throw new Error(`Overenskomst "${meta.id}" (${raa.fraDato}): 6. ferieuge kan ikke være indeholdt i en sats på 0 %`);
    }
  }
};
offentligeOverenskomstSatser.forEach((entry) =>
  assertOverenskomstSatserNyesteFoerst(entry.satser, entry.id)
);

// ===== OPSLAGS-FUNKTIONER =====

/**
 * Find overenskomst ud fra ID
 */
export const getOverenskomst = (id: OverenskomstId): Overenskomst | undefined => {
  const ref = resolveOverenskomstRefFromString(id as string);
  if (!ref) return undefined;
  return overenskomstById.get(ref.baseId);
};

/**
 * Find overenskomst-metadata ud fra et (evt. uvalideret) ID.
 *
 * Bruges typisk til UI label-opslag, hvor ID'et kommer fra persisted state
 * (og derfor ikke nødvendigvis er type-branded som OverenskomstId).
 */
export const getOverenskomstMetaById = (id: string): OverenskomstMeta | undefined => {
  const ref = resolveOverenskomstRefFromString(id);
  if (!ref) return undefined;
  return overenskomstMetaById.get(ref.baseId);
};

/**
 * Overenskomstens KANONISKE etiket: navn efterfulgt af de to overenskomstparter.
 *
 * Ét sandt sted for formlen `navn (lønmodtagerpart / arbejdsgiverpart)`, så samme overenskomst hedder det
 * samme i dropdowns, viewmodeller, reguleringsdefinitionen og dokumenterne. Bevidst valg: navn OG parter,
 * alle steder. Skriv aldrig formlen i hånden.
 *
 * Kun den FØRSTE part pr. side vises, selv om begge lister kan have flere. Det er bevidst – etiketten skal
 * være læsbar i en dropdown og på en dokumentlinje, ikke udtømmende.
 *
 * `fallback` er teksten for et tomt/manglende ID. De to eksisterende ordlyde bevares, fordi de betyder
 * forskellige ting: `'-'` i et dokument, hvor feltet ikke er udfyldt, og `'Ingen valgt'` i en UI-flade,
 * hvor brugeren aktivt skal vælge. Et UKENDT ID falder altid tilbage til ID'et selv, så en fejl i data
 * viser sig frem for at blive skjult bag en pæn tom streg.
 */
export const resolveOverenskomstDisplay = (
  id: string | undefined,
  fallback: string = '-'
): string => {
  const trimmed = id?.trim();
  if (!trimmed) return fallback;
  const meta = getOverenskomstMetaById(trimmed);
  if (!meta) return trimmed;
  return formatOverenskomstMetaDisplay(meta);
};

/**
 * Som {@link resolveOverenskomstDisplay}, men for en metadata-post, kaldsstedet ALLEREDE har.
 *
 * Findes for dropdown-listerne, der itererer over `OverenskomstMeta` og derfor ville skulle slå deres egen
 * post op igen via dens ID for at bruge den anden funktion.
 */
export const formatOverenskomstMetaDisplay = (meta: OverenskomstMeta): string => {
  const loenPart = meta.loenmodtagerOrg[0] || '';
  const arbPart = meta.arbejdsgiverOrg[0] || '';
  return `${meta.navn} (${loenPart} / ${arbPart})`;
};

/**
 * Lønpakkens enhed: enheden for den grundløn, et kronetillæg (forhøjet grundløn, anciennitetstillæg)
 * lægges til og derfor skal regnes om til.
 *
 * - Offentlig overenskomst (KL/RLTN): «Ansættelse» – løntrinssatsen er en månedsløn eller en timeløn.
 * - Privat overenskomst: overenskomstens egen `grundloenAngivetPer`; `offentligLoenType` bruges ikke.
 *
 * TAF-beregningsenheden indgår bevidst ikke. Den beskriver, hvordan TAF-grundlaget tælles, ikke hvilken
 * enhed satsen har; brugt her ville den give forkerte reguleringer.
 * Parameteren er påkrævet, så hvert
 * kaldested tager stilling til ansættelsens løntype.
 */
export const getGrundloenAngivetPerForOverenskomst = (
  rawId: string,
  offentligLoenType: OffentligLoenType | undefined
): GrundloenAngivetPer | undefined => {
  const meta = getOverenskomstMetaById(rawId);
  if (!meta) return undefined;

  const offentligType = getOffentligOverenskomstTypeById(rawId);
  if (offentligType === 'KL' || offentligType === 'RLTN') {
    return resolveOffentligLoenEnhed(offentligLoenType);
  }

  return meta.grundloenAngivetPer;
};

/**
 * Filtrer overenskomster efter organisation
 *
 * Returnerer alle overenskomster hvor den givne organisation er part
 * (enten som lønmodtager- eller arbejdsgiverorganisation)
 */
export const getOverenskomsterByOrg = (
  loenmodtagerOrg?: string,
  arbejdsgiverOrg?: string
): ReadonlyArray<OverenskomstMeta> => {
  return overenskomstMetaSortedByNavn
    .filter((meta) => {
      const matchLoenmodtager = !loenmodtagerOrg || meta.loenmodtagerOrg.includes(loenmodtagerOrg);
      const matchArbejdsgiver = !arbejdsgiverOrg || meta.arbejdsgiverOrg.includes(arbejdsgiverOrg);
      return matchLoenmodtager && matchArbejdsgiver;
    });
};

/**
 * Hent alle unikke lønmodtagerorganisationer
 */
export const getAlleLoenmodtagerOrg = (): ReadonlyArray<string> => {
  const orgs = new Set<string>();
  overenskomstMetaSortedByNavn.forEach((meta) => {
    meta.loenmodtagerOrg.forEach((org) => orgs.add(org));
  });
  return Array.from(orgs).sort();
};

/**
 * Hent alle unikke arbejdsgiverorganisationer
 */
export const getAlleArbejdsgiverOrg = (): ReadonlyArray<string> => {
  const orgs = new Set<string>();
  overenskomstMetaSortedByNavn.forEach((meta) => {
    meta.arbejdsgiverOrg.forEach((org) => orgs.add(org));
  });
  return Array.from(orgs).sort();
};

/**
 * Valgmængden til en organisationsdropdown, udvidet med den gemte værdi, når organisationen ikke (længere) findes
 * i overenskomstdataene – fx efter en omdøbning, læst fra en ældre `.eo` eller fra programindstillingerne.
 *
 * Uden den udvidelse kastede dropdownen i udvikling («value findes ikke blandt options») og stod i produktion låst
 * med en rød ring, så brugeren ikke kunne nulstille filteret. Værdien vises som den er; intet ændres tavst.
 */
export const withGemtOrganisation = (
  orgs: ReadonlyArray<string>,
  gemt: string | undefined,
  ...uiSentinels: readonly string[]
): ReadonlyArray<string> =>
  gemt === undefined || orgs.includes(gemt) || uiSentinels.includes(gemt) ? orgs : [...orgs, gemt];

export const getOffentligOverenskomstTypeById = (rawId: string): OffentligOverenskomstType | undefined => {
  const ref = resolveOverenskomstRefFromString(rawId);
  if (!ref) return undefined;
  return offentligOverenskomstTypeById.get(ref.baseId);
};

export const HK_KL_FRITVALG_VIA_PENSION_TEKST =
  'På HK/KL-overenskomstens område sker fritvalgsopsparing gennem et tilsvarende fradrag i pensionsbidraget.';

/** OK26-tillægget oven i pensionsbidraget; følger fritvalgskolonnens rækker 01-04-2027 og 01-01-2028. */
export const HK_KL_FRITVALGSTILLAEG_OK26_TEKST =
  'Fra den 1. april 2027 ydes desuden et fritvalgstillæg ud over pensionsbidraget på 1,12 % frem til den '
  + '31. december 2027 og derefter et fritvalgsbidrag på 1,08 %.';

type ReguleringsNote = Readonly<{
  tekst: string;
  /** Tilføjes, når reguleringen rækker ind i perioden fra `fraIso`. */
  tillaeg?: Readonly<{ fraIso: string; tekst: string }>;
}>;

const reguleringsNoteByOverenskomstId: ReadonlyMap<OverenskomstId, ReguleringsNote> = new Map([
  [toOverenskomstId('hk-kl-administration-it'), {
    tekst: HK_KL_FRITVALG_VIA_PENSION_TEKST,
    tillaeg: { fraIso: '2027-04-01', tekst: HK_KL_FRITVALGSTILLAEG_OK26_TEKST },
  }],
]);

/**
 * Erstatningsopgørelsens forklarende tekst, når overenskomsten er reguleringsgrundlag; ellers `undefined`.
 * `sidsteIso` er den seneste dato, reguleringen dækker (ISO); tillægsteksten medtages kun, når den rækker
 * ind i tillæggets periode.
 */
export const getOverenskomstReguleringsNote = (
  rawId: string | undefined,
  sidsteIso: string
): string | undefined => {
  const ref = rawId === undefined ? undefined : resolveOverenskomstRefFromString(rawId);
  const note = ref ? reguleringsNoteByOverenskomstId.get(ref.baseId) : undefined;
  if (!note) return undefined;
  return note.tillaeg && sidsteIso >= note.tillaeg.fraIso ? `${note.tekst} ${note.tillaeg.tekst}` : note.tekst;
};

export const getOverenskomstSfggPolicy = (rawId: string): OverenskomstSfggPolicy | undefined => {
  const ref = resolveOverenskomstRefFromString(rawId);
  if (!ref) return undefined;
  return overenskomstMetaById.get(ref.baseId)?.sfggPolicy;
};

export const isOffentligOverenskomstId = (rawId: string): boolean =>
  Boolean(getOffentligOverenskomstTypeById(rawId));

const getOffentligTillaegsSatserForAlmindeligLoenPaaShDage = (
  entry: OffentligOverenskomstSatser,
  applyRule: boolean
): ReadonlyArray<OverenskomstPeriodeSats> => {
  if (!applyRule) return entry.satser;
  const regel = entry.shDageAlmindeligLoenRegel;
  if (!regel) return entry.satser;
  return entry.satser.map((sats) => applyShDageAlmindeligLoenRegel(sats, regel));
};

export const getOffentligTillaegsSatserForDato = (
  rawId: string,
  dato: DanishDateString,
  applyAlmindeligLoenPaaShDageRegel = false
): OverenskomstPeriodeSats | undefined => {
  const ref = resolveOverenskomstRefFromString(rawId);
  if (!ref) return undefined;

  const entry = offentligOverenskomstSatserById.get(ref.baseId);
  if (!entry) return undefined;

  const satser = getOffentligTillaegsSatserForAlmindeligLoenPaaShDage(entry, applyAlmindeligLoenPaaShDageRegel);
  return getSatserForDatoFromList(satser, dato);
};

export const getOffentligTillaegsSatserForPeriode = (
  rawId: string,
  fraDato: DanishDateString,
  tilDato: DanishDateString,
  applyAlmindeligLoenPaaShDageRegel = false
): ReadonlyArray<OverenskomstPeriodeSats> => {
  const ref = resolveOverenskomstRefFromString(rawId);
  if (!ref) return [];

  const entry = offentligOverenskomstSatserById.get(ref.baseId);
  if (!entry) return [];

  const satser = getOffentligTillaegsSatserForAlmindeligLoenPaaShDage(entry, applyAlmindeligLoenPaaShDageRegel);
  return getSatserForPeriodeFromList(satser, fraDato, tilDato);
};

/**
 * Find gaeldende satser for en given dato
 *
 * Returnerer den nyeste satsperiode der er gaeldende på den givne dato
 */
const getSatserForDatoFromList = (
  satser: ReadonlyArray<OverenskomstPeriodeSats>,
  dato: DanishDateString
): OverenskomstPeriodeSats | undefined => {
  const targetDate = danishDateToComparableNumber(dato);

  // Find nyeste sats hvor fraDato <= dato
  for (const sats of satser) {
    if (danishDateToComparableNumber(sats.fraDato) <= targetDate) {
      return sats;
    }
  }

  return undefined;
};

const getSatserForPeriodeFromList = (
  satser: ReadonlyArray<OverenskomstPeriodeSats>,
  fraDato: DanishDateString,
  tilDato: DanishDateString
): ReadonlyArray<OverenskomstPeriodeSats> => {
  const startDate = danishDateToComparableNumber(fraDato);
  const endDate = danishDateToComparableNumber(tilDato);
  if (startDate > endDate) return [];

  const relevanteFraDato = new Set<DanishDateString>();

  const satsVedStart = getSatserForDatoFromList(satser, fraDato);
  if (satsVedStart) {
    relevanteFraDato.add(satsVedStart.fraDato);
  }

  for (const sats of satser) {
    const satsDato = danishDateToComparableNumber(sats.fraDato);
    if (satsDato > startDate && satsDato <= endDate) {
      relevanteFraDato.add(sats.fraDato);
    }
  }

  // Bevar sortering (nyeste foerst) ved at filtrere i original raekkefolge
  return satser.filter((sats) => relevanteFraDato.has(sats.fraDato));
};

const applyShDageAlmindeligLoenRegel = (
  sats: OverenskomstPeriodeSats,
  regel: ShDageAlmindeligLoenRegel
): OverenskomstPeriodeSats => {
  let shSoSats = sats.shSoSats;
  if (regel.shSoOverride !== undefined) {
    // null er en bevidst "ingen autoritativ sats"-override og bevarer feltets null-semantik.
    shSoSats = regel.shSoOverride === null ? null : Math.max(0, regel.shSoOverride);
  } else if (regel.shSoDelta !== undefined && shSoSats !== null) {
    shSoSats = Math.max(0, shSoSats + regel.shSoDelta);
  }

  let fritvalg = sats.fritvalg;
  if (regel.fritvalgDelta !== undefined && fritvalg !== null) {
    fritvalg = Math.max(0, fritvalg + regel.fritvalgDelta);
  }

  if (shSoSats === sats.shSoSats && fritvalg === sats.fritvalg) {
    return sats;
  }

  return { ...sats, shSoSats, fritvalg };
};

overenskomster.forEach(assertSjetteFerieugeFindesISatserne);

/** Satsen, som 6. ferieuge er en del af. `undefined`, når den ikke er indeholdt, og for offentlige og ukendte overenskomster. */
export const getSatsMedSjetteFerieuge = (
  rawId: string,
  almindeligLoenPaaShDage: boolean,
): SatsMedSjetteFerieuge | undefined => {
  const ref = resolveOverenskomstRefFromString(rawId);
  const sjetteFerieuge = ref ? overenskomstById.get(ref.baseId)?.sjetteFerieuge : undefined;
  if (sjetteFerieuge === undefined || sjetteFerieuge === 'ikkeIndeholdt') return undefined;
  return almindeligLoenPaaShDage && !sjetteFerieuge.ogsaaVedAlmindeligLoenPaaShDage ? undefined : sjetteFerieuge.indeholdtI;
};

const getSatserForAlmindeligLoenPaaShDage = (
  overenskomst: Overenskomst,
  applyRule: boolean
): ReadonlyArray<OverenskomstPeriodeSats> => {
  if (!applyRule) return overenskomst.satser;
  const regel = overenskomst.shDageAlmindeligLoenRegel;
  if (!regel) return overenskomst.satser;
  return overenskomst.satser.map((sats) => applyShDageAlmindeligLoenRegel(sats, regel));
};

export const resolveOverenskomstRef = (rawId: string): OverenskomstRef | undefined =>
  resolveOverenskomstRefFromString(rawId);

/**
 * Datoen for en PRIVAT overenskomsts første satsperiode – før den har programmet ingen satser for
 * overenskomsten. `undefined` for en offentlig eller ukendt overenskomst.
 */
export const getFoersteSatsDatoForPrivatOverenskomst = (rawId: string): DanishDateString | undefined => {
  const ref = resolveOverenskomstRefFromString(rawId);
  if (!ref || offentligOverenskomstTypeById.has(ref.baseId)) return undefined;
  const satser = overenskomstById.get(ref.baseId)?.satser;
  return satser?.[satser.length - 1]?.fraDato;
};

export const getReguleringsDatoIntervalForOverenskomst = (rawId: string): ReguleringsDatoInterval | undefined => {
  const ref = resolveOverenskomstRefFromString(rawId);
  if (!ref) return undefined;

  const offentligType = offentligOverenskomstTypeById.get(ref.baseId);
  if (offentligType) {
    return getReguleringsDatoIntervalForOffentligLoen(offentligType);
  }

  const overenskomst = overenskomstById.get(ref.baseId);
  if (!overenskomst) return undefined;

  // Privat overenskomst dækker 12 måneder frem fra den nyeste sats' startdato
  // (kanonisk "+N mdr − 1 dag"-aritmetik, delt med de øvrige reguleringsdato-intervaller).
  return resolveSeriesCoverageInterval({
    series: overenskomst.satser,
    getDato: (sats) => sats.fraDato,
    order: OVERENSKOMST_SERIE_ORDER,
    periodeMaaneder: 12,
  });
};
type GetEffektiveSatserForDatoArgs = Readonly<{
  overenskomstId: OverenskomstId;
  dato: DanishDateString;
  applyAlmindeligLoenPaaShDageRegel: boolean;
}>;

export const getEffektiveSatserForDato = (
  args: GetEffektiveSatserForDatoArgs
): OverenskomstPeriodeSats | undefined => {
  // Domænebeslutning: Manglende sats for en given dato er forventet i nogle
  // overenskomster og behandles derfor ikke som fejl her.
  // Kaldende kode skal håndtere undefined eksplicit.
  if (getOffentligOverenskomstTypeById(args.overenskomstId as string)) {
    throw new Error('Offentlig overenskomst har ikke standard-satser. Brug offentligt lønopslag.');
  }
  const overenskomst = getOverenskomst(args.overenskomstId);
  if (!overenskomst) return undefined;

  const satser = getSatserForAlmindeligLoenPaaShDage(overenskomst, args.applyAlmindeligLoenPaaShDageRegel);
  return getSatserForDatoFromList(satser, args.dato);
};

type GetEffektiveSatserForPeriodeArgs = Readonly<{
  overenskomstId: OverenskomstId;
  fraDato: DanishDateString;
  tilDato: DanishDateString;
  applyAlmindeligLoenPaaShDageRegel: boolean;
}>;

export const getEffektiveSatserForPeriode = (
  args: GetEffektiveSatserForPeriodeArgs
): ReadonlyArray<OverenskomstPeriodeSats> => {
  // Domænebeslutning: En periode kan lovligt give tomt resultat, hvis der ikke
  // findes satser i hele intervallet for den valgte overenskomst.
  if (getOffentligOverenskomstTypeById(args.overenskomstId as string)) {
    throw new Error('Offentlig overenskomst har ikke standard-satser. Brug offentligt lønopslag.');
  }
  const overenskomst = getOverenskomst(args.overenskomstId);
  if (!overenskomst) return [];

  const satser = getSatserForAlmindeligLoenPaaShDage(overenskomst, args.applyAlmindeligLoenPaaShDageRegel);
  return getSatserForPeriodeFromList(satser, args.fraDato, args.tilDato);
};
