/**
 * Formen på de offentlige lønregler: satser, grundlag, gyldighed og kilde (`docs/implementation/kl-loenberegning.md` §7).
 *
 * En overenskomst og et områdes fælles aftaler beskrives som data. Beregningen kender kun grundlagene og har ingen
 * særregler for den enkelte overenskomst. Ingen data hentes ved kørsel; kildens link er kun tekst.
 *
 * To regler bæres af typerne:
 * - En sats, der mangler, er et `uafklaret` trin eller en dato før seriens begyndelse. Den er aldrig 0. Et udtrykkeligt
 *   aftalt nul skal mærkes `aftaltNul`.
 * - En ydelse, der ophører, har en sidste dag. Den føres aldrig videre som «seneste kendte sats».
 */

import type { ISODateString } from '../types/branded';
import { getDayAfterIso } from '../utils/isoDateHelpers';

export type OffentligtOmraade = 'Kommune' | 'Region' | 'Stat';

/**
 * `forlig`: Satsen er kun læst i et forlig, og den færdige overenskomst kan afvige.
 * `kopi`: Den færdige tekst er læst i en gengivelse, ikke hos parterne.
 * `ikkeEntydigt`: Satsen er læst i kilden, men kilden siger ikke klart, at den gælder i det tilfælde, den bruges til.
 */
export type Kildestatus = 'faerdigTekst' | 'kopi' | 'forlig' | 'ikkeEntydigt';

/** `ikkeGenkontrolleret`: Programmets egen ældre sats for en periode, kildekontrollen ikke dækker. Den har intet link. */
export type Aftalekilde = Readonly<{ dokument: string; sted: string; link: string; status: Kildestatus }>;
export type Kilde =
  | Aftalekilde
  | Readonly<{ dokument: string; sted: string; status: 'ikkeGenkontrolleret' }>;

/** Kilden til en sats, programmet har haft hidtil, og som ikke er kontrolleret mod en aftale. */
export const ikkeGenkontrolleret = (sted: string): Kilde => ({
  dokument: 'Programmets egen sats, ikke genkontrolleret',
  sted,
  status: 'ikkeGenkontrolleret',
});

export type NonEmpty<T> = readonly [T, ...T[]];

export type KendtSatstrin = Readonly<{
  fraOgMed: ISODateString;
  pct: number;
  kilde: Kilde;
  /** Kræves, når satsen er 0, så et glemt tal ikke kan læses som en aftale. */
  aftaltNul?: true;
}>;
export type UafklaretSatstrin = Readonly<{ fraOgMed: ISODateString; uafklaret: string }>;
export type Satstrin = KendtSatstrin | UafklaretSatstrin;

export type Ophoer = Readonly<{ sidsteDag: ISODateString; kilde: Kilde }>;

export type Satsserie = Readonly<{ trin: NonEmpty<Satstrin>; ophoer?: Ophoer }>;
export type OphoerendeSatsserie = Satsserie & Readonly<{ ophoer: Ophoer }>;

/** Løn under ferie · månedslønnet, der har valgt feriegodtgørelse (ferieaftalens § 24) · timelønnet. */
export const FERIEFORMER = ['loenUnderFerie', 'feriegodtgoerelseEfterValg', 'timeloennet'] as const;
export type Ferieform = (typeof FERIEFORMER)[number];

/**
 * En gruppe med sin egen datostyrede sats. `id` gemmes i sagen og må derfor aldrig omdøbes eller slettes; en gruppe, der
 * ikke længere bruges, bliver stående.
 */
export type Satsgruppe<Serie extends Satsserie = Satsserie> = Readonly<{
  id: string;
  betegnelse: string;
  serie: Serie;
}>;

type PrFerieform<T> = Readonly<Record<Ferieform, T>>;

/** De fælles aftaler på et område. De gælder alle områdets overenskomster. */
export type Omraaderegler = Readonly<{
  omraade: OffentligtOmraade;
  /**
   * Den samlede særlige feriegodtgørelse ved løn under ferie, inkl. den almindelige ene procent. Uden løn under ferie er
   * det kun forhøjelsen oven i feriegodtgørelsen; grundsatserne ejes af `domain/loen/ferieydelse.ts`.
   */
  ferieydelsesgrupper: PrFerieform<NonEmpty<Satsgruppe<OphoerendeSatsserie>>>;
  /** Kontant 6. ferieuge. Månedslønnede holder ugen med løn, og den er da indeholdt i lønnen. */
  sjetteFerieuge: OphoerendeSatsserie;
  /** Får alle timelønnede ugen kontant, eller kun dem med ret til den? */
  sjetteFerieugeForTimeloennede: 'alle' | 'kunVedRet';
  /** Lovens tillæg til månedslønnede, indtil det blev lagt ind i ferietillægget. */
  storeBededag: OphoerendeSatsserie;
  fritvalgsordning: Readonly<{
    /** Første dag, hvor det månedlige bidrag afløser særlig feriegodtgørelse, forhøjelser og fritvalgstillæg. */
    fraOgMed: ISODateString;
    maanedligt: PrFerieform<Satsserie>;
    /** Afløser 6. ferieuge og optjenes et år før resten af ordningen. */
    aarligt: PrFerieform<Satsserie>;
    /** Er løn, der er udbetalt under ferie, holdt ude af bidragenes grundlag? */
    udenLoenUnderFerie: boolean;
  }>;
}>;

/**
 * Den del af pensionen, der ligger over tærsklen, kan udbetales som løn. En fordeling af pensionen, aldrig en ydelse.
 * Fra fritvalgsordningen begynder, går hele pensionsbidraget til pension. Senere tærskler hører derfor ikke til i dataene.
 */
export type PensionOverTaerskel = Readonly<{
  slags: 'pensionOverTaerskel';
  taerskel: Satsserie;
  forvalg: Fritvalgsvalg;
  /** Standarden for den, der ikke har valgt, når overenskomsten ændrer den. */
  forvalgSkifter?: Readonly<{ fraOgMed: ISODateString; til: Fritvalgsvalg }>;
  /** Første dag, overenskomsten giver valget. Før den går hele bidraget til pension, og grænsen er ikke ukendt. */
  indfoert?: ISODateString;
  /** Overenskomsten giver ikke timelønnede valget. */
  kunMaanedsloennede?: true;
}>;
/** Et selvstændigt tillæg oven i pensionen, som den ansatte kan vælge som ekstra pension. */
export type Fritvalgstillaeg = Readonly<{
  slags: 'tillaeg';
  serie: OphoerendeSatsserie;
  forvalg: Fritvalgsvalg;
}>;
export type Fritvalgsvalg = 'udbetalesSomLoen' | 'gaarTilPension';

/** En ydelse, som overenskomsten kun giver bestemte ansættelsesformer. */
export type SatsForFerieformer<Serie extends Satsserie = Satsserie> = Readonly<{
  ferieformer: NonEmpty<Ferieform>;
  serie: Serie;
}>;

/** Reglerne, som kan være forskellige for overenskomstens pensionsgrupper. */
type Ydelsesregler = Readonly<{
  /** Uden denne regel er der intet valg: Hele pensionsbidraget går til pension. */
  fritvalg?: PensionOverTaerskel | Fritvalgstillaeg | Readonly<{ slags: 'egenSats' }>;
  /** Gives i en afgrænset periode, før fritvalgsordningen begynder. */
  midlertidigtLoentillaeg?: NonEmpty<SatsForFerieformer<OphoerendeSatsserie>>;
  /** Overenskomstens eget tillæg til det månedlige fritvalgsbidrag. Mangler det, er supplementet ukendt – ikke 0. */
  supplement?: NonEmpty<SatsForFerieformer>;
  /** Kun hvor overenskomsten har én sats for ansættelsesformen. Ellers skal brugeren vælge. */
  forhaandsvalgtFerieydelsesgruppe?: Readonly<Partial<Record<Ferieform, string>>>;
}>;

export type Pensionsgruppe = Satsgruppe & Readonly<{
  kunMaanedsloennede?: true;
  /** Timelønnedes sats, hvor den er en anden end månedslønnedes. */
  timeloennet?: Satsserie;
  /** Går forud for overenskomstens fælles regler, når gruppen er valgt; se {@link medGruppensRegler}. */
  egneRegler?: Ydelsesregler;
}>;

export type Regelsaet = Ydelsesregler & Readonly<{
  /** Overenskomstens nummer eller navnet på et generelt regelsæt. */
  id: string;
  navn: string;
  omraade: OffentligtOmraade;
  /** `egenSats`: Regelsættet dækker mange overenskomster, og brugeren skriver satsen fra lønsedlen. */
  pension:
    | Readonly<{ slags: 'satsgrupper'; grupper: NonEmpty<Pensionsgruppe>; forvalgt?: string }>
    | Readonly<{ slags: 'egenSats' }>;
  /** Særskilt pension af arbejdstidstillæg, dvs. af den ikke-pensionsgivende løn. */
  pensionAfArbejdstidstillaeg?: SatsForFerieformer;
  /** Udgangspunktet efter overenskomsten. Lokale aftaler kan fravige det; lønsedlen afgør det. */
  resultatloenPensionsgivende?: boolean;
  /**
   * Lønnen står på overenskomstens egen løntrinsskala og ikke på områdets fælles. Satserne for de fælles løntrin bruges
   * da kun til at måle, hvor meget lønnen stiger.
   */
  egneLoentrin?: true;
}>;

/**
 * Regelsættet, som det gælder for én ansættelse: med den valgte (eller forhåndsvalgte) pensionsgruppes egne regler og uden
 * det, overenskomsten kun giver månedslønnede. Med «Anden sats» gælder kun de fælles regler, for gruppen er da ukendt.
 *
 * Gruppernes egne regler er ikke med i resultatet. Det kan derfor køres igennem igen uden at ændre sig, også efter at en
 * manuel lønrække har erstattet en regel.
 */
export const medGruppensRegler = (
  regelsaet: Regelsaet,
  pensionSatsvalg: string | undefined,
  erTimeloennet: boolean,
): Regelsaet => {
  const { pension } = regelsaet;
  const valgt = pension.slags === 'satsgrupper' ? pensionSatsvalg ?? pension.forvalgt : undefined;
  const egne = pension.slags === 'satsgrupper' ? pension.grupper.find(({ id }) => id === valgt)?.egneRegler : undefined;
  const samlet: Regelsaet = {
    ...regelsaet,
    ...egne,
    forhaandsvalgtFerieydelsesgruppe: {
      ...regelsaet.forhaandsvalgtFerieydelsesgruppe, ...egne?.forhaandsvalgtFerieydelsesgruppe,
    },
  };
  const { fritvalg } = samlet;
  const uden = ({ egneRegler: _egneRegler, timeloennet, ...gruppe }: Pensionsgruppe): Pensionsgruppe =>
    erTimeloennet && timeloennet ? { ...gruppe, serie: timeloennet } : gruppe;
  return {
    ...samlet,
    ...(erTimeloennet && fritvalg?.slags === 'pensionOverTaerskel' && fritvalg.kunMaanedsloennede ? { fritvalg: undefined } : {}),
    ...(pension.slags === 'satsgrupper'
      ? { pension: { ...pension, grupper: [uden(pension.grupper[0]), ...pension.grupper.slice(1).map(uden)] } }
      : {}),
  };
};

/** Overenskomstens standard for den, der ikke har valgt. Uden en dato den nyeste. */
export const fritvalgsforvalgPaa = (
  fritvalg: PensionOverTaerskel | Fritvalgstillaeg,
  dato: ISODateString | undefined,
): Fritvalgsvalg => {
  const skift = fritvalg.slags === 'pensionOverTaerskel' ? fritvalg.forvalgSkifter : undefined;
  return skift === undefined || (dato !== undefined && dato < skift.fraOgMed) ? fritvalg.forvalg : skift.til;
};

export type OffentligeLoenregler = Readonly<{
  omraader: Readonly<Record<OffentligtOmraade, Omraaderegler>>;
  /** Regelsæt pr. overenskomst på programmets liste. */
  overenskomster: Readonly<Record<string, Regelsaet>>;
  /** Offentlig arbejdsgiver uden en overenskomst på listen. */
  udenOverenskomst: Readonly<Record<OffentligtOmraade, Regelsaet>>;
}>;

export type Satsopslag =
  | Readonly<{ status: 'kendt'; pct: number; kilde: Kilde; trin: KendtSatstrin }>
  | Readonly<{ status: 'foerSatserne'; foersteDag: ISODateString }>
  | Readonly<{ status: 'uafklaret'; forklaring: string }>
  | Readonly<{ status: 'ophoert'; sidsteDag: ISODateString }>;

/** Den ene vej fra en serie til satsen på en dato. */
export const slaaSatsOp = (serie: Satsserie, dato: ISODateString): Satsopslag => {
  if (serie.ophoer && dato > serie.ophoer.sidsteDag) {
    return { status: 'ophoert', sidsteDag: serie.ophoer.sidsteDag };
  }
  const trin = serie.trin.filter((kandidat) => kandidat.fraOgMed <= dato).at(-1);
  if (trin === undefined) return { status: 'foerSatserne', foersteDag: serie.trin[0].fraOgMed };
  if ('uafklaret' in trin) return { status: 'uafklaret', forklaring: trin.uafklaret };
  return { status: 'kendt', pct: trin.pct, kilde: trin.kilde, trin };
};

// ============================================================================
// VALIDERING VED INDLÆSNING
// ============================================================================

const krav = (betingelse: boolean, sted: string, fejl: string): void => {
  if (!betingelse) throw new Error(`Offentlige lønregler, ${sted}: ${fejl}`);
};

const validerKilde = (kilde: Kilde, sted: string): void => {
  krav(kilde.dokument.trim() !== '' && kilde.sted.trim() !== '', sted, 'kilden skal have dokument og sted');
  krav(kilde.status === 'ikkeGenkontrolleret' || /^https:\/\/\S+$/.test(kilde.link), sted, 'kilden skal have et link');
};

export const validerSatsserie = (serie: Satsserie, sted: string): void => {
  krav(serie.trin.length > 0, sted, 'serien er tom');
  serie.trin.forEach((trin, index) => {
    const her = `${sted}, ${trin.fraOgMed}`;
    if (index > 0) krav(trin.fraOgMed > serie.trin[index - 1].fraOgMed, her, 'datoerne skal være strengt stigende');
    if ('uafklaret' in trin) {
      krav(trin.uafklaret.trim() !== '', her, 'et uafklaret trin skal have en forklaring');
      return;
    }
    krav(Number.isFinite(trin.pct) && trin.pct >= 0 && trin.pct < 100, her, 'satsen skal være et procenttal');
    krav((trin.pct === 0) === (trin.aftaltNul === true), her, 'nul skal være udtrykkeligt aftalt');
    validerKilde(trin.kilde, her);
  });
  if (!serie.ophoer) return;
  krav(serie.ophoer.sidsteDag >= serie.trin[serie.trin.length - 1].fraOgMed, sted, 'serien ophører, før den sidste sats begynder');
  validerKilde(serie.ophoer.kilde, `${sted}, ophør`);
};

const validerOphoerende = (serie: Satsserie, sted: string): void => {
  krav(serie.ophoer !== undefined, sted, 'ydelsen er midlertidig og skal have en ophørsdato');
  validerSatsserie(serie, sted);
};

const validerGrupper = (grupper: readonly Satsgruppe[], sted: string, brugteIder: Set<string>): void => {
  krav(grupper.length > 0, sted, 'der skal være mindst én gruppe');
  for (const gruppe of grupper) {
    krav(gruppe.id.trim() !== '' && gruppe.betegnelse.trim() !== '', sted, 'gruppen skal have id og betegnelse');
    krav(!brugteIder.has(gruppe.id), sted, `gruppen "${gruppe.id}" findes to gange`);
    brugteIder.add(gruppe.id);
    validerSatsserie(gruppe.serie, gruppe.id);
  }
};

const validerOmraade = (omraade: Omraaderegler, brugteIder: Set<string>): void => {
  const sted = omraade.omraade;
  const { fritvalgsordning } = omraade;
  validerOphoerende(omraade.sjetteFerieuge, `${sted}, 6. ferieuge`);
  validerOphoerende(omraade.storeBededag, `${sted}, Store Bededag`);
  for (const ferieform of FERIEFORMER) {
    const grupper = omraade.ferieydelsesgrupper[ferieform];
    validerGrupper(grupper, `${sted}, ${ferieform}`, brugteIder);
    for (const { id, serie } of grupper) {
      validerOphoerende(serie, id);
      // Et hul ville give en dag uden ferieydelse, og et overlap ville tælle den med to gange.
      krav(getDayAfterIso(serie.ophoer.sidsteDag) === fritvalgsordning.fraOgMed, id, 'gruppen skal ophøre dagen før fritvalgsordningen');
    }
    const maanedligt = fritvalgsordning.maanedligt[ferieform];
    validerSatsserie(maanedligt, `${sted}, månedligt fritvalgsbidrag, ${ferieform}`);
    krav(maanedligt.trin[0].fraOgMed === fritvalgsordning.fraOgMed, sted, 'det månedlige bidrag skal begynde med fritvalgsordningen');
    const aarligt = fritvalgsordning.aarligt[ferieform];
    validerSatsserie(aarligt, `${sted}, årligt fritvalgsbidrag, ${ferieform}`);
    krav(aarligt.trin[0].fraOgMed === getDayAfterIso(omraade.sjetteFerieuge.ophoer.sidsteDag), sted, 'det årlige bidrag skal begynde, dagen efter 6. ferieuge ophører');
  }
};

const validerYdelsesregler = (regler: Ydelsesregler, omraade: Omraaderegler, sted: string): void => {
  if (regler.fritvalg?.slags === 'pensionOverTaerskel') {
    const { taerskel, forvalg, forvalgSkifter, indfoert } = regler.fritvalg;
    validerSatsserie(taerskel, `${sted}, tærskel`);
    krav(indfoert === undefined || indfoert === taerskel.trin[0].fraOgMed, sted, 'grænsen skal være kendt fra den dag, valget er indført');
    krav(forvalgSkifter?.til !== forvalg, sted, 'standarden for frit valg skifter ikke til noget andet');
  }
  if (regler.fritvalg?.slags === 'tillaeg') {
    const { serie } = regler.fritvalg;
    validerOphoerende(serie, `${sted}, fritvalgstillæg`);
    krav(serie.ophoer.sidsteDag < omraade.fritvalgsordning.fraOgMed, sted, 'fritvalgstillægget skal ophøre før fritvalgsordningen');
  }
  const validerFerieformer = (liste: readonly SatsForFerieformer[], navn: string): void => {
    const ferieformer = liste.flatMap((post) => post.ferieformer);
    krav(new Set(ferieformer).size === ferieformer.length, sted, `${navn} har to satser for samme ansættelsesform`);
  };
  const midlertidigt = regler.midlertidigtLoentillaeg ?? [];
  validerFerieformer(midlertidigt, 'midlertidigt løntillæg');
  midlertidigt.forEach(({ serie }) => {
    validerOphoerende(serie, `${sted}, midlertidigt løntillæg`);
    krav(serie.ophoer.sidsteDag < omraade.fritvalgsordning.fraOgMed, sted, 'det midlertidige løntillæg skal ophøre før fritvalgsordningen');
  });
  const supplement = regler.supplement ?? [];
  validerFerieformer(supplement, 'supplementet');
  supplement.forEach(({ serie }) => {
    validerSatsserie(serie, `${sted}, supplement`);
    krav(serie.trin[0].fraOgMed === omraade.fritvalgsordning.fraOgMed, sted, 'supplementet skal begynde med fritvalgsordningen');
  });
  for (const ferieform of FERIEFORMER) {
    const forvalgt = regler.forhaandsvalgtFerieydelsesgruppe?.[ferieform];
    krav(
      forvalgt === undefined || omraade.ferieydelsesgrupper[ferieform].some(({ id }) => id === forvalgt),
      sted,
      `den forhåndsvalgte gruppe "${forvalgt}" findes ikke for ${ferieform}`,
    );
  }
};

const validerRegelsaet = (
  regelsaet: Regelsaet,
  omraader: OffentligeLoenregler['omraader'],
  brugteIder: Set<string>,
): void => {
  const sted = regelsaet.id;
  const omraade = omraader[regelsaet.omraade];
  krav(sted.trim() !== '' && regelsaet.navn.trim() !== '', sted, 'regelsættet skal have id og navn');
  if (regelsaet.pension.slags === 'satsgrupper') {
    const { grupper, forvalgt } = regelsaet.pension;
    validerGrupper(grupper, `${sted}, pension`, brugteIder);
    const forvalgtGruppe = grupper.find(({ id }) => id === forvalgt);
    krav(forvalgt === undefined || forvalgtGruppe !== undefined, sted, `den forvalgte pensionsgruppe "${forvalgt}" findes ikke`);
    krav(!forvalgtGruppe?.kunMaanedsloennede, sted, 'den forvalgte pensionsgruppe skal gælde alle ansættelsesformer');
    for (const { id, timeloennet, egneRegler, kunMaanedsloennede } of grupper) {
      if (timeloennet) validerSatsserie(timeloennet, `${id}, timelønnet`);
      krav(!(timeloennet && kunMaanedsloennede), id, 'gruppen er kun for månedslønnede og kan ikke have en timelønssats');
      if (egneRegler) validerYdelsesregler(egneRegler, omraade, id);
    }
  }
  if (regelsaet.pensionAfArbejdstidstillaeg) {
    validerSatsserie(regelsaet.pensionAfArbejdstidstillaeg.serie, `${sted}, pension af arbejdstidstillæg`);
  }
  validerYdelsesregler(regelsaet, omraade, sted);
};

export const validerOffentligeLoenregler = (regler: OffentligeLoenregler): void => {
  const brugteIder = new Set<string>();
  for (const [omraade, data] of Object.entries(regler.omraader)) {
    krav(data.omraade === omraade, omraade, 'området står under et forkert navn');
    validerOmraade(data, brugteIder);
  }
  const regelsaet = [...Object.values(regler.overenskomster), ...Object.values(regler.udenOverenskomst)];
  krav(new Set(regelsaet.map(({ id }) => id)).size === regelsaet.length, 'regelsæt', 'to regelsæt har samme id');
  regelsaet.forEach((post) => validerRegelsaet(post, regler.omraader, brugteIder));
  for (const [omraade, post] of Object.entries(regler.udenOverenskomst)) {
    krav(post.omraade === omraade, post.id, 'regelsættet står under et forkert område');
  }
};
