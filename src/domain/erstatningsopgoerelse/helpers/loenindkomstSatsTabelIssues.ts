import type { StamdataValues } from '../../../schemas/formSchemas';
import { isoToDanish, type ISODateString } from '../../../types/branded';
import { toAnyFieldRef, type FieldDescriptor } from '../../../inputCore/fieldDescriptor';
import type { FieldIssue } from '../../../inputCore/inputIssue';
import { eoLoenindkomstSatsFields } from '../../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import { TILLAEG_ANGIVES_SOM } from '../../../types/loen';
import type { TafCalculationValues } from '../engines/tafCalculationInput';
import { formatDubletDatoBesked } from '../manualRegulationIssues';
import { erTabtArbejdsfortjenesteSektionAktiv } from './eoInputRelevance';
import { isLoenindkomstSatsRowEmpty } from './rowEmpty';
import {
  erLoenindkomstSatsTabelAktiv,
  erSatsKolonneIBrug,
  resolveFoersteSatsRaekkeId,
  sortDateredeSatsRaekker,
  type LoenindkomstSatsTillaegKolonne,
  type SatsbehovInterval,
} from './loenindkomstSatsTabel';
import { erRaekkeCelleLaast } from './loenindkomstSatser';
import {
  resolveLoenindkomstSatsbehov,
  resolveUdaekketSatsperiode,
} from './loenindkomstSatsBehov';

/**
 * Satstabellens regler som røde feltfejl på cellerne (`loenindkomstSatsTabel.ts`). Adskilt fra behovsfunktionen,
 * så indlæsningens omlægning (`loenindkomstSatsTabelMigrering.ts`) kan bruge behovet uden feltkataloget.
 */

const formatDato = (iso: ISODateString): string => isoToDanish(iso) ?? iso;

export const formatManglendeSatserBesked = (udaekket: SatsbehovInterval): string =>
  `Der mangler satser for ${formatDato(udaekket.fra)} til ${formatDato(udaekket.til)}`;

export const SATS_KOLONNE_TOM_BESKED = 'Angiv satsen – skriv 0 %, hvis den ikke længere gælder';
export const SATS_RAEKKE_UDEN_DATO_BESKED = 'Angiv, fra hvilken dato satserne gælder';

const ruleIssue = (field: FieldIssue['field'], code: string, message: string): FieldIssue => Object.freeze({
  kind: 'field' as const,
  code,
  severity: 'error' as const,
  field,
  reason: 'rule' as const,
  message,
});

const TILLAEG_KOLONNER: readonly LoenindkomstSatsTillaegKolonne[] = ['fritvalgPct', 'shSoPct', 'pensionPct'];

/**
 * Satstabellens rækkeregler som røde fejl på de berørte celler. Kun ved angivet løn i Procent-tilstand med et aktivt
 * krav på tabt arbejdsfortjeneste – samme betingelse, som tabellen vises under.
 *
 * - Manglende satser (beslutning A, D, F, G): rød ring på datoen i den tidligste satsrække – dér rettes fejlen, ikke i
 *   lønnen. Uden en dateret række sidder ringen på den udaterede række, og i en tom tabel på den tomme
 *   indtastningsrækkes dato (`resolveFoersteSatsRaekkeId`).
 * - En række med satser, men uden dato, når der er løn, der kræver satser: rækken kan ikke placeres.
 * - To rækker med samme dato: den senere er rød – samme regel og tekst som den manuelle lønudvikling.
 * - En tom celle i en kolonne, der er udfyldt i en anden række (beslutning B). Celler, overenskomsten leverer i hele
 *   rækkens periode, er låste og indgår ikke. Feriegodtgørelsen har sin egen mangelregel (`loenindkomstSatsAssessment.ts`).
 */
export const collectLoenindkomstSatsTabelIssues = (
  values: TafCalculationValues,
  stamdata: Pick<StamdataValues, 'skadedato'>,
): readonly FieldIssue[] => {
  if (!erLoenindkomstSatsTabelAktiv(values.beregnesUdFra) || !erTabtArbejdsfortjenesteSektionAktiv(values)) return [];
  const behovByAf = resolveLoenindkomstSatsbehov(values, stamdata);
  const issues: FieldIssue[] = [];
  const f = eoLoenindkomstSatsFields;
  for (const af of values.loenindkomstAnsaettelsesforhold ?? []) {
    if (af.tillaegAngivesSom === TILLAEG_ANGIVES_SOM.BELOEB) continue;
    const rows = af.loenindkomstSatsTableData ?? [];
    const cell = <T,>(descriptor: FieldDescriptor<T>, rowId: string) => toAnyFieldRef(descriptor.bind(af.id, rowId));
    const behov = behovByAf.get(af.id) ?? [];
    const sorted = sortDateredeSatsRaekker(rows);

    const udaekket = resolveUdaekketSatsperiode(behov, rows);
    const udateredeRaekker = rows.filter((row) => row.dato === undefined && !isLoenindkomstSatsRowEmpty(row));
    if (udaekket !== undefined) {
      const foerste = sorted[0];
      const besked = foerste === undefined
        ? formatManglendeSatserBesked(udaekket)
        : `Satserne gælder først fra ${formatDato(foerste.startDato)}. ${formatManglendeSatserBesked(udaekket)}`;
      const maalRaekkeId = foerste?.row.id ?? udateredeRaekker[0]?.id ?? rows[0]?.id ?? resolveFoersteSatsRaekkeId(af.id);
      const field = cell(f.dato, maalRaekkeId);
      issues.push(ruleIssue(field, `${field.descriptor.id}.udaekket`, besked));
    }
    if (behov.length > 0) {
      for (const row of udateredeRaekker) {
        // Rækken, der allerede bærer beskeden om manglende satser, får ikke en ekstra fejl på samme celle.
        if (udaekket !== undefined && sorted.length === 0 && row.id === udateredeRaekker[0]?.id) continue;
        const field = cell(f.dato, row.id);
        issues.push(ruleIssue(field, `${field.descriptor.id}.udenDato`, SATS_RAEKKE_UDEN_DATO_BESKED));
      }
    }

    const seenDates = new Set<ISODateString>();
    for (const row of rows) {
      if (row.dato === undefined) continue;
      if (seenDates.has(row.dato)) {
        const field = cell(f.dato, row.id);
        issues.push(ruleIssue(field, `${field.descriptor.id}.dublet`, formatDubletDatoBesked(row.dato)));
      }
      seenDates.add(row.dato);
    }

    for (const kolonne of TILLAEG_KOLONNER) {
      const brugerRows = rows.filter((row) => !erRaekkeCelleLaast(af, sorted, row, kolonne));
      if (!erSatsKolonneIBrug(brugerRows, kolonne)) continue;
      for (const row of brugerRows) {
        if (row[kolonne] !== undefined || isLoenindkomstSatsRowEmpty(row)) continue;
        const field = cell(f[kolonne], row.id);
        issues.push(ruleIssue(field, `${field.descriptor.id}.kolonneTom`, SATS_KOLONNE_TOM_BESKED));
      }
    }
  }
  return Object.freeze(issues);
};

