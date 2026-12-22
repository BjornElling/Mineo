import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { resolveFerieydelseOmregningTekst } from '../../../domain/erstatningsopgoerelse/helpers/ferieydelseOmregning';
import { createEmptyStandardLoenRow } from '../../../domain/aarsloen/standardLoenRowInitialValues';
import { toISODateString } from '../../../types/branded';
import type { ErstatningsopgoerelseValues, LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';

/** Linjen under satsfeltet. Facit er skrevet i hånden efter planens eksempler. */
const linje = (
  patch: Partial<LoenindkomstAnsaettelsesforhold>,
  eoPatch: Partial<ErstatningsopgoerelseValues> = {},
  dato?: string,
): string | undefined => {
  const af: LoenindkomstAnsaettelsesforhold = {
    ...createDefaultLoenindkomstAnsaettelsesforhold(),
    id: 'job', tillaegAngivesSom: 'procent', fuldLoenUnderFerie: 'Ja', retTilSjetteFerieuge: 'Ja', feriePct: 1.95,
    ...patch,
  };
  return resolveFerieydelseOmregningTekst(
    { ...createErstatningsopgoerelseInitialValues(), beregnesUdFra: 'Beregningsperiode', loenindkomstAnsaettelsesforhold: [af], ...eoPatch },
    af,
    dato === undefined ? undefined : toISODateString(dato),
  );
};

describe('linjen under «Ferietillæg»', () => {
  it.each([
    [{}, 'Uarbejdsdygtig: 15,00 % + 0,95 % = 15,95 % feriegodtgørelse. Delvist uarbejdsdygtig: 1,95 % ferietillæg.'],
    [{ retTilSjetteFerieuge: 'Nej' }, 'Uarbejdsdygtig: 12,50 % + 0,95 % = 13,45 % feriegodtgørelse. Delvist uarbejdsdygtig: 1,95 % ferietillæg.'],
    // Den almindelige ene procent er allerede regnet med i grundsatsen; der er intet at lægge til.
    [{ feriePct: 1 }, 'Uarbejdsdygtig: 15,00 % feriegodtgørelse. Delvist uarbejdsdygtig: 1,00 % ferietillæg.'],
    [{ feriePct: 0.5 }, 'Uarbejdsdygtig: 15,00 % - 0,50 % = 14,50 % feriegodtgørelse. Delvist uarbejdsdygtig: 0,50 % ferietillæg.'],
  ] as const)('viser begge tilstande i måneder: %j', (patch, tekst) => {
    expect(linje(patch)).toBe(tekst);
  });

  it('siger i arbejdsdage, at satsen er den samme i begge tilstande', () => {
    // Et andet job uden løn under ferie med løn i beregningsperioden giver arbejdsdage for hele opgørelsen.
    expect(linje({}, {
      tafBeregningsperiodeFra: toISODateString('2023-06-01'),
      tafBeregningsperiodeTil: toISODateString('2024-05-31'),
      loenindkomstAnsaettelsesforhold: [{
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        id: 'andet', fuldLoenUnderFerie: 'Nej', loenperiode: 'maaned',
        indtaegtsoplysningerTableData: [{
          ...createEmptyStandardLoenRow('m1'), col0_maaned: '1', col1_maaned: '2024', col2: { kind: 'number', value: 30_000 },
        }],
      }],
    })).toBe('Uarbejdsdygtig og delvist uarbejdsdygtig: 15,00 % + 0,95 % = 15,95 % feriegodtgørelse.');
  });

  it.each([
    ['uden løn under ferie', { fuldLoenUnderFerie: 'Nej', feriePct: 12.5 }],
    ['ved tom sats', { feriePct: undefined }],
    ['ved en rød sats', { feriePct: 12.5 }],
    ['når tillæggene er beløb', { tillaegAngivesSom: 'beloeb' }],
  ] as const)('vises ikke %s', (_navn, patch) => {
    expect(linje(patch)).toBeUndefined();
  });

  it('vises ikke ved angivet løn, hvor satsen er brugerens egen', () => {
    expect(linje({}, { beregnesUdFra: 'Angivet månedsløn' })).toBeUndefined();
  });

  it('viser en offentligt ansats satser på datoen, selv om brugeren ikke har skrevet nogen', () => {
    const hk = { feriePct: undefined, harOverenskomst: true, overenskomstId: 'hk-kl-administration-it' } as const;
    expect(linje(hk, {}, '2026-12-01'))
      .toBe('Uarbejdsdygtig: 15,00 % + 1,48 % = 16,48 % feriegodtgørelse. Delvist uarbejdsdygtig: 2,48 % ferietillæg.');
    // Fra 2027 afløser det årlige bidrag på 2,35 % 6. ferieuge. Det står for sig i oversigten: 12,50 + 1,48.
    expect(linje(hk, {}, '2027-01-01'))
      .toBe('Uarbejdsdygtig: 13,98 % feriegodtgørelse. Delvist uarbejdsdygtig: 2,48 % ferietillæg.');
    // Uden en dato kendes satsen ikke.
    expect(linje(hk)).toBeUndefined();
  });
});
