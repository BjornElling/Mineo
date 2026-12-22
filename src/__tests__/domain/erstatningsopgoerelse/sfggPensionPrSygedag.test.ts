import { createErstatningsopgoerelseInitialValues } from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { resolveSfggDageForAnsaettelser } from '../../../domain/erstatningsopgoerelse/engines/sfggBeregningsdage';
import { computeSygeferiegodtgoerelse } from '../../../domain/erstatningsopgoerelse/engines/sfggEngine';
import { STAMDATA_INITIAL_VALUES } from '../../../domain/stamdata/stamdataInitialValues';
import { toISODateString } from '../../../types/branded';
import { asSfggAmount, createSfggEmployment } from '../../utils/sfggTestSupport';

const iso = toISODateString;

describe('pension ved sygeferiegodtgørelse pr. sygedag', () => {
  const grundlag = (
    beregnesUdFra: 'Angivet månedsløn' | 'Beregningsperiode',
    overenskomstId = 'hk-kl-administration-it',
  ) => {
    const values = createErstatningsopgoerelseInitialValues();
    values.eoNummer = '2';
    values.beregnesUdFra = beregnesUdFra;
    values.angivetMaanedsloenOpreguleresFraDato = iso('2024-01-01');
    values.tafBeregningsperiodeTil = iso('2024-01-31');
    values.loenindkomstAnsaettelsesforhold = [createSfggEmployment({
      harOverenskomst: true,
      overenskomstId,
      ...(beregnesUdFra === 'Beregningsperiode' ? { feriePct: 1, retTilSjetteFerieuge: 'Nej' as const } : { feriePct: 12.5 }),
      pensionPct: undefined,
      // Overenskomsten leverer pensionen på sygedagene; brugerens satsrække gælder kun feriesatsen.
      loenindkomstSatsTableData: [],
    })];
    values.sfggAnsaettelsesforhold = [{
      ansaettelsesforholdId: 'af-1',
      sfggBeregningskilde: 'Manuelt angivet',
      sfggManuelDagssats: asSfggAmount(100),
      sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej',
      sfggReferenceperiodeFra: undefined,
      sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0,
      sfggSatsvalg: undefined,
      sfggAlleredeBetaltBeloeb: undefined,
    }];
    const sygedage = [{ fra: iso('2025-05-05'), til: iso('2025-05-16') }];
    return {
      values,
      stamdata: { ...STAMDATA_INITIAL_VALUES, skadedato: iso('2025-05-05') },
      tafRanges: sygedage,
      tafRangesSidenSkaden: sygedage,
    };
  };

  it('kræver først pension fra mandag og bruger den nye sats fra onsdag uden lønrækker', () => {
    const input = grundlag('Angivet månedsløn');
    input.stamdata.skadedato = iso('2025-05-03');
    const dage = [{ fra: iso('2025-05-03'), til: iso('2025-05-11') }];
    input.tafRanges = input.tafRangesSidenSkaden = dage;
    input.values.loenindkomstAnsaettelsesforhold = [createSfggEmployment({
      loenindkomstSatsTableData: [
        { id: 'a', dato: iso('2025-05-05'), pensionPct: 8, feriePct: 12.5, shSoPct: undefined, fritvalgPct: 7 },
        { id: 'b', dato: iso('2025-05-07'), pensionPct: 10, feriePct: 12.5, shSoPct: undefined, fritvalgPct: 7 },
        { id: 'c', dato: iso('2025-05-08'), pensionPct: 10, feriePct: 12.5, shSoPct: undefined, fritvalgPct: 9 },
      ],
    })];
    expect(resolveSfggDageForAnsaettelser(input).get('af-1')).toEqual([
      { fra: '2025-05-05', til: '2025-05-09' },
    ]);
    const result = computeSygeferiegodtgoerelse(input).perAnsaettelsesforhold[0];
    expect(result?.segments.map((segment) => [segment.antalDage, segment.agPensionPct])).toEqual([[2, 8], [3, 10]]);
    expect(result?.feriepengekravTotalOre).toBe(54600);
  });

  // Industriens overenskomst: 11 % pension fra 1. maj 2025. 10 dage x 100 kr. = 1.000 kr. + 11 % = 1.110 kr.
  it.each(['Angivet månedsløn', 'Beregningsperiode'] as const)('bruger overenskomstens pension på sygedagene (%s)', (beregnesUdFra) => {
    const result = computeSygeferiegodtgoerelse(grundlag(beregnesUdFra, 'industriens-overenskomst'));
    const segments = result.perAnsaettelsesforhold[0]?.segments ?? [];
    expect(segments.map((segment) => [segment.antalDage, segment.agPensionPct])).toEqual([[10, 11]]);
    expect(result.perAnsaettelsesforhold[0]?.feriepengekravTotalOre).toBe(111000);
  });

  it.each(['Angivet månedsløn', 'Beregningsperiode'] as const)('regner ikke pension af sygeferiegodtgørelsen for en offentligt ansat (%s)', (beregnesUdFra) => {
    const result = computeSygeferiegodtgoerelse(grundlag(beregnesUdFra));
    const segments = result.perAnsaettelsesforhold[0]?.segments ?? [];
    expect(segments.map((segment) => [segment.antalDage, segment.agPensionPct])).toEqual([[10, 0]]);
    expect(result.perAnsaettelsesforhold[0]?.feriepengekravTotalOre).toBe(100000);
  });
});
