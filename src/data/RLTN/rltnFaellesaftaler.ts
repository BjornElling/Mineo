/**
 * Regionernes fælles aftaler (RLTN og Forhandlingsfællesskabet).
 *
 * Ferietillægget er højere for enkelte grupper. For dele af sundhedspersonalet gælder den højere sats kun de første år efter
 * grunduddannelsen; satsen skifter ikke af sig selv, når grænsen passeres (`kl-loenberegning-contract.md` §7).
 * De øvrige satser før 2020 er ikke undersøgt.
 */

import { toISODateString as iso } from '../../types/branded';
import type { Aftalekilde, Kilde, Omraaderegler, Ophoer, OphoerendeSatsserie } from '../offentligeLoenregler';

const ferie2020 = (sted: string): Kilde => ({
  dokument: 'Vejledning om ferie for ansatte i regioner 2020 med aftalerne OK 11.04.1 og OK 11.04.3',
  sted,
  link: 'https://www.regioner.dk/media/20288/vejledning-om-ferie-2020.pdf',
  status: 'faerdigTekst',
});
const ferieaftale = (udgave: string, link: string) => (sted: string): Kilde =>
  ({ dokument: `Aftale om ferie for personale ansat i regioner, ${udgave}`, sted, link, status: 'faerdigTekst' });
const ferie2007 = ferieaftale('11.04.1, 2007', 'https://www.okportal.dk/media/15994/603.pdf');
const ferie2008 = ferieaftale('11.04.1, 2008', 'https://www.okportal.dk/media/15995/1958.pdf');
const ferie2008Sundhed = ferieaftale('11.04.2, 2008', 'https://www.okportal.dk/media/16000/2000.pdf');
const ferie2015 = ferieaftale('11.04.1, 2015', 'https://www.okportal.dk/media/15997/4404.pdf');
const aftale11043 = (sted: string): Kilde => ({
  dokument: '11.04.3 Aftale om 6. ferieuge m.m., OK24',
  sted,
  link: 'https://www.okportal.dk/media/cg3cb1d3/11043.pdf',
  status: 'faerdigTekst',
});
const forligOk24 = (sted: string): Kilde => ({
  dokument: 'Forlig mellem RLTN og Forhandlingsfællesskabet, OK24 (læst i gengivelse)',
  sted,
  link: 'https://lawinsider.com/da/contracts/i7aYVOAavg0',
  status: 'forlig',
});
const forligOk26 = (sted: string): Aftalekilde => ({
  dokument: 'Forlig mellem RLTN og Forhandlingsfællesskabet, OK26',
  sted,
  link: 'https://sl.dk/media/oswoaxti/rltn-generelle-forlig.pdf',
  status: 'forlig',
});

const UDGANG_2027: Ophoer = { sidsteDag: iso('2027-12-31'), kilde: forligOk26('Pkt. 4 og bilag 9') };

type Ferietillaegstrin = Readonly<{ fra2007: number; fra2009: number; fra2014?: number; fraMaj2024: number }>;

/** Den højere sats for en gruppe. Satsen fra 2009 følger af udbetalingen i 2010, og den fra 2014 af udbetalingen i 2015. */
const hoejereFerietillaeg = (
  { fra2007, fra2009, fra2014, fraMaj2024 }: Ferietillaegstrin,
  kilde2009 = ferie2008('§ 25 med bilag, s. 36-37'),
): OphoerendeSatsserie => ({
  trin: [
    { fraOgMed: iso('2007-06-01'), pct: fra2007, kilde: ferie2007('Bilag, s. 40') },
    { fraOgMed: iso('2009-01-01'), pct: fra2009, kilde: kilde2009 },
    ...(fra2014 === undefined ? [] : [{ fraOgMed: iso('2014-01-01'), pct: fra2014, kilde: ferie2015('Bilag 3, s. 45') }]),
    { fraOgMed: iso('2024-05-01'), pct: fraMaj2024, kilde: aftale11043('Bilag 1, s. 27-28') },
  ],
  ophoer: UDGANG_2027,
});

/** Tidligere Sundhedskartellets område. Grænsen i år regnes fra grunduddannelsen. */
const SUNDHEDSPERSONALE = hoejereFerietillaeg({ fra2007: 1.5, fra2009: 2.85, fraMaj2024: 3.39 }, ferie2008Sundhed('S. 36'));

const AARLIGT_BIDRAG_MAANEDSLOENNET = {
  trin: [{ fraOgMed: iso('2027-01-01'), pct: 2.35, kilde: forligOk26('Bilag 8 og 9') }],
} as const;

const STORE_BEDEDAG: OphoerendeSatsserie = {
  trin: [{ fraOgMed: iso('2024-01-01'), pct: 0.45, kilde: forligOk24('Pkt. 9, om lov nr. 214 af 6. marts 2023') }],
  ophoer: { sidsteDag: iso('2024-04-30'), kilde: forligOk24('Pkt. 9') },
};

export const RLTN_FAELLESAFTALER: Omraaderegler = {
  omraade: 'Region',
  ferieydelsesgrupper: {
    loenUnderFerie: [{
      id: 'rltn-ferietillaeg-standard',
      betegnelse: 'De fleste',
      serie: {
        trin: [
          { fraOgMed: iso('2007-06-01'), pct: 1.5, kilde: ferie2007('§ 25 med bilag, s. 40') },
          { fraOgMed: iso('2009-01-01'), pct: 1.95, kilde: ferie2008('§ 25 med bilag, s. 36-37') },
          { fraOgMed: iso('2020-01-01'), pct: 1.95, kilde: ferie2020('OK 11.04.1 § 25 og OK 11.04.3 § 32') },
          // Samme sats står trykt i overenskomsten for akademikere i regioner (33.01.1 § 16, stk. 2), men den gælder kun dem.
          { fraOgMed: iso('2024-05-01'), pct: 2.49, kilde: forligOk24('Pkt. 9 (OK 11.04.3 § 32 sammen med OK 11.04.1 § 25)') },
        ],
        ophoer: UDGANG_2027,
      },
    }, {
      id: 'rltn-ferietillaeg-laerere',
      betegnelse: 'Lærere ved specialundervisning og voksenuddannelse og ernæringsøkonomer',
      serie: hoejereFerietillaeg({ fra2007: 1.7, fra2009: 2.15, fraMaj2024: 2.69 }),
    }, {
      id: 'rltn-ferietillaeg-fotografer',
      betegnelse: 'Fotografer',
      serie: hoejereFerietillaeg({ fra2007: 1.8, fra2009: 2.25, fraMaj2024: 2.79 }),
    }, {
      id: 'rltn-ferietillaeg-rengoering',
      betegnelse: 'Hus-, rengørings- og serviceassistenter',
      serie: hoejereFerietillaeg({ fra2007: 1.9, fra2009: 2.35, fra2014: 2.4, fraMaj2024: 2.94 }),
    }, {
      id: 'rltn-ferietillaeg-servicemedarbejdere',
      betegnelse: 'Servicemedarbejdere ved sygehuse',
      serie: hoejereFerietillaeg({ fra2007: 1.85, fra2009: 2.3, fra2014: 2.4, fraMaj2024: 2.94 }),
    }, {
      id: 'rltn-ferietillaeg-specialarbejdere',
      betegnelse: 'Specialarbejdere, gartnere, murere og holdledere',
      serie: hoejereFerietillaeg({ fra2007: 2, fra2009: 2.45, fraMaj2024: 2.99 }),
    }, {
      id: 'rltn-ferietillaeg-betjente',
      betegnelse: 'Regions- og skolebetjente',
      serie: hoejereFerietillaeg({ fra2007: 1.6, fra2009: 2.6, fraMaj2024: 3.14 }),
    }, {
      id: 'rltn-ferietillaeg-neurofysiologi',
      betegnelse: 'Neurofysiologiassistenter',
      serie: hoejereFerietillaeg({ fra2007: 2.2, fra2009: 2.65, fraMaj2024: 3.19 }),
    }, {
      id: 'rltn-ferietillaeg-sundhed-10-aar',
      betegnelse: 'Sygeplejersker, bioanalytikere, radiografer, ergo- og fysioterapeuter m.fl. med under 10 års beskæftigelse',
      serie: SUNDHEDSPERSONALE,
    }, {
      id: 'rltn-ferietillaeg-sundhed-8-aar',
      betegnelse: 'Jordemødre, tandplejere og psykomotoriske terapeuter med under 8 års beskæftigelse',
      serie: SUNDHEDSPERSONALE,
    }, {
      id: 'rltn-ferietillaeg-sundhed-7-aar',
      betegnelse: 'Ernæringsassistenter og ernæringshjælpere med under 7 års beskæftigelse',
      serie: SUNDHEDSPERSONALE,
    }, {
      id: 'rltn-ferietillaeg-sundhed-alle',
      betegnelse: 'Laboranter, fodterapeuter, økonomaer, kliniske diætister m.fl.',
      serie: SUNDHEDSPERSONALE,
    }, {
      id: 'rltn-ferietillaeg-piccoloer',
      betegnelse: 'Piccoloer',
      serie: hoejereFerietillaeg({ fra2007: 1.5, fra2009: 2.95, fraMaj2024: 3.49 }),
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
    }, {
      id: 'rltn-yngre-laeger-forhoejelse',
      betegnelse: 'Yngre læger og lægestuderende i vikariat',
      serie: {
        trin: [
          { fraOgMed: iso('2009-01-01'), pct: 0.95, kilde: ferie2008('S. 37: 12,95 % i alt') },
          { fraOgMed: iso('2024-05-01'), pct: 1.49, kilde: aftale11043('Bilag 1, s. 29: 13,49 % i alt') },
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
  storeBededag: { loenUnderFerie: STORE_BEDEDAG, feriegodtgoerelseEfterValg: STORE_BEDEDAG },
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
