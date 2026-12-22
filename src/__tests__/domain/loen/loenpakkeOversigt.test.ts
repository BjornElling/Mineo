import { beregnKlLoenpakke } from '../../../domain/loen/kl/klLoenpakke';
import { resolveLoenoversigt, resolveOffentligSatsvisning } from '../../../domain/loen/loenpakkeOversigt';
import { resolveYdelserForSag, type OffentligLoenejer } from '../../../domain/loen/offentligeYdelserForSag';
import { toISODateString as iso } from '../../../types/branded';

type Kontekst = Parameters<typeof resolveLoenoversigt>[1];

const HK: OffentligLoenejer = { harOverenskomst: true, overenskomstId: 'hk-kl-administration-it' };
const LAERER: OffentligLoenejer = { harOverenskomst: true, overenskomstId: 'laerer-overenskomsten' };
const DECEMBER_2026: Kontekst = { dato: iso('2026-12-01'), svar: 'Ja', loenpakker: ['ferietillaeg'] };
const BEGGE: Kontekst = { ...DECEMBER_2026, loenpakker: ['feriegodtgoerelse', 'ferietillaeg'] };

const afsnit = (ejer: OffentligLoenejer, kontekst: Kontekst = DECEMBER_2026) =>
  resolveLoenoversigt(ejer, kontekst)?.afsnit.map(({ titel, raekker }) =>
    [titel, raekker.map(({ ydelse, sats, grundlag }) => [ydelse, sats, grundlag])]);
const raekker = (ejer: OffentligLoenejer, kontekst: Kontekst = DECEMBER_2026) => {
  const viste = resolveLoenoversigt(ejer, kontekst)?.afsnit;
  expect(viste?.length ?? 1).toBe(1);
  return viste?.[0]?.raekker.map(({ ydelse, sats, grundlag }) => [ydelse, sats, grundlag]);
};
const pensionsnote = (ejer: OffentligLoenejer, kontekst: Kontekst) =>
  resolveLoenoversigt(ejer, kontekst)?.noter.find((note) => note.startsWith('Pension over'));

describe('«Sådan beregnes lønnen»', () => {
  it('viser HK’s linjer uden en titel, når sagen kun har én tilstand', () => {
    const oversigt = resolveLoenoversigt(HK, DECEMBER_2026);
    expect(oversigt).toMatchObject({
      overskrift: 'Sådan beregnes lønnen – administration og it (30.11), 1. december 2026',
      noter: [
        'Tillæggene beregnes hver for sig. Der beregnes ikke pension af fritvalg eller ferieydelser.',
        'Arbejdsgiveren betaler hele pensionsbidraget.',
        'Pension over 15,00 % kan udbetales som løn. Det ændrer ikke den samlede løn.',
      ],
    });
    expect(afsnit(HK)).toEqual([[undefined, [
      ['Pension', '17,00 %', 'Pensionsgivende løn'],
      ['Særlig feriegodtgørelse (ferietillæg)', '2,48 %', 'Al løn'],
    ]]]);
  });

  it('viser begge tilstande, når ydelserne er forskellige', () => {
    expect(afsnit(HK, BEGGE)).toEqual([
      ['Uarbejdsdygtig', [
        ['Pension', '17,00 %', 'Pensionsgivende løn'],
        ['Feriegodtgørelse', '15,00 %', 'Al løn og en tredjedel af pensionen'],
        ['Forhøjelse af ferietillæg', '1,48 %', 'Al løn'],
      ]],
      ['Delvist uarbejdsdygtig', [
        ['Pension', '17,00 %', 'Pensionsgivende løn'],
        ['Særlig feriegodtgørelse (ferietillæg)', '2,48 %', 'Al løn'],
      ]],
    ]);
  });

  it('viser kun én opstilling, når ydelserne er de samme i begge tilstande', () => {
    // Uden løn under ferie er feriegodtgørelsen den samme, uanset om man er helt eller delvist uarbejdsdygtig.
    expect(afsnit(HK, { ...BEGGE, svar: 'Nej' })?.map(([titel]) => titel)).toEqual([undefined]);
  });

  it('viser pension af aften-/nattillæg som sin egen linje med tillæggene som grundlag og aftalen som kilde', () => {
    const SOSU: OffentligLoenejer = { harOverenskomst: true, overenskomstId: 'sosu-overenskomsten' };
    const SYGEPLEJERSKE: OffentligLoenejer = { harOverenskomst: true, overenskomstId: 'sygeplejerske-overenskomsten' };
    expect(afsnit(SOSU, BEGGE)).toEqual([
      ['Uarbejdsdygtig', [
        ['Pension', '15,29 %', 'Pensionsgivende løn'],
        ['Pension af arbejdstidstillæg', '8,15 %', 'Ikke-pensionsgivende løn'],
        ['Feriegodtgørelse', '15,00 %', 'Al løn og en tredjedel af pensionen'],
        ['Forhøjelse af ferietillæg', '1,48 %', 'Al løn'],
      ]],
      ['Delvist uarbejdsdygtig', [
        ['Pension', '15,29 %', 'Pensionsgivende løn'],
        ['Pension af arbejdstidstillæg', '8,15 %', 'Ikke-pensionsgivende løn'],
        ['Særlig feriegodtgørelse (ferietillæg)', '2,48 %', 'Al løn'],
      ]],
    ]);
    expect(raekker(SYGEPLEJERSKE)).toEqual([
      ['Pension', '14,66 %', 'Pensionsgivende løn'],
      ['Pension udbetalt som løn', '0,34 %', 'Pensionsgivende løn'],
      ['Pension af arbejdstidstillæg', '8,15 %', 'Ikke-pensionsgivende løn'],
      ['Særlig feriegodtgørelse (ferietillæg)', '2,83 %', 'Al løn'],
    ]);
    // Før 2026 er satsen den laveste af to, og det står i henvisningen.
    expect(resolveLoenoversigt(SOSU, { ...DECEMBER_2026, dato: iso('2025-12-31') })?.kilder[0]).toContain(
      '73.01 Overenskomst for social- og sundhedspersonale, OK24: § 11, stk. 1-2; § 11, stk. 8a (weekendtillæg, den laveste af to satser)',
    );
    // De øvrige faggrupper har ingen pension af tillæggene.
    for (const navn of ['paedagog', 'paedagogmedhjaelper', 'akademiker']) {
      expect(raekker({ harOverenskomst: true, overenskomstId: `${navn}-overenskomsten` })?.map(([ydelse]) => ydelse))
        .not.toContain('Pension af arbejdstidstillæg');
    }
  });

  it('siger kun, at udbetaling af pension er uden betydning, når det er sandt', () => {
    const UDBETALES = 'Pension over 15,00 % kan udbetales som løn. ';
    expect(pensionsnote(HK, DECEMBER_2026)).toBe(`${UDBETALES}Det ændrer ikke den samlede løn.`);
    expect(pensionsnote(HK, { ...BEGGE, loenpakker: ['feriegodtgoerelse'] })).toBe(`${UDBETALES}Det giver lidt højere feriegodtgørelse.`);
    expect(pensionsnote(HK, BEGGE)).toBe(
      `${UDBETALES}Ved uarbejdsdygtighed giver det lidt højere feriegodtgørelse, og ved delvis uarbejdsdygtighed ændrer det ikke den samlede løn.`,
    );
  });

  it('noten passer med beregningen i begge tilstande', () => {
    const ialt = (loenpakke: 'feriegodtgoerelse' | 'ferietillaeg', fritvalgSatsvalg?: 'udbetalesSomLoen') => {
      const opslag = resolveYdelserForSag({ ...HK, ...(fritvalgSatsvalg && { fritvalgSatsvalg }) }, iso('2026-12-01'), loenpakke, 'Ja');
      if (opslag?.status !== 'ok') throw new Error('forventede kendte satser');
      return beregnKlLoenpakke({ pensionsgivende: 35_000, ikkePensionsgivende: 0 }, opslag.ydelser).ialt;
    };
    // 2 % af 35.000 kr. er 700 kr. Kun to tredjedele heraf er nyt i feriegodtgørelsens grundlag: 466,67 x 15 % = 70,00 kr.
    expect(ialt('feriegodtgoerelse')).toBe(47_015.5);
    expect(ialt('feriegodtgoerelse', 'udbetalesSomLoen') - ialt('feriegodtgoerelse')).toBeCloseTo(70, 6);
    expect(ialt('ferietillaeg')).toBe(41_818);
    expect(ialt('ferietillaeg', 'udbetalesSomLoen')).toBe(41_818);
  });

  it('deler pensionen, når noget af den udbetales', () => {
    expect(raekker({ ...HK, fritvalgSatsvalg: 'udbetalesSomLoen' })).toEqual([
      ['Pension', '15,00 %', 'Pensionsgivende løn'],
      ['Pension udbetalt som løn', '2,00 %', 'Pensionsgivende løn'],
      ['Særlig feriegodtgørelse (ferietillæg)', '2,48 %', 'Al løn'],
    ]);
  });

  it('viser Store Bededagstillægget, mens det gives', () => {
    const navne = (dato: string) => raekker(HK, { ...DECEMBER_2026, dato: iso(dato) })?.map(([ydelse]) => ydelse);
    expect(navne('2024-04-30')).toContain('Store Bededagstillæg');
    expect(navne('2024-05-01')).not.toContain('Store Bededagstillæg');
  });

  it('nævner, hvad en statsligt timelønnets feriegodtgørelse beregnes af, og ikke andet end staten har', () => {
    const stat: OffentligLoenejer = {
      harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat', ansaettelsesform: 'Timelønnet', pensionPct: 18.07,
    };
    expect(raekker(stat, { ...DECEMBER_2026, svar: 'Nej' })).toEqual([
      ['Pension', '18,07 %', 'Pensionsgivende løn'],
      ['Feriegodtgørelse', '12,50 %', 'Al løn og en tredjedel af pensionen'],
    ]);
  });

  it('nævner aftalerne bag satserne med paragraf og uden programmets egne noter', () => {
    const kilder = resolveLoenoversigt(LAERER, DECEMBER_2026)?.kilder ?? [];
    expect(kilder.length).toBeGreaterThan(0);
    expect(kilder.some((kilde) => kilde.startsWith('50.01 '))).toBe(true);
    kilder.forEach((kilde) => {
      expect(kilde).toMatch(/§|s\. \d/u);
      expect(kilde).not.toMatch(/kopi|læst i gengivelse/u);
    });
  });

  it('er tom, når en sats mangler, uden en dato og for private', () => {
    // Pensionen er ikke angivet, og så er pakken ikke kendt.
    expect(resolveLoenoversigt({ harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat' }, DECEMBER_2026)).toBeUndefined();
    expect(resolveLoenoversigt(HK, { ...DECEMBER_2026, dato: undefined })).toBeUndefined();
    expect(resolveLoenoversigt({ harOverenskomst: false, arbejdsgiver: 'Privat' }, DECEMBER_2026)).toBeUndefined();
  });

  it('følger med satsfelterne, som kan vises uden en oversigt', () => {
    const kontekst = { ...DECEMBER_2026, til: undefined };
    const uafklaret = resolveOffentligSatsvisning({ harOverenskomst: true, overenskomstId: 'kl-overenskomst' }, kontekst);
    expect(uafklaret?.satsfelter.ferieydelse).toMatchObject({ slags: 'liste', vist: undefined });
    expect(uafklaret?.oversigt).toBeUndefined();
    expect(resolveOffentligSatsvisning(HK, { ...kontekst, dato: iso('2024-02-01') })?.storeBededag.pct).toBe(0.45);
    expect(resolveOffentligSatsvisning({ harOverenskomst: false, arbejdsgiver: 'Privat' }, kontekst)).toBeUndefined();
  });
});
