/**
 * Fuldlønnede efter de private overenskomster for transport, lager, service og el: ingen søgnehelligdagsopsparing oven i den
 * fulde løn, men særlig opsparing, løntillæg eller fritvalg. Facit er regnet i hånden ud fra overenskomsternes satser.
 */
import { lavOffentligEo, maanedsraekke, regnOffentligEo, type Tilstand } from './helpers/offentligEoSag';

const LOEN = 35_000;
/** Ferietillæg 1 % ved delvis og feriegodtgørelse inkl. 6. ferieuge ved fuld uarbejdsdygtighed. */
const FERIE = { 'delvist-uarbejdsdygtig': 1, uarbejdsdygtig: 15 } as const;
const STORE_BEDEDAG = 0.45;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2028-06-15T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

/** Månedslønnen med tillæg og pension før skaden, som opgørelsen regner den. */
const loenpakke = (overenskomstId: string, tilstand: Tilstand): number => {
  const resultat = regnOffentligEo(lavOffentligEo({
    af: {
      harOverenskomst: true,
      overenskomstId,
      fuldLoenUnderFerie: 'Ja',
      loenPaaHelligdage: 'Almindelig løn',
      beregnStoreBededagstillaeg: true,
      feriePct: 1,
      indtaegtsoplysningerTableData: [maanedsraekke('2025-09', LOEN)],
    },
    beregningsperiode: ['2025-09', '2025-09'],
    taf: [{ fra: '2025-10-01', til: '2025-10-31', tilstand }],
  }));
  expect(resultat.fejl).toEqual([]);
  return resultat.foerLoenKr;
};

describe('fuldlønnede efter private overenskomster uden SH-opsparing', () => {
  it.each([
    // Overenskomst, fritvalg, egen opsparing til feriefridage, pension. September 2025.
    ['transportoverenskomsten-dtl', 9, 0, 11],
    ['faellesoverenskomsten-dio-ii', 9, 0, 11],
    ['transportoverenskomsten-atl', 8, 0, 11],
    ['serviceoverenskomsten-sba', 9, 0, 10.15],
    ['elektrikeroverenskomsten', 9, 2.5, 11],
  ])('%s', (id, fritvalg, feriefridage, pension) => {
    for (const tilstand of ['uarbejdsdygtig', 'delvist-uarbejdsdygtig'] as const) {
      // Er feriefridagene betalt af en særskilt opsparing, indgår 6. ferieuge ikke også i feriegodtgørelsen.
      const ferie = tilstand === 'uarbejdsdygtig' && feriefridage > 0 ? 12.5 : FERIE[tilstand];
      const facit = LOEN * (1 + (fritvalg + feriefridage + ferie + STORE_BEDEDAG) / 100) * (1 + pension / 100);
      expect(loenpakke(id, tilstand)).toBeCloseTo(facit, 2);
    }
  });
});
