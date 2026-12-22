import type { JaNej, LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';
import type { Arbejdsgivervalg } from '../../loen/loenpakkeregler';
import { erOffentligtLoenreguleret } from '../../loen/offentligeYdelserForSag';

/**
 * Svaret på «Ret til 6. ferieuge» for ansættelsesforholdet.
 *
 * Kun brugerens eget valg gemmes. Uden et valg følger svaret «Overenskomst»: Ja, når ansættelsesforholdet har en
 * overenskomst, ellers Nej. Offentligt ansatte har altid ret til 6. ferieuge som udgangspunkt. Feltet, beregningen og dokumenterne læser alle svaret her, så de altid er enige.
 */
export const resolveRetTilSjetteFerieuge = (
  employment: Pick<LoenindkomstAnsaettelsesforhold, 'retTilSjetteFerieuge' | 'harOverenskomst'> & Arbejdsgivervalg,
): JaNej => employment.retTilSjetteFerieuge
  ?? (employment.harOverenskomst || erOffentligtLoenreguleret(employment) ? 'Ja' : 'Nej');
