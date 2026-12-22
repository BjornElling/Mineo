/**
 * Hvilke ydelser består en offentligt ansats lønpakke af på en bestemt dag?
 *
 * Opslaget omsætter regelsæt, valg og dato til en liste af ydelser med sats og grundlag. Al viden om datoer og
 * ansættelsesformer ligger her og i dataene; `klLoenpakke.ts` regner kun.
 *
 * Kan en sats ikke fastslås, er resultatet `mangler` med en forklaring. Der falder aldrig et 0 eller en anden gruppes sats
 * ud af et opslag, der ikke lykkedes.
 */

import { z } from 'zod';
import type { Ansaettelsesform, JaNej } from '../../../schemas/formSchemas';
import type { ISODateString } from '../../../types/branded';
import { OFFENTLIGE_LOENREGLER } from '../../../data/offentligeLoenreglerRegister';
import {
  fritvalgsforvalgPaa,
  medGruppensRegler,
  slaaSatsOp,
  type Ferieform,
  type Fritvalgsvalg,
  type Kilde,
  type NonEmpty,
  type OffentligtOmraade,
  type Pensionsgruppe,
  type Regelsaet,
  type Satsgruppe,
  type Satsserie,
} from '../../../data/offentligeLoenregler';
import { getDayAfterIso, sortIsoDates } from '../../../utils/isoDateHelpers';
import { roundByMethod } from '../../../utils/rounding';
import {
  erFeriegodtgoerelseMedSjetteFerieuge,
  GRUNDSATS_UDEN_LOEN_UNDER_FERIE_PCT,
  opdelFeriegodtgoerelse,
  type Loenpakke,
} from '../ferieydelse';

/**
 * Lønnens dele. De to første er indtastet; resten opstår, når pension og fritvalg er beregnet. `arbejdsgiverbidrag` er de
 * to tredjedele af pensionen, som egetbidraget ikke omfatter.
 */
export type Loendel =
  | 'pensionsgivende'
  | 'ikkePensionsgivende'
  | 'udbetaltFritvalg'
  | 'egetbidrag'
  | 'arbejdsgiverbidrag';
type IndtastetLoendel = Extract<Loendel, 'pensionsgivende' | 'ikkePensionsgivende'>;

export type Satsdel = Readonly<{ betegnelse: string; pct: number; kilde?: Kilde }>;

type YdelseBase = Readonly<{ betegnelse: string; pct: number; dele: NonEmpty<Satsdel> }>;

/**
 * Pension og fritvalg er selv en del af de øvrige ydelsers grundlag. De kan derfor kun beregnes af den indtastede løn, og
 * ingen ydelse kan komme til at indgå i sit eget grundlag.
 */
export type Grundydelse = YdelseBase & Readonly<{ grundlag: NonEmpty<IndtastetLoendel> }> & (
  | Readonly<{
    art: 'pension';
    /** Den del af satsen, den ansatte har valgt at få som løn. En fordeling af pensionen; totalen er den samme. */
    udbetalesSomLoenPct: number;
  }>
  | Readonly<{ art: 'pensionAfArbejdstidstillaeg' | 'fritvalgstillaeg' | 'midlertidigtLoentillaeg' }>
);
export type AfledtYdelse = YdelseBase & Readonly<{
  art: 'saerligFeriegodtgoerelse' | 'feriegodtgoerelse' | 'storeBededag' | 'fritvalgsbidrag' | 'aarligtFritvalgsbidrag' | 'shSo';
  grundlag: NonEmpty<Loendel>;
  udenLoenUnderFerie: boolean;
}>;
export type GaeldendeYdelse = Grundydelse | AfledtYdelse;

const mindstEn = <T extends z.ZodType>(schema: T) => z.tuple([schema], schema);

const kildeSchema: z.ZodType<Kilde> = z.union([
  z.object({
    dokument: z.string(), sted: z.string(), link: z.string(),
    status: z.enum(['faerdigTekst', 'kopi', 'forlig', 'ikkeEntydigt']),
  }).strict(),
  z.object({ dokument: z.string(), sted: z.string(), status: z.literal('ikkeGenkontrolleret') }).strict(),
]);
const ydelseBase = {
  betegnelse: z.string(),
  pct: z.number().finite(),
  dele: mindstEn(z.object({ betegnelse: z.string(), pct: z.number().finite(), kilde: kildeSchema.optional() }).strict()),
};
const indtastetGrundlag = mindstEn(z.enum(['pensionsgivende', 'ikkePensionsgivende']));
/** Ydelserne, som reguleringsbeviset bærer dem. */
export const gaeldendeYdelserSchema: z.ZodType<readonly GaeldendeYdelse[]> = z.array(z.union([
  z.object({
    ...ydelseBase, art: z.literal('pension'), grundlag: indtastetGrundlag, udbetalesSomLoenPct: z.number().finite(),
  }).strict(),
  z.object({
    ...ydelseBase,
    art: z.enum(['pensionAfArbejdstidstillaeg', 'fritvalgstillaeg', 'midlertidigtLoentillaeg']),
    grundlag: indtastetGrundlag,
  }).strict(),
  z.object({
    ...ydelseBase,
    art: z.enum(['saerligFeriegodtgoerelse', 'feriegodtgoerelse', 'storeBededag', 'fritvalgsbidrag', 'aarligtFritvalgsbidrag', 'shSo']),
    grundlag: mindstEn(z.enum(['pensionsgivende', 'ikkePensionsgivende', 'udbetaltFritvalg', 'egetbidrag', 'arbejdsgiverbidrag'])),
    udenLoenUnderFerie: z.boolean(),
  }).strict(),
]));

/** Værdien af et satsvalg, når brugeren selv skriver satsen. Alle andre værdier er id'et på en satsgruppe. */
export const ANDEN_SATS = 'andenSats';

/** Et satsvalg, som det står i sagen: gruppens id eller «Anden sats», og procenten fra det tilhørende felt. */
export type Satsvalg = Readonly<{ valgt?: string; egenSats?: number }>;

export type Ydelsesforhold = Readonly<{
  ferieform: Ferieform;
  /** «Feriegodtgørelse» under sygemelding og ved opgørelse i arbejdsdage; ellers «ferietillæg». */
  loenpakke: Loenpakke;
  retTilSjetteFerieuge?: JaNej;
  pension?: Satsvalg;
  ferieydelse?: Satsvalg;
  fritvalgsvalg?: Fritvalgsvalg;
  /**
   * Brugerens egen sats. Den bruges, hvor regelsættet overlader satsen til brugeren, og før overenskomstens første kendte
   * sats, når sagen intet valg har. Det samme gælder pensionen.
   */
  fritvalgPct?: number;
  /** Søgnehelligdagsbetaling, som brugeren selv har skrevet. Ingen af regelsættene giver den. */
  shSoPct?: number;
  /** En regulering, der kun måler ændringen mellem to datoer, bruger den første kendte sats på dagene før den. */
  maalerKunStigningen?: true | undefined;
  /** Er der ingen ikke-pensionsgivende løn, er en ukendt sats for pension af arbejdstidstillæg uden betydning. */
  udenIkkePensionsgivendeLoen?: boolean;
}>;

/** `arbejdstidstillaeg` er pensionen af den ikke-pensionsgivende løn. Satsen har intet felt og påvirker ikke de øvrige. */
export type Satsmangel = Readonly<{
  felt: 'pension' | 'fritvalg' | 'ferieydelse' | 'arbejdstidstillaeg' | 'regler';
  aarsag: 'ikkeValgt' | 'ukendtGruppe' | 'foerSatserne' | 'uafklaret' | 'ophoert';
  forklaring: string;
  /** Første dag, satsen er kendt, når datoen ligger før. */
  foersteDag?: ISODateString;
}>;

export type Ydelsesopslag =
  | Readonly<{ status: 'ok'; ydelser: readonly GaeldendeYdelse[] }>
  /** `kendteYdelser` er kun til at vise de felter, der er sikre. En lønpakke må ikke beregnes af dem. */
  | Readonly<{ status: 'mangler'; mangler: NonEmpty<Satsmangel>; kendteYdelser: readonly GaeldendeYdelse[] }>;

/** Procenter lægges sammen uden binær støj: 0,45 + 12,5 er 12,95. */
const sum = (dele: readonly Satsdel[]): number =>
  roundByMethod(dele.reduce((total, { pct }) => total + pct, 0), 6, 'halfAwayFromZero');

const BREDT_GRUNDLAG = ['pensionsgivende', 'ikkePensionsgivende', 'udbetaltFritvalg', 'egetbidrag'] as const;
const AL_LOEN = ['pensionsgivende', 'ikkePensionsgivende'] as const;
const FRITVALGSBIDRAG_GRUNDLAG = ['pensionsgivende', 'ikkePensionsgivende', 'egetbidrag'] as const;
const SAEDVANLIG_LOEN_MED_PENSION = [...BREDT_GRUNDLAG, 'arbejdsgiverbidrag'] as const;

export const resolveFerieform = (felter: Readonly<{
  ansaettelsesform?: Ansaettelsesform | undefined;
  fuldLoenUnderFerie?: JaNej | undefined;
}>): Ferieform => {
  if (felter.ansaettelsesform === 'Timelønnet') return 'timeloennet';
  return felter.fuldLoenUnderFerie === 'Ja' ? 'loenUnderFerie' : 'feriegodtgoerelseEfterValg';
};

/**
 * Retten til 6. ferieuge, og om brugeren spørges om den. Timelønnede i kommuner og regioner har altid ret. I staten kræver
 * ugen ret til fuld løn under sygdom, så timelønnede begynder med Nej. Månedslønnede begynder med Ja.
 */
export const resolveOffentligSjetteFerieuge = (
  omraade: OffentligtOmraade,
  ferieform: Ferieform,
  svar: JaNej | undefined,
): Readonly<{ ret: JaNej; spoerges: boolean }> => {
  if (ferieform !== 'timeloennet') return { ret: svar ?? 'Ja', spoerges: ferieform === 'loenUnderFerie' };
  return OFFENTLIGE_LOENREGLER.omraader[omraade].sjetteFerieugeForTimeloennede === 'alle'
    ? { ret: 'Ja', spoerges: false }
    : { ret: svar ?? 'Nej', spoerges: true };
};

export const resolveOffentligeYdelser = (
  overenskomst: Regelsaet,
  dato: ISODateString,
  forhold: Ydelsesforhold,
): Ydelsesopslag => {
  const { ferieform } = forhold;
  const regelsaet = medGruppensRegler(overenskomst, forhold.pension?.valgt, ferieform === 'timeloennet');
  const omraade = OFFENTLIGE_LOENREGLER.omraader[regelsaet.omraade];
  const { fritvalgsordning } = omraade;
  const ordningenGaelder = dato >= fritvalgsordning.fraOgMed;
  const mangler: Satsmangel[] = [];
  const ydelser: GaeldendeYdelse[] = [];

  const mangel = (post: Satsmangel): undefined => {
    mangler.push(post);
    return undefined;
  };

  /** Ydelsen findes på datoen, så en ukendt sats er en mangel. */
  const kraevSats = (serie: Satsserie, felt: Satsmangel['felt'], betegnelse: string): Satsdel | undefined => {
    const opslag = slaaSatsOp(serie, dato);
    if (opslag.status === 'kendt') return { betegnelse, pct: opslag.pct, kilde: opslag.kilde };
    if (opslag.status === 'uafklaret') return mangel({ felt, aarsag: 'uafklaret', forklaring: opslag.forklaring });
    if (opslag.status === 'ophoert') {
      return mangel({ felt, aarsag: 'ophoert', forklaring: `Satsen «${betegnelse}» er ophørt.` });
    }
    if (forhold.maalerKunStigningen) {
      const foerste = serie.trin.find((trin) => 'pct' in trin);
      if (foerste) return { betegnelse, pct: foerste.pct, kilde: foerste.kilde };
    }
    return mangel({
      felt,
      aarsag: 'foerSatserne',
      forklaring: `Satsen «${betegnelse}» kendes ikke så langt tilbage.`,
      foersteDag: opslag.foersteDag,
    });
  };

  /** Ydelsen er indført på seriens første dag. Før den og efter ophøret findes ydelsen ikke, og det er ikke en mangel. */
  const satsHvisYdelsenFindes = (serie: Satsserie, betegnelse: string): Satsdel | undefined => {
    const { status } = slaaSatsOp(serie, dato);
    return status === 'foerSatserne' || status === 'ophoert' ? undefined : kraevSats(serie, 'regler', betegnelse);
  };

  const forFerieform = <T extends Readonly<{ ferieformer: readonly Ferieform[] }>>(liste: readonly T[] | undefined): T | undefined =>
    liste?.find(({ ferieformer }) => ferieformer.includes(ferieform));

  // ---- Pension og fritvalg ----

  const valgtPension = (): Satsdel | undefined => {
    const { pension } = regelsaet;
    const valg = forhold.pension ?? {};
    if (pension.slags === 'egenSats' || valg.valgt === ANDEN_SATS) {
      return valg.egenSats === undefined
        ? mangel({ felt: 'pension', aarsag: 'ikkeValgt', forklaring: 'Pensionssatsen er ikke angivet.' })
        : { betegnelse: 'Pension', pct: valg.egenSats };
    }
    const id = valg.valgt ?? pension.forvalgt;
    if (id === undefined) return mangel({ felt: 'pension', aarsag: 'ikkeValgt', forklaring: 'Pensionssatsen er ikke valgt.' });
    const gruppe = pension.grupper.find((kandidat) => kandidat.id === id);
    if (gruppe === undefined) {
      return mangel({ felt: 'pension', aarsag: 'ukendtGruppe', forklaring: 'Den valgte pensionssats hører ikke til overenskomsten.' });
    }
    if (gruppe.kunMaanedsloennede && ferieform === 'timeloennet') {
      return mangel({ felt: 'pension', aarsag: 'ukendtGruppe', forklaring: 'Den valgte pensionssats gælder kun månedslønnede.' });
    }
    if (valg.valgt === undefined && valg.egenSats !== undefined && slaaSatsOp(gruppe.serie, dato).status === 'foerSatserne') {
      return { betegnelse: 'Pension', pct: valg.egenSats };
    }
    return kraevSats(gruppe.serie, 'pension', gruppe.betegnelse);
  };

  const pension = valgtPension();
  const { fritvalg } = regelsaet;
  let udbetalesSomLoenPct = 0;
  let fritvalgstillaeg: Satsdel | undefined;
  let fritvalgTilPension: Satsdel | undefined;
  // Fra fritvalgsordningens første dag er de tidligere valg udløbet, og hele pensionsbidraget går til pension.
  if (fritvalg && !ordningenGaelder) {
    if (fritvalg.slags === 'egenSats') {
      // Et tomt felt er intet fritvalg: Mange har ikke noget, og det er ikke en sats, programmet kan savne.
      if (forhold.fritvalgPct) fritvalgstillaeg = { betegnelse: 'Fritvalgstillæg', pct: forhold.fritvalgPct };
    } else {
      const valg = forhold.fritvalgsvalg ?? fritvalgsforvalgPaa(fritvalg, dato);
      if (fritvalg.slags === 'tillaeg') {
        const brugerensEgen = forhold.fritvalgsvalg === undefined && forhold.fritvalgPct !== undefined
          && slaaSatsOp(fritvalg.serie, dato).status === 'foerSatserne';
        const tillaeg = brugerensEgen
          ? { betegnelse: 'Fritvalgstillæg', pct: forhold.fritvalgPct ?? 0 }
          : kraevSats(fritvalg.serie, 'fritvalg', 'Fritvalgstillæg');
        if (valg === 'udbetalesSomLoen') fritvalgstillaeg = tillaeg;
        else fritvalgTilPension = tillaeg;
      } else if (valg === 'udbetalesSomLoen') {
        // Udbetalingen ændrer kun fordelingen. Har brugeren ikke bedt om den, må en ukendt grænse ikke spærre beregningen.
        const erForvalgUdenGraense = forhold.fritvalgsvalg === undefined && !forhold.maalerKunStigningen
          && slaaSatsOp(fritvalg.taerskel, dato).status === 'foerSatserne';
        const erFoerValgetFindes = fritvalg.indfoert !== undefined && dato < fritvalg.indfoert;
        const taerskel = erForvalgUdenGraense || erFoerValgetFindes
          ? undefined
          : kraevSats(fritvalg.taerskel, 'fritvalg', 'Grænsen for pension udbetalt som løn');
        if (pension && taerskel) udbetalesSomLoenPct = Math.max(0, roundByMethod(pension.pct - taerskel.pct, 6, 'halfAwayFromZero'));
      }
    }
  }
  if (pension) {
    const dele: NonEmpty<Satsdel> = fritvalgTilPension ? [pension, fritvalgTilPension] : [pension];
    ydelser.push({ art: 'pension', betegnelse: 'Pension', pct: sum(dele), dele, grundlag: ['pensionsgivende'], udbetalesSomLoenPct });
  }
  const { pensionAfArbejdstidstillaeg } = regelsaet;
  // Tillæggene er kun pensionsgivende for den, der er omfattet af pensionsordningen.
  if (pensionAfArbejdstidstillaeg?.ferieformer.includes(ferieform) && pension?.pct !== 0) {
    const { serie } = pensionAfArbejdstidstillaeg;
    const erUdenBetydning = forhold.udenIkkePensionsgivendeLoen === true && slaaSatsOp(serie, dato).status !== 'kendt';
    const sats = erUdenBetydning ? undefined : kraevSats(serie, 'arbejdstidstillaeg', 'Pension af arbejdstidstillæg');
    if (sats) ydelser.push({ art: 'pensionAfArbejdstidstillaeg', betegnelse: sats.betegnelse, pct: sats.pct, dele: [sats], grundlag: ['ikkePensionsgivende'] });
  }
  if (fritvalgstillaeg && fritvalgstillaeg.pct !== 0) {
    ydelser.push({ art: 'fritvalgstillaeg', betegnelse: 'Fritvalgstillæg', pct: fritvalgstillaeg.pct, dele: [fritvalgstillaeg], grundlag: ['pensionsgivende'] });
  }
  const midlertidigt = forFerieform(regelsaet.midlertidigtLoentillaeg);
  const midlertidigSats = midlertidigt && satsHvisYdelsenFindes(midlertidigt.serie, 'Midlertidigt løntillæg');
  if (midlertidigSats) {
    ydelser.push({ art: 'midlertidigtLoentillaeg', betegnelse: midlertidigSats.betegnelse, pct: midlertidigSats.pct, dele: [midlertidigSats], grundlag: ['pensionsgivende'] });
  }

  // ---- Ferieydelser og fritvalgsbidrag ----

  const tilfoej = (
    art: AfledtYdelse['art'],
    betegnelse: string,
    grundlag: NonEmpty<Loendel>,
    dele: readonly Satsdel[],
    udenLoenUnderFerie = false,
  ): void => {
    const [foerste, ...resten] = dele.filter(({ pct }) => pct !== 0);
    if (foerste === undefined) return;
    const brugte: NonEmpty<Satsdel> = [foerste, ...resten];
    ydelser.push({ art, betegnelse, pct: sum(brugte), dele: brugte, grundlag, udenLoenUnderFerie });
  };

  const ferieydelsesgruppe = (): Satsgruppe | 'egenSats' | undefined => {
    const valg = forhold.ferieydelse ?? {};
    const grupper: readonly Satsgruppe[] = omraade.ferieydelsesgrupper[ferieform];
    // En gemt sats uden et valg er brugerens egen. Den må ikke afløses af en gruppe, brugeren ikke har set.
    if (valg.valgt === ANDEN_SATS || (valg.valgt === undefined && valg.egenSats !== undefined)) {
      return valg.egenSats === undefined
        ? mangel({ felt: 'ferieydelse', aarsag: 'ikkeValgt', forklaring: 'Satsen er ikke angivet.' })
        : 'egenSats';
    }
    const valgt = grupper.find(({ id }) => id === valg.valgt);
    if (valgt) return valgt;
    const kendesFraAndenAnsaettelsesform = Object.values(omraade.ferieydelsesgrupper)
      .some((liste) => liste.some(({ id }) => id === valg.valgt));
    if (valg.valgt !== undefined && !kendesFraAndenAnsaettelsesform) {
      return mangel({ felt: 'ferieydelse', aarsag: 'ukendtGruppe', forklaring: 'Den valgte sats findes ikke på området.' });
    }
    const forvalgt = regelsaet.forhaandsvalgtFerieydelsesgruppe?.[ferieform];
    return grupper.find(({ id }) => id === forvalgt)
      ?? mangel({ felt: 'ferieydelse', aarsag: 'ikkeValgt', forklaring: 'Satsen er ikke valgt.' });
  };
  const egenFeriesats: Satsdel = { betegnelse: 'Angivet sats', pct: forhold.ferieydelse?.egenSats ?? 0 };

  const harSjetteFerieuge = resolveOffentligSjetteFerieuge(regelsaet.omraade, ferieform, forhold.retTilSjetteFerieuge).ret === 'Ja';
  /** Rummer brugerens egen feriegodtgørelse allerede 6. ferieuge, lægges ugens afløser ikke oveni. */
  let egenSatsMedSjetteFerieuge = false;

  if (ordningenGaelder) {
    if (ferieform === 'loenUnderFerie') {
      if (forhold.loenpakke === 'feriegodtgoerelse') {
        mangel({
          felt: 'regler',
          aarsag: 'uafklaret',
          forklaring: 'Det er ikke afklaret, hvordan feriegodtgørelsen beregnes, når fritvalgsordningen er begyndt.',
        });
      }
    } else {
      tilfoej('feriegodtgoerelse', 'Feriegodtgørelse', BREDT_GRUNDLAG, [
        { betegnelse: 'Feriegodtgørelse', pct: GRUNDSATS_UDEN_LOEN_UNDER_FERIE_PCT[ferieform] },
      ], true);
    }
    const basis = kraevSats(fritvalgsordning.maanedligt[ferieform], 'regler', 'Månedligt fritvalgsbidrag');
    const supplementsserie = forFerieform(regelsaet.supplement)?.serie;
    const supplement = supplementsserie
      ? kraevSats(supplementsserie, 'regler', 'Overenskomstens supplement')
      : mangel({
        felt: 'regler',
        aarsag: 'uafklaret',
        forklaring: 'Overenskomstens supplement til fritvalgsbidraget kendes ikke.',
      });
    if (basis && supplement) {
      tilfoej('fritvalgsbidrag', 'Fritvalgsbidrag', FRITVALGSBIDRAG_GRUNDLAG, [basis, supplement], fritvalgsordning.udenLoenUnderFerie);
    }
  } else {
    const gruppe = ferieydelsesgruppe();
    const sats = gruppe === 'egenSats' ? egenFeriesats : gruppe && kraevSats(gruppe.serie, 'ferieydelse', gruppe.betegnelse);
    if (sats && ferieform === 'loenUnderFerie') {
      if (forhold.loenpakke === 'ferietillaeg') {
        tilfoej('saerligFeriegodtgoerelse', 'Særlig feriegodtgørelse (ferietillæg)', AL_LOEN, [sats]);
      } else {
        // Når optjeningen af 6. ferieuge er ophørt, erstattes dens del af grundsatsen af det årlige bidrag nedenfor.
        const sjetteFerieugeOptjenes = dato <= omraade.sjetteFerieuge.ophoer.sidsteDag;
        const { grundsats, forhoejelse } = opdelFeriegodtgoerelse(sats.pct, harSjetteFerieuge && sjetteFerieugeOptjenes ? 'Ja' : 'Nej');
        tilfoej('feriegodtgoerelse', 'Feriegodtgørelse', BREDT_GRUNDLAG, [{ betegnelse: 'Feriegodtgørelse', pct: grundsats }], true);
        tilfoej('saerligFeriegodtgoerelse', 'Forhøjelse af ferietillæg', AL_LOEN, [{ ...sats, pct: forhoejelse }]);
      }
    } else if (sats && ferieform !== 'loenUnderFerie') {
      egenSatsMedSjetteFerieuge = gruppe === 'egenSats' && erFeriegodtgoerelseMedSjetteFerieuge(sats.pct);
      // Brugerens egen sats er hele feriegodtgørelsen på lønsedlen, så 6. ferieuge lægges ikke oveni.
      const sjetteFerieuge = ferieform === 'timeloennet' && harSjetteFerieuge && gruppe !== 'egenSats'
        && slaaSatsOp(omraade.sjetteFerieuge, dato).status !== 'ophoert'
        ? kraevSats(omraade.sjetteFerieuge, 'ferieydelse', '6. ferieuge')
        : undefined;
      // Delene har samme grundlag og er én ydelse på lønsedlen. De afrundes derfor samlet.
      tilfoej('feriegodtgoerelse', 'Feriegodtgørelse', BREDT_GRUNDLAG, gruppe === 'egenSats' ? [sats] : [
        { betegnelse: 'Feriegodtgørelse', pct: GRUNDSATS_UDEN_LOEN_UNDER_FERIE_PCT[ferieform] },
        { ...sats, betegnelse: 'Forhøjelse' },
        ...(sjetteFerieuge ? [sjetteFerieuge] : []),
      ], true);
    }
  }

  if (harSjetteFerieuge && !egenSatsMedSjetteFerieuge) {
    const aarligt = satsHvisYdelsenFindes(fritvalgsordning.aarligt[ferieform], 'Årligt fritvalgsbidrag');
    if (aarligt) {
      tilfoej(
        'aarligtFritvalgsbidrag',
        'Årligt fritvalgsbidrag',
        ordningenGaelder ? FRITVALGSBIDRAG_GRUNDLAG : BREDT_GRUNDLAG,
        [aarligt],
        fritvalgsordning.udenLoenUnderFerie,
      );
    }
  }

  if (ferieform !== 'timeloennet') {
    const storeBededag = satsHvisYdelsenFindes(omraade.storeBededag, 'Store Bededagstillæg');
    if (storeBededag) tilfoej('storeBededag', 'Store Bededagstillæg', SAEDVANLIG_LOEN_MED_PENSION, [storeBededag]);
  }

  if (forhold.shSoPct) {
    tilfoej('shSo', 'Søgnehelligdagsbetaling', AL_LOEN, [{ betegnelse: 'Angivet sats', pct: forhold.shSoPct }]);
  }

  const [foersteMangel, ...flereMangler] = mangler;
  return foersteMangel
    ? { status: 'mangler', mangler: [foersteMangel, ...flereMangler], kendteYdelser: ydelser }
    : { status: 'ok', ydelser };
};

type Gruppeafhaengigt = NonNullable<Pensionsgruppe['egneRegler']>;

const serierI = ({ fritvalg, midlertidigtLoentillaeg, supplement }: Gruppeafhaengigt): readonly Satsserie[] => [
  ...(fritvalg?.slags === 'tillaeg' ? [fritvalg.serie] : []),
  ...(fritvalg?.slags === 'pensionOverTaerskel' ? [fritvalg.taerskel] : []),
  ...(midlertidigtLoentillaeg ?? []).map(({ serie }) => serie),
  ...(supplement ?? []).map(({ serie }) => serie),
];

const forvalgsskiftI = ({ fritvalg }: Gruppeafhaengigt): readonly ISODateString[] =>
  fritvalg?.slags === 'pensionOverTaerskel' && fritvalg.forvalgSkifter ? [fritvalg.forvalgSkifter.fraOgMed] : [];

/**
 * Hver dag, hvor en sats i regelsættet eller områdets fælles aftaler begynder eller er ophørt dagen før, eller hvor
 * overenskomstens standard for frit valg skifter. Alle pensionsgruppers egne regler er med.
 */
export const hentSkaeringsdatoer = (regelsaet: Regelsaet): readonly ISODateString[] => {
  const omraade = OFFENTLIGE_LOENREGLER.omraader[regelsaet.omraade];
  const { pension } = regelsaet;
  const grupper = pension.slags === 'satsgrupper' ? pension.grupper : [];
  const regler: readonly Gruppeafhaengigt[] = [regelsaet, ...grupper.flatMap(({ egneRegler }) => egneRegler ?? [])];
  const serier: Satsserie[] = [
    ...Object.values(omraade.ferieydelsesgrupper).flatMap((grupper) => grupper.map(({ serie }) => serie)),
    omraade.sjetteFerieuge,
    omraade.storeBededag,
    ...Object.values(omraade.fritvalgsordning.maanedligt),
    ...Object.values(omraade.fritvalgsordning.aarligt),
    ...grupper.flatMap(({ serie, timeloennet }) => (timeloennet ? [serie, timeloennet] : [serie])),
    ...regler.flatMap(serierI),
    ...(regelsaet.pensionAfArbejdstidstillaeg ? [regelsaet.pensionAfArbejdstidstillaeg.serie] : []),
  ];
  return sortIsoDates(new Set([
    ...regler.flatMap(forvalgsskiftI),
    ...serier.flatMap(({ trin, ophoer }) => [
      ...trin.map(({ fraOgMed }) => fraOgMed),
      ...(ophoer ? [getDayAfterIso(ophoer.sidsteDag)] : []),
    ]),
  ]));
};
