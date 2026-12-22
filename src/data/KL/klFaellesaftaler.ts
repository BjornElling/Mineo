/**
 * Kommunernes fælles aftaler (KL og Forhandlingsfællesskabet): særlig feriegodtgørelse, forhøjet feriegodtgørelse,
 * 6. ferieuge, Store Bededag og fritvalgsordningen fra 2028.
 *
 * Første dato i en serie er den tidligste dag, satsen er læst for, ikke nødvendigvis dagen, den blev indført. Før den
 * dag er satsen ukendt.
 */

import { toISODateString as iso } from '../../types/branded';
import type {
  Aftalekilde, Kilde, Ophoer, Omraaderegler, OphoerendeSatsserie, Regelsaet, Satsserie,
} from '../offentligeLoenregler';

const aftale0511 = (sted: string): Kilde => ({
  dokument: '05.11 Aftale om 6. ferieuge m.m., OK24',
  sted,
  link: 'https://www.kl.dk/media/djrgeyzr/ok24-0511-aftale-om-6-ferieuge-mm.pdf',
  status: 'faerdigTekst',
});
const aftale0512 = (sted: string): Kilde => ({
  dokument: '05.12 Aftale om ferie for personale ansat i kommuner, 2015',
  sted,
  link: 'https://ida.dk/media/4066/aftale-om-ferie-for-personale-ansat-i-kommuner-2015.pdf',
  status: 'faerdigTekst',
});
export const overenskomst7001 = (sted: string): Kilde => ({
  dokument: '70.01 Overenskomst for syge- og sundhedsplejersker m.fl., OK24',
  sted,
  link: 'https://www.kl.dk/media/vmndgoey/ok24-7001-overenskomst-for-syge-og-sundhedsplejersker-ernaeringsassistenter-pbere-farmakonomer-tandplejere-mfl-maskinskrevne-underskrifter.pdf',
  status: 'faerdigTekst',
});
export const forligOk26 = (sted: string): Aftalekilde => ({
  dokument: 'Forlig mellem KL og Forhandlingsfællesskabet, OK26',
  sted,
  link: 'https://www.kl.dk/media/bidboycc/forlig-forhandlingsfaellesskabet-og-kl-ok26.pdf',
  status: 'forlig',
});
const forligOk24 = (sted: string): Kilde => ({
  dokument: 'Aftale mellem KL og Forhandlingsfællesskabet om fornyelsen pr. 1. april 2024',
  sted,
  link: 'https://www.kl.dk/media/3hfcnsvt/aftale-mellem-kl-og-forhandlingsfaellesskabet-om-overenskomst-og-aftalefornyelsen-pr-1-april-2024.pdf',
  status: 'forlig',
});
const lovforslag13 = (sted: string): Kilde => ({
  dokument: 'Lov nr. 214 af 6. marts 2023, lovforslag L 13',
  sted,
  link: 'https://www.retsinformation.dk/api/pdf/234455',
  status: 'faerdigTekst',
});

const UDGANG_2027: Ophoer = { sidsteDag: iso('2027-12-31'), kilde: forligOk26('Bilag 9') };

const ferietillaeg = (
  foerMaj2024: number,
  kildeFoer: Kilde,
  fraMaj2024: number,
  kildeEfter: Kilde,
): OphoerendeSatsserie => ({
  trin: [
    { fraOgMed: iso('2015-04-01'), pct: foerMaj2024, kilde: kildeFoer },
    { fraOgMed: iso('2024-05-01'), pct: fraMaj2024, kilde: kildeEfter },
  ],
  ophoer: UDGANG_2027,
});

/**
 * Overenskomsten lægger intet til det månedlige fritvalgsbidrag. For timelønnede følger det af den fælles aftale, som nævner
 * de overenskomster, der har en højere sats. Ved feriegodtgørelse efter eget valg er supplementet ukendt.
 */
export const intetSupplement = (kilde: Kilde): NonNullable<Regelsaet['supplement']> => {
  const nul = (nulkilde: Kilde): Satsserie => ({ trin: [{ fraOgMed: iso('2028-01-01'), pct: 0, aftaltNul: true, kilde: nulkilde }] });
  return [
    { ferieformer: ['loenUnderFerie'], serie: nul(kilde) },
    { ferieformer: ['timeloennet'], serie: nul(forligOk26('Bilag 8, 05.17, protokollat 3, s. 80')) },
  ];
};

const AARLIGT_BIDRAG_MAANEDSLOENNET = {
  trin: [{ fraOgMed: iso('2027-01-01'), pct: 2.35, kilde: forligOk26('Bilag 8, 05.17 § 4, stk. 3, og bilag 9') }],
} as const;

export const KL_FAELLESAFTALER: Omraaderegler = {
  omraade: 'Kommune',
  ferieydelsesgrupper: {
    loenUnderFerie: [
      {
        id: 'ferietillaeg-standard',
        betegnelse: 'De fleste, bl.a. HK, pædagoger og SOSU-personale',
        serie: ferietillaeg(1.95, aftale0512('§ 28, s. 19'), 2.48, aftale0511('§ 32, s. 19')),
      },
      {
        id: 'ferietillaeg-laerere',
        betegnelse: 'Lærere',
        serie: ferietillaeg(2.15, aftale0512('Bilag, s. 45'), 2.68, aftale0511('Bilag 1, s. 27')),
      },
      {
        id: 'ferietillaeg-70.01',
        betegnelse: 'Sygeplejersker m.fl., dog ikke kandidater',
        serie: ferietillaeg(2.3, aftale0512('Bilag, s. 46'), 2.83, overenskomst7001('§ 20, s. 27')),
      },
      {
        id: 'ferietillaeg-70.01-kandidater',
        betegnelse: 'Kandidater i sundhedsfag (70.01, protokollat 5)',
        serie: {
          trin: [
            { fraOgMed: iso('2015-04-01'), pct: 2.3, kilde: aftale0512('Bilag, s. 46') },
            {
              fraOgMed: iso('2016-01-01'),
              uafklaret: 'Kandidaternes ferietillæg i 2016 kan ikke fastslås; ferieaftalen nævner både 2,30 % og 1,95 % for året.',
            },
            { fraOgMed: iso('2017-01-01'), pct: 1.95, kilde: aftale0512('Bilag, s. 46') },
            { fraOgMed: iso('2024-05-01'), pct: 2.48, kilde: aftale0511('Bilag 1, s. 26') },
          ],
          ophoer: UDGANG_2027,
        },
      },
    ],
    feriegodtgoerelseEfterValg: [
      {
        id: 'faelles-paragraf-24-forhoejelse',
        betegnelse: 'De fleste månedslønnede',
        serie: {
          trin: [
            { fraOgMed: iso('2024-04-01'), pct: 0.45, kilde: aftale0511('§ 33, s. 20') },
            { fraOgMed: iso('2024-05-01'), pct: 0.98, kilde: aftale0511('§ 33, s. 20') },
          ],
          ophoer: UDGANG_2027,
        },
      },
      {
        id: '70.01-paragraf-24-forhoejelse',
        betegnelse: 'Sygeplejersker m.fl.',
        serie: {
          trin: [
            { fraOgMed: iso('2024-04-01'), pct: 0.8, kilde: aftale0511('Bilag 1, s. 25') },
            { fraOgMed: iso('2024-05-01'), pct: 1.33, kilde: aftale0511('Bilag 1, s. 25') },
          ],
          ophoer: UDGANG_2027,
        },
      },
    ],
    timeloennet: [
      {
        id: 'faelles-timeloen-forhoejelse',
        betegnelse: 'De fleste timelønnede',
        serie: {
          trin: [{ fraOgMed: iso('2024-04-01'), pct: 0.45, kilde: aftale0511('§ 35, s. 21') }],
          ophoer: UDGANG_2027,
        },
      },
      {
        id: '70.01-timeloen-forhoejelse',
        betegnelse: 'Timelønnede sygeplejersker m.fl.',
        serie: {
          trin: [{ fraOgMed: iso('2024-04-01'), pct: 0.8, kilde: aftale0511('Bilag 1, s. 25') }],
          ophoer: UDGANG_2027,
        },
      },
    ],
  },
  sjetteFerieuge: {
    trin: [{ fraOgMed: iso('2024-04-01'), pct: 2.5, kilde: aftale0511('§ 16, s. 11, og § 30, s. 18') }],
    ophoer: { sidsteDag: iso('2026-12-31'), kilde: forligOk26('Bilag 9') },
  },
  sjetteFerieugeForTimeloennede: 'alle',
  storeBededag: {
    trin: [{ fraOgMed: iso('2024-01-01'), pct: 0.45, kilde: lovforslag13('§ 3 med bemærkninger') }],
    ophoer: { sidsteDag: iso('2024-04-30'), kilde: forligOk24('Afsnittet om Store Bededag') },
  },
  fritvalgsordning: {
    fraOgMed: iso('2028-01-01'),
    maanedligt: {
      loenUnderFerie: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 2.42, kilde: forligOk26('Bilag 8, 05.17 § 4, stk. 1, s. 64') }] },
      feriegodtgoerelseEfterValg: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 0.92, kilde: forligOk26('Bilag 8, 05.17 § 4, stk. 2, s. 64') }] },
      timeloennet: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 0.45, kilde: forligOk26('Bilag 8, 05.17, protokollat 3, s. 80') }] },
    },
    aarligt: {
      loenUnderFerie: AARLIGT_BIDRAG_MAANEDSLOENNET,
      feriegodtgoerelseEfterValg: AARLIGT_BIDRAG_MAANEDSLOENNET,
      timeloennet: {
        // Aftalerne siger ikke udtrykkeligt, at bidraget også afløser timelønnedes 6. ferieuge.
        trin: [{ fraOgMed: iso('2027-01-01'), pct: 2.35, kilde: { ...forligOk26('Bilag 8, 05.17, protokollat 3'), status: 'ikkeEntydigt' } }],
      },
    },
    udenLoenUnderFerie: false,
  },
};
