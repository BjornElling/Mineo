import { PERSISTED_DATA_VERSION } from '../../config/persistenceVersion';
import {
  createPersistedSectionLoadAdapter,
  adaptPersistedSectionForLoad,
  type MissingPersistedFieldPolicy,
  type PersistedLoadAdapterRegistry,
} from '../../persistence/persistedLoadAdapter';
import { parseInboundPersistedSection } from '../../utils/inboundPersistedSection';
import type {
  EOAngivetLoenLoenudvikling,
  LoenindkomstAnsaettelsesforhold,
} from '../../schemas/formSchemas';

type HistoricalHolidayPay = 'Almindelig løn' | 'SH-udbetaling' | 'Ingen';

// Felter, som de historiske filer i fixturerne ikke bar: Store Bededag-valget (3.14) og forhøjet grundløns enhed (3.15).
type HistoricalEmploymentFixture = Omit<
  LoenindkomstAnsaettelsesforhold,
  'beregnStoreBededagstillaeg' | 'offentligLoenEkstraGrundloenAngivesPer'
>;

const historicalEmployment = (
  loenPaaHelligdage: HistoricalHolidayPay
): HistoricalEmploymentFixture => ({
  id: 'af-historisk',
  navnPaaArbejdssted: 'Historisk arbejdssted',
  harOverenskomst: true,
  overenskomstId: 'bygge-anlaeg',
  ansatPaaSkadestidspunktet: true,
  ansaettelsesforholdOphoert: false,
  sidsteArbejdsdag: undefined,
  fritvalgPct: 4,
  shSoPct: 2,
  pensionPct: 7.5,
  tillaegAngivesSom: 'procent',
  loenperiode: 'maaned',
  indtaegtsoplysningerTableData: [],
  loenindkomstSatsTableData: [],
  fuldLoenUnderFerie: 'Ja',
  harAnciennitetstillaegEfterSkadedatoen: false,
  anciennitetstillaegDato: undefined,
  anciennitetstillaegSatsAngivesPer: 'Måned',
  anciennitetstillaegSats: undefined,
  feriePct: 12.5,
  loenPaaHelligdage,
  saerligFraDatoRegulering: undefined,
  loenudviklingBeregningsgrundlag: 'Overenskomst',
  loenudviklingStatistikModel: undefined,
  loenudviklingKRLSatstabel: undefined,
  loenudviklingManuelNavn: undefined,
  loenudviklingManuelTableData: [],
  loenudviklingManuelProcentsatsTableData: [],
  offentligLoenType: 'Månedsløn',
  offentligLoenTrin: undefined,
  offentligLoenGruppe: undefined,
  offentligLoenEkstraGrundloen: undefined,
  overenskomstFilter: { loenmodtager: undefined, arbejdsgiver: undefined },
});

type HistoricalAngivetLoenFixture = Partial<Omit<
  EOAngivetLoenLoenudvikling,
  'loenPaaHelligdage' | 'beregnStoreBededagstillaeg'
>>;

const historicalAngivetLoenWithoutHoliday: HistoricalAngivetLoenFixture = {
  overenskomstId: 'bygge-anlaeg',
  harAnciennitetstillaegEfterSkadedatoen: false,
  anciennitetstillaegSatsAngivesPer: 'Måned',
  feriePct: 12.5,
  loenudviklingBeregningsgrundlag: 'Overenskomst',
  loenudviklingManuelTableData: [],
  loenudviklingManuelProcentsatsTableData: [],
  overenskomstFilter: { loenmodtager: undefined, arbejdsgiver: undefined },
};

describe('adaptPersistedSectionForLoad', () => {
  it('normaliserer null -> undefined dybt før migrator-trinnet (schema-evolution §3.1a)', () => {
    const input = {
      a: null,
      b: { c: null, d: 1 },
      e: [null, { f: null }],
    };

    const { value } = adaptPersistedSectionForLoad('stamdata', input, PERSISTED_DATA_VERSION);

    // Kontrakt-rækkefølge: nullToUndefinedDeep (trin 1) skal være anvendt på input,
    // så en fremtidig sektion-migrator (trin 2) altid ser undefined frem for null.
    expect(value).toEqual({
      a: undefined,
      b: { c: undefined, d: 1 },
      e: [undefined, { f: undefined }],
    });
  });

  it('bevarer ikke-null-værdier uændret', () => {
    const input = { aargang: 2025, navn: 'Test', flag: false, tom: '' };
    const { value } = adaptPersistedSectionForLoad('satser', input, PERSISTED_DATA_VERSION);
    expect(value).toEqual(input);
  });

  it('kører den eksakte sektionsmigration fra kildeversion til current-version', () => {
    const registry = {
      stamdata: {
        '1.0': {
          toVersion: PERSISTED_DATA_VERSION,
          adapt: (value: unknown) => ({ value: { previous: value, current: true } }),
        },
      },
    } satisfies PersistedLoadAdapterRegistry;

    const adapt = createPersistedSectionLoadAdapter({ transitions: registry, missingFieldPolicies: [] });
    const result = adapt('stamdata', { journalnr: 'J-1', tidligere: null }, '1.0');

    expect(result.value).toEqual({
      previous: { journalnr: 'J-1', tidligere: undefined },
      current: true,
    });
  });

  it('bevarer historiske EO-felter og ignorerer gamle udviklingsfelter', () => {
    const legacySection = {
      beregnesSvieSmerteGodtgoerelse: 'Nej',
      beregnesTabtArbejdsfortjeneste: 'Nej',
      allowReguleringMedOverenskomstDerIkkeDaekkerHelePerioden: true,
      allowReguleringMedUdloebMedMaaneder: 9,
      opsagtFraStilling: 'Ja',
      sfggSygeperioderFoer2015: [{ id: 'sfg-1', fra: '2014-01-01', til: '2014-01-15' }],
      periodeTilBeregningFra: '2024-01-01',
      periodeTilBeregningTil: '2024-12-31',
      midlertidigtEetAfgorelse: 'Ja',
      endeligtEetAfgorelse: 'Nej',
      midlertidigtEetAfgoerelseGrupper: [{ afgoerelsesdato: '2024-01-01', rowIds: ['taf-1'] }],
      sfggAnsaettelsesforhold: [{
        ansaettelsesforholdId: 'af-1',
        beregnesUdFra: 'Ferieloven',
        referenceperiodeFra: '2023-01-01',
        referenceperiodeTil: '2023-12-31',
        referenceperiodeFravaersdageUdenLoen: 2,
        manuelDagssats: 100,
        manuelBeloebIHenholdTil: 'Aftale',
        manuelFoerstEfterSygeloen: 'Ja',
        satsvalg: 'Faglaert-Koebenhavn',
        alleredeBetaltBeloeb: 50,
      }],
    };

    const { value } = adaptPersistedSectionForLoad('erstatningsopgoerelse', legacySection, '1.0.4');
    expect(value).toEqual({
      kravPaaSvieSmerteGodtgoerelse: 'Nej',
      kravPaaTabtArbejdsfortjeneste: 'Nej',
      tafBeregningsperiodeFra: '2024-01-01',
      tafBeregningsperiodeTil: '2024-12-31',
      midlertidigtEETAfgorelse: 'Ja',
      endeligtEETAfgorelse: 'Nej',
      midlertidigtEETAfgoerelseGrupper: [{ afgoerelsesdato: '2024-01-01', rowIds: ['taf-1'] }],
      sfggAnsaettelsesforhold: [{
        ansaettelsesforholdId: 'af-1',
        sfggBeregningskilde: 'Ferieloven',
        sfggReferenceperiodeFra: '2023-01-01',
        sfggReferenceperiodeTil: '2023-12-31',
        sfggReferenceperiodeFravaersdageUdenLoen: 2,
        sfggManuelDagssats: 100,
        sfggManuelBeloebIHenholdTil: 'Aftale',
        sfggManuelFoerstEfterSygeloen: 'Ja',
        sfggSatsvalg: 'Faglaert-Koebenhavn',
        sfggAlleredeBetaltBeloeb: 50,
      }],
    });
  });

  it('lader en konflikt mellem gammelt og nyt feltnavn gå til preflight i stedet for at vælge tavst', () => {
    const { value } = adaptPersistedSectionForLoad('erstatningsopgoerelse', {
      beregnesSvieSmerteGodtgoerelse: 'Nej',
      kravPaaSvieSmerteGodtgoerelse: 'Ja',
    }, '1.0.4');

    expect(value).toEqual({
      beregnesSvieSmerteGodtgoerelse: 'Nej',
      kravPaaSvieSmerteGodtgoerelse: 'Ja',
    });
  });

  // Den LEVENDE registrerede migration – ikke en fixture-registry. Slås entryen fra, bliver slottet i
  // stedet et strippet ukendt felt, og preflight ville rapportere en genudledt sats som tabt indtastning.
  describe('et afledt Store Bededag-slot i en ældre .eo tælles ikke som tabt indtastning', () => {
    const employment = (extra: Record<string, unknown> = {}) => ({
      id: 'af-1', pensionPct: 7.5, storeBededagPct: 0.45, ...extra,
    });

    it('fjerner slottet for hver kildeversion, der bar det', () => {
      for (const sourceVersion of ['legacy-unversioned', '3.0', '3.5', '3.10']) {
        const { value } = adaptPersistedSectionForLoad(
          'erstatningsopgoerelse',
          { loenindkomstAnsaettelsesforhold: [employment()] },
          sourceVersion
        );
        const rows = (value as { loenindkomstAnsaettelsesforhold: Record<string, unknown>[] })
          .loenindkomstAnsaettelsesforhold;
        expect(Object.hasOwn(rows[0] ?? {}, 'storeBededagPct'), sourceVersion).toBe(false);
        // Brugerens egne satser må ikke røres af migrationen.
        expect(rows[0]?.pensionPct, sourceVersion).toBe(7.5);
      }
    });

    it('fjerner slottet og bevarer den tidligere automatiske beslutning – også ved flere ansættelsesforhold', () => {
      const { value } = adaptPersistedSectionForLoad(
        'erstatningsopgoerelse',
        {
          vedroererPeriodeFra: '2024-01-01',
          loenindkomstAnsaettelsesforhold: [employment(), employment({ id: 'af-2', pensionPct: 3 })],
        },
        '3.10'
      );

      // Kildeversion 3.10 ligger også før kronetillæggenes enheder (3.15); se den særskilte describe nedenfor.
      expect(value).toEqual({
        vedroererPeriodeFra: '2024-01-01',
        loenindkomstAnsaettelsesforhold: [
          { id: 'af-1', pensionPct: 7.5, beregnStoreBededagstillaeg: false, offentligLoenEkstraGrundloenAngivesPer: 'Måned' },
          { id: 'af-2', pensionPct: 3, beregnStoreBededagstillaeg: false, offentligLoenEkstraGrundloenAngivesPer: 'Måned' },
        ],
      });
    });

    it('sætter den manglende toggle til true ved historisk almindelig løn på helligdage', () => {
      const { value } = adaptPersistedSectionForLoad(
        'erstatningsopgoerelse',
        { loenindkomstAnsaettelsesforhold: [employment({ loenPaaHelligdage: 'Almindelig løn' })] },
        '3.13'
      );
      const rows = (value as { loenindkomstAnsaettelsesforhold: Record<string, unknown>[] })
        .loenindkomstAnsaettelsesforhold;
      expect(rows[0]?.beregnStoreBededagstillaeg).toBe(true);
    });

    it('migrerer også Angivet månedsløn/dagsløn og bevarer en allerede gemt toggle', () => {
      const { value } = adaptPersistedSectionForLoad(
        'erstatningsopgoerelse',
        {
          eoAngivetLoenLoenudvikling: { loenPaaHelligdage: 'Almindelig løn' },
          loenindkomstAnsaettelsesforhold: [employment({
            loenPaaHelligdage: 'Almindelig løn',
            beregnStoreBededagstillaeg: false,
          })],
        },
        '3.13'
      );
      const migrated = value as {
        eoAngivetLoenLoenudvikling: Record<string, unknown>;
        loenindkomstAnsaettelsesforhold: Record<string, unknown>[];
      };

      expect(migrated.eoAngivetLoenLoenudvikling.beregnStoreBededagstillaeg).toBe(true);
      expect(migrated.loenindkomstAnsaettelsesforhold[0]?.beregnStoreBededagstillaeg).toBe(false);
    });

    it('er identity for en ukendt kildeversion (schema-evolution §3.1a: intet versions-gæt)', () => {
      const section = { loenindkomstAnsaettelsesforhold: [employment()] };
      const { value } = adaptPersistedSectionForLoad('erstatningsopgoerelse', section, '2.9');
      const rows = (value as { loenindkomstAnsaettelsesforhold: Record<string, unknown>[] })
        .loenindkomstAnsaettelsesforhold;
      // Slottet står stadig – det fjernes senere af strip-trinnet, som rapporterer det.
      expect(Object.hasOwn(rows[0] ?? {}, 'storeBededagPct')).toBe(true);
    });

    it('tåler en sektion, hvor collectionen mangler eller har et forkert element', () => {
      expect(adaptPersistedSectionForLoad('erstatningsopgoerelse', {}, '3.10').value).toEqual({});
      const { value } = adaptPersistedSectionForLoad(
        'erstatningsopgoerelse',
        { loenindkomstAnsaettelsesforhold: ['ikke-et-objekt'] },
        '3.10'
      );
      expect(value).toEqual({ loenindkomstAnsaettelsesforhold: ['ikke-et-objekt'] });
    });
  });

  describe('det eksplicitte Store Bededag-valg i realistiske historiske lønfelter', () => {
    const missingToggleCases = [
      { loenPaaHelligdage: 'Almindelig løn', expectedToggle: true },
      { loenPaaHelligdage: 'SH-udbetaling', expectedToggle: false },
      { loenPaaHelligdage: 'Ingen', expectedToggle: false },
    ] as const;

    it.each(missingToggleCases)('migrerer manglende toggle for $loenPaaHelligdage', ({ loenPaaHelligdage, expectedToggle }) => {
      const source = historicalEmployment(loenPaaHelligdage);
      expect(Object.hasOwn(source, 'beregnStoreBededagstillaeg')).toBe(false);

      const { value } = adaptPersistedSectionForLoad(
        'erstatningsopgoerelse',
        { loenindkomstAnsaettelsesforhold: [source] },
        '3.13'
      );
      const row = (value as { loenindkomstAnsaettelsesforhold: Record<string, unknown>[] })
        .loenindkomstAnsaettelsesforhold[0];

      expect(row).toEqual(expect.objectContaining({
        id: 'af-historisk',
        navnPaaArbejdssted: 'Historisk arbejdssted',
        loenPaaHelligdage,
        pensionPct: 7.5,
        beregnStoreBededagstillaeg: expectedToggle,
      }));
      expect(row).not.toHaveProperty('storeBededagPct');
    });

    const existingToggleCases = [
      { loenPaaHelligdage: 'Almindelig løn', beregnStoreBededagstillaeg: false },
      { loenPaaHelligdage: 'Almindelig løn', beregnStoreBededagstillaeg: true },
      { loenPaaHelligdage: 'SH-udbetaling', beregnStoreBededagstillaeg: false },
      { loenPaaHelligdage: 'SH-udbetaling', beregnStoreBededagstillaeg: true },
      { loenPaaHelligdage: 'Ingen', beregnStoreBededagstillaeg: false },
      { loenPaaHelligdage: 'Ingen', beregnStoreBededagstillaeg: true },
    ] as const;

    it.each(existingToggleCases)('bevarer eksisterende toggle ved $loenPaaHelligdage', ({ loenPaaHelligdage, beregnStoreBededagstillaeg }) => {
      const source = {
        ...historicalEmployment(loenPaaHelligdage),
        beregnStoreBededagstillaeg,
      };
      const { value } = adaptPersistedSectionForLoad(
        'erstatningsopgoerelse',
        { loenindkomstAnsaettelsesforhold: [source] },
        '3.13'
      );
      const row = (value as { loenindkomstAnsaettelsesforhold: Record<string, unknown>[] })
        .loenindkomstAnsaettelsesforhold[0];

      expect(row).toEqual(expect.objectContaining({
        loenPaaHelligdage,
        beregnStoreBededagstillaeg,
      }));
      expect(row).not.toHaveProperty('storeBededagPct');
    });

    it('migrerer ældre angivet løn uden loenPaaHelligdage med passivt togglevalg', () => {
      expect(Object.hasOwn(historicalAngivetLoenWithoutHoliday, 'loenPaaHelligdage')).toBe(false);
      expect(Object.hasOwn(historicalAngivetLoenWithoutHoliday, 'beregnStoreBededagstillaeg')).toBe(false);

      const { value } = adaptPersistedSectionForLoad(
        'erstatningsopgoerelse',
        { eoAngivetLoenLoenudvikling: historicalAngivetLoenWithoutHoliday },
        '3.13'
      );
      const migrated = value as {
        eoAngivetLoenLoenudvikling: Record<string, unknown>;
      };

      expect(migrated.eoAngivetLoenLoenudvikling).toEqual(expect.objectContaining({
        feriePct: 12.5,
        beregnStoreBededagstillaeg: false,
      }));
      expect(migrated.eoAngivetLoenLoenudvikling).not.toHaveProperty('loenPaaHelligdage');
    });
  });

  // Filer fra før 3.15 bærer ingen enhed for kronetillæggene; migreringen udleder den, så et tillæg aldrig
  // regnes i en anden enhed, end det var angivet i.
  describe('kronetillæggenes enheder i filer fra før 3.15', () => {
    type MigratedEo = {
      eoAngivetLoenLoenudvikling: Record<string, unknown>;
      loenindkomstAnsaettelsesforhold: Record<string, unknown>[];
    };
    const migrate = (section: unknown, sourceVersion: string): MigratedEo =>
      adaptPersistedSectionForLoad('erstatningsopgoerelse', section, sourceVersion).value as MigratedEo;

    it.each([
      ['Månedsløn', 'Måned'],
      ['Timeløn', 'Time'],
      [undefined, 'Måned'],
    ] as const)('forhøjet grundløn ved «Ansættelse» = %s får enheden %s – på kortet og ved angivet løn', (offentligLoenType, enhed) => {
      const employment = { ...historicalEmployment('Ingen'), offentligLoenType, offentligLoenEkstraGrundloen: { kind: 'number', value: 1000 } };
      expect(Object.hasOwn(employment, 'offentligLoenEkstraGrundloenAngivesPer')).toBe(false);

      const migrated = migrate({
        loenindkomstAnsaettelsesforhold: [employment],
        eoAngivetLoenLoenudvikling: { ...historicalAngivetLoenWithoutHoliday, offentligLoenType },
      }, '3.14');

      expect(migrated.loenindkomstAnsaettelsesforhold[0]).toEqual(expect.objectContaining({
        offentligLoenEkstraGrundloen: { kind: 'number', value: 1000 },
        offentligLoenEkstraGrundloenAngivesPer: enhed,
      }));
      expect(migrated.eoAngivetLoenLoenudvikling.offentligLoenEkstraGrundloenAngivesPer).toBe(enhed);
    });

    it('rører aldrig en allerede gemt enhed for forhøjet grundløn', () => {
      const migrated = migrate({
        loenindkomstAnsaettelsesforhold: [{ ...historicalEmployment('Ingen'), offentligLoenType: 'Timeløn', offentligLoenEkstraGrundloenAngivesPer: 'Måned' }],
      }, '3.14');
      expect(migrated.loenindkomstAnsaettelsesforhold[0]?.offentligLoenEkstraGrundloenAngivesPer).toBe('Måned');
    });

    // Den gemte 'Måned' var en meningsløs schema-default, der aldrig blev vist eller læst: beregningen tvang
    // Time ved angivet dagsløn. Uden overskrivningen ville tillægget blive ganget med 160,33.
    it.each([
      ['Angivet dagsløn', 'Måned', 'Time'],
      ['Angivet dagsløn', 'Time', 'Time'],
      ['Angivet månedsløn', 'Time', 'Måned'],
      ['Angivet månedsløn', 'Måned', 'Måned'],
    ] as const)('%s: gemt anciennitetsenhed %s indlæses som den tvungne %s', (beregnesUdFra, gemt, forventet) => {
      for (const sourceVersion of ['legacy-unversioned', '1.0.4', '3.0', '3.13', '3.14']) {
        const migrated = migrate({
          beregnesUdFra,
          eoAngivetLoenLoenudvikling: { ...historicalAngivetLoenWithoutHoliday, anciennitetstillaegSatsAngivesPer: gemt },
        }, sourceVersion);
        expect(migrated.eoAngivetLoenLoenudvikling.anciennitetstillaegSatsAngivesPer, sourceVersion).toBe(forventet);
      }
    });

    it('sætter den tvungne anciennitetsenhed, også når en ældre fil helt mangler feltet', () => {
      const { anciennitetstillaegSatsAngivesPer: _udeladt, ...udenEnhed } = historicalAngivetLoenWithoutHoliday;
      const migrated = migrate({ beregnesUdFra: 'Angivet dagsløn', eoAngivetLoenLoenudvikling: udenEnhed }, '3.14');
      expect(migrated.eoAngivetLoenLoenudvikling.anciennitetstillaegSatsAngivesPer).toBe('Time');
    });

    it('lader angivet løns anciennitetsenhed stå ved «Beregningsperiode» og ved manglende beregningsmåde', () => {
      for (const section of [
        { beregnesUdFra: 'Beregningsperiode', eoAngivetLoenLoenudvikling: { anciennitetstillaegSatsAngivesPer: 'Time' } },
        { eoAngivetLoenLoenudvikling: { anciennitetstillaegSatsAngivesPer: 'Time' } },
      ]) {
        expect(migrate(section, '3.14').eoAngivetLoenLoenudvikling.anciennitetstillaegSatsAngivesPer).toBe('Time');
      }
    });

    it('migrerer aldrig ansættelseskortets anciennitetsenhed – den var synlig og valgt af brugeren', () => {
      const migrated = migrate({
        beregnesUdFra: 'Angivet dagsløn',
        loenindkomstAnsaettelsesforhold: [{ ...historicalEmployment('Ingen'), anciennitetstillaegSatsAngivesPer: 'Måned' }],
      }, '3.14');
      expect(migrated.loenindkomstAnsaettelsesforhold[0]?.anciennitetstillaegSatsAngivesPer).toBe('Måned');
    });

    it('rører ikke en 3.15-fil: begge enheder er brugerens valg', () => {
      const section = {
        beregnesUdFra: 'Angivet dagsløn',
        loenindkomstAnsaettelsesforhold: [{
          ...historicalEmployment('Ingen'),
          beregnStoreBededagstillaeg: false,
          offentligLoenType: 'Timeløn',
          offentligLoenEkstraGrundloenAngivesPer: 'Måned',
        }],
        eoAngivetLoenLoenudvikling: {
          ...historicalAngivetLoenWithoutHoliday,
          beregnStoreBededagstillaeg: false,
          offentligLoenType: 'Timeløn',
          anciennitetstillaegSatsAngivesPer: 'Måned',
          offentligLoenEkstraGrundloenAngivesPer: 'Måned',
        },
      };
      expect(migrate(section, '3.15')).toEqual(section);
    });

    // Et gennemløb af hele load-kæden (migrering → strip → schema) viser, at en ældre dagslønssag med
    // anciennitetstillæg indlæses med samme enhed, som beregningen brugte før – dvs. uændret resultat.
    it('en ældre angivet-dagsløn-sag med anciennitet indlæses med uændret enhed og uden tab', () => {
      const inbound = parseInboundPersistedSection('erstatningsopgoerelse', {
        beregnesUdFra: 'Angivet dagsløn',
        loenindkomstAnsaettelsesforhold: [],
        eoAngivetLoenLoenudvikling: {
          ...historicalAngivetLoenWithoutHoliday,
          harAnciennitetstillaegEfterSkadedatoen: true,
          anciennitetstillaegDato: '2024-05-01',
          anciennitetstillaegSats: { kind: 'number', value: 3.12 },
          anciennitetstillaegSatsAngivesPer: 'Måned',
          offentligLoenType: 'Timeløn',
          offentligLoenEkstraGrundloen: { kind: 'number', value: 25 },
        },
      }, '3.14');

      expect(inbound.ok).toBe(true);
      expect(inbound.unknownPaths).toEqual([]);
      expect(inbound.invalidPaths).toEqual([]);
      expect(inbound.preflightMissingFields).toEqual([]);
      if (!inbound.ok) return;
      expect(inbound.data.eoAngivetLoenLoenudvikling).toEqual(expect.objectContaining({
        anciennitetstillaegSats: { kind: 'number', value: 3.12 },
        anciennitetstillaegSatsAngivesPer: 'Time',
        offentligLoenEkstraGrundloen: { kind: 'number', value: 25 },
        offentligLoenEkstraGrundloenAngivesPer: 'Time',
      }));
    });
  });

  it('anvender kun migratorer for den konkrete sektion og kildeversion', () => {
    const registry = {
      stamdata: {
        '1.0': {
          toVersion: PERSISTED_DATA_VERSION,
          adapt: () => ({ value: { journalnr: 'migreret' } }),
        },
      },
    } satisfies PersistedLoadAdapterRegistry;
    const adapt = createPersistedSectionLoadAdapter({ transitions: registry, missingFieldPolicies: [] });

    expect(adapt('satser', { aargang: 2025 }, '1.0').value).toEqual({ aargang: 2025 });
    expect(adapt('stamdata', { journalnr: 'J-1' }, '2.0').value).toEqual({ journalnr: 'J-1' });
  });

  it('lader en ny felts politik vælge mellem tavs standardværdi og preflight uden at tælle feltet som filinput', () => {
    const policies = [
      {
        sectionKey: 'stamdata',
        sourceVersions: ['3.11'],
        path: ['tavsStandardværdi'],
        value: () => 'Brugerdefineret standard',
        behavior: 'silentDefault',
      },
      {
        sectionKey: 'stamdata',
        sourceVersions: ['3.11'],
        path: ['preflightStandardværdi'],
        value: () => false,
        behavior: 'preflight',
        preflightReason: 'Feltet blev indført efter den gemte fil.',
      },
    ] as const satisfies readonly MissingPersistedFieldPolicy[];
    const adapt = createPersistedSectionLoadAdapter({ transitions: {}, missingFieldPolicies: policies });

    const result = adapt('stamdata', { journalnr: 'J-1' }, '3.11');

    expect(result.value).toEqual({
      journalnr: 'J-1',
      tavsStandardværdi: 'Brugerdefineret standard',
      preflightStandardværdi: false,
    });
    expect(result.preflightMissingFields).toEqual([{
      path: ['preflightStandardværdi'],
      reason: 'Feltet blev indført efter den gemte fil.',
    }]);
  });
});
