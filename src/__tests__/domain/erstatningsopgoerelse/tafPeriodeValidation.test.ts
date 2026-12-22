import {
  assessTafPeriodeRows,
  evaluateTafPerioder,
  type TafPeriodeBoundsContext,
} from '../../../domain/erstatningsopgoerelse/validation/tafPeriodeValidation';
import {
  FRA_OG_TIL_DATO_IKKE_ANGIVET_MESSAGE,
  TAF_OVERLAP_LINJE,
} from '../../../domain/erstatningsopgoerelse/validation/tafRowRules';
import type { AnyFieldRef } from '../../../inputCore/fieldDescriptor';
import type { FieldIssue } from '../../../inputCore/inputIssue';
import { DATE_ORDER_ERROR_MESSAGE } from '../../../utils/dateOrderValidation';
import { toISODateString } from '../../../types/branded';

const iso = (value: string) => toISODateString(value);

const fieldRef = (id: string): AnyFieldRef => ({
  descriptor: { id, label: id, controlKind: 'text' },
  address: {},
} as unknown as AnyFieldRef);

const issue = (code: string, message: string): FieldIssue => ({
  kind: 'field',
  code,
  severity: 'error',
  field: fieldRef(code),
  reason: 'rule',
  message,
});

const context = (patch: Partial<TafPeriodeBoundsContext> = {}): TafPeriodeBoundsContext => ({
  skadedatoISO: iso('2010-01-01'),
  erErhvervssygdom: false,
  differencekravDato: undefined,
  endeligEETBeregnetDato: undefined,
  midlertidigEETBeregnetDato: undefined,
  aktivMidlertidigEETBeregnetDato: undefined,
  verserendeKlageEet: false,
  ...patch,
});

describe('evaluateTafPerioder – direkte rækkegrene', () => {
  it('deler komplethed, datoorden og overlap i den kanoniske rækkevurdering', () => {
    const rows = [
      { id: 'tom' },
      { id: 'kun-løse-dage', loseFeriedage: 3, tilstand: 'uarbejdsdygtig' as const },
      { id: 'omvendt', fra: iso('2024-01-10'), til: iso('2024-01-01'), tilstand: 'uarbejdsdygtig' as const },
      { id: 'overlap-a', fra: iso('2024-02-01'), til: iso('2024-02-10'), tilstand: 'uarbejdsdygtig' as const },
      { id: 'overlap-b', fra: iso('2024-02-05'), til: iso('2024-02-15'), tilstand: 'uarbejdsdygtig' as const },
    ];
    const assessment = assessTafPeriodeRows(rows);
    const visible = evaluateTafPerioder(rows, context());

    expect(assessment.get('tom')).toEqual({
      isActive: false,
      missingDate: undefined,
      missingTilstand: false,
      dateOrderError: false,
      hasOverlap: false,
    });
    expect(assessment.get('kun-løse-dage')?.missingDate).toEqual({
      message: FRA_OG_TIL_DATO_IKKE_ANGIVET_MESSAGE,
      field: 'fra',
    });
    expect(assessment.get('omvendt')?.dateOrderError).toBe(true);
    expect(assessment.get('overlap-a')?.hasOverlap).toBe(true);
    expect(assessment.get('overlap-b')?.hasOverlap).toBe(true);
    expect(visible.get('kun-løse-dage')?.kind).toBe('error');
    expect(visible.get('omvendt')?.kind).toBe('error');
    expect(visible.get('overlap-a')?.kind).toBe('error');
  });

  it('tæller en afvist rå dato som udfyldt i rækkevisningens delte assessment', () => {
    const rows = [{ id: 'afvist' }];
    const assessment = assessTafPeriodeRows(rows, () => ({
      fra: issue('taf.fra.format', 'Datoen kan ikke læses'),
    }));

    expect(assessment.get('afvist')).toMatchObject({
      isActive: true,
      missingDate: { message: 'Til-dato er ikke angivet', field: 'til' },
    });
  });

  it('viser samlet datomangel for en række med kun løse feriedage', () => {
    const result = evaluateTafPerioder([
      { id: 'kun-lose', loseFeriedage: 3, tilstand: 'uarbejdsdygtig' as const },
      { id: 'tom' },
    ], context());

    expect(result.get('kun-lose')).toEqual({
      kind: 'error',
      message: `TAF-perioden med 3 løse ferie-/feriefridage: ${FRA_OG_TIL_DATO_IKKE_ANGIVET_MESSAGE}`,
      field: 'fra',
    });
    expect(result.get('tom')).toEqual({ kind: 'skip' });
  });

  it('medtager kun relevante celleissues og behandler en løse-feriedage-fejl som rækkeissue', () => {
    const result = evaluateTafPerioder([
      { id: 'r1', fra: iso('2024-01-01'), til: iso('2024-01-31'), tilstand: 'uarbejdsdygtig' as const, loseFeriedage: 2 },
      { id: 'r2', fra: iso('2024-01-15'), til: iso('2024-02-01'), tilstand: 'uarbejdsdygtig' as const },
    ], context(), (rowId) => rowId === 'r1'
      ? {
          fra: issue('taf.fra.tafCutoff', 'Fra-datoen er afskåret'),
          til: issue('taf.til.rule', 'Til-datoen skal rettes'),
          loseFeriedage: issue('taf.loseFeriedage.rule', 'For mange løse feriedage'),
        }
      : {});

    expect(result.get('r1')).toEqual({
      kind: 'error',
      message: 'TAF-perioden 01-01-2024 - 31-01-2024: Til-datoen skal rettes; For mange løse feriedage; Der er overlappende TAF-perioder',
      field: 'til',
    });
    expect(result.get('r2')).toEqual({
      kind: 'error',
      message: TAF_OVERLAP_LINJE,
      field: 'fra',
      summaryDeduplicationGroup: 'taf-periode-overlap',
    });
  });

  it('forankrer en cutoff-issue fra en delvist udfyldt række før datomanglen', () => {
    const result = evaluateTafPerioder([
      { id: 'mangler-til', fra: iso('2024-08-01'), tilstand: 'uarbejdsdygtig' as const },
    ], context(), () => ({ fra: issue('taf.fra.tafCutoff', 'Fra-datoen ligger efter afskæringen') }));

    expect(result.get('mangler-til')).toEqual({
      kind: 'error',
      message: 'TAF-perioden fra 01-08-2024: Fra-datoen ligger efter afskæringen; Til-dato er ikke angivet',
      field: 'fra',
    });
  });

  it('melder en manglende tilstand på rækkens linje og fører til cellen – efter datoerne', () => {
    const rows = [
      { id: 'kun-tilstand-mangler', fra: iso('2024-01-01'), til: iso('2024-01-31') },
      { id: 'dato-og-tilstand', fra: iso('2024-02-01') },
      { id: 'kun-tilstand', tilstand: 'delvist-uarbejdsdygtig' as const },
      { id: 'udfyldt', fra: iso('2024-03-01'), til: iso('2024-03-31'), tilstand: 'delvist-uarbejdsdygtig' as const },
      { id: 'tom' },
    ];
    const result = evaluateTafPerioder(rows, context());

    expect(result.get('kun-tilstand-mangler')).toEqual({
      kind: 'error',
      message: 'TAF-perioden 01-01-2024 - 31-01-2024: Tilstand er ikke angivet',
      field: 'tilstand',
    });
    expect(result.get('dato-og-tilstand')).toEqual({
      kind: 'error',
      message: 'TAF-perioden fra 01-02-2024: Til-dato er ikke angivet; Tilstand er ikke angivet',
      field: 'til',
    });
    // En valgt tilstand gør rækken påbegyndt, også uden datoer.
    expect(result.get('kun-tilstand')).toEqual({
      kind: 'error',
      message: `TAF-perioden uden datoer: ${FRA_OG_TIL_DATO_IKKE_ANGIVET_MESSAGE}`,
      field: 'fra',
    });
    expect(result.get('udfyldt')).toEqual({ kind: 'ok' });
    expect(result.get('tom')).toEqual({ kind: 'skip' });
  });

  it('giver én fælles overlaplinje for to komplette overlappende rækker', () => {
    const result = evaluateTafPerioder([
      { id: 'første', fra: iso('2024-01-01'), til: iso('2024-01-10'), tilstand: 'uarbejdsdygtig' as const },
      { id: 'anden', fra: iso('2024-01-05'), til: iso('2024-01-15'), tilstand: 'uarbejdsdygtig' as const },
    ], context());

    expect(result.get('første')).toEqual({
      kind: 'error',
      message: TAF_OVERLAP_LINJE,
      field: 'fra',
      summaryDeduplicationGroup: 'taf-periode-overlap',
    });
    expect(result.get('anden')).toEqual({
      kind: 'error',
      message: TAF_OVERLAP_LINJE,
      field: 'fra',
      summaryDeduplicationGroup: 'taf-periode-overlap',
    });
  });

  it('prioriterer datoordrefejlen og forankrer den til til-datoen', () => {
    const result = evaluateTafPerioder([
      { id: 'omvendt', fra: iso('2024-01-10'), til: iso('2024-01-01'), tilstand: 'uarbejdsdygtig' as const },
    ], context());

    expect(result.get('omvendt')).toEqual({
      kind: 'error',
      message: `TAF-perioden 10-01-2024 - 01-01-2024: ${DATE_ORDER_ERROR_MESSAGE}`,
      field: 'til',
    });
  });

  it('forankrer en cutoff, der kun rammer til-datoen, til til-cellen', () => {
    const result = evaluateTafPerioder([
      { id: 'til-afskaaret', fra: iso('2024-01-01'), til: iso('2024-08-01'), tilstand: 'uarbejdsdygtig' as const },
    ], context({ differencekravDato: iso('2024-07-01') }));

    const evaluation = result.get('til-afskaaret');
    expect(evaluation?.kind).toBe('error');
    if (evaluation?.kind !== 'error') return;
    expect(evaluation.field).toBe('til');
    expect(evaluation.message).toContain('differencekravet er opgjort pr. (01-07-2024)');
  });

  it('forankrer en ren øvre boundsfejl til til-datoen', () => {
    const result = evaluateTafPerioder([
      { id: 'for-sen', fra: iso('2024-01-01'), til: iso('2099-01-01'), tilstand: 'uarbejdsdygtig' as const },
    ], context());

    const evaluation = result.get('for-sen');
    expect(evaluation?.kind).toBe('error');
    if (evaluation?.kind !== 'error') return;
    expect(evaluation.field).toBe('til');
    expect(evaluation.message).toContain('Dato skal være mellem 01-01-2024 og');
  });

  it('bruger anmeldelsesdatoen i den direkte erhvervssygdoms-boundsgren', () => {
    const result = evaluateTafPerioder([
      { id: 'for-tidlig', fra: iso('2013-05-31'), til: iso('2013-05-31'), tilstand: 'uarbejdsdygtig' as const },
    ], context({ skadedatoISO: iso('2018-06-01'), erErhvervssygdom: true }));

    const evaluation = result.get('for-tidlig');
    expect(evaluation?.kind).toBe('error');
    if (evaluation?.kind !== 'error') return;
    expect(evaluation.field).toBe('fra');
    expect(evaluation.message).toContain('Værdien afgrænses af: anmeldelsesdato, til-dato i samme række');
  });

  it('medtager aktive EET-datoforgreninger og respekterer en verserende klage', () => {
    const aktiv = evaluateTafPerioder([
      { id: 'aktiv', fra: iso('2024-01-01'), til: iso('2024-01-10'), tilstand: 'uarbejdsdygtig' as const },
    ], context({
      differencekravDato: iso('2025-07-01'),
      endeligEETBeregnetDato: iso('2025-08-01'),
      midlertidigEETBeregnetDato: iso('2025-09-01'),
      aktivMidlertidigEETBeregnetDato: iso('2025-09-01'),
    }));
    const klage = evaluateTafPerioder([
      { id: 'klage', fra: iso('2024-01-01'), til: iso('2024-01-10'), tilstand: 'uarbejdsdygtig' as const },
    ], context({
      endeligEETBeregnetDato: iso('2023-01-01'),
      midlertidigEETBeregnetDato: iso('2023-02-01'),
      aktivMidlertidigEETBeregnetDato: iso('2023-02-01'),
      verserendeKlageEet: true,
    }));

    expect(aktiv.get('aktiv')).toEqual({ kind: 'ok' });
    expect(klage.get('klage')).toEqual({ kind: 'ok' });

    const udenSkadedato = evaluateTafPerioder([
      { id: 'uden-skadedato', fra: iso('2024-01-01'), til: iso('2024-01-10'), tilstand: 'uarbejdsdygtig' as const },
    ], context({ skadedatoISO: undefined }));
    expect(udenSkadedato.get('uden-skadedato')).toEqual({ kind: 'ok' });
  });
});
