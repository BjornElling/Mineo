import { toISODateString } from '../../../types/branded';
import {
  assessLoenindkomstSatser,
  FERIE_PCT_ADVARSELSGRAENSE,
  isFeriePctPaakraevet,
} from '../../../domain/erstatningsopgoerelse/validation/loenindkomstSatsAssessment';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { TILLAEG_ANGIVES_SOM } from '../../../types/loen';
import type { ErstatningsopgoerelseValues, LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';
import { loenudviklingBeregningsgrundlagEnum, type Beregningsmetode } from '../../../schemas/formSchemas/enumSchemas';
import type { AmountValue } from '../../../schemas/amountExpressionSchema';

/**
 * ÉN sats-vurdering driver både feltmarkeringen og rækken i «Fejl og advarsler».
 *
 * Feriegodtgørelsen er påkrævet, når kortet har lønoplysninger i procent-tilstand – UANSET reguleringsform
 *. Testene måler kravet for ALLE reguleringsformer plus den tomme form, og de måler de to undtagelser:
 * Beløb-tilstand og et kort uden lønoplysninger.
 */

const amount = (value: number): AmountValue => ({ kind: 'number', value });

/** Et ansættelsesforhold med indtastede lønoplysninger – forudsætningen for, at satsen kan være påkrævet. */
const employment = (overrides: Partial<LoenindkomstAnsaettelsesforhold> = {}): LoenindkomstAnsaettelsesforhold => ({
  ...createDefaultLoenindkomstAnsaettelsesforhold(),
  tillaegAngivesSom: TILLAEG_ANGIVES_SOM.PROCENT,
  fuldLoenUnderFerie: 'Nej',
  feriePct: undefined,
  indtaegtsoplysningerTableData: [
    { id: 'row-1', col0_maaned: '1', col1_maaned: '2024', col2: amount(30_000) },
  ],
  ...overrides,
});

describe('isFeriePctPaakraevet – kravet følger kortet, ikke reguleringsformen', () => {
  it.each(loenudviklingBeregningsgrundlagEnum.options)(
    'kræver satsen ved reguleringsformen %s',
    (grundlag) => {
      expect(isFeriePctPaakraevet(employment({ loenudviklingBeregningsgrundlag: grundlag }), 'Beregningsperiode')).toBe(true);
    }
  );

  it('kræver satsen, også mens reguleringsformen er tom', () => {
    expect(isFeriePctPaakraevet(employment({ loenudviklingBeregningsgrundlag: undefined }), 'Beregningsperiode')).toBe(true);
  });

  it('kræver ikke satsen i Beløb-tilstand, hvor de skjulte satsfelter ikke er kilden', () => {
    expect(isFeriePctPaakraevet(employment({ tillaegAngivesSom: TILLAEG_ANGIVES_SOM.BELOEB }), 'Beregningsperiode')).toBe(false);
  });

  it('kræver ikke satsen uden indtastede lønoplysninger', () => {
    expect(isFeriePctPaakraevet(employment({ indtaegtsoplysningerTableData: [] }), 'Beregningsperiode')).toBe(false);
  });

  it('kræver ikke satsen, når lønoplysningsrækkerne mangler ved runtime', () => {
    expect(isFeriePctPaakraevet(employment({ indtaegtsoplysningerTableData: undefined }), 'Beregningsperiode')).toBe(false);
  });
});

const TAF_PERIODE = { id: 't1', fra: toISODateString('2024-01-01'), til: toISODateString('2024-12-31') };
const sagMed = (beregnesUdFra: Beregningsmetode, tafPerioder: ErstatningsopgoerelseValues['tafPerioder']) => ({
  beregnesUdFra,
  sag: { ...createErstatningsopgoerelseInitialValues(), beregnesUdFra, tafPerioder },
});
const BP = sagMed('Beregningsperiode', []);
const ANGIVET = sagMed('Angivet månedsløn', [{ ...TAF_PERIODE, tilstand: 'uarbejdsdygtig' }]);

describe('assessLoenindkomstSatser', () => {
  it.each(loenudviklingBeregningsgrundlagEnum.options)(
    'melder en tom feriegodtgørelse som manglende og blokerende ved %s',
    (grundlag) => {
      const findings = assessLoenindkomstSatser(employment({ loenudviklingBeregningsgrundlag: grundlag }), BP);
      expect(findings).toEqual([{
        field: 'feriePct',
        label: 'Feriegodtgørelse',
        kind: 'missing',
        severity: 'error',
        message: 'Feriegodtgørelse er ikke udfyldt',
      }]);
    }
  );

  it('melder intet uden lønoplysninger', () => {
    expect(assessLoenindkomstSatser(employment({ indtaegtsoplysningerTableData: [] }), BP)).toEqual([]);
  });

  it('melder ikke «ikke udfyldt», når feltet allerede har sin egen feltfejl', () => {
    expect(assessLoenindkomstSatser(employment(), { ...BP, feriePctHarFeltfejl: () => true })).toEqual([]);
  });

  // Med løn under ferie er satsen et ferietillæg, som programmet omregner. Lovens mindste ferietillæg er 1 %.
  it.each([1, 1.95, 2.95, 6])('accepterer et ferietillæg på %s procent ved løn under ferie uden fund', (feriePct) => {
    expect(assessLoenindkomstSatser(employment({ feriePct, fuldLoenUnderFerie: 'Ja' }), BP)).toEqual([]);
  });

  it.each([
    [0, 'error', 'Ferietillæg på 0 % er for lavt. Ferietillægget er mindst 1 %'],
    [0.49, 'error', 'Ferietillæg på 0,49 % er for lavt. Ferietillægget er mindst 1 %'],
    [0.5, 'warning', 'Ferietillæg på 0,5 % er usædvanligt. Ferietillægget er normalt mindst 1 % – kontrollér satsen'],
    [0.99, 'warning', 'Ferietillæg på 0,99 % er usædvanligt. Ferietillægget er normalt mindst 1 % – kontrollér satsen'],
    [6.01, 'warning', 'Ferietillæg over 6 % er usædvanligt – kontrollér satsen'],
    [11.99, 'warning', 'Ferietillæg over 6 % er usædvanligt – kontrollér satsen'],
  ])('vurderer et ferietillæg på %s procent ved løn under ferie som %s', (feriePct, severity, message) => {
    const findings = assessLoenindkomstSatser(employment({ feriePct, fuldLoenUnderFerie: 'Ja' }), BP);
    expect(findings).toEqual([expect.objectContaining({ field: 'feriePct', label: 'Ferietillæg', severity, message })]);
  });

  it.each([12, 12.5, 15, 20.5])('gør en feriegodtgørelse på %s procent rød, når brugeren har løn under ferie', (feriePct) => {
    const findings = assessLoenindkomstSatser(employment({ feriePct, fuldLoenUnderFerie: 'Ja' }), BP);
    expect(findings).toEqual([expect.objectContaining({
      severity: 'error',
      message: expect.stringMatching(/er en feriegodtgørelse\. Ved løn under ferie angives ferietillægget – typisk 1 %\./),
    })]);
  });

  it('gør et ferietillæg rødt og blokerende, når brugeren har svaret Nej til fuld løn under ferie', () => {
    const findings = assessLoenindkomstSatser(employment({ feriePct: 1, fuldLoenUnderFerie: 'Nej' }), BP);
    expect(findings).toEqual([expect.objectContaining({
      kind: 'deviation',
      severity: 'error',
      message: "Ferietillæg på 1 % forudsætter løn under ferie, men 'Fuld løn under ferie' er Nej. "
        + 'Uden løn under ferie angives feriegodtgørelsen: typisk 12,5 %, eller 15 % ved ret til 6. ferieuge',
    })]);
  });

  it('læser ikke et skjult «Fuld løn under ferie»: uden beregningsperiode er et ferietillæg kun gult', () => {
    // Skjult giver readeren valget som tomværdien «Nej»; det må ikke gøre satsen rød.
    // Ved angivet løn står satsen i satstabellen.
    const findings = assessLoenindkomstSatser(employment({
      feriePct: undefined,
      fuldLoenUnderFerie: 'Nej',
      loenindkomstSatsTableData: [{ id: 'sats-1', dato: toISODateString('2024-01-01'), feriePct: 1 }],
    }), ANGIVET);
    expect(findings).toEqual([expect.objectContaining({ kind: 'unusual', severity: 'warning', satsRaekkeId: 'sats-1' })]);
  });

  it.each([12, 12.5, 15, 16.95, FERIE_PCT_ADVARSELSGRAENSE])('accepterer feriegodtgørelse på %s procent uden fund', (feriePct) => {
    expect(assessLoenindkomstSatser(employment({ feriePct }), BP)).toEqual([]);
  });

  it('giver en gul, ikke-blokerende advarsel over 20 %', () => {
    expect(FERIE_PCT_ADVARSELSGRAENSE).toBe(20);
    const findings = assessLoenindkomstSatser(employment({ feriePct: 20.5 }), BP);
    expect(findings).toEqual([{
      field: 'feriePct',
      label: 'Feriegodtgørelse',
      kind: 'unusual',
      severity: 'warning',
      message: 'Feriegodtgørelse over 20 % er usædvanligt – kontrollér satsen',
    }]);
  });

  it.each([false, true])('advarser om den høje feriesats både med og uden overenskomst (overenskomst: %s)', (harOverenskomst) => {
    const findings = assessLoenindkomstSatser(employment({ feriePct: 25, harOverenskomst, overenskomstId: harOverenskomst ? 'bygge-anlaeg' : undefined }), BP);
    expect(findings).toEqual([expect.objectContaining({ kind: 'unusual', severity: 'warning' })]);
  });

  describe('når de offentlige regler gælder', () => {
    const offentlig = (overrides: Partial<LoenindkomstAnsaettelsesforhold>) => employment({
      arbejdsgiver: 'Offentlig', offentligtOmraade: 'Kommune', fuldLoenUnderFerie: 'Ja', ...overrides,
    });

    it.each<[string, Partial<LoenindkomstAnsaettelsesforhold>, 'error' | 'warning', string]>([
      ['12 % eller mere', { feriePct: 12.5 }, 'error', '12,5 % er en feriegodtgørelse. Ved løn under ferie angives ferietillægget – se satslisten. '
        + 'Programmet omregner det selv, mens skadelidte er uarbejdsdygtig.'],
      ['1 %', { feriePct: 1 }, 'warning', 'Ferietillægget på 1 % er uden det forhøjede ferietillæg, som offentligt ansatte får – se satslisten'],
      ['under 1 %', { feriePct: 0.95 }, 'warning', 'Ferietillæg på 0,95 % er usædvanligt lavt – se satslisten'],
      ['0 %', { feriePct: 0 }, 'error', 'Ferietillæg på 0 % er for lavt – se satslisten'],
      ['uden løn under ferie', { feriePct: 1, fuldLoenUnderFerie: 'Nej' }, 'error', "Ferietillæg på 1 % forudsætter løn under ferie, men 'Fuld løn under ferie' er Nej. "
        + 'Uden løn under ferie angives feriegodtgørelsen – se satslisten'],
    ])('henviser beskeden til satslisten: %s', (_navn, overrides, severity, message) => {
      expect(assessLoenindkomstSatser(offentlig(overrides), BP)).toEqual([expect.objectContaining({ field: 'feriePct', severity, message })]);
    });

    it('godtager det forhøjede ferietillæg', () => {
      expect(assessLoenindkomstSatser(offentlig({ feriePct: 2.48 }), BP)).toEqual([]);
    });

    it('nævner ikke de private satser i satstabellen ved angivet løn', () => {
      const ved = (feriePct: number) => assessLoenindkomstSatser(offentlig({
        loenindkomstSatsTableData: [{ id: 'sats-1', dato: toISODateString('2024-01-01'), feriePct }],
      }), ANGIVET).map(({ severity, message }) => [severity, message]);
      const besked = 'satsen omregnes ikke her. Angiv den samlede feriegodtgørelse med 6. ferieuge og forhøjelse, mens skadelidte er '
        + 'uarbejdsdygtig, og ellers ferietillægget med forhøjelse';
      expect(ved(1)).toEqual([['warning', `Ferietillæg på 1 %: ${besked}. 1 % er uden forhøjelsen`]]);
      expect(ved(2.48)).toEqual([['warning', `Ferietillæg på 2,48 %: ${besked}`]]);
    });
  });

  describe('ferietillæg i satstabellen ved angivet løn', () => {
    const DELVIST = { ...TAF_PERIODE, tilstand: 'delvist-uarbejdsdygtig' } as const;
    const DELVIST_FRA_JULI = [
      { ...TAF_PERIODE, til: toISODateString('2024-06-30'), tilstand: 'uarbejdsdygtig' },
      { ...DELVIST, id: 't2', fra: toISODateString('2024-07-01') },
    ] as const;
    const fund = (sag: ReturnType<typeof sagMed>, raekker: readonly [string, number][], patch: Partial<LoenindkomstAnsaettelsesforhold> = {}) =>
      assessLoenindkomstSatser(employment({
        ...patch,
        loenindkomstSatsTableData: raekker.map(([dato, feriePct]) => ({ id: dato, dato: toISODateString(dato), feriePct })),
      }), sag).map(({ satsRaekkeId, kind }) => [satsRaekkeId, kind]);

    it('advarer kun, når skadelidte er uarbejdsdygtig i en del af den periode, rækken dækker', () => {
      expect(fund(sagMed('Angivet månedsløn', [DELVIST]), [['2024-01-01', 1]])).toEqual([]);
      expect(fund(sagMed('Angivet månedsløn', [...DELVIST_FRA_JULI]), [['2024-01-01', 1]])).toEqual([['2024-01-01', 'unusual']]);
      expect(fund(sagMed('Angivet månedsløn', [...DELVIST_FRA_JULI]), [['2024-01-01', 12.5], ['2024-07-01', 1]])).toEqual([]);
      expect(fund(sagMed('Angivet månedsløn', [...DELVIST_FRA_JULI]), [['2024-01-01', 12.5], ['2024-06-30', 1]])).toEqual([['2024-06-30', 'unusual']]);
    });

    it('advarer altid ved angivet dagsløn, hvor lønnen har feriegodtgørelse i begge tilstande', () => {
      expect(fund(sagMed('Angivet dagsløn', [DELVIST]), [['2024-01-01', 1]])).toEqual([['2024-01-01', 'unusual']]);
    });

    it('advarer stadig en offentligt ansat om et ferietillæg uden forhøjelsen', () => {
      const offentlig = { harOverenskomst: true, overenskomstId: 'kl-overenskomst' };
      expect(fund(sagMed('Angivet månedsløn', [DELVIST]), [['2024-01-01', 1]], offentlig)).toEqual([['2024-01-01', 'unusual']]);
      expect(fund(sagMed('Angivet månedsløn', [DELVIST]), [['2024-01-01', 2.48]], offentlig)).toEqual([]);
    });
  });

  it('vurderer ikke de skjulte satsfelter i Beløb-tilstand', () => {
    expect(assessLoenindkomstSatser(employment({ tillaegAngivesSom: TILLAEG_ANGIVES_SOM.BELOEB, feriePct: 5 }), BP)).toEqual([]);
    expect(assessLoenindkomstSatser(employment({ tillaegAngivesSom: TILLAEG_ANGIVES_SOM.BELOEB }), BP)).toEqual([]);
  });
});
