import { getOverenskomsterByOrg, resolveOverenskomstDisplay } from '../../../data/overenskomstRates';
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

  it('viser de kommunale faggrupper for en kommune med fagets navn, nummer og parter i alfabetisk rækkefølge', () => {
    const delt = delOverenskomster(getOverenskomsterByOrg(undefined, undefined), {
      harOverenskomst: true, overenskomstId: undefined, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Kommune',
    });
    expect(delt.passende.map(({ id }) => resolveOverenskomstDisplay(id))).toEqual([
      'Akademikeroverenskomsten, 31.01 (Akademikerne / KL)',
      'KL-overenskomsten (Forhandlingsfællesskabet / KL)',
      'Læreroverenskomsten, 50.01 (Lærernes Centralorganisation / KL)',
      'Overenskomst for administration og IT mv., 30.11 (HK / KL)',
      'Pædagogmedhjælper- og assistentoverenskomsten, 61.01 (FOA / KL)',
      'Pædagogoverenskomsten, 60.01 (BUPL / KL)',
      'SOSU-overenskomsten, 73.01 (FOA / KL)',
      'Sygeplejerskeoverenskomsten m.fl., 70.01 (Dansk Sygeplejeråd / KL)',
    ]);
    // De mindre parter på 70.01 står ikke i navnet, men kan vælges som lønmodtagerorganisation.
    expect(ids(getOverenskomsterByOrg('Farmakonomforeningen', undefined))).toEqual(['sygeplejerske-overenskomsten']);
  });

  it('følger den valgte overenskomst, når «Arbejdsgiver» ikke er besvaret', () => {
    const delt = delOverenskomster(LISTE, { harOverenskomst: true, overenskomstId: 'rltn-overenskomst' });
    expect(ids(delt.passende)).toEqual(['laerer-overenskomsten', 'rltn-overenskomst', 'kl-overenskomst']);
  });
});
