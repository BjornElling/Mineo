/**
 * 60.01 Pædagoger ved daginstitutioner, skolefritidsordninger, klubber m.v. (BUPL).
 *
 * Pensionen før 1. april 2022 er ikke undersøgt samlet og er derfor ukendt.
 */

import { toISODateString as iso } from '../../../types/branded';
import type { Kilde, PensionOverTaerskel, Regelsaet, Satstrin } from '../../offentligeLoenregler';
import { intetSupplement } from '../klFaellesaftaler';

const ok26 = (sted: string): Kilde => ({
  dokument: '60.01 Overenskomst for pædagoger, OK26',
  sted,
  link: 'https://www.kl.dk/media/kq0hze1q/ok26-6001-overenskomst-for-paedagoger-ved-daginstitutioner-skolefritidsordninger-klubber-mv.pdf',
  status: 'faerdigTekst',
});
const ok24 = (sted: string): Kilde => ({
  dokument: '60.01 Overenskomst for pædagoger, OK24',
  sted,
  link: 'https://www.kl.dk/media/pnacacne/ok24-6001-overenskomst-for-paedagoger-ved-daginstitutioner-skolefritidsordninger-klubber-mv.pdf',
  status: 'faerdigTekst',
});
const forligOk21 = (sted: string): Kilde => ({
  dokument: 'Forlig mellem KL og BUPL, OK21 (kopi)',
  sted,
  link: 'https://www.lawinsider.com/da/contracts/efYAezLMz83',
  status: 'forlig',
});

/** Satsen var den samme for alle, indtil 15 års beskæftigelse gav en højere fra 1. april 2025. */
const FOER_APRIL_2025: readonly [Satstrin, Satstrin] = [
  { fraOgMed: iso('2022-04-01'), pct: 14.42, kilde: forligOk21('Afsnittet om pension') },
  { fraOgMed: iso('2024-04-01'), pct: 14.42, kilde: ok24('§ 13, stk. 1') },
];

const FRITVALG_15_AAR: PensionOverTaerskel = {
  slags: 'pensionOverTaerskel',
  forvalg: 'gaarTilPension',
  indfoert: iso('2025-04-01'),
  kunMaanedsloennede: true,
  taerskel: {
    trin: [
      { fraOgMed: iso('2025-04-01'), pct: 15, kilde: ok24('§ 15') },
      { fraOgMed: iso('2026-04-01'), pct: 15, kilde: ok26('§ 16') },
    ],
  },
};

export const REGELSAET_60_01: Regelsaet = {
  id: '60.01',
  navn: 'Pædagoger (60.01)',
  omraade: 'Kommune',
  pension: {
    slags: 'satsgrupper',
    forvalgt: '60.01-almindelig',
    grupper: [
      {
        id: '60.01-almindelig',
        betegnelse: 'Pædagoger m.fl.',
        serie: { trin: [...FOER_APRIL_2025, { fraOgMed: iso('2025-04-01'), pct: 15, kilde: ok24('§ 13, stk. 1') }] },
      },
      {
        id: '60.01-15-aar',
        betegnelse: 'Pædagoger med 15 års beskæftigelse',
        kunMaanedsloennede: true,
        egneRegler: { fritvalg: FRITVALG_15_AAR },
        serie: {
          trin: [
            ...FOER_APRIL_2025,
            { fraOgMed: iso('2025-04-01'), pct: 17, kilde: ok24('§ 13, stk. 2') },
            { fraOgMed: iso('2027-04-01'), pct: 18, kilde: ok26('§ 14, stk. 2') },
          ],
        },
      },
      {
        id: '60.01-15-aar-mellemledere-specialister',
        betegnelse: 'Mellemledere og pædagogfaglige specialister med 15 års beskæftigelse',
        kunMaanedsloennede: true,
        egneRegler: { fritvalg: FRITVALG_15_AAR },
        serie: {
          trin: [
            { fraOgMed: iso('2025-04-01'), pct: 15, kilde: ok24('§ 13, stk. 1-2') },
            { fraOgMed: iso('2027-04-01'), pct: 18, kilde: ok26('§ 14, stk. 2') },
          ],
        },
      },
    ],
  },
  supplement: intetSupplement(ok26('§ 11, stk. 2')),
  forhaandsvalgtFerieydelsesgruppe: {
    loenUnderFerie: 'ferietillaeg-standard',
    feriegodtgoerelseEfterValg: 'faelles-paragraf-24-forhoejelse',
    timeloennet: 'faelles-timeloen-forhoejelse',
  },
  resultatloenPensionsgivende: false,
};
