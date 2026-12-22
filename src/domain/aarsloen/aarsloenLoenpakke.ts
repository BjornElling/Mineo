/**
 * Årslønnens lønpakke for en offentligt ansat: lønnen og hver ydelse lagt sammen over tabellens rækker.
 *
 * Rækkernes beløb er afrundet hver for sig, og årslønnen er summen af dem. Den øre eller to, som linjerne kan afvige med,
 * lægges på de linjer, der ligger tættest på at blive rundet den vej, så opstillingen altid ender på årslønnen.
 */

import type { AarsloenValues, StandardLoenTableRow } from '../../schemas/formSchemas';
import type { ISODateString } from '../../types/branded';
import { roundByMethod } from '../../utils/rounding';
import { parseAmount } from '../../utils/numberParsing';
import type { GaeldendeYdelse } from '../loen/kl/klRegelsaetOpslag';
import { resolveYdelsesnoter } from '../loen/loenpakkeOversigt';
import type { OffentligLoenejer } from '../loen/offentligeYdelserForSag';
import { beskrivYdelser, resolveKildetekster, resolveYdelseslinjer } from '../loen/ydelseslinjer';

/** Den del af en række, der er regnet med de samme ydelser. Dagene mangler, når én dags satser gælder alle rækker. */
export type AarsloenRaekkeandel = Readonly<{
  andel: number;
  dage: Readonly<{ fra: ISODateString; til: ISODateString }> | undefined;
  ydelser: readonly GaeldendeYdelse[];
}>;

export type AarsloenPakkelinje = Readonly<{
  navn: string;
  sats?: string;
  grundlag?: string;
  beloeb: number;
}>;

export type AarsloenLoenpakke = Readonly<{
  /** Perioderne med hver sine satser. Dagene er kun med, når der er flere. */
  perioder: readonly Readonly<{
    dage: Readonly<{ fra: ISODateString; til: ISODateString }> | undefined;
    linjer: readonly AarsloenPakkelinje[];
  }>[];
  /** ATP og andet, som der ikke beregnes tillæg af. */
  oevrigt: number;
  ialt: number;
  noter: readonly string[];
  kilder: readonly string[];
}>;

const tilOere = (kroner: number): number => roundByMethod(kroner * 100, 0, 'halfAwayFromZero');

/** Afrunder beløbene til øre, så de tilsammen er `sumOere`. Afvigelsen lægges, hvor den flytter mindst. */
const afrundTilSum = (beloeb: readonly number[], sumOere: number): readonly number[] => {
  const oere = beloeb.map(tilOere);
  const rest = sumOere - oere.reduce((sum, vaerdi) => sum + vaerdi, 0);
  const retning = Math.sign(rest);
  const raekkefoelge = beloeb
    .map((vaerdi, index) => ({ index, afstand: (vaerdi * 100 - oere[index]) * retning }))
    .filter(({ index }) => oere[index] !== 0)
    .sort((a, b) => b.afstand - a.afstand);
  for (let brugt = 0; raekkefoelge.length > 0 && brugt < Math.abs(rest); brugt += 1) {
    oere[raekkefoelge[brugt % raekkefoelge.length].index] += retning;
  }
  return oere.map((vaerdi) => vaerdi / 100);
};

type Post = Readonly<{ navn: string; sats?: string; grundlag?: string }> & { beloeb: number };
type Periode = {
  dage: Readonly<{ fra: ISODateString; til: ISODateString }> | undefined;
  loen: Post[];
  ydelser: Post[];
};

const LOENNAVNE = { samlet: 'Løn', pensionsgivende: 'Pensionsgivende løn', ikkePensionsgivende: 'Ikke-pensionsgivende løn' } as const;

const laegSammen = (poster: readonly Post[]): number => poster.reduce((sum, { beloeb }) => sum + beloeb, 0);

export const beregnAarsloenLoenpakke = (
  { tableData, andeleFor, aarsloen, ejer, satsdato }: Readonly<{
    tableData: AarsloenValues['tableData'];
    andeleFor: (row: StandardLoenTableRow) => readonly AarsloenRaekkeandel[];
    /** Summen af rækkernes viste «Samlet løn». */
    aarsloen: number;
    ejer: OffentligLoenejer;
    /** Datoen, noterne gælder. */
    satsdato: ISODateString;
  }>,
): AarsloenLoenpakke | undefined => {
  const perioder = new Map<string, Periode>();
  const brugte: GaeldendeYdelse[] = [];
  const harIkkePensionsgivende = tableData.some((row) => parseAmount(row.col4) !== 0);
  let oevrigt = 0;
  for (const row of tableData) {
    const pensionsgivende = parseAmount(row.col2) + parseAmount(row.col3);
    const ikkePensionsgivende = parseAmount(row.col4);
    oevrigt += parseAmount(row.col5);
    if (pensionsgivende === 0 && ikkePensionsgivende === 0) continue;
    for (const { andel, dage, ydelser } of andeleFor(row)) {
      const beskrevet = beskrivYdelser(ydelser, harIkkePensionsgivende);
      const noegle = JSON.stringify(beskrevet);
      const fundet = perioder.get(noegle);
      const periode: Periode = fundet ?? {
        dage,
        loen: harIkkePensionsgivende
          ? [{ navn: LOENNAVNE.pensionsgivende, beloeb: 0 }, { navn: LOENNAVNE.ikkePensionsgivende, beloeb: 0 }]
          : [{ navn: LOENNAVNE.samlet, beloeb: 0 }],
        ydelser: beskrevet.map(({ ydelse, sats, grundlag }) => ({ navn: ydelse, sats, grundlag, beloeb: 0 })),
      };
      if (fundet === undefined) {
        perioder.set(noegle, periode);
        brugte.push(...ydelser.filter(({ art }) => harIkkePensionsgivende || art !== 'pensionAfArbejdstidstillaeg'));
      } else if (dage !== undefined && fundet.dage !== undefined) {
        fundet.dage = {
          fra: dage.fra < fundet.dage.fra ? dage.fra : fundet.dage.fra,
          til: dage.til > fundet.dage.til ? dage.til : fundet.dage.til,
        };
      }
      periode.loen[0].beloeb += pensionsgivende * andel;
      if (harIkkePensionsgivende) periode.loen[1].beloeb += ikkePensionsgivende * andel;
      resolveYdelseslinjer({ pensionsgivende: pensionsgivende * andel, ikkePensionsgivende: ikkePensionsgivende * andel }, ydelser)
        // En række uden ikke-pensionsgivende løn har færre linjer end perioden, så linjerne findes på navnet.
        .forEach(({ ydelse, uafrundet }) => {
          const post = periode.ydelser.find(({ navn }) => navn === ydelse);
          if (post === undefined) throw new Error(`Perioden mangler linjen «${ydelse}»`);
          post.beloeb += uafrundet;
        });
    }
  }
  if (perioder.size === 0) return undefined;

  const sorterede = [...perioder.values()].sort((a, b) => (a.dage?.fra ?? '').localeCompare(b.dage?.fra ?? ''));
  const loenposter = sorterede.flatMap(({ loen }) => loen);
  const ydelsesposter = sorterede.flatMap(({ ydelser }) => ydelser);
  const loenOere = tilOere(laegSammen(loenposter));
  const saetBeloeb = (poster: readonly Post[], sumOere: number): void => {
    afrundTilSum(poster.map(({ beloeb }) => beloeb), sumOere).forEach((beloeb, index) => { poster[index].beloeb = beloeb; });
  };
  saetBeloeb(ydelsesposter, tilOere(aarsloen) - loenOere - tilOere(oevrigt));
  saetBeloeb(loenposter, loenOere);
  return {
    perioder: sorterede.map(({ dage, loen, ydelser }) => ({
      dage: sorterede.length > 1 ? dage : undefined,
      linjer: [...loen, ...ydelser],
    })),
    oevrigt: tilOere(oevrigt) / 100,
    ialt: aarsloen,
    noter: resolveYdelsesnoter(ejer, satsdato, brugte),
    kilder: resolveKildetekster(brugte),
  };
};
