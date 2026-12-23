import {
  assertSjetteFerieugeFindesISatserne,
  overenskomster,
  type Overenskomst,
} from '../../../data/overenskomstRates';
import { formatSjetteFerieugeIndeholdt, resolveSatsMedSjetteFerieuge } from '../../../domain/loen/sjetteFerieuge';

/** Aflæst i overenskomsterne: satsen med 6. ferieuge ved SH-udbetaling og ved almindelig løn på helligdage. */
const FACIT: Readonly<Record<string, readonly [string | undefined, string | undefined]>> = {
  'bygge-anlaeg': ['shSo', undefined],
  'bygningsoverenskomsten': ['shSo', undefined],
  'el-overenskomsten': ['shSo', 'shSo'],
  'elektrikeroverenskomsten': ['shSo', 'shSo'],
  'emballageoverenskomsten': [undefined, undefined],
  'faglaerte-overenskomsten': [undefined, undefined],
  'faellesoverenskomsten-dio-ii': ['shSo', undefined],
  'glasoverenskomsten': ['shSo', 'shSo'],
  'hoteloverenskomsten': [undefined, undefined],
  'industri-og-vvs-overenskomsten': ['fritvalg', 'fritvalg'],
  'industri-trae-og-moebeloverenskomsten': ['shSo', undefined],
  'industriens-overenskomst': [undefined, undefined],
  'landsoverenskomsten-akt': [undefined, undefined],
  'laasesmedeoverenskomsten': ['fritvalg', 'fritvalg'],
  'maskinhandler-overenskomsten': ['fritvalgEllerShSo', 'fritvalgEllerShSo'],
  'mejeribranchens-faellesoverenskomst': [undefined, undefined],
  'mejeribranchens-overenskomst': [undefined, undefined],
  'metal-blik-og-roer-overenskomsten': ['shSo', undefined],
  'metal-transport-overenskomsten': [undefined, undefined],
  'mureroverenskomsten': ['shSo', undefined],
  'postoverenskomsten': [undefined, undefined],
  'serviceoverenskomsten-sba': ['shSo', undefined],
  'transportoverenskomsten-atl': ['shSo', undefined],
  'transportoverenskomsten-dtl': ['shSo', undefined],
  'vvs-overenskomsten': ['shSo', 'shSo'],
};

const sats = (overenskomstId: string, loenPaaHelligdage: string, harOverenskomst = true) =>
  resolveSatsMedSjetteFerieuge({ harOverenskomst, overenskomstId, loenPaaHelligdage });

describe('6. ferieuge i overenskomstens satser', () => {
  it('facit dækker netop de private overenskomster', () => {
    expect(overenskomster.map(({ meta }) => String(meta.id)).sort()).toEqual(Object.keys(FACIT).sort());
  });

  it.each(Object.entries(FACIT))('%s', (id, [shUdbetaling, almindeligLoen]) => {
    expect(sats(id, 'SH-udbetaling')).toBe(shUdbetaling);
    expect(sats(id, 'Ingen')).toBe(shUdbetaling);
    expect(sats(id, 'Almindelig løn')).toBe(almindeligLoen);
  });

  it('gælder kun en aktiv, privat overenskomst, programmet kender', () => {
    expect(sats('vvs-overenskomsten', 'SH-udbetaling', false)).toBeUndefined();
    expect(sats('kl-overenskomst', 'SH-udbetaling')).toBeUndefined();
    expect(sats('ukendt', 'SH-udbetaling')).toBeUndefined();
    expect(sats('', 'SH-udbetaling')).toBeUndefined();
  });

  it('nævner den sats, ugen ligger i', () => {
    expect(formatSjetteFerieugeIndeholdt('fritvalg')).toBe('6. ferieuge er indeholdt i overenskomstens fritvalgssats');
    expect(formatSjetteFerieugeIndeholdt('shSo')).toBe('6. ferieuge er indeholdt i overenskomstens SH/SO-sats');
    expect(formatSjetteFerieugeIndeholdt('fritvalgEllerShSo'))
      .toBe('6. ferieuge er indeholdt i overenskomstens fritvalgs- eller SH/SO-sats');
  });
});

describe('assertSjetteFerieugeFindesISatserne', () => {
  const find = (id: string): Overenskomst => {
    const fundet = overenskomster.find(({ meta }) => meta.id === id);
    if (!fundet) throw new Error(id);
    return fundet;
  };

  it('afviser en uge i en sats, overenskomsten ikke har', () => {
    // VVS-overenskomsten har én samlet SH/SO-sats og intet fritvalg.
    expect(() => assertSjetteFerieugeFindesISatserne({
      ...find('vvs-overenskomsten'), sjetteFerieuge: { indeholdtI: 'fritvalg', ogsaaVedAlmindeligLoenPaaShDage: true },
    })).toThrow(/sats på 0 %/);
  });

  it('afviser en uge, der siges at blive i satsen, når SH-dage-reglen fjerner hele satsen', () => {
    expect(() => assertSjetteFerieugeFindesISatserne({
      ...find('vvs-overenskomsten'), shDageAlmindeligLoenRegel: { shSoOverride: 0 },
    })).toThrow(/sats på 0 %/);
  });

  it('afviser en uge, der udgår med SH-betalingen, når satsen ikke nedsættes', () => {
    expect(() => assertSjetteFerieugeFindesISatserne({
      ...find('vvs-overenskomsten'), sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: false },
    })).toThrow(/kun udgå/);
  });
});
