/**
 * Statens fælles aftaler (Finansministeriet og centralorganisationerne).
 *
 * Staten har kun én sats for særlig feriegodtgørelse, og den afløser ferielovens ene procent. Der er ingen forhøjelse uden
 * løn under ferie. De øvrige satser før 2020 er ikke undersøgt.
 */

import { toISODateString as iso } from '../../types/branded';
import type { Kilde, Omraaderegler, Ophoer } from '../offentligeLoenregler';

const ferievejledning2019 = (sted: string): Kilde => ({
  dokument: 'Medarbejder- og Kompetencestyrelsens ferievejledning, december 2019',
  sted,
  link: 'https://medst.dk/media/kp4fffy1/ferievejledning-2019.pdf',
  status: 'faerdigTekst',
});
const ferieaftale2005 = (sted: string): Kilde => ({
  dokument: 'Cirkulære om aftale om ferie, 2005 (Perst.nr. 053-05)',
  sted,
  link: 'https://jordemoderforeningen.dk/wp-content/uploads/2022/08/ferieaftalen2.pdf',
  status: 'faerdigTekst',
});
const ferieaftale2024 = (sted: string): Kilde => ({
  dokument: 'Cirkulære om aftale om ferie, CIR1H nr. 9298 af 17. maj 2024',
  sted,
  link: 'https://www.retsinformation.dk/eli/retsinfo/2024/9298/pdf',
  status: 'faerdigTekst',
});
const bededag2023 = (sted: string): Kilde => ({
  dokument: 'Cirkulære om løntillæg efter lov nr. 214, 13. december 2023 (Medst.nr. 022-23)',
  sted,
  link: 'https://cirkulaere.medst.dk/media/1348/022-23.pdf',
  status: 'faerdigTekst',
});
const bededag2024 = (sted: string): Kilde => ({
  dokument: 'Cirkulære om løntillæg efter lov nr. 214, CIR1H nr. 9299 af 17. maj 2024',
  sted,
  link: 'https://www.retsinformation.dk/eli/retsinfo/2024/9299/pdf',
  status: 'faerdigTekst',
});
const forligOk26 = (sted: string): Kilde => ({
  dokument: 'Bilag til CFU-forliget 2026',
  sted,
  link: 'https://medst.dk/media/nqmhgcpe/bilag-til-cfu-forliget-2026.pdf',
  status: 'forlig',
});
const administrationsgrundlag2026 = (sted: string): Kilde => ({
  dokument: 'Cirkulære om administrationsgrundlag for Fritvalgs Lønkonto, 17. december 2026 (Medst.nr. 089-26)',
  sted,
  link: 'https://cirkulaere.medst.dk/media/ybzdvfxv/089-26.pdf',
  status: 'faerdigTekst',
});

const UDGANG_2027: Ophoer = { sidsteDag: iso('2027-12-31'), kilde: forligOk26('Bilag D og G') };

const AARLIGT_BIDRAG_MAANEDSLOENNET = {
  trin: [{ fraOgMed: iso('2027-01-01'), pct: 2.6, kilde: administrationsgrundlag2026('Om § 5, stk. 1, og ferieaftalens § 12') }],
} as const;

const STORE_BEDEDAG_TRIN = [{ fraOgMed: iso('2024-01-01'), pct: 0.45, kilde: bededag2023('Afsnit 2') }] as const;

export const STAT_FAELLESAFTALER: Omraaderegler = {
  omraade: 'Stat',
  ferieydelsesgrupper: {
    loenUnderFerie: [{
      id: 'stat-ferietillaeg',
      betegnelse: 'Alle statsansatte',
      serie: {
        trin: [
          { fraOgMed: iso('2005-04-01'), pct: 1.5, kilde: ferieaftale2005('§ 13') },
          { fraOgMed: iso('2020-01-01'), pct: 1.5, kilde: ferievejledning2019('Afsnit 5.3') },
          { fraOgMed: iso('2024-04-01'), pct: 2.02, kilde: ferieaftale2024('§ 10') },
        ],
        ophoer: UDGANG_2027,
      },
    }],
    feriegodtgoerelseEfterValg: [{
      id: 'stat-paragraf-16-valg',
      betegnelse: 'Månedslønnede uden forhøjelse',
      serie: {
        trin: [{ fraOgMed: iso('2020-01-01'), pct: 0, aftaltNul: true, kilde: ferievejledning2019('Afsnit 5.4') }],
        ophoer: UDGANG_2027,
      },
    }],
    timeloennet: [{
      id: 'stat-timeloennet',
      betegnelse: 'Timelønnede uden forhøjelse',
      serie: {
        trin: [{ fraOgMed: iso('2020-01-01'), pct: 0, aftaltNul: true, kilde: ferievejledning2019('Afsnit 5.4') }],
        ophoer: UDGANG_2027,
      },
    }],
  },
  // Kaldes særlige feriedage i staten.
  sjetteFerieuge: {
    trin: [{ fraOgMed: iso('2020-01-01'), pct: 2.5, kilde: ferievejledning2019('Afsnit 5.8.3') }],
    ophoer: { sidsteDag: iso('2026-12-31'), kilde: administrationsgrundlag2026('Om ferieaftalens § 12') },
  },
  sjetteFerieugeForTimeloennede: 'kunVedRet',
  storeBededag: {
    loenUnderFerie: { trin: STORE_BEDEDAG_TRIN, ophoer: { sidsteDag: iso('2024-03-31'), kilde: bededag2024('Pkt. 1-2') } },
    // Tillægget ophørte kun for ansatte med ret til den forhøjede særlige feriegodtgørelse (pkt. 2), og den får de ikke.
    feriegodtgoerelseEfterValg: { trin: STORE_BEDEDAG_TRIN, ophoer: UDGANG_2027 },
  },
  fritvalgsordning: {
    fraOgMed: iso('2028-01-01'),
    maanedligt: {
      loenUnderFerie: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 2.3, kilde: forligOk26('Bilag D') }] },
      feriegodtgoerelseEfterValg: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 0.6, kilde: forligOk26('Bilag D') }] },
      timeloennet: {
        trin: [{
          fraOgMed: iso('2028-01-01'),
          uafklaret: 'Der er ikke fundet en bestemmelse om fritvalgsbidrag til statsligt timelønnede.',
        }],
      },
    },
    aarligt: {
      loenUnderFerie: AARLIGT_BIDRAG_MAANEDSLOENNET,
      feriegodtgoerelseEfterValg: AARLIGT_BIDRAG_MAANEDSLOENNET,
      // Kun timelønnede med ret til særlige feriedage (`kunVedRet`) er omfattet af ferieaftalens kapitel 4 og dermed af bidraget.
      timeloennet: { trin: [{ fraOgMed: iso('2027-01-01'), pct: 2.6, kilde: administrationsgrundlag2026('Om § 5, stk. 1') }] },
    },
    udenLoenUnderFerie: true,
  },
};
