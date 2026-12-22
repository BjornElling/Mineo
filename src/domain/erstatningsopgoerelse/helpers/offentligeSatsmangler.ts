/**
 * Satserne, som ikke kan fastslås for en offentligt ansat, og som beregningen har brug for.
 *
 * En ukendt sats regnes aldrig som 0 %. Beregningen kaster i stedet, så denne kontrol skal finde præcis de samme dage og
 * lønpakker: lønrækkerne, indtægten på reguleringsdatoen og lønudviklingen i perioderne med tabt arbejdsfortjeneste.
 */

import { eoAngivetLoenFields, eoEmploymentFields } from '../../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import { toAnyFieldRefWithLabel, type FieldRef } from '../../../inputCore/fieldDescriptor';
import type { FieldIssue } from '../../../inputCore/inputIssue';
import type { InputReader } from '../../../inputCore/inputReader';
import type { StamdataValues } from '../../../schemas/formSchemas';
import type { ISODateString } from '../../../types/branded';
import type { Loenpakke } from '../../loen/ferieydelse';
import {
  beskrivSatsmangler,
  erManglendeSatsvalg,
  resolveOffentligtRegelsaet,
  type SatsmangelIPeriode,
  type Satsindtastning,
} from '../../loen/offentligeYdelserForSag';
import { resolveSfggSource, sfggKildeUsesReferenceperiode } from '../engines/sfggKilde';
import type { TafCalculationValues } from '../engines/tafCalculationInput';
import { getAngivetLoenOpreguleresFraDato, resolveLoenudviklingKilde, type LoenudviklingSource } from './angivetLoenHelpers';
import { erTabtArbejdsfortjenesteSektionAktiv, resolveLoenregelvalgVedAngivetLoen } from './eoInputRelevance';
import { resolveAnvendtReguleringsdato } from './eoSharedUtils';
import { buildBeregningsperiodeRange, buildTafRanges } from './indtaegtPerioder';
import { resolveLoenraekkernesSatsbehov } from './loenindkomstSatsTabel';
import { findOffentligeSatsmangler } from './loenindkomstSatser';
import { konstantLoenpakke, omregnesFeriesats, resolveLoenpakkeFordeling } from './loenpakke';
import { findSatsmanglerIRegulering, resolveOffentligReguleringskilde } from './offentligRegulering';

type SagensStamdata = Pick<StamdataValues, 'skadedato'>;

/** Manglerne for hvert ansættelsesforhold og for den angivne løn, nøglet på kildens id. */
export const findSagensSatsmangler = (
  values: TafCalculationValues,
  stamdata: SagensStamdata,
): ReadonlyMap<string, readonly SatsmangelIPeriode[]> => {
  const fundet = new Map<string, SatsmangelIPeriode[]>();
  if (!erTabtArbejdsfortjenesteSektionAktiv(values)) return fundet;
  const tilfoej = (id: string, mangler: readonly SatsmangelIPeriode[]): void => {
    if (mangler.length > 0) fundet.set(id, [...(fundet.get(id) ?? []), ...mangler]);
  };
  const fordeling = resolveLoenpakkeFordeling(values);
  const periode = values.beregnesUdFra === 'Beregningsperiode' ? buildBeregningsperiodeRange(values) : undefined;
  const reguleringsdatoFor = (kilde: LoenudviklingSource): ISODateString | undefined => resolveAnvendtReguleringsdato({
    beregnesUdFra: values.beregnesUdFra,
    angivetLoenMetodeOpreguleresFraDato: getAngivetLoenOpreguleresFraDato(values),
    saerligFraDatoRegulering: kilde.saerligFraDatoRegulering,
    beregningsperiodeTil: values.tafBeregningsperiodeTil,
    skadedato: stamdata.skadedato,
  });
  const laeserSfggOpslaget = (id: string): boolean => {
    const af = values.loenindkomstAnsaettelsesforhold.find((employment) => employment.id === id);
    const row = values.sfggAnsaettelsesforhold.find((entry) => entry.ansaettelsesforholdId === id);
    return af !== undefined && sfggKildeUsesReferenceperiode(resolveSfggSource(row, af).kind);
  };

  const harLoenIPerioden = new Set<string>();
  const pakkerFor = (kilde: Pick<LoenudviklingSource, 'id' | 'fuldLoenUnderFerie' | 'tillaegAngivesSom'>): readonly Loenpakke[] => {
    if (!omregnesFeriesats(kilde, values.beregnesUdFra)) return [fordeling.standard];
    return Array.from(new Set<Loenpakke>([
      fordeling.standard,
      ...(fordeling.ferietillaegPerioder.length > 0 ? ['ferietillaeg' as const] : []),
      ...(laeserSfggOpslaget(kilde.id) ? ['feriegodtgoerelse' as const] : []),
    ]));
  };

  for (const af of values.loenindkomstAnsaettelsesforhold ?? []) {
    if (resolveOffentligtRegelsaet(af) === undefined) continue;
    const behov = resolveLoenraekkernesSatsbehov(af);
    if (periode !== undefined && behov.some(({ fra, til }) => fra <= periode.til && til >= periode.fra)) harLoenIPerioden.add(af.id);
    const find = (loenpakker: typeof fordeling, intervaller: typeof behov): void => tilfoej(af.id, findOffentligeSatsmangler({
      ansaettelsesforhold: af, beregnesUdFra: values.beregnesUdFra, loenpakker, intervaller,
    }));
    find(fordeling, behov);
    const dato = reguleringsdatoFor(af) ?? values.tafBeregningsperiodeTil;
    if (harLoenIPerioden.has(af.id) && dato !== undefined) {
      for (const loenpakke of pakkerFor(af)) find(konstantLoenpakke(loenpakke), [{ fra: dato, til: dato }]);
    }
  }

  const tafPerioder = buildTafRanges(values, { skadedatoISO: stamdata.skadedato });
  for (const kilde of resolveLoenudviklingKilde(values)) {
    const grundlag = kilde.loenudviklingBeregningsgrundlag;
    const dato = reguleringsdatoFor(kilde);
    if ((grundlag !== 'Overenskomst' && grundlag !== 'Manuelt angivet') || dato === undefined) continue;
    const erBeregningsperiode = values.beregnesUdFra === 'Beregningsperiode';
    const pakker = !erBeregningsperiode || harLoenIPerioden.has(kilde.id)
      ? pakkerFor(kilde)
      : laeserSfggOpslaget(kilde.id) ? ['feriegodtgoerelse' as const] : [];
    for (const loenpakke of pakker) {
      const regler = resolveOffentligReguleringskilde(kilde, values.beregnesUdFra, loenpakke, dato);
      if (regler !== undefined) tilfoej(kilde.id, findSatsmanglerIRegulering(regler, [{ fra: dato, til: dato }, ...tafPerioder]));
    }
  }
  return fundet;
};

/** Mangler en sats på lønrækkernes egne dage? Løntabellen viser så «—» i stedet for beregnede beløb. */
export const manglerLoenraekkerneSatser = (
  values: TafCalculationValues,
  af: TafCalculationValues['loenindkomstAnsaettelsesforhold'][number],
): boolean => findOffentligeSatsmangler({
  ansaettelsesforhold: af,
  beregnesUdFra: values.beregnesUdFra,
  loenpakker: resolveLoenpakkeFordeling(values),
  intervaller: resolveLoenraekkernesSatsbehov(af),
}).length > 0;

export type ManglendePensionssats = Readonly<{ ansaettelsesforholdId: string; felt: 'pensionPct' | 'pensionSatsvalg'; besked: string }>;

/**
 * Pensionen, brugeren endnu ikke har angivet. Den er en manglende indtastning: en blokerende linje uden rød ring, som den
 * tomme feriesats (`loenindkomstSatsAssessment.ts`).
 */
export const findManglendePensionssatser = (
  values: TafCalculationValues,
  stamdata: SagensStamdata,
): readonly ManglendePensionssats[] => {
  const mangler = findSagensSatsmangler(values, stamdata);
  return (values.loenindkomstAnsaettelsesforhold ?? []).flatMap((af) => beskrivSatsmangler(
    af,
    (mangler.get(af.id) ?? []).filter((mangel) => mangel.felt === 'pension' && erManglendeSatsvalg(mangel)),
    values.beregnesUdFra === 'Beregningsperiode',
  ).flatMap(({ felt, besked }) => felt === 'pensionPct' || felt === 'pensionSatsvalg'
    ? [{ ansaettelsesforholdId: af.id, felt, besked }]
    : []));
};

/**
 * Manglerne som røde feltfejl: ved satsens eget felt, når brugeren kan skrive den dér, ellers ved overenskomsten eller
 * arbejdsgiveren, som bestemmer satserne.
 */
export const collectOffentligeSatsmangelIssues = (
  values: TafCalculationValues,
  stamdata: SagensStamdata,
  labelOf: InputReader['labelOf'],
): readonly FieldIssue[] => {
  const refTil = <T>(field: FieldRef<T>): FieldIssue['field'] => toAnyFieldRefWithLabel(field, labelOf(field));
  const erBeregningsperiode = values.beregnesUdFra === 'Beregningsperiode';
  const mangler = findSagensSatsmangler(values, stamdata);
  return [...mangler].flatMap(([id, poster]) => {
    const af = values.loenindkomstAnsaettelsesforhold.find((employment) => employment.id === id);
    // Den angivne løn har kun satslister ved «Overenskomst».
    const harSatsfelter = af === undefined
      ? values.eoAngivetLoenLoenudvikling.loenudviklingBeregningsgrundlag === 'Overenskomst'
      : erBeregningsperiode && af.tillaegAngivesSom !== 'beloeb';
    const feltFor = (felt: Satsindtastning): FieldIssue['field'] => {
      if (af === undefined) {
        if (!harSatsfelter) return refTil(eoAngivetLoenFields.arbejdsgiver.bind());
        return felt === 'regler'
          ? refTil(eoAngivetLoenFields.overenskomstId.bind())
          : refTil(eoAngivetLoenFields[felt].bind() as FieldRef<unknown>);
      }
      if (felt !== 'regler' && harSatsfelter) return refTil(eoEmploymentFields[felt].bind(id) as FieldRef<unknown>);
      return af.harOverenskomst
        ? refTil(eoEmploymentFields.overenskomstId.bind(id))
        : refTil(eoEmploymentFields.arbejdsgiver.bind(id));
    };
    return beskrivSatsmangler(af ?? resolveLoenregelvalgVedAngivetLoen(values.eoAngivetLoenLoenudvikling), poster, harSatsfelter)
      // En sats, brugeren mangler at angive, har sin egen linje og ingen ring.
      .filter((besked) => af === undefined || !erManglendeSatsvalg(besked))
      .map(({ felt, kode, besked }): FieldIssue => {
        const field = feltFor(felt);
        return Object.freeze({
          kind: 'field' as const,
          code: `${field.descriptor.id}.${kode}`,
          severity: 'error' as const,
          field,
          reason: 'rule' as const,
          message: besked,
        });
      });
  });
};
