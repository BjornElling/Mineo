import type { Reguleringsbevis } from './reguleringsbevis';
import type { ISODateString } from '../../../../types/branded';
import type { IsoRange } from '../../helpers/indtaegtPerioder';
import type { KRLSatstabelId } from '../../../../data/krlRates';
import type { OffentligLoenSelection } from '../../helpers/offentligLoenSelection';
import type { LoenudviklingSource } from '../../helpers/angivetLoenHelpers';
import type { LoenudviklingBeregningsgrundlag } from '../../../../schemas/formSchemas';
import type { Beregningsmetode } from '../../../../schemas/formSchemas/enumSchemas';
import type { Loenpakke } from '../../../loen/ferieydelse';
import type { ReguleringForloeb } from '../reguleringForloeb';
import type { OffentligReguleringskilde } from '../../helpers/offentligRegulering';

// =============================================================================
// Reguleringsform som selvindeholdt strategi-modul.
//
// Kontrakten samler de tre steder, en reguleringsform *defineres* –
// konsolidering (resolveReguleringsStrategi-grenen), segment-byggeri
// (buildLoenudviklingFrom*) og dæknings-interval (resolveKildeReguleringsIntervalIso) –
// i ét modul pr. form. Dispatch sker ét sted (FORM_REGISTRY, keyet på enum-værdien),
// så en ændring i en eksisterende form rører dens modul frem for parallelle grene i
// motor/coverage. Feature-fladen er låst: registeret er et statisk, exhaustivt register
// over de eksisterende former, ikke et udvidelsespunkt (jf. AGENTS.md Konvergens).
// =============================================================================

export type LoenudviklingStrategi =
  | 'ingen'
  | 'statistik'
  | 'overenskomst'
  | 'manual'
  | 'manualProcentsats'
  | 'krl'
  | 'klLoenaftaler';

export type LoenreguleringsSegment = Readonly<IsoRange & { deltaPct: number; regulering: Reguleringsbevis }>;

export type LoenudviklingAf = LoenudviklingSource;
export type LoenudviklingManualRow = NonNullable<LoenudviklingAf['loenudviklingManuelTableData']>[number];
export type LoenudviklingManualProcentsatsRow = NonNullable<LoenudviklingAf['loenudviklingManuelProcentsatsTableData']>[number];

export type KonsolideretLoenudvikling =
  | Readonly<{
    strategi: 'statistik';
    label: string;
    reguleringsdato: ISODateString | undefined;
    statistikModel: string;
    tafRanges: readonly IsoRange[];
  }>
  | Readonly<{
    strategi: 'overenskomst';
    label: string;
    reguleringsdato: ISODateString | undefined;
    overenskomstId: string;
    loenPaaHelligdage: string;
    beregnStoreBededagstillaeg: boolean;
    feriePct: number;
    fritvalgPct: number;
    shSoPct: number;
    pensionPct: number;
    harAnciennitetstillaegEfterSkadedatoen: boolean;
    anciennitetstillaegDato: ISODateString | undefined;
    anciennitetstillaegSatsAngivesPer: 'Time' | 'Måned';
    anciennitetstillaegSatsValue: number | undefined;
    offentligLoenEkstraGrundloen: number;
    offentligLoenEkstraGrundloenAngivesPer: 'Time' | 'Måned';
    offentlig: OffentligLoenSelection | null;
    /** Findes, når ansættelsen følger de offentlige lønregler; så bruges procentsatserne ovenfor ikke. */
    offentligeRegler: OffentligReguleringskilde | undefined;
    tafRanges: readonly IsoRange[];
  }>
  | Readonly<{
    strategi: 'manual';
    label: string;
    reguleringsdato: ISODateString | undefined;
    loenPaaHelligdage: string;
    beregnStoreBededagstillaeg: boolean;
    feriePct: number;
    /** Findes, når ansættelsen følger de offentlige lønregler; så læses kun rækkernes grundløn og dato. */
    offentligeRegler: OffentligReguleringskilde | undefined;
    manualRows: readonly LoenudviklingManualRow[];
    tafRanges: readonly IsoRange[];
  }>
  | Readonly<{
    strategi: 'manualProcentsats';
    label: string;
    reguleringsdato: ISODateString | undefined;
    manualProcentsatsRows: readonly LoenudviklingManualProcentsatsRow[];
    tafRanges: readonly IsoRange[];
  }>
  | Readonly<{
    strategi: 'krl';
    label: string;
    reguleringsdato: ISODateString | undefined;
    krlSatstabelId: KRLSatstabelId;
    tafRanges: readonly IsoRange[];
  }>
  | Readonly<{
    // KL-lønaftaler: enkelt periodesatsserie (ingen delserie-id, modsat KRL).
    strategi: 'klLoenaftaler';
    label: string;
    reguleringsdato: ISODateString | undefined;
    tafRanges: readonly IsoRange[];
  }>;

export type ResolvedStrategi = Readonly<{
  strategi: LoenudviklingStrategi;
  label: string;
  konsolideret: KonsolideretLoenudvikling | null;
}>;

/**
 * De fælles, form-agnostiske værdier motorens orkestrator udregner én gang, før den
 * dispatcher til formens `konsolider`. Formen tilføjer sin egen uniformitetskontrol og
 * bygger sin `KonsolideretLoenudvikling`-variant ud fra disse.
 */
export type FormKonsoliderContext = Readonly<{
  active: readonly LoenudviklingAf[];
  angivetLoen: boolean;
  beregnesUdFra: Beregningsmetode;
  /** Pakkens ferieydelse – den samme på reguleringsdatoen og i perioden, så et skift aldrig ligner en lønudvikling. */
  loenpakke: Loenpakke;
  anvendtReguleringsdato: ISODateString | undefined;
  tafRanges: readonly IsoRange[];
  kraeverFeriePctVedBeregningsperiode: boolean;
  activeMedSynligeSatserOgLoenoplysninger: readonly LoenudviklingAf[];
}>;

/**
 * Kildens reguleringsdato-interval i ISO. `fraIso` er kildens *reelle, tidligste* registrerede
 * satsdato – uafhængigt af TAF-perioden – og `tilIso` kildens seneste dækkede dato. De manuelle
 * modeller har intet kilde-interval og returnerer `undefined` (håndteres af kaldstederne).
 */
export type KildeReguleringsInterval = Readonly<{
  fraIso?: ISODateString;
  tilIso?: ISODateString;
}>;

/**
 * Formens beregnings-resultat: de relative deltaPct-segmenter TAF-beregningen bruger, og – for de
 * former der bærer en tidsserie – det autoritative visnings-`forloeb`. Hvert segment bærer
 * evaluerede reference-/periodeværdier og formelkomponenter til visning. Begge udspringer af
 * SAMME kilde-entries i ét kald, så motoren ikke dispatcher formen igen for at re-bygge forløbet
 * (ingen parallel `switch(strategi)` i orkestratoren). Former uden
 * selvstændig kildeserie (overenskomst/manuel/ASL) udelader `forloeb` (undefined).
 */
export type ReguleringResultat = Readonly<{
  segmenter: ReadonlyArray<LoenreguleringsSegment>;
  forloeb?: ReguleringForloeb;
}>;

/**
 * Selvindeholdt definition af én reguleringsform. Alle metoder er obligatoriske, så registeret
 * er exhaustivt: det er umuligt at glemme et concern for en form, fordi kontrakten kræver dem alle.
 */
export interface ReguleringForm {
  readonly id: LoenudviklingBeregningsgrundlag;
  readonly strategi: LoenudviklingStrategi;
  /** Trin 1: uniformitetskontrol + byg formens `KonsolideretLoenudvikling`. */
  konsolider(ctx: FormKonsoliderContext): ResolvedStrategi;
  /**
   * Trin 2: byg de relative deltaPct-segmenter + det autoritative visnings-forløb (`reguleringForloeb.ts`).
   *
   * `segmentRanges` er de intervaller, segmenterne bygges over – som standard TAF-perioden. Reguleringsopslaget
   * pr. dato (`reguleringOpslag.ts`) evaluerer formen på en enkelt dato uden for TAF-perioden ved at give et
   * étdagsinterval. `konsolideret.tafRanges` forbliver formens kontekst (anciennitetens periode, kildekolonner,
   * Store Bededag-brud), så en dato evalueres efter de samme regler, uanset hvilket interval der spørges om.
   */
  byggResultat(konsolideret: KonsolideretLoenudvikling, segmentRanges?: readonly IsoRange[]): ReguleringResultat;
  /** Kildens dæknings-interval (fodrer validator + row-gate via resolveKildeReguleringsIntervalIso). */
  coverageInterval(af: LoenudviklingAf): KildeReguleringsInterval | undefined;
}
