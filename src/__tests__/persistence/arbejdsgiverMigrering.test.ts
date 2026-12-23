import { PERSISTED_DATA_VERSION, PERSISTED_DATA_VERSION_HISTORY } from '../../config/persistenceVersion';
import { createAarsloenInitialValues } from '../../domain/aarsloen/aarsloenInitialValues';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { omlaegAarsloenArbejdsgiver, omlaegArbejdsgiver } from '../../persistence/arbejdsgiverMigrering';
import { omlaegSag } from '../../persistence/eoOmlaegning';
import type { AarsloenValues, PersistedErstatningsopgoerelseValues } from '../../schemas/formSchemas';

type Ansaettelse = PersistedErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];
type AngivetLoen = PersistedErstatningsopgoerelseValues['eoAngivetLoenLoenudvikling'];

const VERSIONER_FOER_ARBEJDSGIVER = PERSISTED_DATA_VERSION_HISTORY.slice(0, PERSISTED_DATA_VERSION_HISTORY.indexOf('3.20'));

const LOENRAEKKER: Ansaettelse['indtaegtsoplysningerTableData'] = [{ id: 'r1', col0_maaned: '1', col1_maaned: '2024', col2: { kind: 'number', value: 30_000 } }];
const ANGIVET_LOEN = { maanedsloenenUdgoer: { kind: 'number', value: 30_000 } } as const;

const af = (id: string, patch: Partial<Ansaettelse>): Ansaettelse =>
  ({ ...createDefaultLoenindkomstAnsaettelsesforhold(), id, indtaegtsoplysningerTableData: LOENRAEKKER, ...patch });

const sag = (ansaettelser: Ansaettelse[], angivet: Partial<AngivetLoen> = {}): PersistedErstatningsopgoerelseValues => {
  const { loenindkomstAnsaettelsesforhold: _runtime, ...initial } = createErstatningsopgoerelseInitialValues();
  return {
    ...initial,
    ...ANGIVET_LOEN,
    loenindkomstAnsaettelsesforhold: ansaettelser,
    eoAngivetLoenLoenudvikling: { ...initial.eoAngivetLoenLoenudvikling, ...angivet },
  };
};

const omlaegEo = (sourceVersion: string, erstatningsopgoerelse: PersistedErstatningsopgoerelseValues) =>
  omlaegArbejdsgiver({ sourceVersion, erstatningsopgoerelse, stamdata: undefined }).erstatningsopgoerelse;

const aarsloen = (patch: Partial<AarsloenValues>): AarsloenValues => ({ ...createAarsloenInitialValues(), tableData: LOENRAEKKER, ...patch });

const ANSAETTELSER = [
  af('uden', { harOverenskomst: false }),
  // Valget er bevaret, men overenskomsten er slået fra og har derfor ikke afgjort noget.
  af('slaaet-fra', { harOverenskomst: false, overenskomstId: 'laerer-overenskomsten' }),
  af('uden-valg', { harOverenskomst: true }),
  af('ukendt', { harOverenskomst: true, overenskomstId: 'findes-ikke' }),
  af('offentlig', { harOverenskomst: true, overenskomstId: 'laerer-overenskomsten' }),
  af('privat', { harOverenskomst: true, overenskomstId: 'emballageoverenskomsten' }),
];

describe('omlægning af ældre sager til «Arbejdsgiver»', () => {
  it('gælder til og med 3.19', () => {
    expect(VERSIONER_FOER_ARBEJDSGIVER.at(-1)).toBe('3.19');
    expect(VERSIONER_FOER_ARBEJDSGIVER).not.toContain(PERSISTED_DATA_VERSION);
  });

  it.each([...VERSIONER_FOER_ARBEJDSGIVER])('gemmer «Privat», hvor ingen overenskomst på listen gjaldt, i version %s', (version) => {
    const { loenindkomstAnsaettelsesforhold, eoAngivetLoenLoenudvikling } = omlaegEo(version, sag(ANSAETTELSER));
    expect(loenindkomstAnsaettelsesforhold.map(({ id, arbejdsgiver }) => [id, arbejdsgiver])).toEqual([
      ['uden', 'Privat'],
      ['slaaet-fra', 'Privat'],
      ['uden-valg', 'Privat'],
      ['ukendt', 'Privat'],
      ['offentlig', undefined],
      ['privat', undefined],
    ]);
    expect(eoAngivetLoenLoenudvikling.arbejdsgiver).toBe('Privat');
    expect(omlaegAarsloenArbejdsgiver(aarsloen({}), version).arbejdsgiver).toBe('Privat');
  });

  it('lader «Arbejdsgiver» stå tom, hvor der ikke er indtastet løn', () => {
    const tom = { indtaegtsoplysningerTableData: [] };
    const eo = {
      ...sag([af('tom', tom), af('med-pension', { ...tom, pensionPct: 12 }), af('med-pension-i-tabel', { ...tom, loenindkomstSatsTableData: [{ id: 's', pensionPct: 12 }] })]),
      maanedsloenenUdgoer: undefined,
    };
    const omlagt = omlaegEo('3.18', eo);
    // Pensionen kan være brugt af sygeferiegodtgørelsen, også uden lønrækker.
    expect(omlagt.loenindkomstAnsaettelsesforhold.map(({ arbejdsgiver }) => arbejdsgiver)).toEqual([undefined, 'Privat', 'Privat']);
    expect(omlagt.eoAngivetLoenLoenudvikling.arbejdsgiver).toBeUndefined();
    expect(omlaegEo('3.18', { ...eo, dagsloenenUdgoer: { kind: 'number', value: 1_500 } }).eoAngivetLoenLoenudvikling.arbejdsgiver).toBe('Privat');
    expect(omlaegAarsloenArbejdsgiver(aarsloen({ tableData: [] }), '3.18').arbejdsgiver).toBeUndefined();
  });

  it.each([PERSISTED_DATA_VERSION, '9.99', '__proto__'])(
    'afgøres af versionen og ikke af værdierne: et ubesvaret felt i version %s bliver ved med at være ubesvaret',
    (version) => {
      // Nøjagtig samme sag som ovenfor; kun versionen er en anden.
      const eo = sag(ANSAETTELSER);
      expect(omlaegEo(version, eo)).toBe(eo);
      const indtastet = aarsloen({});
      expect(omlaegAarsloenArbejdsgiver(indtastet, version)).toBe(indtastet);
    },
  );

  it.each<[string, Partial<AngivetLoen>, 'Privat' | undefined]>([
    ['overenskomst på listen', { loenudviklingBeregningsgrundlag: 'Overenskomst', overenskomstId: 'kl-overenskomst' }, undefined],
    ['overenskomst, der ikke er valgt', { loenudviklingBeregningsgrundlag: 'Overenskomst' }, 'Privat'],
    ['et bevaret valg under et andet grundlag', { loenudviklingBeregningsgrundlag: 'Statistik', overenskomstId: 'kl-overenskomst' }, 'Privat'],
  ])('følger overenskomsten for angivet løn: %s', (_navn, angivet, forventet) => {
    expect(omlaegEo('3.18', sag([], angivet)).eoAngivetLoenLoenudvikling.arbejdsgiver).toBe(forventet);
  });

  it.each<[string, Partial<AarsloenValues>, 'Privat' | undefined]>([
    ['overenskomst på listen', { tillaegAngivesSom: 'overenskomst', overenskomstId: 'hk-kl-administration-it' }, undefined],
    ['et bevaret valg under procent', { tillaegAngivesSom: 'procent', overenskomstId: 'hk-kl-administration-it' }, 'Privat'],
    ['et ukendt valg', { tillaegAngivesSom: 'overenskomst', overenskomstId: 'findes-ikke' }, 'Privat'],
  ])('følger overenskomsten for Årsløn: %s', (_navn, patch, forventet) => {
    expect(omlaegAarsloenArbejdsgiver(aarsloen(patch), '3.18').arbejdsgiver).toBe(forventet);
  });

  it('ændrer hverken satser, beløb eller andre felter', () => {
    const eo = sag(
      [af('a', { harOverenskomst: false, feriePct: 1.95, fritvalgPct: 0.64, pensionPct: 17.45, retTilSjetteFerieuge: 'Ja' })],
      { feriePct: 12.5 },
    );
    const [ansaettelse] = eo.loenindkomstAnsaettelsesforhold;
    expect(omlaegEo('3.18', eo)).toEqual({
      ...eo,
      loenindkomstAnsaettelsesforhold: [{ ...ansaettelse, arbejdsgiver: 'Privat' }],
      eoAngivetLoenLoenudvikling: { ...eo.eoAngivetLoenLoenudvikling, arbejdsgiver: 'Privat' },
    });
    const indtastet = aarsloen({ tillaegAngivesSom: 'procent', feriePct: 12.5, pensionPct: 5 });
    expect(omlaegAarsloenArbejdsgiver(indtastet, '3.18')).toEqual({ ...indtastet, arbejdsgiver: 'Privat' });
  });
});

describe('den samlede omlægning af en sag', () => {
  it('omlægger begge sektioner og opretter ingen, kilden ikke har', () => {
    const omlagt = omlaegSag({
      sourceVersion: '3.18',
      erstatningsopgoerelse: sag([af('a', { harOverenskomst: false })]),
      aarsloen: aarsloen({}),
    });
    expect(omlagt.erstatningsopgoerelse?.loenindkomstAnsaettelsesforhold[0]?.arbejdsgiver).toBe('Privat');
    expect(omlagt.aarsloen?.arbejdsgiver).toBe('Privat');
    expect(omlaegSag({ sourceVersion: '3.18' })).toEqual({ erstatningsopgoerelse: undefined, aarsloen: undefined, rejectedInputs: undefined });
  });
});
