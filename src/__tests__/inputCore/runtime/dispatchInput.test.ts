// @vitest-environment jsdom
import { getProductionInputCatalog } from '../../../inputCore/catalog/productionCatalog';
import { createEmptyStandardLoenRow } from '../../../domain/aarsloen/standardLoenRowInitialValues';
import { createAarsloenInitialValues } from '../../../domain/aarsloen/aarsloenInitialValues';
import { omlaegSag } from '../../../persistence/eoOmlaegning';
import { eoEmploymentFields, eoLoenindkomstSatsFields } from '../../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import { eoTafPeriodeFraField } from '../../../inputCore/catalog/erstatningsopgoerelseDescriptors';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import {
  __createSlimInputTestStore,
  __bumpSlimInputSettingsRevisionForTest,
} from '../../../inputCore/runtime/slimInputStore';
import {
  dispatchInput,
  dispatchPersistedSortOrder,
  initializeInputRuntime,
  captureStableInput,
  captureStableInputEvaluation,
  readSourceToken,
  serializeCurrentEnvelope,
  parseCurrentEnvelope,
  CURRENT_INPUT_ENVELOPE_VERSION,
  type SlimInputStore,
} from '../../../inputCore/runtime';
import {
  settleField,
  clearField,
  setImmediateField,
  insertRow,
  deleteRow,
  reorderRows,
  settleFieldInNewRow,
  inputTransaction,
  inputTransactionStep,
  structuralInputTransaction,
  replaceCase,
  clearCase,
  createEmptySettledInput,
  serializeFieldAddress,
  type InputCatalog,
  type CollectionRef,
  type FieldRef,
  type SettledInput,
} from '../../../inputCore';
import { createValidationReader } from '../../../inputCore/inputReader';
import { getCurrentInputEnvelopeStorageKey } from '../../../config/storageManifest';
import { PERSISTED_DATA_VERSION } from '../../../config/persistenceVersion';
import {
  createTestCatalog,
  aargangField,
  belobField,
  tillaegstidField,
  enhedField,
  makeRow,
  rentekravRowsRef,
  testRowOrigin,
} from '../testCatalog';
import { buildProductionInputCatalog } from '../../../inputCore/catalog/productionCatalog';
import {
  eoLoenindkomstAnsaettelsesforholdCollection,
  eoLoenindkomstStandardRowsCollection,
} from '../../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import { persistedErstatningsopgoerelseSchema } from '../../../schemas/formSchemas/sections/erstatningsopgoerelseSchemas';

const key = getCurrentInputEnvelopeStorageKey();

let catalog: InputCatalog;
let store: SlimInputStore;

beforeEach(() => {
  sessionStorage.clear();
  catalog = createTestCatalog();
  store = __createSlimInputTestStore();
});

afterEach(() => {
  sessionStorage.clear();
});

const canonical = <T>(input: SettledInput, field: FieldRef<T>): T =>
  createValidationReader(input, catalog).readCanonical(field);

const rejectedAt = <T>(input: SettledInput, field: FieldRef<T>) =>
  input.rejectedInputs[serializeFieldAddress(field.address)];

const readStoredInput = (): SettledInput | null => {
  const raw = sessionStorage.getItem(key);
  return raw === null ? null : parseCurrentEnvelope(raw);
};

const countWrites = (target: SlimInputStore): { count: () => number; stop: () => void } => {
  let writes = 0;
  const unsub = target.subscribe(() => { writes += 1; });
  return { count: () => writes, stop: unsub };
};

describe('dispatchInput – transaktionsinvarianter (§4.4)', () => {
  it('afviser en ukendt/slettet feltreference FØR nogen observerbar mutation', () => {
    const before = store.getState();
    expect(() => dispatchInput(store, catalog, settleField(tillaegstidField.bind('findes-ikke'), '5')))
      .toThrow();
    expect(store.getState()).toBe(before); // ingen store-mutation
    expect(sessionStorage.getItem(key)).toBeNull(); // ingen session-write
  });

  it('ét gyldigt settle: canonical skrives, ét store-write, én monoton revision, ét history-trin', () => {
    const writes = countWrites(store);
    const result = dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'), { now: 1 });
    writes.stop();

    expect(result).toEqual({ changed: true, revision: 1 });
    expect(writes.count()).toBe(1);
    expect(store.getState().revision).toBe(1);
    expect(store.getState().history.past).toHaveLength(1);
    expect(canonical(store.getState().input, aargangField.bind())).toBe(2020);
    // Storage og runtime er byte-konsistente.
    expect(readStoredInput()).toEqual(store.getState().input);
  });

  it('ugyldigt settle rydder canonical til tomværdi OG skriver rå fejlende tekst atomisk (XOR §1.5)', () => {
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'), { now: 1 });
    dispatchInput(store, catalog, settleField(aargangField.bind(), 'abc'), { now: 2 });

    const input = store.getState().input;
    expect(canonical(input, aargangField.bind())).toBeUndefined(); // 2020 er væk fra current
    expect(rejectedAt(input, aargangField.bind())).toEqual({ raw: 'abc', reason: 'format' });
    expect(readStoredInput()).toEqual(input);
  });

  it('semantisk no-op giver intet write, ingen ny revision og intet history-trin', () => {
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'), { now: 1 });
    const afterFirst = store.getState();
    const storedBefore = sessionStorage.getItem(key);

    const writes = countWrites(store);
    const result = dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'), { now: 2 });
    writes.stop();

    expect(result).toEqual({ changed: false, revision: afterFirst.revision });
    expect(store.getState()).toBe(afterFirst); // uændret reference
    expect(writes.count()).toBe(0);
    expect(sessionStorage.getItem(key)).toBe(storedBefore);
  });

  it('at rydde et allerede ryddet felt er en no-op (round-trip-normalisering, ikke falsk ændring)', () => {
    // Afdækker JSON-normaliseringsfælden: kandidatens `{aargang: undefined}` normaliseres til samme `{}` som den
    // gemte form, så re-clear ikke fejlagtigt tæller som en ændring.
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'), { now: 1 });
    dispatchInput(store, catalog, clearField(aargangField.bind()), { now: 2 }); // rydder 2020
    const afterClear = store.getState();

    const writes = countWrites(store);
    const result = dispatchInput(store, catalog, clearField(aargangField.bind()), { now: 3 });
    writes.stop();

    expect(result.changed).toBe(false);
    expect(store.getState()).toBe(afterClear);
    expect(writes.count()).toBe(0);
  });

  it('ruller storage og runtime tilbage ved en storage-skrivefejl', () => {
    const realStorage = window.sessionStorage;
    const throwingStorage: Storage = {
      getItem: () => null,
      setItem: () => { throw new DOMException('lager fyldt', 'QuotaExceededError'); },
      removeItem: () => undefined,
      clear: () => undefined,
      key: () => null,
      length: 0,
    };
    Object.defineProperty(window, 'sessionStorage', { value: throwingStorage, configurable: true });
    try {
      expect(() => dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'))).toThrow();
    } finally {
      Object.defineProperty(window, 'sessionStorage', { value: realStorage, configurable: true });
    }
    expect(store.getState().revision).toBe(0); // ingen revision
    expect(store.getState().history.past).toHaveLength(0);
    expect(sessionStorage.getItem(key)).toBeNull(); // rigtig storage aldrig skrevet
  });

  it('blokerer efterfølgende writes, når storage-rollback ikke kan byte-verificeres', () => {
    const realStorage = window.sessionStorage;
    let stored: string | null = null;
    const corruptStorage: Storage = {
      getItem: () => stored,
      setItem: () => { stored = 'korrupt-readback'; },
      // Simulerer en storage, som ignorerer rollback-fjernelsen.
      removeItem: () => undefined,
      clear: () => undefined,
      key: () => null,
      length: 1,
    };
    Object.defineProperty(window, 'sessionStorage', { value: corruptStorage, configurable: true });
    try {
      expect(() => dispatchInput(store, catalog, settleField(aargangField.bind(), '2020')))
        .toThrow(/rollback fejlede/);
    } finally {
      Object.defineProperty(window, 'sessionStorage', { value: realStorage, configurable: true });
    }

    expect(store.getState().revision).toBe(0);
    expect(store.getState().meta.inputWritesBlocked).toBe(true);
    expect(() => dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'))).toThrow(/blokeret/);
  });

  it('ruller runtime tilbage til før-snapshot, hvis et store-write kaster efter set', () => {
    let calls = 0;
    const unsub = store.subscribe(() => { calls += 1; if (calls === 1) throw new Error('subscriber-fejl'); });
    try {
      expect(() => dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'))).toThrow();
    } finally {
      unsub();
    }
    // Rollback gendrev til før-snapshot; storage rullet tilbage til fraværende.
    expect(store.getState().revision).toBe(0);
    expect(canonical(store.getState().input, aargangField.bind())).toBeUndefined();
    expect(sessionStorage.getItem(key)).toBeNull();
  });

  it('autoritativ replacement (replaceCase) skriver altid, rydder history og skaber ny revision', () => {
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'), { now: 1 });
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 2, origin: testRowOrigin() });
    expect(store.getState().history.past.length).toBe(2);

    const revisionBefore = store.getState().revision;
    const result = dispatchInput(store, catalog, replaceCase(createEmptySettledInput()), { now: 3 });

    expect(result.changed).toBe(true);
    expect(result.revision).toBe(revisionBefore + 1); // ny monoton revision
    expect(store.getState().history.past).toHaveLength(0); // history ryddet
    expect(store.getState().input).toEqual(createEmptySettledInput());
  });
});

describe('dispatchInput – undo/redo (§2.6/§4.2)', () => {
  it('gyldig A → ugyldig X → undo → redo gendanner hele tilstandene, hver med en ny revision', () => {
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'), { now: 1 });
    dispatchInput(store, catalog, settleField(aargangField.bind(), 'abc'), { now: 2 });
    expect(rejectedAt(store.getState().input, aargangField.bind())?.raw).toBe('abc');
    const revAfterX = store.getState().revision;

    const undo = dispatchInput(store, catalog, { kind: 'undo' }, { now: 3 });
    expect(undo.changed).toBe(true);
    expect(undo.revision).toBe(revAfterX + 1);
    expect(canonical(store.getState().input, aargangField.bind())).toBe(2020);
    expect(rejectedAt(store.getState().input, aargangField.bind())).toBeUndefined();
    expect(readStoredInput()).toEqual(store.getState().input);

    const redo = dispatchInput(store, catalog, { kind: 'redo' }, { now: 4 });
    expect(redo.changed).toBe(true);
    expect(redo.revision).toBe(revAfterX + 2);
    expect(canonical(store.getState().input, aargangField.bind())).toBeUndefined();
    expect(rejectedAt(store.getState().input, aargangField.bind())?.raw).toBe('abc');
    expect(readStoredInput()).toEqual(store.getState().input);
  });

  it('ugyldig X → gyldig B → undo → redo bevarer rejected-XOR gennem runtime og session', () => {
    const field = aargangField.bind();

    dispatchInput(store, catalog, settleField(field, 'abc'), { now: 1 });
    expect(canonical(store.getState().input, field)).toBeUndefined();
    expect(rejectedAt(store.getState().input, field)).toEqual({ raw: 'abc', reason: 'format' });

    dispatchInput(store, catalog, settleField(field, '2020'), { now: 2 });
    expect(canonical(store.getState().input, field)).toBe(2020);
    expect(rejectedAt(store.getState().input, field)).toBeUndefined();
    expect(readStoredInput()).toEqual(store.getState().input);

    dispatchInput(store, catalog, { kind: 'undo' }, { now: 3 });
    expect(canonical(store.getState().input, field)).toBeUndefined();
    expect(rejectedAt(store.getState().input, field)).toEqual({ raw: 'abc', reason: 'format' });
    expect(readStoredInput()).toEqual(store.getState().input);

    dispatchInput(store, catalog, { kind: 'redo' }, { now: 4 });
    expect(canonical(store.getState().input, field)).toBe(2020);
    expect(rejectedAt(store.getState().input, field)).toBeUndefined();
    expect(readStoredInput()).toEqual(store.getState().input);
  });

  it('undo uden history er en no-op uden write', () => {
    const writes = countWrites(store);
    const result = dispatchInput(store, catalog, { kind: 'undo' });
    writes.stop();
    expect(result.changed).toBe(false);
    expect(writes.count()).toBe(0);
    expect(store.getState().revision).toBe(0);
  });

  it('række-fejl → slet række → undo → redo bevarer hele snapshotkæden', () => {
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 1, origin: testRowOrigin() });
    dispatchInput(store, catalog, settleField(tillaegstidField.bind('r1'), 'abc'), { now: 2 }); // format-rejected råtekst
    dispatchInput(store, catalog, deleteRow(rentekravRowsRef(), 'r1'), { now: 3, origin: testRowOrigin() });

    dispatchInput(store, catalog, { kind: 'undo' }, { now: 4 });
    expect(rejectedAt(store.getState().input, tillaegstidField.bind('r1'))?.raw).toBe('abc');

    dispatchInput(store, catalog, { kind: 'redo' }, { now: 5 });
    expect(store.getState().input.sections.renteberegning?.rentekravRows ?? []).toHaveLength(0);
    expect(Object.keys(store.getState().input.rejectedInputs)).toHaveLength(0);
  });

  it('en ny inputgren efter undo rydder redo-fremtiden', () => {
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'), { now: 1 });
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2021'), { now: 2 });
    dispatchInput(store, catalog, { kind: 'undo' }, { now: 3 });
    expect(store.getState().history.future).toHaveLength(1);
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2022'), { now: 4 });
    expect(store.getState().history.future).toHaveLength(0);
    expect(canonical(store.getState().input, aargangField.bind())).toBe(2022);
  });
});

describe('dispatchInput – restoredOrigin surfaces kun ved en gennemført undo/redo (§2.7)', () => {
  const originFor = <T>(field: FieldRef<T>) => ({
    kind: 'field' as const,
    field: field.address,
    editorLocationId: 'test:aargang',
    route: '/satser',
    tabKey: null,
  });

  it('undo/redo returnerer det gendannede frames origin efter en gennemført commit', () => {
    // Push et frame MED origin: originen fanges på det FØR-snapshot, pushInputHistory gemmer ved den næste ændring.
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'),
      { now: 1, origin: originFor(aargangField.bind()) });
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2021'),
      { now: 2, origin: originFor(aargangField.bind()) });

    const undo = dispatchInput(store, catalog, { kind: 'undo' }, { now: 3 });
    expect(undo.changed).toBe(true);
    expect(undo.restoredOrigin).toEqual(originFor(aargangField.bind()));

    const redo = dispatchInput(store, catalog, { kind: 'redo' }, { now: 4 });
    expect(redo.changed).toBe(true);
    expect(redo.restoredOrigin).toEqual(originFor(aargangField.bind()));
  });

  it('en no-op undo (ingen history) surfacer ingen origin', () => {
    const result = dispatchInput(store, catalog, { kind: 'undo' });
    expect(result.changed).toBe(false);
    expect(result.restoredOrigin).toBeUndefined();
  });

  // En STRUKTUREL rækkehandling bærer en origin UDEN feltadresse (§2.7): der er intet enkelt felt, men route +
  // fane skal med, så undo af en slet/indsæt/sortér navigerer til den tabel, ændringen kom fra.
  it('en rækkehandlings origin (uden feltadresse) surfacer route + fane ved undo', () => {
    const rowOrigin = {
      kind: 'collection' as const,
      collection: 'rentekravRows',
      editorLocationId: 'test.rentekrav:rows:rentekravRows',
      route: '/renteberegning',
      tabKey: null,
    };

    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 1, origin: rowOrigin });
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r2')), { now: 2, origin: rowOrigin });

    const undo = dispatchInput(store, catalog, { kind: 'undo' }, { now: 3 });

    expect(undo.changed).toBe(true);
    expect(undo.restoredOrigin).toEqual(rowOrigin);
    expect(undo.restoredOrigin?.kind).toBe('collection');
  });

  // En STRUKTUREL rækkecommand skal have en origin, så undo/redo altid har et
  // restore-anker. Kernetypen krævede route+fane, men PORTEN tillod at udelade origin HELT – history gemte da
  // `undefined`, og en undo kunne gendanne en række uden noget sted at navigere til.
  //
  // Kravet er "origin SKAL være der", ikke "origin skal være af arten collection": en række-PROMOVERING er
  // kontraktligt et felt-settle (§2.8) og bærer med rette et feltorigin, så undo fokuserer den skrevne celle.
  describe('strukturelle rækkecommands kræver en origin (§2.7)', () => {
    const structuralCommands = [
      { navn: 'insertRow', command: () => insertRow(rentekravRowsRef(), makeRow('r9')) },
      { navn: 'deleteRow', command: () => deleteRow(rentekravRowsRef(), 'r1') },
      { navn: 'reorderRows', command: () => reorderRows(rentekravRowsRef(), ['r1']) },
      {
        navn: 'settleFieldInNewRow',
        command: () => settleFieldInNewRow(rentekravRowsRef(), makeRow('r9'), belobField.bind('r9'), '100'),
      },
      {
        navn: 'structuralInputTransaction',
        command: () => structuralInputTransaction([inputTransactionStep(deleteRow(rentekravRowsRef(), 'r1'))]),
      },
    ] as const;

    for (const { navn, command } of structuralCommands) {
      it(`${navn} uden origin kaster UDEN at mutere input, revision, history eller storage`, () => {
        dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { origin: testRowOrigin() });
        const before = store.getState();
        const storedBefore = sessionStorage.getItem(key);

        // @ts-expect-error – origin er PÅKRÆVET for en strukturel command; castet efterligner utypet kode.
        expect(() => dispatchInput(store, catalog, command(), {})).toThrow(/kræver en history-origin/);

        const after = store.getState();
        expect(after.input).toEqual(before.input);
        expect(after.revision).toBe(before.revision);
        expect(after.history).toEqual(before.history);
        expect(sessionStorage.getItem(key)).toBe(storedBefore);
      });
    }

    // Runtime-værnet findes præcis for de kald, der omgår typerne – så det skal afvise et DELVIST origin, ikke
    // kun et helt tomt. `{ kind: 'collection' }` har `undefined` i sine felter, og `undefined !== ''` er sandt:
    // en ren tomstrengs-sammenligning ville lade et ubrugeligt anker passere.
    const invalidOrigins: ReadonlyArray<readonly [string, unknown]> = [
      ['helt tomt objekt', {}],
      ['kun kind: collection', { kind: 'collection' }],
      ['kun kind: field', { kind: 'field' }],
      ['collection uden route', { kind: 'collection', collection: 'rentekravRows', editorLocationId: 'x', tabKey: null }],
      ['collection uden tabKey', { kind: 'collection', collection: 'rentekravRows', editorLocationId: 'x', route: '/r' }],
      ['collection med tom route', { kind: 'collection', collection: 'rentekravRows', editorLocationId: 'x', route: '', tabKey: null }],
      ['field uden feltadresse', { kind: 'field', editorLocationId: 'x', route: '/r', tabKey: null }],
      ['tom editorLocationId', { kind: 'collection', collection: 'rentekravRows', editorLocationId: '', route: '/r', tabKey: null }],
      // En UKENDT `kind` må ikke falde ned i rækkehandlings-grenen og passere som noget, den ikke er.
      ['ukendt kind med collection-felter', {
        kind: 'bogus', collection: 'rentekravRows', editorLocationId: 'x', route: '/r', tabKey: null,
      }],
      // ...og et feltanker med en HALV adresse fejlede først ved serialisering i restoren – langt fra fejlkilden.
      ['field med halv adresse', { kind: 'field', editorLocationId: 'x', field: { section: 'renteberegning' } }],
      ['field med adresse uden path', {
        kind: 'field', editorLocationId: 'x', field: { section: 'renteberegning', field: 'belob' },
      }],
      // Verifikationsrunde: et array er ikke nok – SEGMENTERNES form skal også være gyldig, ellers fejler
      // først `serializeFieldAddress` inde i restoren. Valideres nu mod det kanoniske `fieldAddressSchema`.
      ['field med tomt path-segment', {
        kind: 'field',
        editorLocationId: 'x',
        field: { section: 'renteberegning', path: [{}], field: 'belob' },
      }],
      ['field med ukendt sektion', {
        kind: 'field',
        editorLocationId: 'x',
        field: { section: 'findes-ikke', path: [], field: 'belob' },
      }],
      ['field med entity-segment uden entityId', {
        kind: 'field',
        editorLocationId: 'x',
        field: {
          section: 'renteberegning',
          path: [{ kind: 'entity', collection: 'rentekravRows' }],
          field: 'belob',
        },
      }],
      // ...og et whitespace-anker er heller ikke brugbart: `' ' !== ''` er sandt, men restoren ville lede
      // efter en lokation/route, der ikke findes. Samme standard som `addressPartSchema`.
      ['collection med whitespace-felter', {
        kind: 'collection', collection: ' ', editorLocationId: ' ', route: ' ', tabKey: null,
      }],
      ['collection med whitespace-route', {
        kind: 'collection', collection: 'rentekravRows', editorLocationId: 'x', route: '  ', tabKey: null,
      }],
      ['collection med utrimmet locationId', {
        kind: 'collection', collection: 'rentekravRows', editorLocationId: 'x ', route: '/r', tabKey: null,
      }],
      // Et FELT-anker må udelade destinationen (standalone er ikke-navigerbar), men er den ANGIVET, skal den
      // være brugbar – ellers sendes restoren efter en route/fane, der ikke findes.
      ['field med whitespace-route', {
        kind: 'field',
        editorLocationId: 'x',
        field: { section: 'renteberegning', path: [], field: 'beregningsdato' },
        route: ' ',
        tabKey: null,
      }],
      ['field med whitespace-tabKey', {
        kind: 'field',
        editorLocationId: 'x',
        field: { section: 'renteberegning', path: [], field: 'beregningsdato' },
        route: '/renteberegning',
        tabKey: '  ',
      }],
    ];

    for (const [navn, origin] of invalidOrigins) {
      it(`afviser et castet, ubrugeligt origin (${navn})`, () => {
        expect(() => dispatchInput(
          store,
          catalog,
          insertRow(rentekravRowsRef(), makeRow('r1')),
          { origin: origin as never }
        )).toThrow(/kræver en history-origin/);
        expect(store.getState().revision).toBe(0);
      });
    }

    it('ACCEPTERER et feltanker UDEN destination (standalone er ikke-navigerbar)', () => {
      // Grænsen for stramningen ovenfor: en UDELADT route/fane er lovlig og dokumenteret (standalone
      // MinProcesrente); kun en ANGIVET, ubrugelig værdi afvises. Ellers ville værnet brække standalone.
      const result = dispatchInput(
        store,
        catalog,
        settleFieldInNewRow(rentekravRowsRef(), makeRow('r1'), belobField.bind('r1'), '100'),
        {
          now: 1,
          origin: {
            kind: 'field',
            field: belobField.bind('r1').address,
            editorLocationId: 'standalone.rentekrav:cell:belob',
          },
        }
      );

      expect(result.changed).toBe(true);
    });

    it('ACCEPTERER en promovering med FELTORIGIN – undo fokuserer den skrevne celle', () => {
      // Promoveringen er et felt-settle (§2.8). Et krav om collection-origin dér ville give en DÅRLIGERE
      // restore: brugeren ville blot landes på tabellen i stedet for i cellen.
      const fieldOrigin = {
        kind: 'field' as const,
        field: belobField.bind('r1').address,
        editorLocationId: 'test.rentekrav:cell:belob',
        route: '/renteberegning',
        tabKey: null,
      };

      const result = dispatchInput(
        store,
        catalog,
        settleFieldInNewRow(rentekravRowsRef(), makeRow('r1'), belobField.bind('r1'), '100'),
        { now: 1, origin: fieldOrigin }
      );
      expect(result.changed).toBe(true);

      const undo = dispatchInput(store, catalog, { kind: 'undo' }, { now: 2 });
      expect(undo.restoredOrigin).toEqual(fieldOrigin);
      expect(undo.restoredOrigin?.kind).toBe('field');
    });

    it('en ren felttransaktion kræver INGEN origin – den er ikke strukturel', () => {
      // Modstykket: kravet må ikke blive så bredt, at en feltransaktion skal opfinde en rækkeorigin.
      expect(() => dispatchInput(
        store,
        catalog,
        inputTransaction([inputTransactionStep(settleField(aargangField.bind(), '2024'))])
      )).not.toThrow();
    });

    it('`inputTransaction` afviser et strukturelt trin, så klassifikationen ikke kan omgås', () => {
      expect(() => inputTransaction([inputTransactionStep(deleteRow(rentekravRowsRef(), 'r1'))]))
        .toThrow(/structuralInputTransaction/);
    });
  });

  it('et frame uden origin surfacer ingen origin ved undo', () => {
    // Ingen origin sendt med → frame'et bærer ingen origin → restoren navigerer ikke.
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'), { now: 1 });
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2021'), { now: 2 });
    const undo = dispatchInput(store, catalog, { kind: 'undo' }, { now: 3 });
    expect(undo.changed).toBe(true);
    expect(undo.restoredOrigin).toBeUndefined();
  });

  it('en fejlende restore-commit surfacer ingen origin (kaster i stedet, ruller tilbage)', () => {
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'),
      { now: 1, origin: originFor(aargangField.bind()) });
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2021'),
      { now: 2, origin: originFor(aargangField.bind()) });

    const realStorage = window.sessionStorage;
    const throwingStorage: Storage = {
      getItem: () => null,
      setItem: () => { throw new DOMException('lager fyldt', 'QuotaExceededError'); },
      removeItem: () => undefined,
      clear: () => undefined,
      key: () => null,
      length: 0,
    };
    Object.defineProperty(window, 'sessionStorage', { value: throwingStorage, configurable: true });
    try {
      // commitCandidate kaster ved storage-fejl FØR restoredOrigin nogensinde sættes.
      expect(() => dispatchInput(store, catalog, { kind: 'undo' }, { now: 3 })).toThrow();
    } finally {
      Object.defineProperty(window, 'sessionStorage', { value: realStorage, configurable: true });
    }
  });
});

describe('dispatchPersistedSortOrder – sortering deler ikke undo-historikken', () => {
  it('sortering af en tom samling er en ren no-op uden sektionsoprettelse eller historikændring', () => {
    const before = store.getState();
    const writes = countWrites(store);

    const result = dispatchPersistedSortOrder(store, catalog, rentekravRowsRef(), [], 1);

    writes.stop();
    expect(result).toEqual({ changed: false, revision: before.revision });
    expect(store.getState()).toBe(before);
    expect(writes.count()).toBe(0);
    expect(store.getState().input.sections.renteberegning).toBeNull();
    expect(sessionStorage.getItem(key)).toBeNull();
  });

  it('sortering af en tom undo-tilstand bevarer en række i redo-grenen', () => {
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), {
      now: 1,
      origin: testRowOrigin(),
    });
    dispatchInput(store, catalog, { kind: 'undo' }, { now: 2 });
    const before = store.getState();
    expect(before.input.sections.renteberegning).toBeNull();
    expect(before.history.future).toHaveLength(1);

    const result = dispatchPersistedSortOrder(store, catalog, rentekravRowsRef(), [], 3);

    expect(result.changed).toBe(false);
    expect(store.getState()).toBe(before);
    expect(store.getState().history.future).toHaveLength(1);
    dispatchInput(store, catalog, { kind: 'redo' }, { now: 4 });
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r1']);
  });

  it('fortryder seneste feltændring direkte og bevarer sorteringen gennem undo, redo og session-save', () => {
    const rowOrigin = testRowOrigin();
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 1, origin: rowOrigin });
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r2')), { now: 2, origin: rowOrigin });
    const amountOrigin = {
      kind: 'field' as const,
      field: belobField.bind('r1').address,
      editorLocationId: 'test.rentekrav:r1:belob',
      route: '/renteberegning',
      tabKey: null,
    };
    dispatchInput(store, catalog, settleField(belobField.bind('r1'), '100'), { now: 3, origin: amountOrigin });
    const undoDepthBeforeSort = store.getState().history.past.length;

    const sort = dispatchPersistedSortOrder(store, catalog, rentekravRowsRef(), ['r2', 'r1'], 4);

    expect(sort.changed).toBe(true);
    expect(store.getState().history.past).toHaveLength(undoDepthBeforeSort);
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r2', 'r1']);
    expect(readStoredInput()?.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r2', 'r1']);

    const undo = dispatchInput(store, catalog, { kind: 'undo' }, { now: 5 });
    expect(undo.restoredOrigin).toEqual(amountOrigin);
    expect(canonical(store.getState().input, belobField.bind('r1'))).toBeUndefined();
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r2', 'r1']);

    dispatchInput(store, catalog, { kind: 'redo' }, { now: 6 });
    expect(canonical(store.getState().input, belobField.bind('r1'))?.value).toBe(100);
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r2', 'r1']);
  });

  it('bevarer også en allerede eksisterende redo-gren gennem sortering', () => {
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 1, origin: testRowOrigin() });
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r2')), { now: 2, origin: testRowOrigin() });
    dispatchInput(store, catalog, settleField(belobField.bind('r1'), '100'), {
      now: 3,
      origin: {
        kind: 'field',
        field: belobField.bind('r1').address,
        editorLocationId: 'test.rentekrav:r1:belob',
        route: '/renteberegning',
        tabKey: null,
      },
    });
    dispatchInput(store, catalog, { kind: 'undo' }, { now: 4 });
    expect(store.getState().history.future).toHaveLength(1);

    dispatchPersistedSortOrder(store, catalog, rentekravRowsRef(), ['r2', 'r1'], 5);
    expect(store.getState().history.future).toHaveLength(1);
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r2', 'r1']);

    dispatchInput(store, catalog, { kind: 'redo' }, { now: 6 });
    expect(canonical(store.getState().input, belobField.bind('r1'))?.value).toBe(100);
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r2', 'r1']);
  });

  it('bevarer sorteringen når en feltændring sker efter sorteringen og derefter fortrydes/gentages', () => {
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 1, origin: testRowOrigin() });
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r2')), { now: 2, origin: testRowOrigin() });
    dispatchPersistedSortOrder(store, catalog, rentekravRowsRef(), ['r2', 'r1'], 3);
    const amountOrigin = {
      kind: 'field' as const,
      field: belobField.bind('r1').address,
      editorLocationId: 'test.rentekrav:r1:belob',
      route: '/renteberegning',
      tabKey: null,
    };

    dispatchInput(store, catalog, settleField(belobField.bind('r1'), '200'), { now: 4, origin: amountOrigin });
    dispatchInput(store, catalog, { kind: 'undo' }, { now: 5 });
    expect(canonical(store.getState().input, belobField.bind('r1'))).toBeUndefined();
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r2', 'r1']);

    dispatchInput(store, catalog, { kind: 'redo' }, { now: 6 });
    expect(canonical(store.getState().input, belobField.bind('r1'))?.value).toBe(200);
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r2', 'r1']);
  });

  it('bevarer insert- og delete-historik uden at gøre sorteringen til et undo-trin', () => {
    const origin = testRowOrigin();
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 1, origin });
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r2')), { now: 2, origin });
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r3')), { now: 3, origin });
    dispatchPersistedSortOrder(store, catalog, rentekravRowsRef(), ['r3', 'r1', 'r2'], 4);

    dispatchInput(store, catalog, { kind: 'undo' }, { now: 5 });
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r1', 'r2']);
    dispatchInput(store, catalog, { kind: 'redo' }, { now: 6 });
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r3', 'r1', 'r2']);

    dispatchInput(store, catalog, deleteRow(rentekravRowsRef(), 'r1'), { now: 7, origin });
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r3', 'r2']);
    dispatchInput(store, catalog, { kind: 'undo' }, { now: 8 });
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r3', 'r1', 'r2']);
    dispatchInput(store, catalog, { kind: 'redo' }, { now: 9 });
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r3', 'r2']);
  });

  it('sorterer kendte rækker og bevarer en allerede slettet rækkes historik gennem undo og redo', () => {
    const origin = testRowOrigin();
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 1, origin });
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r2')), { now: 2, origin });
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r3')), { now: 3, origin });
    dispatchInput(store, catalog, deleteRow(rentekravRowsRef(), 'r2'), { now: 4, origin });

    dispatchPersistedSortOrder(store, catalog, rentekravRowsRef(), ['r3', 'r1'], 5);
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r3', 'r1']);

    dispatchInput(store, catalog, { kind: 'undo' }, { now: 6 });
    // Den historiske række findes ikke i den sorterede tilstand, så dens gamle placering kendes ikke af
    // sorteringslisten. Den bevares efter de rangerede rækker uden at tabe data eller ændre deres indbyrdes orden.
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r3', 'r1', 'r2']);
    dispatchInput(store, catalog, { kind: 'redo' }, { now: 7 });
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r3', 'r1']);
  });

  it('en ny inputændring efter sortering rydder fortsat redo-grenen', () => {
    const origin = testRowOrigin();
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 1, origin });
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r2')), { now: 2, origin });
    dispatchInput(store, catalog, settleField(belobField.bind('r1'), '100'), {
      now: 3,
      origin: {
        kind: 'field',
        field: belobField.bind('r1').address,
        editorLocationId: 'test.rentekrav:r1:belob',
        route: '/renteberegning',
        tabKey: null,
      },
    });
    dispatchInput(store, catalog, { kind: 'undo' }, { now: 4 });
    expect(store.getState().history.future).toHaveLength(1);

    dispatchPersistedSortOrder(store, catalog, rentekravRowsRef(), ['r2', 'r1'], 5);
    expect(store.getState().history.future).toHaveLength(1);

    dispatchInput(store, catalog, settleField(belobField.bind('r1'), '250'), {
      now: 6,
      origin: {
        kind: 'field',
        field: belobField.bind('r1').address,
        editorLocationId: 'test.rentekrav:r1:belob',
        route: '/renteberegning',
        tabKey: null,
      },
    });
    expect(store.getState().history.future).toHaveLength(0);
    dispatchInput(store, catalog, { kind: 'redo' }, { now: 7 });
    expect(canonical(store.getState().input, belobField.bind('r1'))?.value).toBe(250);
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r2', 'r1']);
  });

  it('afviser en ukendt collection-sti og ugyldig rækkefølge før mutation', () => {
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 1, origin: testRowOrigin() });
    const before = store.getState();
    const storedBefore = sessionStorage.getItem(key);
    const nestedWithSameName = {
      ...rentekravRowsRef(),
      path: [{ kind: 'entity' as const, collection: 'rentekravRows', entityId: 'r1' }],
    };
    const nestedUnderMissingParent = {
      ...rentekravRowsRef(),
      path: [{ kind: 'entity' as const, collection: 'rentekravRows', entityId: 'missing-parent' }],
    };

    expect(() => dispatchPersistedSortOrder(store, catalog, nestedWithSameName, ['r1'], 2)).toThrow();
    // Selv den tidlige tom/no-op-vej skal validere collection-ref og parent før retur.
    expect(() => dispatchPersistedSortOrder(store, catalog, nestedUnderMissingParent, [], 3)).toThrow();
    expect(() => dispatchPersistedSortOrder(store, catalog, rentekravRowsRef(), ['missing'], 4)).toThrow();
    expect(store.getState()).toBe(before);
    expect(sessionStorage.getItem(key)).toBe(storedBefore);
  });

  it('sorterer kun den nested collection under den angivne parent, også i historiske frames', () => {
    catalog = buildProductionInputCatalog();
    store = __createSlimInputTestStore();
    const parsed = persistedErstatningsopgoerelseSchema.parse({
      loenindkomstAnsaettelsesforhold: [
        { id: 'employment-1', indtaegtsoplysningerTableData: [{ id: 'a' }, { id: 'b' }] },
        { id: 'employment-2', indtaegtsoplysningerTableData: [{ id: 'c' }, { id: 'd' }] },
      ],
    });
    const employmentCollection = eoLoenindkomstAnsaettelsesforholdCollection.template as CollectionRef;
    const origin = testRowOrigin('loenindkomstAnsaettelsesforhold');
    for (const employment of parsed.loenindkomstAnsaettelsesforhold) {
      dispatchInput(store, catalog, insertRow(employmentCollection, employment), { origin });
    }
    const rowsFor = (employmentId: string): CollectionRef => ({
      section: 'erstatningsopgoerelse',
      path: [{ kind: 'entity', collection: 'loenindkomstAnsaettelsesforhold', entityId: employmentId }],
      collection: eoLoenindkomstStandardRowsCollection.template.collection,
    });
    const parentInsertHistoryDepth = store.getState().history.past.length;

    dispatchPersistedSortOrder(store, catalog, rowsFor('employment-1'), ['b', 'a']);

    const employmentRows = store.getState().input.sections.erstatningsopgoerelse?.loenindkomstAnsaettelsesforhold;
    expect(employmentRows?.find((row) => row.id === 'employment-1')?.indtaegtsoplysningerTableData.map((row) => row.id))
      .toEqual(['b', 'a']);
    expect(employmentRows?.find((row) => row.id === 'employment-2')?.indtaegtsoplysningerTableData.map((row) => row.id))
      .toEqual(['c', 'd']);
    expect(store.getState().history.past).toHaveLength(parentInsertHistoryDepth);

    dispatchInput(store, catalog, { kind: 'undo' });
    const afterUndo = store.getState().input.sections.erstatningsopgoerelse?.loenindkomstAnsaettelsesforhold;
    expect(afterUndo?.map((row) => row.id)).toEqual(['employment-1']);
    expect(afterUndo?.[0]?.indtaegtsoplysningerTableData.map((row) => row.id)).toEqual(['b', 'a']);

    dispatchInput(store, catalog, { kind: 'redo' });
    const afterRedo = store.getState().input.sections.erstatningsopgoerelse?.loenindkomstAnsaettelsesforhold;
    expect(afterRedo?.find((row) => row.id === 'employment-1')?.indtaegtsoplysningerTableData.map((row) => row.id))
      .toEqual(['b', 'a']);
    expect(afterRedo?.find((row) => row.id === 'employment-2')?.indtaegtsoplysningerTableData.map((row) => row.id))
      .toEqual(['c', 'd']);
  });

  it('ruller sortering atomisk tilbage når sessionstorage afviser skrivningen', () => {
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 1, origin: testRowOrigin() });
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r2')), { now: 2, origin: testRowOrigin() });
    const before = store.getState();
    const storedBefore = sessionStorage.getItem(key);
    const realStorage = window.sessionStorage;
    let stored = storedBefore;
    let writes = 0;
    const throwingStorage: Storage = {
      getItem: (storageKey) => storageKey === key ? stored : null,
      setItem: (storageKey, value) => {
        writes += 1;
        if (writes === 1) throw new DOMException('lager fyldt', 'QuotaExceededError');
        if (storageKey === key) stored = value;
      },
      removeItem: (storageKey) => { if (storageKey === key) stored = null; },
      clear: () => undefined,
      key: () => null,
      length: 1,
    };
    Object.defineProperty(window, 'sessionStorage', { value: throwingStorage, configurable: true });
    try {
      expect(() => dispatchPersistedSortOrder(store, catalog, rentekravRowsRef(), ['r2', 'r1'], 3)).toThrow();
    } finally {
      Object.defineProperty(window, 'sessionStorage', { value: realStorage, configurable: true });
    }

    expect(store.getState()).toBe(before);
    expect(store.getState().history).toBe(before.history);
    expect(sessionStorage.getItem(key)).toBe(storedBefore);
  });

  it('almindelig reorderRows er fortsat en undoable rækkehandling', () => {
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 1, origin: testRowOrigin() });
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r2')), { now: 2, origin: testRowOrigin() });
    const historyDepth = store.getState().history.past.length;

    dispatchInput(store, catalog, reorderRows(rentekravRowsRef(), ['r2', 'r1']), {
      now: 3,
      origin: testRowOrigin(),
    });

    expect(store.getState().history.past).toHaveLength(historyDepth + 1);
    dispatchInput(store, catalog, { kind: 'undo' }, { now: 4 });
    expect(store.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id)).toEqual(['r1', 'r2']);
  });
});

describe('dispatchInput – styrende valg rydder skjult+rødt som ét trin (§1.9/§2.6, form-contract §7.5)', () => {
  it('setImmediateField der gør et felt med aktiv bounds-fejl skjult rydder canonical som ét trin; bevarer gyldigt nabofelt', () => {
    dispatchInput(store, catalog, insertRow(rentekravRowsRef(), makeRow('r1')), { now: 1, origin: testRowOrigin() });
    dispatchInput(store, catalog, settleField(belobField.bind('r1'), '500'), { now: 2 });
    // '999' > max 100 committes canonical (999) med en rød bounds-feltfejl (§1.6).
    dispatchInput(store, catalog, settleField(tillaegstidField.bind('r1'), '999'), { now: 3 });
    expect(canonical(store.getState().input, tillaegstidField.bind('r1'))).toBe(999);
    expect(rejectedAt(store.getState().input, tillaegstidField.bind('r1'))).toBeUndefined();

    dispatchInput(store, catalog, setImmediateField(enhedField.bind('r1'), 'uger'), { now: 4 });

    const input = store.getState().input;
    // §7.5 pkt. 2: en canonical bounds-værdi, brugeren ikke længere kan SE, ryddes til tomværdien – ellers
    // blokerede den en afhængig beregning fra et skjult felt. Et gyldigt nabofelt bevares.
    expect(canonical(input, tillaegstidField.bind('r1'))).toBeUndefined();
    expect(rejectedAt(input, tillaegstidField.bind('r1'))).toBeUndefined();
    expect(canonical(input, belobField.bind('r1'))).toBeDefined(); // bevaret
    expect(store.getState().history.past.length).toBe(4); // netop ét history-trin for valg + rydning
  });
});

describe('currentSessionEnvelope', () => {
  it('round-trip bevarer det afsluttede input', () => {
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'));
    dispatchInput(store, catalog, settleField(aargangField.bind(), 'abc'));
    const input = store.getState().input;
    expect(parseCurrentEnvelope(serializeCurrentEnvelope(input))).toEqual(input);
  });

  it('bærer den aktuelle envelope-version og afviser en forkert version', () => {
    const serialized = serializeCurrentEnvelope(createEmptySettledInput());
    expect(JSON.parse(serialized).envelopeVersion).toBe(CURRENT_INPUT_ENVELOPE_VERSION);
    const wrongVersion = JSON.stringify({ ...JSON.parse(serialized), envelopeVersion: '1' });
    expect(() => parseCurrentEnvelope(wrongVersion)).toThrow();
    expect(() => parseCurrentEnvelope('ikke json{')).toThrow();
  });

  it('normaliserer en tidligere persisted dataversion gennem den fælles inbound-kæde', () => {
    const serialized = JSON.parse(serializeCurrentEnvelope(createEmptySettledInput())) as Record<string, unknown>;
    expect(serialized.persistedDataVersion).toBe(PERSISTED_DATA_VERSION);
    expect(parseCurrentEnvelope(JSON.stringify({
      ...serialized,
      persistedDataVersion: '3.11',
    }))).toEqual(createEmptySettledInput());
  });

  it('omlægger en ældre sessions faste satser ved angivet løn – med en afvist indtastning – som ved .eo-load', () => {
    const { loenindkomstAnsaettelsesforhold: _runtime, ...initial } = createErstatningsopgoerelseInitialValues();
    const eo = {
      ...initial,
      kravPaaTabtArbejdsfortjeneste: 'Ja' as const,
      beregnesUdFra: 'Angivet månedsløn' as const,
      loenindkomstAnsaettelsesforhold: [{
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        id: 'af-1',
        feriePct: 12.5,
        fritvalgPct: undefined,
        indtaegtsoplysningerTableData: [{
          id: 'l1', col0_maaned: '3', col1_maaned: '2023', col0_uge: '', col1_uge: '',
          col0_dag: undefined, col1_dag: undefined, col2: { kind: 'number' as const, value: 1000 },
          col3: undefined, col4: undefined, col5: undefined,
        }],
      }],
    };
    const gammelAdresse = serializeFieldAddress(eoEmploymentFields.fritvalgPct.bind('af-1').address);
    const nyAdresse = serializeFieldAddress(eoLoenindkomstSatsFields.fritvalgPct.bind('af-1', 'af-1-satsraekke').address);
    const serialized = JSON.parse(serializeCurrentEnvelope(createEmptySettledInput())) as Record<string, unknown>;
    sessionStorage.setItem(key, JSON.stringify({
      ...serialized,
      persistedDataVersion: '3.17',
      input: { sections: { erstatningsopgoerelse: eo }, rejectedInputs: { [gammelAdresse]: { raw: '4,,5', reason: 'format' } } },
    }));
    const startup = initializeInputRuntime(store, getProductionInputCatalog(), { migrateSag: omlaegSag });
    expect(startup.notice).toBeNull();
    const parsed = store.getState().input;
    const af = parsed.sections.erstatningsopgoerelse?.loenindkomstAnsaettelsesforhold[0];
    expect(af?.loenindkomstSatsTableData).toEqual([
      expect.objectContaining({ id: 'af-1-satsraekke', dato: '2023-03-01', feriePct: 12.5, fritvalgPct: undefined }),
    ]);
    expect(parsed.rejectedInputs).toEqual({ [nyAdresse]: { raw: '4,,5', reason: 'format' } });
  });

  it('sætter «Uarbejdsdygtig» på en ældre sessions TAF-rækker – også en række med kun en afvist dato', () => {
    const { loenindkomstAnsaettelsesforhold: _runtime, ...initial } = createErstatningsopgoerelseInitialValues();
    const afvistDato = serializeFieldAddress(eoTafPeriodeFraField.bind('afvist').address);
    const session = (persistedDataVersion: string) => ({
      ...(JSON.parse(serializeCurrentEnvelope(createEmptySettledInput())) as Record<string, unknown>),
      persistedDataVersion,
      input: {
        sections: {
          erstatningsopgoerelse: {
            ...initial,
            kravPaaTabtArbejdsfortjeneste: 'Ja' as const,
            loenindkomstAnsaettelsesforhold: [],
            tafPerioder: [{ id: 'hel', fra: '2024-01-01', til: '2024-01-31' }, { id: 'afvist' }],
          },
        },
        rejectedInputs: { [afvistDato]: { raw: '99-99-2024', reason: 'format' } },
      },
    });
    const tilstande = (version: string) => {
      sessionStorage.setItem(key, JSON.stringify(session(version)));
      const friskStore = __createSlimInputTestStore();
      const startup = initializeInputRuntime(friskStore, getProductionInputCatalog(), { migrateSag: omlaegSag });
      expect(startup.notice).toBeNull();
      const { input } = friskStore.getState();
      expect(input.rejectedInputs).toEqual({ [afvistDato]: { raw: '99-99-2024', reason: 'format' } });
      return input.sections.erstatningsopgoerelse?.tafPerioder.map((row) => row.tilstand);
    };
    expect(tilstande('3.18')).toEqual(['uarbejdsdygtig', 'uarbejdsdygtig']);
    // Samme session gemt af den nye version: valget mangler og bliver ved med det.
    expect(tilstande(PERSISTED_DATA_VERSION)).toEqual([undefined, undefined]);
  });

  it('omregner en ældre sessions feriesats én gang og bevarer en afvist feriesats som tekst', () => {
    const { loenindkomstAnsaettelsesforhold: _runtime, ...initial } = createErstatningsopgoerelseInitialValues();
    const afvistSats = serializeFieldAddress(eoEmploymentFields.feriePct.bind('afvist').address);
    const kort = { ...createDefaultLoenindkomstAnsaettelsesforhold(), fuldLoenUnderFerie: 'Ja' as const };
    const gemt = {
      ...(JSON.parse(serializeCurrentEnvelope(createEmptySettledInput())) as Record<string, unknown>),
      persistedDataVersion: '3.18',
      input: {
        sections: {
          erstatningsopgoerelse: {
            ...initial,
            kravPaaTabtArbejdsfortjeneste: 'Ja' as const,
            beregnesUdFra: 'Beregningsperiode' as const,
            loenindkomstAnsaettelsesforhold: [{ ...kort, id: 'af-1', feriePct: 15.95 }, { ...kort, id: 'afvist', feriePct: undefined }],
          },
        },
        rejectedInputs: { [afvistSats]: { raw: '15,x', reason: 'format' } },
      },
    };
    const start = (session: string) => {
      sessionStorage.setItem(key, session);
      const friskStore = __createSlimInputTestStore();
      const startup = initializeInputRuntime(friskStore, getProductionInputCatalog(), { migrateSag: omlaegSag });
      expect(startup.notice).toBeNull();
      return friskStore.getState().input;
    };
    const satser = (input: ReturnType<typeof start>) => input.sections.erstatningsopgoerelse?.loenindkomstAnsaettelsesforhold
      .map((af) => [af.feriePct, af.retTilSjetteFerieuge]);

    const foerste = start(JSON.stringify(gemt));
    expect(satser(foerste)).toEqual([[1.95, 'Ja'], [undefined, undefined]]);
    expect(foerste.rejectedInputs).toEqual({ [afvistSats]: { raw: '15,x', reason: 'format' } });
    // Næste genindlæsning læser den nye versions session og rører ikke satsen.
    expect(satser(start(serializeCurrentEnvelope(foerste)))).toEqual([[1.95, 'Ja'], [undefined, undefined]]);
  });

  it('sætter «Privat» i en ældre sessions ansættelse og Årsløn og bevarer et ubesvaret felt i en ny', () => {
    const { loenindkomstAnsaettelsesforhold: _runtime, ...initial } = createErstatningsopgoerelseInitialValues();
    const afvistPension = serializeFieldAddress(eoEmploymentFields.pensionPct.bind('af-1').address);
    const loen = { ...createEmptyStandardLoenRow('r1'), col2: { kind: 'number' as const, value: 30_000 } };
    const start = (persistedDataVersion: string) => {
      sessionStorage.setItem(key, JSON.stringify({
        ...(JSON.parse(serializeCurrentEnvelope(createEmptySettledInput())) as Record<string, unknown>),
        persistedDataVersion,
        input: {
          sections: {
            erstatningsopgoerelse: {
              ...initial,
              kravPaaTabtArbejdsfortjeneste: 'Ja' as const,
              maanedsloenenUdgoer: { kind: 'number' as const, value: 30_000 },
              loenindkomstAnsaettelsesforhold: [{
                ...createDefaultLoenindkomstAnsaettelsesforhold(), id: 'af-1', harOverenskomst: false, indtaegtsoplysningerTableData: [loen],
              }],
            },
            aarsloen: { ...createAarsloenInitialValues(), tableData: [loen] },
          },
          rejectedInputs: { [afvistPension]: { raw: '10,x', reason: 'format' } },
        },
      }));
      const friskStore = __createSlimInputTestStore();
      const startup = initializeInputRuntime(friskStore, getProductionInputCatalog(), { migrateSag: omlaegSag });
      expect(startup.notice).toBeNull();
      const { sections, rejectedInputs } = friskStore.getState().input;
      expect(rejectedInputs).toEqual({ [afvistPension]: { raw: '10,x', reason: 'format' } });
      return [
        sections.erstatningsopgoerelse?.loenindkomstAnsaettelsesforhold[0]?.arbejdsgiver,
        sections.erstatningsopgoerelse?.eoAngivetLoenLoenudvikling.arbejdsgiver,
        sections.aarsloen?.arbejdsgiver,
      ];
    };
    expect(start('3.19')).toEqual(['Privat', 'Privat', 'Privat']);
    expect(start(PERSISTED_DATA_VERSION)).toEqual([undefined, undefined, undefined]);
  });

  it('afviser en ukendt eller fremtidig persisted dataversion fail-closed', () => {
    const serialized = JSON.parse(serializeCurrentEnvelope(createEmptySettledInput())) as Record<string, unknown>;
    expect(() => parseCurrentEnvelope(JSON.stringify({
      ...serialized,
      persistedDataVersion: 'fremtidig-version',
    }))).toThrow(/ukendt persisted-data-version/);
  });
});

describe('initializeInputRuntime – hydration og fail-closed (§1.12/§2.10)', () => {
  it('uden en aktiv session starter tomt med writes tilladt', () => {
    const startup = initializeInputRuntime(store, catalog);
    expect(startup.notice).toBeNull();
    expect(store.getState().meta.hydrated).toBe(true);
    expect(store.getState().meta.inputWritesBlocked).toBeUndefined();
    // Writes er tilladt.
    expect(dispatchInput(store, catalog, settleField(aargangField.bind(), '2020')).changed).toBe(true);
  });

  it('genindlæser en gyldig gemt session', () => {
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'), { now: 1 });
    const persisted = store.getState().input;

    const fresh = __createSlimInputTestStore();
    const startup = initializeInputRuntime(fresh, catalog);
    expect(startup.notice).toBeNull();
    expect(fresh.getState().input).toEqual(persisted);
    expect(canonical(fresh.getState().input, aargangField.bind())).toBe(2020);
  });

  it('fail-closed ved korruption: bevarer rå kilde, blokerer writes, viser fejl', () => {
    sessionStorage.setItem(key, 'korrupt envelope}{');
    const startup = initializeInputRuntime(store, catalog);

    expect(startup.notice?.type).toBe('error');
    expect(store.getState().meta.inputWritesBlocked).toBe(true);
    expect(sessionStorage.getItem(key)).toBe('korrupt envelope}{'); // rå kilde uændret

    // Normale writes er blokeret …
    expect(() => dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'))).toThrow(/blokeret/);
    expect(() => dispatchPersistedSortOrder(store, catalog, rentekravRowsRef(), [])).toThrow(/blokeret/);
    expect(sessionStorage.getItem(key)).toBe('korrupt envelope}{'); // stadig uændret

    // … men `Slet alt` rydder kilden og ophæver blokeringen (§1.12).
    const cleared = dispatchInput(store, catalog, clearCase(), { now: 9 });
    expect(cleared.changed).toBe(true);
    expect(store.getState().meta.inputWritesBlocked).toBeUndefined();
    expect(parseCurrentEnvelope(sessionStorage.getItem(key)!)).toEqual(createEmptySettledInput());
    // Efter recovery er writes tilladt igen.
    expect(dispatchInput(store, catalog, settleField(aargangField.bind(), '2020')).changed).toBe(true);
  });

  // Hydration af en GYLDIG session er dækket ovenfor; en session med
  // FEJLENDE input var ikke. Det er ikke symmetrisk pynt: §5 kriterium 18 ("første fejlende settle i
  // placeholder-række overlever F5") og §1.6's sondring mellem rejected råtekst og canonical bounds-fejl er
  // begge kun opfyldt, hvis fejltilstanden faktisk genopstår gennem `initializeInputRuntime`. Testene nedenfor
  // kører den ægte serialiserings-/parse-vej, ikke en direkte store-hydration.

  it('genindlæser en session med REJECTED råtekst, så feltfejlen genopstår (punkt 10)', () => {
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'), { now: 1 });
    dispatchInput(store, catalog, settleField(aargangField.bind(), 'abc'), { now: 2 });
    const persisted = store.getState().input;
    // §5 kriterium 2/3: det ugyldige settle fjernede canonical; kun råteksten er tilbage.
    expect(rejectedAt(persisted, aargangField.bind())?.raw).toBe('abc');

    const fresh = __createSlimInputTestStore();
    const startup = initializeInputRuntime(fresh, catalog);

    // Fejlende input er en NORMAL session, ikke korruption: ingen systemfejl, writes tilladt.
    expect(startup.notice).toBeNull();
    expect(fresh.getState().meta.inputWritesBlocked).toBeUndefined();
    expect(fresh.getState().input).toEqual(persisted);

    // Fejlen er intakt efter reload – den blev ikke tavst renset til et tomt felt.
    expect(rejectedAt(fresh.getState().input, aargangField.bind())?.raw).toBe('abc');
    expect(captureStableInputEvaluation(fresh, catalog).reader
      .read(aargangField.bind()).status).toBe('error');
  });

  it('genindlæser en session med en canonical BOUNDS-fejl med værdien bevaret (punkt 10, §1.6)', () => {
    // Bounds adskiller sig fra format: værdien ACCEPTERES canonical og skal derfor overleve som værdi,
    // mens readeren fortsat rapporterer fejl. En hydration, der kun kendte rejected-vejen, ville tabe den.
    dispatchInput(store, catalog, settleField(aargangField.bind(), '1800'), { now: 1 });
    const persisted = store.getState().input;
    expect(rejectedAt(persisted, aargangField.bind())).toBeUndefined();

    const fresh = __createSlimInputTestStore();
    expect(initializeInputRuntime(fresh, catalog).notice).toBeNull();
    expect(fresh.getState().input).toEqual(persisted);
    expect(canonical(fresh.getState().input, aargangField.bind())).toBe(1800);
    expect(captureStableInputEvaluation(fresh, catalog).reader
      .read(aargangField.bind()).status).toBe('error');
  });

  it('envelopen har kun de to afsluttede kanaler – der findes ingen draft-kanal at persistere i (punkt 10)', () => {
    // Den STRUKTURELLE halvdel af punkt 10's draft-ben: envelopen kan kun bære `sections` +
    // `rejectedInputs`, så der findes ikke et sted, en åben draft KUNNE gemmes.
    //
    // Testen åbner ingen editor og påstår derfor intet om adfærd. Den ADFÆRDSMÆSSIGE
    // halvdel (en rigtig åben draft, der ikke genopstår efter reload) ligger i
    // `react/useFieldEditor.openDraftNotPersisted.test.tsx`, hvor en editor faktisk kan åbnes.
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'), { now: 1 });
    const stored = readStoredInput();
    expect(stored).toEqual(store.getState().input);
    expect(Object.keys(stored!).sort()).toEqual(Object.keys(createEmptySettledInput()).sort());
  });

  it('en placeholder-promoveret række med fejlende felt overlever reload (punkt 11, §1.11/§5 kriterium 18)', () => {
    // Kæden i sin helhed: første fejlende settle i en endnu ikke oprettet række → atomisk rækkeoprettelse →
    // serialisering → `initializeInputRuntime`. Et snapshot i storen alene dækker ikke F5-benet gennem den
    // ægte envelope.
    const rowId = 'placeholder-raekke-1';
    dispatchInput(
      store,
      catalog,
      settleFieldInNewRow(rentekravRowsRef(), makeRow(rowId), belobField.bind(rowId), 'ikke-et-beløb'),
      {
        now: 1,
        // Promoveringen udgår fra CELLE-editoren, ikke fra en rækkehandling: origin er derfor en feltadresse
        // (§2.7), præcis som `useCellEditor`s settle-override leverer den.
        origin: {
          kind: 'field',
          field: belobField.bind(rowId).address,
          editorLocationId: 'standalone.rentekrav:cell:belob',
        },
      }
    );

    const persisted = store.getState().input;
    expect(rejectedAt(persisted, belobField.bind(rowId))?.raw).toBe('ikke-et-beløb');

    const fresh = __createSlimInputTestStore();
    const startup = initializeInputRuntime(fresh, catalog);

    expect(startup.notice).toBeNull();
    expect(fresh.getState().input).toEqual(persisted);

    // Rækken findes stadig EFTER reload, og dens første fejlende input er intakt.
    expect(fresh.getState().input.sections.renteberegning?.rentekravRows.map((row) => row.id))
      .toContain(rowId);
    expect(rejectedAt(fresh.getState().input, belobField.bind(rowId))?.raw).toBe('ikke-et-beløb');
    expect(captureStableInputEvaluation(fresh, catalog).reader
      .read(belobField.bind(rowId)).status).toBe('error');
  });

  it('hydrerer en session fra en tidligere persisted dataversion uden datatab', () => {
    const raw = JSON.stringify({
      ...JSON.parse(serializeCurrentEnvelope(createEmptySettledInput())),
      persistedDataVersion: '3.11',
    });
    sessionStorage.setItem(key, raw);

    const startup = initializeInputRuntime(store, catalog);

    expect(startup.notice).toBeNull();
    expect(store.getState().meta.inputWritesBlocked).toBeUndefined();
    expect(store.getState().input).toEqual(createEmptySettledInput());
    // Hydration skriver aldrig, heller ikke når den læser en tidligere version. Den rå kilde kan
    // derfor kun erstattes atomisk af brugerens næste afsluttede inputtransaktion.
    expect(sessionStorage.getItem(key)).toBe(raw);
  });

  it('bevarer en session med ukendt persisted dataversion og blokerer writes', () => {
    const raw = JSON.stringify({
      ...JSON.parse(serializeCurrentEnvelope(createEmptySettledInput())),
      persistedDataVersion: 'fremtidig-version',
    });
    sessionStorage.setItem(key, raw);

    const startup = initializeInputRuntime(store, catalog);

    expect(startup.notice?.type).toBe('error');
    expect(store.getState().meta.inputWritesBlocked).toBe(true);
    expect(sessionStorage.getItem(key)).toBe(raw);
  });
});

describe('EvaluationSourceToken-binding (§2.4)', () => {
  it('input-mutation gør tokenet stale; settingsbump gør det også stale', () => {
    const t0 = readSourceToken(store);
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'));
    const t1 = readSourceToken(store);
    expect(t1.inputRevision).not.toBe(t0.inputRevision);

    __bumpSlimInputSettingsRevisionForTest(store);
    const t2 = readSourceToken(store);
    expect(t2.settingsRevision).not.toBe(t1.settingsRevision);
    expect(t2.inputRevision).toBe(t1.inputRevision); // uændret input
  });

  it('captureStableInput binder input til den aktuelle revision', () => {
    dispatchInput(store, catalog, settleField(aargangField.bind(), '2020'));
    const snapshot = captureStableInput(store);
    expect(snapshot.token.inputRevision).toBe(store.getState().revision);
    expect(snapshot.input).toEqual(store.getState().input);
  });

  it('captureStableInputEvaluation skjuler en værdi bag en aktiv feltfejl', () => {
    dispatchInput(store, catalog, settleField(aargangField.bind(), 'abc'));
    const evaluation = captureStableInputEvaluation(store, catalog);
    expect(evaluation.reader.read(aargangField.bind()).status).toBe('error');
    expect(evaluation.reader.sourceToken.inputRevision).toBe(store.getState().revision);
  });
});
