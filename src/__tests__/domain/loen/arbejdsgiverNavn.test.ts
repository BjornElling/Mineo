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
    ['Københavns Kommune, Socialforvaltningen', ['Kommune']],
    ['Region Østdanmark', ['Region']],
    ['Politiet', ['Stat']],
    ['Politiets Efterretningstjeneste', ['Stat']],
    ['Syd- og Sønderjyllands Politi', ['Stat']],
    ['Rigspolitiet', ['Stat']],
    ['Kriminalforsorgen', ['Stat']],
    ['Universitetet i Aarhus', ['Stat']],
    ['Aarhus Universitetshospital', ['Region']],
    ['Universitetshospitalet i Køge', ['Region']],
    // Et delt ord er stadig et hospital og ikke et universitet.
    ['Aarhus Universitets Hospital', ['Region']],
    ['Aarhus Universitet Hospital', ['Region']],
    // Forholdsordet hører til afdelingen og ikke til arbejdsgiveren.
    ['Ministeriet for Børn og Undervisning', ['Stat']],
    ['Institut for Matematik, Aarhus Universitet', ['Stat']],
    ['Center for Voksne og Handicap, Randers Kommune', ['Kommune']],
  ])('%s er offentlig: %j', (navn, omraader) => {
    expect(tolkArbejdsstedsnavn(navn)).toEqual({ arbejdsgiver: 'Offentlig', omraader });
  });

  it('nævner flere områder, når navnet peger på flere', () => {
    expect(tolkArbejdsstedsnavn('Aarhus Kommune og Region Midtjylland'))
      .toEqual({ arbejdsgiver: 'Offentlig', omraader: ['Kommune', 'Region'] });
  });

  it.each(['Jensen & Co. A/S', 'Tømrer Hansen ApS', 'Kommunekontoret ApS', 'Region Sjælland Taxa ApS'])(
    '%s er privat, for selskabsformen går forud', (navn) => {
      expect(tolkArbejdsstedsnavn(navn)).toEqual({ arbejdsgiver: 'Privat' });
    },
  );

  // Navnene ligner de offentlige, men er ikke de samme ord.
  it.each([
    undefined, '', 'Netto', 'Kommunekemi', 'Region Taxa', 'Regionaltog', 'Bestyrelsen for Ejerforeningen', 'Ministerens Gaard', 'Universitetsboghandlen',
    'Politiken', 'Apsen', 'Forsvarsadvokaterne', 'Privathospitalet', 'HK Kommunal', 'Folkeuniversitetet i Aarhus',
  ])('%s siger intet', (navn) => {
    expect(tolkArbejdsstedsnavn(navn)).toBeUndefined();
  });

  // Et interessentskab kan være privat eller et kommunalt fællesskab.
  it.each(['Vognmand Olsen I/S', 'Hovedstadens Beredskab I/S', 'Affaldsselskabet I/S'])('%s siger intet', (navn) => {
    expect(tolkArbejdsstedsnavn(navn)).toBeUndefined();
  });

  // Navnene indeholder et offentligt navn, men arbejdsgiveren er en anden.
  it.each([
    'Forsvaret for Naturen', 'Foreningen Venner af Region Midtjylland', 'Venner af Rigshospitalet', 'Studenterhuset ved Aarhus Universitet',
    'Fonden Aarhus Universitet', 'Politiets Idrætsforening', 'Støtteforeningen Region Sjælland', 'Tolkeservice for Region Sjælland',
    'Kantinen ved Politiet',
  ])('%s siger intet', (navn) => {
    expect(tolkArbejdsstedsnavn(navn)).toBeUndefined();
  });

  it('beskriver tolkningen med navnet uden mellemrum om', () => {
    expect(beskrivNavnetolkning(' Aarhus Kommune ', { arbejdsgiver: 'Offentlig', omraader: ['Kommune'] }))
      .toBe('navnet «Aarhus Kommune» tyder på en offentlig arbejdsgiver (kommune)');
    expect(beskrivNavnetolkning('X ApS', { arbejdsgiver: 'Privat' })).toBe('navnet «X ApS» tyder på en privat arbejdsgiver');
  });
});
