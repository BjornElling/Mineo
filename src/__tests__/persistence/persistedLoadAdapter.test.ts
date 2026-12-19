import { PERSISTED_DATA_VERSION } from '../../config/persistenceVersion';
import {
  adaptPersistedFileDataForLoad,
  adaptPersistedSectionForLoad,
} from '../../persistence/persistedLoadAdapter';

describe('persistedLoadAdapter', () => {
  it.each([...new Set(['3.17', PERSISTED_DATA_VERSION])])('samler kun HK-sektorer i lønmodtagerfiltre uden advarsel (%s)', (version) => {
    const aarsloen = { overenskomstLoenmodtager: 'HK Kommunal', overenskomstId: 'hk-kl-administration-it' };
    expect(adaptPersistedSectionForLoad('aarsloen', aarsloen, version)).toEqual({
      value: { ...aarsloen, overenskomstLoenmodtager: 'HK' },
      preflightMissingFields: [],
    });

    const loen = (loenmodtager: string) => ({
      overenskomstFilter: { loenmodtager, arbejdsgiver: 'Dansk Industri' },
      overenskomstId: 'emballageoverenskomsten',
      beregnStoreBededagstillaeg: false,
    });
    const eo = {
      loenindkomstAnsaettelsesforhold: [loen('HK Privat'), loen('3F'), loen('HK Ukendt')],
      eoAngivetLoenLoenudvikling: loen('HK Privat'),
    };
    expect(adaptPersistedSectionForLoad('erstatningsopgoerelse', eo, version)).toEqual({
      value: {
        loenindkomstAnsaettelsesforhold: [loen('HK'), loen('3F'), loen('HK Ukendt')],
        eoAngivetLoenLoenudvikling: loen('HK'),
      },
      preflightMissingFields: [],
    });
  });

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'behandler versionsstrengen %s som ukendt frem for et arvet adaptertrin',
    (version) => {
      const source = { kravPaaTabtArbejdsfortjeneste: 'Nej' };
      const adapted = adaptPersistedSectionForLoad('erstatningsopgoerelse', source, version);

      expect(adapted).toEqual({ value: source, preflightMissingFields: [] });
      expect(source).toEqual({ kravPaaTabtArbejdsfortjeneste: 'Nej' });
    },
  );

  it('bruger samme godkendte tavse undtagelse før filoptælling og ved sektionsload', () => {
    const source = {
      stamdata: { journalnr: 'J-1' },
      erstatningsopgoerelse: {
        opsagtFraStilling: 'Ja',
        sfggSygeperioderFoer2015: [{ id: 'historisk' }],
        beholdtFelt: 'bevares',
      },
    };

    const fileData = adaptPersistedFileDataForLoad(source);
    const section = adaptPersistedSectionForLoad(
      'erstatningsopgoerelse',
      source.erstatningsopgoerelse,
      '3.12'
    );

    expect(fileData).toEqual({
      stamdata: { journalnr: 'J-1' },
      erstatningsopgoerelse: { beholdtFelt: 'bevares' },
    });
    expect(section.value).toEqual(fileData.erstatningsopgoerelse);
    expect(source.erstatningsopgoerelse).toHaveProperty('opsagtFraStilling', 'Ja');
  });

  it('lader fremmede felter urørte, så den almindelige preflight fortsat kan rapportere dem', () => {
    const adapted = adaptPersistedFileDataForLoad({
      fremmedSektion: { værdi: true },
      erstatningsopgoerelse: { ukendtFelt: 'skal rapporteres' },
    });

    expect(adapted).toEqual({
      fremmedSektion: { værdi: true },
      erstatningsopgoerelse: { ukendtFelt: 'skal rapporteres' },
    });
  });

  it('migrerer versionsløs fødselsdato og EET-årslønner mellem historiske sektioner', () => {
    const adapted = adaptPersistedFileDataForLoad({
      stamdata: { journalnr: 'J-1' },
      faellesPersondata: { skadelidteFodselsdato: '1990-01-01' },
      erhvervsevnetab: {
        aslAarsloen: { kind: 'number', value: 400000 },
        ealAarsloen: { kind: 'number', value: 450000 },
        beholdtFelt: true,
      },
    }, 'legacy-unversioned');

    expect(adapted).toEqual({
      stamdata: { journalnr: 'J-1', skadelidteFodselsdato: '1990-01-01' },
      faellesAarsloen: {
        aslAarsloen: { kind: 'number', value: 400000 },
        ealAarsloen: { kind: 'number', value: 450000 },
      },
      erhvervsevnetab: { beholdtFelt: true },
    });
  });

  it('lader tværgående destinationskonflikter stå til preflight', () => {
    const source = {
      stamdata: { skadelidteFodselsdato: '1980-01-01' },
      faellesPersondata: { skadelidteFodselsdato: '1990-01-01' },
      faellesAarsloen: { aslAarsloen: { kind: 'number', value: 300000 } },
      erhvervsevnetab: { aslAarsloen: { kind: 'number', value: 400000 } },
    };

    expect(adaptPersistedFileDataForLoad(source, 'legacy-unversioned')).toEqual(source);
  });
});
