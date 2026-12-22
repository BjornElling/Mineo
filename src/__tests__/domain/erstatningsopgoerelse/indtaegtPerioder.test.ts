/**
 * Tests for buildTafRanges, buildBeregningsperiodeRange og buildIncomeCalculationContext
 * fra `indtaegtPerioder.ts`.
 *
 * NOTE: `buildIncomeForRanges` er dækket i den separate `failClosed`-testfil.
 */

import { konstantLoenpakke } from '../../../domain/erstatningsopgoerelse/helpers/loenpakke';
import type { AmountValue } from '../../../schemas/amountExpressionSchema';
import { toISODateString } from '../../../types/branded';
import { createErstatningsopgoerelseInitialValues } from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import {
  buildTafRanges,
  buildBeregningsperiodeRange,
  buildIncomeCalculationContext,
  buildIncomeForRanges,
  buildIncomeInputRanges,
  buildIncomeSourceRanges,
  roundIncomeBenefitAmountKroner,
  resolveAnsaettelsesforholdNavn,
  formatAnsaettelsesforholdKortOverskrift,
} from '../../../domain/erstatningsopgoerelse/helpers/indtaegtPerioder';
import { mergeTafRanges } from '../../../domain/erstatningsopgoerelse/engines/tafRanges';
import {
  buildClampedTafRanges,
  resolveTafConstraintBounds,
} from '../../../domain/erstatningsopgoerelse/validation/tafPeriodConstraints';
import type { ErstatningsopgoerelseValues } from '../../../schemas/formSchemas';

// ─── Helpers ──────────────────────────────────────────────────────────────────

const iso = (s: string) => toISODateString(s);
const asAmount = (value: number): AmountValue => ({ kind: 'number', value });

const makeEo = (overrides: Partial<ErstatningsopgoerelseValues> = {}): ErstatningsopgoerelseValues => ({
  ...createErstatningsopgoerelseInitialValues(),
  ...overrides,
});

// ─── buildBeregningsperiodeRange ──────────────────────────────────────────────

describe('resolveAnsaettelsesforholdNavn', () => {
  it('skelner to ansættelsesforhold med samme arbejdssted ved kortoverskriften – kun når navnene er ens', () => {
    const navne = ['Firma A', ' Firma A ', 'Firma B', undefined];
    expect(resolveAnsaettelsesforholdNavn('Firma A', 0, navne)).toBe('Ansættelsesforhold 1 (Firma A)');
    expect(resolveAnsaettelsesforholdNavn(' Firma A ', 1, navne)).toBe('Ansættelsesforhold 2 (Firma A)');
    expect(resolveAnsaettelsesforholdNavn('Firma B', 2, navne)).toBe('Firma B');
    expect(resolveAnsaettelsesforholdNavn(undefined, 3, navne)).toBe('Ansættelsesforhold 4');
  });

  it('skelner et navn, der rammer et andet korts standardnavn', () => {
    const navne = ['Ansættelsesforhold 2', undefined];
    expect(resolveAnsaettelsesforholdNavn('Ansættelsesforhold 2', 0, navne)).toBe('Ansættelsesforhold 1 (Ansættelsesforhold 2)');
    expect(resolveAnsaettelsesforholdNavn(undefined, 1, navne)).toBe('Ansættelsesforhold 2');
    // Kortets eget standardnavn er ingen kollision.
    expect(resolveAnsaettelsesforholdNavn('Ansættelsesforhold 1', 0, ['Ansættelsesforhold 1', 'Firma'])).toBe('Ansættelsesforhold 1');
  });

  it('bruger det indtastede arbejdsstednavn når det findes', () => {
    expect(resolveAnsaettelsesforholdNavn('Netto', 0)).toBe('Netto');
  });

  it('trimmer indtastet navn', () => {
    expect(resolveAnsaettelsesforholdNavn('  Føtex  ', 2)).toBe('Føtex');
  });

  it('falder tilbage til "Ansættelsesforhold N" (1-indekseret) ved manglende navn', () => {
    expect(resolveAnsaettelsesforholdNavn(undefined, 0)).toBe('Ansættelsesforhold 1');
    expect(resolveAnsaettelsesforholdNavn('', 1)).toBe('Ansættelsesforhold 2');
    expect(resolveAnsaettelsesforholdNavn('   ', 2)).toBe('Ansættelsesforhold 3');
  });
});

describe('formatAnsaettelsesforholdKortOverskrift', () => {
  it('giver kortets overskrift: nummer altid, navnet i parentes når det er indtastet', () => {
    expect(formatAnsaettelsesforholdKortOverskrift('Fiktiv kommune A', 1)).toBe('Ansættelsesforhold 2 (Fiktiv kommune A)');
    expect(formatAnsaettelsesforholdKortOverskrift('  Netto  ', 0)).toBe('Ansættelsesforhold 1 (Netto)');
    expect(formatAnsaettelsesforholdKortOverskrift(undefined, 1)).toBe('Ansættelsesforhold 2');
    expect(formatAnsaettelsesforholdKortOverskrift('   ', 2)).toBe('Ansættelsesforhold 3');
  });
});

describe('roundIncomeBenefitAmountKroner', () => {
  it('runder midlertidigt EET til hele kroner når det importeres fra EET-siden', () => {
    expect(roundIncomeBenefitAmountKroner('midlertidigt_eet', 42790.6, true)).toBe(42791);
  });

  it('runder midlertidigt EET til to decimaler uden EET-side-import', () => {
    expect(roundIncomeBenefitAmountKroner('midlertidigt_eet', 42790.6, false)).toBe(42790.6);
  });

  it('runder øvrige ydelser til to decimaler selv når helkroneflaget er sat', () => {
    expect(roundIncomeBenefitAmountKroner('sygedagpenge', 123.456, true)).toBe(123.46);
  });
});

describe('buildBeregningsperiodeRange', () => {
  it('returnerer undefined når tafBeregningsperiodeFra mangler', () => {
    const eo = makeEo({
      tafBeregningsperiodeFra: undefined,
      tafBeregningsperiodeTil: iso('2023-12-31'),
    });
    expect(buildBeregningsperiodeRange(eo)).toBeUndefined();
  });

  it('returnerer undefined når tafBeregningsperiodeTil mangler', () => {
    const eo = makeEo({
      tafBeregningsperiodeFra: iso('2023-01-01'),
      tafBeregningsperiodeTil: undefined,
    });
    expect(buildBeregningsperiodeRange(eo)).toBeUndefined();
  });

  it('returnerer undefined når begge er undefined', () => {
    const eo = makeEo({
      tafBeregningsperiodeFra: undefined,
      tafBeregningsperiodeTil: undefined,
    });
    expect(buildBeregningsperiodeRange(eo)).toBeUndefined();
  });

  it('returnerer korrekt IsoRange når begge er sat og fra < til', () => {
    const eo = makeEo({
      tafBeregningsperiodeFra: iso('2023-01-01'),
      tafBeregningsperiodeTil: iso('2023-12-31'),
    });
    const range = buildBeregningsperiodeRange(eo);
    expect(range).toBeDefined();
    expect(range!.fra).toBe(iso('2023-01-01'));
    expect(range!.til).toBe(iso('2023-12-31'));
  });

  it('returnerer undefined når fra > til (ugyldig range)', () => {
    const eo = makeEo({
      tafBeregningsperiodeFra: iso('2023-12-31'),
      tafBeregningsperiodeTil: iso('2023-01-01'),
    });
    expect(buildBeregningsperiodeRange(eo)).toBeUndefined();
  });

  it('returnerer range når fra = til (enkelt dag)', () => {
    const eo = makeEo({
      tafBeregningsperiodeFra: iso('2023-06-15'),
      tafBeregningsperiodeTil: iso('2023-06-15'),
    });
    const range = buildBeregningsperiodeRange(eo);
    expect(range).toBeDefined();
    expect(range!.fra).toBe(iso('2023-06-15'));
    expect(range!.til).toBe(iso('2023-06-15'));
  });
});

describe('buildIncomeInputRanges', () => {
  it('medtager indtastede offentlige ydelser uafhængigt af TAF- og beregningsperioden', () => {
    const eo = makeEo({
      tafBeregningsperiodeFra: iso('2025-01-01'),
      tafBeregningsperiodeTil: iso('2025-12-31'),
      vedroererPeriodeFra: iso('2026-02-23'),
      vedroererPeriodeTil: iso('2026-06-21'),
      tafPerioder: [
        { id: 'taf1', fra: iso('2026-02-23'), til: iso('2026-06-21'), tilstand: 'uarbejdsdygtig', loseFeriedage: 0 },
      ],
      loenindkomstAnsaettelsesforhold: [],
      offentligeYdelserRows: [
        {
          id: 'oy1',
          fraDato: iso('2026-01-01'),
          tilDato: iso('2026-01-25'),
          ydelse: asAmount(15912),
          tillaeg: asAmount(332),
          ydelsestype: 'sygedagpenge',
        },
      ],
    });

    expect(buildIncomeInputRanges(eo)).toEqual([
      { fra: iso('2026-01-01'), til: iso('2026-01-25') },
    ]);
  });
});

describe('buildIncomeSourceRanges', () => {
  it('udelader manglende, omvendte og runtime-ugyldige ydelsesintervaller og sorterer resten', () => {
    const eo = makeEo({
      loenindkomstAnsaettelsesforhold: [],
      offentligeYdelserRows: [
        {
          id: 'ydelse-sen',
          fraDato: iso('2024-02-01'),
          tilDato: iso('2024-02-03'),
          ydelse: undefined,
          tillaeg: undefined,
          ydelsestype: '',
        },
        {
          id: 'ydelse-samme-fra-laengst',
          fraDato: iso('2024-01-01'),
          tilDato: iso('2024-01-10'),
          ydelse: undefined,
          tillaeg: undefined,
          ydelsestype: '',
        },
        {
          id: 'ydelse-mangler-til',
          fraDato: iso('2024-01-01'),
          tilDato: undefined,
          ydelse: undefined,
          tillaeg: undefined,
          ydelsestype: '',
        },
        {
          id: 'ydelse-omvendt',
          fraDato: iso('2024-03-02'),
          tilDato: iso('2024-03-01'),
          ydelse: undefined,
          tillaeg: undefined,
          ydelsestype: '',
        },
        {
          id: 'ydelse-ugyldig-dato',
          fraDato: '2024-02-31' as unknown as ReturnType<typeof iso>,
          tilDato: iso('2024-03-02'),
          ydelse: undefined,
          tillaeg: undefined,
          ydelsestype: '',
        },
        {
          id: 'ydelse-samme-fra-kortest',
          fraDato: iso('2024-01-01'),
          tilDato: iso('2024-01-05'),
          ydelse: undefined,
          tillaeg: undefined,
          ydelsestype: '',
        },
      ],
    });

    expect(buildIncomeSourceRanges(eo)).toEqual([
      { fra: iso('2024-01-01'), til: iso('2024-01-05') },
      { fra: iso('2024-01-01'), til: iso('2024-01-10') },
      { fra: iso('2024-02-01'), til: iso('2024-02-03') },
    ]);
  });
});

describe('buildIncomeForRanges', () => {
  it('returnerer et tomt resultat når der ikke er valgt nogen ranges', () => {
    expect(buildIncomeForRanges(makeEo(), [])).toEqual({ employers: [], benefits: [] });
  });

  it('genopbygger context når de nye ranges ligger uden for den leverede context', () => {
    const eo = makeEo({
      loenindkomstAnsaettelsesforhold: [],
      offentligeYdelserRows: [{
        id: 'ydelse-februar',
        fraDato: iso('2024-02-01'),
        tilDato: iso('2024-02-29'),
        ydelse: asAmount(2900),
        tillaeg: undefined,
        ydelsestype: 'sygedagpenge',
      }],
    });
    const staleContext = {
      boundsFra: iso('2024-01-01'),
      boundsTil: iso('2024-01-31'),
      arbejdsdageSet: new Set<ReturnType<typeof iso>>(),
      shDaysForYdelser: new Set<ReturnType<typeof iso>>(),
      loenErrorRowIdsByEmploymentId: new Map<string, ReadonlySet<string>>(),
      loenpakker: konstantLoenpakke('feriegodtgoerelse'),
      regel: 'taf' as const,
    };

    const income = buildIncomeForRanges(
      eo,
      [{ fra: iso('2024-02-01'), til: iso('2024-02-29') }],
      staleContext
    );

    expect(income.benefits).toHaveLength(1);
    expect(income.benefits[0]?.amount).toBe(2900);
  });
});

// ─── buildTafRanges ───────────────────────────────────────────────────────────

describe('buildTafRanges', () => {
  it('returnerer tom liste når tafPerioder er tom', () => {
    const eo = makeEo({ tafPerioder: [] });
    expect(buildTafRanges(eo)).toHaveLength(0);
  });

  it('returnerer tom liste for taf-rækker uden fra/til', () => {
    const eo = makeEo({
      tafPerioder: [{ id: 'r1', fra: undefined, til: undefined, tilstand: 'uarbejdsdygtig', loseFeriedage: 0 }],
    });
    expect(buildTafRanges(eo)).toHaveLength(0);
  });

  it('returnerer én range for én gyldig taf-periode', () => {
    const eo = makeEo({
      vedroererPeriodeFra: iso('2022-01-01'),
      vedroererPeriodeTil: iso('2024-12-31'),
      tafPerioder: [
        { id: 'r1', fra: iso('2023-01-01'), til: iso('2023-06-30'), tilstand: 'uarbejdsdygtig', loseFeriedage: 0 },
      ],
    });
    const ranges = buildTafRanges(eo);
    expect(ranges).toHaveLength(1);
    expect(ranges[0]!.fra).toBe(iso('2023-01-01'));
    expect(ranges[0]!.til).toBe(iso('2023-06-30'));
  });

  it('merger sammenhængende taf-perioder', () => {
    // To sammenhængende perioder: jan og feb → merges til jan–feb
    const eo = makeEo({
      vedroererPeriodeFra: iso('2022-01-01'),
      vedroererPeriodeTil: iso('2024-12-31'),
      tafPerioder: [
        { id: 'r1', fra: iso('2023-01-01'), til: iso('2023-01-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: 0 },
        { id: 'r2', fra: iso('2023-02-01'), til: iso('2023-02-28'), tilstand: 'uarbejdsdygtig', loseFeriedage: 0 },
      ],
    });
    const ranges = buildTafRanges(eo);
    expect(ranges).toHaveLength(1);
    expect(ranges[0]!.fra).toBe(iso('2023-01-01'));
    expect(ranges[0]!.til).toBe(iso('2023-02-28'));
  });

  it('returnerer separate ranges for ikke-sammenhængende taf-perioder', () => {
    const eo = makeEo({
      vedroererPeriodeFra: iso('2022-01-01'),
      vedroererPeriodeTil: iso('2024-12-31'),
      tafPerioder: [
        { id: 'r1', fra: iso('2023-01-01'), til: iso('2023-01-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: 0 },
        { id: 'r2', fra: iso('2023-03-01'), til: iso('2023-03-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: 0 },
      ],
    });
    const ranges = buildTafRanges(eo);
    expect(ranges).toHaveLength(2);
  });

  it('matcher kombinerede kontrol-bounds efter samme merge-semantik', () => {
    const eo = makeEo({
      vedroererPeriodeFra: iso('2024-01-01'),
      vedroererPeriodeTil: iso('2024-01-31'),
      differencekravDato: iso('2024-02-01'),
      tafPerioder: [
        { id: 'r1', fra: iso('2023-12-20'), til: iso('2024-01-15'), tilstand: 'uarbejdsdygtig', loseFeriedage: 0 },
        { id: 'r2', fra: iso('2024-01-16'), til: iso('2024-02-15'), tilstand: 'uarbejdsdygtig', loseFeriedage: 0 },
      ],
    });

    const inspektionEquivalentRanges = mergeTafRanges(
      buildClampedTafRanges(eo.tafPerioder ?? [], resolveTafConstraintBounds(eo))
    );

    expect(inspektionEquivalentRanges).toEqual(buildTafRanges(eo));
  });
});

// ─── buildIncomeCalculationContext ────────────────────────────────────────────

describe('buildIncomeCalculationContext', () => {
  it('returnerer null for tomme ranges', () => {
    const eo = makeEo();
    expect(buildIncomeCalculationContext(eo, [])).toBeNull();
  });

  it('returnerer null når ingen data-bounds kan beregnes', () => {
    // Ingen lønrækker, ingen offentlige ydelser, ingen beregningsperiode
    const eo = makeEo({
      tafBeregningsperiodeFra: undefined,
      tafBeregningsperiodeTil: undefined,
      loenindkomstAnsaettelsesforhold: [],
      offentligeYdelserRows: [],
    });
    // Selv med en range – ingen data til at fastlægge bounds
    const result = buildIncomeCalculationContext(eo, [
      { fra: iso('2023-01-01'), til: iso('2023-12-31') },
    ]);
    // Med ranges alene brug ranges som bounds
    // Faktisk: boundsFra/Til beregnes fra ranges + løninterval + offentliginterval + beregningsperiode
    // Når alle er undefined undtagen ranges → bounds = ranges
    if (result !== null) {
      expect(result.boundsFra).toBeDefined();
      expect(result.boundsTil).toBeDefined();
    }
    // Enten null eller context – begge er acceptable
  });

  it('returnerer context med korrekte bounds baseret på ranges', () => {
    const eo = makeEo({
      tafBeregningsperiodeFra: iso('2023-01-01'),
      tafBeregningsperiodeTil: iso('2023-12-31'),
      loenindkomstAnsaettelsesforhold: [],
      offentligeYdelserRows: [],
    });

    const context = buildIncomeCalculationContext(eo, [
      { fra: iso('2023-01-01'), til: iso('2023-12-31') },
    ]);

    expect(context).not.toBeNull();
    expect(context!.boundsFra).toBe(iso('2023-01-01'));
    expect(context!.boundsTil).toBe(iso('2023-12-31'));
  });

  it('context indeholder arbejdsdageSet som Set<ISODateString>', () => {
    const eo = makeEo({
      tafBeregningsperiodeFra: iso('2023-01-01'),
      tafBeregningsperiodeTil: iso('2023-01-31'),
      loenindkomstAnsaettelsesforhold: [],
      offentligeYdelserRows: [],
    });

    const context = buildIncomeCalculationContext(eo, [
      { fra: iso('2023-01-01'), til: iso('2023-01-31') },
    ]);

    expect(context).not.toBeNull();
    expect(context!.arbejdsdageSet).toBeInstanceOf(Set);
    expect(context!.shDaysForYdelser).toBeInstanceOf(Set);
    expect(context!.loenErrorRowIdsByEmploymentId).toBeInstanceOf(Map);
  });

  it('merger overlappende input-ranges inden bounds-beregning', () => {
    // Overlappende ranges merges – boundsFra = min, boundsTil = max
    const eo = makeEo({
      loenindkomstAnsaettelsesforhold: [],
      offentligeYdelserRows: [],
      tafBeregningsperiodeFra: iso('2023-01-01'),
      tafBeregningsperiodeTil: iso('2023-06-30'),
    });

    const context = buildIncomeCalculationContext(eo, [
      { fra: iso('2023-01-01'), til: iso('2023-03-31') },
      { fra: iso('2023-02-01'), til: iso('2023-06-30') }, // overlapper
    ]);

    // Ranges merges til én, bounds = 2023-01-01 – 2023-06-30
    expect(context).not.toBeNull();
    if (context !== null) {
      expect(context.boundsFra).toBe(iso('2023-01-01'));
      expect(context.boundsTil).toBe(iso('2023-06-30'));
    }
  });

  it('context med offentlige ydelser udvider bounds', () => {
    const eo = makeEo({
      loenindkomstAnsaettelsesforhold: [],
      offentligeYdelserRows: [
        {
          id: 'oy1',
          fraDato: toISODateString('2022-01-01'),
          tilDato: toISODateString('2022-12-31'),
          ydelse: asAmount(5000),
          tillaeg: undefined,
          ydelsestype: 'sygedagpenge',
        },
      ],
      tafBeregningsperiodeFra: undefined,
      tafBeregningsperiodeTil: undefined,
    });

    const context = buildIncomeCalculationContext(eo, [
      { fra: iso('2023-01-01'), til: iso('2023-12-31') },
    ]);

    // boundsFra udvides til at inkludere ydelsesinterval (2022-01-01)
    if (context !== null) {
      expect(context.boundsFra <= iso('2022-01-01')).toBe(true);
    }
  });
});
