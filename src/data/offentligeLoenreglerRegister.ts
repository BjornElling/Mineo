/** Samler områdernes fælles aftaler og regelsættene. Dataene valideres, når de indlæses. */

import { KL_FAELLESAFTALER } from './KL/klFaellesaftaler';
import { REGELSAET_30_11 } from './KL/regelsaet/30.11';
import { REGELSAET_31_01 } from './KL/regelsaet/31.01';
import { REGELSAET_50_01 } from './KL/regelsaet/50.01';
import { REGELSAET_60_01 } from './KL/regelsaet/60.01';
import { REGELSAET_61_01 } from './KL/regelsaet/61.01';
import { REGELSAET_70_01 } from './KL/regelsaet/70.01';
import { REGELSAET_73_01 } from './KL/regelsaet/73.01';
import { RLTN_FAELLESAFTALER } from './RLTN/rltnFaellesaftaler';
import { STAT_FAELLESAFTALER } from './Stat/statFaellesaftaler';
import {
  validerOffentligeLoenregler,
  type OffentligeLoenregler,
  type OffentligtOmraade,
  type Regelsaet,
} from './offentligeLoenregler';

const EGEN_SATS = { slags: 'egenSats' } as const;

/** Dækker mange overenskomster: Pension og fritvalg skrives fra lønsedlen, og fra 2028 er supplementet ukendt. */
const generelt = (
  id: string,
  navn: string,
  omraade: OffentligtOmraade,
  forhaandsvalgtFerieydelsesgruppe?: Regelsaet['forhaandsvalgtFerieydelsesgruppe'],
): Regelsaet => ({ id, navn, omraade, pension: EGEN_SATS, fritvalg: EGEN_SATS, forhaandsvalgtFerieydelsesgruppe });

export const OFFENTLIGE_LOENREGLER: OffentligeLoenregler = {
  omraader: { Kommune: KL_FAELLESAFTALER, Region: RLTN_FAELLESAFTALER, Stat: STAT_FAELLESAFTALER },
  // Nøglerne er id'erne i `overenskomstRates.ts`.
  overenskomster: {
    'laerer-overenskomsten': REGELSAET_50_01,
    'hk-kl-administration-it': REGELSAET_30_11,
    'paedagog-overenskomsten': REGELSAET_60_01,
    'paedagogmedhjaelper-overenskomsten': REGELSAET_61_01,
    'sosu-overenskomsten': REGELSAET_73_01,
    'sygeplejerske-overenskomsten': REGELSAET_70_01,
    'akademiker-overenskomsten': REGELSAET_31_01,
    'kl-overenskomst': generelt('kl-generel', 'KL-overenskomst', 'Kommune'),
    'rltn-overenskomst': generelt('rltn-generel', 'RLTN-overenskomst', 'Region'),
  },
  udenOverenskomst: {
    Kommune: generelt('kommune-uden-overenskomst', 'Kommunal arbejdsgiver', 'Kommune'),
    Region: generelt('region-uden-overenskomst', 'Regional arbejdsgiver', 'Region'),
    // Staten har én sats pr. ansættelsesform, så der er intet at vælge mellem.
    Stat: generelt('stat-uden-overenskomst', 'Statslig arbejdsgiver', 'Stat', {
      loenUnderFerie: 'stat-ferietillaeg',
      feriegodtgoerelseEfterValg: 'stat-paragraf-16-valg',
      timeloennet: 'stat-timeloennet',
    }),
  },
};

validerOffentligeLoenregler(OFFENTLIGE_LOENREGLER);
