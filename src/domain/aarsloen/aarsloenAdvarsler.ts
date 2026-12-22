/**
 * Årslønnens advarsler på et bestemt felt: modstrid med «Arbejdsgiver» og en offentligt ansats for lave feriesats.
 *
 * Ringen og linjen i «Fejl og advarsler» læser samme svar. Reglerne ejes af `domain/loen`; her findes kun de felter,
 * Årsløn viser.
 */

import {
  aarsloenArbejdsgiverField,
  aarsloenFeriePctField,
  aarsloenFritvalgPctField,
  aarsloenFuldLoenUnderFerieField,
  aarsloenLoenPaaHelligdageField,
  aarsloenOffentligtOmraadeField,
  aarsloenOverenskomstIdField,
  aarsloenPensionPctField,
  aarsloenRetTilSjetteFerieugeField,
  aarsloenShSoPctField,
} from '../../inputCore/catalog/aarsloenDescriptors';
import { toAnyFieldRef, toAnyFieldRefWithLabel, type AnyFieldRef } from '../../inputCore/fieldDescriptor';
import type { AarsloenValues } from '../../schemas/formSchemas';
import {
  erAarsloenFerieFelterRelevant,
  erAarsloenFuldLoenUnderFerieRelevant,
  erAarsloenLoenforholdValgRelevante,
  erAarsloenSatsFelterRelevante,
  erAarsloenSjetteFerieugeISatsen,
} from '../policies/aarsloenPolicy';
import { resolveArbejdsgiveradvarsel, type Kontrolfelt } from '../loen/arbejdsgiverAdvarsler';
import { ferieSatsFeltnavn, resolveFerieYdelse, resolveManglendeForhoejelseAdvarsel } from '../loen/feriePctYdelse';
import { erOffentligtLoenreguleret } from '../loen/offentligeYdelserForSag';
import { resolveTimeloennetFeriesatsAdvarsel } from '../loen/satsvalg';
import { resolveAarsloenOverenskomstValg, resolveAarsloenSatsBindings } from './aarsloenTillaeg';

export type AarsloenFeltadvarsel = Readonly<{
  tekst: string;
  /** Det første felt er linjens mål. */
  felter: readonly Readonly<{ felt: AnyFieldRef; besked: string }>[];
}>;

/** Feltets navn følger «Fuld løn under ferie». */
const feriesatsfelt = (values: AarsloenValues): AnyFieldRef =>
  toAnyFieldRefWithLabel(aarsloenFeriePctField.bind(), ferieSatsFeltnavn(values.fuldLoenUnderFerie ? 'Ja' : 'Nej'));

const feltFor = (values: AarsloenValues, felt: Kontrolfelt): AnyFieldRef => {
  switch (felt) {
    case 'offentligtOmraade': return toAnyFieldRef(aarsloenOffentligtOmraadeField.bind());
    case 'overenskomstId': return toAnyFieldRef(aarsloenOverenskomstIdField.bind());
    case 'loenPaaHelligdage': return toAnyFieldRef(aarsloenLoenPaaHelligdageField.bind());
    case 'fuldLoenUnderFerie': return toAnyFieldRef(aarsloenFuldLoenUnderFerieField.bind());
    case 'retTilSjetteFerieuge': return toAnyFieldRef(aarsloenRetTilSjetteFerieugeField.bind());
    case 'feriePct': return feriesatsfelt(values);
    case 'pensionPct': return toAnyFieldRef(aarsloenPensionPctField.bind());
    case 'fritvalgPct': return toAnyFieldRef(aarsloenFritvalgPctField.bind());
    case 'shSoPct': return toAnyFieldRef(aarsloenShSoPctField.bind());
    // Årsløn spørger ikke om lønudvikling.
    case 'arbejdsgiver':
    case 'loenudviklingBeregningsgrundlag': return toAnyFieldRef(aarsloenArbejdsgiverField.bind());
  }
};

export const resolveAarsloenFeltadvarsler = (
  values: AarsloenValues,
  { omregningAktiveret }: Readonly<{ omregningAktiveret: boolean }>,
): readonly AarsloenFeltadvarsel[] => {
  const valg = resolveAarsloenOverenskomstValg(values);
  const satserneBruges = erAarsloenSatsFelterRelevante(values.tillaegAngivesSom);
  const bindings = resolveAarsloenSatsBindings(values);
  const brugerens = (felt: keyof typeof bindings): number | undefined => bindings[felt].kind === 'bruger' ? values[felt] : undefined;
  const sjetteFerieugeSpoerges = erAarsloenSjetteFerieugeISatsen(values)
    || (omregningAktiveret && erAarsloenFerieFelterRelevant(values.fuldLoenUnderFerie));
  const arbejdsgiver = resolveArbejdsgiveradvarsel({
    ...valg,
    loenPaaHelligdage: erAarsloenLoenforholdValgRelevante(values, omregningAktiveret) ? values.loenPaaHelligdage : undefined,
    fuldLoenUnderFerie: !erAarsloenFuldLoenUnderFerieRelevant(values, omregningAktiveret)
      ? undefined
      : values.fuldLoenUnderFerie ? 'Ja' : 'Nej',
    retTilSjetteFerieuge: !sjetteFerieugeSpoerges ? undefined : values.retTilSjetteFerieuge ? 'Ja' : 'Nej',
    egneSatser: !satserneBruges ? [] : [{
      ferietillaegPct: values.feriePct !== undefined && resolveFerieYdelse(values.feriePct) === 'ferietillaeg' ? values.feriePct : undefined,
      fritvalgPct: brugerens('fritvalgPct'),
      shSoPct: brugerens('shSoPct'),
      pensionPct: brugerens('pensionPct'),
    }],
  });
  const feriesats = !satserneBruges ? undefined : resolveTimeloennetFeriesatsAdvarsel(valg, values.feriePct)
    ?? (erOffentligtLoenreguleret(valg) ? resolveManglendeForhoejelseAdvarsel(values.feriePct) : undefined);
  return [
    ...(arbejdsgiver === undefined ? [] : [{
      tekst: arbejdsgiver.tekst,
      felter: arbejdsgiver.fund.map(({ felt, besked }) => ({ felt: feltFor(values, felt), besked })),
    }]),
    ...(feriesats === undefined ? [] : [{
      tekst: feriesats,
      felter: [{ felt: feriesatsfelt(values), besked: feriesats }],
    }]),
  ];
};
