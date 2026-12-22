/**
 * Er 6. ferieuge allerede betalt gennem overenskomstens fritvalgs- eller SH/SO-sats (`feriepenge-begreber-contract.md` §2e)?
 *
 * Hver private overenskomst angiver det selv i `overenskomstRates.ts`. Beregningen, felterne og dokumenterne spørger alle her,
 * så ugen hverken kan tælle med to gange eller forklares forskelligt.
 */

import { getSatsMedSjetteFerieuge, type SatsMedSjetteFerieuge } from '../../data/overenskomstRates';
import { LOEN_PAA_HELLIGDAGE } from '../../types/loen';
import { resolveAktivOverenskomst, type OverenskomstValg } from './aktivOverenskomst';

export type SjetteFerieugeValg = OverenskomstValg & Readonly<{ loenPaaHelligdage?: string | undefined }>;

/** Satsen, ugen er en del af, eller `undefined`, når den ikke er betalt gennem en sats. */
export const resolveSatsMedSjetteFerieuge = (valg: SjetteFerieugeValg): SatsMedSjetteFerieuge | undefined => {
  const { overenskomstId } = resolveAktivOverenskomst(valg);
  return overenskomstId === undefined
    ? undefined
    : getSatsMedSjetteFerieuge(overenskomstId, valg.loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.ALMINDELIG);
};

const SATSNAVN: Readonly<Record<SatsMedSjetteFerieuge, string>> = {
  fritvalg: 'fritvalgssats',
  shSo: 'SH/SO-sats',
  fritvalgEllerShSo: 'fritvalgs- eller SH/SO-sats',
};

/** «6. ferieuge er indeholdt i overenskomstens fritvalgssats» uden punktum, så flader kan føje deres følge til. */
export const formatSjetteFerieugeIndeholdt = (sats: SatsMedSjetteFerieuge): string =>
  `6. ferieuge er indeholdt i overenskomstens ${SATSNAVN[sats]}`;
