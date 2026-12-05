# Kapitaliseret EET – ASL (fane 3)

Denne fil beskriver beregningslogikken for kapitalisering af erhvervsevnetab efter Arbejdsskadesikringsloven (ASL). Beregningen udgør fane 3 på EET-siden.

Se også:
- [loebende-eet.md](./loebende-eet.md) – fane 2
- [eal-beregning.md](./eal-beregning.md) – fane 4
- [differencekrav.md](./differencekrav.md) – fane 5
- [fejlkatalog.md](./fejlkatalog.md) – alle fejl og advarsler
- [under-to-aar-til-fp.md](./under-to-aar-til-fp.md) – særregel for ≤ 2 år til folkepensionsalderen

---

## Del 1 – For dig

### Hvad beregner denne fane?

Fane 3 beregner et éngangsbeløb for det erhvervsevnetab, der kapitaliseres. Kapitaliseringen er en konvertering fra løbende ydelse til et kapitalbeløb beregnet som årsydelsen ganget med en aldersafhængig faktor fra kapitaliseringsbekendtgørelsen.

Kun `Endelig` og `Delvist endelig` kan kapitaliseres. `Midlertidig` kan ikke.

Særreglen med tvungen kapitalisering ved ≤ 2 år til folkepensionsalderen gælder kun for `Endelig` og skader fra 1. juli 2007:
- Ved `Endelig` og afgørelsesdato inden for eller præcis 2 år før folkepension skal hele erhvervsevnetabet kapitaliseres.
- Ved `Endelig` og afgørelsesdato mere end 2 år før folkepension gælder de almindelige kapitaliseringsregler fortsat.
- Ved `Delvist endelig` kapitaliseres kun den indtastede andel. Den skal være mindre end det fulde EET og højst 50 % (inkl. tidligere kapitaliseringer).

For skader før 1. juli 2007 beregnes ingen tvungen 2-årskapitalværdi. En endelig afgørelse i 2-årsvinduet eller på/efter folkepensionsdatoen medregnes alene som løbende ydelse frem til og med dagen før folkepensionsdatoen, også under 50 % EET. Ved genoptagelse med afgørelsesdato før 1. juli 2024 afgør den tidligere kapitaliseringsdato, om 2-årsreglen gælder, og faktoren bevares fra denne dato; årsydelsen reguleres til den nye kapitaliseringsdatos år. Ved genoptagelse med afgørelsesdato fra 1. juli 2024 styrer den nye afgørelsesdato i stedet. Se [den samlede særregel](./under-to-aar-til-fp.md).

### Statiske datakilder

Kapitaliseringsberegningen bruger to typer statiske data:

**Bekendtgørelsesoversigten** (`src/data/kapitalisering/kapitaliseringsbekendtgørelser.ts`):
En matrix der for en given kombination af skadedato og kapitaliseringsdato slår op, hvilken bekendtgørelse eller vejledning der gælder.

**Kapitaliseringstabellerne** (`src/data/kapitalisering/kapitaliseringsTabeller/`):
Én TypeScript-fil per bekendtgørelse. Hver fil indeholder:
- tabelvalgsdata: skadedato og fødselsdato → tabelbogstav
- alderstabeller: alder → faktor
- særfaktor for skadelidte inden for eller præcis 2 år til folkepension

**Folkepensionsalder** (`src/data/folkepensionAlderRates.ts`):
Single point of truth for folkepensionsalder. Kapitaliseringsberegningen henter alder i måneder og visningslabel herfra ud fra fødselsdato og relevant kontrol-/kapitaliseringsdato.

### Trin-for-trin beregning

#### Trin 0 – Forhåndsvurdering: er skadelidte ≤ 2 år fra folkepensionsalderen?

Inden det ordinære tabelopslag vurderes om skadelidte er ≤ 2 år fra sin folkepensionsalder på kontroltidspunktet:
- normalt: afgørelsesdatoen
- ved genoptagelse med afgørelsesdato før 1. juli 2024: den tidligere kapitaliseringsdato
- ved genoptagelse med afgørelsesdato fra 1. juli 2024: afgørelsesdatoen

Kontroltidspunktet ejes ét sted (`resolveKapitaliseringKontroldato` i `eetKapitaliseringOpslag.ts`) og bruges af validering, kapitalisering, løbende ydelser og differencekrav.

Fremgangsmåde:
1. Find bekendtgørelsen gældende på kontroltidspunktet.
2. Slå tabelbogstavet op i bekendtgørelsens tabelvalgsdata.
3. Slå folkepensionsalderen op centralt i `src/data/folkepensionAlderRates.ts`.
4. Beregn alder på kontroltidspunktet i hele år og måneder.
5. Hvis kontroldatoen er på eller efter den faktiske folkepensionsdato minus 24 kalendermåneder: brug særfaktoren direkte. Alderen i afsluttede måneder bruges kun til tabelinterpolation, ikke til denne datogrænse.

Hvis særfaktoren bruges direkte, er kapitaliseringsfaktoren lig særfaktoren afrundet til 3 decimaler. Skadelidte der allerede har nået folkepensionsalderen falder også ind under særfaktoren.

Særfaktoren er registreret pr. bekendtgørelse og skadesinterval i `saerfaktorUnderToAarTilFpPerSkadesinterval`. Alle bekendtgørelser fra 678/2007 og frem fastsætter den for skader fra 1. juli 2007 (fra 1220/2010 også særskilt for skader fra 1. januar 2011). For skader før 1. juli 2007 fastsætter ingen bekendtgørelse en særfaktor; de ældre tabeller er i stedet «uden omsætningsmulighed» de sidste 2 år. Bkg. 1202/2013 angiver faktoren med fire decimaler (1,2514); den registreres som skrevet og afrundes ved brug til 1,251 (udviklerens afgørelse).

Denne vurdering siger kun noget om faktoren. Om der overhovedet skal ske kapitalisering, afhænger af afgørelsestypen og hovedreglen:
- `Endelig` inden for eller præcis 2 år før folkepension: hele EET kapitaliseres.
- `Endelig` mere end 2 år før folkepension: de almindelige kapitaliseringsregler gælder fortsat.
- `Delvist endelig`: kun den indtastede andel kapitaliseres.

#### Trin 1 – Valg af bekendtgørelse

Opslagsgrundlaget bestemmes af:
1. tidligere kapitaliseringsdato ved genoptagelse med afgørelsesdato før 1. juli 2024
2. ellers kapitaliseringsdatoen

Ved genoptagelse før 1. juli 2024 foretages bekendtgørelsesvalg, tabelvalg og faktorberegning som om kapitaliseringen skete på den tidligere kapitaliseringsdato. Regulering sker dog til kalenderåret for den nye kapitaliseringsdato. Fra 1. juli 2024 beregnes en genoptagelse som en almindelig kapitalisering.

På skærmen og i PDF/Word vises både »Kapitaliseringsdato« og »Tidligere kapitaliseringsdato«, når den tidligere dato bærer faktorgrundlaget. Alderen, som faktoren bygger på, står da som »Alder ved tidligere kapitalisering«. Uden genoptagelse – og ved genoptagelse fra 1. juli 2024, hvor den tidligere dato ikke indgår – bevares rækken »Alder ved kapitalisering« (eller »Alder ved afgørelsen«, se nedenfor), og den tidligere dato vises ikke.

Ved direkte særfaktor uden genoptagelse står alderen som »Alder ved afgørelsen«, hvis kapitaliseringsdatoen ligger senere end afgørelsesdatoen. Faktoren bygger i dette tilfælde på alderen ved afgørelsen.

#### Trin 2 – Valg af tabel og folkepensionsalder

Inden for den fundne bekendtgørelse opslås tabel på baggrund af skadedato og fødselsdato: det seneste afsnit med `skadedatoFra ≤ skadedato` og i det den ene årgang, fødselsdatoen falder i (årgangene er sammenhængende intervaller). Er den tilskadekomne født før kildens ældste årgang, har kilden ingen tabel, fordi årgangen i hele kildens periode er højst 2 år fra folkepension; den ældste årgangs tabel bruges da som udgangspunkt for særfaktoren, og opslaget fail-closer, hvis særfaktoren ikke gælder. Folkepensionsalderen beregnes derefter centralt i `src/data/folkepensionAlderRates.ts` med fødselsdato og den relevante kontrol-/kapitaliseringsdato.

For bekendtgørelser før 2015-03-01 er tabellerne kønsopdelte. Her skal køn være angivet.

#### Trin 3 – Grundydelse og regulering

Grundydelsen beregner årsydelsen for de kapitaliserede procentpoint:

```
grundydelse = round2(grundløn × kap_pct × erstatningsniveau × amFaktor)
```

Regulering til kapitaliseringstidspunktet er et direkte tabelopslag:

```
årsydelse = round2(effektiv_grundydelse × reguleringsfaktor[kapitaliseringsår])
```

Ved skader før 1. juli 2024 og kapitaliseringsår fra 2024 er den effektive grundydelse først opreguleret til
2024-niveau (`round2(grundydelse × (1 + 65,7 %))`, jf. [loebende-eet.md](./loebende-eet.md) Trin 2); 2024 er da
referenceår med regulering 0.

Årsydelsen afrundes til 2 decimaler. Der sker ikke `ceil12`-oprunding som ved løbende ydelser.

#### Trin 4 – Kapitaliseringsfaktor

Faktoren bestemmes af skadelidtes alder på kapitaliseringstidspunktet og afhænger af om skaden er før eller efter 01-07-2007.

- Inden for tabellen: interpolation efter de almindelige regler.
- Over tabellens maksimum, men stadig mere end 2 år fra folkepension: lineær ekstrapolation mod særfaktoren.
- Inden for eller præcis 2 år til folkepension: særfaktoren direkte.

Ved månedsafhængige tabeller betyder "over tabellens maksimum" også tilfælde, hvor tabellen slutter på et helt år, men skadelidte er ældre end dette med ekstra måneder.
Eksempel: Hvis tabellen slutter ved 64 år, er `64 år, 2 måneder` ikke lig faktor-rækken for 64 år; der skal i stedet interpoleres videre mod særfaktoren frem til 2-årsgrænsen før folkepension.

Kapitaliseringsfaktoren afrundes til 3 decimaler.

#### Trin 5 – Kapitalbeløb

```
kapitalbeløb = ceil0(årsydelse × kapitaliseringsfaktor)
```

Afrunding: op til nærmeste hele krone.

### Kapitaliseringsdato ved særreglen

Når en `Endelig` afgørelse er inden for eller præcis 2 år før folkepension, skal brugeren angive kapitaliseringsdato og hele den resterende kapitaliseringsprocent. Datoen er som udgangspunkt afgørelsesdatoen, men en senere dato accepteres med gul, ikke-blokerende advarsel og lægges til grund for kapitalbeløbet. Tomme felter blokerer de afhængige beregninger med fejl og feltlink uden rød ring. Se [den samlede særregel](./under-to-aar-til-fp.md).

Ved genoptagelse fra 1. juli 2024 er afgørelsesdatoen ligeledes udgangspunktet, men en senere kapitaliseringsdato er tilladt med gul advarsel, også uden for toårsvinduet.

En kapitaliseringsdato inden for de sidste to år før folkepensionsalderen giver en gul, ikke-blokerende advarsel om, at kapitalisering her som udgangspunkt er udelukket – undtagen når kapitaliseringen netop er påkrævet efter særreglen. Se [den samlede særregel](./under-to-aar-til-fp.md).

### Visning på fanen og i dokumentet

Fanen gengiver myndighedernes kapitaliseringsafgørelser og er uafhængig af beregningsdatoen: den viser også
kapitaliseringer efter datoen og har ingen beregningsdato-række (`eet-snapshot-contract.md` §4.3). Derfor er
efterregningskravet lempet her:

- ingen forudsætningsblok med årsløn og skadedato – grundlønnen står som tal i grundydelsens formel;
- ingen «I alt» og ingen samlet kapitaliseringsprocent på tværs af afgørelser;
- ingen forklaring af, hvilket tidspunkt folkepensionsalderen er slået op på (kontrol- eller kapitaliseringstidspunktet).

Lempelsen gælder kun denne fane.

---

## Del 2 – Teknisk reference for programmeringsassistenter

### Primær fil

`src/domain/erhvervsevnetab/eetKapitaliseringCalculation.ts`

### Internt flow

1. Den fælles rækkevalidering kontrollerer nødvendige kapitaliseringsfelter og deres indbyrdes regler. `collectResolvedRows()` filtrerer rækker med `Endelig` og `Delvist endelig`. Ved `Endelig` inden for `≤ 2 år` skal brugeren selv angive kapitaliseringsdatoen og hele den resterende kapitaliseringsprocent; tomme felter giver intet beregningsresultat.
2. For hver række beregnes kontroltidspunkt, tabelvalg, alder og eventuel særfaktor.
3. Regulering, årsydelse og kapitalbeløb beregnes.

### Tests

`src/__tests__/domain/erhvervsevnetab/eetKapitaliseringCalculation.test.ts`

Dækker kapitaliseringsberegningen, herunder særreglen for `Endelig` ved `≤ 2 år` til folkepension.

