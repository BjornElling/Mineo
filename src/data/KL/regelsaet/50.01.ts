/** 50.01 Lærere m.fl. i folkeskolen og ved specialundervisning for voksne. */

import { toISODateString as iso } from '../../../types/branded';
import { ikkeGenkontrolleret, type Kilde, type Regelsaet, type Satsserie } from '../../offentligeLoenregler';

const ok26 = (sted: string): Kilde => ({
  dokument: '50.01 Overenskomst for lærere m.fl., OK26',
  sted,
  link: 'https://www.kl.dk/media/xkvd12ay/ok26-5001-overenskomt-for-laerere-mfl-i-folkeskolen-og-ved-specialundervisning-for-voksne.pdf',
  status: 'faerdigTekst',
});
const ok24 = (sted: string): Kilde => ({
  dokument: '50.01 Overenskomst for lærere m.fl., OK24',
  sted,
  link: 'https://www.kl.dk/media/covhbs3t/ok24-5001-overenskomst-for-laerere-mfl-i-folkeskolen-og-ved-specialundervisning-for-voksne.pdf',
  status: 'faerdigTekst',
});
const ok21 = (sted: string): Kilde => ({
  dokument: '50.01 Overenskomst for lærere m.fl., OK21',
  sted,
  link: 'https://www.dlf.org/media/xncbqtfo/overenskomst-for-laerere-mfl-i-folkeskolen-og-ved-specialundervisning-for-voksne.pdf',
  status: 'faerdigTekst',
});
const kopi2018 = (sted: string): Kilde => ({
  dokument: '50.01 Overenskomst for lærere m.fl., OK18 (kopi)',
  sted,
  link: 'https://www.lawinsider.com/da/contracts/4Nsiaq2S5zm',
  status: 'kopi',
});
const kopi2015 = (sted: string): Kilde => ({
  dokument: '50.01 Overenskomst for lærere m.fl., OK15 (kopi)',
  sted,
  link: 'https://www.lawinsider.com/da/contracts/jZAWa8evkXv',
  status: 'kopi',
});

const pension = (indtil2027: number, fra2027: number, sted: string): Satsserie => ({
  trin: [
    { fraOgMed: iso('2015-04-01'), pct: indtil2027, kilde: kopi2015(sted) },
    { fraOgMed: iso('2021-04-01'), pct: indtil2027, kilde: ok21(sted) },
    { fraOgMed: iso('2027-04-01'), pct: fra2027, kilde: ok26(sted) },
  ],
});

const LAERERPENSION = pension(17.3, 17.45, '§ 10, stk. 2-2a');

export const REGELSAET_50_01: Regelsaet = {
  id: '50.01',
  navn: 'Lærere (50.01)',
  omraade: 'Kommune',
  pension: {
    slags: 'satsgrupper',
    forvalgt: '50.01-laerere',
    grupper: [
      {
        id: '50.01-laerere',
        betegnelse: 'Lærere m.fl.',
        serie: { trin: [{ fraOgMed: iso('2012-01-01'), pct: 17.3, kilde: ikkeGenkontrolleret('Pension for lærere') }, ...LAERERPENSION.trin] },
      },
      { id: '50.01-93-gruppen', betegnelse: '93-gruppen', serie: pension(19.8, 19.95, '§ 10, stk. 3-3a') },
      {
        id: '50.01-erhvervsvejledere',
        betegnelse: 'Tidligere statslige erhvervsvejledere',
        serie: pension(17.34, 17.49, '§ 10, stk. 12-12a'),
      },
    ],
  },
  fritvalg: {
    slags: 'tillaeg',
    forvalg: 'udbetalesSomLoen',
    // § 25 opregner, hvad timelønnede får af kapitel 2. Frit valg er ikke med.
    kunMaanedsloennede: true,
    serie: {
      trin: [
        { fraOgMed: iso('2012-01-01'), pct: 0.64, kilde: ikkeGenkontrolleret('Fritvalgstillæg for lærere') },
        { fraOgMed: iso('2014-01-01'), pct: 0.6, kilde: kopi2015('§ 13') },
        { fraOgMed: iso('2016-04-01'), pct: 0.64, kilde: kopi2015('§ 13') },
        { fraOgMed: iso('2019-04-01'), pct: 0.83, kilde: kopi2018('§ 13') },
        { fraOgMed: iso('2022-04-01'), pct: 1.38, kilde: ok24('§ 12, s. 20') },
        { fraOgMed: iso('2025-04-01'), pct: 1.64, kilde: ok24('§ 12, s. 20') },
      ],
      ophoer: { sidsteDag: iso('2027-12-31'), kilde: ok26('§ 13, s. 22') },
    },
  },
  // Tjenestemænds 1,80 % står i samme bestemmelse, men deres pension følger ikke satserne her.
  supplement: [{
    ferieformer: ['loenUnderFerie'],
    serie: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 1.76, kilde: ok26('§ 8, stk. 2, s. 17') }] },
  }],
  forhaandsvalgtFerieydelsesgruppe: {
    loenUnderFerie: 'ferietillaeg-laerere',
    feriegodtgoerelseEfterValg: 'faelles-paragraf-24-forhoejelse',
    timeloennet: 'faelles-timeloen-forhoejelse',
  },
};
