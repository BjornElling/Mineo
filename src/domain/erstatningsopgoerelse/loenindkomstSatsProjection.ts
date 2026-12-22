import type {
  ErstatningsopgoerelseValues,
  PersistedErstatningsopgoerelseValues,
  StamdataValues,
} from '../../schemas/formSchemas';
import { isISODateString } from '../../types/branded';
import { deepEqual } from '../../utils/deepEqual';
import type { TafCalculationValues } from './engines/tafCalculationInput';
import { getAngivetLoenOpreguleresFraDato } from './helpers/angivetLoenHelpers';
import { resolveAnvendtReguleringsdato } from './helpers/eoSharedUtils';
import {
  applyAutoSatsFields,
  syncManualBaseRowSatser,
} from './helpers/loenindkomstSatser';
import { isOverenskomstSatsFieldDerived } from '../loen/overenskomstSatser';
import { erLoenindkomstSatsTabelAktiv } from './helpers/loenindkomstSatsTabel';

declare const projectedLoenindkomstSatser: unique symbol;

/** Kun satsprojektionen kan attestere, at låste basis- og referencesatser er udledt. */
export type ProjectedLoenindkomstSatser<T> = Omit<T, 'loenindkomstAnsaettelsesforhold'>
  & Pick<ErstatningsopgoerelseValues, 'loenindkomstAnsaettelsesforhold'> & Readonly<{
  [projectedLoenindkomstSatser]: true;
}>;

/**
 * Udleder de låste overenskomst-/lovsatser til den beregningsklare EO-model.
 *
 * Satserne er en funktion af brugerens styrende valg, referencesatser og reguleringsdato. De må derfor
 * ikke skrives tilbage til inputaggregatet eller `.eo`. Den manuelle tabels låste basisrække spejles i
 * samme projektion, så UI, beregning og dokumenter fortsat læser én identisk model.
 */
export const projectLoenindkomstSatser = <T extends TafCalculationValues>(
  eo: T,
  stamdata: Readonly<{ skadedato?: StamdataValues['skadedato'] }>
): ProjectedLoenindkomstSatser<T> => {
  const employments = eo.loenindkomstAnsaettelsesforhold;
  if (employments.length === 0) return eo as ProjectedLoenindkomstSatser<T>;

  const angivetLoenMetodeOpreguleresFraDato = getAngivetLoenOpreguleresFraDato(eo);
  // Ved angivet løn regnes tillæggene på den faktiske løn med satstabellens satser pr. dato
  // (`buildLoenindkomstRateSegments`). De faste satsfelter er da skjulte og ulæste, og den angivne løns dato har
  // ingen betydning for ansættelsesforholdet: de må ikke projiceres til den dato, så en senere læser ikke kan tage
  // en 2017-sats for brugerens. Kun den afledte Store Bededagssats nulstilles som altid.
  const satsTabelAktiv = erLoenindkomstSatsTabelAktiv(eo.beregnesUdFra);
  let changed = false;
  const nextEmployments = employments.map((af) => {
    if (satsTabelAktiv) {
      if (af.storeBededagPct === 0) return af;
      changed = true;
      return { ...af, storeBededagPct: 0 };
    }
    const anvendtReguleringsdato = resolveAnvendtReguleringsdato({
      beregnesUdFra: eo.beregnesUdFra,
      angivetLoenMetodeOpreguleresFraDato,
      saerligFraDatoRegulering: isISODateString(af.saerligFraDatoRegulering)
        ? af.saerligFraDatoRegulering
        : undefined,
      beregningsperiodeTil: eo.tafBeregningsperiodeTil,
      skadedato: isISODateString(stamdata.skadedato) ? stamdata.skadedato : undefined,
    });
    const withAutoSatser = applyAutoSatsFields(
      { ...af, storeBededagPct: 0 },
      anvendtReguleringsdato
    );
    const next = syncManualBaseRowSatser(withAutoSatser, anvendtReguleringsdato);

    // Basisrækken må kun spejles, når den findes med samme id. Helperens fallback opretter ellers en
    // tilfældig række, selv om brugeren ikke har oprettet den.
    const currentBase = af.loenudviklingManuelTableData[0];
    const nextBase = next.loenudviklingManuelTableData[0];
    const resolved = currentBase !== undefined && nextBase !== undefined && currentBase.id === nextBase.id
      ? next
      : { ...withAutoSatser, loenudviklingManuelTableData: af.loenudviklingManuelTableData };

    if (!deepEqual(resolved, af)) {
      changed = true;
      return resolved;
    }
    return af;
  });

  // Attestationen er kun en typegrænse; hverken brugerinput eller det persisterede schema får et nyt felt.
  return (changed ? { ...eo, loenindkomstAnsaettelsesforhold: nextEmployments } : eo) as ProjectedLoenindkomstSatser<T>;
};

/**
 * Fjerner de slots, der i den aktuelle tilstand er låste af en referencesats, fra `.eo`-projektionen.
 * Historiske filer kan fortsat indeholde slotsene; reader-projektionen ovenfor ignorerer deres værdi,
 * og næste save konvergerer filen til kun at indeholde brugerinput.
 */
export const omitDerivedLoenindkomstSatser = (
  eo: PersistedErstatningsopgoerelseValues,
  stamdata: Readonly<{ skadedato?: StamdataValues['skadedato'] }>
): PersistedErstatningsopgoerelseValues => {
  const angivetLoenMetodeOpreguleresFraDato = getAngivetLoenOpreguleresFraDato(eo);
  // Ved angivet løn er de faste satsfelter skjult input, der hører til «Beregningsperiode». De bevares urørte; den
  // angivne løns dato siger intet om, hvilke af dem en overenskomst leverer.
  if (erLoenindkomstSatsTabelAktiv(eo.beregnesUdFra)) return eo;
  return {
    ...eo,
    loenindkomstAnsaettelsesforhold: eo.loenindkomstAnsaettelsesforhold.map((af) => {
      const anvendtReguleringsdato = resolveAnvendtReguleringsdato({
        beregnesUdFra: eo.beregnesUdFra,
        angivetLoenMetodeOpreguleresFraDato,
        saerligFraDatoRegulering: isISODateString(af.saerligFraDatoRegulering)
          ? af.saerligFraDatoRegulering
          : undefined,
        beregningsperiodeTil: eo.tafBeregningsperiodeTil,
        skadedato: isISODateString(stamdata.skadedato) ? stamdata.skadedato : undefined,
      });
      const manualRows = af.loenudviklingBeregningsgrundlag === 'Manuelt angivet'
        && af.tillaegAngivesSom !== 'beloeb'
        ? af.loenudviklingManuelTableData.map((row, index) => index === 0 ? {
          ...row,
          feriepenge: undefined,
          shSoSats: undefined,
          fritvalg: undefined,
          agPension: undefined,
        } : row)
        : af.loenudviklingManuelTableData;
      return {
        ...af,
        ...(isOverenskomstSatsFieldDerived(af, anvendtReguleringsdato, 'fritvalgPct')
          ? { fritvalgPct: undefined } : {}),
        ...(isOverenskomstSatsFieldDerived(af, anvendtReguleringsdato, 'shSoPct')
          ? { shSoPct: undefined } : {}),
        ...(isOverenskomstSatsFieldDerived(af, anvendtReguleringsdato, 'pensionPct')
          ? { pensionPct: undefined } : {}),
        loenudviklingManuelTableData: manualRows,
      };
    }),
  };
};
