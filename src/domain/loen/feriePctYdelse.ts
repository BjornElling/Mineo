import type { JaNej } from '../../schemas/formSchemas';
import { formatPercent } from '../../utils/formatUtils';

/**
 * ÉT sandt sted for, hvad en feriesats BETYDER, og hvilke grænser den har – på begge lønflader
 * (`feriepenge-begreber-contract.md` §2d).
 *
 * Feltet rummer to forskellige ydelser, og den indtastede sats afgør, hvilken der er tale om:
 * - under 12 % er det et **ferietillæg** (1 % – eller et forhøjet ferietillæg på typisk op til ca. 3 %) – lønmodtageren
 *   har løn under ferie;
 * - 12 % og derover er det **feriegodtgørelse** (12 %, 12,5 % eller 15 % ved ret til 6. ferieuge, evt. med et
 *   forhøjet ferietillæg lagt oven i) – lønmodtageren har ikke løn under ferie.
 *
 * Feltets navn skifter ALDRIG med indtastningen. Det følger svaret på «Fuld løn under ferie» på begge flader
 * ({@link ferieSatsFeltnavn}) og er generisk, når der ikke spørges. Al anden brugervendt tekst om satsen bruger ydelsens
 * rigtige navn gennem {@link ferieYdelseNavn}.
 */

/** Skillelinjen: en sats herunder er et ferietillæg, en sats herfra er feriegodtgørelse. */
export const FERIEGODTGOERELSE_MIN_PCT = 12;

/** Over denne sats gives en ikke-blokerende advarsel på begge lønflader. */
export const FERIE_PCT_ADVARSELSGRAENSE = 20;

/** Feriegodtgørelse er aldrig over denne sats; en højere indtastning er en rød feltfejl på begge flader. */
export const FERIE_PCT_MAKS = 25;

/** Under denne sats er et ferietillæg en fejl i erstatningsopgørelsen: ferietillægget er mindst 1 %. */
export const FERIETILLAEG_MIN_PCT = 0.5;

/** Under denne sats gives en ikke-blokerende advarsel om ferietillægget i erstatningsopgørelsen. */
export const FERIETILLAEG_ADVARSEL_UNDER_PCT = 1;

/** Over denne sats gives en ikke-blokerende advarsel om ferietillægget; svarer til 20 % feriegodtgørelse (15 + 6 − 1). */
export const FERIETILLAEG_ADVARSEL_OVER_PCT = 6;

/** Det generiske navn – hvor intet svar afgør ydelsen, og hvor der ingen sats er at navngive den efter. */
export const FERIE_SATS_FELTNAVN = 'Feriegodtgørelse/-tillæg';

export type FerieYdelse = 'feriegodtgoerelse' | 'ferietillaeg';

export const resolveFerieYdelse = (feriePct: number): FerieYdelse =>
  feriePct < FERIEGODTGOERELSE_MIN_PCT ? 'ferietillaeg' : 'feriegodtgoerelse';

const FERIE_YDELSE_NAVN: Readonly<Record<FerieYdelse, string>> = Object.freeze({
  feriegodtgoerelse: 'Feriegodtgørelse',
  ferietillaeg: 'Ferietillæg',
});

/**
 * Satsfeltets navn efter svaret på «Fuld løn under ferie»: med løn under ferie angives ferietillægget, uden angives
 * feriegodtgørelsen. Uden et svar (spørgsmålet stilles ikke, eller satsen omregnes ikke) er navnet det generiske.
 */
export const ferieSatsFeltnavn = (fuldLoenUnderFerie: JaNej | undefined): string => {
  if (fuldLoenUnderFerie === undefined) return FERIE_SATS_FELTNAVN;
  return FERIE_YDELSE_NAVN[fuldLoenUnderFerie === 'Ja' ? 'ferietillaeg' : 'feriegodtgoerelse'];
};

/**
 * En feriegodtgørelse skrevet i feltet «Ferietillæg». Gælder også satser over {@link FERIE_PCT_MAKS}. Offentligt ansatte får
 * mere end 1 %, så dér henvises til satserne på listen.
 */
export const formatFeriegodtgoerelseSomFerietillaegBesked = (feriePct: number, offentligeRegler: boolean): string =>
  `${formatPercent(feriePct)} er en feriegodtgørelse. Ved løn under ferie angives ferietillægget – `
  + `${offentligeRegler ? 'se satslisten' : 'typisk 1 %'}. `
  + 'Programmet omregner det selv, mens skadelidte er uarbejdsdygtig.';

/** Ferielovens tillæg alene. Offentligt ansatte får altid et forhøjet tillæg oveni. */
const LOVENS_FERIETILLAEG_PCT = 1;

/** En offentligt ansats ferietillæg på netop 1 %, fx skrevet, før arbejdsgiveren blev ændret fra privat til offentlig. */
export const resolveManglendeForhoejelseAdvarsel = (feriePct: number | undefined): string | undefined =>
  feriePct === LOVENS_FERIETILLAEG_PCT
    ? `Ferietillægget på ${formatPercent(feriePct)} er uden det forhøjede ferietillæg, som offentligt ansatte får – se satslisten`
    : undefined;

/** Ydelsens navn efter satsen («Feriegodtgørelse»/«Ferietillæg»); uden sats feltets generiske navn. */
export const ferieYdelseNavn = (feriePct: number | undefined): string =>
  feriePct === undefined ? FERIE_SATS_FELTNAVN : FERIE_YDELSE_NAVN[resolveFerieYdelse(feriePct)];

/**
 * Ydelsen for flere satser under ét (fx en tabelkolonne): den fælles ydelse, eller `undefined`, når satserne er
 * blandede eller ingen – en kolonne med både 1 % og 12,5 % rummer netop begge ydelser og navngives generisk.
 */
export const resolveFaellesFerieYdelse = (satser: readonly number[]): FerieYdelse | undefined => {
  const ydelser = new Set(satser.map(resolveFerieYdelse));
  const [eneste] = [...ydelser];
  return ydelser.size === 1 ? eneste : undefined;
};

/** Den røde feltfejl over {@link FERIE_PCT_MAKS} – ens på begge flader og i den manuelle lønudviklingstabel. */
export const FERIE_PCT_OVER_MAKS_BESKED = `Feriegodtgørelse kan ikke overstige ${String(FERIE_PCT_MAKS)} %`;

/**
 * Den gule advarsel mellem {@link FERIE_PCT_ADVARSELSGRAENSE} og {@link FERIE_PCT_MAKS}. Over maksimum har feltet sin
 * egen røde fejl, så advarslen tier dér (højst ét fund pr. felt). Satsen er her altid feriegodtgørelse.
 */
export const resolveHoejFeriePctAdvarsel = (feriePct: number | undefined): string | undefined =>
  feriePct !== undefined && feriePct > FERIE_PCT_ADVARSELSGRAENSE && feriePct <= FERIE_PCT_MAKS
    ? `Feriegodtgørelse over ${String(FERIE_PCT_ADVARSELSGRAENSE)} % er usædvanligt – kontrollér satsen`
    : undefined;
