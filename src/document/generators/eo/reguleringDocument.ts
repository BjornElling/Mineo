/**
 * PDF Generator for Regulering
 *
 * Genererer PDF-dokument med reguleringssatser for overenskomst/statistik
 */

import { buildStamdataBrevhovedData, defineDocument } from '../documentGeneratorSetup';
import { type ColumnSpec, type RowSpec, type TableSpec } from '../../layout/tableSpec';
import { formatAsAmount, formatCurrency } from '../../../utils/formatUtils';
import { parseDanishDate, formatDanishDate, createDate } from '../../../utils/dateUtils';
import { roundByMethod } from '../../../utils/rounding';
import { resolveAslAarsloensmaksimumForAar } from '../../../domain/satser/aslAarsloensmaksimum';
import {
  formatAmount2,
  formatAnciennitetConversion,
  formatPercentFixed2,
  isAslStatistikModel,
  resolveStatistikModelId,
} from '../../../domain/erstatningsopgoerelse/helpers/eoSharedUtils';
import {
  formatOverenskomstAmount,
  formatOverenskomstPercent,
} from '../../../domain/erstatningsopgoerelse/helpers/eoSharedUtils';
import {
  getEffektiveSatserForPeriode,
  getOverenskomst,
  getOffentligOverenskomstTypeById,
  resolveOverenskomstRef,
  type OverenskomstId,
} from '../../../data/overenskomstRates';
import { getOffentligLoenForPeriode } from '../../../data/offentligLoenLookup';
import {
  resolveOffentligLoenEnhed,
  resolveOffentligLoenTypeFromLabel,
  toLoentrin,
  type Loengruppe,
} from '../../../data/offentligLoenTypes';
import {
  getStatistiskLoenudvikling,
  type StatistiskLoenudviklingId,
} from '../../../data/statistiskeRates';
import { danishDateToComparableNumber, danishToISO, isoToDanish, type DanishDateString, type ISODateString } from '../../../types/branded';
import { getDayBeforeIso } from '../../../utils/isoDateHelpers';
import { EGNE_LOENTRIN_DOKUMENTTEKST } from '../../../domain/loen/offentligeLoentekster';
import {
  harEgneLoentrin,
  resolveOffentligeSkaeringsdatoer,
  resolvePensionOgFritvalg,
  type OffentligeSatsvalg,
  type OffentligLoenejer,
} from '../../../domain/loen/offentligeYdelserForSag';
import type { DocumentCommonOptions } from '../../layout/documentOptions';
import { resolveDocumentArtifactFileName, sanitizeFilenamePart } from '../../layout/documentFormatUtils';
import type { DocumentDownloadFormat } from '../../documentFormat';
import { ILON12_DISCONTINUED_NOTE } from '../../../data/statistikNotes';

type ReguleringDocumentParams = Readonly<{
  overenskomstLabel: string;
  loenudviklingBasis: 'Overenskomst' | 'Statistik';
  overenskomstId: string | undefined;
  statistikModelLabel: string | undefined;
  interval: Readonly<{ fraDato: DanishDateString; tilDato: DanishDateString }>;
  applyAlmindeligLoenPaaShDageRegel: boolean;
  offentligLoenType?: string;
  offentligLoenTrin?: number;
  offentligLoenGruppe?: number;
  /** Uden valgene vises overenskomstens forhåndsvalgte satser for månedslønnede. */
  offentligeSatsvalg?: OffentligeSatsvalg;
  offentligLoenEkstraGrundloen?: number;
  offentligLoenEkstraGrundloenAngivesPer?: 'Time' | 'Måned';
}> &
  DocumentCommonOptions;

type TableColumn = Readonly<{
  header: string;
}>;

export const buildReguleringDocumentFilename = (params: Readonly<{
  loenudviklingBasis: 'Overenskomst' | 'Statistik';
  valgtLabel: string;
  interval: Readonly<{ fraDato: DanishDateString; tilDato: DanishDateString }>;
  journalnr?: string;
  format?: DocumentDownloadFormat;
}>): string => {
  const basisTekst = params.loenudviklingBasis === 'Statistik' ? 'Statistik' : 'Overenskomst';
  const labelPart = sanitizeFilenamePart(params.valgtLabel);
  const intervalPart = sanitizeFilenamePart(`${params.interval.fraDato} til ${params.interval.tilDato}`);
  return resolveDocumentArtifactFileName(
    `Regulering - ${basisTekst} - ${labelPart} (${intervalPart})`,
    false,
    params.journalnr,
    params.format ?? 'pdf'
  );
};

const resolveOffentligLoenInfoLine = (params: Readonly<{
  overenskomstId: string | undefined;
  loenTrin: number | undefined;
  loenGruppe: number | undefined;
}>): string | null => {
  const { overenskomstId, loenTrin, loenGruppe } = params;
  if (!overenskomstId) return null;
  const offentligType = getOffentligOverenskomstTypeById(overenskomstId);
  if (!offentligType) return null;
  if (typeof loenTrin !== 'number' || typeof loenGruppe !== 'number') return null;
  if (loenGruppe < 0 || loenGruppe > 4) return null;
  try {
    const loentrin = toLoentrin(loenTrin);
    const loentrinDisplay = loentrin === '55+' ? loentrin : String(loentrin);
    return `Løntrin ${loentrinDisplay}, Gruppe ${loenGruppe}`;
  } catch {
    return null;
  }
};

const resolveOffentligLoenEkstraGrundloenTekst = (params: Readonly<{
  overenskomstId: string | undefined;
  offentligLoenType: string | undefined;
  offentligLoenEkstraGrundloen: number | undefined;
  offentligLoenEkstraGrundloenAngivesPer: 'Time' | 'Måned' | undefined;
}>): string | null => {
  const { overenskomstId, offentligLoenType, offentligLoenEkstraGrundloen } = params;
  if (!overenskomstId) return null;
  if (!getOffentligOverenskomstTypeById(overenskomstId)) return null;
  if (typeof offentligLoenEkstraGrundloen !== 'number' || !Number.isFinite(offentligLoenEkstraGrundloen)) return null;
  if (offentligLoenEkstraGrundloen <= 0) return null;

  // Samme tekst som bilaget: beløbet i sin angivne enhed og omregningen til «Ansættelse»-enheden,
  // når de afviger. Schemaets default er 'Måned', så `?? 'Måned'` er kun defensivt.
  return formatAnciennitetConversion(
    offentligLoenEkstraGrundloen,
    params.offentligLoenEkstraGrundloenAngivesPer ?? 'Måned',
    resolveOffentligLoenEnhed(resolveOffentligLoenTypeFromLabel(offentligLoenType)),
    formatAmount2
  ).displayText;
};

/**
 * Satsdokumenterne («Regulering», «KRL Satstabeller», «KL-lønaftaler») skrives alle ældste først, som
 * bilagene i øvrigt. Sorteres eksplicit, fordi kilderne ikke er enige om rækkefølgen.
 */
const sortChronologically = <T>(items: ReadonlyArray<T>, dato: (item: T) => DanishDateString): T[] =>
  [...items].sort((a, b) => danishDateToComparableNumber(dato(a)) - danishDateToComparableNumber(dato(b)));

const resolveStatistikModelIdFromLabel = (
  label: string
): StatistiskLoenudviklingId | undefined => resolveStatistikModelId(label);

const formatIndexValue = (value: number): string => {
  return formatAsAmount(roundByMethod(value, 1, 'halfAwayFromZero'), 1);
};

const addReguleringTable = (
  columns: ReadonlyArray<TableColumn>,
  rows: ReadonlyArray<ReadonlyArray<string>>
): TableSpec => {
  // Alle kolonner: min-bredde 22 mm, centreret. Justering på kolonnerne (ikke via
  // en separat didParseCell-tvang eller columnStyles.halign).
  const specColumns: readonly ColumnSpec[] = columns.map(() => ({ width: { kind: 'min', mm: 22 }, align: 'center' }));

  const dataRows: RowSpec[] = rows.map((row) => ({ cells: row.map((cell) => ({ text: cell })) }));
  if (dataRows.length === 0) {
    dataRows.push({
      cells: columns.map((_, index) => ({ text: index === 0 ? 'Ingen reguleringsrækker i intervallet.' : '' })),
    });
  }

  return {
    columns: specColumns,
    hasHeaderRow: true,
    rows: [{ kind: 'header', cells: columns.map((col) => ({ text: col.header })) }, ...dataRows],
  };
};

const buildOverenskomstTable = (
  overenskomstId: string,
  interval: Readonly<{ fraDato: DanishDateString; tilDato: DanishDateString }>,
  applyAlmindeligLoenPaaShDageRegel: boolean,
  offentlig: Readonly<{
    loenType?: string;
    loenTrin?: number;
    loenGruppe?: number;
    satsvalg?: OffentligeSatsvalg;
  }>
): { columns: TableColumn[]; rows: string[][] } | null => {
  const offentligType = getOffentligOverenskomstTypeById(overenskomstId);
  if (offentligType) {
    const trinValue = offentlig.loenTrin;
    const gruppeValue = offentlig.loenGruppe;
    if (typeof trinValue !== 'number' || typeof gruppeValue !== 'number') return null;
    if (gruppeValue < 0 || gruppeValue > 4) return null;
    let loentrin: ReturnType<typeof toLoentrin>;
    const loengruppe = gruppeValue as Loengruppe;
    try {
      loentrin = toLoentrin(trinValue);
    } catch {
      return null;
    }

    const satser = sortChronologically(
      getOffentligLoenForPeriode(offentligType, interval.fraDato, interval.tilDato, loentrin, loengruppe),
      (sats) => sats.effectiveDate
    );
    const ejer: OffentligLoenejer = { harOverenskomst: true, overenskomstId, ...offentlig.satsvalg };
    const tillaegPaa = (dato: ISODateString) => resolvePensionOgFritvalg(ejer, dato);
    const fraIso = danishToISO(interval.fraDato);
    const tilIso = danishToISO(interval.tilDato);
    // Pension og fritvalg kan ændre sig mellem to løntrinssatser. Så får datoen sin egen række.
    const tillaegsskift = fraIso === undefined || tilIso === undefined ? [] : resolveOffentligeSkaeringsdatoer(ejer, fraIso, tilIso)
      .filter((dato) => JSON.stringify(tillaegPaa(dato)) !== JSON.stringify(tillaegPaa(getDayBeforeIso(dato))));
    const loendatoer = satser.flatMap((sats) => {
      const dato = danishToISO(sats.effectiveDate);
      return dato === undefined ? [] : [{ dato, sats }];
    });
    const raekker = [
      ...loendatoer,
      ...tillaegsskift.flatMap((dato) => {
        const gaeldende = loendatoer.filter((loen) => loen.dato <= dato).at(-1);
        return gaeldende === undefined || gaeldende.dato === dato ? [] : [{ dato, sats: gaeldende.sats }];
      }),
    ].sort((a, b) => a.dato.localeCompare(b.dato)).map(({ dato, sats }) => ({ dato, sats, tillaeg: tillaegPaa(dato) }));
    const hasFritvalg = raekker.some(({ tillaeg }) => (tillaeg?.fritvalgPct ?? 0) > 0);
    const hasAgPension = raekker.some(({ tillaeg }) => (tillaeg?.pensionPct ?? 0) > 0);

    const columns: TableColumn[] = [
      { header: 'Fra-dato' },
      { header: 'Månedsløn' },
      { header: 'Timeløn' },
      ...(hasFritvalg ? [{ header: 'Fritvalg' }] : []),
      ...(hasAgPension ? [{ header: 'AG-pension' }] : []),
    ];
    const procent = (pct: number | undefined): string => pct === undefined ? '-' : formatPercentFixed2(pct);
    const rows = raekker.map(({ dato, sats, tillaeg }) => [
      isoToDanish(dato) ?? dato,
      formatCurrency(sats.maanedsLoen),
      formatCurrency(sats.timeLoen),
      ...(hasFritvalg ? [procent(tillaeg?.fritvalgPct)] : []),
      ...(hasAgPension ? [procent(tillaeg?.pensionPct)] : []),
    ]);

    return { columns, rows };
  }

  const ref = resolveOverenskomstRef(overenskomstId);
  if (!ref) return null;

  const satser = sortChronologically(getEffektiveSatserForPeriode({
    overenskomstId: ref.baseId as OverenskomstId,
    fraDato: interval.fraDato,
    tilDato: interval.tilDato,
    applyAlmindeligLoenPaaShDageRegel,
  }), (sats) => sats.fraDato);

  const allSatser = getOverenskomst(ref.baseId)?.satser ?? satser;

  const hasGrundloen = allSatser.some((sats) => sats.grundloen !== null && sats.grundloen > 0);
  const hasShSo = allSatser.some((sats) => sats.shSoSats !== null && sats.shSoSats > 0);
  const hasFritvalg = allSatser.some((sats) => sats.fritvalg !== null && sats.fritvalg > 0);
  const hasAgPension = allSatser.some((sats) => sats.agPension !== null && sats.agPension > 0);
  const hasSfgg = allSatser.some((sats) => sats.sfgg !== null && sats.sfgg > 0);
  const hasSfggFaglKbh = allSatser.some((sats) => sats.sfggFaglKbh !== null && sats.sfggFaglKbh > 0);
  const hasSfggFaglProv = allSatser.some((sats) => sats.sfggFaglProv !== null && sats.sfggFaglProv > 0);
  const hasSfggUfaglKbh = allSatser.some((sats) => sats.sfggUfaglKbh !== null && sats.sfggUfaglKbh > 0);
  const hasSfggUfaglProv = allSatser.some((sats) => sats.sfggUfaglProv !== null && sats.sfggUfaglProv > 0);

  const columns: TableColumn[] = [
    { header: 'Fra-dato' },
    ...(hasGrundloen ? [{ header: 'Grundløn' }] : []),
    ...(hasShSo ? [{ header: 'SH/SO' }] : []),
    ...(hasFritvalg ? [{ header: 'Fritvalg' }] : []),
    ...(hasAgPension ? [{ header: 'AG-pension' }] : []),
    ...(hasSfgg ? [{ header: 'SFGG' }] : []),
    ...(hasSfggFaglKbh ? [{ header: 'SFGG fagl. Kbh' }] : []),
    ...(hasSfggFaglProv ? [{ header: 'SFGG fagl. prov' }] : []),
    ...(hasSfggUfaglKbh ? [{ header: 'SFGG ufagl. Kbh' }] : []),
    ...(hasSfggUfaglProv ? [{ header: 'SFGG ufagl. prov' }] : []),
  ];

  const rows = satser.map((sats) => {
    const row: string[] = [sats.fraDato];
    if (hasGrundloen) row.push(formatOverenskomstAmount(sats.grundloen));
    if (hasShSo) row.push(formatOverenskomstPercent(sats.shSoSats));
    if (hasFritvalg) row.push(formatOverenskomstPercent(sats.fritvalg));
    if (hasAgPension) row.push(formatOverenskomstPercent(sats.agPension));
    if (hasSfgg) row.push(formatOverenskomstAmount(sats.sfgg));
    if (hasSfggFaglKbh) row.push(formatOverenskomstAmount(sats.sfggFaglKbh));
    if (hasSfggFaglProv) row.push(formatOverenskomstAmount(sats.sfggFaglProv));
    if (hasSfggUfaglKbh) row.push(formatOverenskomstAmount(sats.sfggUfaglKbh));
    if (hasSfggUfaglProv) row.push(formatOverenskomstAmount(sats.sfggUfaglProv));
    return row;
  });

  return { columns, rows };
};

const buildStatistikTable = (
  modelLabel: string,
  interval: Readonly<{ fraDato: DanishDateString; tilDato: DanishDateString }>
): { columns: TableColumn[]; rows: string[][] } | null => {
  const trimmed = modelLabel.trim();
  if (trimmed === '') return null;

  if (isAslStatistikModel(trimmed)) {
    const start = parseDanishDate(interval.fraDato);
    const end = parseDanishDate(interval.tilDato);
    if (!start || !end) return null;

    const rows: string[][] = [];
    for (let year = start.getUTCFullYear(); year <= end.getUTCFullYear(); year += 1) {
      const value = resolveAslAarsloensmaksimumForAar(year);
      if (value === undefined) continue;
      rows.push([String(year), formatCurrency(value)]);
    }

    const columns: TableColumn[] = [
      { header: 'År' },
      { header: 'Maksimum årsløn' },
    ];

    return { columns, rows };
  }

  const modelId = resolveStatistikModelIdFromLabel(trimmed);
  if (!modelId) return null;

  const model = getStatistiskLoenudvikling(modelId);
  if (!model) return null;

  // Kvartalsnøglen «ÅÅÅÅKn» sorterer kronologisk som tekst.
  const rows = [...model.indeksvaerdier]
    .sort((a, b) => a.kvartal.localeCompare(b.kvartal))
    .map((value): string[] => {
      const match = value.kvartal.match(/^(\d{4})K([1-4])$/);
      if (!match) return [value.kvartal, '', ''];
      const year = Number(match[1]);
      const quarter = Number(match[2]);
      const month = (quarter - 1) * 3 + 1;
      const startDate = formatDanishDate(createDate(year, month - 1, 1));
      return [
        value.kvartal,
        startDate,
        formatIndexValue(value.indeksvaerdi),
      ];
    });

  const columns: TableColumn[] = [
    { header: 'Kvartal' },
    { header: 'Startdato' },
    { header: 'Indeks' },
  ];

  return { columns, rows };
};

export const generateReguleringDocument = defineDocument<ReguleringDocumentParams>({
  title: 'Regulering',
  filename: (params, format) => {
    const valgtLabel = params.loenudviklingBasis === 'Statistik'
      ? (params.statistikModelLabel?.trim() || '-')
      : (params.overenskomstLabel.trim() || '-');
    return buildReguleringDocumentFilename({
      loenudviklingBasis: params.loenudviklingBasis,
      valgtLabel,
      interval: params.interval,
      journalnr: params.stamdata?.journalnr,
      format,
    });
  },
  brevhoved: ({ visBrevhoved = false, stamdata }) =>
    visBrevhoved ? buildStamdataBrevhovedData(stamdata) : null,
  body: (writer, params) => {
  const {
    overenskomstLabel,
    loenudviklingBasis,
    overenskomstId,
    statistikModelLabel,
    interval,
    applyAlmindeligLoenPaaShDageRegel,
    offentligLoenType,
    offentligLoenTrin,
    offentligLoenGruppe,
    offentligeSatsvalg,
    offentligLoenEkstraGrundloen,
    offentligLoenEkstraGrundloenAngivesPer,
  } = params;
  const valgtLabel =
    loenudviklingBasis === 'Statistik'
      ? (statistikModelLabel?.trim() || '-')
      : (overenskomstLabel.trim() || '-');
  writer.writeWrappedText(valgtLabel);

  const offentligInfoLine = resolveOffentligLoenInfoLine({
    overenskomstId,
    loenTrin: offentligLoenTrin,
    loenGruppe: offentligLoenGruppe,
  });
  if (offentligInfoLine) {
    writer.writeWrappedText(offentligInfoLine);
    if (harEgneLoentrin(overenskomstId)) writer.writeWrappedText(EGNE_LOENTRIN_DOKUMENTTEKST);
  }
  const offentligLoenEkstraGrundloenTekst = resolveOffentligLoenEkstraGrundloenTekst({
    overenskomstId,
    offentligLoenType,
    offentligLoenEkstraGrundloen,
    offentligLoenEkstraGrundloenAngivesPer,
  });

  if (offentligLoenEkstraGrundloenTekst) {
    writer.writeBoldSubheader('Forhøjet grundløn');
    writer.writeWrappedText('Skadelidtes grundløn er forhøjet sammenholdt med nedenstående løntrin.');
    writer.writeWrappedText(`Forhøjelsen udgør ${offentligLoenEkstraGrundloenTekst}.`);
  }

  writer.addSectionSpacer();

  let tableData: { columns: TableColumn[]; rows: string[][] } | null = null;

  if (loenudviklingBasis === 'Overenskomst' && overenskomstId) {
    tableData = buildOverenskomstTable(overenskomstId, interval, applyAlmindeligLoenPaaShDageRegel, {
      loenType: offentligLoenType,
      loenTrin: offentligLoenTrin,
      loenGruppe: offentligLoenGruppe,
      satsvalg: offentligeSatsvalg,
    });
  }

  if (loenudviklingBasis === 'Statistik' && statistikModelLabel) {
    tableData = buildStatistikTable(statistikModelLabel, interval);
  }

  if (tableData) {
    writer.addTable(addReguleringTable(tableData.columns, tableData.rows));
  }

  if (loenudviklingBasis === 'Statistik' && resolveStatistikModelId(statistikModelLabel) === 'ILON12') {
    writer.writeWrappedText(ILON12_DISCONTINUED_NOTE);
  }

  },
});
