# Renteberegning

Fagreglerne for procesrenter efter renteloven. Normative regler om satsvalg, halvårsgrænser, terminologi,
gates og fladens afgrænsninger står i `src/contracts/renteberegning-contract.md`; dette dokument henviser dertil
og gentager dem ikke.

---

## Del 1 – Domænet

### Hvad beregnes?

Procesrente for hvert rentekrav i listen. Renten løber fra rentedatoen til og med beregningsdatoen; begge dage
medregnes. Der beregnes ikke renters rente.

Principperne, som også trykkes i dokumenterne (`RENTE_CALCULATION_PRINCIPLES`):

1. Rente beregnes i henhold til renteloven.
2. Som beregningsprincip anvendes 365 årlige rentedage (366 i skudår).
3. Rentesatsen udgør nationalbankens udlånsrente + 8 % (ved rentedato før 01-03-2013 dog + 7 %)
4. Der beregnes ikke renters rente.

### Forfaldsdato og rentedato

Brugeren indtaster kravets **forfaldsdato**. **Rentedatoen** er forfaldsdato + eventuel tillægstid og er den
dato, renten løber fra (terminologien er bindende, jf. kontraktens §2.9). Koden bruger identifikatoren
`kravetDato` om forfaldsdatoen og `renterFra` om feltet.

```
hvis tillægstid ≤ 0:  rentedato = forfaldsdato
hvis tillægstid > 0:  rentedato = forfaldsdato + tillægstid (i valgt enhed)
```

Tillægstiden er et heltal fra 0 til 99 i dage, uger eller måneder (feltreglen står i kontraktens §2.7). Uger
lægges til som `tillægstid × 7` dage. Måneder lægges til med den fælles `addMonths` fra `src/utils/dateUtils.ts`,
som klemmer til sidste dag i målmåneden: 31. januar + 1 måned er 28./29. februar, ikke begyndelsen af marts.

### Satser

Den samlede sats for et halvår er referencesats + tillægssats:

| Sats | Indhold | Valg |
|---|---|---|
| **Referencesats** | Nationalbankens officielle udlånsrente pr. 1. januar og 1. juli | Læses på hvert halvårs første dag |
| **Tillægssats** | 7 % for rentedatoer før 01-03-2013, ellers 8 % | Låst til kravets rentedato for hele beregningen |

Satsvalget og lovhenvisningerne er bindende i kontraktens §2.10–§2.11; halvårsgrænserne og fail-close ved en
brudt satsserie i §2.8. Satserne står i `src/data/interestRates.ts` (nyeste først). Referencesatstabellen
begynder 01-01-2005 (`MIN_INTEREST_DATE`); en rentedato før den kan ikke beregnes.

### Beregningsmetode

Perioden fra rentedato til beregningsdato deles ved hvert halvårsskift (30. juni / 1. juli og 31. december /
1. januar). For hvert halvår:

```
rente_halvår = beløb × total_sats/100 × dage_i_perioden / dage_i_året
```

Dagene tælles inklusive start- og slutdato; dage i året er 365 eller 366 efter periodens kalenderår.

**Afrunding.** Hvert halvårs rente afrundes til 2 decimaler (`halfAwayFromZero`), og kravets samlede rente er
summen af de afrundede halvårsbeløb – ikke den samlede rå rente afrundet bagefter. Ellers kunne totalen afvige
fra den, brugeren kan efterregne fra periodetabellen (den generelle regel om viste beløb står i
`amount-contract.md` §6). Rækkernes totaler summeres til «Samlet rentebeløb» (kontraktens §2.12).

Ligger beregningsdatoen efter det senest dækkede halvår, regnes videre med den senest kendte referencesats, og
dokumentet viser forbeholdet (kontraktens §2.8).

### Hvornår beregnes en række?

Motoren regner en række, når forfaldsdato, beløb og beregningsdato er udfyldt, beløbet er over 0, og rentedatoen
ligger fra 01-01-2005 til og med beregningsdatoen. Ellers er rækkens beregnede rente tom («-»). Inputfelterne
bærer selv de røde fejl, så brugeren ser årsagen:

- «Beløb» skal være større end 0.
- «Forfaldsdato» og «Beregningsdato» skal ligge fra 01-01-2005 til 31. december fem år frem; forfaldsdatoen
  desuden senest på beregningsdatoen.
- «Evt. tillægstid» må ikke skubbe rentedatoen forbi beregningsdatoen: «Beregnet rentedato kan senest være
  dd-mm-åååå».

### Eksempel

Beløb 100.000 kr., forfaldsdato 01-01-2025, ingen tillægstid, beregningsdato 01-07-2025.

- Rentedato 01-01-2025; tillægssats 8 %.
- 01-01-2025–30-06-2025: referencesats 2,75 %, i alt 10,75 %; 181/365 dage → 5.330,82 kr.
- 01-07-2025–01-07-2025: referencesats 1,75 %, i alt 9,75 %; 1/365 dag → 26,71 kr.
- **Samlet: 5.357,53 kr.**

---

## Del 2 – Kode

| Fil | Ansvar |
|---|---|
| `src/domain/renteberegning/renteberegningEngine.ts` | `computeRenteberegning` (alle rækker) og `computeRentekravRow` (én række inkl. `pdfContext` med perioder til dokumenterne); summen af afrundede periodebeløb |
| `src/domain/renteberegning/procesrenteCalculator.ts` | `calculateProcessInterestBreakdownWithRates` (halvårsperioder med uafrundet rente), `calculateProcessInterestWithRates` (uafrundet total), `findLatestReferenceRatePeriodEnd` (sidste dækkede halvårsudgang til dokumentets forbehold) |
| `src/domain/renteberegning/rentekravValidation.ts` | `calculateInterestDate`, `validateInterestCalculation` |
| `src/inputCore/catalog/renteberegningDescriptors.ts` | Feltgrænser og tillægstidens rentedatoregel |
| `src/data/interestRates.ts` | `referenceRates`, `surchargeRates`, `MIN_INTEREST_DATE`, `MIN_SURCHARGE_DATE`; fail-close ved modul-load |
| `src/domain/renteberegning/renteCalculationPrinciples.ts` | `RENTE_CALCULATION_PRINCIPLES` |

Begge engine-indgange får satserne som input; dokumentstien genbruger rækkens `pdfContext` og genberegner ikke
(kontraktens §3). Tests ligger i `src/__tests__/domain/renteberegning/` og `src/__tests__/data/interestRates.test.ts`.
