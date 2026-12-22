/**
 * Årsløns to download-gates som RENE funktioner over reader-projektionen.
 *
 * Reglerne lå før i `src/hooks/useAarsloenDocumentGates.ts` og opererede på et
 * `AarsloenDocumentSnapshot`, som komponenten samlede af ni felter. Under migreringen var de dækket
 * af en midlertidig ækvivalens-test, der kørte gammel og ny implementering side om side; den havde
 * kun værdi så længe BEGGE fandtes, og er slettet sammen med hooken. Denne test er den blivende
 * dækning: den kører gaten mod ægte, committede input gennem den kanoniske projektion – ikke mod et
 * håndbygget snapshot – og pinner hver blokerings-årsag med kode og besked.
 *
 * `calculation === null` er projektionens måde at sige "feltgaten er rød, så motoren blev ikke
 * kaldt" (input-architecture.md §2.9). Det er derfor en selvstændig blokeringsgren, ikke en manglende værdi.
 */
import {
  createCollectionRef,
  createEvaluationSourceToken,
  createInputEvaluation,
  createInputRevision,
  createSettingsRevision,
  insertRow,
  reduceInputCommand,
  setImmediateField,
  settleField,
  type CollectionRef,
  type FieldRef,
  type SettledInput,
} from '../../../inputCore';
import { getProductionInputCatalog } from '../../../inputCore/catalog/productionCatalog';
import {
  aarsloenAntalFeriedageField,
  aarsloenArbejdsgiverField,
  aarsloenFeriePctField,
  aarsloenFuldLoenUnderFerieField,
  aarsloenLoenPaaHelligdageField,
  aarsloenLoenperiodeField,
  aarsloenOmregningTilFuldtAarField,
  aarsloenTableCol0DagField,
  aarsloenTableCol1DagField,
  aarsloenTableCol0MaanedField,
  aarsloenTableCol1MaanedField,
  aarsloenTableCol2Field,
} from '../../../inputCore/catalog/aarsloenDescriptors';
import {
  stamdataJournalnrField,
  stamdataSkadedatoField,
  stamdataSkadelidteFodselsdatoField,
} from '../../../inputCore/catalog/stamdataDescriptors';
import { buildAarsloenReaderProjection } from '../../../domain/aarsloen/aarsloenProjection';
import { buildAarsloenIssueRows } from '../../../domain/aarsloen/aarsloenIssueRows';
import {
  evaluateAarsloenDownloadGate,
  evaluateShDageDownloadGate,
} from '../../../domain/aarsloen/aarsloenDownloadGate';
import {
  DOWNLOAD_BLOCKED_INVALID_INPUT_MESSAGE,
  DOWNLOAD_BLOCKED_MISSING_INPUT_MESSAGE,
  resolveBlockedGateTooltip,
} from '../../../document/layout/documentGateTypes';
import type { StandardLoenTableRow } from '../../../schemas/formSchemas';

const catalog = getProductionInputCatalog();
const token = createEvaluationSourceToken(createInputRevision(1), createSettingsRevision(1));

const tableDataCollection: CollectionRef = createCollectionRef({
  section: 'aarsloen', path: [], collection: 'tableData',
});

const emptyRow = (id: string): StandardLoenTableRow => ({
  id,
  col0_maaned: '', col1_maaned: '', col0_uge: '', col1_uge: '',
  col0_dag: undefined, col1_dag: undefined,
  col2: undefined, col3: undefined, col4: undefined, col5: undefined,
  fpFvShSoBeloeb: undefined, pensionBeloeb: undefined,
});

const empty = (): SettledInput => catalog.validateSettledInput({
  sections: {
    stamdata: null, satser: null, aarsloen: null, faellesAarsloen: null, renteberegning: null,
    varigemen: null, forsoergertab: null, erstatningsopgoerelse: null, erhvervsevnetab: null,
  },
  rejectedInputs: {},
});

type AnyInputCommand = Parameters<typeof reduceInputCommand>[1];

const dispatch = (input: SettledInput, command: AnyInputCommand): SettledInput => {
  const result = reduceInputCommand(input, command, catalog);
  return result.changed ? result.input : input;
};

/** En sag, hvor «Arbejdsgiver» er besvaret; svaret afgør, hvordan tillæggene beregnes. */
const privat = (): SettledInput => dispatch(empty(), setImmediateField(aarsloenArbejdsgiverField.bind(), 'Privat') as AnyInputCommand);

const settle = <T>(field: FieldRef<T>, raw: string): AnyInputCommand => settleField(field, raw) as AnyInputCommand;
const insert = (row: StandardLoenTableRow): AnyInputCommand => insertRow(tableDataCollection, row) as AnyInputCommand;

const project = (input: SettledInput) =>
  buildAarsloenReaderProjection(
    createInputEvaluation({ input, catalog, sourceToken: token }).reader
  );

const withValidStamdata = (input: SettledInput): SettledInput => {
  let next = dispatch(input, settle(stamdataJournalnrField.bind(), 'J-1'));
  next = dispatch(next, settle(stamdataSkadelidteFodselsdatoField.bind(), '01-01-1980'));
  return dispatch(next, settle(stamdataSkadedatoField.bind(), '01-01-2020'));
};

/**
 * Stamdata med en RØD feltfejl. Bemærk at stamdata-dependencyen ikke blokerer på FRAVÆR – alle
 * felter er valgfri, så en tom stamdata-sektion er `ready`. Den blokerer på en feltfejl, og her
 * bruges datoorden-validatoren (fødselsdato efter skadedato), som gør begge datoer røde.
 */
const withBlockedStamdata = (input: SettledInput): SettledInput => {
  let next = dispatch(input, settle(stamdataSkadelidteFodselsdatoField.bind(), '02-01-2020'));
  return dispatch(next, settle(stamdataSkadedatoField.bind(), '01-01-2020'));
};

/** Én gyldig månedsrække med et beløb – nok til at motoren kan beregne en årsløn. */
const withOneValidMonthRow = (input: SettledInput): SettledInput => {
  let next = dispatch(input, insert(emptyRow('r1')));
  next = dispatch(next, settle(aarsloenTableCol0MaanedField.bind('r1'), '1'));
  next = dispatch(next, settle(aarsloenTableCol1MaanedField.bind('r1'), '2024'));
  return dispatch(next, settle(aarsloenTableCol2Field.bind('r1'), '30000'));
};

const withOneValidAugustMonthRow = (input: SettledInput): SettledInput => {
  let next = dispatch(input, insert(emptyRow('r1')));
  next = dispatch(next, settle(aarsloenTableCol0MaanedField.bind('r1'), '8'));
  next = dispatch(next, settle(aarsloenTableCol1MaanedField.bind('r1'), '2024'));
  return dispatch(next, settle(aarsloenTableCol2Field.bind('r1'), '30000'));
};

const withDuplicateValidMonthRows = (input: SettledInput): SettledInput => {
  let next = withOneValidMonthRow(input);
  next = dispatch(next, insert(emptyRow('r2')));
  next = dispatch(next, settle(aarsloenTableCol0MaanedField.bind('r2'), '1'));
  next = dispatch(next, settle(aarsloenTableCol1MaanedField.bind('r2'), '2024'));
  return dispatch(next, settle(aarsloenTableCol2Field.bind('r2'), '30000'));
};

const withFeriedageOverPeriod = (input: SettledInput): SettledInput => {
  let next = withOneValidMonthRow(input);
  next = dispatch(next, settle(aarsloenOmregningTilFuldtAarField.bind(), 'true'));
  next = dispatch(next, settle(aarsloenFuldLoenUnderFerieField.bind(), 'false'));
  // Uden fuld løn under ferie er satsen påkrævet; uden den blokerer manglen før feriedagenes grænse.
  next = dispatch(next, settle(aarsloenFeriePctField.bind(), '12,5'));
  return dispatch(next, settle(aarsloenAntalFeriedageField.bind(), '24'));
};

const withTomFeriesatsUdenFuldLoen = (input: SettledInput): SettledInput => {
  let next = withOneValidMonthRow(input);
  next = dispatch(next, settle(aarsloenOmregningTilFuldtAarField.bind(), 'true'));
  return dispatch(next, settle(aarsloenFuldLoenUnderFerieField.bind(), 'false'));
};

const expectBlocked = (
  gate: ReturnType<typeof evaluateAarsloenDownloadGate>,
  code: string
): void => {
  expect(gate.canDownload).toBe(false);
  if (gate.canDownload) return;
  expect(gate.reasons[0]?.code).toBe(code);
  // "Ingen usynlig blokering": en blokering skal altid have en synlig grund.
  expect(gate.reasons[0]?.message.trim()).not.toBe('');
};

describe('evaluateAarsloenDownloadGate', () => {
  it('ignorerer en RØD stamdata-feltfejl, fordi brevhovedet gate-s separat i dokumentdefinitionen', () => {
    // Denne reader-gate ejer beregningsgrundlaget. Stamdata er kun en dokumentafhængighed, når
    // det konkrete brevhoved er slået til, og vurderes derfor i definitionen.
    const input = withBlockedStamdata(withOneValidMonthRow(privat()));
    expect(evaluateAarsloenDownloadGate(project(input)).canDownload).toBe(true);
  });

  it('en TOM stamdata blokerer ikke: alle stamdata-felter er valgfri', () => {
    const gate = evaluateAarsloenDownloadGate(project(withOneValidMonthRow(privat())));
    expect(gate.canDownload).toBe(true);
  });

  it('blokerer på en tom tabel', () => {
    expectBlocked(evaluateAarsloenDownloadGate(project(withValidStamdata(privat()))), 'aarsloen:no-table-data');
  });

  it('blokerer når tabellen kun har tomme rækker (ingen gyldige rækker)', () => {
    const input = dispatch(withValidStamdata(privat()), insert(emptyRow('r1')));
    expectBlocked(evaluateAarsloenDownloadGate(project(input)), 'aarsloen:no-valid-rows');
  });

  it('blokerer når en sats uden for 0..100 er afsluttet (§1.6/§2.9)', () => {
    const input = dispatch(withOneValidMonthRow(withValidStamdata(privat())), settle(aarsloenFeriePctField.bind(), '150'));

    // Værdien afvises af bounds-validatoren og er derfor et rødt feltissue; den når IKKE
    // `values.feriePct`, som forbliver `undefined`. Derfor ser `resolveAarsloenCanonicalRangeIssues`
    // ingen out-of-range-værdi – i stedet kalder projektionen slet ikke motoren (`calculation ===
    // null`), og gaten blokerer med `fatal-calculation-error`.
    //
    // Denne test pinner netop den kæde: begge udfald er en synlig blokering, men det er
    // calculation-grenen der bærer den, ikke range-grenen.
    expect(project(input).values.feriePct).toBeUndefined();
    expect(project(input).calculation).toBeNull();
    expectBlocked(evaluateAarsloenDownloadGate(project(input)), 'aarsloen:fatal-calculation-error');
  });

  it('blokerer med en navngiven linje og giver gul ring, når lønnen samlet er negativ', () => {
    let input = withOneValidMonthRow(withValidStamdata(privat()));
    input = dispatch(input, settle(aarsloenTableCol2Field.bind('r1'), '-30000'));
    const projection = project(input);

    expect(projection.calculation?.beregningsFejl)
      .toBe('Lønnen i tabellen er samlet negativ (-30.000,00 kr.) – kontrollér lønrækkerne');
    expectBlocked(evaluateAarsloenDownloadGate(projection), 'aarsloen:fatal-calculation-error');
    expect(projection.tableRowWarnings.map((warning) => warning.kind)).toContain('negativeTotal');
  });

  it('modregner en negativ række i en samlet positiv løn uden at spærre', () => {
    let input = withOneValidMonthRow(withValidStamdata(privat()));
    input = dispatch(input, insert(emptyRow('r2')));
    input = dispatch(input, settle(aarsloenTableCol0MaanedField.bind('r2'), '2'));
    input = dispatch(input, settle(aarsloenTableCol1MaanedField.bind('r2'), '2024'));
    input = dispatch(input, settle(aarsloenTableCol2Field.bind('r2'), '-2000'));
    const projection = project(input);

    expect(projection.calculation?.beregnetAarsloen).toBe(28000);
    expect(evaluateAarsloenDownloadGate(projection).canDownload).toBe(true);
    expect(projection.tableRowWarnings.find((warning) => warning.kind === 'negativeTotal')?.rowId).toBe('r2');
  });

  it('tillader download for et komplet, gyldigt grundlag', () => {
    const gate = evaluateAarsloenDownloadGate(project(withOneValidMonthRow(withValidStamdata(privat()))));
    expect(gate.canDownload).toBe(true);
  });

  // Bevidst valg: identiske rækker er en gul advarsel, ikke en spærring – dobbelt løn
  // for samme periode kan være reel.
  it('spærrer ikke ved identiske lønrækker, men advarer med gul ring', () => {
    const projection = project(withDuplicateValidMonthRows(withValidStamdata(privat())));

    expect(projection.tableRowWarnings.map((warning) => warning.kind)).toContain('duplicateRow');
    expect(projection.tableCellWarnings.size).toBeGreaterThan(0);
    expect(evaluateAarsloenDownloadGate(projection)).toEqual({ canDownload: true, reasons: [] });
    // SH-dage-dokumentet har sine egne krav; dubletten må ikke ændre dets svar i forhold til én række.
    expect(evaluateShDageDownloadGate(projection))
      .toEqual(evaluateShDageDownloadGate(project(withOneValidMonthRow(withValidStamdata(privat())))));
  });

  it('advarer, men spærrer ikke, når en måned har over ti gange de øvrige månedernes løn', () => {
    let input = withValidStamdata(privat());
    const maaned = (id: string, nr: string, beloeb: string) => {
      input = dispatch(input, insert(emptyRow(id)));
      input = dispatch(input, settle(aarsloenTableCol0MaanedField.bind(id), nr));
      input = dispatch(input, settle(aarsloenTableCol1MaanedField.bind(id), '2024'));
      input = dispatch(input, settle(aarsloenTableCol2Field.bind(id), beloeb));
    };
    maaned('r1', '1', '30000');
    maaned('r2', '2', '30000');
    maaned('r3', '3', '30000');
    maaned('r4', '4', '3000000');
    const projection = project(input);

    expect(projection.tableRowWarnings.filter((warning) => warning.kind === 'amountOutlier').map((warning) => [
      warning.rowId,
      warning.summaryMessage,
    ])).toEqual([[
      'r4',
      'Lønrækken 04-2024 er over ti gange højere end tabellens øvrige lønrækker – kontrollér beløbet',
    ]]);
    expect(evaluateAarsloenDownloadGate(projection)).toEqual({ canDownload: true, reasons: [] });
  });

  it('blokerer årslønsdokumentet ved feriedage over periodens hverdage – men ikke SH-dage, som ikke bruger feriedagene', () => {
    const projection = project(withFeriedageOverPeriod(withValidStamdata(privat())));

    expect(projection.feriedageFieldIssues).toHaveLength(1);
    const aarsloenGate = evaluateAarsloenDownloadGate(projection);

    expectBlocked(aarsloenGate, 'aarsloen:feriedage-over-perioden');
    if (!aarsloenGate.canDownload) expect(aarsloenGate.reasons[0]?.kind).toBe('specific');
    // SH-dage læser kun perioderne og «Løn på helligdage» (bevidst valg).
    expect(evaluateShDageDownloadGate(projection).reasons.map((reason) => reason.code))
      .not.toContain('aarsloen:sh-feriedage-over-perioden');
  });

  /**
   * Januar 2024 har 23 hverdage og nytårsdag. Med «Ingen» løn på helligdage trækker metode A også SH-dagen
   * fra, så grænsen skal regne med SH-dagen – ellers efterlader 22 feriedage 0 arbejdsdage og en hentbar årsløn
   * på 0,00 kr.
   */
  it.each([22, 23])('blokerer ved %s feriedage, der sammen med SH-dagen efterlader ingen arbejdsdage', (feriedage) => {
    let input = withOneValidMonthRow(withValidStamdata(privat()));
    input = dispatch(input, settle(aarsloenOmregningTilFuldtAarField.bind(), 'true'));
    input = dispatch(input, settle(aarsloenFuldLoenUnderFerieField.bind(), 'false'));
    input = dispatch(input, settle(aarsloenFeriePctField.bind(), '12,5'));
    input = dispatch(input, settle(aarsloenLoenPaaHelligdageField.bind(), 'Ingen'));
    input = dispatch(input, settle(aarsloenAntalFeriedageField.bind(), String(feriedage)));
    const projection = project(input);

    expect(projection.feriedageFieldIssues.map((issue) => issue.message)).toEqual([
      'Antal feriedage kan højst være 21, så der er mindst én arbejdsdag tilbage (23 hverdage - 1 SH-dag i de indtastede perioder).',
    ]);
    expectBlocked(evaluateAarsloenDownloadGate(projection), 'aarsloen:feriedage-over-perioden');
    // «Fejl og advarsler» gentager ikke feltnavnet foran en besked, der selv begynder med det.
    expect(buildAarsloenIssueRows({
      beregningsFejl: null, fieldIssues: [], feriedageIssues: projection.feriedageFieldIssues, tableErrors: [],
      tableRowIds: [], downloadError: null, warnings: [],
    }).map((row) => row.message)).toEqual([
      'Antal feriedage kan højst være 21, så der er mindst én arbejdsdag tilbage (23 hverdage - 1 SH-dag i de indtastede perioder).',
    ]);

    // Grænsen selv er lovlig: 21 feriedage efterlader én arbejdsdag.
    const vedGraensen = project(dispatch(input, settle(aarsloenAntalFeriedageField.bind(), '21')));
    expect(vedGraensen.feriedageFieldIssues).toEqual([]);
    expect(evaluateAarsloenDownloadGate(vedGraensen)).toEqual({ canDownload: true, reasons: [] });
  });

  it('spærrer omregningen af en periode helt uden arbejdsdage i stedet for at vise 0,00 kr.', () => {
    let input = withValidStamdata(privat());
    input = dispatch(input, settle(aarsloenLoenperiodeField.bind(), 'dag'));
    input = dispatch(input, insert(emptyRow('r1')));
    // Lørdag 06-01-2024 til søndag 07-01-2024: ingen hverdage at omregne efter.
    input = dispatch(input, settle(aarsloenTableCol0DagField.bind('r1'), '06-01-2024'));
    input = dispatch(input, settle(aarsloenTableCol1DagField.bind('r1'), '07-01-2024'));
    input = dispatch(input, settle(aarsloenTableCol2Field.bind('r1'), '2000'));
    input = dispatch(input, settle(aarsloenOmregningTilFuldtAarField.bind(), 'true'));
    input = dispatch(input, settle(aarsloenFuldLoenUnderFerieField.bind(), 'false'));
    input = dispatch(input, settle(aarsloenFeriePctField.bind(), '12,5'));
    input = dispatch(input, settle(aarsloenLoenPaaHelligdageField.bind(), 'Almindelig løn'));
    const projection = project(input);

    expect(projection.omregningGate.effectiveEnabled).toBe(true);
    expect(projection.calculation?.beregningsFejl).toBe('De indtastede perioder indeholder ingen arbejdsdage at omregne lønnen efter');
    expect(projection.calculation?.harFatalBeregningsFejl).toBe(true);
    expect(projection.feriedageFieldIssues).toEqual([]);
    expectBlocked(evaluateAarsloenDownloadGate(projection), 'aarsloen:fatal-calculation-error');
  });

  // En tom feriesats uden fuld løn under ferie er en MANGEL – «Indtastning mangler», ikke «Fejl i indtastning».
  it('blokerer årslønsdokumentet som mangel ved tom feriesats uden fuld løn under ferie', () => {
    const projection = project(withTomFeriesatsUdenFuldLoen(withValidStamdata(privat())));
    const gate = evaluateAarsloenDownloadGate(projection);

    expectBlocked(gate, 'aarsloen:fatal-calculation-error');
    expect(projection.fieldIssues).toEqual([
      expect.objectContaining({ reason: 'missing', message: 'Feriegodtgørelse er ikke udfyldt' }),
    ]);
  });

  it('tillader download, når aktiv omregning har periode-data', () => {
    const input = dispatch(
      withOneValidMonthRow(withValidStamdata(privat())),
      settle(aarsloenOmregningTilFuldtAarField.bind(), 'true')
    );
    const gate = evaluateAarsloenDownloadGate(project(input));
    expect(gate).toEqual({ canDownload: true, reasons: [] });
  });
});

/**
 * En lønrække med komplet periode (`11`/`2012`) og INTET beløb er en ren MANGEL og skal svare
 * «Indtastning mangler» – ellers sendes brugeren ud at lede efter en ugyldig værdi, der ikke findes.
 *
 * Gaten må derfor ikke kollapse HELE `tableValidation.errors` til én klasse: `TableError.issue` skelner
 * `invalid` fra `partial_period`/`missing_amount`. Testene her måler hver art for sig OG deres samspil.
 *
 * Assertionerne går på den TEKST brugeren læser (`resolveBlockedGateTooltip`), ikke kun på `kind`: det er
 * teksten, brugeren handler på, og en sammenlægning af de to konstanter ville ellers kunne gøre begge
 * retninger grønne samtidig.
 */
describe('evaluateAarsloenDownloadGate – manglende vs. ugyldig indtastning i løntabellen', () => {
  /** Måned + år udfyldt, men ingen beløb → `missing_amount`. */
  const withCompletePeriodWithoutAmount = (input: SettledInput, id: string, maaned: string): SettledInput => {
    let next = dispatch(input, insert(emptyRow(id)));
    next = dispatch(next, settle(aarsloenTableCol0MaanedField.bind(id), maaned));
    return dispatch(next, settle(aarsloenTableCol1MaanedField.bind(id), '2012'));
  };

  /** Beløb udfyldt, men perioden er halv → `partial_period`. */
  const withAmountWithoutPeriod = (input: SettledInput, id: string): SettledInput => {
    let next = dispatch(input, insert(emptyRow(id)));
    next = dispatch(next, settle(aarsloenTableCol0MaanedField.bind(id), '3'));
    return dispatch(next, settle(aarsloenTableCol2Field.bind(id), '1000'));
  };

  /**
   * En AFVIST celleværdi → `invalid`. Måned 13 findes ikke, så feltvalidatoren gør cellen rød.
   * Testen efterprøver selv, at cellen faktisk ER rød – ellers ville den måle en anden gren end tiltænkt.
   */
  const withInvalidCell = (input: SettledInput, id: string): SettledInput => {
    let next = dispatch(input, insert(emptyRow(id)));
    next = dispatch(next, settle(aarsloenTableCol0MaanedField.bind(id), '13'));
    next = dispatch(next, settle(aarsloenTableCol1MaanedField.bind(id), '2012'));
    return dispatch(next, settle(aarsloenTableCol2Field.bind(id), '1000'));
  };

  it('svarer «Indtastning mangler» på en komplet periode uden beløb', () => {
    // Række 2 er komplet og gyldig, så tabellen ikke også blokerer af andre grunde.
    let input = withCompletePeriodWithoutAmount(withValidStamdata(privat()), 'r1', '11');
    input = dispatch(input, insert(emptyRow('r2')));
    input = dispatch(input, settle(aarsloenTableCol0MaanedField.bind('r2'), '12'));
    input = dispatch(input, settle(aarsloenTableCol1MaanedField.bind('r2'), '2012'));
    input = dispatch(input, settle(aarsloenTableCol2Field.bind('r2'), '234'));

    const projection = project(input);
    // Pinner mellemleddet: fejlen ER klassificerbar i data, og gaten skal aflæse den frem for at gætte.
    expect(projection.tableValidation.errors).toEqual([
      { kind: 'cell', issue: 'missing_amount', rowId: 'r1', colKey: 'col2' },
    ]);

    const gate = evaluateAarsloenDownloadGate(projection);
    expectBlocked(gate, 'aarsloen:table-validation-error');
    if (gate.canDownload) return;
    expect(gate.reasons[0]?.kind).toBe('missing-input');
    expect(resolveBlockedGateTooltip(gate.reasons)).toBe(DOWNLOAD_BLOCKED_MISSING_INPUT_MESSAGE);
  });

  it('svarer «Indtastning mangler» på en halv periode (beløb uden årstal)', () => {
    const input = withAmountWithoutPeriod(withValidStamdata(privat()), 'r1');
    const projection = project(input);
    expect(projection.tableValidation.errors.some((e) => e.kind === 'cell' && e.issue === 'partial_period')).toBe(true);

    const gate = evaluateAarsloenDownloadGate(projection);
    expectBlocked(gate, 'aarsloen:table-validation-error');
    if (gate.canDownload) return;
    expect(resolveBlockedGateTooltip(gate.reasons)).toBe(DOWNLOAD_BLOCKED_MISSING_INPUT_MESSAGE);
  });

  it('svarer «Fejl i indtastning» på en AFVIST celleværdi', () => {
    const input = withInvalidCell(withValidStamdata(privat()), 'r1');
    const projection = project(input);
    // Uden denne kontrol kunne testen være grøn, fordi måned 13 blev accepteret og rækken i stedet
    // blokerede som en mangel – altså den modsatte klasse af den, testen påstår at måle.
    expect(projection.tableValidation.errors.some((e) => e.kind === 'cell' && e.issue === 'invalid')).toBe(true);

    const gate = evaluateAarsloenDownloadGate(projection);
    expectBlocked(gate, 'aarsloen:table-validation-error');
    if (gate.canDownload) return;
    expect(gate.reasons[0]?.kind).toBe('invalid-input');
    expect(resolveBlockedGateTooltip(gate.reasons)).toBe(DOWNLOAD_BLOCKED_INVALID_INPUT_MESSAGE);
  });

  /**
   * Forrangen er den fælles (`invalid-input` slår `missing-input`) og må ikke afhænge af, hvilken række
   * der tilfældigvis står først. Begge rækkefølger måles.
   */
  it('lader den ugyldige celle vinde, når begge arter er i tabellen samtidig', () => {
    const invalidFirst = withCompletePeriodWithoutAmount(
      withInvalidCell(withValidStamdata(privat()), 'r1'), 'r2', '11'
    );
    const missingFirst = withInvalidCell(
      withCompletePeriodWithoutAmount(withValidStamdata(privat()), 'r1', '11'), 'r2'
    );

    for (const input of [invalidFirst, missingFirst]) {
      const gate = evaluateAarsloenDownloadGate(project(input));
      expect(gate.canDownload).toBe(false);
      if (gate.canDownload) continue;
      expect(gate.reasons[0]?.kind).toBe('invalid-input');
      expect(resolveBlockedGateTooltip(gate.reasons)).toBe(DOWNLOAD_BLOCKED_INVALID_INPUT_MESSAGE);
    }
  });

  /**
   * De to universelle tekster SKAL være forskellige. Uden denne kontrol ville en sammenlægning af
   * konstanterne gøre alle testene ovenfor grønne på én gang – og fejlklassen ville kunne genopstå usynligt.
   */
  it('holder de to brugertekster adskilt', () => {
    expect(DOWNLOAD_BLOCKED_MISSING_INPUT_MESSAGE).not.toBe(DOWNLOAD_BLOCKED_INVALID_INPUT_MESSAGE);
  });
});

describe('evaluateShDageDownloadGate', () => {
  it('lader SH-dage-gaten vælge sin egentlige beregningsblokering ved rød stamdata', () => {
    const input = withBlockedStamdata(withOneValidMonthRow(privat()));
    expectBlocked(evaluateShDageDownloadGate(project(input)), 'aarsloen:sh-no-count');
  });

  it('blokerer når SH-dage ikke beregnes uden omregning', () => {
    // Periode-data findes stadig, men uden aktiv omregning findes der intet SH-dage-antal.
    const input = withOneValidMonthRow(withValidStamdata(privat()));
    const gate = evaluateShDageDownloadGate(project(input));
    expectBlocked(gate, 'aarsloen:sh-no-count');
  });

  it('lader en rød sats, som SH-dage ikke bruger, stå uden at spærre SH-dage-dokumentet', () => {
    let input = withOneValidMonthRow(withValidStamdata(privat()));
    input = dispatch(input, settle(aarsloenOmregningTilFuldtAarField.bind(), 'true'));
    input = dispatch(input, settle(aarsloenLoenPaaHelligdageField.bind(), 'SH-udbetaling'));
    input = dispatch(input, settle(aarsloenFeriePctField.bind(), '150'));
    const projection = project(input);

    expect(projection.calculation).toBeNull();
    expect(projection.shDage?.shDageAntal).toBeGreaterThan(0);
    expect(evaluateShDageDownloadGate(projection)).toEqual({ canDownload: true, reasons: [] });
    expectBlocked(evaluateAarsloenDownloadGate(projection), 'aarsloen:fatal-calculation-error');
  });

  it('blokerer SH-dage-dokumentet med en særskilt forklaring ved nul faktiske SH-dage', () => {
    let input = withOneValidAugustMonthRow(withValidStamdata(privat()));
    input = dispatch(input, settle(aarsloenOmregningTilFuldtAarField.bind(), 'true'));
    input = dispatch(input, settle(aarsloenLoenPaaHelligdageField.bind(), 'Ingen'));
    const projection = project(input);

    expect(projection.calculation?.shDageAntal).toBe(0);
    expectBlocked(evaluateShDageDownloadGate(projection), 'aarsloen:sh-zero');
  });

  it('tillader SH-dage-dokumentet, når der findes faktiske SH-dage', () => {
    let input = withOneValidMonthRow(withValidStamdata(privat()));
    input = dispatch(input, settle(aarsloenOmregningTilFuldtAarField.bind(), 'true'));
    input = dispatch(input, settle(aarsloenLoenPaaHelligdageField.bind(), 'SH-udbetaling'));
    const projection = project(input);

    expect(projection.calculation?.shDageAntal).toBeGreaterThan(0);
    expect(evaluateShDageDownloadGate(projection)).toEqual({ canDownload: true, reasons: [] });
  });

  it('bærer altid en synlig grund ved blokering', () => {
    const gate = evaluateShDageDownloadGate(project(privat()));
    expect(gate.canDownload).toBe(false);
    if (!gate.canDownload) expect(gate.reasons[0]?.message.trim()).not.toBe('');
  });
});
