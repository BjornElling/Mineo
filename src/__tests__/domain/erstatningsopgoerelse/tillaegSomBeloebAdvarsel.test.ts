import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { resolveTillaegSomBeloebVedDelvis } from '../../../domain/erstatningsopgoerelse/validation/tillaegSomBeloebAdvarsel';
import { createEmptyStandardLoenRow } from '../../../domain/aarsloen/standardLoenRowInitialValues';
import type {
  ErstatningsopgoerelseValues,
  LoenindkomstAnsaettelsesforhold,
  TafPeriodeRow,
} from '../../../schemas/formSchemas';
import { toISODateString } from '../../../types/branded';

const iso = (value: string) => toISODateString(value);
const taf = (fra: string, til: string, tilstand: TafPeriodeRow['tilstand']): TafPeriodeRow =>
  ({ id: fra, fra: iso(fra), til: iso(til), tilstand, loseFeriedage: undefined });
const DELVIS = taf('2025-07-01', '2025-12-31', 'delvist-uarbejdsdygtig');
const loenI = (aar: string) => [{
  ...createEmptyStandardLoenRow('m1'), col0_maaned: '1', col1_maaned: aar, col2: { kind: 'number' as const, value: 30_000 },
}];

const ramte = (
  afPatch: Partial<LoenindkomstAnsaettelsesforhold> = {},
  patch: Partial<ErstatningsopgoerelseValues> = {},
): readonly string[] => {
  const af = (id: string, egne: Partial<LoenindkomstAnsaettelsesforhold>): LoenindkomstAnsaettelsesforhold => ({
    ...createDefaultLoenindkomstAnsaettelsesforhold(),
    id, tillaegAngivesSom: 'beloeb', fuldLoenUnderFerie: 'Ja', loenPaaHelligdage: 'Almindelig løn', loenperiode: 'maaned', indtaegtsoplysningerTableData: loenI('2025'), ...egne,
  });
  return [...resolveTillaegSomBeloebVedDelvis({
    ...createErstatningsopgoerelseInitialValues(),
    kravPaaTabtArbejdsfortjeneste: 'Ja',
    vedroererPeriodeFra: iso('2025-01-01'),
    vedroererPeriodeTil: iso('2025-12-31'),
    beregnesUdFra: 'Beregningsperiode',
    tafBeregningsperiodeFra: iso('2023-06-01'),
    tafBeregningsperiodeTil: iso('2024-05-31'),
    tafPerioder: [DELVIS],
    loenindkomstAnsaettelsesforhold: [af('job', afPatch), af('procent', { tillaegAngivesSom: 'procent' })],
    ...patch,
  }, { skadedatoISO: iso('2024-06-01') })];
};

describe('tillæg som beløb ved delvis uarbejdsdygtighed', () => {
  it('rammer kun ansættelsesforholdet med beløb', () => {
    expect(ramte()).toEqual(['job']);
  });

  it.each([
    ['uden løn under ferie', { fuldLoenUnderFerie: 'Nej' }, {}],
    ['uden indtastet løn', { indtaegtsoplysningerTableData: [createEmptyStandardLoenRow('tom')] }, {}],
    ['ved angivet månedsløn, hvor spørgsmålet om løn under ferie ikke stilles', {}, { beregnesUdFra: 'Angivet månedsløn' }],
    // Løn i beregningsperioden og løn på helligdage som SH-udbetaling giver arbejdsdage.
    ['i arbejdsdage', { loenPaaHelligdage: 'SH-udbetaling', indtaegtsoplysningerTableData: loenI('2024') }, {}],
    ['når skadelidte kun er fuldt uarbejdsdygtig', {}, { tafPerioder: [taf('2025-07-01', '2025-12-31', 'uarbejdsdygtig')] }],
    ['når den delvise periode ligger uden for opgørelsen', {}, { tafPerioder: [taf('2026-01-01', '2026-03-31', 'delvist-uarbejdsdygtig')] }],
    ['når der ikke kræves tabt arbejdsfortjeneste', {}, { kravPaaTabtArbejdsfortjeneste: 'Nej' }],
  ] as const)('er tavs %s', (_navn, afPatch, patch) => {
    expect(ramte(afPatch as Partial<LoenindkomstAnsaettelsesforhold>, patch as Partial<ErstatningsopgoerelseValues>)).toEqual([]);
  });
});
