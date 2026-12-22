/**
 * Den fælles indgang til lønpakken: Hvilke regler gælder for ansættelsen, og hvad bliver lønpakken?
 *
 * Offentlige ansættelser beregnes med ydelser side om side, private med den kumulative formel. Valget træffes kun her og
 * læses af felter, beregning, regulering og dokumenter.
 */

import { OFFENTLIGE_LOENREGLER } from '../../data/offentligeLoenreglerRegister';
import type { OffentligtOmraade, Regelsaet } from '../../data/offentligeLoenregler';
import { getOverenskomstMetaById, isOffentligOverenskomstId, resolveOverenskomstRef } from '../../data/overenskomstRates';
import type { Arbejdsgiver } from '../../schemas/formSchemas';
import { resolveAktivOverenskomst, type OverenskomstValg } from './aktivOverenskomst';
import { beregnKlLoenpakke, beregnOffentligeTillaeg, type OffentligeLoendele, type OffentligLoenpakke } from './kl/klLoenpakke';
import { gaeldendeYdelserSchema, type GaeldendeYdelse } from './kl/klRegelsaetOpslag';
import { computeFormulaValue, formulaComponentsSchema, type FormulaComponents } from './privatLoenpakke';

export type Arbejdsgivervalg = OverenskomstValg & Readonly<{
  arbejdsgiver?: Arbejdsgiver | undefined;
  offentligtOmraade?: OffentligtOmraade | undefined;
}>;

export type GaeldendeLoenregler =
  | Readonly<{ slags: 'privat' }>
  | Readonly<{ slags: 'offentlig'; regelsaet: Regelsaet }>
  /** Brugeren har ikke svaret på det, der afgør reglerne. */
  | Readonly<{ slags: 'mangler'; felt: 'arbejdsgiver' | 'offentligtOmraade' }>;

/**
 * Er en overenskomst på programmets liste valgt? Et id, programmet ikke kender, giver ingen satser og tæller derfor ikke;
 * ellers ville et ukendt valg skjule, at arbejdsgiveren mangler.
 */
export const harOverenskomstPaaListen = (valg: OverenskomstValg): boolean => {
  const { overenskomstId } = resolveAktivOverenskomst(valg);
  return overenskomstId !== undefined && getOverenskomstMetaById(overenskomstId) !== undefined;
};

/**
 * Overenskomsten går forud for «Arbejdsgiver», for en privat arbejdsgiver kan følge en offentlig overenskomst og omvendt.
 * Uden en overenskomst på listen afgør «Arbejdsgiver» og «Offentligt område» det.
 */
export const resolveGaeldendeLoenregler = (valg: Arbejdsgivervalg): GaeldendeLoenregler => {
  const { overenskomstId } = resolveAktivOverenskomst(valg);
  if (overenskomstId !== undefined && harOverenskomstPaaListen(valg)) {
    if (!isOffentligOverenskomstId(overenskomstId)) return { slags: 'privat' };
    const id = resolveOverenskomstRef(overenskomstId)?.baseId ?? overenskomstId;
    const regelsaet = OFFENTLIGE_LOENREGLER.overenskomster[id];
    if (regelsaet === undefined) throw new Error(`Den offentlige overenskomst "${id}" har intet regelsæt`);
    return { slags: 'offentlig', regelsaet };
  }
  if (valg.arbejdsgiver === undefined) return { slags: 'mangler', felt: 'arbejdsgiver' };
  if (valg.arbejdsgiver === 'Privat') return { slags: 'privat' };
  if (valg.offentligtOmraade === undefined) return { slags: 'mangler', felt: 'offentligtOmraade' };
  return { slags: 'offentlig', regelsaet: OFFENTLIGE_LOENREGLER.udenOverenskomst[valg.offentligtOmraade] };
};

/**
 * Hvilke af felterne har betydning for ansættelsen? De øvrige bevares i sagen, men må ikke påvirke beregningen.
 * «Arbejdsgiver» er ikke med: Svaret er altid relevant, for det skal kunne holdes op mod en valgt overenskomst.
 */
export type RelevanteLoenregelfelter = Readonly<{
  offentligtOmraade: boolean;
  ansaettelsesform: boolean;
  pensionSatsvalg: boolean;
  fritvalgSatsvalg: boolean;
  ferietillaegSatsvalg: boolean;
}>;

export const resolveRelevanteLoenregelfelter = (valg: Arbejdsgivervalg): RelevanteLoenregelfelter => {
  const regler = resolveGaeldendeLoenregler(valg);
  const manglerOmraade = regler.slags === 'mangler' && regler.felt === 'offentligtOmraade';
  const paaListen = harOverenskomstPaaListen(valg);
  const regelsaet = regler.slags === 'offentlig' ? regler.regelsaet : undefined;
  return {
    offentligtOmraade: !paaListen && valg.arbejdsgiver === 'Offentlig',
    ansaettelsesform: regelsaet !== undefined || manglerOmraade,
    pensionSatsvalg: regelsaet?.pension.slags === 'satsgrupper',
    fritvalgSatsvalg: regelsaet?.fritvalg !== undefined && regelsaet.fritvalg.slags !== 'egenSats',
    ferietillaegSatsvalg: regelsaet !== undefined,
  };
};

/**
 * Forsvar i dybden for kald uden om inputkernens læsegrænse: et valg, der er uden betydning, blankes, før en beregning kan
 * se det. Er intet at blanke, er resultatet den samme reference.
 */
export const neutraliserLoenregelvalg = <T extends Partial<Record<keyof RelevanteLoenregelfelter, unknown>>>(
  ejer: T,
  valg: Arbejdsgivervalg,
): T => {
  const relevante = resolveRelevanteLoenregelfelter(valg);
  const uvirksomme = (Object.keys(relevante) as (keyof RelevanteLoenregelfelter)[])
    .filter((felt) => !relevante[felt] && ejer[felt] !== undefined);
  if (uvirksomme.length === 0) return ejer;
  return { ...ejer, ...Object.fromEntries(uvirksomme.map((felt) => [felt, undefined])) };
};

export type Loenpakkeregler =
  | Readonly<{ slags: 'privat'; satser: Omit<FormulaComponents, 'baseValue'> }>
  | Readonly<{ slags: 'offentlig'; ydelser: readonly GaeldendeYdelse[] }>;

export type BeregnetLoenpakke =
  | Readonly<{ slags: 'privat'; ialt: number }>
  | Readonly<{ slags: 'offentlig' }> & OffentligLoenpakke;

/** Den private total er uafrundet som i dag; afrundingen ejes af den, der viser den. */
export const beregnLoenpakke = (loendele: OffentligeLoendele, regler: Loenpakkeregler): BeregnetLoenpakke => {
  if (regler.slags === 'offentlig') return { slags: 'offentlig', ...beregnKlLoenpakke(loendele, regler.ydelser) };
  const afPensionsgivende = computeFormulaValue({ ...regler.satser, baseValue: loendele.pensionsgivende });
  // Der beregnes tillæg, men ikke pension, af den ikke-pensionsgivende løn.
  const afIkkePensionsgivende = computeFormulaValue({ ...regler.satser, pensionPct: 0, baseValue: loendele.ikkePensionsgivende });
  return { slags: 'privat', ialt: afPensionsgivende + afIkkePensionsgivende };
};

/**
 * Lønpakken i en regulering: grundlønnen og satserne på én dato. Med `offentligeYdelser` beregnes pakken af dem, og
 * procenterne er kun til visning.
 */
export const pakkekomponenterSchema = formulaComponentsSchema.extend({
  offentligeYdelser: gaeldendeYdelserSchema.optional(),
}).strict();
export type Pakkekomponenter = FormulaComponents & Readonly<{ offentligeYdelser?: readonly GaeldendeYdelse[] | undefined }>;

/** Uafrundet, for reguleringen er forholdet mellem to pakker. Grundlønnen er hele den pensionsgivende løn. */
export const beregnPakkevaerdi = (komponenter: Pakkekomponenter): number => {
  const { offentligeYdelser, ...privat } = komponenter;
  if (offentligeYdelser === undefined) return computeFormulaValue(privat);
  const { pension, oevrige } = beregnOffentligeTillaeg(
    { pensionsgivende: komponenter.baseValue, ikkePensionsgivende: 0 },
    offentligeYdelser,
  );
  return komponenter.baseValue + oevrige + pension;
};
