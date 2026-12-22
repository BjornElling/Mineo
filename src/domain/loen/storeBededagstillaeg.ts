import type { ISODateString } from '../../types/branded';
import type { Beregningsmetode } from '../../schemas/formSchemas/enumSchemas';
import { LOEN_PAA_HELLIGDAGE } from '../../types/loen';
import {
  STORE_BEDEDAG_SATSTRAPPE,
  STORE_BEDEDAG_START,
  resolveIndskudtLoentillaegPct,
} from '../../data/indskudteLoentillaeg';

/** Det fælles, persisted valg som alene kan aktivere Store Bededagstillægget. */
export type StoreBededagstillaegValg = Readonly<{
  loenPaaHelligdage: string | undefined;
  beregnStoreBededagstillaeg: boolean | undefined;
}>;

/**
 * Load-migreringens værdi for en ældre fil UDEN togglen: sådanne filer beregnede tillægget netop ved almindelig løn
 * på helligdage, så det er den kompatibilitetsbevarende værdi. Et NYT kort får altid `true`
 * (`createDefaultLoenindkomstAnsaettelsesforhold`).
 */
export const resolveDefaultStoreBededagstillaeg = (loenPaaHelligdage: string | undefined): boolean =>
  loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.ALMINDELIG;

/**
 * "Løn på helligdage" er en forudsætning for at vise valget, men ikke en beregningsregel.
 * Den særskilte toggle er nødvendig, så hverken skjult input eller en automatisk antagelse kan
 * føre tillægget ind i beregninger, kontrol eller dokumenter.
 */
export const harValgtStoreBededagstillaeg = (valg: StoreBededagstillaegValg): boolean =>
  valg.loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.ALMINDELIG && valg.beregnStoreBededagstillaeg === true;

/** Den datoafhængige sats, når brugeren udtrykkeligt har tilvalgt tillægget. */
export const resolveStoreBededagstillaegPct = (
  iso: ISODateString | undefined,
  valg: StoreBededagstillaegValg
): number => harValgtStoreBededagstillaeg(valg) && iso !== undefined
  ? resolveIndskudtLoentillaegPct(STORE_BEDEDAG_SATSTRAPPE, iso)
  : 0;

/** Om periodiseringen skal indsætte 1. januar 2024 som særskilt Store Bededag-grænse. */
export const harStoreBededagstillaegIInterval = (
  fra: ISODateString,
  til: ISODateString,
  valg: StoreBededagstillaegValg
): boolean => harValgtStoreBededagstillaeg(valg) && til >= STORE_BEDEDAG_START && fra <= til;

/**
 * Hvornår der SÆDVANLIGVIS er krav på tillægget – og dermed grund til at advare, når det er fravalgt.
 *
 * Den juridiske præmis (se `indskudte-loentillaeg-contract.md` §2b):
 * - Store Bededag blev afskaffet som helligdag fra 1. januar 2024. Den, der får **samme løn uanset antallet af
 *   arbejdsdage** – angivet månedsløn, eller en beregningsperiode med almindelig (fuld) løn på helligdage – arbejder
 *   nu én dag mere for samme løn og kompenseres med tillægget på 0,45 %.
 * - Den, der aflønnes med en **angivet dagsløn**, får løn for de dage, der arbejdes. Store Bededag er fra 2024 en
 *   arbejdsdag i TAF-perioden (`shDageBeregning.ts`), så dagen kompenseres allerede gennem antallet af
 *   arbejdsdage, og der er **aldrig** krav på tillægget. Advarslen tier derfor ved angivet dagsløn.
 */
export const kanDerVaereKravPaaStoreBededagstillaeg = (
  beregnesUdFra: Beregningsmetode | undefined,
  loenPaaHelligdage: string | undefined,
): boolean =>
  beregnesUdFra !== 'Angivet dagsløn' && loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.ALMINDELIG;

/**
 * Knappen vises og læses kun, når valget faktisk kan påvirke løngrundlaget eller reguleringen.
 *
 * `ansaettelsesforholdVedAngivetLoen` gives KUN for et ansættelsesforhold ved angivet dags- eller månedsløn. Dér
 * påvirker valget alene tillægget på den faktisk optjente løn: knappen vises i Procent-tilstand, når der er løn fra
 * 01-01-2024 eller senere. Ansættelsesforholdets reguleringsform er da skjult og må ikke afgøre noget – ellers kunne
 * et skjult valg fra «Beregningsperiode» aktivere tillægget uden at stå på skærmen.
 */
export const erStoreBededagstillaegRelevant = (valg: Readonly<{
  beregnesUdFra: Beregningsmetode | undefined;
  loenPaaHelligdage: string | undefined;
  reguleringsform: string | undefined;
  reguleringsdato: ISODateString | undefined;
  tillaegAngivesSom?: string | undefined;
  ansaettelsesforholdVedAngivetLoen?: Readonly<{ harLoenFraStart: boolean }> | undefined;
  /** Offentligt ansattes tillæg følger af deres overenskomster, så der er intet valg (`foelgerOffentligeRegler`). */
  offentligeRegler: boolean;
}>): boolean => {
  if (valg.offentligeRegler) return false;
  if (valg.loenPaaHelligdage !== LOEN_PAA_HELLIGDAGE.ALMINDELIG) return false;
  if (valg.ansaettelsesforholdVedAngivetLoen !== undefined) {
    return valg.tillaegAngivesSom !== 'beloeb' && valg.ansaettelsesforholdVedAngivetLoen.harLoenFraStart;
  }
  return !(valg.beregnesUdFra === 'Beregningsperiode' && valg.tillaegAngivesSom === 'beloeb')
    && (valg.reguleringsform === 'Overenskomst' || valg.reguleringsform === 'Manuelt angivet'
      || (valg.beregnesUdFra === 'Beregningsperiode' && valg.tillaegAngivesSom !== 'beloeb'
        && valg.reguleringsdato !== undefined && valg.reguleringsdato >= STORE_BEDEDAG_START));
};

/** Fælles, ikke-blokerende forklaring ved fravalg efter tillæggets virkningsdato. */
export const resolveFravalgtStoreBededagstillaegAdvarsel = (
  dato: ISODateString | undefined,
  valg: StoreBededagstillaegValg,
): string | undefined => dato !== undefined && dato >= STORE_BEDEDAG_START
  && valg.loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.ALMINDELIG
  && valg.beregnStoreBededagstillaeg !== true
  ? 'Der vil sædvanligvis være krav på Store Bededagstillæg fra 1. januar 2024 ved almindelig løn på helligdage.'
  : undefined;
