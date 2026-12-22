import { resolveAarsloenOverenskomstValg, resolveAarsloenTillaegsMode } from '../aarsloen/aarsloenTillaeg';
import {
  erOffentligtTimeloennet,
  foelgerOffentligeRegler,
  resolveGaeldendeLoenregler,
  resolveRelevanteLoenregelfelter,
  type RelevanteLoenregelfelter,
} from '../loen/loenpakkeregler';
import type { PersistedSectionMap } from '../../config/persistenceRegistry';
import { LOEN_PAA_HELLIGDAGE, LOENPERIODE, type Loenperiode } from '../../types/loen';
import { isStandardLoenRowEffectivelyEmpty } from '../aarsloen/standardLoenRowCalculations';

export type AarsloenValues = PersistedSectionMap['aarsloen'];

// UI-policy-hjælpere for Aarsloen.
// Disse funktioner udtrykker synligheds-/advarselsregler, ikke økonomiske beregninger.

export const resolveAarsloenDefaultLoenperiode = (aarsloen: AarsloenValues | null): Loenperiode => {
  return aarsloen?.loenperiode ?? LOENPERIODE.MAANED;
};

export const hasAarsloenEffectiveRows = (aarsloen: AarsloenValues | null): boolean => {
  if (!aarsloen) return false;
  if (!Array.isArray(aarsloen.tableData) || aarsloen.tableData.length === 0) return false;
  return aarsloen.tableData.some((row) => !isStandardLoenRowEffectivelyEmpty(row, aarsloen.loenperiode, resolveAarsloenTillaegsMode(aarsloen.tillaegAngivesSom)));
};

/**
 * Relevans for ferie-felterne ("Ret til 6. ferieuge", "Antal feriedage"): de er relevante,
 * når der IKKE er fuld løn under ferie. Dette er det ENESTE sande sted for betingelsen –
 * både UI-synligheden (shouldShowAarsloenFerieFields) og beregnings-gatingen
 * (computeAarsloenBeregning) læser herfra, så "skjult i UI" og "ignoreret i beregning" ikke
 * kan divergere.
 */
export const erAarsloenFerieFelterRelevant = (fuldLoenUnderFerie: boolean): boolean =>
  !fuldLoenUnderFerie;

/**
 * Relevans for de fem SATSFELTER (Feriegodtgørelse/-tillæg, Fritvalg, SH/SO, Store Bededag,
 * Arbejdsgivers pensionsbidrag): de er kun i brug i Procent-tilstand.
 *
 * I Beløb-tilstand angiver brugeren tillægsbeløbene direkte, og satserne er både skjulte i Satser-boksen
 * og neutraliserede i beregningen (tilstands-isolation, jf. `aarsloen-contract.md` §2a). Dette er det ENESTE
 * sande sted for betingelsen: descriptorernes `relevance`, `resolveAarsloenCanonicalRangeIssues` og sidens
 * satsadvarsler spørger alle om det samme – uden prædikatet kunne en advarsel om en sats blive stående,
 * efter at programmet var holdt op med at bruge den, og pege på et felt, brugeren ikke længere kan se.
 */
export const erAarsloenSatsFelterRelevante = (tillaegAngivesSom: AarsloenValues['tillaegAngivesSom']): boolean =>
  tillaegAngivesSom !== 'beloeb';

export const shouldShowAarsloenFerieFields = (aarsloen: AarsloenValues | null): boolean => {
  if (!aarsloen) return false;
  return erAarsloenFerieFelterRelevant(aarsloen.fuldLoenUnderFerie);
};

export const shouldShowAarsloenShDageFields = (aarsloen: AarsloenValues | null): boolean => {
  if (!aarsloen) return false;
  return (
    aarsloen.loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.SH_UDBETALING ||
    aarsloen.loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.INGEN
  );
};


type Loenforhold = Parameters<typeof resolveAarsloenOverenskomstValg>[0];

/** Følger rækkernes tillæg de offentlige regler? Tillæg i beløb regnes ikke, så dér er svaret uden betydning. */
export const foelgerAarsloenOffentligeRegler = (values: Loenforhold): boolean =>
  erAarsloenSatsFelterRelevante(values.tillaegAngivesSom) && foelgerOffentligeRegler(resolveAarsloenOverenskomstValg(values));

/** Valgene mellem lønreglerne. De afgør procentsatserne og er uden virkning, når tillæggene er angivet som beløb. */
export const erAarsloenLoenregelfeltRelevant = (felt: keyof RelevanteLoenregelfelter, values: Loenforhold): boolean =>
  erAarsloenSatsFelterRelevante(values.tillaegAngivesSom)
  && resolveRelevanteLoenregelfelter(resolveAarsloenOverenskomstValg(values))[felt];

/**
 * Relevans for «Løn på helligdage» – og dermed for de satsadvarsler, der holder satserne op mod det. Overenskomstens
 * satsopslag og de offentlige regler læser valget altid; ellers læses det kun af helårsomregningen. Synligheden og
 * advarslerne spørger begge her, så et skjult valg aldrig kan advares om.
 */
export const erAarsloenLoenforholdValgRelevante = (values: Loenforhold, omregningAktiveret: boolean): boolean =>
  values.tillaegAngivesSom === 'overenskomst' || omregningAktiveret || foelgerAarsloenOffentligeRegler(values);

const erAarsloenOffentligtTimeloennet = (values: Loenforhold): boolean =>
  erAarsloenSatsFelterRelevante(values.tillaegAngivesSom) && erOffentligtTimeloennet(resolveAarsloenOverenskomstValg(values));

/** Som {@link erAarsloenLoenforholdValgRelevante}. En offentligt timelønnet har aldrig løn under ferie og spørges ikke. */
export const erAarsloenFuldLoenUnderFerieRelevant = (values: Loenforhold, omregningAktiveret: boolean): boolean =>
  erAarsloenLoenforholdValgRelevante(values, omregningAktiveret) && !erAarsloenOffentligtTimeloennet(values);

/** Det svar, årslønnen beregnes med. */
export const resolveAarsloenFuldLoenUnderFerie = (values: Loenforhold & Pick<AarsloenValues, 'fuldLoenUnderFerie'>): boolean =>
  values.fuldLoenUnderFerie && !erAarsloenOffentligtTimeloennet(values);

/**
 * Statens timelønnede har kun 6. ferieuge med ret til fuld løn under sygdom, og svaret ændrer feriegodtgørelsen. De spørges
 * derfor også uden omregning til fuldt år.
 */
export const erAarsloenSjetteFerieugeISatsen = (values: Loenforhold): boolean => {
  if (!erAarsloenOffentligtTimeloennet(values)) return false;
  const regler = resolveGaeldendeLoenregler(resolveAarsloenOverenskomstValg(values));
  return regler.slags === 'offentlig' && regler.regelsaet.omraade === 'Stat';
};
