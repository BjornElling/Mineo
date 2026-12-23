/**
 * Hvad siger arbejdsstedets navn om arbejdsgiveren? Bruges kun til at vejlede; programmet udfylder aldrig feltet selv.
 *
 * Alle kendetegn står i {@link KENDETEGN}, så et nyt tilføjes ét sted. Hele ord sammenlignes uden hensyn til store og små
 * bogstaver. Navne, der kun ligner, fx «Kommunekemi» og «Region Taxa», rammes derfor ikke. Foreninger og fonde siger intet,
 * og et offentligt navn lige efter «ved», «for» eller «af» er en anden end arbejdsgiveren. Et interessentskab siger heller
 * intet, for kommunale fællesskaber er ofte I/S.
 */

import type { OffentligtOmraade } from '../../data/offentligeLoenregler';

const KENDETEGN: Readonly<Record<'Privat' | OffentligtOmraade, readonly string[]>> = {
  Privat: ['A/S', 'ApS', 'K/S', 'P/S', 'IVS', String.raw`P\.M\.B\.A\.?`],
  Kommune: ['Kommunes?'],
  Region: [
    String.raw`Region\s+(?:Hovedstaden|Sjælland|Østdanmark|Syddanmark|Midtjylland|Nordjylland)s?`,
    String.raw`(?:Regions|Universitets?)\s*hospital\p{L}*`,
    'Rigshospitalets?',
  ],
  Stat: [
    String.raw`\p{L}*ministeriets?`,
    // «Bestyrelsen» er ikke en styrelse.
    String.raw`\p{L}*(?<!be)styrelsens?`,
    'Politi(?:ets?)?', 'Rigspolitiets?', 'Kriminalforsorgens?', String.raw`Universitet(?:et)?s?(?!\s*hospital)`,
    // «Forsvaret for Naturen» er en forening.
    String.raw`Forsvarets?(?!\s+for(?!\p{L}))`,
  ],
};

const FORENING_ELLER_FOND = String.raw`\p{L}*(?:forening|fond)(?:en)?s?`;
/** «ved Aarhus Universitet»: højst ét ord, institutionens eget navn, står mellem forholdsordet og kendetegnet. */
const IKKE_EFTER_FORHOLDSORD = String.raw`(?<!(?<![\p{L}\p{N}])(?:ved|for|af)\s+(?:[\p{L}\p{N}-]+\s+)?)`;

const helOrd = (kendetegn: readonly string[], foran = ''): RegExp =>
  new RegExp(String.raw`(?<![\p{L}\p{N}])${foran}(?:${kendetegn.join('|')})(?![\p{L}\p{N}])`, 'iu');

const MOENSTRE = {
  Privat: helOrd(KENDETEGN.Privat),
  Kommune: helOrd(KENDETEGN.Kommune, IKKE_EFTER_FORHOLDSORD),
  Region: helOrd(KENDETEGN.Region, IKKE_EFTER_FORHOLDSORD),
  Stat: helOrd(KENDETEGN.Stat, IKKE_EFTER_FORHOLDSORD),
} as const;
const FORENING = helOrd([FORENING_ELLER_FOND]);

export type Navnetolkning =
  | Readonly<{ arbejdsgiver: 'Privat' }>
  | Readonly<{ arbejdsgiver: 'Offentlig'; omraader: readonly OffentligtOmraade[] }>;

/** En selskabsform går forud: «Region Sjælland Taxa ApS» er privat. `undefined`, når navnet intet siger. */
export const tolkArbejdsstedsnavn = (navn: string | undefined): Navnetolkning | undefined => {
  if (navn === undefined) return undefined;
  if (MOENSTRE.Privat.test(navn)) return { arbejdsgiver: 'Privat' };
  if (FORENING.test(navn)) return undefined;
  const omraader = (['Kommune', 'Region', 'Stat'] as const).filter((omraade) => MOENSTRE[omraade].test(navn));
  return omraader.length === 0 ? undefined : { arbejdsgiver: 'Offentlig', omraader };
};

const OMRAADE_TEKST: Readonly<Record<OffentligtOmraade, string>> = { Kommune: 'kommune', Region: 'region', Stat: 'stat' };

/** «navnet «Aarhus Kommune» tyder på en offentlig arbejdsgiver (kommune)». */
export const beskrivNavnetolkning = (navn: string, tolkning: Navnetolkning): string => {
  const omraader = tolkning.arbejdsgiver === 'Privat' ? [] : tolkning.omraader.map((omraade) => OMRAADE_TEKST[omraade]);
  const slags = tolkning.arbejdsgiver === 'Privat'
    ? 'privat arbejdsgiver'
    : `offentlig arbejdsgiver (${omraader.join(' eller ')})`;
  return `navnet «${navn.trim()}» tyder på en ${slags}`;
};
