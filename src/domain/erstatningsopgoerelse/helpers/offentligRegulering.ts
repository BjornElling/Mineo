/**
 * Lønpakken i en regulering, når ansættelsen følger de offentlige lønregler.
 *
 * «Overenskomst» og «Manuelt angivet» regulerer med forholdet mellem to lønpakker. Kontrollen af, om satserne kan
 * fastslås, og beregningen slår op samme sted, så en regulering ikke kan fejle uden en besked.
 */

import type { LoenudviklingManuelRow } from '../../../schemas/formSchemas';
import type { Beregningsmetode } from '../../../schemas/formSchemas/enumSchemas';
import { coerceToISODateString, type ISODateString } from '../../../types/branded';
import type { Loenpakke } from '../../loen/ferieydelse';
import type { Ydelsesopslag } from '../../loen/kl/klRegelsaetOpslag';
import type { Pakkekomponenter } from '../../loen/loenpakkeregler';
import {
  erYdelsesskift,
  medReguleringssatser,
  offentligeSatserFraOpslag,
  resolveOffentligeSkaeringsdatoer,
  resolveOffentligtRegelsaet,
  resolveYdelserForManuelRaekke,
  resolveYdelserForSag,
  samlSatsmangler,
  type Feriesatssvar,
  type ManuelleSatser,
  type OffentligLoenejer,
  type SatsmangelIPeriode,
} from '../../loen/offentligeYdelserForSag';
import { getDayBeforeIso } from '../../../utils/isoDateHelpers';
import type { LoenudviklingSource } from './angivetLoenHelpers';
import { resolveFeriesatsSvar } from './eoInputRelevance';
import { resolveManuelleSatser } from './loenindkomstSatser';

type Reguleringsraekke = Readonly<{ startDato: ISODateString; satser: ManuelleSatser }>;

export type OffentligReguleringskilde = Readonly<{
  ejer: OffentligLoenejer;
  loenpakke: Loenpakke;
  svar: Feriesatssvar;
  /** Den manuelle lønudviklings rækker, tidligste først. Tom ved «Overenskomst». */
  raekker: readonly Reguleringsraekke[];
}>;

const udenSatser = (af: LoenudviklingSource): OffentligLoenejer => ({
  ...af, feriePct: undefined, fritvalgPct: undefined, shSoPct: undefined, pensionPct: undefined,
});

/** En tom celle er 0 %, når den manuelle lønudvikling er det eneste sted, satserne står. */
const medNulForTomme = (satser: ManuelleSatser): ManuelleSatser => ({
  feriePct: satser.feriePct ?? 0,
  fritvalgPct: satser.fritvalgPct ?? 0,
  shSoPct: satser.shSoPct ?? 0,
  pensionPct: satser.pensionPct ?? 0,
});

/**
 * Hvad lønpakken består af i reguleringen af `af`. `undefined`, når de private regler gælder.
 *
 * Med tillæg i procent er satserne ansættelsesforholdets egne. Med tillæg i beløb har satserne ingen felter. Der, og ved
 * angivet løn, måler satserne kun lønnens stigning, så en sats, der ikke er oplyst, spærrer ikke; se `medReguleringssatser`.
 */
export const resolveOffentligReguleringskilde = (
  kilde: LoenudviklingSource,
  beregnesUdFra: Beregningsmetode | undefined,
  loenpakke: Loenpakke,
  reguleringsdato: ISODateString,
): OffentligReguleringskilde | undefined => {
  if (resolveOffentligtRegelsaet(kilde) === undefined) return undefined;
  // Grundlønnen er uden ikke-pensionsgivende løn, så pensionen af den kan ikke spærre reguleringen.
  const af: LoenudviklingSource = { ...kilde, indtaegtsoplysningerTableData: [] };
  const harSatsfelter = beregnesUdFra === 'Beregningsperiode' && af.tillaegAngivesSom !== 'beloeb';
  if (af.loenudviklingBeregningsgrundlag === 'Manuelt angivet') {
    const svar = resolveFeriesatsSvar({ beregnesUdFra }, af);
    const raekker = (af.loenudviklingManuelTableData ?? []).flatMap((row: LoenudviklingManuelRow, index): Reguleringsraekke[] => {
      const startDato = index === 0 ? reguleringsdato : coerceToISODateString(row.dato);
      if (startDato === undefined || (index > 0 && startDato <= reguleringsdato)) return [];
      const satser = resolveManuelleSatser(row);
      // Basisrækken gentager ansættelsesforholdets satser og følger derfor deres regel.
      if (harSatsfelter) return [{ startDato, satser: index === 0 ? {} : satser }];
      return [{ startDato, satser: medNulForTomme(satser) }];
    }).sort((a, b) => a.startDato.localeCompare(b.startDato));
    return { ejer: harSatsfelter ? af : udenSatser(af), loenpakke, svar, raekker };
  }
  return {
    ejer: harSatsfelter ? af
      : medReguleringssatser(af.tillaegAngivesSom === 'beloeb' ? udenSatser(af) : af, af.fuldLoenUnderFerie),
    loenpakke,
    svar: af.fuldLoenUnderFerie,
    raekker: [],
  };
};

const opslagPaa = (kilde: OffentligReguleringskilde, dato: ISODateString): Ydelsesopslag => {
  const { ejer, loenpakke, svar, raekker } = kilde;
  const raekke = raekker.filter(({ startDato }) => startDato <= dato).at(-1) ?? raekker[0];
  const opslag = raekke === undefined
    ? resolveYdelserForSag(ejer, dato, loenpakke, svar)
    : resolveYdelserForManuelRaekke(ejer, raekke.satser, dato, loenpakke, svar);
  if (opslag === null) throw new Error('Loenudvikling kan ikke beregnes: ansættelsen følger ikke offentlige lønregler');
  return opslag;
};

/** Lønpakkens satser på datoen sammen med grundlønnen. Kontrollen har spærret beregningen, hvis en sats mangler. */
export const resolveOffentligPakke = (
  kilde: OffentligReguleringskilde,
  dato: ISODateString,
  grundloen: number,
): Pakkekomponenter => {
  const satser = offentligeSatserFraOpslag(opslagPaa(kilde, dato));
  if (satser === null) throw new Error(`Loenudvikling kan ikke beregnes: en sats mangler på ${dato}`);
  return { baseValue: grundloen, ...satser };
};

/** Datoerne efter `fra` til og med `til`, hvor lønpakkens satser ændrer sig. */
export const resolvePakkeskift = (
  kilde: OffentligReguleringskilde,
  fra: ISODateString,
  til: ISODateString,
): readonly ISODateString[] => Array.from(new Set([
  ...resolveOffentligeSkaeringsdatoer(kilde.ejer, fra, til),
  ...kilde.raekker.map(({ startDato }) => startDato).filter((dato) => dato > fra && dato <= til),
])).filter((dato) => erYdelsesskift((dag) => opslagPaa(kilde, dag), dato)).sort();

const FOERSTE_DAG = '1900-01-01' as ISODateString;

/** Dagen, hvor satserne på `dato` begyndte at gælde. `undefined`, når de ikke har ændret sig før datoen. */
export const resolveSenestePakkeskift = (kilde: OffentligReguleringskilde, dato: ISODateString): ISODateString | undefined =>
  resolvePakkeskift(kilde, FOERSTE_DAG, dato).at(-1);

/** Satserne, reguleringen ikke kan fastslå på dagene. */
export const findSatsmanglerIRegulering = (
  kilde: OffentligReguleringskilde,
  intervaller: readonly Readonly<{ fra: ISODateString; til: ISODateString }>[],
): readonly SatsmangelIPeriode[] => samlSatsmangler(intervaller.flatMap(({ fra, til }) => {
  const starts = [fra, ...resolvePakkeskift(kilde, fra, til)];
  return starts.map((start, index) => {
    const naeste = starts[index + 1];
    return { fra: start, til: naeste === undefined ? til : getDayBeforeIso(naeste), opslag: opslagPaa(kilde, start) };
  });
}));
