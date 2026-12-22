import { delOverenskomster } from '../../../domain/loen/overenskomstliste';

const LISTE = ['industri-og-vvs-overenskomsten', 'laerer-overenskomsten', 'bygge-anlaeg', 'rltn-overenskomst', 'kl-overenskomst']
  .map((id) => ({ id }));
const ids = (poster: readonly Readonly<{ id: string }>[]): readonly string[] => poster.map(({ id }) => id);

describe('de passende overenskomster øverst', () => {
  it.each([
    [{ arbejdsgiver: 'Privat' }, ['industri-og-vvs-overenskomsten', 'bygge-anlaeg']],
    [{ arbejdsgiver: 'Offentlig' }, ['laerer-overenskomsten', 'rltn-overenskomst', 'kl-overenskomst']],
    [{ arbejdsgiver: 'Offentlig', offentligtOmraade: 'Kommune' }, ['laerer-overenskomsten', 'kl-overenskomst']],
    [{ arbejdsgiver: 'Offentlig', offentligtOmraade: 'Region' }, ['rltn-overenskomst']],
    [{ arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat' }, []],
    [{}, []],
  ] as const)('%j', (valg, passende) => {
    const delt = delOverenskomster(LISTE, { harOverenskomst: true, overenskomstId: undefined, ...valg });
    expect(ids(delt.passende)).toEqual(passende);
    // Ingen skjules, og rækkefølgen er den samme som før.
    expect(ids(delt.oevrige)).toEqual(ids(LISTE).filter((id) => !(passende as readonly string[]).includes(id)));
  });

  it('følger den valgte overenskomst, når «Arbejdsgiver» ikke er besvaret', () => {
    const delt = delOverenskomster(LISTE, { harOverenskomst: true, overenskomstId: 'rltn-overenskomst' });
    expect(ids(delt.passende)).toEqual(['laerer-overenskomsten', 'rltn-overenskomst', 'kl-overenskomst']);
  });
});
