/**
 * Regionernes fælles aftaler (RLTN og Forhandlingsfællesskabet).
 *
 * Kun standardsatsen er med. De højere satser kendes alene fra et bilag fra 2020, og nogle af dem skifter med
 * ansættelsestiden; dér skriver brugeren selv satsen. Satser før 2020 er ikke undersøgt.
 */

import { toISODateString as iso } from '../../types/branded';
import type { Aftalekilde, Kilde, Omraaderegler, Ophoer } from '../offentligeLoenregler';

const ferie2020 = (sted: string): Kilde => ({
  dokument: 'Vejledning om ferie for ansatte i regioner 2020 med aftalerne OK 11.04.1 og OK 11.04.3',
  sted,
  link: 'https://www.regioner.dk/media/20288/vejledning-om-ferie-2020.pdf',
  status: 'faerdigTekst',
});
const forligOk24 = (sted: string): Kilde => ({
  dokument: 'Forlig mellem RLTN og Forhandlingsfællesskabet, OK24 (læst i gengivelse)',
  sted,
  link: 'https://lawinsider.com/da/contracts/i7aYVOAavg0',
  status: 'forlig',
});
const akademikere2024 = (sted: string): Kilde => ({
  dokument: '33.01.1 Overenskomst for akademikere ansat i regioner, OK24',
  sted,
  link: 'https://djoef.dk/-/media/documents/k/kontrakter-og-overenskomster/region/overenskomster/overenskomst-for-akademikere-ansat-i-regioner-2024.pdf',
  status: 'faerdigTekst',
});
const forligOk26 = (sted: string): Aftalekilde => ({
  dokument: 'Forlig mellem RLTN og Forhandlingsfællesskabet, OK26',
  sted,
  link: 'https://sl.dk/media/oswoaxti/rltn-generelle-forlig.pdf',
  status: 'forlig',
});

const UDGANG_2027: Ophoer = { sidsteDag: iso('2027-12-31'), kilde: forligOk26('Pkt. 4 og bilag 9') };

const AARLIGT_BIDRAG_MAANEDSLOENNET = {
  trin: [{ fraOgMed: iso('2027-01-01'), pct: 2.35, kilde: forligOk26('Bilag 8 og 9') }],
} as const;

export const RLTN_FAELLESAFTALER: Omraaderegler = {
  omraade: 'Region',
  ferieydelsesgrupper: {
    loenUnderFerie: [{
      id: 'rltn-ferietillaeg-standard',
      betegnelse: 'Standardsatsen',
      serie: {
        trin: [
          { fraOgMed: iso('2020-01-01'), pct: 1.95, kilde: ferie2020('OK 11.04.1 § 25 og OK 11.04.3 § 32') },
          { fraOgMed: iso('2024-05-01'), pct: 2.49, kilde: akademikere2024('§ 16, stk. 2') },
        ],
        ophoer: UDGANG_2027,
      },
    }],
    feriegodtgoerelseEfterValg: [{
      id: 'rltn-paragraf-24-forhoejelse',
      betegnelse: 'Månedslønnede',
      serie: {
        trin: [
          { fraOgMed: iso('2020-01-01'), pct: 0.45, kilde: ferie2020('OK 11.04.3 § 33') },
          { fraOgMed: iso('2024-05-01'), pct: 0.99, kilde: forligOk24('Pkt. 9') },
        ],
        ophoer: UDGANG_2027,
      },
    }],
    timeloennet: [{
      id: 'rltn-timeloen-forhoejelse',
      betegnelse: 'Timelønnede',
      serie: {
        trin: [{ fraOgMed: iso('2020-01-01'), pct: 0.45, kilde: ferie2020('OK 11.04.3 § 35') }],
        ophoer: UDGANG_2027,
      },
    }],
  },
  sjetteFerieuge: {
    trin: [{ fraOgMed: iso('2020-01-01'), pct: 2.5, kilde: ferie2020('OK 11.04.3 §§ 16 og 30') }],
    ophoer: { sidsteDag: iso('2026-12-31'), kilde: forligOk26('Bilag 9') },
  },
  sjetteFerieugeForTimeloennede: 'alle',
  storeBededag: {
    trin: [{ fraOgMed: iso('2024-01-01'), pct: 0.45, kilde: forligOk24('Pkt. 9, om lov nr. 214 af 6. marts 2023') }],
    ophoer: { sidsteDag: iso('2024-04-30'), kilde: forligOk24('Pkt. 9') },
  },
  fritvalgsordning: {
    fraOgMed: iso('2028-01-01'),
    maanedligt: {
      loenUnderFerie: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 2.42, kilde: forligOk26('Bilag 8, § 4') }] },
      feriegodtgoerelseEfterValg: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 0.92, kilde: forligOk26('Bilag 8, § 4') }] },
      timeloennet: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 0.45, kilde: forligOk26('Bilag 8, protokollat 3') }] },
    },
    aarligt: {
      loenUnderFerie: AARLIGT_BIDRAG_MAANEDSLOENNET,
      feriegodtgoerelseEfterValg: AARLIGT_BIDRAG_MAANEDSLOENNET,
      timeloennet: {
        trin: [
          // For 2027 siger aftalerne ikke udtrykkeligt, at bidraget også afløser timelønnedes 6. ferieuge.
          { fraOgMed: iso('2027-01-01'), pct: 2.35, kilde: { ...forligOk26('Bilag 8, protokollat 3, § 3'), status: 'ikkeEntydigt' } },
          { fraOgMed: iso('2028-01-01'), pct: 2.35, kilde: forligOk26('Bilag 8, protokollat 3, § 3') },
        ],
      },
    },
    udenLoenUnderFerie: false,
  },
};
