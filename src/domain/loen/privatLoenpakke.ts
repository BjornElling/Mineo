/**
 * Den private lønpakkeformel: Tillæggene lægges sammen, og pensionen beregnes af lønnen inkl. tillæg.
 *
 * Offentligt ansatte følger ikke formlen; deres ydelser beregnes hver for sig (`kl/klLoenpakke.ts`). Valget mellem de to
 * ejes af `loenpakkeregler.ts`.
 */

import { z } from 'zod';

/** Procentfelter er procentpoint: eksempelvis `12` for 12 %, ikke decimalen 0,12. */
export const formulaComponentsSchema = z.object({
  baseValue: z.number().finite(),
  feriePct: z.number().finite(),
  fritvalgPct: z.number().finite(),
  shSoPct: z.number().finite(),
  pensionPct: z.number().finite(),
  storeBededagPct: z.number().finite(),
}).strict();

export type FormulaComponents = Readonly<z.infer<typeof formulaComponentsSchema>>;

export const computeFormulaValue = (components: FormulaComponents): number => {
  const baseValue = Number.isFinite(components.baseValue) ? components.baseValue : 0;
  const feriePct = Number.isFinite(components.feriePct) ? components.feriePct : 0;
  const fritvalgPct = Number.isFinite(components.fritvalgPct) ? components.fritvalgPct : 0;
  const shSoPct = Number.isFinite(components.shSoPct) ? components.shSoPct : 0;
  const pensionPct = Number.isFinite(components.pensionPct) ? components.pensionPct : 0;
  const storeBededagPct = Number.isFinite(components.storeBededagPct) ? components.storeBededagPct : 0;
  const tillaegPct = feriePct + fritvalgPct + shSoPct + storeBededagPct;
  return baseValue * (1 + tillaegPct / 100) * (1 + pensionPct / 100);
};
