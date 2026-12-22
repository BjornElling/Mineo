// @vitest-environment jsdom
import { createDefaultLoenindkomstAnsaettelsesforhold, createErstatningsopgoerelseInitialValues } from '../../../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { isEffectivelyZero } from '../../../../../utils/numberComparison';
import { formatPercent } from '../../../../../utils/formatUtils';
import { getStandardLoenTableHeaders } from '../../../../../domain/aarsloen/standardLoenTableColumns';
import { toISODateString } from '../../../../../types/branded';
import { renderLoenindkomstSection } from '../../../../../document/generators/eo/sections/loenindkomstSection';
import type { SelectedElements } from '../../../../../document/generators/eo/types';
import type { TableSpec } from '../../../../../document/layout/tableSpec';
import { renderPdfTableSpec } from '../../../../../pdf/infrastructure/pdfTableRenderer';

type LoenSectionContext = Parameters<typeof renderLoenindkomstSection>[0];
type IncludeLoenRowParams = Parameters<LoenSectionContext['shouldIncludeLoenRowInEoBilag']>[0];

const { autoTableMock } = vi.hoisted(() => ({
  autoTableMock: vi.fn((doc: Record<string, unknown>, options: { startY?: number; body?: unknown[][]; columnStyles?: Record<number, { cellWidth: number }> }) => {
    doc.lastAutoTable = { finalY: (options.startY ?? 0) + 10 };
  }),
}));

vi.mock('jspdf-autotable', () => ({
  default: autoTableMock,
}));

const iso = (value: string) => toISODateString(value);

const createMockPdfDoc = () => ({
  internal: { pageSize: { width: 210, height: 297 } },
  addPage: vi.fn(),
});

const selectedElements: SelectedElements = {
  opgoerelse: false,
  loenindkomst: true,
  offentligeYdelser: false,
  shDage: false,
  regulering: false,
  okSatser: false,
  sygeferiegodtgoerelse: false,
  midlertidigEet: false,
};

const createEmployment = () => createDefaultLoenindkomstAnsaettelsesforhold();

const makeContext = (includeRangeFromDates: ReadonlySet<ReturnType<typeof toISODateString>>) => {
  const eoValues = createErstatningsopgoerelseInitialValues();
  eoValues.beregnesUdFra = 'Beregningsperiode';
  eoValues.eoNummer = '1';
  eoValues.tafBeregningsperiodeFra = iso('2024-01-01');
  eoValues.tafBeregningsperiodeTil = iso('2024-01-31');
  eoValues.tafPerioder = [
    {
      id: 'taf-1',
      fra: iso('2022-10-01'),
      til: iso('2022-12-31'),
      tilstand: 'uarbejdsdygtig',
      loseFeriedage: undefined,
    },
  ];
  eoValues.loenindkomstAnsaettelsesforhold = [
    {
      ...createEmployment(),
      id: 'af-1',
      navnPaaArbejdssted: 'Kerteminde Kommune',
      ansatPaaSkadestidspunktet: false,
      indtaegtsoplysningerTableData: [
        {
          id: 'row-1',
          col0_maaned: '10',
          col1_maaned: '2022',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: { kind: 'number', value: 1000 },
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
    },
  ];

  let y = 0;
  const doc = createMockPdfDoc();
  const renderSubheader = vi.fn();
  const startEoBilagPage = vi.fn();

  const ctx: Parameters<typeof renderLoenindkomstSection>[0] = {
    selectedElements,
    eoValues,
    stamdataValues: { skadedato: iso('2022-01-01'), skadestype: 'Arbejdsulykke' },
    startEoBilagPage,
    renderSubheader,
    safeAddWrappedText: vi.fn(),
    writeLabelValueLine: vi.fn(),
    formatDateLong: vi.fn(() => ''),
    formatPctFromInput: vi.fn(() => ''),
    isZeroPct: vi.fn(() => true),
    getLoenindkomstTableHeaders: vi.fn(() => getStandardLoenTableHeaders('dag')),
    resolvePeriodColumns: vi.fn((): readonly [string, string] => ['01-10-2022', '31-10-2022']),
    hasLoenAmountInput: vi.fn((value) => Boolean(value && value.kind === 'number' && value.value !== 0)),
    shouldIncludeLoenRowInEoBilag: vi.fn(({ ranges }: IncludeLoenRowParams) => {
      return ranges.some((range) => includeRangeFromDates.has(range.fra));
    }),
    eoBilagIndkomstYdelserMode: 'Perioden',
    eoBilagIndkomstYdelserRanges: [],
    tafRanges: [],
    writer: {
      addSectionSpacer: vi.fn(),
      addTable: vi.fn((spec: TableSpec) => {
        y = renderPdfTableSpec(doc as never, y, spec).endY;
      }),
      writeWrappedText: vi.fn(),
    },
  };

  return {
    renderSubheader,
    startEoBilagPage,
    ctx,
  };
};

// ─── Gate: selectedElements.loenindkomst = false ──────────────────────────────

describe('renderLoenindkomstSection – gate', () => {
  it('viser lønnens satsperiode selv om en tidligere række kun indeholder ATP', () => {
    const { ctx } = makeContext(new Set([iso('2022-10-01')]));
    ctx.eoValues.beregnesUdFra = 'Angivet månedsløn';
    const af = ctx.eoValues.loenindkomstAnsaettelsesforhold[0]!;
    af.loenperiode = 'maaned';
    af.loenindkomstSatsTableData = [{ id: 'sats', dato: iso('2022-10-01'), feriePct: 12.5 }];
    af.indtaegtsoplysningerTableData.unshift({
      ...af.indtaegtsoplysningerTableData[0]!, id: 'atp', col0_maaned: '09',
      col2: undefined, col5: { kind: 'number', value: 100 },
    });
    renderLoenindkomstSection({
      ...ctx, selectedElements: { ...selectedElements, okSatser: true },
      isZeroPct: isEffectivelyZero, formatPctFromInput: (value) => formatPercent(value ?? 0),
    });
    expect(vi.mocked(ctx.writer.addTable).mock.calls[0]?.[0].rows.map((row) =>
      row.cells.map((cell) => cell.text))).toEqual([['Fra', 'Til', 'Feriegodtgørelse/-tillæg'], ['01-10-2022', '31-10-2022', formatPercent(12.5)]]);
  });

  it('returnerer tidligt uden at kalde startEoBilagPage når loenindkomst=false', () => {
    const { ctx, startEoBilagPage } = makeContext(new Set([toISODateString('2022-10-01')]));

    renderLoenindkomstSection({ ...ctx, selectedElements: { ...selectedElements, loenindkomst: false } });

    expect(startEoBilagPage).not.toHaveBeenCalled();
  });

  it('returnerer tidligt uden at kalde startEoBilagPage når ingen rækker opfylder filteret', () => {
    // shouldIncludeLoenRowInEoBilag returnerer altid false (tom includeSet)
    const { ctx, startEoBilagPage } = makeContext(new Set());

    renderLoenindkomstSection(ctx);

    expect(startEoBilagPage).not.toHaveBeenCalled();
  });
});

describe('renderLoenindkomstSection opsigelseslinje', () => {
  it('udelader skjulte satsfelter i Beløb-tilstand selv når OK-satser er valgt til PDF', () => {
    const { ctx } = makeContext(new Set([toISODateString('2022-10-01')]));
    ctx.eoValues.loenindkomstAnsaettelsesforhold[0] = {
      ...ctx.eoValues.loenindkomstAnsaettelsesforhold[0],
      tillaegAngivesSom: 'beloeb',
      feriePct: 12.5,
      fritvalgPct: 4,
      shSoPct: 1.5,
      pensionPct: 12,
    };

    renderLoenindkomstSection({
      ...ctx,
      selectedElements: { ...selectedElements, okSatser: true },
    });

    expect(ctx.writeLabelValueLine).not.toHaveBeenCalledWith(
      'Feriegodtgørelse/-tillæg:',
      expect.anything()
    );
    expect(ctx.writeLabelValueLine).not.toHaveBeenCalledWith('Fritvalg:', expect.anything());
    expect(ctx.writeLabelValueLine).not.toHaveBeenCalledWith('SH/SO-sats:', expect.anything());
    expect(ctx.writeLabelValueLine).not.toHaveBeenCalledWith('Arbejdsgivers pensionsbidrag:', expect.anything());
  });

  it('viser opsigelseslinje efter lønindkomsttabellen når ansættelsesforhold er opsagt', () => {
    const { ctx } = makeContext(new Set([toISODateString('2022-10-01')]));
    ctx.eoValues.loenindkomstAnsaettelsesforhold[0].ansatPaaSkadestidspunktet = true;
    ctx.eoValues.loenindkomstAnsaettelsesforhold[0].ansaettelsesforholdOphoert = true;
    ctx.eoValues.loenindkomstAnsaettelsesforhold[0].sidsteArbejdsdag = undefined;

    renderLoenindkomstSection(ctx);

    expect(ctx.safeAddWrappedText).toHaveBeenCalledWith('Skadelidte er opsagt fra stillingen.');
  });

  it('viser opsigelseslinje med sidste dag i ansættelsesforholdet når dato er angivet', () => {
    const { ctx } = makeContext(new Set([toISODateString('2022-10-01')]));
    ctx.eoValues.loenindkomstAnsaettelsesforhold[0].ansatPaaSkadestidspunktet = true;
    ctx.eoValues.loenindkomstAnsaettelsesforhold[0].ansaettelsesforholdOphoert = true;
    ctx.eoValues.loenindkomstAnsaettelsesforhold[0].sidsteArbejdsdag = iso('2024-04-30');

    renderLoenindkomstSection({ ...ctx, formatDateLong: vi.fn(() => '30. april 2024') });

    expect(ctx.safeAddWrappedText).toHaveBeenCalledWith(
      'Skadelidte er opsagt fra stillingen med sidste dag i ansættelsesforholdet 30. april 2024.'
    );
  });
});

// ─── Periode-underoverskrifter ─────────────────────────────────────────────────

describe('renderLoenindkomstSection periode-underoverskrifter', () => {
  it('viser ikke TAF-/Beregningsperiode-underoverskrift når kun én periodegruppe har rækker', () => {
    const { ctx, renderSubheader } = makeContext(new Set([toISODateString('2022-10-01')]));

    renderLoenindkomstSection(ctx);

    expect(renderSubheader).not.toHaveBeenCalledWith('TAF-periode', { addTopSpacing: false });
    expect(renderSubheader).not.toHaveBeenCalledWith('Beregningsperiode', { addTopSpacing: false });
    expect(renderSubheader).toHaveBeenCalledWith('Kerteminde Kommune', { addTopSpacing: false });
  });

  it('viser heller ikke TAF-/Beregningsperiode-underoverskrifter når begge periodegrupper har rækker', () => {
    const { ctx, renderSubheader } = makeContext(new Set([toISODateString('2022-10-01'), toISODateString('2024-01-01')]));

    renderLoenindkomstSection(ctx);

    expect(renderSubheader).not.toHaveBeenCalledWith('TAF-periode', { addTopSpacing: false });
    expect(renderSubheader).not.toHaveBeenCalledWith('Beregningsperiode', { addTopSpacing: false });
    expect(renderSubheader).toHaveBeenCalledWith('Kerteminde Kommune', { addTopSpacing: false });
    expect(renderSubheader.mock.calls.filter(([text]) => text === 'Kerteminde Kommune')).toHaveLength(1);
  });

  it('fordeler lønindkomstkolonner over fuld tabelbredde i PDF', () => {
    autoTableMock.mockClear();
    const { ctx } = makeContext(new Set([toISODateString('2022-10-01')]));

    renderLoenindkomstSection(ctx);

    expect(autoTableMock).toHaveBeenCalled();
    const firstCall = autoTableMock.mock.calls[0]?.[1];
    const columnStyles = firstCall?.columnStyles as Record<number, { cellWidth: number }>;
    const firstColumnStyle = columnStyles[0];
    const totalWidth = Object.values(columnStyles).reduce((sum, style) => sum + style.cellWidth, 0);

    expect(totalWidth).toBeCloseTo(170, 6);
    expect(firstColumnStyle.cellWidth).toBeGreaterThan(22);
  });

  it('beregner FP/FV/SH/SO/St.B. i PDF-tabellen efter satsen i den enkelte lønrække', () => {
    autoTableMock.mockClear();
    const { ctx } = makeContext(new Set([toISODateString('2022-10-01')]));
    ctx.eoValues.beregnesUdFra = 'Angivet månedsløn';
    ctx.eoValues.loenindkomstAnsaettelsesforhold[0] = {
      ...ctx.eoValues.loenindkomstAnsaettelsesforhold[0],
      loenperiode: 'dag',
      shSoPct: 0,
      // Kolonnen hedder «FP/FV/SH/SO/St.B.»: Store Bededagstillægget ER en del af det målte tal, og
      // det er et eksplicit tilvalg (indskudte-loentillaeg-contract.md §2a).
      beregnStoreBededagstillaeg: true,
      indtaegtsoplysningerTableData: [
        {
          id: 'row-1',
          col0_maaned: '',
          col1_maaned: '',
          col0_uge: '',
          col1_uge: '',
          col0_dag: toISODateString('2024-01-01'),
          col1_dag: toISODateString('2024-01-31'),
          col2: { kind: 'number', value: 3100 },
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
      // Ved angivet løn følger satserne tiden i satstabellen.
      loenindkomstSatsTableData: [
        { id: 'base', dato: toISODateString('2024-01-01'), shSoPct: 0 },
        { id: 'step', dato: toISODateString('2024-01-15'), shSoPct: 10 },
      ],
    };
    renderLoenindkomstSection({
      ...ctx,
      getLoenindkomstTableHeaders: vi.fn(() => getStandardLoenTableHeaders('dag')),
      resolvePeriodColumns: vi.fn((): readonly [string, string] => ['01-01-2024', '31-01-2024']),
    });

    expect(autoTableMock).toHaveBeenCalled();
    // Ved angivet løn står satsperiodernes tabel før lønrækkerne; lønrækkernes tabel er den sidste.
    const lastCall = autoTableMock.mock.calls.at(-1)?.[1];
    const body = lastCall?.body as Array<Array<{ content: string }>>;
    expect(body[1]?.some((cell) => cell.content === '183,95')).toBe(true);
    expect(body[1]?.some((cell) => cell.content === '3.283,95')).toBe(true);
  });

  it('respekterer arbejdsdagsfradrag i PDF-tabellen ved manuel satsfordeling', () => {
    autoTableMock.mockClear();
    const { ctx } = makeContext(new Set([toISODateString('2022-10-01')]));
    ctx.eoValues.beregnesUdFra = 'Angivet dagsløn';
    // Hver ferie i sin egen periode (`resolveIndkomstFerieperioder`): to TAF-ferier i TAF-perioden.
    ctx.eoValues.tafPerioder = [
      ...ctx.eoValues.tafPerioder,
      { id: 'taf-ferie', fra: iso('2024-01-01'), til: iso('2024-01-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined },
    ];
    ctx.eoValues.ferieperioder = [
      { id: 'ferie-1', fra: iso('2024-01-11'), til: iso('2024-01-11') },
      { id: 'ferie-2', fra: iso('2024-01-12'), til: iso('2024-01-12') },
    ];
    ctx.eoValues.fravaerPerioder = [];
    ctx.eoValues.loenindkomstAnsaettelsesforhold[0] = {
      ...ctx.eoValues.loenindkomstAnsaettelsesforhold[0],
      loenperiode: 'dag',
      shSoPct: 0,
      // Kolonnen hedder «FP/FV/SH/SO/St.B.»: Store Bededagstillægget ER en del af det målte tal, og
      // det er et eksplicit tilvalg (indskudte-loentillaeg-contract.md §2a).
      beregnStoreBededagstillaeg: true,
      indtaegtsoplysningerTableData: [
        {
          id: 'row-1',
          col0_maaned: '',
          col1_maaned: '',
          col0_uge: '',
          col1_uge: '',
          col0_dag: toISODateString('2024-01-08'),
          col1_dag: toISODateString('2024-01-12'),
          col2: { kind: 'number', value: 1000 },
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
      // Ved angivet løn følger satserne tiden i satstabellen.
      loenindkomstSatsTableData: [
        { id: 'base', dato: toISODateString('2024-01-01'), shSoPct: 0 },
        { id: 'step', dato: toISODateString('2024-01-10'), shSoPct: 10 },
      ],
    };
    renderLoenindkomstSection({
      ...ctx,
      getLoenindkomstTableHeaders: vi.fn(() => getStandardLoenTableHeaders('dag')),
      resolvePeriodColumns: vi.fn((): readonly [string, string] => ['08-01-2024', '12-01-2024']),
    });

    expect(autoTableMock).toHaveBeenCalled();
    // Ved angivet løn står satsperiodernes tabel før lønrækkerne; lønrækkernes tabel er den sidste.
    const lastCall = autoTableMock.mock.calls.at(-1)?.[1];
    const body = lastCall?.body as Array<Array<{ content: string }>>;
    expect(body[1]?.some((cell) => cell.content === '37,83')).toBe(true);
    expect(body[1]?.some((cell) => cell.content === '1.037,83')).toBe(true);
  });
});
