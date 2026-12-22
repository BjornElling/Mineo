/** Offentligt ansatte gennem hele sagen: satser, der mangler, Årsløn, ens arbejdsgivere og enighed mellem fladerne. */
import { buildAarsloenReaderProjection } from '../../../domain/aarsloen/aarsloenProjection';
import { createAarsloenInitialValues } from '../../../domain/aarsloen/aarsloenInitialValues';
import { getProductionInputCatalog } from '../../../inputCore/catalog/productionCatalog';
import { createEvaluationSourceToken, createInputRevision, createSettingsRevision } from '../../../inputCore/evaluationSource';
import { createInputEvaluation } from '../../../inputCore/inputReader';
import { createEmptyPersistedInputSections } from '../../../inputCore/settledInput';
import type { AarsloenValues } from '../../../schemas/formSchemas/sections/aarsloenSchemas';
import { toISODateString } from '../../../types/branded';
import { lavOffentligEo, maanedsraekke, naesteMaaned, regnOffentligEo, sidsteDag, type OffentligSag, type Tilstand } from './helpers/offentligEoSag';

type Ansaettelse = OffentligSag['af'];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2028-06-15T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const LAERER: Ansaettelse = { overenskomstId: 'laerer-overenskomsten' };
const HK: Ansaettelse = { overenskomstId: 'hk-kl-administration-it' };
const DELVIST: Tilstand = 'delvist-uarbejdsdygtig';
const SYG: Tilstand = 'uarbejdsdygtig';

const regn = (af: Ansaettelse, maaned: string, tilstand: Tilstand = SYG) => {
  const naeste = naesteMaaned(maaned);
  return regnOffentligEo(lavOffentligEo({
    af: { ...af, indtaegtsoplysningerTableData: [maanedsraekke(maaned, 40_000)] },
    beregningsperiode: [maaned, maaned],
    taf: [{ fra: `${naeste}-01`, til: sidsteDag(naeste), tilstand }],
  }));
};

describe('en sats, der mangler', () => {
  it.each<[string, Ansaettelse, string, Tilstand, RegExp]>([
    ['pension ikke angivet i en KL-sag', { overenskomstId: 'kl-overenskomst', feriePct: 2 }, '2026-12', SYG, /skriv 0 %, hvis der ikke er pension\. Det gælder 01-12-2026 til 31-12-2026/],
    ['pension ikke angivet i en RLTN-sag', { overenskomstId: 'rltn-overenskomst', feriePct: 2 }, '2026-12', DELVIST, /skriv 0 %, hvis der ikke er pension\. Det gælder 01-12-2026 til 31-12-2026/],
    ['feriegodtgørelse under sygdom fra 2028', LAERER, '2028-01', SYG, /ikke afklaret, hvordan feriegodtgørelsen beregnes.*01-01-2028 til 31-01-2028/],
    ['ferietillæg før den tidligste sats, lærer', LAERER, '2014-05', SYG, /«Lærere» kendes ikke så langt tilbage\. Vælg «Anden sats», og angiv satsen\. Det gælder 01-05-2014 til 31-05-2014/],
    ['ferietillæg før den tidligste sats, HK', HK, '2014-05', DELVIST, /kendes ikke så langt tilbage\. Vælg «Anden sats», og angiv satsen\. Det gælder 01-05-2014 til 31-05-2014/],
  ])('spærrer med besked og periode: %s', (_navn, af, maaned, tilstand, besked) => {
    const resultat = regn(af, maaned, tilstand);
    expect(resultat.snapshot.status).toBe('error');
    expect(resultat.snapshot.failClosedReason).toBeUndefined();
    expect(resultat.fejl).toEqual([expect.stringMatching(besked)]);
    expect(resultat.foerLoenKr).toBeNaN();
  });

  it('spærrer ikke, når satsen findes: egen sats før den tidligste, 0 % pension og kun ferietillæg i 2028', () => {
    expect(regn({ ...LAERER, ferietillaegSatsvalg: 'andenSats', feriePct: 1.5 }, '2014-05').fejl).toEqual([]);
    // 40.000 + 15 % + (2 − 1) %.
    for (const overenskomstId of ['kl-overenskomst', 'rltn-overenskomst']) {
      const resultat = regn({ overenskomstId, feriePct: 2, pensionPct: 0 }, '2026-12');
      expect(resultat.fejl).toEqual([]);
      expect(resultat.foerLoenKr).toBe(46_400);
    }
    expect(regn(LAERER, '2028-01', DELVIST).fejl).toEqual([]);
  });
});

describe('ens regler giver ens beløb', () => {
  const satser: Ansaettelse = { feriePct: 2.49, pensionPct: 12, fritvalgPct: 1 };
  it.each([
    ['RLTN-overenskomsten og «Region»', 'rltn-overenskomst', 'Region'],
    ['KL-overenskomsten og «Kommune»', 'kl-overenskomst', 'Kommune'],
  ] as const)('%s', (_navn, overenskomstId, offentligtOmraade) => {
    for (const tilstand of [SYG, DELVIST]) {
      const medOverenskomst = regn({ overenskomstId, ...satser }, '2024-04', tilstand);
      const uden = regn({ harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade, retTilSjetteFerieuge: 'Ja', ...satser }, '2024-04', tilstand);
      expect(medOverenskomst.fejl).toEqual([]);
      expect(uden.foerLoenKr).toBe(medOverenskomst.foerLoenKr);
      expect(uden.netto?.tabtArbejdsfortjenesteOre).toBe(medOverenskomst.netto?.tabtArbejdsfortjenesteOre);
    }
  });

  it('en offentlig arbejdsgiver med en privat overenskomst følger den private formel', () => {
    const privat = regn({ overenskomstId: 'industriens-overenskomst', arbejdsgiver: 'Privat', feriePct: 1 }, '2024-05');
    const offentlig = regn({ overenskomstId: 'industriens-overenskomst', arbejdsgiver: 'Offentlig', feriePct: 1 }, '2024-05');
    expect(privat.fejl).toEqual([]);
    // Privat ganges pensionen på til sidst: (40.000 + 12,5 % feriegodtgørelse + 9 % fritvalg + 0,45 %) × 1,11 er over 54.000.
    expect(privat.foerLoenKr).toBeGreaterThan(54_000);
    expect(offentlig.foerLoenKr).toBe(privat.foerLoenKr);
    expect(offentlig.netto).toEqual(privat.netto);
  });

  it('en sygemeldt akademiker i staten får 15 % af det brede grundlag og 1,02 % af lønnen', () => {
    const resultat = regn({ harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat', retTilSjetteFerieuge: 'Ja', feriePct: 2.02, pensionPct: 18.07 }, '2026-12');
    // Pension 7.228. Grundlag 40.000 + 2.409,33. Ferie 6.361,40 + 408.
    expect(resultat.foerLoenKr).toBe(53_997.40);
  });
});

describe('angivet løn, hvor satserne kun måler stigningen', () => {
  const angivet = (overenskomstId: string, fra: string, taf: OffentligSag['taf']) => {
    const { eoAngivetLoenLoenudvikling } = lavOffentligEo({ af: {}, beregningsperiode: ['2024-01', '2024-01'], taf });
    return regnOffentligEo(lavOffentligEo({
      af: { harOverenskomst: false, arbejdsgiver: 'Privat', pensionPct: 0, feriePct: 1 },
      beregningsperiode: ['2024-01', '2024-01'],
      taf,
      eo: {
        beregnesUdFra: 'Angivet månedsløn', maanedsloenenUdgoer: { kind: 'number', value: 40_000 }, angivetMaanedsloenBaseretPaa: 'lønsedler',
        angivetMaanedsloenOpreguleresFraDato: toISODateString(fra),
        eoAngivetLoenLoenudvikling: {
          ...eoAngivetLoenLoenudvikling,
          loenudviklingBeregningsgrundlag: 'Overenskomst', overenskomstId,
          offentligLoenType: 'Månedsløn', offentligLoenTrin: 30, offentligLoenGruppe: 1,
        },
      },
    }));
  };

  it('viser ingen lønnedgang, når Store Bededagstillægget ophører den 1. maj 2024', () => {
    const resultat = angivet('kl-overenskomst', '2024-04-15', [{ fra: '2024-04-20', til: '2024-05-31', tilstand: SYG }]);
    expect(resultat.fejl).toEqual([]);
    // Pr. 100 kr.: 15 + 0,95 + 0,45 før datoen og 15 + 1,48 efter. 116,48 / 116,40 = 1,0007.
    expect(resultat.netto?.loenudvikling?.beregnedeSegmenter.map(({ fra, deltaPct }) => [fra, deltaPct]))
      .toEqual([['2024-04-20', 0], ['2024-05-01', 0.07]]);
  });

  it('spærrer ikke en ældre sag, fordi overenskomstens satser begynder senere', () => {
    const resultat = angivet('hk-kl-administration-it', '2014-06-01', [{ fra: '2014-06-02', til: '2016-12-31', tilstand: SYG }]);
    expect(resultat.fejl).toEqual([]);
    expect(resultat.netto?.loenudvikling?.beregnedeSegmenter.at(-1)?.deltaPct).toBeGreaterThan(0);
  });
});

describe('Årsløn', () => {
  const catalog = getProductionInputCatalog();
  const aarsloen = (patch: Partial<AarsloenValues>) => buildAarsloenReaderProjection(createInputEvaluation({
    input: catalog.validateSettledInput({
      sections: {
        ...createEmptyPersistedInputSections(),
        aarsloen: {
          ...createAarsloenInitialValues(),
          tillaegAngivesSom: 'overenskomst',
          reguleringsdato: toISODateString('2026-12-31'),
          fuldLoenUnderFerie: true,
          loenPaaHelligdage: 'Almindelig løn',
          tableData: Array.from({ length: 12 }, (_, index) => maanedsraekke(`2026-${String(index + 1).padStart(2, '0')}`, 40_000)),
          ...patch,
        },
      },
      rejectedInputs: {},
    } as unknown as Parameters<typeof catalog.validateSettledInput>[0]),
    catalog,
    sourceToken: createEvaluationSourceToken(createInputRevision(1), createSettingsRevision(1)),
  }).reader);

  it('regner tolv måneder i samme lønpakke som opgørelsen for den samme lærer', () => {
    const resultat = aarsloen({ overenskomstId: 'laerer-overenskomsten' });
    expect(resultat.fieldIssues).toEqual([]);
    // Facit 3 i tolv måneder.
    expect(resultat.calculation?.beregnetAarsloen).toBeCloseTo(12 * 48_648, 2);
    expect(regn(LAERER, '2026-12', DELVIST).foerLoenKr).toBe(48_648);
  });

  it('spærrer med besked, når en KL-sag ikke har pensionen, og 0 % ophæver spærringen', () => {
    const udenPension = aarsloen({ overenskomstId: 'kl-overenskomst', feriePct: 2, pensionPct: 0 });
    expect(udenPension.fieldIssues).toEqual([]);
    expect(udenPension.calculation?.beregnetAarsloen).toBeCloseTo(12 * 40_800, 2);
    const resultat = aarsloen({ overenskomstId: 'kl-overenskomst', feriePct: 2 });
    expect(resultat.calculation).toBeNull();
    expect(resultat.tabelSatserUkendte).toBe(true);
    expect(resultat.fieldIssues.map(({ message }) => message)).toEqual([
      expect.stringMatching(/skriv 0 %, hvis der ikke er pension\. Det gælder 31-12-2026/),
    ]);
  });
});

describe('enighed mellem fladerne', () => {
  it('viser motorens segmenter uændret i dokumentmodellen, og bevisets lønpakker følger dagens satser', () => {
    const resultat = regnOffentligEo(lavOffentligEo({
      af: {
        ...LAERER,
        loenudviklingBeregningsgrundlag: 'Overenskomst',
        offentligLoenType: 'Månedsløn', offentligLoenTrin: 30, offentligLoenGruppe: 1,
        indtaegtsoplysningerTableData: [maanedsraekke('2023-12', 40_000)],
      },
      beregningsperiode: ['2023-12', '2023-12'],
      taf: [{ fra: '2024-01-01', til: '2024-04-30', tilstand: SYG }, { fra: '2024-05-01', til: '2027-03-31', tilstand: DELVIST }],
    }));
    expect(resultat.fejl).toEqual([]);
    const motor = resultat.netto?.loenudvikling?.beregnedeSegmenter ?? [];
    expect(motor.length).toBeGreaterThan(8);
    expect(resultat.snapshot.data?.pdfModel.tabtArbejdsfortjeneste.loenudvikling?.beregnedeSegmenter).toEqual(motor);
    expect(resultat.snapshot.data?.canonicalOutput.regulering.loenudviklingSegmenter).toEqual(motor);
    expect(resultat.snapshot.data?.canonicalOutput.totals.tabtArbejdsfortjenesteOre).toBe(resultat.netto?.tabtArbejdsfortjenesteOre);

    // Pakkens forhold til grundlønnen pr. 100 kr., regnet i hånden af aftalernes satser.
    const forhold = (dato: string): number | undefined => {
      const segment = motor.find(({ fra, til }) => fra <= dato && til >= dato);
      const { wageBaseValue, periodValue } = segment?.regulering ?? {};
      return wageBaseValue === undefined || periodValue === undefined ? undefined : periodValue / wageBaseValue * 100;
    };
    // Sygemeldt: B = 100 + 1,38 + 17,30/3 = 107,1467; ferie 16,072 + 1,15; Store Bededag 0,45 % af 118,68.
    expect(forhold('2024-02-01')).toBeCloseTo(100 + 17.3 + 1.38 + 16.072 + 1.15 + 0.53406, 3);
    // Delvist uarbejdsdygtig efter 1. maj 2024: ferietillæg 2,68 % og ingen Store Bededag.
    expect(forhold('2024-05-15')).toBeCloseTo(100 + 17.3 + 1.38 + 2.68, 6);
    expect(forhold('2025-05-15')).toBeCloseTo(100 + 17.3 + 1.64 + 2.68, 6);
    // 2027: B = 100 + 1,64 + 5,7667 = 107,4067; årligt bidrag 2,35 % af B.
    expect(forhold('2027-02-01')).toBeCloseTo(100 + 17.3 + 1.64 + 2.68 + 2.52406, 3);
  });
});
