// @vitest-environment jsdom
import type { DocumentArtifact } from '../../document/downloadArtifact';
import type { DocumentGenerationSession } from '../../document/documentGenerationSession';
import { generateErstatningsopgoerelseDocument } from '../../document/generators/eo/erstatningsopgoerelseDocument';
import { generateTafFordeltPaaAarDocument } from '../../document/generators/tafFordelt/tafFordeltPaaAarDocument';
import { generateTafOpreguleretPaaAarDocument } from '../../document/generators/tafFordelt/tafOpreguleretPaaAarDocument';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { computeEoSnapshot } from '../../domain/erstatningsopgoerelse/snapshot/eoSnapshot';
import { eoSnapshotToEoDocument } from '../../domain/erstatningsopgoerelse/snapshot/eoSnapshotToEoDocument';
import { eoSnapshotToTafKravGrafDocument } from '../../domain/erstatningsopgoerelse/snapshot/eoSnapshotToTafKravGrafDocument';
import { eoSnapshotToTafPerYearDocument } from '../../domain/erstatningsopgoerelse/snapshot/eoSnapshotToTafPerYearDocument';
import { eoSnapshotToTafPerYearOpreguleretDocument } from '../../domain/erstatningsopgoerelse/snapshot/eoSnapshotToTafPerYearOpreguleretDocument';
import { STAMDATA_INITIAL_VALUES } from '../../domain/stamdata/stamdataInitialValues';
import type { AmountValue } from '../../schemas/amountExpressionSchema';
import type {
  ErstatningsopgoerelseValues, LoenudviklingManuelRow, StandardLoenTableRow, TafPeriodeRow,
} from '../../schemas/formSchemas';
import { toISODateString } from '../../types/branded';
import { renderWordDocument, xmlToPlainText } from '../docx/generators/wordContentHarness';
import { createRealPdfDocumentSessionForTest } from '../utils/pdf/createPdfDocumentSession';
import { extractPdfText } from '../utils/pdf/pdfTextExtractor';
import { withSfggIngenForEmployments } from '../utils/sfggTestSupport';

/**
 * Teksterne læses i det færdige PDF- og Word-dokument. Beløbene er regnet i hånden: 35.000 kr. med 15 % er 40.250 kr.,
 * og med 1 % 35.350 kr.
 */
type Values = ErstatningsopgoerelseValues;
type Employment = Values['loenindkomstAnsaettelsesforhold'][number];

const iso = toISODateString;
const amount = (value: number): AmountValue => ({ kind: 'number', value });
const stamdata = { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2025-03-01'), skadestype: 'Arbejdsulykke' as const };
const fuld = (fra: string, til: string): TafPeriodeRow =>
  ({ id: fra, fra: iso(fra), til: iso(til), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined });
const delvis = (fra: string, til: string): TafPeriodeRow => ({ ...fuld(fra, til), tilstand: 'delvist-uarbejdsdygtig' });
const SKIFT = [fuld('2025-03-01', '2025-08-31'), delvis('2025-09-01', '2025-12-31')];

const maaneder = (aar: number, fra: number, til: number, loen: number): StandardLoenTableRow[] =>
  Array.from({ length: til - fra + 1 }, (_, index) => ({
    id: `${aar}-${fra + index}`,
    col0_maaned: String(fra + index), col1_maaned: String(aar), col0_uge: '', col1_uge: '',
    col0_dag: undefined, col1_dag: undefined, col2: amount(loen), col3: undefined, col4: undefined, col5: undefined,
  }));
const FOER = [...maaneder(2024, 3, 12, 35_000), ...maaneder(2025, 1, 2, 35_000)];
const I_DAGSLOEN: Partial<Employment> = { loenPaaHelligdage: 'SH-udbetaling', shSoPct: 3.5 };

const sag = (tafPerioder: TafPeriodeRow[], patch: Partial<Values> = {}, jobPatch: Partial<Employment> = {}): Values =>
  withSfggIngenForEmployments({
    ...createErstatningsopgoerelseInitialValues(),
    eoNummer: '1',
    beregnesUdFra: 'Beregningsperiode',
    kravPaaTabtArbejdsfortjeneste: 'Ja',
    opgørelseLavetDen: iso('2026-02-01'),
    tafBeregningsperiodeFra: iso('2024-03-01'),
    tafBeregningsperiodeTil: iso('2025-02-28'),
    vedroererPeriodeFra: tafPerioder[0]?.fra,
    vedroererPeriodeTil: tafPerioder.at(-1)?.til,
    tafPerioder,
    loenindkomstAnsaettelsesforhold: [{
      ...createDefaultLoenindkomstAnsaettelsesforhold(), arbejdsgiver: 'Privat',
      id: 'A', navnPaaArbejdssted: 'Birkedal', harOverenskomst: false, fuldLoenUnderFerie: 'Ja', retTilSjetteFerieuge: 'Ja',
      loenPaaHelligdage: 'Almindelig løn', feriePct: 1, pensionPct: 0, loenudviklingBeregningsgrundlag: 'Ingen',
      beregnStoreBededagstillaeg: false, indtaegtsoplysningerTableData: FOER,
      ...jobPatch,
    }],
    ...patch,
  });

const beregn = (values: Values) =>
  computeEoSnapshot({ revision: 'tilstand', stamdataValues: stamdata, eoValues: values, dagsDatoISO: iso('2026-02-01') });

type Generator = (session: DocumentGenerationSession) => Promise<DocumentArtifact>;
const generatorer = (values: Values): Readonly<Record<'eo' | 'fordelt' | 'opreguleret', Generator>> => {
  const snapshot = beregn(values);
  const eo = eoSnapshotToEoDocument(snapshot);
  const fordelt = eoSnapshotToTafPerYearDocument(snapshot);
  const opreguleret = eoSnapshotToTafPerYearOpreguleretDocument(snapshot);
  if (eo.kind === 'blocked') throw new Error(eo.message);
  if (fordelt.kind === 'blocked') throw new Error(fordelt.message);
  if (opreguleret.kind === 'blocked') throw new Error(opreguleret.message);
  return {
    eo: (session) => generateErstatningsopgoerelseDocument(session, stamdata, values, {
      opgoerelse: true, loenindkomst: true, offentligeYdelser: true, shDage: true, regulering: true, okSatser: true,
      sygeferiegodtgoerelse: true, midlertidigEet: true,
    }, { visBrevhoved: false, visUdkastStempel: false, document: eo.document }),
    fordelt: (session) => generateTafFordeltPaaAarDocument(session, { document: fordelt.document }),
    opreguleret: (session) => generateTafOpreguleretPaaAarDocument(session, {
      document: opreguleret.document, eoValues: values, stamdataValues: stamdata,
    }),
  };
};

// Mellemrum mellem afsnit, celler og linjer er forskellige i de to formater og er ikke en del af teksten.
const udenMellemrum = (tekst: string): string => tekst.replace(/\s+/gu, '');

/** Samme dokument i begge formater. Alle krav til teksten gælder begge. */
const laes = async (generator: Generator): Promise<readonly string[]> => {
  const pdf = await generator(await createRealPdfDocumentSessionForTest());
  const word = await renderWordDocument(generator);
  return [await extractPdfText(pdf.blob), xmlToPlainText(word.documentXml)].map((tekst) => {
    // Ingen del af et dokument må kalde beregningen for overkompensation.
    expect(tekst).not.toMatch(/overkompens/iu);
    return udenMellemrum(tekst);
  });
};
const forvent = (tekster: readonly string[], med: readonly string[], uden: readonly string[] = []): void => {
  for (const tekst of tekster) {
    med.forEach((del) => expect(tekst).toContain(udenMellemrum(del)));
    uden.forEach((del) => expect(tekst).not.toContain(udenMellemrum(del)));
  }
};

const SKIFT_I_MAANEDER = 'Skadelidte var uarbejdsdygtig til og med den 31. august 2025 og herefter delvist uarbejdsdygtig. '
  + 'Fra den 1. september 2025 beregnes indkomsten derfor med ferietillæg i stedet for feriegodtgørelse.';

describe('tilstanden i erstatningsopgørelsen', () => {
  it('nævnes slet ikke, når hele opgørelsen er «Uarbejdsdygtig»', async () => {
    const { eo, fordelt, opreguleret } = generatorer(sag([fuld('2025-03-01', '2025-12-31')]));
    for (const generator of [eo, fordelt, opreguleret]) {
      const tekster = await laes(generator);
      forvent(tekster, ['01-03-2025 - 31-12-2025'], ['uarbejdsdygtig', 'uarbejdsdygtighed', 'Ferietillæg']);
    }
  });

  it('skift i måneder: perioder, forklaring, begge månedsindkomster, linjer og satser', async () => {
    forvent(await laes(generatorer(sag(SKIFT, {}, {
      indtaegtsoplysningerTableData: [...FOER, ...maaneder(2025, 9, 12, 17_500)],
    })).eo), [
      '01-03-2025 - 31-08-2025 (uarbejdsdygtig) 01-09-2025 - 31-12-2025 (delvist uarbejdsdygtig)',
      SKIFT_I_MAANEDER,
      'Månedsindkomst ved uarbejdsdygtighed: 483.000,00 kr. / 12 måneder = 40.250,00 kr.',
      'Månedsindkomst ved delvis uarbejdsdygtighed: 424.200,00 kr. / 12 måneder = 35.350,00 kr.',
      '01-03-2025 - 31-08-2025 (uarbejdsdygtig): 6 måneder á 40.250,00 kr. = 241.500,00 kr.',
      '01-09-2025 - 31-12-2025 (delvist uarbejdsdygtig): 4 måneder á 35.350,00 kr. = 141.400,00 kr.',
      'Feriegodtgørelse til og med 31-08-2025: 15 %',
      'Ferietillæg 01-09-2025 - 31-12-2025: 1 %',
    ], ['indgår ferie ikke', 'tidligere erstatningsopgørelse']);
  });

  it('forklarer, at 6. ferieuge er indeholdt i fritvalget, når der regnes med feriegodtgørelse', async () => {
    const TEKST = '6. ferieuge er indeholdt i overenskomstens fritvalgssats og lægges derfor ikke til feriegodtgørelsen.';
    // Beregningsgrundlagets satser fastsættes af overenskomsten på reguleringsdatoen: 15,5 % uden 4 % til SH-dage.
    const job: Partial<Employment> = {
      harOverenskomst: true, overenskomstId: 'industri-og-vvs-overenskomsten', fritvalgPct: 11.5, pensionPct: 10,
    };
    forvent(await laes(generatorer(sag([fuld('2025-03-01', '2025-12-31')], {}, job)).eo), [
      'Feriegodtgørelse: 12,5 %', 'Fritvalg: 11,5 %', TEKST,
    ], ['Feriegodtgørelse: 15 %']);
    forvent(await laes(generatorer(sag(SKIFT, {}, job)).eo), ['Feriegodtgørelse til og med 31-08-2025: 12,5 %', TEKST]);
    // Uden feriegodtgørelse er der intet at forklare.
    forvent(await laes(generatorer(sag([delvis('2025-03-01', '2025-12-31')], {}, job)).eo), ['Ferietillæg: 1 %'], [TEKST]);
    forvent(await laes(generatorer(sag([fuld('2025-03-01', '2025-12-31')], {}, {
      ...job, overenskomstId: 'industriens-overenskomst', fritvalgPct: 9,
    })).eo), ['Feriegodtgørelse: 15 %'], ['6. ferieuge er indeholdt']);
  });

  it('skift i dagsløn: ferien forklares, og beløbet deles ikke', async () => {
    const ferie = { fravaerPerioder: [{ id: 'f', fra: iso('2024-07-08'), til: iso('2024-08-09') }] };
    forvent(await laes(generatorer(sag(SKIFT, ferie, I_DAGSLOEN)).eo), [
      'og herefter delvist uarbejdsdygtig. Fra den 1. september 2025 indgår ferie ikke i den tabte arbejdsfortjeneste.',
      // 420.000 kr. fordelt på 253 dækkede arbejdsdage, heraf 25 feriedage.
      'Heraf udgår løn for 25 feriedage - 41.501,98 kr.',
      'Feriegodtgørelse: 15 %',
      '01-03-2025 - 31-12-2025: 211 arbejdsdage á',
    ], ['ferietillæg', 'Ferietillæg', 'Månedsindkomst', '(uarbejdsdygtig):']);
  });

  it('delvist hele perioden i dagsløn', async () => {
    forvent(await laes(generatorer(sag([delvis('2025-03-01', '2025-12-31')], {}, I_DAGSLOEN)).eo), [
      '01-03-2025 - 31-12-2025 (delvist uarbejdsdygtig)',
      'Skadelidte var delvist uarbejdsdygtig i hele perioden. Ferie indgår derfor ikke i den tabte arbejdsfortjeneste.',
    ], ['ferietillæg', 'feriedage']);
  });

  it('et skift før opgørelsen beskrives som delvist i hele perioden, og kun periodens egne dage nævnes', async () => {
    forvent(await laes(generatorer(sag(SKIFT, { vedroererPeriodeFra: iso('2025-09-01') })).eo), [
      '01-09-2025 - 31-12-2025 (delvist uarbejdsdygtig)',
      'Skadelidte var delvist uarbejdsdygtig i hele perioden. Indkomsten er derfor beregnet med ferietillæg.',
      'Månedsindkomst: 424.200,00 kr. / 12 måneder = 35.350,00 kr.',
    ], ['31. august 2025', '31-08-2025', '(uarbejdsdygtig)', 'Feriegodtgørelse']);
  });

  it('et skift på første eller sidste dag giver en periode på én dag, og dagen efter opgørelsen nævnes ikke', async () => {
    forvent(await laes(generatorer(sag(SKIFT, { vedroererPeriodeTil: iso('2025-09-01') })).eo), [
      '01-09-2025 - 01-09-2025 (delvist uarbejdsdygtig)', SKIFT_I_MAANEDER,
    ]);
    forvent(await laes(generatorer(sag(SKIFT, { vedroererPeriodeTil: iso('2025-08-31') })).eo), [
      '01-03-2025 - 31-08-2025',
    ], ['uarbejdsdygtig', 'september']);
  });

  it('tillæg i beløb: tilstanden beskrives uden en virkning, den ikke har', async () => {
    const raekker = FOER.map((row) => ({ ...row, fpFvShSoBeloeb: amount(4_375), pensionBeloeb: amount(0) }));
    forvent(await laes(generatorer(sag(SKIFT, {}, {
      tillaegAngivesSom: 'beloeb', feriePct: undefined, indtaegtsoplysningerTableData: raekker,
    })).eo), [
      'Skadelidte var uarbejdsdygtig til og med den 31. august 2025 og herefter delvist uarbejdsdygtig. Beregningsgrundlag',
      '01-03-2025 - 31-12-2025: 10 måneder á 39.375,00 kr. = 393.750,00 kr.',
    ], ['ferietillæg', 'indgår ferie ikke']);
  });

  it('2. opgørelse: kun lønnen ved uarbejdsdygtighed kaldes tidligere beregnet', async () => {
    forvent(await laes(generatorer(sag(SKIFT, { eoNummer: '2' })).eo), [
      'Månedsindkomst ved uarbejdsdygtighed er i tidligere erstatningsopgørelse beregnet til 40.250,00 kr.',
      'Månedsindkomst ved delvis uarbejdsdygtighed udgør 35.350,00 kr.',
    ], ['/ 12 måneder']);
    forvent(await laes(generatorer(sag([delvis('2025-09-01', '2025-12-31')], { eoNummer: '2' })).eo), [
      'Månedsindkomst ved delvis uarbejdsdygtighed udgør 35.350,00 kr.',
    ], ['tidligere erstatningsopgørelse', '40.250,00']);
    forvent(await laes(generatorer(sag([fuld('2025-09-01', '2025-12-31')], { eoNummer: '2' })).eo), [
      'Månedsindkomst er i tidligere erstatningsopgørelse beregnet til 40.250,00 kr.',
    ], ['uarbejdsdygtighed']);
  });
});

describe('tilstanden i TAF-dokumenterne', () => {
  it('står i begge årsdokumenter med samme forklaring', async () => {
    const { fordelt, opreguleret } = generatorer(sag(SKIFT));
    const faelles = ['01-09-2025 - 31-12-2025 (delvist uarbejdsdygtig)', SKIFT_I_MAANEDER];
    forvent(await laes(fordelt), [
      ...faelles,
      '6 måneder (uarbejdsdygtig) á 40.250,00 kr. = 241.500,00 kr.',
      '4 måneder (delvist uarbejdsdygtig) á 35.350,00 kr. = 141.400,00 kr.',
    ]);
    forvent(await laes(opreguleret), [
      ...faelles,
      'Månedsindkomst ved delvis uarbejdsdygtighed: 424.200,00 kr. / 12 måneder = 35.350,00 kr.',
      '01-03-2025 - 31-08-2025 (uarbejdsdygtig): 6 måneder á 40.250,00 kr. = 241.500,00 kr.',
      '01-09-2025 - 31-12-2025 (delvist uarbejdsdygtig): 4 måneder á 35.350,00 kr. = 141.400,00 kr.',
    ]);
  });

  it('tilbagefald med lønstigning: hver linje har sin egen tilstand, løn og procent', async () => {
    const raekke = (id: string, dato: string, grundloen: number): LoenudviklingManuelRow =>
      ({ id, dato: iso(dato), grundloen: amount(grundloen), feriepenge: 1, shSoSats: 0, fritvalg: 0, agPension: 0 });
    const perioder = [fuld('2025-03-01', '2025-05-31'), delvis('2025-06-01', '2025-08-31'), fuld('2025-09-01', '2025-12-31')];
    const { eo } = generatorer(sag(perioder, {}, {
      loenudviklingBeregningsgrundlag: 'Manuelt angivet', loenudviklingManuelNavn: 'Egen aftale',
      loenudviklingManuelTableData: [raekke('b', '2025-02-28', 35_000), raekke('n', '2025-06-01', 36_750)],
    }));
    forvent(await laes(eo), [
      'Fra den 1. september 2025 var skadelidte igen uarbejdsdygtig, og indkomsten beregnes igen med feriegodtgørelse.',
      '01-03-2025 - 31-05-2025 (uarbejdsdygtig): 3 måneder á 40.250,00 kr. = 120.750,00 kr.',
      '01-06-2025 - 31-08-2025 (delvist uarbejdsdygtig): 3 måneder á 35.350,00 kr. x (100 % + 5,00 %) =',
      '01-09-2025 - 31-12-2025 (uarbejdsdygtig): 4 måneder á 40.250,00 kr. x (100 % + 5,00 %) =',
    ]);
  });
});

describe('tilstanden i grafen', () => {
  const niveauer = (tafPerioder: TafPeriodeRow[]) => {
    const graf = eoSnapshotToTafKravGrafDocument(beregn(sag(tafPerioder, {}, {
      indtaegtsoplysningerTableData: [...FOER, ...maaneder(2025, 3, 12, 35_000)],
    })));
    if (graf.kind === 'blocked') throw new Error(graf.message);
    return graf.document.series.flatMap((serie) => serie.segments)
      .filter((segment) => segment.fra >= '2025-09-01' && segment.fra <= '2025-10-31')
      .map((segment) => [segment.fra, segment.til, segment.amountOre]);
  };

  it('følger lønpakken og falder på selve skiftedagen, også midt i en måned', () => {
    expect(niveauer([fuld('2025-03-01', '2025-09-15'), delvis('2025-09-16', '2025-12-31')])).toEqual([
      ['2025-09-01', '2025-09-15', 4_025_000],
      ['2025-09-16', '2025-09-30', 3_535_000],
      ['2025-10-01', '2025-10-31', 3_535_000],
    ]);
    expect(niveauer([fuld('2025-03-01', '2025-12-31')])).toEqual([
      ['2025-09-01', '2025-09-30', 4_025_000],
      ['2025-10-01', '2025-10-31', 4_025_000],
    ]);
  });
});

describe('offentligt ansatte i dokumenterne', () => {
  it('viser lærerens ydelser hver for sig og påstår ikke, at pensionen beregnes af tillæggene', async () => {
    const { eo, opreguleret } = generatorer(sag(SKIFT, {}, {
      harOverenskomst: true, overenskomstId: 'laerer-overenskomsten', feriePct: undefined, pensionPct: undefined,
      loenudviklingBeregningsgrundlag: 'Overenskomst', offentligLoenType: 'Månedsløn', offentligLoenTrin: 30, offentligLoenGruppe: 1,
    }));
    // Pr. måned af 35.000 kr.: pension 6.055 og fritvalg 483. Sygemeldt: 15 % af 37.501,33 = 5.625,20 og 1,68 % = 588.
    // Delvist: 2,68 % = 938.
    const beloeb = ['573.014,40 kr. / 12 måneder = 47.751,20 kr.', '509.712,00 kr. / 12 måneder = 42.476,00 kr.'];
    const ydelser = [
      'Pension: 17,30 % af pensionsgivende løn 72.660,00 kr.',
      'Fritvalgstillæg: 1,38 % af pensionsgivende løn 5.796,00 kr.',
      'Feriegodtgørelse: 15,00 % af al løn, udbetalt fritvalg og en tredjedel af pensionen 67.502,40 kr.',
      'Forhøjelse af ferietillæg: 1,68 % af al løn 7.056,00 kr.',
      'Særlig feriegodtgørelse (ferietillæg): 2,68 % af al løn 11.256,00 kr.',
    ];
    // Lønnen i marts og april 2024 er regnet med Store Bededagstillæg og et lavere forhøjet ferietillæg.
    const satser = [
      '01-03-2024 28-02-2025 Pension 17,30 % Pensionsgivende løn Fritvalgstillæg 1,38 % Pensionsgivende løn '
        + 'Feriegodtgørelse 15,00 % Al løn, udbetalt fritvalg og en tredjedel af pensionen',
      '01-03-2024 30-04-2024 Forhøjelse af ferietillæg 1,15 % Al løn Store Bededagstillæg 0,45 %',
      '01-05-2024 28-02-2025 Forhøjelse af ferietillæg 1,68 % Al løn',
    ];
    forvent(await laes(eo), [...beloeb, ...ydelser, ...satser], ['af løn + tillæg', 'Store Bededagstillæg:']);
    forvent(await laes(opreguleret), [...beloeb, ...ydelser], ['af løn + tillæg']);
  });
});
