/**
 * 31.01 Akademikere. Bygningskonstruktører har deres egen overenskomst (32.01) og andre satser.
 *
 * OK26-overenskomsten er ikke offentliggjort. Det midlertidige løntillæg og supplementet kommer derfor fra forliget. Pensionen
 * før 1. april 2022 er ukendt.
 */

import { toISODateString as iso } from '../../../types/branded';
import type { Ferieform, Kilde, NonEmpty, Regelsaet, SatsForFerieformer, OphoerendeSatsserie } from '../../offentligeLoenregler';

const ok24 = (sted: string): Kilde => ({
  dokument: '31.01 Overenskomst for akademikere ansat i kommuner, OK24',
  sted,
  link: 'https://www.kl.dk/media/ewamise1/ok24-3101-overenskomst-for-akademikere-ansat-i-kommuner.pdf',
  status: 'faerdigTekst',
});
const forligOk26 = (sted: string): Kilde => ({
  dokument: 'Forlig mellem KL og Akademikerne, OK26',
  sted,
  link: 'https://www.kl.dk/media/vvepm0kf/forlig-akademikerne-og-kl-ok26.pdf',
  status: 'forlig',
});
const forligOk21 = (sted: string): Kilde => ({
  dokument: 'Forlig mellem KL og Akademikerne, OK21',
  sted,
  link: 'https://dm.dk/media/38982/akademikeraftalen-kommunerne.pdf',
  status: 'forlig',
});

const midlertidigt = (ferieformer: NonEmpty<Ferieform>, pct: number, sted: string): SatsForFerieformer<OphoerendeSatsserie> => ({
  ferieformer,
  serie: {
    trin: [{ fraOgMed: iso('2027-04-01'), pct, kilde: forligOk26(sted) }],
    ophoer: { sidsteDag: iso('2027-12-31'), kilde: forligOk26(sted) },
  },
});

const supplement = (ferieform: Ferieform, sted: string): SatsForFerieformer => ({
  ferieformer: [ferieform],
  serie: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 2.33, kilde: forligOk26(sted) }] },
});

export const REGELSAET_31_01: Regelsaet = {
  id: '31.01',
  navn: 'Akademikere (31.01)',
  omraade: 'Kommune',
  egneLoentrin: true,
  pension: {
    slags: 'satsgrupper',
    forvalgt: '31.01-akademikere',
    grupper: [{
      id: '31.01-akademikere',
      betegnelse: 'Akademikere',
      serie: {
        trin: [
          { fraOgMed: iso('2022-04-01'), pct: 18.78, kilde: forligOk21('s. 2') },
          { fraOgMed: iso('2024-04-01'), pct: 18.78, kilde: ok24('§ 13, stk. 2') },
          { fraOgMed: iso('2025-04-01'), pct: 21, kilde: ok24('§ 13, stk. 2a') },
        ],
      },
    }],
  },
  fritvalg: {
    slags: 'pensionOverTaerskel',
    forvalg: 'gaarTilPension',
    kunMaanedsloennede: true,
    taerskel: {
      trin: [
        { fraOgMed: iso('2024-04-01'), pct: 16.4, kilde: ok24('§ 15') },
        { fraOgMed: iso('2025-04-01'), pct: 15, kilde: ok24('§ 15') },
      ],
    },
  },
  midlertidigtLoentillaeg: [
    midlertidigt(['loenUnderFerie', 'feriegodtgoerelseEfterValg'], 2.44, 'Pkt. 3.2'),
    midlertidigt(['timeloennet'], 2.42, 'Pkt. 3.5'),
  ],
  supplement: [supplement('loenUnderFerie', 'Pkt. 3.1'), supplement('timeloennet', 'Pkt. 3.4')],
  forhaandsvalgtFerieydelsesgruppe: {
    loenUnderFerie: 'ferietillaeg-standard',
    feriegodtgoerelseEfterValg: 'faelles-paragraf-24-forhoejelse',
    timeloennet: 'faelles-timeloen-forhoejelse',
  },
  resultatloenPensionsgivende: true,
};
