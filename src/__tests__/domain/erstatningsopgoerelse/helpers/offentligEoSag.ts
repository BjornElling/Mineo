/** En hel opgørelse med én offentligt ansat, regnet gennem den samme projektion som siden og dokumenterne bruger. */
import { buildErstatningsopgoerelseReaderProjection } from '../../../../domain/erstatningsopgoerelse/erstatningsopgoerelseReaderProjection';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { calculateLoenindkomstRowDerived } from '../../../../domain/erstatningsopgoerelse/helpers/loenindkomstRowDerived';
import { collectAllEoRows } from '../../../../domain/eoRowEvaluation/eoRowAggregator';
import { getProductionInputCatalog } from '../../../../inputCore/catalog/productionCatalog';
import { createEvaluationSourceToken, createInputRevision, createSettingsRevision } from '../../../../inputCore/evaluationSource';
import { createInputEvaluation } from '../../../../inputCore/inputReader';
import type {
  PersistedErstatningsopgoerelseValues,
  PersistedLoenindkomstAnsaettelsesforhold,
} from '../../../../schemas/formSchemas';
import { toISODateString, type ISODateString } from '../../../../types/branded';

const iso = toISODateString;
const amount = (value: number) => ({ kind: 'number' as const, value });
const catalog = getProductionInputCatalog();

export type Tilstand = 'uarbejdsdygtig' | 'delvist-uarbejdsdygtig';
type Raekke = PersistedLoenindkomstAnsaettelsesforhold['indtaegtsoplysningerTableData'][number];

/** «Pensionsgivende løn» og «Ikke-pensionsgivende løn» for måneden `'2024-05'`. */
export const maanedsraekke = (maaned: string, loen: number, ikkePensionsgivende?: number): Raekke => ({
  id: `raekke-${maaned}`,
  col0_maaned: String(Number(maaned.slice(5, 7))),
  col1_maaned: maaned.slice(0, 4),
  col0_uge: '', col1_uge: '', col0_dag: undefined, col1_dag: undefined,
  col2: amount(loen),
  col3: undefined,
  col4: ikkePensionsgivende === undefined ? undefined : amount(ikkePensionsgivende),
  col5: undefined,
});

export const datoraekke = (fra: string, til: string, loen: number): Raekke => ({
  ...maanedsraekke(fra.slice(0, 7), loen), id: `raekke-${fra}`, col0_maaned: '', col1_maaned: '', col0_dag: iso(fra), col1_dag: iso(til),
});

export const naesteMaaned = (maaned: string): string => {
  const [aar, nr] = maaned.split('-').map(Number) as [number, number];
  return nr === 12 ? `${aar + 1}-01` : `${aar}-${String(nr + 1).padStart(2, '0')}`;
};
export const sidsteDag = (maaned: string): ISODateString =>
  iso(new Date(Date.UTC(Number(maaned.slice(0, 4)), Number(maaned.slice(5, 7)), 0)).toISOString().slice(0, 10));

export type OffentligSag = Readonly<{
  af: Partial<PersistedLoenindkomstAnsaettelsesforhold>;
  /** Beregningsperiodens første og sidste måned. */
  beregningsperiode: readonly [string, string];
  taf: readonly Readonly<{ fra: string; til: string; tilstand: Tilstand }>[];
  eo?: Partial<PersistedErstatningsopgoerelseValues>;
}>;

export const lavOffentligEo = ({ af, beregningsperiode, taf, eo }: OffentligSag): PersistedErstatningsopgoerelseValues => {
  const initial = createErstatningsopgoerelseInitialValues();
  const { storeBededagPct: _afledt, ...standard } = { ...createDefaultLoenindkomstAnsaettelsesforhold(), storeBededagPct: undefined };
  const foerste = taf[0];
  const sidste = taf.at(-1);
  return {
    ...initial,
    eoNummer: '1',
    tafArbejdsstatus: 'Uarbejdsdygtig',
    kravPaaTabtArbejdsfortjeneste: 'Ja',
    kravPaaSvieSmerteGodtgoerelse: 'Nej',
    kravPaaOevrigeErstatningskrav: 'Nej',
    vedroererPeriodeFra: foerste && iso(foerste.fra),
    vedroererPeriodeTil: sidste && iso(sidste.til),
    opgørelseLavetDen: iso('2028-06-15'),
    beregnesUdFra: 'Beregningsperiode',
    tafBeregningsperiodeFra: iso(`${beregningsperiode[0]}-01`),
    tafBeregningsperiodeTil: sidsteDag(beregningsperiode[1]),
    tafPerioder: taf.map((periode, index) => ({ id: `t${index}`, fra: iso(periode.fra), til: iso(periode.til), tilstand: periode.tilstand })),
    sfggAnsaettelsesforhold: [{
      ansaettelsesforholdId: 'af-1', sfggBeregningskilde: 'Ingen', sfggManuelDagssats: undefined, sfggManuelBeloebIHenholdTil: undefined,
      sfggManuelFoerstEfterSygeloen: 'Nej', sfggReferenceperiodeFra: undefined, sfggReferenceperiodeTil: undefined,
      sfggReferenceperiodeFravaersdageUdenLoen: 0, sfggSatsvalg: undefined, sfggAlleredeBetaltBeloeb: undefined,
    }],
    loenindkomstAnsaettelsesforhold: [{
      ...standard,
      id: 'af-1',
      navnPaaArbejdssted: 'Skolen',
      harOverenskomst: true,
      fuldLoenUnderFerie: 'Ja',
      loenPaaHelligdage: 'Almindelig løn',
      loenudviklingBeregningsgrundlag: 'Ingen',
      indtaegtsoplysningerTableData: [],
      ...af,
    }],
    ...eo,
  };
};

export const regnOffentligEo = (eo: PersistedErstatningsopgoerelseValues) => {
  const skadedato = eo.tafPerioder[0]?.fra ?? iso('2024-01-01');
  const input = catalog.validateSettledInput({
    sections: {
      stamdata: {
        journalnr: 'J', advokat: 'A', sagsbehandler: 'S', skadelidte: 'T', skadestype: 'Arbejdsulykke',
        skadedato, skadelidteFodselsdato: iso('1980-01-01'),
      },
      satser: null, aarsloen: null, faellesAarsloen: null, renteberegning: null, varigemen: null, forsoergertab: null,
      erhvervsevnetab: null, erstatningsopgoerelse: eo,
    },
    rejectedInputs: {},
  } as unknown as Parameters<typeof catalog.validateSettledInput>[0]);
  const evaluation = createInputEvaluation({
    input, catalog, sourceToken: createEvaluationSourceToken(createInputRevision(1), createSettingsRevision(1)),
  });
  const projektion = buildErstatningsopgoerelseReaderProjection(evaluation.reader, { revision: 'test' });
  const { snapshot, eoValues } = projektion;
  const raekker = collectAllEoRows(
    projektion.stamdataValues, projektion.stamdataErrors, eoValues, projektion.eoErrors, {}, undefined,
    snapshot.data?.canonicalOutput, snapshot.data?.pdfModel,
  );
  const af = eoValues.loenindkomstAnsaettelsesforhold[0];
  if (af === undefined) throw new Error('Sagen har intet ansættelsesforhold');
  return {
    evaluation,
    projektion,
    snapshot,
    netto: snapshot.data?.engines.tafNetto,
    fejl: raekker.errors.map((raekke) => String(raekke.summaryText ?? raekke.message ?? raekke.displayValue)),
    /** Lønnen med tillæg og pension før skaden, som opgørelsen regner den. */
    foerLoenKr: (snapshot.data?.engines.tafNetto.indkomstSkadestidspunkt?.arbejdssteder[0]?.breakdown.samletOre ?? Number.NaN) / 100,
    /** Rækkernes «Samlet», som siden viser dem. */
    visteRaekker: af.indtaegtsoplysningerTableData.map((row) =>
      calculateLoenindkomstRowDerived({ row, ansaettelsesforhold: af, context: eoValues, skadedato }).samlet),
  };
};
