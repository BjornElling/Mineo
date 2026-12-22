import { formatAsAmount } from '../../../../utils/formatUtils';
import { amountValueToDisplayString } from '../../../../utils/expressionAmount';
import { getStandardLoenErrorRowIdSet } from '../../../../domain/erstatningsopgoerelse/validation/indkomstRowValidation';
import type { StandardLoenTableRow, ErstatningsopgoerelseValues, Loenperiode, StamdataValues, TillaegAngivesSom } from '../../../../schemas/formSchemas';
import { sortStandardLoenRowsChronologically } from '../../../../domain/standardLoen/standardLoenRowOrder';
import { isISODateString, type ISODateString } from '../../../../types/branded';
import { resolveOverenskomstDisplay } from '../../../../data/overenskomstRates';
import { resolveAktivOverenskomst } from '../../../../domain/loen/aktivOverenskomst';
import { ansaettelsesforholdNavne, resolveAnsaettelsesforholdNavn } from '../../../../domain/erstatningsopgoerelse/helpers/indtaegtPerioder';
import { resolveAnvendtReguleringsdatoForAnsaettelsesforhold, resolveSatserHeadingForAnsaettelsesforhold } from '../../../../domain/erstatningsopgoerelse/helpers/satserHeading';
import type { SelectedElements } from '../types';
import { buildPeriodRangeGroups, normalizeEoBilagIndkomstYdelserMode, type IsoRange } from '../../../../domain/erstatningsopgoerelse/engines/periodRangeGroups';
import { type ColumnSpec, type RowSpec } from '../../../layout/tableSpec';
import { getStandardLoenHeaderIndex, STANDARD_LOEN_FPFVSHSO_LABEL, STANDARD_LOEN_PENSION_LABEL, STANDARD_LOEN_SAMLET_LABEL } from '../../../../domain/aarsloen/standardLoenTableColumns';
import { calculateLoenindkomstRowDerived } from '../../../../domain/erstatningsopgoerelse/helpers/loenindkomstRowDerived';
import { FERIE_SATS_FELTNAVN, ferieYdelseNavn } from '../../../../domain/loen/feriePctYdelse';
import { erLoenindkomstSatsTabelAktiv, resolveLoenraekkernesSatsbehov } from '../../../../domain/erstatningsopgoerelse/helpers/loenindkomstSatsTabel';
import { resolveSjetteFerieugeIndeholdtTekst } from '../../../../domain/erstatningsopgoerelse/helpers/retTilSjetteFerieuge';
import {
  omregnesFeriesats,
  resolveAnvendtFeriesats,
  resolveBrugteLoenpakker,
  resolveLoenpakkeFordeling,
} from '../../../../domain/erstatningsopgoerelse/helpers/loenpakke';
import { resolveFuldLoenUnderFerie } from '../../../../domain/erstatningsopgoerelse/helpers/eoInputRelevance';
import { resolveLoenoversigt } from '../../../../domain/loen/loenpakkeOversigt';
import { erOffentligtLoenreguleret } from '../../../../domain/loen/offentligeYdelserForSag';
import { renderOffentligeSatsperioder, renderOffentligSatsoversigt } from './offentligLoenpakkeSection';
import { buildFeriesatsPerioder } from '../../../../domain/erstatningsopgoerelse/helpers/tafTilstandTekst';
import type { TafRangeMedTilstand } from '../../../../domain/erstatningsopgoerelse/engines/tafRanges';
import { resolveAnvendteSatsperioder } from '../../../../domain/erstatningsopgoerelse/helpers/loenindkomstSatser';
import { formatISOToDanish as formatDateShort } from '../../../../utils/dateFormatting';
import type { DocumentComposer } from '../../../model/documentModel';
import {
  buildLoenindkomstDelvisePerioderLinjer,
  type EoBilagDelvisPeriode,
} from '../../../../domain/erstatningsopgoerelse/helpers/eoBilagDelvisePerioder';

type EoBilagLoenindkomstOgOffentligeYdelserIndgaar = ErstatningsopgoerelseValues['eoBilagLoenindkomstOgOffentligeYdelserIndgaar'];
type LoenSectionContext = Readonly<{
  selectedElements: SelectedElements;
  eoValues: ErstatningsopgoerelseValues;
  stamdataValues: Pick<StamdataValues, 'skadedato' | 'skadestype'>;
  startEoBilagPage: (titleText: string) => void;
  renderSubheader: (text: string, options?: Readonly<{ addTopSpacing?: boolean }>) => void;
  safeAddWrappedText: (text: string) => void;
  writeLabelValueLine: (label: string, value: string) => void;
  formatDateLong: (isoDate: ISODateString | undefined) => string;
  formatPctFromInput: (value: number | undefined) => string;
  isZeroPct: (value: number | undefined) => boolean;
  getLoenindkomstTableHeaders: (loenperiode: Loenperiode) => readonly string[];
  resolvePeriodColumns: (row: StandardLoenTableRow, loenperiode: Loenperiode) => readonly [string, string];
  hasLoenAmountInput: (value: StandardLoenTableRow['col2']) => boolean;
  shouldIncludeLoenRowInEoBilag: (params: Readonly<{
    row: StandardLoenTableRow;
    loenperiode: Loenperiode;
    mode: EoBilagLoenindkomstOgOffentligeYdelserIndgaar;
    ranges: readonly IsoRange[];
    errorRowIds: ReadonlySet<string>;
    tillaegAngivesSom?: TillaegAngivesSom;
  }>) => boolean;
  eoBilagIndkomstYdelserMode: EoBilagLoenindkomstOgOffentligeYdelserIndgaar;
  eoBilagIndkomstYdelserRanges: readonly IsoRange[];
  /** Perioderne, en delvist medregnet lønseddel forklares for under tabellen. */
  delvisePerioder?: readonly EoBilagDelvisPeriode[];
  /** Beregningens egne TAF-perioder. De daterer feriesatserne, når opgørelsen bruger to. */
  tafRanges: readonly TafRangeMedTilstand[];
  writer: Pick<DocumentComposer, 'addSectionSpacer' | 'addTable' | 'writeWrappedText'>;
}>;

export const renderLoenindkomstSection = (ctx: LoenSectionContext): void => {
  const {
    selectedElements,
    eoValues,
    stamdataValues,
    startEoBilagPage,
    renderSubheader,
    safeAddWrappedText,
    writeLabelValueLine,
    formatDateLong,
    formatPctFromInput,
    isZeroPct,
    getLoenindkomstTableHeaders,
    resolvePeriodColumns,
    hasLoenAmountInput,
    shouldIncludeLoenRowInEoBilag,
    eoBilagIndkomstYdelserMode,
    eoBilagIndkomstYdelserRanges,
    delvisePerioder = [],
    tafRanges,
    writer,
  } = ctx;

  if (!selectedElements.loenindkomst) return;
  const normalizedEoBilagMode = normalizeEoBilagIndkomstYdelserMode(eoBilagIndkomstYdelserMode);

  const formatAmountCell = (value: StandardLoenTableRow['col2']): string => amountValueToDisplayString(value, 2);
  const loenErrorRowIdsByEmploymentId = new Map<string, ReadonlySet<string>>(
    (eoValues.loenindkomstAnsaettelsesforhold ?? []).map((af) => [
      af.id,
      getStandardLoenErrorRowIdSet(af.indtaegtsoplysningerTableData ?? [], af.loenperiode, af.tillaegAngivesSom),
    ])
  );

  const renderLoenindkomstTable = (
    ansaettelsesforhold: ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number],
    errorRowIds: ReadonlySet<string>,
    ranges: readonly IsoRange[]
  ) => {
    // Bilaget trykker altid rækkerne kronologisk, uafhængigt af den sortering, brugeren har valgt på skærmen:
    // skærmens rækkefølge er en visningsdetalje, papiret er et bilag.
    const rows = sortStandardLoenRowsChronologically(
      (ansaettelsesforhold.indtaegtsoplysningerTableData ?? []).filter((row) => {
        return shouldIncludeLoenRowInEoBilag({
          row,
          loenperiode: ansaettelsesforhold.loenperiode,
          mode: normalizedEoBilagMode,
          ranges,
          errorRowIds,
          tillaegAngivesSom: ansaettelsesforhold.tillaegAngivesSom,
        });
      }),
      ansaettelsesforhold.loenperiode
    );
    if (rows.length === 0) return;

    const loenperiode = ansaettelsesforhold.loenperiode;
    const allHeaders = getLoenindkomstTableHeaders(loenperiode);
    const inputColumnDefs = [
      { index: 2, key: 'col2' as const },
      { index: 3, key: 'col3' as const },
      { index: 4, key: 'col4' as const },
      { index: 5, key: 'col5' as const },
    ];
    const visibleInputColumns = inputColumnDefs.filter((column) =>
      rows.some((row) => hasLoenAmountInput(row[column.key]))
    );
    const headers = [
      allHeaders[0],
      allHeaders[1],
      ...visibleInputColumns.map((column) => allHeaders[column.index]),
      allHeaders[getStandardLoenHeaderIndex(loenperiode, STANDARD_LOEN_FPFVSHSO_LABEL)],
      allHeaders[getStandardLoenHeaderIndex(loenperiode, STANDARD_LOEN_PENSION_LABEL)],
      allHeaders[getStandardLoenHeaderIndex(loenperiode, STANDARD_LOEN_SAMLET_LABEL)],
    ];
    // De to periode-kolonner centreres; alle beløbskolonner højrejusteres. Justeringen
    // bæres af kolonne-intentionen (celle-fallback), mens header-cellerne altid centreres.
    const columns: readonly ColumnSpec[] = headers.map((_, index) => ({
      width: { kind: 'flex' },
      align: index < 2 ? 'center' : 'right',
    }));
    const specRows: RowSpec[] = [
      { kind: 'header', cells: headers.map((header) => ({ text: header, align: 'center' })) },
    ];

    for (const row of rows) {
      const [col0, col1] = resolvePeriodColumns(row, ansaettelsesforhold.loenperiode);
      const derived = calculateLoenindkomstRowDerived({
        row,
        ansaettelsesforhold,
        context: eoValues,
      });
      const rowValues = [
        col0,
        col1,
        ...visibleInputColumns.map((column) => formatAmountCell(row[column.key])),
        formatAsAmount(derived.fpFvShSo, 2),
        formatAsAmount(derived.pension, 2),
        formatAsAmount(derived.samlet, 2),
      ];
      specRows.push({ cells: rowValues.map((value) => ({ text: value })) });
    }

    writer.addTable({ columns, hasHeaderRow: true, rows: specRows });

    // Tabellen står som lønsedlerne; en kort sætning under den forklarer de rækker, beregningen kun medregner en
    // del af, fordi perioden skærer igennem dem. Ingen linjer inde i tabellen – den skal kun indeholde
    // sine værdier.
    const delvisePerioderLinjer = buildLoenindkomstDelvisePerioderLinjer({
      eoValues,
      ansaettelsesforholdIndex: (eoValues.loenindkomstAnsaettelsesforhold ?? []).indexOf(ansaettelsesforhold),
      trykteRaekkeIds: rows.map((row) => row.id),
      perioder: delvisePerioder,
      skadedato: isISODateString(stamdataValues.skadedato) ? stamdataValues.skadedato : undefined,
    });
    if (delvisePerioderLinjer.length > 0) {
      writer.addSectionSpacer();
      delvisePerioderLinjer.forEach((linje) => safeAddWrappedText(linje));
    }
  };

  /**
   * Satsperioderne for de trykte lønrækker (angivet løn). Kun perioder med løn vises, og to tilstødende perioder med
   * samme satser er én. Et tillæg, der ophører, står med 0,00 % i perioden efter – så ophøret kan efterprøves. En
   * kolonne, der er 0 i alle perioder, udelades.
   */
  const renderAnvendteSatsperioder = (
    ansaettelsesforhold: ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number],
    ranges: readonly IsoRange[],
  ): void => {
    const errorRowIds = loenErrorRowIdsByEmploymentId.get(ansaettelsesforhold.id) ?? new Set<string>();
    const visteRaekker = (ansaettelsesforhold.indtaegtsoplysningerTableData ?? [])
      .filter((row) => shouldIncludeLoenRowInEoBilag({
        row,
        loenperiode: ansaettelsesforhold.loenperiode,
        mode: normalizedEoBilagMode,
        ranges,
        errorRowIds,
        tillaegAngivesSom: ansaettelsesforhold.tillaegAngivesSom,
      }));
    const perioder = resolveAnvendteSatsperioder({
      ansaettelsesforhold,
      beregnesUdFra: eoValues.beregnesUdFra,
      loenpakker,
      loenIntervaller: resolveLoenraekkernesSatsbehov({
        loenperiode: ansaettelsesforhold.loenperiode,
        indtaegtsoplysningerTableData: visteRaekker,
      }),
    });
    if (perioder === null || perioder.length === 0) return;
    if (erOffentligtLoenreguleret(ansaettelsesforhold)) {
      renderOffentligeSatsperioder(writer, ansaettelsesforhold, perioder.flatMap(({ fra, til, satser }) =>
        satser.offentligeYdelser === undefined ? [] : [{ fra, til, ydelser: satser.offentligeYdelser }]));
      writer.addSectionSpacer();
      return;
    }
    const tilTal = (value: string | number | undefined): number | undefined =>
      typeof value === 'number' && Number.isFinite(value) ? value : undefined;
    const kolonner = ([
      [FERIE_SATS_FELTNAVN, 'feriePct'],
      ['Fritvalg', 'fritvalgPct'],
      ['SH/SO-sats', 'shSoPct'],
      ['Store Bededagstillæg', 'storeBededagPct'],
      ['Arbejdsgivers pensionsbidrag', 'pensionPct'],
    ] as const).filter(([, key]) => perioder.some((periode) => !isZeroPct(tilTal(periode.satser[key]))));
    const headers = ['Fra', 'Til', ...kolonner.map(([label]) => label)];
    const specRows: RowSpec[] = [
      { kind: 'header', cells: headers.map((header) => ({ text: header, align: 'center' })) },
      ...perioder.map((periode): RowSpec => ({
        cells: [
          { text: formatDateShort(periode.fra) },
          { text: formatDateShort(periode.til) },
          ...kolonner.map(([, key]) => ({ text: formatPctFromInput(tilTal(periode.satser[key]) ?? 0) })),
        ],
      })),
    ];
    safeAddWrappedText('Satser:');
    writer.addTable({
      columns: headers.map((_, index) => ({ width: { kind: 'flex' }, align: index < 2 ? 'center' : 'right' })),
      hasHeaderRow: true,
      rows: specRows,
    });
    writer.addSectionSpacer();
  };

  const loenpakker = resolveLoenpakkeFordeling(eoValues);
  const rangeGroups = buildPeriodRangeGroups(eoValues, eoBilagIndkomstYdelserMode, eoBilagIndkomstYdelserRanges);
  const hasRowsInAnyGroup = rangeGroups.some((group) =>
    (eoValues.loenindkomstAnsaettelsesforhold ?? []).some((ansaettelsesforhold) => {
      const errorRowIds = loenErrorRowIdsByEmploymentId.get(ansaettelsesforhold.id) ?? new Set<string>();
      return (ansaettelsesforhold.indtaegtsoplysningerTableData ?? []).some((row) =>
        shouldIncludeLoenRowInEoBilag({
          row,
          loenperiode: ansaettelsesforhold.loenperiode,
          mode: normalizedEoBilagMode,
          ranges: group.ranges,
          errorRowIds,
          tillaegAngivesSom: ansaettelsesforhold.tillaegAngivesSom,
        })
      );
    })
  );
  if (!hasRowsInAnyGroup) return;

  startEoBilagPage('Lønindkomst');
  writer.addSectionSpacer();
  const combinedRanges = rangeGroups.flatMap((group) => group.ranges);
  const ansaettelserWithRows = (eoValues.loenindkomstAnsaettelsesforhold ?? []).filter((ansaettelsesforhold) => {
    const errorRowIds = loenErrorRowIdsByEmploymentId.get(ansaettelsesforhold.id) ?? new Set<string>();
    return (ansaettelsesforhold.indtaegtsoplysningerTableData ?? []).some((row) =>
      shouldIncludeLoenRowInEoBilag({
        row,
        loenperiode: ansaettelsesforhold.loenperiode,
        mode: normalizedEoBilagMode,
        ranges: combinedRanges,
        errorRowIds,
        tillaegAngivesSom: ansaettelsesforhold.tillaegAngivesSom,
      })
    );
  });

  const alleAnsaettelser = eoValues.loenindkomstAnsaettelsesforhold ?? [];
  for (const [index, ansaettelsesforhold] of ansaettelserWithRows.entries()) {
      // Nummeret er kortets plads på skærmen, ikke pladsen blandt de ansættelsesforhold, bilaget viser.
      const arbejdsstedNavn = resolveAnsaettelsesforholdNavn(
        ansaettelsesforhold.navnPaaArbejdssted,
        alleAnsaettelser.indexOf(ansaettelsesforhold),
        ansaettelsesforholdNavne(alleAnsaettelser)
      );
      const shouldAddTopSpacing = index > 0;
      renderSubheader(arbejdsstedNavn, { addTopSpacing: shouldAddTopSpacing });
      const aktivOverenskomst = resolveAktivOverenskomst(ansaettelsesforhold);
      if (aktivOverenskomst.aktiv) {
        writeLabelValueLine('Overenskomst', resolveOverenskomstDisplay(aktivOverenskomst.overenskomstId));
        writer.addSectionSpacer();
      }
      // Ved angivet løn følger satserne tiden: bilaget viser de satser, lønrækkerne er regnet med, pr. periode.
      if (selectedElements.okSatser && ansaettelsesforhold.tillaegAngivesSom !== 'beloeb'
        && erLoenindkomstSatsTabelAktiv(eoValues.beregnesUdFra)) {
        renderAnvendteSatsperioder(ansaettelsesforhold, combinedRanges);
      }
      // Beløb-tilstand: de skjulte top-satsfelter er ikke dokumentkilde; relevante satser står i
      // lønoplysningerne/manuelle reguleringsrækker, hvor brugeren har indtastet dem.
      if (selectedElements.okSatser && ansaettelsesforhold.tillaegAngivesSom !== 'beloeb'
        && !erLoenindkomstSatsTabelAktiv(eoValues.beregnesUdFra)) {
        // Den anvendte sats, ikke den indtastede: et ferietillæg står som den feriegodtgørelse, det er omregnet til.
        // Bruger opgørelsen begge lønpakker, står begge satser her med hver sine perioder.
        const satsperioder = omregnesFeriesats(ansaettelsesforhold, eoValues.beregnesUdFra)
          ? buildFeriesatsPerioder(loenpakker, tafRanges)
          : undefined;
        const satsdato = resolveAnvendtReguleringsdatoForAnsaettelsesforhold({
          values: eoValues,
          ansaettelsesforhold,
          skadedato: isISODateString(stamdataValues.skadedato) ? stamdataValues.skadedato : undefined,
        }) ?? eoValues.tafBeregningsperiodeTil;
        // En offentligt ansats satser følger lønreglerne på datoen og ikke satsfelterne. Hver ydelse har sit eget grundlag, så
        // satserne står i samme opstilling som på siden.
        const oversigt = resolveLoenoversigt(ansaettelsesforhold, {
          dato: satsdato,
          svar: resolveFuldLoenUnderFerie(ansaettelsesforhold),
          loenpakker: resolveBrugteLoenpakker(loenpakker),
        });
        const overskrift = resolveSatserHeadingForAnsaettelsesforhold({
          values: eoValues,
          ansaettelsesforhold,
          skadedato: isISODateString(stamdataValues.skadedato) ? stamdataValues.skadedato : undefined,
          skadestype: stamdataValues.skadestype,
        });
        if (oversigt !== undefined) {
          renderOffentligSatsoversigt(writer, { oversigt, overskrift, perioder: satsperioder });
          // Luft mellem kilderne og løntabellen. Linjen om en ophørt ansættelse sætter selv sin afstand.
          if (!(ansaettelsesforhold.ansatPaaSkadestidspunktet && ansaettelsesforhold.ansaettelsesforholdOphoert)) {
            writer.addSectionSpacer();
          }
        }
        const ferieLinjer = (satsperioder ? (['feriegodtgoerelse', 'ferietillaeg'] as const) : [loenpakker.standard])
          .map((loenpakke) => {
            const sats = resolveAnvendtFeriesats(ansaettelsesforhold, eoValues.beregnesUdFra, loenpakke);
            return [`${ferieYdelseNavn(sats)}${satsperioder ? ` ${satsperioder[loenpakke]}` : ''}:`, sats] as const;
          });
        const satsLinjer: ReadonlyArray<readonly [string, number | undefined]> = [
          // Satsen navngives med den ydelse, den er (`feriepenge-begreber-contract.md` §2d).
          ...ferieLinjer,
          ['Fritvalg:', ansaettelsesforhold.fritvalgPct],
          ['SH/SO-sats:', ansaettelsesforhold.shSoPct],
          ['Store Bededagstillæg:', ansaettelsesforhold.storeBededagPct],
          ['Arbejdsgivers pensionsbidrag:', ansaettelsesforhold.pensionPct],
        ];
        const synligeSatsLinjer = erOffentligtLoenreguleret(ansaettelsesforhold)
          ? []
          : satsLinjer.filter(([, value]) => !isZeroPct(value));
        if (synligeSatsLinjer.length > 0) {
          // Satslinjerne er satserne på reguleringsdatoen – dem, beregningsgrundlaget regner med – mens tabellens
          // rækker viser lønsedlens tillæg med månedens satser. Uden datoen ville «SH/SO-sats: 3,4 %» stå over rækker
          // regnet med 2,7 % (rækkerne følger bevidst lønsedlen). Der er bevidst ingen forklarende linje om
          // månedens satser: brugeren forventer adfærden, og datoen i overskriften er nok til at skelne satserne.
          safeAddWrappedText(`${overskrift}:`);
          synligeSatsLinjer.forEach(([label, value]) => writeLabelValueLine(label, formatPctFromInput(value)));
          // Ellers ligner 12,5 % en fejl ved en overenskomst med 6. ferieuge. Regnes der kun med ferietillæg, er der intet
          // at forklare.
          const sjetteFerieugeTekst = satsperioder !== undefined || loenpakker.standard === 'feriegodtgoerelse'
            ? resolveSjetteFerieugeIndeholdtTekst(eoValues, ansaettelsesforhold, 'dokument')
            : undefined;
          if (sjetteFerieugeTekst !== undefined) safeAddWrappedText(sjetteFerieugeTekst);
        }
      }
      if (ansaettelsesforhold.ansatPaaSkadestidspunktet && ansaettelsesforhold.ansaettelsesforholdOphoert) {
        const sidsteDag = formatDateLong(ansaettelsesforhold.sidsteArbejdsdag);
        // Feltets egen betegnelse:«sidste arbejdsdag» og feltets navn er samme dato.
        const opsigelsesLinje = sidsteDag
          ? `Skadelidte er opsagt fra stillingen med sidste dag i ansættelsesforholdet ${sidsteDag}.`
          : 'Skadelidte er opsagt fra stillingen.';
        writer.addSectionSpacer();
        safeAddWrappedText(opsigelsesLinje);
      }
      const errorRowIds = loenErrorRowIdsByEmploymentId.get(ansaettelsesforhold.id) ?? new Set<string>();
      renderLoenindkomstTable(ansaettelsesforhold, errorRowIds, combinedRanges);
  }
};
