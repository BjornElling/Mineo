import {
  beskrivSatsmangler,
  erYdelsesskift,
  resolveOffentligeSkaeringsdatoer,
  resolveOffentligStoreBededagPct,
  resolvePensionOgFritvalg,
  offentligeSatserFraOpslag,
  resolveYdelserForSag,
  type OffentligLoenejer,
} from '../../../domain/loen/offentligeYdelserForSag';
import type { GaeldendeYdelse, Satsmangel } from '../../../domain/loen/kl/klRegelsaetOpslag';
import { toISODateString, type ISODateString } from '../../../types/branded';

const iso = toISODateString;

const LAERER: OffentligLoenejer = { harOverenskomst: true, overenskomstId: 'laerer-overenskomsten' };
const HK: OffentligLoenejer = { harOverenskomst: true, overenskomstId: 'hk-kl-administration-it' };
const KL: OffentligLoenejer = { harOverenskomst: true, overenskomstId: 'kl-overenskomst' };

/** Satserne, programmet hidtil har regnet med på overenskomsten, skrevet af her og ikke hentet i produktionsdata. */
const HIDTIDIGE: readonly (readonly [string, OffentligLoenejer, ISODateString, number, number])[] = [
  ['lærer', LAERER, iso('2012-01-01'), 17.3, 0.64],
  ['lærer', LAERER, iso('2019-03-31'), 17.3, 0.64],
  ['lærer', LAERER, iso('2019-04-01'), 17.3, 0.83],
  ['lærer', LAERER, iso('2022-04-01'), 17.3, 1.38],
  ['lærer', LAERER, iso('2025-03-31'), 17.3, 1.38],
  ['lærer', LAERER, iso('2025-04-01'), 17.3, 1.64],
  ['HK', HK, iso('2005-01-01'), 14.3, 0],
  ['HK', HK, iso('2006-04-01'), 15.1, 0],
  ['HK', HK, iso('2009-04-01'), 15.5, 0],
  ['HK', HK, iso('2016-04-01'), 15.95, 0],
  ['HK', HK, iso('2022-03-31'), 15.95, 0],
  ['HK', HK, iso('2022-04-01'), 16.68, 0],
  ['HK', HK, iso('2025-04-01'), 17, 0],
  ['HK', HK, iso('2027-04-01'), 18, 1.12],
];

describe('de offentlige satser i gemte sager', () => {
  it.each(HIDTIDIGE)('%s: beholder den sats, programmet hidtil har haft (%#)', (_navn, ejer, dato, pensionPct, fritvalgPct) => {
    expect(resolvePensionOgFritvalg(ejer, dato)).toEqual({ pensionPct, fritvalgPct });
  });

  it('gætter ikke en pension, når hverken brugeren eller overenskomsten har givet den', () => {
    expect(resolvePensionOgFritvalg(KL, iso('2024-06-01'))?.pensionPct).toBeUndefined();
    expect(resolvePensionOgFritvalg({ ...KL, pensionPct: 0 }, iso('2024-06-01'))?.pensionPct).toBe(0);
  });

  it('kender ingen offentlige regler for en privat overenskomst eller en ansættelse uden', () => {
    expect(resolvePensionOgFritvalg({ harOverenskomst: true, overenskomstId: 'bygge-anlaeg' }, iso('2024-06-01'))).toBeUndefined();
    expect(resolvePensionOgFritvalg({ harOverenskomst: false }, iso('2024-06-01'))).toBeUndefined();
  });

  it('følger områdets Store Bededagstillæg, som i kommunerne ophører, når det bliver en del af ferietillægget', () => {
    expect(['2023-12-31', '2024-01-01', '2024-04-30', '2024-05-01'].map((dato) => resolveOffentligStoreBededagPct(KL, iso(dato), 'Ja')))
      .toEqual([0, 0.45, 0.45, 0]);
  });

  it.each<[string, OffentligLoenejer, string, number, number]>([
    // 12,5 % + 6. ferieuge 2,5 % + forhøjelsen. Fritvalgstillægget er kun for månedslønnede.
    ['lærer 2023', LAERER, '2023-06-01', 15.45, 0],
    ['HK 2023', HK, '2023-06-01', 15.45, 0],
    // 6. ferieuge er afløst af det årlige bidrag på 2,35 %, og det midlertidige tillæg for timelønnede er 1,10 %.
    ['HK 2027', HK, '2027-06-01', 12.95, 3.45],
  ])('timelønnet %s: feriegodtgørelse og fritvalg', (_navn, ejer, dato, feriePct, fritvalgPct) => {
    const opslag = resolveYdelserForSag({ ...ejer, ansaettelsesform: 'Timelønnet' }, iso(dato), 'feriegodtgoerelse', 'Nej');
    if (opslag === null) throw new Error('forventede offentlige regler');
    expect(offentligeSatserFraOpslag(opslag)).toMatchObject({ feriePct, fritvalgPct });
  });

  it('beholder i staten tillægget ved siden af feriegodtgørelsen efter valg, hvor intet andet afløser det', () => {
    const stat = { harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat' } as const;
    const datoer = ['2024-03-31', '2024-04-01', '2027-12-31'].map(iso);
    expect(datoer.map((dato) => resolveOffentligStoreBededagPct(stat, dato, 'Ja'))).toEqual([0.45, 0, 0]);
    expect(datoer.map((dato) => resolveOffentligStoreBededagPct(stat, dato, 'Nej'))).toEqual([0.45, 0.45, 0.45]);
  });
});

const naesteDag = (dato: ISODateString): ISODateString => {
  const dag = new Date(`${dato}T00:00:00Z`);
  dag.setUTCDate(dag.getUTCDate() + 1);
  return iso(dag.toISOString().slice(0, 10));
};

const udenTekst = ({ betegnelse: _betegnelse, dele: _dele, ...rest }: GaeldendeYdelse) => rest;

/** Alt, der påvirker et beløb, uden de tekster, der kan skifte af sig selv. */
const beloebsgrundlag = (ejer: OffentligLoenejer, dato: ISODateString, svar: 'Ja' | 'Nej'): string => {
  const opslag = resolveYdelserForSag(ejer, dato, 'feriegodtgoerelse', svar);
  if (opslag === null) throw new Error('forventede offentlige regler');
  return JSON.stringify(opslag.status === 'ok'
    ? opslag.ydelser.map(udenTekst)
    : [opslag.mangler.map(({ felt, forklaring }) => [felt, forklaring]), opslag.kendteYdelser.map(udenTekst)]);
};

describe('skæringsdatoerne', () => {
  const ejere: readonly (readonly [string, OffentligLoenejer])[] = [
    ['lærer', LAERER],
    ['HK', HK],
    ['HK, timelønnet', { ...HK, ansaettelsesform: 'Timelønnet', feriePct: 12.95 }],
    ['KL uden forvalg', { ...KL, pensionPct: 15, feriePct: 1.5 }],
    ['region', { harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Region', pensionPct: 20.57, fritvalgPct: 2.49, feriePct: 1.5 }],
    ['staten', { harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat', pensionPct: 18.07, fritvalgPct: 2.02, feriePct: 1.5 }],
  ];

  it.each(ejere)('%s: hver dag, lønpakken ændrer sig, er en skæringsdato', (_navn, ejer) => {
    const [fra, til] = [iso('2022-01-01'), iso('2028-12-31')];
    for (const svar of ['Ja', 'Nej'] as const) {
      const skift: ISODateString[] = [];
      let forrige = beloebsgrundlag(ejer, fra, svar);
      for (let dag = naesteDag(fra); dag <= til; dag = naesteDag(dag)) {
        const aktuel = beloebsgrundlag(ejer, dag, svar);
        if (aktuel !== forrige) skift.push(dag);
        forrige = aktuel;
      }
      expect(skift.length).toBeGreaterThan(0);
      const datoer = resolveOffentligeSkaeringsdatoer(ejer, fra, til);
      expect(datoer).toEqual(expect.arrayContaining(skift));
      const opslagPaa = (dato: ISODateString) => {
        const opslag = resolveYdelserForSag(ejer, dato, 'feriegodtgoerelse', svar);
        if (opslag === null) throw new Error('forventede offentlige regler');
        return opslag;
      };
      expect(datoer.filter((dato) => erYdelsesskift(opslagPaa, dato))).toEqual(skift);
    }
  });
});

describe('beskeden om en manglende sats', () => {
  const dag = { fra: iso('2016-06-01'), til: iso('2016-06-01') } as const;
  const REGION: OffentligLoenejer = { harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Region' };
  const ukendt = (felt: Satsmangel['felt'], aarsag: Satsmangel['aarsag']) => ({ felt, aarsag, forklaring: 'Satsen kendes ikke.', ...dag });
  const VIS_ANDEN_SATS = 'Satsen kendes ikke. Vælg «Anden sats», og angiv satsen. Det gælder 01-06-2016';
  const ANDEN_FERIESATS = 'Satsen kendes ikke. Vælg en anden sats på listen, eller angiv tillæggene i beløb. Det gælder 01-06-2016';
  const UDEN_UDVEJ = 'Satsen kendes ikke. Det gælder 01-06-2016';

  it.each<[string, OffentligLoenejer, Satsmangel['felt'], Satsmangel['aarsag'], boolean, string, string]>([
    ['pension før satserne', HK, 'pension', 'foerSatserne', true, 'pensionPct', VIS_ANDEN_SATS],
    ['ophørt pensionssats', HK, 'pension', 'ophoert', true, 'pensionSatsvalg', VIS_ANDEN_SATS],
    ['uafklaret ferietillæg', HK, 'ferieydelse', 'uafklaret', true, 'ferietillaegSatsvalg', ANDEN_FERIESATS],
    ['listerne vises ikke', HK, 'pension', 'foerSatserne', false, 'pensionPct', UDEN_UDVEJ],
    // Pensionen skrives direkte i feltet, så der er ingen liste.
    ['pension uden liste', REGION, 'pension', 'foerSatserne', true, 'pensionPct', UDEN_UDVEJ],
    ['fritvalg har ikke «Anden sats»', HK, 'fritvalg', 'foerSatserne', true, 'fritvalgSatsvalg', 'Satsen kendes ikke. Vælg «Går til pension». Det gælder 01-06-2016'],
    ['reglerne har intet felt', HK, 'regler', 'uafklaret', true, 'regler', UDEN_UDVEJ],
  ])('siger, hvad brugeren selv kan gøre: %s', (_navn, ejer, felt, aarsag, harSatslister, indtastning, besked) => {
    expect(beskrivSatsmangler(ejer, [ukendt(felt, aarsag)], harSatslister)).toMatchObject([{ felt: indtastning, besked }]);
  });

  it('samler perioder, der hænger sammen, og nævner de øvrige hver for sig', () => {
    const mangel = { felt: 'pension', aarsag: 'ikkeValgt', forklaring: 'Pensionssatsen er ikke angivet.' } as const;
    expect(beskrivSatsmangler({ harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Region' }, [
      { ...mangel, fra: iso('2024-03-01'), til: iso('2024-03-31') },
      { ...mangel, fra: iso('2024-01-01'), til: iso('2024-01-31') },
      { ...mangel, fra: iso('2024-02-01'), til: iso('2024-02-10') },
      { ...mangel, fra: iso('2024-06-01'), til: iso('2024-06-01') },
    ], true)).toMatchObject([{
      felt: 'pensionPct',
      besked: 'Angiv arbejdsgivers pensionsbidrag – skriv 0 %, hvis der ikke er pension. '
        + 'Det gælder 01-01-2024 til 10-02-2024 og 01-03-2024 til 31-03-2024 og 01-06-2024',
    }]);
  });
});
