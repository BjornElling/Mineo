/**
 * Advarslerne om «Arbejdsgiver» i erstatningsopgørelsen: hvert ansættelsesforhold og den angivne løn.
 *
 * Her samles kun de felter, brugeren kan se, og som beregningen bruger. Reglerne ejes af `domain/loen/arbejdsgiverAdvarsler.ts`.
 */

import {
  eoAngivetLoenFields,
  eoEmploymentFields,
  eoLoenindkomstSatsFields,
} from '../../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import { toAnyFieldRef, toAnyFieldRefWithLabel, type AnyFieldRef, type FieldRef } from '../../../inputCore/fieldDescriptor';
import type { ErstatningsopgoerelseValues, StamdataValues } from '../../../schemas/formSchemas';
import {
  resolveArbejdsgiveradvarsel,
  type Arbejdsgiveradvarsel,
  type Arbejdsgiverfund,
  type EgneSatser,
} from '../../loen/arbejdsgiverAdvarsler';
import { ferieSatsFeltnavn, resolveFerieYdelse } from '../../loen/feriePctYdelse';
import { resolveOverenskomstSatsBindings } from '../../loen/overenskomstSatser';
import { EO_ANGIVET_LOEN_ID, getAngivetLoenOpreguleresFraDato, resolveLoenudviklingKilde } from './angivetLoenHelpers';
import {
  erAngivetLoenLoenudviklingRelevant,
  erFuldLoenUnderFerieRelevant,
  erRetTilSjetteFerieugeRelevant,
  erTabtArbejdsfortjenesteSektionAktiv,
  resolveFeriesatsSvar,
} from './eoInputRelevance';
import { resolveAnvendtReguleringsdato } from './eoSharedUtils';
import { erLoenindkomstSatsTabelAktiv, sortDateredeSatsRaekker } from './loenindkomstSatsTabel';
import { resolveRetTilSjetteFerieuge } from './retTilSjetteFerieuge';

export type ArbejdsgiveradvarselForEjer = Readonly<{
  /** Ansættelsesforholdets id eller {@link EO_ANGIVET_LOEN_ID}. */
  ejerId: string;
  tekst: string;
  fund: readonly Readonly<{ felt: AnyFieldRef; besked: string }>[];
}>;

type Ansaettelsesforhold = ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];

const ferietillaeg = (sats: number | undefined): number | undefined =>
  sats !== undefined && resolveFerieYdelse(sats) === 'ferietillaeg' ? sats : undefined;

const egneSatserFor = (
  values: ErstatningsopgoerelseValues,
  af: Ansaettelsesforhold,
  stamdata: Pick<StamdataValues, 'skadedato'>,
): readonly EgneSatser[] => {
  if (af.tillaegAngivesSom === 'beloeb') return [];
  if (erLoenindkomstSatsTabelAktiv(values.beregnesUdFra)) {
    return sortDateredeSatsRaekker(af.loenindkomstSatsTableData ?? []).map(({ row, startDato }) => {
      const bindings = resolveOverenskomstSatsBindings({ ...af, pensionSatsvalg: undefined, fritvalgSatsvalg: undefined }, startDato);
      return {
        raekkeId: row.id,
        ferietillaegPct: ferietillaeg(row.feriePct),
        fritvalgPct: bindings.fritvalgPct.kind === 'bruger' ? row.fritvalgPct : undefined,
        shSoPct: bindings.shSoPct.kind === 'bruger' ? row.shSoPct : undefined,
        pensionPct: bindings.pensionPct.kind === 'bruger' ? row.pensionPct : undefined,
      };
    });
  }
  const bindings = resolveOverenskomstSatsBindings(af, resolveAnvendtReguleringsdato({
    beregnesUdFra: values.beregnesUdFra,
    angivetLoenMetodeOpreguleresFraDato: getAngivetLoenOpreguleresFraDato(values),
    saerligFraDatoRegulering: af.saerligFraDatoRegulering,
    beregningsperiodeTil: values.tafBeregningsperiodeTil,
    skadedato: stamdata.skadedato,
  }));
  return [{
    ferietillaegPct: resolveFeriesatsSvar(values, af) === 'Ja' ? ferietillaeg(af.feriePct) : undefined,
    fritvalgPct: bindings.fritvalgPct.kind === 'bruger' ? af.fritvalgPct : undefined,
    shSoPct: bindings.shSoPct.kind === 'bruger' ? af.shSoPct : undefined,
    pensionPct: bindings.pensionPct.kind === 'bruger' ? af.pensionPct : undefined,
  }];
};

const feltPaaKortet = (af: Ansaettelsesforhold, { felt, raekkeId }: Arbejdsgiverfund): AnyFieldRef => {
  const { id } = af;
  if (raekkeId !== undefined && (felt === 'feriePct' || felt === 'pensionPct' || felt === 'fritvalgPct' || felt === 'shSoPct')) {
    return toAnyFieldRef(eoLoenindkomstSatsFields[felt].bind(id, raekkeId));
  }
  // Feriefeltets navn følger kortets svar på «Fuld løn under ferie».
  if (felt === 'feriePct') return toAnyFieldRefWithLabel(eoEmploymentFields.feriePct.bind(id), ferieSatsFeltnavn(af.fuldLoenUnderFerie));
  return toAnyFieldRef(eoEmploymentFields[felt].bind(id) as FieldRef<unknown>);
};

const feltVedAngivetLoen = ({ felt }: Arbejdsgiverfund): AnyFieldRef => {
  switch (felt) {
    case 'overenskomstId': return toAnyFieldRef(eoAngivetLoenFields.overenskomstId.bind());
    case 'loenudviklingBeregningsgrundlag': return toAnyFieldRef(eoAngivetLoenFields.loenudviklingBeregningsgrundlag.bind());
    case 'loenPaaHelligdage': return toAnyFieldRef(eoAngivetLoenFields.loenPaaHelligdage.bind());
    case 'pensionPct': return toAnyFieldRef(eoAngivetLoenFields.pensionPct.bind());
    case 'fritvalgPct': return toAnyFieldRef(eoAngivetLoenFields.fritvalgPct.bind());
    case 'offentligtOmraade': return toAnyFieldRef(eoAngivetLoenFields.offentligtOmraade.bind());
    default: return toAnyFieldRef(eoAngivetLoenFields.arbejdsgiver.bind());
  }
};

const tilEjer = (
  ejerId: string,
  advarsel: Arbejdsgiveradvarsel | undefined,
  feltFor: (fund: Arbejdsgiverfund) => AnyFieldRef,
): readonly ArbejdsgiveradvarselForEjer[] => advarsel === undefined ? [] : [{
  ejerId,
  tekst: advarsel.tekst,
  fund: advarsel.fund.map((fund) => ({ felt: feltFor(fund), besked: fund.besked })),
}];

/** Læses af både de gule ringe og linjerne i «Fejl og advarsler». */
export const resolveArbejdsgiveradvarsler = (
  values: ErstatningsopgoerelseValues,
  stamdata: Pick<StamdataValues, 'skadedato'>,
): readonly ArbejdsgiveradvarselForEjer[] => {
  if (!erTabtArbejdsfortjenesteSektionAktiv(values)) return [];
  const paaKortene = values.loenindkomstAnsaettelsesforhold.flatMap((af) => tilEjer(
    af.id,
    resolveArbejdsgiveradvarsel({
      ...af,
      fuldLoenUnderFerie: erFuldLoenUnderFerieRelevant(values, af) ? af.fuldLoenUnderFerie : undefined,
      retTilSjetteFerieuge: erRetTilSjetteFerieugeRelevant(values, af) ? resolveRetTilSjetteFerieuge(af) : undefined,
      egneSatser: egneSatserFor(values, af, stamdata),
    }),
    (fund) => feltPaaKortet(af, fund),
  ));
  if (!erAngivetLoenLoenudviklingRelevant(values)) return paaKortene;
  const [kilde] = resolveLoenudviklingKilde(values);
  if (kilde === undefined) return paaKortene;
  const grundlag = kilde.loenudviklingBeregningsgrundlag;
  return [...paaKortene, ...tilEjer(
    EO_ANGIVET_LOEN_ID,
    resolveArbejdsgiveradvarsel({
      ...kilde,
      navnPaaArbejdssted: undefined,
      // Vises kun ved de to former, der regner med helligdagene.
      loenPaaHelligdage: grundlag === 'Overenskomst' || grundlag === 'Manuelt angivet' ? kilde.loenPaaHelligdage : undefined,
      fuldLoenUnderFerie: undefined,
      retTilSjetteFerieuge: undefined,
      egneSatser: grundlag === 'Overenskomst' ? [{ pensionPct: kilde.pensionPct, fritvalgPct: kilde.fritvalgPct }] : [],
    }),
    feltVedAngivetLoen,
  )];
};
