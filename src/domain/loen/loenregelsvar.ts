/** Teksten, når «Arbejdsgiver» eller «Offentligt område» mangler. Den nævner, hvad arbejdsstedets navn tyder på. */

import { capitalizeFirstCharDa } from '../../utils/formatUtils';
import { beskrivNavnetolkning, tolkArbejdsstedsnavn } from './arbejdsgiverNavn';

export type Loenregelsvarfelt = 'arbejdsgiver' | 'offentligtOmraade';

const MANGLER: Readonly<Record<Loenregelsvarfelt, string>> = {
  arbejdsgiver: 'Arbejdsgiver er ikke valgt – vælg privat eller offentlig',
  offentligtOmraade: 'Offentligt område er ikke valgt – vælg kommune, region eller stat',
};

export const manglendeLoenregelsvarBesked = (felt: Loenregelsvarfelt, navnPaaArbejdssted?: string | undefined): string => {
  const tolkning = tolkArbejdsstedsnavn(navnPaaArbejdssted);
  if (navnPaaArbejdssted === undefined || tolkning === undefined) return MANGLER[felt];
  // Et privat navn kan ikke hjælpe med at vælge område.
  if (felt === 'offentligtOmraade' && tolkning.arbejdsgiver === 'Privat') return MANGLER[felt];
  return `${MANGLER[felt]}. ${capitalizeFirstCharDa(beskrivNavnetolkning(navnPaaArbejdssted, tolkning))}`;
};
