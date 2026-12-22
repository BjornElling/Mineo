import { z } from 'zod';
import { normalizeEmptyToUndefined, optionalString } from '../baseSchemas';
import { ansaettelsesformEnum, arbejdsgiverEnum, fritvalgSatsvalgEnum, offentligtOmraadeEnum } from '../enumSchemas';

/**
 * De valg, der afgør, om en ansættelse beregnes efter de private eller de offentlige lønregler, og hvilke satser den har
 * (`domain/loen/loenpakkeregler.ts`). Fælles for ansættelsesforhold, angivet løn og Årsløn.
 *
 * Kun et udtrykkeligt valg gemmes; et tomt felt udfyldes aldrig af et default. Satsvalgene er id'et på en satsgruppe eller
 * «andenSats». De er bevidst fri tekst som `overenskomstId`: Et id fra en nyere version må ikke koste brugeren valget ved
 * indlæsning, men giver en synlig mangel i beregningen. Procenten ved «andenSats» står i det tilhørende procentfelt.
 */
export const loenregelvalgShape = {
  arbejdsgiver: z.preprocess(normalizeEmptyToUndefined, arbejdsgiverEnum.optional()),
  offentligtOmraade: z.preprocess(normalizeEmptyToUndefined, offentligtOmraadeEnum.optional()),
  // Uden valg er ansættelsen månedslønnet (`resolveFerieform`).
  ansaettelsesform: z.preprocess(normalizeEmptyToUndefined, ansaettelsesformEnum.optional()),
  pensionSatsvalg: optionalString,
  fritvalgSatsvalg: z.preprocess(normalizeEmptyToUndefined, fritvalgSatsvalgEnum.optional()),
  ferietillaegSatsvalg: optionalString,
} as const;
