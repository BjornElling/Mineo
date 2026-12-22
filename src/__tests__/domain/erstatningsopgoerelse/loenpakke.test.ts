import type { LoenpakkeFordelingInput } from '../../../domain/erstatningsopgoerelse/helpers/loenpakke';
import {
  anvendtFeriesats,
  loenpakkePaaDato,
  omregnesFeriesats,
  resolveLoenpakkeFordeling,
} from '../../../domain/erstatningsopgoerelse/helpers/loenpakke';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import type { TafPeriodeRow } from '../../../schemas/formSchemas';
import { toISODateString } from '../../../types/branded';

const iso = toISODateString;
const FULD = 'uarbejdsdygtig';
const DELVIS = 'delvist-uarbejdsdygtig';

const periode = (fra: string, til: string, tilstand: TafPeriodeRow['tilstand']): TafPeriodeRow =>
  ({ id: fra, fra: iso(fra), til: iso(til), tilstand });

const input = (tafPerioder: TafPeriodeRow[], patch: Partial<LoenpakkeFordelingInput> = {}): LoenpakkeFordelingInput => ({
  ...createErstatningsopgoerelseInitialValues(),
  beregnesUdFra: 'Angivet månedsløn',
  vedroererPeriodeFra: iso('2025-01-01'),
  vedroererPeriodeTil: iso('2025-12-31'),
  tafPerioder,
  ...patch,
});

const pakker = (values: LoenpakkeFordelingInput, ...datoer: string[]) => {
  const fordeling = resolveLoenpakkeFordeling(values);
  return datoer.map((dato) => loenpakkePaaDato(fordeling, iso(dato)));
};

const skift = [periode('2025-01-01', '2025-06-30', FULD), periode('2025-07-01', '2025-12-31', DELVIS)];

describe('lønpakken pr. dag i måneder', () => {
  it('dagen før skiftet følger den gamle tilstand, og skiftedatoen den nye', () => {
    expect(pakker(input(skift), '2025-06-30', '2025-07-01')).toEqual(['feriegodtgoerelse', 'ferietillaeg']);
    // Et tilbagefald har samme skarpe grænse i den anden ende.
    const tilbagefald = [skift[0], periode('2025-07-01', '2025-09-30', DELVIS), periode('2025-10-01', '2025-12-31', FULD)];
    expect(pakker(input(tilbagefald), '2025-09-30', '2025-10-01')).toEqual(['ferietillaeg', 'feriegodtgoerelse']);
  });

  it('dage uden for TAF følger feriegodtgørelsen, når der er en fuld periode, ellers ferietillægget', () => {
    expect(pakker(input(skift), '2024-06-01', '2026-02-01')).toEqual(['feriegodtgoerelse', 'feriegodtgoerelse']);
    expect(pakker(input([skift[1]]), '2024-06-01', '2025-08-01')).toEqual(['ferietillaeg', 'ferietillaeg']);
    expect(pakker(input([skift[0]]), '2024-06-01', '2025-03-01')).toEqual(['feriegodtgoerelse', 'feriegodtgoerelse']);
  });

  it('en delvis periode uden for den periode, opgørelsen vedrører, tæller ikke', () => {
    const udenfor = [skift[0], periode('2026-01-01', '2026-03-31', DELVIS)];
    expect(resolveLoenpakkeFordeling(input(udenfor))).toEqual({ standard: 'feriegodtgoerelse', ferietillaegPerioder: [] });
  });

  it('to tilstødende delvise rækker er én periode', () => {
    const delt = [skift[0], periode('2025-07-01', '2025-08-31', DELVIS), periode('2025-09-01', '2025-12-31', DELVIS)];
    expect(resolveLoenpakkeFordeling(input(delt))).toEqual(resolveLoenpakkeFordeling(input(skift)));
  });

  it('i arbejdsdage er der kun feriegodtgørelse, uanset tilstand', () => {
    for (const perioder of [skift, [skift[1]]]) {
      expect(resolveLoenpakkeFordeling(input(perioder, { beregnesUdFra: 'Angivet dagsløn' })))
        .toEqual({ standard: 'feriegodtgoerelse', ferietillaegPerioder: [] });
    }
  });
});

describe('den feriesats, der regnes med', () => {
  const af = (patch: Partial<ReturnType<typeof createDefaultLoenindkomstAnsaettelsesforhold>>) => ({
    ...createDefaultLoenindkomstAnsaettelsesforhold(), fuldLoenUnderFerie: 'Ja' as const, harOverenskomst: false, ...patch,
  });

  it('udgangspunktet for 6. ferieuge følger overenskomsten, indtil brugeren vælger', () => {
    const sats = (patch: Parameters<typeof af>[0]) => anvendtFeriesats(af(patch), 'Beregningsperiode', 1, 'feriegodtgoerelse');
    expect(sats({ harOverenskomst: true })).toBe(15);
    expect(sats({ harOverenskomst: false })).toBe(12.5);
    expect(sats({ harOverenskomst: true, retTilSjetteFerieuge: 'Nej' })).toBe(12.5);
    expect(sats({ harOverenskomst: false, retTilSjetteFerieuge: 'Ja' })).toBe(15);
  });

  it('omregner ikke ved angivet løn, tillæg i beløb eller uden løn under ferie', () => {
    expect(omregnesFeriesats(af({}), 'Beregningsperiode')).toBe(true);
    expect(omregnesFeriesats(af({}), 'Angivet månedsløn')).toBe(false);
    expect(omregnesFeriesats(af({}), 'Angivet dagsløn')).toBe(false);
    expect(omregnesFeriesats(af({ tillaegAngivesSom: 'beloeb' }), 'Beregningsperiode')).toBe(false);
    expect(omregnesFeriesats(af({ fuldLoenUnderFerie: 'Nej' }), 'Beregningsperiode')).toBe(false);
  });

  it('gør aldrig et tomt felt til en grundsats', () => {
    expect(anvendtFeriesats(af({}), 'Beregningsperiode', undefined, 'feriegodtgoerelse')).toBeUndefined();
  });
});
