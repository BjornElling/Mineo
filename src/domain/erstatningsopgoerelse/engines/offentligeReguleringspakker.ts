/**
 * Lønpakkerne bag en offentligt ansats regulering, som bilaget «Regulering» stiller dem op: én pakke for hver dato, en sats
 * eller lønnen ændrer sig.
 *
 * Alt læses af reguleringsbeviset. Pakkens sum er summen af de viste beløb, så både opstillingen og indekset kan efterregnes.
 */

import type { ISODateString } from '../../../types/branded';
import { round2, sumRoundedValues } from '../../../utils/roundingShortcuts';
import type { GaeldendeYdelse } from '../../loen/kl/klRegelsaetOpslag';
import type { Pakkekomponenter } from '../../loen/loenpakkeregler';
import { resolveYdelseslinjer } from '../../loen/ydelseslinjer';
import type { LoenudviklingSegment } from '../shared/eoTypes';
import type { Loenpakke } from '../../loen/ferieydelse';

export type Reguleringspakkelinje = Readonly<{
  navn: string;
  sats?: string;
  grundlag?: string;
  beloeb: number;
}>;

export type Reguleringspakke = Readonly<{
  dato: ISODateString;
  linjer: readonly Reguleringspakkelinje[];
  ialt: number;
  ydelser: readonly GaeldendeYdelse[];
}>;

/** Pakkerne i én tilstand. `loenpakke` er kun med, når tilstandene har hver sin. */
export type Reguleringspakkegruppe = Readonly<{
  loenpakke: Loenpakke | undefined;
  pakker: readonly Reguleringspakke[];
}>;

/** Pakkens sum, som den vises. `undefined`, når de private regler gælder. */
export const resolveVistPakkesum = (komponenter: Pakkekomponenter): number | undefined =>
  komponenter.offentligeYdelser === undefined ? undefined : sumRoundedValues([
    komponenter.baseValue,
    ...resolveYdelseslinjer({ pensionsgivende: komponenter.baseValue, ikkePensionsgivende: 0 }, komponenter.offentligeYdelser)
      .map(({ beloeb }) => beloeb),
  ], round2);

const buildPakke = (
  dato: ISODateString,
  komponenter: Pakkekomponenter,
  loen: Readonly<{ navn: string; uden: number | undefined; tillaeg: number | undefined }>,
): Reguleringspakke | undefined => {
  const { offentligeYdelser: ydelser, baseValue } = komponenter;
  if (ydelser === undefined) return undefined;
  const harTillaeg = loen.uden !== undefined && loen.tillaeg !== undefined && loen.tillaeg > 0;
  const loenlinjer: readonly Reguleringspakkelinje[] = harTillaeg && loen.uden !== undefined
    ? [
      { navn: loen.navn, beloeb: round2(loen.uden) },
      { navn: 'Særlige lønforhold', beloeb: round2(round2(baseValue) - round2(loen.uden)) },
    ]
    : [{ navn: loen.navn, beloeb: round2(baseValue) }];
  const linjer = [
    ...loenlinjer,
    ...resolveYdelseslinjer({ pensionsgivende: baseValue, ikkePensionsgivende: 0 }, ydelser)
      .map(({ ydelse, sats, grundlag, beloeb }) => ({ navn: ydelse, sats, grundlag, beloeb })),
  ];
  return {
    dato,
    linjer,
    ialt: sumRoundedValues(linjer.map(({ beloeb }) => beloeb), round2),
    // Reguleringen er uden ikke-pensionsgivende løn. Pensionen af den har derfor hverken en linje eller en kilde.
    ydelser: ydelser.filter(({ art }) => art !== 'pensionAfArbejdstidstillaeg'),
  };
};

const pakkerFor = (segmenter: readonly LoenudviklingSegment[], loennavn: string): readonly Reguleringspakke[] => {
  const prDato = new Map<ISODateString, Reguleringspakke>();
  const tilfoej = (pakke: Reguleringspakke | undefined): void => {
    if (pakke !== undefined) prDato.set(pakke.dato, pakke);
  };
  for (const { regulering: bevis } of segmenter) {
    if (!bevis?.referenceComponents || !bevis.periodComponents) continue;
    if (bevis.referenceDate) {
      tilfoej(buildPakke(bevis.referenceDate, bevis.referenceComponents, {
        navn: loennavn, uden: bevis.referenceWageBaseValue, tillaeg: bevis.referenceWageSupplement,
      }));
    }
    if (bevis.periodRateDate) {
      tilfoej(buildPakke(bevis.periodRateDate, bevis.periodComponents, {
        navn: loennavn, uden: bevis.wageBaseValue, tillaeg: bevis.wageSupplement,
      }));
    }
  }
  // En dato, hvor intet i pakken ændrer sig, har ingen selvstændig opstilling.
  return [...prDato.values()]
    .sort((a, b) => a.dato.localeCompare(b.dato))
    .filter((pakke, index, alle) => index === 0 || JSON.stringify(pakke.linjer) !== JSON.stringify(alle[index - 1].linjer));
};

/** `null`, når de private regler gælder, eller reguleringen ikke bruger lønpakker. */
export const buildOffentligeReguleringspakker = (
  segmenter: readonly LoenudviklingSegment[],
  loennavn: string,
): readonly Reguleringspakkegruppe[] | null => {
  const fuld = pakkerFor(segmenter.filter(({ tilstand }) => tilstand !== 'delvist-uarbejdsdygtig'), loennavn);
  const delvis = pakkerFor(segmenter.filter(({ tilstand }) => tilstand === 'delvist-uarbejdsdygtig'), loennavn);
  if (fuld.length === 0 && delvis.length === 0) return null;
  if (fuld.length === 0 || delvis.length === 0) return [{ loenpakke: undefined, pakker: fuld.length === 0 ? delvis : fuld }];
  const linjerPaa = new Map(fuld.map(({ dato, linjer }) => [dato, JSON.stringify(linjer)]));
  const erForskellige = delvis.some(({ dato, linjer }) => {
    const modsvar = linjerPaa.get(dato);
    return modsvar !== undefined && modsvar !== JSON.stringify(linjer);
  });
  return erForskellige
    ? [{ loenpakke: 'feriegodtgoerelse', pakker: fuld }, { loenpakke: 'ferietillaeg', pakker: delvis }]
    : [{ loenpakke: undefined, pakker: pakkerFor(segmenter, loennavn) }];
};
