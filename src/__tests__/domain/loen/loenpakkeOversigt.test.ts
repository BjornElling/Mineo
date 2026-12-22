import { resolveLoenoversigt, resolveOffentligSatsvisning } from '../../../domain/loen/loenpakkeOversigt';
import type { OffentligLoenejer } from '../../../domain/loen/offentligeYdelserForSag';
import { toISODateString as iso } from '../../../types/branded';

const HK: OffentligLoenejer = { harOverenskomst: true, overenskomstId: 'hk-kl-administration-it' };
const DECEMBER_2026 = { dato: iso('2026-12-01'), svar: 'Ja' } as const;
const raekker = (ejer: OffentligLoenejer, kontekst: Parameters<typeof resolveLoenoversigt>[1] = DECEMBER_2026) =>
  resolveLoenoversigt(ejer, kontekst)?.raekker.map(({ ydelse, sats, grundlag }) => [ydelse, sats, grundlag]);

describe('«Sådan beregnes lønnen»', () => {
  it('viser HK’s tre linjer og noten om pension over 15 %', () => {
    expect(resolveLoenoversigt(HK, DECEMBER_2026)).toEqual({
      overskrift: 'Sådan beregnes lønnen – administration og it (30.11), 1. december 2026',
      raekker: [
        { ydelse: 'Pension', sats: '17,00 %', grundlag: 'Pensionsgivende løn' },
        { ydelse: 'Særlig feriegodtgørelse (ferietillæg)', sats: '2,48 %', grundlag: 'Al løn' },
      ],
      noter: [
        'Tillæggene beregnes hver for sig. Der beregnes ikke pension af fritvalg eller ferieydelser.',
        'Arbejdsgiveren betaler hele pensionsbidraget.',
        'Pension over 15,00 % kan udbetales som løn. Ved løn under ferie ændrer det ikke den samlede løn.',
      ],
    });
  });

  it('deler pensionen, når noget af den udbetales', () => {
    expect(raekker({ ...HK, fritvalgSatsvalg: 'udbetalesSomLoen' })).toEqual([
      ['Pension', '15,00 %', 'Pensionsgivende løn'],
      ['Pension udbetalt som løn', '2,00 %', 'Pensionsgivende løn'],
      ['Særlig feriegodtgørelse (ferietillæg)', '2,48 %', 'Al løn'],
    ]);
  });

  it('viser Store Bededagstillægget, mens det gives', () => {
    const navne = (dato: string) => raekker(HK, { dato: iso(dato), svar: 'Ja' })?.map(([ydelse]) => ydelse);
    expect(navne('2024-04-30')).toContain('Store Bededagstillæg');
    expect(navne('2024-05-01')).not.toContain('Store Bededagstillæg');
  });

  it('nævner, hvad en statsligt timelønnets feriegodtgørelse beregnes af, og ikke andet end staten har', () => {
    const stat: OffentligLoenejer = {
      harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat', ansaettelsesform: 'Timelønnet', pensionPct: 18.07,
    };
    expect(raekker(stat, { ...DECEMBER_2026, svar: 'Nej' })).toEqual([
      ['Pension', '18,07 %', 'Pensionsgivende løn'],
      ['Feriegodtgørelse', '12,50 %', 'Al løn (uden løn under ferie) og en tredjedel af pensionen'],
    ]);
  });

  it('er tom, når en sats mangler, uden en dato og for private', () => {
    // Pensionen er ikke angivet, og så er pakken ikke kendt.
    expect(resolveLoenoversigt({ harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat' }, DECEMBER_2026)).toBeUndefined();
    expect(resolveLoenoversigt(HK, { ...DECEMBER_2026, dato: undefined })).toBeUndefined();
    expect(resolveLoenoversigt({ harOverenskomst: false, arbejdsgiver: 'Privat' }, DECEMBER_2026)).toBeUndefined();
  });

  it('følger med satsfelterne, som kan vises uden en oversigt', () => {
    const uafklaret = resolveOffentligSatsvisning(
      { harOverenskomst: true, overenskomstId: 'kl-overenskomst' }, { ...DECEMBER_2026, til: undefined },
    );
    expect(uafklaret?.satsfelter.ferieydelse).toMatchObject({ slags: 'liste', vist: undefined });
    expect(uafklaret?.oversigt).toBeUndefined();
    expect(resolveOffentligSatsvisning(HK, { dato: iso('2024-02-01'), til: undefined, svar: 'Ja' })?.storeBededag.pct).toBe(0.45);
    expect(resolveOffentligSatsvisning({ harOverenskomst: false, arbejdsgiver: 'Privat' }, { ...DECEMBER_2026, til: undefined })).toBeUndefined();
  });
});
