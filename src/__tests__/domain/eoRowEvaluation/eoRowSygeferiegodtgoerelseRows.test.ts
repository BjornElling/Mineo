import { moneyOre } from '../../../domain/money/money';
import { medSatstabelFraFasteSatser } from '../../utils/loenindkomstSatsTabelTestSupport';
import { buildEoSygeferiegodtgoerelseRows } from '../../../domain/eoRowEvaluation/eoRowSygeferiegodtgoerelseRows';
import * as loenudviklingBeregningModule from '../../../domain/erstatningsopgoerelse/engines/loenudviklingBeregning';
import { computeEoSnapshot } from '../../../domain/erstatningsopgoerelse/snapshot/eoSnapshot';
import { buildReguleringsbevis } from '../../../domain/erstatningsopgoerelse/engines/regulering/reguleringsbevis';
import * as systemIssueReporterModule from '../../../utils/systemIssueReporter';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { TAF_BEREGNES_SOM } from '../../../domain/erstatningsopgoerelse/helpers/tafBeregningsenhed';
import type { LoenudviklingModel } from '../../../domain/erstatningsopgoerelse/shared/eoTypes';
import { sfggReguleringOpslagFraSegmenter } from '../../utils/sfggTestSupport';
import { STAMDATA_INITIAL_VALUES } from '../../../domain/stamdata/stamdataInitialValues';
import type { ErstatningsopgoerelseValues, StamdataValues } from '../../../schemas/formSchemas';
import { toISODateString, type ISODateString } from '../../../types/branded';
import { eoEmploymentFields } from '../../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';

const asAmount = (value: number) => ({ kind: 'number' as const, value });

const createValues = (): ErstatningsopgoerelseValues => ({
  ...createErstatningsopgoerelseInitialValues(),
  loenindkomstAnsaettelsesforhold: [
    {
      ...createDefaultLoenindkomstAnsaettelsesforhold(), arbejdsgiver: 'Privat',
      navnPaaArbejdssted: 'Arbejdssted 1',
    },
  ],
});

const buildRows = (
  values: ReturnType<typeof createValues>,
  stamdata: Partial<StamdataValues>
) => {
  const snapshotValues = medSatstabelFraFasteSatser(structuredClone(values));
  const tafFra = snapshotValues.tafPerioder
    .map((row) => row.fra)
    .find((value): value is ISODateString => value !== undefined);
  const tafTil = [...snapshotValues.tafPerioder]
    .reverse()
    .map((row) => row.til)
    .find((value): value is ISODateString => value !== undefined);
  snapshotValues.vedroererPeriodeFra ??= tafFra ?? toISODateString('2024-01-01');
  snapshotValues.vedroererPeriodeTil ??= tafTil ?? toISODateString('2024-01-31');
  snapshotValues.tafBeregningsperiodeFra ??= toISODateString('2024-01-01');
  snapshotValues.tafBeregningsperiodeTil ??= toISODateString('2024-01-31');
  if (snapshotValues.beregnesUdFra === 'Angivet dagsløn' && snapshotValues.dagsloenenUdgoer === undefined) {
    snapshotValues.dagsloenenUdgoer = { kind: 'number', value: 100 };
  }
  if (snapshotValues.beregnesUdFra === 'Angivet månedsløn' && snapshotValues.maanedsloenenUdgoer === undefined) {
    snapshotValues.maanedsloenenUdgoer = { kind: 'number', value: 10000 };
  }
  if (snapshotValues.beregnesUdFra === 'Angivet dagsløn' || snapshotValues.beregnesUdFra === 'Angivet månedsløn') {
    snapshotValues.eoAngivetLoenLoenudvikling.loenudviklingBeregningsgrundlag ??= 'Ingen';
  }
  if ((snapshotValues.tafPerioder?.length ?? 0) === 0) {
    snapshotValues.tafPerioder = [{
      id: 'taf-1',
      fra: toISODateString('2024-01-01'),
      til: toISODateString('2024-01-31'),
      tilstand: 'uarbejdsdygtig',
      loseFeriedage: undefined,
    }];
  }
  const stamdataValues = {
    ...structuredClone(STAMDATA_INITIAL_VALUES),
    ...stamdata,
  };
  const snapshot = computeEoSnapshot({
    revision: 'test-eoRowSygeferiegodtgoerelseRows',
    stamdataValues,
    eoValues: snapshotValues,
  });

  return buildEoSygeferiegodtgoerelseRows(
    values,
    stamdataValues,
    snapshot.data?.canonicalOutput,
    snapshot.data?.pdfModel
  );
};

describe('buildEoSygeferiegodtgoerelseRows', () => {
  it('viser en almindelig fejl-række når beregningsgrundlag ikke er valgt', () => {
    const values = createValues();
    values.sfggAnsaettelsesforhold = [];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual([
      {
        id: `sfgg.beregningskilde.${values.loenindkomstAnsaettelsesforhold[0].id}`,
        label: 'Sygeferiegodtgørelse beregnes ud fra',
        displayValue: 'Intet valgt',
        status: 'error',
        message: 'Intet valgt',
      },
    ]);
  });

  it('viser seksmåneders-advarslen i kontrollen når SFGG løber mere end 6 måneder efter sidste lønindkomst', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.kravPaaTabtArbejdsfortjeneste = 'Ja';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.tafBeregningsperiodeFra = toISODateString('2024-01-01');
    values.tafBeregningsperiodeTil = toISODateString('2024-09-30');
    values.tafPerioder = [{
      id: 'taf-1',
      fra: toISODateString('2024-01-01'),
      til: toISODateString('2024-09-30'),
      tilstand: 'uarbejdsdygtig',
      loseFeriedage: undefined,
    }];
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      feriePct: 12.5,
      loenperiode: 'maaned',
      // Sidste lønindkomst i januar; SFGG-segmenterne løber til september → mere end 6 mdr. efter.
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
    };
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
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

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    const warningRow = rows.find(
      (row) => row.id === `sfgg.advarsel.seksmaaneder.${values.loenindkomstAnsaettelsesforhold[0].id}`
    );
    expect(warningRow?.status).toBe('warning');
    // Samme tekst som på kortet; linket fører til togglen «Opsagt fra stillingen».
    expect(warningRow?.message).toBe(
      "Der er ikke registreret løn fra Arbejdssted 1 efter 31-01-2024. Er skadelidte opsagt, angives det under 'Opsagt fra stillingen' – retten til sygeferiegodtgørelse ophører da."
    );
    expect(warningRow?.focusTarget).toEqual({
      kind: 'fieldAddress',
      address: eoEmploymentFields.ansaettelsesforholdOphoert.bind(values.loenindkomstAnsaettelsesforhold[0].id).address,
    });
  });

  it('udelader SFGG-fejlrækker for ansættelsesforhold hvor skadelidte ikke var ansat på skadestidspunktet', () => {
    const values = createValues();
    values.kravPaaTabtArbejdsfortjeneste = 'Ja';
    values.loenindkomstAnsaettelsesforhold = [
      {
        ...createDefaultLoenindkomstAnsaettelsesforhold(), arbejdsgiver: 'Privat',
        id: 'af-ikke-aktiv-1',
        navnPaaArbejdssted: 'Tidligere arbejde 1',
        ansatPaaSkadestidspunktet: false,
      },
      {
        ...createDefaultLoenindkomstAnsaettelsesforhold(), arbejdsgiver: 'Privat',
        id: 'af-ikke-aktiv-2',
        navnPaaArbejdssted: 'Tidligere arbejde 2',
        ansatPaaSkadestidspunktet: false,
      },
    ];
    values.sfggAnsaettelsesforhold = [];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows.filter((row) => row.id.startsWith('sfgg.beregningskilde.'))).toEqual([]);
  });

  it('viser bemærkning og fejl på sfggSatsvalg ved differentieret direkte SFGG-sats', () => {
    const values = createValues();
    values.tafBeregningsperiodeFra = toISODateString('2014-06-01');
    values.tafBeregningsperiodeTil = toISODateString('2014-06-30');
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'bygningsoverenskomsten',
      feriePct: 1, retTilSjetteFerieuge: 'Nej',
      loenudviklingBeregningsgrundlag: 'Overenskomst',
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Overenskomst',
        sfggManuelDagssats: undefined,
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    const buildLoenudviklingBeregningSpy = vi.spyOn(loenudviklingBeregningModule, 'buildLoenudviklingBeregning');

    try {
      const rows = buildRows(values, {
        journalnr: undefined,
        skadestype: 'Arbejdsulykke',
        skadedato: toISODateString('2014-12-31'),
      });

      expect(buildLoenudviklingBeregningSpy).not.toHaveBeenCalled();
      expect(rows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: `sfgg.satsvalg.${values.loenindkomstAnsaettelsesforhold[0].id}`,
            label: 'Uddannelse og arbejdssted',
            displayValue: 'Intet valgt',
            status: 'error',
            message: 'Intet valgt',
          }),
        ])
      );
      expect(rows.find((row) => row.id === `sfgg.bemaerkningFoer2015.${values.loenindkomstAnsaettelsesforhold[0].id}`)).toBeUndefined();
      expect(rows).not.toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: `sfgg.overenskomstensReferenceperiode.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          }),
        ])
      );
    } finally {
      buildLoenudviklingBeregningSpy.mockRestore();
    }
  });

  it('viser valgt overenskomstnavn som separat kontrol-række ved overenskomstbaseret SFGG', () => {
    const values = createValues();
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      indtaegtsoplysningerTableData: [],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.overenskomst.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Overenskomst (angivet ovenfor)',
          displayValue: 'Bygge-/anlægsoverenskomsten',
          status: 'ok',
        }),
      ])
    );
  });

  it('viser overenskomstens referenceperiode som separat kontrol-række ved overenskomstbaseret SFGG', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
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
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: toISODateString('2023-12-01'),
        sfggReferenceperiodeTil: toISODateString('2023-12-31'),
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-15'),
        til: toISODateString('2024-01-15'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.beregningskilde.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Sygeferiegodtgørelse beregnes ud fra',
          displayValue: 'Overenskomst',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.overenskomstensReferenceperiode.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Overenskomstens referenceperiode',
          displayValue: 'Følger ferieloven (4 uger)',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.foerstEfterSygeloen.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Først sygeferiegodtgørelse efter ophør af sygeløn',
          displayValue: 'Nej',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.beregnesFra.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'SFGG beregnes fra',
          displayValue: 'Første sygedag',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.varighedsbegraenset.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Varighedsbegrænset',
          displayValue: 'Nej',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.periode.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Periode',
          displayValue: '15-01-2024 - 15-01-2024',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.referenceperiodeantal.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Antal arbejdsdage (21 hverdage - 2 SH-dage) =',
          displayValue: '19 arbejdsdage',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.referencesats.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Referencesats (10.000,00 x 12,5 % / 19 arbejdsdage) =',
          displayValue: '65,79 kr./arbejdsdag',
          status: 'ok',
        }),
        expect.objectContaining({
          // KL's overenskomst: der beregnes ikke pension af ferieydelser, så pensionen nævnes ikke.
          id: `sfgg.eftertabel.feriepengeHvisIkkeSkade.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Feriepenge, hvis skaden ikke var sket',
          displayValue: '65,79',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.eftertabel.feriepengeModtaget.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Feriepenge modtaget i perioden',
          displayValue: '0,00',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.eftertabel.alleredeBetalt.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Allerede betalt sygeferiegodtgørelse i perioden',
          displayValue: '0,00',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.eftertabel.beregnet.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Beregnet sygeferiegodtgørelse',
          displayValue: '65,79',
          status: 'ok',
        }),
      ])
    );

    const periodeIndex = rows.findIndex((row) => row.id === `sfgg.periode.${values.loenindkomstAnsaettelsesforhold[0].id}`);
    const referencesatsIndex = rows.findIndex((row) => row.id === `sfgg.referencesats.${values.loenindkomstAnsaettelsesforhold[0].id}`);
    expect(periodeIndex).toBeGreaterThanOrEqual(0);
    expect(referencesatsIndex).toBeGreaterThan(periodeIndex);
  });

  it('viser ikke SH-dage i kontrol-label når referenceperioden opgøres på kalenderdage', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet månedsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Ferieloven',
        sfggReferenceperiodeFra: toISODateString('2024-01-01'),
        sfggReferenceperiodeTil: toISODateString('2024-01-31'),
        sfggReferenceperiodeFravaersdageUdenLoen: 1,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-02-01'),
        til: toISODateString('2024-02-01'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.referenceperiodeantal.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Antal kalenderdage i perioden (31 kalenderdage - 1 fraværsdage u. løn) =',
          displayValue: '30 kalenderdage',
          status: 'ok',
        }),
      ])
    );
    expect(rows.some((row) => row.id === `sfgg.referenceperiodeantal.${values.loenindkomstAnsaettelsesforhold[0].id}` && row.label.includes('SH-dage'))).toBe(false);
  });

  it('viser anden sygedag og flere clampede SFGG-perioder når første TAF-dag er undtaget', () => {
    const values = createValues();
    values.eoNummer = '1';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: { kind: 'number', value: 100 },
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-15'),
        til: toISODateString('2024-01-16'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
      {
        id: 'taf-2',
        fra: toISODateString('2024-01-20'),
        til: toISODateString('2024-01-21'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.beregnesFra.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'SFGG beregnes fra',
          displayValue: 'Anden sygedag',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.periode.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Perioder',
          displayValue: '16-01-2024 - 16-01-2024\n20-01-2024 - 21-01-2024',
          status: 'ok',
        }),
      ])
    );
  });

  it('viser Ingen for SFGG-perioden i kontrol når der ikke er nogen periode med sygeferiegodtgørelse', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: { kind: 'number', value: 100 },
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Ja',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-15'),
        til: toISODateString('2024-01-16'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows.find((row) => row.id === `sfgg.periode.${values.loenindkomstAnsaettelsesforhold[0].id}`)).toEqual(
      expect.objectContaining({
        label: 'Perioder',
        displayValue: 'Ingen',
        status: 'ok',
      })
    );
  });

  it('viser fejl på beregningskilden når overenskomst-ID ikke kan slås op', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'ukendt-overenskomst-id',
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.beregningskilde.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          displayValue: 'Overenskomst',
          status: 'error',
          message: 'Ukendt overenskomst-ID',
        }),
      ])
    );
  });

  it('viser fejl-række når overenskomst ikke er valgt ovenfor og skjuler efterfølgende SFGG-rækker', () => {
    const values = createValues();
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: false,
      overenskomstId: undefined,
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: toISODateString('2023-12-01'),
        sfggReferenceperiodeTil: toISODateString('2023-12-31'),
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.beregningskilde.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          displayValue: 'Overenskomst',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.overenskomst.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Overenskomst (angivet ovenfor)',
          displayValue: 'Ingen overenskomst valgt',
          status: 'error',
          message: 'Ingen overenskomst valgt',
        }),
      ])
    );
    expect(rows.find((row) => row.id === `sfgg.foerstEfterSygeloen.${values.loenindkomstAnsaettelsesforhold[0].id}`)).toBeUndefined();
    expect(rows.find((row) => row.id === `sfgg.referenceperiode.${values.loenindkomstAnsaettelsesforhold[0].id}`)).toBeUndefined();
    expect(rows.find((row) => row.id === `sfgg.referencesats.${values.loenindkomstAnsaettelsesforhold[0].id}`)).toBeUndefined();
  });

  it('viser dagssats-fejl ved manuelt angivet SFGG uden dagssats', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Manuelt angivet',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggManuelDagssats: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-15'),
        til: toISODateString('2024-01-15'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.dagssats.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Dagssats',
          status: 'error',
          message: "'Dagssats for sygeferiegodtgørelse' er ikke angivet",
        }),
      ])
    );
  });

  it('viser dagssats-fejl også uden TAF-perioder når manuel dagssats mangler', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Manuelt angivet',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggManuelDagssats: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.dagssats.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Dagssats',
          status: 'error',
          message: "'Dagssats for sygeferiegodtgørelse' er ikke angivet",
        }),
      ])
    );
  });

  it('viser Ja når manuelt angivet SFGG først beregnes efter ophør af sygeløn', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-dec-2023',
        col0_maaned: '12',
        col1_maaned: '2023',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Manuelt angivet',
        sfggReferenceperiodeFra: toISODateString('2023-12-01'),
        sfggReferenceperiodeTil: toISODateString('2023-12-31'),
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggManuelDagssats: { kind: 'number', value: 100 },
        sfggManuelFoerstEfterSygeloen: 'Ja',
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-15'),
        til: toISODateString('2024-01-15'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.foerstEfterSygeloen.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Først sygeferiegodtgørelse efter ophør af sygeløn',
          displayValue: 'Ja',
          status: 'ok',
        }),
      ])
    );
    expect(rows).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: 'Forklaring',
          displayValue: 'Der beregnes først sygeferiegodtgørelse efter ophør af arbejdsgiverbetalt sygeløn.',
        }),
      ])
    );
  });

  it('viser ikke særskilt overenskomstforklaring om sygeløn i kontrol når reglen allerede er markeret som Ja', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Beregningsperiode';
    values.tafBeregningsperiodeFra = toISODateString('2024-01-01');
    values.tafBeregningsperiodeTil = toISODateString('2024-01-31');
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      feriePct: 1, retTilSjetteFerieuge: 'Nej',
      loenudviklingBeregningsgrundlag: 'Overenskomst',
      indtaegtsoplysningerTableData: [{
        id: 'loen-jan-2024',
        col0_maaned: '1',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: 'Ufaglaert-Koebenhavn',
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-29'),
        til: toISODateString('2024-02-06'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.foerstEfterSygeloen.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Først sygeferiegodtgørelse efter ophør af sygeløn',
          displayValue: 'Ja',
          status: 'ok',
        }),
      ])
    );
    expect(rows).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: 'Forklaring',
          displayValue: 'I medfør af overenskomsten beregnes ikke sygeferiegodtgørelse på dage, hvor der betales sygeløn.',
        }),
      ])
    );
  });

  it('viser Nej for sygelønsreglen i kontrol når SFGG beregnes efter ferieloven selv om lønudviklingen følger overenskomst', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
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
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Ferieloven',
        sfggReferenceperiodeFra: toISODateString('2023-12-01'),
        sfggReferenceperiodeTil: toISODateString('2023-12-31'),
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggManuelDagssats: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-29'),
        til: toISODateString('2024-02-06'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.foerstEfterSygeloen.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Først sygeferiegodtgørelse efter ophør af sygeløn',
          displayValue: 'Nej',
          status: 'ok',
        }),
      ])
    );
  });

  it('viser Ansættelsesforholdet ophørt som Nej i kontrol når ansættelsen ikke er ophørt', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: { kind: 'number', value: 100 },
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-15'),
        til: toISODateString('2024-01-15'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.ansaettelsesforholdOphoert.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Ansættelsesforholdet ophørt',
          displayValue: 'Nej',
          status: 'ok',
        }),
      ])
    );
  });

  it('viser Ansættelsesforholdet ophørt som dato og uden ophørsforklaring i kontrol når ansættelsen er ophørt', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      ansaettelsesforholdOphoert: true,
      sidsteArbejdsdag: toISODateString('2024-02-15'),
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: { kind: 'number', value: 100 },
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-15'),
        til: toISODateString('2024-03-15'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.ansaettelsesforholdOphoert.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Ansættelsesforholdet ophørt',
          displayValue: '15-02-2024',
          status: 'ok',
        }),
      ])
    );
    expect(rows).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: 'Forklaring',
          displayValue: 'Retten til sygeferiegodtgørelse bortfaldt den 15-02-2024 som følge af ansættelsesforholdets ophør.',
        }),
      ])
    );
  });

  it('viser ikke 4-måneders-tabellen i kontrol', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: { kind: 'number', value: 100 },
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-26'),
        til: toISODateString('2024-12-31'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2014-01-01'),
    });

    expect(rows.find((row) => row.label === '4-månedersgrænse')).toBeUndefined();
    expect(rows.find((row) => row.id === `sfgg.varighedsbegraenset.${values.loenindkomstAnsaettelsesforhold[0].id}`)).toEqual(
      expect.objectContaining({
        label: 'Varighedsbegrænset',
        displayValue: '4 måneder',
        status: 'ok',
      })
    );
  });

  it('viser ikke præ-2015-bemærkningen om at samtlige TAF-perioder skal være indtastet i kontrol', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: { kind: 'number', value: 100 },
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-26'),
        til: toISODateString('2024-12-31'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2014-01-01'),
    });

    expect(rows).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: 'Bemærk',
        }),
      ])
    );
    expect(rows).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          displayValue: expect.stringContaining('samtlige TAF-perioder'),
        }),
      ])
    );
  });

  it('viser kalenderdage i referencesatsen når referenceperiode-sporet bruges og TAF beregnes som måneder', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet månedsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-dec-2023',
        col0_maaned: '12',
        col1_maaned: '2023',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Ferieloven',
        sfggReferenceperiodeFra: toISODateString('2023-12-01'),
        sfggReferenceperiodeTil: toISODateString('2023-12-31'),
        sfggReferenceperiodeFravaersdageUdenLoen: 1,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-15'),
        til: toISODateString('2024-01-15'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.referenceperiodeantal.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Antal kalenderdage i perioden (31 kalenderdage - 1 fraværsdage u. løn) =',
          displayValue: '30 kalenderdage',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.referencesats.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Referencesats (10.000,00 x 12,5 % / 30 kalenderdage) =',
          displayValue: '41,67 kr./dag',
          status: 'ok',
        }),
      ])
    );
  });

  it('viser fortsat arbejdsdage i SFGG-tabellen for manuelt angivet dagssats selv når TAF beregnes som måneder', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet månedsløn';
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: { kind: 'number', value: 100 },
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: undefined,
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-29'),
        til: toISODateString('2024-02-04'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.referencesats.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Referencesats',
          displayValue: '100,00 kr./arbejdsdag',
          status: 'ok',
        }),
      ])
    );
    const tableRow = rows.find((row) => row.id === `sfgg.tabel.${values.loenindkomstAnsaettelsesforhold[0].id}`);
    expect(tableRow?.displayValue).toContain('Fra-dato | Til-dato | Feriepenge-sats | AG-pension | Antal arbejdsdage | Samlet');
    expect(tableRow?.displayValue).toContain('29-01-2024 | 04-02-2024 | 100,00 | + 0 % | 5 | 500,00');
  });

  it('viser reguleringsindeks i SFGG-tabellen ved overenskomstbaseret referencesats og splitter ved reguleringsdato', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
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
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: toISODateString('2023-12-01'),
        sfggReferenceperiodeTil: toISODateString('2023-12-31'),
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-02-26'),
        til: toISODateString('2024-03-05'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];
    const buildLoenudviklingBeregningSpy = vi
      .spyOn(loenudviklingBeregningModule, 'buildLoenudviklingBeregning')
      .mockImplementation(() => {
        const model: LoenudviklingModel = {
          loenudviklingLabel: 'Overenskomst',
          loenudviklingTotal: { status: 'ok', value: moneyOre(0) },
          beregningsenhed: TAF_BEREGNES_SOM.ARBEJDSDAGE,
          beregnedeSegmenter: [],
          perAnsaettelse: [
            {
              ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
              ansaettelsesforholdNavn: values.loenindkomstAnsaettelsesforhold[0].navnPaaArbejdssted ?? '',
              loenudviklingLabel: 'Overenskomst',
              loenudviklingTotal: { status: 'ok', value: moneyOre(0) },
              beregnedeSegmenter: [
                {
                  kind: 'arbejdsdage',
                  fra: toISODateString('2024-02-26'),
                  til: toISODateString('2024-02-29'),
                  arbejdsdage: 4,
                  dagsloenOre: moneyOre(0),
                  deltaPct: 0,
                  regulering: buildReguleringsbevis(100, 100, { kind: 'indeks' }),
                  amountOre: moneyOre(0),
                },
                {
                  kind: 'arbejdsdage',
                  fra: toISODateString('2024-03-01'),
                  til: toISODateString('2024-03-05'),
                  arbejdsdage: 3,
                  dagsloenOre: moneyOre(0),
                  deltaPct: 5.03,
                  regulering: buildReguleringsbevis(100, 105.03, { kind: 'indeks' }),
                  amountOre: moneyOre(0),
                },
              ],
            },
          ],
        };
        const segmenter = model.perAnsaettelse[0]?.beregnedeSegmenter ?? [];
        return {
          model,
          reguleringOpslag: {
            perAnsaettelse: new Map([[values.loenindkomstAnsaettelsesforhold[0].id, sfggReguleringOpslagFraSegmenter(
              segmenter, { dato: toISODateString('2023-12-31'), deltaPct: 0 }
            )]]),
            faelles: null,
          },
        };
      });

    try {
      const rows = buildRows(values, {
        journalnr: undefined,
        skadestype: 'Arbejdsulykke',
        skadedato: toISODateString('2024-01-01'),
      });

      const tableRow = rows.find((row) => row.id === `sfgg.tabel.${values.loenindkomstAnsaettelsesforhold[0].id}`);
      expect(tableRow).toEqual(
        expect.objectContaining({
          id: `sfgg.tabel.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'SFGG-beregning',
          status: 'ok',
        })
      );
      expect(tableRow?.displayValue).toContain('Fra-dato | Til-dato | Indeks | Feriepenge-sats | AG-pension | Antal arbejdsdage | Samlet');
      expect(tableRow?.displayValue).toContain('26-02-2024 | 29-02-2024 | 100,00 | 65,79 |');
      expect(tableRow?.displayValue).toContain('01-03-2024 | 05-03-2024 | 105,03 | 69,10 |');
      expect(tableRow?.displayValue).toContain('I alt |  |  |  |  | ');
    } finally {
      buildLoenudviklingBeregningSpy.mockRestore();
    }
  });

  it('viser reguleringsindeks i SFGG-tabellen med reel beregningsperiode-model', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Beregningsperiode';
    values.tafBeregningsperiodeFra = toISODateString('2023-12-01');
    values.tafBeregningsperiodeTil = toISODateString('2023-12-31');
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'industriens-overenskomst',
      feriePct: 2.95, retTilSjetteFerieuge: 'Ja',
      // Reguleringsindekset i facitet er regnet MED Store Bededagstillægget, som nu kræver et
      // eksplicit tilvalg (indskudte-loentillaeg-contract.md §2a).
      beregnStoreBededagstillaeg: true,
      loenudviklingBeregningsgrundlag: 'Overenskomst',
      indtaegtsoplysningerTableData: [{
        id: 'loen-dec-2023',
        col0_maaned: '12',
        col1_maaned: '2023',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: { kind: 'number', value: 2666.28 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: toISODateString('2023-12-01'),
        sfggReferenceperiodeTil: toISODateString('2023-12-31'),
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-02-26'),
        til: toISODateString('2024-03-05'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    const tableRow = rows.find((row) => row.id === `sfgg.tabel.${values.loenindkomstAnsaettelsesforhold[0].id}`);
    expect(tableRow?.displayValue).toContain('Fra-dato | Til-dato | Indeks | Feriepenge-sats | AG-pension | Antal kalenderdage | Samlet');
    // SFGG-satsen beregnes med de lovbestemte 12,5 %, ikke kortets 16,95 % (ferietillæg 2,95 % og ret til 6. ferieuge).
    expect(tableRow?.displayValue).toContain('26-02-2024 | 29-02-2024 | 100,36 | 10,79 | + 10 % | 4 | 47,48');
    expect(tableRow?.displayValue).toContain('01-03-2024 | 05-03-2024 | 105,46 | 11,34 | + 10 % | 5 | 62,37');
  });

  it('viser arbejdsdags-SFGG med kalenderdagsstart efter årsskifte i kontroltabellen når 1. januar ikke er arbejdsdag', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Beregningsperiode';
    values.tafBeregningsperiodeFra = toISODateString('2024-12-01');
    values.tafBeregningsperiodeTil = toISODateString('2024-12-31');
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      feriePct: 1, retTilSjetteFerieuge: 'Nej',
      loenudviklingBeregningsgrundlag: 'Overenskomst',
      indtaegtsoplysningerTableData: [{
        id: 'loen-dec-2024',
        col0_maaned: '12',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: 'Ufaglaert-Koebenhavn',
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-12-30'),
        til: toISODateString('2025-01-03'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    const tableRow = rows.find((row) => row.id === `sfgg.tabel.${values.loenindkomstAnsaettelsesforhold[0].id}`);
    expect(tableRow?.displayValue).toContain('Fra-dato | Til-dato | Feriepenge-sats | AG-pension | Antal arbejdsdage | Samlet');
    expect(tableRow?.displayValue).toContain('01-01-2025 | 03-01-2025 |');
    expect(tableRow?.displayValue).not.toContain('02-01-2025 | 03-01-2025 |');
  });

  it('viser referencesats som overenskomstfastsat ved direkte overenskomstsats uden referenceperiode', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'bygningsoverenskomsten',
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
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: 'Faglaert-Koebenhavn',
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-15'),
        til: toISODateString('2024-01-15'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows.find((row) => row.id === `sfgg.referencesats.${values.loenindkomstAnsaettelsesforhold[0].id}`)).toEqual(
      expect.objectContaining({
        id: `sfgg.referencesats.${values.loenindkomstAnsaettelsesforhold[0].id}`,
        label: 'Referencesats',
        displayValue: 'Fastsættes i overenskomsten',
        status: 'ok',
      })
    );
    expect(rows.find((row) => row.id === `sfgg.referenceperiode.${values.loenindkomstAnsaettelsesforhold[0].id}`)).toBeUndefined();
    expect(rows.find((row) => row.id === `sfgg.referenceperiodeantal.${values.loenindkomstAnsaettelsesforhold[0].id}`)).toBeUndefined();
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.satsvalg.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          status: 'ok',
        }),
      ])
    );
  });

  it('viser SFGG-tabel for Transportoverenskomsten (ATL) ved direkte overenskomstsats', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'transportoverenskomsten-atl',
      feriePct: 12.5,
      loenudviklingBeregningsgrundlag: 'Overenskomst',
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: 'Faglaert-Provinsen',
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-26'),
        til: toISODateString('2024-03-05'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.tabel.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'SFGG-beregning',
          displayValue: expect.stringContaining('26-01-2024 | 29-02-2024 | 146,20 |'),
        }),
      ])
    );
  });

  it('viser fejl når direkte overenskomstsats ikke kan fastsættes i TAF-perioden', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'transportoverenskomsten-atl',
      feriePct: 12.5,
      loenudviklingBeregningsgrundlag: 'Overenskomst',
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2010-01-04'),
        til: toISODateString('2010-01-05'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2010-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.referencesats.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Referencesats',
          displayValue: 'Fastsættes i overenskomsten',
          status: 'ok',
        }),
        expect.objectContaining({
          id: `sfgg.dagssats.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Dagssats',
          status: 'error',
          message: 'Dagssats kunne ikke fastsættes for den valgte overenskomst i TAF-perioden',
        }),
      ])
    );
    expect(rows.find((row) => row.id === `sfgg.tabel.${values.loenindkomstAnsaettelsesforhold[0].id}`)).toBeUndefined();
  });

  it('viser fejl når direkte overenskomstsats kun mangler i en del af TAF-perioden', () => {
    // Transportoverenskomsten (ATL) har satser fra 01-03-2011. Dagene før må ikke falde ud af kravet uden
    // besked; det spærrer som når hele perioden mangler sats.
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'transportoverenskomsten-atl',
      feriePct: 12.5,
      loenudviklingBeregningsgrundlag: 'Overenskomst',
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2011-02-21'),
        til: toISODateString('2011-03-04'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2011-02-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.dagssats.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          status: 'error',
          message: 'Dagssats kunne ikke fastsættes for den valgte overenskomst i TAF-perioden',
        }),
      ])
    );
  });

  it('viser satsvalg-fejlen som blokerende rod-årsag ved differentieret direkte overenskomstsats uden satsvalg', () => {
    // Manglende satsvalg for en differentieret direkte overenskomstsats er en blokerende
    // valideringsfejl ("Satsvalg mangler"), så den autoritative beregning standses (snapshot.data
    // = null). EO-kontrol viser derfor satsvalg-fejlrækken (den handlingsanvisende rod-årsag), mens
    // den tidligere afledte "Dagssats kunne ikke fastsættes"-række ikke længere produceres – den
    // forudsatte et beregnet SFGG-resultat, som blokeringen forhindrer. Jf. SFGG-fail-closed (4.13).
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'bygningsoverenskomsten',
      feriePct: 12.5,
      loenudviklingBeregningsgrundlag: 'Overenskomst',
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-04'),
        til: toISODateString('2024-01-05'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.satsvalg.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Uddannelse og arbejdssted',
          status: 'error',
          message: 'Intet valgt',
        }),
      ])
    );
    // Den afledte dagssats-række produceres ikke længere (beregningen er blokeret før SFGG-motoren).
    expect(rows.find((row) => row.id === `sfgg.dagssats.${values.loenindkomstAnsaettelsesforhold[0].id}`)).toBeUndefined();
  });

  it('fejler ikke hele SFGG-kontrol når lønudviklingsmodellen mangler beregningsgrundlag', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      harOverenskomst: true,
      overenskomstId: 'industriens-overenskomst',
      feriePct: 12.5,
      loenudviklingBeregningsgrundlag: undefined,
      indtaegtsoplysningerTableData: [{
        id: 'loen-dec-2023',
        col0_maaned: '12',
        col1_maaned: '2023',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Overenskomst',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-15'),
        til: toISODateString('2024-01-15'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const buildLoenudviklingBeregningSpy = vi
      .spyOn(loenudviklingBeregningModule, 'buildLoenudviklingBeregning')
      .mockImplementation(() => {
        throw new Error('Loenudvikling kan ikke beregnes: mangler beregningsgrundlag');
      });
    const reportSystemIssueSpy = vi
      .spyOn(systemIssueReporterModule, 'reportSystemIssue')
      .mockImplementation(() => {});

    try {
      expect(() =>
        buildRows(values, {
          journalnr: undefined,
          skadestype: 'Arbejdsulykke',
          skadedato: toISODateString('2024-01-01'),
        })
      ).not.toThrow();

      const rows = buildRows(values, {
        journalnr: undefined,
        skadestype: 'Arbejdsulykke',
        skadedato: toISODateString('2024-01-01'),
      });

      expect(rows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: `sfgg.beregningskilde.${values.loenindkomstAnsaettelsesforhold[0].id}`,
            displayValue: 'Overenskomst',
            status: 'ok',
          }),
        ])
      );
    } finally {
      reportSystemIssueSpy.mockRestore();
      buildLoenudviklingBeregningSpy.mockRestore();
    }
  });

  it('viser formel på feriepenge modtaget i perioden når der er lønindkomst i TAF-perioden', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      feriePct: 12.5,
      // Referenceperioden (december 2023) skal have løn – en periode uden løn giver ingen sats.
      indtaegtsoplysningerTableData: [{
        id: 'loen-dec-2023',
        col0_maaned: '12',
        col1_maaned: '2023',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: { kind: 'number', value: 10000 },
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
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Ferieloven',
        sfggReferenceperiodeFra: toISODateString('2023-12-01'),
        sfggReferenceperiodeTil: toISODateString('2023-12-31'),
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggAlleredeBetaltBeloeb: asAmount(0),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-15'),
        til: toISODateString('2024-01-15'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.eftertabel.feriepengeModtaget.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Feriepenge modtaget i perioden (+ AG-pension)',
        }),
      ])
    );
  });

  it("clamp'er beregnet sygeferiegodtgørelse til 0 når fradragene overstiger feriepengekravet", () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      feriePct: 12.5,
      // Referenceperioden (december 2023) skal have løn – en periode uden løn giver ingen sats.
      indtaegtsoplysningerTableData: [{
        id: 'loen-dec-2023',
        col0_maaned: '12',
        col1_maaned: '2023',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: { kind: 'number', value: 10000 },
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
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggBeregningskilde: 'Ferieloven',
        sfggReferenceperiodeFra: toISODateString('2023-12-01'),
        sfggReferenceperiodeTil: toISODateString('2023-12-31'),
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggAlleredeBetaltBeloeb: asAmount(100),
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-01-15'),
        til: toISODateString('2024-01-15'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: `sfgg.eftertabel.beregnet.${values.loenindkomstAnsaettelsesforhold[0].id}`,
          label: 'Beregnet sygeferiegodtgørelse',
          displayValue: '0,00',
          status: 'ok',
        }),
      ])
    );
  });

  it('viser ikke længere sygeferiegodtgørelse fordelt på år i kontrol', () => {
    const values = createValues();
    values.eoNummer = '2';
    values.beregnesUdFra = 'Angivet dagsløn';
    values.loenindkomstAnsaettelsesforhold[0] = {
      ...values.loenindkomstAnsaettelsesforhold[0],
      feriePct: 12.5,
      indtaegtsoplysningerTableData: [{
        id: 'loen-dec-2024',
        col0_maaned: '12',
        col1_maaned: '2024',
        col0_uge: '',
        col1_uge: '',
        col0_dag: undefined,
        col1_dag: undefined,
        col2: { kind: 'number', value: 10000 },
        col3: undefined,
        col4: undefined,
        col5: undefined,
      }],
    };
    values.sfggAnsaettelsesforhold = [
      {
        ansaettelsesforholdId: values.loenindkomstAnsaettelsesforhold[0].id,
        sfggBeregningskilde: 'Manuelt angivet',
        sfggManuelDagssats: { kind: 'number', value: 100 },
        sfggManuelBeloebIHenholdTil: undefined,
        sfggManuelFoerstEfterSygeloen: 'Nej',
        sfggReferenceperiodeFra: undefined,
        sfggReferenceperiodeTil: undefined,
        sfggReferenceperiodeFravaersdageUdenLoen: 0,
        sfggSatsvalg: undefined,
        sfggAlleredeBetaltBeloeb: undefined,
      },
    ];
    values.tafPerioder = [
      {
        id: 'taf-1',
        fra: toISODateString('2024-12-30'),
        til: toISODateString('2025-01-03'),
        tilstand: 'uarbejdsdygtig',
        loseFeriedage: undefined,
      },
    ];

    const rows = buildRows(values, {
      journalnr: undefined,
      skadestype: 'Arbejdsulykke',
      skadedato: toISODateString('2024-01-01'),
    });

    const yearRow = rows.find((row) => row.id === `sfgg.aarsfordeling.${values.loenindkomstAnsaettelsesforhold[0].id}`);
    expect(yearRow).toBeUndefined();
  });
});
