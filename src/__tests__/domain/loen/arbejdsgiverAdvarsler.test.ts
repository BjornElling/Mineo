import { resolveArbejdsgiveradvarsel, type Arbejdsgiverkontrol } from '../../../domain/loen/arbejdsgiverAdvarsler';

const PRIVAT_UDEN: Arbejdsgiverkontrol = { harOverenskomst: false, overenskomstId: undefined, arbejdsgiver: 'Privat', egneSatser: [] };
const KOMMUNE_UDEN: Arbejdsgiverkontrol = { ...PRIVAT_UDEN, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Kommune' };
const HK: Arbejdsgiverkontrol = { harOverenskomst: true, overenskomstId: 'hk-kl-administration-it', arbejdsgiver: 'Offentlig', egneSatser: [] };

const vurder = (kontrol: Arbejdsgiverkontrol) => {
  const advarsel = resolveArbejdsgiveradvarsel(kontrol);
  return advarsel && { tekst: advarsel.tekst, felter: advarsel.fund.map(({ felt }) => felt) };
};

describe('en korrekt sag har ingen advarsel', () => {
  it.each<[string, Arbejdsgiverkontrol]>([
    ['privat med overenskomst', {
      harOverenskomst: true, overenskomstId: 'industri-og-vvs-overenskomsten', arbejdsgiver: 'Privat', navnPaaArbejdssted: 'Hansen A/S',
      loenudviklingBeregningsgrundlag: 'Overenskomst', loenPaaHelligdage: 'SH-udbetaling', fuldLoenUnderFerie: 'Nej', retTilSjetteFerieuge: 'Nej',
      egneSatser: [{ ferietillaegPct: 1, pensionPct: 11, fritvalgPct: 12.5, shSoPct: 8 }],
    }],
    ['kommunal', {
      ...HK, navnPaaArbejdssted: 'Aarhus Kommune', loenudviklingBeregningsgrundlag: 'KL-lønaftaler', loenPaaHelligdage: 'Almindelig løn',
      fuldLoenUnderFerie: 'Ja', retTilSjetteFerieuge: 'Ja', egneSatser: [{ ferietillaegPct: 2.48, pensionPct: 17 }],
    }],
    ['statslig timelønnet', {
      ...KOMMUNE_UDEN, offentligtOmraade: 'Stat', ansaettelsesform: 'Timelønnet', navnPaaArbejdssted: 'Forsvaret',
      loenPaaHelligdage: 'Ingen', fuldLoenUnderFerie: 'Nej', retTilSjetteFerieuge: 'Nej', egneSatser: [{ pensionPct: 18.07 }],
    }],
    ['en overenskomst uden et svar på «Arbejdsgiver»', { ...HK, arbejdsgiver: undefined, navnPaaArbejdssted: 'Aarhus Kommune' }],
    // Almindeligt ifølge udvikleren.
    ['offentlig med privat overenskomst', {
      harOverenskomst: true, overenskomstId: 'industri-og-vvs-overenskomsten', arbejdsgiver: 'Offentlig', offentligtOmraade: 'Kommune',
      navnPaaArbejdssted: 'Aarhus Kommune', loenudviklingBeregningsgrundlag: 'Overenskomst', loenPaaHelligdage: 'SH-udbetaling',
      fuldLoenUnderFerie: 'Nej', retTilSjetteFerieuge: 'Nej', egneSatser: [{ ferietillaegPct: 1, pensionPct: 11, fritvalgPct: 12.5, shSoPct: 8 }],
    }],
    ['offentlig med statistik som lønudvikling', { ...KOMMUNE_UDEN, loenudviklingBeregningsgrundlag: 'Statistik', navnPaaArbejdssted: 'Aarhus Kommune' }],
  ])('%s', (_navn, kontrol) => {
    expect(resolveArbejdsgiveradvarsel(kontrol)).toBeUndefined();
  });

  it.each([
    ['paedagog-overenskomsten', 'Pædagogoverenskomsten, 60.01 (BUPL / KL)'],
    ['paedagogmedhjaelper-overenskomsten', 'Pædagogmedhjælper- og assistentoverenskomsten, 61.01 (FOA / KL)'],
    ['sosu-overenskomsten', 'SOSU-overenskomsten, 73.01 (FOA / KL)'],
    ['sygeplejerske-overenskomsten', 'Sygeplejerskeoverenskomsten m.fl., 70.01 (Dansk Sygeplejeråd / KL)'],
    ['akademiker-overenskomsten', 'Akademikeroverenskomsten, 31.01 (Akademikerne / KL)'],
  ])('%s passer til en kommune, men ikke til en region eller et privat firma', (overenskomstId, navn) => {
    const sag: Arbejdsgiverkontrol = { ...HK, overenskomstId, navnPaaArbejdssted: 'Aarhus Kommune' };
    expect(vurder(sag)).toBeUndefined();
    expect(vurder({ ...sag, navnPaaArbejdssted: 'Region Sjælland' })).toEqual({
      tekst: 'Overenskomsten gælder for kommuner, men navnet «Region Sjælland» tyder på en offentlig arbejdsgiver (region). Kontrollér overenskomsten.',
      felter: ['overenskomstId'],
    });
    expect(vurder({ ...sag, arbejdsgiver: undefined, navnPaaArbejdssted: 'Hansen ApS' })?.felter).toEqual(['arbejdsgiver']);
    expect(vurder({ ...sag, arbejdsgiver: 'Privat', navnPaaArbejdssted: undefined })?.tekst).toContain(`overenskomsten «${navn}» er offentlig`);
  });
});

describe('angivet som privat, men oplysningerne peger på en offentlig', () => {
  const INDLEDNING = 'Arbejdsgiveren er angivet som privat, men ';
  const SLUT = ' Kontrollér, om arbejdsgiveren er offentlig.';

  it.each<[string, Partial<Arbejdsgiverkontrol>, string, string, Partial<Arbejdsgiverkontrol>]>([
    ['lønudvikling efter KRL', { loenudviklingBeregningsgrundlag: 'KRL satstabel' }, 'loenudviklingBeregningsgrundlag',
      'lønudviklingen følger en KRL-satstabel.', { loenudviklingBeregningsgrundlag: 'Statistik' }],
    ['lønudvikling efter KL-lønaftaler', { loenudviklingBeregningsgrundlag: 'KL-lønaftaler' }, 'loenudviklingBeregningsgrundlag',
      'lønudviklingen følger KL-lønaftaler.', { loenudviklingBeregningsgrundlag: 'Manuelt angivet' }],
    ['navnet', { navnPaaArbejdssted: 'Aarhus Kommune' }, 'arbejdsgiver',
      'navnet «Aarhus Kommune» tyder på en offentlig arbejdsgiver (kommune).', { navnPaaArbejdssted: 'Aarhus Kommune ApS' }],
    ['et kommunalt ferietillæg', { egneSatser: [{ ferietillaegPct: 2.48 }] }, 'feriePct',
      'ferietillægget på 2,48 % er en kommunal sats.', { egneSatser: [{ ferietillaegPct: 2.47 }] }],
    ['et statsligt ferietillæg', { egneSatser: [{ ferietillaegPct: 2.02 }] }, 'feriePct',
      // 1,50 % har staten også haft, og regionernes specialarbejdere har haft 2 %, men satserne forekommer lige så ofte privat.
      'ferietillægget på 2,02 % er en statslig sats.', { egneSatser: [{ ferietillaegPct: 1.5 }, { ferietillaegPct: 2 }] }],
    ['ferietillægget for en enkelt faggruppe', { egneSatser: [{ ferietillaegPct: 3.39 }] }, 'feriePct',
      'ferietillægget på 3,39 % er en regional sats.', { egneSatser: [{ ferietillaegPct: 3.38 }] }],
    ['pension på et offentligt niveau', { egneSatser: [{ pensionPct: 17 }] }, 'pensionPct',
      'pensionen på 17,00 % er på et offentligt niveau.', { egneSatser: [{ pensionPct: 16.99 }] }],
  ])('%s', (_navn, patch, felt, led, naermesteRigtige) => {
    expect(vurder({ ...PRIVAT_UDEN, ...patch })).toEqual({ tekst: `${INDLEDNING}${led}${SLUT}`, felter: [felt] });
    expect(vurder({ ...PRIVAT_UDEN, ...naermesteRigtige })).toBeUndefined();
  });

  it('en offentlig overenskomst kan være rigtig for en selvejende institution, og dens satser nævnes ikke oveni', () => {
    expect(vurder({ ...HK, arbejdsgiver: 'Privat', egneSatser: [{ pensionPct: 17, ferietillaegPct: 2.48 }] })).toEqual({
      tekst: `${INDLEDNING}overenskomsten «Overenskomst for administration og IT mv., 30.11 (HK / KL)» er offentlig. `
        + 'Det kan være rigtigt, fx for en selvejende institution. Kontrollér, om arbejdsgiveren er offentlig.',
      felter: ['overenskomstId'],
    });
  });

  it('samler flere fund i én linje, men lader hver ring kun tale om sit eget felt', () => {
    const advarsel = resolveArbejdsgiveradvarsel({
      ...PRIVAT_UDEN, navnPaaArbejdssted: 'Region Sjælland', loenudviklingBeregningsgrundlag: 'KRL satstabel',
      egneSatser: [{ raekkeId: 'a', pensionPct: 18 }, { raekkeId: 'b', pensionPct: 18 }],
    });
    expect(advarsel?.tekst).toBe(`${INDLEDNING}lønudviklingen følger en KRL-satstabel, pensionen på 18,00 % er på et offentligt niveau, `
      + `og navnet «Region Sjælland» tyder på en offentlig arbejdsgiver (region).${SLUT}`);
    expect(advarsel?.fund.map(({ felt, raekkeId }) => [felt, raekkeId])).toEqual([
      ['loenudviklingBeregningsgrundlag', undefined], ['pensionPct', 'a'], ['pensionPct', 'b'], ['arbejdsgiver', undefined],
    ]);
    expect(advarsel?.fund[1]?.besked).toBe(`${INDLEDNING}pensionen på 18,00 % er på et offentligt niveau.${SLUT}`);
  });
});

describe('angivet som offentlig, men oplysningerne passer ikke', () => {
  it('et privat navn', () => {
    expect(vurder({ ...KOMMUNE_UDEN, navnPaaArbejdssted: 'Hansen ApS' })).toEqual({
      tekst: 'Arbejdsgiveren er angivet som offentlig, men navnet «Hansen ApS» tyder på en privat arbejdsgiver. '
        + 'Kontrollér, om arbejdsgiveren er privat.',
      felter: ['arbejdsgiver'],
    });
    // Uden et svar er det overenskomsten, navnet strider mod.
    expect(vurder({ ...HK, arbejdsgiver: undefined, navnPaaArbejdssted: 'Hansen ApS' })?.tekst)
      .toBe('Overenskomsten er offentlig, men navnet «Hansen ApS» tyder på en privat arbejdsgiver. Kontrollér, om arbejdsgiveren er privat.');
  });

  it('et navn fra et andet område peger på det felt, der bestemmer området', () => {
    expect(vurder({ ...KOMMUNE_UDEN, navnPaaArbejdssted: 'Region Sjælland' })).toEqual({
      tekst: '«Offentligt område» er Kommune, men navnet «Region Sjælland» tyder på en offentlig arbejdsgiver (region). Kontrollér området.',
      felter: ['offentligtOmraade'],
    });
    expect(vurder({ ...HK, navnPaaArbejdssted: 'Region Sjælland' })).toEqual({
      tekst: 'Overenskomsten gælder for kommuner, men navnet «Region Sjælland» tyder på en offentlig arbejdsgiver (region). Kontrollér overenskomsten.',
      felter: ['overenskomstId'],
    });
    // Peger navnet på flere områder, kan intet af dem siges at stride.
    expect(vurder({ ...KOMMUNE_UDEN, navnPaaArbejdssted: 'Region Sjælland og Skatteministeriet' })).toBeUndefined();
  });

  it.each<[string, Partial<Arbejdsgiverkontrol>, string, string, Partial<Arbejdsgiverkontrol>]>([
    ['SH-udbetaling', { loenPaaHelligdage: 'SH-udbetaling' }, 'loenPaaHelligdage', '«Løn på helligdage» er SH-udbetaling',
      // 3,5 % findes for enkelte offentlige medhjælpere.
      { loenPaaHelligdage: 'SH-udbetaling', egneSatser: [{ shSoPct: 3.5 }] }],
    ['ingen løn på helligdage for en månedslønnet', { loenPaaHelligdage: 'Ingen' }, 'loenPaaHelligdage',
      '«Løn på helligdage» er Ingen, selv om skadelidte er månedslønnet', { loenPaaHelligdage: 'Ingen', ansaettelsesform: 'Timelønnet' }],
    ['ingen løn under ferie for en månedslønnet', { fuldLoenUnderFerie: 'Nej' }, 'fuldLoenUnderFerie',
      '«Fuld løn under ferie» er Nej, selv om skadelidte er månedslønnet', { fuldLoenUnderFerie: 'Nej', ansaettelsesform: 'Timelønnet' }],
    ['ingen 6. ferieuge for en månedslønnet', { retTilSjetteFerieuge: 'Nej' }, 'retTilSjetteFerieuge', '«Ret til 6. ferieuge» er Nej',
      { retTilSjetteFerieuge: 'Nej', ansaettelsesform: 'Timelønnet' }],
    ['en SH/SO-sats', { egneSatser: [{ shSoPct: 8 }] }, 'shSoPct', 'SH/SO-satsen er 8,00 %', { egneSatser: [{ shSoPct: 0 }] }],
    ['fritvalg på et privat niveau', { egneSatser: [{ fritvalgPct: 7 }] }, 'fritvalgPct', 'fritvalg på 7,00 % er på et privat niveau',
      { egneSatser: [{ fritvalgPct: 6.99 }] }],
    ['kun en del af pensionen', { egneSatser: [{ pensionPct: 11 }] }, 'pensionPct', 'pensionen på 11,00 % ligner kun en del af bidraget',
      { egneSatser: [{ pensionPct: 12 }] }],
  ])('%s', (_navn, patch, felt, led, naermesteRigtige) => {
    expect(vurder({ ...KOMMUNE_UDEN, ...patch })).toEqual({
      tekst: `Lønnen beregnes efter de offentlige regler, men ${led}. Kontrollér oplysningerne.`, felter: [felt],
    });
    expect(vurder({ ...KOMMUNE_UDEN, ...naermesteRigtige })).toBeUndefined();
  });

  it.each([0, 6])('pension på %s %% er ikke et delbidrag', (pensionPct) => {
    expect(vurder({ ...KOMMUNE_UDEN, egneSatser: [{ pensionPct }] })).toBeUndefined();
  });
});
