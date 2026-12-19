import { omlaegLoenindkomstSatsTabel } from '../../persistence/loenindkomstSatsTabelMigrering';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { resolveFoersteSatsRaekkeId } from '../../domain/erstatningsopgoerelse/helpers/loenindkomstSatsTabel';
import { collectLoenindkomstSatsTabelIssues } from '../../domain/erstatningsopgoerelse/helpers/loenindkomstSatsTabelIssues';
import { serializeFieldAddress } from '../../inputCore/fieldAddress';
import { eoEmploymentFields, eoLoenindkomstSatsFields } from '../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import { rejectedInputsSchema, type RejectedInputs } from '../../inputCore/settledInput';
import type {
  PersistedErstatningsopgoerelseValues,
  PersistedLoenindkomstAnsaettelsesforhold,
  StandardLoenTableRow,
} from '../../schemas/formSchemas';
import { toISODateString } from '../../types/branded';

const iso = toISODateString;

const loenRaekke = (id: string, maaned: number, aar: number): StandardLoenTableRow => ({
  id,
  col0_maaned: String(maaned),
  col1_maaned: String(aar),
  col0_uge: '',
  col1_uge: '',
  col0_dag: undefined,
  col1_dag: undefined,
  col2: { kind: 'number', value: 30000 },
  col3: undefined,
  col4: undefined,
  col5: undefined,
});

const ansaettelse = (patch: Partial<PersistedLoenindkomstAnsaettelsesforhold> = {}): PersistedLoenindkomstAnsaettelsesforhold => ({
  ...createDefaultLoenindkomstAnsaettelsesforhold(),
  id: 'af-1',
  harOverenskomst: false,
  feriePct: 12.5,
  fritvalgPct: 4,
  shSoPct: undefined,
  pensionPct: undefined,
  indtaegtsoplysningerTableData: [loenRaekke('jan', 1, 2023), loenRaekke('feb', 2, 2023)],
  ...patch,
});

const sag = (patch: Partial<PersistedErstatningsopgoerelseValues> = {}): PersistedErstatningsopgoerelseValues => {
  const { loenindkomstAnsaettelsesforhold: _runtime, ...initial } = createErstatningsopgoerelseInitialValues();
  return {
    ...initial,
    kravPaaTabtArbejdsfortjeneste: 'Ja',
    beregnesUdFra: 'Angivet månedsløn',
    angivetMaanedsloenOpreguleresFraDato: iso('2017-06-01'),
    loenindkomstAnsaettelsesforhold: [ansaettelse()],
    ...patch,
  };
};

const STAMDATA = { skadedato: iso('2017-05-01') };
const omlaeg = (eo: PersistedErstatningsopgoerelseValues, sourceVersion = '3.17', rejectedInputs?: RejectedInputs) =>
  omlaegLoenindkomstSatsTabel({ sourceVersion, erstatningsopgoerelse: eo, stamdata: STAMDATA, ...(rejectedInputs ? { rejectedInputs } : {}) });

describe('omlægning af ældre sager til satstabellen', () => {
  it('giver hvert ansættelsesforhold én række, dateret til første dag med løn, med de faste satser', () => {
    const result = omlaeg(sag()).erstatningsopgoerelse;
    const af = result.loenindkomstAnsaettelsesforhold[0]!;
    expect(af.loenindkomstSatsTableData).toEqual([{
      id: resolveFoersteSatsRaekkeId('af-1'),
      dato: iso('2023-01-01'),
      feriePct: 12.5,
      fritvalgPct: 4,
      shSoPct: undefined,
      pensionPct: undefined,
    }]);
    // De faste felter bevares; de gælder fortsat ved «Beregningsperiode».
    expect(af.feriePct).toBe(12.5);
    expect(af.fritvalgPct).toBe(4);
  });

  it('kan pr. konstruktion ikke give en besked om manglende satser', () => {
    const omlagt = omlaeg(sag()).erstatningsopgoerelse;
    const values = {
      ...omlagt,
      loenindkomstAnsaettelsesforhold: omlagt.loenindkomstAnsaettelsesforhold.map((af) => ({ ...af, storeBededagPct: 0 })),
    };
    expect(collectLoenindkomstSatsTabelIssues(values, STAMDATA)).toEqual([]);
  });

  it('opretter rækken uden dato, når der ingen løn er – der opfindes ingen dato', () => {
    const result = omlaeg(sag({ loenindkomstAnsaettelsesforhold: [ansaettelse({ indtaegtsoplysningerTableData: [] })] }));
    expect(result.erstatningsopgoerelse.loenindkomstAnsaettelsesforhold[0]!.loenindkomstSatsTableData)
      .toEqual([expect.objectContaining({ dato: undefined, feriePct: 12.5, fritvalgPct: 4 })]);
  });

  it('omlægger også Beløb-tilstand, så et senere skift til Procent viser samme satser', () => {
    const result = omlaeg(sag({ loenindkomstAnsaettelsesforhold: [ansaettelse({ tillaegAngivesSom: 'beloeb' })] }));
    expect(result.erstatningsopgoerelse.loenindkomstAnsaettelsesforhold[0]!.loenindkomstSatsTableData)
      .toEqual([expect.objectContaining({ dato: iso('2023-01-01'), feriePct: 12.5, fritvalgPct: 4 })]);
  });

  it('skriver den værdi, beregningen hidtil brugte, når en offentlig overenskomst leverede satsen på reguleringsdatoen', () => {
    // HK/KL leverer pension og fritvalg på den angivne løns dato (2023); de blev udeladt ved gem.
    const eo = sag({
      angivetMaanedsloenOpreguleresFraDato: iso('2023-01-01'),
      loenindkomstAnsaettelsesforhold: [ansaettelse({
        harOverenskomst: true,
        overenskomstId: 'hk-kl-administration-it',
        fritvalgPct: undefined,
        pensionPct: undefined,
      })],
    });
    const row = omlaeg(eo).erstatningsopgoerelse.loenindkomstAnsaettelsesforhold[0]!.loenindkomstSatsTableData[0]!;
    expect(row).toMatchObject({ fritvalgPct: 0, pensionPct: 16.68 });
  });

  it('rører hverken «Beregningsperiode» eller sager fra en version med tabellen', () => {
    const bp = sag({ beregnesUdFra: 'Beregningsperiode' });
    expect(omlaeg(bp).erstatningsopgoerelse).toBe(bp);
    const ny = sag();
    expect(omlaeg(ny, '3.18').erstatningsopgoerelse).toBe(ny);
  });

  it('slår et Store Bededag-valg fra, som hidtil var skjult og uden virkning – og bevarer et, der virkede', () => {
    const uvirksomt = omlaeg(sag({ loenindkomstAnsaettelsesforhold: [ansaettelse({
      loenPaaHelligdage: 'Almindelig løn',
      beregnStoreBededagstillaeg: true,
      loenudviklingBeregningsgrundlag: undefined,
    })] }));
    expect(uvirksomt.erstatningsopgoerelse.loenindkomstAnsaettelsesforhold[0]!.beregnStoreBededagstillaeg).toBe(false);

    const virksomt = omlaeg(sag({ loenindkomstAnsaettelsesforhold: [ansaettelse({
      loenPaaHelligdage: 'Almindelig løn',
      beregnStoreBededagstillaeg: true,
      loenudviklingBeregningsgrundlag: 'Overenskomst',
    })] }));
    expect(virksomt.erstatningsopgoerelse.loenindkomstAnsaettelsesforhold[0]!.beregnStoreBededagstillaeg).toBe(true);
  });

  it('flytter en afvist indtastning i et gammelt satsfelt til samme celle i rækken', () => {
    const gammel = serializeFieldAddress(eoEmploymentFields.pensionPct.bind('af-1').address);
    const ny = serializeFieldAddress(eoLoenindkomstSatsFields.pensionPct.bind('af-1', resolveFoersteSatsRaekkeId('af-1')).address);
    const rejected = rejectedInputsSchema.parse({ [gammel]: { raw: '12,,5', reason: 'format' } });
    const result = omlaeg(sag({ loenindkomstAnsaettelsesforhold: [ansaettelse({ pensionPct: undefined })] }), '3.17', rejected);
    expect(result.rejectedInputs).toEqual({ [ny]: { raw: '12,,5', reason: 'format' } });
    // XOR-invarianten: cellen med afvist tekst har ingen canonical værdi.
    expect(result.erstatningsopgoerelse.loenindkomstAnsaettelsesforhold[0]!.loenindkomstSatsTableData[0]!.pensionPct).toBeUndefined();
  });
});
