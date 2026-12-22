import { manglendeLoenregelsvarBesked } from '../../../domain/loen/loenregelsvar';

describe('beskeden om et manglende svar', () => {
  it.each([
    ['arbejdsgiver', undefined, 'Arbejdsgiver er ikke valgt – vælg privat eller offentlig'],
    ['arbejdsgiver', 'Netto', 'Arbejdsgiver er ikke valgt – vælg privat eller offentlig'],
    ['arbejdsgiver', 'Aarhus Kommune', 'Arbejdsgiver er ikke valgt – vælg privat eller offentlig. '
      + 'Navnet «Aarhus Kommune» tyder på en offentlig arbejdsgiver (kommune)'],
    ['arbejdsgiver', 'Hansen ApS', 'Arbejdsgiver er ikke valgt – vælg privat eller offentlig. '
      + 'Navnet «Hansen ApS» tyder på en privat arbejdsgiver'],
    ['offentligtOmraade', 'Region Sjælland', 'Offentligt område er ikke valgt – vælg kommune, region eller stat. '
      + 'Navnet «Region Sjælland» tyder på en offentlig arbejdsgiver (region)'],
    // Et privat navn hjælper ikke med at vælge område.
    ['offentligtOmraade', 'Hansen ApS', 'Offentligt område er ikke valgt – vælg kommune, region eller stat'],
  ] as const)('%s, %s', (felt, navn, besked) => {
    expect(manglendeLoenregelsvarBesked(felt, navn)).toBe(besked);
  });
});
