import type { ISODateString } from '../../../types/branded';
import type { IsoRange } from '../../../domain/erstatningsopgoerelse/validation/tafPeriodConstraints';
import {
  resolveTafConstraintBounds,
  resolveTafFejlgivendeBounds,
  resolveMidlertidigEetDato,
  resolveMidlertidigEetDatoHvisAktiv,
  resolveTafCutoffDates,
  buildFerieCutoffErrorMessage,
  buildTafCutoffErrorMessage,
  buildTafPeriodeCutoffErrorMessage,
  resolveTafEoPeriodeBounds,
  clampTafRange,
  getValidTafRange,
  clampTafRow,
  buildClampedTafRanges,
} from '../../../domain/erstatningsopgoerelse/validation/tafPeriodConstraints';
import type { TafPeriodeRow } from '../../../schemas/formSchemas';
import { toISODateString } from '../../../types/branded';

// ─── Helpers ──────────────────────────────────────────────────────────────

const iso = (s: string): ISODateString => s as ISODateString;

const makeRow = (fra?: string, til?: string): TafPeriodeRow => ({
  id: 'r1',
  fra: fra as ISODateString | undefined,
  til: til as ISODateString | undefined,
  tilstand: 'uarbejdsdygtig',
  loseFeriedage: 0,
});

// ─── resolveTafConstraintBounds ────────────────────────────────────────────

describe('resolveTafConstraintBounds', () => {
  describe('tom kilde → ingen bounds', () => {
    it('returnerer tomme bounds for tom kilde', () => {
      const bounds = resolveTafConstraintBounds({});
      expect(bounds.minStart).toBeUndefined();
      expect(bounds.maxEnd).toBeUndefined();
    });
  });

  describe('vedroererPeriode', () => {
    it('vedroererPeriodeFra sætter minStart', () => {
      const bounds = resolveTafConstraintBounds({ vedroererPeriodeFra: iso('2022-01-01') });
      expect(bounds.minStart).toBe(toISODateString('2022-01-01'));
    });

    it('vedroererPeriodeTil sætter maxEnd', () => {
      const bounds = resolveTafConstraintBounds({ vedroererPeriodeTil: iso('2024-12-31') });
      expect(bounds.maxEnd).toBe(toISODateString('2024-12-31'));
    });

    it('begge vedroererPeriode felter sætter begge bounds', () => {
      const bounds = resolveTafConstraintBounds({
        vedroererPeriodeFra: iso('2022-01-01'),
        vedroererPeriodeTil: iso('2024-12-31'),
      });
      expect(bounds.minStart).toBe(toISODateString('2022-01-01'));
      expect(bounds.maxEnd).toBe(toISODateString('2024-12-31'));
    });
  });

  describe('differencekravDato', () => {
    it('sætter maxEnd til dagen før differencekravDato', () => {
      const bounds = resolveTafConstraintBounds({ differencekravDato: iso('2024-06-15') });
      expect(bounds.maxEnd).toBe(toISODateString('2024-06-14'));
    });

    it('differencekravDato 1. januar → maxEnd 31. december året før', () => {
      const bounds = resolveTafConstraintBounds({ differencekravDato: iso('2024-01-01') });
      expect(bounds.maxEnd).toBe(toISODateString('2023-12-31'));
    });

    it('bruger den mindste af vedroererPeriodeTil og differencekravMax', () => {
      // vedroererPeriodeTil = 2024-12-31, differencekravMax = 2024-06-14
      const bounds = resolveTafConstraintBounds({
        vedroererPeriodeTil: iso('2024-12-31'),
        differencekravDato: iso('2024-06-15'),
      });
      expect(bounds.maxEnd).toBe(toISODateString('2024-06-14'));
    });

    it('differencekravMax er mindste (vedroererPeriodeTil er større)', () => {
      const bounds = resolveTafConstraintBounds({
        vedroererPeriodeTil: iso('2024-01-01'),
        differencekravDato: iso('2024-06-15'),
      });
      expect(bounds.maxEnd).toBe(toISODateString('2024-01-01'));
    });
  });

  describe('endeligtEETAfgorelse', () => {
    it('endeligtEETAfgorelse = Nej → ingen EET-begrænsning', () => {
      const bounds = resolveTafConstraintBounds({
        endeligtEETAfgorelse: 'Nej',
        endeligEETVirkningsdato: iso('2023-01-01'),
      });
      expect(bounds.maxEnd).toBeUndefined();
    });

    it('endeligtEETAfgorelse = Ja + virkningsdato → maxEnd = virkningsdato - 1 dag', () => {
      const bounds = resolveTafConstraintBounds({
        endeligtEETAfgorelse: 'Ja',
        endeligEETVirkningsdato: iso('2024-03-01'),
      });
      expect(bounds.maxEnd).toBe(toISODateString('2024-02-29')); // 2024 er skudår
    });

    it('endeligtEETAfgorelse = Ja + kun afgoerelsesdato → maxEnd = afgoerelsesdato - 1', () => {
      const bounds = resolveTafConstraintBounds({
        endeligtEETAfgorelse: 'Ja',
        endeligEETAfgoerelseDato: iso('2024-06-15'),
      });
      expect(bounds.maxEnd).toBe(toISODateString('2024-06-14'));
    });

    it('endeligtEETAfgorelse = Ja + virkningsdato → bruger virkningsdato (ikke afgoerelsesdato)', () => {
      const bounds = resolveTafConstraintBounds({
        endeligtEETAfgorelse: 'Ja',
        endeligEETVirkningsdato: iso('2024-03-01'),
        endeligEETAfgoerelseDato: iso('2024-06-15'),
      });
      // virkningsdato tages før afgoerelsesdato (via ??)
      expect(bounds.maxEnd).toBe(toISODateString('2024-02-29'));
    });

    it('verserendeKlageEet = Ja → EET-begrænsning ignoreres', () => {
      const bounds = resolveTafConstraintBounds({
        endeligtEETAfgorelse: 'Ja',
        endeligEETVirkningsdato: iso('2024-03-01'),
        verserendeKlageEet: 'Ja',
      });
      // verserendeKlageEet = Ja → endeligEetMax = undefined → ingen begrænsning
      expect(bounds.maxEnd).toBeUndefined();
    });

    it('bruger mindste af alle maxEnd-candidater', () => {
      const bounds = resolveTafConstraintBounds({
        vedroererPeriodeTil: iso('2025-12-31'),
        differencekravDato: iso('2024-07-01'),  // max = 2024-06-30
        endeligtEETAfgorelse: 'Ja',
        endeligEETVirkningsdato: iso('2024-04-01'), // max = 2024-03-31
      });
      expect(bounds.maxEnd).toBe(toISODateString('2024-03-31'));
    });
  });

  describe('midlertidigtEETAfgorelse (skadedato < 2011-06-16)', () => {
    const skadedatoFoer = iso('2011-06-15'); // én dag før skæringsdato
    const skadedatoPaa  = iso('2011-06-16'); // præcis skæringsdato – ingen afgrænsning
    const skadedatoEfter = iso('2015-01-01'); // efter skæringsdato – ingen afgrænsning

    it('midlertidigtEETAfgorelse = Nej → ingen midlertidig EET-begrænsning', () => {
      const bounds = resolveTafConstraintBounds({
        midlertidigtEETAfgorelse: 'Nej',
        midlertidigEETVirkningsdato: iso('2010-01-01'),
        skadedatoISO: skadedatoFoer,
      });
      expect(bounds.maxEnd).toBeUndefined();
    });

    it('midlertidigtEETAfgorelse = Ja + skadedato < skæringsdato + virkningsdato → maxEnd = virkningsdato - 1', () => {
      const bounds = resolveTafConstraintBounds({
        midlertidigtEETAfgorelse: 'Ja',
        midlertidigEETVirkningsdato: iso('2011-03-01'),
        skadedatoISO: skadedatoFoer,
      });
      expect(bounds.maxEnd).toBe(toISODateString('2011-02-28'));
    });

    it('midlertidigtEETAfgorelse = Ja + skadedato < skæringsdato + kun afgørelsesdato → maxEnd = afgørelsesdato - 1', () => {
      const bounds = resolveTafConstraintBounds({
        midlertidigtEETAfgorelse: 'Ja',
        midlertidigEETAfgoerelseDato: iso('2010-06-15'),
        skadedatoISO: skadedatoFoer,
      });
      expect(bounds.maxEnd).toBe(toISODateString('2010-06-14'));
    });

    it('midlertidigtEETAfgorelse = Ja + skadedato præcis på skæringsdato → ingen afgrænsning', () => {
      const bounds = resolveTafConstraintBounds({
        midlertidigtEETAfgorelse: 'Ja',
        midlertidigEETVirkningsdato: iso('2011-03-01'),
        skadedatoISO: skadedatoPaa,
      });
      expect(bounds.maxEnd).toBeUndefined();
    });

    it('midlertidigtEETAfgorelse = Ja + skadedato efter skæringsdato → ingen afgrænsning', () => {
      const bounds = resolveTafConstraintBounds({
        midlertidigtEETAfgorelse: 'Ja',
        midlertidigEETVirkningsdato: iso('2015-06-01'),
        skadedatoISO: skadedatoEfter,
      });
      expect(bounds.maxEnd).toBeUndefined();
    });

    it('midlertidigtEETAfgorelse = Ja + skadedatoISO mangler → ingen afgrænsning', () => {
      const bounds = resolveTafConstraintBounds({
        midlertidigtEETAfgorelse: 'Ja',
        midlertidigEETVirkningsdato: iso('2011-03-01'),
        skadedatoISO: undefined,
      });
      expect(bounds.maxEnd).toBeUndefined();
    });

    it('verserendeKlageEet = Ja → midlertidig EET-begrænsning ignoreres', () => {
      const bounds = resolveTafConstraintBounds({
        midlertidigtEETAfgorelse: 'Ja',
        midlertidigEETVirkningsdato: iso('2011-03-01'),
        skadedatoISO: skadedatoFoer,
        verserendeKlageEet: 'Ja',
      });
      expect(bounds.maxEnd).toBeUndefined();
    });

    it('midlertidig er tidligst → maxEnd fra midlertidig (ikke endelig)', () => {
      const bounds = resolveTafConstraintBounds({
        midlertidigtEETAfgorelse: 'Ja',
        midlertidigEETVirkningsdato: iso('2010-03-01'), // tidligst
        endeligtEETAfgorelse: 'Ja',
        endeligEETVirkningsdato: iso('2011-01-01'),
        skadedatoISO: skadedatoFoer,
      });
      expect(bounds.maxEnd).toBe(toISODateString('2010-02-28'));
    });

    it('endelig er tidligst → maxEnd fra endelig (ikke midlertidig)', () => {
      const bounds = resolveTafConstraintBounds({
        midlertidigtEETAfgorelse: 'Ja',
        midlertidigEETVirkningsdato: iso('2011-01-01'),
        endeligtEETAfgorelse: 'Ja',
        endeligEETVirkningsdato: iso('2010-03-01'), // tidligst
        skadedatoISO: skadedatoFoer,
      });
      expect(bounds.maxEnd).toBe(toISODateString('2010-02-28'));
    });

    it('resolveTafFejlgivendeBounds inkluderer midlertidig EET ved skadedato < skæringsdato', () => {
      const bounds = resolveTafFejlgivendeBounds({
        midlertidigtEETAfgorelse: 'Ja',
        midlertidigEETVirkningsdato: iso('2011-03-01'),
        skadedatoISO: skadedatoFoer,
      });
      expect(bounds.maxEnd).toBe(toISODateString('2011-02-28'));
    });

    it('resolveTafFejlgivendeBounds ignorerer midlertidig EET ved skadedato >= skæringsdato', () => {
      const bounds = resolveTafFejlgivendeBounds({
        midlertidigtEETAfgorelse: 'Ja',
        midlertidigEETVirkningsdato: iso('2011-03-01'),
        skadedatoISO: skadedatoPaa,
      });
      expect(bounds.maxEnd).toBeUndefined();
    });
  });
});

describe('direkte TAF-cutoff-resolvere', () => {
  it('skelner mellem oplysningen om midlertidig EET og aktiv TAF-afgrænsning', () => {
    expect(resolveMidlertidigEetDato({
      midlertidigtEETAfgorelse: 'Ja',
      midlertidigEETAfgoerelseDato: iso('2011-03-01'),
    })).toBe(iso('2011-03-01'));
    expect(resolveMidlertidigEetDato({
      midlertidigtEETAfgorelse: 'Nej',
      midlertidigEETVirkningsdato: iso('2011-03-01'),
    })).toBeUndefined();

    expect(resolveMidlertidigEetDatoHvisAktiv({
      midlertidigtEETAfgorelse: 'Ja',
      midlertidigEETVirkningsdato: iso('2011-03-01'),
      skadedatoISO: iso('2011-06-15'),
    })).toBe(iso('2011-03-01'));
    expect(resolveMidlertidigEetDatoHvisAktiv({
      midlertidigtEETAfgorelse: 'Ja',
      midlertidigEETVirkningsdato: iso('2011-03-01'),
      skadedatoISO: iso('2011-06-16'),
    })).toBeUndefined();
  });

  it('returnerer aktive cutoff-datoer og suspenderer EET ved klage', () => {
    const source = {
      differencekravDato: iso('2024-07-01'),
      endeligtEETAfgorelse: 'Ja' as const,
      endeligEETVirkningsdato: iso('2024-06-01'),
      midlertidigtEETAfgorelse: 'Ja' as const,
      midlertidigEETVirkningsdato: iso('2011-03-01'),
      skadedatoISO: iso('2011-01-01'),
    };
    expect(resolveTafCutoffDates(source)).toEqual({
      differencekravDato: iso('2024-07-01'),
      endeligEETDato: iso('2024-06-01'),
      midlertidigEETDato: iso('2011-03-01'),
    });
    expect(resolveTafCutoffDates({ ...source, verserendeKlageEet: 'Ja' })).toEqual({
      differencekravDato: iso('2024-07-01'),
      endeligEETDato: undefined,
      midlertidigEETDato: undefined,
    });
  });

  it('bygger ferie-cutofftekst og returnerer undefined uden ramt cutoff', () => {
    expect(buildFerieCutoffErrorMessage({
      value: undefined,
      differencekravDato: iso('2024-07-01'),
    })).toBeUndefined();
    expect(buildFerieCutoffErrorMessage({
      value: iso('2024-07-01'),
      differencekravDato: iso('2024-07-01'),
    })).toBe('Ferien ligger på eller efter den dato, differencekravet er opgjort pr. (01-07-2024)');
    expect(buildTafCutoffErrorMessage({
      value: iso('2024-07-01'),
      differencekravDato: iso('2024-07-01'),
    })).toBe('Der er angivet tabt arbejdsfortjeneste på eller efter den dato, differencekravet er opgjort pr. (01-07-2024)');
    expect(buildTafPeriodeCutoffErrorMessage({
      fra: iso('2024-06-30'),
      til: iso('2024-07-01'),
      differencekravDato: iso('2024-07-01'),
    })).toBe('Der er angivet tabt arbejdsfortjeneste på eller efter den dato, differencekravet er opgjort pr. (01-07-2024)');
  });

  it('returnerer EO-periodens stille bounds uændret', () => {
    expect(resolveTafEoPeriodeBounds({
      vedroererPeriodeFra: iso('2024-01-01'),
      vedroererPeriodeTil: iso('2024-12-31'),
      differencekravDato: iso('2024-06-15'),
    })).toEqual({
      minStart: iso('2024-01-01'),
      maxEnd: iso('2024-12-31'),
    });
  });

  it('lader options overskrive skadedatoen ved samlet bounds-opslag', () => {
    expect(resolveTafConstraintBounds({
      midlertidigtEETAfgorelse: 'Ja',
      midlertidigEETVirkningsdato: iso('2011-03-01'),
      skadedatoISO: iso('2011-06-16'),
    }, { skadedatoISO: iso('2011-06-15') })).toEqual({
      minStart: undefined,
      maxEnd: iso('2011-02-28'),
    });
  });

  it('dækker de øvrige cutoff-beskedformer og ingen ramt cutoff', () => {
    expect(buildTafPeriodeCutoffErrorMessage({
      fra: iso('2024-08-01'),
      til: iso('2024-12-31'),
      differencekravDato: iso('2024-07-01'),
    })).toBe('Hele perioden ligger på eller efter den dato, differencekravet er opgjort pr. (01-07-2024)');
    expect(buildTafPeriodeCutoffErrorMessage({
      fra: iso('2024-01-01'),
      til: iso('2024-06-30'),
      endeligEETDato: iso('2024-03-01'),
    })).toBe('Der er angivet tabt arbejdsfortjeneste på eller efter datoen for afgørelse om endeligt erhvervsevnetab (01-03-2024)');
    expect(buildFerieCutoffErrorMessage({
      value: iso('2024-06-30'),
      endeligEETDato: iso('2024-03-01'),
    })).toBe('Ferien ligger på eller efter datoen for afgørelse om endeligt erhvervsevnetab (01-03-2024)');
    expect(buildFerieCutoffErrorMessage({
      value: iso('2024-06-30'),
      midlertidigEETDato: iso('2024-03-01'),
    })).toBe('Ferien ligger på eller efter datoen for afgørelse om midlertidigt erhvervsevnetab (01-03-2024)');
    expect(buildTafCutoffErrorMessage({
      value: iso('2024-01-01'),
      differencekravDato: iso('2024-07-01'),
    })).toBeUndefined();
  });
});

// ─── clampTafRange ────────────────────────────────────────────────────────

describe('clampTafRange', () => {
  const range: IsoRange = { fra: iso('2024-01-01'), til: iso('2024-12-31') };

  it('ingen bounds → range uændret', () => {
    const result = clampTafRange(range, {});
    expect(result).toEqual(range);
  });

  it('minStart indenfor range → fra uændret', () => {
    const result = clampTafRange(range, { minStart: iso('2023-01-01') });
    expect(result?.fra).toBe(toISODateString('2024-01-01'));
  });

  it('minStart efter range start → fra clampet til minStart', () => {
    const result = clampTafRange(range, { minStart: iso('2024-06-01') });
    expect(result?.fra).toBe(toISODateString('2024-06-01'));
    expect(result?.til).toBe(toISODateString('2024-12-31'));
  });

  it('maxEnd indenfor range → til uændret', () => {
    const result = clampTafRange(range, { maxEnd: iso('2025-12-31') });
    expect(result?.til).toBe(toISODateString('2024-12-31'));
  });

  it('maxEnd før range slut → til clampet til maxEnd', () => {
    const result = clampTafRange(range, { maxEnd: iso('2024-06-30') });
    expect(result?.fra).toBe(toISODateString('2024-01-01'));
    expect(result?.til).toBe(toISODateString('2024-06-30'));
  });

  it('minStart > maxEnd (efter clamping) → null', () => {
    const result = clampTafRange(range, {
      minStart: iso('2024-12-01'),
      maxEnd: iso('2024-06-30'),
    });
    expect(result).toBeNull();
  });

  it('minStart = maxEnd → single-day range returneres', () => {
    const result = clampTafRange(range, {
      minStart: iso('2024-06-15'),
      maxEnd: iso('2024-06-15'),
    });
    expect(result).toEqual({ fra: toISODateString('2024-06-15'), til: toISODateString('2024-06-15') });
  });

  it('range er allerede within bounds → returneres uændret', () => {
    const result = clampTafRange(range, {
      minStart: iso('2023-01-01'),
      maxEnd: iso('2025-12-31'),
    });
    expect(result).toEqual(range);
  });

  it('maxEnd = 0000-01-01 (ekstremt tidligt) → null (range efter maxEnd)', () => {
    const result = clampTafRange(range, { maxEnd: iso('2020-01-01') });
    expect(result).toBeNull();
  });
});

// ─── getValidTafRange ─────────────────────────────────────────────────────

describe('getValidTafRange', () => {
  it('gyldig ISO fra og til → returnerer range', () => {
    const result = getValidTafRange({ fra: toISODateString('2024-01-01'), til: toISODateString('2024-12-31') });
    expect(result).toEqual({ fra: toISODateString('2024-01-01'), til: toISODateString('2024-12-31') });
  });

  it('fra = til (enkelt dag) → gyldig', () => {
    const result = getValidTafRange({ fra: toISODateString('2024-06-15'), til: toISODateString('2024-06-15') });
    expect(result).not.toBeNull();
  });

  it('fra > til → null', () => {
    const result = getValidTafRange({ fra: toISODateString('2024-12-31'), til: toISODateString('2024-01-01') });
    expect(result).toBeNull();
  });

  it('fra = undefined → null', () => {
    const result = getValidTafRange({ fra: undefined, til: toISODateString('2024-12-31') });
    expect(result).toBeNull();
  });

  it('til = undefined → null', () => {
    const result = getValidTafRange({ fra: toISODateString('2024-01-01'), til: undefined });
    expect(result).toBeNull();
  });

  it('begge undefined → null', () => {
    const result = getValidTafRange({ fra: undefined, til: undefined });
    expect(result).toBeNull();
  });

  it('ikke-ISO streng → null', () => {
    const result = getValidTafRange({ fra: iso('01-01-2024'), til: toISODateString('2024-12-31') });
    expect(result).toBeNull();
  });
});

// ─── clampTafRow ──────────────────────────────────────────────────────────

describe('clampTafRow', () => {
  it('gyldig row, ingen bounds → range returneres uændret', () => {
    const row = makeRow(toISODateString('2024-01-01'), toISODateString('2024-12-31'));
    const result = clampTafRow(row, {});
    expect(result).toEqual({ fra: toISODateString('2024-01-01'), til: toISODateString('2024-12-31') });
  });

  it('ugyldig row (undefined fra) → null', () => {
    const row = makeRow(undefined, toISODateString('2024-12-31'));
    expect(clampTafRow(row, {})).toBeNull();
  });

  it('ugyldig row (fra > til) → null', () => {
    const row = makeRow(toISODateString('2024-12-31'), toISODateString('2024-01-01'));
    expect(clampTafRow(row, {})).toBeNull();
  });

  it('gyldig row, bounds clamper range', () => {
    const row = makeRow(toISODateString('2024-01-01'), toISODateString('2024-12-31'));
    const result = clampTafRow(row, { maxEnd: iso('2024-06-30') });
    expect(result?.til).toBe(toISODateString('2024-06-30'));
  });

  it('bounds ekskluderer hele row → null', () => {
    const row = makeRow(toISODateString('2024-07-01'), toISODateString('2024-12-31'));
    const result = clampTafRow(row, { maxEnd: iso('2024-06-30') });
    expect(result).toBeNull();
  });
});

// ─── buildClampedTafRanges ────────────────────────────────────────────────

describe('buildClampedTafRanges', () => {
  it('tom liste → tom liste', () => {
    expect(buildClampedTafRanges([], {})).toEqual([]);
  });

  it('en gyldig række, ingen bounds → returnerer rangen', () => {
    const rows = [makeRow(toISODateString('2024-01-01'), toISODateString('2024-12-31'))];
    const result = buildClampedTafRanges(rows, {});
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({ fra: toISODateString('2024-01-01'), til: toISODateString('2024-12-31'), tilstand: 'uarbejdsdygtig' });
  });

  it('ugyldige rækker (undefined fra) filtreres ud', () => {
    const rows = [makeRow(undefined, toISODateString('2024-12-31'))];
    expect(buildClampedTafRanges(rows, {})).toHaveLength(0);
  });

  it('blandede rækker – kun gyldige returneres', () => {
    const rows = [
      makeRow(toISODateString('2024-01-01'), toISODateString('2024-06-30')),
      makeRow(undefined, toISODateString('2024-12-31')),  // ugyldig
      makeRow(toISODateString('2024-07-01'), toISODateString('2024-12-31')),
    ];
    const result = buildClampedTafRanges(rows, {});
    expect(result).toHaveLength(2);
  });

  it('bounds clamper alle rækker', () => {
    const rows = [
      makeRow(toISODateString('2024-01-01'), toISODateString('2024-12-31')),
      makeRow(toISODateString('2023-01-01'), toISODateString('2023-12-31')),
    ];
    const result = buildClampedTafRanges(rows, { minStart: iso('2024-01-01') });
    expect(result).toHaveLength(1);
    expect(result[0].fra).toBe(toISODateString('2024-01-01'));
  });

  it('bounds ekskluderer alle rækker → tom liste', () => {
    const rows = [
      makeRow(toISODateString('2024-01-01'), toISODateString('2024-12-31')),
      makeRow(toISODateString('2024-07-01'), toISODateString('2024-09-30')),
    ];
    const result = buildClampedTafRanges(rows, { maxEnd: iso('2023-12-31') });
    expect(result).toHaveLength(0);
  });

  it('tre rækker med delvis clamp → korrekte ranges', () => {
    const rows = [
      makeRow(toISODateString('2024-01-01'), toISODateString('2024-06-30')),
      makeRow(toISODateString('2024-07-01'), toISODateString('2024-09-30')),
      makeRow(toISODateString('2024-10-01'), toISODateString('2024-12-31')),
    ];
    const result = buildClampedTafRanges(rows, {
      minStart: iso('2024-03-01'),
      maxEnd: iso('2024-11-30'),
    });
    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ fra: toISODateString('2024-03-01'), til: toISODateString('2024-06-30'), tilstand: 'uarbejdsdygtig' });
    expect(result[1]).toEqual({ fra: toISODateString('2024-07-01'), til: toISODateString('2024-09-30'), tilstand: 'uarbejdsdygtig' });
    expect(result[2]).toEqual({ fra: toISODateString('2024-10-01'), til: toISODateString('2024-11-30'), tilstand: 'uarbejdsdygtig' });
  });
});
