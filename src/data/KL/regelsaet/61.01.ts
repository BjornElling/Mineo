/**
 * 61.01 Pædagogmedhjælpere og pædagogiske assistenter (FOA).
 *
 * Pensionen før 1. april 2024 er ukendt. Ansatte fra 55 år har deres egen ordning til og med 2027: De vælger mellem
 * seniordage og en højere pension og kan ikke få en del af pensionen som løn.
 */

import { toISODateString as iso } from '../../../types/branded';
import type { Kilde, PensionOverTaerskel, Regelsaet, Satsserie } from '../../offentligeLoenregler';
import { intetSupplement } from '../klFaellesaftaler';

const ok26 = (sted: string): Kilde => ({
  dokument: '61.01 Overenskomst for pædagogmedhjælpere og pædagogiske assistenter, OK26',
  sted,
  link: 'https://www.kl.dk/media/aigfflsj/ok26-6101-overenskomst-for-paedagogmedhjaelpere-og-paedagogiske-assistenter.pdf',
  status: 'faerdigTekst',
});
const ok24 = (sted: string): Kilde => ({
  dokument: '61.01 Overenskomst for pædagogmedhjælpere og pædagogiske assistenter, OK24',
  sted,
  link: 'https://www.kl.dk/media/1wqbzhsx/ok24-6101-overenskomst-for-paedagogmedhjaelpere-og-paedagogiske-assistenter.pdf',
  status: 'faerdigTekst',
});

const pension = (fra2024: number, fra2025: number, fra2027: number, fra2028?: number): Satsserie => ({
  trin: [
    { fraOgMed: iso('2024-04-01'), pct: fra2024, kilde: ok24('§ 12, stk. 1') },
    { fraOgMed: iso('2025-04-01'), pct: fra2025, kilde: ok24('§ 12, stk. 1') },
    { fraOgMed: iso('2027-04-01'), pct: fra2027, kilde: ok26('§ 13, stk. 1') },
    ...(fra2028 === undefined ? [] : [{ fraOgMed: iso('2028-01-01'), pct: fra2028, kilde: ok26('§ 13, stk. 2') }]),
  ],
});

const FRIT_VALG: PensionOverTaerskel = {
  slags: 'pensionOverTaerskel',
  // Standarden blev pension for nyansatte den 1. april 2025, men først den 1. januar 2026 for allerede ansatte.
  forvalg: 'udbetalesSomLoen',
  forvalgSkifter: { fraOgMed: iso('2026-01-01'), til: 'gaarTilPension' },
  kunMaanedsloennede: true,
  taerskel: {
    trin: [
      { fraOgMed: iso('2024-04-01'), pct: 13.31, kilde: ok24('§ 14') },
      { fraOgMed: iso('2025-04-01'), pct: 13.75, kilde: ok24('§ 14') },
      { fraOgMed: iso('2027-04-01'), pct: 15, kilde: ok26('§ 15') },
    ],
  },
};

export const REGELSAET_61_01: Regelsaet = {
  id: '61.01',
  navn: 'Pædagogmedhjælpere og pædagogiske assistenter (61.01)',
  omraade: 'Kommune',
  pension: {
    slags: 'satsgrupper',
    forvalgt: '61.01-medhjaelpere',
    grupper: [
      {
        id: '61.01-medhjaelpere',
        betegnelse: 'Pædagogmedhjælpere',
        egneRegler: { fritvalg: FRIT_VALG },
        serie: pension(13.72, 14.16, 15.41),
      },
      {
        id: '61.01-assistenter',
        betegnelse: 'Pædagogiske assistenter',
        egneRegler: { fritvalg: FRIT_VALG },
        serie: pension(13.72, 14.16, 15.91),
      },
      {
        id: '61.01-medhjaelpere-55-pension',
        betegnelse: 'Pædagogmedhjælpere fra 55 år, seniorordning som pension',
        kunMaanedsloennede: true,
        serie: pension(16.01, 16.45, 17.29, 15),
      },
      {
        id: '61.01-assistenter-55-pension',
        betegnelse: 'Pædagogiske assistenter fra 55 år, seniorordning som pension',
        kunMaanedsloennede: true,
        serie: pension(16.01, 16.45, 17.79, 15.5),
      },
      {
        id: '61.01-medhjaelpere-55-dage',
        betegnelse: 'Pædagogmedhjælpere fra 55 år, seniordage',
        kunMaanedsloennede: true,
        serie: pension(13.72, 14.16, 15),
      },
      {
        id: '61.01-assistenter-55-dage',
        betegnelse: 'Pædagogiske assistenter fra 55 år, seniordage',
        kunMaanedsloennede: true,
        serie: pension(13.72, 14.16, 15.5),
      },
    ],
  },
  supplement: intetSupplement(ok26('§ 9, stk. 2')),
  forhaandsvalgtFerieydelsesgruppe: {
    loenUnderFerie: 'ferietillaeg-standard',
    feriegodtgoerelseEfterValg: 'faelles-paragraf-24-forhoejelse',
    timeloennet: 'faelles-timeloen-forhoejelse',
  },
  resultatloenPensionsgivende: false,
};
