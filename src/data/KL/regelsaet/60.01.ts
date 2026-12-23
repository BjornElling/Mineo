/**
 * 60.01 Pædagoger ved daginstitutioner, skolefritidsordninger, klubber m.v. (BUPL).
 *
 * Pensionen før 1. april 2022 er ikke undersøgt samlet og er derfor ukendt. Den højere pension efter 15 års beskæftigelse er
 * bevidst ikke med (`kl-loenberegning-contract.md` §7).
 */

import { toISODateString as iso } from '../../../types/branded';
import type { Kilde, Regelsaet } from '../../offentligeLoenregler';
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
        serie: {
          trin: [
            { fraOgMed: iso('2022-04-01'), pct: 14.42, kilde: forligOk21('Afsnittet om pension') },
            { fraOgMed: iso('2024-04-01'), pct: 14.42, kilde: ok24('§ 13, stk. 1') },
            { fraOgMed: iso('2025-04-01'), pct: 15, kilde: ok24('§ 13, stk. 1') },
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
};
