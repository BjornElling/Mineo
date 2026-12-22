import { buildEoIndkomstRows } from '../../../domain/eoRowEvaluation/eoRowIndkomstRows';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { resolveKildeReguleringsIntervalIso } from '../../../domain/erstatningsopgoerelse/helpers/reguleringKildeCoverage';
import { toISODateString } from '../../../types/branded';
import type { AmountValue } from '../../../schemas/amountExpressionSchema';
import {
  DEFAULT_EO_ROW_POLICY,
  __createTestEoRowPolicy,
} from '../../../settings/sourceSettings';

const iso = (value: string) => toISODateString(value);
const amount = (value: number): AmountValue => ({ kind: 'number', value });

const cloneInitialValues = () => ({
  ...createErstatningsopgoerelseInitialValues(),
  loenindkomstAnsaettelsesforhold: [createDefaultLoenindkomstAnsaettelsesforhold()],
});

describe('buildEoIndkomstRows regulering details', () => {
  it('opretter reguleringsdetaljer for statistik og markerer manglende reguleringsværdi på reguleringsdato', () => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.vedroererPeriodeFra = iso('2024-01-01');
    values.vedroererPeriodeTil = iso('2024-12-31');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2024-01-01'), til: iso('2024-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];

    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingBeregningsgrundlag = 'Statistik';
    af.loenudviklingStatistikModel = 'ILON12 (Danmarks Statistik)';

    const rows = buildEoIndkomstRows(values, iso('1900-01-01'));
    const prefix = `loenindkomst.${af.id}.regulering`;
    const reguleringsvaerdiRow = rows.find((row) => row.id === `${prefix}.reguleringsvaerdi`);
    const startRow = rows.find((row) => row.id === `${prefix}.startvaerdi`);
    const slutRow = rows.find((row) => row.id === `${prefix}.slutvaerdi`);

    expect(reguleringsvaerdiRow).toBeDefined();
    expect(startRow).toBeDefined();
    expect(slutRow).toBeDefined();
    expect(reguleringsvaerdiRow?.status).toBe('error');
    expect(reguleringsvaerdiRow?.message).toMatch(/^er ikke angivet/);
  });

  it('advarer gult – uden at spærre – når den manuelle tabel ikke er ændret i over et år', () => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.vedroererPeriodeFra = iso('2024-01-01');
    values.vedroererPeriodeTil = iso('2025-12-31');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2024-01-01'), til: iso('2025-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];

    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingBeregningsgrundlag = 'Manuelt angivet';
    af.loenudviklingManuelTableData = [
      {
        id: 'base',
        dato: toISODateString('2024-01-01'),
        grundloen: amount(100),
        feriepenge: undefined,
        shSoSats: undefined,
        fritvalg: undefined,
        agPension: undefined,
      },
    ];

    const rows = buildEoIndkomstRows(values, iso('2023-01-01'));
    const prefix = `loenindkomst.${af.id}.regulering`;
    const slutRow = rows.find((row) => row.id === `${prefix}.slutvaerdi`);
    const advarsel = rows.find((row) => row.id.startsWith(`${prefix}.manuelAdvarsel.udloeb.`));

    expect(slutRow?.status).toBe('ok');
    expect(advarsel?.status).toBe('warning');
    expect(advarsel?.summaryText).toBe(
      'Den manuelle lønudvikling har ingen ændringer efter 01-01-2023 – lønnen er regnet uændret frem til 31-12-2025'
    );
    expect(rows.some((row) => row.status === 'error')).toBe(false);
  });

  it('advarer ved præcis toleransegrænsen (< grænse er tilladt, = grænse er ikke)', () => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.vedroererPeriodeFra = iso('2024-01-01');
    values.vedroererPeriodeTil = iso('2025-07-01');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2024-01-01'), til: iso('2025-07-01'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];

    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingBeregningsgrundlag = 'Manuelt angivet';
    af.loenudviklingManuelTableData = [
      {
        id: 'base',
        dato: toISODateString('2024-01-02'),
        grundloen: amount(100),
        feriepenge: undefined,
        shSoSats: undefined,
        fritvalg: undefined,
        agPension: undefined,
      },
    ];

    const rows = buildEoIndkomstRows(values, iso('2024-01-01'));
    const prefix = `loenindkomst.${af.id}.regulering`;
    const slutRow = rows.find((row) => row.id === `${prefix}.slutvaerdi`);

    expect(slutRow?.status).toBe('ok');
    expect(rows.some((row) => row.id.startsWith(`${prefix}.manuelAdvarsel.udloeb.`))).toBe(true);
  });

  it('blokerer manglende startdækning også når allow=true', () => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.vedroererPeriodeFra = iso('2009-01-01');
    values.vedroererPeriodeTil = iso('2012-12-31');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2009-01-01'), til: iso('2012-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];

    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingBeregningsgrundlag = 'Overenskomst';
    af.overenskomstId = 'laerer-overenskomsten';
    af.offentligLoenType = 'Månedsløn';
    af.offentligLoenTrin = 31;
    af.offentligLoenGruppe = 2;

    const rowPolicy = __createTestEoRowPolicy({ allowReguleringMedOverenskomstDerIkkeDaekkerHelePerioden: true });
    const rows = buildEoIndkomstRows(values, iso('2009-01-01'), {}, rowPolicy);
    const prefix = `loenindkomst.${af.id}.regulering`;
    const startRow = rows.find((row) => row.id === `${prefix}.startvaerdi`);

    expect(startRow).toBeDefined();
    expect(startRow?.status).toBe('error');
    expect(startRow?.displayValue).toMatch(/^Nej \(først fra /);
  });

  it('klassificerer manglende overenskomstdækning som error når allow=false', () => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.vedroererPeriodeFra = iso('2009-01-01');
    values.vedroererPeriodeTil = iso('2012-12-31');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2009-01-01'), til: iso('2012-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];

    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingBeregningsgrundlag = 'Overenskomst';
    af.overenskomstId = 'laerer-overenskomsten';
    af.offentligLoenType = 'Månedsløn';
    af.offentligLoenTrin = 31;
    af.offentligLoenGruppe = 2;

    const rows = buildEoIndkomstRows(values, iso('2009-01-01'));
    const prefix = `loenindkomst.${af.id}.regulering`;
    const startRow = rows.find((row) => row.id === `${prefix}.startvaerdi`);

    expect(startRow).toBeDefined();
    expect(startRow?.status).toBe('error');
  });

  it('godtager en manuel tabel uden ændringer under grænsen uden advarsel', () => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.vedroererPeriodeFra = iso('2024-01-01');
    values.vedroererPeriodeTil = iso('2025-04-30');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2024-01-01'), til: iso('2025-04-30'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];

    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingBeregningsgrundlag = 'Manuelt angivet';
    af.loenudviklingManuelTableData = [
      {
        id: 'base',
        dato: toISODateString('2024-01-01'),
        grundloen: amount(100),
        feriepenge: undefined,
        shSoSats: undefined,
        fritvalg: undefined,
        agPension: undefined,
      },
    ];

    const rows = buildEoIndkomstRows(values, iso('2024-01-01'));
    const prefix = `loenindkomst.${af.id}.regulering`;
    const slutRow = rows.find((row) => row.id === `${prefix}.slutvaerdi`);

    expect(slutRow?.status).toBe('ok');
    expect(rows.some((row) => row.id.startsWith(`${prefix}.manuelAdvarsel.udloeb.`))).toBe(false);
  });

  it('godtager en kildeslutdato inden for grænsen før TAF-slut og spærrer ud over den', () => {
    const buildKrlValues = (tafTil: string) => {
      const values = cloneInitialValues();
      values.beregnesUdFra = 'Beregningsperiode';
      values.vedroererPeriodeFra = iso('2020-01-01');
      values.vedroererPeriodeTil = iso(tafTil);
      values.tafPerioder = [{ id: 'taf-1', fra: iso('2020-01-01'), til: iso(tafTil), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
      const af = values.loenindkomstAnsaettelsesforhold[0];
      af.loenudviklingBeregningsgrundlag = 'KRL satstabel';
      af.loenudviklingKRLSatstabel = 'KTO (kommuner)';
      return values;
    };
    // Kildens slutdato læses fra samme opslag som rækken, så testen følger nye satstabeller.
    const kildeTil = resolveKildeReguleringsIntervalIso(buildKrlValues('2020-12-31').loenindkomstAnsaettelsesforhold[0])?.tilIso;
    expect(kildeTil).toBeDefined();
    const plusMaaneder = (isoDate: string, maaneder: number) => {
      const date = new Date(`${isoDate}T00:00:00Z`);
      date.setUTCMonth(date.getUTCMonth() + maaneder);
      return date.toISOString().slice(0, 10);
    };
    const rowPolicy = __createTestEoRowPolicy({ allowReguleringMedUdloebMedMaaneder: 6 });

    const indenforValues = buildKrlValues(plusMaaneder(kildeTil!, 2));
    const indenfor = buildEoIndkomstRows(indenforValues, iso('2020-01-01'), {}, rowPolicy)
      .find((row) => row.id === `loenindkomst.${indenforValues.loenindkomstAnsaettelsesforhold[0].id}.regulering.slutvaerdi`);
    expect(indenfor?.status).toBe('ok');
    expect(indenfor?.displayValue).toBe('Ja');

    const udenforValues = buildKrlValues(plusMaaneder(kildeTil!, 7));
    const udenfor = buildEoIndkomstRows(udenforValues, iso('2020-01-01'), {}, rowPolicy)
      .find((row) => row.id === `loenindkomst.${udenforValues.loenindkomstAnsaettelsesforhold[0].id}.regulering.slutvaerdi`);
    expect(udenfor?.status).toBe('error');
    expect(udenfor?.displayValue).toMatch(/^Nej \(kun indtil /);
  });

  it('opretter ikke start/slut-dækningsrows når der ikke findes TAF-boundaries', () => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.vedroererPeriodeFra = iso('2024-01-01');
    values.vedroererPeriodeTil = iso('2024-12-31');
    values.tafPerioder = [];

    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingBeregningsgrundlag = 'Statistik';
    af.loenudviklingStatistikModel = 'ILON12 (Danmarks Statistik)';

    const rows = buildEoIndkomstRows(values, iso('2024-01-01'));
    const prefix = `loenindkomst.${af.id}.regulering`;
    const startRow = rows.find((row) => row.id === `${prefix}.startvaerdi`);
    const slutRow = rows.find((row) => row.id === `${prefix}.slutvaerdi`);

    expect(startRow).toBeUndefined();
    expect(slutRow).toBeUndefined();
  });

  it('viser blokerende startfejl uden en tolereret dæknings-advarsel (allow=true)', () => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.vedroererPeriodeFra = iso('2009-01-01');
    values.vedroererPeriodeTil = iso('2012-12-31');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2009-01-01'), til: iso('2012-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];

    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingBeregningsgrundlag = 'Overenskomst';
    af.overenskomstId = 'laerer-overenskomsten';
    af.offentligLoenType = 'Månedsløn';
    af.offentligLoenTrin = 31;
    af.offentligLoenGruppe = 2;

    const rowPolicy = __createTestEoRowPolicy({ allowReguleringMedOverenskomstDerIkkeDaekkerHelePerioden: true });
    const rows = buildEoIndkomstRows(values, iso('2009-01-01'), {}, rowPolicy);
    const prefix = `loenindkomst.${af.id}.regulering`;
    const daekningRow = rows.find((row) => row.id === `${prefix}.daekningAdvarsel`);

    expect(daekningRow).toBeUndefined();
    expect(rows.find((row) => row.id === `${prefix}.startvaerdi`)?.status).toBe('error');
  });

  it('viser IKKE samlet dæknings-advarsel når hullet er blokerende (allow=false)', () => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.vedroererPeriodeFra = iso('2009-01-01');
    values.vedroererPeriodeTil = iso('2012-12-31');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2009-01-01'), til: iso('2012-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];

    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingBeregningsgrundlag = 'Overenskomst';
    af.overenskomstId = 'laerer-overenskomsten';
    af.offentligLoenType = 'Månedsløn';
    af.offentligLoenTrin = 31;
    af.offentligLoenGruppe = 2;

    const rows = buildEoIndkomstRows(values, iso('2009-01-01'));
    const prefix = `loenindkomst.${af.id}.regulering`;
    const daekningRow = rows.find((row) => row.id === `${prefix}.daekningAdvarsel`);

    expect(daekningRow).toBeUndefined();
  });

  it('viser samlet dæknings-advarsel ved slut-hul (KRL, allow=true)', () => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.vedroererPeriodeFra = iso('2020-01-01');
    values.vedroererPeriodeTil = iso('2030-12-31');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2020-01-01'), til: iso('2030-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];

    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingBeregningsgrundlag = 'KRL satstabel';
    af.loenudviklingKRLSatstabel = 'KTO (kommuner)';

    const rowPolicy = __createTestEoRowPolicy({ allowReguleringMedOverenskomstDerIkkeDaekkerHelePerioden: true });
    const rows = buildEoIndkomstRows(values, iso('2020-01-01'), {}, rowPolicy);
    const prefix = `loenindkomst.${af.id}.regulering`;
    const daekningRow = rows.find((row) => row.id === `${prefix}.daekningAdvarsel`);

    expect(daekningRow).toBeDefined();
    expect(daekningRow?.status).toBe('warning');
    expect(daekningRow?.displayValue).toMatch(/Der er ikke reguleringsværdier for hele TAF-perioden – kun til og med /);
    expect(daekningRow?.displayValue).not.toMatch(/først fra/);
  });

  it('viser samlet dæknings-advarsel ved hul i både start og slut (KRL regioner, allow=true)', () => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.vedroererPeriodeFra = iso('2010-01-01');
    values.vedroererPeriodeTil = iso('2030-12-31');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2010-01-01'), til: iso('2030-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];

    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingBeregningsgrundlag = 'KRL satstabel';
    af.loenudviklingKRLSatstabel = 'KTO (regioner)';

    const rowPolicy = __createTestEoRowPolicy({ allowReguleringMedOverenskomstDerIkkeDaekkerHelePerioden: true });
    const rows = buildEoIndkomstRows(values, iso('2010-01-01'), {}, rowPolicy);
    const prefix = `loenindkomst.${af.id}.regulering`;
    const daekningRow = rows.find((row) => row.id === `${prefix}.daekningAdvarsel`);

    expect(daekningRow).toBeDefined();
    expect(daekningRow?.status).toBe('warning');
    // KTO (regioner) starter reelt 01-10-2018 og slutter (nyeste + 6 mdr − 1 dag) længe før 2030.
    expect(daekningRow?.displayValue).toMatch(/kun til og med /);
  });
});

/**
 * Multi-af-maskering.
 *
 * I `Beregningsperiode`-grenen beregner både compute-motoren OG row-laget hvert
 * ansættelsesforhold uafhængigt: row-laget itererer `resolveLoenudviklingKilde` (= alle
 * ansættelsesforhold) og emitterer et SELVSTÆNDIGT sæt regulerings-rækker pr. af med
 * prefixet `loenindkomst.<af.id>.regulering`. Der findes derfor INGEN aggregeret status,
 * der kunne lade ét ansættelsesforholds fulde dækning skjule et andets hul: hvert af's
 * `reguleringsvaerdi`-row står for sig selv, og den samlede fejl-/advarselsboks viser dem
 * alle. Denne test beviser, at af A (fuld dækning → ok) ikke maskerer af B's hul (→ error).
 */
describe('buildEoIndkomstRows multi-ansættelse – af A maskerer ikke af B (U2)', () => {
  const buildTwoAfValues = () => {
    const values = {
      ...createErstatningsopgoerelseInitialValues(),
      loenindkomstAnsaettelsesforhold: [
        createDefaultLoenindkomstAnsaettelsesforhold(),
        createDefaultLoenindkomstAnsaettelsesforhold(),
      ],
    };
    values.beregnesUdFra = 'Beregningsperiode';
    // af A's reguleringsdato = beregningsperiodeTil (ingen saerligFraDato) = inden for KRL-dækning.
    values.tafBeregningsperiodeTil = iso('2020-01-01');
    values.vedroererPeriodeFra = iso('2020-01-01');
    values.vedroererPeriodeTil = iso('2020-12-31');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2020-01-01'), til: iso('2020-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];

    const [afA, afB] = values.loenindkomstAnsaettelsesforhold;
    afA.id = 'af-a';
    afB.id = 'af-b';
    afA.loenudviklingBeregningsgrundlag = 'KRL satstabel';
    afA.loenudviklingKRLSatstabel = 'KTO (kommuner)';
    afB.loenudviklingBeregningsgrundlag = 'KRL satstabel';
    afB.loenudviklingKRLSatstabel = 'KTO (kommuner)';
    // af B's egen saerligFraDato ligger FØR KRL-dækningen (min 01-04-2001) → hul kun for af B.
    afB.saerligFraDatoRegulering = iso('1900-01-01');
    return values;
  };

  it('af A (dækket) → reguleringsvaerdi ok; af B (hul) → reguleringsvaerdi error, ikke maskeret', () => {
    const values = buildTwoAfValues();
    const rows = buildEoIndkomstRows(values, iso('2020-01-01'));
    const afARow = rows.find((row) => row.id === 'loenindkomst.af-a.regulering.reguleringsvaerdi');
    const afBRow = rows.find((row) => row.id === 'loenindkomst.af-b.regulering.reguleringsvaerdi');

    expect(afARow?.status).toBe('ok');
    expect(afBRow?.status).toBe('error');
    // Trust-invariant: der er mindst én blokerende error i det samlede rækkesæt (af B skjules ikke).
    expect(rows.some((row) => row.status === 'error')).toBe(true);
  });
});

/**
 * Escape-hatch (`allowReguleringMedOverenskomstDerIkkeDaekkerHelePerioden`) – G3:
 * må KUN sænke strenghed (error → warning), aldrig ændre den viste (beregnede) værdi.
 * Beregningsmotoren (`buildLoenudviklingModel`) modtager slet ikke app-settings, så tallene
 * kan strukturelt ikke afhænge af flaget; her bindes row-lagets kontrakt: samme `displayValue`,
 * kun `status` flipper.
 */
describe('buildEoIndkomstRows escape-hatch – flipper kun severity, ikke værdi (G3)', () => {
  const buildOverenskomstHulValues = () => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.vedroererPeriodeFra = iso('2009-01-01');
    values.vedroererPeriodeTil = iso('2012-12-31');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2009-01-01'), til: iso('2012-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingBeregningsgrundlag = 'Overenskomst';
    af.overenskomstId = 'laerer-overenskomsten';
    af.offentligLoenType = 'Månedsløn';
    af.offentligLoenTrin = 31;
    af.offentligLoenGruppe = 2;
    return values;
  };

  it('start-dæknings-hul blokerer ens for allow=false og allow=true', () => {
    const values = buildOverenskomstHulValues();
    const prefix = `loenindkomst.${values.loenindkomstAnsaettelsesforhold[0].id}.regulering`;

    const rowsError = buildEoIndkomstRows(values, iso('2009-01-01'), {}, DEFAULT_EO_ROW_POLICY);
    const rowsWarn = buildEoIndkomstRows(values, iso('2009-01-01'), {}, __createTestEoRowPolicy({
      allowReguleringMedOverenskomstDerIkkeDaekkerHelePerioden: true,
    }));
    const startError = rowsError.find((row) => row.id === `${prefix}.startvaerdi`);
    const startWarn = rowsWarn.find((row) => row.id === `${prefix}.startvaerdi`);

    expect(startError?.status).toBe('error');
    expect(startWarn?.status).toBe('error');
    // Den viste (beregnede) værdi er uændret – kun severity flytter sig.
    expect(startWarn?.displayValue).toBe(startError?.displayValue);
  });
});

/**
 * `alleVaerdier`-row-domæneforskel og dobbelt-signalering.
 */
describe('buildEoIndkomstRows alleVaerdier – manuel-form-domæneforskel (U6)', () => {
  const buildManualValues = (basis: 'Manuel procentsats' | 'Manuelt angivet') => {
    const values = cloneInitialValues();
    values.beregnesUdFra = 'Beregningsperiode';
    values.tafBeregningsperiodeTil = iso('2023-01-01');
    values.tafPerioder = [{ id: 'taf-1', fra: iso('2023-01-01'), til: iso('2024-12-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }];
    values.loenindkomstAnsaettelsesforhold[0].loenudviklingBeregningsgrundlag = basis;
    return values;
  };

  it('nul aktive rækker spærrer i begge manuelle former – en tom procentsats er ikke 0 %', () => {
    const procentsatsValues = buildManualValues('Manuel procentsats');
    const afP = procentsatsValues.loenindkomstAnsaettelsesforhold[0];
    afP.loenudviklingManuelProcentsatsTableData = [{ id: 'base', dato: undefined, procent: 0 }];
    const procentsatsRows = buildEoIndkomstRows(procentsatsValues, iso('2023-01-01'));
    const procentsatsGate = procentsatsRows.find((r) => r.id === `loenindkomst.${afP.id}.regulering.alleVaerdier`);
    expect(procentsatsGate?.status).toBe('error');
    expect(procentsatsGate?.message).toBe("Manuel procentsats mangler: angiv mindst én sats – eller vælg 'Ingen'");

    const angivetValues = buildManualValues('Manuelt angivet');
    const afA = angivetValues.loenindkomstAnsaettelsesforhold[0];
    afA.loenudviklingManuelTableData = [
      { id: 'base', dato: undefined, grundloen: undefined, feriepenge: undefined, shSoSats: undefined, fritvalg: undefined, agPension: undefined },
    ];
    const angivetRows = buildEoIndkomstRows(angivetValues, iso('2023-01-01'));
    const angivetGate = angivetRows.find((r) => r.id === `loenindkomst.${afA.id}.regulering.alleVaerdier`);
    expect(angivetGate?.status).toBe('error');
  });

  it('ufuldstændig manuel række forbliver blokerende uden en parallel advarselsrække', () => {
    const values = buildManualValues('Manuel procentsats');
    const af = values.loenindkomstAnsaettelsesforhold[0];
    af.loenudviklingManuelProcentsatsTableData = [
      { id: 'base', dato: undefined, procent: 0 },
      // Dateret FØR reguleringsdatoen (2023-01-01) OG uden procent → aktiv men ikke komplet.
      { id: 'foer', dato: iso('2022-06-01'), procent: undefined },
    ];
    const rows = buildEoIndkomstRows(values, iso('2023-01-01'));
    const prefix = `loenindkomst.${af.id}.regulering`;
    const gate = rows.find((r) => r.id === `${prefix}.alleVaerdier`);
    const foerBasis = rows.find((r) => r.id === `${prefix}.raekkerFoerReguleringsdato`);

    expect(gate?.status).toBe('error');
    expect(foerBasis).toBeUndefined();
  });
});
