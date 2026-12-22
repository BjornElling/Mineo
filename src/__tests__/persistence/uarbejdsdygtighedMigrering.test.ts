import { PERSISTED_DATA_VERSION_HISTORY } from '../../config/persistenceVersion';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import {
  eoTafPeriodeFraField,
  eoTafPeriodeLoseFeriedageField,
  eoVedroererPeriodeFraField,
} from '../../inputCore/catalog/erstatningsopgoerelseDescriptors';
import { serializeFieldAddress } from '../../inputCore/fieldAddress';
import type { RejectedInputs } from '../../inputCore/settledInput';
import { omlaegErstatningsopgoerelse } from '../../persistence/eoOmlaegning';
import { omlaegUarbejdsdygtighed } from '../../persistence/uarbejdsdygtighedMigrering';
import type { PersistedErstatningsopgoerelseValues, TafPeriodeRow } from '../../schemas/formSchemas';
import { toISODateString } from '../../types/branded';

const iso = toISODateString;

const sag = (
  tafPerioder: TafPeriodeRow[],
  patch: Partial<PersistedErstatningsopgoerelseValues> = {},
): PersistedErstatningsopgoerelseValues => {
  const { loenindkomstAnsaettelsesforhold: _runtime, ...initial } = createErstatningsopgoerelseInitialValues();
  return { ...initial, loenindkomstAnsaettelsesforhold: [], tafPerioder, ...patch };
};

const omlaeg = (
  sourceVersion: string,
  tafPerioder: TafPeriodeRow[],
  rejectedInputs?: RejectedInputs,
  beregnesUdFra: PersistedErstatningsopgoerelseValues['beregnesUdFra'] = 'Angivet dagsløn',
) =>
  omlaegUarbejdsdygtighed({
    sourceVersion,
    erstatningsopgoerelse: sag(tafPerioder, { beregnesUdFra }),
    stamdata: { skadedato: undefined },
    ...(rejectedInputs === undefined ? {} : { rejectedInputs }),
  });

const hel: TafPeriodeRow = { id: 'hel', fra: iso('2024-01-01'), til: iso('2024-01-31'), loseFeriedage: 2 };
const kunFra: TafPeriodeRow = { id: 'kun-fra', fra: iso('2024-03-01') };
const kunLoese: TafPeriodeRow = { id: 'kun-loese', loseFeriedage: 3 };
const tom: TafPeriodeRow = { id: 'tom' };

const VERSIONER_FOER_TILSTAND = PERSISTED_DATA_VERSION_HISTORY.slice(0, PERSISTED_DATA_VERSION_HISTORY.indexOf('3.19'));

describe('omlægning af ældre sager til tilstand i TAF-perioden', () => {
  it('har mindst én ældre version, og 3.18 er den sidste', () => {
    expect(VERSIONER_FOER_TILSTAND.at(-1)).toBe('3.18');
  });

  it.each([...VERSIONER_FOER_TILSTAND])('sætter «Uarbejdsdygtig» på hver række med indhold fra version %s', (version) => {
    expect(omlaeg(version, [hel, kunFra, kunLoese]).erstatningsopgoerelse.tafPerioder).toEqual([
      { ...hel, tilstand: 'uarbejdsdygtig' },
      { ...kunFra, tilstand: 'uarbejdsdygtig' },
      { ...kunLoese, tilstand: 'uarbejdsdygtig' },
    ]);
  });

  it('afgøres af versionen og ikke af værdierne: i en ny fil bliver en manglende tilstand ved med at mangle', () => {
    // Nøjagtig samme rækker som ovenfor; kun versionen er en anden.
    const { tafPerioder } = omlaeg('3.19', [hel, kunFra, kunLoese]).erstatningsopgoerelse;
    expect(tafPerioder).toEqual([hel, kunFra, kunLoese]);
    expect(tafPerioder.some((row) => row.tilstand !== undefined)).toBe(false);
  });

  it('gætter ikke på en ukendt version', () => {
    expect(omlaeg('9.99', [hel]).erstatningsopgoerelse.tafPerioder).toEqual([hel]);
  });

  it('lader tabellens tomme pladsholder være tom, så den ikke fremstår som en påbegyndt række', () => {
    expect(omlaeg('3.18', [hel, tom]).erstatningsopgoerelse.tafPerioder).toEqual([{ ...hel, tilstand: 'uarbejdsdygtig' }, tom]);
  });

  it('lader en række stå tom, når dens eneste indhold er løse feriedage, der er skjult i måneder', () => {
    // Dagene er uden virkning i måneder, så rækken har hidtil været uden besked. En tilstand ville kræve datoer.
    const afvist: RejectedInputs = {
      [serializeFieldAddress(eoTafPeriodeLoseFeriedageField.bind('afvist').address)]: { raw: 'x', reason: 'format' },
    };
    const raekker = [hel, kunLoese, { id: 'afvist' }];
    expect(omlaeg('3.18', raekker, afvist, 'Angivet månedsløn').erstatningsopgoerelse.tafPerioder)
      .toEqual([{ ...hel, tilstand: 'uarbejdsdygtig' }, kunLoese, { id: 'afvist' }]);
    // Samme rækker i arbejdsdage viser dagene og er påbegyndte.
    expect(omlaeg('3.18', raekker, afvist, 'Angivet dagsløn').erstatningsopgoerelse.tafPerioder
      .every((row) => row.tilstand === 'uarbejdsdygtig')).toBe(true);
  });

  it('regner en række, hvis eneste indhold er en afvist indtastning i sessionen, som påbegyndt', () => {
    const afvist: RejectedInputs = {
      [serializeFieldAddress(eoTafPeriodeFraField.bind('afvist').address)]: { raw: '99-99-2024', reason: 'format' },
      // Et afvist felt uden for TAF-rækkerne må ikke røre dem.
      [serializeFieldAddress(eoVedroererPeriodeFraField.bind().address)]: { raw: '99-99-2024', reason: 'format' },
    };
    const result = omlaeg('3.18', [{ id: 'afvist' }, tom], afvist);
    expect(result.erstatningsopgoerelse.tafPerioder).toEqual([{ id: 'afvist', tilstand: 'uarbejdsdygtig' }, tom]);
    expect(result.rejectedInputs).toEqual(afvist);
  });

  it('ændrer intet andet i sagen', () => {
    const eo = sag([hel]);
    const omlagt = omlaegUarbejdsdygtighed({ sourceVersion: '3.18', erstatningsopgoerelse: eo, stamdata: undefined });
    expect(omlagt.erstatningsopgoerelse).toEqual({ ...eo, tafPerioder: [{ ...hel, tilstand: 'uarbejdsdygtig' }] });
  });
});

describe('rækkefølgen i den samlede omlægning', () => {
  it('omlægger både satstabellen og tilstanden i en sag fra før begge', () => {
    const { loenindkomstSatsTableData: _nyere, ...ansaettelse } = createDefaultLoenindkomstAnsaettelsesforhold();
    const eo = sag([hel], {
      kravPaaTabtArbejdsfortjeneste: 'Ja',
      beregnesUdFra: 'Angivet dagsløn',
      loenindkomstAnsaettelsesforhold: [{ ...ansaettelse, id: 'af-1', loenindkomstSatsTableData: [], feriePct: 12.5 }],
    });
    const omlagt = (sourceVersion: string) =>
      omlaegErstatningsopgoerelse({ sourceVersion, erstatningsopgoerelse: eo, stamdata: { skadedato: undefined } }).erstatningsopgoerelse;

    expect(omlagt('3.17').loenindkomstAnsaettelsesforhold[0]?.loenindkomstSatsTableData).toEqual([
      expect.objectContaining({ feriePct: 12.5 }),
    ]);
    expect(omlagt('3.17').tafPerioder).toEqual([{ ...hel, tilstand: 'uarbejdsdygtig' }]);
    // En fil fra 3.18 har allerede satstabellen; kun tilstanden lægges til.
    expect(omlagt('3.18').loenindkomstAnsaettelsesforhold[0]?.loenindkomstSatsTableData).toEqual([]);
    expect(omlagt('3.18').tafPerioder).toEqual([{ ...hel, tilstand: 'uarbejdsdygtig' }]);
    // En fil fra 3.19 har også tilstanden; dens manglende tilstand er brugerens eget ubesvarede felt.
    expect(omlagt('3.19').tafPerioder).toEqual([hel]);
  });
});
