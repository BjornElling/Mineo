import {
  FERIEFORMER,
  medGruppensRegler,
  slaaSatsOp,
  validerOffentligeLoenregler,
  validerSatsserie,
  type Kilde,
  type OffentligeLoenregler,
  type Omraaderegler,
  type Pensionsgruppe,
  type Regelsaet,
  type Satsserie,
} from '../../data/offentligeLoenregler';
import { OFFENTLIGE_LOENREGLER } from '../../data/offentligeLoenreglerRegister';
import { STORE_BEDEDAG_PCT, STORE_BEDEDAG_START } from '../../data/indskudteLoentillaeg';
import { overenskomstBeregningsdata } from '../../data/overenskomstRates';
import { ANDEN_SATS } from '../../domain/loen/kl/klRegelsaetOpslag';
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

/** `F` er en sats, der kun står i et forlig. Satser fra den gamle liste er ikke med. */
const visSerie = (serie: Satsserie | undefined): string => (serie?.trin ?? [])
  .filter((post) => !('kilde' in post && post.kilde.status === 'ikkeGenkontrolleret'))
  .map((post) => `${post.fraOgMed}: ${'pct' in post
    ? `${post.pct.toFixed(2).replace('.', ',')}${post.kilde.status === 'forlig' ? 'F' : ''}`
    : 'uafklaret'}`)
  .join(' · ');

/** Reglerne for en ansat i gruppen. */
const gaeldende = (gruppeId: string, erTimeloennet: boolean): Regelsaet => {
  const regelsaet = alleRegelsaet.find(({ pension }) => pension.slags === 'satsgrupper' && pension.grupper.some(({ id }) => id === gruppeId));
  if (regelsaet === undefined) throw new Error(gruppeId);
  return medGruppensRegler(regelsaet, gruppeId, erTimeloennet);
};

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
  const TAERSKEL = { slags: 'pensionOverTaerskel', forvalg: 'gaarTilPension', taerskel: { trin: [trin('2024-04-01', 15)] } } as const;
  const medLaererGruppe = (aendring: Partial<Pensionsgruppe>): OffentligeLoenregler => {
    const { pension } = LAERER;
    if (pension.slags !== 'satsgrupper') throw new Error('50.01 har ingen grupper');
    const [foerste, ...resten] = pension.grupper;
    return medLaerer({ pension: { ...pension, forvalgt: foerste.id, grupper: [{ ...foerste, ...aendring }, ...resten] } });
  };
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
    [
      'en standard, der skifter til sig selv',
      medLaerer({ fritvalg: { ...TAERSKEL, forvalgSkifter: { fraOgMed: iso('2026-01-01'), til: 'gaarTilPension' } } }),
      /skifter ikke/,
    ],
    ['en forvalgt gruppe kun for månedslønnede', medLaererGruppe({ kunMaanedsloennede: true }), /alle ansættelsesformer/],
    ['en timelønssats uden kilde', medLaererGruppe({ timeloennet: { trin: [{ ...trin('2024-01-01', 1), kilde: { ...kilde, sted: '' } }] } }), /dokument og sted/],
    [
      'en gruppes forvalgte ferietillæg fra et andet område',
      medLaererGruppe({ egneRegler: { forhaandsvalgtFerieydelsesgruppe: { loenUnderFerie: 'stat-ferietillaeg' } } }),
      /findes ikke for loenUnderFerie/,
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
      '60.01-almindelig',
      '61.01-medhjaelpere', '61.01-assistenter',
     
      '73.01-sosu', '73.01-hjemmehjaelpere-mfl-maaned',
      '70.01-sygeplejersker', '70.01-psykomotoriske-terapeuter', '70.01-fodterapeuter', '70.01-oekonomaer',
      '70.01-ernaering-diaetister', '70.01-ernaering-eget-valg', '70.01-ernaeringsassistenter', '70.01-kostfagligt-eneansvarlige',
      '70.01-ernaeringsteknologer', '70.01-farmakonomer', '70.01-tandplejere', '70.01-kandidater',
      '31.01-akademikere',
    ]);
    expect(ferieydelsesgrupper.map(({ id }) => id).sort()).toEqual([
      '70.01-paragraf-24-forhoejelse', '70.01-timeloen-forhoejelse',
      'faelles-paragraf-24-forhoejelse', 'faelles-timeloen-forhoejelse',
      'ferietillaeg-70.01', 'ferietillaeg-70.01-kandidater', 'ferietillaeg-beredskab', 'ferietillaeg-frederiksberg',
      'ferietillaeg-handicapledsagere', 'ferietillaeg-koebenhavn', 'ferietillaeg-laerere', 'ferietillaeg-rengoering',
      'ferietillaeg-specialarbejdere', 'ferietillaeg-standard',
      'rltn-ferietillaeg-betjente', 'rltn-ferietillaeg-fotografer', 'rltn-ferietillaeg-laerere', 'rltn-ferietillaeg-neurofysiologi',
      'rltn-ferietillaeg-piccoloer', 'rltn-ferietillaeg-rengoering', 'rltn-ferietillaeg-servicemedarbejdere',
      'rltn-ferietillaeg-specialarbejdere', 'rltn-ferietillaeg-standard', 'rltn-ferietillaeg-sundhed-10-aar',
      'rltn-ferietillaeg-sundhed-7-aar', 'rltn-ferietillaeg-sundhed-8-aar', 'rltn-ferietillaeg-sundhed-alle',
      'rltn-paragraf-24-forhoejelse', 'rltn-timeloen-forhoejelse', 'rltn-yngre-laeger-forhoejelse',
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
    ['60.01-almindelig', '2022-04-01: 14,42F · 2024-04-01: 14,42 · 2025-04-01: 15,00'],
    ['61.01-medhjaelpere', '2024-04-01: 13,72 · 2025-04-01: 14,16 · 2027-04-01: 15,41'],
    ['61.01-assistenter', '2024-04-01: 13,72 · 2025-04-01: 14,16 · 2027-04-01: 15,91'],
    ['73.01-sosu', '2022-04-01: 14,29F · 2024-04-01: 14,29 · 2025-04-01: 15,29 · 2027-04-01: 16,00'],
    ['73.01-hjemmehjaelpere-mfl-maaned', '2022-04-01: 14,29F · 2024-04-01: 14,29 · 2027-04-01: 16,00'],
    [
      '70.01-sygeplejersker',
      '2016-04-01: 13,94F · 2018-04-01: 13,94 · 2019-04-01: 14,18 · 2022-04-01: 14,27 · 2025-04-01: 15,00 · 2027-04-01: 16,00F',
    ],
    ['70.01-psykomotoriske-terapeuter', '2016-04-01: 17,22F · 2018-04-01: 17,22 · 2027-04-01: 18,00F · 2028-01-01: uafklaret'],
    ['70.01-fodterapeuter', '2016-04-01: 17,22F · 2018-04-01: 17,22 · 2027-04-01: 17,22F'],
    ['70.01-oekonomaer', '2016-04-01: 13,97F · 2018-04-01: 13,97 · 2019-04-01: 14,37 · 2027-04-01: 15,00F'],
    ['70.01-ernaering-diaetister', '2016-04-01: 14,36F · 2018-04-01: 14,36 · 2027-04-01: 15,00F'],
    ['70.01-ernaering-eget-valg', '2016-04-01: 17,87F · 2018-04-01: 17,87 · 2027-04-01: 17,87F'],
    ['70.01-ernaeringsassistenter', '2016-04-01: 13,63F · 2018-04-01: 13,63 · 2019-04-01: 13,93 · 2027-04-01: 15,00F'],
    ['70.01-kostfagligt-eneansvarlige', '2016-04-01: 14,01F · 2018-04-01: 14,01 · 2027-04-01: 15,00F'],
    ['70.01-ernaeringsteknologer', '2021-04-01: 14,37 · 2027-04-01: 15,00F'],
    ['70.01-farmakonomer', '2016-04-01: 17,80F · 2018-04-01: 17,80 · 2019-04-01: 18,00 · 2027-04-01: 18,00F'],
    ['70.01-tandplejere', '2016-04-01: 14,74F · 2018-04-01: 14,74 · 2025-04-01: 15,01 · 2027-04-01: 17,19F'],
    ['70.01-kandidater', '2016-04-01: 18,30F · 2018-04-01: 18,30 · 2022-04-01: 18,78 · 2025-04-01: 21,00 · 2027-04-01: 21,00F'],
    ['31.01-akademikere', '2022-04-01: 18,78F · 2024-04-01: 18,78 · 2025-04-01: 21,00'],
    ['ferietillaeg-standard', '2002-05-01: 1,50 · 2009-01-01: 1,95 · 2015-04-01: 1,95 · 2024-05-01: 2,48'],
    ['ferietillaeg-laerere', '2009-01-01: 2,15 · 2011-04-01: 2,15 · 2015-04-01: 2,15 · 2024-05-01: 2,68'],
    ['ferietillaeg-70.01', '2013-04-01: 2,30 · 2015-04-01: 2,30 · 2024-05-01: 2,83'],
    ['ferietillaeg-handicapledsagere', '2009-01-01: 2,05 · 2011-04-01: 2,05 · 2015-04-01: 2,05 · 2024-05-01: 2,58'],
    ['ferietillaeg-beredskab', '2015-04-01: 2,12 · 2024-05-01: 2,65'],
    ['ferietillaeg-frederiksberg', '2009-01-01: 2,25 · 2011-04-01: 2,25 · 2015-04-01: 2,25 · 2024-05-01: 2,78'],
    ['ferietillaeg-rengoering', '2009-01-01: 2,35 · 2011-04-01: 2,35 · 2015-04-01: 2,35 · 2024-05-01: 2,88'],
    ['ferietillaeg-specialarbejdere', '2009-01-01: 2,45 · 2011-04-01: 2,45 · 2015-04-01: 2,45 · 2024-05-01: 2,98'],
    ['ferietillaeg-koebenhavn', '2009-01-01: 2,45 · 2011-04-01: 2,45 · 2015-04-01: 2,45 · 2024-05-01: 2,98'],
    ['rltn-ferietillaeg-standard', '2007-06-01: 1,50 · 2009-01-01: 1,95 · 2020-01-01: 1,95 · 2024-05-01: 2,49F'],
    ['rltn-ferietillaeg-laerere', '2007-06-01: 1,70 · 2009-01-01: 2,15 · 2024-05-01: 2,69'],
    ['rltn-ferietillaeg-fotografer', '2007-06-01: 1,80 · 2009-01-01: 2,25 · 2024-05-01: 2,79'],
    ['rltn-ferietillaeg-rengoering', '2007-06-01: 1,90 · 2009-01-01: 2,35 · 2014-01-01: 2,40 · 2024-05-01: 2,94'],
    ['rltn-ferietillaeg-servicemedarbejdere', '2007-06-01: 1,85 · 2009-01-01: 2,30 · 2014-01-01: 2,40 · 2024-05-01: 2,94'],
    ['rltn-ferietillaeg-specialarbejdere', '2007-06-01: 2,00 · 2009-01-01: 2,45 · 2024-05-01: 2,99'],
    ['rltn-ferietillaeg-betjente', '2007-06-01: 1,60 · 2009-01-01: 2,60 · 2024-05-01: 3,14'],
    ['rltn-ferietillaeg-neurofysiologi', '2007-06-01: 2,20 · 2009-01-01: 2,65 · 2024-05-01: 3,19'],
    ['rltn-ferietillaeg-sundhed-10-aar', '2007-06-01: 1,50 · 2009-01-01: 2,85 · 2024-05-01: 3,39'],
    ['rltn-ferietillaeg-sundhed-alle', '2007-06-01: 1,50 · 2009-01-01: 2,85 · 2024-05-01: 3,39'],
    ['rltn-ferietillaeg-piccoloer', '2007-06-01: 1,50 · 2009-01-01: 2,95 · 2024-05-01: 3,49'],
    ['rltn-yngre-laeger-forhoejelse', '2009-01-01: 0,95 · 2024-05-01: 1,49'],
    ['stat-ferietillaeg', '2005-04-01: 1,50 · 2020-01-01: 1,50 · 2024-04-01: 2,02'],
    ['ferietillaeg-70.01-kandidater', '2015-04-01: 2,30 · 2016-01-01: 1,95 · 2024-05-01: 2,48'],
    ['faelles-paragraf-24-forhoejelse', '2015-04-01: 0,45 · 2024-04-01: 0,45 · 2024-05-01: 0,98'],
    ['70.01-paragraf-24-forhoejelse', '2015-04-01: 0,80 · 2024-04-01: 0,80 · 2024-05-01: 1,33'],
    ['faelles-timeloen-forhoejelse', '2015-04-01: 0,45 · 2024-04-01: 0,45'],
    ['70.01-timeloen-forhoejelse', '2015-04-01: 0,80 · 2024-04-01: 0,80'],
  ])('har satserne fra den uafhængige kontrol af kilderne: %s', (id, forventet) => {
    const gruppe = [...pensionsgrupper, ...ferieydelsesgrupper].find((kandidat) => kandidat.id === id);
    expect(visSerie(gruppe?.serie)).toBe(forventet);
  });

  const SYGEPLEJERSKERS_LAVE = '2016-04-01: 13,60F · 2018-04-01: 13,60 · 2019-04-01: 13,84 · 2022-04-01: 13,93 · 2025-04-01: 14,66';
  it.each<[string, string | undefined, string]>([
    ['60.01-almindelig', undefined, ''],
    ['61.01-medhjaelpere', 'løn til 2026-01-01, så pension', '2024-04-01: 13,31 · 2025-04-01: 13,75 · 2027-04-01: 15,00'],
    ['61.01-assistenter', 'løn til 2026-01-01, så pension', '2024-04-01: 13,31 · 2025-04-01: 13,75 · 2027-04-01: 15,00'],
    ['73.01-sosu', 'løn til 2026-01-01, så pension', '2022-04-01: 13,00F · 2024-04-01: 13,00 · 2025-04-01: 14,00 · 2027-04-01: 14,71'],
    ['73.01-hjemmehjaelpere-mfl-maaned', 'løn til 2026-01-01, så pension', '2022-04-01: 13,00F · 2024-04-01: 13,00 · 2027-04-01: 14,71'],
    ['70.01-sygeplejersker', 'løn til 2027-04-01, så pension', `${SYGEPLEJERSKERS_LAVE} · 2027-04-01: uafklaret`],
    ['70.01-psykomotoriske-terapeuter', 'løn til 2027-04-01, så pension', '2016-04-01: 16,70F · 2018-04-01: 16,70 · 2027-04-01: uafklaret'],
    ['70.01-fodterapeuter', 'løn til 2027-04-01, så pension', '2016-04-01: 16,70F · 2018-04-01: 16,70 · 2027-04-01: uafklaret'],
    ['70.01-oekonomaer', 'løn til 2027-04-01, så pension', '2016-04-01: 13,63F · 2018-04-01: 13,63 · 2019-04-01: 14,03 · 2027-04-01: uafklaret'],
    ['70.01-ernaering-diaetister', 'løn til 2027-04-01, så pension', '2016-04-01: 14,02F · 2018-04-01: 14,02 · 2027-04-01: uafklaret'],
    ['70.01-ernaering-eget-valg', 'løn til 2027-04-01, så pension', '2016-04-01: 17,53F · 2018-04-01: 17,53 · 2027-04-01: uafklaret'],
    ['70.01-ernaeringsassistenter', 'løn til 2027-04-01, så pension', '2016-04-01: 13,29F · 2018-04-01: 13,29 · 2019-04-01: 13,59 · 2027-04-01: uafklaret'],
    ['70.01-kostfagligt-eneansvarlige', 'løn til 2027-04-01, så pension', '2016-04-01: 13,67F · 2018-04-01: 13,67 · 2027-04-01: uafklaret'],
    ['70.01-ernaeringsteknologer', 'løn til 2027-04-01, så pension', '2021-04-01: 14,03 · 2027-04-01: uafklaret'],
    ['70.01-farmakonomer', 'løn til 2027-04-01, så pension', '2016-04-01: 17,46F · 2018-04-01: 17,46 · 2019-04-01: 17,66 · 2027-04-01: uafklaret'],
    ['70.01-tandplejere', 'løn til 2027-04-01, så pension', '2016-04-01: 14,40F · 2018-04-01: 14,40 · 2025-04-01: 14,67 · 2027-04-01: uafklaret'],
    ['70.01-kandidater', 'pension', '2018-04-01: 16,40 · 2022-04-01: uafklaret · 2024-04-01: 16,40 · 2025-04-01: 15,00'],
    ['31.01-akademikere', 'pension', '2024-04-01: 16,40 · 2025-04-01: 15,00'],
  ])('har grænsen for pension udbetalt som løn og standarden for den, der ikke har valgt: %s', (id, standard, forventet) => {
    const { fritvalg } = gaeldende(id, false);
    if (standard === undefined) {
      expect(fritvalg).toBeUndefined();
      return;
    }
    if (fritvalg?.slags !== 'pensionOverTaerskel') throw new Error(id);
    const { forvalg, forvalgSkifter } = fritvalg;
    const navn = { udbetalesSomLoen: 'løn', gaarTilPension: 'pension' } as const;
    expect(`${navn[forvalg]}${forvalgSkifter ? ` til ${forvalgSkifter.fraOgMed}, så ${navn[forvalgSkifter.til]}` : ''}`).toBe(standard);
    expect(visSerie(fritvalg.taerskel)).toBe(forventet);
    // Ingen af de fem giver timelønnede valget.
    expect(gaeldende(id, true).fritvalg).toBeUndefined();
  });

  it.each([
    ['70.01-sygeplejersker', '2016-04-01: 13,60F · 2018-04-01: 13,60 · 2019-04-01: 14,18 · 2022-04-01: 14,27 · 2025-04-01: 15,00 · 2027-04-01: 16,00F'],
    ['70.01-psykomotoriske-terapeuter', '2016-04-01: 16,70F · 2018-04-01: 16,70 · 2019-04-01: 17,22 · 2027-04-01: 18,00F · 2028-01-01: uafklaret'],
    ['70.01-fodterapeuter', '2016-04-01: 16,70F · 2018-04-01: 16,70 · 2019-04-01: 17,22 · 2027-04-01: 17,22F'],
    ['70.01-oekonomaer', '2016-04-01: 13,63F · 2018-04-01: 13,63 · 2019-04-01: 14,37 · 2027-04-01: 15,00F'],
    ['70.01-ernaering-diaetister', '2016-04-01: 14,02F · 2018-04-01: 14,02 · 2019-04-01: 14,36 · 2027-04-01: 15,00F'],
    ['70.01-ernaering-eget-valg', '2016-04-01: 17,53F · 2018-04-01: 17,53 · 2019-04-01: 17,87 · 2027-04-01: 17,87F'],
    ['70.01-ernaeringsassistenter', '2016-04-01: 13,29F · 2018-04-01: 13,29 · 2019-04-01: 13,93 · 2027-04-01: 15,00F'],
    ['70.01-kostfagligt-eneansvarlige', '2016-04-01: 13,67F · 2018-04-01: 13,67 · 2019-04-01: 14,01 · 2027-04-01: 15,00F'],
    ['70.01-ernaeringsteknologer', '2021-04-01: 14,37 · 2027-04-01: 15,00F'],
    ['70.01-farmakonomer', '2016-04-01: 17,46F · 2018-04-01: 17,46 · 2019-04-01: 18,00 · 2027-04-01: 18,00F'],
    ['70.01-tandplejere', '2016-04-01: 14,40F · 2018-04-01: 14,40 · 2019-04-01: 14,74 · 2025-04-01: 15,01 · 2027-04-01: 17,19F'],
    ['70.01-kandidater', '2016-04-01: 18,30F · 2018-04-01: 18,30 · 2022-04-01: 18,78 · 2025-04-01: 21,00 · 2027-04-01: 21,00F'],
  ])('giver timelønnede på 70.01 den lave sats til og med den 31. marts 2019: %s', (id, forventet) => {
    const { pension } = gaeldende(id, true);
    expect(visSerie(pension.slags === 'satsgrupper' ? pension.grupper.find((gruppe) => gruppe.id === id)?.serie : undefined)).toBe(forventet);
  });

  it.each<[string, string, string, string]>([
    ['50.01-laerere', '', 'loenUnderFerie 1,76', 'ferietillaeg-laerere'],
    ['30.11-trin-14-42', 'loenUnderFerie+feriegodtgoerelseEfterValg 1,12 · timeloennet 1,10', 'loenUnderFerie 1,08 · timeloennet 1,08', 'ferietillaeg-standard'],
    ['60.01-almindelig', '', 'loenUnderFerie 0,00 · timeloennet 0,00F', 'ferietillaeg-standard'],
    ['61.01-medhjaelpere', '', 'loenUnderFerie 0,00 · timeloennet 0,00F', 'ferietillaeg-standard'],
    ['73.01-sosu', '', 'loenUnderFerie 0,00 · timeloennet 0,00F', 'ferietillaeg-standard'],
    ['70.01-sygeplejersker', '', 'loenUnderFerie 0,35F · timeloennet 0,35F', 'ferietillaeg-70.01'],
    ['70.01-tandplejere', '', 'loenUnderFerie 0,35F · timeloennet 0,35F', 'ferietillaeg-70.01'],
    ['70.01-kandidater', 'loenUnderFerie+feriegodtgoerelseEfterValg 2,44F', 'loenUnderFerie 2,33F · timeloennet 0,35F', 'ferietillaeg-70.01-kandidater'],
    ['31.01-akademikere', 'loenUnderFerie+feriegodtgoerelseEfterValg 2,44F · timeloennet 2,42F', 'loenUnderFerie 2,33F · timeloennet 2,33F', 'ferietillaeg-standard'],
  ])('har det midlertidige løntillæg, supplementet fra 2028 og ferietillægget: %s', (id, midlertidigt, supplement, ferietillaeg) => {
    const regler = gaeldende(id, false);
    const vis = (poster: typeof regler.supplement, foersteDag: string) => (poster ?? []).map(({ ferieformer, serie }) => {
      expect(serie.trin.map(({ fraOgMed }) => fraOgMed)).toEqual([foersteDag]);
      return `${ferieformer.join('+')} ${visSerie(serie).split(': ')[1]}`;
    }).join(' · ');
    expect(vis(regler.midlertidigtLoentillaeg, '2027-04-01')).toBe(midlertidigt);
    for (const { serie } of regler.midlertidigtLoentillaeg ?? []) expect(serie.ophoer.sidsteDag).toBe('2027-12-31');
    expect(vis(regler.supplement, '2028-01-01')).toBe(supplement);
    expect(regler.forhaandsvalgtFerieydelsesgruppe?.loenUnderFerie).toBe(ferietillaeg);
  });

  it('lader ferieydelsen være uden forvalg på 70.01, når gruppen ikke er kendt', () => {
    const regler = medGruppensRegler(overenskomster['sygeplejerske-overenskomsten'], ANDEN_SATS, false);
    expect(regler.fritvalg).toBeUndefined();
    expect(regler.forhaandsvalgtFerieydelsesgruppe).toEqual({
      feriegodtgoerelseEfterValg: '70.01-paragraf-24-forhoejelse', timeloennet: '70.01-timeloen-forhoejelse',
    });
  });

  it('kan køre gruppens regler igennem igen, uden at en senere ændring går tabt', () => {
    for (const regelsaet of alleRegelsaet) {
      for (const erTimeloennet of [false, true]) {
        const id = regelsaet.pension.slags === 'satsgrupper' ? regelsaet.pension.grupper.at(-1)?.id : undefined;
        const en = medGruppensRegler(regelsaet, id, erTimeloennet);
        expect(medGruppensRegler(en, id, erTimeloennet)).toEqual(en);
        const uden = { ...en, fritvalg: { slags: 'egenSats' } } as const;
        expect(medGruppensRegler(uden, id, erTimeloennet).fritvalg).toEqual({ slags: 'egenSats' });
      }
    }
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
      .toEqual(['50.01', '30.11', '60.01', '61.01', '73.01', '70.01', '31.01', 'stat-uden-overenskomst']);
  });

  it('har samme Store Bededagstillæg som lovens tillæg til private', () => {
    for (const { trin } of Object.values(omraader).flatMap(({ storeBededag }) => Object.values(storeBededag))) {
      expect(trin).toEqual([expect.objectContaining({ fraOgMed: STORE_BEDEDAG_START, pct: STORE_BEDEDAG_PCT })]);
    }
  });
});
