// @vitest-environment jsdom
import { medSatstabelFraFasteSatser } from '../loenindkomstSatsTabelTestSupport';
import { createDefaultLoenindkomstAnsaettelsesforhold, createErstatningsopgoerelseInitialValues } from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { computeEoSnapshot } from '../../../domain/erstatningsopgoerelse/snapshot/eoSnapshot';
import { STAMDATA_INITIAL_VALUES } from '../../../domain/stamdata/stamdataInitialValues';
import { toISODateString } from '../../../types/branded';
import type { AmountValue } from '../../../schemas/amountExpressionSchema';
import type { StamdataValues } from '../../../schemas/formSchemas';
import { addMoneyOre, zeroMoneyOre } from '../../../domain/money/money';
import type { SelectedElements } from '../../../document/generators/eo/types';
import { formatCurrencyFromOre } from '../../../document/layout/documentFormatUtils';
import { PDF_BASE_LINE_HEIGHT_MM, PDF_LINE_BOTTOM_SPACING_MM } from '../../../document/layout/pdfConfig';
import { withSfggIngenForEmployments } from '../../utils/sfggTestSupport';
import { createPdfDocumentSessionForTest } from './createPdfDocumentSession';

let pdfSession: Awaited<ReturnType<typeof createPdfDocumentSessionForTest>>;

// Minimum Y-afstand mellem to teksters baselines når der skal være mindst én tom linje imellem:
// linje + trailing + linje. Bruges til at håndhæve læsbarheds-luft mellem to tekstafsnit.
const MIN_AFSTAND_MED_TOM_LINJE = 2 * PDF_BASE_LINE_HEIGHT_MM + PDF_LINE_BOTTOM_SPACING_MM;

const MockJsPDF = vi.hoisted(() =>
  class MockJsPDF {
    static lastInstance: MockJsPDF | null = null;
    internal = { pageSize: { width: 210, height: 297 } };
    text = vi.fn();
    private currentFontName = 'helvetica';
    private currentFontStyle = 'normal';
    setFont = vi.fn((fontName: string, fontStyle: string) => {
      this.currentFontName = fontName;
      this.currentFontStyle = fontStyle;
    });
    getFont = vi.fn(() => ({ fontName: this.currentFontName, fontStyle: this.currentFontStyle }));
    setFontSize = vi.fn();
    setTextColor = vi.fn();
    setDisplayMode = vi.fn();
    setProperties = vi.fn();
    splitTextToSize = vi.fn((text: string) => [text]);
    getTextWidth = vi.fn((text: string) => text.length);
    getNumberOfPages = vi.fn(() => 1);
    setPage = vi.fn();
    line = vi.fn();
    setLineWidth = vi.fn();
    addPage = vi.fn();
    save = vi.fn();

    constructor() {
      MockJsPDF.lastInstance = this;
    }
  }
);

const { autoTableMock } = vi.hoisted(() => ({
  autoTableMock: vi.fn((doc: Record<string, unknown>, options: { startY?: number; body?: Array<Array<{ content: string }>> }) => {
    doc.lastAutoTable = { finalY: (options.startY ?? 0) + 20 };
  }),
}));

vi.mock('jspdf-autotable', () => ({
  default: autoTableMock,
}));

vi.mock('jspdf', () => ({ default: MockJsPDF }));

const iso = (value: string) => toISODateString(value);
const asAmountValue = (value: number): AmountValue => ({ kind: 'number', value });

const selected: SelectedElements = {
  opgoerelse: true,
  loenindkomst: false,
  offentligeYdelser: false,
  midlertidigEet: false,
  shDage: false,
  regulering: false,
  okSatser: false,
  sygeferiegodtgoerelse: false,
};

let generateErstatningsopgoerelseDocument: typeof import('../../../document/generators/eo/erstatningsopgoerelseDocument').generateErstatningsopgoerelseDocument;

const buildProjectedDocument = (
  stamdata: StamdataValues,
  eo: ReturnType<typeof createErstatningsopgoerelseInitialValues>
) => {
  const snapshot = computeEoSnapshot({
    revision: 'test-erstatningsopgoerelsePdf.indkomstBreakdownVisibility',
    stamdataValues: stamdata,
    eoValues: medSatstabelFraFasteSatser(withSfggIngenForEmployments(eo)),
  });

  if (!snapshot.data) {
    throw new Error('Kunne ikke bygge testdokument til EO-PDF');
  }

  return snapshot.data.pdfModel;
};

const renderPdf = (
  stamdata: StamdataValues,
  eo: ReturnType<typeof createErstatningsopgoerelseInitialValues>
) => {
  generateErstatningsopgoerelseDocument(pdfSession, stamdata, withSfggIngenForEmployments(eo), selected, {
    visUdkastStempel: false,
    document: buildProjectedDocument(stamdata, eo),
  });
};

const renderPdfWithSelected = (
  stamdata: StamdataValues,
  eo: ReturnType<typeof createErstatningsopgoerelseInitialValues>,
  selectedElements: typeof selected
) => {
  generateErstatningsopgoerelseDocument(pdfSession, stamdata, withSfggIngenForEmployments(eo), selectedElements, {
    visUdkastStempel: false,
    document: buildProjectedDocument(stamdata, eo),
  });
};

const collectTextStrings = (instance: InstanceType<typeof MockJsPDF> | null): string[] => {
  if (!instance) return [];
  const values: string[] = [];
  for (const call of instance.text.mock.calls) {
    const [firstArg] = call;
    if (typeof firstArg === 'string') {
      values.push(firstArg);
      continue;
    }
    if (Array.isArray(firstArg)) {
      for (const item of firstArg) {
        if (typeof item === 'string') values.push(item);
      }
    }
  }
  return values;
};

const getTextsBetween = (texts: readonly string[], startHeader: string, endHeader: string): string[] => {
  const startIndex = texts.indexOf(startHeader);
  if (startIndex === -1) return [];
  const endIndex = texts.indexOf(endHeader);
  const sliceEnd = endIndex === -1 ? texts.length : endIndex;
  return texts.slice(startIndex + 1, sliceEnd);
};

const getTextsFromLastHeader = (texts: readonly string[], header: string): string[] => {
  const startIndex = texts.lastIndexOf(header);
  return startIndex === -1 ? [] : texts.slice(startIndex + 1);
};

// Tekst-kald i rækkefølge med deres Y-baseline. Bruges til region-afgrænset Y-opslag,
// så en gentaget label (fx "I alt", der optræder flere steder i opgørelsen) kan måles
// netop i det afsnit man undersøger, frem for ved sit første globale forekomst.
const collectTextEntries = (
  instance: InstanceType<typeof MockJsPDF> | null
): readonly Readonly<{ text: string; y: number }>[] => {
  if (!instance) return [];
  const entries: { text: string; y: number }[] = [];
  for (const call of instance.text.mock.calls) {
    const [firstArg, , y] = call;
    if (typeof y !== 'number') continue;
    if (typeof firstArg === 'string') {
      entries.push({ text: firstArg, y });
    } else if (Array.isArray(firstArg)) {
      for (const item of firstArg) {
        if (typeof item === 'string') entries.push({ text: item, y });
      }
    }
  }
  return entries;
};

const EET_KLAGE_REGULERINGSLINJE =
  'Hvis der som følge af den verserende klagesag over erhvervsevnetab sker ændringer i ydelse eller virkningstidspunkt, vil kravet blive reguleret tilsvarende.';

const createEmployment = (overrides: Record<string, unknown> = {}) => ({
  ...createDefaultLoenindkomstAnsaettelsesforhold(), arbejdsgiver: 'Privat' as const,
  id: 'af-base',
  // Procent-tilstand med lønrækker kræver feriegodtgørelsen.
  feriePct: 1, retTilSjetteFerieuge: 'Nej' as const,
  ...overrides,
});

// Referenceperioden december 2023 skal have løn – en periode uden løn spærrer.
const medReferenceloenDecember2023 = (eo: ReturnType<typeof createErstatningsopgoerelseInitialValues>) => {
  const employment = eo.loenindkomstAnsaettelsesforhold[0]!;
  eo.loenindkomstAnsaettelsesforhold[0] = {
    ...employment,
    indtaegtsoplysningerTableData: [{
      id: 'row-dec-2023',
      col0_maaned: '12',
      col1_maaned: '2023',
      col0_uge: '',
      col1_uge: '',
      col0_dag: undefined,
      col1_dag: undefined,
      col2: asAmountValue(10000),
      col3: undefined,
      col4: undefined,
      col5: undefined,
    }, ...employment.indtaegtsoplysningerTableData],
  };
};

const buildBaseInput = () => {
  const stamdata: StamdataValues = {
    ...structuredClone(STAMDATA_INITIAL_VALUES),
    skadestype: 'Arbejdsulykke' as const,
    skadedato: iso('2024-01-01'),
  };

  const eo = createErstatningsopgoerelseInitialValues();
  eo.beregnesUdFra = 'Beregningsperiode';
  eo.vedroererPeriodeFra = iso('2024-01-01');
  eo.vedroererPeriodeTil = iso('2024-01-31');
  eo.tafBeregningsperiodeFra = iso('2024-01-01');
  eo.tafBeregningsperiodeTil = iso('2024-01-31');
  eo.tafPerioder = [{ id: 'taf-1', fra: iso('2024-01-01'), til: iso('2024-01-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];

  eo.loenindkomstAnsaettelsesforhold = [
    createEmployment({
      id: 'af-1',
      navnPaaArbejdssted: 'AAB',
      loenudviklingBeregningsgrundlag: 'Ingen',
      indtaegtsoplysningerTableData: [
        {
          id: 'row-1',
          col0_maaned: '1',
          col1_maaned: '2024',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmountValue(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
    }),
  ];

  return { stamdata, eo };
};

describe('erstatningsopgoerelsePdf indkomst-breakdown synlighed', () => {
  beforeEach(async () => {
    pdfSession = await createPdfDocumentSessionForTest();
  });

  beforeAll(async () => {
    const pdfModule = await import('../../../document/generators/eo/erstatningsopgoerelseDocument');
    generateErstatningsopgoerelseDocument = pdfModule.generateErstatningsopgoerelseDocument;
  }, 30000);

  it('viser ferieoplysning under indkomst uden skade for daterede og løse feriedage i TAF-perioden', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.beregnesUdFra = 'Angivet dagsløn';
    eo.dagsloenenUdgoer = asAmountValue(1500);
    eo.eoAngivetLoenLoenudvikling.loenPaaHelligdage = 'Almindelig løn';
    eo.eoAngivetLoenLoenudvikling.loenudviklingBeregningsgrundlag = 'Ingen';
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2024-01-01'), til: iso('2024-01-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: 2 }];
    eo.ferieperioder = [
      { id: 'ferie-1', fra: iso('2023-12-29'), til: iso('2024-01-03') },
      { id: 'ferie-2', fra: iso('2024-01-04'), til: iso('2024-01-05') },
    ];

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    expect(texts).toContain(
      'I perioden blev der afholdt ferie 01-01-2024 - 05-01-2024 samt 2 løse ferie-/feriefridage.'
    );
  });

  it('viser KL-lønaftaler-indkomst som "antal á reguleret løn" uden faktor-tekst', () => {
    const { stamdata, eo } = buildBaseInput();
    stamdata.skadedato = iso('2024-04-01');
    eo.beregnesUdFra = 'Angivet månedsløn';
    eo.maanedsloenenUdgoer = asAmountValue(30000);
    eo.angivetMaanedsloenOpreguleresFraDato = iso('2024-04-01');
    eo.vedroererPeriodeFra = iso('2024-04-01');
    eo.vedroererPeriodeTil = iso('2025-12-31');
    eo.tafBeregningsperiodeFra = iso('2024-04-01');
    eo.tafBeregningsperiodeTil = iso('2025-12-31');
    eo.tafPerioder = [{ id: 'taf-kl', fra: iso('2024-04-01'), til: iso('2025-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.eoAngivetLoenLoenudvikling.loenudviklingBeregningsgrundlag = 'KL-lønaftaler';

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const indkomstLinjer = getTextsBetween(texts, 'Forventet indkomst', 'Indtægter i erstatningsperioden');

    // Basisperioden vises med den uregulerede løn, efterfølgende periode med den
    // kæde-opregulerede løn (30.000 × 1,013 = 30.390,00) – begge uden faktor-tekst.
    expect(indkomstLinjer.some((linje) => linje.includes('á ') && linje.includes('30.000,00') && linje.trimEnd().endsWith('='))).toBe(true);
    expect(indkomstLinjer.some((linje) => linje.includes('á ') && linje.includes('30.390,00') && linje.trimEnd().endsWith('='))).toBe(true);
    // Ingen "x (100 % + d %)"-faktor for KL-lønaftaler.
    expect(indkomstLinjer.some((linje) => linje.includes('(100 %'))).toBe(false);
  });

  it('tilpasser ferieoplysning under indkomst uden skade når der kun er løse feriedage i erstatningsperioden', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.beregnesUdFra = 'Angivet dagsløn';
    eo.dagsloenenUdgoer = asAmountValue(1500);
    eo.eoAngivetLoenLoenudvikling.loenPaaHelligdage = 'Almindelig løn';
    eo.eoAngivetLoenLoenudvikling.loenudviklingBeregningsgrundlag = 'Ingen';
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2024-01-01'), til: iso('2024-01-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: 2 }];

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    expect(texts).toContain('I perioden blev der afholdt 2 løse ferie-/feriefridage.');
  });

  it('tilpasser ferieoplysning under indkomst uden skade når der er flere ferieperioder uden løse feriedage', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.beregnesUdFra = 'Angivet dagsløn';
    eo.dagsloenenUdgoer = asAmountValue(1500);
    eo.eoAngivetLoenLoenudvikling.loenPaaHelligdage = 'Almindelig løn';
    eo.eoAngivetLoenLoenudvikling.loenudviklingBeregningsgrundlag = 'Ingen';
    eo.ferieperioder = [
      { id: 'ferie-1', fra: iso('2024-01-02'), til: iso('2024-01-03') },
      { id: 'ferie-2', fra: iso('2024-01-08'), til: iso('2024-01-09') },
    ];

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    expect(texts).toContain(
      'I perioden blev der afholdt ferie 02-01-2024 - 03-01-2024 og 08-01-2024 - 09-01-2024.'
    );
  });

  it('udelader ferieoplysning under indkomst uden skade når TAF beregnes som måneder', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.beregnesUdFra = 'Angivet månedsløn';
    eo.maanedsloenenUdgoer = asAmountValue(30000);
    eo.eoAngivetLoenLoenudvikling.loenPaaHelligdage = 'Almindelig løn';
    eo.eoAngivetLoenLoenudvikling.loenudviklingBeregningsgrundlag = 'Ingen';
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2024-01-01'), til: iso('2024-01-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.ferieperioder = [{ id: 'ferie-1', fra: iso('2024-01-02'), til: iso('2024-01-03') }];

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    expect(texts.some((text) => text.startsWith('I perioden blev der afholdt'))).toBe(false);
  });

  it('udelader ferieoplysning under indkomst uden skade når ferie ikke ligger i TAF- og erstatningsperioden', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.ferieperioder = [{ id: 'ferie-udenfor', fra: iso('2024-02-01'), til: iso('2024-02-02') }];

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    expect(texts.some((text) => text.startsWith('I perioden blev der afholdt ferie'))).toBe(false);
  });

  it('viser begge lønninger og begge anvendte satser, når tilstanden skifter', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.tafBeregningsperiodeFra = iso('2023-12-01');
    eo.tafBeregningsperiodeTil = iso('2023-12-31');
    eo.vedroererPeriodeTil = iso('2024-02-29');
    eo.tafPerioder = [
      { id: 'taf-1', fra: iso('2024-01-01'), til: iso('2024-01-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined },
      { id: 'taf-2', fra: iso('2024-02-01'), til: iso('2024-02-29'), tilstand: 'delvist-uarbejdsdygtig', loseFeriedage: undefined },
    ];
    medReferenceloenDecember2023(eo);

    renderPdfWithSelected(stamdata, eo, { ...selected, loenindkomst: true, okSatser: true });

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    // 10.000 kr. med 12,5 % feriegodtgørelse og med 1 % ferietillæg.
    expect(texts.filter((text) => text.startsWith('Månedsindkomst'))).toEqual([
      'Månedsindkomst ved uarbejdsdygtighed: 11.250,00\u00A0kr. / 1 måned =',
      'Månedsindkomst ved delvis uarbejdsdygtighed: 10.100,00\u00A0kr. / 1 måned =',
    ]);
    expect(texts.filter((text) => /^Ferie(godtgørelse|tillæg) .*:$/.test(text))).toEqual([
      'Feriegodtgørelse til og med 31-01-2024:', 'Ferietillæg 01-02-2024 - 29-02-2024:',
    ]);
    expect(texts).toContain('12,5 %');
    expect(texts).toContain('1 %');
  });

  it('skjuler pensionslinje når beregnet værdi er 0 kr.', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.loenindkomstAnsaettelsesforhold[0].feriePct = 1;
    eo.loenindkomstAnsaettelsesforhold[0].pensionPct = 0;
    eo.loenindkomstAnsaettelsesforhold[0].indtaegtsoplysningerTableData[0].col5 = asAmountValue(1500);

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts).not.toContain('Arbejdsgivers pensionsbidrag');
    expect(texts).toContain('ATP og anden løn u. tillæg');
  });

  it('skriver kombineret bilagslinje for løn i sygeperioden og offentlige ydelser', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.visBilagsnumre = 'Ja';
    eo.bilagsnumreLoenISygeperioden = '1';
    eo.bilagsnumreOffentligeYdelser = '2';
    eo.offentligeYdelserRows = [
      {
        id: 'oy-1',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-01-31'),
        ydelsestype: 'Sygedagpenge',
        ydelse: asAmountValue(1000),
        tillaeg: undefined,
      },
    ];

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    expect(texts).toContain('Dokumentation vedlægges som ');
    expect(texts).toContain('bilag\u00A01 og 2.');
    expect(texts).not.toContain('bilag\u00A01.');
    expect(texts).not.toContain('bilag\u00A02.');
  });

  it('viser kun "Ingen" i TAF-sektionen når tabt arbejdsfortjeneste er fravalgt trods stale felter', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.kravPaaTabtArbejdsfortjeneste = 'Nej';
    eo.tafArbejdsstatus = 'Førtidspension';
    eo.differencekravDato = iso('2024-02-01');

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const tafBlock = getTextsBetween(texts, 'Tabt arbejdsfortjeneste', 'Øvrige krav');

    expect(tafBlock).toContain('Ingen');
    expect(tafBlock).not.toContain('Den 1. februar 2024 var skadelidte på førtidspension og således fortsat uarbejdsdygtig.');
    expect(tafBlock).not.toContain('Erstatningsperiode med tabt arbejdsfortjeneste');
    expect(tafBlock).not.toContain('01-01-2024 - 31-01-2024');
  });

  it.each(['Ja', 'Nej'] as const)('viser kun maksimum-sætningen ved krav=%s når tidligere S/S max er valgt trods bevarede felter', (krav) => {
    const { stamdata, eo } = buildBaseInput();
    eo.kravPaaSvieSmerteGodtgoerelse = krav;
    eo.tidligereSsMax = 'Ja';
    eo.svieSmerteHelbredsstatus = 'Sygemeldt';
    eo.svieSmerteSatserAar = 2026;
    eo.svieSmerteDelvisSygemeldingSats = 'fuld';
    eo.svieSmertePerioder = [
      { id: 'ss-1', fra: iso('2024-01-01'), til: iso('2024-01-31'), tilstand: 'sygemeldt' },
    ];

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const svieBlock = getTextsBetween(texts, 'Svie- og smertegodtgørelse', 'Tabt arbejdsfortjeneste');

    // Den oplyste udtømte ramme forklarer fraværet af et beløb ved både Ja og Nej til aktuelt krav.
    expect(svieBlock).toContain('Maksimum for svie- og smertegodtgørelse er nået i tidligere erstatningsopgørelse.');
    expect(svieBlock).not.toContain('Ingen');
    expect(svieBlock).not.toContain('Den 1. februar 2024 var skadelidte fortsat sygemeldt.');
    expect(svieBlock).not.toContain('Sygeperiode med svie- og smertegodtgørelse');
    expect(svieBlock).not.toContain('01-01-2024 - 31-01-2024');
  });

  it('udelader svie/smerte ved Skjul selv med tidligere maksimum valgt', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.kravPaaSvieSmerteGodtgoerelse = 'Skjul';
    eo.tidligereSsMax = 'Ja';
    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);
    expect(texts).not.toContain('Svie- og smertegodtgørelse');
    expect(texts).not.toContain('Maksimum for svie- og smertegodtgørelse er nået i tidligere erstatningsopgørelse.');
  });

  it('skriver Ingen ved Nej uden tidligere maksimum valgt', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.kravPaaSvieSmerteGodtgoerelse = 'Nej';
    eo.tidligereSsMax = 'Nej';
    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const svieBlock = getTextsBetween(texts, 'Svie- og smertegodtgørelse', 'Tabt arbejdsfortjeneste');
    expect(svieBlock).toContain('Ingen');
    expect(svieBlock).not.toContain('Maksimum for svie- og smertegodtgørelse er nået i tidligere erstatningsopgørelse.');
  });

  it('skriver maksimum-sætningen i stedet for et misvisende "(reduceret til max)" ved 0 kr.', () => {
    // Maksimum var brugt op af tidligere opgørelser, så kravet er ikke reduceret TIL maksimum –
    // det bortfalder. Tilstanden er den samme som togglen og skrives ordret ens.
    const { stamdata, eo } = buildBaseInput();
    eo.eoNummer = '2';
    eo.kravPaaSvieSmerteGodtgoerelse = 'Ja';
    eo.tidligereSsMax = 'Nej';
    eo.svieSmerteSatserAar = 2024;
    eo.svieSmerteDelvisSygemeldingSats = 'fuld';
    eo.svieSmerteTidligereTotal = asAmountValue(100_000);
    eo.svieSmertePerioder = [
      { id: 'ss-1', fra: iso('2024-01-01'), til: iso('2024-01-31'), tilstand: 'sygemeldt' },
    ];

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const svieBlock = getTextsBetween(texts, 'Svie- og smertegodtgørelse', 'Tabt arbejdsfortjeneste');

    expect(svieBlock).toContain('Maksimum for svie- og smertegodtgørelse er nået i tidligere erstatningsopgørelse.');
    expect(svieBlock.some((text) => text.includes('(reduceret til max)'))).toBe(false);
  });

  it('tier om et indtastet 0 i "tidligere opgjort", præcis som ved et tomt felt', () => {
    // `0` er ikke et svar: advarslen står, og papiret må derfor ikke samtidig oplyse
    // modparten om et beløb, programmet siger mangler.
    const { stamdata, eo } = buildBaseInput();
    eo.eoNummer = '2';
    eo.kravPaaSvieSmerteGodtgoerelse = 'Ja';
    eo.tidligereSsMax = 'Nej';
    eo.svieSmerteSatserAar = 2024;
    eo.svieSmerteDelvisSygemeldingSats = 'fuld';
    eo.svieSmerteTidligereTotal = asAmountValue(0);
    eo.svieSmertePerioder = [
      { id: 'ss-1', fra: iso('2024-01-01'), til: iso('2024-01-31'), tilstand: 'sygemeldt' },
    ];

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const svieBlock = getTextsBetween(texts, 'Svie- og smertegodtgørelse', 'Tabt arbejdsfortjeneste');

    expect(svieBlock.some((text) => text.includes('for tidligere perioder'))).toBe(false);
  });

  it('trykker det forligsreducerede loft, så læseren ikke selv skal gange', () => {
    // Uden det står kun de ureducerede tal, og det loft, beregningen faktisk bruger, findes intet
    // sted i papiret.
    const { stamdata, eo } = buildBaseInput();
    eo.kravPaaSvieSmerteGodtgoerelse = 'Ja';
    eo.tidligereSsMax = 'Nej';
    eo.svieSmerteSatserAar = 2024;
    eo.svieSmerteDelvisSygemeldingSats = 'fuld';
    eo.forligAnsvarsgradProcent = 50;
    eo.svieSmertePerioder = [
      { id: 'ss-1', fra: iso('2024-01-01'), til: iso('2024-01-31'), tilstand: 'sygemeldt' },
    ];

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const takstLinje = texts.find((text) => text.startsWith('Taksten udgør'));

    expect(takstLinje).toContain('svarende til');
    // 2024: 230 kr./dag og 88.500 kr. i maksimum; ved 50 % forlig 115 kr. og 44.250 kr.
    expect(takstLinje).toContain('44.250');
    expect(takstLinje).toContain('88.500');
  });

  it('skjuler "I alt:" når kun én del-linje vises', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.loenindkomstAnsaettelsesforhold[0].loenPaaHelligdage = 'SH-udbetaling';
    eo.loenindkomstAnsaettelsesforhold[0].fuldLoenUnderFerie = 'Nej';
    eo.loenindkomstAnsaettelsesforhold[0].feriePct = 0;
    eo.loenindkomstAnsaettelsesforhold[0].fritvalgPct = 0;
    eo.loenindkomstAnsaettelsesforhold[0].shSoPct = 0;
    eo.loenindkomstAnsaettelsesforhold[0].storeBededagPct = 0;
    eo.loenindkomstAnsaettelsesforhold[0].pensionPct = 0;
    eo.loenindkomstAnsaettelsesforhold[0].indtaegtsoplysningerTableData[0].col5 = undefined;

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const arbejdsstedStartIndex = texts.indexOf('AAB');
    const dagsindkomstIndex = texts.findIndex((text) => text.startsWith('Dagsindkomst:'));
    const arbejdsstedBlock = arbejdsstedStartIndex === -1
      ? []
      : texts.slice(arbejdsstedStartIndex + 1, dagsindkomstIndex === -1 ? texts.length : dagsindkomstIndex);

    expect(arbejdsstedBlock).toContain('Løn i beregningsperioden');
    expect(arbejdsstedBlock).not.toContain('I alt:');
  });

  it('viser det beløb, der udgår for feriedage ved løn under ferie i arbejdsdage', () => {
    const { stamdata, eo } = buildBaseInput();
    Object.assign(eo.loenindkomstAnsaettelsesforhold[0]!, {
      loenPaaHelligdage: 'SH-udbetaling', fuldLoenUnderFerie: 'Ja',
      feriePct: 1, retTilSjetteFerieuge: 'Nej', fritvalgPct: 0, shSoPct: 0, storeBededagPct: 0, pensionPct: 0,
    });
    Object.assign(eo.loenindkomstAnsaettelsesforhold[0]!.indtaegtsoplysningerTableData[0]!, {
      col2: asAmountValue(22_000), col3: undefined, col4: undefined, col5: undefined,
    });
    const linjer = (): readonly string[] => {
      renderPdf(stamdata, eo);
      const texts = collectTextStrings(MockJsPDF.lastInstance);
      return texts.slice(texts.indexOf('AAB') + 1, texts.findIndex((text) => text.startsWith('Dagsindkomst:')))
        .map((text) => text.replaceAll('\u00a0', ' '));
    };

    // Januar 2024 har 22 arbejdsdage uden nytårsdag; to af dem er ferie.
    eo.fravaerPerioder = [{ id: 'ferie', fra: iso('2024-01-08'), til: iso('2024-01-09') }];
    expect(linjer().slice(0, 8)).toEqual([
      'Løn i beregningsperioden', '22.000,00 kr.',
      'Heraf udgår løn for 2 feriedage', '- 2.000,00 kr.',
      'Feriegodtgørelse (12,50 %)', '2.500,00 kr.',
      'I alt:', '22.500,00 kr.',
    ]);

    eo.fravaerPerioder = [{ id: 'ferie', fra: iso('2024-01-08'), til: iso('2024-01-08') }];
    expect(linjer()).toContain('Heraf udgår løn for 1 feriedag');

    eo.fravaerPerioder = [];
    expect(linjer().some((text) => text.startsWith('Heraf udgår'))).toBe(false);
  });

  it('viser sektionen "Allerede modtaget tabt arbejdsfortjeneste" når tidligere modtaget TAF er indtastet', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.tidligereModtagetTaf = asAmountValue(5000);

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts).toContain('Allerede modtaget tabt arbejdsfortjeneste');
    expect(texts).toContain('Der er allerede betalt tabt arbejdsfortjeneste for perioden med');
  });

  it('viser TAF-formlen med tidligere betalt beløb uden for forligsparantesen', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.forligAnsvarsgradBroek = '1/3';
    eo.tidligereModtagetTaf = asAmountValue(25000);

    const model = buildProjectedDocument(stamdata, eo);
    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const beregnetKravHeaderIndex = texts.indexOf('Beregnet krav');
    const beregnetKravLinje = beregnetKravHeaderIndex === -1 ? null : texts[beregnetKravHeaderIndex + 1];
    const loenTotalOre =
      model.tabtArbejdsfortjeneste.loenudvikling?.loenudviklingTotal.status === 'ok'
        ? model.tabtArbejdsfortjeneste.loenudvikling.loenudviklingTotal.value
        : zeroMoneyOre();
    const tafTotalOre =
      model.tabtArbejdsfortjeneste.tafIndtaegter?.total.status === 'ok'
        ? model.tabtArbejdsfortjeneste.tafIndtaegter.total.value
        : zeroMoneyOre();

    expect(beregnetKravLinje).toBe(
      `1/3 x (${formatCurrencyFromOre(loenTotalOre)} - ${formatCurrencyFromOre(tafTotalOre)}\u00A0kr.) - 25.000,00\u00A0kr. =`
    );
  });

  it('skjuler sektionen "Allerede modtaget tabt arbejdsfortjeneste" når tidligere modtaget TAF ikke er indtastet', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.tidligereModtagetTaf = undefined;

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts).not.toContain('Allerede modtaget tabt arbejdsfortjeneste');
    expect(texts).not.toContain('Der er allerede betalt tabt arbejdsfortjeneste for perioden med');
  });

  it('viser kun "kr." på sidste led i TAF-regnestykket før lighedstegnet', () => {
    const { stamdata, eo } = buildBaseInput();

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);

    const regnestykkeLinje = texts.find((text) => /^[\d.]+,\d{2} - [\d.]+,\d{2}/.test(text) && text.includes(' =') && text.includes('kr.'));
    expect(regnestykkeLinje).toBeDefined();
    expect(regnestykkeLinje).not.toContain('kr. -');
    expect(regnestykkeLinje).toMatch(/ - [\d.]+,\d{2}\s*kr\. =/);
    const krForekomsterFoerLigmed = (regnestykkeLinje ?? '').split('=')[0]?.match(/kr\./g)?.length ?? 0;
    expect(krForekomsterFoerLigmed).toBe(1);
  });

  it('viser kun én samlet "I alt" i forventet indkomst – ingen subtotal per ansættelsesforhold', () => {
    const { stamdata, eo } = buildBaseInput();
    stamdata.skadedato = iso('2023-07-01');
    eo.vedroererPeriodeFra = iso('2023-07-01');
    eo.vedroererPeriodeTil = iso('2025-12-21');
    eo.tafBeregningsperiodeFra = iso('2023-07-01');
    eo.tafBeregningsperiodeTil = iso('2023-07-31');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2023-07-01'), til: iso('2025-12-21'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.loenindkomstAnsaettelsesforhold = [
      createEmployment({
        id: 'af-1',
        navnPaaArbejdssted: 'Tandlægerne Toft og Vedsted',
        loenudviklingBeregningsgrundlag: 'Overenskomst',
        overenskomstId: 'bygge-anlaeg',
        feriePct: 1, retTilSjetteFerieuge: 'Nej',
        loenPaaHelligdage: 'Almindelig løn',
        indtaegtsoplysningerTableData: [
          {
            id: 'af-1-row-1',
            col0_maaned: '7',
            col1_maaned: '2023',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(31829.38),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
      createEmployment({
        id: 'af-2',
        navnPaaArbejdssted: 'Nillers Nisseforretning',
        loenudviklingBeregningsgrundlag: 'Ingen',
        indtaegtsoplysningerTableData: [
          {
            id: 'af-2-row-1',
            col0_maaned: '7',
            col1_maaned: '2023',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(32642.83),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
    ];

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const loenudviklingBlock = getTextsBetween(
      texts,
      'Forventet indkomst',
      'Indtægter i erstatningsperioden'
    );

    const nillersHeaderIndex = loenudviklingBlock.indexOf('Nillers Nisseforretning');
    expect(nillersHeaderIndex).toBeGreaterThanOrEqual(0);

    // Begge ansættelsesforholds linjer står uden egen subtotal; der er præcis ÉN
    // samlet "I alt"-linje til sidst i forventet indkomst.
    expect(loenudviklingBlock.filter((text) => text === 'I alt').length).toBe(1);
    // "I alt"-linjen kommer efter begge ansættelsesforhold.
    const totalIndex = loenudviklingBlock.lastIndexOf('I alt');
    expect(totalIndex).toBeGreaterThan(nillersHeaderIndex);
  });

  it('opgør forventet indkomst per ansættelsesforhold når flere indgår i TAF-grundlaget med forskellige reguleringsgrundlag', () => {
    const { stamdata, eo } = buildBaseInput();
    stamdata.skadedato = iso('2023-07-01');
    eo.vedroererPeriodeFra = iso('2023-07-01');
    eo.vedroererPeriodeTil = iso('2025-12-21');
    eo.tafBeregningsperiodeFra = iso('2023-07-01');
    eo.tafBeregningsperiodeTil = iso('2023-07-31');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2023-07-01'), til: iso('2025-12-21'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.loenindkomstAnsaettelsesforhold = [
      createEmployment({
        id: 'af-1',
        navnPaaArbejdssted: 'Tandlægerne Toft og Vedsted',
        loenudviklingBeregningsgrundlag: 'Overenskomst',
        overenskomstId: 'bygge-anlaeg',
        feriePct: 1, retTilSjetteFerieuge: 'Nej',
        loenPaaHelligdage: 'Almindelig løn',
        // Eksplicit reguleringsdato, der adskiller sig fra det andet ansættelsesforhold.
        saerligFraDatoRegulering: iso('2023-05-02'),
        indtaegtsoplysningerTableData: [
          {
            id: 'af-1-row-1',
            col0_maaned: '7',
            col1_maaned: '2023',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(31829.38),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
      createEmployment({
        id: 'af-2',
        navnPaaArbejdssted: 'Nillers Nisseforretning',
        loenudviklingBeregningsgrundlag: 'Ingen',
        saerligFraDatoRegulering: iso('2023-04-16'),
        indtaegtsoplysningerTableData: [
          {
            id: 'af-2-row-1',
            col0_maaned: '7',
            col1_maaned: '2023',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(32642.83),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
    ];

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);

    // Ét ansættelsesforhold reguleres (overenskomst → "tillagt efterfølgende lønstigninger"),
    // det andet reguleres ikke (Ingen → ingen tillægstekst). Hver med egen reguleringsdato.
    expect(texts).toContain(
      'Beregnes som lønnen opgjort således: Tandlægerne Toft og Vedsted på den manuelt angivne reguleringsdato (02-05-2023) tillagt efterfølgende lønstigninger og Nillers Nisseforretning på den manuelt angivne reguleringsdato (16-04-2023).'
    );
    // Den gamle samlede formulering må ikke optræde, når flere ansættelsesforhold indgår.
    expect(texts.some((text) => text.startsWith('Beregnes som lønnen opgjort per '))).toBe(false);
  });

  it('formaterer hypotetiske offentlige ydelser med én samlet total i indkomst uden skade', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.vedroererPeriodeFra = iso('2024-12-01');
    eo.vedroererPeriodeTil = iso('2025-01-31');
    eo.tafBeregningsperiodeFra = iso('2024-12-01');
    eo.tafBeregningsperiodeTil = iso('2024-12-31');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2024-12-01'), til: iso('2025-01-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.regulerOffentligeYdelser = 'Ja';
    eo.offentligeYdelserRows = [
      {
        id: 'oy-1',
        fraDato: toISODateString('2024-12-01'),
        tilDato: toISODateString('2024-12-31'),
        ydelsestype: 'dagpenge',
        ydelse: asAmountValue(1000),
        tillaeg: undefined,
      },
      {
        id: 'oy-2',
        fraDato: toISODateString('2024-12-01'),
        tilDato: toISODateString('2024-12-31'),
        ydelsestype: 'sygedagpenge',
        ydelse: asAmountValue(500),
        tillaeg: undefined,
      },
    ];

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const loenudviklingBlock = getTextsBetween(
      texts,
      'Forventet indkomst',
      'Indtægter i erstatningsperioden'
    );

    // "Forventet indkomst"-beskrivelsen skrives som TO selvstændige afsnit (løn-sætning og
    // offentlige-ydelser-sætning hver sit writer-kald), så de får normal afsnits-linjeafstand
    // ens med ferie-/fravær-linjen. Hver sætning er derfor sin egen tekst-streng i blokken.
    expect(loenudviklingBlock).toContain('Opgøres på baggrund af lønnen ved beregningsperiodens udløb (31-12-2024).');
    expect(loenudviklingBlock).toContain('Offentlige ydelser beregnes per 31. december 2024 med statslig regulering per 1. januar.');
    expect(loenudviklingBlock).toContain('Dagpenge');
    expect(loenudviklingBlock).toContain('Sygedagpenge');
    // Her har løn-kilden ingen segmentlinjer (kun beskrivende tekst), så den får ingen
    // navn-underoverskrift – en overskrift uden efterfølgende indhold ville være forkert (B4).
    expect(loenudviklingBlock).not.toContain('AAB');
    expect(loenudviklingBlock.some((text) => text.includes('ydelse pr. arbejdsdag'))).toBe(false);
    expect(loenudviklingBlock.some((text) => text.includes('ydelse pr. måned'))).toBe(false);
    // Forventet indkomst har præcis ÉN samlet "I alt"-linje til sidst – ingen per-kilde delsummer.
    expect(loenudviklingBlock.some((text) => text.startsWith('I alt Dagpenge'))).toBe(false);
    expect(loenudviklingBlock.some((text) => text.startsWith('I alt Sygedagpenge'))).toBe(false);
    expect(loenudviklingBlock).not.toContain('Samlet offentlige ydelser (hypotetisk)');
    expect(loenudviklingBlock.filter((text) => text === 'I alt')).toHaveLength(1);

    // Med MERE end én indtægtskilde (dagpenge + sygedagpenge) er der en tom linje før
    // "I alt": gabet fra sidste segmentlinje til totalen er mindst én tom linje.
    const entries = collectTextEntries(MockJsPDF.lastInstance);
    const forventetStart = entries.findIndex((e) => e.text === 'Forventet indkomst');
    const indtaegterStart = entries.findIndex((e) => e.text === 'Indtægter i erstatningsperioden');
    const regionEnd = indtaegterStart === -1 ? entries.length : indtaegterStart;
    const totalEntryIndex = entries.findIndex((e, i) => i > forventetStart && i < regionEnd && e.text === 'I alt');
    const sidsteSegmentY = entries[totalEntryIndex - 1]?.y;
    const totalY = entries[totalEntryIndex]?.y;
    expect(typeof sidsteSegmentY).toBe('number');
    expect(typeof totalY).toBe('number');
    expect((totalY as number) - (sidsteSegmentY as number)).toBeGreaterThanOrEqual(MIN_AFSTAND_MED_TOM_LINJE - 0.001);
  });

  it('udelader tom linje før "I alt" i forventet indkomst når kun én indtægtskilde indgår', () => {
    const { stamdata, eo } = buildBaseInput();
    // Én indtægtskilde (ét ansættelsesforhold) reguleret via overenskomst over flere år,
    // så lønudviklingen splittes i flere segmenter (regulering per 1. januar) og en samlet
    // "I alt"-linje fortsat vises – men uden tom linje før, da der kun er én kilde.
    stamdata.skadedato = iso('2023-07-01');
    eo.vedroererPeriodeFra = iso('2023-07-01');
    eo.vedroererPeriodeTil = iso('2025-12-31');
    eo.tafBeregningsperiodeFra = iso('2023-07-01');
    eo.tafBeregningsperiodeTil = iso('2023-07-31');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2023-07-01'), til: iso('2025-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.loenindkomstAnsaettelsesforhold = [
      createEmployment({
        id: 'af-1',
        navnPaaArbejdssted: 'Tandlægerne Toft og Vedsted',
        loenudviklingBeregningsgrundlag: 'Overenskomst',
        overenskomstId: 'bygge-anlaeg',
        feriePct: 1, retTilSjetteFerieuge: 'Nej',
        loenPaaHelligdage: 'Almindelig løn',
        indtaegtsoplysningerTableData: [
          {
            id: 'af-1-row-1',
            col0_maaned: '7',
            col1_maaned: '2023',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(31829.38),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
    ];

    renderPdf(stamdata, eo);

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const loenudviklingBlock = getTextsBetween(texts, 'Forventet indkomst', 'Indtægter i erstatningsperioden');
    // Flere segmenter (regulering per 1. januar) → "I alt" vises stadig.
    expect(loenudviklingBlock.filter((text) => text === 'I alt')).toHaveLength(1);

    const entries = collectTextEntries(MockJsPDF.lastInstance);
    const forventetStart = entries.findIndex((e) => e.text === 'Forventet indkomst');
    const indtaegterStart = entries.findIndex((e) => e.text === 'Indtægter i erstatningsperioden');
    const regionEnd = indtaegterStart === -1 ? entries.length : indtaegterStart;
    const totalEntryIndex = entries.findIndex((e, i) => i > forventetStart && i < regionEnd && e.text === 'I alt');
    const sidsteSegmentY = entries[totalEntryIndex - 1]?.y;
    const totalY = entries[totalEntryIndex]?.y;
    expect(typeof sidsteSegmentY).toBe('number');
    expect(typeof totalY).toBe('number');
    // Ingen tom linje før totalen: gabet er præcis én linje (mindre end en tom-linje-afstand).
    expect((totalY as number) - (sidsteSegmentY as number)).toBeLessThan(MIN_AFSTAND_MED_TOM_LINJE - 0.001);
  });

  it('indsætter præcis én tom linje mellem "Beregnes som ..."-introteksten og første indkomstsegment', () => {
    // Samme scenarie som ovenfor: én indtægtskilde reguleret via overenskomst → introteksten
    // ("Beregnes som ... tillagt efterfølgende lønstigninger.") efterfølges direkte af
    // segmentlinjer (ingen underoverskrift). Der skal være nøjagtig én tom linje imellem –
    // hverken nul (som før) eller to.
    const { stamdata, eo } = buildBaseInput();
    stamdata.skadedato = iso('2023-07-01');
    eo.vedroererPeriodeFra = iso('2023-07-01');
    eo.vedroererPeriodeTil = iso('2025-12-31');
    eo.tafBeregningsperiodeFra = iso('2023-07-01');
    eo.tafBeregningsperiodeTil = iso('2023-07-31');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2023-07-01'), til: iso('2025-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.loenindkomstAnsaettelsesforhold = [
      createEmployment({
        id: 'af-1',
        navnPaaArbejdssted: 'Tandlægerne Toft og Vedsted',
        loenudviklingBeregningsgrundlag: 'Overenskomst',
        overenskomstId: 'bygge-anlaeg',
        feriePct: 1, retTilSjetteFerieuge: 'Nej',
        loenPaaHelligdage: 'Almindelig løn',
        indtaegtsoplysningerTableData: [
          {
            id: 'af-1-row-1',
            col0_maaned: '7',
            col1_maaned: '2023',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(31829.38),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
    ];

    renderPdf(stamdata, eo);

    const entries = collectTextEntries(MockJsPDF.lastInstance);
    const forventetStart = entries.findIndex((e) => e.text === 'Forventet indkomst');
    expect(forventetStart).toBeGreaterThanOrEqual(0);
    const introEntry = entries.find((e, i) => i > forventetStart && e.text.startsWith('Beregnes som '));
    expect(introEntry).toBeDefined();
    const introIndex = entries.indexOf(introEntry!);
    const førsteSegment = entries.find((e, i) => i > introIndex && /^\d{2}-\d{2}-\d{4} - /.test(e.text));
    expect(førsteSegment).toBeDefined();
    const gap = (førsteSegment!.y) - (introEntry!.y);
    // Mindst én tom linje (≥ MIN_AFSTAND_MED_TOM_LINJE), men ikke to (< én ekstra linjehøjde oveni).
    expect(gap).toBeGreaterThanOrEqual(MIN_AFSTAND_MED_TOM_LINJE - 0.001);
    expect(gap).toBeLessThan(MIN_AFSTAND_MED_TOM_LINJE + PDF_BASE_LINE_HEIGHT_MM - 0.001);
  });

  it('viser kun reguleringsværdier og princip-tekst i bilaget for regulering af offentlige ydelser – ikke selve ydelses-udregningen', () => {
    const { stamdata, eo } = buildBaseInput();
    stamdata.skadelidte = 'Testi Testesen';
    eo.vedroererPeriodeFra = iso('2024-12-01');
    eo.vedroererPeriodeTil = iso('2025-01-31');
    eo.tafBeregningsperiodeFra = iso('2024-12-01');
    eo.tafBeregningsperiodeTil = iso('2024-12-31');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2024-12-01'), til: iso('2025-01-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.regulerOffentligeYdelser = 'Ja';
    eo.offentligeYdelserRows = [
      {
        id: 'oy-1',
        fraDato: toISODateString('2024-12-01'),
        tilDato: toISODateString('2024-12-31'),
        ydelsestype: 'dagpenge',
        ydelse: asAmountValue(1000),
        tillaeg: undefined,
      },
      {
        id: 'oy-2',
        fraDato: toISODateString('2024-12-01'),
        tilDato: toISODateString('2024-12-31'),
        ydelsestype: 'sygedagpenge',
        ydelse: asAmountValue(500),
        tillaeg: undefined,
      },
    ];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      regulering: true,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const bilagStartIndex = texts.indexOf('Regulering af offentlige ydelser');
    const closingText =
      'Offentlige ydelser fremskrives årligt per 1. januar med tilpasningsprocenten + 2 %, svarende til den almene statslige regulering af offentlige ydelser.';
    // Afgræns bilag-blokken til netop denne side: princip-teksten er sidens sidste linje,
    // så vi slicer til og med den (ellers ville efterfølgende bilag-sider lække ind og
    // forstyrre `not.toContain`-tjekkene nedenfor).
    const closingIndex = texts.indexOf(closingText, bilagStartIndex + 1);
    const bilagBlock =
      bilagStartIndex === -1 || closingIndex === -1
        ? []
        : texts.slice(bilagStartIndex + 1, closingIndex + 1);

    expect(bilagBlock).toContain('Regulering foretages med afsæt i værdier den');
    expect(bilagBlock).toContain('31-12-2024');
    expect(bilagBlock).toContain('Periode');
    expect(bilagBlock).toContain('01-12-2024 - 31-01-2025');
    expect(bilagBlock).toContain('Reguleringsværdier');
    // Skadelidtes navn udelades bevidst i regulerings-bilaget (fremgår af brevhovedet).
    expect(bilagBlock).not.toContain('Skadelidte');
    expect(bilagBlock).not.toContain('Testi Testesen');
    // Selve udregningen af de regulerede ydelser vises IKKE her – kun reguleringsværdierne
    // og princip-teksten. Per-ydelse underoverskrifter ("Dagpenge"/"Sygedagpenge"),
    // segmentlinjer og "I alt"-totalen fremgår alene på selve erstatningsopgørelsen.
    expect(bilagBlock).not.toContain('Dagpenge');
    expect(bilagBlock).not.toContain('Sygedagpenge');
    expect(bilagBlock).not.toContain('I alt');
    expect(bilagBlock).toContain(closingText);
  });

  // Bevidst valg: forbeholdene står sidst i TAF-beregningen under «Forbehold» – også når øvrige krav
  // står på sin standard «Skjul».
  it('trykker kontanthjælps-forbeholdet under "Forbehold" sidst i TAF-afsnittet', () => {
    const { stamdata, eo } = buildBaseInput();
    expect(eo.kravPaaOevrigeErstatningskrav).toBe('Skjul');
    eo.offentligeYdelserRows = [
      {
        id: 'oy-1',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-01-31'),
        ydelsestype: 'kontanthjaelp',
        ydelse: asAmountValue(5000),
        tillaeg: undefined,
      },
    ];

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);

    const tafBlock = getTextsBetween(texts, 'Tabt arbejdsfortjeneste', 'Samlet erstatningskrav');
    const forbeholdIndex = tafBlock.indexOf('Forbehold');
    expect(forbeholdIndex).toBeGreaterThan(tafBlock.indexOf('Beregnet krav'));
    expect(tafBlock.slice(forbeholdIndex + 1)).toEqual(['Skadelidte har modtaget kontanthjælp i erstatningsperioden. Kræves ydelsen tilbagebetalt som følge af erstatningsudbetaling, vil kravet blive forhøjet.']);
  });

  it('viser sygeferiegodtgørelse som særskilt indtægt og fradrag i beregnet TAF-krav', () => {
    const { stamdata, eo } = buildBaseInput();
    stamdata.skadedato = iso('2025-01-06');
    eo.vedroererPeriodeFra = iso('2025-01-06');
    eo.vedroererPeriodeTil = iso('2025-01-10');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2025-01-06'), til: iso('2025-01-10'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.loenindkomstAnsaettelsesforhold = [
      createEmployment({
        id: 'af-1',
        navnPaaArbejdssted: 'AAB',
        loenudviklingBeregningsgrundlag: 'Ingen',
        indtaegtsoplysningerTableData: [
          {
            id: 'row-1',
            col0_maaned: '1',
            col1_maaned: '2025',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(10000),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
    ];
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmountValue(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const model = buildProjectedDocument(stamdata, eo);
    const loenudviklingTotal = model.tabtArbejdsfortjeneste.loenudvikling?.loenudviklingTotal;
    const tafIndtaegterTotal = model.tabtArbejdsfortjeneste.tafIndtaegter?.total;
    const sygeferiegodtgoerelseOre = model.tabtArbejdsfortjeneste.sygeferiegodtgoerelse.totalOre;

    // Bruttokravet er 4 dage x 100 kr = 40000 øre. Fradraget for feriepenge modtaget i
    // perioden beregnes med de lovbestemte 12,5 % af lønnen (uafhængigt af feriePct), så
    // nettokravet er 17272 øre.
    expect(sygeferiegodtgoerelseOre).toBe(17272);
    expect(loenudviklingTotal?.status).toBe('ok');
    expect(tafIndtaegterTotal?.status).toBe('ok');
    if (loenudviklingTotal?.status !== 'ok' || tafIndtaegterTotal?.status !== 'ok') {
      throw new Error('Forventede beregnelige TAF-totaler i EO-PDF-test');
    }

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts).toContain('Sygeferiegodtgørelse');
    expect(texts.some((text) => text.includes(formatCurrencyFromOre(sygeferiegodtgoerelseOre)))).toBe(true);
    expect(texts).toContain(
      `${formatCurrencyFromOre(loenudviklingTotal.value)} - ${formatCurrencyFromOre(addMoneyOre(tafIndtaegterTotal.value, sygeferiegodtgoerelseOre))}\u00A0kr. =`
    );
  });

  it('skjuler sygeferiegodtgørelse i EO-pdf når alle relevante ansættelsesforhold står til Ingen', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ingen',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const model = buildProjectedDocument(stamdata, eo);
    expect(model.tabtArbejdsfortjeneste.sygeferiegodtgoerelse.perAnsaettelsesforhold).toEqual([]);

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const beregnetKravHeaderIndex = texts.indexOf('Beregnet krav');
    const beregnetKravLinje = beregnetKravHeaderIndex === -1 ? null : texts[beregnetKravHeaderIndex + 1];

    expect(texts).not.toContain('Sygeferiegodtgørelse');
    expect(beregnetKravLinje).not.toContain(' - 0,00');
  });

  it('viser ikke bilagssiden for sygeferiegodtgørelse når PDF-elementet er valgt men alle relevante ansættelsesforhold står til Ingen', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ingen',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts).not.toContain('Sygeferiegodtgørelse');
    expect(texts).not.toContain('Beregnes ud fra:');
    expect(texts).not.toContain('Fra-dato | Til-dato | Sats | Antal dage | Feriepengekrav');
  });

  it('viser manuel SFGG-tekst med brugerens "Beløbet er i henhold til"-tekst', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmountValue(100),
      sfggManuelBeloebIHenholdTil: 'kollegas lønoplysninger',
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts).toContain('Sygeferiegodtgørelse beregnes i henhold til');
    expect(texts).toContain('Kollegas lønoplysninger');
    expect(texts).not.toContain('Beregnes ud fra: Manuelt angivet');
  });

  it('viser referencesats-blok med referenceperiodeoplysninger ved referenceperiodebaseret SFGG', () => {
    const { stamdata, eo } = buildBaseInput();
    medReferenceloenDecember2023(eo);
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ferieloven',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      // Referenceperioden skal ligge FØR første TAF-periode (validator-regel); TAF starter 2024-01-01.
      sfggReferenceperiodeFra: iso('2023-12-01'),
      sfggReferenceperiodeTil: iso('2023-12-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const document = buildProjectedDocument(stamdata, eo);
    const renderValues = structuredClone(eo);
    renderValues.beregnesUdFra = 'Angivet dagsløn';
    renderValues.dagsloenenUdgoer = asAmountValue(1500);

    generateErstatningsopgoerelseDocument(pdfSession, stamdata, renderValues, {
      ...selected,
      sygeferiegodtgoerelse: true,
    }, {
      visUdkastStempel: false,
      document,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const sfggTexts = getTextsFromLastHeader(texts, 'Sygeferiegodtgørelse');

    expect(texts).toContain('Referencesats');
    expect(texts).toContain('Opgøres som den gennemsnitlige feriepengebetaling i referenceperioden.');
    expect(texts).toContain('Referenceperiode');
    expect(texts).toContain('01-12-2023 - 31-12-2023');
    expect(texts).toContain('Lønnen i referenceperioden udgør');
    expect(texts).toContain('01-12-2023 - 31-12-2023');
    expect(sfggTexts).not.toContain('Beregningsgrundlag');
    expect(sfggTexts).not.toContain('Der beregnes sygeferiegodtgørelse i perioden');
    expect(sfggTexts).not.toContain('Der beregnes sygeferiegodtgørelse i TAF-perioden');
    expect(texts).toContain('Periode med sygeferiegodtgørelse');
    expect(texts).toContain('02-01-2024 - 31-01-2024');
    expect(texts.some((text) =>
      text.startsWith('Kravet beregnes per ')
      && text.includes('med referencesatsen')
      && text.endsWith('med referencesatsen.')
    )).toBe(true);
    expect(texts.some((text) =>
      text === 'Der beregnes ikke sygeferiegodtgørelse på SH-dage, under ferie og på andre fraværsdage uden løn. Da skaden er fra 1. januar 2015, er der desuden først krav på sygeferiegodtgørelse fra anden sygedag.'
      || text === 'Der beregnes ikke sygeferiegodtgørelse under ferie og på eventuelle andre fraværsdage uden løn. Da skaden er fra 1. januar 2015, er der desuden først krav på sygeferiegodtgørelse fra anden sygedag.'
      || text === 'Der beregnes ikke sygeferiegodtgørelse på SH-dage, under ferie og på andre fraværsdage uden løn.'
      || text === 'Der beregnes ikke sygeferiegodtgørelse under ferie og på eventuelle andre fraværsdage uden løn.'
    )).toBe(true);
    expect(texts.some((text) => text.includes('Referencesats ('))).toBe(true);
    const lastAutoTableCall = autoTableMock.mock.calls.at(-1);
    const tableBody = lastAutoTableCall?.[1]?.body as Array<Array<{ content: string }>> | undefined;
    expect(tableBody?.[0]?.map((cell) => cell.content)).toEqual([
      'Fra-dato',
      'Til-dato',
      'Feriepenge-sats',
      'AG-pension',
      expect.stringMatching(/^Antal (arbejds|kalender)dage$/),
      'Samlet',
    ]);
    expect(tableBody?.[1]).toHaveLength(6);
    const hasTotalRow = tableBody?.some((row) => row[0]?.content === 'I alt') ?? false;
    expect(hasTotalRow).toBe(false);
    expect(texts).toContain('Beregnet krav');
    expect(texts).toContain('Feriepenge, hvis skaden ikke var sket (+ AG-pension)');
    expect(texts.some((text) => text.startsWith('Feriepenge modtaget i perioden'))).toBe(true);
    expect(texts).toContain('Allerede betalt sygeferiegodtgørelse i perioden');
    expect(texts).toContain('Beregnet sygeferiegodtgørelse');
    expect(texts.every((text) => text !== 'Referencesats: 40,32 kr.')).toBe(true);

    const sfggPeriodeHeadingIndex = texts.findIndex((text) => text === 'Periode med sygeferiegodtgørelse');
    const sfggPeriodeIndex = texts.findIndex((text) => text === '02-01-2024 - 31-01-2024');
    const feriepengeHvisIkkeSkadeIndex = texts.findIndex((text) => text === 'Feriepenge, hvis skaden ikke var sket (+ AG-pension)');
    expect(sfggPeriodeHeadingIndex).toBeGreaterThanOrEqual(0);
    expect(sfggPeriodeIndex).toBe(sfggPeriodeHeadingIndex + 1);
    expect(feriepengeHvisIkkeSkadeIndex).toBeGreaterThan(sfggPeriodeIndex);
  });

  it('trykker ingen regulering uden regulering og skriver procenter og beløb i opgørelsens form', () => {
    const { stamdata, eo } = buildBaseInput();
    medReferenceloenDecember2023(eo);
    eo.loenindkomstAnsaettelsesforhold[0] = { ...eo.loenindkomstAnsaettelsesforhold[0]!, pensionPct: 8 };
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ferieloven',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2023-12-01'),
      sfggReferenceperiodeTil: iso('2023-12-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const document = buildProjectedDocument(stamdata, eo);
    generateErstatningsopgoerelseDocument(pdfSession, stamdata, structuredClone(eo), {
      ...selected,
      sygeferiegodtgoerelse: true,
    }, {
      visUdkastStempel: false,
      document,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const sfggTexts = getTextsFromLastHeader(texts, 'Sygeferiegodtgørelse');

    // Lønudvikling «Ingen» – ingen «… x 1 / 1».
    expect(sfggTexts).not.toContain('Regulering af referencesatsen');
    // Procenter med to decimaler, beløb med øre og «kr.», ingen «=» foran fradraget.
    expect(sfggTexts.some((text) => text.startsWith('Referencesats (10.000,00 x 12,50 % / '))).toBe(true);
    expect(sfggTexts).toContain('Feriepenge modtaget i perioden (+ AG-pension)');
    expect(sfggTexts).not.toContain('Feriepenge modtaget i perioden (+ AG-pension) =');
    const beregnetIndex = sfggTexts.indexOf('Beregnet sygeferiegodtgørelse');
    expect(beregnetIndex).toBeGreaterThanOrEqual(0);
    expect(sfggTexts[beregnetIndex + 1]).toMatch(/^\d{1,3}(\.\d{3})*,\d{2}[\u00A0 ]kr\.$/);

    const sfggTableCall = autoTableMock.mock.calls
      .map((call) => call[1])
      .find((options: { body?: Array<Array<{ content: string }>> }) =>
        options.body?.[0]?.some((cell) => cell.content === 'Fra-dato')
      );
    const dataRow = sfggTableCall?.body?.[1]?.map((cell: { content: string }) => cell.content) ?? [];
    expect(dataRow[2]).toMatch(/^\d+,\d{2}[\u00A0 ]kr\.$/);
    expect(dataRow[3]).toBe('+ 8,00 %');
    expect(dataRow[5]).toMatch(/^\d{1,3}(\.\d{3})*,\d{2}[\u00A0 ]kr\.$/);
  });

  it('viser flere SFGG-perioder som separate linjer', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.tafPerioder = [
      { id: 'taf-1', fra: iso('2024-01-01'), til: iso('2024-01-05'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined },
      { id: 'taf-2', fra: iso('2024-01-10'), til: iso('2024-01-12'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined },
    ];
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmountValue(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const headingIndex = texts.findIndex((text) => text === 'Perioder med sygeferiegodtgørelse');
    const firstPeriodIndex = texts.findIndex((text, index) =>
      index > headingIndex && text === '01-01-2024 - 05-01-2024'
    );
    const secondPeriodIndex = texts.findIndex((text, index) =>
      index > firstPeriodIndex && text === '10-01-2024 - 12-01-2024'
    );

    expect(headingIndex).toBeGreaterThanOrEqual(0);
    expect(firstPeriodIndex).toBe(headingIndex + 1);
    expect(secondPeriodIndex).toBe(firstPeriodIndex + 1);
    expect(texts).not.toContain('01-01-2024 - 05-01-2024; 10-01-2024 - 12-01-2024');
  });

  it('viser ikke SH-dage i SFGG-referenceperiodeblokken når referenceperioden opgøres på kalenderdage', () => {
    const { stamdata, eo } = buildBaseInput();
    medReferenceloenDecember2023(eo);
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ferieloven',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      // Referenceperioden skal ligge FØR første TAF-periode (validator-regel); TAF starter 2024-01-01.
      // December 2023 har ligesom januar 31 kalenderdage, så dag-optællingen er uændret.
      sfggReferenceperiodeFra: iso('2023-12-01'),
      sfggReferenceperiodeTil: iso('2023-12-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 1,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const document = buildProjectedDocument(stamdata, eo);
    const renderValues = structuredClone(eo);
    renderValues.beregnesUdFra = 'Angivet månedsløn';

    generateErstatningsopgoerelseDocument(pdfSession, stamdata, renderValues, {
      ...selected,
      sygeferiegodtgoerelse: true,
    }, {
      visUdkastStempel: false,
      document,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const kalenderdagTekst = texts.find((text) => text.includes('Antal kalenderdage i perioden'));

    expect(texts).toContain('Kravet beregnes per kalenderdag med referencesatsen.');
    expect(texts.some((text) => text.startsWith('Der beregnes ikke sygeferiegodtgørelse under ferie og på eventuelle andre fraværsdage uden løn.'))).toBe(true);
    expect(kalenderdagTekst).toContain('31 kalenderdage - 1 fraværsdage u. løn');
    expect(kalenderdagTekst).not.toContain('SH-dage');
    expect(texts).toContain('30 kalenderdage');
  });

  it('placerer SFGG-ophørslinjen direkte under introen i pdf', () => {
    const { stamdata, eo } = buildBaseInput();
    stamdata.skadedato = iso('2014-01-01');
    eo.beregnesUdFra = 'Angivet dagsløn';
    eo.dagsloenenUdgoer = asAmountValue(1500);
    eo.eoAngivetLoenLoenudvikling.loenPaaHelligdage = 'Almindelig løn';
    eo.eoAngivetLoenLoenudvikling.loenudviklingBeregningsgrundlag = 'Ingen';
    eo.opgørelseLavetDen = iso('2014-02-01');
    eo.vedroererPeriodeFra = iso('2014-01-01');
    eo.vedroererPeriodeTil = iso('2014-12-31');
    eo.tafBeregningsperiodeFra = iso('2014-01-01');
    eo.tafBeregningsperiodeTil = iso('2014-01-31');
    eo.tafPerioder = [{
      id: 'taf-1',
      fra: iso('2014-01-01'),
      til: iso('2014-12-31'),
      tilstand: 'uarbejdsdygtig',
      loseFeriedage: undefined,
    }];
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmountValue(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const introIndex = texts.findIndex((text) => text === 'Sygeferiegodtgørelse beregnes på baggrund af en manuelt angivet sats.');
    const ophoerLabelIndex = texts.findIndex((text) => text === 'Skaden er før 01-01-2015 og retten er begrænset til 4 måneder, som ophørte');
    const ophoerDatoIndex = texts.findIndex((text) => text === '30-04-2014');
    const feriepengeHvisIkkeSkadeIndex = texts.findIndex((text) => text === 'Feriepenge, hvis skaden ikke var sket (+ AG-pension)');
    const kravIndex = texts.findIndex((text) => text.startsWith('Kravet beregnes per '));

    const referencesatsenUdgoerIndex = texts.findIndex((text) => text === 'Referencesatsen udgør');

    expect(introIndex).toBeGreaterThanOrEqual(0);
    // Referencesatsen udgør vises umiddelbart efter intro (to entries: label + værdi)
    expect(referencesatsenUdgoerIndex).toBe(introIndex + 1);
    // Ophørslinjen kommer efter referencesats-blokken (label + værdi = 2 entries)
    expect(ophoerLabelIndex).toBeGreaterThan(referencesatsenUdgoerIndex + 1);
    expect(ophoerDatoIndex).toBe(ophoerLabelIndex + 1);
    expect(feriepengeHvisIkkeSkadeIndex).toBeGreaterThan(ophoerDatoIndex);
    expect(kravIndex).toBe(feriepengeHvisIkkeSkadeIndex + 1);
  });

  it('viser ikke længere SFGG-periodelabel når beregningen afkortes ved ansættelsesophør', () => {
    const { stamdata, eo } = buildBaseInput();
    stamdata.skadedato = iso('2012-05-01');
    eo.eoNummer = '2';
    eo.vedroererPeriodeFra = iso('2012-05-01');
    eo.vedroererPeriodeTil = iso('2012-10-31');
    eo.tafBeregningsperiodeFra = iso('2012-05-01');
    eo.tafBeregningsperiodeTil = iso('2012-05-31');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2012-05-01'), til: iso('2012-10-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.loenindkomstAnsaettelsesforhold = [
      createEmployment({
        id: 'af-1',
        navnPaaArbejdssted: 'Viggos Værksted',
        ansaettelsesforholdOphoert: true,
        sidsteArbejdsdag: iso('2012-07-15'),
        loenudviklingBeregningsgrundlag: 'Ingen',
        indtaegtsoplysningerTableData: [
          {
            id: 'row-1',
            col0_maaned: '5',
            col1_maaned: '2012',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(10000),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
    ];
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmountValue(100),
      sfggManuelBeloebIHenholdTil: 'Bygge-/anlægsoverenskomsten',
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const sfggTexts = getTextsFromLastHeader(texts, 'Sygeferiegodtgørelse');
    expect(sfggTexts).not.toContain('Beregningsgrundlag');
    expect(sfggTexts).not.toContain('Der beregnes sygeferiegodtgørelse i perioden');
    expect(sfggTexts).not.toContain('Der beregnes sygeferiegodtgørelse i TAF-perioden');
  });

  it('viser ikke SFGG-referenceperiode på SH-dage-siden når aktuelt SFGG-grundlag ikke er referenceperiode, selv om dokumentet indeholder gammel referenceperiode', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2024-01-29'), til: iso('2025-01-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ferieloven',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2023-12-01'),
      sfggReferenceperiodeTil: iso('2023-12-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const document = buildProjectedDocument(stamdata, eo);
    const renderValues = structuredClone(eo);
    renderValues.loenindkomstAnsaettelsesforhold[0] = createEmployment({
      id: 'af-1',
      navnPaaArbejdssted: 'Byggearbejde',
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      loenudviklingBeregningsgrundlag: 'Overenskomst',
      loenPaaHelligdage: 'Almindelig løn',
      indtaegtsoplysningerTableData: [
        {
          id: 'row-1',
          col0_maaned: '1',
          col1_maaned: '2024',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmountValue(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
    });
    renderValues.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Overenskomst',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2023-12-01'),
      sfggReferenceperiodeTil: iso('2023-12-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: 'Ufaglaert-Koebenhavn',
      sfggAlleredeBetaltBeloeb: asAmountValue(1234.56),
    }];

    generateErstatningsopgoerelseDocument(pdfSession, stamdata, renderValues, {
      ...selected,
      shDage: true,
    }, {
      visUdkastStempel: false,
      document,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts).toContain('SH-dage');
    expect(texts).not.toContain('SFGG-referenceperiode');
  });

  it('viser overenskomstens navn og ferielovsnote for overenskomster der følger ferieloven', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.loenindkomstAnsaettelsesforhold[0] = createEmployment({
      id: 'af-1',
      navnPaaArbejdssted: 'KL-arbejdssted',
      harOverenskomst: true,
      arbejdsgiver: undefined,
      overenskomstId: 'kl-overenskomst',
      pensionPct: 0,
      loenudviklingBeregningsgrundlag: 'Ingen',
      indtaegtsoplysningerTableData: [
        {
          id: 'row-1',
          // Referenceperioden (og dermed referenceindkomsten) ligger før første TAF-periode (Dec 2023).
          col0_maaned: '12',
          col1_maaned: '2023',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmountValue(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
    });
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Overenskomst',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      // Referenceperioden skal ligge FØR første TAF-periode (validator-regel); TAF starter 2024-01-01.
      sfggReferenceperiodeFra: iso('2023-12-01'),
      sfggReferenceperiodeTil: iso('2023-12-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts).toContain('Sygeferiegodtgørelse beregnes i henhold til');
    expect(texts).toContain('KL-overenskomsten, der følger ferielovens regler');
    expect(texts).toContain('Opgøres som den gennemsnitlige feriepengebetaling i referenceperioden.');
    expect(texts).toContain('Kravet beregnes per kalenderdag med referencesatsen.');
  });

  it('viser ikke fallback-sats for differentieret overenskomst når der ikke findes beregnede segmenter', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.loenindkomstAnsaettelsesforhold[0] = createEmployment({
      id: 'af-1',
      navnPaaArbejdssted: 'BKL',
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      loenudviklingBeregningsgrundlag: 'Ingen',
      loenPaaHelligdage: 'Almindelig løn',
      indtaegtsoplysningerTableData: [
        {
          id: 'row-1',
          col0_maaned: '1',
          col1_maaned: '2024',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmountValue(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
    });
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Overenskomst',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: 'Faglaert-Koebenhavn',
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts).not.toContain('Referencesats');
    expect(texts.some((text) => text.includes('207,90'))).toBe(false);
    expect(texts).not.toContain('Referencesats: 207,90 kr.');
  });

  it('viser ikke SFGG-kolonner i reguleringsbilaget for differentieret overenskomst', () => {
    autoTableMock.mockClear();
    const { stamdata, eo } = buildBaseInput();
    const renderValues = structuredClone(eo);
    stamdata.skadedato = iso('2023-07-01');
    renderValues.vedroererPeriodeFra = iso('2023-07-01');
    renderValues.vedroererPeriodeTil = iso('2025-02-01');
    renderValues.tafBeregningsperiodeFra = iso('2023-07-01');
    renderValues.tafBeregningsperiodeTil = iso('2023-07-31');
    renderValues.tafPerioder = [{ id: 'taf-1', fra: iso('2023-07-01'), til: iso('2025-02-01'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    renderValues.loenindkomstAnsaettelsesforhold[0] = createEmployment({
      id: 'af-1',
      navnPaaArbejdssted: 'Byggearbejde',
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      loenudviklingBeregningsgrundlag: 'Overenskomst',
      loenPaaHelligdage: 'SH-udbetaling',
      feriePct: 5.45, retTilSjetteFerieuge: 'Nej',
      indtaegtsoplysningerTableData: [
        {
          id: 'row-1',
          col0_maaned: '7',
          col1_maaned: '2023',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmountValue(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
    });
    renderValues.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Overenskomst',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: 'Ufaglaert-Koebenhavn',
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    generateErstatningsopgoerelseDocument(pdfSession, stamdata, renderValues, {
      ...selected,
      regulering: true,
    }, {
      visUdkastStempel: false,
      document: buildProjectedDocument(stamdata, renderValues),
    });

    const firstTableCall = autoTableMock.mock.calls[0]?.[1];
    const headerRow = firstTableCall?.body?.[0];
    expect(headerRow?.map((cell: { content: string }) => cell.content).filter((content) => content.includes('SFGG'))).toEqual([]);
  });

  it('viser manuel sats i referencesats-blokken ved beregningsperiode', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmountValue(123.45),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts).not.toContain('Referencesats');
    expect(texts).toContain('Referencesatsen udgør');
    expect(texts).not.toContain('Referencesats: 123,45 kr.');
  });

  it('viser kun SFGG-ansættelser der ikke står til Ingen', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.loenindkomstAnsaettelsesforhold = [
      createEmployment({
        id: 'af-1',
        navnPaaArbejdssted: 'Hårup Ungdomsklub',
        loenudviklingBeregningsgrundlag: 'Ingen',
        indtaegtsoplysningerTableData: [
          {
            id: 'row-1',
            col0_maaned: '1',
            col1_maaned: '2024',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(10000),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
      createEmployment({
        id: 'af-2',
        navnPaaArbejdssted: 'Skjult arbejdssted',
        loenudviklingBeregningsgrundlag: 'Ingen',
        indtaegtsoplysningerTableData: [
          {
            id: 'row-2',
            col0_maaned: '1',
            col1_maaned: '2024',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(5000),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
    ];
    eo.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: 'af-1',
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: asAmountValue(100),
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: undefined,
      },
      {
        ansaettelsesforholdId: 'af-2',
        sfggBeregningskilde: 'Ingen',
        sfggManuelDagssats: undefined,
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: undefined,
      },
    ];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const sfggSectionTexts = texts.slice(Math.max(0, texts.indexOf('Sygeferiegodtgørelse')));

    expect(sfggSectionTexts).toContain('Hårup Ungdomsklub');
    expect(sfggSectionTexts).not.toContain('Skjult arbejdssted');
  });

  it('viser arbejdsdags-SFGG med kalenderdagsstart efter årsskifte i pdf-tabellen når 1. januar ikke er arbejdsdag', () => {
    autoTableMock.mockClear();
    const { stamdata, eo } = buildBaseInput();
    eo.eoNummer = '2';
    eo.beregnesUdFra = 'Beregningsperiode';
    eo.vedroererPeriodeFra = iso('2024-12-30');
    eo.vedroererPeriodeTil = iso('2025-01-03');
    eo.tafBeregningsperiodeFra = iso('2024-12-01');
    eo.tafBeregningsperiodeTil = iso('2024-12-31');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2024-12-30'), til: iso('2025-01-03'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.loenindkomstAnsaettelsesforhold = [
      createEmployment({
        id: 'af-1',
        navnPaaArbejdssted: 'Byggearbejde',
        harOverenskomst: true,
        overenskomstId: 'bygge-anlaeg',
        feriePct: 1, retTilSjetteFerieuge: 'Nej',
        loenudviklingBeregningsgrundlag: 'Overenskomst',
        loenPaaHelligdage: 'Almindelig løn',
        indtaegtsoplysningerTableData: [
          {
            id: 'row-1',
            col0_maaned: '12',
            col1_maaned: '2024',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(10000),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
    ];
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Overenskomst',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: 'Ufaglaert-Koebenhavn',
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const sfggTableCall = autoTableMock.mock.calls
      .map((call) => call[1])
      .find((options: { body?: Array<Array<{ content: string }>> }) =>
        options.body?.[0]?.some((cell) => cell.content === 'Fra-dato')
      );
    const sfggRows = sfggTableCall?.body?.map((row: Array<{ content: string }>) => row.map((cell) => cell.content)) ?? [];

    expect(sfggRows).toContainEqual(['Fra-dato', 'Til-dato', 'Feriepenge-sats', 'AG-pension', 'Antal arbejdsdage', 'Samlet']);
    expect(sfggRows).toContainEqual(['01-01-2025', '03-01-2025', '191,40\u00A0kr.', '+ 10,15 %', '2', '421,65 kr.']);
    expect(sfggRows).not.toContainEqual(['02-01-2025', '03-01-2025', '191,40\u00A0kr.', '+ 10,15 %', '2', '421,65 kr.']);
  });

  it('viser overenskomstforklaring om sygeløn i pdf for overenskomster med bortfald under sygeløn', () => {
    autoTableMock.mockClear();
    const { stamdata, eo } = buildBaseInput();
    eo.eoNummer = '2';
    eo.beregnesUdFra = 'Beregningsperiode';
    eo.vedroererPeriodeFra = iso('2024-01-29');
    eo.vedroererPeriodeTil = iso('2024-02-06');
    eo.tafBeregningsperiodeFra = iso('2024-01-01');
    eo.tafBeregningsperiodeTil = iso('2024-01-31');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2024-01-29'), til: iso('2024-02-06'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.ferieperioder = [{ id: 'ferie-1', fra: iso('2024-02-01'), til: iso('2024-02-02') }];
    eo.loenindkomstAnsaettelsesforhold = [
      createEmployment({
        id: 'af-1',
        navnPaaArbejdssted: 'Byggearbejde',
        harOverenskomst: true,
        overenskomstId: 'bygge-anlaeg',
        feriePct: 1, retTilSjetteFerieuge: 'Nej',
        loenudviklingBeregningsgrundlag: 'Overenskomst',
        loenPaaHelligdage: 'Almindelig løn',
        indtaegtsoplysningerTableData: [
          {
            id: 'row-1',
            col0_maaned: '1',
            col1_maaned: '2024',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(10000),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
    ];
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Overenskomst',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: 'Ufaglaert-Koebenhavn',
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    expect(texts).toContain('I medfør af overenskomsten beregnes ikke sygeferiegodtgørelse på dage, hvor der betales sygeløn.');

    const sfggTableCall = autoTableMock.mock.calls
      .map((call) => call[1])
      .find((options: { body?: Array<Array<{ content: string }>> }) =>
        options.body?.[0]?.some((cell) => cell.content === 'Fra-dato')
      );
    const sfggRows = sfggTableCall?.body?.map((row: Array<{ content: string }>) => row.map((cell) => cell.content)) ?? [];

    expect(sfggRows).toContainEqual(['03-02-2024', '06-02-2024', '184,45\u00A0kr.', '+ 10,15 %', '2', '406,34 kr.']);
  });

  it('viser "Beregnet krav" med forklaring når hele SFGG-perioden bortfalder på grund af sygeløn', () => {
    autoTableMock.mockClear();
    const { stamdata, eo } = buildBaseInput();
    stamdata.skadedato = iso('2025-01-01');
    eo.eoNummer = '2';
    eo.vedroererPeriodeFra = iso('2025-01-01');
    eo.vedroererPeriodeTil = iso('2025-01-31');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2025-01-01'), til: iso('2025-01-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.loenindkomstAnsaettelsesforhold = [
      createEmployment({
        id: 'af-1',
        navnPaaArbejdssted: 'AAB',
        loenudviklingBeregningsgrundlag: 'Ingen',
        indtaegtsoplysningerTableData: [
          {
            id: 'row-1',
            col0_maaned: '1',
            col1_maaned: '2025',
            col0_uge: '',
            col1_uge: '',
            col0_dag: undefined,
            col1_dag: undefined,
            col2: asAmountValue(10000),
            col3: undefined,
            col4: undefined,
            col5: undefined,
          },
        ],
      }),
    ];
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmountValue(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Ja',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const sfggTexts = getTextsFromLastHeader(texts, 'Sygeferiegodtgørelse');
    expect(sfggTexts).not.toContain('Beregningsgrundlag');
    expect(sfggTexts).not.toContain('Der beregnes sygeferiegodtgørelse i perioden');
    expect(sfggTexts).not.toContain('Der beregnes sygeferiegodtgørelse i TAF-perioden');
    expect(texts).toContain('Perioder med sygeferiegodtgørelse');
    expect(texts).toContain('Ingen');
    expect(texts).toContain('Beregnet krav');
    expect(texts).toContain('Der er betalt sygeløn i hele perioden og derfor ikke krav på sygeferiegodtgørelse.');

    const sfggPeriodeHeadingIndex = texts.findIndex((text) => text === 'Perioder med sygeferiegodtgørelse');
    const ingenIndex = texts.findIndex((text, index) => index > sfggPeriodeHeadingIndex && text === 'Ingen');
    const feriepengeHvisIkkeSkadeIndex = texts.findIndex((text) => text === 'Feriepenge, hvis skaden ikke var sket (+ AG-pension)');
    expect(sfggPeriodeHeadingIndex).toBeGreaterThanOrEqual(0);
    expect(ingenIndex).toBe(sfggPeriodeHeadingIndex + 1);
    expect(feriepengeHvisIkkeSkadeIndex).toBeGreaterThan(ingenIndex);

    const sfggTableCall = autoTableMock.mock.calls
      .map((call) => call[1])
      .find((options: { body?: Array<Array<{ content: string }>> }) =>
        options.body?.[0]?.some((cell) => cell.content === 'Fra-dato')
      );
    expect(sfggTableCall).toBeUndefined();
  });

  it('splitter arbejdsdags-SFGG-tabellen ved daterede feriedage i pdf', () => {
    autoTableMock.mockClear();
    const { stamdata, eo } = buildBaseInput();
    eo.eoNummer = '2';
    eo.beregnesUdFra = 'Beregningsperiode';
    eo.vedroererPeriodeFra = iso('2024-01-29');
    eo.vedroererPeriodeTil = iso('2024-02-06');
    eo.tafBeregningsperiodeFra = iso('2024-01-01');
    eo.tafBeregningsperiodeTil = iso('2024-01-31');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2024-01-29'), til: iso('2024-02-06'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.ferieperioder = [{ id: 'ferie-1', fra: iso('2024-02-01'), til: iso('2024-02-02') }];
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmountValue(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    renderPdfWithSelected(stamdata, eo, {
      ...selected,
      sygeferiegodtgoerelse: true,
    });

    const sfggTableCall = autoTableMock.mock.calls
      .map((call) => call[1])
      .find((options: { body?: Array<Array<{ content: string }>> }) =>
        options.body?.[0]?.some((cell) => cell.content === 'Fra-dato')
      );
    const sfggRows = sfggTableCall?.body?.map((row: Array<{ content: string }>) => row.map((cell) => cell.content)) ?? [];

    expect(sfggRows).toContainEqual(['29-01-2024', '31-01-2024', '100,00\u00A0kr.', '+ 0,00 %', '3', '300,00 kr.']);
    expect(sfggRows).toContainEqual(['03-02-2024', '06-02-2024', '100,00\u00A0kr.', '+ 0,00 %', '2', '200,00 kr.']);
  });

  it('viser sygeferiegodtgørelse med 0 kr. i indtægter men udelader 0-fradrag i TAF-mellemregningen', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.eoNummer = '2';
    eo.vedroererPeriodeFra = iso('2024-01-29');
    eo.vedroererPeriodeTil = iso('2024-01-29');
    eo.tafPerioder = [{ id: 'taf-1', fra: iso('2024-01-29'), til: iso('2024-01-29'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    eo.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmountValue(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: asAmountValue(1000),
    }];

    const model = buildProjectedDocument(stamdata, eo);
    expect(model.tabtArbejdsfortjeneste.sygeferiegodtgoerelse.perAnsaettelsesforhold).toHaveLength(1);
    expect(model.tabtArbejdsfortjeneste.sygeferiegodtgoerelse.totalOre).toBe(0);

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);
    const beregnetKravHeaderIndex = texts.indexOf('Beregnet krav');
    const beregnetKravLinje = beregnetKravHeaderIndex === -1 ? null : texts[beregnetKravHeaderIndex + 1];

    expect(texts).toContain('Sygeferiegodtgørelse');
    expect(texts.some((text) => text.includes('0,00'))).toBe(true);
    expect(beregnetKravLinje).toBe(`${formatCurrencyFromOre(model.tabtArbejdsfortjeneste.loenudvikling?.loenudviklingTotal.status === 'ok' ? model.tabtArbejdsfortjeneste.loenudvikling.loenudviklingTotal.value : zeroMoneyOre())} - ${formatCurrencyFromOre(model.tabtArbejdsfortjeneste.tafIndtaegter?.total.status === 'ok' ? model.tabtArbejdsfortjeneste.tafIndtaegter.total.value : zeroMoneyOre())}\u00A0kr. =`);
    expect(beregnetKravLinje).not.toContain(' - 0,00');
  });

  it('viser begge ydelser adskilt med "og" i forbeholdsteksten', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.offentligeYdelserRows = [
      {
        id: 'oy-1',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-01-31'),
        ydelsestype: 'kontanthjaelp',
        ydelse: asAmountValue(3000),
        tillaeg: undefined,
      },
      {
        id: 'oy-2',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-01-31'),
        ydelsestype: 'ressourceforloebsydelse',
        ydelse: asAmountValue(2000),
        tillaeg: undefined,
      },
    ];

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts).toContain(
      'Skadelidte har modtaget kontanthjælp og ressourceforløbsydelse i erstatningsperioden. Kræves ydelserne tilbagebetalt som følge af erstatningsudbetaling, vil kravet blive forhøjet.'
    );
  });

  it('trykker ikke forbeholdene under "Øvrige krav"', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.kravPaaOevrigeErstatningskrav = 'Ja';
    eo.offentligeYdelserRows = [
      {
        id: 'oy-1',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-01-31'),
        ydelsestype: 'kontanthjaelp',
        ydelse: asAmountValue(5000),
        tillaeg: undefined,
      },
    ];
    eo.oevrigeKravPerioder = [
      {
        id: 'krav-1',
        dato: iso('2024-01-15'),
        udgiftTil: 'Transport',
        beloeb: asAmountValue(1200),
      },
    ];

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);

    const oevrigeKravBlock = getTextsBetween(texts, 'Øvrige krav', 'Samlet erstatningskrav');
    expect(oevrigeKravBlock[0]).toBe('15-01-2024: Transport');
    expect(oevrigeKravBlock).not.toContain('Skadelidte har modtaget kontanthjælp i erstatningsperioden. Kræves ydelsen tilbagebetalt som følge af erstatningsudbetaling, vil kravet blive forhøjet.');
    expect(texts.filter((text) => text === 'Skadelidte har modtaget kontanthjælp i erstatningsperioden. Kræves ydelsen tilbagebetalt som følge af erstatningsudbetaling, vil kravet blive forhøjet.')).toHaveLength(1);
  });

  it('giver EET-klagen og kontanthjælpen hver sin linje under én "Forbehold"', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.offentligeYdelserRows = [
      {
        id: 'oy-1',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-01-31'),
        ydelsestype: 'kontanthjaelp',
        ydelse: asAmountValue(5000),
        tillaeg: undefined,
      },
    ];
    eo.midlertidigtEETAfgorelse = 'Ja';
    eo.midlertidigEETVirkningsdato = iso('2024-02-01');
    eo.verserendeKlageEet = 'Ja';

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts.filter((text) => text === 'Forbehold')).toHaveLength(1);
    const forbeholdIndex = texts.indexOf('Forbehold');
    expect(texts.slice(forbeholdIndex + 1, forbeholdIndex + 3)).toEqual([EET_KLAGE_REGULERINGSLINJE, 'Skadelidte har modtaget kontanthjælp i erstatningsperioden. Kræves ydelsen tilbagebetalt som følge af erstatningsudbetaling, vil kravet blive forhøjet.']);
    expect(forbeholdIndex).toBeGreaterThan(texts.indexOf('Beregnet krav'));
  });

  it('trykker klage-forbeholdet under "Forbehold", selv om øvrige krav står på sin standard "Skjul"', () => {
    const { stamdata, eo } = buildBaseInput();
    expect(eo.kravPaaOevrigeErstatningskrav).toBe('Skjul');
    eo.endeligtEETAfgorelse = 'Ja';
    eo.endeligEETVirkningsdato = iso('2024-03-01');
    eo.verserendeKlageEet = 'Ja';

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);

    const forbeholdIndex = texts.indexOf('Forbehold');
    expect(texts[forbeholdIndex + 1]).toBe(EET_KLAGE_REGULERINGSLINJE);
    expect(texts).not.toContain('Øvrige krav');
  });

  it('trykker hverken klage-forbeholdet eller "Forbehold", når klagen ikke er verserende', () => {
    const { stamdata, eo } = buildBaseInput();
    eo.endeligtEETAfgorelse = 'Ja';
    eo.endeligEETVirkningsdato = iso('2024-03-01');
    eo.verserendeKlageEet = 'Nej';

    renderPdf(stamdata, eo);
    const texts = collectTextStrings(MockJsPDF.lastInstance);

    expect(texts).not.toContain(EET_KLAGE_REGULERINGSLINJE);
    expect(texts).not.toContain('Forbehold');
  });
});
