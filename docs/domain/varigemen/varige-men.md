# Varige mén

Fagreglerne for godtgørelse for varige mén (ASL § 18). Normative regler om méngradens grænser, advarsler,
visning i hele kroner, gates og terminologi står i `src/contracts/varigemen-contract.md`; dette dokument henviser
dertil og gentager dem ikke.

---

## Del 1 – Domænet

### Hvad beregnes?

En engangsgodtgørelse for den varige helbredsmæssige skade. Beløbet afhænger af méngraden, en lovbestemt sats
pr. méngrad, der reguleres hvert år, og skadelidtes alder på skadestidspunktet.

### Beregningen

**1. Sats.** Satsen pr. méngrad slås op på beregningsåret – året i beregningsdatoen – i `varigeMenPrGrad`
(`src/data/lovbestemteRates.ts`, 2005 og frem). Grundbeløbet ved 100 % er sats × 100. Afstanden mellem skadedato
og beregningsdato er uden betydning for opslaget (kontraktens §2.11).

**2. Beløb før aldersfradrag.** `sats × méngrad`. Méngraden er et heltal fra 1 til 120 og bruges direkte;
méngrader over 100 regnes efter samme formel (kontraktens §2.5–§2.6).

**3. Aldersfradrag.** Alderen opgøres i hele opnåede år på skadestidspunktet; en fødselsdag, der endnu ikke er
nået i skadeåret, tæller ikke.

| Alder ved skade | 1 % pr. år over 39 | 1 % pr. år over 59 | Fradrag |
|---|---|---|---|
| ≤ 39 | 0 % | 0 % | **0 %** |
| 40 | 1 % | 0 % | **1 %** |
| 59 | 20 % | 0 % | **20 %** |
| 60 | 21 % | 1 % | **22 %** |
| ≥ 69 | 30 % | 10 % | **40 %** |

Fradraget er højst 40 % og nås ved 69 år.

**4. Godtgørelse.** `beløb før fradrag × (1 − fradrag/100)`, afrundet **op** til hele kroner.

```
godtgørelse = ceil(sats × méngrad × (1 − aldersfradrag_pct / 100))
```

Kun godtgørelsen afrundes. Aldersreduktionens beløb er differencen mellem beløbet før fradrag og den oprundede
godtgørelse, så de tre viste linjer altid går op; visningen i hele kroner står i kontraktens §2.9.

### Hvornår beregnes intet?

Motoren giver intet resultat, når méngrad, beregningsdato, fødselsdato (fra stamdata) eller skadedato mangler,
når méngraden ikke ligger i 1–120, eller når beregningsåret ikke har en sats. Brugeren ser årsagen ved felterne:
méngrad uden for 1–120 og en beregningsdato før skadedatoen eller uden for satsårene er røde feltfejl, og
méngrad 1–4 giver en gul advarsel (kontraktens §2.6–§2.8).

### Eksempel

Méngrad 35 %, beregningsdato 01-06-2026, fødselsdato 15-03-1955, skadedato 20-08-2020.

- Sats pr. méngrad 2026: 11.035 kr.
- Før fradrag: 11.035 × 35 = 386.225 kr.
- Alder ved skade: 65 år → fradrag 26 % + 6 % = 32 %.
- Godtgørelse: ceil(386.225 × 0,68) = **262.633 kr.**

---

## Del 2 – Kode

| Fil | Ansvar |
|---|---|
| `src/domain/varigemen/varigeMenEngine.ts` | `computeVarigeMenEngine` – eneste indgang; satserne kommer ind som input |
| `src/domain/varigemen/varigeMenCalculations.ts` | `beregnVarigeMenGodtgoerelseWithRates`, aldersfradraget og `resolveMenSatsForBeregningsdato` |
| `src/domain/varigemen/varigeMenPolicy.ts` | `VARIGE_MEN_MAX_MENGRAD` og advarslen ved méngrad 1–4 |
| `src/domain/varigemen/varigeMenReaderProjection.ts` | Beregner engine-resultatet én gang til skærm og dokument |
| `src/inputCore/catalog/varigeMenDescriptors.ts` | Feltgrænserne |

Tests ligger i `src/__tests__/domain/varigemen/` og `src/__tests__/components/pages/varigemen/`.
