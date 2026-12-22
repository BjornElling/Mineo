import type { AmountValue } from '../../../schemas/amountExpressionSchema';
import { createErstatningsopgoerelseInitialValues } from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { buildLoenudviklingModel } from '../../../domain/erstatningsopgoerelse/engines/loenudviklingBeregning';
import { STAMDATA_INITIAL_VALUES } from '../../../domain/stamdata/stamdataInitialValues';
import { TAF_BEREGNES_SOM } from '../../../domain/erstatningsopgoerelse/helpers/tafBeregningsenhed';
import { toISODateString } from '../../../types/branded';

const asAmount = (value: number): AmountValue => ({ kind: 'number', value });
const iso = (value: string) => toISODateString(value);

describe('Læreroverenskomstens TAF-forbruger', () => {
  it('fører statiske løn- og tillægsfacitter gennem offentlig segmentering', () => {
    const fraDato = iso('2024-04-01');
    const tilDato = iso('2025-05-31');
    const values = createErstatningsopgoerelseInitialValues();
    values.beregnesUdFra = 'Angivet månedsløn';
    values.maanedsloenenUdgoer = asAmount(30000);
    values.angivetMaanedsloenBaseretPaa = 'Testgrundlag';
    values.angivetMaanedsloenOpreguleresFraDato = fraDato;
    values.tafPerioder = [{
      id: 'td020-laerer-taf',
      fra: fraDato,
      til: tilDato,
      tilstand: 'uarbejdsdygtig',
      loseFeriedage: 0,
    }];
    values.eoAngivetLoenLoenudvikling = {
      ...values.eoAngivetLoenLoenudvikling,
      loenudviklingBeregningsgrundlag: 'Overenskomst',
      overenskomstId: 'laerer-overenskomsten',
      offentligLoenType: 'Månedsløn',
      offentligLoenTrin: 20,
      offentligLoenGruppe: 0,
      loenPaaHelligdage: 'Ingen',
      feriePct: 0,
    };

    const model = buildLoenudviklingModel(
      values,
      { ...STAMDATA_INITIAL_VALUES, skadedato: fraDato },
      TAF_BEREGNES_SOM.MAANEDER,
      null,
      { tafRanges: [{ fra: fraDato, til: tilDato }] }
    );

    // Statisk transformationsfacit: 01-04-2025 skifter Lærerens fritvalgssats, mens
    // KL-grundlønnen på trin 20 er uændret fra 01-10-2024. Forventningen er derfor
    // litteral og dækker både periodiseringen og tillægsgrenen i den faktiske TAF-forbruger.
    // Lønpakken pr. krone løn under sygemelding, med fritvalg F, pension P = 17,3 % og B = 1 + F + P/3:
    //   april 2024:      1 + 0,0138 + 0,173 + 15 % x B + (2,15 - 1) % + 0,45 % x (1 + F + P) = 1,364361
    //   fra 1. maj 2024: 1 + 0,0138 + 0,173 + 15 % x B + (2,68 - 1) %                         = 1,364320 -> 0,00 %
    //   fra april 2025:  1 + 0,0164 + 0,173 + 15 % x B + (2,68 - 1) %                         = 1,367310
    // Oktober 2024: 26.718,83 / 26.375,92 x 1,364320 / 1,364361 = 1,01297 -> 1,30 %.
    // April 2025:   26.718,83 / 26.375,92 x 1,367310 / 1,364361 = 1,01519 -> 1,52 %.
    expect(model.beregnedeSegmenter.map((segment) => ({
      fra: segment.fra,
      til: segment.til,
      deltaPct: segment.deltaPct,
      maanedsloenOre: segment.kind === 'maaneder' ? segment.maanedsloenOre : undefined,
    }))).toEqual([
      {
        fra: iso('2024-04-01'),
        til: iso('2024-04-30'),
        deltaPct: 0,
        maanedsloenOre: 3_000_000,
      },
      {
        fra: iso('2024-05-01'),
        til: iso('2024-09-30'),
        deltaPct: 0,
        maanedsloenOre: 3_000_000,
      },
      {
        fra: iso('2024-10-01'),
        til: iso('2025-03-31'),
        deltaPct: 1.3,
        maanedsloenOre: 3_000_000,
      },
      {
        fra: iso('2025-04-01'),
        til: iso('2025-05-31'),
        deltaPct: 1.52,
        maanedsloenOre: 3_000_000,
      },
    ]);
  });
});
