/**
 * Bindeleddet mellem sagens felter og de offentlige lønregler: Hvilke ydelser gælder for netop denne ansættelse på en dag?
 *
 * Lønrækker, årsløn, beregningsgrundlag, regulering og sygeferiegodtgørelse spørger alle her. Så kan forventet og faktisk løn
 * ikke komme til at følge hver sin regel.
 */

import { medGruppensRegler, type Regelsaet, type Satsgruppe } from '../../data/offentligeLoenregler';
import { OFFENTLIGE_LOENREGLER } from '../../data/offentligeLoenreglerRegister';
import type { Ansaettelsesform, JaNej, StandardLoenTableRow } from '../../schemas/formSchemas';
import { isoToDanish, type ISODateString } from '../../types/branded';
import { getDayAfterIso, getDayBeforeIso } from '../../utils/isoDateHelpers';
import { parseAmount } from '../../utils/numberParsing';
import { roundByMethod } from '../../utils/rounding';
import type { Loenpakke } from './ferieydelse';
import { resolveFerieYdelse } from './feriePctYdelse';
import {
  ANDEN_SATS,
  hentSkaeringsdatoer,
  resolveFerieform,
  resolveOffentligeYdelser,
  type GaeldendeYdelse,
  type Satsmangel,
  type Ydelsesforhold,
  type Ydelsesopslag,
} from './kl/klRegelsaetOpslag';
import { erFeriesatsBrugerens, erProcentfeltRelevant, resolveGaeldendeLoenregler, type Arbejdsgivervalg } from './loenpakkeregler';
import type { FormulaComponents } from './privatLoenpakke';

/** De af sagens felter, som de offentlige regler læser. */
export type OffentligLoenejer = Arbejdsgivervalg & Readonly<{
  ansaettelsesform?: Ansaettelsesform | undefined;
  fuldLoenUnderFerie?: JaNej | undefined;
  retTilSjetteFerieuge?: JaNej | undefined;
  pensionSatsvalg?: string | undefined;
  fritvalgSatsvalg?: Ydelsesforhold['fritvalgsvalg'];
  ferietillaegSatsvalg?: string | undefined;
  feriePct?: number | undefined;
  fritvalgPct?: number | undefined;
  pensionPct?: number | undefined;
  shSoPct?: number | undefined;
  /** Lønrækkerne, når ansættelsen har dem. Her læses kun, om der er ikke-pensionsgivende løn. */
  indtaegtsoplysningerTableData?: readonly Pick<StandardLoenTableRow, 'col4'>[] | undefined;
  /** Se {@link medReguleringssatser}. Er aldrig et felt i sagen. */
  maalerKunStigningen?: true;
}>;

/** Valgene, som pension og fritvalg afhænger af. */
export type OffentligeSatsvalg = Pick<OffentligLoenejer, 'ansaettelsesform' | 'pensionSatsvalg' | 'fritvalgSatsvalg'>;

/** Valgene, der afgør reglerne. `null`, når de private gælder; så er de uden betydning. */
export const resolveLoenregelfelter = (ejer: OffentligLoenejer): readonly unknown[] | null =>
  resolveOffentligtRegelsaet(ejer) === undefined ? null : [
    ejer.arbejdsgiver, ejer.offentligtOmraade, ejer.ansaettelsesform,
    ejer.pensionSatsvalg, ejer.fritvalgSatsvalg, ejer.ferietillaegSatsvalg,
  ];

/**
 * Regelsættet, som det gælder for ansættelsen, dvs. med den valgte pensionsgruppes egne regler ({@link medGruppensRegler}).
 * `undefined`, når de private regler gælder, eller valget ikke er truffet.
 */
export const resolveOffentligtRegelsaet = (
  valg: Arbejdsgivervalg & Pick<OffentligLoenejer, 'ansaettelsesform' | 'pensionSatsvalg'>,
): Regelsaet | undefined => {
  const regler = resolveGaeldendeLoenregler(valg);
  return regler.slags === 'offentlig'
    ? medGruppensRegler(regler.regelsaet, valg.pensionSatsvalg, valg.ansaettelsesform === 'Timelønnet')
    : undefined;
};

export const erOffentligtLoenreguleret = (valg: Arbejdsgivervalg): boolean => resolveOffentligtRegelsaet(valg) !== undefined;

/** Har overenskomsten sine egne løntrin? Så er det valgte trin blot det trin på KL's lønskala, der har samme grundløn. */
export const harEgneLoentrin = (overenskomstId: string | undefined): boolean =>
  resolveOffentligtRegelsaet({ harOverenskomst: true, overenskomstId })?.egneLoentrin === true;

/**
 * Hvad feriesatsen er:
 * - `Ja`: et ferietillæg, som omregnes efter lønpakken.
 * - `Nej`: en feriegodtgørelse, fordi der ikke er løn under ferie.
 * - `undefined`: brugerens egen sats i en tabel. Den omregnes ikke, og en tom celle er 0 %, som tabellen siger.
 */
export type Feriesatssvar = JaNej | undefined;

const EGEN_SATS = { slags: 'egenSats' } as const;

const skrevetFerieydelse = (
  ejer: OffentligLoenejer,
): Pick<Ydelsesforhold, 'ferieform' | 'loenpakke' | 'ferieydelse'> => {
  const sats = ejer.feriePct ?? 0;
  const ferieydelse = { valgt: ANDEN_SATS, egenSats: sats };
  if (ejer.ansaettelsesform === 'Timelønnet') return { ferieform: 'timeloennet', loenpakke: 'feriegodtgoerelse', ferieydelse };
  return resolveFerieYdelse(sats) === 'feriegodtgoerelse'
    ? { ferieform: 'feriegodtgoerelseEfterValg', loenpakke: 'feriegodtgoerelse', ferieydelse }
    : { ferieform: 'loenUnderFerie', loenpakke: 'ferietillaeg', ferieydelse };
};

const ydelserFor = (
  regelsaet: Regelsaet,
  ejer: OffentligLoenejer,
  dato: ISODateString,
  loenpakke: Loenpakke,
  svar: Feriesatssvar,
): Ydelsesopslag => {
  const feriedel = svar === undefined
    ? skrevetFerieydelse(ejer)
    : {
      ferieform: resolveFerieform({ ansaettelsesform: ejer.ansaettelsesform, fuldLoenUnderFerie: svar }),
      loenpakke,
      ferieydelse: { valgt: ejer.ferietillaegSatsvalg, egenSats: ejer.feriePct },
    };
  return resolveOffentligeYdelser(regelsaet, dato, {
    ...feriedel,
    retTilSjetteFerieuge: ejer.retTilSjetteFerieuge,
    pension: {
      valgt: ejer.pensionSatsvalg,
      egenSats: ejer.pensionPct ?? (svar === undefined ? 0 : undefined),
    },
    fritvalgsvalg: ejer.fritvalgSatsvalg,
    fritvalgPct: ejer.fritvalgPct ?? (svar === undefined ? 0 : undefined),
    shSoPct: ejer.shSoPct,
    maalerKunStigningen: ejer.maalerKunStigningen,
    udenIkkePensionsgivendeLoen: (ejer.indtaegtsoplysningerTableData ?? []).every(({ col4 }) => parseAmount(col4) === 0),
  });
};

/** `null`, når de private regler gælder. */
export const resolveYdelserForSag = (
  ejer: OffentligLoenejer,
  dato: ISODateString,
  loenpakke: Loenpakke,
  svar: Feriesatssvar,
): Ydelsesopslag | null => {
  const regelsaet = resolveOffentligtRegelsaet(ejer);
  return regelsaet === undefined ? null : ydelserFor(regelsaet, ejer, dato, loenpakke, svar);
};

/** Satserne i en række af den manuelle lønudvikling. En tom celle følger ansættelsesforholdets regel. */
export type ManuelleSatser = Readonly<{
  feriePct?: number | undefined;
  fritvalgPct?: number | undefined;
  shSoPct?: number | undefined;
  pensionPct?: number | undefined;
}>;

/** Som {@link resolveYdelserForSag}, men de udfyldte satser i rækken er brugerens egne og går forud for overenskomstens. */
export const resolveYdelserForManuelRaekke = (
  ejer: OffentligLoenejer,
  raekke: ManuelleSatser,
  dato: ISODateString,
  loenpakke: Loenpakke,
  svar: Feriesatssvar,
): Ydelsesopslag | null => {
  const regelsaet = resolveOffentligtRegelsaet(ejer);
  if (regelsaet === undefined) return null;
  return ydelserFor(
    {
      ...regelsaet,
      ...(raekke.pensionPct === undefined ? {} : { pension: EGEN_SATS }),
      // Rækkens fritvalg er alt, hvad lønsedlen viser, så overenskomstens midlertidige tillæg lægges ikke oveni.
      ...(raekke.fritvalgPct === undefined ? {} : { fritvalg: EGEN_SATS, midlertidigtLoentillaeg: undefined }),
    },
    {
      ...ejer,
      ...(raekke.pensionPct === undefined ? {} : { pensionPct: raekke.pensionPct, pensionSatsvalg: undefined }),
      ...(raekke.fritvalgPct === undefined ? {} : { fritvalgPct: raekke.fritvalgPct, fritvalgSatsvalg: undefined }),
      ...(raekke.shSoPct === undefined ? {} : { shSoPct: raekke.shSoPct }),
      ...(raekke.feriePct === undefined ? {} : { feriePct: raekke.feriePct, ferietillaegSatsvalg: ANDEN_SATS }),
    },
    dato,
    loenpakke,
    svar,
  );
};

/** Datoerne efter `fra` til og med `til`, hvor en sats i regelsættet kan ændre sig. Tom ved private regler. */
export const resolveOffentligeSkaeringsdatoer = (
  valg: Arbejdsgivervalg,
  fra: ISODateString,
  til: ISODateString,
): readonly ISODateString[] => {
  const regler = resolveGaeldendeLoenregler(valg);
  return regler.slags === 'offentlig'
    ? hentSkaeringsdatoer(regler.regelsaet).filter((dato) => dato > fra && dato <= til)
    : [];
};

/** Kender overenskomsten ferieydelsen, uden at brugeren skriver en sats? */
export const harOverenskomstensFerieydelse = (ejer: OffentligLoenejer, svar: Feriesatssvar): boolean => {
  const regelsaet = resolveOffentligtRegelsaet(ejer);
  if (regelsaet === undefined || svar === undefined || erFeriesatsBrugerens(ejer)) return false;
  const ferieform = resolveFerieform({ ansaettelsesform: ejer.ansaettelsesform, fuldLoenUnderFerie: svar });
  if (regelsaet.forhaandsvalgtFerieydelsesgruppe?.[ferieform] !== undefined) return true;
  const valgt = ejer.ferietillaegSatsvalg;
  if (valgt === undefined) return false;
  const { ferieydelsesgrupper } = OFFENTLIGE_LOENREGLER.omraader[regelsaet.omraade];
  const indeholderValget = (grupper: readonly Satsgruppe[]): boolean => grupper.some(({ id }) => id === valgt);
  // Et valg fra en anden ansættelsesform tæller ikke. Et helt ukendt valg er ikke tomt og har sin egen fejl.
  return indeholderValget(ferieydelsesgrupper[ferieform]) || !Object.values(ferieydelsesgrupper).some(indeholderValget);
};

/** Det, beløbet afhænger af. Kilder og betegnelser kan skifte, uden at lønpakken gør det. */
const aftryk = (opslag: Ydelsesopslag): string => JSON.stringify([
  opslag.status === 'mangler' ? opslag.mangler.map(({ felt, forklaring }) => [felt, forklaring]) : [],
  (opslag.status === 'mangler' ? opslag.kendteYdelser : opslag.ydelser).map((ydelse) => ({ ...ydelse, dele: [], betegnelse: '' })),
]);

/** Ændrer lønpakken sig på datoen? Et skift i en sats, ansættelsen ikke bruger, må ikke dele et beløb op. */
export const erYdelsesskift = (opslagPaa: (dato: ISODateString) => Ydelsesopslag, dato: ISODateString): boolean =>
  aftryk(opslagPaa(dato)) !== aftryk(opslagPaa(getDayBeforeIso(dato)));

/**
 * Lønreguleringens ejer, hvor brugeren ikke har felter til satserne: angivet løn og tillæg i beløb. Her måler satserne kun,
 * hvor meget lønnen stiger. En pension, der ikke er oplyst, holdes ude på begge datoer. Giver overenskomsten ikke
 * ferietillægget, bruges områdets første sats: alle områdets satser stiger lige meget den dag, Store Bededagstillægget
 * ophører, så valget flytter ikke stigningen, mens en fast sats ville ligne en lønnedgang.
 */
export const medReguleringssatser = (ejer: OffentligLoenejer, svar: JaNej): OffentligLoenejer => {
  const regelsaet = resolveOffentligtRegelsaet(ejer);
  if (regelsaet === undefined) return ejer;
  const ferieform = resolveFerieform({ ansaettelsesform: ejer.ansaettelsesform, fuldLoenUnderFerie: svar });
  const { ferieydelsesgrupper } = OFFENTLIGE_LOENREGLER.omraader[regelsaet.omraade];
  const erValgt = ejer.ferietillaegSatsvalg !== undefined || ejer.feriePct !== undefined
    || regelsaet.forhaandsvalgtFerieydelsesgruppe?.[ferieform] !== undefined;
  return {
    ...ejer,
    maalerKunStigningen: true,
    ...(regelsaet.pension.slags === 'egenSats' ? { pensionPct: ejer.pensionPct ?? 0 } : {}),
    ...(erValgt ? {} : { ferietillaegSatsvalg: ferieydelsesgrupper[ferieform][0].id }),
  };
};

const FRITVALG: readonly GaeldendeYdelse['art'][] = ['fritvalgstillaeg', 'midlertidigtLoentillaeg', 'fritvalgsbidrag'];
const AARLIGT: readonly GaeldendeYdelse['art'][] = ['aarligtFritvalgsbidrag'];
const FERIE: readonly GaeldendeYdelse['art'][] = ['feriegodtgoerelse', 'saerligFeriegodtgoerelse'];

const samletPct = (ydelser: readonly GaeldendeYdelse[], arter: readonly GaeldendeYdelse['art'][]): number =>
  roundByMethod(ydelser.filter(({ art }) => arter.includes(art)).reduce((sum, { pct }) => sum + pct, 0), 6, 'halfAwayFromZero');

const udbetaltPensionPct = (ydelser: readonly GaeldendeYdelse[]): number =>
  ydelser.reduce((sum, ydelse) => sum + (ydelse.art === 'pension' ? ydelse.udbetalesSomLoenPct : 0), 0);

export const pensionPctFraYdelser = (ydelser: readonly GaeldendeYdelse[]): number =>
  roundByMethod(samletPct(ydelser, ['pension']) - udbetaltPensionPct(ydelser), 6, 'halfAwayFromZero');

/** Fritvalget uden det årlige bidrag, som ikke er et valg på ansættelsesforholdet. */
export const fritvalgPctFraYdelser = (ydelser: readonly GaeldendeYdelse[]): number =>
  roundByMethod(samletPct(ydelser, FRITVALG) + udbetaltPensionPct(ydelser), 6, 'halfAwayFromZero');

export type Satskolonner = Omit<FormulaComponents, 'baseValue'>;

/**
 * Ydelsernes satser lagt i de fem kolonner, tabellerne har. De er kun til visning: Ydelserne har hver sit grundlag, så
 * beløbene kan ikke regnes ud fra kolonnerne.
 */
const satskolonnerFraYdelser = (ydelser: readonly GaeldendeYdelse[]): Satskolonner => ({
  feriePct: samletPct(ydelser, FERIE),
  fritvalgPct: roundByMethod(fritvalgPctFraYdelser(ydelser) + samletPct(ydelser, AARLIGT), 6, 'halfAwayFromZero'),
  shSoPct: samletPct(ydelser, ['shSo']),
  storeBededagPct: samletPct(ydelser, ['storeBededag']),
  pensionPct: pensionPctFraYdelser(ydelser),
});

/** Pension og fritvalg på datoen. En sats, der ikke kan fastslås, er `undefined`; hele svaret er det ved private regler. */
export const resolvePensionOgFritvalg = (
  ejer: OffentligLoenejer,
  dato: ISODateString,
): Readonly<{ pensionPct: number | undefined; fritvalgPct: number | undefined }> | undefined => {
  const opslag = resolveYdelserForSag(ejer, dato, 'ferietillaeg', 'Ja');
  if (opslag === null) return undefined;
  const ydelser = opslag.status === 'ok' ? opslag.ydelser : opslag.kendteYdelser;
  const kender = (felt: Satsmangel['felt']): boolean =>
    opslag.status === 'ok' || !opslag.mangler.some((mangel) => mangel.felt === felt);
  return {
    pensionPct: kender('pension') ? pensionPctFraYdelser(ydelser) : undefined,
    fritvalgPct: kender('fritvalg') ? fritvalgPctFraYdelser(ydelser) : undefined,
  };
};

/** Områdets Store Bededagstillæg på datoen; brugerens valg gælder kun privatansatte. `undefined`, når de private regler gælder. */
export const resolveOffentligStoreBededagPct = (ejer: OffentligLoenejer, dato: ISODateString): number | undefined => {
  const opslag = resolveYdelserForSag(ejer, dato, 'ferietillaeg', undefined);
  return opslag === null
    ? undefined
    : samletPct(opslag.status === 'ok' ? opslag.ydelser : opslag.kendteYdelser, ['storeBededag']);
};

export type OffentligeSatser = Satskolonner & Readonly<{ offentligeYdelser: readonly GaeldendeYdelse[] }>;

/** Satserne, som beregningen får dem. `null` ved en mangel: Der regnes aldrig med 0 % i stedet for en ukendt sats. */
export const offentligeSatserFraOpslag = (opslag: Ydelsesopslag): OffentligeSatser | null =>
  opslag.status === 'mangler' ? null : { ...satskolonnerFraYdelser(opslag.ydelser), offentligeYdelser: opslag.ydelser };

export type SatsmangelIPeriode = Satsmangel & Readonly<{ fra: ISODateString; til: ISODateString }>;

/** Manglerne i segmenterne med én periode for hver sammenhængende mangel. */
export const samlSatsmangler = (
  segmenter: readonly Readonly<{ fra: ISODateString; til: ISODateString; opslag: Ydelsesopslag | undefined }>[],
): readonly SatsmangelIPeriode[] => {
  const fundne: SatsmangelIPeriode[] = [];
  for (const { fra, til, opslag } of segmenter) {
    if (opslag?.status !== 'mangler') continue;
    for (const mangel of opslag.mangler) {
      const index = fundne.findIndex((post) => post.felt === mangel.felt && post.forklaring === mangel.forklaring
        && getDayAfterIso(post.til) === fra);
      if (index === -1) fundne.push({ ...mangel, fra, til });
      else fundne[index] = { ...fundne[index], til };
    }
  }
  return fundne;
};

/** Feltet, brugeren skal rette. `regler` er valget af overenskomst eller arbejdsgiver. */
export type Satsindtastning = 'pensionPct' | 'pensionSatsvalg' | 'fritvalgPct' | 'fritvalgSatsvalg' | 'feriePct' | 'ferietillaegSatsvalg' | 'regler';

/** Procentfeltet, når brugeren selv skriver satsen, ellers listen. En ukendt sats uden begge dele rettes ved reglerne. */
const resolveSatsindtastning = (ejer: OffentligLoenejer, { felt, aarsag }: Pick<Satsmangel, 'felt' | 'aarsag'>): Satsindtastning => {
  const regelsaet = resolveOffentligtRegelsaet(ejer);
  if (regelsaet === undefined || felt === 'regler' || felt === 'arbejdstidstillaeg') return 'regler';
  if (felt === 'fritvalg' && regelsaet.fritvalg?.slags === 'pensionOverTaerskel') return 'fritvalgSatsvalg';
  if (felt === 'ferieydelse') return erFeriesatsBrugerens(ejer) ? 'feriePct' : 'ferietillaegSatsvalg';
  const erUdenKendtSats = aarsag === 'uafklaret' || aarsag === 'ophoert';
  if (felt === 'fritvalg') {
    // Listen over fritvalg har ikke «Anden sats».
    if (erUdenKendtSats) return 'regler';
    return regelsaet.fritvalg?.slags === 'tillaeg' && erProcentfeltRelevant('fritvalgPct', ejer) ? 'fritvalgPct' : 'fritvalgSatsvalg';
  }
  if (erUdenKendtSats) return 'pensionSatsvalg';
  // Uden et forvalg skal brugeren først vælge fra listen.
  const harForvalg = regelsaet.pension.slags === 'satsgrupper' && regelsaet.pension.forvalgt !== undefined;
  return regelsaet.pension.slags === 'egenSats' || ejer.pensionSatsvalg === ANDEN_SATS || (ejer.pensionSatsvalg === undefined && harForvalg)
    ? 'pensionPct'
    : 'pensionSatsvalg';
};

/** Har brugeren ikke svaret? Så er det en manglende indtastning og ikke en forkert. */
export const erManglendeSatsvalg = ({ aarsag }: Pick<Satsmangel, 'aarsag'>): boolean => aarsag === 'ikkeValgt';

/** En mangel som besked ved det felt, der skal rettes. */
export type Satsmangelbesked = Readonly<{
  felt: Satsindtastning;
  aarsag: Satsmangel['aarsag'];
  kode: string;
  besked: string;
}>;

const formatPerioder = (perioder: readonly Readonly<{ fra: ISODateString; til: ISODateString }>[]): string => {
  const samlede: { fra: ISODateString; til: ISODateString }[] = [];
  for (const { fra, til } of [...perioder].sort((a, b) => a.fra.localeCompare(b.fra))) {
    const forrige = samlede.at(-1);
    if (forrige !== undefined && fra <= getDayAfterIso(forrige.til)) forrige.til = til > forrige.til ? til : forrige.til;
    else samlede.push({ fra, til });
  }
  return samlede.map(({ fra, til }) => {
    const [fraDa, tilDa] = [fra, til].map((dato) => isoToDanish(dato) ?? dato);
    return fra === til ? fraDa : `${fraDa} til ${tilDa}`;
  }).join(' og ');
};

/** Hvad brugeren selv kan gøre ved en sats, programmet ikke kender. Tom, når feltet ingen udvej har. */
const udvejstekst = (ejer: OffentligLoenejer, { felt, aarsag }: Pick<Satsmangel, 'felt' | 'aarsag'>, harSatslister: boolean): string => {
  if (felt === 'arbejdstidstillaeg') return ' Angiv i stedet tillæggene som beløb.';
  const regelsaet = resolveOffentligtRegelsaet(ejer);
  if (!harSatslister || aarsag === 'ikkeValgt' || regelsaet === undefined) return '';
  if (felt === 'fritvalg') {
    // Valget af udbetaling er brugerens; uden det går hele bidraget til pension.
    return regelsaet.fritvalg?.slags === 'pensionOverTaerskel' && aarsag !== 'ophoert' ? ' Vælg «Går til pension».' : '';
  }
  return felt === 'ferieydelse' || (felt === 'pension' && regelsaet.pension.slags === 'satsgrupper')
    ? ' Vælg «Anden sats», og angiv satsen.'
    : '';
};

/**
 * Én besked for hver mangel med alle de perioder, den gælder.
 *
 * @param harSatslister Vises listerne over pension, fritvalg og ferieydelse? Ellers må beskeden ikke henvise til dem.
 */
export const beskrivSatsmangler = (
  ejer: OffentligLoenejer,
  mangler: readonly SatsmangelIPeriode[],
  harSatslister: boolean,
): readonly Satsmangelbesked[] => {
  const grupper = new Map<string, SatsmangelIPeriode[]>();
  for (const mangel of mangler) {
    const noegle = `${mangel.felt}|${mangel.aarsag}|${mangel.forklaring}`;
    grupper.set(noegle, [...(grupper.get(noegle) ?? []), mangel]);
  }
  return [...grupper.values()].map((gruppe, index) => {
    const [{ felt, aarsag, forklaring }] = gruppe;
    const indtastning = resolveSatsindtastning(ejer, { felt, aarsag });
    const tekst = felt === 'pension' && aarsag === 'ikkeValgt'
      ? indtastning === 'pensionSatsvalg'
        ? 'Vælg arbejdsgivers pensionsbidrag.'
        : 'Angiv arbejdsgivers pensionsbidrag – skriv 0 %, hvis der ikke er pension.'
      : `${forklaring}${udvejstekst(ejer, { felt, aarsag }, harSatslister)}`;
    return {
      felt: indtastning,
      aarsag,
      kode: `satsmangel.${felt}.${aarsag}.${String(index)}`,
      besked: `${tekst} Det gælder ${formatPerioder(gruppe)}`,
    };
  });
};
