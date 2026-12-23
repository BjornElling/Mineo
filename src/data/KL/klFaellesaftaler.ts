/**
 * Kommunernes fælles aftaler (KL og Forhandlingsfællesskabet): særlig feriegodtgørelse, forhøjet feriegodtgørelse,
 * 6. ferieuge, Store Bededag og fritvalgsordningen fra 2028.
 *
 * Første dato i en serie er den tidligste dag, satsen er læst for, ikke nødvendigvis dagen, den blev indført. Før den
 * dag er satsen ukendt.
 */

import { toISODateString as iso } from '../../types/branded';
import type {
  Aftalekilde, Kilde, Ophoer, Omraaderegler, OphoerendeSatsserie, Regelsaet, Satsserie, Satstrin,
} from '../offentligeLoenregler';

const aftale0511 = (sted: string): Kilde => ({
  dokument: '05.11 Aftale om 6. ferieuge m.m., OK24',
  sted,
  link: 'https://www.kl.dk/media/djrgeyzr/ok24-0511-aftale-om-6-ferieuge-mm.pdf',
  status: 'faerdigTekst',
});
const aftale0512 = (sted: string): Kilde => ({
  dokument: '05.12 Aftale om ferie for personale ansat i kommuner, 2015',
  sted,
  link: 'https://ida.dk/media/4066/aftale-om-ferie-for-personale-ansat-i-kommuner-2015.pdf',
  status: 'faerdigTekst',
});
const aftale0512Fra2011 = (sted: string): Kilde => ({
  dokument: '05.12 Aftale om ferie for personale ansat i kommuner, 2011',
  sted,
  link: 'https://www.forhandlingsfaellesskabet.dk/media/215280/3_1_1.pdf',
  status: 'faerdigTekst',
});
/** Brevet siger, at alle satser stiger med 0,45 procentpoint, men ikke hvad den enkelte gruppe derefter får. */
const ferietillaegFra2009 = (status: 'faerdigTekst' | 'ikkeEntydigt'): Kilde => ({
  dokument: 'KTO\'s brev af 4. december 2008 om aftale om ferie for personale ansat i kommuner',
  sted: 'Afsnittet om særlig feriegodtgørelse',
  link: 'https://www.forhandlingsfaellesskabet.dk/udsendelser/2008/12-december/04-underskrevet-aftale-om-ferie-for-personale-ansat-i-kommuner/',
  status,
});
const aftaleOmFerie2005: Kilde = {
  dokument: 'Aftale om ferie for personale ansat i kommuner og amter, 2002',
  sted: '§ 9, stk. 1',
  link: 'https://www.forhandlingsfaellesskabet.dk/media/3988/2_4_0.pdf',
  status: 'faerdigTekst',
};
export const overenskomst7001 = (sted: string): Kilde => ({
  dokument: '70.01 Overenskomst for syge- og sundhedsplejersker m.fl., OK24',
  sted,
  link: 'https://www.kl.dk/media/vmndgoey/ok24-7001-overenskomst-for-syge-og-sundhedsplejersker-ernaeringsassistenter-pbere-farmakonomer-tandplejere-mfl-maskinskrevne-underskrifter.pdf',
  status: 'faerdigTekst',
});
const overenskomst7001Fra2013 = (sted: string): Kilde => ({
  dokument: '70.01 Overenskomst for syge- og sundhedsplejersker m.fl., OK13',
  sted,
  link: 'https://www.farmakonom.dk/media/iifb1e4z/overenskomsten-med-kl-for-farmakonomer-m-fl.pdf',
  status: 'faerdigTekst',
});
export const forligOk26 = (sted: string): Aftalekilde => ({
  dokument: 'Forlig mellem KL og Forhandlingsfællesskabet, OK26',
  sted,
  link: 'https://www.kl.dk/media/bidboycc/forlig-forhandlingsfaellesskabet-og-kl-ok26.pdf',
  status: 'forlig',
});
const forligOk24 = (sted: string): Kilde => ({
  dokument: 'Aftale mellem KL og Forhandlingsfællesskabet om fornyelsen pr. 1. april 2024',
  sted,
  link: 'https://www.kl.dk/media/3hfcnsvt/aftale-mellem-kl-og-forhandlingsfaellesskabet-om-overenskomst-og-aftalefornyelsen-pr-1-april-2024.pdf',
  status: 'forlig',
});
const lovforslag13 = (sted: string): Kilde => ({
  dokument: 'Lov nr. 214 af 6. marts 2023, lovforslag L 13',
  sted,
  link: 'https://www.retsinformation.dk/api/pdf/234455',
  status: 'faerdigTekst',
});

const UDGANG_2027: Ophoer = { sidsteDag: iso('2027-12-31'), kilde: forligOk26('Bilag 9') };

/**
 * Bilaget til ferieaftalen opregner de faggrupper, der har en højere sats end den almindelige. Fra 1. maj 2024 er alle satser
 * hævet med 0,53 procentpoint, som afløser Store Bededagstillægget.
 */
const ferietillaeg = (
  foer: readonly Satstrin[],
  fraMaj2024: number,
  kildeEfter: Kilde,
): OphoerendeSatsserie => {
  const sidste: Satstrin = { fraOgMed: iso('2024-05-01'), pct: fraMaj2024, kilde: kildeEfter };
  const [foerste = sidste, ...resten] = foer;
  return { trin: foer.length === 0 ? [sidste] : [foerste, ...resten, sidste], ophoer: UDGANG_2027 };
};

/** En gruppe, hvis højere sats står i alle bilag fra 2011. */
const hoejereFerietillaeg = (foerMaj2024: number, fraMaj2024: number, kildeEfter = aftale0511('Bilag 1, s. 26')): OphoerendeSatsserie =>
  ferietillaeg([
    { fraOgMed: iso('2009-01-01'), pct: foerMaj2024, kilde: ferietillaegFra2009('ikkeEntydigt') },
    { fraOgMed: iso('2011-04-01'), pct: foerMaj2024, kilde: aftale0512Fra2011('Bilag 3, s. 38-39') },
    { fraOgMed: iso('2015-04-01'), pct: foerMaj2024, kilde: aftale0512('Bilag, s. 44-46') },
  ], fraMaj2024, kildeEfter);

/**
 * Overenskomsten lægger intet til det månedlige fritvalgsbidrag. For timelønnede følger det af den fælles aftale, som nævner
 * de overenskomster, der har en højere sats. Ved feriegodtgørelse efter eget valg er supplementet ukendt.
 */
export const intetSupplement = (kilde: Kilde): NonNullable<Regelsaet['supplement']> => {
  const nul = (nulkilde: Kilde): Satsserie => ({ trin: [{ fraOgMed: iso('2028-01-01'), pct: 0, aftaltNul: true, kilde: nulkilde }] });
  return [
    { ferieformer: ['loenUnderFerie'], serie: nul(kilde) },
    { ferieformer: ['timeloennet'], serie: nul(forligOk26('Bilag 8, 05.17, protokollat 3, s. 80')) },
  ];
};

const AARLIGT_BIDRAG_MAANEDSLOENNET = {
  trin: [{ fraOgMed: iso('2027-01-01'), pct: 2.35, kilde: forligOk26('Bilag 8, 05.17 § 4, stk. 3, og bilag 9') }],
} as const;

const STORE_BEDEDAG: OphoerendeSatsserie = {
  trin: [{ fraOgMed: iso('2024-01-01'), pct: 0.45, kilde: lovforslag13('§ 3 med bemærkninger') }],
  ophoer: { sidsteDag: iso('2024-04-30'), kilde: forligOk24('Afsnittet om Store Bededag') },
};

export const KL_FAELLESAFTALER: Omraaderegler = {
  omraade: 'Kommune',
  ferieydelsesgrupper: {
    loenUnderFerie: [
      {
        id: 'ferietillaeg-standard',
        betegnelse: 'De fleste, bl.a. HK, pædagoger og SOSU-personale',
        serie: ferietillaeg([
          { fraOgMed: iso('2002-05-01'), pct: 1.5, kilde: aftaleOmFerie2005 },
          { fraOgMed: iso('2009-01-01'), pct: 1.95, kilde: ferietillaegFra2009('faerdigTekst') },
          { fraOgMed: iso('2015-04-01'), pct: 1.95, kilde: aftale0512('§ 28, s. 19') },
        ], 2.48, aftale0511('§ 32, s. 19')),
      },
      {
        id: 'ferietillaeg-70.01-kandidater',
        betegnelse: 'Kandidater i sundhedsfag',
        serie: ferietillaeg([
          { fraOgMed: iso('2015-04-01'), pct: 2.3, kilde: aftale0512('Bilag, s. 46') },
          // Satsen skifter den 1. april 2016, men bemærkningen giver 1,95 % for hele optjeningsåret 2016.
          { fraOgMed: iso('2016-01-01'), pct: 1.95, kilde: aftale0512('Bilag, s. 46, nr. 25 med bemærkning') },
        ], 2.48, aftale0511('Bilag 1, s. 26')),
      },
      {
        id: 'ferietillaeg-handicapledsagere',
        betegnelse: 'Handicapledsagere',
        serie: hoejereFerietillaeg(2.05, 2.58),
      },
      {
        id: 'ferietillaeg-beredskab',
        betegnelse: 'Beredskabs- og ambulancepersonale i København og Frederiksberg',
        serie: ferietillaeg([{ fraOgMed: iso('2015-04-01'), pct: 2.12, kilde: aftale0512('Bilag, s. 46') }], 2.65, aftale0511('Bilag 1, s. 27')),
      },
      {
        id: 'ferietillaeg-laerere',
        betegnelse: 'Lærere og ernæringsprofessionelle',
        serie: hoejereFerietillaeg(2.15, 2.68, aftale0511('Bilag 1, s. 26-27')),
      },
      {
        id: 'ferietillaeg-frederiksberg',
        betegnelse: 'Chefer, kontorpersonale, tandklinikassistenter og maskinmestre i Frederiksberg',
        serie: hoejereFerietillaeg(2.25, 2.78),
      },
      {
        id: 'ferietillaeg-70.01',
        betegnelse: 'Sygeplejersker, ergo- og fysioterapeuter, jordemødre m.fl. og deres ledere, dog ikke kandidater',
        serie: ferietillaeg([
          { fraOgMed: iso('2013-04-01'), pct: 2.3, kilde: overenskomst7001Fra2013('§ 18, s. 21') },
          { fraOgMed: iso('2015-04-01'), pct: 2.3, kilde: aftale0512('Bilag, s. 46') },
        ], 2.83, overenskomst7001('§ 20, s. 27')),
      },
      {
        id: 'ferietillaeg-rengoering',
        betegnelse: 'Rengørings-, hus- og serviceassistenter, ikke-faglærte og tandlæger',
        serie: hoejereFerietillaeg(2.35, 2.88),
      },
      {
        id: 'ferietillaeg-specialarbejdere',
        betegnelse: 'Specialarbejdere, gartnere, murere, kantine- og rengøringsledere og landmålingsteknikere',
        serie: hoejereFerietillaeg(2.45, 2.98),
      },
      {
        id: 'ferietillaeg-koebenhavn',
        betegnelse: 'Teknisk service, p-vagter, formænd, driftsassistenter m.fl. i København og Frederiksberg',
        serie: hoejereFerietillaeg(2.45, 2.98),
      },
    ],
    feriegodtgoerelseEfterValg: [
      {
        id: 'faelles-paragraf-24-forhoejelse',
        betegnelse: 'De fleste månedslønnede',
        serie: {
          trin: [
            { fraOgMed: iso('2015-04-01'), pct: 0.45, kilde: aftale0512('§ 26a, s. 19: 12,45 % i alt') },
            { fraOgMed: iso('2024-04-01'), pct: 0.45, kilde: aftale0511('§ 33, s. 20') },
            { fraOgMed: iso('2024-05-01'), pct: 0.98, kilde: aftale0511('§ 33, s. 20') },
          ],
          ophoer: UDGANG_2027,
        },
      },
      {
        id: '70.01-paragraf-24-forhoejelse',
        betegnelse: 'Sygeplejersker, ergo- og fysioterapeuter, jordemødre m.fl. og deres ledere',
        serie: {
          trin: [
            { fraOgMed: iso('2015-04-01'), pct: 0.8, kilde: aftale0512('Bilag, s. 45: 12,8 % i alt') },
            { fraOgMed: iso('2024-04-01'), pct: 0.8, kilde: aftale0511('Bilag 1, s. 25') },
            { fraOgMed: iso('2024-05-01'), pct: 1.33, kilde: aftale0511('Bilag 1, s. 25') },
          ],
          ophoer: UDGANG_2027,
        },
      },
    ],
    timeloennet: [
      {
        id: 'faelles-timeloen-forhoejelse',
        betegnelse: 'De fleste timelønnede',
        serie: {
          trin: [
            { fraOgMed: iso('2015-04-01'), pct: 0.45, kilde: aftale0512('§ 45, stk. 2: 12,95 % i alt') },
            { fraOgMed: iso('2024-04-01'), pct: 0.45, kilde: aftale0511('§ 35, s. 21') },
          ],
          ophoer: UDGANG_2027,
        },
      },
      {
        id: '70.01-timeloen-forhoejelse',
        betegnelse: 'Timelønnede sygeplejersker, ergo- og fysioterapeuter, jordemødre m.fl.',
        serie: {
          trin: [
            { fraOgMed: iso('2015-04-01'), pct: 0.8, kilde: aftale0512('Bilag, s. 45: 13,3 % i alt') },
            { fraOgMed: iso('2024-04-01'), pct: 0.8, kilde: aftale0511('Bilag 1, s. 25') },
          ],
          ophoer: UDGANG_2027,
        },
      },
    ],
  },
  sjetteFerieuge: {
    trin: [
      { fraOgMed: iso('2015-04-01'), pct: 2.5, kilde: aftale0512('§ 45, stk. 2') },
      { fraOgMed: iso('2024-04-01'), pct: 2.5, kilde: aftale0511('§ 16, s. 11, og § 30, s. 18') },
    ],
    ophoer: { sidsteDag: iso('2026-12-31'), kilde: forligOk26('Bilag 9') },
  },
  sjetteFerieugeForTimeloennede: 'alle',
  storeBededag: { loenUnderFerie: STORE_BEDEDAG, feriegodtgoerelseEfterValg: STORE_BEDEDAG },
  fritvalgsordning: {
    fraOgMed: iso('2028-01-01'),
    maanedligt: {
      loenUnderFerie: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 2.42, kilde: forligOk26('Bilag 8, 05.17 § 4, stk. 1, s. 64') }] },
      feriegodtgoerelseEfterValg: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 0.92, kilde: forligOk26('Bilag 8, 05.17 § 4, stk. 2, s. 64') }] },
      timeloennet: { trin: [{ fraOgMed: iso('2028-01-01'), pct: 0.45, kilde: forligOk26('Bilag 8, 05.17, protokollat 3, s. 80') }] },
    },
    aarligt: {
      loenUnderFerie: AARLIGT_BIDRAG_MAANEDSLOENNET,
      feriegodtgoerelseEfterValg: AARLIGT_BIDRAG_MAANEDSLOENNET,
      timeloennet: {
        // Aftalerne siger ikke udtrykkeligt, at bidraget også afløser timelønnedes 6. ferieuge.
        trin: [{ fraOgMed: iso('2027-01-01'), pct: 2.35, kilde: { ...forligOk26('Bilag 8, 05.17, protokollat 3'), status: 'ikkeEntydigt' } }],
      },
    },
    udenLoenUnderFerie: false,
  },
};
