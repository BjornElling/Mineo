import { konstantLoenpakke } from '../../../domain/erstatningsopgoerelse/helpers/loenpakke';
import {
  applyAutoSatsFields,
  buildLoenindkomstRateSegments,
  resolveAutoStoreBededagPct,
  syncManualBaseRowSatser,
} from '../../../domain/erstatningsopgoerelse/helpers/loenindkomstSatser';
import { isOverenskomstSatsFieldLocked } from '../../../domain/loen/overenskomstSatser';
import { createDefaultLoenindkomstAnsaettelsesforhold } from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { toISODateString, type ISODateString } from '../../../types/branded';
import type { LoenudviklingManuelRow } from '../../../schemas/formSchemas';

// ─── syncManualBaseRowSatser ──────────────────────────────────────────────────


/** Beregningsperiode-satserne (faste felter); dage uden satser forekommer ikke her. */
const beregnSegmenter = (args: Omit<Parameters<typeof buildLoenindkomstRateSegments>[0], 'beregnesUdFra' | 'loenpakker'>
  & Partial<Pick<Parameters<typeof buildLoenindkomstRateSegments>[0], 'beregnesUdFra' | 'loenpakker'>>) => {
  const segments = buildLoenindkomstRateSegments({
    beregnesUdFra: 'Beregningsperiode',
    loenpakker: konstantLoenpakke('feriegodtgoerelse'),
    ...args,
  });
  if (segments === null) throw new Error('Uventet dag uden satser');
  return segments;
};

describe('syncManualBaseRowSatser', () => {
  const makeManualAf = (tillaegAngivesSom: 'procent' | 'beloeb') => ({
    ...createDefaultLoenindkomstAnsaettelsesforhold(),
    loenudviklingBeregningsgrundlag: 'Manuelt angivet' as const,
    tillaegAngivesSom,
    feriePct: 12.5,
    fritvalgPct: 4,
    shSoPct: 1.5,
    pensionPct: 12,
    loenudviklingManuelTableData: [
      { id: 'base', dato: undefined, grundloen: undefined, feriepenge: 99, shSoSats: 99, fritvalg: 99, agPension: 99 },
    ],
  });

  it('spejler satsfelterne ind i basisrækken i Procent-tilstand', () => {
    const result = syncManualBaseRowSatser(makeManualAf('procent'));
    const baseRow = result.loenudviklingManuelTableData?.[0];
    expect(baseRow?.feriepenge).toBe(12.5);
    expect(baseRow?.shSoSats).toBe(1.5);
    expect(baseRow?.fritvalg).toBe(4);
    expect(baseRow?.agPension).toBe(12);
  });

  it('bevarer basisrækkens egne satser i Beløb-tilstand', () => {
    // I Beløb-tilstand er top-satsfelterne skjulte; de manuelle tabelceller er brugerens kilde
    // og må ikke overskrives af skjult state.
    const result = syncManualBaseRowSatser(makeManualAf('beloeb'));
    const baseRow = result.loenudviklingManuelTableData?.[0];
    expect(baseRow?.feriepenge).toBe(99);
    expect(baseRow?.shSoSats).toBe(99);
    expect(baseRow?.fritvalg).toBe(99);
    expect(baseRow?.agPension).toBe(99);
  });

  it('rører ikke ansættelsesforhold uden manuelt angivet lønudvikling', () => {
    const af = { ...createDefaultLoenindkomstAnsaettelsesforhold(), loenudviklingBeregningsgrundlag: 'Overenskomst' as const };
    expect(syncManualBaseRowSatser(af)).toBe(af);
  });
});

// ─── resolveAutoStoreBededagPct ───────────────────────────────────────────────

describe('resolveAutoStoreBededagPct', () => {
  const almindelig = { loenPaaHelligdage: 'Almindelig løn' as const, beregnStoreBededagstillaeg: true };
  const shUdbetaling = {
    loenPaaHelligdage: 'SH-udbetaling' as const,
    beregnStoreBededagstillaeg: false,
  };

  it('returnerer 0,45 ved valgt tillæg og dato = 2024-01-01', () => {
    expect(resolveAutoStoreBededagPct(almindelig, toISODateString('2024-01-01'))).toBe(0.45);
  });

  it('returnerer 0,45 ved Almindelig løn og dato efter 2024-01-01', () => {
    expect(resolveAutoStoreBededagPct(almindelig, toISODateString('2025-06-15'))).toBe(0.45);
  });

  it('returnerer 0 ved Almindelig løn og dato = 2023-12-31 (dagen før grænsen)', () => {
    expect(resolveAutoStoreBededagPct(almindelig, toISODateString('2023-12-31'))).toBe(0);
  });

  it('returnerer 0 ved SH-udbetaling og dato >= 2024-01-01', () => {
    expect(resolveAutoStoreBededagPct(shUdbetaling, toISODateString('2024-01-01'))).toBe(0);
    expect(resolveAutoStoreBededagPct(shUdbetaling, toISODateString('2025-01-01'))).toBe(0);
  });

  it('returnerer 0, når brugeren har fravalgt tillægget ved Almindelig løn', () => {
    expect(resolveAutoStoreBededagPct(
      { loenPaaHelligdage: 'Almindelig løn', beregnStoreBededagstillaeg: false },
      toISODateString('2024-01-01')
    )).toBe(0);
  });

  it('returnerer 0 når reguleringsdato er undefined', () => {
    expect(resolveAutoStoreBededagPct(almindelig, undefined)).toBe(0);
  });
});

// ─── applyAutoSatsFields – Store Bededag ─────────────────────────────────────

describe('applyAutoSatsFields – Store Bededag', () => {
  // `storeBededagPct` er ikke et persisteret slot; helperen udleder den på RUNTIME-modellen. Fixturen
  // tilføjer derfor slottet eksplicit, præcis som reader-projektionen gør før kaldet.
  const base = () => ({
    ...createDefaultLoenindkomstAnsaettelsesforhold(),
    storeBededagPct: 0,
    harOverenskomst: true,
    overenskomstId: 'bygge-anlaeg',
    loenPaaHelligdage: 'Almindelig løn' as const,
    beregnStoreBededagstillaeg: true,
  });

  it('sætter 0,45 % ved Almindelig løn og reguleringsdato = 2024-01-01', () => {
    expect(applyAutoSatsFields(base(), toISODateString('2024-01-01')).storeBededagPct).toBeCloseTo(0.45, 10);
  });

  it('sætter 0 % ved Almindelig løn og reguleringsdato = 2023-12-31 (dagen før grænsen)', () => {
    expect(applyAutoSatsFields(base(), toISODateString('2023-12-31')).storeBededagPct).toBe(0);
  });

  it('sætter 0 % ved SH-udbetaling selvom reguleringsdato er >= 2024-01-01', () => {
    const result = applyAutoSatsFields(
      { ...base(), loenPaaHelligdage: 'SH-udbetaling' as const },
      toISODateString('2024-01-01')
    );
    expect(result.storeBededagPct).toBe(0);
  });

  it('sætter 0 % når brugeren fravælger tillægget ved Almindelig løn', () => {
    const result = applyAutoSatsFields(
      { ...base(), beregnStoreBededagstillaeg: false },
      toISODateString('2024-01-01')
    );
    expect(result.storeBededagPct).toBe(0);
  });

  it('sætter 0 % når reguleringsdato er undefined', () => {
    expect(applyAutoSatsFields(base(), undefined).storeBededagPct).toBe(0);
  });

  it('overrider stale storeBededagPct fra tidligere sync når loenPaaHelligdage skifter til SH-udbetaling', () => {
    const staleSats = { ...base(), loenPaaHelligdage: 'SH-udbetaling' as const, storeBededagPct: 0.45 };
    expect(applyAutoSatsFields(staleSats, toISODateString('2024-06-01')).storeBededagPct).toBe(0);
  });

  it('fastsætter øvrige overenskomstsatser korrekt sammen med bededagstillæg', () => {
    const result = applyAutoSatsFields(
      { ...base(), fritvalgPct: undefined, shSoPct: undefined, storeBededagPct: undefined, pensionPct: undefined },
      toISODateString('2024-01-01')
    );
    expect(result.fritvalgPct).toBe(0);
    expect(result.shSoPct).toBeCloseTo(7, 10);
    expect(result.storeBededagPct).toBeCloseTo(0.45, 10);
    expect(result.pensionPct).toBeCloseTo(10.15, 10);
  });

  it('opdaterer bededagssats korrekt ved cross-tab resync fra dato før til dato efter grænsen', () => {
    const beforeDateChange = applyAutoSatsFields({
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      storeBededagPct: 0,
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      loenPaaHelligdage: 'Almindelig løn' as const,
      beregnStoreBededagstillaeg: true,
      feriePct: 12.5,
      fritvalgPct: 99,
      shSoPct: 99,
      pensionPct: 99,
    }, toISODateString('2023-03-01'));

    expect(beforeDateChange.storeBededagPct).toBe(0);

    const result = applyAutoSatsFields(beforeDateChange, toISODateString('2024-01-01'));

    expect(result.feriePct).toBe(12.5);
    expect(result.fritvalgPct).toBe(0);        // låst af bygge-anlaeg
    expect(result.shSoPct).toBeCloseTo(7, 10); // låst af bygge-anlaeg
    expect(result.pensionPct).toBeCloseTo(10.15, 10);
    expect(result.storeBededagPct).toBeCloseTo(0.45, 10);
  });

  it('beholder bededagssats korrekt når overenskomst fravælges (harOverenskomst: false)', () => {
    // storeBededagPct styres af brugerens valg + dato – ikke af harOverenskomst
    const autoSynced = applyAutoSatsFields({
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      storeBededagPct: 0,
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      loenPaaHelligdage: 'Almindelig løn' as const,
      beregnStoreBededagstillaeg: true,
    }, toISODateString('2024-01-01'));

    const result = applyAutoSatsFields({
      ...autoSynced,
      harOverenskomst: false,
      overenskomstId: undefined,
    }, toISODateString('2024-01-01'));

    expect(result.storeBededagPct).toBeCloseTo(0.45, 10);
  });
});

// ─── applyAutoSatsFields – overenskomstsatser ─────────────────────────────────

describe('applyAutoSatsFields – overenskomstsatser', () => {
  it('bevarer brugerens frie satser ved ulåst offentlig overenskomst (KL)', () => {
    const result = applyAutoSatsFields({
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      harOverenskomst: true,
      overenskomstId: 'kl-overenskomst',
      loenPaaHelligdage: 'Almindelig løn' as const,
      beregnStoreBededagstillaeg: true,
      fritvalgPct: 3.5,
      shSoPct: 4.25,
      pensionPct: 9,
    }, toISODateString('2024-01-01'));

    expect(result.fritvalgPct).toBe(3.5);
    expect(result.shSoPct).toBe(4.25);
    expect(result.pensionPct).toBe(9);
  });

  it('bevarer brugerens frie satser ved cross-tab resync på ulåst overenskomst', () => {
    const beforeDateChange = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      storeBededagPct: 0,
      harOverenskomst: true,
      overenskomstId: 'kl-overenskomst',
      loenPaaHelligdage: 'Almindelig løn' as const,
      beregnStoreBededagstillaeg: true,
      fritvalgPct: 3.5,
      shSoPct: 4.25,
      pensionPct: 9,
    };

    const result = applyAutoSatsFields(beforeDateChange, toISODateString('2025-01-01'));

    expect(result.fritvalgPct).toBe(3.5);
    expect(result.shSoPct).toBe(4.25);
    expect(result.pensionPct).toBe(9);
    // bededag sættes korrekt selvom øvrige satser er brugerredigerede
    expect(result.storeBededagPct).toBeCloseTo(0.45, 10);
  });

  it('overskriver brugerinput med 0 når overenskomst låser feltet til 0', () => {
    const result = applyAutoSatsFields({
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      loenPaaHelligdage: 'Almindelig løn' as const,
      beregnStoreBededagstillaeg: false,
      fritvalgPct: 3.5,
    }, toISODateString('2024-01-01'));

    expect(result.fritvalgPct).toBe(0);
  });
});

// ─── isOverenskomstSatsFieldLocked ───────────────────────────────────────────

describe('isOverenskomstSatsFieldLocked', () => {
  it('låser bygge-/anlægsoverenskomstens fritvalg, SH/SO og pension', () => {
    const af = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      harOverenskomst: true,
      overenskomstId: 'bygge-anlaeg',
      loenPaaHelligdage: 'Almindelig løn' as const,
      beregnStoreBededagstillaeg: false,
    };

    expect(isOverenskomstSatsFieldLocked(af, toISODateString('2024-01-01'), 'fritvalgPct')).toBe(true);
    expect(isOverenskomstSatsFieldLocked(af, toISODateString('2024-01-01'), 'shSoPct')).toBe(true);
    expect(isOverenskomstSatsFieldLocked(af, toISODateString('2024-01-01'), 'pensionPct')).toBe(true);
  });

  it('låser ikke KL-overenskomstens fritvalg, SH/SO og pension', () => {
    const af = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      harOverenskomst: true,
      overenskomstId: 'kl-overenskomst',
      loenPaaHelligdage: 'Almindelig løn' as const,
      beregnStoreBededagstillaeg: false,
    };

    expect(isOverenskomstSatsFieldLocked(af, toISODateString('2024-01-01'), 'fritvalgPct')).toBe(false);
    expect(isOverenskomstSatsFieldLocked(af, toISODateString('2024-01-01'), 'shSoPct')).toBe(false);
    expect(isOverenskomstSatsFieldLocked(af, toISODateString('2024-01-01'), 'pensionPct')).toBe(false);
  });

  it('låser lærer-overenskomstens fritvalg og pension, men ikke SH/SO', () => {
    const af = {
      ...createDefaultLoenindkomstAnsaettelsesforhold(),
      harOverenskomst: true,
      overenskomstId: 'laerer-overenskomsten',
      loenPaaHelligdage: 'Almindelig løn' as const,
      beregnStoreBededagstillaeg: false,
    };

    expect(isOverenskomstSatsFieldLocked(af, toISODateString('2024-01-01'), 'fritvalgPct')).toBe(true);
    expect(isOverenskomstSatsFieldLocked(af, toISODateString('2024-01-01'), 'pensionPct')).toBe(true);
    expect(isOverenskomstSatsFieldLocked(af, toISODateString('2024-01-01'), 'shSoPct')).toBe(false);
  });
});

// ─── buildLoenindkomstRateSegments ────────────────────────────────────────────

describe('buildLoenindkomstRateSegments – Store Bededag', () => {
  it('ingen overenskomst: udleder bededagssats direkte fra segmentdatoen uden upstream auto-sync', () => {
    // Tester den svagt koblede sti (ingen overenskomst, ikke manuelt) i loenindkomstSatser.ts
    // Her hentes storeBededagPct via resolveStoreBededagPct(af, segment.startDato), ikke fra af.storeBededagPct
    const segments = beregnSegmenter({
      ansaettelsesforhold: {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: false,
        loenudviklingBeregningsgrundlag: 'Ingen',
        loenPaaHelligdage: 'Almindelig løn' as const,
        beregnStoreBededagstillaeg: true,
        storeBededagPct: undefined, // ikke auto-synced fra upstream
      },
      skadedato: undefined,
      fra: toISODateString('2024-01-01'),
      til: toISODateString('2024-01-01'),
    });

    expect(segments).toHaveLength(1);
    expect(segments[0]?.satser.storeBededagPct).toBeCloseTo(0.45, 10);
  });

  it('ingen overenskomst: sætter 0 for dato inden grænsen selvom storeBededagPct er sat i af', () => {
    // Bekræfter at resolveStoreBededagPct bruger segmentdato, ikke af.storeBededagPct
    const segments = beregnSegmenter({
      ansaettelsesforhold: {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: false,
        loenudviklingBeregningsgrundlag: 'Ingen',
        loenPaaHelligdage: 'Almindelig løn' as const,
        beregnStoreBededagstillaeg: false,
        storeBededagPct: 0.45, // stale/forkert værdi
      },
      skadedato: undefined,
      fra: toISODateString('2023-06-01'),
      til: toISODateString('2023-12-31'),
    });

    expect(segments).toHaveLength(1);
    expect(segments[0]?.satser.storeBededagPct).toBe(0);
  });

  it('manuelt angivet: segmentgrænse ved dato-rækker inden for interval – bededag sættes fra segmentdato', () => {
    // dato-feltet i loenudviklingManuelTableData forventes som ISODateString inden for [fra, til]
    // 2024-01-01 er inden for [2023-10-01, 2024-03-31] → splitter her
    const segments = beregnSegmenter({
      ansaettelsesforhold: {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: false,
        loenudviklingBeregningsgrundlag: 'Manuelt angivet',
        loenPaaHelligdage: 'Almindelig løn' as const,
        beregnStoreBededagstillaeg: true,
        storeBededagPct: undefined,
        loenudviklingManuelTableData: [
          { id: 'manuel-1', dato: toISODateString('2024-01-01'), feriepenge: 1, shSoSats: 6.9, fritvalg: 0, agPension: 10 },
        ],
      },
      skadedato: undefined,
      fra: toISODateString('2023-10-01'),
      til: toISODateString('2024-03-31'),
    });

    // Segment for 2023-10-01 til 2023-12-31 → bededagssats = 0 (dato < 2024-01-01)
    const segmentFoer2024 = segments.find((s) => s.fra < toISODateString('2024-01-01'));
    // Segment fra 2024-01-01 → bededagssats = 0,45
    const segmentEfter2024 = segments.find((s) => s.fra >= toISODateString('2024-01-01'));

    expect(segmentFoer2024).toBeDefined();
    expect(segmentFoer2024?.satser.storeBededagPct).toBe(0);

    expect(segmentEfter2024).toBeDefined();
    expect(segmentEfter2024?.satser.storeBededagPct).toBeCloseTo(0.45, 10);
  });

  it('manuelt angivet: bruger senest gældende pensionssats selv når ændringen ligger før lønrækken', () => {
    const segments = beregnSegmenter({
      ansaettelsesforhold: {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: false,
        loenudviklingBeregningsgrundlag: 'Manuelt angivet',
        loenPaaHelligdage: 'Almindelig løn' as const,
        beregnStoreBededagstillaeg: false,
        feriePct: 1, retTilSjetteFerieuge: 'Ja',
        pensionPct: 10,
        loenudviklingManuelTableData: [
          { id: 'manuel-1', dato: toISODateString('2025-02-28'), feriepenge: 1, shSoSats: undefined, fritvalg: undefined, agPension: 10.00 },
          { id: 'manuel-2', dato: toISODateString('2025-03-01'), feriepenge: 1, shSoSats: undefined, fritvalg: undefined, agPension: 10.00 },
          { id: 'manuel-3', dato: toISODateString('2025-05-01'), feriepenge: 1, shSoSats: undefined, fritvalg: undefined, agPension: 12.00 },
          { id: 'manuel-4', dato: toISODateString('2026-03-01'), feriepenge: 1, shSoSats: undefined, fritvalg: undefined, agPension: 12.00 },
        ],
      },
      skadedato: undefined,
      fra: toISODateString('2025-06-01'),
      til: toISODateString('2025-06-30'),
    });

    expect(segments).toHaveLength(1);
    expect(segments[0]?.fra).toBe(toISODateString('2025-06-01'));
    expect(segments[0]?.til).toBe(toISODateString('2025-06-30'));
    expect(segments[0]?.satser.feriePct).toBe(15);
    expect(segments[0]?.satser.pensionPct).toBe(12);
  });

  it('overenskomst (bygge-anlaeg, SH-udbetaling): sætter aldrig bededagstillæg', () => {
    const segments = beregnSegmenter({
      ansaettelsesforhold: {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: true,
        overenskomstId: 'bygge-anlaeg',
        loenPaaHelligdage: 'SH-udbetaling' as const,
        beregnStoreBededagstillaeg: false,
      },
      skadedato: undefined,
      fra: toISODateString('2024-01-01'),
      til: toISODateString('2024-03-31'),
    });

    for (const segment of segments) {
      expect(segment.satser.storeBededagPct).toBe(0);
    }
  });

  it('overenskomst (bygge-anlaeg, Almindelig løn): alle segmenter fra 2024-01-01 har bededagstillæg', () => {
    const segments = beregnSegmenter({
      ansaettelsesforhold: {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: true,
        overenskomstId: 'bygge-anlaeg',
        loenPaaHelligdage: 'Almindelig løn' as const,
        beregnStoreBededagstillaeg: true,
      },
      skadedato: undefined,
      fra: toISODateString('2024-01-01'),
      til: toISODateString('2024-03-31'),
    });

    expect(segments.length).toBeGreaterThan(0);
    for (const segment of segments) {
      expect(segment.satser.storeBededagPct).toBeCloseTo(0.45, 10);
    }
  });

  it('overenskomst (bygge-anlaeg, Almindelig løn): reduceret SH/SO-sats pr. segmentdato', () => {
    const segments = beregnSegmenter({
      ansaettelsesforhold: {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: true,
        overenskomstId: 'bygge-anlaeg',
        loenPaaHelligdage: 'Almindelig løn' as const,
        beregnStoreBededagstillaeg: false,
      },
      skadedato: undefined,
      fra: toISODateString('2024-01-01'),
      til: toISODateString('2024-03-31'),
    });

    expect(segments).toHaveLength(2);
    expect(segments[0]?.fra).toBe(toISODateString('2024-01-01'));
    expect(segments[0]?.satser.shSoPct).toBeCloseTo(7, 10);
    expect(segments[1]?.fra).toBe(toISODateString('2024-03-01'));
    expect(segments[1]?.satser.shSoPct).toBeCloseTo(8.8, 10);
  });

  it('overenskomst (bygge-anlaeg, SH-udbetaling): fuld SH/SO-sats pr. segmentdato', () => {
    const segments = beregnSegmenter({
      ansaettelsesforhold: {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: true,
        overenskomstId: 'bygge-anlaeg',
        loenPaaHelligdage: 'SH-udbetaling' as const,
        beregnStoreBededagstillaeg: false,
      },
      skadedato: undefined,
      fra: toISODateString('2024-01-01'),
      til: toISODateString('2024-03-31'),
    });

    expect(segments).toHaveLength(2);
    expect(segments[0]?.fra).toBe(toISODateString('2024-01-01'));
    expect(segments[0]?.satser.shSoPct).toBeCloseTo(12.9, 10);
    expect(segments[1]?.fra).toBe(toISODateString('2024-03-01'));
    expect(segments[1]?.satser.shSoPct).toBeCloseTo(14.7, 10);
  });

  it('offentlig KL-overenskomst bruger det offentlige periodesatsopslag', () => {
    const segments = beregnSegmenter({
      ansaettelsesforhold: {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: true,
        overenskomstId: 'kl-overenskomst',
        loenPaaHelligdage: 'Almindelig løn' as const,
        beregnStoreBededagstillaeg: true,
        feriePct: 1, retTilSjetteFerieuge: 'Nej',
        fritvalgPct: 3,
        shSoPct: 2,
        pensionPct: 10,
      },
      skadedato: undefined,
      fra: toISODateString('2024-01-01'),
      til: toISODateString('2024-12-31'),
    });

    expect(segments.length).toBeGreaterThan(0);
    expect(segments[0]?.satser.feriePct).toBe(12.5);
    expect(segments[0]?.satser.storeBededagPct).toBeCloseTo(0.45, 10);
  });

  it('falder tilbage til basissatser ved runtime-ugyldig offentlig periodegrænse', () => {
    const ugyldigDato = 'ikke-en-dato' as ISODateString;
    const segments = beregnSegmenter({
      ansaettelsesforhold: {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: true,
        overenskomstId: 'kl-overenskomst',
        loenPaaHelligdage: 'Almindelig løn' as const,
        beregnStoreBededagstillaeg: true,
        feriePct: 1, retTilSjetteFerieuge: 'Nej',
      },
      skadedato: undefined,
      fra: ugyldigDato,
      til: toISODateString('2024-12-31'),
    });

    expect(segments).toEqual([
      expect.objectContaining({
        fra: ugyldigDato,
        til: toISODateString('2024-12-31'),
        satser: expect.objectContaining({ feriePct: 12.5 }),
      }),
    ]);
  });
});

// ─── manuel lønudvikling: carry-forward mellem daterede rækker ─────

/**
 * `resolveLatestManualRowForDate` havde ingen egen dækning, før den blev ruttet gennem
 * `reguleringSeriesLookup`s nøglevælger-form. Den gamle udgave var et
 * `[...rows].reverse().find(...)` UDEN sorterings-invariant, så en usorteret liste gav
 * tavst et forkert satssæt. Testene her hævder carry-forward-semantikken selv – hvilken
 * række der gælder for et segment – frem for bededagssatsen, som de øvrige cases dækker.
 */
describe('buildLoenindkomstRateSegments – manuel carry-forward', () => {
  const manualAf = (rows: LoenudviklingManuelRow[]) => ({
    ...createDefaultLoenindkomstAnsaettelsesforhold(),
    harOverenskomst: false,
    loenudviklingBeregningsgrundlag: 'Manuelt angivet' as const,
    loenPaaHelligdage: 'SH-udbetaling' as const,
    beregnStoreBededagstillaeg: false,
    // Uden løn under ferie bruges rækkernes sats uændret, så kun datoopslaget måles.
    fuldLoenUnderFerie: 'Nej' as const,
    feriePct: 1,
    fritvalgPct: 1,
    shSoPct: 1,
    pensionPct: 1,
    loenudviklingManuelTableData: rows,
  });

  it('viderefører seneste daterede række frem til næste (ikke kun den nærmeste)', () => {
    const segments = beregnSegmenter({
      ansaettelsesforhold: manualAf([
        { id: 'base', dato: toISODateString('2024-01-01'), feriepenge: 10, shSoSats: 10, fritvalg: 10, agPension: 10 },
        { id: 'r2', dato: toISODateString('2024-03-01'), feriepenge: 20, shSoSats: 20, fritvalg: 20, agPension: 20 },
      ]),
      skadedato: undefined,
      fra: toISODateString('2024-01-01'),
      til: toISODateString('2024-06-30'),
    });

    expect(segments).toHaveLength(2);
    // 01-01 til 29-02: første række gælder.
    expect(segments[0]?.satser.feriePct).toBeCloseTo(10, 10);
    // 01-03 og frem: anden række videreføres til periodens slut.
    expect(segments[1]?.fra).toBe(toISODateString('2024-03-01'));
    expect(segments[1]?.satser.feriePct).toBeCloseTo(20, 10);
  });

  it('bruger seneste række FØR periodestart, når ingen række falder i perioden', () => {
    const segments = beregnSegmenter({
      ansaettelsesforhold: manualAf([
        { id: 'base', dato: toISODateString('2023-01-01'), feriepenge: 10, shSoSats: 10, fritvalg: 10, agPension: 10 },
        { id: 'r2', dato: toISODateString('2023-07-01'), feriepenge: 20, shSoSats: 20, fritvalg: 20, agPension: 20 },
      ]),
      skadedato: undefined,
      fra: toISODateString('2024-01-01'),
      til: toISODateString('2024-06-30'),
    });

    expect(segments).toHaveLength(1);
    expect(segments[0]?.satser.feriePct).toBeCloseTo(20, 10);
  });

  it('falder tilbage til ansættelsesforholdets egne satser, når perioden ligger før alle rækker', () => {
    const segments = beregnSegmenter({
      ansaettelsesforhold: manualAf([
        { id: 'base', dato: toISODateString('2025-01-01'), feriepenge: 10, shSoSats: 10, fritvalg: 10, agPension: 10 },
      ]),
      skadedato: undefined,
      fra: toISODateString('2024-01-01'),
      til: toISODateString('2024-06-30'),
    });

    expect(segments).toHaveLength(1);
    // Ingen dækkende række → af'ets egne satser (1), ikke rækkens 10.
    expect(segments[0]?.satser.feriePct).toBeCloseTo(1, 10);
  });

  it('er upåvirket af rækkernes DOM-rækkefølge: usorteret input giver samme resultat', () => {
    // Callsitet sorterer selv før opslaget, så den nye sorterings-invariant må ikke kaste
    // på brugerens indtastningsrækkefølge – den skal beskytte mod at et FREMTIDIGT
    // callsite glemmer sorteringen.
    const rows = [
      { id: 'r2', dato: toISODateString('2024-03-01'), feriepenge: 20, shSoSats: 20, fritvalg: 20, agPension: 20 },
      { id: 'base', dato: toISODateString('2024-01-01'), feriepenge: 10, shSoSats: 10, fritvalg: 10, agPension: 10 },
    ];
    const segments = beregnSegmenter({
      ansaettelsesforhold: manualAf(rows),
      skadedato: undefined,
      fra: toISODateString('2024-01-01'),
      til: toISODateString('2024-06-30'),
    });

    expect(segments).toHaveLength(2);
    expect(segments[0]?.satser.feriePct).toBeCloseTo(10, 10);
    expect(segments[1]?.satser.feriePct).toBeCloseTo(20, 10);
  });
});
