// @vitest-environment jsdom
/// <reference types="vitest/globals" />

// ─── MockJsPDF ────────────────────────────────────────────────────────────────

class MockJsPDF {
  internal = { pageSize: { width: 210, height: 297 } };
  setFont = vi.fn();
  setFontSize = vi.fn();
  setTextColor = vi.fn();
  addImage = vi.fn();
  addPage = vi.fn();
  line = vi.fn();
  setLineWidth = vi.fn();
  text = vi.fn();
  setDisplayMode = vi.fn();
  setProperties = vi.fn();
  getNumberOfPages = vi.fn(() => 1);
  setPage = vi.fn();
  splitTextToSize = vi.fn((text: string, _maxWidth?: number) => [text]);
  getTextWidth = vi.fn((text: string) => text.length * 2); // 2mm per tegn
  save = vi.fn();
}

vi.mock('jspdf', () => ({ default: MockJsPDF }));

const getMockDoc = (writer: { getDoc: () => unknown }): MockJsPDF => writer.getDoc() as MockJsPDF;

// ─── Layout-fallback (eksisterende) ──────────────────────────────────────────

describe('pdfWriter layout fallback', () => {
  it('kalder onLayoutFallback når højre kolonne ikke kan være på linjen', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const onLayoutFallback = vi.fn();
    const writer = createPdfChannelWriter({ onLayoutFallback });

    writer.writeLeftRightText('Venstre', 'X'.repeat(1000));

    expect(onLayoutFallback).toHaveBeenCalledTimes(1);
    expect(onLayoutFallback).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining('højre kolonne er bredere end tilgængelig plads'), label: 'Venstre' })
    );
  });

  it('flytter en lang højretekst til egen linje, når venstreteksten ellers ville blive tegnet oven i den', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { MARGINS, A4_PAGE_WIDTH_MM } = await import('../../../document/layout/pdfConfig');
    const onLayoutFallback = vi.fn();
    const writer = createPdfChannelWriter({ onLayoutFallback });
    const doc = getMockDoc(writer);
    // Mocken måler 2 mm pr. tegn. Højreteksten kan stå på linjen (10 mm under grænsen), men levner kun ca. 4 mm
    // til «Beregnes» (16 mm) – før blev venstreteksten alligevel ombrudt i 30 mm og tegnet oven i højreteksten.
    const available = A4_PAGE_WIDTH_MM - MARGINS.left - MARGINS.right;
    const rightText = 'x'.repeat(Math.floor((available - 10) / 2));

    writer.writeLeftRightText('Beregnes som', rightText, { rightFontStyle: 'normal' });

    expect(onLayoutFallback).toHaveBeenCalledTimes(1);
    const calls = doc.text.mock.calls as unknown[][];
    const leftCall = calls.find((call) => call[0] === 'Beregnes som');
    const rightCall = calls.find((call) => call[0] === rightText);
    expect(leftCall).toBeDefined();
    expect(rightCall).toBeDefined();
    expect(rightCall![2] as number).toBeGreaterThan(leftCall![2] as number);
  });

  it('beholder en kort venstretekst på linjen ved siden af en højretekst, der lige netop giver plads', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { MARGINS, A4_PAGE_WIDTH_MM } = await import('../../../document/layout/pdfConfig');
    const onLayoutFallback = vi.fn();
    const writer = createPdfChannelWriter({ onLayoutFallback });
    const doc = getMockDoc(writer);
    // «Sats» er 8 mm; højreteksten levner ca. 14 mm efter kolonneafstanden på 6 mm.
    const available = A4_PAGE_WIDTH_MM - MARGINS.left - MARGINS.right;
    const rightText = 'x'.repeat(Math.floor((available - 20) / 2));

    writer.writeLeftRightText('Sats', rightText, { rightFontStyle: 'normal' });

    expect(onLayoutFallback).not.toHaveBeenCalled();
    const calls = doc.text.mock.calls as unknown[][];
    const leftCall = calls.find((call) => call[0] === 'Sats');
    const rightCall = calls.find((call) => call[0] === rightText);
    expect(rightCall![2]).toBe(leftCall![2]);
  });

  it('kalder ikke onLayoutFallback når højre kolonne kan være på linjen', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const onLayoutFallback = vi.fn();
    const writer = createPdfChannelWriter({ onLayoutFallback });

    writer.writeLeftRightText('Venstre', '123,45 kr.');

    expect(onLayoutFallback).not.toHaveBeenCalled();
  });

  it('normaliserer højrejusteret kr.-tekst til almindeligt mellemrum før rendering', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();

    writer.writeLeftRightText('Venstre', '123,45 kr.');

    const textMock = getMockDoc(writer).text;
    const renderedRightTextCall = textMock.mock.calls.find(
      (call: unknown[]) => call[0] === '123,45 kr.'
    );

    expect(renderedRightTextCall).toBeDefined();
    expect(textMock.mock.calls.some((call: unknown[]) => call[0] === '123,45\u00A0kr.')).toBe(false);
  });

  it('tegner en semantisk summeringsstreg med den angivne bredde og afstand', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const doc = getMockDoc(writer);
    const startY = writer.getY();

    writer.writeLeftRightText('I alt', '1.000 kr.', {
      separatorAboveValue: { widthMm: 30, gapMm: 4 },
    });

    expect(doc.line).toHaveBeenCalledTimes(1);
    expect(doc.line).toHaveBeenCalledWith(160, startY - 4, 190, startY - 4);
  });

  it('placerer højreteksten på nederste venstrelinje og wrapper venstreteksten inden kolonnerne mødes', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const doc = getMockDoc(writer);

    doc.splitTextToSize.mockImplementation((text: string, maxWidth = Number.POSITIVE_INFINITY) => {
      const words = text.split(' ');
      const lines: string[] = [];
      let current = '';
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if ((candidate.length * 2) <= maxWidth || current === '') {
          current = candidate;
          continue;
        }
        lines.push(current);
        current = word;
      }
      if (current) lines.push(current);
      return lines;
    });

    writer.writeLeftRightText(
      'Skadelidte var ufaglært og ansat i København, og satsen er i overenskomsten fastsat til',
      '184,45 kr./arbejdsdag',
      { minRightColumnWidth: 33 }
    );

    const renderedTexts = doc.text.mock.calls.map((call: unknown[]) => call[0]);
    const rightCall = doc.text.mock.calls.find((call: unknown[]) => call[0] === '184,45 kr./arbejdsdag');

    expect(renderedTexts.filter((value: unknown) => typeof value === 'string' && value !== '184,45 kr./arbejdsdag').length).toBeGreaterThan(1);
    expect(rightCall).toBeDefined();
    const leftLineCalls = doc.text.mock.calls.filter(
      (call: unknown[]) => typeof call[0] === 'string' && call[0] !== '184,45 kr./arbejdsdag'
    );
    expect(rightCall?.[2]).toBe(leftLineCalls[leftLineCalls.length - 1]?.[2]);
  });

  it('håndterer eksplicitte linjeskift i højrekolonnen centralt uden lokal generator-logik', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { PDF_BASE_LINE_HEIGHT_MM } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();
    const doc = getMockDoc(writer);

    doc.getTextWidth.mockImplementation((text: string) => text.length * 2);

    writer.writeLeftRightText('Beløbsgrænse for fri proces', '123 kr.\n+ 456 kr.', { rightFontStyle: 'normal' });

    const firstRightCall = doc.text.mock.calls.find((call: unknown[]) => call[0] === '123 kr.');
    const secondRightCall = doc.text.mock.calls.find((call: unknown[]) => call[0] === '+ 456 kr.');

    expect(firstRightCall).toBeDefined();
    expect(secondRightCall).toBeDefined();
    // Eksplicit linjeskift i højrekolonnen skal resultere i præcis én linjehøjde mellem de
    // to baselines (trailing-spacing trækkes fra før anden linje tegnes).
    expect((secondRightCall?.[2] as number) - (firstRightCall?.[2] as number)).toBeCloseTo(
      PDF_BASE_LINE_HEIGHT_MM,
      6
    );
  });
});

// ─── Cursor / Y-position ─────────────────────────────────────────────────────

// ─── Afsnit ved sideskift ────────────────────────────────────────────────────

describe('pdfWriter afsnit ved sideskift', () => {
  // `document-output-contract.md` §B4.1: et afsnit efterlader aldrig én linje alene på en side. Mocken ombryder på «|».
  const setup = async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { MARGINS, PDF_LINE_BOTTOM_SPACING_MM } = await import('../../../document/layout/pdfConfig');
    const probe = createPdfChannelWriter();
    probe.setY(MARGINS.top);
    probe.writeWrappedText('a');
    const lineHeight = probe.getY() - MARGINS.top - PDF_LINE_BOTTOM_SPACING_MM;

    const writer = createPdfChannelWriter();
    const doc = getMockDoc(writer);
    doc.splitTextToSize.mockImplementation((text: string) => text.split('|'));
    const contentBottom = doc.internal.pageSize.height - MARGINS.bottom;
    const yOf = (line: string): number => {
      const call = (doc.text.mock.calls as unknown[][]).find((c) => c[0] === line);
      if (call === undefined) throw new Error(`Linjen ${line} blev ikke tegnet`);
      return call[2] as number;
    };
    return { writer, doc, lineHeight, contentBottom, top: MARGINS.top, yOf };
  };

  it('flytter et afsnit på tre linjer samlet, når kun to kan stå på siden', async () => {
    const { writer, doc, lineHeight, contentBottom, top, yOf } = await setup();
    writer.setY(contentBottom - 2.5 * lineHeight);

    writer.writeWrappedText('L1|L2|L3');

    expect(doc.addPage).toHaveBeenCalledTimes(1);
    expect(yOf('L1')).toBe(top);
    expect(yOf('L3')).toBeGreaterThan(yOf('L2'));
  });

  it('tager næstsidste linje med, når kun sidste linje ellers ville stå alene på næste side', async () => {
    const { writer, doc, lineHeight, contentBottom, top, yOf } = await setup();
    writer.setY(contentBottom - 4.5 * lineHeight);

    writer.writeWrappedText('L1|L2|L3|L4|L5');

    expect(doc.addPage).toHaveBeenCalledTimes(1);
    expect(yOf('L3')).toBeGreaterThan(yOf('L1'));
    expect(yOf('L4')).toBe(top);
  });

  it('starter et langt afsnit på næste side, når kun dets første linje kan stå på siden', async () => {
    const { writer, doc, lineHeight, contentBottom, top, yOf } = await setup();
    writer.setY(contentBottom - 1.5 * lineHeight);

    writer.writeWrappedText('L1|L2|L3|L4|L5');

    expect(doc.addPage).toHaveBeenCalledTimes(1);
    expect(yOf('L1')).toBe(top);
  });

  it('bryder et langt afsnit normalt, når mindst to linjer står på hver side', async () => {
    const { writer, doc, lineHeight, contentBottom, top, yOf } = await setup();
    writer.setY(contentBottom - 2.5 * lineHeight);

    writer.writeWrappedText('L1|L2|L3|L4|L5');

    expect(doc.addPage).toHaveBeenCalledTimes(1);
    expect(yOf('L2')).toBeGreaterThan(yOf('L1'));
    expect(yOf('L3')).toBe(top);
  });
});

describe('pdfWriter cursor', () => {
  it('getY returnerer en positiv startværdi (MARGINS.top)', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    expect(writer.getY()).toBeGreaterThan(0);
  });

  it('setY opdaterer Y-positionen', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    writer.setY(100);
    expect(writer.getY()).toBe(100);
  });

  it('advanceY øger Y-positionen med delta', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const before = writer.getY();
    writer.advanceY(10);
    expect(writer.getY()).toBe(before + 10);
  });

  it('addSpacer øger Y-positionen', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const before = writer.getY();
    writer.addSpacer(5);
    expect(writer.getY()).toBeGreaterThan(before);
  });

  it('addSpacer med height=0 ændrer ikke Y-positionen', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const before = writer.getY();
    writer.addSpacer(0);
    expect(writer.getY()).toBe(before);
  });

  it('addSectionSpacer øger Y-positionen med writerens standard-sektionsafstand', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { PDF_BASE_LINE_HEIGHT_MM } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();
    const before = writer.getY();
    writer.addSectionSpacer();
    expect(writer.getY()).toBe(before + PDF_BASE_LINE_HEIGHT_MM);
  });
});

// ─── writeWrappedText ─────────────────────────────────────────────────────────

describe('pdfWriter writeWrappedText', () => {
  it('øger Y-positionen efter at have skrevet tekst', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const before = writer.getY();
    writer.writeWrappedText('Hej verden');
    expect(writer.getY()).toBeGreaterThan(before);
  });

  it('writeBoldWrappedText skriver teksten med fed font uden lokal generator-styring', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const doc = writer.getDoc();

    writer.writeBoldWrappedText('Vigtig advarsel');

    expect(doc.setFont).toHaveBeenCalledWith('helvetica', 'bold');
    expect(doc.text).toHaveBeenCalledWith('Vigtig advarsel', expect.any(Number), expect.any(Number));
    expect(doc.setFont).toHaveBeenLastCalledWith('helvetica', 'normal');
  });
});

// ─── ensureSpace / addPage ────────────────────────────────────────────────────

describe('pdfWriter ensureSpace', () => {
  it('tilføjer ny side når der ikke er nok plads', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    // Flyt Y tæt på bunden (297mm - margin ~20mm = ~277mm)
    writer.setY(270);
    // Kræv mere plads end hvad der er tilbage
    writer.ensureSpace(50);
    // Efter ensureSpace er Y reset til MARGINS.top på ny side
    expect(writer.getY()).toBeLessThan(50);
  });

  it('tilføjer ikke ny side når der er tilstrækkelig plads', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const startY = writer.getY(); // MARGINS.top (~10mm)
    writer.ensureSpace(5);
    expect(writer.getY()).toBe(startY); // Y uændret
  });
});

// ─── addPage ─────────────────────────────────────────────────────────────────

describe('pdfWriter addPage', () => {
  it('nulstiller Y til MARGINS.top efter addPage', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    writer.setY(200);
    writer.addPage();
    expect(writer.getY()).toBeLessThan(50);
  });
});

// ─── getPageWidth ─────────────────────────────────────────────────────────────

describe('pdfWriter getPageWidth', () => {
  it('returnerer en positiv bredde for A4', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    expect(writer.getPageWidth()).toBeGreaterThan(0);
  });
});

// ─── writeTitle / writeSectionHeader / writeBoldSubheader ─────────────────────

describe('pdfWriter headers', () => {
  it('writeTitle øger Y-positionen', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { PDF_BASE_LINE_HEIGHT_MM, PDF_TITLE_BOTTOM_SPACING_MM, FONT_SIZES } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();
    const before = writer.getY();
    writer.writeTitle('Min titel');
    expect(writer.getY() - before).toBeCloseTo(
      PDF_BASE_LINE_HEIGHT_MM * (FONT_SIZES.title / FONT_SIZES.normal) + PDF_TITLE_BOTTOM_SPACING_MM,
      6
    );
  });

  it('writeTitle kan undertrykke standard-bundafstand for dokumenter med særskilt followup-layout', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { PDF_BASE_LINE_HEIGHT_MM, FONT_SIZES } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();

    writer.setY(100);
    writer.writeTitle('Min titel', { trailingSpacing: 0 });
    const afterTitle = writer.getY();

    expect(afterTitle - 100).toBeCloseTo(PDF_BASE_LINE_HEIGHT_MM * (FONT_SIZES.title / FONT_SIZES.normal), 6);
  });

  it('writeSectionHeader øger Y-positionen', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const before = writer.getY();
    writer.writeSectionHeader('Sektion', 5);
    expect(writer.getY()).toBeGreaterThan(before);
  });

  it('holder sektionsoverskrift sammen med efterfølgende underoverskrift ved sideskift', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { PDF_BASE_LINE_HEIGHT_MM } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();

    const nearBottomY = 260;
    writer.setY(nearBottomY);
    writer.writeSectionHeader('Tabt arbejdsfortjeneste', PDF_BASE_LINE_HEIGHT_MM);

    expect(writer.getY()).toBeLessThan(nearBottomY);
  });

  it('writeBoldSubheader øger Y-positionen', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const before = writer.getY();
    writer.writeBoldSubheader('Underoverskrift');
    expect(writer.getY()).toBeGreaterThan(before);
  });

  it('modregner eksisterende afstand når writeBoldSubheader følger efter setY-fremryk større end subheader-topafstand', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const {
      PDF_BASE_LINE_HEIGHT_MM,
      PDF_LINE_BOTTOM_SPACING_MM,
      PDF_SUBHEADER_BOTTOM_SPACING_MM,
      PDF_SUBHEADER_TOP_SPACING_MM,
    } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();

    // Opbyg et scenarie hvor den *nye* eksplicitte fremryk via setY (målt fra cursor efter
    // sidste content-blok) klart overstiger subheader-topafstanden. Under den betingelse
    // skal writeBoldSubheader ikke tilføje yderligere top-spacing.
    writer.setY(100);
    writer.writeWrappedText('Eksisterende indhold');
    const afterContent = writer.getY();
    writer.setY(afterContent + PDF_SUBHEADER_TOP_SPACING_MM + 1);
    const afterSectionSpacing = writer.getY();

    writer.writeBoldSubheader('Underoverskrift', PDF_BASE_LINE_HEIGHT_MM);

    expect(writer.getY() - afterSectionSpacing).toBeCloseTo(
      PDF_BASE_LINE_HEIGHT_MM + PDF_LINE_BOTTOM_SPACING_MM + PDF_SUBHEADER_BOTTOM_SPACING_MM,
      6
    );
  });

  it('tilføjer ikke ekstra topafstand når writeBoldSubheader følger direkte efter writeSectionHeader', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { PDF_BASE_LINE_HEIGHT_MM, PDF_LINE_BOTTOM_SPACING_MM, PDF_SUBHEADER_BOTTOM_SPACING_MM } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();

    writer.setY(100);
    writer.writeSectionHeader('Sektion', 5);
    const afterSectionHeader = writer.getY();

    writer.writeBoldSubheader('Underoverskrift', 5);

    // Underoverskriften skal kun bruge sin egen teksthøjde + bundafstand,
    // ikke yderligere topafstand oven på section headerens bundafstand.
    expect(writer.getY() - afterSectionHeader).toBe(
      PDF_BASE_LINE_HEIGHT_MM + PDF_LINE_BOTTOM_SPACING_MM + PDF_SUBHEADER_BOTTOM_SPACING_MM
    );
  });

  it('holder sektionsoverskrift sammen med underoverskrift, når underoverskriften selv skal holdes sammen med næste tekstlinje', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { PDF_BASE_LINE_HEIGHT_MM } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();

    const nearBottomY = 255;
    writer.setY(nearBottomY);
    writer.writeSectionHeader('Sektion', PDF_BASE_LINE_HEIGHT_MM);

    expect(writer.getY()).toBeLessThan(nearBottomY);
  });

  it('holder underoverskrift sammen med næste underoverskrift, når den næste også skal holdes sammen med første tekstlinje', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { PDF_BASE_LINE_HEIGHT_MM } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();

    const nearBottomY = 260;
    writer.setY(nearBottomY);
    writer.writeBoldSubheader('Første underoverskrift', PDF_BASE_LINE_HEIGHT_MM);

    expect(writer.getY()).toBeLessThan(nearBottomY);
  });
});

// ─── writeUnderlinedSubheader ────────────────────────────────────────────────

describe('pdfWriter writeUnderlinedSubheader', () => {
  it('øger Y-positionen og kalder doc.line', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const before = writer.getY();
    writer.writeUnderlinedSubheader('Dato');
    expect(writer.getY()).toBeGreaterThan(before);
    // Dokumenterer at underline-linjen tegnes (intern mock registrerer line-kald)
    expect(writer.getDoc().line).toHaveBeenCalled();
  });

  it('kollapser eksisterende manuel linjeafstand så der samlet kun er én linje over label', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { PDF_BASE_LINE_HEIGHT_MM, PDF_LINE_BOTTOM_SPACING_MM, PDF_SUBHEADER_BOTTOM_SPACING_MM } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();
    writer.setY(100);

    writer.addSpacer(5);
    writer.writeUnderlinedSubheader('Offentlige ydelser');

    // Eksisterende eksplicit spacing modregnes mod canonical topafstand.
    // Der tilføjes derfor kun selve underoverskrift-blokken efter den eksisterende spacer.
    expect(writer.getY()).toBe(
      100 + 5 + PDF_BASE_LINE_HEIGHT_MM + PDF_LINE_BOTTOM_SPACING_MM + PDF_SUBHEADER_BOTTOM_SPACING_MM
    );
  });

  it('kollapser flere manuelle spacere så der samlet kun er én linje over label', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { PDF_BASE_LINE_HEIGHT_MM, PDF_LINE_BOTTOM_SPACING_MM, PDF_SUBHEADER_BOTTOM_SPACING_MM } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();
    writer.setY(100);

    writer.addSpacer(5);
    writer.addSpacer(5);
    writer.writeUnderlinedSubheader('Offentlige ydelser');

    expect(writer.getY()).toBe(
      100 + 10 + PDF_BASE_LINE_HEIGHT_MM + PDF_LINE_BOTTOM_SPACING_MM + PDF_SUBHEADER_BOTTOM_SPACING_MM
    );
  });

  it('tilføjer ikke ekstra topafstand når writeUnderlinedSubheader følger direkte efter writeSectionHeader', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { PDF_BASE_LINE_HEIGHT_MM, PDF_LINE_BOTTOM_SPACING_MM, PDF_SUBHEADER_BOTTOM_SPACING_MM } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();

    writer.setY(100);
    writer.writeSectionHeader('Sektion', 5);
    const afterSectionHeader = writer.getY();

    writer.writeUnderlinedSubheader('Underlinjet label');

    expect(writer.getY() - afterSectionHeader).toBe(
      PDF_BASE_LINE_HEIGHT_MM + PDF_LINE_BOTTOM_SPACING_MM + PDF_SUBHEADER_BOTTOM_SPACING_MM
    );
  });

  it('holder underlinjet label sammen med næste linje ved sideskift', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();

    // Tæt på bunden så label + næste linje ikke kan være på siden.
    const nearBottomY = 266;
    writer.setY(nearBottomY);
    writer.writeUnderlinedSubheader('Offentlige ydelser');

    // Skal være flyttet til ny side i stedet for at splitte.
    expect(writer.getY()).toBeLessThan(nearBottomY);
  });

  it('holder underlinjet label sammen med næste underoverskrift, når den næste også skal holdes sammen med første tekstlinje', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();

    const nearBottomY = 270;
    writer.setY(nearBottomY);
    writer.writeUnderlinedSubheader('Underlinjet label');

    expect(writer.getY()).toBeLessThan(nearBottomY);
  });
});

// ─── fitTextToWidth ───────────────────────────────────────────────────────────

describe('pdfWriter fitTextToWidth', () => {
  it('returnerer tekst uændret hvis den passer indenfor maxWidth', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    // MockJsPDF: getTextWidth = text.length * 2; "abc" = 6mm, maxWidth=100
    const result = writer.fitTextToWidth('abc', 100);
    expect(result).toBe('abc');
  });

  it('trunkerer med ASCII-ellipsis for PDF-sikker rendering', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();

    const result = writer.fitTextToWidth('abcdef', 8);

    expect(result).toBe('a...');
  });
});

// ─── writeBoldSubheaderWithWrappedText ───────────────────────────────────────

describe('pdfWriter writeBoldSubheaderWithWrappedText', () => {
  it('skriver underoverskrift og brødtekst når der er indhold', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const doc = getMockDoc(writer);

    writer.writeBoldSubheaderWithWrappedText('Underoverskrift', 'Et afsnit med indhold');

    const renderedTexts = doc.text.mock.calls.map((call: unknown[]) => call[0]);
    expect(renderedTexts).toContain('Underoverskrift');
    expect(renderedTexts).toContain('Et afsnit med indhold');
    // Underoverskriften skal skrives med fed font.
    expect(doc.setFont).toHaveBeenCalledWith('helvetica', 'bold');
  });

  it('undertrykker underoverskriften helt når brødteksten er tom', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const doc = getMockDoc(writer);
    const before = writer.getY();

    writer.writeBoldSubheaderWithWrappedText('Underoverskrift', '   ');

    // Hverken underoverskrift eller brødtekst må skrives, og Y må ikke flytte sig.
    const renderedTexts = doc.text.mock.calls.map((call: unknown[]) => call[0]);
    expect(renderedTexts).not.toContain('Underoverskrift');
    expect(writer.getY()).toBe(before);
  });

  it('holder underoverskrift og brødtekst samlet ved sideskift', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();

    const nearBottomY = 270;
    writer.setY(nearBottomY);
    writer.writeBoldSubheaderWithWrappedText('Underoverskrift', 'Et afsnit der ikke kan stå alene nederst');

    // Blokken skal være flyttet til ny side i stedet for at splitte underoverskrift fra brødtekst.
    expect(writer.getY()).toBeLessThan(nearBottomY);
  });
});

// ─── writeBoldSubheaderIfContent ──────────────────────────────────────────────

describe('pdfWriter writeBoldSubheaderIfContent', () => {
  it('renderer underoverskrift og indhold og returnerer true når hasContent=true', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const doc = getMockDoc(writer);
    const renderContent = vi.fn(() => {
      writer.writeWrappedText('Indhold');
    });

    const result = writer.writeBoldSubheaderIfContent({
      text: 'Underoverskrift',
      hasContent: true,
      renderContent,
    });

    expect(result).toBe(true);
    expect(renderContent).toHaveBeenCalledTimes(1);
    expect(doc.text.mock.calls.map((call: unknown[]) => call[0])).toContain('Underoverskrift');
  });

  it('undertrykker underoverskriften og returnerer false når hasContent=false', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const doc = getMockDoc(writer);
    const before = writer.getY();
    const renderContent = vi.fn();

    const result = writer.writeBoldSubheaderIfContent({
      text: 'Underoverskrift',
      hasContent: false,
      renderContent,
    });

    expect(result).toBe(false);
    expect(renderContent).not.toHaveBeenCalled();
    expect(doc.text.mock.calls.map((call: unknown[]) => call[0])).not.toContain('Underoverskrift');
    expect(writer.getY()).toBe(before);
  });
});

// ─── writeSignatureBlock ──────────────────────────────────────────────────────

describe('pdfWriter writeSignatureBlock', () => {
  it('skriver signaturlinje og Dato/navn-label', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const doc = getMockDoc(writer);

    writer.writeSignatureBlock('______', '______', 'Anne Skadelidt');

    const renderedTexts = doc.text.mock.calls.map((call: unknown[]) => call[0]);
    expect(renderedTexts).toContain('Dato');
    expect(renderedTexts).toContain('Anne Skadelidt');
    expect(doc.text).toHaveBeenCalledWith('Dato', 26, expect.any(Number), { align: 'center' });
    expect(doc.text).toHaveBeenCalledWith('Anne Skadelidt', 116, expect.any(Number), { align: 'center' });
  });

  it('holder underskriftsblokken samlet og splitter den ikke på tværs af et sideskift nær bunden', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { PDF_BASE_LINE_HEIGHT_MM } = await import('../../../document/layout/pdfConfig');
    const writer = createPdfChannelWriter();

    // Y vælges så signaturlinjen alene ville få plads (gammel adfærd), men hele 2-linjers
    // blokken ikke kan være på siden. Med atomisk reservation flyttes BEGGE linjer til ny side.
    const nearBottomY = 272;
    writer.setY(nearBottomY);
    writer.writeSignatureBlock('______', '______', 'Anne Skadelidt');

    const doc = getMockDoc(writer);
    // Baseline-Y for signaturlinjen (dateLine) og for "Dato"-labelen.
    const sigLineY = doc.text.mock.calls.find((call: unknown[]) => call[1] === 20)?.[2] as number;
    const labelY = doc.text.mock.calls.find((call: unknown[]) => call[0] === 'Dato')?.[2] as number;

    expect(sigLineY).toBeDefined();
    expect(labelY).toBeDefined();
    // Blokken må ikke være splittet: begge linjer ligger på samme side, så labelen er præcis
    // én linjehøjde under signaturlinjen (intet sideskift-reset imellem dem).
    expect(labelY - sigLineY).toBeCloseTo(PDF_BASE_LINE_HEIGHT_MM, 6);
    // Og blokken er reelt flyttet væk fra bunden (ned på ny side), ikke skrevet hvor den startede.
    expect(sigLineY).toBeLessThan(nearBottomY);
  });
});

describe('pdfWriter addContentWidthImage', () => {
  it('bruger indholdsbredden og opdaterer cursoren efter billede og luft', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const doc = getMockDoc(writer);
    writer.setY(40);

    writer.addContentWidthImage('data:image/png;base64,AA==', {
      aspectRatio: 2,
      maxHeight: 60,
      verticalPadding: 4,
    });

    expect(doc.addImage).toHaveBeenCalledWith(
      'data:image/png;base64,AA==',
      'PNG',
      20,
      44,
      170,
      60,
      undefined,
      'FAST',
    );
    expect(writer.getY()).toBe(108);
  });
});

// ─── Tekstgengivelse: ordret brugertekst og standardfontens tegnsæt ──────────

describe('pdfWriter tekstgengivelse', () => {
  const renderedTexts = (doc: MockJsPDF): string[] =>
    doc.text.mock.calls.map((call: unknown[]) => String(call[0]));

  // Et ISO-formet fragment i brugerens fritekst eller journalnummer omformes ikke.
  it('gengiver ISO-formede fragmenter i brevhoved, brødtekst og label/værdi ordret', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { toISODateString } = await import('../../../types/branded');
    const writer = createPdfChannelWriter();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    writer.writeBrevhoved({
      journalnr: 'AES-2024-01-15',
      dagsDatoISO: toISODateString('2026-04-18'),
    });
    writer.writeWrappedText('Vedlagt fil AES-2024-01-15.pdf.');
    writer.writeLeftRightText('Kommentar 2024-01-15', '100 kr.');

    const texts = renderedTexts(getMockDoc(writer));
    expect(texts).toContain('J.nr. AES-2024-01-15');
    expect(texts).toContain('Vedlagt fil AES-2024-01-15.pdf.');
    expect(texts).toContain('Kommentar 2024-01-15');
    expect(texts.join('\n')).not.toContain('15-01-2024');
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  // Tegn uden for standardfontens tegnsæt må ikke nå jsPDF – ét
  // sådant tegn spreder hele linjen. Det gælder alle tekstveje, også brevhoved og underskrift.
  it('translittererer tegn uden for standardfonten i alle tekstveje og bevarer æøå', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { toISODateString } = await import('../../../types/branded');
    const writer = createPdfChannelWriter();

    writer.writeBrevhoved({
      journalnr: 'Żak-1',
      advokat: 'ŁŻ',
      dagsDatoISO: toISODateString('2026-04-18'),
    });
    writer.writeWrappedText('Łukasz Żak, Łódź');
    writer.writeLeftRightText('Żółć og æøå', '100 kr.');
    writer.writeSectionHeader('Sag om Łukasz');
    writer.writeNormalThenBoldLine('Navn: ', 'Łukasz Żak');
    writer.writeSignatureBlock('____', '________', 'Łukasz Żak');

    const texts = renderedTexts(getMockDoc(writer));
    expect(texts).toEqual(expect.arrayContaining([
      'J.nr. Zak-1 LZ',
      'Lukasz Zak, Lódz',
      'Zólc og æøå',
      'Sag om Lukasz',
      'Lukasz Zak',
    ]));
    for (const text of texts) {
      expect([...text].every((char) => (char.codePointAt(0) ?? 0) <= 0xff)).toBe(true);
    }
  });
});

// ─── Sumlinje holdes sammen med sidste post ────────────────────────

describe('pdfWriter sumlinje ved sideskift', () => {
  // Scenarie: 24 poster i «Øvrige krav» efterfulgt af afstand og
  // «I alt». Uanset hvor på siden listen starter, må «I alt» ikke stå alene på en ny side.
  it('placerer «I alt» på samme side som sidste post for enhver startposition', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { createDocumentComposer, renderDocumentModel } = await import('../../../document/model/documentModel');
    const { PDF_BASE_LINE_HEIGHT_MM, MARGINS } = await import('../../../document/layout/pdfConfig');

    const rows = Array.from({ length: 24 }, (_, index) => `Kvittering ${String(index + 1).padStart(2, '0')}`);
    const { composer, build } = createDocumentComposer();
    composer.writeAtomicTableChunks({
      rows,
      renderHeader: () => {
        composer.writeSectionHeader('Øvrige krav');
        return undefined;
      },
      renderRow: (row) => {
        composer.writeLeftRightText(row, '100,00 kr.');
        return undefined;
      },
      estimateRowHeight: PDF_BASE_LINE_HEIGHT_MM * 2,
      headerHeight: PDF_BASE_LINE_HEIGHT_MM * 4,
    });
    composer.addSectionSpacer();
    composer.writeLeftRightText('I alt', '2.676,00 kr.', { rightFontStyle: 'bold', separatorAboveValue: { widthMm: 30, gapMm: 4 } });
    const model = build();

    const pageOfText = (doc: MockJsPDF, text: string): number => {
      const textIndex = doc.text.mock.calls.findIndex((call: unknown[]) => call[0] === text);
      const order = doc.text.mock.invocationCallOrder[textIndex];
      return doc.addPage.mock.invocationCallOrder.filter((pageOrder: number) => pageOrder < order).length;
    };

    for (let startY = MARGINS.top; startY < 297 - MARGINS.bottom; startY += 0.5) {
      const writer = createPdfChannelWriter();
      writer.setY(startY);
      renderDocumentModel(writer, model);
      const doc = getMockDoc(writer);
      expect(pageOfText(doc, 'I alt'), `startY=${startY}`).toBe(pageOfText(doc, 'Kvittering 24'));
    }
  });

  // En flerlinjet brødtekst foran sumlinjen må ikke brydes, så sumlinjen står
  // alene øverst – sidste linje af teksten skal følge med sumlinjen.
  it('holder sidste linje af en ombrudt brødtekst sammen med «I alt» for enhver startposition', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const { createDocumentComposer, renderDocumentModel } = await import('../../../document/model/documentModel');
    const { MARGINS } = await import('../../../document/layout/pdfConfig');

    const paragraph = 'Linje 1|Linje 2|Linje 3|Linje 4|Linje 5';
    const { composer, build } = createDocumentComposer();
    composer.writeWrappedText(paragraph);
    composer.addSectionSpacer();
    composer.writeLeftRightText('I alt', '500,00 kr.', { separatorAboveValue: { widthMm: 30, gapMm: 4 } });
    const model = build();

    const pageOfText = (doc: MockJsPDF, text: string): number => {
      const textIndex = doc.text.mock.calls.findIndex((call: unknown[]) => call[0] === text);
      const order = doc.text.mock.invocationCallOrder[textIndex];
      return doc.addPage.mock.invocationCallOrder.filter((pageOrder: number) => pageOrder < order).length;
    };

    for (let startY = MARGINS.top; startY < 297 - MARGINS.bottom; startY += 0.5) {
      const writer = createPdfChannelWriter();
      const doc = getMockDoc(writer);
      doc.splitTextToSize.mockImplementation((text: string) => text.split('|'));
      writer.setY(startY);
      renderDocumentModel(writer, model);
      expect(pageOfText(doc, 'I alt'), `startY=${startY}`).toBe(pageOfText(doc, 'Linje 5'));
    }
  });
});

// ─── writeAtomicTableChunks ───────────────────────────────────────────────────

describe('pdfWriter writeAtomicTableChunks', () => {
  it('holder header og første række samlet ved sideskift', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const renderHeader = vi.fn();
    const renderRow = vi.fn();

    const nearBottomY = 270;
    writer.setY(nearBottomY);
    writer.writeAtomicTableChunks({
      rows: [{ id: 1 }, { id: 2 }, { id: 3 }],
      renderHeader,
      renderRow,
      headerHeight: 6,
      estimateRowHeight: 6,
    });

    // Header + alle rækker renderes, og blokken er flyttet til ny side (header/første række
    // kunne ikke være på den nuværende side nær bunden).
    expect(renderHeader).toHaveBeenCalledTimes(1);
    expect(renderRow).toHaveBeenCalledTimes(3);
    expect(writer.getY()).toBeLessThan(nearBottomY);
  });

  it('renderer kun header når der ingen rækker er', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    const renderHeader = vi.fn();
    const renderRow = vi.fn();

    writer.writeAtomicTableChunks({
      rows: [],
      renderHeader,
      renderRow,
      headerHeight: 6,
      estimateRowHeight: 6,
    });

    expect(renderHeader).toHaveBeenCalledTimes(1);
    expect(renderRow).not.toHaveBeenCalled();
  });
});

// ─── visUdkastStempel ────────────────────────────────────────────────────────

describe('pdfWriter UDKAST-vandmærke', () => {
  it('opretter ikke watermark uden en eksplicit modeloperation', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const writer = createPdfChannelWriter();
    expect(writer.getDoc().addImage).not.toHaveBeenCalled();
  });

  it('gentager et aktiveret model-vandmærke på efterfølgende sider', async () => {
    const { createPdfChannelWriter } = await import('../../../pdf/infrastructure/pdfWriter');
    const context = {
      clearRect: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      fillText: vi.fn(),
      font: '',
      fillStyle: '',
      textAlign: 'center',
      textBaseline: 'middle',
    } as unknown as CanvasRenderingContext2D;
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(context);
    const toDataUrlSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockReturnValue('data:image/png;base64,AA==');

    try {
      const writer = createPdfChannelWriter();
      writer.addUdkastWatermark();
      writer.addPage();

      expect(writer.getDoc().addImage).toHaveBeenCalledTimes(2);
    } finally {
      getContextSpy.mockRestore();
      toDataUrlSpy.mockRestore();
    }
  });
});
