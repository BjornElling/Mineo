// @vitest-environment jsdom
/**
 * En offentligt ansats lønpakke i de færdige PDF- og Word-dokumenter. Beløbene er regnet i hånden ud fra satserne, og siden,
 * beviset og dokumenterne holdes op mod hinanden.
 */
import type { DocumentArtifact } from '../../document/downloadArtifact';
import type { DocumentGenerationSession } from '../../document/documentGenerationSession';
import { createDocumentSourceContext } from '../../document/definition/documentSourceContext';
import { projectMineoDocumentGateSettings } from '../../document/definition/mineoDocumentDefinition';
import { generateErstatningsopgoerelseDocument } from '../../document/generators/eo/erstatningsopgoerelseDocument';
import { aarsloenDocumentDefinition } from '../../domain/aarsloen/aarsloenDocumentDefinitions';
import { createAarsloenInitialValues } from '../../domain/aarsloen/aarsloenInitialValues';
import { resolveOffentligSatsvisningForKort } from '../../domain/erstatningsopgoerelse/helpers/offentligSatsvisning';
import { eoSnapshotToEoDocument } from '../../domain/erstatningsopgoerelse/snapshot/eoSnapshotToEoDocument';
import {
  createEvaluationSourceToken, createInputEvaluation, createInputRevision, createSettingsRevision,
} from '../../inputCore';
import { getProductionInputCatalog } from '../../inputCore/catalog/productionCatalog';
import type { AarsloenValues } from '../../schemas/formSchemas';
import { __createTestSourceSettings } from '../../settings/sourceSettings';
import { toISODateString as iso } from '../../types/branded';
import { renderWordDocument, xmlToPlainText } from '../docx/generators/wordContentHarness';
import {
  lavOffentligEo, maanedsraekke, naesteMaaned, regnOffentligEo, type OffentligSag,
} from '../domain/erstatningsopgoerelse/helpers/offentligEoSag';
import { createRealPdfDocumentSessionForTest } from '../utils/pdf/createPdfDocumentSession';
import { extractPdfText } from '../utils/pdf/pdfTextExtractor';

type Generator = (session: DocumentGenerationSession) => Promise<DocumentArtifact>;

// Mellemrum mellem afsnit og celler er forskellige i de to formater og er ikke en del af teksten.
const udenMellemrum = (tekst: string): string => tekst.replace(/\s+/gu, '');
const laes = async (generator: Generator): Promise<Readonly<{ pdf: string; word: string }>> => {
  const pdf = await generator(await createRealPdfDocumentSessionForTest());
  const word = await renderWordDocument(generator);
  return { pdf: udenMellemrum(await extractPdfText(pdf.blob)), word: udenMellemrum(xmlToPlainText(word.documentXml)) };
};
const forvent = (
  tekster: Readonly<{ pdf: string; word: string }>,
  med: readonly string[],
  uden: readonly string[] = [],
): void => {
  for (const tekst of [tekster.pdf, tekster.word]) {
    med.forEach((del) => expect(tekst).toContain(udenMellemrum(del)));
    uden.forEach((del) => expect(tekst).not.toContain(udenMellemrum(del)));
  }
};

const maaneder = (fra: string, antal: number, loen: number, ikkePensionsgivende?: number) => {
  let maaned = fra;
  return Array.from({ length: antal }, () => {
    const raekke = maanedsraekke(maaned, loen, ikkePensionsgivende);
    maaned = naesteMaaned(maaned);
    return raekke;
  });
};

const eoSag = (sag: OffentligSag, lavet: string) => {
  const resultat = regnOffentligEo(lavOffentligEo({ ...sag, eo: { opgørelseLavetDen: iso(lavet), ...sag.eo } }));
  const { stamdataValues, eoValues } = resultat.projektion;
  const dokument = eoSnapshotToEoDocument(resultat.snapshot);
  if (dokument.kind === 'blocked') throw new Error(`${dokument.message}: ${resultat.fejl.join(' | ')}`);
  const generator: Generator = (session) => generateErstatningsopgoerelseDocument(session, stamdataValues, eoValues, {
    opgoerelse: true, loenindkomst: true, offentligeYdelser: true, shDage: false, regulering: true, okSatser: true,
    sygeferiegodtgoerelse: true, midlertidigEet: false,
  }, { visBrevhoved: false, visUdkastStempel: false, document: dokument.document });
  return { ...resultat, eoValues, stamdataValues, generator };
};

const TRIN = {
  loenudviklingBeregningsgrundlag: 'Overenskomst', offentligLoenType: 'Månedsløn', offentligLoenTrin: 30, offentligLoenGruppe: 1,
} as const;
const HK = { overenskomstId: 'hk-kl-administration-it', ...TRIN } as const;
const PRIVAT_FORMEL = ['af løn + tillæg', 'Arbejdsgivers pensionsbidrag'];

/** HK, der bliver delvist uarbejdsdygtig samme dag, som ferietillægget stiger. */
const HK_SKIFT: OffentligSag = {
  af: { ...HK, indtaegtsoplysningerTableData: maaneder('2023-04', 12, 35_000) },
  beregningsperiode: ['2023-04', '2024-03'],
  taf: [
    { fra: '2024-04-01', til: '2024-04-30', tilstand: 'uarbejdsdygtig' },
    { fra: '2024-05-01', til: '2024-10-31', tilstand: 'delvist-uarbejdsdygtig' },
  ],
};

describe('lønpakken i erstatningsopgørelsen', () => {
  it('har samme satser, grundlag og beløb på siden, i beviset og i begge dokumenter', async () => {
    const { generator, eoValues, stamdataValues, snapshot, foerLoenKr } = eoSag(HK_SKIFT, '2024-11-15');
    const tekster = await laes(generator);
    // 16,68 % af 420.000 = 70.056; 15 % af (420.000 + 23.352) = 66.502,80; 0,95 % = 3.990; 0,45 % af (420.000 + 70.056) = 2.205,25.
    const fuld = [
      'Pension: 16,68 % af pensionsgivende løn 70.056,00 kr.',
      'Feriegodtgørelse: 15,00 % af al løn og en tredjedel af pensionen 66.502,80 kr.',
      'Forhøjelse af ferietillæg: 0,95 % af al løn 3.990,00 kr.',
      'Store Bededagstillæg: 0,45 % af al løn og hele pensionen 2.205,25 kr.',
      'I alt: 562.754,05 kr.',
    ];
    forvent(tekster, [
      ...fuld,
      'Særlig feriegodtgørelse (ferietillæg): 1,95 % af al løn 8.190,00 kr.',
      'I alt: 500.451,25 kr.',
      'Månedsindkomst ved uarbejdsdygtighed: 562.754,05 kr. / 12 måneder = 46.896,17 kr.',
      'Månedsindkomst ved delvis uarbejdsdygtighed: 500.451,25 kr. / 12 måneder = 41.704,27 kr.',
    ], PRIVAT_FORMEL);
    // Linjerne lagt sammen er den viste sum og motorens beløb.
    expect((42_000_000 + 7_005_600 + 6_650_280 + 399_000 + 220_525) / 100).toBe(562_754.05);
    expect(foerLoenKr).toBe(562_754.05);

    const af = eoValues.loenindkomstAnsaettelsesforhold[0]!;
    const side = resolveOffentligSatsvisningForKort(eoValues, stamdataValues, af, iso('2024-03-31'))?.oversigt;
    expect(side?.afsnit.map(({ titel }) => titel)).toEqual(['Uarbejdsdygtig', 'Delvist uarbejdsdygtig']);
    for (const { raekker } of side?.afsnit ?? []) {
      // Beregningsgrundlaget har sidens ydelser med beløb.
      forvent(tekster, raekker.map(({ ydelse, sats, grundlag }) =>
        `${ydelse}: ${sats} af ${grundlag.charAt(0).toLocaleLowerCase('da-DK')}${grundlag.slice(1)}`));
    }
    forvent(tekster, [...(side?.noter ?? []), ...(side?.kilder ?? [])]);
    expect(side?.kilder).toContain('05.12 Aftale om ferie for personale ansat i kommuner, 2015: § 28, s. 19');
    expect(snapshot.data).not.toBeNull();
  });

  describe('satserne i bilaget «Lønindkomst»', () => {
    // Kun bilaget: beregningsgrundlaget og reguleringen har deres egne satser.
    const bilag = async (sag: OffentligSag) => {
      const tekster = await laes(eoSag({ ...sag, af: { ...sag.af, loenudviklingBeregningsgrundlag: 'Ingen' } }, '2024-11-15').generator);
      const klip = (tekst: string): string => tekst.slice(tekst.lastIndexOf('Lønindkomst'));
      return { pdf: klip(tekster.pdf), word: klip(tekster.word) };
    };
    const MED_LOEN_EFTER: OffentligSag = {
      ...HK_SKIFT,
      af: { ...HK, indtaegtsoplysningerTableData: [...maaneder('2023-04', 12, 35_000), ...maaneder('2024-04', 7, 17_500)] },
    };
    const FRA_MAJ = '01-05-2024 31-10-2024 Særlig feriegodtgørelse (ferietillæg) 2,48 % Al løn';

    it('er dem, lønnen er regnet med, og hver sats står én gang med hele sin periode', async () => {
      const tekster = await bilag(MED_LOEN_EFTER);
      forvent(tekster, [
        'Satser: Fra Til Ydelse Sats Beregnes af '
          + '01-04-2023 31-10-2024 Pension 16,68 % Pensionsgivende løn '
          + '01-04-2023 30-04-2024 Feriegodtgørelse 15,00 % Al løn og en tredjedel af pensionen Forhøjelse af ferietillæg 0,95 % Al løn '
          + `01-01-2024 30-04-2024 Store Bededagstillæg 0,45 % Al løn og hele pensionen ${FRA_MAJ} `
          + 'Tillæggene beregnes hver for sig.',
        // Maj 2024: 2,48 % af 17.500 = 434 og 16,68 % = 2.919.
        '5 2024 17.500,00 434,00 2.919,00 20.853,00',
        'Ved uarbejdsdygtighed giver det lidt højere feriegodtgørelse, og ved delvis uarbejdsdygtighed ændrer det ikke den samlede løn.',
      ], ['1,95 %', 'Satser ved beregningsperiodens udløb']);
    });

    it('følger også lønnen i en senere opgørelse, hvor beregningsperioden ikke vises', async () => {
      const tekster = await bilag({
        ...MED_LOEN_EFTER,
        af: { ...HK, indtaegtsoplysningerTableData: [...maaneder('2023-04', 12, 35_000), ...maaneder('2024-05', 6, 17_500)] },
        eo: { eoNummer: '2' },
      });
      forvent(tekster, [
        'Fra Til Ydelse Sats Beregnes af 01-05-2024 31-10-2024 Pension 16,68 % Pensionsgivende løn '
          + 'Særlig feriegodtgørelse (ferietillæg) 2,48 % Al løn Tillæggene beregnes hver for sig.',
      ], ['1,95 %', 'Store Bededagstillæg', 'Feriegodtgørelse 15,00 %', '31-03-2024']);
    });

    it('en pause uden løn deler perioden', async () => {
      const uden = [...maaneder('2023-04', 12, 35_000), ...maaneder('2024-05', 6, 17_500)];
      forvent(await bilag({ ...MED_LOEN_EFTER, af: { ...HK, indtaegtsoplysningerTableData: uden } }), [
        '01-04-2023 31-03-2024 Pension 16,68 %', '01-05-2024 31-10-2024 Pension 16,68 % Pensionsgivende løn Særlig feriegodtgørelse',
      ], ['01-04-2023 31-10-2024']);
    });
  });

  it('KL-lønaftaler: hver månedsløn har sin egen tabel med tilstanden over', async () => {
    const tekster = await laes(eoSag({ ...HK_SKIFT, af: { ...HK_SKIFT.af, loenudviklingBeregningsgrundlag: 'KL-lønaftaler' } }, '2024-11-15').generator);
    const kolonner = 'Dato Retning Regulering Løn før Løn efter';
    // 46.896,17 × 1,04 = 48.772,02; 41.704,27 × 1,04 = 43.372,44; × 1,013 = 43.936,28.
    forvent(tekster, [
      `Reguleringsværdier Lønpakken ved uarbejdsdygtighed: ${kolonner} 01-04-2024 Fremad 4,00 % 46.896,17 48.772,02 `
        + `Lønpakken ved delvis uarbejdsdygtighed: ${kolonner} 01-04-2024 Fremad 4,00 % 41.704,27 43.372,44 `
        + '01-10-2024 Fremad 1,30 % 43.372,44 43.936,28 Beregnet regulering',
    ]);

    // Er månedslønnen den samme i begge tilstande, er der kun én kæde.
    const uden = await laes(eoSag({
      af: {
        ...HK, loenudviklingBeregningsgrundlag: 'KL-lønaftaler', fuldLoenUnderFerie: 'Nej',
        indtaegtsoplysningerTableData: maaneder('2025-04', 12, 35_000),
      },
      beregningsperiode: ['2025-04', '2026-03'],
      taf: [
        { fra: '2026-04-01', til: '2026-04-30', tilstand: 'uarbejdsdygtig' },
        { fra: '2026-05-01', til: '2026-11-30', tilstand: 'delvist-uarbejdsdygtig' },
      ],
    }, '2026-12-15').generator);
    forvent(uden, [`Reguleringsværdier ${kolonner} 01-04-2026 Fremad`], ['Lønpakken ved']);
    expect(uden.word.match(/01-04-2026Fremad/gu)).toHaveLength(1);
  });

  it('en tabels overskrift holdes sammen med tabellen i Word', async () => {
    const { documentXml } = await renderWordDocument(eoSag(HK_SKIFT, '2024-11-15').generator);
    const afsnitMed = (tekst: string): string => {
      const afsnit = (documentXml.match(/<w:p>.*?<\/w:p>|<w:p .*?<\/w:p>/gsu) ?? []).filter((xml) => xmlToPlainText(xml) === tekst);
      expect(afsnit).not.toHaveLength(0);
      return afsnit.join('');
    };
    for (const overskrift of ['Lønpakken ved uarbejdsdygtighed:', 'Lønpakken ved delvis uarbejdsdygtighed:', 'Satser:', 'Kilder til satserne:']) {
      expect(afsnitMed(overskrift)).toContain('<w:keepNext/>');
    }
    // Almindelig tekst må stå nederst på en side.
    expect(afsnitMed('Arbejdsgiveren betaler hele pensionsbidraget.')).not.toContain('<w:keepNext/>');
  });

  it('stiller reguleringens lønpakker op, så både summerne og indekset kan efterregnes', async () => {
    const tekster = await laes(eoSag(HK_SKIFT, '2024-11-15').generator);
    forvent(tekster, [
      'Lønpakken ved uarbejdsdygtighed:',
      'Lønpakken ved delvis uarbejdsdygtighed:',
      '01-01-2024 Månedsløn 30.034,00 Pension 16,68 % Pensionsgivende løn 5.009,67 '
        + 'Feriegodtgørelse 15,00 % Al løn og en tredjedel af pensionen 4.755,58 Forhøjelse af ferietillæg 0,95 % Al løn 285,32 '
        + 'Store Bededagstillæg 0,45 % Al løn og hele pensionen 157,70 I alt 40.242,27',
      // Satserne skifter med datoerne: 1. april stiger lønnen, og 1. maj stiger ferietillægget og erstatter bededagstillægget.
      '01-04-2024 Månedsløn 31.235,33',
      '01-05-2024 Månedsløn 31.235,33 Pension 16,68 % Pensionsgivende løn 5.210,05 '
        + 'Særlig feriegodtgørelse (ferietillæg) 2,48 % Al løn 774,64 I alt 37.220,02',
      '(41.851,92 / 40.242,27)',
      '(37.220,02 / 35.787,03)',
      'Indekset er forholdet mellem de samlede lønpakker, der er stillet op under «Reguleringsværdier».',
      '05.11 Aftale om 6. ferieuge m.m., OK24: § 32, s. 19',
    ], [
      'uden ikke-pensionsgivende løn', 'Regulering foretages på baggrund af den procentuelle udvikling', 'Satserne er kun brugt',
      // Den private formel ganger tillæggene sammen.
      '(100 % +16,68 %)', '1,1668',
    ]);
    expect((3_003_400 + 500_967 + 475_558 + 28_532 + 15_770) / 100).toBe(40_242.27);
    expect((3_123_533 + 521_005 + 77_464) / 100).toBe(37_220.02);
  });

  it('viser pension af aften-/nattillæg som sin egen linje for en SOSU-ansat, også uden for reguleringen', async () => {
    const sag = eoSag({
      af: { overenskomstId: 'sosu-overenskomsten', ...TRIN, indtaegtsoplysningerTableData: maaneder('2025-11', 10, 30_000, 3_000) },
      beregningsperiode: ['2025-11', '2026-08'],
      taf: [{ fra: '2026-09-01', til: '2026-11-30', tilstand: 'uarbejdsdygtig' }],
    }, '2026-12-15');
    // 15 % af 330.000 + (45.870 + 2.445) / 3 = 51.915,75.
    forvent(await laes(sag.generator), [
      'Pension: 15,29 % af pensionsgivende løn 45.870,00 kr.',
      'Pension af arbejdstidstillæg: 8,15 % af ikke-pensionsgivende løn 2.445,00 kr.',
      'Feriegodtgørelse: 15,00 % af al løn og en tredjedel af pensionen 51.915,75 kr.',
      'Forhøjelse af ferietillæg: 1,48 % af al løn 4.884,00 kr.',
      'I alt: 435.114,75 kr.',
      'Pension af arbejdstidstillæg 8,15 % Ikke-pensionsgivende løn',
      // Pensionen af tillæggene steg 1. januar 2026, midt i den viste løn. Begge satser har deres egen kilde.
      '73.01 Overenskomst for social- og sundhedspersonale, OK24: § 11, stk. 1-2; § 11, stk. 8a (weekendtillæg, den laveste af to satser); § 11, stk. 8b',
      'Lønpakkerne og indekset er regnet uden ikke-pensionsgivende løn.',
    ], [...PRIVAT_FORMEL, 'Overenskomsten har sine egne løntrin']);
    expect(sag.foerLoenKr).toBe(435_114.75);
    // Reguleringen er uden tillæggene og nævner derfor kun overenskomstens pension af grundlønnen.
    expect((await laes(sag.generator)).pdf.split('Reguleringsværdier')[1]).not.toMatch(/arbejdstidstillæg|stk\.8b/u);

    // 6.104,295 kr. er præcis en halv øre og skal afrundes ens i måneder med 30 og 31 dage.
    const ens = eoSag({
      af: { overenskomstId: 'sosu-overenskomsten', loenudviklingBeregningsgrundlag: 'Ingen', indtaegtsoplysningerTableData: maaneder('2025-04', 6, 30_000, 3_000) },
      beregningsperiode: ['2025-04', '2025-09'],
      taf: [{ fra: '2025-10-01', til: '2025-11-30', tilstand: 'uarbejdsdygtig' }],
    }, '2025-12-15');
    expect((await laes(ens.generator)).pdf.match(/3\.000,006\.104,\d\d4\.416,9043\.521,20/gu)).toEqual(Array(6).fill('3.000,006.104,304.416,9043.521,20'));
  });

  it('deler sygeplejerskens pension og forklarer, at løntrinnet kun måler stigningen', async () => {
    const sag = eoSag({
      af: { overenskomstId: 'sygeplejerske-overenskomsten', ...TRIN, indtaegtsoplysningerTableData: maaneder('2025-11', 10, 35_000, 4_000) },
      beregningsperiode: ['2025-11', '2026-08'],
      taf: [{ fra: '2026-09-01', til: '2026-11-30', tilstand: 'uarbejdsdygtig' }],
    }, '2026-12-15');
    // 15 % af 390.000 + 1.190 + (51.310 + 3.260) / 3 = 61.407,00.
    forvent(await laes(sag.generator), [
      'Pension: 14,66 % af pensionsgivende løn 51.310,00 kr.',
      'Pension udbetalt som løn: 0,34 % af pensionsgivende løn 1.190,00 kr.',
      'Pension af arbejdstidstillæg: 8,15 % af ikke-pensionsgivende løn 3.260,00 kr.',
      '61.407,00 kr.',
      'Forhøjelse af ferietillæg: 1,83 % af al løn 7.137,00 kr.',
      'I alt: 514.304,00 kr.',
      'Løntrin 30, gruppe 1 Overenskomsten har sine egne løntrin.',
      'der svarer til grundlønnen, og er kun brugt til at beregne, hvor meget lønnen stiger.',
      // Reguleringens lønpakke er uden tillæg og har derfor ingen linje om dem.
      'Pension udbetalt som løn 0,34 % Pensionsgivende løn 111,30 Feriegodtgørelse',
      '70.01 Overenskomst for syge- og sundhedsplejersker m.fl., OK24: § 9; § 9, stk. 5',
    ], PRIVAT_FORMEL);
    expect(sag.foerLoenKr).toBe(514_304);
  });

  it('viser kun én lønpakke, når hele opgørelsen er «Uarbejdsdygtig»', async () => {
    const tekster = await laes(eoSag({
      af: { overenskomstId: 'laerer-overenskomsten', ...TRIN, indtaegtsoplysningerTableData: maaneder('2025-06', 12, 40_000) },
      beregningsperiode: ['2025-06', '2026-05'],
      taf: [{ fra: '2026-06-01', til: '2026-11-30', tilstand: 'uarbejdsdygtig' }],
    }, '2026-12-15').generator);
    // Facit er regnet uden for programmet: 54.692,40 kr. om måneden.
    forvent(tekster, ['656.308,80 kr. / 12 måneder = 54.692,40 kr.'], [
      'Særlig feriegodtgørelse (ferietillæg)', 'Lønpakken ved', '(uarbejdsdygtig)', 'uarbejdsdygtighed', ...PRIVAT_FORMEL,
    ]);
  });

  it('skifter satser den 1. januar 2027', async () => {
    // En opgørelse må ikke være dateret efter dags dato.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-08-01T12:00:00Z') });
    onTestFinished(() => { vi.useRealTimers(); });
    const tekster = await laes(eoSag({
      af: { ...HK, indtaegtsoplysningerTableData: maaneder('2026-01', 10, 35_000) },
      beregningsperiode: ['2026-01', '2026-10'],
      taf: [{ fra: '2026-11-01', til: '2027-06-30', tilstand: 'uarbejdsdygtig' }],
    }, '2027-07-15').generator);
    forvent(tekster, [
      '01-01-2027 Månedsløn 32.905,75 Pension 17,00 % Pensionsgivende løn 5.593,98 '
        + 'Feriegodtgørelse 12,50 % Al løn og en tredjedel af pensionen 4.346,30 Forhøjelse af ferietillæg 1,48 % Al løn 487,01 '
        + 'Årligt fritvalgsbidrag 2,35 % Al løn og en tredjedel af pensionen 817,10 I alt 44.150,14',
      '(44.150,14 / 44.202,30)',
    ]);
  });

  it('siger, at indekset er regnet uden ikke-pensionsgivende løn, når der er en', async () => {
    const raekke = (id: string, dato: string, grundloen: number) => ({
      id, dato: iso(dato), grundloen: { kind: 'number' as const, value: grundloen },
      feriepenge: 2.49, shSoSats: undefined, fritvalg: undefined, agPension: 20.57,
    });
    const region = (ikkePensionsgivende?: number): OffentligSag => ({
      af: {
        navnPaaArbejdssted: 'Region Nordkyst', harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Region',
        pensionPct: 20.57, ferietillaegSatsvalg: 'rltn-ferietillaeg-standard',
        loenudviklingBeregningsgrundlag: 'Manuelt angivet', loenudviklingManuelNavn: 'Lønaftale',
        loenudviklingManuelTableData: [raekke('a', '2026-05-31', 42_000), raekke('b', '2026-07-01', 43_000)],
        indtaegtsoplysningerTableData: maaneder('2026-01', 5, 42_000, ikkePensionsgivende),
      },
      beregningsperiode: ['2026-01', '2026-05'],
      taf: [{ fra: '2026-06-01', til: '2026-08-31', tilstand: 'uarbejdsdygtig' }],
    });
    const TEKST = 'Lønpakkerne og indekset er regnet uden ikke-pensionsgivende løn.';
    forvent(await laes(eoSag(region(1_850.75), '2026-12-15').generator), [TEKST]);
    forvent(await laes(eoSag(region(), '2026-12-15').generator), ['Indekset er forholdet'], [TEKST]);
  });

  it('angivet løn: satserne står i perioder, og det fremgår, at de kun måler stigningen', async () => {
    const tekster = await laes(eoSag({
      af: {
        overenskomstId: HK.overenskomstId, indtaegtsoplysningerTableData: maaneder('2026-06', 3, 17_500),
        loenindkomstSatsTableData: [
          { id: 's1', dato: iso('2026-06-01'), feriePct: 2.48, fritvalgPct: undefined, shSoPct: undefined, pensionPct: 17 },
        ],
      },
      beregningsperiode: ['2026-05', '2026-05'],
      taf: [{ fra: '2026-06-01', til: '2026-11-30', tilstand: 'uarbejdsdygtig' }],
      eo: {
        beregnesUdFra: 'Angivet månedsløn', maanedsloenenUdgoer: { kind: 'number', value: 47_015.5 },
        angivetMaanedsloenBaseretPaa: 'Lønseddel', angivetMaanedsloenOpreguleresFraDato: iso('2026-05-31'),
        eoAngivetLoenLoenudvikling: {
          ...lavOffentligEo({ af: {}, beregningsperiode: ['2026-05', '2026-05'], taf: [] }).eoAngivetLoenLoenudvikling, ...HK,
        },
      },
    }, '2026-12-15').generator);
    forvent(tekster, [
      '01-06-2026 31-08-2026 Pension 17,00 % Pensionsgivende løn Særlig feriegodtgørelse (ferietillæg) 2,48 % Al løn',
      'Satserne er kun brugt til at beregne, hvor meget lønnen stiger.',
      'Kilder til satserne: 30.11 Overenskomst for administration og it m.v., OK24: § 13',
    ]);
  });
});

describe('de private regler', () => {
  const privat = (arbejdsgiver: 'Privat' | 'Offentlig'): OffentligSag => ({
    af: {
      arbejdsgiver, navnPaaArbejdssted: 'Birkedal', overenskomstId: 'industri-og-vvs-overenskomsten', feriePct: 1,
      loenudviklingBeregningsgrundlag: 'Overenskomst', indtaegtsoplysningerTableData: maaneder('2025-06', 12, 35_000),
    },
    beregningsperiode: ['2025-06', '2026-05'],
    taf: [{ fra: '2026-06-01', til: '2026-11-30', tilstand: 'uarbejdsdygtig' }],
  });

  it('gælder uændret, også når en offentlig arbejdsgiver følger en privat overenskomst', async () => {
    const hosPrivat = await laes(eoSag(privat('Privat'), '2026-12-15').generator);
    forvent(hosPrivat, ['af løn + tillæg'], [
      'Kilder til satserne', 'Tillæggene beregnes hver for sig', 'Beregnes af', 'Indekset er forholdet mellem de samlede lønpakker',
    ]);
    expect(await laes(eoSag(privat('Offentlig'), '2026-12-15').generator)).toEqual(hosPrivat);
  });
});

describe('sygeferiegodtgørelsen', () => {
  const sag = (af: OffentligSag['af']): OffentligSag => ({
    af: { loenudviklingBeregningsgrundlag: 'Ingen', indtaegtsoplysningerTableData: maaneder('2025-06', 12, 40_000), ...af },
    beregningsperiode: ['2025-06', '2026-05'],
    taf: [{ fra: '2026-06-01', til: '2026-08-31', tilstand: 'uarbejdsdygtig' }],
    eo: {
      sfggAnsaettelsesforhold: [{
        ansaettelsesforholdId: 'af-1', sfggBeregningskilde: 'Manuelt angivet', sfggManuelDagssats: { kind: 'number', value: 200 },
        sfggManuelBeloebIHenholdTil: 'Lønseddel', sfggManuelFoerstEfterSygeloen: 'Nej', sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined, sfggReferenceperiodeFravaersdageUdenLoen: 0, sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: undefined,
      }],
    },
  });

  it('nævner kun pension, når der beregnes pension af den', async () => {
    forvent(await laes(eoSag(sag({ overenskomstId: HK.overenskomstId }), '2026-12-15').generator),
      ['Feriepenge, hvis skaden ikke var sket', 'Feriepenge-sats'], ['AG-pension', '+ 0,00 %']);
    forvent(await laes(eoSag(sag({ arbejdsgiver: 'Privat', harOverenskomst: false, feriePct: 1, pensionPct: 10 }), '2026-12-15').generator),
      ['Feriepenge, hvis skaden ikke var sket (+ AG-pension)', '+ 10,00 %']);
  });
});

describe('lønpakken i Årsløn', () => {
  const catalog = getProductionInputCatalog();

  const aarsloen = async (patch: Partial<AarsloenValues>) => {
    const input = catalog.validateSettledInput({
      sections: {
        stamdata: null, satser: null, faellesAarsloen: null, renteberegning: null, varigemen: null, forsoergertab: null,
        erstatningsopgoerelse: null, erhvervsevnetab: null,
        aarsloen: { ...createAarsloenInitialValues(), fuldLoenUnderFerie: true, loenPaaHelligdage: 'Almindelig løn', ...patch },
      },
      rejectedInputs: {},
    });
    const projektion = aarsloenDocumentDefinition.project(createDocumentSourceContext(
      createInputEvaluation({ input, catalog, sourceToken: createEvaluationSourceToken(createInputRevision(1), createSettingsRevision(1)) }),
      projectMineoDocumentGateSettings(__createTestSourceSettings()),
    ), undefined);
    if (projektion.status !== 'ready') throw new Error(JSON.stringify(projektion));
    const render = await aarsloenDocumentDefinition.loadRenderer();
    const tekster = await laes(async (session) => render(session, projektion.input, { visBrevhoved: false }));
    return { input: projektion.input, tekster };
  };
  const sumOere = (beloeb: readonly number[]): number => beloeb.reduce((sum, kroner) => sum + Math.round(kroner * 100), 0);

  it('staten hen over 1. april 2024: to perioder, ATP for sig, og summen er årslønnen', async () => {
    const { input, tekster } = await aarsloen({
      tillaegAngivesSom: 'procent', arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat', pensionPct: 18.07,
      tableData: maaneder('2024-01', 12, 40_000, 1_234.56).map((raekke) => ({ ...raekke, col5: { kind: 'number', value: 99 } })),
    });
    forvent(tekster, [
      '01-01-2024 31-03-2024 Pensionsgivende løn 120.000,00 Ikke-pensionsgivende løn 3.703,68 Pension 18,07 % Pensionsgivende løn 21.684,00 '
        + 'Særlig feriegodtgørelse (ferietillæg) 1,50 % Al løn 1.855,56 Store Bededagstillæg 0,45 % Al løn og hele pensionen',
      '01-04-2024 31-12-2024 Pensionsgivende løn 360.000,00',
      'ATP og anden løn uden tillæg 1.188,00 I alt 592.744,98',
      'Cirkulære om aftale om ferie, CIR1H nr. 9298 af 17. maj 2024: § 10',
    ], ['Arbejdsgivers pensionsbidrag']);
    const pakke = input.loenpakke!;
    expect(pakke.ialt).toBe(input.beregnetAarsloen);
    expect(sumOere([...pakke.perioder.flatMap(({ linjer }) => linjer.map(({ beloeb }) => beloeb)), pakke.oevrigt]))
      .toBe(Math.round(input.beregnetAarsloen * 100));
  });

  it('SOSU med aften-/nattillæg: pensionen af tillæggene har sin egen linje', async () => {
    const { input, tekster } = await aarsloen({
      tillaegAngivesSom: 'overenskomst', overenskomstId: 'sosu-overenskomsten', reguleringsdato: iso('2026-12-01'),
      tableData: maaneder('2025-12', 12, 30_000, 3_000),
    });
    // 360.000 og 36.000 i løn.
    forvent(tekster, [
      'Pension 15,29 % Pensionsgivende løn 55.044,00 Pension af arbejdstidstillæg 8,15 % Ikke-pensionsgivende løn 2.934,00 '
        + 'Særlig feriegodtgørelse (ferietillæg) 2,48 % Al løn 9.820,80',
      '463.798,80',
    ]);
    expect(input.beregnetAarsloen).toBeCloseTo(463_798.8, 6);

    // Kun den ene måned har tillæg: 8,15 % af 1.000. Uden tillæg er der ingen linje.
    const enMaaned = await aarsloen({
      tillaegAngivesSom: 'overenskomst', overenskomstId: 'sosu-overenskomsten', reguleringsdato: iso('2026-12-01'),
      tableData: [...maaneder('2025-12', 6, 30_000), ...maaneder('2026-06', 1, 30_000, 1_000)],
    });
    forvent(enMaaned.tekster, ['Pension af arbejdstidstillæg 8,15 % Ikke-pensionsgivende løn 81,50 Særlig feriegodtgørelse']);
    const uden = await aarsloen({
      tillaegAngivesSom: 'overenskomst', overenskomstId: 'sosu-overenskomsten', reguleringsdato: iso('2026-12-01'),
      tableData: maaneder('2025-12', 12, 30_000),
    });
    forvent(uden.tekster, ['Pension 15,29 % Pensionsgivende løn 55.044,00 Særlig'], ['arbejdstidstillæg', '§ 11, stk. 8b']);
  });

  it('rækkernes afrunding ændrer ikke, at linjerne summerer til årslønnen', async () => {
    // Lønnen er valgt, så rækkerne hver for sig afrundes en brøkdel af en øre.
    const { input } = await aarsloen({
      tillaegAngivesSom: 'overenskomst', overenskomstId: 'laerer-overenskomsten', reguleringsdato: iso('2026-12-01'),
      tableData: maaneder('2026-01', 12, 40_000.55),
    });
    const pakke = input.loenpakke!;
    const linjer = pakke.perioder.flatMap((periode) => periode.linjer);
    expect(sumOere(linjer.map(({ beloeb }) => beloeb))).toBe(Math.round(input.beregnetAarsloen * 100));
    // Rundet hver for sig ville linjerne ikke gøre det. Ellers viser sagen ikke, at afvigelsen er fordelt.
    const loen = 12 * 40_000.55;
    const hverForSig = [loen, loen * 0.173, loen * 0.0164, loen * 0.0268];
    expect(sumOere(hverForSig)).not.toBe(Math.round(input.beregnetAarsloen * 100));
  });

  it('en privat årsløn har de private satser og ingen lønpakke', async () => {
    const { input, tekster } = await aarsloen({
      tillaegAngivesSom: 'procent', arbejdsgiver: 'Privat', feriePct: 1, pensionPct: 10, tableData: maaneder('2026-01', 12, 30_000),
    });
    expect(input.loenpakke).toBeUndefined();
    forvent(tekster, ['Satser', 'Ferietillæg', 'Arbejdsgivers pensionsbidrag'], ['Lønpakken', 'Beregnes af', 'Kilder til satserne']);
  });
});
