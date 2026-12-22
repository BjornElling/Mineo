import type { TafRangeMedTilstand } from '../../../domain/erstatningsopgoerelse/engines/tafRanges';
import { konstantLoenpakke } from '../../../domain/erstatningsopgoerelse/helpers/loenpakke';
import {
  buildFeriesatsPerioder,
  buildTilstandLinjer,
  formatTilstandSuffiks,
} from '../../../domain/erstatningsopgoerelse/helpers/tafTilstandTekst';
import { toISODateString } from '../../../types/branded';

const periode = (fra: string, til: string, tilstand: TafRangeMedTilstand['tilstand']): TafRangeMedTilstand =>
  ({ fra: toISODateString(fra), til: toISODateString(til), tilstand });
const fuld = (fra: string, til: string) => periode(fra, til, 'uarbejdsdygtig');
const delvis = (fra: string, til: string) => periode(fra, til, 'delvist-uarbejdsdygtig');

const SKIFT = [fuld('2025-03-01', '2025-08-31'), delvis('2025-09-01', '2025-12-31')];
const TILBAGEFALD = [
  fuld('2025-03-01', '2025-05-31'), delvis('2025-06-01', '2025-08-31'), fuld('2025-09-01', '2025-12-31'),
];

describe('forklaringen af tilstanden', () => {
  it('siger intet, når hele opgørelsen er «Uarbejdsdygtig», heller ikke med flere perioder', () => {
    for (const virkning of ['ferietillaeg', 'ferie', 'ingen'] as const) {
      expect(buildTilstandLinjer([], virkning)).toEqual([]);
      expect(buildTilstandLinjer([fuld('2025-03-01', '2025-03-31'), fuld('2025-05-01', '2025-05-31')], virkning)).toEqual([]);
    }
  });

  it.each([
    ['ferietillaeg', 'Fra den 1. september 2025 beregnes indkomsten derfor med ferietillæg i stedet for feriegodtgørelse.'],
    ['ferie', 'Fra den 1. september 2025 indgår ferie ikke i den tabte arbejdsfortjeneste.'],
    ['ingen', null],
  ] as const)('skift til delvist (%s)', (virkning, foelge) => {
    const skift = 'Skadelidte var uarbejdsdygtig til og med den 31. august 2025 og herefter delvist uarbejdsdygtig.';
    expect(buildTilstandLinjer(SKIFT, virkning)).toEqual([foelge === null ? skift : `${skift} ${foelge}`]);
  });

  it.each([
    ['ferietillaeg', ' Indkomsten er derfor beregnet med ferietillæg.'],
    ['ferie', ' Ferie indgår derfor ikke i den tabte arbejdsfortjeneste.'],
    ['ingen', ''],
  ] as const)('delvist hele perioden (%s)', (virkning, foelge) => {
    expect(buildTilstandLinjer([delvis('2025-03-01', '2025-12-31')], virkning))
      .toEqual([`Skadelidte var delvist uarbejdsdygtig i hele perioden.${foelge}`]);
    // Med et ophold er der ikke én «hele perioden».
    expect(buildTilstandLinjer([delvis('2025-03-01', '2025-04-30'), delvis('2025-06-01', '2025-12-31')], virkning))
      .toEqual([`Skadelidte var delvist uarbejdsdygtig i alle perioderne.${foelge}`]);
  });

  it('har ét afsnit pr. skift ved tilbagefald', () => {
    expect(buildTilstandLinjer(TILBAGEFALD, 'ferietillaeg')).toEqual([
      'Skadelidte var uarbejdsdygtig til og med den 31. maj 2025 og herefter delvist uarbejdsdygtig. '
        + 'Fra den 1. juni 2025 beregnes indkomsten derfor med ferietillæg i stedet for feriegodtgørelse.',
      'Fra den 1. september 2025 var skadelidte igen uarbejdsdygtig, og indkomsten beregnes igen med feriegodtgørelse.',
    ]);
    expect(buildTilstandLinjer(TILBAGEFALD, 'ferie')[1])
      .toBe('Fra den 1. september 2025 var skadelidte igen uarbejdsdygtig.');
    expect(buildTilstandLinjer([...TILBAGEFALD, delvis('2026-01-01', '2026-01-31')], 'ferietillaeg')[2])
      .toBe('Fra den 1. januar 2026 var skadelidte igen delvist uarbejdsdygtig, og indkomsten beregnes igen med ferietillæg.');
    expect(buildTilstandLinjer([...TILBAGEFALD, delvis('2026-01-01', '2026-01-31')], 'ferie')[2])
      .toBe('Fra den 1. januar 2026 var skadelidte igen delvist uarbejdsdygtig, og ferie indgår igen ikke i den tabte arbejdsfortjeneste.');
  });

  it('bytter om på ydelserne, når opgørelsen begynder med den delvise periode', () => {
    const omvendt = [delvis('2025-03-01', '2025-08-31'), fuld('2025-09-01', '2025-12-31')];
    const skift = 'Skadelidte var delvist uarbejdsdygtig til og med den 31. august 2025 og herefter uarbejdsdygtig.';
    expect(buildTilstandLinjer(omvendt, 'ferietillaeg')).toEqual([
      `${skift} Fra den 1. september 2025 beregnes indkomsten derfor med feriegodtgørelse i stedet for ferietillæg.`,
    ]);
    expect(buildTilstandLinjer(omvendt, 'ferie')).toEqual([
      `${skift} Til og med den 31. august 2025 indgår ferie ikke i den tabte arbejdsfortjeneste.`,
    ]);
  });

  it('påstår ingen tilstand i et ophold mellem perioderne', () => {
    expect(buildTilstandLinjer([fuld('2025-03-01', '2025-05-31'), delvis('2025-09-01', '2025-12-31')], 'ingen')).toEqual([
      'Skadelidte var uarbejdsdygtig til og med den 31. maj 2025 og delvist uarbejdsdygtig fra den 1. september 2025.',
    ]);
  });

  it('skriver tilstanden efter en periode, og kun når den er kendt', () => {
    expect(formatTilstandSuffiks('uarbejdsdygtig')).toBe(' (uarbejdsdygtig)');
    expect(formatTilstandSuffiks('delvist-uarbejdsdygtig')).toBe(' (delvist uarbejdsdygtig)');
    expect(formatTilstandSuffiks(undefined)).toBe('');
  });
});

describe('perioderne for de to feriesatser', () => {
  const fordeling = (perioder: readonly TafRangeMedTilstand[]) => ({
    standard: 'feriegodtgoerelse' as const,
    ferietillaegPerioder: perioder.filter((p) => p.tilstand === 'delvist-uarbejdsdygtig').map(({ fra, til }) => ({ fra, til })),
  });

  it('daterer satserne ved skiftet og omfatter lønnen før TAF-perioden', () => {
    expect(buildFeriesatsPerioder(fordeling(SKIFT), SKIFT)).toEqual({
      feriegodtgoerelse: 'til og med 31-08-2025',
      ferietillaeg: '01-09-2025 - 31-12-2025',
    });
    expect(buildFeriesatsPerioder(fordeling(TILBAGEFALD), TILBAGEFALD)).toEqual({
      feriegodtgoerelse: 'til og med 31-05-2025 og fra 01-09-2025',
      ferietillaeg: '01-06-2025 - 31-08-2025',
    });
  });

  it('daterer perioden mellem to delvise perioder', () => {
    const perioder = [...TILBAGEFALD, delvis('2026-01-01', '2026-01-01')];
    expect(buildFeriesatsPerioder(fordeling(perioder), perioder)).toEqual({
      feriegodtgoerelse: 'til og med 31-05-2025 og 01-09-2025 - 31-12-2025',
      ferietillaeg: '01-06-2025 - 31-08-2025 og 01-01-2026',
    });
  });

  it('daterer intet, når opgørelsen kun har én sats', () => {
    expect(buildFeriesatsPerioder(konstantLoenpakke('ferietillaeg'), [delvis('2025-03-01', '2025-12-31')])).toBeUndefined();
  });
});
