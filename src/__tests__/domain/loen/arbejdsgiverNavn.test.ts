import { beskrivNavnetolkning, tolkArbejdsstedsnavn } from '../../../domain/loen/arbejdsgiverNavn';

describe('hvad arbejdsstedets navn siger om arbejdsgiveren', () => {
  it.each([
    ['Aarhus Kommune', ['Kommune']],
    ['AARHUS KOMMUNE', ['Kommune']],
    ['Aarhus Kommunes Hjemmepleje', ['Kommune']],
    ['Region Midtjylland', ['Region']],
    ['Regionshospitalet Gødstrup', ['Region']],
    ['Rigshospitalet', ['Region']],
    ['Skatteministeriet', ['Stat']],
    ['Styrelsen for Patientsikkerhed', ['Stat']],
    ['Arbejdsmarkedsstyrelsen', ['Stat']],
    ['Forsvaret', ['Stat']],
    ['Københavns Universitet', ['Stat']],
  ])('%s er offentlig: %j', (navn, omraader) => {
    expect(tolkArbejdsstedsnavn(navn)).toEqual({ arbejdsgiver: 'Offentlig', omraader });
  });

  it('nævner flere områder, når navnet peger på flere', () => {
    expect(tolkArbejdsstedsnavn('Aarhus Kommune og Region Midtjylland'))
      .toEqual({ arbejdsgiver: 'Offentlig', omraader: ['Kommune', 'Region'] });
  });

  it.each(['Jensen & Co. A/S', 'Tømrer Hansen ApS', 'Vognmand Olsen I/S', 'Kommunekontoret ApS', 'Region Sjælland Taxa ApS'])(
    '%s er privat, for selskabsformen går forud', (navn) => {
      expect(tolkArbejdsstedsnavn(navn)).toEqual({ arbejdsgiver: 'Privat' });
    },
  );

  // Navnene ligner de offentlige, men er ikke de samme ord.
  it.each([
    undefined, '', 'Netto', 'Kommunekemi', 'Region Taxa', 'Regionaltog', 'Bestyrelsen for Ejerforeningen', 'Ministerens Gaard', 'Universitetsboghandlen',
    'Politiken', 'Apsen', 'Forsvarsadvokaterne',
  ])('%s siger intet', (navn) => {
    expect(tolkArbejdsstedsnavn(navn)).toBeUndefined();
  });

  it('beskriver tolkningen med navnet uden mellemrum om', () => {
    expect(beskrivNavnetolkning(' Aarhus Kommune ', { arbejdsgiver: 'Offentlig', omraader: ['Kommune'] }))
      .toBe('navnet «Aarhus Kommune» tyder på en offentlig arbejdsgiver (kommune)');
    expect(beskrivNavnetolkning('X ApS', { arbejdsgiver: 'Privat' })).toBe('navnet «X ApS» tyder på en privat arbejdsgiver');
  });
});
