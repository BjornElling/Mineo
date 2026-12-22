/**
 * 73.01 Social- og sundhedspersonale (FOA).
 *
 * Pensionen før 1. april 2022 er ukendt. Timelønnede hjemmehjælpere, sygehjælpere, plejere m.fl. har ingen gruppe, for
 * OK24 og OK26 er uenige om deres sats fra 1. april 2025 til 31. marts 2027.
 */

import { toISODateString as iso } from '../../../types/branded';
import type { Kilde, PensionOverTaerskel, Regelsaet, Satsserie } from '../../offentligeLoenregler';
import { intetSupplement } from '../klFaellesaftaler';

const ok26 = (sted: string): Kilde => ({
  dokument: '73.01 Overenskomst for social- og sundhedspersonale, OK26',
  sted,
  link: 'https://www.kl.dk/media/pe1lrjri/ok26-7301-overenskomst-for-social-og-sundhedspersonale.pdf',
  status: 'faerdigTekst',
});
const ok24 = (sted: string): Kilde => ({
  dokument: '73.01 Overenskomst for social- og sundhedspersonale, OK24',
  sted,
  link: 'https://www.kl.dk/media/he5dvwhn/ok24-7301-overenskomst-for-social-og-sundhedspersonale.pdf',
  status: 'faerdigTekst',
});
const forligOk21 = (sted: string): Kilde => ({
  dokument: 'Forlig mellem KL og FOA, OK21 (kopi)',
  sted,
  link: 'https://www.lawinsider.com/da/contracts/cr0hJtAlOBA',
  status: 'forlig',
});

const serie = (
  fra2022: number,
  fra2025: number | undefined,
  fra2027: number,
  sted: Readonly<{ ok21: string; ok24: string; ok26: string }>,
): Satsserie => ({
  trin: [
    { fraOgMed: iso('2022-04-01'), pct: fra2022, kilde: forligOk21(sted.ok21) },
    { fraOgMed: iso('2024-04-01'), pct: fra2022, kilde: ok24(sted.ok24) },
    ...(fra2025 === undefined ? [] : [{ fraOgMed: iso('2025-04-01'), pct: fra2025, kilde: ok24(sted.ok24) }]),
    { fraOgMed: iso('2027-04-01'), pct: fra2027, kilde: ok26(sted.ok26) },
  ],
});

const PENSION = { ok21: 'Afsnittet om pension', ok24: '§ 11, stk. 1-2', ok26: '§ 12' } as const;
const GRAENSE = { ok21: 'Afsnittet om pension', ok24: '§§ 11 og 13', ok26: '§§ 12 og 14' } as const;

const fritValg = (fra2025: number | undefined): PensionOverTaerskel => ({
  slags: 'pensionOverTaerskel',
  // Standarden blev pension for nyansatte den 1. april 2025, men først den 1. januar 2026 for allerede ansatte.
  forvalg: 'udbetalesSomLoen',
  forvalgSkifter: { fraOgMed: iso('2026-01-01'), til: 'gaarTilPension' },
  kunMaanedsloennede: true,
  taerskel: serie(13, fra2025, 14.71, GRAENSE),
});

export const REGELSAET_73_01: Regelsaet = {
  id: '73.01',
  navn: 'Social- og sundhedspersonale (73.01)',
  omraade: 'Kommune',
  pension: {
    slags: 'satsgrupper',
    forvalgt: '73.01-sosu',
    grupper: [
      {
        id: '73.01-sosu',
        betegnelse: 'SOSU-hjælpere, SOSU-assistenter m.fl.',
        egneRegler: { fritvalg: fritValg(14) },
        serie: serie(14.29, 15.29, 16, PENSION),
      },
      {
        id: '73.01-hjemmehjaelpere-mfl-maaned',
        betegnelse: 'Hjemmehjælpere, sygehjælpere, plejere, plejehjemsassistenter og beskæftigelsesvejledere',
        kunMaanedsloennede: true,
        egneRegler: { fritvalg: fritValg(undefined) },
        serie: serie(14.29, undefined, 16, PENSION),
      },
    ],
  },
  pensionAfArbejdstidstillaeg: {
    ferieformer: ['loenUnderFerie', 'feriegodtgoerelseEfterValg'],
    // Aften- og nattillæg havde en højere sats end weekendtillæg til og med 2025. Kolonnen skelner ikke, så den laveste bruges.
    serie: {
      trin: [
        { fraOgMed: iso('2024-04-01'), pct: 2, kilde: ok24('§ 11, stk. 8 (weekendtillæg, den laveste af to satser)') },
        { fraOgMed: iso('2025-01-01'), pct: 7.23, kilde: ok24('§ 11, stk. 8a (weekendtillæg, den laveste af to satser)') },
        { fraOgMed: iso('2026-01-01'), pct: 8.15, kilde: ok24('§ 11, stk. 8b') },
      ],
    },
  },
  supplement: intetSupplement(ok26('§ 10, stk. 2')),
  forhaandsvalgtFerieydelsesgruppe: {
    loenUnderFerie: 'ferietillaeg-standard',
    feriegodtgoerelseEfterValg: 'faelles-paragraf-24-forhoejelse',
    timeloennet: 'faelles-timeloen-forhoejelse',
  },
  resultatloenPensionsgivende: false,
};
