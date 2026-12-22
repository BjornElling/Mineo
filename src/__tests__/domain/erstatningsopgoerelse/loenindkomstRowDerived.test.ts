import { calculateLoenindkomstRowDerived as calculateDirekte } from '../../../domain/erstatningsopgoerelse/helpers/loenindkomstRowDerived';
import type { LoenindkomstSatsRow } from '../../../schemas/formSchemas';
import { satsRaekkerFraFasteSatser, SATS_TABEL_TEST_START } from '../../utils/loenindkomstSatsTabelTestSupport';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import type { StandardLoenTableRow } from '../../../schemas/formSchemas';
import type { AmountValue } from '../../../schemas/amountExpressionSchema';
import { toISODateString } from '../../../types/branded';

const asAmountValue = (value: number): AmountValue => ({ kind: 'number', value });

const createBaseContext = () => {
  const values = createErstatningsopgoerelseInitialValues();
  return {
    beregnesUdFra: values.beregnesUdFra,
    tafBeregningsperiodeFra: values.tafBeregningsperiodeFra,
    tafBeregningsperiodeTil: values.tafBeregningsperiodeTil,
    loenindkomstAnsaettelsesforhold: values.loenindkomstAnsaettelsesforhold,
    ferieperioder: values.ferieperioder,
    fravaerPerioder: values.fravaerPerioder,
    tafPerioder: values.tafPerioder,
  };
};

const createEmptyRow = (): StandardLoenTableRow => ({
  id: 'row-1',
  col0_maaned: '',
  col1_maaned: '',
  col0_uge: '',
  col1_uge: '',
  col0_dag: undefined,
  col1_dag: undefined,
  col2: undefined,
  col3: undefined,
  col4: undefined,
  col5: undefined,
});


type DerivedArgs = Parameters<typeof calculateDirekte>[0];
const pct = (value: string | number | undefined): number | undefined => typeof value === 'number' ? value : undefined;
/**
 * Ved angivet løn læses satserne fra satstabellen. Fixturerne beskriver satsskiftene som en manuel lønudvikling;
 * her bliver de til satsrækker (basisrækken gælder fra en dato før lønrækkerne) – samme satser på samme datoer.
 */
const medSatstabel = (af: DerivedArgs['ansaettelsesforhold']): DerivedArgs['ansaettelsesforhold'] => {
  if (af.loenindkomstSatsTableData.length > 0) return af;
  const manuelle = af.loenudviklingBeregningsgrundlag === 'Manuelt angivet' ? af.loenudviklingManuelTableData : [];
  const rows: LoenindkomstSatsRow[] = manuelle.length === 0
    ? satsRaekkerFraFasteSatser(af)
    : manuelle.map((row, index) => ({
      id: `${af.id}-sats-${String(index)}`,
      dato: row.dato ?? SATS_TABEL_TEST_START,
      feriePct: pct(row.feriepenge) ?? af.feriePct,
      fritvalgPct: pct(row.fritvalg) ?? af.fritvalgPct,
      shSoPct: pct(row.shSoSats) ?? af.shSoPct,
      pensionPct: pct(row.agPension) ?? af.pensionPct,
    }));
  return { ...af, loenindkomstSatsTableData: rows };
};
const calculateLoenindkomstRowDerived = (args: DerivedArgs) => args.context.beregnesUdFra === 'Beregningsperiode'
  ? calculateDirekte(args)
  : calculateDirekte({ ...args, ansaettelsesforhold: medSatstabel(args.ansaettelsesforhold) });

describe('calculateLoenindkomstRowDerived', () => {
  it('fordeler manuel satsændring efter kalenderdage når TAF beregnes som måneder', () => {
    const ansaettelsesforhold = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      // Store Bededagstillægget er et eksplicit tilvalg; fixturen tilvælger det, fordi testen måler
      // satsfordelingen INKLUSIVE tillægget (indskudte-loentillaeg-contract.md §2a).
      beregnStoreBededagstillaeg: true,
      loenperiode: 'maaned' as const,
      loenudviklingBeregningsgrundlag: 'Manuelt angivet' as const,
      shSoPct: 0,
      loenudviklingManuelTableData: [
        { id: 'base', dato: undefined, grundloen: asAmountValue(0), feriepenge: undefined, shSoSats: 0, fritvalg: undefined, agPension: undefined },
        { id: 'step', dato: toISODateString('2024-01-15'), grundloen: asAmountValue(0), feriepenge: undefined, shSoSats: 10, fritvalg: undefined, agPension: undefined },
      ],
    };
    const row: StandardLoenTableRow = {
      ...createEmptyRow(),
      col0_maaned: '1',
      col1_maaned: '2024',
      col2: asAmountValue(3100),
    };
    const context = {
      ...createBaseContext(),
      beregnesUdFra: 'Angivet månedsløn' as const,
      loenindkomstAnsaettelsesforhold: [ansaettelsesforhold],
    };

    const result = calculateLoenindkomstRowDerived({
      row,
      ansaettelsesforhold,
      context,
    });

    expect(result.fpFvShSo).toBe(183.95);
    expect(result.samlet).toBe(3283.95);
  });

  it('bruger senest gældende manuel sats selv når satsændringen ligger før lønrækken', () => {
    const ansaettelsesforhold = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      // Store Bededagstillægget er et eksplicit tilvalg; fixturen tilvælger det, fordi testen måler
      // satsfordelingen INKLUSIVE tillægget (indskudte-loentillaeg-contract.md §2a).
      beregnStoreBededagstillaeg: true,
      loenperiode: 'maaned' as const,
      loenudviklingBeregningsgrundlag: 'Manuelt angivet' as const,
      feriePct: 15,
      shSoPct: 0,
      storeBededagPct: 0,
      pensionPct: 10,
      loenudviklingManuelTableData: [
        { id: 'base', dato: toISODateString('2025-02-28'), grundloen: asAmountValue(0), feriepenge: 15, shSoSats: undefined, fritvalg: undefined, agPension: 10 },
        { id: 'step', dato: toISODateString('2025-05-01'), grundloen: asAmountValue(0), feriepenge: 15, shSoSats: undefined, fritvalg: undefined, agPension: 12 },
      ],
    };
    const row: StandardLoenTableRow = {
      ...createEmptyRow(),
      col0_maaned: '6',
      col1_maaned: '2025',
      col2: asAmountValue(1000),
    };
    const context = {
      ...createBaseContext(),
      beregnesUdFra: 'Angivet månedsløn' as const,
      loenindkomstAnsaettelsesforhold: [ansaettelsesforhold],
    };

    const result = calculateLoenindkomstRowDerived({
      row,
      ansaettelsesforhold,
      context,
    });

    expect(result.fpFvShSo).toBe(154.5);
    expect(result.pension).toBe(138.54);
    expect(result.samlet).toBe(1293.04);
  });

  it('fordeler manuel satsændring efter arbejdsdage når TAF beregnes som arbejdsdage', () => {
    const ansaettelsesforhold = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      // Store Bededagstillægget er et eksplicit tilvalg; fixturen tilvælger det, fordi testen måler
      // satsfordelingen INKLUSIVE tillægget (indskudte-loentillaeg-contract.md §2a).
      beregnStoreBededagstillaeg: true,
      loenperiode: 'dag' as const,
      loenudviklingBeregningsgrundlag: 'Manuelt angivet' as const,
      shSoPct: 0,
      loenudviklingManuelTableData: [
        { id: 'base', dato: undefined, grundloen: asAmountValue(0), feriepenge: undefined, shSoSats: 0, fritvalg: undefined, agPension: undefined },
        { id: 'step', dato: toISODateString('2024-01-15'), grundloen: asAmountValue(0), feriepenge: undefined, shSoSats: 10, fritvalg: undefined, agPension: undefined },
      ],
    };
    const row: StandardLoenTableRow = {
      ...createEmptyRow(),
      col0_dag: toISODateString('2024-01-01'),
      col1_dag: toISODateString('2024-01-19'),
      col2: asAmountValue(1400),
    };
    const context = {
      ...createBaseContext(),
      beregnesUdFra: 'Angivet dagsløn' as const,
      loenindkomstAnsaettelsesforhold: [ansaettelsesforhold],
    };

    const result = calculateLoenindkomstRowDerived({
      row,
      ansaettelsesforhold,
      context,
    });

    expect(result.fpFvShSo).toBe(56.3);
    expect(result.samlet).toBe(1456.3);
  });

  it('arbejdsdags-sporet respekterer ferien i sin egen periode ved manuel satsfordeling', () => {
    const ansaettelsesforhold = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      // Store Bededagstillægget er et eksplicit tilvalg; fixturen tilvælger det, fordi testen måler
      // satsfordelingen INKLUSIVE tillægget (indskudte-loentillaeg-contract.md §2a).
      beregnStoreBededagstillaeg: true,
      loenperiode: 'dag' as const,
      loenudviklingBeregningsgrundlag: 'Manuelt angivet' as const,
      shSoPct: 0,
      loenudviklingManuelTableData: [
        { id: 'base', dato: undefined, grundloen: asAmountValue(0), feriepenge: undefined, shSoSats: 0, fritvalg: undefined, agPension: undefined },
        { id: 'step', dato: toISODateString('2024-01-10'), grundloen: asAmountValue(0), feriepenge: undefined, shSoSats: 10, fritvalg: undefined, agPension: undefined },
      ],
    };
    const row: StandardLoenTableRow = {
      ...createEmptyRow(),
      col0_dag: toISODateString('2024-01-08'),
      col1_dag: toISODateString('2024-01-12'),
      col2: asAmountValue(1000),
    };
    const context = {
      ...createBaseContext(),
      beregnesUdFra: 'Angivet dagsløn' as const,
      loenindkomstAnsaettelsesforhold: [ansaettelsesforhold],
      // Ferien fradrages kun i sin egen periode (`resolveIndkomstFerieperioder`): TAF-afsnittets ferie i
      // TAF-perioden. Ved angivet løn er der ingen beregningsperiode, så to TAF-ferier udgør de to dage.
      tafPerioder: [{ id: 'taf-1', fra: toISODateString('2024-01-01'), til: toISODateString('2024-01-31'), tilstand: 'uarbejdsdygtig' as const, loseFeriedage: undefined }],
      ferieperioder: [
        { id: 'ferie-1', fra: toISODateString('2024-01-11'), til: toISODateString('2024-01-11') },
        { id: 'ferie-2', fra: toISODateString('2024-01-12'), til: toISODateString('2024-01-12') },
      ],
      fravaerPerioder: [],
    };

    const result = calculateLoenindkomstRowDerived({
      row,
      ansaettelsesforhold,
      context,
    });

    expect(result.fpFvShSo).toBe(37.83);
    expect(result.samlet).toBe(1037.83);
  });

  it('fordeler overenskomstsats pr. rækkedato i stedet for en fast sats på anvendt regulering', () => {
    const ansaettelsesforhold = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      // Store Bededagstillægget er et eksplicit tilvalg; fixturen tilvælger det, fordi testen måler
      // satsfordelingen INKLUSIVE tillægget (indskudte-loentillaeg-contract.md §2a).
      beregnStoreBededagstillaeg: true,
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      loenPaaHelligdage: 'Almindelig løn' as const,
      loenudviklingBeregningsgrundlag: 'Overenskomst' as const,
      feriePct: 0,
      fritvalgPct: 0,
      shSoPct: 0,
      storeBededagPct: 0,
      pensionPct: 0,
      loenperiode: 'dag' as const,
    };
    const row: StandardLoenTableRow = {
      ...createEmptyRow(),
      col0_dag: toISODateString('2024-02-26'),
      col1_dag: toISODateString('2024-03-05'),
      col2: asAmountValue(900),
    };
    const context = {
      ...createBaseContext(),
      beregnesUdFra: 'Angivet månedsløn' as const,
      loenindkomstAnsaettelsesforhold: [ansaettelsesforhold],
    };

    const result = calculateLoenindkomstRowDerived({
      row,
      ansaettelsesforhold,
      context,
    });

    expect(result.fpFvShSo).toBe(76.05);
    expect(result.samlet).toBe(1075.12);
  });

  it('falder tilbage til standardberegningen ved ugyldig lønperiode', () => {
    const ansaettelsesforhold = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      loenperiode: 'maaned' as const,
    };
    const context = {
      ...createBaseContext(),
      loenindkomstAnsaettelsesforhold: [ansaettelsesforhold],
    };

    expect(calculateLoenindkomstRowDerived({
      row: createEmptyRow(),
      ansaettelsesforhold,
      context,
    })).toEqual({
      loenPlusLoen2: 0,
      loenPlusLoen2PlusIkkePensLoen: 0,
      fpFvShSo: 0,
      pension: 0,
      samlet: 0,
    });
  });

  // Rækken uden arbejdsdage fordeles på fald-tilbage-dage som i beregningen (periodisering-contract.md §3A) –
  // ellers står den til 0,00 kr. i tabel og bilag, mens grundlaget regner lønnen med.
  it('viser lønnen, når alle arbejdsdage er dækket af ferie – samme fald-tilbage som beregningen', () => {
    const dag = toISODateString('2024-01-11');
    const ansaettelsesforhold = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      loenperiode: 'dag' as const,
      loenudviklingBeregningsgrundlag: 'Manuelt angivet' as const,
      loenudviklingManuelTableData: [
        { id: 'base', dato: undefined, grundloen: asAmountValue(0), feriepenge: undefined, shSoSats: undefined, fritvalg: undefined, agPension: undefined },
      ],
    };
    const context = {
      ...createBaseContext(),
      beregnesUdFra: 'Angivet dagsløn' as const,
      loenindkomstAnsaettelsesforhold: [ansaettelsesforhold],
      tafPerioder: [{ id: 'taf-1', fra: dag, til: dag, tilstand: 'uarbejdsdygtig' as const, loseFeriedage: undefined }],
      ferieperioder: [{ id: 'ferie-1', fra: dag, til: dag }],
      fravaerPerioder: [],
    };

    expect(calculateLoenindkomstRowDerived({
      row: { ...createEmptyRow(), col0_dag: dag, col1_dag: dag, col2: asAmountValue(1000) },
      ansaettelsesforhold,
      context,
    })).toEqual({
      loenPlusLoen2: 1000,
      loenPlusLoen2PlusIkkePensLoen: 1000,
      fpFvShSo: 4.5,
      pension: 0,
      samlet: 1004.5,
    });
  });
});
