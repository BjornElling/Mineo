import { toISODateString } from '../../../types/branded';
import { buildIndkomstSectionStatuses } from '../../../domain/eoRowEvaluation/eoRowIndkomstModel';
import { erstatningsopgoerelseValidator } from '../../../validators/erstatningsopgoerelseValidator';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { isFeriePctPaakraevet } from '../../../domain/erstatningsopgoerelse/validation/loenindkomstSatsAssessment';
import type { AmountValue } from '../../../schemas/amountExpressionSchema';
import type { ErstatningsopgoerelseValues } from '../../../schemas/formSchemas';
import { TILLAEG_ANGIVES_SOM } from '../../../types/loen';

/**
 * Regressionsværn for den KLASSE af fejl, hvor download af erstatningsopgørelsen blokeres UDEN en
 * synlig fejl i «Fejl og advarsler».
 *
 * Feriegodtgørelsen er påkrævet, når kortet har lønoplysninger i procent-tilstand – uanset reguleringsform og
 * beregningsmåde. ÉT prædikat (`isFeriePctPaakraevet`) driver både validatorens blokering og
 * række-motorens `satserSkadestidspunkt`-fejlrække. Testen beviser at de to sider ALTID er enige.
 */

const amount = (value: number): AmountValue => ({ kind: 'number', value });

type Grundlag = ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number]['loenudviklingBeregningsgrundlag'];

const buildScenario = (overrides: Readonly<{
  grundlag: Grundlag;
  beregnesUdFra?: ErstatningsopgoerelseValues['beregnesUdFra'];
  tillaegAngivesSom?: (typeof TILLAEG_ANGIVES_SOM)[keyof typeof TILLAEG_ANGIVES_SOM];
  feriePct?: number;
  fuldLoenUnderFerie?: 'Ja' | 'Nej';
  medLoenoplysninger?: boolean;
}>): ErstatningsopgoerelseValues => {
  const values = createErstatningsopgoerelseInitialValues();
  values.kravPaaTabtArbejdsfortjeneste = 'Ja';
  values.beregnesUdFra = overrides.beregnesUdFra ?? 'Beregningsperiode';
  values.loenindkomstAnsaettelsesforhold = [
    {
      ...createDefaultLoenindkomstAnsaettelsesforhold(), arbejdsgiver: 'Privat',
      id: 'af-1',
      loenudviklingBeregningsgrundlag: overrides.grundlag,
      overenskomstId: 'industri-og-vvs-overenskomsten',
      tillaegAngivesSom: overrides.tillaegAngivesSom ?? TILLAEG_ANGIVES_SOM.PROCENT,
      feriePct: overrides.feriePct,
      fuldLoenUnderFerie: overrides.fuldLoenUnderFerie ?? 'Ja',
      // Ved angivet løn står feriesatsen i satstabellen; ved «Beregningsperiode» læses det faste felt.
      loenindkomstSatsTableData: [{ id: 'sats-1', dato: toISODateString('2005-01-01'), feriePct: overrides.feriePct }],
      indtaegtsoplysningerTableData:
        (overrides.medLoenoplysninger ?? true)
          ? [{ id: 'row-1', col0_maaned: '1', col1_maaned: '2024', col2: amount(30000) }]
          : [],
    },
  ];
  return values;
};

const feriePctErrors = (values: ErstatningsopgoerelseValues) =>
  erstatningsopgoerelseValidator
    .validateParsed(values)
    .errors.filter((error) => (error.path ?? '').includes('feriePct') && error.severity === 'error');

/** Blokerer validatoren download pga. manglende feriegodtgørelse? */
const feriePctBlocksInValidator = (values: ErstatningsopgoerelseValues): boolean =>
  feriePctErrors(values).length > 0;

/** Viser række-motoren en tilsvarende synlig satser-fejl om feriegodtgørelse? */
const feriePctShownInRow = (values: ErstatningsopgoerelseValues): boolean =>
  buildIndkomstSectionStatuses(values).some(
    (section) => section.satsFund.some((fund) => fund.severity === 'error' && fund.field === 'feriePct')
  );

const ALLE_GRUNDLAG: readonly Grundlag[] = ['Overenskomst', 'Manuelt angivet', 'Statistik', 'KRL satstabel', 'Ingen', undefined];

describe('feriegodtgørelse: download-blokering ⟺ synlig fejl (ingen usynlig blokering)', () => {
  it.each(ALLE_GRUNDLAG)('manglende feriesats blokerer OG vises ved grundlag=%s', (grundlag) => {
    const values = buildScenario({ grundlag });

    expect(feriePctErrors(values)).toEqual([{
      path: 'loenindkomstAnsaettelsesforhold[0].feriePct',
      message: 'Ferietillæg er ikke udfyldt',
      severity: 'error',
    }]);

    const section = buildIndkomstSectionStatuses(values)[0];
    expect(section?.satsFund[0]?.severity).toBe('error');
    // «er ikke udfyldt» – IKKE en afvigelsestekst (intet er indtastet).
    expect(section?.satsFund[0]?.message).toBe('Ferietillæg er ikke udfyldt');
  });

  it.each<ErstatningsopgoerelseValues['beregnesUdFra']>(['Beregningsperiode', 'Angivet månedsløn'])(
    'kræver feriegodtgørelsen uanset beregningsmåde (%s)',
    (beregnesUdFra) => {
      const values = buildScenario({ grundlag: 'Statistik', beregnesUdFra });
      expect(feriePctBlocksInValidator(values)).toBe(true);
      expect(feriePctShownInRow(values)).toBe(true);
    }
  );

  it('kræver ikke skjult feriegodtgørelse i Beløb-tilstand', () => {
    const values = buildScenario({ grundlag: 'Overenskomst', tillaegAngivesSom: TILLAEG_ANGIVES_SOM.BELOEB });
    expect(feriePctBlocksInValidator(values)).toBe(false);
    expect(feriePctShownInRow(values)).toBe(false);
    expect(isFeriePctPaakraevet(values.loenindkomstAnsaettelsesforhold[0], values.beregnesUdFra)).toBe(false);
  });

  it('kræver ikke feriegodtgørelse uden indtastede lønoplysninger', () => {
    const values = buildScenario({ grundlag: 'Overenskomst', medLoenoplysninger: false });
    expect(feriePctBlocksInValidator(values)).toBe(false);
    expect(feriePctShownInRow(values)).toBe(false);
  });

  it.each([['Nej', 12], ['Ja', 1]] as const)('en gyldig sats (løn under ferie: %s, %s procent) hverken blokerer eller giver fejlrække', (fuldLoenUnderFerie, feriePct) => {
    const values = buildScenario({ grundlag: 'Overenskomst', feriePct, fuldLoenUnderFerie });
    expect(feriePctBlocksInValidator(values)).toBe(false);
    expect(buildIndkomstSectionStatuses(values)[0]?.satsFund).toHaveLength(0);
  });

  it('et ferietillæg over 6 % ved løn under ferie giver en gul, ikke-blokerende satsrække', () => {
    const values = buildScenario({ grundlag: 'Overenskomst', feriePct: 10 });
    expect(feriePctBlocksInValidator(values)).toBe(false);
    const section = buildIndkomstSectionStatuses(values)[0];
    expect(section?.satsFund[0]?.severity).toBe('warning');
    expect(section?.satsFund[0]?.message).toBe('Ferietillæg over 6 % er usædvanligt – kontrollér satsen');
  });

  // En udfyldt, men forkert sats spærrer gennem den røde række (`eoDocumentDownloadGate`), ikke gennem validatoren.
  it.each([12.5, 0])('en sats, der ikke kan være et ferietillæg (%s), har en rød række ved løn under ferie', (feriePct) => {
    const values = buildScenario({ grundlag: 'Overenskomst', feriePct });
    expect(feriePctShownInRow(values)).toBe(true);
  });

  it('en feriegodtgørelse over 20 % giver en ikke-blokerende advarselsrække', () => {
    const values = buildScenario({ grundlag: 'Overenskomst', feriePct: 25, fuldLoenUnderFerie: 'Nej' });
    expect(feriePctBlocksInValidator(values)).toBe(false);
    const section = buildIndkomstSectionStatuses(values)[0];
    expect(section?.satsFund[0]?.severity).toBe('warning');
    expect(section?.satsFund[0]?.message).toBe('Feriegodtgørelse over 20 % er usædvanligt – kontrollér satsen');
  });
});
