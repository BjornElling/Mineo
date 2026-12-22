import {
  erFeriegodtgoerelseMedSjetteFerieuge,
  ferietillaegFraFeriegodtgoerelse,
  opdelFeriegodtgoerelse,
  resolveFerieydelse,
} from '../../../domain/loen/ferieydelse';

const uarbejdsdygtig = (sats: number, retTilSjetteFerieuge: 'Ja' | 'Nej') =>
  resolveFerieydelse({ sats, fuldLoenUnderFerie: 'Ja', retTilSjetteFerieuge, loenpakke: 'feriegodtgoerelse' });

describe('omregning fra ferietillæg til feriegodtgørelse', () => {
  // Grundsatsen indeholder allerede et ferietillæg på 1 %, så kun forhøjelsen lægges til.
  it.each([
    [0.5, 'Nej', 12],
    [1, 'Nej', 12.5],
    [3, 'Nej', 14.5],
    [1, 'Ja', 15],
    [1.95, 'Ja', 15.95],
    [2.48, 'Ja', 16.48],
    [2.95, 'Ja', 16.95],
  ] as const)('%s procent og ret til 6. ferieuge %s giver præcis %s procent og kan regnes tilbage', (ferietillaeg, ret, sats) => {
    expect(uarbejdsdygtig(ferietillaeg, ret)).toEqual({ ydelse: 'feriegodtgoerelse', sats });
    expect(ferietillaegFraFeriegodtgoerelse(sats, ret)).toBe(ferietillaeg);
  });

  it('er præcis for alle satser med to decimaler', () => {
    for (let hundrededele = 0; hundrededele <= 600; hundrededele += 1) {
      const ferietillaeg = hundrededele / 100;
      expect(uarbejdsdygtig(ferietillaeg, 'Nej').sats).toBe((hundrededele + 1150) / 100);
      expect(uarbejdsdygtig(ferietillaeg, 'Ja').sats).toBe((hundrededele + 1400) / 100);
    }
  });

  it('bevarer ferietillægget ved delvis uarbejdsdygtighed, uanset ret til 6. ferieuge', () => {
    for (const retTilSjetteFerieuge of ['Ja', 'Nej'] as const) {
      expect(resolveFerieydelse({ sats: 1.95, fuldLoenUnderFerie: 'Ja', retTilSjetteFerieuge, loenpakke: 'ferietillaeg' }))
        .toEqual({ ydelse: 'ferietillaeg', sats: 1.95 });
    }
  });

  it('omregner aldrig uden løn under ferie: satsen er feriegodtgørelsen i begge tilstande', () => {
    for (const loenpakke of ['ferietillaeg', 'feriegodtgoerelse'] as const) {
      expect(resolveFerieydelse({ sats: 12.5, fuldLoenUnderFerie: 'Nej', retTilSjetteFerieuge: 'Ja', loenpakke }))
        .toEqual({ ydelse: 'feriegodtgoerelse', sats: 12.5 });
    }
  });

  it.each([
    [1.95, 'Ja', { grundsats: 15, forhoejelse: 0.95, sats: 15.95 }],
    [1, 'Nej', { grundsats: 12.5, forhoejelse: 0, sats: 12.5 }],
    [0.4, 'Nej', { grundsats: 12.5, forhoejelse: -0.6, sats: 11.9 }],
  ] as const)('deler %s procent med ret til 6. ferieuge %s op til visning', (ferietillaeg, ret, forventet) => {
    expect(opdelFeriegodtgoerelse(ferietillaeg, ret)).toEqual(forventet);
  });

  it('kender grænsen, hvor en gemt feriegodtgørelse må indeholde 6. ferieuge', () => {
    expect([14.99, 15, 16.95].map(erFeriegodtgoerelseMedSjetteFerieuge)).toEqual([false, true, true]);
  });
});
