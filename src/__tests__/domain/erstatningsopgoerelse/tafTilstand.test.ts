import { computeTafNettoBeregning } from '../../../domain/erstatningsopgoerelse/engines/tafNettoBeregning';
import {
  buildTafArbejdsdageSetFromRows,
  buildTafFeriedageSet,
  buildTafFerieFravaerSummary,
} from '../../../domain/erstatningsopgoerelse/engines/tafDaySets';
import { kraevTafTilstand, mergeTafRanges, type TafRange } from '../../../domain/erstatningsopgoerelse/engines/tafRanges';
import { mergeIsoDateRanges } from '../../../domain/erstatningsopgoerelse/engines/isoRangeAlgebra';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { buildTafRanges } from '../../../domain/erstatningsopgoerelse/helpers/indtaegtPerioder';
import { computeEoSnapshot } from '../../../domain/erstatningsopgoerelse/snapshot/eoSnapshot';
import { STAMDATA_INITIAL_VALUES } from '../../../domain/stamdata/stamdataInitialValues';
import type { ErstatningsopgoerelseValues, TafPeriodeRow, TafTilstand } from '../../../schemas/formSchemas';
import { toISODateString } from '../../../types/branded';
import { withSfggIngenForEmployments } from '../../utils/sfggTestSupport';

const iso = toISODateString;
const FULD = 'uarbejdsdygtig';
const DELVIS = 'delvist-uarbejdsdygtig';

const range = (fra: string, til: string, tilstand: TafTilstand | undefined): TafRange => ({ fra: iso(fra), til: iso(til), tilstand });
const raekke = (id: string, fra: string, til: string, tilstand: TafTilstand | undefined, loseFeriedage?: number): TafPeriodeRow =>
  ({ id, fra: iso(fra), til: iso(til), tilstand, loseFeriedage });

describe('mergeTafRanges', () => {
  it('lægger overlappende og tilstødende perioder med samme tilstand sammen – uanset rækkefølgen', () => {
    expect(mergeTafRanges([
      range('2024-02-01', '2024-02-29', FULD),
      range('2024-01-01', '2024-01-31', FULD),
      range('2024-02-15', '2024-03-10', FULD),
    ])).toEqual([range('2024-01-01', '2024-03-10', FULD)]);
  });

  it('lægger aldrig perioder sammen på tværs af et skift i tilstand', () => {
    const perioder = [
      range('2024-01-01', '2024-01-31', FULD),
      range('2024-02-01', '2024-02-29', DELVIS),
      range('2024-03-01', '2024-03-31', FULD),
    ];
    expect(mergeTafRanges(perioder)).toEqual(perioder);
    // Uden tilstanden er det én periode; det er den eneste forskel på de to sammenlægninger.
    expect(mergeIsoDateRanges(perioder)).toHaveLength(1);
  });

  it('bevarer et hul mellem to perioder med samme tilstand', () => {
    const perioder = [range('2024-01-01', '2024-01-30', FULD), range('2024-02-01', '2024-02-29', FULD)];
    expect(mergeTafRanges(perioder)).toEqual(perioder);
  });

  it('lader ingen dag ligge i to perioder, når forskellige tilstande overlapper', () => {
    expect(mergeTafRanges([range('2024-01-01', '2024-01-20', FULD), range('2024-01-10', '2024-01-31', DELVIS)]))
      .toEqual([range('2024-01-01', '2024-01-20', FULD), range('2024-01-21', '2024-01-31', DELVIS)]);
    expect(mergeTafRanges([range('2024-01-01', '2024-01-31', FULD), range('2024-01-10', '2024-01-12', DELVIS)]))
      .toEqual([range('2024-01-01', '2024-01-31', FULD)]);
  });
});

describe('kraevTafTilstand', () => {
  it('slipper perioder med tilstand igennem og standser ved en manglende', () => {
    expect(kraevTafTilstand([range('2024-01-01', '2024-01-31', DELVIS)])).toEqual([range('2024-01-01', '2024-01-31', DELVIS)]);
    expect(() => kraevTafTilstand([range('2024-01-01', '2024-01-31', undefined)])).toThrow('har ingen tilstand');
  });
});

describe('buildTafRanges bærer tilstanden gennem afgrænsningen', () => {
  const values = (patch: Partial<ErstatningsopgoerelseValues>): ErstatningsopgoerelseValues => ({
    ...createErstatningsopgoerelseInitialValues(),
    kravPaaTabtArbejdsfortjeneste: 'Ja',
    vedroererPeriodeFra: iso('2024-01-15'),
    vedroererPeriodeTil: iso('2024-12-31'),
    tafPerioder: [
      raekke('a', '2024-01-01', '2024-03-31', FULD),
      raekke('b', '2024-04-01', '2024-12-31', DELVIS),
    ],
    ...patch,
  });

  it('ved EO-perioden og ved en afskæring', () => {
    expect(buildTafRanges(values({}))).toEqual([
      range('2024-01-15', '2024-03-31', FULD),
      range('2024-04-01', '2024-12-31', DELVIS),
    ]);
    expect(buildTafRanges(values({ differencekravDato: iso('2024-06-01') }))).toEqual([
      range('2024-01-15', '2024-03-31', FULD),
      range('2024-04-01', '2024-05-31', DELVIS),
    ]);
    // Ligger skiftet efter afskæringen, er kun den første tilstand tilbage.
    expect(buildTafRanges(values({ differencekravDato: iso('2024-03-01') }))).toEqual([
      range('2024-01-15', '2024-02-29', FULD),
    ]);
  });
});

describe('løse feriedage bliver i den række, de er skrevet i', () => {
  // Uge 6 (mandag 5. – søndag 11. februar 2024) og uge 7 (12. – 18. februar) har ingen helligdage.
  const samlet = [{ fra: iso('2024-02-05'), til: iso('2024-02-18') }];
  const dage = (rows: readonly TafPeriodeRow[]) => [...buildTafFeriedageSet(rows, [], samlet)].sort();

  it('løse dage kun i den anden række placeres efter skiftet i tilstand', () => {
    const rows = [
      raekke('fuld', '2024-02-05', '2024-02-11', FULD),
      raekke('delvis', '2024-02-12', '2024-02-18', DELVIS, 2),
    ];
    expect(dage(rows)).toEqual(['2024-02-12', '2024-02-13']);
    expect(buildTafFerieFravaerSummary(rows, [], samlet).loseFeriedage).toBe(2);
    const arbejdsdage = buildTafArbejdsdageSetFromRows(rows, [], { authoritativeRanges: samlet });
    expect(arbejdsdage.has(iso('2024-02-05'))).toBe(true);
    expect(arbejdsdage.has(iso('2024-02-12'))).toBe(false);
    expect(arbejdsdage.size).toBe(8);
  });

  it('har begge rækker samme tilstand, bliver dagene også i den anden række', () => {
    const rows = [
      raekke('fuld-1', '2024-02-05', '2024-02-11', FULD),
      raekke('fuld-2', '2024-02-12', '2024-02-18', FULD, 2),
    ];
    expect(dage(rows)).toEqual(['2024-02-12', '2024-02-13']);
    // Én række for hele perioden siger ikke andet, end at dagene ligger i den.
    expect(dage([raekke('en', '2024-02-05', '2024-02-18', FULD, 2)])).toEqual(['2024-02-05', '2024-02-06']);
  });

  it('dateret ferie og helligdage fylder i rækken, og dagene rykker frem i den', () => {
    // Skærtorsdag og langfredag er 28. og 29. marts 2024, og anden påskedag er 1. april.
    const rows = [
      raekke('marts', '2024-03-25', '2024-03-31', FULD, 1),
      raekke('april', '2024-04-01', '2024-04-05', FULD, 2),
    ];
    const ferie = [{ id: 'f', fra: iso('2024-03-25'), til: iso('2024-03-26') }, { id: 'g', fra: iso('2024-04-02'), til: iso('2024-04-02') }];
    const perioden = [{ fra: iso('2024-03-25'), til: iso('2024-04-05') }];
    expect([...buildTafFeriedageSet(rows, ferie, perioden)].sort())
      .toEqual(['2024-03-25', '2024-03-26', '2024-03-27', '2024-04-02', '2024-04-03', '2024-04-04']);
  });

  it('overlapper to rækker, tager ingen af dem den andens plads', () => {
    const rows = [
      raekke('lang', '2024-02-05', '2024-02-16', FULD, 3),
      raekke('kort', '2024-02-05', '2024-02-07', FULD, 2),
    ];
    // Fik den lange række dagene først, var der kun én plads tilbage til den korte.
    expect(dage(rows)).toEqual(['2024-02-05', '2024-02-06', '2024-02-07', '2024-02-08', '2024-02-09']);
    expect(dage([...rows].reverse())).toEqual(dage(rows));
  });

  it('en række uden plads til sine dage flytter dem ikke til naboen', () => {
    const rows = [
      raekke('kort', '2024-02-05', '2024-02-07', FULD, 5),
      raekke('nabo', '2024-02-08', '2024-02-18', FULD),
    ];
    expect(dage(rows)).toEqual(['2024-02-05', '2024-02-06', '2024-02-07']);
  });

  it('en tilstand, der vender tilbage, får ikke dagene fra den første periode', () => {
    const rows = [
      raekke('fuld-1', '2024-02-05', '2024-02-07', FULD),
      raekke('delvis', '2024-02-08', '2024-02-13', DELVIS, 1),
      raekke('fuld-2', '2024-02-14', '2024-02-18', FULD, 1),
    ];
    expect(dage(rows)).toEqual(['2024-02-08', '2024-02-14']);
  });
});

describe('tilstanden ændrer ingen beløb', () => {
  const stamdata = { ...STAMDATA_INITIAL_VALUES, skadestype: 'Arbejdsulykke' as const, skadedato: iso('2024-01-01') };
  const sag = (
    tafPerioder: TafPeriodeRow[],
    beregnesUdFra: 'Angivet månedsløn' | 'Angivet dagsløn',
  ): ErstatningsopgoerelseValues => withSfggIngenForEmployments({
    ...createErstatningsopgoerelseInitialValues(),
    kravPaaTabtArbejdsfortjeneste: 'Ja',
    beregnesUdFra,
    maanedsloenenUdgoer: { kind: 'number', value: 31_111.11 },
    dagsloenenUdgoer: { kind: 'number', value: 1_333.33 },
    angivetMaanedsloenOpreguleresFraDato: iso('2024-01-01'),
    angivetDagsloenOpreguleresFraDato: iso('2024-01-01'),
    vedroererPeriodeFra: iso('2024-01-01'),
    vedroererPeriodeTil: iso('2025-06-30'),
    tafPerioder,
    eoAngivetLoenLoenudvikling: {
      ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling,
      loenudviklingBeregningsgrundlag: 'Ingen',
    },
    loenindkomstAnsaettelsesforhold: [{
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      id: 'af-1',
      loenudviklingBeregningsgrundlag: 'Ingen',
      indtaegtsoplysningerTableData: [],
    }],
  });
  const beregn = (values: ErstatningsopgoerelseValues) => {
    const snapshot = computeEoSnapshot({ revision: 'tilstand', stamdataValues: stamdata, eoValues: values });
    if (!snapshot.data) throw new Error(`Opgørelsen blev ikke beregnet: ${JSON.stringify(snapshot.invariants)}`);
    return snapshot.data;
  };

  it.each(['Angivet månedsløn', 'Angivet dagsløn'] as const)('%s: to rækker med samme tilstand giver ordret samme opgørelse som én', (grundlag) => {
    const en = beregn(sag([raekke('taf', '2024-01-01', '2025-06-30', FULD)], grundlag));
    const to = beregn(sag([
      raekke('taf-1', '2024-01-01', '2024-09-17', FULD),
      raekke('taf-2', '2024-09-18', '2025-06-30', FULD),
    ], grundlag));
    expect(to.canonicalOutput).toEqual(en.canonicalOutput);
    expect(to.pdfModel).toEqual(en.pdfModel);
    expect(en.canonicalOutput.totals.tabtArbejdsfortjenesteOre).toBeGreaterThan(0);
  });

  it.each(['Angivet månedsløn', 'Angivet dagsløn'] as const)('%s: et skift i tilstand flytter ingen øre, men står som to perioder', (grundlag) => {
    const en = beregn(sag([raekke('taf', '2024-01-01', '2025-06-30', FULD)], grundlag));
    const skift = beregn(sag([
      raekke('taf-1', '2024-01-01', '2024-09-17', FULD),
      raekke('taf-2', '2024-09-18', '2025-06-30', DELVIS),
    ], grundlag));
    expect(skift.canonicalOutput.totals).toEqual(en.canonicalOutput.totals);
    expect(skift.canonicalOutput.periodiseringer.tafPerioder).toEqual([
      range('2024-01-01', '2024-09-17', FULD),
      range('2024-09-18', '2025-06-30', DELVIS),
    ]);
  });

  it('motoren giver samme beløb for den delte og den samlede periodeliste', () => {
    const delt = sag([
      raekke('taf-1', '2024-01-01', '2024-09-17', FULD),
      raekke('taf-2', '2024-09-18', '2025-06-30', DELVIS),
    ], 'Angivet månedsløn');
    const tafRanges = buildTafRanges(delt, { skadedatoISO: stamdata.skadedato });
    expect(tafRanges).toHaveLength(2);
    const netto = (ranges: readonly { fra: TafRange['fra']; til: TafRange['til'] }[]) =>
      computeTafNettoBeregning(delt, stamdata, { tafRanges: ranges }).tabtArbejdsfortjenesteOre;
    // 18 hele måneder a 31.111,11 kr.
    expect(netto(tafRanges)).toBe(55_999_998);
    expect(netto(mergeIsoDateRanges(tafRanges))).toBe(55_999_998);
  });

  it('en manglende tilstand spærrer opgørelsen', () => {
    const snapshot = computeEoSnapshot({
      revision: 'mangler',
      stamdataValues: stamdata,
      eoValues: sag([raekke('taf', '2024-01-01', '2024-06-30', undefined)], 'Angivet månedsløn'),
    });
    expect(snapshot.status).toBe('error');
    expect(snapshot.data).toBeNull();
    expect(snapshot.invariants).toContainEqual(expect.objectContaining({
      id: 'validation:tafPerioder[0].tilstand',
      message: 'Tilstand er ikke angivet',
      source: 'validation',
      blocksAuthoritativeComputation: true,
    }));
  });
});
