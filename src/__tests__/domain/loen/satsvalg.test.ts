import {
  resolveOffentligeSatsfelter,
  resolveOffentligStoreBededagForklaring,
  resolveTimeloennetFeriesatsAdvarsel,
  type OffentligeSatsfelter,
  type Satsfelt,
} from '../../../domain/loen/satsvalg';
import type { OffentligLoenejer } from '../../../domain/loen/offentligeYdelserForSag';
import { toISODateString as iso } from '../../../types/branded';

type Ejer = Parameters<typeof resolveOffentligeSatsfelter>[0];
type Liste = Extract<OffentligeSatsfelter[Satsfelt], Readonly<{ slags: 'liste' }>>;

const HK: Ejer = { harOverenskomst: true, overenskomstId: 'hk-kl-administration-it' };
const LAERER: Ejer = { harOverenskomst: true, overenskomstId: 'laerer-overenskomsten' };
const KL: Ejer = { harOverenskomst: true, overenskomstId: 'kl-overenskomst' };
const uden = (offentligtOmraade: 'Kommune' | 'Region' | 'Stat'): Ejer => ({ harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade });
const DECEMBER_2026 = { dato: iso('2026-12-01'), til: iso('2026-12-31'), svar: 'Ja', harLoenudvikling: true } as const;

const felter = (ejer: Ejer, kontekst: Parameters<typeof resolveOffentligeSatsfelter>[1] = DECEMBER_2026): OffentligeSatsfelter => {
  const visning = resolveOffentligeSatsfelter(ejer, kontekst);
  if (visning === undefined) throw new Error('forventede offentlige satsfelter');
  return visning;
};
const liste = (visning: OffentligeSatsfelter[Satsfelt]): Liste => {
  if (visning.slags !== 'liste') throw new Error(`forventede en liste, fik ${visning.slags}`);
  return visning;
};
const tekst = (visning: OffentligeSatsfelter[Satsfelt], vaerdi: string): string | undefined =>
  liste(visning).muligheder.find((mulighed) => mulighed.vaerdi === vaerdi)?.tekst;
const vistTekst = (visning: OffentligeSatsfelter[Satsfelt]): string | undefined => {
  const { vist } = liste(visning);
  return vist === undefined ? undefined : tekst(visning, vist);
};

describe('satslisterne for en offentligt ansat', () => {
  it('findes ikke, når de private regler gælder, eller området mangler', () => {
    expect(resolveOffentligeSatsfelter({ harOverenskomst: false, arbejdsgiver: 'Privat' }, DECEMBER_2026)).toBeUndefined();
    expect(resolveOffentligeSatsfelter({ harOverenskomst: false, arbejdsgiver: 'Offentlig' }, DECEMBER_2026)).toBeUndefined();
    expect(resolveOffentligeSatsfelter({ harOverenskomst: true, overenskomstId: 'industri-og-vvs-overenskomsten' }, DECEMBER_2026)).toBeUndefined();
  });

  it('viser overenskomstens forvalg med sats og gruppe', () => {
    const hk = felter(HK);
    expect([hk.pension, hk.fritvalg, hk.ferieydelse].map(vistTekst)).toEqual([
      '17,00 % – grundløn trin 14–42', '0,00 % – går til pension', '2,48 % (de fleste, bl.a. HK, pædagoger og SOSU-personale)',
    ]);
    const laerer = felter(LAERER);
    expect([laerer.pension, laerer.fritvalg, laerer.ferieydelse].map(vistTekst)).toEqual([
      '17,30 % – lærere m.fl.', '1,64 % – udbetales som løn', '2,68 % (lærere og ernæringsprofessionelle)',
    ]);
    // Hver gruppe viser sin egen sats, ikke den valgtes.
    expect(tekst(hk.pension, '30.11-trin-43-49')).toBe('18,71 % – grundløn trin 43–49');
    expect(liste(hk.pension).muligheder.at(-1)).toEqual({ vaerdi: 'andenSats', tekst: 'Anden sats' });
    expect(liste(hk.pension).visProcentfelt).toBe(false);
  });

  it('viser satserne på datoen, men ændrer ikke valget', () => {
    const valgt: Ejer = { ...HK, pensionSatsvalg: '30.11-uu-vejledere' };
    expect(vistTekst(felter(valgt).pension)).toBe('17,00 % – UU-vejledere');
    // To grupper med samme sats i 2026 følger hver sin serie bagefter.
    const juni2027 = { ...DECEMBER_2026, dato: iso('2027-06-01'), til: iso('2027-06-30') };
    expect(vistTekst(felter(valgt, juni2027).pension)).toBe('18,94 % – UU-vejledere');
    expect(vistTekst(felter(HK, juni2027).pension)).toBe('18,00 % – grundløn trin 14–42');
  });

  it('lader pension og fritvalg følge hinanden uden at ændre det andet valg', () => {
    const udbetalt = felter({ ...HK, fritvalgSatsvalg: 'udbetalesSomLoen' });
    expect([udbetalt.pension, udbetalt.fritvalg].map(vistTekst)).toEqual(['15,00 % – grundløn trin 14–42', '2,00 % – udbetales som løn']);
    const tilPension = felter({ ...LAERER, fritvalgSatsvalg: 'gaarTilPension' });
    expect([tilPension.pension, tilPension.fritvalg].map(vistTekst)).toEqual(['18,94 % – lærere m.fl.', '0,00 % – går til pension']);
    // Listen over fritvalg viser, hvad det andet valg ville give.
    expect(tekst(felter(HK).fritvalg, 'udbetalesSomLoen')).toBe('2,00 % – udbetales som løn');
  });

  const HELE_BIDRAGET = 'Angiv hele pensionsbidraget, også den del, der på lønsedlen kan stå som eget bidrag.';

  it('åbner procentfeltet ved «Anden sats» til pension og siger, hvad der skal skrives', () => {
    const ejer: Ejer = { ...HK, pensionSatsvalg: 'andenSats', pensionPct: 19 };
    expect(felter(ejer).pension).toMatchObject({
      vist: 'andenSats',
      visProcentfelt: true,
      info: `${HELE_BIDRAGET}\nEr bidraget steget undervejs, kan stigningen angives med lønudviklingen «Manuelt angivet».`,
      noter: ['Satsen er den samme i alle perioder.'],
    });
    // Årsløn har ikke feltet «Lønudvikling».
    expect(felter(ejer, { ...DECEMBER_2026, harLoenudvikling: false }).pension).toMatchObject({ info: HELE_BIDRAGET });
  });

  it('har ikke «Anden sats» til ferietillæg, men viser den sats, en sag allerede har', () => {
    const muligheder = (ejer: Ejer) => liste(felter(ejer).ferieydelse).muligheder;
    expect(muligheder(HK).some(({ vaerdi }) => vaerdi === 'andenSats')).toBe(false);
    const tidligere: Ejer = { ...HK, feriePct: 1 };
    expect(muligheder(tidligere).at(-1)).toEqual({ vaerdi: 'andenSats', tekst: '1,00 % (angivet i sagen)' });
    expect(felter(tidligere).ferieydelse).toMatchObject({
      vist: 'andenSats', visProcentfelt: true, noter: ['Satsen er den samme i alle perioder til og med 31. december 2027.'],
    });
  });

  it('kræver et valg af ferietillæg, hvor overenskomsten dækker flere grupper', () => {
    expect(liste(felter(KL).ferieydelse).vist).toBeUndefined();
    expect(liste(felter(uden('Kommune')).ferieydelse).vist).toBeUndefined();
    // Staten har én sats, så der er intet at vælge mellem.
    expect(vistTekst(felter(uden('Stat')).ferieydelse)).toBe('2,02 % (alle statsansatte)');
  });

  it('har åbne felter til pension og fritvalg, hvor programmet ikke kender grupperne', () => {
    const { pension, fritvalg } = felter(uden('Region'));
    expect(pension).toEqual({
      slags: 'aabent',
      info: `${HELE_BIDRAGET}\nEr bidraget steget undervejs, kan stigningen angives med lønudviklingen «Manuelt angivet».`,
      noter: ['Satsen er den samme i alle perioder.'],
    });
    expect(fritvalg).toEqual({ slags: 'aabent', noter: [] });
  });

  it('viser feriegodtgørelsens grupper for en timelønnet, og et valg fra månedslønnen følger ikke med', () => {
    const { ferieydelse } = felter({ ...HK, ansaettelsesform: 'Timelønnet', ferietillaegSatsvalg: 'ferietillaeg-laerere' }, { ...DECEMBER_2026, svar: 'Nej' });
    expect(vistTekst(ferieydelse)).toBe('15,45 % (de fleste timelønnede)');
    expect(liste(ferieydelse).muligheder.some(({ vaerdi }) => vaerdi === 'ferietillaeg-laerere')).toBe(false);
  });

  it('viser kun gruppernes navne uden en dato', () => {
    expect(vistTekst(felter(HK, { ...DECEMBER_2026, dato: undefined }).pension)).toBe('Grundløn trin 14–42');
  });
});

describe('listerne for de øvrige kommunale faggrupper', () => {
  const ejer = (navn: string, patch: Partial<Ejer> = {}): Ejer => ({ harOverenskomst: true, overenskomstId: `${navn}-overenskomsten`, ...patch });
  const paa = (dato: string) => ({ ...DECEMBER_2026, dato: iso(dato), til: iso(dato) });

  it.each([
    // Pædagogers pension er ikke over de 15 %, som den skal overstige, for at en del kan udbetales.
    ['paedagog', '15,00 % – pædagoger m.fl.', undefined, '2,48 % (de fleste, bl.a. HK, pædagoger og SOSU-personale)'],
    ['paedagogmedhjaelper', '14,16 % – pædagogmedhjælpere', '0,00 % – går til pension', '2,48 % (de fleste, bl.a. HK, pædagoger og SOSU-personale)'],
    ['sosu', '15,29 % – SOSU-hjælpere, SOSU-assistenter m.fl.', '0,00 % – går til pension', '2,48 % (de fleste, bl.a. HK, pædagoger og SOSU-personale)'],
    // 15,00 %, hvoraf 0,34 % er løn, når den ansatte ikke har valgt andet.
    ['sygeplejerske', '14,66 % – syge- og sundhedsplejersker', '0,34 % – udbetales som løn', '2,83 % (sygeplejersker, ergo- og fysioterapeuter, jordemødre m.fl. og deres ledere, dog ikke kandidater)'],
    ['akademiker', '21,00 % – akademikere', '0,00 % – går til pension', '2,48 % (de fleste, bl.a. HK, pædagoger og SOSU-personale)'],
  ])('%s i december 2026', (navn, pension, fritvalg, ferietillaeg) => {
    const visning = felter(ejer(navn));
    expect([visning.pension, visning.ferieydelse].map(vistTekst)).toEqual([pension, ferietillaeg]);
    if (fritvalg === undefined) expect(visning.fritvalg).toMatchObject({ slags: 'laast', pct: 0 });
    else expect(vistTekst(visning.fritvalg)).toBe(fritvalg);
  });

  it('følger dagen, hvor standarden skifter fra løn til pension', () => {
    const [foer, efter] = ['2025-12-31', '2026-01-01'].map((dato) => felter(ejer('sosu'), paa(dato)));
    expect([foer!.pension, foer!.fritvalg].map(vistTekst)).toEqual(['14,00 % – SOSU-hjælpere, SOSU-assistenter m.fl.', '1,29 % – udbetales som løn']);
    expect([efter!.pension, efter!.fritvalg].map(vistTekst)).toEqual(['15,29 % – SOSU-hjælpere, SOSU-assistenter m.fl.', '0,00 % – går til pension']);
  });

  it('kandidater på 70.01 får deres eget ferietillæg, men brugerens valg går forud', () => {
    const kandidat = ejer('sygeplejerske', { pensionSatsvalg: '70.01-kandidater' });
    expect(vistTekst(felter(kandidat).pension)).toBe('21,00 % – kandidater (protokollat 5)');
    expect(vistTekst(felter(kandidat).ferieydelse)).toBe('2,48 % (kandidater i sundhedsfag)');
    expect(vistTekst(felter({ ...kandidat, ferietillaegSatsvalg: 'ferietillaeg-70.01' }).ferieydelse)).toMatch(/^2,83 %/u);
  });

  it('en timelønnet har intet fritvalg og ser ikke grupper, som kun findes for månedslønnede', () => {
    const vis = (form: 'Månedslønnet' | 'Timelønnet') => felter(ejer('sosu', { ansaettelsesform: form }), { ...DECEMBER_2026, svar: form === 'Timelønnet' ? 'Nej' : 'Ja' });
    const harHjemmehjaelpere = (visning: OffentligeSatsfelter) =>
      liste(visning.pension).muligheder.some(({ vaerdi }) => vaerdi === '73.01-hjemmehjaelpere-mfl-maaned');
    expect(harHjemmehjaelpere(vis('Månedslønnet'))).toBe(true);
    expect(harHjemmehjaelpere(vis('Timelønnet'))).toBe(false);
    expect(liste(vis('Timelønnet').pension).muligheder.at(-1)?.vaerdi).toBe('andenSats');
    expect(vis('Timelønnet').fritvalg).toEqual({
      slags: 'laast', pct: 0, forklaring: 'Hele pensionsbidraget går til pension. Der er intet frit valg med den valgte pensionssats.',
    });
    // Valgte brugeren gruppen som månedslønnet, skal der vælges igen. En anden gruppes sats må ikke træde i stedet.
    const skiftet = felter(ejer('sosu', { ansaettelsesform: 'Timelønnet', pensionSatsvalg: '73.01-hjemmehjaelpere-mfl-maaned' }), { ...DECEMBER_2026, svar: 'Nej' });
    expect(liste(skiftet.pension).vist).toBeUndefined();
  });

  it('viser en sats, der ikke kendes på datoen, uden et tal', () => {
    const terapeut = ejer('sygeplejerske', { pensionSatsvalg: '70.01-psykomotoriske-terapeuter' });
    expect(vistTekst(felter(terapeut, paa('2028-01-01')).pension)).toBe('Psykomotoriske terapeuter (ingen sats på datoen)');
  });
});

describe('kommende ændringer under feltet', () => {
  const noter = (ejer: Ejer, felt: Satsfelt, til: string): readonly string[] =>
    liste(felter(ejer, { ...DECEMBER_2026, til: iso(til) })[felt]).noter;

  it('nævner hver ændring frem til sagens sidste dag og ikke senere', () => {
    expect(noter(HK, 'pension', '2027-03-31')).toEqual([]);
    expect(noter(HK, 'pension', '2027-04-01')).toEqual(['Stiger til 18,00 % den 1. april 2027']);
    expect(noter(HK, 'ferieydelse', '2028-01-01')).toEqual(['Ophører 31. december 2027']);
  });

  it('følger det valgte: pensionen over grænsen udbetales, så kun fritvalget stiger', () => {
    const udbetalt: Ejer = { ...HK, fritvalgSatsvalg: 'udbetalesSomLoen' };
    expect(noter(udbetalt, 'pension', '2027-12-31')).toEqual([]);
    expect(noter(udbetalt, 'fritvalg', '2027-12-31')).toEqual(['Stiger til 3,00 % den 1. april 2027']);
  });
});

describe('låste felter har en værdi og en forklaring', () => {
  it('låser fritvalg og ferietillæg, når fritvalgsordningen gælder', () => {
    const { fritvalg, ferieydelse } = felter(LAERER, { ...DECEMBER_2026, dato: iso('2028-02-01'), til: iso('2028-02-29') });
    const forklaring = 'Fra 1. januar 2028 følger satsen af overenskomsternes fritvalgsordning.';
    expect(fritvalg).toEqual({ slags: 'laast', pct: 4.18, forklaring });
    expect(ferieydelse).toEqual({ slags: 'laast', pct: 0, forklaring });
  });

  it('låser SH/SO ved almindelig løn på helligdage, men aldrig en sats, der allerede er skrevet', () => {
    expect(felter({ ...HK, loenPaaHelligdage: 'Almindelig løn' }).shSo).toMatchObject({ slags: 'laast', pct: 0 });
    expect(felter({ ...HK, loenPaaHelligdage: 'SH-udbetaling' }).shSo).toEqual({ slags: 'aabent', noter: [] });
    expect(felter({ ...HK, loenPaaHelligdage: 'Almindelig løn', shSoPct: 4 }).shSo).toEqual({ slags: 'aabent', noter: [] });
  });

  it('forklarer Store Bededagstillægget med områdets egne datoer', () => {
    expect(resolveOffentligStoreBededagForklaring(HK, 'Ja'))
      .toBe('Gives kun fra 1. januar 2024 til 30. april 2024. Derefter indgår det i den særlige feriegodtgørelse.');
    expect(resolveOffentligStoreBededagForklaring(uden('Stat'), 'Ja'))
      .toBe('Gives kun fra 1. januar 2024 til 31. marts 2024. Derefter indgår det i den særlige feriegodtgørelse.');
    expect(resolveOffentligStoreBededagForklaring({ harOverenskomst: false, arbejdsgiver: 'Privat' }, 'Ja')).toBeUndefined();
  });
});

describe('feriegodtgørelsen for en offentligt timelønnet', () => {
  const timeloennet = (ejer: Ejer): OffentligLoenejer => ({ ...ejer, ansaettelsesform: 'Timelønnet' });

  it('advarer om grundsatsen, hvor alle har ret til 6. ferieuge', () => {
    expect(resolveTimeloennetFeriesatsAdvarsel(timeloennet(HK), 12.5)).toBe(
      'Timelønnede kommunalt ansatte får også betaling for 6. ferieuge og en forhøjelse. Kontrollér, om 12,50 % er den samlede feriegodtgørelse',
    );
    expect(resolveTimeloennetFeriesatsAdvarsel(timeloennet(uden('Region')), 12.5)).toContain('regionalt ansatte');
  });

  it.each<[string, OffentligLoenejer, number | undefined]>([
    ['den samlede sats', timeloennet(HK), 15.45],
    ['ingen sats', timeloennet(HK), undefined],
    ['månedslønnet', HK, 12.5],
    ['staten, hvor ikke alle har ret', timeloennet(uden('Stat')), 12.5],
    ['privat', { harOverenskomst: false, arbejdsgiver: 'Privat', ansaettelsesform: 'Timelønnet' }, 12.5],
  ])('advarer ikke: %s', (_navn, ejer, sats) => {
    expect(resolveTimeloennetFeriesatsAdvarsel(ejer, sats)).toBeUndefined();
  });
});
