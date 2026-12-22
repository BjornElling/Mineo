/**
 * 70.01 Syge- og sundhedsplejersker, ernæringsassistenter, professionsbachelorer i ernæring, farmakonomer, tandplejere m.fl.
 *
 * OK26-overenskomsten er ikke offentliggjort. Satserne fra 1. april 2027 kommer derfor fra forliget. Satserne før 1. april
 * 2016 er ukendte.
 */

import { toISODateString as iso, type ISODateString } from '../../../types/branded';
import type {
  Kilde, NonEmpty, Pensionsgruppe, PensionOverTaerskel, Regelsaet, Satsserie, Satstrin,
} from '../../offentligeLoenregler';
import { forligOk26 as faellesForligOk26, overenskomst7001 as ok24 } from '../klFaellesaftaler';

const kilde = (dokument: string, link: string, status: 'faerdigTekst' | 'forlig') => (sted: string): Kilde =>
  ({ dokument, sted, link, status });
const forligOk26 = kilde(
  'Forlig mellem KL og Sundhedskartellet, OK26', 'https://www.kl.dk/media/utafzrap/ok26-forlig-sundhedskartellet.pdf', 'forlig',
);
const ok21 = kilde(
  '70.01 Overenskomst for syge- og sundhedsplejersker m.fl., OK21',
  'https://www.farmakonom.dk/media/qlhlfn3w/overenskomst-ikke-ledende-ok21-kl-underskrevet-del-1.pdf',
  'faerdigTekst',
);
const ok18 = kilde(
  '70.01 Overenskomst for syge- og sundhedsplejersker m.fl., OK18',
  'https://www.farmakonom.dk/media/x3qhthzs/overenskomst-for-shk-kl-ok18.pdf',
  'faerdigTekst',
);
const forligOk18 = kilde(
  'Sundhedskartellets og KL’s forlig, OK18 (forbundets gennemgang)',
  'https://dsr.dk/media/4mko2soh/sundhedskartellets-specielle-forlig_kl_pp.pdf',
  'forlig',
);

type Datosats = readonly [fraOgMed: string, pct: number];

const KILDE_TIL_PENSION = (dato: string): Kilde => {
  if (dato < '2018-04-01') return forligOk18('s. 18');
  if (dato < '2021-04-01') return ok18('§ 9');
  if (dato < '2024-04-01') return ok21('§ 9');
  return dato < '2027-04-01' ? ok24('§ 9') : forligOk26('Pkt. 5.1 og bilag C');
};

const trin = ([dato, pct]: Datosats, kildeFor: (dato: string) => Kilde = KILDE_TIL_PENSION): Satstrin =>
  ({ fraOgMed: iso(dato), pct, kilde: kildeFor(dato) });
const serie = ([foerste, ...resten]: NonEmpty<Datosats>): Satsserie =>
  ({ trin: [trin(foerste), ...resten.map((sats) => trin(sats))] });

const GRAENSE_UKENDT = 'Grænsen for pension udbetalt som løn er ikke offentliggjort fra den 1. april 2027.';

/** Løn var standarden, til forliget gjorde pension til standard fra 1. april 2027. */
const fritValg = (graenser: NonEmpty<Datosats>): PensionOverTaerskel => {
  const [foerste, ...resten] = serie(graenser).trin;
  return {
    slags: 'pensionOverTaerskel',
    forvalg: 'udbetalesSomLoen',
    forvalgSkifter: { fraOgMed: iso('2027-04-01'), til: 'gaarTilPension' },
    kunMaanedsloennede: true,
    taerskel: { trin: [foerste, ...resten, { fraOgMed: iso('2027-04-01'), uafklaret: GRAENSE_UKENDT }] },
  };
};

const FULD_SATS_TIL_TIMELOENNEDE: ISODateString = iso('2019-04-01');

/** Timelønnede havde til og med 31. marts 2019 den lave sats, som månedslønnede har tilbage ved udbetaling. */
const timeloennet = (fuld: NonEmpty<Datosats>, lav: NonEmpty<Datosats>): Satsserie | undefined => {
  const erFoer = ([dato]: Datosats): boolean => dato < FULD_SATS_TIL_TIMELOENNEDE;
  const [foerste, ...resten] = lav.filter(erFoer);
  if (foerste === undefined) return undefined;
  const fuldFraSkiftet = fuld.filter(([dato]) => dato <= FULD_SATS_TIL_TIMELOENNEDE).at(-1) ?? fuld[0];
  const kildeFor = (dato: string): Kilde => dato >= '2018-04-01' && dato < '2021-04-01' ? ok18('§ 21') : KILDE_TIL_PENSION(dato);
  return {
    trin: [
      trin(foerste, kildeFor),
      ...resten.map((sats) => trin(sats, kildeFor)),
      trin([FULD_SATS_TIL_TIMELOENNEDE, fuldFraSkiftet[1]], kildeFor),
      ...fuld.filter(([dato]) => dato > FULD_SATS_TIL_TIMELOENNEDE).map((sats) => trin(sats, kildeFor)),
    ],
  };
};

/** Den fælles aftale giver timelønnede 0,80 %, hvoraf 0,45 % er alles. */
const SUPPLEMENT_TIMELOENNEDE = {
  ferieformer: ['timeloennet'],
  serie: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 0.35, kilde: faellesForligOk26('Bilag 8, 05.17, protokollat 3, s. 80') }] },
} as const;

const supplement = (pct: number, sted: string): NonNullable<Regelsaet['supplement']> => [
  { ferieformer: ['loenUnderFerie'], serie: { trin: [{ fraOgMed: iso('2028-01-01'), pct, kilde: forligOk26(sted) }] } },
  SUPPLEMENT_TIMELOENNEDE,
];

const gruppe = (
  id: string,
  betegnelse: string,
  fuld: NonEmpty<Datosats>,
  lav: NonEmpty<Datosats>,
  uafklaretTil?: Satstrin,
): Pensionsgruppe => {
  const tilTimeloennede = timeloennet(fuld, lav);
  const medUafklaret = (hele: Satsserie): Satsserie =>
    uafklaretTil === undefined ? hele : { trin: [hele.trin[0], ...hele.trin.slice(1), uafklaretTil] };
  return {
    id,
    betegnelse,
    serie: medUafklaret(serie(fuld)),
    ...(tilTimeloennede === undefined ? {} : { timeloennet: medUafklaret(tilTimeloennede) }),
    egneRegler: {
      fritvalg: fritValg(lav),
      supplement: supplement(0.35, 'Bilag C, § 11, stk. 2'),
      forhaandsvalgtFerieydelsesgruppe: { loenUnderFerie: 'ferietillaeg-70.01' },
    },
  };
};

const SYGEPLEJERSKER = gruppe(
  '70.01-sygeplejersker',
  'Syge- og sundhedsplejersker',
  [['2016-04-01', 13.94], ['2018-04-01', 13.94], ['2019-04-01', 14.18], ['2022-04-01', 14.27], ['2025-04-01', 15], ['2027-04-01', 16]],
  [['2016-04-01', 13.6], ['2018-04-01', 13.6], ['2019-04-01', 13.84], ['2022-04-01', 13.93], ['2025-04-01', 14.66]],
);

const KANDIDATER: Pensionsgruppe = {
  id: '70.01-kandidater',
  betegnelse: 'Kandidater (protokollat 5)',
  serie: serie([
    ['2016-04-01', 18.3], ['2018-04-01', 18.3], ['2022-04-01', 18.78], ['2025-04-01', 21], ['2027-04-01', 21],
  ]),
  egneRegler: {
    fritvalg: {
      slags: 'pensionOverTaerskel',
      forvalg: 'gaarTilPension',
      kunMaanedsloennede: true,
      taerskel: {
        trin: [
          trin(['2018-04-01', 16.4]),
          {
            fraOgMed: iso('2022-04-01'),
            uafklaret: 'Kandidaternes grænse for pension udbetalt som løn kan ikke fastslås; kilderne siger både 16,40 % og 16,88 %.',
          },
          trin(['2025-04-01', 15]),
        ],
      },
    },
    midlertidigtLoentillaeg: [{
      ferieformer: ['loenUnderFerie', 'feriegodtgoerelseEfterValg'],
      serie: {
        trin: [{ fraOgMed: iso('2027-04-01'), pct: 2.44, kilde: forligOk26('Pkt. 6.2 og bilag C, § 11, stk. 2a') }],
        ophoer: { sidsteDag: iso('2027-12-31'), kilde: forligOk26('Pkt. 6.2 og bilag C, § 11, stk. 2a') },
      },
    }],
    supplement: supplement(2.33, 'Bilag C, § 11, stk. 2b'),
    forhaandsvalgtFerieydelsesgruppe: { loenUnderFerie: 'ferietillaeg-70.01-kandidater' },
  },
};

export const REGELSAET_70_01: Regelsaet = {
  id: '70.01',
  navn: 'Sygeplejersker m.fl. (70.01)',
  omraade: 'Kommune',
  egneLoentrin: true,
  pension: {
    slags: 'satsgrupper',
    forvalgt: '70.01-sygeplejersker',
    grupper: [
      SYGEPLEJERSKER,
      gruppe(
        '70.01-psykomotoriske-terapeuter',
        'Psykomotoriske terapeuter',
        [['2016-04-01', 17.22], ['2018-04-01', 17.22], ['2027-04-01', 18]],
        [['2016-04-01', 16.7], ['2018-04-01', 16.7]],
        {
          fraOgMed: iso('2028-01-01'),
          uafklaret: 'Pensionen for psykomotoriske terapeuter fra 2028 kan ikke fastslås; forliget siger både 18,00 % og 19,00 %.',
        },
      ),
      gruppe(
        '70.01-fodterapeuter',
        'Fodterapeuter',
        [['2016-04-01', 17.22], ['2018-04-01', 17.22], ['2027-04-01', 17.22]],
        [['2016-04-01', 16.7], ['2018-04-01', 16.7]],
      ),
      gruppe(
        '70.01-oekonomaer',
        'Økonomaer',
        [['2016-04-01', 13.97], ['2018-04-01', 13.97], ['2019-04-01', 14.37], ['2027-04-01', 15]],
        [['2016-04-01', 13.63], ['2018-04-01', 13.63], ['2019-04-01', 14.03]],
      ),
      gruppe(
        '70.01-ernaering-diaetister',
        'Professionsbachelorer i ernæring og sundhed og kliniske diætister',
        [['2016-04-01', 14.36], ['2018-04-01', 14.36], ['2027-04-01', 15]],
        [['2016-04-01', 14.02], ['2018-04-01', 14.02]],
      ),
      gruppe(
        '70.01-ernaering-eget-valg',
        'Professionsbachelorer i ernæring og sundhed med eget valg (protokollat 3)',
        [['2016-04-01', 17.87], ['2018-04-01', 17.87], ['2027-04-01', 17.87]],
        [['2016-04-01', 17.53], ['2018-04-01', 17.53]],
      ),
      gruppe(
        '70.01-ernaeringsassistenter',
        'Ernæringsassistenter og ernæringshjælpere',
        [['2016-04-01', 13.63], ['2018-04-01', 13.63], ['2019-04-01', 13.93], ['2027-04-01', 15]],
        [['2016-04-01', 13.29], ['2018-04-01', 13.29], ['2019-04-01', 13.59]],
      ),
      gruppe(
        '70.01-kostfagligt-eneansvarlige',
        'Kostfaglige eneansvarlige',
        [['2016-04-01', 14.01], ['2018-04-01', 14.01], ['2027-04-01', 15]],
        [['2016-04-01', 13.67], ['2018-04-01', 13.67]],
      ),
      gruppe(
        '70.01-ernaeringsteknologer',
        'Ernæringsteknologer',
        [['2021-04-01', 14.37], ['2027-04-01', 15]],
        [['2021-04-01', 14.03]],
      ),
      gruppe(
        '70.01-farmakonomer',
        'Farmakonomer',
        [['2016-04-01', 17.8], ['2018-04-01', 17.8], ['2019-04-01', 18], ['2027-04-01', 18]],
        [['2016-04-01', 17.46], ['2018-04-01', 17.46], ['2019-04-01', 17.66]],
      ),
      gruppe(
        '70.01-tandplejere',
        'Tandplejere',
        [['2016-04-01', 14.74], ['2018-04-01', 14.74], ['2025-04-01', 15.01], ['2027-04-01', 17.19]],
        [['2016-04-01', 14.4], ['2018-04-01', 14.4], ['2025-04-01', 14.67]],
      ),
      KANDIDATER,
    ],
  },
  pensionAfArbejdstidstillaeg: {
    ferieformer: ['loenUnderFerie', 'feriegodtgoerelseEfterValg'],
    serie: {
      trin: [
        { fraOgMed: iso('2018-04-01'), pct: 3, kilde: ok18('§ 9, stk. 6') },
        { fraOgMed: iso('2019-04-01'), pct: 5, kilde: ok18('§ 9, stk. 6') },
        { fraOgMed: iso('2025-01-01'), pct: 7.67, kilde: ok24('§ 9, stk. 5') },
        { fraOgMed: iso('2026-01-01'), pct: 8.15, kilde: ok24('§ 9, stk. 5') },
      ],
    },
  },
  // Kandidaterne har et andet ferietillæg og supplement. Uden en gruppe kendes de to derfor ikke.
  supplement: [SUPPLEMENT_TIMELOENNEDE],
  forhaandsvalgtFerieydelsesgruppe: {
    feriegodtgoerelseEfterValg: '70.01-paragraf-24-forhoejelse',
    timeloennet: '70.01-timeloen-forhoejelse',
  },
  resultatloenPensionsgivende: false,
};
