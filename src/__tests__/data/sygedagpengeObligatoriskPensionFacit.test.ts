/**
 * Facit for obligatorisk pension (OP) af sygedagpenge – sygedagpengelovens § 67 a.
 *
 * BAGGRUND – hvorfor facit står her og ikke i beregningstabellen:
 * Satserne for OP er lovfastsat i forvejen helt frem til 2030 (LBK nr. 1221 af 2025, § 67 a), men
 * `src/data/sygedagpengeRates.ts` indeholder bevidst kun de satsår, hvor også den maksimale
 * sygedagpengesats er kendt, fordi hver række samler sats, ATP og OP for ét satsår. OP-satserne for
 * fremtidige år skal derfor IKKE ind i beregningen før sygedagpengesatsen for samme år, og de må ikke
 * fastlåses: loven kan ændres, inden årene kommer.
 *
 * De kendte satser er alligevel en værdifuld kontrol. Facit herunder fanger tre slags afvigelser, når
 * tabellen udvides år for år:
 * 1. en OP-procent, der ikke svarer til § 67 a (fx en tastefejl eller en sats lagt i det forkerte år),
 * 2. en ikrafttrædelsesdato, der ikke er årets første mandag (satsåret skifter ikke 1. januar),
 * 3. et beregningsgrundlag, der ikke er sygedagpengene efter fradrag af modtagerens eget ATP-bidrag,
 *    afrundet til hele kroner pr. uge (§ 67, stk. 2).
 *
 * Ændres loven, er det facit her, der skal rettes – sammen med kilden – så afvigelsen bliver et bevidst
 * valg og ikke en tavs ændring. Facit er alene en kontrol: intet i programmet læser den.
 *
 * Kilde: Sygedagpengeloven, LBK nr. 1221 af 2025, § 67, stk. 2, og § 67 a (Retsinformation).
 */
import {
  beregnEgetAtpBidragForTimer,
  beregnSygedagpengeForTimer,
  resolveObligatoriskPensionProcent,
  SYGEDAGPENGE_TIMER_PR_FULD_UGE,
  sygedagpengeRates,
} from '../../data/sygedagpengeRates';
import { buildSygedagpengeRowsForRange } from '../../domain/erstatningsopgoerelse/helpers/sygedagpengeInsertRows';
import { parseISODate, toISODateString } from '../../types/branded';

type OpFacit = Readonly<{ aar: number; virkningFra: string; procent: number }>;

/** § 67 a: pensionsbidrag i procent af grundlaget, med virkning fra årets første mandag. */
const OP_FACIT_67A: readonly OpFacit[] = [
  { aar: 2020, virkningFra: '2020-01-06', procent: 0.3 },
  { aar: 2021, virkningFra: '2021-01-04', procent: 0.6 },
  { aar: 2022, virkningFra: '2022-01-03', procent: 0.9 },
  { aar: 2023, virkningFra: '2023-01-02', procent: 1.2 },
  { aar: 2024, virkningFra: '2024-01-01', procent: 1.5 },
  { aar: 2025, virkningFra: '2025-01-06', procent: 1.8 },
  { aar: 2026, virkningFra: '2026-01-05', procent: 2.1 },
  { aar: 2027, virkningFra: '2027-01-04', procent: 2.4 },
  { aar: 2028, virkningFra: '2028-01-03', procent: 2.7 },
  { aar: 2029, virkningFra: '2029-01-01', procent: 3.0 },
  { aar: 2030, virkningFra: '2030-01-07', procent: 3.3 },
];

const OP_IKRAFTTRAEDELSE = '2020-01-06';

/** Årets første mandag, beregnet uafhængigt af tabellen og facit. */
const foersteMandag = (aar: number): string => {
  for (let dag = 1; dag <= 7; dag += 1) {
    const iso = `${aar}-01-0${dag}`;
    if (parseISODate(toISODateString(iso))?.getUTCDay() === 1) return iso;
  }
  throw new Error(`Ingen mandag i første uge af ${aar}`);
};

const satsaarStartendeI = (aar: number) =>
  sygedagpengeRates.filter((rate) => rate.fraDato.startsWith(`${aar}-`));

describe('OP-facit (§ 67 a) – selve facit', () => {
  it('stiger 0,3 procentpoint om året fra 0,3 % i 2020 til 3,3 % i 2030', () => {
    OP_FACIT_67A.forEach((facit, index) => {
      expect(facit.aar).toBe(2020 + index);
      expect(Math.round(facit.procent * 10)).toBe(3 * (index + 1));
    });
  });

  it('har virkning fra årets første mandag, ikke 1. januar', () => {
    for (const facit of OP_FACIT_67A) {
      expect(facit.virkningFra).toBe(foersteMandag(facit.aar));
    }
  });
});

describe('sygedagpengeRates stemmer med OP-facit (§ 67 a)', () => {
  it('har ingen OP før ordningens ikrafttræden 6. januar 2020', () => {
    for (const rate of sygedagpengeRates.filter((r) => r.fraDato < OP_IKRAFTTRAEDELSE)) {
      expect(resolveObligatoriskPensionProcent(rate)).toBe(0);
    }
  });

  it('hvert satsår i tabellen fra 2020 har facit-satsen og starter på facit-virkningsdatoen', () => {
    const fraOp = sygedagpengeRates.filter((r) => r.fraDato >= OP_IKRAFTTRAEDELSE);
    expect(fraOp.length).toBeGreaterThan(0);
    for (const rate of fraOp) {
      const aar = Number(rate.fraDato.slice(0, 4));
      const facit = OP_FACIT_67A.find((f) => f.aar === aar);
      // Et satsår efter 2030 er ikke dækket af den nuværende § 67 a: udvid facit fra lovteksten.
      expect(facit, `Intet OP-facit for satsåret ${rate.fraDato}`).toBeDefined();
      expect(rate.fraDato).toBe(toISODateString(facit!.virkningFra));
      expect(resolveObligatoriskPensionProcent(rate)).toBe(facit!.procent);
    }
  });

  it('har præcis ét satsår pr. facit-år, som tabellen allerede dækker', () => {
    const sidsteAar = Number(sygedagpengeRates[sygedagpengeRates.length - 1]!.fraDato.slice(0, 4));
    for (const facit of OP_FACIT_67A.filter((f) => f.aar <= sidsteAar)) {
      expect(satsaarStartendeI(facit.aar)).toHaveLength(1);
    }
  });
});

describe('OP-beregningsgrundlag (§ 67, stk. 2) for det senest kendte satsår', () => {
  it('beregner OP af sygedagpenge minus eget ATP, afrundet pr. uge – ikke af bruttosygedagpengene', () => {
    const sidste = sygedagpengeRates[sygedagpengeRates.length - 1]!;
    const facit = OP_FACIT_67A.find((f) => sidste.fraDato.startsWith(`${f.aar}-`));
    expect(facit).toBeDefined();

    const timer = SYGEDAGPENGE_TIMER_PR_FULD_UGE;
    const ugeSygedagpenge = beregnSygedagpengeForTimer(sidste, timer);
    const egetAtp = beregnEgetAtpBidragForTimer(sidste, timer);
    const forventetOp = Math.round((facit!.procent / 100) * (ugeSygedagpenge - egetAtp));
    const forkertBruttoOp = Math.round((facit!.procent / 100) * ugeSygedagpenge);
    // Testdata skal kunne skelne det rigtige grundlag fra bruttogrundlaget, ellers beviser testen intet.
    expect(forventetOp).not.toBe(forkertBruttoOp);

    // Første hele uge i satsåret: mandag (virkningsdatoen) til fredag.
    const mandag = parseISODate(toISODateString(facit!.virkningFra))!;
    const fredag = new Date(mandag.getTime() + 4 * 86_400_000).toISOString().slice(0, 10);
    const rows = buildSygedagpengeRowsForRange(toISODateString(facit!.virkningFra), toISODateString(fredag));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tillaeg).toEqual({
      kind: 'expression',
      expression: `${egetAtp}*2+${forventetOp}`,
      value: egetAtp * 2 + forventetOp,
    });
  });

  it('skifter OP-sats præcis på virkningsdatoen: ugen før bruger forrige års sats', () => {
    const sidste = sygedagpengeRates[sygedagpengeRates.length - 1]!;
    const forrige = sygedagpengeRates[sygedagpengeRates.length - 2]!;
    const facitSidste = OP_FACIT_67A.find((f) => sidste.fraDato.startsWith(`${f.aar}-`))!;
    const facitForrige = OP_FACIT_67A.find((f) => f.aar === facitSidste.aar - 1)!;
    expect(resolveObligatoriskPensionProcent(forrige)).toBe(facitForrige.procent);
    expect(forrige.tilDato).toBe(
      toISODateString(
        new Date(parseISODate(toISODateString(facitSidste.virkningFra))!.getTime() - 86_400_000)
          .toISOString()
          .slice(0, 10)
      )
    );
  });
});
