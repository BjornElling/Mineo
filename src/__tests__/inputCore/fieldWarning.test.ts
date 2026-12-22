import { buildFieldWarningMap, createFieldWarning } from '../../inputCore/fieldWarning';
import { serializeFieldAddress } from '../../inputCore/fieldAddress';
import { eoTafPeriodeTilstandField } from '../../inputCore/catalog/erstatningsopgoerelseDescriptors';

describe('buildFieldWarningMap', () => {
  const celle = eoTafPeriodeTilstandField.bind('a');
  const tekst = (...beskeder: readonly string[]) => buildFieldWarningMap(
    beskeder.map((cellMessage) => ({ cells: [celle], cellMessage })),
  ).get(serializeFieldAddress(celle.address))?.message;

  it('adskiller flere beskeder på samme celle med netop ét punktum og gentager ikke en besked', () => {
    expect(tekst('Uden punktum', 'Med punktum.', 'Uden punktum', 'Til sidst')).toBe('Uden punktum. Med punktum. Til sidst');
  });
});

describe('createFieldWarning', () => {
  it('gør en tom besked urepræsenterbar som aktiv advarsel', () => {
    expect(createFieldWarning('   ')).toBeUndefined();
  });

  it('binder warning-severity og normaliseret besked sammen', () => {
    expect(createFieldWarning('  Kontrollér værdien  ')).toEqual({
      severity: 'warning',
      message: 'Kontrollér værdien',
    });
  });
});
