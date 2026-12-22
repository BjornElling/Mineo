/** Skrivemåder, som satslisterne, oversigten og advarslerne om offentlige lønregler deler. */

import { formatAsAmount } from '../../utils/formatUtils';

export const loenPctTekst = (pct: number): string => `${formatAsAmount(pct, 2)} %`;

/** Et navn inde i en sætning: «grundløn trin 14–42», men «UU-vejledere» og «KL-overenskomst» beholder det store bogstav. */
export const navnISaetning = (navn: string): string =>
  /^\p{Lu}\p{Ll}/u.test(navn) ? `${navn.charAt(0).toLocaleLowerCase('da-DK')}${navn.slice(1)}` : navn;

const OVERENSKOMST_HJAELP = [
  'Passer en sats ikke, vælges «Anden sats» ved satsen. Behold overenskomsten, for den bestemmer, hvordan tillæggene beregnes.',
  'En tjenestemands pension følger ikke satserne her.',
] as const;
const NYT_ANSAETTELSESFORHOLD = 'Skifter skadelidte stilling eller løngruppe undervejs, oprettes et nyt ansættelsesforhold.';

/** Hjælpen ved overenskomsten for en offentligt ansat. Kun Lønindkomst kan have flere ansættelsesforhold. */
export const offentligOverenskomstHjaelp = (flade: 'ansaettelsesforhold' | 'oevrige'): string =>
  [...OVERENSKOMST_HJAELP, ...(flade === 'ansaettelsesforhold' ? [NYT_ANSAETTELSESFORHOLD] : [])].join('\n');

/** Hvornår en offentligt ansats tillæg ikke kan udtrykkes i procent. */
export const OFFENTLIG_BELOEB_HJAELP = 'Vælg «Beløb», når tillæggene ikke kan angives i procent, fx fordi skadelidte er fyldt '
  + '70 år, endnu ikke har ret til pension eller har mange rådighedsvagter.';
