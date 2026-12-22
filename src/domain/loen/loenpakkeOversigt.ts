/**
 * Oversigten «Sådan beregnes lønnen» for en offentligt ansat (`docs/implementation/kl-loenberegning.md` §8.2).
 *
 * Rækkerne er linjerne fra {@link beregnKlLoenpakke}. En sats eller et grundlag kan derfor ikke stå anderledes her, end der
 * regnes med.
 */

import { slaaSatsOp } from '../../data/offentligeLoenregler';
import type { JaNej } from '../../schemas/formSchemas';
import type { ISODateString } from '../../types/branded';
import { formatIsoDateLong } from '../../utils/dateFormatting';
import { roundByMethod } from '../../utils/rounding';
import { resolveFerieform } from './kl/klRegelsaetOpslag';
import { beregnKlLoenpakke } from './kl/klLoenpakke';
import { loenPctTekst, navnISaetning } from './offentligeLoentekster';
import {
  resolveOffentligStoreBededagPct,
  resolveOffentligtRegelsaet,
  resolveYdelserForSag,
  type OffentligLoenejer,
} from './offentligeYdelserForSag';
import {
  resolveOffentligeSatsfelter,
  resolveOffentligStoreBededagForklaring,
  type OffentligeSatsfelter,
  type Satsfeltkontekst,
} from './satsvalg';

export type Loenoversigt = Readonly<{
  overskrift: string;
  raekker: readonly Readonly<{ ydelse: string; sats: string; grundlag: string }>[];
  noter: readonly string[];
}>;

/** Grundlagets navn afhænger ikke af beløbet, men et udbetalt fritvalg skal være over 0 kr. for at blive nævnt. */
const EKSEMPELLOEN = { pensionsgivende: 10_000, ikkePensionsgivende: 1_000 } as const;

/** Tom ved private regler, uden en dato, og når en sats mangler; så er der intet sikkert at vise. */
export const resolveLoenoversigt = (
  ejer: OffentligLoenejer,
  { dato, svar }: Readonly<{ dato: ISODateString | undefined; svar: JaNej }>,
): Loenoversigt | undefined => {
  const regelsaet = resolveOffentligtRegelsaet(ejer);
  if (regelsaet === undefined || dato === undefined) return undefined;
  const opslag = resolveYdelserForSag(ejer, dato, 'ferietillaeg', svar);
  if (opslag?.status !== 'ok') return undefined;
  const pension = opslag.ydelser.find((ydelse) => ydelse.art === 'pension');
  const udbetalt = pension?.art === 'pension' ? pension.udbetalesSomLoenPct : 0;
  const raekker = beregnKlLoenpakke(EKSEMPELLOEN, opslag.ydelser).linjer.flatMap(({ art, betegnelse, pct, grundlagstekst }) => {
    const raekke = {
      ydelse: art === 'saerligFeriegodtgoerelse' ? `${betegnelse} (ferietillæg)` : betegnelse,
      sats: loenPctTekst(pct),
      grundlag: grundlagstekst,
    };
    return art === 'pension' && udbetalt > 0
      ? [
        { ...raekke, sats: loenPctTekst(roundByMethod(pct - udbetalt, 6, 'halfAwayFromZero')) },
        { ...raekke, ydelse: 'Pension udbetalt som løn', sats: loenPctTekst(udbetalt) },
      ]
      : [raekke];
  }).filter(({ sats }) => sats !== loenPctTekst(0));

  const { fritvalg } = regelsaet;
  const taerskel = fritvalg?.slags === 'pensionOverTaerskel' ? slaaSatsOp(fritvalg.taerskel, dato) : undefined;
  const loenUnderFerie = resolveFerieform({ ansaettelsesform: ejer.ansaettelsesform, fuldLoenUnderFerie: svar }) === 'loenUnderFerie';
  return {
    overskrift: `Sådan beregnes lønnen – ${navnISaetning(regelsaet.navn)}, ${formatIsoDateLong(dato)}`,
    raekker,
    noter: [
      'Tillæggene beregnes hver for sig. Der beregnes ikke pension af fritvalg eller ferieydelser.',
      ...(pension === undefined ? [] : ['Arbejdsgiveren betaler hele pensionsbidraget.']),
      ...(taerskel?.status === 'kendt' && !opslag.ydelser.some(({ art }) => art === 'fritvalgsbidrag')
        ? [`Pension over ${loenPctTekst(taerskel.pct)} kan udbetales som løn.${
          loenUnderFerie ? ' Ved løn under ferie ændrer det ikke den samlede løn.' : ''}`]
        : []),
    ],
  };
};

/** Alt, hvad fladen viser om satserne for en offentligt ansat. */
export type OffentligSatsvisning = Readonly<{
  satsfelter: OffentligeSatsfelter;
  storeBededag: Readonly<{ pct: number | undefined; forklaring: string | undefined }>;
  oversigt: Loenoversigt | undefined;
}>;

/** `undefined`, når de private regler gælder, eller reglerne endnu ikke er valgt. */
export const resolveOffentligSatsvisning = (
  ejer: Parameters<typeof resolveOffentligeSatsfelter>[0],
  kontekst: Satsfeltkontekst,
): OffentligSatsvisning | undefined => {
  const satsfelter = resolveOffentligeSatsfelter(ejer, kontekst);
  return satsfelter && {
    satsfelter,
    storeBededag: {
      pct: kontekst.dato === undefined ? undefined : resolveOffentligStoreBededagPct(ejer, kontekst.dato),
      forklaring: resolveOffentligStoreBededagForklaring(ejer),
    },
    oversigt: resolveLoenoversigt(ejer, kontekst),
  };
};
