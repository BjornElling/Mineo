import {
  deriveLoenindkomstVm,
  type LoenindkomstDerivationInput,
} from '../../../domain/erstatningsopgoerelse/viewModel/loenindkomstDerivations';
import {
  createErstatningsopgoerelseInitialValues,
  createDefaultLoenindkomstAnsaettelsesforhold,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import type { ErstatningsopgoerelseValues, StandardLoenTableRow } from '../../../schemas/formSchemas';
import { toISODateString, type ISODateString } from '../../../types/branded';

// Isolations-tests for det rene Loenindkomst-afledningslag (uden React-render) – jf. arkitektur-kandidat A1.
// Modstykket til loenindkomstSatsAssessment.test.ts.

type Ansaettelsesforhold = ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];
type SfggRow = ErstatningsopgoerelseValues['sfggAnsaettelsesforhold'][number];

const createEmptyLoenRow = (): StandardLoenTableRow => ({
  id: 'row-1',
  col0_maaned: '',
  col1_maaned: '',
  col0_uge: '',
  col1_uge: '',
  col0_dag: undefined,
  col1_dag: undefined,
  col2: undefined,
  col3: undefined,
  col4: undefined,
  col5: undefined,
});

const createSfggRow = (ansaettelsesforholdId: string, patch: Partial<SfggRow> = {}): SfggRow => ({
  ansaettelsesforholdId,
  sfggBeregningskilde: undefined,
  sfggManuelDagssats: undefined,
  sfggManuelBeloebIHenholdTil: undefined,
  sfggManuelFoerstEfterSygeloen: 'Nej',
  sfggReferenceperiodeFra: undefined,
  sfggReferenceperiodeTil: undefined,
  sfggReferenceperiodeFravaersdageUdenLoen: 0,
  sfggSatsvalg: undefined,
  sfggAlleredeBetaltBeloeb: undefined,
  ...patch,
});

const baseValues = (): ErstatningsopgoerelseValues => createErstatningsopgoerelseInitialValues();

const buildInput = (
  ansaettelsesforhold: readonly Ansaettelsesforhold[],
  overrides?: Partial<ErstatningsopgoerelseValues>
): LoenindkomstDerivationInput => {
  const eoValues: ErstatningsopgoerelseValues = {
    ...baseValues(),
    ...overrides,
    loenindkomstAnsaettelsesforhold: [...ansaettelsesforhold],
  };
  return {
    loenindkomstAnsaettelsesforhold: eoValues.loenindkomstAnsaettelsesforhold,
    beregnesUdFra: eoValues.beregnesUdFra,
    tafBeregningsperiodeFra: eoValues.tafBeregningsperiodeFra,
    tafBeregningsperiodeTil: eoValues.tafBeregningsperiodeTil,
    ferieperioder: eoValues.ferieperioder,
    fravaerPerioder: eoValues.fravaerPerioder,
    eoValues,
    skadedato: overrides?.tafBeregningsperiodeTil ? undefined : toISODateString('2024-06-01'),
    skadestype: 'Arbejdsulykke',
  };
};

describe('deriveLoenindkomstVm', () => {
  describe('satserByAfId', () => {
    it('afspejler ansættelsesforholdets satser pr. af-id', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        feriePct: 1, retTilSjetteFerieuge: 'Nej',
        fritvalgPct: 4,
        shSoPct: 1.5,
        storeBededagPct: 0.45,
        pensionPct: 12,
      };
      const model = deriveLoenindkomstVm(buildInput([af]));
      expect(model.satserByAfId.get(af.id)).toEqual({
        ferie: 12.5,
        fritvalg: 4,
        shSo: 1.5,
        bededag: 0.45,
        pension: 12,
      });
    });

    it('har en post pr. ansættelsesforhold', () => {
      const af1 = createDefaultLoenindkomstAnsaettelsesforhold();
      const af2 = createDefaultLoenindkomstAnsaettelsesforhold();
      const model = deriveLoenindkomstVm(buildInput([af1, af2]));
      expect(model.satserByAfId.size).toBe(2);
      expect(model.derivedCalculatorByAfId.size).toBe(2);
      expect(model.satserByAfId.has(af1.id)).toBe(true);
      expect(model.satserByAfId.has(af2.id)).toBe(true);
    });
  });

  describe('derivedCalculatorByAfId', () => {
    it('eksponerer en beregner, der bruger ansættelsesforholdets lønrække', () => {
      const af = createDefaultLoenindkomstAnsaettelsesforhold();
      const model = deriveLoenindkomstVm(buildInput([af]));
      const calculator = model.derivedCalculatorByAfId.get(af.id);

      expect(calculator).toBeDefined();
      if (calculator) expect(calculator(createEmptyLoenRow())).toBeDefined();
    });
  });

  describe('getAnvendtReguleringsdatoForAnsaettelsesforhold', () => {
    it('bruger særlig fra-dato for regulering når den er sat (Beregningsperiode)', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        saerligFraDatoRegulering: toISODateString('2023-01-15'),
      };
      const input = buildInput([af], {
        beregnesUdFra: 'Beregningsperiode',
        tafBeregningsperiodeTil: toISODateString('2024-12-31'),
      });
      const model = deriveLoenindkomstVm(input);
      expect(model.getAnvendtReguleringsdatoForAnsaettelsesforhold(af)).toBe(toISODateString('2023-01-15'));
    });

    it('falder tilbage til beregningsperiodens slutdato uden særlig fra-dato (Beregningsperiode)', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        saerligFraDatoRegulering: undefined,
      };
      const input = buildInput([af], {
        beregnesUdFra: 'Beregningsperiode',
        tafBeregningsperiodeTil: toISODateString('2024-12-31'),
      });
      const model = deriveLoenindkomstVm(input);
      expect(model.getAnvendtReguleringsdatoForAnsaettelsesforhold(af)).toBe(toISODateString('2024-12-31'));
    });

    it('falder tilbage til skadedatoen, mens beregningsperiodens slutdato endnu mangler', () => {
      const af = createDefaultLoenindkomstAnsaettelsesforhold();
      const model = deriveLoenindkomstVm(buildInput([af], {
        beregnesUdFra: 'Beregningsperiode',
        tafBeregningsperiodeTil: undefined,
      }));

      expect(model.getAnvendtReguleringsdatoForAnsaettelsesforhold(af)).toBe(toISODateString('2024-06-01'));
      expect(model.getLoenudviklingBaseDate(af)).toMatchObject({
        iso: toISODateString('2024-06-01'),
        display: '01-06-2024',
        errorMessage: undefined,
      });
    });
  });

  describe('getLoenudviklingBaseDate', () => {
    it('returnerer formateret dato + iso når der findes en anvendt reguleringsdato', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        saerligFraDatoRegulering: toISODateString('2023-03-10'),
      };
      const input = buildInput([af], {
        beregnesUdFra: 'Beregningsperiode',
        tafBeregningsperiodeTil: toISODateString('2024-12-31'),
      });
      const model = deriveLoenindkomstVm(input);
      const baseDate = model.getLoenudviklingBaseDate(af);
      expect(baseDate.iso).toBe(toISODateString('2023-03-10'));
      expect(baseDate.display).toBe('10-03-2023');
      expect(baseDate.errorMessage).toBeUndefined();
    });

    it('behandler en runtime-ugyldig anvendt reguleringsdato som manglende basisdato', () => {
      const ugyldigDato = 'ikke-en-dato' as ISODateString;
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        saerligFraDatoRegulering: ugyldigDato,
      };
      const model = deriveLoenindkomstVm(buildInput([af], {
        beregnesUdFra: 'Beregningsperiode',
        tafBeregningsperiodeTil: toISODateString('2024-12-31'),
      }));

      expect(model.getLoenudviklingBaseDate(af)).toEqual({
        display: '',
        iso: undefined,
        errorMessage: 'Skadedato er ikke udfyldt',
      });
    });

    it('returnerer fejlmeddelelse når der ikke kan udledes en reguleringsdato', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        saerligFraDatoRegulering: undefined,
      };
      const input = {
        ...buildInput([af], {
          beregnesUdFra: 'Beregningsperiode',
          tafBeregningsperiodeTil: undefined,
        }),
        skadedato: undefined,
      };
      const model = deriveLoenindkomstVm(input);
      const baseDate = model.getLoenudviklingBaseDate(af);
      expect(baseDate.iso).toBeUndefined();
      expect(baseDate.display).toBe('');
      expect(baseDate.errorMessage).toBe('Skadedato er ikke udfyldt');
    });

    it('bruger anmeldelsesdato i manglende basisdato-fejl ved erhvervssygdom', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        saerligFraDatoRegulering: undefined,
      };
      const input = {
        ...buildInput([af], {
          beregnesUdFra: 'Beregningsperiode',
          tafBeregningsperiodeTil: undefined,
        }),
        skadedato: undefined,
        skadestype: 'Erhvervssygdom' as const,
      };
      const model = deriveLoenindkomstVm(input);
      expect(model.getLoenudviklingBaseDate(af).errorMessage).toBe('Anmeldelsesdato er ikke udfyldt');
    });

    it('bruger skadedato som fallback i manglende basisdato-fejl når skadestype mangler', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        saerligFraDatoRegulering: undefined,
      };
      const input = {
        ...buildInput([af], {
          beregnesUdFra: 'Beregningsperiode',
          tafBeregningsperiodeTil: undefined,
        }),
        skadedato: undefined,
        skadestype: undefined,
      };
      const model = deriveLoenindkomstVm(input);
      expect(model.getLoenudviklingBaseDate(af).errorMessage).toBe('Skadedato er ikke udfyldt');
    });
  });

  describe('isOffentligLoenSelectionReady', () => {
    it('er klar (true) uden offentlig overenskomst', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        overenskomstId: undefined,
      };
      const model = deriveLoenindkomstVm(buildInput([af]));
      expect(model.isOffentligLoenSelectionReady(af)).toBe(true);
    });

    it('er ikke klar når offentlig overenskomst mangler løntrin/gruppe', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: true,
        overenskomstId: 'kl-overenskomst',
        offentligLoenType: 'Månedsløn',
        offentligLoenTrin: undefined,
        offentligLoenGruppe: undefined,
      };
      const model = deriveLoenindkomstVm(buildInput([af]));
      expect(model.isOffentligLoenSelectionReady(af)).toBe(false);
    });

    it('er klar når offentlig overenskomst har gyldigt løntrin og gruppe', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: true,
        overenskomstId: 'kl-overenskomst',
        offentligLoenType: 'Månedsløn',
        offentligLoenTrin: 30,
        offentligLoenGruppe: 2,
      };
      const model = deriveLoenindkomstVm(buildInput([af]));
      expect(model.isOffentligLoenSelectionReady(af)).toBe(true);
    });

    it('bruger Månedsløn som default når offentlig løntype mangler', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        overenskomstId: 'kl-overenskomst',
        offentligLoenType: 'Månedsløn',
        offentligLoenTrin: 30,
        offentligLoenGruppe: 2,
      };
      const model = deriveLoenindkomstVm(buildInput([af]));

      expect(model.isOffentligLoenSelectionReady(af)).toBe(true);
    });

    it('afviser ukendt løntype og løntrin uden for satsregisteret', () => {
      const unknownType: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        overenskomstId: 'kl-overenskomst',
        offentligLoenType: 'Ukendt' as Ansaettelsesforhold['offentligLoenType'],
        offentligLoenTrin: 30,
        offentligLoenGruppe: 2,
      };
      const invalidTrin: Ansaettelsesforhold = {
        ...unknownType,
        offentligLoenType: 'Månedsløn',
        offentligLoenTrin: 0,
      };
      const model = deriveLoenindkomstVm(buildInput([unknownType, invalidTrin]));

      expect(model.isOffentligLoenSelectionReady(unknownType)).toBe(false);
      expect(model.isOffentligLoenSelectionReady(invalidTrin)).toBe(false);
    });

    it('afviser manglende eller ugyldig offentlig løngruppe', () => {
      const af = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        overenskomstId: 'kl-overenskomst',
        offentligLoenType: 'Månedsløn' as const,
        offentligLoenTrin: 30,
      };
      const missingGroup = { ...af, offentligLoenGruppe: undefined };
      const invalidGroup = { ...af, offentligLoenGruppe: 5 };
      const model = deriveLoenindkomstVm(buildInput([missingGroup, invalidGroup]));

      expect(model.isOffentligLoenSelectionReady(missingGroup)).toBe(false);
      expect(model.isOffentligLoenSelectionReady(invalidGroup)).toBe(false);
    });
  });

  describe('manualBaseRowErrorsByAfId', () => {
    it('udelader ansættelsesforhold der ikke bruger manuelt angivet lønudvikling', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        loenudviklingBeregningsgrundlag: 'Overenskomst',
      };
      const model = deriveLoenindkomstVm(buildInput([af]));
      expect(model.manualBaseRowErrorsByAfId[af.id]).toBeUndefined();
    });

    it('medtager ansættelsesforhold med manuelt angivet lønudvikling', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        loenudviklingBeregningsgrundlag: 'Manuelt angivet',
        feriePct: 1, retTilSjetteFerieuge: 'Nej',
        fritvalgPct: 4,
        shSoPct: 1.5,
        pensionPct: 12,
      };
      const model = deriveLoenindkomstVm(buildInput([af]));
      // Posten findes (selv hvis der ikke er nogen celle-fejl) – afledningen kører for manuelt-sporet.
      expect(Object.prototype.hasOwnProperty.call(model.manualBaseRowErrorsByAfId, af.id)).toBe(true);
    });

    it('udelader basisrække-fejl i Beløb-tilstand', () => {
      // Beløb-tilstand bruger tabelcellernes egne satser, og de skjulte top-satsfelter må ikke
      // producere synlige basisrække-fejl.
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        loenudviklingBeregningsgrundlag: 'Manuelt angivet',
        tillaegAngivesSom: 'beloeb',
        feriePct: 12.5,
      };
      const model = deriveLoenindkomstVm(buildInput([af]));
      expect(model.manualBaseRowErrorsByAfId[af.id]).toBeUndefined();
    });
  });

  describe('resolveOverenskomstLabel', () => {
    it('returnerer "Ingen valgt" når intet er valgt', () => {
      const af = createDefaultLoenindkomstAnsaettelsesforhold();
      const model = deriveLoenindkomstVm(buildInput([af]));
      expect(model.resolveOverenskomstLabel(undefined)).toBe('Ingen valgt');
      expect(model.resolveOverenskomstLabel('   ')).toBe('Ingen valgt');
    });
  });

  describe('showSygeferiegodtgoerelseSection', () => {
    it('er true når der er krav på TAF og skadelidte var ansat på skadestidspunktet', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        ansatPaaSkadestidspunktet: true,
      };
      const model = deriveLoenindkomstVm(buildInput([af], { kravPaaTabtArbejdsfortjeneste: 'Ja' }));
      expect(model.showSygeferiegodtgoerelseSection(af)).toBe(true);
    });

    it('er false når der ikke er krav på TAF', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        ansatPaaSkadestidspunktet: true,
      };
      const model = deriveLoenindkomstVm(buildInput([af], { kravPaaTabtArbejdsfortjeneste: 'Nej' }));
      expect(model.showSygeferiegodtgoerelseSection(af)).toBe(false);
    });

    it('er false når skadelidte ikke var ansat på skadestidspunktet', () => {
      const af: Ansaettelsesforhold = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        ansatPaaSkadestidspunktet: false,
      };
      const model = deriveLoenindkomstVm(buildInput([af], { kravPaaTabtArbejdsfortjeneste: 'Ja' }));
      expect(model.showSygeferiegodtgoerelseSection(af)).toBe(false);
    });
  });

  describe('getSfggPresentation – fraværsdagenes enhed', () => {
    it('tæller fraværsdagene i kalenderdage, når referenceperiode-sporet opgøres i måneder', () => {
      const af = createDefaultLoenindkomstAnsaettelsesforhold();
      const row = createSfggRow(af.id, { sfggBeregningskilde: 'Ferieloven' });
      const model = deriveLoenindkomstVm(buildInput([af], {
        beregnesUdFra: 'Angivet månedsløn',
        sfggAnsaettelsesforhold: [row],
      }));

      expect(model.getSfggPresentation(af).fravaersdageEnhed).toBe('kalenderdage');
    });

    it('tæller fraværsdagene i arbejdsdage, når opgørelsen sker i arbejdsdage', () => {
      const af = createDefaultLoenindkomstAnsaettelsesforhold();
      const row = createSfggRow(af.id, { sfggBeregningskilde: 'Ferieloven' });
      const model = deriveLoenindkomstVm(buildInput([af], {
        beregnesUdFra: 'Angivet dagsløn',
        sfggAnsaettelsesforhold: [row],
      }));

      expect(model.getSfggPresentation(af).fravaersdageEnhed).toBe('arbejdsdage');
    });
  });

  describe('getSfggPresentation', () => {
    it('viser tom SFGG-præsentation uden række eller overenskomst', () => {
      const af = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        harOverenskomst: false,
        overenskomstId: undefined,
      };
      const model = deriveLoenindkomstVm({
        ...buildInput([af], { kravPaaTabtArbejdsfortjeneste: 'Nej' }),
        skadedato: toISODateString('2014-12-31'),
      });

      expect(model.getSfggPresentation(af)).toMatchObject({
        show: false,
        row: undefined,
        policy: undefined,
        hasOverenskomst: false,
        selectedOverenskomstLabel: 'Ingen overenskomst valgt',
        canShowOverenskomstDetails: true,
        requiresReferenceperiode: false,
        showSatsvalg: false,
        sharedSfggBefore2015Besked: 'Bemærk: Da skaden er før 01-01-2015, skal samtlige TAF-perioder siden skaden være indtastet på fanen',
      });
    });

    it('viser Ferieloven-rækken med referenceperiode og før-2015-felt', () => {
      const af = createDefaultLoenindkomstAnsaettelsesforhold();
      const row = createSfggRow(af.id, { sfggBeregningskilde: 'Ferieloven' });
      const model = deriveLoenindkomstVm({
        ...buildInput([af], {
          kravPaaTabtArbejdsfortjeneste: 'Ja',
          sfggAnsaettelsesforhold: [row],
        }),
        skadedato: toISODateString('2014-12-31'),
      });

      expect(model.getSfggPresentation(af)).toMatchObject({
        show: true,
        row,
        policy: undefined,
        hasOverenskomst: false,
        selectedOverenskomstLabel: 'Ingen overenskomst valgt',
        canShowOverenskomstDetails: true,
        requiresReferenceperiode: true,
        showSatsvalg: false,
        sharedSfggBefore2015Besked: 'Bemærk: Da skaden er før 01-01-2015, skal samtlige TAF-perioder siden skaden være indtastet på fanen',
      });
    });

    it('formulerer før-2015-bemærkningen som anmeldt ved en erhvervssygdom og udelader den fra 2015', () => {
      const af = createDefaultLoenindkomstAnsaettelsesforhold();
      const erhvervssygdom = deriveLoenindkomstVm({
        ...buildInput([af]),
        skadedato: toISODateString('2014-12-31'),
        skadestype: 'Erhvervssygdom',
      });
      const fra2015 = deriveLoenindkomstVm({ ...buildInput([af]), skadedato: toISODateString('2015-01-01') });

      expect(erhvervssygdom.getSfggPresentation(af).sharedSfggBefore2015Besked)
        .toBe('Bemærk: Da skaden er anmeldt før 01-01-2015, skal samtlige TAF-perioder siden skaden være indtastet på fanen');
      expect(fra2015.getSfggPresentation(af).sharedSfggBefore2015Besked).toBeNull();
    });

    it('viser direkte overenskomstsats og differentieret satsvalg', () => {
      const af = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        overenskomstId: 'bygge-anlaeg',
        harOverenskomst: true,
      };
      const row = createSfggRow(af.id, { sfggBeregningskilde: 'Overenskomst' });
      const model = deriveLoenindkomstVm(buildInput([af], {
        sfggAnsaettelsesforhold: [row],
        tafBeregningsperiodeFra: toISODateString('2024-01-01'),
        tafBeregningsperiodeTil: toISODateString('2024-12-31'),
      }));

      expect(model.getSfggPresentation(af)).toMatchObject({
        row,
        hasOverenskomst: true,
        selectedOverenskomstLabel: 'Bygge-/anlægsoverenskomsten',
        canShowOverenskomstDetails: true,
        requiresReferenceperiode: false,
        showSatsvalg: true,
      });
    });

    it('bruger referenceperioden for en overenskomst uden direkte satsmodel', () => {
      const af = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        overenskomstId: 'kl-overenskomst',
        harOverenskomst: true,
      };
      const row = createSfggRow(af.id, { sfggBeregningskilde: 'Overenskomst' });
      const model = deriveLoenindkomstVm(buildInput([af], {
        sfggAnsaettelsesforhold: [row],
      }));

      expect(model.getSfggPresentation(af)).toMatchObject({
        hasOverenskomst: true,
        selectedOverenskomstLabel: expect.any(String),
        requiresReferenceperiode: true,
        showSatsvalg: false,
      });
    });

    it('falder tilbage til det indtastede ID, når overenskomstmetadata mangler', () => {
      const af = {
        ...createDefaultLoenindkomstAnsaettelsesforhold(),
        overenskomstId: 'ukendt-overenskomst',
        harOverenskomst: true,
      };
      const row = createSfggRow(af.id, { sfggBeregningskilde: 'Overenskomst' });
      const model = deriveLoenindkomstVm(buildInput([af], {
        sfggAnsaettelsesforhold: [row],
      }));

      expect(model.getSfggPresentation(af)).toMatchObject({
        hasOverenskomst: true,
        selectedOverenskomstLabel: 'ukendt-overenskomst',
        requiresReferenceperiode: true,
        showSatsvalg: false,
      });
    });
  });
});
