# Særregel: ≤ 2 år til folkepensionsalderen

Denne fil samler forretningslogikken for sager, hvor skadelidte er inden for eller præcis 2 år fra sin folkepensionsalder på et relevant kontroltidspunkt. Reglerne berører fane 2 (løbende ydelser), fane 3 (kapitalisering) og fane 5 (differencekrav).

Se også:
- [loebende-eet.md](./loebende-eet.md) – fane 2
- [kapitaliseret-eet.md](./kapitaliseret-eet.md) – fane 3
- [differencekrav.md](./differencekrav.md) – fane 5

---

## Hvornår gælder særreglen?

Særreglen gælder når:

```
kontroldato ≥ folkepensionsdato minus 24 kalendermåneder
```

på det relevante kontroltidspunkt.

Grænsen beregnes fra den faktiske folkepensionsdato, ikke fra alder i afsluttede måneder.
Eksempel: født 31. marts 1954 giver folkepensionsdato 30. september 2019 og 2-årsgrænse
30. september 2017. Det gælder også, når fødselsdagen er 29. februar.

Grænsen er inklusiv:
- Datoen præcis 24 måneder før folkepensionsdatoen er inden for særreglen.
- Dagen før denne dato er uden for særreglen.

Folkepensionsalderen opslås centralt i `src/data/folkepensionAlderRates.ts` ud fra fødselsdato og kontroltidspunkt. Kapitaliseringsbekendtgørelsen bruges fortsat til tabelvalg og særfaktor (skadedato × kontroltidspunkt → bekendtgørelse → tabelvalg/særfaktor).

**Skader før 1. juli 2007:** Der er ingen særlig 2-årsydelse. En endelig afgørelse i 2-årsvinduet eller på/efter folkepensionsdatoen udløser derfor ingen tvungen kapitalisering. Kun løbende ydelser frem til og med dagen før folkepensionsdatoen indgår, også ved et erhvervsevnetab under 50 %. Tomme kapitaliseringsfelter er derfor tilladt i denne situation.

Regelvalget følger skadedatoen og kalendergrænsen, ikke om faktoropslaget lykkes. Manglende kapitaliseringsdata for nyere skader skal give en blokerende fejl frem for at skifte beregningsmetode.

---

## Generel afgørelseslogik

Disse regler gælder generelt, også uden for særreglen:

- En senere afgørelse erstatter den tidligere afgørelses retsvirkning fra sin egen virkningsdato.
- Tidligere kapitalisering bevares altid. En senere afgørelse ændrer derfor kun den resterende løbende del.
- En tidligere afgørelses kapitaliseringsdato må ikke ligge efter en senere endelig afgørelses tvungne fuldkapitalisering. Brugeren får en rød markering på den tidligere kapitaliseringsdato med den konkrete seneste dato, og beregningerne blokeres, indtil datoen er rettet. Kapitalisering før eller på samme dag er fortsat tilladt.
- To afgørelser må godt have samme afgørelsesdato og forskellig virkningsdato. I så fald gælder afgørelsen med den tidligste virkningsdato indtil dagen før den senere virkningsdato.

---

## Fane 2 – Løbende ydelser

### Kontroltidspunkt

Afgørelsesdatoen. Ved genoptagelse med en tidligere kapitaliseringsdato og en afgørelsesdato før 1. juli 2024 bruges den tidligere dato til at afgøre, om tvungen kapitalisering gælder, præcis som i fane 3. En sådan genoptaget afgørelse kan derfor bevare en løbende rest, selv om den nye afgørelsesdato er tæt på folkepension. Fra 1. juli 2024 styrer den nye afgørelsesdato.

### Hovedregel

Løbende ydelser fortsætter som udgangspunkt til og med dagen før folkepensionsdatoen. Det gælder også når afgørelsen er truffet mere end 2 år før folkepensionsalderen.

Der er kun én særregel med tvungen fuldkapitalisering, og den gælder kun for `Endelig`.

### Endelig afgørelse inden for eller præcis 2 år før folkepension

Hvis en `Endelig` afgørelse træffes inden for eller præcis 2 år før folkepensionsalderen:
- hele erhvervsevnetabet kapitaliseres, som udgangspunkt på afgørelsesdatoen
- en senere indtastet kapitaliseringsdato er tilladt og lægges til grund (gul advarsel, se fane 3)

Løbende ydelser afhænger herefter af virkningsdatoen:
- Hvis virkningsdatoen ligger før 2-årsgrænsen, beregnes løbende ydelser fra virkningsdatoen til og med dagen før 2-årsgrænsen. Der udbetales ingen løbende ydelser i selve toårsvinduet, heller ikke når kapitaliseringsdatoen ligger senere.
- Hvis virkningsdatoen ligger på eller efter 2-årsgrænsen, beregnes der ingen løbende ydelser.

### Endelig afgørelse mere end 2 år før folkepension

Hvis en `Endelig` afgørelse træffes mere end 2 år før folkepensionsalderen:
- der sker ingen tvungen kapitalisering
- løbende ydelser fortsætter til og med dagen før folkepensionsdatoen

### Delvist endelig og midlertidig

`Delvist endelig` og `Midlertidig` følger ikke den tvungne fuldkapitalisering:
- løbende ydelser fortsætter til og med dagen før folkepensionsdatoen
- ophør kan dog stadig indtræde tidligere på grund af næste afgørelse eller en faktisk kapitalisering

Den resterende løbende del af en `Delvist endelig` afgørelse behandles i alle henseender som en midlertidig løbende ydelse med samme procentsats. Tidligere delkapitalisering ændrer kun restprocenten; den ændrer ikke den løbende dels ophørs-, fradrags- eller differencekravslogik.

---

## Fane 3 – Kapitalisering

### Kontroltidspunkt

Normalt afgørelsesdatoen. Ved genoptagelse (kolonne 7 udfyldt) med afgørelsesdato før 1. juli 2024: den tidligere kapitaliseringsdato. Ved genoptagelse med afgørelsesdato fra 1. juli 2024: afgørelsesdatoen – den tidligere dato indgår da hverken i regelvalg eller faktor.

### Særfaktor

Hvis skadelidte er ≤ 2 år fra folkepension på kontroltidspunktet, bruges særfaktoren direkte som kapitaliseringsfaktor:

```
kapitaliseringsfaktor = round3(særfaktor)
kapitaliseretPgaUnderToAarTilFp = true
```

Særfaktoren siger kun noget om kapitaliseringsfaktoren. Om der overhovedet skal ske kapitalisering, afhænger af afgørelsestypen og hovedreglen nedenfor.

For skader fra 1. juli 2007 gælder den fulde særfaktor også ved endelige afgørelser truffet på eller efter folkepensionsdatoen. Faktoren nedsættes ikke efter den resterende tid i denne situation. Midlertidige og delvist endelige afgørelser udløser fortsat ingen tvungen fuldkapitalisering.

Ved genoptagelse før 1. juli 2024 bevares bekendtgørelse, tabel, alder og faktor fra den tidligere kapitaliseringsdato. Årsydelsen reguleres derimod til den nye kapitaliseringsdatos kalenderår. Er den tidligere dato mere end to år før folkepension, bruges de almindelige regler, og den ikke-kapitaliserede del fortsætter løbende frem til ophør.

Hvis skadelidte endnu ikke er inden for 2-årsgrænsen, men alderstabellen allerede er udtømt, fortsætter faktorberegningen lineært mod særfaktoren.
Det gælder også i månedsafhængige tabeller, når den sidste tabelrække er et helt år, men skadelidte er ældre end dette med ekstra måneder.
Eksempel: Slutter tabellen ved 64 år, skal `64 år, 2 måneder` interpoleres mellem 64-års-faktoren og særfaktoren ved 65 år, ikke låses til 64-års-faktoren.

### Hvilke afgørelser kapitaliseres?

- `Endelig` inden for eller præcis 2 år før folkepension: hele det resterende EET kapitaliseres på den indtastede kapitaliseringsdato, som udgangspunkt afgørelsesdatoen.
- `Endelig` mere end 2 år før folkepension: de almindelige kapitaliseringsregler gælder fortsat. Særreglen ændrer ikke dette.
- `Delvist endelig`: kun den indtastede andel kapitaliseres. Den skal være mindre end det fulde EET og højst 50 %
  inklusive tidligere kapitaliseringsprocenter.
- `Midlertidig`: ingen kapitalisering.

### Kapitaliseringsdatoen ved særreglen

Når en `Endelig` afgørelse er inden for eller præcis 2 år før folkepension, sker kapitaliseringen som udgangspunkt på afgørelsesdatoen.

Brugeren skal selv angive begge kapitaliseringsfelter:
- kapitaliseringsdato = afgørelsesdatoen eller en senere dato
- kapitaliseringsprocent = hele det resterende EET (EET % minus tidligere kapitaliseringsprocenter)

Et tomt felt giver en blokerende fejl i de berørte faners «Fejl og advarsler» med link til feltet, men ingen rød ring. En udfyldt kapitaliseringsdato før afgørelsesdatoen eller en forkert procent giver en rød feltfejl. En kapitaliseringsdato EFTER afgørelsesdatoen er tilladt: feltet får en gul ring og en ikke-blokerende advarsel («Ved ≤ 2 år til folkepension sker kapitalisering som udgangspunkt på afgørelsesdatoen»). Den indtastede dato bruges til kapitalbeløbet og dets fradrag; årsydelsen reguleres til kapitaliseringsdatoens kalenderår, og en tidligere afgørelses kapitaliseringsdato må højst ligge på denne dato. Datoen forlænger ikke de løbende ydelser ind i toårsvinduet. Kontroltidspunktet for særreglen og særfaktoren er fortsat afgørelsesdatoen (ved genoptagelse før 1. juli 2024 den tidligere kapitaliseringsdato). Kravet gælder ikke, når hele EET allerede er kapitaliseret ved tidligere afgørelser, og heller ikke for skader før 1. juli 2007.

### Kapitaliseringsdato inden for de sidste to år uden for særreglen

En kapitaliseringsdato inden for de sidste to år før folkepensionsalderen (på eller efter 2-årsgrænsen) giver en gul ring og en ikke-blokerende advarsel: «Kapitalisering inden for de sidste to år før folkepensionsalderen (fra {2-årsgrænsen}) er som udgangspunkt udelukket». Fanerne Kapitalisering og Differencekrav viser linjen «Kapitalisering inden for de sidste to år før folkepensionsalderen er som udgangspunkt udelukket» med link til feltet. Advarslen vises ikke, når kapitaliseringen netop er påkrævet efter særreglen (endelig afgørelse med kontroltidspunkt i vinduet), og ikke når skadedato eller fødselsdato er ukendt.

Eksempler (født 1. juli 1955, 2-årsgrænse 1. juli 2020):
- Endelig afgørelse 1. januar 2019, kapitalisering 1. oktober 2020: advarsel.
- Delvist endelig afgørelse 1. oktober 2021, kapitalisering 1. oktober 2021: advarsel.
- Endelig afgørelse 1. oktober 2021, kapitalisering 1. oktober 2021: ingen advarsel – kapitaliseringen er påkrævet.

Kap.dato-cellen bærer kun én advarsel ad gangen (`resolveKapDatoFeltWarning`): advarslen om en senere dato end afgørelsesdatoen vinder over denne, som vinder over advarslen om en dato efter beregningsdatoen. Den første advarsel har også en genoptagelsesvariant («Ved genoptagelse fra 1. juli 2024 sker kapitalisering som udgangspunkt på afgørelsesdatoen») for endelige og delvist endelige afgørelser med tidligere kapitaliseringsdato og afgørelsesdato fra 1. juli 2024, også uden for toårsvinduet.

### Gemte filer

Tidligere gemte filer med tomme kapitaliseringsfelter indlæses med sagsdata bevaret og uden ny load-advarsel. De relevante beregninger og dokumenter blokeres herefter, indtil brugeren udfylder felterne. Felterne udfyldes aldrig automatisk under load.

---

## Fane 5 – Differencekrav

### Kontroltidspunkt for fradrag 3

I fane 5 er kontroltidspunktet for ≤ 2 år-vurderingen beregningsdatoen, ikke afgørelsesdatoen.

Differencekrav medregner alle indtastede afgørelser med virkning på eller før beregningsdatoen. Afgørelsesdatoen må godt ligge efter beregningsdatoen; det udelukker ikke afgørelsen fra differencekravet.

Hvis der på beregningsdatoen fortsat består en løbende ydelse, afhænger fradrag 3 af afstanden til folkepensionsalderen:
- Ved beregningsdato inden for eller præcis 2 år til folkepension proformakapitaliseres rest-EET med særfaktoren nedsat forholdsmæssigt: `round3(round3(særfaktor) × måneder til og med dagen før folkepensionsdatoen / 24)`; månederne afrundes ikke. For skader før 1. juli 2007 fratrækkes i stedet de tilbageværende løbende ydelser fra beregningsdatoen til og med dagen før folkepensionsdatoen. Manglende faktoroplysninger for nyere skader giver en fejl, ikke denne undtagelse.
- Ved beregningsdato mere end 2 år før folkepension proformakapitaliseres hele rest-EET på beregningsdatoen.

Hvis beregningsdatoen er på eller efter folkepensionsdatoen, findes der ingen tilbageværende løbende ydelser, og fradrag 3 springes over.

### Fradragslogik

#### Endelig afgørelse inden for eller præcis 2 år, virkningsdato før 2-årsgrænsen

Skadelidte har i denne situation:
- fået løbende ydelser fra virkningsdatoen til og med dagen før 2-årsgrænsen
- fået et kapitalbeløb på den indtastede kapitaliseringsdato

Differencekravet fratrækker derfor:
- de løbende ydelser
- kapitalbeløbet
- ingen fradrag 3, hvis hele EET allerede er kapitaliseret

#### Endelig afgørelse inden for eller præcis 2 år, virkningsdato på eller efter 2-årsgrænsen

Skadelidte har i denne situation:
- ikke fået løbende ydelser
- fået et kapitalbeløb på den indtastede kapitaliseringsdato

Differencekravet fratrækker derfor:
- ingen løbende ydelser
- kapitalbeløbet
- ingen fradrag 3, hvis hele EET allerede er kapitaliseret

#### Endelig afgørelse mere end 2 år før folkepension, eller ikke-endelig afgørelse

I disse situationer er der ikke sket tvungen fuldkapitalisering efter hovedreglen. Differencekravet fraviger derfor ASL-forløbet på ét punkt:
- løbende ydelser fratrækkes kun til og med dagen før beregningsdatoen, dog aldrig efter dagen før folkepensionsdatoen
- hvis beregningsdatoen er inden for eller præcis 2 år til folkepension og før folkepensionsdatoen, proformakapitaliseres rest-EET med forholdsmæssigt nedsat særfaktor (uden særfaktor: de resterende løbende ydelser frem til dagen før folkepensionsdatoen)
- hvis beregningsdatoen er mere end 2 år før folkepension, proformakapitaliseres rest-EET på beregningsdatoen

#### Delvis kapitalisering med tilbageværende løbende EET

Hvis en del af EET allerede er kapitaliseret, og en del stadig løber:
- de faktisk udbetalte løbende ydelser fratrækkes
- det faktisk udbetalte kapitalbeløb fratrækkes
- den resterende løbende del behandles som en midlertidig løbende ydelse med samme procentsats

---

## Samlet overblik

| Situation | Fane 2 | Fane 3 | Fane 5 |
|---|---|---|---|
| Endelig > 2 år før FP | Løbende til dagen før FP | Almindelige kapitaliseringsregler | Løbende fradrag til dagen før beregningsdatoen, dog aldrig efter dagen før FP, samt proforma af rest-EET med nedsat særfaktor hvis beregningsdatoen er ≤ 2 år til FP; ellers proforma af rest-EET med tabelfaktor |
| Endelig ≤ 2 år før FP, virkning før 2-årsgrænsen | Løbende til dagen før 2-årsgrænsen | Hele det resterende EET kapitaliseres på den indtastede dato | Fradrag for både løbende ydelser og kapitalbeløb; overtagne midlertidige ydelser fratrækkes også kun til dagen før 2-årsgrænsen (se [differencekrav](./differencekrav.md)) |
| Endelig ≤ 2 år før FP, virkning på/efter 2-årsgrænsen | Ingen løbende ydelser | Hele EET kapitaliseres | Kun kapitalbeløbet fratrækkes |
| Delvist endelig eller midlertidig | Løbende til dagen før FP, medmindre andet stopper tidligere | Kun faktisk indtastet kapitalisering | Proforma af rest-EET med nedsat særfaktor hvis beregningsdatoen er ≤ 2 år til FP; ellers med tabelfaktor |

---

## Teknisk reference

### Kode

| Fil | Funktion | Beskrivelse |
|---|---|---|
| `folkepensionAlderRates.ts` | `getFolkepensionAlder()` / `getFolkepensionsdato()` | Central kilde til folkepensionsalder i måneder, label og folkepensionsdato. |
| `eetLoebendePerioder.ts` | `resolveFolkepensionsDagFoer()` | Beregner dagen før folkepensionsdatoen som ophørskandidat for løbende ydelser via den centrale ratefil. |
| `folkepensionAlderRates.ts` | `isWithinTwoYearsOfFolkepension()` | Sammenligner kontroldatoen med den faktiske folkepensionsdato minus 24 kalendermåneder. Genbruges af alle særfaktorgrene. |
| `eetDifferencekravCalculation.ts` | Fradrag 3 | Rest-EET proformakapitaliseres; ved beregningsdato ≤ 2 år til FP med særfaktor × måneder/24, og kun uden særfaktor (skader før 1. juli 2007) som resterende løbende ydelser til dagen før FP. |
| `eetKapitaliseringOpslag.ts` | `isTwoYearKapitaliseringApplicable()` | Regelvalget: falsk for skader før 1. juli 2007, ellers `isWithinTwoYearsOfFolkepension` på kontroldatoen. Bruges af løbende ydelser, kapitalisering og feltvalideringen. |
| `eetKapitaliseringOpslag.ts` | `resolveKapitaliseringKontroldato()` | Eneste kilde til kontroltidspunktet, inklusive genoptagelsesreglen før/fra 1. juli 2024. |
| `eetKapitaliseringOpslag.ts` | `resolveToAarsreglensSidsteYdelsesdag()` | Dagen før 2-årsgrænsen for en endelig afgørelse omfattet af særreglen; delt af periodeplanen og differencekravet. |
| `eetFieldWarnings.ts` | `resolveKapDatoFeltWarning()` / `collectKapDatoWarnings()` | Kap.dato-cellens advarsel og fanernes advarselslinjer. |
