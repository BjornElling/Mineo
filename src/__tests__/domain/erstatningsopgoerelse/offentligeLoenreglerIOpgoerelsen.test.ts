// @vitest-environment jsdom
import { collectAllEoRows } from '../../../domain/eoRowEvaluation/eoRowAggregator';
import { createEmptyStandardLoenRow } from '../../../domain/aarsloen/standardLoenRowInitialValues';
import { EO_ANGIVET_LOEN_ID } from '../../../domain/erstatningsopgoerelse/helpers/angivetLoenHelpers';
import { resolveArbejdsgiveradvarsler } from '../../../domain/erstatningsopgoerelse/helpers/arbejdsgiverkontrol';
import { createDefaultLoenindkomstAnsaettelsesforhold, createErstatningsopgoerelseInitialValues } from '../../../domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues';
import { findManglendeLoenregelsvar } from '../../../domain/erstatningsopgoerelse/helpers/manglendeLoenregelsvar';
import {
  resolveOffentligSatsvisningForKort,
  resolveOffentligSatsvisningVedAngivetLoen,
} from '../../../domain/erstatningsopgoerelse/helpers/offentligSatsvisning';
import { resolveLoenudviklingFieldWarnings } from '../../../domain/erstatningsopgoerelse/loenudviklingFieldWarnings';
import { resolveRetTilSjetteFerieuge } from '../../../domain/erstatningsopgoerelse/helpers/retTilSjetteFerieuge';
import { buildErstatningsopgoerelseReaderProjection } from '../../../domain/erstatningsopgoerelse/erstatningsopgoerelseReaderProjection';
import { STAMDATA_INITIAL_VALUES } from '../../../domain/stamdata/stamdataInitialValues';
import { createEvaluationSourceToken, createInputEvaluation, createInputRevision, createSettingsRevision } from '../../../inputCore';
import { eoAngivetLoenFields, eoEmploymentFields } from '../../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import { getProductionInputCatalog } from '../../../inputCore/catalog/productionCatalog';
import type { ErstatningsopgoerelseValues, LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';
import { toISODateString as iso } from '../../../types/branded';
import { withSfggIngenForEmployments } from '../../utils/sfggTestSupport';

const catalog = getProductionInputCatalog();
const kr = (value: number) => ({ kind: 'number' as const, value });
const stamdata = { ...STAMDATA_INITIAL_VALUES, journalnr: '1', skadelidte: 'Test', skadestype: 'Arbejdsulykke' as const, skadelidteFodselsdato: iso('1980-01-01'), skadedato: iso('2026-07-01') };

/** Løn 40.000 i juni 2026, uarbejdsdygtig i juli 2026. */
const sag = (job: Partial<LoenindkomstAnsaettelsesforhold>, patch: Partial<ErstatningsopgoerelseValues> = {}): ErstatningsopgoerelseValues =>
  withSfggIngenForEmployments({
    ...createErstatningsopgoerelseInitialValues(),
    eoNummer: '1', opgørelseLavetDen: iso('2026-08-15'), tafArbejdsstatus: 'Uarbejdsdygtig',
    vedroererPeriodeFra: iso('2026-07-01'), vedroererPeriodeTil: iso('2026-07-31'),
    kravPaaTabtArbejdsfortjeneste: 'Ja', kravPaaSvieSmerteGodtgoerelse: 'Nej', kravPaaOevrigeErstatningskrav: 'Nej',
    beregnesUdFra: 'Beregningsperiode', tafBeregningsperiodeFra: iso('2026-06-01'), tafBeregningsperiodeTil: iso('2026-06-30'),
    tafPerioder: [{ id: 'taf', fra: iso('2026-07-01'), til: iso('2026-07-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }],
    loenindkomstAnsaettelsesforhold: [{
      ...createDefaultLoenindkomstAnsaettelsesforhold(), id: 'job', loenperiode: 'maaned', tillaegAngivesSom: 'procent', harOverenskomst: false,
      fuldLoenUnderFerie: 'Ja', loenPaaHelligdage: 'Almindelig løn', loenudviklingBeregningsgrundlag: 'Ingen',
      indtaegtsoplysningerTableData: [{ ...createEmptyStandardLoenRow('r1'), col0_maaned: '6', col1_maaned: '2026', col2: kr(40_000) }],
      ...job,
    }],
    ...patch,
  });

const project = (eo: ErstatningsopgoerelseValues) => {
  const input = catalog.validateSettledInput({
    sections: {
      stamdata, satser: null, aarsloen: null, faellesAarsloen: null, renteberegning: null, varigemen: null, forsoergertab: null,
      erstatningsopgoerelse: eo, erhvervsevnetab: null,
    },
    rejectedInputs: {},
  });
  const evaluation = createInputEvaluation({ input, catalog, sourceToken: createEvaluationSourceToken(createInputRevision(1), createSettingsRevision(1)) });
  const projection = buildErstatningsopgoerelseReaderProjection(evaluation.reader, { revision: 'r' });
  const { errors, warnings } = collectAllEoRows(
    projection.stamdataValues, projection.stamdataErrors, projection.eoValues, projection.eoErrors, {}, undefined,
    projection.snapshot.data?.canonicalOutput, projection.snapshot.data?.pdfModel,
  );
  const linjer = (rows: typeof errors) => rows.map((row) => ({
    tekst: row.summaryText ?? row.message ?? row.label,
    maal: row.focusTarget?.kind === 'fieldAddress' ? row.focusTarget.address.field : undefined,
  }));
  return { projection, reader: evaluation.reader, fejl: linjer(errors), advarsler: linjer(warnings) };
};

const HK: Partial<LoenindkomstAnsaettelsesforhold> = { navnPaaArbejdssted: 'Aarhus Kommune', harOverenskomst: true, overenskomstId: 'hk-kl-administration-it', arbejdsgiver: 'Offentlig' };
const STAT: Partial<LoenindkomstAnsaettelsesforhold> = { navnPaaArbejdssted: 'Skatteministeriet', arbejdsgiver: 'Offentlig', offentligtOmraade: 'Stat', pensionPct: 18.07 };
const PRIVAT: Partial<LoenindkomstAnsaettelsesforhold> = { navnPaaArbejdssted: 'Hansen ApS', arbejdsgiver: 'Privat', feriePct: 1, pensionPct: 10 };

describe('en korrekt sag', () => {
  it.each<[string, Partial<LoenindkomstAnsaettelsesforhold>]>([
    ['HK', HK],
    ['lærer uden et svar på «Arbejdsgiver»', { navnPaaArbejdssted: 'Aarhus Kommune', harOverenskomst: true, overenskomstId: 'laerer-overenskomsten' }],
    ['region uden overenskomst', {
      navnPaaArbejdssted: 'Region Sjælland', arbejdsgiver: 'Offentlig', offentligtOmraade: 'Region', pensionPct: 20.57, ferietillaegSatsvalg: 'rltn-ferietillaeg-standard',
    }],
    ['staten', STAT],
    ['privat uden overenskomst', PRIVAT],
    ['privat med overenskomst', { ...PRIVAT, harOverenskomst: true, overenskomstId: 'industri-og-vvs-overenskomsten', pensionPct: undefined }],
    ['offentlig med privat overenskomst', {
      ...PRIVAT, navnPaaArbejdssted: 'Aarhus Kommune', arbejdsgiver: 'Offentlig', harOverenskomst: true, overenskomstId: 'industri-og-vvs-overenskomsten', pensionPct: undefined,
    }],
  ])('%s har hverken fejl eller advarsler', (_navn, job) => {
    const { projection, fejl, advarsler } = project(sag(job));
    expect(fejl).toEqual([]);
    expect(advarsler).toEqual([]);
    expect(projection.snapshot.data).not.toBeNull();
  });
});

describe('manglende svar', () => {
  it.each<[string, Partial<LoenindkomstAnsaettelsesforhold>, string, string]>([
    ['arbejdsgiver', { feriePct: 1 }, 'arbejdsgiver', 'Arbejdsgiver er ikke valgt – vælg privat eller offentlig'],
    ['område', { arbejdsgiver: 'Offentlig', feriePct: 1 }, 'offentligtOmraade', 'Offentligt område er ikke valgt – vælg kommune, region eller stat'],
    ['pension', { ...STAT, pensionPct: undefined }, 'pensionPct',
      'Angiv arbejdsgivers pensionsbidrag – skriv 0 %, hvis der ikke er pension. Det gælder 01-06-2026 til 30-06-2026'],
    // Satslisten kan først give ferietillægget, når området er valgt. Der må ikke stå en linje mere om det.
    ['område uden ferietillæg', { arbejdsgiver: 'Offentlig' }, 'offentligtOmraade', 'Offentligt område er ikke valgt – vælg kommune, region eller stat'],
    ['ferietillæg', { ...STAT, offentligtOmraade: 'Kommune', navnPaaArbejdssted: 'Aarhus Kommune' }, 'ferietillaegSatsvalg', 'Ferietillæg er ikke valgt'],
  ])('%s spærrer med én linje, der springer til feltet', (_navn, job, maal, tekst) => {
    const { projection, fejl } = project(sag(job));
    expect(projection.snapshot.data).toBeNull();
    expect(fejl).toEqual([{ tekst: expect.stringContaining(tekst), maal }]);
  });

  it('spærrer kun, når svaret ændrer et beløb', () => {
    const uden = (job: Partial<LoenindkomstAnsaettelsesforhold>, patch?: Partial<ErstatningsopgoerelseValues>) => findManglendeLoenregelsvar(sag(job, patch));
    expect(uden({})).toHaveLength(1);
    expect(uden({ indtaegtsoplysningerTableData: [] })).toEqual([]);
    expect(uden({ tillaegAngivesSom: 'beloeb' })).toEqual([]);
    // Den manuelle lønudvikling regner med satser, også når tillæggene er beløb.
    expect(uden({ tillaegAngivesSom: 'beloeb', loenudviklingBeregningsgrundlag: 'Manuelt angivet' })).toHaveLength(1);
    expect(uden({}, { kravPaaTabtArbejdsfortjeneste: 'Nej' })).toEqual([]);
    expect(uden({ harOverenskomst: true, overenskomstId: 'industri-og-vvs-overenskomsten' })).toEqual([]);
  });

  it('spørger uden lønrækker, når sygeferiegodtgørelsen får pension', () => {
    const uden = (kilde: 'Manuelt angivet' | 'Ingen', pensionPct: number | undefined, job: Partial<LoenindkomstAnsaettelsesforhold> = {}) => {
      const eo = sag({
        ansatPaaSkadestidspunktet: true, indtaegtsoplysningerTableData: [],
        loenindkomstSatsTableData: [{ id: 's1', dato: iso('2026-01-01'), feriePct: 12.5, fritvalgPct: undefined, shSoPct: undefined, pensionPct }], ...job,
      }, { beregnesUdFra: 'Angivet månedsløn', maanedsloenenUdgoer: kr(45_000) });
      return findManglendeLoenregelsvar({
        ...eo, sfggAnsaettelsesforhold: eo.sfggAnsaettelsesforhold.map((row) => ({ ...row, sfggBeregningskilde: kilde })),
      }).map(({ ejerId, felt }) => [ejerId, felt]);
    };
    expect(uden('Manuelt angivet', 15)).toEqual([['job', 'arbejdsgiver']]);
    expect(uden('Manuelt angivet', 15, { arbejdsgiver: 'Offentlig' })).toEqual([['job', 'offentligtOmraade']]);
    // Uden pension, uden sygeferiegodtgørelse eller med et svar ændrer spørgsmålet intet beløb.
    expect(uden('Manuelt angivet', undefined)).toEqual([]);
    expect(uden('Ingen', 15)).toEqual([]);
    expect(uden('Manuelt angivet', 15, { arbejdsgiver: 'Privat' })).toEqual([]);
    expect(uden('Manuelt angivet', 15, { tillaegAngivesSom: 'beloeb' })).toEqual([]);
  });

  it('ved angivet løn spørges kun, når satserne i den manuelle lønudvikling læses', () => {
    const angivet = (loenudviklingBeregningsgrundlag: 'Manuelt angivet' | 'Statistik', arbejdsgiver?: 'Privat') => findManglendeLoenregelsvar(sag({}, {
      beregnesUdFra: 'Angivet månedsløn', loenindkomstAnsaettelsesforhold: [],
      eoAngivetLoenLoenudvikling: { ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling, loenudviklingBeregningsgrundlag, arbejdsgiver },
    })).map(({ ejerId, felt }) => [ejerId, felt]);
    expect(angivet('Manuelt angivet')).toEqual([[EO_ANGIVET_LOEN_ID, 'arbejdsgiver']]);
    expect(angivet('Manuelt angivet', 'Privat')).toEqual([]);
    expect(angivet('Statistik')).toEqual([]);
  });
});

describe('modstrid med «Arbejdsgiver»', () => {
  it('giver én gul linje, der springer til det første felt, og spærrer ikke', () => {
    const { projection, fejl, advarsler } = project(sag({ ...PRIVAT, navnPaaArbejdssted: 'Aarhus Kommune', pensionPct: 18 }));
    expect(fejl).toEqual([]);
    expect(advarsler).toEqual([{
      tekst: 'Arbejdsgiveren er angivet som privat, men pensionen på 18,00 % er på et offentligt niveau, og navnet «Aarhus Kommune» tyder på en offentlig '
        + 'arbejdsgiver (kommune). Kontrollér, om arbejdsgiveren er offentlig.',
      maal: 'pensionPct',
    }]);
    expect(projection.snapshot.data).not.toBeNull();
  });

  it('holder hvert ansættelsesforhold for sig', () => {
    const eo = sag({ ...PRIVAT, navnPaaArbejdssted: 'Aarhus Kommune' });
    const [foerste] = eo.loenindkomstAnsaettelsesforhold;
    if (foerste === undefined) throw new Error('forventede et ansættelsesforhold');
    const advarsler = resolveArbejdsgiveradvarsler(
      { ...eo, loenindkomstAnsaettelsesforhold: [foerste, { ...foerste, id: 'andet', navnPaaArbejdssted: 'Hansen ApS' }, { ...foerste, id: 'tredje', navnPaaArbejdssted: 'Rigshospitalet' }] },
      stamdata,
    );
    expect(advarsler.map(({ ejerId }) => ejerId)).toEqual(['job', 'tredje']);
  });

  it('en privat 6. ferieuge, der er dækket af overenskomstens sats, og en skjult ferieuge nævnes ikke', () => {
    const { advarsler } = project(sag({
      ...PRIVAT, navnPaaArbejdssted: 'Netto', harOverenskomst: true, overenskomstId: 'industri-og-vvs-overenskomsten', pensionPct: undefined, retTilSjetteFerieuge: 'Nej',
    }));
    expect(advarsler).toEqual([]);
    // Et tidligere gemt Nej hos en kommunalt timelønnet er uden virkning og skal ikke nævnes.
    expect(resolveArbejdsgiveradvarsler(sag({ ...HK, ansaettelsesform: 'Timelønnet', retTilSjetteFerieuge: 'Nej' }), stamdata)).toEqual([]);
    expect(resolveArbejdsgiveradvarsler(sag({ ...HK, retTilSjetteFerieuge: 'Nej' }), stamdata)[0]?.fund.map(({ felt }) => felt.address.field))
      .toEqual(['retTilSjetteFerieuge']);
    // Uden løn under ferie spørges der ikke om ugen.
    expect(resolveArbejdsgiveradvarsler(sag({ ...HK, fuldLoenUnderFerie: 'Nej', retTilSjetteFerieuge: 'Nej' }), stamdata)[0]?.fund.map(({ felt }) => felt.address.field))
      .toEqual(['fuldLoenUnderFerie']);
  });

  it('angivet løn: KL-lønaftaler hos en privat arbejdsgiver peger på lønudviklingen', () => {
    const angivet = (arbejdsgiver: 'Privat' | 'Offentlig') => resolveArbejdsgiveradvarsler(sag({}, {
      beregnesUdFra: 'Angivet månedsløn', maanedsloenenUdgoer: kr(30_000), loenindkomstAnsaettelsesforhold: [],
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling, arbejdsgiver, offentligtOmraade: 'Kommune', loenudviklingBeregningsgrundlag: 'KL-lønaftaler',
      },
    }), stamdata);
    expect(angivet('Privat').map(({ ejerId, fund }) => [ejerId, fund.map(({ felt }) => felt.address.field)]))
      .toEqual([[EO_ANGIVET_LOEN_ID, ['loenudviklingBeregningsgrundlag']]]);
    expect(angivet('Offentlig')).toEqual([]);
  });
});

describe('en offentligt ansats egen feriesats', () => {
  const FOR_LAVT = 'Ferietillægget på 1 % er uden det forhøjede ferietillæg, som offentligt ansatte får – se satslisten';

  it.each<[string, Partial<LoenindkomstAnsaettelsesforhold>]>([
    ['«Anden sats»', { ...HK, ferietillaegSatsvalg: 'andenSats', feriePct: 1 }],
    ['satsen er fulgt med fra «Privat»', { ...HK, feriePct: 1 }],
  ])('1 %% advarer uden at spærre: %s', (_navn, job) => {
    const { projection, fejl, advarsler } = project(sag(job));
    expect(fejl).toEqual([]);
    expect(advarsler).toEqual([{ tekst: expect.stringContaining(FOR_LAVT), maal: 'feriePct' }]);
    expect(projection.snapshot.data).not.toBeNull();
  });

  it('er tavs, når satsen kommer fra listen, selv om 1 % stadig er gemt', () => {
    expect(project(sag({ ...HK, ferietillaegSatsvalg: 'ferietillaeg-standard', feriePct: 1 })).advarsler).toEqual([]);
  });

  it('over 25 % henviser beskeden også til satslisten', () => {
    const { fejl } = project(sag({ ...HK, ferietillaegSatsvalg: 'andenSats', feriePct: 26 }));
    expect(fejl).toEqual([{ tekst: expect.stringContaining('ferietillægget – se satslisten.'), maal: 'feriePct' }]);
  });

  it('angivet løn: advarer på feltet og i «Fejl og advarsler»', () => {
    const angivet = (feriePct: number, patch: Partial<ErstatningsopgoerelseValues['eoAngivetLoenLoenudvikling']> = {}) => sag({}, {
      beregnesUdFra: 'Angivet månedsløn', maanedsloenenUdgoer: kr(30_000), angivetMaanedsloenOpreguleresFraDato: iso('2026-06-01'), loenindkomstAnsaettelsesforhold: [],
      eoAngivetLoenLoenudvikling: {
        ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling, arbejdsgiver: 'Offentlig',
        loenudviklingBeregningsgrundlag: 'Overenskomst', overenskomstId: 'hk-kl-administration-it', ferietillaegSatsvalg: 'andenSats', feriePct, ...patch,
      },
    });
    const ringe = (eo: ErstatningsopgoerelseValues) =>
      [...resolveLoenudviklingFieldWarnings(eo, stamdata, 0).values()].map(({ message }) => message);
    const linjer = (eo: ErstatningsopgoerelseValues) => project(eo).advarsler.filter(({ maal }) => maal === 'feriePct');
    expect(ringe(angivet(1))).toContain(FOR_LAVT);
    expect(linjer(angivet(1))).toEqual([{ tekst: FOR_LAVT, maal: 'feriePct' }]);
    for (const eo of [angivet(2.48), angivet(1, { ferietillaegSatsvalg: 'ferietillaeg-standard' })]) {
      expect(ringe(eo)).not.toContain(FOR_LAVT);
      expect(linjer(eo)).toEqual([]);
    }
  });
});

describe('6. ferieuge for statens timelønnede', () => {
  const timeloennet = (retTilSjetteFerieuge: 'Ja' | 'Nej' | undefined) => sag({ ...STAT, ansaettelsesform: 'Timelønnet', retTilSjetteFerieuge });
  const samletLoen = (eo: ErstatningsopgoerelseValues) => {
    const { data } = project(eo).projection.snapshot;
    if (data === null) throw new Error('forventede et resultat');
    return data.pdfModel.tabtArbejdsfortjeneste;
  };

  it('feltet og beregningen har samme udgangspunkt: Nej', () => {
    const uden = timeloennet(undefined);
    expect(resolveRetTilSjetteFerieuge(uden.loenindkomstAnsaettelsesforhold[0]!)).toBe('Nej');
    expect(samletLoen(uden)).toEqual(samletLoen(timeloennet('Nej')));
    expect(samletLoen(uden)).not.toEqual(samletLoen(timeloennet('Ja')));
  });

  it('andre offentligt ansatte begynder med Ja', () => {
    const vist = (job: Partial<LoenindkomstAnsaettelsesforhold>) => resolveRetTilSjetteFerieuge(sag(job).loenindkomstAnsaettelsesforhold[0]!);
    expect(vist(STAT)).toBe('Ja');
    expect(vist({ ...STAT, offentligtOmraade: 'Kommune' })).toBe('Ja');
    // Timelønnede i kommuner har altid ret, så et gemt Nej gælder ikke.
    expect(vist({ ...STAT, offentligtOmraade: 'Kommune', ansaettelsesform: 'Timelønnet', retTilSjetteFerieuge: 'Nej' })).toBe('Ja');
  });
});

describe('satsfelterne på kortet og ved angivet løn', () => {
  it('vises med beregningsperiodens satser, ikke i satstabellen ved angivet løn og ikke med tillæg i beløb', () => {
    const vis = (eo: ErstatningsopgoerelseValues) => resolveOffentligSatsvisningForKort(eo, stamdata, eo.loenindkomstAnsaettelsesforhold[0]!, iso('2026-06-30'));
    const satser = (eo: ErstatningsopgoerelseValues) => vis(eo)?.oversigt?.afsnit.map(({ raekker }) => raekker.map(({ sats }) => sats));
    // Skadelidte er kun uarbejdsdygtig, så det er den lønpakke, rækkerne er regnet med.
    expect(satser(sag(HK))).toEqual([['17,00 %', '15,00 %', '1,48 %']]);
    expect(satser(sag(HK, { vedroererPeriodeTil: iso('2026-08-31'), tafPerioder: [
      { id: 'a', fra: iso('2026-07-01'), til: iso('2026-07-31'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined },
      { id: 'b', fra: iso('2026-08-01'), til: iso('2026-08-31'), tilstand: 'delvist-uarbejdsdygtig', loseFeriedage: undefined },
    ] }))).toEqual([['17,00 %', '15,00 %', '1,48 %'], ['17,00 %', '2,48 %']]);
    expect(vis(sag({ ...HK, tillaegAngivesSom: 'beloeb' }))).toBeUndefined();
    expect(vis(sag(HK, { beregnesUdFra: 'Angivet månedsløn' }))).toBeUndefined();
    expect(vis(sag(PRIVAT))).toBeUndefined();
  });

  it('nævner ændringer til og med sagens sidste TAF-dag', () => {
    const eo = sag(HK, { tafPerioder: [{ id: 'taf', fra: iso('2026-07-01'), til: iso('2027-04-30'), tilstand: 'uarbejdsdygtig', loseFeriedage: undefined }], vedroererPeriodeTil: iso('2027-04-30') });
    const visning = resolveOffentligSatsvisningForKort(eo, stamdata, eo.loenindkomstAnsaettelsesforhold[0]!, iso('2026-06-30'));
    expect(visning?.satsfelter.pension).toMatchObject({ noter: ['Stiger til 18,00 % den 1. april 2027'] });
  });

  it('ved angivet løn har kun en offentlig overenskomst satsfelter', () => {
    const angivet = (patch: Partial<ErstatningsopgoerelseValues['eoAngivetLoenLoenudvikling']>) => {
      const eo = sag({}, {
        beregnesUdFra: 'Angivet månedsløn', maanedsloenenUdgoer: kr(30_000), loenindkomstAnsaettelsesforhold: [],
        eoAngivetLoenLoenudvikling: { ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling, loenudviklingBeregningsgrundlag: 'Overenskomst', ...patch },
      });
      return resolveOffentligSatsvisningVedAngivetLoen(eo, stamdata, iso('2026-06-30'))?.satsfelter;
    };
    expect(angivet({ overenskomstId: 'laerer-overenskomsten' })?.pension).toMatchObject({ slags: 'liste', vist: '50.01-laerere' });
    expect(angivet({ overenskomstId: 'industri-og-vvs-overenskomsten' })).toBeUndefined();
    expect(angivet({ loenudviklingBeregningsgrundlag: 'Manuelt angivet', arbejdsgiver: 'Offentlig', offentligtOmraade: 'Kommune' })).toBeUndefined();
  });
});

describe('skjulte valg bevares i sagen, men læses ikke', () => {
  const VALGT = { offentligtOmraade: 'Kommune', ansaettelsesform: 'Timelønnet', pensionSatsvalg: '30.11-uu-vejledere', ferietillaegSatsvalg: 'andenSats' } as const;
  const FELTER = ['offentligtOmraade', 'ansaettelsesform', 'pensionSatsvalg', 'ferietillaegSatsvalg'] as const;

  it.each<[string, Partial<LoenindkomstAnsaettelsesforhold>, readonly string[]]>([
    ['privat', { arbejdsgiver: 'Privat' }, []],
    ['offentlig uden overenskomst', { arbejdsgiver: 'Offentlig' }, ['offentligtOmraade', 'ansaettelsesform', 'ferietillaegSatsvalg']],
    ['HK', HK, ['ansaettelsesform', 'pensionSatsvalg', 'ferietillaegSatsvalg']],
    ['offentlig med privat overenskomst', { arbejdsgiver: 'Offentlig', harOverenskomst: true, overenskomstId: 'industri-og-vvs-overenskomsten' }, []],
  ])('%s', (_navn, job, relevante) => {
    const { reader } = project(sag({ ...VALGT, ...job }));
    const laeste = FELTER.filter((felt) => {
      const laest = reader.read(eoEmploymentFields[felt].bind('job') as Parameters<typeof reader.read>[0]);
      return laest.status === 'usable' && laest.value !== undefined;
    });
    expect(laeste).toEqual(relevante);
  });

  it('ved angivet løn følger området af overenskomsten, og «Statistik» læser ingen satsvalg', () => {
    const laes = (loenudviklingBeregningsgrundlag: 'Overenskomst' | 'Statistik' | 'Manuelt angivet', harValgt = true) => {
      const { reader } = project(sag({}, {
        beregnesUdFra: 'Angivet månedsløn', maanedsloenenUdgoer: kr(30_000), loenindkomstAnsaettelsesforhold: [],
        eoAngivetLoenLoenudvikling: {
          ...createErstatningsopgoerelseInitialValues().eoAngivetLoenLoenudvikling, ...VALGT, arbejdsgiver: 'Offentlig',
          overenskomstId: harValgt ? 'hk-kl-administration-it' : undefined, loenudviklingBeregningsgrundlag,
        },
      }));
      return FELTER.filter((felt) => {
        const laest = reader.read(eoAngivetLoenFields[felt].bind() as Parameters<typeof reader.read>[0]);
        return laest.status === 'usable' && laest.value !== undefined;
      });
    };
    expect(laes('Overenskomst')).toEqual(['ansaettelsesform', 'pensionSatsvalg', 'ferietillaegSatsvalg']);
    expect(laes('Overenskomst', false)).not.toContain('offentligtOmraade');
    expect(laes('Statistik')).toEqual(['offentligtOmraade']);
    expect(laes('Manuelt angivet')).toEqual(['offentligtOmraade', 'ansaettelsesform']);
  });
});
