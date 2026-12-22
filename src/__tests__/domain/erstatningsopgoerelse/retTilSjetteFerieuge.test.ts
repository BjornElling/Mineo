import { resolveRetTilSjetteFerieuge } from '../../../domain/erstatningsopgoerelse/helpers/retTilSjetteFerieuge';

describe('resolveRetTilSjetteFerieuge', () => {
  it('følger «Overenskomst», så længe brugeren ikke har valgt', () => {
    expect(resolveRetTilSjetteFerieuge({ harOverenskomst: true, retTilSjetteFerieuge: undefined })).toBe('Ja');
    expect(resolveRetTilSjetteFerieuge({ harOverenskomst: false, retTilSjetteFerieuge: undefined })).toBe('Nej');
  });

  it('lader brugerens eget valg stå, også når det afviger fra «Overenskomst»', () => {
    expect(resolveRetTilSjetteFerieuge({ harOverenskomst: true, retTilSjetteFerieuge: 'Nej' })).toBe('Nej');
    expect(resolveRetTilSjetteFerieuge({ harOverenskomst: false, retTilSjetteFerieuge: 'Ja' })).toBe('Ja');
  });
});
