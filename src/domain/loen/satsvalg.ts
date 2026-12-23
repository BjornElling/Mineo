/**
 * Satsfelterne for en offentligt ansat: listerne over pension, fritvalg og ferieydelse, hvad de viser, og forklaringen under
 * dem.
 *
 * Alle procenter kommer fra det samme opslag som beregningen ({@link resolveYdelserForSag}). Pensionslisten viser derfor satsen
 * efter fritvalgsvalget og omvendt, uden at det ene valg ændrer det andet.
 */

import { fritvalgsforvalgPaa, type Fritvalgsvalg, type Regelsaet, type Satsgruppe } from '../../data/offentligeLoenregler';
import { OFFENTLIGE_LOENREGLER } from '../../data/offentligeLoenreglerRegister';
import type { JaNej } from '../../schemas/formSchemas';
import type { ISODateString } from '../../types/branded';
import { LOEN_PAA_HELLIGDAGE } from '../../types/loen';
import { formatIsoDateLong } from '../../utils/dateFormatting';
import { getDayAfterIso, getDayBeforeIso } from '../../utils/isoDateHelpers';
import { roundByMethod } from '../../utils/rounding';
import { erFeriegodtgoerelseMedSjetteFerieuge } from './ferieydelse';
import { ANDEN_SATS, resolveFerieform, type GaeldendeYdelse, type Satsmangel } from './kl/klRegelsaetOpslag';
import { erFeriesatsBrugerens } from './loenpakkeregler';
import { loenPctTekst, navnISaetning } from './offentligeLoentekster';
import {
  fritvalgPctFraYdelser,
  pensionPctFraYdelser,
  resolveOffentligeSkaeringsdatoer,
  resolveOffentligtRegelsaet,
  resolveYdelserForSag,
  type OffentligLoenejer,
} from './offentligeYdelserForSag';

export type Satsfelt = 'pension' | 'fritvalg' | 'ferieydelse';
export type Satsmulighed = Readonly<{ vaerdi: string; tekst: string }>;

/** `info` er forklaringen bag feltets info-ikon; `noter` står under feltet. */
export type Satsfeltvisning = Readonly<{ info?: string }> & (
  | Readonly<{
    slags: 'liste';
    muligheder: readonly Satsmulighed[];
    /** Det gemte valg eller overenskomstens forvalg. `undefined`, når brugeren skal vælge. */
    vist: string | undefined;
    /** Skriver brugeren selv satsen? Så vises procentfeltet ved siden af listen. */
    visProcentfelt: boolean;
    noter: readonly string[];
  }>
  | Readonly<{ slags: 'aabent'; noter: readonly string[] }>
  /** Satsen følger af reglerne. `pct` er `undefined`, når den ikke kendes på datoen. */
  | Readonly<{ slags: 'laast'; pct: number | undefined; forklaring: string }>
);

export type OffentligeSatsfelter = Readonly<Record<Satsfelt | 'shSo', Satsfeltvisning>>;

const PENSION_ER_HELE_BIDRAGET = 'Angiv hele pensionsbidraget, også den del, der på lønsedlen kan stå som eget bidrag.';
const STIGNING_ANGIVES_MANUELT = 'Er bidraget steget undervejs, kan stigningen angives med lønudviklingen «Manuelt angivet».';
const SAMME_SATS_ALTID = 'Satsen er den samme i alle perioder.';

/** Brugerens egen pensionssats. */
const egenPension = ({ harLoenudvikling }: Satsfeltkontekst): Readonly<{ info: string; noter: readonly string[] }> => ({
  info: harLoenudvikling ? `${PENSION_ER_HELE_BIDRAGET}\n${STIGNING_ANGIVES_MANUELT}` : PENSION_ER_HELE_BIDRAGET,
  noter: [SAMME_SATS_ALTID],
});

const mulighedstekst = (betegnelse: string, pct: number | undefined, dato: ISODateString | undefined): string => {
  if (pct !== undefined) return `${loenPctTekst(pct)} – ${navnISaetning(betegnelse)}`;
  return dato === undefined ? betegnelse : `${betegnelse} (ingen sats på datoen)`;
};

/** Ferietillægget vælges efter procenten, og faggrupperne er forklaringen. */
const feriemulighedstekst = (betegnelse: string, pct: number | undefined, dato: ISODateString | undefined): string =>
  pct === undefined ? mulighedstekst(betegnelse, pct, dato) : `${loenPctTekst(pct)} (${navnISaetning(betegnelse)})`;

const sumPct = (ydelser: readonly GaeldendeYdelse[], arter: readonly GaeldendeYdelse['art'][]): number =>
  roundByMethod(ydelser.filter(({ art }) => arter.includes(art)).reduce((sum, { pct }) => sum + pct, 0), 6, 'halfAwayFromZero');

const FELTETS_SATS: Readonly<Record<Satsfelt, (ydelser: readonly GaeldendeYdelse[]) => number>> = {
  pension: pensionPctFraYdelser,
  // Et midlertidigt løntillæg er ikke et valg og står kun i oversigten.
  fritvalg: (ydelser) => roundByMethod(
    fritvalgPctFraYdelser(ydelser) - sumPct(ydelser, ['midlertidigtLoentillaeg']), 6, 'halfAwayFromZero',
  ),
  ferieydelse: (ydelser) => sumPct(ydelser, ['feriegodtgoerelse', 'saerligFeriegodtgoerelse']),
};

/** Feltets sats på datoen. `undefined`, når den ikke kan fastslås. */
const satsPaa = (felt: Satsfelt, ejer: OffentligLoenejer, svar: JaNej, dato: ISODateString | undefined): number | undefined => {
  const opslag = dato === undefined ? null : resolveYdelserForSag(ejer, dato, 'ferietillaeg', svar);
  if (opslag === null) return undefined;
  if (opslag.status === 'ok') return FELTETS_SATS[felt](opslag.ydelser);
  const mangler = (sats: Satsmangel['felt']): boolean => opslag.mangler.some((mangel) => mangel.felt === sats);
  if (mangler(felt) || mangler('regler')) return undefined;
  return FELTETS_SATS[felt](opslag.kendteYdelser);
};

export type Satsfeltkontekst = Readonly<{
  /** Datoen, satserne gælder på. Uden en dato viser listen kun gruppernes navne. */
  dato: ISODateString | undefined;
  /** Sagens sidste dag. Ændringer frem til den nævnes under feltet. */
  til: ISODateString | undefined;
  svar: JaNej;
  /** Har fladen feltet «Lønudvikling», hvor en stigning kan angives? Det har Årsløn ikke. */
  harLoenudvikling: boolean;
}>;

const aendringer = (
  felt: Satsfelt,
  ejer: OffentligLoenejer,
  { dato, til, svar }: Satsfeltkontekst,
): readonly string[] => {
  if (dato === undefined || til === undefined || til <= dato) return [];
  return resolveOffentligeSkaeringsdatoer(ejer, dato, til).flatMap((skift) => {
    const foer = satsPaa(felt, ejer, svar, getDayBeforeIso(skift));
    const efter = satsPaa(felt, ejer, svar, skift);
    if (foer === undefined || efter === undefined || foer === efter) return [];
    if (efter === 0) return [`Ophører ${formatIsoDateLong(getDayBeforeIso(skift))}`];
    return [`${efter > foer ? 'Stiger' : 'Falder'} til ${loenPctTekst(efter)} den ${formatIsoDateLong(skift)}`];
  });
};

const pensionsfelt = (ejer: OffentligLoenejer, kontekst: Satsfeltkontekst, grupper: readonly Satsgruppe[], forvalgt: string | undefined): Satsfeltvisning => {
  const satsFor = (valg: string): number | undefined =>
    satsPaa('pension', { ...ejer, pensionSatsvalg: valg }, kontekst.svar, kontekst.dato);
  const valgt = ejer.pensionSatsvalg ?? forvalgt;
  const vist = valgt === ANDEN_SATS || grupper.some(({ id }) => id === valgt) ? valgt : undefined;
  const erAndenSats = vist === ANDEN_SATS;
  // Før overenskomstens første kendte sats skriver brugeren den selv, når der ikke er valgt en anden gruppe.
  const foerSatserne = ejer.pensionSatsvalg === undefined && vist !== undefined && kontekst.dato !== undefined
    && satsFor(vist) === undefined;
  return {
    slags: 'liste',
    muligheder: [
      ...grupper.map(({ id, betegnelse }) => ({ vaerdi: id, tekst: mulighedstekst(betegnelse, satsFor(id), kontekst.dato) })),
      { vaerdi: ANDEN_SATS, tekst: 'Anden sats' },
    ],
    vist,
    visProcentfelt: erAndenSats || foerSatserne,
    ...(erAndenSats
      ? egenPension(kontekst)
      : { noter: aendringer('pension', ejer, kontekst), ...(foerSatserne ? { info: PENSION_ER_HELE_BIDRAGET } : {}) }),
  };
};

const FRITVALG_TEKST: Readonly<Record<Fritvalgsvalg, string>> = { gaarTilPension: 'Går til pension', udbetalesSomLoen: 'Udbetales som løn' };

const INTET_FRITVALG: Satsfeltvisning = {
  slags: 'laast', pct: 0, forklaring: 'Hele pensionsbidraget går til pension. Der er intet frit valg med den valgte pensionssats.',
};

type Fritvalgsliste = Exclude<NonNullable<Regelsaet['fritvalg']>, Readonly<{ slags: 'egenSats' }>>;

const fritvalgsfelt = (ejer: OffentligLoenejer, kontekst: Satsfeltkontekst, fritvalg: Fritvalgsliste): Satsfeltvisning => {
  const { slags } = fritvalg;
  const forvalg = fritvalgsforvalgPaa(fritvalg, kontekst.dato);
  const satsFor = (valg: Fritvalgsvalg): number | undefined => {
    // Den del af pensionen, der udbetales, kan ikke siges, før pensionen er kendt.
    if (slags === 'pensionOverTaerskel' && valg === 'udbetalesSomLoen'
      && satsPaa('pension', ejer, kontekst.svar, kontekst.dato) === undefined) return undefined;
    return satsPaa('fritvalg', { ...ejer, fritvalgSatsvalg: valg }, kontekst.svar, kontekst.dato);
  };
  const vist = ejer.fritvalgSatsvalg ?? forvalg;
  const andet = forvalg === 'gaarTilPension' ? 'udbetalesSomLoen' : 'gaarTilPension';
  return {
    slags: 'liste',
    muligheder: ([forvalg, andet] as const).map((valg) => ({
      vaerdi: valg, tekst: mulighedstekst(FRITVALG_TEKST[valg], satsFor(valg), undefined),
    })),
    vist,
    // Som pensionen: før tillæggets første kendte sats skriver brugeren den selv.
    visProcentfelt: slags === 'tillaeg' && ejer.fritvalgSatsvalg === undefined && kontekst.dato !== undefined
      && satsFor(vist) === undefined,
    noter: aendringer('fritvalg', ejer, kontekst),
  };
};

const feriefelt = (ejer: OffentligLoenejer, kontekst: Satsfeltkontekst): Satsfeltvisning => {
  const regelsaet = resolveOffentligtRegelsaet(ejer);
  if (regelsaet === undefined) throw new Error('Listen over ferieydelser findes kun for offentligt ansatte');
  const { ferieydelsesgrupper, fritvalgsordning } = OFFENTLIGE_LOENREGLER.omraader[regelsaet.omraade];
  const ferieform = resolveFerieform({ ansaettelsesform: ejer.ansaettelsesform, fuldLoenUnderFerie: kontekst.svar });
  const grupper: readonly Satsgruppe[] = ferieydelsesgrupper[ferieform];
  const erValgt = grupper.some(({ id }) => id === ejer.ferietillaegSatsvalg);
  const erAndenSats = erFeriesatsBrugerens(ejer);
  const kendesFraAndenAnsaettelsesform = Object.values(ferieydelsesgrupper)
    .some((liste) => liste.some(({ id }) => id === ejer.ferietillaegSatsvalg));
  const forvalgt = ejer.ferietillaegSatsvalg === undefined || kendesFraAndenAnsaettelsesform
    ? regelsaet.forhaandsvalgtFerieydelsesgruppe?.[ferieform]
    : undefined;
  return {
    slags: 'liste',
    muligheder: [
      ...grupper.map(({ id, betegnelse }) => ({
        vaerdi: id,
        tekst: feriemulighedstekst(
          betegnelse,
          satsPaa('ferieydelse', { ...ejer, ferietillaegSatsvalg: id }, kontekst.svar, kontekst.dato),
          kontekst.dato,
        ),
      })),
      // Kun en sag, der allerede har sin egen sats, viser den.
      ...(erAndenSats ? [{
        vaerdi: ANDEN_SATS,
        tekst: ejer.feriePct === undefined ? 'Angivet i sagen' : `${loenPctTekst(ejer.feriePct)} (angivet i sagen)`,
      }] : []),
    ],
    vist: erAndenSats ? ANDEN_SATS : erValgt ? ejer.ferietillaegSatsvalg : forvalgt,
    visProcentfelt: erAndenSats,
    noter: erAndenSats
      ? [`Satsen er den samme i alle perioder til og med ${formatIsoDateLong(getDayBeforeIso(fritvalgsordning.fraOgMed))}.`]
      : aendringer('ferieydelse', ejer, kontekst),
  };
};

/**
 * Søgnehelligdagsbetaling hører ikke til offentlige ansættelser. Feltet er låst på 0 %, indtil «Løn på helligdage» siger noget
 * andet, men en sats, der allerede er skrevet, kan altid rettes.
 */
const shSoFelt = (ejer: OffentligLoenejer, loenPaaHelligdage: string | undefined): Satsfeltvisning =>
  loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.ALMINDELIG && ejer.shSoPct === undefined
    ? {
      slags: 'laast',
      pct: 0,
      forklaring: 'Offentligt ansatte får almindelig løn på helligdage. Får skadelidte SH-udbetaling, vælges det ved «Løn på helligdage».',
    }
    : { slags: 'aabent', noter: [] };

/** Satsfelterne på datoen. `undefined`, når de private regler gælder, eller reglerne endnu ikke er valgt. */
export const resolveOffentligeSatsfelter = (
  ejer: OffentligLoenejer & Readonly<{ loenPaaHelligdage?: string | undefined }>,
  kontekst: Satsfeltkontekst,
): OffentligeSatsfelter | undefined => {
  const regelsaet = resolveOffentligtRegelsaet(ejer);
  if (regelsaet === undefined) return undefined;
  const { pension, fritvalg } = regelsaet;
  const { fritvalgsordning } = OFFENTLIGE_LOENREGLER.omraader[regelsaet.omraade];
  const ordningenGaelder = kontekst.dato !== undefined && kontekst.dato >= fritvalgsordning.fraOgMed;
  const efterOrdningen = (felt: Satsfelt): Satsfeltvisning => ({
    slags: 'laast',
    pct: satsPaa(felt, ejer, kontekst.svar, kontekst.dato),
    forklaring: `Fra ${formatIsoDateLong(fritvalgsordning.fraOgMed)} følger satsen af overenskomsternes fritvalgsordning.`,
  });
  return {
    pension: pension.slags === 'egenSats'
      ? { slags: 'aabent', ...egenPension(kontekst) }
      : pensionsfelt(
        ejer,
        kontekst,
        pension.grupper.filter(({ kunMaanedsloennede }) => !kunMaanedsloennede || ejer.ansaettelsesform !== 'Timelønnet'),
        pension.forvalgt,
      ),
    fritvalg: ordningenGaelder
      ? efterOrdningen('fritvalg')
      : fritvalg === undefined
        ? INTET_FRITVALG
        : fritvalg.slags === 'egenSats'
          ? { slags: 'aabent', noter: [] }
          : fritvalgsfelt(ejer, kontekst, fritvalg),
    ferieydelse: ordningenGaelder ? efterOrdningen('ferieydelse') : feriefelt(ejer, kontekst),
    shSo: shSoFelt(ejer, ejer.loenPaaHelligdage),
  };
};

/** Store Bededagstillægget vises låst for offentligt ansatte. */
export const resolveOffentligStoreBededagForklaring = (ejer: OffentligLoenejer, svar: JaNej): string | undefined => {
  const regelsaet = resolveOffentligtRegelsaet(ejer);
  if (regelsaet === undefined) return undefined;
  const { storeBededag, fritvalgsordning } = OFFENTLIGE_LOENREGLER.omraader[regelsaet.omraade];
  const { trin: [foerste], ophoer } = storeBededag[svar === 'Ja' ? 'loenUnderFerie' : 'feriegodtgoerelseEfterValg'];
  const afloeser = getDayAfterIso(ophoer.sidsteDag) === fritvalgsordning.fraOgMed
    ? 'Derefter afløses det af fritvalgsbidraget.'
    : 'Derefter indgår det i den særlige feriegodtgørelse.';
  return `Gives kun fra ${formatIsoDateLong(foerste.fraOgMed)} til ${formatIsoDateLong(ophoer.sidsteDag)}. ${afloeser}`;
};

/** Timelønnedes feriegodtgørelse er højere end grundsatsen, hvor alle har ret til 6. ferieuge. */
export const resolveTimeloennetFeriesatsAdvarsel = (ejer: OffentligLoenejer, feriePct: number | undefined): string | undefined => {
  const regelsaet = resolveOffentligtRegelsaet(ejer);
  if (regelsaet === undefined || ejer.ansaettelsesform !== 'Timelønnet' || feriePct === undefined
    || OFFENTLIGE_LOENREGLER.omraader[regelsaet.omraade].sjetteFerieugeForTimeloennede !== 'alle'
    || erFeriegodtgoerelseMedSjetteFerieuge(feriePct)) return undefined;
  const ansatte = regelsaet.omraade === 'Kommune' ? 'kommunalt ansatte' : 'regionalt ansatte';
  return `Timelønnede ${ansatte} får også betaling for 6. ferieuge og en forhøjelse. Kontrollér, om `
    + `${loenPctTekst(feriePct)} er den samlede feriegodtgørelse`;
};
