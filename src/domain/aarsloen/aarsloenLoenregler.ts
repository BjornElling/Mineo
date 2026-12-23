/**
 * Årslønnens lønregler: rækkernes tillæg, de satser siden og dokumentet viser, og de satser, der mangler.
 *
 * Side, beregning, advarsler og dokument læser alle rækkens beløb her, så de ikke kan regne hver sit tal.
 */

import type { AarsloenValues, StandardLoenTableRow } from '../../schemas/formSchemas';
import { dateToISO, parseISODate, type ISODateString } from '../../types/branded';
import { getDayBeforeIso } from '../../utils/isoDateHelpers';
import { countInclusiveUtcDays } from '../../utils/utcDayMath';
import { resolveFerieYdelse } from '../loen/feriePctYdelse';
import { ANDEN_SATS, type Ydelsesopslag } from '../loen/kl/klRegelsaetOpslag';
import {
  harOverenskomstensFerieydelse,
  offentligeSatserFraOpslag,
  resolveOffentligeSkaeringsdatoer,
  resolveOffentligtRegelsaet,
  resolveYdelserForSag,
  samlSatsmangler,
  type OffentligeSatser,
  type OffentligLoenejer,
  type SatsmangelIPeriode,
} from '../loen/offentligeYdelserForSag';
import { harLoenIRaekken, hasIndtastetLoenoplysninger } from '../standardLoen/loenoplysningerInput';
import { beregnAarsloenLoenpakke, type AarsloenLoenpakke, type AarsloenRaekkeandel } from './aarsloenLoenpakke';
import { parseAarsloenRowInterval } from './aarsloenRowInterval';
import { erAarsloenSjetteFerieugeISatsen, resolveAarsloenFuldLoenUnderFerie } from '../policies/aarsloenPolicy';
import { resolveAarsloenOverenskomstValg, resolveAarsloenSatsdato, resolveAarsloenTillaegsMode } from './aarsloenTillaeg';
import {
  calculateStandardLoenRowDerived,
  type StandardLoenRateSegment,
  type StandardLoenRowDerived,
} from './standardLoenRowCalculations';

/** Tabellens fem satser og for en offentligt ansat de ydelser, beløbene regnes af. */
export type AarsloenSatser = Partial<OffentligeSatser>;

export type AarsloenLoenregler = Readonly<{
  beregnRaekke: (row: StandardLoenTableRow) => StandardLoenRowDerived;
  /** Satserne til visning. Tom, når rækkerne ikke er regnet med de samme satser. */
  satser: AarsloenSatser;
  erOffentlig: boolean;
  /** Skal feriesatsen angives, fordi hverken et valg eller overenskomsten giver den? */
  kraeverFeriesats: boolean;
  /** Ansættelsen, som satsopslaget ser den, og de dage, rækkerne dækker. Uden løn i tabellen kendes dagene ikke. */
  ansaettelse: OffentligLoenejer;
  svar: 'Ja' | 'Nej';
  dage: Readonly<{ fra: ISODateString; til: ISODateString }> | undefined;
  mangler: readonly SatsmangelIPeriode[];
  /** Kan rækkernes tillæg ikke regnes ud, fordi en sats mangler, eller ingen dato siger, hvilke satser der gælder? */
  satserUkendte: boolean;
  /** En offentligt ansats lønpakke over alle rækker, når rækkernes viste løn tilsammen er `aarsloen`. */
  loenpakkeFor: (aarsloen: number) => AarsloenLoenpakke | undefined;
}>;

type DateretSegment = Readonly<{ fra: ISODateString; til: ISODateString; opslag: Ydelsesopslag }>;

/**
 * Ejeren og svaret på, om satsen er et ferietillæg. Årsløn regner med den faktiske ydelse og omregner aldrig: en skrevet
 * sats på mindst 12 % er feriegodtgørelsen, en lavere er ferietillægget.
 */
const resolveEjer = (values: AarsloenValues): Readonly<{ ejer: OffentligLoenejer; svar: 'Ja' | 'Nej' }> => {
  const ejer: OffentligLoenejer = {
    ...resolveAarsloenOverenskomstValg(values),
    feriePct: values.feriePct,
    fritvalgPct: values.fritvalgPct,
    shSoPct: values.shSoPct,
    pensionPct: values.pensionPct,
    // Alle andre offentligt ansatte end statens timelønnede har som udgangspunkt ret til 6. ferieuge.
    retTilSjetteFerieuge: erAarsloenSjetteFerieugeISatsen(values) && !values.retTilSjetteFerieuge ? 'Nej' : 'Ja',
  };
  const erSkrevet = values.feriePct !== undefined
    && (values.ferietillaegSatsvalg === undefined || values.ferietillaegSatsvalg === ANDEN_SATS);
  if (!erSkrevet) return { ejer, svar: resolveAarsloenFuldLoenUnderFerie(values) ? 'Ja' : 'Nej' };
  return { ejer, svar: resolveFerieYdelse(values.feriePct ?? 0) === 'feriegodtgoerelse' ? 'Nej' : 'Ja' };
};

const antalDage = (fra: ISODateString, til: ISODateString): number => {
  const [start, slut] = [parseISODate(fra), parseISODate(til)];
  return start && slut ? countInclusiveUtcDays(start, slut) ?? 0 : 0;
};

const sammeSatser = (a: AarsloenSatser, b: AarsloenSatser): boolean =>
  JSON.stringify(a.offentligeYdelser) === JSON.stringify(b.offentligeYdelser);

export const resolveAarsloenLoenregler = (values: AarsloenValues): AarsloenLoenregler => {
  const mode = resolveAarsloenTillaegsMode(values.tillaegAngivesSom);
  const { ejer, svar } = resolveEjer(values);
  if (mode === 'beloeb' || resolveOffentligtRegelsaet(ejer) === undefined) {
    const satser: AarsloenSatser = {
      feriePct: values.feriePct,
      fritvalgPct: values.fritvalgPct,
      shSoPct: values.shSoPct,
      storeBededagPct: values.storeBededagPct,
      pensionPct: values.pensionPct,
    };
    return {
      beregnRaekke: (row) => calculateStandardLoenRowDerived(row, satser, { mode }),
      satser,
      erOffentlig: false,
      kraeverFeriesats: false,
      ansaettelse: ejer,
      svar,
      dage: undefined,
      mangler: [],
      satserUkendte: false,
      loenpakkeFor: () => undefined,
    };
  }

  const opslagPaa = (dato: ISODateString): Ydelsesopslag => {
    const opslag = resolveYdelserForSag(ejer, dato, 'ferietillaeg', svar);
    if (opslag === null) throw new Error('Årslønnen følger ikke de offentlige lønregler');
    return opslag;
  };
  const segmenterFor = (fra: ISODateString, til: ISODateString): readonly DateretSegment[] => {
    const starts = [fra, ...resolveOffentligeSkaeringsdatoer(ejer, fra, til)];
    return starts.map((start, index) => {
      const naeste = starts[index + 1];
      return { fra: start, til: naeste === undefined ? til : getDayBeforeIso(naeste), opslag: opslagPaa(start) };
    });
  };
  const intervalFor = (row: StandardLoenTableRow): Readonly<{ fra: ISODateString; til: ISODateString }> | undefined => {
    const interval = parseAarsloenRowInterval(row, values.loenperiode);
    const fra = interval ? dateToISO(interval.start) : undefined;
    const til = interval ? dateToISO(interval.end) : undefined;
    return fra && til ? { fra, til } : undefined;
  };

  // Med en overenskomst gælder satserne på reguleringsdatoen for alle rækker. Ellers gælder satserne på rækkens egne dage,
  // og en række uden en brugbar periode følger tabellens seneste dag.
  const satsdato = values.tillaegAngivesSom === 'overenskomst' ? resolveAarsloenSatsdato(values.reguleringsdato) : undefined;
  // En række uden løn bruger ingen satser og må ikke spærre, fordi satserne ikke kendes i dens periode.
  const raekkerMedLoen = values.tableData.filter(harLoenIRaekken);
  const intervaller = (raekkerMedLoen.length > 0 ? raekkerMedLoen : values.tableData).flatMap((row) => intervalFor(row) ?? []);
  const faelles = satsdato ?? (values.tillaegAngivesSom === 'overenskomst'
    ? undefined
    : intervaller.map(({ til }) => til).sort().at(-1));
  const foersteDag = intervaller.map(({ fra }) => fra).sort()[0];
  const segmenter = satsdato !== undefined
    ? [{ fra: satsdato, til: satsdato, opslag: opslagPaa(satsdato) }]
    : values.tillaegAngivesSom === 'overenskomst' ? [] : intervaller.flatMap(({ fra, til }) => segmenterFor(fra, til));
  const faellesSatser = faelles === undefined ? null : offentligeSatserFraOpslag(opslagPaa(faelles));

  const rateSegmenter = (row: StandardLoenTableRow): readonly StandardLoenRateSegment[] => {
    const interval = satsdato === undefined && values.tillaegAngivesSom !== 'overenskomst' ? intervalFor(row) : undefined;
    return interval === undefined ? [] : segmenterFor(interval.fra, interval.til).flatMap(({ fra, til, opslag }) => {
      const satser = offentligeSatserFraOpslag(opslag);
      return satser === null ? [] : [{ fra, til, satser }];
    });
  };
  const anvendte = segmenter.flatMap(({ opslag }) => offentligeSatserFraOpslag(opslag) ?? []);
  const [foerste] = anvendte;
  const harLoen = hasIndtastetLoenoplysninger(values.tableData);
  const dage = satsdato !== undefined
    ? { fra: satsdato, til: satsdato }
    : foersteDag === undefined || faelles === undefined ? undefined : { fra: foersteDag, til: faelles };
  const satserUkendte = harLoen && (faellesSatser === null || anvendte.length < segmenter.length);
  const andeleFor = (row: StandardLoenTableRow): readonly AarsloenRaekkeandel[] => {
    const dele = rateSegmenter(row).flatMap(({ fra, til, satser }) =>
      satser.offentligeYdelser === undefined ? [] : [{ dage: { fra, til }, ydelser: satser.offentligeYdelser }]);
    if (dele.length === 0) return faellesSatser === null ? [] : [{ andel: 1, dage: undefined, ydelser: faellesSatser.offentligeYdelser }];
    const antal = dele.map((del) => antalDage(del.dage.fra, del.dage.til));
    const ialt = antal.reduce((sum, dageIDelen) => sum + dageIDelen, 0);
    return dele.map((del, index) => ({ ...del, andel: antal[index] / ialt }));
  };
  return {
    // Mangler en sats, spærrer `mangler` beregningen, og løntabellen viser «—».
    beregnRaekke: (row) => calculateStandardLoenRowDerived(row, faellesSatser ?? {}, {
      mode, loenperiode: values.loenperiode, rateSegments: rateSegmenter(row),
    }),
    satser: foerste !== undefined && anvendte.length === segmenter.length && anvendte.every((satser) => sammeSatser(satser, foerste))
      ? foerste
      : {},
    erOffentlig: true,
    kraeverFeriesats: values.feriePct === undefined && !harOverenskomstensFerieydelse(ejer, svar),
    ansaettelse: ejer,
    svar,
    dage,
    mangler: harLoen ? samlSatsmangler(segmenter) : [],
    satserUkendte,
    loenpakkeFor: (aarsloen) => dage === undefined || satserUkendte ? undefined : beregnAarsloenLoenpakke({
      tableData: values.tableData, andeleFor, aarsloen, ejer, satsdato: dage.til,
    }),
  };
};
