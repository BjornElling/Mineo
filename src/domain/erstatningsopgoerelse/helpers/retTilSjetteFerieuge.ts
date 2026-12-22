import type { JaNej, LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';

/**
 * Svaret på «Ret til 6. ferieuge» for ansættelsesforholdet.
 *
 * Kun brugerens eget valg gemmes. Uden et valg følger svaret «Overenskomst»: Ja, når ansættelsesforholdet har en
 * overenskomst, ellers Nej. Feltet, beregningen og dokumenterne læser alle svaret her, så de altid er enige.
 */
export const resolveRetTilSjetteFerieuge = (
  employment: Pick<LoenindkomstAnsaettelsesforhold, 'retTilSjetteFerieuge' | 'harOverenskomst'>,
): JaNej => employment.retTilSjetteFerieuge ?? (employment.harOverenskomst ? 'Ja' : 'Nej');
