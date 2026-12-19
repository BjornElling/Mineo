import { PERSISTED_DATA_VERSION_HISTORY } from '../config/persistenceVersion';
import type {
  LoenindkomstSatsRow,
  PersistedErstatningsopgoerelseValues,
  PersistedLoenindkomstAnsaettelsesforhold,
  StamdataValues,
} from '../schemas/formSchemas';
import { isISODateString } from '../types/branded';
import { serializeFieldAddress, type SerializedFieldAddress } from '../inputCore/fieldAddress';
import type { RejectedInputs } from '../inputCore/settledInput';
import type { TafCalculationValues } from '../domain/erstatningsopgoerelse/engines/tafCalculationInput';
import { getAngivetLoenOpreguleresFraDato } from '../domain/erstatningsopgoerelse/helpers/angivetLoenHelpers';
import { resolveAnvendtReguleringsdato } from '../domain/erstatningsopgoerelse/helpers/eoSharedUtils';
import { applyAutoSatsFields } from '../domain/erstatningsopgoerelse/helpers/loenindkomstSatser';
import {
  erLoenindkomstSatsTabelAktiv,
  LOENINDKOMST_SATS_KOLONNER,
  resolveFoersteSatsRaekkeId,
} from '../domain/erstatningsopgoerelse/helpers/loenindkomstSatsTabel';
import {
  resolveFoersteSatsbehovDato,
  resolveLoenindkomstSatsbehov,
} from '../domain/erstatningsopgoerelse/helpers/loenindkomstSatsBehov';
import { LOEN_PAA_HELLIGDAGE } from '../types/loen';

/**
 * Første persisted-data-version med lønindkomstens satstabel ved angivet dags- eller månedsløn.
 *
 * Omlægningen nedenfor er versionsbåret: en fil fra denne version eller senere har allerede tabellen (også en tom
 * tabel er brugerens), og kun ældre filer omlægges. Skelnen mellem «tabellen fandtes ikke» og «tabellen er tom»
 * findes derfor kun her.
 */
const FIRST_VERSION_WITH_SATS_TABEL = '3.18';

const VERSIONS_BEFORE_SATS_TABEL: ReadonlySet<string> = (() => {
  const index = PERSISTED_DATA_VERSION_HISTORY.indexOf(FIRST_VERSION_WITH_SATS_TABEL);
  if (index < 0) throw new Error(`Persisted-data-versionen ${FIRST_VERSION_WITH_SATS_TABEL} mangler i historikken.`);
  return new Set<string>(PERSISTED_DATA_VERSION_HISTORY.slice(0, index));
})();

/**
 * Feltadresserne for en afvist indtastning i et gammelt satsfelt og i den tilsvarende celle i satsrækken. Adresserne
 * skrives her som persisteret struktur (som resten af load-grænsen) og ikke via feltkataloget, så sessionens
 * indlæsning ikke kobles til erstatningsopgørelsens katalog.
 */
const gammeltSatsfelt = (employmentId: string, kolonne: string): SerializedFieldAddress => serializeFieldAddress({
  section: 'erstatningsopgoerelse',
  path: [{ kind: 'entity', collection: 'loenindkomstAnsaettelsesforhold', entityId: employmentId }],
  field: kolonne,
});
const satsRaekkeCelle = (employmentId: string, rowId: string, kolonne: string): SerializedFieldAddress => serializeFieldAddress({
  section: 'erstatningsopgoerelse',
  path: [
    { kind: 'entity', collection: 'loenindkomstAnsaettelsesforhold', entityId: employmentId },
    { kind: 'entity', collection: 'loenindkomstSatsTableData', entityId: rowId },
  ],
  field: kolonne,
});

type OmlaegningInput = Readonly<{
  sourceVersion: string;
  erstatningsopgoerelse: PersistedErstatningsopgoerelseValues;
  stamdata: Pick<StamdataValues, 'skadedato'> | undefined;
  rejectedInputs?: RejectedInputs;
}>;

type OmlaegningResultat = Readonly<{
  erstatningsopgoerelse: PersistedErstatningsopgoerelseValues;
  rejectedInputs: RejectedInputs | undefined;
}>;

const tilBeregningsvaerdier = (eo: PersistedErstatningsopgoerelseValues): TafCalculationValues => ({
  ...eo,
  // Den afledte Store Bededagssats findes ikke i den persisterede form; behovsfunktionen læser den ikke.
  loenindkomstAnsaettelsesforhold: eo.loenindkomstAnsaettelsesforhold.map((af) => ({ ...af, storeBededagPct: 0 })),
});

/**
 * Store Bededag-valget, som det virkede før satstabellen: ved angivet løn blev det skjulte valg kun læst, når
 * ansættelsesforholdets (skjulte) reguleringsform var «Overenskomst» eller «Manuelt angivet». Nu vises og læses
 * valget efter lønnen (`erStoreBededagstillaegRelevant`). Et valg, der hidtil var uden virkning, sættes derfor til
 * fravalgt, så sagen giver samme tillæg som før; et valg, der virkede, bevares – nu synligt.
 */
const virkedeStoreBededagValget = (af: PersistedLoenindkomstAnsaettelsesforhold): boolean =>
  af.loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.ALMINDELIG
  && (af.loenudviklingBeregningsgrundlag === 'Overenskomst' || af.loenudviklingBeregningsgrundlag === 'Manuelt angivet');

/**
 * Omlægger en ældre sag med angivet dags- eller månedsløn til satstabellen: hvert ansættelsesforholds faste satser
 * bliver ÉN dateret række, præcis som en række, brugeren selv har tastet. Der findes ingen særlig tilstand for
 * gamle sager.
 *
 * - Datoen er den første dag, behovsfunktionen kræver satser for – samme funktion og samme data som
 *   dækningskontrollen, så omlægningen pr. konstruktion ikke kan give en besked om manglende satser. Uden behov
 *   får rækken ingen dato; der opfindes ingen.
 * - Satserne er dem, beregningen faktisk brugte: de faste felter projiceret til den hidtidige reguleringsdato med
 *   den eksisterende projektion (`applyAutoSatsFields`). En kolonne, overenskomsten leverede på den dato, men som
 *   brugeren bestemmer på lønnens datoer, får derfor den værdi, der hidtil blev regnet med.
 * - Tomme felter forbliver tomme: en tom kolonne betyder «aldrig aktuel» og regnes som 0, som før.
 * - De faste felter bevares urørte; de gælder fortsat ved «Beregningsperiode».
 * - Også Beløb-tilstand omlægges, så et senere skift til Procent viser samme tal som før.
 * - En afvist (ugyldig) indtastning i et af de gamle satsfelter flyttes med til samme celle i rækken.
 *
 * Sager med «Beregningsperiode» røres ikke.
 */
export const omlaegLoenindkomstSatsTabel = (input: OmlaegningInput): OmlaegningResultat => {
  const eo = input.erstatningsopgoerelse;
  if (!VERSIONS_BEFORE_SATS_TABEL.has(input.sourceVersion) || !erLoenindkomstSatsTabelAktiv(eo.beregnesUdFra)) {
    return { erstatningsopgoerelse: eo, rejectedInputs: input.rejectedInputs };
  }
  const stamdata = { skadedato: input.stamdata?.skadedato };
  const behov = resolveLoenindkomstSatsbehov(tilBeregningsvaerdier(eo), stamdata, { medBeloebTilstand: true });
  const angivetLoenDato = getAngivetLoenOpreguleresFraDato(eo);
  const rejectedInputs = input.rejectedInputs && { ...input.rejectedInputs };

  const employments = eo.loenindkomstAnsaettelsesforhold.map((af): PersistedLoenindkomstAnsaettelsesforhold => {
    const reguleringsdato = resolveAnvendtReguleringsdato({
      beregnesUdFra: eo.beregnesUdFra,
      angivetLoenMetodeOpreguleresFraDato: angivetLoenDato,
      saerligFraDatoRegulering: isISODateString(af.saerligFraDatoRegulering) ? af.saerligFraDatoRegulering : undefined,
      beregningsperiodeTil: eo.tafBeregningsperiodeTil,
      skadedato: isISODateString(stamdata.skadedato) ? stamdata.skadedato : undefined,
    });
    const projiceret = applyAutoSatsFields({ ...af, storeBededagPct: 0 }, reguleringsdato);
    const rowId = resolveFoersteSatsRaekkeId(af.id);

    const afvist = new Set<typeof LOENINDKOMST_SATS_KOLONNER[number]>();
    if (rejectedInputs) {
      for (const kolonne of LOENINDKOMST_SATS_KOLONNER) {
        const fra = gammeltSatsfelt(af.id, kolonne);
        const tekst = rejectedInputs[fra];
        if (tekst === undefined) continue;
        afvist.add(kolonne);
        rejectedInputs[satsRaekkeCelle(af.id, rowId, kolonne)] = tekst;
        delete rejectedInputs[fra];
      }
    }

    // En celle med afvist tekst har ingen canonical værdi (XOR-invarianten); teksten følger med til den nye adresse.
    const row: LoenindkomstSatsRow = {
      id: rowId,
      dato: resolveFoersteSatsbehovDato(behov.get(af.id) ?? []),
      feriePct: afvist.has('feriePct') ? undefined : af.feriePct,
      fritvalgPct: afvist.has('fritvalgPct') ? undefined : projiceret.fritvalgPct,
      shSoPct: afvist.has('shSoPct') ? undefined : projiceret.shSoPct,
      pensionPct: afvist.has('pensionPct') ? undefined : projiceret.pensionPct,
    };
    const harIndhold = row.dato !== undefined || afvist.size > 0
      || LOENINDKOMST_SATS_KOLONNER.some((kolonne) => row[kolonne] !== undefined);

    return {
      ...af,
      loenindkomstSatsTableData: harIndhold ? [row] : [],
      ...(virkedeStoreBededagValget(af) ? {} : { beregnStoreBededagstillaeg: false }),
    };
  });

  return {
    erstatningsopgoerelse: { ...eo, loenindkomstAnsaettelsesforhold: employments },
    rejectedInputs,
  };
};
