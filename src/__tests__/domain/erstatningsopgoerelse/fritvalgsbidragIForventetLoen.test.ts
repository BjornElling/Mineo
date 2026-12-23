/** Det årlige fritvalgsbidrag fra 1. januar 2027 indgår i både den forventede og den faktiske løn, uanset lønudvikling. */
import { buildReguleringIndexRows } from '../../../domain/erstatningsopgoerelse/engines/reguleringsPresentation';
import type { LoenudviklingBeregningsgrundlag } from '../../../schemas/formSchemas';
import { toISODateString } from '../../../types/branded';
import { lavOffentligEo, maanedsraekke, regnOffentligEo, type OffentligSag, type Tilstand } from './helpers/offentligEoSag';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2028-06-15T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const LAERER: OffentligSag['af'] = { overenskomstId: 'laerer-overenskomsten' };
const FORMER: Readonly<Partial<Record<LoenudviklingBeregningsgrundlag, OffentligSag['af']>>> = {
  Ingen: { loenudviklingBeregningsgrundlag: 'Ingen' },
  'Manuel procentsats': {
    loenudviklingBeregningsgrundlag: 'Manuel procentsats',
    loenudviklingManuelProcentsatsTableData: [
      { id: 'p0', dato: undefined, procent: undefined },
      { id: 'p1', dato: toISODateString('2026-10-01'), procent: 1.5 },
    ],
  },
  'KRL satstabel': { loenudviklingBeregningsgrundlag: 'KRL satstabel', loenudviklingKRLSatstabel: 'KTO (kommuner)' },
  'KL-lønaftaler': { loenudviklingBeregningsgrundlag: 'KL-lønaftaler' },
  Statistik: { loenudviklingBeregningsgrundlag: 'Statistik', loenudviklingStatistikModel: 'ASL-årslønsmaksimum' },
};

/** 40.000 kr. før skaden den 1. september 2026 og `loen` til og med januar 2027. */
const regn = (af: OffentligSag['af'], tilstand: Tilstand, loen = 40_000) => regnOffentligEo(lavOffentligEo({
  af: {
    ...LAERER, ...af,
    indtaegtsoplysningerTableData: ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01'].map((maaned, index) => maanedsraekke(maaned, index === 0 ? 40_000 : loen)),
  },
  beregningsperiode: ['2026-08', '2026-08'],
  taf: [{ fra: '2026-09-01', til: '2027-01-31', tilstand }],
}));
const krav = (resultat: ReturnType<typeof regn>): number => (resultat.netto?.tabtArbejdsfortjenesteOre ?? Number.NaN) / 100;

describe('uændret løn efter skaden', () => {
  it.each<[string, OffentligSag['af'], Tilstand]>([
    ['delvist uarbejdsdygtig', {}, 'delvist-uarbejdsdygtig'],
    ['fuldt uarbejdsdygtig', {}, 'uarbejdsdygtig'],
    ['statsansat', { harOverenskomst: false, arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat', retTilSjetteFerieuge: 'Ja', pensionPct: 18, feriePct: 1.5 }, 'delvist-uarbejdsdygtig'],
    ['uden 6. ferieuge', { retTilSjetteFerieuge: 'Nej' }, 'delvist-uarbejdsdygtig'],
  ])('giver intet krav ved «Ingen»: %s', (_navn, af, tilstand) => {
    const resultat = regn(af, tilstand);
    expect(resultat.fejl).toEqual([]);
    // Procenten har to decimaler, som den vises, så forskellen er højst 0,005 % af en månedsløn.
    expect(Math.abs(krav(resultat))).toBeLessThanOrEqual(3);
  });
});

describe('bidragets virkning', () => {
  it.each(Object.entries(FORMER))('lægges til fra den 1. januar 2027 ved «%s»', (_form, af) => {
    const med = regn(af, 'delvist-uarbejdsdygtig', 24_000);
    const uden = regn({ ...af, retTilSjetteFerieuge: 'Nej' }, 'delvist-uarbejdsdygtig', 24_000);
    expect(med.fejl).toEqual([]);
    const segmenter = (resultat: typeof med) => resultat.netto?.loenudvikling?.beregnedeSegmenter ?? [];
    const prMaaned = (resultat: typeof med, dag: string): number => {
      const segment = segmenter(resultat).find(({ fra, til }) => fra <= dag && til >= dag);
      return segment?.kind === 'maaneder' ? segment.amountOre / segment.maaneder / 100 : Number.NaN;
    };
    // Pakken er 48.648,00 kr., og bidraget 2,35 % af 42.962,67 kr. er 1.009,62 kr. eller 2,08 %.
    expect(prMaaned(med, '2027-01-31') / prMaaned(uden, '2027-01-31')).toBeCloseTo(1.0208, 3);
    expect(prMaaned(med, '2026-12-31')).toBeCloseTo(prMaaned(uden, '2026-12-31'), 1);
    expect(segmenter(med).map(({ fra, regulering }) => [fra >= '2027-01-01', regulering?.fritvalgsbidragPct]))
      .toEqual(segmenter(med).map(({ fra }) => (fra >= '2027-01-01' ? [true, 2.08] : [false, undefined])));
  });

  it('regnes ikke med to gange, når reguleringen selv følger lønpakken', () => {
    const resultat = regn({
      loenudviklingBeregningsgrundlag: 'Overenskomst', offentligLoenType: 'Månedsløn', offentligLoenTrin: 40, offentligLoenGruppe: 1,
    }, 'delvist-uarbejdsdygtig');
    expect(resultat.netto?.loenudvikling?.beregnedeSegmenter.map(({ deltaPct, regulering }) => [deltaPct, regulering?.fritvalgsbidragPct]))
      // Løntrinnet stiger 0,52 % den 1. oktober 2026: 1,0052 × 1,0208 = 1,0261.
      .toEqual([[0, undefined], [0.52, undefined], [2.61, undefined]]);
  });

  it('trækker 6. ferieuge fra for en timelønnet, der har fået ugen udbetalt', () => {
    const resultat = regn({ ansaettelsesform: 'Timelønnet' }, 'uarbejdsdygtig');
    // Bidraget på 2,35 % afløser 2,5 procentpoint af feriegodtgørelsen.
    expect(resultat.netto?.loenudvikling?.beregnedeSegmenter.map(({ deltaPct }) => deltaPct)).toEqual([0, -0.12]);
  });

  it('ændrer intet, når tillæggene er skrevet i beløb', () => {
    const resultat = regn({ tillaegAngivesSom: 'beloeb' }, 'delvist-uarbejdsdygtig');
    expect(resultat.netto?.loenudvikling?.beregnedeSegmenter.map(({ deltaPct }) => deltaPct)).toEqual([0]);
  });

  it('forklares i opgørelsen og kan efterregnes i bilaget', () => {
    const resultat = regn(FORMER.Statistik ?? {}, 'delvist-uarbejdsdygtig');
    expect(resultat.snapshot.data?.pdfModel?.tabtArbejdsfortjeneste.fritvalgsbidragslinje)
      .toBe('Lønnen er fra den 1. januar 2027 reguleret med + 2,08 % for det årlige fritvalgsbidrag, som afløser 6. ferieuge.');
    const [af] = resultat.projektion.eoValues.loenindkomstAnsaettelsesforhold;
    if (af === undefined) throw new Error('Sagen har intet ansættelsesforhold');
    const raekker = buildReguleringIndexRows({
      segments: resultat.netto?.loenudvikling?.beregnedeSegmenter ?? [], ansaettelsesforhold: af, anvendtReguleringsdato: undefined, tafBeregningsenhed: 'Måneder',
    });
    expect(raekker.at(-1)?.indeksberegning).toMatch(/ x 102,08 %$/);
  });
});
