import { OFFENTLIGE_LOENREGLER } from '../../data/offentligeLoenreglerRegister';
import { isOffentligOverenskomstId, resolveOverenskomstRef } from '../../data/overenskomstRates';
import { resolveVistArbejdsgiver, type Arbejdsgivervalg } from './loenpakkeregler';

export type Overenskomstliste<T> = Readonly<{ passende: readonly T[]; oevrige: readonly T[] }>;

/**
 * Overenskomsterne delt efter, om de passer til «Arbejdsgiver» og «Offentligt område». Rækkefølgen inden for hver del er
 * uændret. Alle er med, for ellers kunne en modstrid ikke opdages. Uden et svar er listen ikke delt.
 */
export const delOverenskomster = <T extends Readonly<{ id: string }>>(
  overenskomster: readonly T[],
  valg: Arbejdsgivervalg,
): Overenskomstliste<T> => {
  const arbejdsgiver = resolveVistArbejdsgiver(valg);
  if (arbejdsgiver === undefined) return { passende: [], oevrige: overenskomster };
  const passer = ({ id }: T): boolean => {
    if (!isOffentligOverenskomstId(id)) return arbejdsgiver === 'Privat';
    const omraade = OFFENTLIGE_LOENREGLER.overenskomster[resolveOverenskomstRef(id)?.baseId ?? id]?.omraade;
    return arbejdsgiver === 'Offentlig' && (valg.offentligtOmraade === undefined || valg.offentligtOmraade === omraade);
  };
  return { passende: overenskomster.filter(passer), oevrige: overenskomster.filter((post) => !passer(post)) };
};
