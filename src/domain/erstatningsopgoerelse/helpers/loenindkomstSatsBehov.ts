import type { LoenindkomstAnsaettelsesforhold, LoenindkomstSatsRow, StamdataValues } from '../../../schemas/formSchemas';
import type { ISODateString } from '../../../types/branded';
import { getDayBeforeIso } from '../../../utils/isoDateHelpers';
import { TILLAEG_ANGIVES_SOM } from '../../../types/loen';
import type { TafCalculationValues } from '../engines/tafCalculationInput';
import { resolveSfggDageForAnsaettelser } from '../engines/sfggBeregningsdage';
import { mergeIsoDateRanges } from '../engines/isoRangeAlgebra';
import { buildTafRanges, buildTafRangesUdenEoPeriode } from './indtaegtPerioder';
import { erTabtArbejdsfortjenesteSektionAktiv } from './eoInputRelevance';
import {
  erLoenindkomstSatsTabelAktiv,
  resolveLoenraekkernesSatsbehov,
  sortDateredeSatsRaekker,
  type SatsbehovInterval,
} from './loenindkomstSatsTabel';
import { resolveOverenskomstSatsStarts } from './loenindkomstSatser';
import { resolveOverenskomstSatsBindings } from '../../loen/overenskomstSatser';
import { erOffentligtLoenreguleret } from '../../loen/offentligeYdelserForSag';

/**
 * DEN ENE behovsfunktion: «Hvilke dage skal have satser for dette ansættelsesforhold?»
 *
 * Svaret bruges af dækningskontrollen (rød fejl ved manglende satser), af beregningen (som afviser en dag uden
 * satser i stedet for at falde tilbage til de faste satser) og af indlæsningens omlægning af ældre sager
 * (`loenindkomstSatsTabelMigrering.ts`). Der findes ingen særskilt regel for nogen af dem.
 *
 * Behovet er lønrækkernes perioder med løn (`resolveLoenraekkernesSatsbehov`) og de sygedage, hvor
 * sygeferiegodtgørelsens pension regnes (`resolveSfggDageForAnsaettelser`). Det findes kun ved angivet dags- eller
 * månedsløn med et aktivt krav på tabt arbejdsfortjeneste, og kun i Procent-tilstand: i Beløb-tilstand indtastes
 * tillæggene som beløb, og satserne læses ikke.
 *
 * `medBeloebTilstand` lader indlæsningen beregne behovet også for et ansættelsesforhold i Beløb-tilstand, så den
 * omlagte række er klar, hvis brugeren senere skifter til Procent.
 */
export const resolveLoenindkomstSatsbehov = (
  values: TafCalculationValues,
  stamdata: Pick<StamdataValues, 'skadedato'>,
  options: Readonly<{ medBeloebTilstand?: boolean }> = {},
): ReadonlyMap<string, readonly SatsbehovInterval[]> => {
  const result = new Map<string, readonly SatsbehovInterval[]>();
  if (!erLoenindkomstSatsTabelAktiv(values.beregnesUdFra) || !erTabtArbejdsfortjenesteSektionAktiv(values)) {
    return result;
  }
  const skadedatoISO = stamdata.skadedato;
  const sygedage = resolveSfggDageForAnsaettelser({
    values,
    stamdata,
    // Sygedagene afhænger ikke af tilstanden; perioderne lægges sammen som i `computeTafNettoBeregning`.
    tafRanges: mergeIsoDateRanges(buildTafRanges(values, { skadedatoISO })),
    tafRangesSidenSkaden: mergeIsoDateRanges(buildTafRangesUdenEoPeriode(values, { skadedatoISO })),
  });
  for (const af of values.loenindkomstAnsaettelsesforhold ?? []) {
    if (af.tillaegAngivesSom === TILLAEG_ANGIVES_SOM.BELOEB && options.medBeloebTilstand !== true) continue;
    const intervaller = mergeIsoDateRanges(
      [...resolveLoenraekkernesSatsbehov(af), ...brugerbestemtePensionsdage(af, sygedage.get(af.id) ?? [])],
      { mergeAdjacent: true },
    );
    if (intervaller.length > 0) result.set(af.id, intervaller);
  }
  return result;
};

/**
 * Sygedagene, hvor pensionen er brugerens. En offentligt ansat har ingen, for der er ingen pension af
 * sygeferiegodtgørelsen. For en privat ansat gælder: en sygedag, hvor overenskomsten leverer pensionen, kræver ingen
 * satsrække (`resolveSfggAgPensionPctDecimalForDate`). Kilden kan kun skifte ved overenskomstens satsdatoer, så hvert
 * interval deles dér og prøves på delens første dag.
 */
const brugerbestemtePensionsdage = (
  af: LoenindkomstAnsaettelsesforhold,
  intervaller: readonly SatsbehovInterval[],
): readonly SatsbehovInterval[] => erOffentligtLoenreguleret(af) ? [] : intervaller.flatMap((interval) => {
  const starts = [interval.fra, ...resolveOverenskomstSatsStarts(af, interval.fra, interval.til).filter((dato) => dato > interval.fra)];
  const unikke = Array.from(new Set(starts)).sort();
  return unikke.flatMap((fra, index): SatsbehovInterval[] => {
    const naeste = unikke[index + 1];
    const til = naeste === undefined ? interval.til : getDayBeforeIso(naeste);
    return resolveOverenskomstSatsBindings(af, fra).pensionPct.kind === 'bruger' ? [{ fra, til }] : [];
  });
});

/** Den første dag, ansættelsesforholdet kræver satser for. */
export const resolveFoersteSatsbehovDato = (behov: readonly SatsbehovInterval[]): ISODateString | undefined =>
  behov[0]?.fra;

/**
 * Behovet fra mergeIsoDateRanges er sorteret og sammenlagt. Vis kun det første sammenhængende hul i dækningen,
 * så beskeden ikke efterlyser satser for en mellemliggende periode uden løn eller sygedage.
 */
export const resolveUdaekketSatsperiode = (
  behov: readonly SatsbehovInterval[],
  rows: readonly LoenindkomstSatsRow[],
): SatsbehovInterval | undefined => {
  const foersteBehov = behov[0];
  if (foersteBehov === undefined) return undefined;
  const foersteDato = sortDateredeSatsRaekker(rows)[0]?.startDato;
  if (foersteDato === undefined || foersteDato > foersteBehov.til) return foersteBehov;
  if (foersteDato <= foersteBehov.fra) return undefined;
  return { fra: foersteBehov.fra, til: getDayBeforeIso(foersteDato) };
};

/**
 * Ansættelsesforholdene, hvis satsbehov ikke er dækket af satstabellen. Deres tillæg kan ikke regnes; dækningskontrollen
 * melder dem og spærrer beregningen. En kontrol, der selv regner indkomsten uden for den spærrede gren (fx en samlet
 * negativ løn), springer dem over frem for at regne med en gættet sats – den røde fejl står allerede på tabellen.
 */
export const resolveAnsaettelserMedUdaekkedeSatser = (
  values: TafCalculationValues,
  stamdata: Pick<StamdataValues, 'skadedato'>,
): ReadonlySet<string> => {
  const behovByAf = resolveLoenindkomstSatsbehov(values, stamdata);
  return new Set((values.loenindkomstAnsaettelsesforhold ?? [])
    .filter((af) => resolveUdaekketSatsperiode(behovByAf.get(af.id) ?? [], af.loenindkomstSatsTableData ?? []) !== undefined)
    .map((af) => af.id));
};
