import { resolveEoIssueFocusTarget } from '../../../domain/eoRowEvaluation/eoRowIssueCatalog';
import { focusOnSenesteTil, resolveSenestSluttendePeriodeId } from '../../../domain/eoRowEvaluation/eoRowShared';
import { buildEoTaftRows } from '../../../domain/eoRowEvaluation/eoRowTaftRows';
import { createErstatningsopgoerelseInitialValues } from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { EMPTY_FIELD_ISSUE_SET } from '../../../inputCore/inputIssue';
import {
  eoOffentligeYdelserFraDatoField,
  eoTafPeriodeTilField,
  eoTafPeriodeTilstandField,
} from '../../../inputCore/catalog/erstatningsopgoerelseDescriptors';
import { toISODateString } from '../../../types/branded';

// Fejllinks skal ramme den række, beskeden handler om – ikke blot tabellens første række.
describe('EO-fejllinks til den rigtige række', () => {
  it('peger «ikke rejst krav for hele EO-perioden» på den senest sluttende periode', () => {
    const perioder = [
      { id: 'foraar', til: toISODateString('2024-06-30') },
      { id: 'vinter', til: toISODateString('2024-03-31') },
      { id: 'tom', til: undefined },
    ];
    expect(resolveSenestSluttendePeriodeId(perioder)).toBe('foraar');
    expect(focusOnSenesteTil('foraar', eoTafPeriodeTilField)).toEqual({
      focusTarget: { kind: 'fieldAddress', address: eoTafPeriodeTilField.bind('foraar').address },
    });
    expect(focusOnSenesteTil(undefined, eoTafPeriodeTilField)).toEqual({});
  });

  it('peger en manglende tilstand på TAF-rækkens tilstandscelle', () => {
    const rows = buildEoTaftRows({
      ...createErstatningsopgoerelseInitialValues(),
      kravPaaTabtArbejdsfortjeneste: 'Ja',
      tafPerioder: [
        { id: 'valgt', fra: toISODateString('2024-01-01'), til: toISODateString('2024-01-31'), tilstand: 'uarbejdsdygtig' },
        { id: 'mangler', fra: toISODateString('2024-03-01'), til: toISODateString('2024-03-31') },
      ],
    }, EMPTY_FIELD_ISSUE_SET, {
      skadedatoISO: toISODateString('2023-06-01'),
      skadelidteFodselsdato: undefined,
      erErhvervssygdom: false,
      endeligEETBeregnetDato: undefined,
      midlertidigEETBeregnetDato: undefined,
      differencekravDato: undefined,
      verserendeKlageEet: false,
    });
    const fejl = rows.filter((row) => row.status === 'error');
    expect(fejl.map((row) => row.displayValue)).toEqual(['Fejl (TAF-perioden 01-03-2024 - 31-03-2024: Tilstand er ikke angivet)']);
    expect(resolveEoIssueFocusTarget(fejl[0]!)).toEqual({
      kind: 'fieldAddress',
      address: eoTafPeriodeTilstandField.bind('mangler').address,
    });
  });

  it('peger «afgørelse uden ydelser» på den tomme indtastningsrække, ikke en udfyldt første række', () => {
    expect(resolveEoIssueFocusTarget({
      id: 'midlertidigtEetKonsistens.afgorelseUdenYdelser',
      label: 'Midlertidigt EET',
      displayValue: 'Advarsel (Der er angivet en midlertidig EET-afgørelse men ikke indtastet ydelser)',
      status: 'warning',
      summaryDisplay: 'messageOnly',
    })).toEqual({ kind: 'collectionField', template: eoOffentligeYdelserFraDatoField.template, row: 'entry' });
  });
});
