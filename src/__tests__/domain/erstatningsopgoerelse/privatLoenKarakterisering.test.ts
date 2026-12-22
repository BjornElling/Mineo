/**
 * Beløb for privat ansatte, låst på øren. De er regnet, før de offentlige lønregler blev tilsluttet, og må ikke flytte sig,
 * fordi reglerne for kommuner, regioner og staten ændres.
 */
import { toISODateString } from '../../../types/branded';
import { lavOffentligEo, maanedsraekke, naesteMaaned, regnOffentligEo, type OffentligSag, type Tilstand } from './helpers/offentligEoSag';

type Sag = Readonly<{
  navn: string;
  af: OffentligSag['af'];
  eo?: OffentligSag['eo'];
  tilstande: readonly [Tilstand, Tilstand];
  /** Forventet løn og tabt arbejdsfortjeneste i øre. */
  oere: readonly number[];
}>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const DELVIST: Tilstand = 'delvist-uarbejdsdygtig';
const SYG: Tilstand = 'uarbejdsdygtig';
const maaneder = (fra: string, antal: number): string[] => {
  const ud = [fra];
  while (ud.length < antal) ud.push(naesteMaaned(ud.at(-1) as string));
  return ud;
};
const PROCENTSATS = [
  { id: 'p0', dato: undefined, procent: undefined },
  { id: 'p1', dato: toISODateString('2025-03-01'), procent: 3.5 },
];

const SAGER: readonly Sag[] = [
  {
    navn: 'industriens overenskomst med overenskomstens lønudvikling',
    af: { overenskomstId: 'industriens-overenskomst', feriePct: 1, beregnStoreBededagstillaeg: true, loenudviklingBeregningsgrundlag: 'Overenskomst' },
    tilstande: [SYG, DELVIST], oere: [105_491_829, 74_388_896],
  },
  {
    navn: 'bygge og anlæg med feriegodtgørelse og SH-udbetaling',
    af: { overenskomstId: 'bygge-anlaeg', fuldLoenUnderFerie: 'Nej', loenPaaHelligdage: 'SH-udbetaling', feriePct: 12.5, loenudviklingBeregningsgrundlag: 'Overenskomst' },
    tilstande: [SYG, SYG], oere: [116_734_630, 82_713_015],
  },
  {
    navn: 'uden overenskomst med procentsats',
    af: { harOverenskomst: false, arbejdsgiver: 'Privat', feriePct: 1, fritvalgPct: 4, pensionPct: 12, retTilSjetteFerieuge: 'Ja', beregnStoreBededagstillaeg: true, loenudviklingBeregningsgrundlag: 'Manuel procentsats', loenudviklingManuelProcentsatsTableData: PROCENTSATS },
    tilstande: [DELVIST, SYG], oere: [102_867_576, 72_156_273],
  },
  {
    navn: 'tillæg i beløb',
    af: { harOverenskomst: false, arbejdsgiver: 'Privat', tillaegAngivesSom: 'beloeb', loenudviklingBeregningsgrundlag: 'Manuel procentsats', loenudviklingManuelProcentsatsTableData: PROCENTSATS },
    tilstande: [SYG, DELVIST], oere: [80_902_875, 56_636_675],
  },
  {
    navn: 'angivet månedsløn med industriens overenskomst',
    af: {
      overenskomstId: 'industriens-overenskomst', feriePct: 1,
      loenindkomstSatsTableData: [{ id: 's1', dato: toISODateString('2023-01-01'), feriePct: 12.5, fritvalgPct: 7, shSoPct: 0, pensionPct: 10 }],
    },
    eo: (() => {
      const { eoAngivetLoenLoenudvikling } = lavOffentligEo({ af: {}, beregningsperiode: ['2023-01', '2023-01'], taf: [] });
      return {
        beregnesUdFra: 'Angivet månedsløn', maanedsloenenUdgoer: { kind: 'number', value: 41_250 }, angivetMaanedsloenBaseretPaa: 'lønsedler',
        maanedsloenenVedDelvisUarbejdsdygtighedUdgoer: { kind: 'number', value: 38_000 },
        angivetMaanedsloenOpreguleresFraDato: toISODateString('2023-12-31'),
        eoAngivetLoenLoenudvikling: { ...eoAngivetLoenLoenudvikling, loenudviklingBeregningsgrundlag: 'Overenskomst', arbejdsgiver: 'Privat', overenskomstId: 'industriens-overenskomst' },
      };
    })(),
    tilstande: [SYG, DELVIST], oere: [105_576_075, 73_003_043],
  },
];

describe('privat ansattes beløb', () => {
  it.each(SAGER)('$navn', ({ af, eo, tilstande, oere }) => {
    const resultat = regnOffentligEo(lavOffentligEo({
      af: {
        ...af,
        indtaegtsoplysningerTableData: [
          ...maaneder('2023-01', 12).map((maaned) => maanedsraekke(maaned, 32_410, 815)),
          ...maaneder('2024-04', 14).map((maaned) => maanedsraekke(maaned, 17_333)),
        ],
      },
      beregningsperiode: ['2023-01', '2023-12'],
      taf: [
        { fra: '2024-01-01', til: '2024-09-30', tilstand: tilstande[0] },
        { fra: '2024-10-01', til: '2025-12-31', tilstand: tilstande[1] },
      ],
      eo: { opgørelseLavetDen: toISODateString('2026-06-01'), ...eo },
    }));
    expect(resultat.fejl).toEqual([]);
    const { loenudvikling, tabtArbejdsfortjenesteOre } = resultat.netto ?? {};
    expect([
      loenudvikling?.loenudviklingTotal.status === 'ok' ? loenudvikling.loenudviklingTotal.value : undefined,
      tabtArbejdsfortjenesteOre,
    ]).toEqual(oere);
  });
});
