import { EMPTY_FIELD_ISSUE_SET } from '../../../inputCore/inputIssue';
import { buildEoTaftRows } from '../../../domain/eoRowEvaluation/eoRowTaftRows';
import { createErstatningsopgoerelseInitialValues } from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { toISODateString } from '../../../types/branded';

const iso = (value: string) => toISODateString(value);

describe('buildEoTaftRows field error priority', () => {
  it('foretrækker konkret cutoff-fejl frem for generisk dato-range-fejl', () => {
    const values = {
      ...createErstatningsopgoerelseInitialValues(),
      tafPerioder: [
        {
          id: 'taf-1',
          fra: iso('2025-06-01'),
          til: iso('2025-07-15'),
          tilstand: 'uarbejdsdygtig' as const,
          loseFeriedage: undefined,
        },
      ],
      ferieperioder: [],
    };

    const rows = buildEoTaftRows(
      values,
      EMPTY_FIELD_ISSUE_SET,
      {
        skadedatoISO: iso('2023-06-01'),
        skadelidteFodselsdato: undefined,
        erErhvervssygdom: false,
        endeligEETBeregnetDato: iso('2025-07-01'),
        midlertidigEETBeregnetDato: undefined,
        differencekravDato: undefined,
        verserendeKlageEet: false,
      }
    );

    const row = rows.find((candidate) => candidate.id === 'taf.periode.taf-1');

    expect(row?.status).toBe('error');
    expect(row?.displayValue).toBe(
      'Fejl (TAF-perioden 01-06-2025 - 15-07-2025: Der er angivet tabt arbejdsfortjeneste på eller efter datoen for afgørelse om endeligt erhvervsevnetab (01-07-2025))'
    );
    expect(row?.displayValue).not.toContain('Dato skal være mellem');
  });
});
