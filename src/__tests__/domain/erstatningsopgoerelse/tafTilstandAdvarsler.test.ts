import {
  resolveTafTilstandAdvarsler,
  type TafTilstandAdvarselEmne,
} from '../../../domain/erstatningsopgoerelse/validation/tafTilstandAdvarsler';
import {
  createDefaultLoenindkomstAnsaettelsesforhold,
  createErstatningsopgoerelseInitialValues,
} from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { serializeFieldAddress } from '../../../inputCore/fieldAddress';
import { eoTafPeriodeTilstandField } from '../../../inputCore/catalog/erstatningsopgoerelseDescriptors';
import { buildEoTaftRows } from '../../../domain/eoRowEvaluation/eoRowTaftRows';
import { EMPTY_FIELD_ISSUE_SET } from '../../../inputCore/inputIssue';
import { createEmptyStandardLoenRow } from '../../../domain/aarsloen/standardLoenRowInitialValues';
import type {
  Arbejdsstatus,
  ErstatningsopgoerelseValues,
  LoenindkomstAnsaettelsesforhold,
  OffentligeYdelserRow,
  StandardLoenTableRow,
  SvieSmertePeriodeRow,
  TafPeriodeRow,
  TafTilstand,
} from '../../../schemas/formSchemas';
import { toISODateString } from '../../../types/branded';

const iso = (value: string) => toISODateString(value);
const kr = (value: number) => ({ kind: 'number' as const, value });

const FULDT = 'uarbejdsdygtig';
const DELVIST = 'delvist-uarbejdsdygtig';

const taf = (id: string, fra: string, til: string, tilstand: TafTilstand | undefined, loseFeriedage?: number): TafPeriodeRow =>
  ({ id, fra: iso(fra), til: iso(til), tilstand, loseFeriedage });
const ydelse = (id: string, fra: string, til: string, ydelsestype: string, beloeb = 10_000): OffentligeYdelserRow =>
  ({ id, fraDato: iso(fra), tilDato: iso(til), ydelsestype, ydelse: kr(beloeb), tillaeg: undefined });
const ferie = (id: string, fra: string, til: string) => ({ id, fra: iso(fra), til: iso(til) });
const svie = (id: string, fra: string, til: string, tilstand: SvieSmertePeriodeRow['tilstand']): SvieSmertePeriodeRow =>
  ({ id, fra: iso(fra), til: iso(til), tilstand });

/** Månedslønnen for hver af de nævnte måneder i 2025. */
const maaneder = (beloeb: number, ...numre: readonly number[]): StandardLoenTableRow[] => numre.map((maaned) => ({
  ...createEmptyStandardLoenRow(`m${String(maaned)}`), col0_maaned: String(maaned), col1_maaned: '2025', col2: kr(beloeb),
}));
const dage = (id: string, fra: string, til: string, beloeb = 20_000): StandardLoenTableRow =>
  ({ ...createEmptyStandardLoenRow(id), col0_dag: iso(fra), col1_dag: iso(til), col2: kr(beloeb) });
const uger = (id: string, fra: string, til: string): StandardLoenTableRow =>
  ({ ...createEmptyStandardLoenRow(id), col0_uge: fra, col1_uge: til, col2: kr(20_000) });

const job = (patch: Partial<LoenindkomstAnsaettelsesforhold>): LoenindkomstAnsaettelsesforhold => ({
  ...createDefaultLoenindkomstAnsaettelsesforhold(),
  id: 'job', navnPaaArbejdssted: 'Netto', loenperiode: 'maaned', fuldLoenUnderFerie: 'Ja', loenPaaHelligdage: 'Almindelig løn',
  ...patch,
});

/** Opgørelse for 2025 uden svie/smerte. I måneder, medmindre `beregnesUdFra` ændres til dagsløn. */
const sag = (patch: Partial<ErstatningsopgoerelseValues>): ErstatningsopgoerelseValues => ({
  ...createErstatningsopgoerelseInitialValues(),
  kravPaaTabtArbejdsfortjeneste: 'Ja',
  kravPaaSvieSmerteGodtgoerelse: 'Nej',
  tidligereSsMax: 'Nej',
  tafArbejdsstatus: undefined,
  vedroererPeriodeFra: iso('2025-01-01'),
  vedroererPeriodeTil: iso('2025-12-31'),
  beregnesUdFra: 'Angivet månedsløn',
  ferieperioder: [],
  offentligeYdelserRows: [],
  loenindkomstAnsaettelsesforhold: [],
  svieSmertePerioder: [],
  tafPerioder: [taf('a', '2025-01-01', '2025-12-31', FULDT)],
  ...patch,
});
const DAGSLOEN = { beregnesUdFra: 'Angivet dagsløn' } as const;

const vurder = (patch: Partial<ErstatningsopgoerelseValues>) => resolveTafTilstandAdvarsler(sag(patch), { skadedatoISO: iso('2024-06-01'), erErhvervssygdom: false });
/** Tooltipteksterne som `række/emne: tekst`. */
const beskeder = (patch: Partial<ErstatningsopgoerelseValues>): readonly string[] =>
  vurder(patch).map(({ rowId, emne, cellWarnings }) => `${rowId}/${emne}: ${cellWarnings[0]!.cellMessage}`);
const emner = (patch: Partial<ErstatningsopgoerelseValues>): readonly (readonly [string, TafTilstandAdvarselEmne])[] =>
  vurder(patch).map(({ rowId, emne }) => [rowId, emne] as const);

const FERIE_VED_FULDT = 'Der er registreret ferie, mens skadelidte er angivet som uarbejdsdygtig. Kontrollér tilstanden og ferien.';
const INGEN_FERIE = 'Der er ikke registreret ferie i perioden. Skadelidte har ikke krav på erstatning under ferie, '
  + 'når uarbejdsdygtigheden er delvis.';

describe('en almindelig, korrekt sag', () => {
  it.each([['måneder', {}], ['dagsløn', DAGSLOEN]] as const)('giver ingen advarsler i %s', (_enhed, enhed) => {
    // Fuldt sygemeldt med sygeløn det første halve år, derefter opsagt og på sygedagpenge.
    expect(vurder({
      ...enhed,
      kravPaaSvieSmerteGodtgoerelse: 'Ja',
      tafArbejdsstatus: 'Uarbejdsdygtig',
      svieSmertePerioder: [svie('s', '2025-01-01', '2025-12-31', 'sygemeldt')],
      loenindkomstAnsaettelsesforhold: [job({ indtaegtsoplysningerTableData: maaneder(35_000, 1, 2, 3, 4, 5, 6) })],
      offentligeYdelserRows: [ydelse('y', '2025-07-01', '2025-12-31', 'sygedagpenge')],
    })).toEqual([]);
  });

  it('er tavs om en delvis periode med løn, flekstilskud og registreret ferie', () => {
    expect(vurder({
      ...DAGSLOEN,
      tafArbejdsstatus: 'Fleksjob',
      tafPerioder: [taf('a', '2025-01-01', '2025-12-31', DELVIST)],
      ferieperioder: [ferie('f', '2025-07-07', '2025-07-25')],
      loenindkomstAnsaettelsesforhold: [job({ ansatPaaSkadestidspunktet: false, indtaegtsoplysningerTableData: maaneder(15_000, 8, 9, 10) })],
      offentligeYdelserRows: [ydelse('y', '2025-08-01', '2025-12-31', 'flextilskud')],
    })).toEqual([]);
  });

  it('er tavs om en delvis periode uden lønindkomst', () => {
    expect(vurder({ tafPerioder: [taf('a', '2025-01-01', '2025-12-31', DELVIST)] })).toEqual([]);
  });
});

describe('offentlige ydelser under fuld uarbejdsdygtighed', () => {
  it('nævner ydelsen og dagene med planens tekst og peger på «Tilstand»', () => {
    const [advarsel, ...resten] = vurder({ offentligeYdelserRows: [ydelse('y', '2025-06-01', '2025-08-31', 'flextilskud')] });
    const besked = 'Der er registreret flekstilskud fra 01-06-2025 til 31-08-2025, men skadelidte er angivet som uarbejdsdygtig. '
      + 'Kontrollér tilstanden.';
    expect(resten).toEqual([]);
    expect(advarsel?.summaryMessage).toBe(`TAF-perioden 01-01-2025 - 31-12-2025: ${besked}`);
    expect(advarsel?.cellWarnings.map((ring) => ring.cellMessage)).toEqual([besked]);
    const tilstand = serializeFieldAddress(eoTafPeriodeTilstandField.bind('a').address);
    expect(serializeFieldAddress(advarsel!.focusField.address)).toBe(tilstand);
    expect(advarsel?.cellWarnings[0]?.cells.map((cell) => serializeFieldAddress(cell.address))).toEqual([tilstand]);
  });

  it('samler alle ydelser i én linje og kun for dagene i rækken', () => {
    expect(beskeder({
      tafPerioder: [taf('a', '2025-01-01', '2025-06-15', FULDT), taf('b', '2025-06-16', '2025-12-31', DELVIST)],
      offentligeYdelserRows: [
        ydelse('y1', '2025-04-01', '2025-04-30', 'dagpenge'),
        ydelse('y2', '2025-05-01', '2025-05-31', 'dagpenge'),
        ydelse('y3', '2025-06-01', '2025-06-30', 'kontanthjaelp'),
        // Ældre filer kan bære den viste tekst i stedet for nøglen.
        ydelse('y4', '2025-01-06', '2025-01-12', 'Ledighedsydelse'),
      ],
    })).toEqual([
      'a/offentligeYdelser: Der er registreret ledighedsydelse fra 06-01-2025 til 12-01-2025, dagpenge fra 01-04-2025 til 31-05-2025 '
      + 'og kontanthjælp fra 01-06-2025 til 15-06-2025, men skadelidte er angivet som uarbejdsdygtig. Kontrollér tilstanden.',
    ]);
  });

  it.each([
    'uddannelseshjaelp', 'revalideringsydelse', 'su', 'efterloen', 'sygedagpenge', 'midlertidigt_eet',
    'ressourceforloebsydelse', 'foertidspension', 'pension', 'andet',
  ])('advarer ikke om %s', (type) => {
    expect(vurder({ offentligeYdelserRows: [ydelse('y', '2025-06-01', '2025-08-31', type)] })).toEqual([]);
  });

  it('advarer ikke uden for de dage, der beregnes, eller uden et beløb', () => {
    expect(vurder({
      vedroererPeriodeFra: iso('2025-07-01'),
      offentligeYdelserRows: [
        ydelse('før', '2025-01-01', '2025-06-30', 'dagpenge'),
        ydelse('nul', '2025-08-01', '2025-08-31', 'dagpenge', 0),
        ydelse('tilbagebetalt', '2025-09-01', '2025-09-30', 'dagpenge', -5_000),
      ],
    })).toEqual([]);
  });

  it('er tavs uden TAF-krav og uden en valgt tilstand', () => {
    const offentligeYdelserRows = [ydelse('y', '2025-06-01', '2025-08-31', 'dagpenge')];
    expect(vurder({ kravPaaTabtArbejdsfortjeneste: 'Nej', offentligeYdelserRows })).toEqual([]);
    expect(vurder({ tafPerioder: [taf('a', '2025-01-01', '2025-12-31', undefined)], offentligeYdelserRows })).toEqual([]);
  });
});

describe('løn, der tyder på arbejde', () => {
  const loen = (patch: Partial<LoenindkomstAnsaettelsesforhold>, resten: Partial<ErstatningsopgoerelseValues> = {}) =>
    beskeder({ ...resten, loenindkomstAnsaettelsesforhold: [job(patch)] });
  const nytJob = (perioder: string): string =>
    `a/loenindkomst: Der er registreret løn ${perioder} fra et job, skadelidte ikke havde på skadestidspunktet (Netto), `
    + 'men skadelidte er angivet som uarbejdsdygtig. Kontrollér tilstanden.';
  const genoptaget = (dato: string): string =>
    `a/loenindkomst: Der er registreret løn, der begynder igen den ${dato} efter mindst en måned uden løn (Netto), `
    + 'men skadelidte er angivet som uarbejdsdygtig. Kontrollér tilstanden.';

  it('følger sagens skadestype, når tidspunktet nævnes', () => {
    const values = sag({ loenindkomstAnsaettelsesforhold: [job({ ansatPaaSkadestidspunktet: false, indtaegtsoplysningerTableData: maaneder(20_000, 8) })] });
    expect(resolveTafTilstandAdvarsler(values, { skadedatoISO: iso('2024-06-01'), erErhvervssygdom: true })[0]?.summaryMessage)
      .toContain('fra et job, skadelidte ikke havde på anmeldelsestidspunktet (Netto)');
  });

  it('advarer om et job, der ikke fandtes på skadestidspunktet – men ikke om samme løn fra det gamle job', () => {
    const indtaegtsoplysningerTableData = maaneder(20_000, 1, 2, 3);
    expect(loen({ ansatPaaSkadestidspunktet: false, indtaegtsoplysningerTableData })).toEqual([nytJob('fra 01-01-2025 til 31-03-2025')]);
    expect(loen({ ansatPaaSkadestidspunktet: true, indtaegtsoplysningerTableData })).toEqual([]);
  });

  it('advarer om løn, der begynder igen efter en hel måned uden løn, men ikke efter et kortere ophold', () => {
    expect(loen({ indtaegtsoplysningerTableData: maaneder(20_000, 1, 2, 4, 5) })).toEqual([genoptaget('01-04-2025')]);
    const medOphold = (igen: string) => loen({
      loenperiode: 'dag',
      indtaegtsoplysningerTableData: [dage('x', '2025-01-01', '2025-02-28'), dage('y', igen, '2025-06-30')],
    });
    expect(medOphold('2025-04-01')).toEqual([genoptaget('01-04-2025')]);
    expect(medOphold('2025-03-31')).toEqual([]);
  });

  it('kalder ikke sygeløn fra periodens begyndelse genoptaget, selv om der er et hul før perioden', () => {
    expect(loen(
      { indtaegtsoplysningerTableData: maaneder(20_000, 1, 6, 7) },
      { tafPerioder: [taf('a', '2025-06-01', '2025-12-31', FULDT)] },
    )).toEqual([]);
  });

  it('tæller hverken negative beløb, tomme beløb eller en række med fejl som løn', () => {
    expect(loen({ indtaegtsoplysningerTableData: [...maaneder(20_000, 1, 2), ...maaneder(-3_000, 8), ...maaneder(0, 9)] })).toEqual([]);
    expect(loen({ ansatPaaSkadestidspunktet: false, indtaegtsoplysningerTableData: maaneder(-3_000, 8) })).toEqual([]);
    // Martsrækken mangler sit år og kan være den, der lukker hullet.
    const marts = { ...createEmptyStandardLoenRow('m3'), col0_maaned: '3', col1_maaned: '1700', col2: kr(20_000) };
    expect(loen({ indtaegtsoplysningerTableData: [...maaneder(20_000, 1, 2), marts, ...maaneder(20_000, 4)] })).toEqual([]);
  });

  it('dømmer ikke en måned eller uge, der er delt af skiftet i tilstand', () => {
    const tafPerioder = [taf('a', '2025-01-01', '2025-09-15', FULDT), taf('b', '2025-09-16', '2025-12-31', DELVIST)];
    // Septemberlønnen kan være tjent efter den 16.
    expect(loen({ ansatPaaSkadestidspunktet: false, indtaegtsoplysningerTableData: maaneder(20_000, 9, 10) }, { tafPerioder })).toEqual([]);
    expect(loen({ indtaegtsoplysningerTableData: maaneder(20_000, 1, 9, 10) }, { tafPerioder })).toEqual([]);
    // August ligger helt i den fulde periode.
    expect(loen({ ansatPaaSkadestidspunktet: false, indtaegtsoplysningerTableData: maaneder(20_000, 8, 9) }, { tafPerioder }))
      .toEqual([nytJob('fra 01-08-2025 til 31-08-2025')]);
    // Uge 38 er 15.–21. september; uge 37 slutter den 14.
    const uge = (fra: string) => loen(
      { ansatPaaSkadestidspunktet: false, loenperiode: 'uge', indtaegtsoplysningerTableData: [uger('u', fra, '40/2025')] }, { tafPerioder },
    );
    expect(uge('38/2025')).toEqual([]);
    expect(uge('37/2025')).toEqual([nytJob('fra 08-09-2025 til 15-09-2025')]);
  });

  it('nævner løn fra flere job i samme linje og kun på den række, lønnen ligger i', () => {
    expect(beskeder({
      tafPerioder: [taf('a', '2025-01-01', '2025-06-30', FULDT), taf('b', '2025-07-01', '2025-12-31', FULDT)],
      loenindkomstAnsaettelsesforhold: [
        job({ id: 'gammelt', navnPaaArbejdssted: undefined, indtaegtsoplysningerTableData: maaneder(20_000, 1, 8) }),
        job({ id: 'nyt', ansatPaaSkadestidspunktet: false, indtaegtsoplysningerTableData: maaneder(20_000, 9) }),
      ],
    })).toEqual([
      'b/loenindkomst: Der er registreret løn, der begynder igen den 01-08-2025 efter mindst en måned uden løn og løn '
      + 'fra 01-09-2025 til 30-09-2025 fra et job, skadelidte ikke havde på skadestidspunktet (Netto), '
      + 'men skadelidte er angivet som uarbejdsdygtig. Kontrollér tilstanden.',
    ]);
  });
});

describe('ferie og tilstand', () => {
  const delvist = (fra: string, til: string, loseFeriedage?: number) => ({
    ...DAGSLOEN, tafPerioder: [taf('a', fra, til, DELVIST, loseFeriedage)],
  });

  it('minder om ferien i en delvis periode på mindst tre måneder, når der opgøres i arbejdsdage', () => {
    expect(beskeder(delvist('2025-01-15', '2025-04-14'))).toEqual([`a/ferie: ${INGEN_FERIE}`]);
    expect(beskeder(delvist('2025-01-15', '2025-04-13'))).toEqual([]);
    // I måneder har ferien ingen betydning for kravet.
    expect(beskeder({ ...delvist('2025-01-15', '2025-04-14'), beregnesUdFra: 'Angivet månedsløn' })).toEqual([]);
  });

  it('tier, når der er registreret ferie eller løse feriedage – men ikke ved ferie uden for perioden eller på en weekend', () => {
    const periode = delvist('2025-01-01', '2025-06-30');
    expect(emner({ ...periode, ferieperioder: [ferie('f', '2025-02-10', '2025-02-14')] })).toEqual([]);
    expect(emner(delvist('2025-01-01', '2025-06-30', 1))).toEqual([]);
    expect(emner({ ...periode, ferieperioder: [ferie('f', '2025-07-07', '2025-07-11')] })).toEqual([['a', 'ferie']]);
    expect(emner({ ...periode, ferieperioder: [ferie('f', '2025-02-15', '2025-02-16')] })).toEqual([['a', 'ferie']]);
  });

  it('ser en periode skrevet i to rækker som én og melder kun på den første', () => {
    const tafPerioder = [taf('b', '2025-03-01', '2025-04-30', DELVIST), taf('a', '2025-01-01', '2025-02-28', DELVIST)];
    expect(emner({ ...DAGSLOEN, tafPerioder })).toEqual([['a', 'ferie']]);
    expect(emner({ ...DAGSLOEN, tafPerioder, ferieperioder: [ferie('f', '2025-04-14', '2025-04-16')] })).toEqual([]);
    // Et ophold på én dag giver to perioder på under tre måneder.
    expect(emner({ ...DAGSLOEN, tafPerioder: [tafPerioder[1]!, taf('b', '2025-03-02', '2025-04-30', DELVIST)] })).toEqual([]);
  });

  it('beder om kontrol, når der er ferie, løse feriedage eller feriepenge under fuld uarbejdsdygtighed', () => {
    const ferieperioder = [ferie('f', '2025-07-07', '2025-07-25')];
    expect(beskeder({ ferieperioder })).toEqual([`a/ferie: ${FERIE_VED_FULDT}`]);
    expect(beskeder({ ...DAGSLOEN, tafPerioder: [taf('a', '2025-01-01', '2025-12-31', FULDT, 5)] })).toEqual([`a/ferie: ${FERIE_VED_FULDT}`]);
    expect(beskeder({ ferieperioder, offentligeYdelserRows: [ydelse('y', '2025-07-07', '2025-07-25', 'feriepenge')] })).toEqual([
      'a/ferie: Der er registreret ferie og feriepenge, mens skadelidte er angivet som uarbejdsdygtig. Kontrollér tilstanden og ferien.',
    ]);
  });

  it('advarer ikke om skjulte løse feriedage i måneder eller om ferie i en delvis nabo-periode', () => {
    expect(emner({ tafPerioder: [taf('a', '2025-01-01', '2025-12-31', FULDT, 5)] })).toEqual([]);
    expect(emner({
      tafPerioder: [taf('a', '2025-01-01', '2025-06-30', FULDT), taf('b', '2025-07-01', '2025-12-31', DELVIST)],
      ferieperioder: [ferie('f', '2025-07-07', '2025-07-25')],
    })).toEqual([]);
  });
});

describe('modstrid med svie/smerte', () => {
  const medSvieSmerte = (tilstand: TafTilstand, svieTilstand: SvieSmertePeriodeRow['tilstand']) => ({
    kravPaaSvieSmerteGodtgoerelse: 'Ja' as const,
    tafPerioder: [taf('a', '2025-01-01', '2025-06-30', tilstand)],
    svieSmertePerioder: [svie('s', '2025-06-01', '2025-08-31', svieTilstand)],
  });

  it('nævner de dage, hvor de to tabeller siger noget forskelligt', () => {
    expect(beskeder(medSvieSmerte(DELVIST, 'sygemeldt'))).toEqual([
      'a/svieSmerte: Under svie/smerte er skadelidte angivet som sygemeldt fra 01-06-2025 til 30-06-2025, '
      + 'men her som delvist uarbejdsdygtig. Kontrollér tilstanden.',
    ]);
    expect(beskeder(medSvieSmerte(FULDT, 'delvist-sygemeldt'))).toEqual([
      'a/svieSmerte: Under svie/smerte er skadelidte angivet som delvist sygemeldt fra 01-06-2025 til 30-06-2025, '
      + 'men her som uarbejdsdygtig. Kontrollér tilstanden.',
    ]);
  });

  it('tier, når tabellerne er enige, når der ikke er fælles dage, og når svie/smerte ikke opgøres', () => {
    expect(emner(medSvieSmerte(FULDT, 'sygemeldt'))).toEqual([]);
    expect(emner(medSvieSmerte(DELVIST, 'delvist-sygemeldt'))).toEqual([]);
    expect(emner({ ...medSvieSmerte(DELVIST, 'sygemeldt'), svieSmertePerioder: [svie('s', '2025-07-01', '2025-08-31', 'sygemeldt')] })).toEqual([]);
    expect(emner({ ...medSvieSmerte(DELVIST, 'sygemeldt'), kravPaaSvieSmerteGodtgoerelse: 'Nej' })).toEqual([]);
    expect(emner({ ...medSvieSmerte(DELVIST, 'sygemeldt'), tidligereSsMax: 'Ja' })).toEqual([]);
  });
});

describe('modstrid med «Arbejdssituation»', () => {
  const ved = (tafArbejdsstatus: Arbejdsstatus, tilstand: TafTilstand) =>
    beskeder({ tafArbejdsstatus, tafPerioder: [taf('a', '2025-01-01', '2025-12-31', tilstand)] });

  it.each([
    ['Delvist raskmeldt', FULDT, 'uarbejdsdygtig'],
    ['Fleksjob', FULDT, 'uarbejdsdygtig'],
    ['Uarbejdsdygtig', DELVIST, 'delvist uarbejdsdygtig'],
    ['Førtidspension', DELVIST, 'delvist uarbejdsdygtig'],
  ] as const)('%s passer ikke med %s', (status, tilstand, tekst) => {
    expect(ved(status, tilstand)).toEqual([
      `a/arbejdssituation: 'Arbejdssituation' er angivet som ${status}, men skadelidte er ${tekst} ved periodens udløb. Kontrollér tilstanden.`,
    ]);
    expect(ved(status, tilstand === FULDT ? DELVIST : FULDT)).toEqual([]);
  });

  it.each([
    'Revalidering', 'Fuldt arbejdsdygtig', 'Uddannelse', 'Seniorpension', 'Folkepension', 'Efterløn', 'Kontanthjælp',
  ] as const)('%s kontrolleres ikke', (status) => {
    expect([...ved(status, FULDT), ...ved(status, DELVIST)]).toEqual([]);
  });

  it('gælder kun den række, der når opgørelsens sidste dag', () => {
    const tafPerioder = [taf('a', '2025-01-01', '2025-06-30', DELVIST), taf('b', '2025-07-01', '2026-03-31', DELVIST)];
    expect(emner({ tafArbejdsstatus: 'Uarbejdsdygtig', tafPerioder })).toEqual([['b', 'arbejdssituation']]);
    expect(emner({ tafArbejdsstatus: 'Uarbejdsdygtig', tafPerioder: [taf('a', '2025-01-01', '2025-12-30', DELVIST)] })).toEqual([]);
  });
});

describe('linjerne i «Fejl og advarsler»', () => {
  it('giver én linje pr. række pr. emne med samme tekst som ringen og link til «Tilstand»', () => {
    const values = sag({
      tafArbejdsstatus: 'Fleksjob',
      offentligeYdelserRows: [ydelse('y1', '2025-06-01', '2025-08-31', 'flextilskud'), ydelse('y2', '2025-09-01', '2025-09-30', 'dagpenge')],
    });
    const rows = buildEoTaftRows(values, EMPTY_FIELD_ISSUE_SET, {
      skadedatoISO: iso('2024-06-01'), skadelidteFodselsdato: undefined, erErhvervssygdom: false,
      endeligEETBeregnetDato: undefined, midlertidigEETBeregnetDato: undefined, differencekravDato: undefined, verserendeKlageEet: false,
    }).filter((row) => row.id.startsWith('taf.tilstand.'));
    const forventet = resolveTafTilstandAdvarsler(values, { skadedatoISO: iso('2024-06-01'), erErhvervssygdom: false });
    expect(rows.map((row) => row.id)).toEqual(['taf.tilstand.offentligeYdelser.a', 'taf.tilstand.arbejdssituation.a']);
    expect(rows.map((row) => row.message)).toEqual(forventet.map((advarsel) => advarsel.summaryMessage));
    expect(rows.map((row) => row.status)).toEqual(['warning', 'warning']);
    expect(rows.map((row) => row.focusTarget)).toEqual(Array.from({ length: 2 }, () => ({
      kind: 'fieldAddress', address: eoTafPeriodeTilstandField.bind('a').address,
    })));
  });
});
