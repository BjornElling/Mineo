import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  beregningsdataCatalog,
  beregningsdataSourceFilesById,
} from '../../data/catalog/beregningsdataCatalog';
import { defineCalculationData, defineCalculationDataCatalog } from '../../data/catalog/calculationDataCatalog';
import { kapitaliseringsTabelDataById } from '../../data/kapitalisering/kapitaliseringsTabeller';
import { overenskomstBeregningsdata } from '../../data/overenskomstRates';

const fingerprint = (value: unknown): string =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

describe('calculationDataCatalog', () => {
  it('klassificerer hver autoritativ beregningsdatakilde præcis én gang', () => {
    const dataRoot = path.resolve(__dirname, '../../data');
    const infrastructureFiles = new Set([
      'catalog/beregningsdataCatalog.ts',
      'catalog/calculationDataCatalog.ts',
      // Typer, opslag og validering for de offentlige lønregler.
      'offentligeLoenregler.ts',
      'offentligLoenLookup.ts',
      'offentligLoenTypes.ts',
      'rateSeriesIntegrity.ts',
      'retsinfoLinks.ts',
      // Fælles forklaringstekst til UI og dokumenter, ingen beregningssatser.
      'statistikNotes.ts',
      'ydelsestyper.ts',
    ]);
    const listTsFiles = (directory: string): string[] => fs.readdirSync(directory, { withFileTypes: true })
      .flatMap((entry) => {
        const absolute = path.join(directory, entry.name);
        return entry.isDirectory() ? listTsFiles(absolute) : [absolute];
      })
      .filter((file) => file.endsWith('.ts'));
    const actualSources = listTsFiles(dataRoot)
      .map((file) => path.relative(dataRoot, file).replaceAll('\\', '/'))
      .filter((file) => !infrastructureFiles.has(file))
      // De enkelte kapitaliseringstabeller ejes samlet af indexet; 1:1-filværnet ligger
      // i kapitaliseringsbekendtgørelser.test.ts og fanger nye/udeladte tabelfiler.
      .filter((file) => !/^kapitalisering\/kapitaliseringsTabeller\/(?!index\.ts$).+\.ts$/.test(file))
      .sort();
    const registeredSources = Object.values(beregningsdataSourceFilesById).flat().sort();

    expect(new Set(registeredSources).size).toBe(registeredSources.length);
    expect(actualSources).toEqual(registeredSources);
    expect(Object.keys(beregningsdataSourceFilesById).sort())
      .toEqual(beregningsdataCatalog.map(({ id }) => id).sort());
  });

  it('fail-closer ved ugyldige metadata og duplikerede id\'er', () => {
    expect(() => defineCalculationData({
      id: '',
      provenance: { sources: ['Kilde'], maintenance: { method: 'manually_transcribed' } },
      coverage: { kind: 'year', from: 2025, through: 2024 },
      payload: [],
      validate: () => undefined,
    })).toThrow('id må ikke være tomt');

    const entry = defineCalculationData({
      id: 'test',
      provenance: { sources: ['Kilde'], maintenance: { method: 'manually_transcribed' } },
      coverage: { kind: 'year', from: 2024, through: 2025 },
      payload: [1],
      validate: () => undefined,
    });
    expect(() => defineCalculationDataCatalog([entry, entry])).toThrow('duplikeret id "test"');
  });

  it('bevarer alle autoritative payloads med konkrete golden-fingerprints', () => {
    beregningsdataCatalog.forEach((entry) => entry.assertIntegrity());
    const fingerprints = Object.fromEntries(
      beregningsdataCatalog.map((entry) => [entry.id, fingerprint(entry.payload)])
    );

    expect(fingerprints).toEqual({
      folkepensionsalder: '455f0c29b4338e14b6223781de8273e95857a76602fa000a8eeb08a45087db5b',
      'forhoejet-pensionsalder-events': 'fbe93439bc6e0fb02378d11e8648712e81dc41d03eaabf35aa1bbb64a86f8e9e',
      // Payload'et er Store Bededag alene: særligt ferietillæg må ikke indregnes nogen steder
      // (`indskudte-loentillaeg-contract.md` §6).
      'indskudte-loentillaeg': 'b253ea22c6f700fd78f0ac1f58fb931f5ec009bcbcf47bb049ca08505fb06acf',
      // Ældste skadesinterval begynder 2004-01-01 (lov om arbejdsskadesikring), og BEK 229/2014 har sin egen
      // post fra 2014-03-15.
      kapitaliseringsbekendtgoerelser: '7d6e6db38e7afa49950fe02914e7157c73e77c83427905e3afe52498483b758e',
      // Alle tabelfiler er genereret ensartet fra kilde-PDF'erne, med eksplicitte forsørgertabsvalg og
      // fuldstændige EET-årgange; tabeller for skader før 2004 står blandt de begrundede udeladelser.
      // Kildens slåfejl 2,061 i 1068/2003 tabel D, alder 50, 3 år, er rettet til 2,601 (bevidst valg).
      kapitaliseringstabeller: '4a1ee0dfaca5bccaef5c61fb7b3a79e68a064131b0318d6da68eb5f7f7e1b2c7',
      'kl-loenaftaler': 'c75de1dc16462569b7fcfe4bab5860b4c978d50d0fdb68fe4d4580c66cda9780',
      'krl-satstabeller': '080e201d0300a4354e50ad939a698412cdc4d7af1764192cd79b19c0403e53d6',
      'lovbestemte-satser': '35c6e46e47d972620826e525e87b1e5549b40d01e2473e98764d0db8ca223b37',
      'offentlig-loen-kl': 'eefc41377cd9106a097d1e76178a34583ea355cd854df4199c345db68bf5d64b',
      'offentlig-loen-rltn': 'e2974f3cf18a769be9525d095c8fee668dfdd681102c108c988aa9cef800aa84',
      'offentlige-loenregler': 'b913b4cbbe149ea2cbcb0df76bba1876aad1027efef175bd36cdb74aead9dc75',
      // Faglærte-overenskomstens fritvalg er 0, ikke null. Emballageoverenskomsten (fra 01-03-2017) er med.
      // HK/KL administration og IT (offentlig, samlet pension fra 01-01-2005, fritvalg fra 01-04-2027) er med.
      // Hver private overenskomst angiver, om 6. ferieuge er indeholdt i dens satser (`sjetteFerieuge`).
      overenskomster: '91f880b2c7fdd38a476d2e50d912f848c4a75672721ef2783c7b6e5dbf1a3749',
      procesrenter: 'cc7eab66d41839b6996a2cca1eb7866434ad1ca07f3b4e102c71f3c687602150',
      'statistiske-loenindeks': 'df2ee1847d5944a7b601e4ad702f0d108adbf4a355cf9cd424666fe2931fd4af',
      sygedagpenge: '451da9513aa79a496d801bf369480e5dd3efc316129ab75db401c87faa34e2f3',
    });
  });

  it('katalogiserer både private og offentlige overenskomstdata i samme payload', () => {
    const entry = beregningsdataCatalog.find(({ id }) => id === 'overenskomster');

    expect(entry?.payload).toBe(overenskomstBeregningsdata);
    expect(overenskomstBeregningsdata.privateOverenskomster.length).toBeGreaterThan(0);
    expect(overenskomstBeregningsdata.offentligeOverenskomster.length).toBeGreaterThan(0);
    expect(overenskomstBeregningsdata.offentligeOverenskomstSatser.length).toBeGreaterThan(0);
  });

  it('bevarer kapitaliseringsfaktorer og tabelvalg identisk med payloaden før katalogiseringen', () => {
    const legacyShape = Object.fromEntries(
      // Nye vejledninger ændrer ikke dette historiske facit fra før katalogiseringen.
      Object.entries(kapitaliseringsTabelDataById).filter(([id]) => id !== '10253/2026').map(([id, entry]) => [id, {
        kapitaliseringsId: entry.kapitaliseringsId,
        kapitaliseringsType: entry.kapitaliseringsType,
        erhvervsevnetabTabelvalg: entry.erhvervsevnetabTabelvalg,
        erhvervsevnetabTabeller: entry.erhvervsevnetabTabeller,
        erhvervsevnetabKoensopdelteTabeller: entry.erhvervsevnetabKoensopdelteTabeller,
        forsoergertabTabelvalg: entry.forsoergertabTabelvalg,
        forsoergertabTabeller: entry.forsoergertabTabeller,
        forsoergertabTabellerMaend: entry.forsoergertabTabellerMaend,
        forsoergertabTabellerKvinder: entry.forsoergertabTabellerKvinder,
        saerfaktorUnderToAarTilFpPerSkadesinterval: entry.saerfaktorUnderToAarTilFpPerSkadesinterval,
      }])
    );

    // Se `kapitaliseringstabeller` i testen ovenfor.
    expect(fingerprint(legacyShape)).toBe('25574cb75794819c3511ddb6a9241eb5c82b313cceb893a23abe1fdf8b62f8df');
  });
});
