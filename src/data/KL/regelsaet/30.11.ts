/** 30.11 Administration og it m.v. (HK Kommunal). */

import { toISODateString as iso } from '../../../types/branded';
import { ikkeGenkontrolleret, type Kilde, type Ophoer, type Regelsaet, type Satsserie, type Satstrin } from '../../offentligeLoenregler';

const ok26 = (sted: string): Kilde => ({
  dokument: '30.11 Overenskomst for administration og it m.v., OK26',
  sted,
  link: 'https://www.kl.dk/media/gvqmhxi2/ok26-3011-overenskomst-for-administration-og-it-mv.pdf',
  status: 'faerdigTekst',
});
const ok24 = (sted: string): Kilde => ({
  dokument: '30.11 Overenskomst for administration og it m.v., OK24',
  sted,
  link: 'https://www.kl.dk/media/sydj1gwe/ok24-3011-overenskomst-for-administration-og-it-mv.pdf',
  status: 'faerdigTekst',
});

const pension = (
  fra2024: number,
  fra2025: number,
  fra2027: number,
  stedOk24 = '§ 13',
  stedOk26 = '§ 14',
): Satsserie => ({
  trin: [
    { fraOgMed: iso('2024-04-01'), pct: fra2024, kilde: ok24(stedOk24) },
    { fraOgMed: iso('2025-04-01'), pct: fra2025, kilde: ok24(stedOk24) },
    { fraOgMed: iso('2027-04-01'), pct: fra2027, kilde: ok26(stedOk26) },
  ],
});
/** Pensionen for grundløn trin 14–42 før den første kontrollerede overenskomst. */
const PENSION_FOER_OK24: readonly Satstrin[] = ([
  ['2005-01-01', 14.3], ['2006-04-01', 15.1], ['2009-04-01', 15.5], ['2016-04-01', 15.95], ['2022-04-01', 16.68],
] as const).map(([dato, pct]) => ({ fraOgMed: iso(dato), pct, kilde: ikkeGenkontrolleret('Pension, grundløn trin 14–42') }));
const PENSION_TRIN_14_42 = pension(16.68, 17, 18);

const PERSONLIG_ORDNING = ['§ 13, stk. 2-2a', '§ 14, stk. 2'] as const;

const midlertidigtOphoer = (sted: string): Ophoer => ({ sidsteDag: iso('2027-12-31'), kilde: ok26(sted) });

export const REGELSAET_30_11: Regelsaet = {
  id: '30.11',
  navn: 'Administration og it (30.11)',
  omraade: 'Kommune',
  pension: {
    slags: 'satsgrupper',
    forvalgt: '30.11-trin-14-42',
    grupper: [
      { id: '30.11-trin-14-42', betegnelse: 'Grundløn trin 14–42', serie: { trin: [PENSION_FOER_OK24[0], ...PENSION_FOER_OK24.slice(1), ...PENSION_TRIN_14_42.trin] } },
      { id: '30.11-trin-43-49', betegnelse: 'Grundløn trin 43–49', serie: pension(18.51, 18.71, 19.71) },
      {
        id: '30.11-uu-vejledere',
        betegnelse: 'UU-vejledere',
        serie: {
          trin: [
            { fraOgMed: iso('2025-04-01'), pct: 17, kilde: ok26('§ 14, s. 22') },
            { fraOgMed: iso('2027-04-01'), pct: 18.94, kilde: ok26('§ 14, s. 22 (18,00 + 0,94)') },
          ],
        },
      },
      {
        id: '30.11-forsorgshjem-ledere',
        betegnelse: 'Ledere og souschefer på forsorgshjem',
        serie: pension(18.88, 19.08, 20.08),
      },
      {
        id: '30.11-overfoert-stat-lav',
        betegnelse: 'Overført fra staten, lav sats',
        serie: pension(17.27, 17.47, 18.47, ...PERSONLIG_ORDNING),
      },
      {
        id: '30.11-overfoert-stat-hoej',
        betegnelse: 'Overført fra staten, høj sats',
        serie: pension(19.18, 19.38, 20.38, ...PERSONLIG_ORDNING),
      },
      {
        id: '30.11-edb-ii',
        betegnelse: 'Edb-medarbejdere II, personlig ordning',
        serie: pension(17.61, 17.81, 18.81, ...PERSONLIG_ORDNING),
      },
      {
        id: '30.11-edb-iii',
        betegnelse: 'Edb-medarbejdere III, personlig ordning',
        serie: pension(17.97, 18.17, 19.17, ...PERSONLIG_ORDNING),
      },
      {
        id: '30.11-grafisk',
        betegnelse: 'Grafisk personale',
        serie: pension(18.33, 18.53, 19.53, 'Protokollat § 4, s. 65', 'Protokollat § 4, s. 58'),
      },
      {
        id: '30.11-elever',
        betegnelse: 'Elever (fra 18 år; før 1. april 2025 fra 25 år)',
        serie: pension(16.68, 17, 18, '§ 38, s. 36', '§ 14, s. 21'),
      },
    ],
  },
  fritvalg: {
    slags: 'pensionOverTaerskel',
    forvalg: 'gaarTilPension',
    // Frit valg er ikke blandt de vilkår, timelønnede er omfattet af (OK26 § 36, stk. 1).
    kunMaanedsloennede: true,
    taerskel: { trin: [{ fraOgMed: iso('2024-04-01'), pct: 15, kilde: ok24('§ 15') }] },
  },
  midlertidigtLoentillaeg: [
    {
      ferieformer: ['loenUnderFerie', 'feriegodtgoerelseEfterValg'],
      serie: {
        trin: [{ fraOgMed: iso('2027-04-01'), pct: 1.12, kilde: ok26('§ 8, stk. 2A') }],
        ophoer: midlertidigtOphoer('§ 8, stk. 2A'),
      },
    },
    {
      ferieformer: ['timeloennet'],
      serie: {
        trin: [{ fraOgMed: iso('2027-04-01'), pct: 1.1, kilde: ok26('§ 34, stk. 2A') }],
        ophoer: midlertidigtOphoer('§ 34, stk. 2A'),
      },
    },
  ],
  supplement: [
    {
      ferieformer: ['loenUnderFerie'],
      serie: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 1.08, kilde: ok26('§ 8, stk. 2B') }] },
    },
    {
      ferieformer: ['timeloennet'],
      serie: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 1.08, kilde: ok26('§ 34, stk. 2B') }] },
    },
  ],
  forhaandsvalgtFerieydelsesgruppe: {
    loenUnderFerie: 'ferietillaeg-standard',
    feriegodtgoerelseEfterValg: 'faelles-paragraf-24-forhoejelse',
    timeloennet: 'faelles-timeloen-forhoejelse',
  },
};
