import { moneyOre } from '../../../domain/money/money';
import type { ErstatningsopgoerelseValues } from '../../../schemas/formSchemas';
import { createErstatningsopgoerelseInitialValues } from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { computeSygeferiegodtgoerelse } from '../../../domain/erstatningsopgoerelse/engines/sfggEngine';
import {
  buildSfggReferenceperiodeCountLabel,
  formatSfggAfkortningPdfLine,
} from '../../../domain/erstatningsopgoerelse/helpers/sygeferiegodtgoerelseTexts';
import { STAMDATA_INITIAL_VALUES } from '../../../domain/stamdata/stamdataInitialValues';
import { toISODateString } from '../../../types/branded';
import { resolveStamdataDatoReference } from '../../../domain/policies/stamdataCalculations';
import {
  asSfggAmount as asAmount,
  createSfggEmployment as createEmployment,
  createSfggIngenRow,
  sfggIso as iso,
  sfggReguleringOpslagFraSegmenter,
} from '../../utils/sfggTestSupport';

describe('computeSygeferiegodtgoerelse', () => {
  it('returnerer det tomme resultat uden TAF-perioder', () => {
    const values = createErstatningsopgoerelseInitialValues();

    expect(computeSygeferiegodtgoerelse({
      values,
      stamdata: STAMDATA_INITIAL_VALUES,
      tafRanges: [],
      tafRangesSidenSkaden: [],
    })).toEqual({
      totalOre: moneyOre(0),
      perAnsaettelsesforhold: [],
      perYear: [],
      firstExcludedDate: null,
    });
  });

  it('udelader aktive ansættelsesforhold med SFGG-kilden Ingen', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.sfggAnsaettelsesforhold = [createSfggIngenRow('af-1')];

    expect(computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
    })).toEqual({
      totalOre: moneyOre(0),
      perAnsaettelsesforhold: [],
      perYear: [],
      firstExcludedDate: null,
    });
  });

  it('returnerer ingen segmenter når Ferielovens referenceperiode mangler', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.sfggAnsaettelsesforhold = [{
      ...createSfggIngenRow('af-1'),
      sfggBeregningskilde: 'Ferieloven',
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
    });
    const employmentResult = result.perAnsaettelsesforhold[0];

    expect(employmentResult).toMatchObject({
      segments: [],
      perYear: [],
      totalOre: moneyOre(0),
      sfggReferencesats: {
        status: 'not_calculable',
        kind: 'missing_referenceperiode',
      },
      sfggReferencesatsFormula: null,
    });
  });

  it('udelader et weekendsegment ved reguleringsskift i arbejdsdagssporet', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ...createSfggIngenRow('af-1'),
      sfggBeregningskilde: 'Ferieloven',
      sfggReferenceperiodeFra: iso('2024-01-01'),
      sfggReferenceperiodeTil: iso('2024-01-31'),
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-02-01'), til: iso('2024-02-06') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-02-01'), til: iso('2024-02-06') }],
      reguleringOpslagPerAnsaettelse: new Map([
        ['af-1', sfggReguleringOpslagFraSegmenter([
          {
            kind: 'arbejdsdage' as const,
            fra: iso('2024-02-01'),
            til: iso('2024-02-02'),
            arbejdsdage: 2,
            dagsloenOre: moneyOre(0),
            deltaPct: 0,
            amountOre: moneyOre(0),
          },
          {
            kind: 'arbejdsdage' as const,
            fra: iso('2024-02-03'),
            til: iso('2024-02-04'),
            arbejdsdage: 0,
            dagsloenOre: moneyOre(0),
            deltaPct: 2,
            amountOre: moneyOre(0),
          },
          {
            kind: 'arbejdsdage' as const,
            fra: iso('2024-02-05'),
            til: iso('2024-02-06'),
            arbejdsdage: 2,
            dagsloenOre: moneyOre(0),
            deltaPct: 4,
            amountOre: moneyOre(0),
          },
        ], { dato: iso('2024-01-31'), deltaPct: 0 })],
      ]),
    });

    expect(result.perAnsaettelsesforhold[0]?.segments.map(({ fra, til }) => ({ fra, til }))).toEqual([
      { fra: iso('2024-02-01'), til: iso('2024-02-02') },
      { fra: iso('2024-02-05'), til: iso('2024-02-06') },
    ]);
  });

  it('formaterer arbejdsdage-label med kun ikke-nul fradrag', () => {
    expect(buildSfggReferenceperiodeCountLabel({
      loenPlusLoen2PlusIkkePensLoenKroner: 0,
      feriePctDecimal: 0,
      feriepengeKroner: 0,
      divisorDage: 16,
      divisorLabel: 'arbejdsdage',
      kalenderdage: 0,
      hverdage: 21,
      shDage: 2,
      feriedage: 1,
      oevrigeFravaersdage: 2,
    })).toBe('Antal arbejdsdage (21 hverdage - 2 SH-dage - 3 ferie- og fraværsdage) =');

    expect(buildSfggReferenceperiodeCountLabel({
      loenPlusLoen2PlusIkkePensLoenKroner: 0,
      feriePctDecimal: 0,
      feriepengeKroner: 0,
      divisorDage: 18,
      divisorLabel: 'arbejdsdage',
      kalenderdage: 0,
      hverdage: 21,
      shDage: 0,
      feriedage: 1,
      oevrigeFravaersdage: 2,
    })).toBe('Antal arbejdsdage (21 hverdage - 3 ferie- og fraværsdage) =');
  });

  it('formaterer kalenderdage-label uden SH-dage', () => {
    expect(buildSfggReferenceperiodeCountLabel({
      loenPlusLoen2PlusIkkePensLoenKroner: 0,
      feriePctDecimal: 0,
      feriepengeKroner: 0,
      divisorDage: 30,
      divisorLabel: 'kalenderdage',
      kalenderdage: 31,
      hverdage: 23,
      shDage: 1,
      feriedage: 0,
      oevrigeFravaersdage: 1,
    })).toBe('Antal kalenderdage i perioden (31 kalenderdage - 1 fraværsdage u. løn) =');
  });

  it('formaterer kalenderdage-label med feriedage og uden SH-dage', () => {
    expect(buildSfggReferenceperiodeCountLabel({
      loenPlusLoen2PlusIkkePensLoenKroner: 0,
      feriePctDecimal: 0,
      feriepengeKroner: 0,
      divisorDage: 28,
      divisorLabel: 'kalenderdage',
      kalenderdage: 31,
      hverdage: 23,
      shDage: 1,
      feriedage: 2,
      oevrigeFravaersdage: 1,
    })).toBe('Antal kalenderdage i perioden (31 kalenderdage - 2 feriedage - 1 fraværsdage u. løn) =');
  });

  it('formatterer 4-måneders-afkortningen til bilagets venstre/højre-linje', () => {
    expect(
      formatSfggAfkortningPdfLine(
        { aarsag: 'cap4mdr', verbum: 'bortfalder', dato: iso('2014-04-30') },
        resolveStamdataDatoReference('Arbejdsulykke'),
      )
    ).toEqual({
      left: 'Skaden er før 01-01-2015 og retten er begrænset til 4 måneder, som ophørte',
      right: '30-04-2014',
    });
  });

  it('formulerer 4-måneders-afkortningen som anmeldt ved en erhvervssygdom', () => {
    expect(
      formatSfggAfkortningPdfLine(
        { aarsag: 'cap4mdr', verbum: 'bortfalder', dato: iso('2014-04-30') },
        resolveStamdataDatoReference('Erhvervssygdom'),
      ).left
    ).toBe('Skaden er anmeldt før 01-01-2015 og retten er begrænset til 4 måneder, som ophørte');
  });

  it('formatterer ansættelsesophør-afkortningen med det korrekte verbum', () => {
    expect(
      formatSfggAfkortningPdfLine(
        { aarsag: 'ansaettelsesophoer', verbum: 'bortfaldt', dato: iso('2024-02-15') },
        resolveStamdataDatoReference('Arbejdsulykke'),
      )
    ).toEqual({
      left: 'Retten bortfaldt ved ansættelsesforholdets ophør',
      right: '15-02-2024',
    });
  });

  it('bruger nutid, når ansættelsesophøret ligger efter opgørelsestidspunktet', () => {
    expect(
      formatSfggAfkortningPdfLine(
        { aarsag: 'ansaettelsesophoer', verbum: 'bortfalder', dato: iso('2030-06-30') },
        resolveStamdataDatoReference('Arbejdsulykke'),
      )
    ).toEqual({
      left: 'Retten bortfalder ved ansættelsesforholdets ophør',
      right: '30-06-2030',
    });
  });

  it('beregner referencesatsen ud fra løn (Løn+Løn2+IkkePensLoen) og kun FP-satsen', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      feriePct: 12.5,
      fritvalgPct: 5,
      shSoPct: 4,
      storeBededagPct: 1,
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ferieloven',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2024-01-01'),
      sfggReferenceperiodeTil: iso('2024-01-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.sfggReferencesats.status).toBe('ok');
    if (result.perAnsaettelsesforhold[0]?.sfggReferencesats.status !== 'ok') {
      throw new Error('ReferenceSats forventedes beregnelig');
    }
    expect(result.perAnsaettelsesforhold[0].sfggReferencesats.value).toBe(5682);
    expect(result.perAnsaettelsesforhold[0].sfggReferencesatsFormula).toEqual({
      loenPlusLoen2PlusIkkePensLoenKroner: 10000,
      feriePctDecimal: 0.125,
      feriepengeKroner: 1250,
      divisorDage: 22,
      divisorLabel: 'arbejdsdage',
      kalenderdage: 31,
      hverdage: 23,
      shDage: 1,
      feriedage: 0,
      oevrigeFravaersdage: 0,
    });
  });

  it('fratrækker feriepenge af sygeløn i SFGG-perioden uden øvrige løntillæg', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      feriePct: 1, retTilSjetteFerieuge: 'Nej',
      fritvalgPct: 5,
      shSoPct: 4,
      storeBededagPct: 1,
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0, // 0 svarer til parsed schema-default (ingen fraværsdage uden løn)
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(1);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.feriepengekravOre).toBe(10000);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.feriepengeAfSygeloenOre).toBe(5682);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.beregnetSfggoereOre).toBe(4318);
  });

  it('medregner pension af feriepenge modtaget i perioden med den sats der gælder på hver enkelt dag', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'faellesoverenskomsten-dio-ii',
      feriePct: 1, retTilSjetteFerieuge: 'Nej',
      loenperiode: 'dag',
      indtaegtsoplysningerTableData: [
        {
          id: 'loen-1',
          col0_maaned: '',
          col1_maaned: '',
          col0_uge: '',
          col1_uge: '',
          col0_dag: toISODateString('2023-05-31'),
          col1_dag: toISODateString('2023-05-31'),
          col2: asAmount(100),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
        {
          id: 'loen-2',
          col0_maaned: '',
          col1_maaned: '',
          col0_uge: '',
          col1_uge: '',
          col0_dag: toISODateString('2023-06-01'),
          col1_dag: toISODateString('2023-06-01'),
          col2: asAmount(100),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
        {
          id: 'loen-3',
          col0_maaned: '',
          col1_maaned: '',
          col0_uge: '',
          col1_uge: '',
          col0_dag: toISODateString('2023-06-02'),
          col1_dag: toISODateString('2023-06-02'),
          col2: asAmount(100),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2023-01-01') },
      tafRanges: [{ fra: iso('2023-05-31'), til: iso('2023-06-02') }],
      tafRangesSidenSkaden: [{ fra: iso('2023-05-31'), til: iso('2023-06-02') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(2);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]).toEqual(
      expect.objectContaining({
        fra: iso('2023-05-31'),
        til: iso('2023-05-31'),
        agPensionPct: 8,
        feriepengeAfSygeloenOre: moneyOre(1350),
      })
    );
    expect(result.perAnsaettelsesforhold[0]?.segments[1]).toEqual(
      expect.objectContaining({
        fra: iso('2023-06-01'),
        til: iso('2023-06-02'),
        agPensionPct: 10,
        feriepengeAfSygeloenOre: moneyOre(2750),
      })
    );
    expect(result.perAnsaettelsesforhold[0]?.feriepengeModtagetFormula).toEqual({ totalOre: moneyOre(4100) });
  });

  it('ignorerer stale referenceperiodefelter når SFGG beregnes manuelt', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2020-01-01'),
      sfggReferenceperiodeTil: iso('2020-12-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 200,
      sfggSatsvalg: 'Faglaert-Koebenhavn',
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.feriepengekravOre).toBe(10000);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.beregnetSfggoereOre).toBe(10000);
    expect(result.perAnsaettelsesforhold[0]?.sfggReferenceperiode).toBeNull();
  });

  it('ignorerer stale manuelle felter når SFGG beregnes efter Ferieloven', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ferieloven',
      sfggManuelDagssats: asAmount(9999),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Ja',
      sfggReferenceperiodeFra: iso('2024-01-01'),
      sfggReferenceperiodeTil: iso('2024-01-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: 'Faglaert-Koebenhavn',
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.sfggReferencesats.status).toBe('ok');
    if (result.perAnsaettelsesforhold[0]?.sfggReferencesats.status !== 'ok') {
      throw new Error('ReferenceSats forventedes beregnelig');
    }
    expect(result.perAnsaettelsesforhold[0].sfggReferencesats.value).toBe(5682);
  });

  it('medregner AG-pension i feriepengekravet uden at pensionsbidrag tælles med to gange', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      pensionPct: 10,
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments[0]).toEqual(
      expect.objectContaining({
        satsOre: moneyOre(10000),
        agPensionPct: 10,
        feriepengekravOre: moneyOre(11000),
        beregnetSfggoereOre: moneyOre(11000),
      })
    );
    expect(result.perAnsaettelsesforhold[0]?.feriepengekravTotalOre).toBe(11000);
    expect(result.perAnsaettelsesforhold[0]?.totalOre).toBe(11000);
  });

  it('kaster ikke ved allerede betalt beløb når alle SFGG-vægte er nul', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(0),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: asAmount(100),
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-01-16') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-01-16') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(1);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]).toEqual(
      expect.objectContaining({
        feriepengekravOre: moneyOre(0),
        alleredeBetaltOre: moneyOre(10000),
        beregnetSfggoereOre: moneyOre(0),
      })
    );
    expect(result.perAnsaettelsesforhold[0]?.totalOre).toBe(0);
  });

  it('fordeler allerede betalt proportionalt med brutto inkl. AG-pension på tværs af segmenter', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'faellesoverenskomsten-dio-ii',
      loenudviklingBeregningsgrundlag: 'Overenskomst',
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Overenskomst',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: asAmount(10),
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2023-01-01') },
      tafRanges: [{ fra: iso('2023-05-31'), til: iso('2023-06-02') }],
      tafRangesSidenSkaden: [{ fra: iso('2023-05-31'), til: iso('2023-06-02') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(2);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]).toEqual(
      expect.objectContaining({
        fra: iso('2023-05-31'),
        til: iso('2023-05-31'),
        agPensionPct: 8,
        feriepengekravOre: moneyOre(15790),
        alleredeBetaltOre: moneyOre(330),
      })
    );
    expect(result.perAnsaettelsesforhold[0]?.segments[1]).toEqual(
      expect.objectContaining({
        fra: iso('2023-06-01'),
        til: iso('2023-06-02'),
        agPensionPct: 10,
        feriepengekravOre: moneyOre(32164),
        alleredeBetaltOre: moneyOre(670),
      })
    );
    expect(result.perAnsaettelsesforhold[0]?.alleredeBetaltOre).toBe(1000);
  });

  it('samler SFGG-segmenter på tværs af weekender når satsen er uændret', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0, // 0 svarer til parsed schema-default (ingen fraværsdage uden løn)
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-29'), til: iso('2024-02-09') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-29'), til: iso('2024-02-09') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(1);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.fra).toBe(iso('2024-01-29'));
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.til).toBe(iso('2024-02-09'));
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.antalDage).toBe(10);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.feriepengekravOre).toBe(100000);
    expect(result.perAnsaettelsesforhold[0]?.feriepengekravTotalOre).toBe(100000);
    expect(result.perAnsaettelsesforhold[0]?.totalOre).toBe(100000);
  });

  it('ignorerer hængende sfggSatsvalg ved direkte ikke-differentieret overenskomst-SFGG', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'transportoverenskomsten-atl',
      loenudviklingBeregningsgrundlag: 'Overenskomst',
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Overenskomst',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: 'Faglaert-Provinsen',
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-26'), til: iso('2024-03-05') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-26'), til: iso('2024-03-05') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(2);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.satsOre).toBe(14620);
    expect(result.perAnsaettelsesforhold[0]?.segments[1]?.satsOre).toBe(15152);
  });

  it('genbruger samme referenceperiode ved skift fra Ferieloven til Overenskomst med ferielov-model', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'kl-overenskomst',
      feriePct: 12.5,
      fritvalgPct: 5,
      shSoPct: 4,
      storeBededagPct: 1,
      indtaegtsoplysningerTableData: [{
        id: 'loen-dec-2023',
        col0_maaned: '12',
        col1_maaned: '2023',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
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

    const ferieloven = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
    });

    values.sfggAnsaettelsesforhold = [{
      ...values.sfggAnsaettelsesforhold[0],
      sfggBeregningskilde: 'Overenskomst',
    }];

    const overenskomst = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
    });

    expect(overenskomst.perAnsaettelsesforhold[0]?.sfggReferenceperiode).toEqual(
      ferieloven.perAnsaettelsesforhold[0]?.sfggReferenceperiode
    );
    expect(overenskomst.perAnsaettelsesforhold[0]?.sfggReferencesats).toEqual(
      ferieloven.perAnsaettelsesforhold[0]?.sfggReferencesats
    );
    expect(overenskomst.totalOre).toBe(ferieloven.totalOre);
  });

  it('ændret referenceperiode ændrer SFGG-resultatet for Overenskomst med ferielov-model', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'kl-overenskomst',
      feriePct: 12.5,
      fritvalgPct: 5,
      shSoPct: 4,
      storeBededagPct: 1,
      indtaegtsoplysningerTableData: [
        {
          id: 'loen-nov-2023',
          col0_maaned: '11',
          col1_maaned: '2023',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmount(5000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
        {
          id: 'loen-dec-2023',
          col0_maaned: '12',
          col1_maaned: '2023',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmount(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Overenskomst',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2023-12-01'),
      sfggReferenceperiodeTil: iso('2023-12-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const decemberOnly = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
    });

    values.sfggAnsaettelsesforhold = [{
      ...values.sfggAnsaettelsesforhold[0],
      sfggReferenceperiodeFra: iso('2023-11-01'),
      sfggReferenceperiodeTil: iso('2023-12-31'),
    }];

    const novemberDecember = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
    });

    expect(novemberDecember.perAnsaettelsesforhold[0]?.sfggReferencesats).not.toEqual(
      decemberOnly.perAnsaettelsesforhold[0]?.sfggReferencesats
    );
    expect(novemberDecember.totalOre).not.toBe(decemberOnly.totalOre);
  });

  it('udelader den første TAF-dag ved første erstatningsopgørelse fra og med 1. januar 2015', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0, // 0 svarer til parsed schema-default (ingen fraværsdage uden løn)
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2025-01-06') },
      tafRanges: [{ fra: iso('2025-01-06'), til: iso('2025-01-10') }],
      tafRangesSidenSkaden: [{ fra: iso('2025-01-06'), til: iso('2025-01-10') }],
    });

    expect(result.firstExcludedDate).toBe(iso('2025-01-06'));
    expect(result.totalOre).toBe(40000);
    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(1);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.antalDage).toBe(4);
  });

  it('lader første dag efter arbejdsgiverbetalt sygeløn indgå, når første sygedag allerede er undtaget efter 1. januar 2015-reglen', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      loenperiode: 'dag',
      indtaegtsoplysningerTableData: [
        {
          id: 'loen-1',
          col0_maaned: '',
          col1_maaned: '',
          col0_uge: '',
          col1_uge: '',
          col0_dag: toISODateString('2025-01-06'),
          col1_dag: toISODateString('2025-01-06'),
          col2: asAmount(100),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
        {
          id: 'loen-2',
          col0_maaned: '',
          col1_maaned: '',
          col0_uge: '',
          col1_uge: '',
          col0_dag: toISODateString('2025-01-07'),
          col1_dag: toISODateString('2025-01-07'),
          col2: asAmount(100),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
        {
          id: 'loen-3',
          col0_maaned: '',
          col1_maaned: '',
          col0_uge: '',
          col1_uge: '',
          col0_dag: toISODateString('2025-01-08'),
          col1_dag: toISODateString('2025-01-08'),
          col2: asAmount(100),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
    })];
    values.sfggAnsaettelsesforhold = [{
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

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2025-01-06') },
      tafRanges: [{ fra: iso('2025-01-06'), til: iso('2025-01-10') }],
      tafRangesSidenSkaden: [{ fra: iso('2025-01-06'), til: iso('2025-01-10') }],
    });

    expect(result.firstExcludedDate).toBe(iso('2025-01-06'));
    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(1);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]).toEqual(
      expect.objectContaining({
        fra: iso('2025-01-09'),
        til: iso('2025-01-10'),
        antalDage: 2,
      })
    );
  });

  it('medregner ikke arbejdsdage i gab mellem diskontinuerte TAF-perioder', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-29') },
      tafRanges: [
        { fra: iso('2024-01-29'), til: iso('2024-01-31') },
        { fra: iso('2024-02-05'), til: iso('2024-02-06') },
      ],
      tafRangesSidenSkaden: [
        { fra: iso('2024-01-29'), til: iso('2024-01-31') },
        { fra: iso('2024-02-05'), til: iso('2024-02-06') },
      ],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toEqual([
      expect.objectContaining({
        fra: iso('2024-01-29'),
        til: iso('2024-01-31'),
        antalDage: 3,
      }),
      expect.objectContaining({
        fra: iso('2024-02-05'),
        til: iso('2024-02-06'),
        antalDage: 2,
      }),
    ]);
    expect(result.perAnsaettelsesforhold[0]?.feriepengekravTotalOre).toBe(50000);
  });

  it('splitter arbejdsdagsvisningen ved daterede feriedage i TAF-perioden', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.ferieperioder = [{
      id: 'ferie-1',
      fra: iso('2024-02-01'),
      til: iso('2024-02-02'),
    }];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-29'), til: iso('2024-02-06') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-29'), til: iso('2024-02-06') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toEqual([
      expect.objectContaining({
        fra: iso('2024-01-29'),
        til: iso('2024-01-31'),
        antalDage: 3,
      }),
      expect.objectContaining({
        fra: iso('2024-02-03'),
        til: iso('2024-02-06'),
        antalDage: 2,
      }),
    ]);
  });

  it('viser kun linjen om første sygedag for ansættelsesforhold der faktisk mister den dag', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.beregnesUdFra = 'Angivet månedsløn';
    values.loenindkomstAnsaettelsesforhold = [
      createEmployment({
        id: 'af-1',
        navnPaaArbejdssted: 'Manuel dagssats',
      }),
      createEmployment({
        id: 'af-2',
        navnPaaArbejdssted: 'Ferielov',
        feriePct: 12.5,
        indtaegtsoplysningerTableData: [{
          id: 'loen-jan-2025',
          col0_maaned: '1',
          col1_maaned: '2025',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmount(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        }],
      }),
    ];
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: 'af-1',
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: asAmount(100),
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
        sfggBeregningskilde: 'Ferieloven',
        sfggManuelDagssats: undefined,
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: iso('2025-01-01'),
        sfggReferenceperiodeTil: iso('2025-01-31'),
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: undefined,
      },
    ];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2025-01-05') },
      tafRanges: [{ fra: iso('2025-01-05'), til: iso('2025-01-10') }],
      tafRangesSidenSkaden: [{ fra: iso('2025-01-05'), til: iso('2025-01-10') }],
    });

    expect(result.firstExcludedDate).toBe(iso('2025-01-05'));
    expect(result.perAnsaettelsesforhold.find((entry) => entry.ansaettelsesforholdId === 'af-1')?.sfggFirstTafDayExcludedText).toBeNull();
    expect(result.perAnsaettelsesforhold.find((entry) => entry.ansaettelsesforholdId === 'af-2')?.sfggFirstTafDayExcludedText).toBe(
      'Da skaden er fra 1. januar 2015, er der desuden først krav på sygeferiegodtgørelse fra anden sygedag.'
    );
    expect(result.perAnsaettelsesforhold.find((entry) => entry.ansaettelsesforholdId === 'af-2')?.sfggAfkortninger).toEqual([]);
  });

  it('bevarer første TAF-dato i arbejdsdags-sporet når den første undtagne dag ikke er en arbejdsdag', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2025-06-09') },
      tafRanges: [{ fra: iso('2025-06-09'), til: iso('2025-06-13') }],
      tafRangesSidenSkaden: [{ fra: iso('2025-06-09'), til: iso('2025-06-13') }],
    });

    expect(result.firstExcludedDate).toBe(iso('2025-06-09'));
    expect(result.totalOre).toBe(40000);
    expect(result.perAnsaettelsesforhold[0]?.sfggFirstTafDayExcludedText).toBeNull();
    expect(result.perAnsaettelsesforhold[0]?.segments).toEqual([
      expect.objectContaining({
        fra: iso('2025-06-09'),
        til: iso('2025-06-13'),
        antalDage: 4,
      }),
    ]);
  });

  it('holder arbejdsgiverbetalt sygeløn som struktureret forklaring uden fri tekst-duplikat', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2025',
        col0_maaned: '1',
        col1_maaned: '2025',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Ja',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2025-01-01') },
      tafRanges: [{ fra: iso('2025-01-01'), til: iso('2025-01-31') }],
      tafRangesSidenSkaden: [{ fra: iso('2025-01-01'), til: iso('2025-01-31') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.sfggAfterEmployerSickPayText).toBe(
      'Der beregnes ikke sygeferiegodtgørelse på dage, hvor der betales arbejdsgiverbetalt sygeløn.'
    );
    expect(result.perAnsaettelsesforhold[0]?.sfggAfkortninger).toEqual([]);
  });

  it('viser overenskomstforklaring om sygeløn når overenskomsten bortfalder under arbejdsgiverbetalt sygeløn', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
    })];
    values.sfggAnsaettelsesforhold = [{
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

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-29'), til: iso('2024-02-06') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-29'), til: iso('2024-02-06') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.sfggAfterEmployerSickPayText).toBe(
      'I medfør af overenskomsten beregnes ikke sygeferiegodtgørelse på dage, hvor der betales sygeløn.'
    );
  });

  // Retten er sammenlagt 4 måneder fra skaden; opgørelse nr. 2 starter ikke grænsen forfra.
  it('tæller 4-månedersgrænsen over alle TAF-perioder siden skaden, også dem før opgørelsens periode', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet månedsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];
    const stamdata = { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2014-03-01') };
    const opgoerelsensPeriode = [{ fra: iso('2015-01-01'), til: iso('2015-06-30') }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata,
      tafRanges: opgoerelsensPeriode,
      tafRangesSidenSkaden: [{ fra: iso('2014-03-01'), til: iso('2014-12-31') }, ...opgoerelsensPeriode],
    });

    expect(result.perAnsaettelsesforhold[0]?.capReachedDate).toBe(iso('2014-06-30'));
    expect(result.perAnsaettelsesforhold[0]?.sfggAfkortninger).toEqual([
      expect.objectContaining({ aarsag: 'cap4mdr', dato: iso('2014-06-30') }),
    ]);
    expect(result.perAnsaettelsesforhold[0]?.segments).toEqual([]);
    expect(result.totalOre).toBe(0);

    // Kontrol: med kun opgørelsens egne perioder talte grænsen før forfra fra 01-01-2015.
    const forfra = computeSygeferiegodtgoerelse({
      values,
      stamdata,
      tafRanges: opgoerelsensPeriode,
      tafRangesSidenSkaden: opgoerelsensPeriode,
    });
    expect(forfra.perAnsaettelsesforhold[0]?.capReachedDate).toBe(iso('2015-04-30'));
  });

  it('afkorter præ-2015-forløb ved 4 måneder beregnet på kalenderdage når TAF beregnes som måneder', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.beregnesUdFra = 'Angivet månedsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0, // 0 svarer til parsed schema-default (ingen fraværsdage uden løn)
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2014-01-01') },
      tafRanges: [{ fra: iso('2014-01-01'), til: iso('2014-12-31') }],
      tafRangesSidenSkaden: [{ fra: iso('2014-01-01'), til: iso('2014-12-31') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.capReachedDate).toBe(iso('2014-04-30'));
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.fra).toBe(iso('2014-01-01'));
    expect(result.perAnsaettelsesforhold[0]?.segments.at(-1)?.til).toBe(iso('2014-04-30'));
  });

  it('lader arbejdsgiverbetalt sygeløn tælle med til præ-2015-4-månedersgrænsen selv om dagene ikke giver SFGG', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      indtaegtsoplysningerTableData: [
        {
          id: 'loen-jan-2014',
          col0_maaned: '1',
          col1_maaned: '2014',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmount(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
        {
          id: 'loen-feb-2014',
          col0_maaned: '2',
          col1_maaned: '2014',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmount(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
        {
          id: 'loen-mar-2014',
          col0_maaned: '3',
          col1_maaned: '2014',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmount(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
    })];
    values.sfggAnsaettelsesforhold = [{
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

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2014-01-01') },
      tafRanges: [{ fra: iso('2014-01-01'), til: iso('2014-06-30') }],
      tafRangesSidenSkaden: [{ fra: iso('2014-01-01'), til: iso('2014-06-30') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.capReachedDate).toBe(iso('2014-04-30'));
    expect(result.perAnsaettelsesforhold[0]?.segments).toEqual([
      expect.objectContaining({
        fra: iso('2014-04-01'),
        til: iso('2014-04-30'),
      }),
    ]);
  });

  it('medregner ikke SH-dage og daterede feriedage i præ-2015-4-månedersgrænsen for arbejdsdagsbaseret SFGG', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.beregnesUdFra = 'Angivet dagsløn';
    values.ferieperioder = [{
      id: 'ferie-okt-2014',
      fra: iso('2014-10-01'),
      til: iso('2014-10-10'),
    }];
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      indtaegtsoplysningerTableData: [
        {
          id: 'loen-jul-2014',
          col0_maaned: '7',
          col1_maaned: '2014',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmount(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
        {
          id: 'loen-aug-2014',
          col0_maaned: '8',
          col1_maaned: '2014',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmount(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
        {
          id: 'loen-sep-2014',
          col0_maaned: '9',
          col1_maaned: '2014',
          col0_uge: '',
          col1_uge: '',
          col0_dag: undefined,
          col1_dag: undefined,
          col2: asAmount(10000),
          col3: undefined,
          col4: undefined,
          col5: undefined,
        },
      ],
    })];
    values.sfggAnsaettelsesforhold = [{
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

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2014-07-01') },
      tafRanges: [{ fra: iso('2014-07-01'), til: iso('2014-12-31') }],
      tafRangesSidenSkaden: [{ fra: iso('2014-07-01'), til: iso('2014-12-31') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.capReachedDate).toBe(iso('2014-11-11'));
    expect(result.perAnsaettelsesforhold[0]?.segments[0]).toEqual(
      expect.objectContaining({
        til: iso('2014-11-11'),
      })
    );
  });

  it('beholder kun den tidligste pdf-forklaring når både 4-månedersgrænse og ansættelsesophør er aktuelle', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      ansaettelsesforholdOphoert: true,
      sidsteArbejdsdag: iso('2014-02-15'),
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2014-01-01') },
      tafRanges: [{ fra: iso('2014-01-01'), til: iso('2014-12-31') }],
      tafRangesSidenSkaden: [{ fra: iso('2014-01-01'), til: iso('2014-12-31') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.sfggAfkortninger).toEqual([
      { aarsag: 'ansaettelsesophoer', verbum: 'bortfaldt', dato: iso('2014-02-15') },
    ]);
  });

  it('bruger bortfalder i 4-månedersforklaringen når ophørsdatoen ligger efter opgørelsesdatoen', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet månedsløn';
    values.opgørelseLavetDen = iso('2014-03-01');
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2014-01-01') },
      tafRanges: [{ fra: iso('2014-01-01'), til: iso('2014-12-31') }],
      tafRangesSidenSkaden: [{ fra: iso('2014-01-01'), til: iso('2014-12-31') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.sfggAfkortninger).toEqual([
      { aarsag: 'cap4mdr', verbum: 'bortfalder', dato: iso('2014-04-30') },
    ]);
  });

  it('bruger bortfalder i ansættelsesophørsforklaringen når ophørsdatoen ligger efter opgørelsesdatoen', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.opgørelseLavetDen = iso('2024-02-01');
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      ansaettelsesforholdOphoert: true,
      sidsteArbejdsdag: iso('2024-02-15'),
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-03-15') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-03-15') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.sfggAfkortninger).toEqual([
      { aarsag: 'ansaettelsesophoer', verbum: 'bortfalder', dato: iso('2024-02-15') },
    ]);
  });

  it('beregner referencesats på kalenderdage når SFGG følger referenceperiode og TAF beregnes som måneder', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet månedsløn';
    values.ferieperioder = [{
      id: 'ferie-jan-2024',
      fra: iso('2024-01-20'),
      til: iso('2024-01-21'),
    }];
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ferieloven',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2024-01-01'),
      sfggReferenceperiodeTil: iso('2024-01-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 1,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
    });

    const referencesats = result.perAnsaettelsesforhold[0]?.sfggReferencesats;
    expect(referencesats?.status).toBe('ok');
    expect(referencesats?.status === 'ok' ? referencesats.value : null).toBe(4464);
    expect(result.perAnsaettelsesforhold[0]?.sfggReferencesatsFormula).toEqual({
      loenPlusLoen2PlusIkkePensLoenKroner: 10000,
      feriePctDecimal: 0.125,
      feriepengeKroner: 1250,
      divisorDage: 28,
      divisorLabel: 'kalenderdage',
      kalenderdage: 31,
      hverdage: 23,
      shDage: 1,
      feriedage: 2,
      oevrigeFravaersdage: 1,
    });
  });

  it('frakobler ferielovsbaseret SFGG fra overenskomstens sygelønsregel', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      feriePct: 12.5,
      loenudviklingBeregningsgrundlag: 'Overenskomst',
      // Referenceperioden (december 2023) skal have løn – en periode uden løn giver ingen sats.
      indtaegtsoplysningerTableData: [{
        id: 'loen-dec-2023',
        col0_maaned: '12',
        col1_maaned: '2023',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(30000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }, {
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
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

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-29'), til: iso('2024-02-06') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-29'), til: iso('2024-02-06') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments.length).toBeGreaterThan(0);
    expect(result.perAnsaettelsesforhold[0]?.sfggAfterEmployerSickPayText).toBeNull();
  });

  it('er upåvirket af EO-beregningsperioden når SFGG beregnes ud fra egen referenceperiode', () => {
    const baseValues = createErstatningsopgoerelseInitialValues();
    baseValues.eoNummer = '2';
    baseValues.beregnesUdFra = 'Beregningsperiode';
    baseValues.tafBeregningsperiodeFra = iso('2023-01-01');
    baseValues.tafBeregningsperiodeTil = iso('2023-12-31');
    baseValues.loenindkomstAnsaettelsesforhold = [createEmployment({
      feriePct: 1, retTilSjetteFerieuge: 'Nej',
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    baseValues.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ferieloven',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2024-01-01'),
      sfggReferenceperiodeTil: iso('2024-01-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 1,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const changedBeregningsperiodeValues = structuredClone(baseValues);
    changedBeregningsperiodeValues.tafBeregningsperiodeFra = iso('2019-01-01');
    changedBeregningsperiodeValues.tafBeregningsperiodeTil = iso('2019-06-30');

    const tafRanges = [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }] as const;
    const stamdata = { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') };

    const baseResult = computeSygeferiegodtgoerelse({
      values: baseValues,
      stamdata,
      tafRanges,
      tafRangesSidenSkaden: tafRanges,
    });
    const changedBeregningsperiodeResult = computeSygeferiegodtgoerelse({
      values: changedBeregningsperiodeValues,
      stamdata,
      tafRanges,
      tafRangesSidenSkaden: tafRanges,
    });

    expect(changedBeregningsperiodeResult).toEqual(baseResult);
  });

  it('bevarer arbejdsdage for manuelt angivet SFGG selv når TAF beregnes som måneder', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet månedsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment()];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-29'), til: iso('2024-02-04') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-29'), til: iso('2024-02-04') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(1);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.antalDage).toBe(5);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.feriepengekravOre).toBe(50000);
  });

  it('skifter til kalenderdage i selve SFGG-beregningen når referenceperiode-sporet kombineres med TAF beregnet som måneder', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet månedsløn';
    values.ferieperioder = [{
      id: 'ferie-feb-2024',
      fra: iso('2024-02-03'),
      til: iso('2024-02-04'),
    }];
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ferieloven',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2024-01-01'),
      sfggReferenceperiodeTil: iso('2024-01-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 1,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-29'), til: iso('2024-02-04') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-29'), til: iso('2024-02-04') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(1);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.antalDage).toBe(5);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.feriepengekravOre).toBe(20835);
  });

  it('bruger kalenderdage kun i referenceperiode-sporet og ikke i manuelt spor ved weekend-only TAF-periode', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet månedsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];

    const weekendTafRange = [{ fra: iso('2024-02-03'), til: iso('2024-02-04') }];

    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ferieloven',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2024-01-01'),
      sfggReferenceperiodeTil: iso('2024-01-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const ferielovResult = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: weekendTafRange,
      tafRangesSidenSkaden: weekendTafRange,
    });

    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const manuelResult = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: weekendTafRange,
      tafRangesSidenSkaden: weekendTafRange,
    });

    expect(ferielovResult.perAnsaettelsesforhold[0]?.segments[0]?.antalDage).toBe(2);
    expect(ferielovResult.perAnsaettelsesforhold[0]?.totalOre).toBeGreaterThan(0);
    expect(manuelResult.perAnsaettelsesforhold[0]?.segments).toEqual([]);
    expect(manuelResult.perAnsaettelsesforhold[0]?.sfggReferencesats.status).toBe('not_calculable');
  });

  it('genbruger lønudviklingsindeks i SFGG-segmenter og splitter ved reguleringsskift', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'industriens-overenskomst',
      feriePct: 12.5,
      loenudviklingBeregningsgrundlag: 'Overenskomst',
      indtaegtsoplysningerTableData: [{
        id: 'loen-dec-2023',
        col0_maaned: '12',
        col1_maaned: '2023',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Overenskomst',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2023-12-01'),
      sfggReferenceperiodeTil: iso('2023-12-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-02-26'), til: iso('2024-03-05') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-02-26'), til: iso('2024-03-05') }],
      reguleringOpslagPerAnsaettelse: new Map([
        ['af-1', sfggReguleringOpslagFraSegmenter([
          {
            kind: 'arbejdsdage',
            fra: iso('2024-02-26'),
            til: iso('2024-02-29'),
            arbejdsdage: 4,
            dagsloenOre: moneyOre(0),
            deltaPct: 0,
            amountOre: moneyOre(0),
          },
          {
            kind: 'arbejdsdage',
            fra: iso('2024-03-01'),
            til: iso('2024-03-05'),
            arbejdsdage: 3,
            dagsloenOre: moneyOre(0),
            deltaPct: 5.03,
            amountOre: moneyOre(0),
          },
        ], { dato: iso('2023-12-31'), deltaPct: 0 })],
      ]),
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(2);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]).toEqual(
      expect.objectContaining({
        fra: iso('2024-02-26'),
        til: iso('2024-02-29'),
        reguleringsindeks: 100,
      })
    );
    expect(result.perAnsaettelsesforhold[0]?.segments[1]).toEqual(
      expect.objectContaining({
        fra: iso('2024-03-01'),
        til: iso('2024-03-05'),
        reguleringsindeks: 105.03,
        satsOre: moneyOre(6910),
      })
    );
    expect(result.perAnsaettelsesforhold[0]?.segments[0]?.satsOre).toBe(6579);
  });

  it('viser arbejdsdagssegmenter med kalenderdagsgrænser ved satskift over nytår', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      loenudviklingBeregningsgrundlag: 'Overenskomst',
    })];
    values.sfggAnsaettelsesforhold = [{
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

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-12-30'), til: iso('2025-01-03') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-12-30'), til: iso('2025-01-03') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(2);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]).toEqual(
      expect.objectContaining({
        fra: iso('2024-12-30'),
        til: iso('2024-12-31'),
        antalDage: 2,
      })
    );
    expect(result.perAnsaettelsesforhold[0]?.segments[1]).toEqual(
      expect.objectContaining({
        fra: iso('2025-01-01'),
        til: iso('2025-01-03'),
        antalDage: 2,
      })
    );
  });

  it('opregner referencesatsen med segmentets procentvise indeksfaktor i øre for overenskomstbaseret ferielovs-SFGG', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      harOverenskomst: true,
      overenskomstId: 'industriens-overenskomst',
      feriePct: 12.5,
      loenudviklingBeregningsgrundlag: 'Overenskomst',
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Overenskomst',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2024-01-01'),
      sfggReferenceperiodeTil: iso('2024-01-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
      reguleringOpslagPerAnsaettelse: new Map([
        ['af-1', sfggReguleringOpslagFraSegmenter([
          {
            kind: 'arbejdsdage',
            fra: iso('2024-02-01'),
            til: iso('2024-02-01'),
            arbejdsdage: 1,
            dagsloenOre: moneyOre(0),
            deltaPct: 5.03,
            amountOre: moneyOre(0),
          },
        ], { dato: iso('2024-01-31'), deltaPct: 0 })],
      ]),
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(1);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]).toEqual(
      expect.objectContaining({
        reguleringsindeks: 105.03,
        satsOre: moneyOre(5968),
      })
    );
  });

  it('bruger kun SFGG-berettigede dage i løngrundlaget for feriepengefradrag', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];
    values.ferieperioder = [{ id: 'ferie-1', fra: iso('2024-01-30'), til: iso('2024-01-30') }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-29'), til: iso('2024-01-30') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-29'), til: iso('2024-01-30') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.segments).toHaveLength(1);
    expect(result.perAnsaettelsesforhold[0]?.segments[0]).toEqual(
      expect.objectContaining({
        fra: iso('2024-01-29'),
        til: iso('2024-01-29'),
        antalDage: 1,
      })
    );
    expect(
      result.perAnsaettelsesforhold[0]?.segments[0]?.loenPlusLoen2PlusIkkePensLoenKroner
    ).toBeCloseTo(10000 / 21, 12);
  });

  it('beregner referencesatsen med 12,5 % og ignorerer en afvigende indtastet feriepengesats', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      // Brugeren har indtastet en overenskomstforhøjet feriepengesats (14,5 %), men
      // SFGG skal uanset dette beregnes med de lovbestemte 12,5 %.
      feriePct: 14.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ferieloven',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2024-01-01'),
      sfggReferenceperiodeTil: iso('2024-01-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
    });

    const entry = result.perAnsaettelsesforhold[0];
    expect(entry?.sfggReferencesats.status).toBe('ok');
    // Identisk med resultatet ved feriePct: 12.5 – beviser at den indtastede 14,5 % ikke bruges.
    expect(entry?.sfggReferencesats.status === 'ok' ? entry.sfggReferencesats.value : null).toBe(5682);
    expect(entry?.sfggReferencesatsFormula?.feriePctDecimal).toBe(0.125);
    expect(entry?.sfggReferencesatsFormula?.feriepengeKroner).toBe(1250);
    // Noten oplyser, at SFGG beregnes med 12,5 %, fordi den indtastede sats afviger.
    expect(entry?.sfggLovbestemtFeriepengeNote).toBe(
      'Satsen udgør 12,5 % af den ferieberettigede løn.'
    );
  });

  it('beregner fradraget for feriepenge af sygeløn med 12,5 % uanset indtastet feriepengesats', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      feriePct: 3, retTilSjetteFerieuge: 'Nej',
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
    });

    const entry = result.perAnsaettelsesforhold[0];
    // Identisk med feriePct: 1, retTilSjetteFerieuge: 'Nej'-tilfældet (5682) – den indtastede 14,5 % bruges ikke.
    expect(entry?.segments[0]?.feriepengeAfSygeloenOre).toBe(5682);
    expect(entry?.segments[0]?.beregnetSfggoereOre).toBe(4318);
    // Manuel sats er ikke "beregnet som procentdel af lønnen", så noten vises ikke.
    expect(entry?.sfggLovbestemtFeriepengeNote).toBeNull();
  });

  it('viser ikke 12,5 %-noten når den indtastede feriepengesats allerede er 12,5 %', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Ferieloven',
      sfggManuelDagssats: undefined,
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: iso('2024-01-01'),
      sfggReferenceperiodeTil: iso('2024-01-31'),
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-02-01'), til: iso('2024-02-01') }],
    });

    expect(result.perAnsaettelsesforhold[0]?.sfggLovbestemtFeriepengeNote).toBeNull();
  });
});

describe('computeSygeferiegodtgoerelse – feriepenge-fradrag og øre-invariant', () => {
  const janIncomeRow = (id: string, beloeb: number) => ({
    id,
    col0_maaned: '1',
    col1_maaned: '2024',
    col0_uge: '',
    col1_uge: '',
    col0_dag: undefined,
    col1_dag: undefined,
    col2: asAmount(beloeb),
    col3: undefined,
    col4: undefined,
    col5: undefined,
  });

  it('medregner feriepenge fra ansættelsesforhold uden ansættelse på skadestidspunktet i fradraget (G7)', () => {
    // G7: "Feriepenge modtaget i perioden" skal medregne indkomst fra SAMTLIGE arbejdsgivere, ikke
    // kun dem skadelidte var ansat hos på skadestidspunktet. Motoren bygger derfor kalkulatorerne
    // for feriepenge-fradraget fra ALLE ansættelsesforhold (ufiltreret), mens selve SFGG-kravet kun
    // beregnes for de aktive. En regression, der filtrerede kalkulatorerne på ansatPaaSkadestidspunktet,
    // ville få de to kørsler nedenfor til at give samme fradrag.
    const buildValues = (includeInactiveIncome: boolean): ErstatningsopgoerelseValues => {
      const values = createErstatningsopgoerelseInitialValues();
      values.eoNummer = '2';
      values.beregnesUdFra = 'Angivet dagsløn';
      values.loenindkomstAnsaettelsesforhold = [
        createEmployment({
          id: 'af-aktiv',
          feriePct: 12.5,
          indtaegtsoplysningerTableData: [janIncomeRow('loen-aktiv-jan', 10000)],
        }),
        createEmployment({
          id: 'af-inaktiv',
          ansatPaaSkadestidspunktet: false,
          feriePct: 12.5,
          indtaegtsoplysningerTableData: includeInactiveIncome ? [janIncomeRow('loen-inaktiv-jan', 20000)] : [],
        }),
      ];
      // Høj manuel dagssats sikrer, at bruttokravet langt overstiger feriepenge-fradraget, så
      // Math.min-cap'et ikke skjuler forskellen.
      values.sfggAnsaettelsesforhold = [
        {
          ansaettelsesforholdId: 'af-aktiv',
          sfggBeregningskilde: 'Manuelt angivet',
          sfggManuelDagssats: asAmount(5000),
          sfggManuelBeloebIHenholdTil: undefined,
          sfggManuelFoerstEfterSygeloen: 'Nej',
          sfggReferenceperiodeFra: undefined,
          sfggReferenceperiodeTil: undefined,
          sfggReferenceperiodeFravaersdageUdenLoen: 0,
          sfggSatsvalg: undefined,
          sfggAlleredeBetaltBeloeb: undefined,
        },
        createSfggIngenRow('af-inaktiv'),
      ];
      return values;
    };

    const stamdata = { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') };
    const tafRanges = [{ fra: iso('2024-01-01'), til: iso('2024-01-31') }];

    const withInactive = computeSygeferiegodtgoerelse({ values: buildValues(true), stamdata, tafRanges, tafRangesSidenSkaden: tafRanges });
    const withoutInactive = computeSygeferiegodtgoerelse({ values: buildValues(false), stamdata, tafRanges, tafRangesSidenSkaden: tafRanges });

    // Kun det aktive ansættelsesforhold producerer et selvstændigt SFGG-krav.
    expect(withInactive.perAnsaettelsesforhold.map((entry) => entry.ansaettelsesforholdId)).toEqual(['af-aktiv']);

    const dedWith = withInactive.perAnsaettelsesforhold[0]?.feriepengeModtagetFormula?.totalOre ?? 0;
    const dedWithout = withoutInactive.perAnsaettelsesforhold[0]?.feriepengeModtagetFormula?.totalOre ?? 0;
    // Det inaktive ansættelsesforholds indkomst i perioden løfter fradraget for det aktive.
    expect(dedWith).toBeGreaterThan(dedWithout);
  });

  it('floorer SFGG til 0 når feriepenge-fradraget overstiger kravet (G10 Math.min-cap)', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      feriePct: 12.5,
      // Meget høj indkomst → feriepenge-fradraget overstiger langt den lave manuelle dagssats.
      indtaegtsoplysningerTableData: [janIncomeRow('loen-jan-2024', 100000)],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(1),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-01'), til: iso('2024-01-31') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-01'), til: iso('2024-01-31') }],
    });

    const entry = result.perAnsaettelsesforhold[0];
    expect(entry?.totalOre).toBe(0);
    // Aldrig negativ; fradraget cappes til bruttokravet, så SFGG lander på præcis 0.
    for (const segment of entry?.segments ?? []) {
      expect(segment.beregnetSfggoereOre).toBe(0);
      expect(segment.feriepengeAfSygeloenOre).toBe(segment.feriepengekravOre);
    }
    // Øre-invariant (G10): sum(feriepenge) + sum(SFGG) + sum(alleredeBetalt) = sum(brutto).
    const sum = (pick: (s: (typeof entry.segments)[number]) => number): number =>
      (entry?.segments ?? []).reduce((acc, segment) => acc + pick(segment), 0);
    expect(sum((s) => s.feriepengeAfSygeloenOre) + sum((s) => s.beregnetSfggoereOre) + sum((s) => s.alleredeBetaltOre))
      .toBe(sum((s) => s.feriepengekravOre));
  });

  it('opretholder øre-invarianten sum(feriepenge)+sum(SFGG)+sum(alleredeBetalt)=sum(brutto) med allerede betalt', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [janIncomeRow('loen-jan-2024', 10000)],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: asAmount(20),
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
    });

    const entry = result.perAnsaettelsesforhold[0];
    expect(entry?.segments.length).toBeGreaterThan(0);
    const sum = (pick: (s: (typeof entry.segments)[number]) => number): number =>
      (entry?.segments ?? []).reduce((acc, segment) => acc + pick(segment), 0);
    // Alle tre fradrags-/kravkomponenter er i spil (allerede betalt > 0).
    expect(sum((s) => s.alleredeBetaltOre)).toBeGreaterThan(0);
    expect(sum((s) => s.feriepengeAfSygeloenOre) + sum((s) => s.beregnetSfggoereOre) + sum((s) => s.alleredeBetaltOre))
      .toBe(sum((s) => s.feriepengekravOre));
  });
});

describe('computeSygeferiegodtgoerelse – ansættelsesrelevans', () => {
  it('producerer 0 SFGG for ansættelsesforhold med ansatPaaSkadestidspunktet: false', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold = [createEmployment({
      ansatPaaSkadestidspunktet: false,
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: asAmount(10000),
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-01-15'), til: iso('2024-01-15') }],
    });

    expect(result.totalOre).toBe(0);
    expect(result.perAnsaettelsesforhold).toHaveLength(0);
  });
});

describe('computeSygeferiegodtgoerelse – komplet flerårsresultat', () => {
  it('karakteriserer hele resultatkontrakten for flere ansættelsesforhold og år', () => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.opgørelseLavetDen = iso('2025-02-01');
    values.loenindkomstAnsaettelsesforhold = [
      createEmployment({ id: 'af-1', navnPaaArbejdssted: 'Arbejdssted 1' }),
      createEmployment({
        id: 'af-2',
        navnPaaArbejdssted: 'Arbejdssted 2',
        ansaettelsesforholdOphoert: true,
        sidsteArbejdsdag: iso('2025-01-02'),
      }),
    ];
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: 'af-1',
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: asAmount(100),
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
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: asAmount(200),
        sfggManuelBeloebIHenholdTil: 'aftalegrundlaget',
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: asAmount(1),
      },
    ];

    const result = computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-12-30'), til: iso('2025-01-03') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-12-30'), til: iso('2025-01-03') }],
    });

    expect(result).toEqual({
      totalOre: moneyOre(99900),
      perAnsaettelsesforhold: [
        {
          ansaettelsesforholdId: 'af-1',
          ansaettelsesforholdNavn: 'Arbejdssted 1',
          sfggSourceLabel: 'Manuelt angivet',
          sfggSourceKind: 'manuel',
          sfggDayBasis: 'arbejdsdage',
          sfggIntroText: 'Sygeferiegodtgørelse beregnes på baggrund af en manuelt angivet sats.',
          sfggReferenceperiodeAuthorityText: null,
          sfggDirectRateLabel: null,
          sfggFirstTafDayExcludedText: null,
          sfggAfterEmployerSickPayText: null,
          sfggLovbestemtFeriepengeNote: null,
          foerstEfterSygeloen: false,
          sygeloenFratrukket: false,
          sfggAfkortninger: [],
          segments: [{
            ansaettelsesforholdId: 'af-1',
            ansaettelsesforholdNavn: 'Arbejdssted 1',
            fra: iso('2024-12-30'),
            til: iso('2025-01-03'),
            reguleringsindeks: null,
            satsOre: moneyOre(10000),
            agPensionPct: 0,
            antalDage: 4,
            feriepengekravOre: moneyOre(40000),
            beregnetSfggoereOre: moneyOre(40000),
            loenPlusLoen2PlusIkkePensLoenKroner: 0,
            feriepengeAfSygeloenOre: moneyOre(0),
            alleredeBetaltOre: moneyOre(0),
          }],
          perYear: [
            { year: 2024, amountOre: moneyOre(20000) },
            { year: 2025, amountOre: moneyOre(20000) },
          ],
          feriepengekravTotalOre: moneyOre(40000),
          totalOre: moneyOre(40000),
          alleredeBetaltOre: moneyOre(0),
          sfggVisningsperiode: [{ fra: iso('2024-12-30'), til: iso('2025-01-03') }],
          sfggReferenceperiode: null,
          sfggReguleringsdatoForReference: null,
          sfggReferencesats: { status: 'ok', value: moneyOre(10000) },
          sfggReferencesatsFormula: null,
          feriepengeModtagetFormula: null,
          capReachedDate: null,
        },
        {
          ansaettelsesforholdId: 'af-2',
          ansaettelsesforholdNavn: 'Arbejdssted 2',
          sfggSourceLabel: 'Manuelt angivet',
          sfggSourceKind: 'manuel',
          sfggDayBasis: 'arbejdsdage',
          sfggIntroText: 'Sygeferiegodtgørelse beregnes i henhold til aftalegrundlaget.',
          sfggReferenceperiodeAuthorityText: null,
          sfggDirectRateLabel: null,
          sfggFirstTafDayExcludedText: null,
          sfggAfterEmployerSickPayText: null,
          sfggLovbestemtFeriepengeNote: null,
          foerstEfterSygeloen: false,
          sygeloenFratrukket: false,
          sfggAfkortninger: [{
            aarsag: 'ansaettelsesophoer',
            verbum: 'bortfaldt',
            dato: iso('2025-01-02'),
          }],
          segments: [{
            ansaettelsesforholdId: 'af-2',
            ansaettelsesforholdNavn: 'Arbejdssted 2',
            fra: iso('2024-12-30'),
            til: iso('2025-01-02'),
            reguleringsindeks: null,
            satsOre: moneyOre(20000),
            agPensionPct: 0,
            antalDage: 3,
            feriepengekravOre: moneyOre(60000),
            beregnetSfggoereOre: moneyOre(59900),
            loenPlusLoen2PlusIkkePensLoenKroner: 0,
            feriepengeAfSygeloenOre: moneyOre(0),
            alleredeBetaltOre: moneyOre(100),
          }],
          perYear: [
            { year: 2024, amountOre: moneyOre(39933) },
            { year: 2025, amountOre: moneyOre(19967) },
          ],
          feriepengekravTotalOre: moneyOre(60000),
          totalOre: moneyOre(59900),
          alleredeBetaltOre: moneyOre(100),
          sfggVisningsperiode: [{ fra: iso('2024-12-30'), til: iso('2025-01-02') }],
          sfggReferenceperiode: null,
          sfggReguleringsdatoForReference: null,
          sfggReferencesats: { status: 'ok', value: moneyOre(20000) },
          sfggReferencesatsFormula: null,
          feriepengeModtagetFormula: null,
          capReachedDate: null,
        },
      ],
      perYear: [
        { year: 2024, amountOre: moneyOre(59933) },
        { year: 2025, amountOre: moneyOre(39967) },
      ],
      firstExcludedDate: null,
    });
  });

  describe('fradrag for modtagne feriepenge ved flere SFGG-krav', () => {
    const juniLoen = (beloeb: number) => [{
      id: 'r', col0_maaned: '', col1_maaned: '', col0_uge: '', col1_uge: '',
      col0_dag: iso('2024-06-03'), col1_dag: iso('2024-06-28'),
      col2: asAmount(beloeb), col3: undefined, col4: undefined, col5: undefined,
    }];
    const manuelSfgg = (id: string, dagssats: number) => ({
      ...createSfggIngenRow(id),
      sfggBeregningskilde: 'Manuelt angivet' as const,
      sfggManuelDagssats: asAmount(dagssats),
    });
    const compute = (values: ErstatningsopgoerelseValues) => computeSygeferiegodtgoerelse({
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2024-01-01') },
      tafRanges: [{ fra: iso('2024-06-03'), til: iso('2024-06-28') }],
      tafRangesSidenSkaden: [{ fra: iso('2024-06-03'), til: iso('2024-06-28') }],
    });
    const fradragPerKrav = (values: ErstatningsopgoerelseValues) =>
      compute(values).perAnsaettelsesforhold.map((row) => row.feriepengeModtagetFormula?.totalOre ?? 0);

    it('fratrækker hvert kravs egne feriepenge og ikke de andre kravs', () => {
      const values = createErstatningsopgoerelseInitialValues();
      values.eoNummer = '2';
      values.beregnesUdFra = 'Angivet dagsløn';
      values.loenindkomstAnsaettelsesforhold = [
        createEmployment({ id: 'a', loenperiode: 'dag', indtaegtsoplysningerTableData: juniLoen(40000) }),
        createEmployment({ id: 'b' }),
      ];
      values.sfggAnsaettelsesforhold = [manuelSfgg('a', 500), manuelSfgg('b', 500)];

      const result = compute(values);
      expect(result.perAnsaettelsesforhold.map((row) => ({
        gross: row.feriepengekravTotalOre,
        deducted: row.feriepengeModtagetFormula?.totalOre ?? 0,
        net: row.totalOre,
      }))).toEqual([
        { gross: 1000000, deducted: 500000, net: 500000 },
        { gross: 1000000, deducted: 0, net: 1000000 },
      ]);
      expect(result.totalOre).toBe(1500000);
    });

    it('fordeler feriepenge fra en arbejdsgiver uden SFGG-krav én gang efter kravenes dagsbeløb', () => {
      const values = createErstatningsopgoerelseInitialValues();
      values.eoNummer = '2';
      values.beregnesUdFra = 'Angivet dagsløn';
      values.loenindkomstAnsaettelsesforhold = [
        createEmployment({ id: 'a' }),
        createEmployment({ id: 'b' }),
        createEmployment({ id: 'c', loenperiode: 'dag', indtaegtsoplysningerTableData: juniLoen(40000) }),
      ];
      values.sfggAnsaettelsesforhold = [manuelSfgg('a', 500), manuelSfgg('b', 1000), createSfggIngenRow('c')];

      const [a = 0, b = 0] = fradragPerKrav(values);
      expect(a + b).toBe(500000);
      expect(Math.abs(b - 2 * a)).toBeLessThanOrEqual(60);
    });

    it('lader ét enkelt krav fratrække feriepenge fra alle arbejdsgivere som hidtil', () => {
      const values = createErstatningsopgoerelseInitialValues();
      values.eoNummer = '2';
      values.beregnesUdFra = 'Angivet dagsløn';
      values.loenindkomstAnsaettelsesforhold = [
        createEmployment({ id: 'a', loenperiode: 'dag', indtaegtsoplysningerTableData: juniLoen(20000) }),
        createEmployment({ id: 'c', loenperiode: 'dag', indtaegtsoplysningerTableData: juniLoen(20000) }),
      ];
      values.sfggAnsaettelsesforhold = [manuelSfgg('a', 500), createSfggIngenRow('c')];

      expect(fradragPerKrav(values)).toEqual([500000]);
    });
  });
});
