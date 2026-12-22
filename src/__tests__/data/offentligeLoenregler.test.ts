import {
  FERIEFORMER,
  slaaSatsOp,
  validerOffentligeLoenregler,
  validerSatsserie,
  type Kilde,
  type OffentligeLoenregler,
  type Omraaderegler,
  type Regelsaet,
  type Satsserie,
} from '../../data/offentligeLoenregler';
import { OFFENTLIGE_LOENREGLER } from '../../data/offentligeLoenreglerRegister';
import { STORE_BEDEDAG_PCT, STORE_BEDEDAG_START } from '../../data/indskudteLoentillaeg';
import { overenskomstBeregningsdata } from '../../data/overenskomstRates';
import { toISODateString as iso } from '../../types/branded';

const kilde: Kilde = { dokument: 'Test', sted: '§ 1', link: 'https://example.test/kilde.pdf', status: 'faerdigTekst' };
const trin = (dato: string, pct: number) => ({ fraOgMed: iso(dato), pct, kilde });

const { omraader, overenskomster, udenOverenskomst } = OFFENTLIGE_LOENREGLER;
const LAERER = overenskomster['laerer-overenskomsten'];
const HK = overenskomster['hk-kl-administration-it'];

const alleRegelsaet: readonly Regelsaet[] = [...Object.values(overenskomster), ...Object.values(udenOverenskomst)];
const ferieydelsesgrupper = Object.values(omraader)
  .flatMap((omraade) => FERIEFORMER.flatMap((ferieform) => omraade.ferieydelsesgrupper[ferieform]));
const pensionsgrupper = alleRegelsaet.flatMap(({ pension }) => pension.slags === 'satsgrupper' ? pension.grupper : []);

describe('slaaSatsOp', () => {
  const serie: Satsserie = {
    trin: [trin('2024-01-01', 1), { fraOgMed: iso('2025-01-01'), uafklaret: 'Kilderne er uenige.' }, trin('2026-01-01', 3)],
    ophoer: { sidsteDag: iso('2026-12-31'), kilde },
  };

  it.each([
    ['2023-12-31', { status: 'foerSatserne', foersteDag: '2024-01-01' }],
    ['2024-01-01', { status: 'kendt', pct: 1 }],
    ['2024-12-31', { status: 'kendt', pct: 1 }],
    ['2025-01-01', { status: 'uafklaret', forklaring: 'Kilderne er uenige.' }],
    ['2026-12-31', { status: 'kendt', pct: 3 }],
    ['2027-01-01', { status: 'ophoert', sidsteDag: '2026-12-31' }],
  ])('%s', (dato, forventet) => {
    expect(slaaSatsOp(serie, iso(dato))).toMatchObject(forventet);
  });

  it('fører den seneste sats frem, når serien ikke har en ophørsdato', () => {
    expect(slaaSatsOp({ trin: [trin('2024-01-01', 1)] }, iso('2040-01-01'))).toMatchObject({ status: 'kendt', pct: 1 });
  });
});

describe('validering af en satsserie', () => {
  it.each<[string, Satsserie, RegExp]>([
    ['datoer i forkert rækkefølge', { trin: [trin('2025-01-01', 1), trin('2024-01-01', 2)] }, /strengt stigende/],
    ['to satser på samme dag', { trin: [trin('2024-01-01', 1), trin('2024-01-01', 2)] }, /strengt stigende/],
    ['et nul, ingen har aftalt', { trin: [trin('2024-01-01', 0)] }, /udtrykkeligt aftalt/],
    ['et tal, der ikke er et tal', { trin: [trin('2024-01-01', Number.NaN)] }, /procenttal/],
    ['en sats uden link til kilden', { trin: [{ ...trin('2024-01-01', 1), kilde: { ...kilde, link: '' } }] }, /link/],
    ['en sats uden sted i kilden', { trin: [{ ...trin('2024-01-01', 1), kilde: { ...kilde, sted: ' ' } }] }, /dokument og sted/],
    ['et uafklaret trin uden forklaring', { trin: [{ fraOgMed: iso('2024-01-01'), uafklaret: '' }] }, /forklaring/],
    ['et ophør før den sidste sats', { trin: [trin('2024-01-01', 1)], ophoer: { sidsteDag: iso('2023-12-31'), kilde } }, /før den sidste sats/],
  ])('afviser %s', (_navn, serie, fejl) => {
    expect(() => validerSatsserie(serie, 'test')).toThrow(fejl);
  });

  it('accepterer et udtrykkeligt aftalt nul', () => {
    expect(() => validerSatsserie({ trin: [{ ...trin('2024-01-01', 0), aftaltNul: true }] }, 'test')).not.toThrow();
  });
});

describe('validering af regelsæt og områder', () => {
  const medLaerer = (aendring: Partial<Regelsaet>): OffentligeLoenregler => ({
    ...OFFENTLIGE_LOENREGLER,
    overenskomster: { ...overenskomster, 'laerer-overenskomsten': { ...LAERER, ...aendring } },
  });
  const medKommune = (aendring: Partial<Omraaderegler>): OffentligeLoenregler => ({
    ...OFFENTLIGE_LOENREGLER,
    omraader: { ...omraader, Kommune: { ...omraader.Kommune, ...aendring } },
  });
  /** Omgår typen, som data fra en skrivefejl i en `as`-konvertering ville gøre. */
  const udenOphoer = <T extends Satsserie>(serie: T): T => ({ ...serie, ophoer: undefined });

  it('accepterer programmets egne data', () => {
    expect(() => validerOffentligeLoenregler(OFFENTLIGE_LOENREGLER)).not.toThrow();
  });

  it.each<[string, OffentligeLoenregler, RegExp]>([
    ['samme gruppe-id to gange', medLaerer({ pension: HK.pension }), /findes to gange/],
    ['ingen pensionsgrupper', medLaerer({ pension: { slags: 'satsgrupper', grupper: [] as never } }), /mindst én gruppe/],
    ['et forvalg, der ikke findes', medLaerer({ pension: { ...LAERER.pension, forvalgt: 'ukendt' } as Regelsaet['pension'] }), /pensionsgruppe "ukendt" findes ikke/],
    ['et forvalgt ferietillæg fra et andet område', medLaerer({ forhaandsvalgtFerieydelsesgruppe: { loenUnderFerie: 'stat-ferietillaeg' } }), /findes ikke for loenUnderFerie/],
    [
      'et midlertidigt løntillæg uden ophør',
      medLaerer({ midlertidigtLoentillaeg: [{ ferieformer: ['loenUnderFerie'], serie: udenOphoer(HK.midlertidigtLoentillaeg![0].serie) }] }),
      /ophørsdato/,
    ],
    [
      'to supplementer til samme ansættelsesform',
      medLaerer({ supplement: [LAERER.supplement![0], LAERER.supplement![0]] }),
      /to satser for samme ansættelsesform/,
    ],
    ['6. ferieuge uden ophør', medKommune({ sjetteFerieuge: udenOphoer(omraader.Kommune.sjetteFerieuge) }), /ophørsdato/],
    [
      'en dag uden hverken 6. ferieuge eller det årlige bidrag',
      medKommune({ sjetteFerieuge: { ...omraader.Kommune.sjetteFerieuge, ophoer: { sidsteDag: iso('2026-12-30'), kilde } } }),
      /dagen efter 6\. ferieuge/,
    ],
    [
      'en fritvalgsordning, der begynder, før ferietillægget ophører',
      medKommune({ fritvalgsordning: { ...omraader.Kommune.fritvalgsordning, fraOgMed: iso('2027-12-31') } }),
      /dagen før fritvalgsordningen/,
    ],
    ['et område under et forkert navn', { ...OFFENTLIGE_LOENREGLER, omraader: { ...omraader, Region: omraader.Stat } }, /forkert navn/],
  ])('afviser %s', (_navn, regler, fejl) => {
    expect(() => validerOffentligeLoenregler(regler)).toThrow(fejl);
  });
});

describe('programmets data', () => {
  it('har et regelsæt for hver offentlig overenskomst på listen og ingen andre', () => {
    expect(Object.keys(overenskomster).sort())
      .toEqual(overenskomstBeregningsdata.offentligeOverenskomster.map(({ id }) => id).sort());
  });

  it('bevarer gruppernes id, som gemte sager henviser til', () => {
    // Et id må tilføjes, men aldrig ændres eller fjernes.
    expect(pensionsgrupper.map(({ id }) => id)).toEqual([
      '50.01-laerere', '50.01-93-gruppen', '50.01-erhvervsvejledere',
      '30.11-trin-14-42', '30.11-trin-43-49', '30.11-uu-vejledere', '30.11-forsorgshjem-ledere', '30.11-overfoert-stat-lav',
      '30.11-overfoert-stat-hoej', '30.11-edb-ii', '30.11-edb-iii', '30.11-grafisk', '30.11-elever',
    ]);
    expect(ferieydelsesgrupper.map(({ id }) => id).sort()).toEqual([
      '70.01-paragraf-24-forhoejelse', '70.01-timeloen-forhoejelse',
      'faelles-paragraf-24-forhoejelse', 'faelles-timeloen-forhoejelse',
      'ferietillaeg-70.01', 'ferietillaeg-laerere', 'ferietillaeg-standard',
      'rltn-ferietillaeg-standard', 'rltn-paragraf-24-forhoejelse', 'rltn-timeloen-forhoejelse',
      'stat-ferietillaeg', 'stat-paragraf-16-valg', 'stat-timeloennet',
    ]);
  });

  it.each([
    ['50.01-laerere', '2015-04-01: 17,30 · 2021-04-01: 17,30 · 2027-04-01: 17,45'],
    ['50.01-93-gruppen', '2015-04-01: 19,80 · 2021-04-01: 19,80 · 2027-04-01: 19,95'],
    ['50.01-erhvervsvejledere', '2015-04-01: 17,34 · 2021-04-01: 17,34 · 2027-04-01: 17,49'],
    ['30.11-trin-14-42', '2024-04-01: 16,68 · 2025-04-01: 17,00 · 2027-04-01: 18,00'],
    ['30.11-trin-43-49', '2024-04-01: 18,51 · 2025-04-01: 18,71 · 2027-04-01: 19,71'],
    ['30.11-uu-vejledere', '2025-04-01: 17,00 · 2027-04-01: 18,94'],
    ['30.11-forsorgshjem-ledere', '2024-04-01: 18,88 · 2025-04-01: 19,08 · 2027-04-01: 20,08'],
    ['30.11-overfoert-stat-lav', '2024-04-01: 17,27 · 2025-04-01: 17,47 · 2027-04-01: 18,47'],
    ['30.11-overfoert-stat-hoej', '2024-04-01: 19,18 · 2025-04-01: 19,38 · 2027-04-01: 20,38'],
    ['30.11-edb-ii', '2024-04-01: 17,61 · 2025-04-01: 17,81 · 2027-04-01: 18,81'],
    ['30.11-edb-iii', '2024-04-01: 17,97 · 2025-04-01: 18,17 · 2027-04-01: 19,17'],
    ['30.11-grafisk', '2024-04-01: 18,33 · 2025-04-01: 18,53 · 2027-04-01: 19,53'],
    ['30.11-elever', '2024-04-01: 16,68 · 2025-04-01: 17,00 · 2027-04-01: 18,00'],
    ['ferietillaeg-standard', '2015-04-01: 1,95 · 2024-05-01: 2,48'],
    ['ferietillaeg-laerere', '2015-04-01: 2,15 · 2024-05-01: 2,68'],
    ['ferietillaeg-70.01', '2015-04-01: 2,30 · 2024-05-01: 2,83'],
    ['faelles-paragraf-24-forhoejelse', '2024-04-01: 0,45 · 2024-05-01: 0,98'],
    ['70.01-paragraf-24-forhoejelse', '2024-04-01: 0,80 · 2024-05-01: 1,33'],
    ['faelles-timeloen-forhoejelse', '2024-04-01: 0,45'],
    ['70.01-timeloen-forhoejelse', '2024-04-01: 0,80'],
  ])('har satserne fra den uafhængige kontrol af kilderne: %s', (id, forventet) => {
    const gruppe = [...pensionsgrupper, ...ferieydelsesgrupper].find((kandidat) => kandidat.id === id);
    const vist = gruppe?.serie.trin
      .filter((post) => !('kilde' in post && post.kilde.status === 'ikkeGenkontrolleret'))
      .map((post) => `${post.fraOgMed}: ${'pct' in post ? post.pct.toFixed(2).replace('.', ',') : post.uafklaret}`)
      .join(' · ');
    expect(vist).toBe(forventet);
  });

  it('mærker satser, der kun står i et forlig, og satser læst i en kopi', () => {
    const status = (serie: Satsserie, dato: string) => {
      const opslag = slaaSatsOp(serie, iso(dato));
      return opslag.status === 'kendt' ? opslag.kilde.status : opslag.status;
    };
    expect(status(omraader.Kommune.fritvalgsordning.maanedligt.loenUnderFerie, '2028-01-01')).toBe('forlig');
    expect(status(omraader.Kommune.fritvalgsordning.aarligt.loenUnderFerie, '2027-01-01')).toBe('forlig');
    expect(status(pensionsgrupper[0].serie, '2020-01-01')).toBe('kopi');
    for (const omraade of [omraader.Kommune, omraader.Region]) {
      expect(status(omraade.fritvalgsordning.aarligt.timeloennet, '2027-01-01')).toBe('ikkeEntydigt');
    }
    expect(status(pensionsgrupper[0].serie, '2027-04-01')).toBe('faerdigTekst');
  });

  it.each([
    ['50.01-laerere', '2012-01-01: 17,30'],
    ['30.11-trin-14-42', '2005-01-01: 14,30 · 2006-04-01: 15,10 · 2009-04-01: 15,50 · 2016-04-01: 15,95 · 2022-04-01: 16,68'],
  ])('bruger kun programmets hidtidige sats før den første kontrollerede: %s', (id, forventet) => {
    const trin = pensionsgrupper.find((gruppe) => gruppe.id === id)?.serie.trin ?? [];
    const ukontrollerede = trin.flatMap((post) => ('kilde' in post && post.kilde.status === 'ikkeGenkontrolleret' ? [post] : []));
    expect(ukontrollerede.map((post) => `${post.fraOgMed}: ${post.pct.toFixed(2).replace('.', ',')}`).join(' · ')).toBe(forventet);
    expect(trin.slice(0, ukontrollerede.length)).toEqual(ukontrollerede);
  });

  it('forhåndsvælger kun ferietillæg, hvor overenskomsten eller området har én sats', () => {
    expect(alleRegelsaet.filter(({ forhaandsvalgtFerieydelsesgruppe }) => forhaandsvalgtFerieydelsesgruppe).map(({ id }) => id))
      .toEqual(['50.01', '30.11', 'stat-uden-overenskomst']);
  });

  it('har samme Store Bededagstillæg som lovens tillæg til private', () => {
    for (const { storeBededag } of Object.values(omraader)) {
      expect(storeBededag.trin).toEqual([expect.objectContaining({ fraOgMed: STORE_BEDEDAG_START, pct: STORE_BEDEDAG_PCT })]);
    }
  });
});
