// @vitest-environment jsdom
import { createHash } from 'node:crypto';
import type { AmountValue } from '../../../schemas/amountExpressionSchema';
import {
  erstatningsopgoerelseSchema,
  stamdataSchema,
  type ErhvervsevnetabComposedValues,
  type OffentligeYdelserRow,
} from '../../../schemas/formSchemas';
import { STAMDATA_INITIAL_VALUES } from '../../../domain/stamdata/stamdataInitialValues';
import { FAELLES_AARSLOEN_INITIAL_VALUES } from '../../../domain/aslEalAarsloen/faellesAarsloenInitialValues';
import { ERHVERVSEVNETAB_INITIAL_VALUES } from '../../../domain/erhvervsevnetab/erhvervsevnetabInitialValues';
import { EET_DATO_EFTER_BEREGNINGSDATO_WARNING_ID } from '../../../domain/erhvervsevnetab/eetIssueCatalog';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { computeEoSnapshot as computeEoSnapshotRaw } from '../../../domain/erstatningsopgoerelse/snapshot/eoSnapshot';
import { eoSnapshotToTafKravGrafDocument } from '../../../domain/erstatningsopgoerelse/snapshot/eoSnapshotToTafKravGrafDocument';
import {
  buildEoValuesWithTransientMidlertidigtEet,
  buildMidlertidigtEetImportContext,
  buildMidlertidigtEetCalculationRows,
  buildMidlertidigtEetSourceResult,
  vilMidlertidigtEetImportGiveFradrag,
} from '../../../domain/erstatningsopgoerelse/helpers/midlertidigtEetTransientInjection';
import {
  buildMidlertidigtEetPdfGroupsForTafRanges,
  sumMidlertidigtEetBeregnetEetKronerForTafRanges,
} from '../../../domain/erstatningsopgoerelse/helpers/midlertidigtEetBilagGroups';
import { buildIncomeForRanges, buildTafRanges } from '../../../domain/erstatningsopgoerelse/helpers/indtaegtPerioder';
import { fromKroner, roundHeleKroner, toKroner } from '../../../domain/money/money';
import type { MidlertidigtEetAfgoerelseGroup } from '../../../domain/erstatningsopgoerelse/helpers/midlertidigtEetInsertRows';
import { toISODateString } from '../../../types/branded';
import { withSfggIngenForEmployments } from '../../utils/sfggTestSupport';
import {
  buildEetImportContext,
  type EetImportContext,
  type EetImportSource,
} from '../../../domain/erhvervsevnetab/eetImportPort';

const asAmountValue = (value: number): AmountValue => ({ kind: 'number', value });
const iso = (value: string) => toISODateString(value);

type EetImportTestSource = Omit<EetImportSource, 'revision'> & Readonly<{ revision?: string }>;
type EoSnapshotWithImportArgs = Omit<Parameters<typeof computeEoSnapshotRaw>[0], 'midlertidigtEetImportContext'>
  & Readonly<{ eetImportSource?: EetImportTestSource }>;

const computeEoSnapshot = (args: EoSnapshotWithImportArgs) => {
  const { eetImportSource, ...baseArgs } = args;
  const parsedEo = erstatningsopgoerelseSchema.safeParse(args.eoValues);
  const parsedStamdata = stamdataSchema.safeParse(args.stamdataValues);
  if (!parsedEo.success || !parsedStamdata.success || parsedEo.data.midlertidigtEetFraEetSiden !== 'Ja') {
    return computeEoSnapshotRaw(baseArgs);
  }

  const source = eetImportSource
    ? { ...eetImportSource, revision: eetImportSource.revision ?? args.revision }
    : undefined;
  const midlertidigtEetImportContext = source
    ? buildMidlertidigtEetImportContext(
      source,
      buildTafRanges(parsedEo.data, { skadedatoISO: parsedStamdata.data.skadedato })
    )
    : undefined;
  return computeEoSnapshotRaw({ ...baseArgs, midlertidigtEetImportContext });
};

const stableGoldenHash = (value: unknown): string => {
  const sort = (entry: unknown): unknown => {
    if (Array.isArray(entry)) return entry.map(sort);
    if (entry === null || typeof entry !== 'object') return entry;

    const record = entry as Readonly<Record<string, unknown>>;
    // AmountValue er EO-porten for den transiente række. Normalisér både den nuværende
    // kronevariant og en MoneyOre-variant til samme semantiske kroneværdi.
    if (record.kind === 'number' && typeof record.value === 'number') {
      return { kind: 'amount-kroner', value: record.value };
    }
    if ((record.kind === 'moneyOre' || record.kind === 'ore') && typeof record.value === 'number') {
      return { kind: 'amount-kroner', value: record.value / 100 };
    }

    return Object.fromEntries(
      Object.entries(record)
        .map(([key, nested]) => key.endsWith('Ore')
          ? [key.slice(0, -3), typeof nested === 'number' ? nested / 100 : nested] as const
          : [key, nested] as const)
        // Kode-enheds-ordning (ikke localeCompare): golden-hashen skal være byte-identisk på tværs
        // af platforme. localeCompare afhænger af værtens ICU/locale og gør hashen platform-afhængig.
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([key, nested]) => [key, sort(nested)])
    );
  };
  return createHash('sha256').update(JSON.stringify(sort(value))).digest('hex');
};

const createValidEoBase = () => {
  const initial = createErstatningsopgoerelseInitialValues();
  return withSfggIngenForEmployments({
    ...initial,
    beregnesUdFra: 'Angivet månedsløn' as const,
    maanedsloenenUdgoer: asAmountValue(30000),
    kravPaaTabtArbejdsfortjeneste: 'Ja' as const,
    vedroererPeriodeFra: iso('2024-01-01'),
    vedroererPeriodeTil: iso('2024-12-31'),
    tafPerioder: [
      { id: 'taf-1', fra: iso('2024-02-01'), til: iso('2024-04-30'), tilstand: 'uarbejdsdygtig', loseFeriedage: 0 },
    ],
    loenindkomstAnsaettelsesforhold: [
      {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        loenudviklingBeregningsgrundlag: 'Ingen' as const,
        indtaegtsoplysningerTableData: [],
      },
    ],
    eoAngivetLoenLoenudvikling: {
      ...initial.eoAngivetLoenLoenudvikling,
      loenudviklingBeregningsgrundlag: 'Ingen' as const,
    },
    offentligeYdelserRows: [],
  });
};

const stamdata = {
  ...STAMDATA_INITIAL_VALUES,
  skadestype: 'Arbejdsulykke' as const,
  skadedato: iso('2024-01-01'),
  skadelidteFodselsdato: iso('1980-01-01'),
};

const makePdfGroup = (
  perioder: MidlertidigtEetAfgoerelseGroup['perioder'] = [{
    fra: iso('2024-01-01'),
    til: iso('2024-01-31'),
    satsAar: 2024,
    maanederPraecis: 1,
    grundydelseAfrundetOre: fromKroner(1000),
    reguleringPct: 0,
    maanedligYdelseOre: fromKroner(100),
    beregnetEetOre: fromKroner(100),
  }],
): MidlertidigtEetAfgoerelseGroup => ({
  afgoerelsesdato: iso('2024-01-01'),
  virkningsdato: iso('2024-01-01'),
  tilbageholdtForgaenger: null,
  eetPct: 20,
  rows: [],
  perioder,
});

const eetValues: ErhvervsevnetabComposedValues = {
  ...ERHVERVSEVNETAB_INITIAL_VALUES,
  ...FAELLES_AARSLOEN_INITIAL_VALUES,
  beregningsdato: iso('2024-12-31'),
  koen: undefined,
  aslAfgoerelser: [
    {
      id: 'asl-1',
      afgoerelsesDato: toISODateString('2024-02-01'),
      virkningsDato: toISODateString('2024-01-01'),
      eetPct: 20,
      kapDato: undefined,
      kapPct: undefined,
      afgoerelseType: 'Midlertidig',
      tidlKapDato: undefined,
      fsTilbageholdtEet: 'Nej',
    },
  ],
  ealEetPct: undefined,
  eetDifferencekravBilagSelection: {
    opgoerelse: true,
    loebendeYdelser: true,
    kapitalisering: true,
    eetEfterEal: true,
    proformaKapitalisering: true,
    merErstatningPensionsalder: false,
    visUdvidetSpecifikation: false,
    visUdvidetSpecifikationLoebendeYdelserBilag: false,
  },
  aslAarsloen: asAmountValue(300000),
  ealAarsloen: undefined,
  skadelidteFodselsdato: stamdata.skadelidteFodselsdato,
};

describe('midlertidigt EET transient injection', () => {
  it('medtager en senere endelig kapitalisering ved afgrænsning af den tidligere ydelse i EO-importen', () => {
    const context = buildEetImportContext({
      revision: 'kapitalisering-afgraenser-tidligere-ydelse',
      skadedato: iso('2018-01-01'),
      eetValues: {
        ...eetValues, aslAarsloen: asAmountValue(400000),
        skadelidteFodselsdato: iso('1980-01-01'), beregningsdato: iso('2022-06-01'),
        aslAfgoerelser: [
          { id: 'a', afgoerelsesDato: iso('2018-12-01'), virkningsDato: iso('2019-01-01'), eetPct: 30, afgoerelseType: 'Delvist endelig', kapDato: iso('2019-01-01'), kapPct: 15, tidlKapDato: undefined, fsTilbageholdtEet: 'Nej' },
          { id: 'b', afgoerelsesDato: iso('2020-06-01'), virkningsDato: iso('2019-07-01'), eetPct: 50, afgoerelseType: 'Endelig', kapDato: iso('2020-06-01'), kapPct: 25, tidlKapDato: undefined, fsTilbageholdtEet: 'Nej' },
        ],
      },
    }, iso('2022-06-01'));
    expect(context.groups).toHaveLength(1);
    expect(context.groups[0]?.afgoerelsesdato).toBe(iso('2018-12-01'));
    expect(context.groups[0]?.perioder.map(({ fra, til, beregnetEetOre }) => [fra, til, toKroner(beregnetEetOre)])).toEqual([
      [iso('2019-01-01'), iso('2019-12-31'), 46872],
      [iso('2020-01-01'), iso('2020-05-31'), 19955],
    ]);
  });

  it('bevarer det midlertidige EET-bilag for en midlertidig og delvist endelig afgørelse med de rapporterede datoer', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
      vedroererPeriodeFra: iso('2023-06-22'),
      vedroererPeriodeTil: iso('2026-09-30'),
      tafPerioder: [{ id: 'taf-1', fra: iso('2023-10-09'), til: iso('2025-08-28'), tilstand: 'uarbejdsdygtig', loseFeriedage: 0 }],
    };
    const reportedStamdata = { ...stamdata, skadedato: iso('2023-06-22') };
    const reportedEetValues: ErhvervsevnetabComposedValues = {
      ...eetValues,
      beregningsdato: iso('2026-08-11'),
      aslAarsloen: asAmountValue(588000),
      aslAfgoerelser: [
        {
          id: 'midlertidig',
          afgoerelsesDato: iso('2025-07-16'),
          virkningsDato: iso('2025-01-13'),
          eetPct: 25,
          afgoerelseType: 'Midlertidig',
          kapDato: undefined,
          kapPct: undefined,
          tidlKapDato: undefined,
          fsTilbageholdtEet: 'Ja',
        },
        {
          id: 'delvist-endelig',
          afgoerelsesDato: iso('2025-08-29'),
          virkningsDato: iso('2024-09-04'),
          eetPct: 25,
          afgoerelseType: 'Delvist endelig',
          kapDato: iso('2025-08-29'),
          kapPct: 15,
          tidlKapDato: undefined,
          fsTilbageholdtEet: 'Nej',
        },
      ],
      skadelidteFodselsdato: reportedStamdata.skadelidteFodselsdato,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-rapporteret-sag',
      stamdataValues: reportedStamdata,
      eoValues,
      eetImportSource: { eetValues: reportedEetValues, skadedato: reportedStamdata.skadedato },
    });

    const bilagGroups = buildMidlertidigtEetPdfGroupsForTafRanges(
      snapshot.data?.midlertidigtEetGroups ?? [],
      snapshot.data?.canonicalOutput.periodiseringer.tafPerioder ?? []
    );
    expect(bilagGroups).toHaveLength(1);
    expect(bilagGroups[0]?.afgoerelsesdato).toBe(iso('2025-08-29'));
    expect(bilagGroups[0]?.perioder).toContainEqual(expect.objectContaining({
      fra: iso('2024-09-04'),
      til: iso('2025-08-28'),
    }));
    expect(bilagGroups[0]?.perioder.at(-1)?.til).toBe(iso('2025-08-28'));
  });

  it('ignorerer EET-kilden når togglen er slået fra', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Nej' as const,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-off',
      stamdataValues: stamdata,
      eoValues,
      eetImportSource: {
        eetValues,
        skadedato: stamdata.skadedato,
      },
    });

    expect(snapshot.data).not.toBeNull();
    expect(snapshot.data?.engines.tafNetto.tafIndtaegter?.entries.some((entry) => entry.label === 'Midlertidigt EET')).toBe(false);
    expect(snapshot.input.erstatningsopgoerelse?.offentligeYdelserRows).toEqual([]);
  });

  it('injicerer EET-rækker transient i TAF-fradraget når togglen er slået til', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-on',
      stamdataValues: stamdata,
      eoValues,
      eetImportSource: {
        eetValues,
        skadedato: stamdata.skadedato,
      },
    });

    const midlertidigtEetEntry = snapshot.data?.engines.tafNetto.tafIndtaegter?.entries.find(
      (entry) => entry.label === 'Midlertidigt EET'
    );

    expect(snapshot.data).not.toBeNull();
    expect(midlertidigtEetEntry?.amountOre).toBeGreaterThan(0);
    expect(snapshot.data?.tafCalculationInput.values.offentligeYdelserRows.some((row) => row.ydelsestype === 'midlertidigt_eet')).toBe(true);
    expect(snapshot.input.erstatningsopgoerelse?.offentligeYdelserRows).toEqual([]);

    // Grafen skal se samme transiente indkomst som fradraget, selv om de gemte rækker er tomme.
    const graf = eoSnapshotToTafKravGrafDocument(snapshot);
    expect(graf.kind).toBe('ok');
    if (graf.kind !== 'ok') throw new Error(graf.message);
    const eetSerie = graf.document.series.find((serie) => serie.label === 'Midlertidigt EET');
    expect(eetSerie?.segments.length).toBeGreaterThan(0);
    expect(eetSerie?.segments.every((segment) => segment.amountOre > 0)).toBe(true);
    expect(snapshot.data?.engines.tafPerYear?.years.some((year) =>
      year.deductions.some((entry) => entry.label === 'Midlertidigt EET' && entry.amountOre > 0)
    )).toBe(true);

    expect(stableGoldenHash({
      groups: snapshot.data?.midlertidigtEetGroups.map((group) => ({
        afgoerelsesdato: group.afgoerelsesdato,
        eetPct: group.eetPct,
        perioder: group.perioder,
        rows: group.rows.map(({ id: _id, ...row }) => row),
      })),
      importedRows: snapshot.data?.tafCalculationInput.values.offentligeYdelserRows.filter(
        (row) => row.ydelsestype === 'midlertidigt_eet'
      ).map(({ id: _id, ...row }) => row),
      tafEntry: midlertidigtEetEntry,
    })).toBe('0a78ce9402dfbf4aa5cb6cbad4a3159eb7a85ec4f0f5f46d7a358353ab89059f');
  });

  it('fordeler importeret midlertidigt EET efter faktisk månedsbrøk ved delvist overlap', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
    };
    const groups = [{
      afgoerelsesdato: iso('2024-01-01'),
      virkningsdato: iso('2024-01-01'),
      tilbageholdtForgaenger: null,
      eetPct: 20,
      rows: [],
      perioder: [{
        fra: iso('2024-01-01'),
        til: iso('2024-02-29'),
        satsAar: 2024,
        maanederPraecis: 2,
        grundydelseAfrundetOre: fromKroner(12000),
        reguleringPct: 0,
        maanedligYdelseOre: fromKroner(1000),
        beregnetEetOre: fromKroner(2000),
      }],
    }];

    const effectiveValues = buildEoValuesWithTransientMidlertidigtEet(eoValues, groups);
    const income = buildIncomeForRanges(effectiveValues, [{ fra: iso('2024-01-11'), til: iso('2024-01-12') }]);
    const midlertidigtEet = income.benefits.find((entry) => entry.typeKey === 'midlertidigt_eet');

    expect(midlertidigtEet?.amount).toBeCloseTo(1000 * (2 / 31), 10);
  });

  it('afgrænser importeret midlertidigt EET efter TAF-periodens udløb og ikke EET-beregningsdatoen', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-taf-slutdato',
      stamdataValues: stamdata,
      eoValues,
      eetImportSource: {
        eetValues: {
          ...eetValues,
          beregningsdato: iso('2024-02-29'),
        },
        skadedato: stamdata.skadedato,
      },
    });
    const importedRows = snapshot.data?.tafCalculationInput.values.offentligeYdelserRows.filter(
      (row) => row.ydelsestype === 'midlertidigt_eet'
    ) ?? [];

    expect(snapshot.data).not.toBeNull();
    expect(snapshot.data?.midlertidigtEetGroups.flatMap((group) => group.perioder).at(-1)?.til).toBe(toISODateString('2024-04-30'));
    expect(importedRows.at(-1)?.tilDato).toBe(toISODateString('2024-04-30'));
  });

  it('importerer midlertidigt EET uden EET-beregningsdato, afgrænset af TAF-slutdatoen', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-uden-beregningsdato',
      stamdataValues: stamdata,
      eoValues,
      eetImportSource: {
        eetValues: {
          ...eetValues,
          beregningsdato: undefined,
        },
        skadedato: stamdata.skadedato,
      },
    });
    const importedRows = snapshot.data?.tafCalculationInput.values.offentligeYdelserRows.filter(
      (row) => row.ydelsestype === 'midlertidigt_eet'
    ) ?? [];

    // Manglende EET-beregningsdato må ikke længere blokere EO-importen.
    expect(snapshot.data).not.toBeNull();
    expect(snapshot.invariants.some((invariant) => invariant.id === 'midlertidigt_eet_source:beregningsdato-missing')).toBe(false);
    // De importerede rækker afgrænses af TAF-periodens slutdato (capped af EO-periodens slutdato).
    expect(snapshot.data?.midlertidigtEetGroups.flatMap((group) => group.perioder).length).toBeGreaterThan(0);
    expect(snapshot.data?.midlertidigtEetGroups.flatMap((group) => group.perioder).at(-1)?.til).toBe(toISODateString('2024-04-30'));
    expect(importedRows.at(-1)?.tilDato).toBe(toISODateString('2024-04-30'));
  });

  // Uden en TAF-periode i EO-perioden er der intet at trække midlertidigt EET fra. Det er ikke en fejl, og
  // importen må ikke spærre dokumenterne – heller ikke når EET-siden selv har fejl.
  it.each([
    ['ingen TAF-perioder', []],
    ['TAF-perioder uden for EO-perioden', [{ id: 'taf-1', fra: iso('2025-02-01'), til: iso('2025-04-30'), tilstand: 'uarbejdsdygtig', loseFeriedage: 0 }]],
  ])('spærrer ikke importen, når der er %s', (_label, tafPerioder) => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
      tafPerioder,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-uden-taf',
      stamdataValues: stamdata,
      eoValues,
      eetImportSource: {
        eetValues: { ...eetValues, aslAarsloen: undefined },
        skadedato: stamdata.skadedato,
      },
    });

    expect(snapshot.invariants.filter((invariant) =>
      invariant.id.startsWith('midlertidigt_eet_source:') && invariant.severity === 'error'
    )).toEqual([]);
  });

  // Datoadvarslen (EO oplysninger ↔ Erhvervsevnetab-siden) er gul og følger togglen: den når «Fejl og advarsler»
  // gennem samme EET-kanal som importens linjer, men aldrig når hentningen er slået fra.
  it.each([
    ['Ja', true],
    ['Nej', false],
  ] as const)('viser datoadvarslen som gul linje kun med togglen (%s)', (toggle, forventet) => {
    const datoIssue = {
      id: 'eo-midlertidig-eet-dato-uden-eet-afgoerelse',
      severity: 'warning' as const,
      message: 'Virkningsdatoen svarer ikke til nogen midlertidig afgørelse på Erhvervsevnetab-siden',
    };
    const snapshot = computeEoSnapshot({
      revision: `eet-dato-advarsel-${toggle}`,
      stamdataValues: stamdata,
      eoValues: { ...createValidEoBase(), midlertidigtEetFraEetSiden: toggle },
      eetImportSource: { eetValues, skadedato: stamdata.skadedato },
      eetAfgoerelseDatoIssues: [datoIssue],
    });

    const linje = snapshot.invariants.find((invariant) =>
      invariant.id === 'midlertidigt_eet_source:eo-midlertidig-eet-dato-uden-eet-afgoerelse');
    expect(linje === undefined ? undefined : linje.severity).toBe(forventet ? 'warning' : undefined);
  });

  it('holder Midlertidig EET-bilagets sammentælling identisk med TAF-fradraget', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
    };
    const source = {
      eetValues,
      skadedato: stamdata.skadedato,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-pdf-parity',
      stamdataValues: stamdata,
      eoValues,
      eetImportSource: source,
    });
    const pdfGroups = buildMidlertidigtEetPdfGroupsForTafRanges(
      snapshot.data?.midlertidigtEetGroups ?? [],
      snapshot.data?.canonicalOutput.periodiseringer.tafPerioder ?? []
    );
    const pdfTotalKroner = pdfGroups
      .flatMap((group) => group.perioder)
      .reduce((sum, row) => sum + toKroner(row.beregnetEetOre), 0);
    const tafEntry = snapshot.data?.engines.tafNetto.tafIndtaegter?.entries.find(
      (entry) => entry.label === 'Midlertidigt EET'
    );

    expect(snapshot.data).not.toBeNull();
    expect(tafEntry).toBeDefined();
    expect(pdfTotalKroner * 100).toBe(tafEntry?.amountOre);
  });

  it('gør fradraget lig bilagets pr.-periode-sum, ikke den totalrundede råsum (42.791 vs 42.790)', () => {
    // Reproducerer brugerens sag: en kort sub-måneds-periode + en flermåneders periode, hvor
    // pr.-periode-afrunding (bilag) og total-afrunding (rå fradrag) divergerer med 1 kr.
    const groups: MidlertidigtEetAfgoerelseGroup[] = [
      {
        afgoerelsesdato: iso('2025-07-16'),
        virkningsdato: iso('2025-07-16'),
        tilbageholdtForgaenger: null,
        eetPct: 60,
        rows: [],
        perioder: [{
          fra: iso('2025-01-11'),
          til: iso('2025-01-12'),
          satsAar: 2025,
          maanederPraecis: 2 / 31,
          grundydelseAfrundetOre: fromKroner(0),
          reguleringPct: 3.9,
          maanedligYdelseOre: fromKroner(21539),
          beregnetEetOre: fromKroner(0),
        }],
      },
      {
        afgoerelsesdato: iso('2025-08-29'),
        virkningsdato: iso('2025-08-29'),
        tilbageholdtForgaenger: null,
        eetPct: 25,
        rows: [],
        perioder: [{
          fra: iso('2025-01-13'),
          til: iso('2025-05-31'),
          satsAar: 2025,
          maanederPraecis: 0,
          grundydelseAfrundetOre: fromKroner(0),
          reguleringPct: 3.9,
          maanedligYdelseOre: fromKroner(8975),
          beregnetEetOre: fromKroner(0),
        }],
      },
    ];
    const tafRanges = [{ fra: iso('2025-01-11'), til: iso('2025-05-31') }];

    // Bilaget runder pr. periode: 1.390 + 41.401 = 42.791.
    const bilag = buildMidlertidigtEetPdfGroupsForTafRanges(groups, tafRanges);
    expect(bilag.flatMap((g) => g.perioder).map((p) => p.beregnetEetOre)).toEqual([
      fromKroner(1390),
      fromKroner(41401),
    ]);

    // Den kanoniske fradragskilde giver netop bilagssummen.
    expect(sumMidlertidigtEetBeregnetEetKronerForTafRanges(groups, tafRanges)).toBe(42791);

    // Den gamle rå vej (injicerede rækker → periodisering → runding én gang) gav 42.790.
    const eoValues = { ...createErstatningsopgoerelseInitialValues(), midlertidigtEetFraEetSiden: 'Ja' as const };
    const rows = buildMidlertidigtEetCalculationRows(groups);
    const income = buildIncomeForRanges({ ...eoValues, offentligeYdelserRows: [...rows] }, tafRanges);
    const raw = income.benefits.find((b) => b.typeKey === 'midlertidigt_eet')?.amount ?? 0;
    expect(roundHeleKroner(raw)).toBe(42790);
    // Divergensen er reel – derfor må fradraget bruge den kanoniske kilde, ikke råvejen.
    expect(sumMidlertidigtEetBeregnetEetKronerForTafRanges(groups, tafRanges)).not.toBe(roundHeleKroner(raw));
  });

  it('returnerer tomt ved tomme input eller uden overlap', () => {
    const tafRange = [{ fra: iso('2024-01-01'), til: iso('2024-01-31') }];
    const group = makePdfGroup();

    expect(buildMidlertidigtEetPdfGroupsForTafRanges([], tafRange)).toEqual([]);
    expect(buildMidlertidigtEetPdfGroupsForTafRanges([group], [])).toEqual([]);
    expect(buildMidlertidigtEetPdfGroupsForTafRanges(
      [makePdfGroup([{ ...group.perioder[0]!, fra: iso('2024-02-01'), til: iso('2024-02-28') }])],
      tafRange,
    )).toEqual([]);
  });

  it('springer korrupte runtime-rækker og manglende grupper over', () => {
    const validPeriod = makePdfGroup().perioder[0]!;
    const corruptPerioder = [
      { ...validPeriod, fra: 'ugyldig-dato' },
      { ...validPeriod, til: 'ugyldig-dato' },
      { ...validPeriod, fra: iso('2024-02-01'), til: iso('2024-01-01') },
    ] as unknown as MidlertidigtEetAfgoerelseGroup['perioder'];
    // Et sparse array rammer loopets defensive manglende-gruppe-guard. En eksplicit undefined
    // ville fejle tidligere i outputGroups.map og teste en anden, reel runtime-kontrakt.
    const corruptGroups = new Array<MidlertidigtEetAfgoerelseGroup>(2);
    corruptGroups[1] = makePdfGroup(corruptPerioder);

    expect(buildMidlertidigtEetPdfGroupsForTafRanges(
      corruptGroups,
      [{ fra: iso('2024-01-01'), til: iso('2024-01-31') }],
    )).toEqual([]);
  });

  it('springer ugyldigt clamp-resultat og ikke-beregnelige beløb over', () => {
    const validPeriod = makePdfGroup().perioder[0]!;
    const malformedTafRanges = [{ fra: '2024-01-15x', til: iso('2024-01-31') }] as unknown as Parameters<
      typeof buildMidlertidigtEetPdfGroupsForTafRanges
    >[1];
    const nonFiniteMoneyOre = Number.NaN as unknown as typeof validPeriod.maanedligYdelseOre;

    expect(buildMidlertidigtEetPdfGroupsForTafRanges([makePdfGroup()], malformedTafRanges)).toEqual([]);
    expect(buildMidlertidigtEetPdfGroupsForTafRanges([
      makePdfGroup([{ ...validPeriod, maanedligYdelseOre: fromKroner(-1) }]),
    ], [{ fra: validPeriod.fra, til: validPeriod.til }])).toEqual([]);
    expect(buildMidlertidigtEetPdfGroupsForTafRanges([
      makePdfGroup([{ ...validPeriod, maanedligYdelseOre: nonFiniteMoneyOre }]),
    ], [{ fra: validPeriod.fra, til: validPeriod.til }])).toEqual([]);
    expect(buildMidlertidigtEetPdfGroupsForTafRanges([
      makePdfGroup([{ ...validPeriod, maanedligYdelseOre: fromKroner(0.01) }]),
    ], [{ fra: validPeriod.fra, til: validPeriod.fra }])).toEqual([]);
  });

  it('bevarer 2-decimal-afrunding af manuelle midlertidigt_eet-rækker når togglen er slået fra', () => {
    const eoValues = {
      ...createValidEoBase(),
      tafPerioder: [
        { id: 'taf-1', fra: iso('2024-01-01'), til: iso('2024-01-05'), tilstand: 'uarbejdsdygtig', loseFeriedage: 0 },
      ],
      midlertidigtEetFraEetSiden: 'Nej' as const,
      offentligeYdelserRows: [{
        id: 'midlertidigt-eet-1',
        fraDato: toISODateString('2024-01-01'),
        tilDato: toISODateString('2024-01-10'),
        ydelsestype: 'midlertidigt_eet' as const,
        ydelse: asAmountValue(101),
        tillaeg: undefined,
      }],
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-two-decimal-when-toggle-off',
      stamdataValues: stamdata,
      eoValues,
    });
    const tafEntry = snapshot.data?.engines.tafNetto.tafIndtaegter?.entries.find(
      (entry) => entry.label === 'Midlertidigt EET'
    );

    expect(snapshot.data).not.toBeNull();
    // 50,50 kr = 5050 øre (2-decimal-afrunding bevares for manuelle rækker)
    expect(tafEntry?.amountOre).toBe(5050);
  });

  it('afrunder Midlertidigt EET under Indtægter i hele kroner når togglen er slået til', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-whole-kroner-when-toggle-on',
      stamdataValues: stamdata,
      eoValues,
      eetImportSource: {
        eetValues,
        skadedato: stamdata.skadedato,
      },
    });
    const tafEntry = snapshot.data?.engines.tafNetto.tafIndtaegter?.entries.find(
      (entry) => entry.label === 'Midlertidigt EET'
    );

    expect(snapshot.data).not.toBeNull();
    expect(tafEntry).toBeDefined();
    // amountOre delt med 100 giver kroner; ved hele-kroner-afrunding er modulo 100 = 0.
    expect((tafEntry?.amountOre ?? 0) % 100).toBe(0);
  });

  it('ignorerer endelige EET-afgørelser når togglen er slået til', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-endelig-ignored',
      stamdataValues: stamdata,
      eoValues,
      eetImportSource: {
        eetValues: {
          ...eetValues,
          aslAfgoerelser: eetValues.aslAfgoerelser.map((row) => ({
            ...row,
            afgoerelseType: 'Endelig' as const,
          })),
        },
        skadedato: stamdata.skadedato,
      },
    });

    expect(snapshot.data).not.toBeNull();
    expect(snapshot.data?.engines.tafNetto.tafIndtaegter?.entries.some((entry) => entry.label === 'Midlertidigt EET')).toBe(false);
    expect(snapshot.data?.tafCalculationInput.values.offentligeYdelserRows.some((row) => row.ydelsestype === 'midlertidigt_eet')).toBe(false);
    expect(snapshot.input.erstatningsopgoerelse?.offentligeYdelserRows).toEqual([]);
  });

  it('lader EO-beregningen fortsætte uden EET-issues når EET-siden er tom', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-empty-source',
      stamdataValues: stamdata,
      eoValues,
      eetImportSource: {
        eetValues: {
          ...eetValues,
          beregningsdato: undefined,
          aslAfgoerelser: [],
          aslAarsloen: undefined,
          skadelidteFodselsdato: undefined,
        },
        skadedato: undefined,
      },
    });

    expect(snapshot.data).not.toBeNull();
    // Ingen kildefejl. Den eneste EET-linje er den gule om en toggle uden afgørelse: togglen henter intet, og afgørelsen er ikke angivet.
    expect(snapshot.invariants.filter((invariant) => invariant.id.startsWith('midlertidigt_eet_source:')).map((invariant) => invariant.id))
      .toEqual(['midlertidigt_eet_source:midlertidigt-eet-uden-afgoerelse-intet-hentet']);
    expect(snapshot.data?.midlertidigtEetGroups).toEqual([]);
  });

  it('ved før kildeskiftet, om importen henter et fradrag i TAF-perioden', () => {
    const tafRanges = buildTafRanges(createValidEoBase(), { skadedatoISO: stamdata.skadedato });
    expect(vilMidlertidigtEetImportGiveFradrag(
      { revision: 'r', eetValues, skadedato: stamdata.skadedato },
      tafRanges,
    )).toBe(true);
    expect(vilMidlertidigtEetImportGiveFradrag({
      revision: 'r',
      eetValues: { ...eetValues, beregningsdato: undefined, aslAfgoerelser: [], aslAarsloen: undefined, skadelidteFodselsdato: undefined },
      skadedato: undefined,
    }, tafRanges)).toBe(false);
    expect(vilMidlertidigtEetImportGiveFradrag(undefined, tafRanges)).toBe(false);
  });

  it('ignorerer EET-kildefejl når der kun findes endelige afgørelser, som ikke kan importeres', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-final-only-source',
      stamdataValues: stamdata,
      eoValues,
      eetImportSource: {
        eetValues: {
          ...eetValues,
          aslAarsloen: undefined,
          aslAfgoerelser: eetValues.aslAfgoerelser.map((row) => ({
            ...row,
            afgoerelseType: 'Endelig' as const,
          })),
        },
        skadedato: stamdata.skadedato,
      },
    });

    expect(snapshot.data).not.toBeNull();
    // Ingen kildefejl. Den eneste EET-linje er den gule om en toggle uden afgørelse: togglen henter intet, og afgørelsen er ikke angivet.
    expect(snapshot.invariants.filter((invariant) => invariant.id.startsWith('midlertidigt_eet_source:')).map((invariant) => invariant.id))
      .toEqual(['midlertidigt_eet_source:midlertidigt-eet-uden-afgoerelse-intet-hentet']);
    expect(snapshot.data?.midlertidigtEetGroups).toEqual([]);
  });

  it('returnerer en eksplicit source-missing-fejl uden importkontekst', () => {
    expect(buildMidlertidigtEetSourceResult(undefined)).toEqual({
      groups: [],
      issues: [{
        id: 'midlertidigt-eet-source-missing',
        severity: 'error',
        message: 'Midlertidigt EET kan ikke hentes fra Erhvervsevnetab-siden: EET-oplysningerne kunne ikke indlæses sikkert til Erstatningsopgørelsen.',
      }],
    });
  });

  it('failer lukket med den konkrete fejl ved korrupt importgruppe', () => {
    const context = buildEetImportContext({
      revision: 'transient-invalid-period',
      eetValues,
      skadedato: stamdata.skadedato,
    }, iso('2024-04-30'));
    const group = context.groups[0]!;
    const periode = group.perioder[0]!;
    const corruptGroups = [{
      ...group,
      // Testen simulerer en korrupt runtime-payload efter schema-grænsen.
      perioder: [{ ...periode, fra: 'invalid-date' }],
    }] as unknown as EetImportContext['groups'];

    const result = buildMidlertidigtEetSourceResult({ ...context, groups: corruptGroups });

    expect(result.groups).toEqual([]);
    expect(result.issues).toEqual([{
      id: 'midlertidigt-eet-import-invariant',
      severity: 'error',
      message: 'Midlertidigt EET kan ikke hentes fra Erhvervsevnetab-siden: CRITICAL: Kunne ikke konvertere midlertidigt EET-periode til ISO EO-række.',
    }]);
  });

  it('failer lukket med generisk fejltekst ved en ikke-Error runtimefejl', () => {
    const context = buildEetImportContext({
      revision: 'transient-unknown-error',
      eetValues,
      skadedato: stamdata.skadedato,
    }, iso('2024-04-30'));
    const group = context.groups[0]!;
    const corruptGroups = [{
      ...group,
      get perioder(): never {
        throw Symbol('synthetic transient import failure');
      },
    }] as unknown as EetImportContext['groups'];

    const result = buildMidlertidigtEetSourceResult({ ...context, groups: corruptGroups });

    expect(result.groups).toEqual([]);
    expect(result.issues).toEqual([{
      id: 'midlertidigt-eet-import-invariant',
      severity: 'error',
      message: 'Midlertidigt EET kan ikke hentes fra Erhvervsevnetab-siden: ukendt fejl i midlertidigt EET-import.',
    }]);
  });

  it('fjerner gamle manuelle EET-rækker når importen ikke giver nye virtuelle rækker', () => {
    const manualRow = {
      id: 'manual-eet',
      fraDato: iso('2024-01-01'),
      tilDato: iso('2024-01-31'),
      ydelse: asAmountValue(100),
      tillaeg: undefined,
      ydelsestype: 'midlertidigt_eet' as const,
    };
    const otherRow = {
      id: 'other-benefit',
      fraDato: iso('2024-02-01'),
      tilDato: iso('2024-02-29'),
      ydelse: asAmountValue(200),
      tillaeg: undefined,
      ydelsestype: 'dagpenge' as const,
    };
    // Testen simulerer en korrupt runtime-række efter schema-grænsen for den defensive optional chain.
    const rowWithoutType = { ...otherRow, id: 'missing-type', ydelsestype: undefined } as unknown as OffentligeYdelserRow;
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
      offentligeYdelserRows: [manualRow, otherRow, rowWithoutType],
    };

    const result = buildEoValuesWithTransientMidlertidigtEet(eoValues, []);

    expect(result.offentligeYdelserRows).toEqual([otherRow, rowWithoutType]);
    expect(result).not.toBe(eoValues);
  });

  it('returnerer samme værdier når ydelserækken mangler og importen er tom', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
      // Testen simulerer en korrupt runtime-værdi for den defensive nullish-fallback.
      offentligeYdelserRows: undefined as unknown as ReturnType<typeof createValidEoBase>['offentligeYdelserRows'],
    };

    expect(buildEoValuesWithTransientMidlertidigtEet(eoValues, [])).toBe(eoValues);
  });

  it('bevarer den seneste TAF-slutdato når ranges kommer i faldende rækkefølge', () => {
    const context = buildMidlertidigtEetImportContext({
      revision: 'transient-latest-taf-end',
      eetValues,
      skadedato: stamdata.skadedato,
    }, [
      { fra: iso('2024-01-01'), til: iso('2024-04-30') },
      { fra: iso('2024-02-01'), til: iso('2024-03-31') },
    ]);

    expect(context.revision).toBe('transient-latest-taf-end');
    expect(context.groups).not.toEqual([]);
  });

  it('udelader en virtuel række med ikke-positiv månedsydelse', () => {
    const groups: MidlertidigtEetAfgoerelseGroup[] = [{
      afgoerelsesdato: iso('2024-01-01'),
      virkningsdato: iso('2024-01-01'),
      tilbageholdtForgaenger: null,
      eetPct: 20,
      rows: [],
      perioder: [{
        fra: iso('2024-01-01'),
        til: iso('2024-01-31'),
        satsAar: 2024,
        maanederPraecis: 1,
        grundydelseAfrundetOre: fromKroner(0),
        reguleringPct: 0,
        maanedligYdelseOre: fromKroner(0),
        beregnetEetOre: fromKroner(0),
      }],
    }];

    expect(buildMidlertidigtEetCalculationRows(groups)).toEqual([]);
  });

  it('blokerer autoritativ EO-beregning når den aktive EET-kilde har blokerende fejl', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-source-error',
      stamdataValues: stamdata,
      eoValues,
      eetImportSource: {
        eetValues: {
          ...eetValues,
          aslAarsloen: undefined,
        },
        skadedato: stamdata.skadedato,
      },
    });

    expect(snapshot.data).toBeNull();
    expect(snapshot.invariants).toContainEqual(expect.objectContaining({
      id: 'midlertidigt_eet_source:aarsloen-missing',
      severity: 'error',
      blocksAuthoritativeComputation: true,
    }));
  });

  it('undertrykker de beregningsdato-relative advarsler i EO-importen, men beholder øvrige EET-advarsler', () => {
    const result = buildMidlertidigtEetSourceResult(buildEetImportContext(
      {
        revision: 'warning-filter',
        eetValues: {
          ...eetValues,
          beregningsdato: undefined,
          aslAfgoerelser: [
            {
              id: 'asl-1',
              afgoerelsesDato: iso('2024-02-01'),
              // Virkningsdato efter den effektive beregningsdato (TAF-slutdato) → udløser
              // dato-efter-beregningsdato-advarslen, som skal undertrykkes i EO-konteksten.
              virkningsDato: iso('2024-05-01'),
              // EET under 15 % → udløser warn-asl-eet-under-15, som er kontekst-uafhængig og bevares.
              eetPct: 10,
              kapDato: undefined,
              kapPct: undefined,
              afgoerelseType: 'Midlertidig',
              tidlKapDato: undefined,
              fsTilbageholdtEet: 'Nej',
            },
          ],
        },
        skadedato: iso('2024-01-01'),
      },
      iso('2024-04-30')
    ));

    expect(result.issues.some((issue) => issue.id === EET_DATO_EFTER_BEREGNINGSDATO_WARNING_ID)).toBe(false);
    expect(result.issues.some((issue) => issue.id === 'warn-asl-eet-under-15')).toBe(true);
  });

  it('blokerer autoritativ EO-beregning når EET-kilden ikke matcher schema', () => {
    const eoValues = {
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
    };

    const snapshot = computeEoSnapshot({
      revision: 'midlertidigt-eet-source-schema-invalid',
      stamdataValues: stamdata,
      eoValues,
      eetImportSource: {
        eetValues,
        skadedato: stamdata.skadedato,
        issues: [{
          id: 'midlertidigt-eet-source-schema-invalid',
          severity: 'error',
          message: 'Der mangler en afgørelse med EET-procent.',
        }],
      },
    });

    expect(snapshot.data).toBeNull();
    expect(snapshot.invariants).toContainEqual(expect.objectContaining({
      id: 'midlertidigt_eet_source:midlertidigt-eet-source-schema-invalid',
      severity: 'error',
      message: 'Midlertidigt EET kan ikke hentes fra Erhvervsevnetab-siden: der mangler en afgørelse med EET-procent.',
      blocksAuthoritativeComputation: true,
    }));
  });

  describe('en advarsel fra Erhvervsevnetab-siden fjerner ikke fradraget', () => {
    const eoMedToggle = () => ({ ...createValidEoBase(), midlertidigtEetFraEetSiden: 'Ja' as const });
    const eetMedProcent = (eetPct: number): ErhvervsevnetabComposedValues => ({
      ...eetValues,
      aslAfgoerelser: eetValues.aslAfgoerelser.map((row) => ({ ...row, eetPct })),
    });

    it('importerer perioderne og fører advarslen med som ikke-blokerende linje', () => {
      const snapshot = computeEoSnapshot({
        revision: 'bb-357-advarsel',
        stamdataValues: stamdata,
        eoValues: eoMedToggle(),
        eetImportSource: { eetValues: eetMedProcent(10), skadedato: stamdata.skadedato },
      });

      expect(snapshot.data).not.toBeNull();
      expect(snapshot.data?.midlertidigtEetGroups.length).toBeGreaterThan(0);
      expect(snapshot.invariants).toContainEqual(expect.objectContaining({
        id: 'midlertidigt_eet_source:warn-asl-eet-under-15',
        severity: 'warning',
        blocksAuthoritativeComputation: false,
      }));
      expect(snapshot.invariants.some((invariant) => invariant.severity === 'error')).toBe(false);
    });

    it('trækker det samme fra som uden advarslen – kun procenten bestemmer beløbet', () => {
      const medAdvarsel = buildMidlertidigtEetSourceResult(buildEetImportContext(
        { revision: 'r', eetValues: eetMedProcent(10), skadedato: stamdata.skadedato }, iso('2024-04-30')
      ));
      const kontekstUdenAdvarsel = buildEetImportContext(
        { revision: 'r', eetValues: eetMedProcent(10), skadedato: stamdata.skadedato }, iso('2024-04-30')
      );
      const udenAdvarsel = buildMidlertidigtEetSourceResult({ ...kontekstUdenAdvarsel, issues: [] });

      expect(medAdvarsel.issues.map((issue) => issue.severity)).toEqual(['warning']);
      expect(medAdvarsel.groups).toEqual(udenAdvarsel.groups.map((group) => ({ ...group, rows: expect.any(Array) })));
      expect(medAdvarsel.groups.flatMap((group) => group.perioder)).toEqual(udenAdvarsel.groups.flatMap((group) => group.perioder));
    });

    it('lader en fejl spærre importen med en linje, der siger følgen', () => {
      const context = buildEetImportContext(
        { revision: 'r', eetValues, skadedato: stamdata.skadedato }, iso('2024-04-30')
      );
      const result = buildMidlertidigtEetSourceResult({
        ...context,
        issues: [
          { id: 'missing-afgoerelsesdato', severity: 'error', message: 'Der er en afgørelse uden afgørelsesdato' },
          { id: 'warn-asl-eet-under-15', severity: 'warning', message: 'Advarsel' },
        ],
      });

      expect(result.groups).toEqual([]);
      expect(result.issues).toEqual([
        {
          id: 'missing-afgoerelsesdato',
          severity: 'error',
          message: 'Midlertidigt EET kan ikke hentes fra Erhvervsevnetab-siden: der er en afgørelse uden afgørelsesdato',
        },
        { id: 'warn-asl-eet-under-15', severity: 'warning', message: 'Advarsel' },
      ]);
    });
  });

  describe('togglen henter intet i TAF-perioden', () => {
    const INGEN_YDELSER_ID = 'midlertidigt_eet_source:midlertidigt-eet-ingen-ydelser-i-taf';
    const eoMedAfgoerelse = (virkningsdato: string) => ({
      ...createValidEoBase(),
      midlertidigtEetFraEetSiden: 'Ja' as const,
      midlertidigtEETAfgorelse: 'Ja' as const,
      midlertidigEETAfgoerelseDato: iso('2024-02-01'),
      midlertidigEETVirkningsdato: iso(virkningsdato),
    });
    const kunEndelig: ErhvervsevnetabComposedValues = {
      ...eetValues,
      aslAfgoerelser: eetValues.aslAfgoerelser.map((row) => ({ ...row, afgoerelseType: 'Endelig' as const, eetPct: 50 })),
    };

    it('advarer ikke-blokerende, når TAF-perioden ligger efter afgørelsens virkningsdato', () => {
      const snapshot = computeEoSnapshot({
        revision: 'bb-358-ingen-ydelser',
        stamdataValues: stamdata,
        eoValues: eoMedAfgoerelse('2024-01-01'),
        eetImportSource: { eetValues: kunEndelig, skadedato: stamdata.skadedato },
      });

      expect(snapshot.data).not.toBeNull();
      expect(snapshot.invariants).toContainEqual(expect.objectContaining({
        id: INGEN_YDELSER_ID,
        severity: 'warning',
        message: 'Erhvervsevnetab-siden har ingen midlertidig afgørelse med ydelser i TAF-perioden – der fradrages intet midlertidigt EET',
        blocksAuthoritativeComputation: false,
      }));
    });

    it('tier, når hele TAF-perioden ligger før afgørelsens virkningsdato', () => {
      const snapshot = computeEoSnapshot({
        revision: 'bb-358-foer-virkning',
        stamdataValues: stamdata,
        eoValues: eoMedAfgoerelse('2024-05-01'),
        eetImportSource: { eetValues: kunEndelig, skadedato: stamdata.skadedato },
      });

      expect(snapshot.invariants.some((invariant) => invariant.id === INGEN_YDELSER_ID)).toBe(false);
    });

    it('tier, når importen giver ydelser i TAF-perioden', () => {
      const snapshot = computeEoSnapshot({
        revision: 'bb-358-med-ydelser',
        stamdataValues: stamdata,
        eoValues: eoMedAfgoerelse('2024-01-01'),
        eetImportSource: { eetValues, skadedato: stamdata.skadedato },
      });

      expect(snapshot.data?.midlertidigtEetGroups.length).toBeGreaterThan(0);
      expect(snapshot.invariants.some((invariant) => invariant.id === INGEN_YDELSER_ID)).toBe(false);
    });
  });

  it('importerer en midlertidig afgørelse uden virkningsdato fra afgørelsesdatoen', () => {
    const udenVirkningsdato: ErhvervsevnetabComposedValues = {
      ...eetValues,
      aslAfgoerelser: eetValues.aslAfgoerelser.map((row) => ({ ...row, virkningsDato: undefined })),
    };
    const result = buildMidlertidigtEetSourceResult(buildEetImportContext(
      { revision: 'bb-368', eetValues: udenVirkningsdato, skadedato: stamdata.skadedato }, iso('2024-04-30')
    ));

    expect(result.issues.filter((issue) => issue.severity === 'error')).toEqual([]);
    expect(result.groups.flatMap((group) => group.perioder)[0]?.fra).toBe(iso('2024-02-01'));
  });
});
