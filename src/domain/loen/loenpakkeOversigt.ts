/**
 * Oversigten «Sådan beregnes lønnen» for en offentligt ansat (`document-output-contract.md` §A13).
 *
 * Rækkerne er beregningens egne linjer ({@link beskrivYdelser}). En sats eller et grundlag kan derfor ikke stå anderledes her,
 * end der regnes med. Dokumenterne bruger de samme linjer og noter.
 */

import { slaaSatsOp } from '../../data/offentligeLoenregler';
import { TAF_TILSTAND_LABELS, type JaNej } from '../../schemas/formSchemas';
import type { ISODateString } from '../../types/branded';
import { formatIsoDateLong } from '../../utils/dateFormatting';
import type { Loenpakke } from './ferieydelse';
import type { GaeldendeYdelse } from './kl/klRegelsaetOpslag';
import { navnISaetning } from './offentligeLoentekster';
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
import { beskrivYdelser, buildYdelsesnoter, resolveKildetekster } from './ydelseslinjer';

export type Loenoversigtsraekke = Readonly<{ ydelse: string; sats: string; grundlag: string }>;

/** Lønpakken i én tilstand. Titlen er kun med, når tilstandene har hver sin. */
export type Loenoversigtsafsnit = Readonly<{
  loenpakke: Loenpakke;
  titel: string | undefined;
  raekker: readonly Loenoversigtsraekke[];
}>;

export type Loenoversigt = Readonly<{
  overskrift: string;
  afsnit: readonly Loenoversigtsafsnit[];
  noter: readonly string[];
  kilder: readonly string[];
}>;

export type Loenoversigtskontekst = Readonly<{
  dato: ISODateString | undefined;
  svar: JaNej;
  /** Lønpakkerne, sagen regner med. */
  loenpakker: readonly Loenpakke[];
}>;

export const TILSTAND_FOR_LOENPAKKE = {
  feriegodtgoerelse: 'uarbejdsdygtig',
  ferietillaeg: 'delvist-uarbejdsdygtig',
} as const satisfies Readonly<Record<Loenpakke, string>>;

/**
 * Noterne til ydelserne på en dato. `delvis` er kun med, når sagen har begge tilstande. Fra fritvalgsordningen begynder, kan
 * pensionen ikke længere udbetales efter tærsklen.
 */
export const resolveYdelsesnoter = (
  ejer: OffentligLoenejer,
  dato: ISODateString,
  ydelser: readonly GaeldendeYdelse[],
  delvis?: readonly GaeldendeYdelse[],
): readonly string[] => {
  const fritvalg = resolveOffentligtRegelsaet(ejer)?.fritvalg;
  const taerskel = fritvalg?.slags === 'pensionOverTaerskel' ? slaaSatsOp(fritvalg.taerskel, dato) : undefined;
  return buildYdelsesnoter({
    ydelser,
    delvis,
    taerskelPct: taerskel?.status === 'kendt' && !ydelser.some(({ art }) => art === 'fritvalgsbidrag') ? taerskel.pct : undefined,
  });
};

/** Tom ved private regler, uden en dato, og når en sats mangler; så er der intet sikkert at vise. */
export const resolveLoenoversigt = (
  ejer: OffentligLoenejer,
  { dato, svar, loenpakker }: Loenoversigtskontekst,
): Loenoversigt | undefined => {
  const regelsaet = resolveOffentligtRegelsaet(ejer);
  if (regelsaet === undefined || dato === undefined) return undefined;
  const pakker: { loenpakke: Loenpakke; ydelser: readonly GaeldendeYdelse[] }[] = [];
  for (const loenpakke of loenpakker) {
    const opslag = resolveYdelserForSag(ejer, dato, loenpakke, svar);
    if (opslag?.status !== 'ok') return undefined;
    pakker.push({ loenpakke, ydelser: opslag.ydelser });
  }
  const [foerste, anden] = pakker;
  if (foerste === undefined) return undefined;
  const raekker = (ydelser: readonly GaeldendeYdelse[]): readonly Loenoversigtsraekke[] =>
    beskrivYdelser(ydelser).map(({ ydelse, sats, grundlag }) => ({ ydelse, sats, grundlag }));
  // Uden løn under ferie er ydelserne de samme i begge tilstande, og så er der kun én opstilling at vise.
  const erForskellige = anden !== undefined && JSON.stringify(raekker(foerste.ydelser)) !== JSON.stringify(raekker(anden.ydelser));
  const viste = erForskellige ? pakker : [foerste];
  return {
    overskrift: `Sådan beregnes lønnen – ${navnISaetning(regelsaet.navn)}, ${formatIsoDateLong(dato)}`,
    afsnit: viste.map(({ loenpakke, ydelser }) => ({
      loenpakke,
      titel: erForskellige ? TAF_TILSTAND_LABELS.labels[TILSTAND_FOR_LOENPAKKE[loenpakke]] : undefined,
      raekker: raekker(ydelser),
    })),
    noter: resolveYdelsesnoter(ejer, dato, foerste.ydelser, erForskellige ? anden.ydelser : undefined),
    kilder: resolveKildetekster(viste.flatMap(({ ydelser }) => ydelser)),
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
  kontekst: Satsfeltkontekst & Pick<Loenoversigtskontekst, 'loenpakker'>,
): OffentligSatsvisning | undefined => {
  const satsfelter = resolveOffentligeSatsfelter(ejer, kontekst);
  return satsfelter && {
    satsfelter,
    storeBededag: {
      pct: kontekst.dato === undefined ? undefined : resolveOffentligStoreBededagPct(ejer, kontekst.dato, kontekst.svar),
      forklaring: resolveOffentligStoreBededagForklaring(ejer, kontekst.svar),
    },
    oversigt: resolveLoenoversigt(ejer, kontekst),
  };
};
