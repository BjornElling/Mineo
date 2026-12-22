# Egetbidrag til pension på det kommunale område

Faglig reference for, hvad «egetbidrag» betyder i KL-overenskomsterne. Ordet er misvisende: læst bogstaveligt fører
det til, at arbejdsgiverpensionen sættes for lavt.

## Reglen

Siden 2002 har det fremgået på det kommunale område, at **1/3 af det samlede pensionsbidrag er egetbidrag**.
Angivelsen er rent teknisk:

- **Arbejdsgiveren betaler hele pensionsbidraget** oven i lønnen. Den ansatte trækkes ikke i løn for sin 1/3.
- **Opdelingen har kun betydning for beregningen af visse andre ydelser.** Egetbidraget (1/3) kan indgå i
  grundlaget for visse beregnede ydelser og tillæg. De sidste 2/3, der omtales som arbejdsgiverbidraget, gør ikke.

Eksempel: Af 35.000 kr. i pensionsgivende løn er et samlet bidrag på 17 % 5.950 kr. Arbejdsgiveren betaler alle
5.950 kr. ud over de 35.000 kr. Egetbidraget er 1.983,33 kr. Hvor det indgår, beregnes ydelsen af 36.983,33 kr.

## Hvor egetbidraget indgår

Det afgøres af den enkelte ydelses egen bestemmelse, aldrig af en generel regel:

| Ydelse | Indgår 1/3? | Bestemmelse |
|---|---|---|
| Feriegodtgørelse på 12,5 %, bl.a. til timelønnede | Ja | Ferieaftalen (05.12) §§ 29 og 44 |
| Feriegodtgørelse på 12 % til månedslønnede, der har valgt den i stedet for løn under ferie | Ja | 05.12 § 24; grundlaget står i §§ 29, 30 og 44 |
| Udbetaling af 6. ferieuge og forhøjet feriegodtgørelse (kontant beløb) | Ja | Aftale om 6. ferieuge m.m. (05.11) §§ 16 og 33–36 |
| Fritvalgsbidrag: det årlige fra 1. januar 2027 og det månedlige fra 1. januar 2028 | Ja | Aftale om fritvalgsordning (05.17) bilag 1 |
| Særlig feriegodtgørelse (ferietillæg og forhøjet ferietillæg) | Nej | 05.12 § 25 og 05.11 § 32 |
| Store Bededagstillæg, 1. januar – 30. april 2024 | Hele pensionen indgår | Lov nr. 214 af 6. marts 2023 § 3 med bemærkninger |
| Læreroverenskomstens fritvalgstillæg | Nej | 50.01 § 13: af den pensionsgivende løn |
| Midlertidigt løntillæg, 1. april – 31. december 2027, fx HK/KL | Nej | 30.11 § 8, stk. 2A: af den pensionsgivende løn |

Regioner og staten følger samme princip. Dér indgår 1/3 også i feriegodtgørelsen og fritvalgsbidragene.

## Betydning i Mineo

- **AG-pension er hele bidraget.** Satserne i `src/data/KL/regelsaet/` og den sats, brugeren indtaster for en
  offentligt ansat, er det samlede pensionsbidrag. Det må ikke nedsættes til 2/3, og egetbidraget må ikke trækkes fra lønnen.
- **Egetbidraget indgår i grundlaget for netop de ydelser, tabellen nævner.** Hver ydelse i de offentlige regelsæt angiver sit eget
  grundlag (`src/domain/loen/kl/klLoenpakke.ts`). Pensionen beregnes af den pensionsgivende løn og aldrig af ferieydelser
  eller fritvalg. Kun pension af arbejdstidstillæg har sit eget grundlag (`src/contracts/kl-loenberegning-contract.md` §3.1).
- **Den private formel kender ikke egetbidrag** (`src/domain/loen/privatLoenpakke.ts`).
