import { PERSISTED_DATA_VERSION, PERSISTED_DATA_VERSION_HISTORY } from '../../config/persistenceVersion';
import { computeTafNettoBeregning } from '../../domain/erstatningsopgoerelse/engines/tafNettoBeregning';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { resolveAnvendtFeriesats } from '../../domain/erstatningsopgoerelse/helpers/loenpakke';
import { STAMDATA_INITIAL_VALUES } from '../../domain/stamdata/stamdataInitialValues';
import { eoEmploymentFields } from '../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import { serializeFieldAddress } from '../../inputCore/fieldAddress';
import type { RejectedInputs } from '../../inputCore/settledInput';
import { omlaegErstatningsopgoerelse } from '../../persistence/eoOmlaegning';
import { omlaegFeriesatser } from '../../persistence/feriesatsMigrering';
import type {
  PersistedErstatningsopgoerelseValues,
  PersistedLoenindkomstAnsaettelsesforhold,
  StandardLoenTableRow,
} from '../../schemas/formSchemas';
import { toISODateString } from '../../types/branded';

const iso = toISODateString;

const kort = (patch: Partial<PersistedLoenindkomstAnsaettelsesforhold> = {}): PersistedLoenindkomstAnsaettelsesforhold => ({
  ...createDefaultLoenindkomstAnsaettelsesforhold(),
  id: 'af-1',
  fuldLoenUnderFerie: 'Ja',
  tillaegAngivesSom: 'procent',
  ...patch,
});
const raekker = (...satser: (number | undefined)[]) =>
  satser.map((feriepenge, index) => ({ id: `r${index}`, dato: index === 0 ? undefined : iso(`2024-0${index}-01`), feriepenge }));

const sag = (
  loenindkomstAnsaettelsesforhold: PersistedLoenindkomstAnsaettelsesforhold[],
  patch: Partial<PersistedErstatningsopgoerelseValues> = {},
): PersistedErstatningsopgoerelseValues => {
  const { loenindkomstAnsaettelsesforhold: _runtime, ...initial } = createErstatningsopgoerelseInitialValues();
  return { ...initial, beregnesUdFra: 'Beregningsperiode', ...patch, loenindkomstAnsaettelsesforhold };
};

const omlaeg = (af: PersistedLoenindkomstAnsaettelsesforhold, sourceVersion = '3.18', rejectedInputs?: RejectedInputs) => {
  const result = omlaegFeriesatser({
    sourceVersion,
    erstatningsopgoerelse: sag([af]),
    stamdata: undefined,
    ...(rejectedInputs === undefined ? {} : { rejectedInputs }),
  });
  return { af: result.erstatningsopgoerelse.loenindkomstAnsaettelsesforhold[0]!, rejectedInputs: result.rejectedInputs };
};
const manuelle = (af: PersistedLoenindkomstAnsaettelsesforhold) => af.loenudviklingManuelTableData.map((row) => row.feriepenge);

const VERSIONER_FOER_FERIETILLAEG = PERSISTED_DATA_VERSION_HISTORY.slice(0, PERSISTED_DATA_VERSION_HISTORY.indexOf('3.19'));

describe('omlægning af feriesatser ved løn under ferie', () => {
  it('regner med 12,5 %, hvor overenskomstens egen sats allerede rummer 6. ferieuge, som før blev talt to gange', () => {
    const overenskomst = { harOverenskomst: true, overenskomstId: 'laasesmedeoverenskomsten', loenPaaHelligdage: 'Almindelig løn' } as const;
    const { af } = omlaeg(kort({ ...overenskomst, feriePct: 15 }));
    expect(resolveAnvendtFeriesats(af, 'Beregningsperiode', 'feriegodtgoerelse')).toBe(12.5);
    const uden = omlaeg(kort({ feriePct: 15 }));
    expect(resolveAnvendtFeriesats(uden.af, 'Beregningsperiode', 'feriegodtgoerelse')).toBe(15);
  });

  it.each([
    [12, 0.5, 'Nej'],
    [12.5, 1, 'Nej'],
    [14.5, 3, 'Nej'],
    [15, 1, 'Ja'],
    [15.95, 1.95, 'Ja'],
    [16.48, 2.48, 'Ja'],
    [16.95, 2.95, 'Ja'],
  ] as const)('%s procent bliver til ferietillæg %s procent med ret til 6. ferieuge %s og regnes med præcis den gemte sats', (gemt, ferietillaeg, ret) => {
    // Overenskomsten ville ellers give Ja som udgangspunkt; den gemte sats viser selv svaret.
    for (const harOverenskomst of [true, false]) {
      const { af } = omlaeg(kort({ feriePct: gemt, harOverenskomst }));
      expect([af.feriePct, af.retTilSjetteFerieuge]).toEqual([ferietillaeg, ret]);
      expect(resolveAnvendtFeriesats(af, 'Beregningsperiode', 'feriegodtgoerelse')).toBe(gemt);
    }
  });

  it('bevarer hver sats fra 12 til 25 % på hundrededelen', () => {
    for (let hundrededele = 1200; hundrededele <= 2500; hundrededele += 1) {
      const { af } = omlaeg(kort({ feriePct: hundrededele / 100 }));
      expect(resolveAnvendtFeriesats(af, 'Beregningsperiode', 'feriegodtgoerelse')).toBe(hundrededele / 100);
    }
  });

  it('bevarer et indtastet ferietillæg og gemmer intet valg om 6. ferieuge, for filen siger intet om det', () => {
    for (const feriePct of [undefined, 0, 1, 11.99]) {
      const { af } = omlaeg(kort({ feriePct }));
      expect([af.feriePct, af.retTilSjetteFerieuge]).toEqual([feriePct, undefined]);
    }
  });

  it('rører intet uden løn under ferie', () => {
    const af = kort({ fuldLoenUnderFerie: 'Nej', feriePct: 12.5, loenudviklingManuelTableData: raekker(12.5, 15) });
    expect(omlaeg(af).af).toEqual(af);
  });

  it('lader en sats over feltets loft stå; den var rød og er det fortsat', () => {
    const { af } = omlaeg(kort({ feriePct: 26 }));
    expect([af.feriePct, af.retTilSjetteFerieuge]).toEqual([26, undefined]);
  });

  it('omregner den manuelle tabel som feltet; er blot én sats under 15 %, gælder Nej for hele kortet', () => {
    const blandet = omlaeg(kort({ feriePct: 12.5, loenudviklingManuelTableData: raekker(12.5, 15, 16.95) })).af;
    expect([blandet.feriePct, blandet.retTilSjetteFerieuge]).toEqual([1, 'Nej']);
    expect(manuelle(blandet)).toEqual([undefined, 3.5, 5.45]);

    const hoej = omlaeg(kort({ feriePct: 15, loenudviklingManuelTableData: raekker(15, 15.95) })).af;
    expect([hoej.feriePct, hoej.retTilSjetteFerieuge]).toEqual([1, 'Ja']);
    expect(manuelle(hoej)).toEqual([undefined, 1.95]);
  });

  it('i en blandet sag følger hver sats sin egen regel, og kun satser på 12 % og derover afgør 6. ferieuge', () => {
    const { af } = omlaeg(kort({ feriePct: 15, loenudviklingManuelTableData: raekker(15, 1) }));
    expect([af.feriePct, af.retTilSjetteFerieuge, manuelle(af)]).toEqual([1, 'Ja', [undefined, 1]]);
  });

  it('i den første manuelle række gemmes ingen sats, for i procent er den en låst kopi af feltet', () => {
    // En forældet kopi må heller ikke afgøre valget om 6. ferieuge.
    const { af } = omlaeg(kort({ feriePct: 15, loenudviklingManuelTableData: raekker(12.5, 15) }));
    expect([af.feriePct, af.retTilSjetteFerieuge, manuelle(af)]).toEqual([1, 'Ja', [undefined, 1]]);
  });

  it('med tillæg i beløb er rækkernes satser brugerens egne og bevares; kun det skjulte felt omregnes', () => {
    const { af } = omlaeg(kort({ tillaegAngivesSom: 'beloeb', feriePct: 15, loenudviklingManuelTableData: raekker(12.5, 13) }));
    expect([af.feriePct, af.retTilSjetteFerieuge, manuelle(af)]).toEqual([1, 'Ja', [12.5, 13]]);
  });

  it('afgøres af versionen og ikke af værdierne, så et ferietillæg aldrig omregnes to gange', () => {
    expect(VERSIONER_FOER_FERIETILLAEG.at(-1)).toBe('3.18');
    for (const version of VERSIONER_FOER_FERIETILLAEG) expect(omlaeg(kort({ feriePct: 12.5 }), version).af.feriePct).toBe(1);
    const omlagt = omlaeg(kort({ feriePct: 15, loenudviklingManuelTableData: raekker(15, 15.95) })).af;
    expect(omlaeg(omlagt, PERSISTED_DATA_VERSION).af).toEqual(omlagt);
    // I en ny fil er 12,5 % en rød fejl, som brugeren skal se.
    const roed = kort({ feriePct: 12.5 });
    expect(omlaeg(roed, PERSISTED_DATA_VERSION).af).toEqual(roed);
    expect(omlaeg(roed, '9.99').af).toEqual(roed);
  });

  it('bevarer en afvist indtastning som afvist tekst', () => {
    const afvist: RejectedInputs = {
      [serializeFieldAddress(eoEmploymentFields.feriePct.bind('af-1').address)]: { raw: '15,x', reason: 'format' },
    };
    const result = omlaeg(kort({ feriePct: undefined }), '3.18', afvist);
    expect(result.rejectedInputs).toEqual(afvist);
    expect(result.af.retTilSjetteFerieuge).toBeUndefined();
  });

  it('omregner også et skjult svar ved angivet løn, men satstabellen får den gemte sats uændret', () => {
    const eo = sag([kort({
      feriePct: 15.95,
      loenindkomstSatsTableData: [],
      indtaegtsoplysningerTableData: [loenraekke(3, 2023, 1_000)],
    })], { kravPaaTabtArbejdsfortjeneste: 'Ja', beregnesUdFra: 'Angivet månedsløn' });
    const af = omlaegErstatningsopgoerelse({ sourceVersion: '3.17', erstatningsopgoerelse: eo, stamdata: undefined })
      .erstatningsopgoerelse.loenindkomstAnsaettelsesforhold[0];
    expect(af?.loenindkomstSatsTableData).toEqual([expect.objectContaining({ dato: '2023-03-01', feriePct: 15.95 })]);
    expect([af?.feriePct, af?.retTilSjetteFerieuge]).toEqual([1.95, 'Ja']);
  });
});

const loenraekke = (maaned: number, aar: number, loen: number): StandardLoenTableRow => ({
  id: `${aar}-${maaned}`,
  col0_maaned: String(maaned), col1_maaned: String(aar), col0_uge: '', col1_uge: '',
  col0_dag: undefined, col1_dag: undefined, col2: { kind: 'number', value: loen }, col3: undefined, col4: undefined, col5: undefined,
});

describe('kravet i en omlagt sag', () => {
  /** 35.000 kr. om måneden i 2024 og hele 2025 som TAF-periode, åbnet som en fil fra 3.18. */
  const krav = (patch: Partial<PersistedLoenindkomstAnsaettelsesforhold>) => {
    const { erstatningsopgoerelse } = omlaegErstatningsopgoerelse({
      sourceVersion: '3.18',
      stamdata: undefined,
      erstatningsopgoerelse: sag([kort({
        pensionPct: 0, loenPaaHelligdage: 'Almindelig løn', loenudviklingBeregningsgrundlag: 'Ingen',
        beregnStoreBededagstillaeg: false,
        indtaegtsoplysningerTableData: Array.from({ length: 12 }, (_, index) => loenraekke(index + 1, 2024, 35_000)),
        ...patch,
      })], {
        kravPaaTabtArbejdsfortjeneste: 'Ja',
        tafBeregningsperiodeFra: iso('2024-01-01'), tafBeregningsperiodeTil: iso('2024-12-31'),
        vedroererPeriodeFra: iso('2025-01-01'), vedroererPeriodeTil: iso('2025-12-31'),
        tafPerioder: [{ id: 'taf', fra: iso('2025-01-01'), til: iso('2025-12-31') }],
      }),
    });
    const values = {
      ...createErstatningsopgoerelseInitialValues(),
      ...erstatningsopgoerelse,
      loenindkomstAnsaettelsesforhold: erstatningsopgoerelse.loenindkomstAnsaettelsesforhold.map((af) => ({ storeBededagPct: 0, ...af })),
    };
    return computeTafNettoBeregning(values, { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2025-01-01') }, {
      tafRanges: [{ fra: iso('2025-01-01'), til: iso('2025-12-31') }],
    }).tabtArbejdsfortjenesteOre / 100;
  };

  it.each([[12.5, 472_500], [15, 483_000], [15.95, 486_990]])('er uændret, når den gemte sats var %s procent', (feriePct, facit) => {
    expect(krav({ feriePct, harOverenskomst: false })).toBe(facit);
  });

  it('stiger, når den gemte sats var et ferietillæg, efter udgangspunktet for 6. ferieuge', () => {
    expect(krav({ feriePct: 1, harOverenskomst: false })).toBe(472_500);
    expect(krav({ feriePct: 1, harOverenskomst: true, overenskomstId: undefined })).toBe(483_000);
  });
});
