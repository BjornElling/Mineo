# Differencekrav (fane 5)

Denne fil beskriver beregningslogikken for differencekravet. Beregningen udgør fane 5 på EET-siden.

Se også:
- [loebende-eet.md](./loebende-eet.md) – fane 2
- [kapitaliseret-eet.md](./kapitaliseret-eet.md) – fane 3
- [eal-beregning.md](./eal-beregning.md) – fane 4
- [mer-erstatning-pensionsalder.md](./mer-erstatning-pensionsalder.md) – fradrag 4: mer-erstatning ved forhøjet folkepensionsalder
- [fejlkatalog.md](./fejlkatalog.md) – alle fejl og advarsler
- [under-to-aar-til-fp.md](./under-to-aar-til-fp.md) – særregel for ≤ 2 år til folkepensionsalderen

---

## Del 1 – For dig

### Hvad er differencekravet?

Differencekravet er det beløb skadelidte kan kræve derudover, når EAL-erstatningen overstiger den samlede ASL-erstatning. Hvis ASL-erstatningen er større end eller lig med EAL-erstatningen, er differencekravet 0 kr.

### Overordnet princip

```
differencekrav_før_forlig = eal_krav
               − fradrag_løbende_ydelser
               − fradrag_kapitaliseret_eet
               − fradrag_tilbageværende_eet
               − fradrag_mer_erstatning_forhøjet_folkepension

hvis differencekrav_før_forlig < 0: differencekrav_før_forlig = 0

differencekrav = forligsgrad × differencekrav_før_forlig
```

**Forligsgraden anvendes SIDST – på beløbet efter alle fire fradrag.** Se
[Forlig om ansvarsgrad](#forlig-om-ansvarsgrad) nedenfor; forveksling med fane 4's grundlag er en
alvorlig beregningsfejl.

Fradrag 4 (mer-erstatning ved forhøjet folkepensionsalder) er beskrevet i
[mer-erstatning-pensionsalder.md](./mer-erstatning-pensionsalder.md). Det indregnes kun, når
valgmuligheden «Indregn forhøjet pensionsalder» er slået til.

Fane 5 beregner ikke nye ASL- eller EAL-typer. Den trækker de øvrige faners resultater ind, men fradrag 1 og 3 har deres egen særlogik.

### Dataflow

Beregningsgrafen i `eetCalculationGraph.ts` kører de tre underberegninger på de afgørelser, der har virkning på
eller før beregningsdatoen, og giver resultaterne til `composeEetDifferencekravCalculation`:

| Kilde | Særlighed |
|---|---|
| **EAL-krav (fane 4)** | `computeEetEalCalculation` med `forlig: null` – kravet er ureduceret |
| **Kapitaliseret EET (fane 3)** | `computeEetKapitaliseringCalculation` |
| **Løbende ydelser (fane 2)** | `computeEetLoebendeYdelser` med dagen før beregningsdatoen som beregningsdato |

Erstatningsopgørelsens import (`computeEetLoebendeYdelserForEoImport`) bruger samme kerne med sin egen slutdato,
men indgår ikke i differencekravet.

Differencekravdokumentets bilag er regnet på sagen pr. beregningsdatoen: bilaget «EET efter EAL» medtager kun
afgørelser med virkning på eller før beregningsdatoen og er ureduceret for forlig, løbende ydelser opgøres til og med
dagen før beregningsdatoen, og kapitaliseringer efter beregningsdatoen er udeladt. Bilagene kan derfor vise andre tal
end nabofanernes egne dokumenter under samme titel. Forskellen er tilsigtet og forklares ikke
(`eet-snapshot-contract.md` §4.3).

### Fradrag 1 – Løbende ydelser

Fradrag 1 beregnes med samme grundmodel som fane 2, men altid kun til og med dagen før beregningsdatoen.

Differencekravet medregner alle indtastede afgørelser med virkning på eller før beregningsdatoen.
Afgørelsesdatoen må derfor godt ligge efter beregningsdatoen. I så fald indgår afgørelsen fortsat i differencekravet, fordi brugeren opgør differencekravet ud fra de indtastede afgørelser og deres virkningstidspunkt.

Fradragsreglen per afgørelse afhænger fortsat af skadedatoen. Ved en erhvervssygdom er det anmeldelsesdatoen:
lovændringen pr. 16. juni 2011 omfatter også erhvervssygdomme, og en erhvervssygdom anmeldt før denne dato følger
de tidligere regler, en erhvervssygdom anmeldt fra denne dato de nye. Koden læser derfor `stamdata.skadedato`, der
ved erhvervssygdom er anmeldelsesdatoen.

| Skade-/anmeldelsesdato | Afgørelsestype | Fradrages? |
|---|---|---|
| Før 16-06-2011 | Midlertidig | Ja |
| Før 16-06-2011 | Delvist endelig | Ja |
| Før 16-06-2011 | Endelig | Ja |
| 16-06-2011 eller senere | Midlertidig | Nej |
| 16-06-2011 eller senere | Delvist endelig | Nej |
| 16-06-2011 eller senere | Endelig | Ja |

#### Delvist endelige afgørelser: løbende del som midlertidig, kapitalbeløb som endeligt

Udviklerens afgørelse, som hele programmet følger:

> En **delvist endelig** afgørelse behandles beregningsteknisk sådan, at ALLE dens løbende ydelser
> håndteres som **midlertidigt** løbende erhvervsevnetab, mens dens **kapitalbeløb** behandles som et
> kapitalbeløb efter reglerne for **endelige** afgørelser.

Begrebet er kompliceret formuleringsmæssigt, men enkelt i praksis: der er tale om en midlertidig
afgørelse, hvor en del af ydelsen har kunnet kapitaliseres efter reglerne for endelige afgørelser. Den
løbende ydelse er midlertidig både før og efter kapitaliseringstidspunktet – afgørelsen afviger alene
fra en sædvanlig midlertidig afgørelse ved, at der (modsat midlertidige afgørelser) har kunnet finde
kapitalisering sted.

Konsekvenser:

- **I differencekravet** (tabellen nedenfor): for skader fra 16-06-2011 fradrages en delvist endelig
  afgørelses løbende ydelser IKKE, præcis som for en midlertidig. Kapitalbeløbet fradrages derimod som
  fradrag 2.
- **I fradrag 3:** en resterende løbende del fra en delvist endelig afgørelse opgøres som en
  midlertidig løbende ydelse med samme procentsats.
- **I Erstatningsopgørelsen:** importen af midlertidigt EET medtager både `Midlertidig` og
  `Delvist endelig` på fuldstændig lige fod (`eetImportPort.ts`), og fradraget i tabt
  arbejdsfortjeneste er dermed det samme for de to typer. Reglens anden halvdel – at
  **kapitaliseringsdatoen bringer retten til tabt arbejdsfortjeneste til ophør** – er
  udgangspunktet, men ikke en automatisk afgrænsning: TAF-perioden indtastes manuelt, og
  TAF efter kapitaliseringen giver en gul, ikke-blokerende advarsel (se «Kapitaliseringsdatoen og TAF»
  nederst).

Forholdet er besværligt, og ved tvivlstilfælde skal udvikleren spørges.

Ved særreglen for ≤ 2 år til folkepension gælder derudover:
- Hvis der er truffet `Endelig` afgørelse inden for eller præcis 2 år før folkepensionsalderen, og virkningsdatoen ligger før 2-årsgrænsen, fratrækkes løbende ydelser kun frem til og med dagen før 2-årsgrænsen, uanset en senere kapitaliseringsdato.
- Hvis der er truffet `Endelig` afgørelse inden for eller præcis 2 år før folkepensionsalderen, og virkningsdatoen ligger på eller efter 2-årsgrænsen, fratrækkes ingen løbende ydelser.
- Hvis der er truffet `Endelig` afgørelse mere end 2 år før folkepension, eller afgørelsen ikke er endelig, fratrækkes løbende ydelser til og med den faktiske sidste dag, som ydelsen er beregnet til, dog aldrig efter dagen før folkepensionsdatoen.
- Midlertidige ydelser, som den endelige afgørelse overtager, behandles som endelige i hele perioden og fratrækkes derfor også højst til og med dagen før 2-årsgrænsen; kapitalbeløbet dækker de sidste to år. Det gælder både det tilbagevirkende fradrag nedenfor og – for skader før 16-06-2011 – det altid foretagne fradrag for midlertidige ydelser. Ved de ældre skader fratrækkes ydelsen før den endelige virkningsdato fortsat fuldt, fordi den var midlertidig. Fane 2 viser uændret de faktisk beregnede midlertidige ydelser; kun differencekravets fradrag afkortes.

  Eksempel: Skade 1. april 2019, født 1. juli 1955 (2-årsgrænse 1. juli 2020). Midlertidig 60 % fra 1. juni 2019; endelig 60 % truffet 1. oktober 2021 med virkning fra 1. juni 2019 og kapitalisering 1. december 2021; beregningsdato 1. april 2022. Den midlertidige ydelse løber i fane 2 til 31. oktober 2021, men differencekravet fratrækker kun 201.086 kr. for perioden 1. juni 2019 – 30. juni 2020 samt kapitalbeløbet.

#### Tilbagevirkende kraft – endelig afgørelse gør midlertidig ydelse endelig (toggle)

Denne regel styres af valgmuligheden `endeligEetGoerMidlertidigEndeligMedTilbagevirkendeKraft` på differencekrav-fanen (fane 5, sektion "Valgmuligheder"). Valget er **sagsdata** på erhvervsevnetab-sektionen, gemmes i `.eo` og følger med sagen. Default for nye sager er `true`; ældre `.eo`-filer uden feltet får `true` ved load. Reglen påvirker **kun** differencekravet (fane 5), ikke fane 2.

**Når valget = false:** beregningen er som beskrevet ovenfor (uændret).

**Når valget = true** og `skadedato ≥ 16-06-2011`:

Hovedreglen er, at midlertidigt EET ikke fradrages i differencekravet for skader fra 16-06-2011 og frem. Denne regel bryder med det princip i ét tilfælde:

- Hvis en `Endelig` afgørelses virkningsdato ligger inden i den periode, hvor der beregnes løbende ydelse for en `Midlertidig` afgørelse (dvs. inden for `[midlertidigs virkningsdato, midlertidigs ophørsdato]`), så bliver den midlertidige ydelse endelig med tilbagevirkende kraft fra den endelige virkningsdato.
- Der foretages derfor fradrag i differencekravet for den midlertidige afgørelses **egen** løbende ydelse – beregnet med den midlertidiges egen rest-EET-procent og egen sats, præcis som fane 2 har beregnet den – for delperioden fra den endelige afgørelses virkningsdato til den midlertidiges normale ophør, dog højst til og med dagen før 2-årsgrænsen, når den endelige afgørelse er omfattet af særreglen ved ≤ 2 år til folkepension. Ligger den endelige virkningsdato selv på eller efter 2-årsgrænsen, bortfalder fradraget.

Beløbet beregnes ved at genbruge den midlertidiges allerede beregnede periode-rækker: rækker der starter på eller efter den endelige virkningsdato medregnes fuldt, og en eventuel række der krydser den endelige virkningsdato eller 2-årsgrænsen recomputes for delperioden med samme regel som kilden (`round0(måneder × månedlig ydelse)`).

**Gating:** Reglen er en no-op for skader før 16-06-2011, fordi midlertidige ydelser her allerede fradrages 100 % efter hovedreglen (med samme afkortning ved 2-årsgrænsen, se ovenfor). Den tidligste endelige afgørelses virkningsdato er den, der udløser reglen; har flere endelige afgørelser samme virkningsdato, bruges den tidligste 2-årsgrænse.

### Fradrag 2 – Kapitaliseret EET

Det samlede kapitaliserede beløb hentes fra fane 3. Kun kapitaliseringer med kapitaliseringsdato på eller før beregningsdatoen medregnes.

Specifikationen viser hver afgørelse med virkning på eller før beregningsdatoen med dens kapitalbeløb, med
«Ikke kapitaliseret på beregningsdatoen.», når kapitaliseringen ligger efter beregningsdatoen, og ellers med
«Ikke kapitaliseret.». Linjen står også ved midlertidige afgørelser, som ikke kan kapitaliseres: den fortæller
læseren, at afgørelsen ikke indgår i fradrag 2.

Ved særreglen er dette især relevant i to situationer:
- `Endelig` inden for eller præcis 2 år før folkepension: hele kapitalbeløbet fratrækkes.
- `Delvist endelig` inden for eller præcis 2 år før folkepension: kun den faktisk kapitaliserede andel fratrækkes.

Den tvungne kapitalisering af en endelig afgørelse gælder kun skader fra 1. juli 2007. Den fulde 2-årskapitalværdi fratrækkes også, når den endelige afgørelse træffes på eller efter folkepensionsdatoen; her sker ingen forholdsmæssig nedsættelse. Midlertidige og delvist endelige afgørelser udløser ingen tvungen fuldkapitalisering.

For skader før 1. juli 2007 fortsætter en sen endelig afgørelse som løbende ydelse frem til og med dagen før folkepensionsdatoen, også når afgørelsen først træffes på denne dato eller senere. Der beregnes intet tvunget kapitalbeløb. Det gælder også ved et erhvervsevnetab under 50 %, hvor tomme kapitaliseringsfelter i denne situation er tilladt.

Ved genoptagelse med en afgørelsesdato før 1. juli 2024 afgør den tidligere kapitaliseringsdato både, om 2-årsreglen gælder, og hvilken bekendtgørelse, tabel, alder og faktor der anvendes. Årsydelsen reguleres til den nye kapitaliseringsdatos kalenderår. Ligger den tidligere dato mere end to år før folkepension, bruges de almindelige kapitaliseringsregler, og en resterende løbende del må ikke forsvinde alene på grund af den nye afgørelsesdato.

Ved genoptagelse med en afgørelsesdato fra 1. juli 2024 styrer den nye afgørelsesdato i stedet regelvalg og faktor, som om der ikke var en tidligere kapitalisering. Eksempel: født 1. januar 1959 (folkepension 1. januar 2026), endelig afgørelse 1. juli 2025 med tidligere kapitaliseringsdato 1. juni 2021: 2-årsreglen gælder, »Kap. %« skal være hele det resterende EET, særfaktoren bruges, og de løbende ydelser stopper 31. december 2023. Den tidligere dato vises ikke i kapitaliseringsbilaget, fordi den ikke indgår i beregningen.

En tidligere afgørelse kan ikke have en fremtidig delkapitalisering efter en senere endelig afgørelses tvungne fuldkapitalisering. Eksempel: En afgørelse fra 2019 har 25 % kapitalisering den 1. juni 2022, men en endelig afgørelse den 1. oktober 2021 kapitaliserer hele den resterende ydelse. Kapitaliseringsdatoen 1. juni 2022 markeres da rød med besked om, at den skal være senest 1. oktober 2021. Både løbende ydelser, kapitalisering og differencekrav blokeres. En delkapitalisering før eller på fuldkapitaliseringens dato er tilladt.

### Fradrag 3 – Tilbageværende EET

Fradrag 3 dækker den del af EET, der fortsat består som løbende ydelse på beregningsdatoen.

En resterende løbende del fra en `Delvist endelig` afgørelse behandles altid på samme måde som en midlertidig løbende ydelse med samme procentsats. Det gælder både ophør, fradrag og opgørelsen af fradrag 3.

**Tilbageværende EET-procent:**
```
løbende_eet_pct = seneste_afgørelses_eet_pct − sum(kapPct fra afgørelser med kapDato ≤ beregningsdato)
```

Den seneste afgørelse er den med seneste afgørelsesdato, derefter seneste virkningsdato, og ved fuld lighed
`Endelig` før `Delvist endelig` før `Midlertidig` – samme valg som fane 4. Hvis `løbende_eet_pct = 0`, springes
fradrag 3 over.

#### Beregningsdato inden for eller præcis 2 år til folkepension

Hvis beregningsdatoen ligger inden for eller præcis 2 år til folkepensionsalderen, og der fortsat består rest-EET, proformakapitaliseres resten på beregningsdatoen med bekendtgørelsens særfaktor for ≤ 2 år til folkepension – nedsat forholdsmæssigt efter den faktiske restperiode:

```
måneder = præcis månedsoptælling fra beregningsdato til og med dagen før folkepensionsdato (uafrundet, vist med op til fem decimaler, højst 24)
faktor  = round3(round3(særfaktor) × måneder / 24)
fradrag = ceil0(årsydelse på beregningsdatoen × faktor)
```

Eksempel: 18 måneder til folkepensionsdatoen og særfaktor 1,246 giver faktor 1,246 × 18/24 = 0,935 (75 % af særfaktoren).

Årsydelsen opgøres som ved den øvrige proformakapitalisering (kapitaliseringsårets regulering, ingen 12-kr.-afrunding). Køn indgår ikke, fordi særfaktoren er kønsneutral. Fradrag 1 er uændret: de løbende ydelser fratrækkes til og med dagen før beregningsdatoen.

Regnestykket forklares med én tekst (`buildNedsatSaerfaktorForklaring`), fx: «Den løbende ydelse (60 %) omregnes til et kapitalbeløb. Ved 2 år eller mindre til folkepension bruges særfaktoren 1,245. Der er 3 mdr. til folkepensionsdatoen, så faktoren nedsættes forholdsmæssigt: 1,245 x 3/24 = 0,156.» På skærmen står den over proformalinjen på Differencekrav-fanen. I dokumentet står den kun under «Note» nederst i det valgbare bilag «Proformakapitalisering af rest-EET (ASL)», som også viser særfaktor, måneder og den nedsatte faktor – ikke på opgørelsessiden – og udelades, når bilaget fravælges.

**Undtagelse – ingen særfaktor i bekendtgørelsen.** Bekendtgørelserne fastsætter kun særfaktoren for skader fra 1. juli 2007. For ældre skader (hvis tabeller i stedet er «uden omsætningsmulighed» de sidste 2 år) opgøres resten fortsat som de tilbageværende løbende ydelser:

```
måneder = præcis månedsoptælling fra beregningsdato til dagen før folkepensionsdato
fradrag = round0(måneder × månedlig løbende ydelse på beregningsdatoen)
```

Den månedlige ydelse beregnes efter samme løbende-ydelsesprincip som fane 2: årsydelsen afrundes til nærmeste hele kronebeløb deleligt med 12, og månedssatsen er årsydelsen divideret med 12.

Undtagelsen vælges alene ud fra skadedato før 1. juli 2007. Mangler en bekendtgørelse, tabel eller særfaktor for en nyere skade, blokeres beregningen med en konkret fejl. Manglende data må aldrig tavst udløse fradrag efter en anden metode.

Hvis beregningsdatoen er på eller efter folkepensionsdatoen, findes der ingen tilbageværende løbende ydelser, og fradrag 3 springes over.

#### Beregningsdato mere end 2 år før folkepension

Hvis beregningsdatoen ligger mere end 2 år før folkepensionsalderen, proformakapitaliseres rest-EET på beregningsdatoen.

Proformakapitaliseringen svarer til spørgsmålet:

"Hvad ville det tilbageværende løbende erhvervsevnetab være værd som éngangsbeløb, hvis det blev kapitaliseret på beregningsdatoen?"

Proformakapitaliseringen genbruger kapitaliseringslogikken fra fane 3 med disse afvigelser:
- kapitaliseringsdatoen = beregningsdatoen
- alle afgørelsestyper kan indgå
- 50 %-loftet gælder ikke
- bekendtgørelse og tabel opslås på beregningsdatoen
- folkepensionsalderen hentes centralt fra `src/data/folkepensionAlderRates.ts`

Proformakapitalisering er differencekravets egen beregningsteknik. Den kan derfor godt forekomme, selv om der i ASL-sporet aldrig er sket nogen faktisk kapitalisering.

### Forlig om ansvarsgrad

Er der indgået forlig om ansvarsgraden, reduceres differencekravet med forligsgraden. Feltet står på
**EET oplysninger** under «Erstatningsansvarsloven» (procent eller brøk, plus en valgfri forligsdato)
og deles med Erstatningsopgørelsen.

**Grundlaget er differencekravet EFTER alle fire fradrag – aldrig det rene EAL-krav.**

```
differencekrav = round0(differencekrav_før_forlig × forligsgrad)
```

Fane 4 reducerer i stedet det rene EAL-krav. Forskellen er tilsigtet: fane 4 opgør værdien af erhvervsevnetabet
efter erstatningsansvarsloven, og et forlig reducerer den værdi direkte. Differencekravet er det OVERSKYDENDE krav,
efter at ASL-ydelserne er fratrukket, og forliget reducerer netop det overskydende beløb. Ville differencekravet
reducere det rene EAL-krav, blev kravet markant for lavt. Værnene – påkrævet `forlig`-argument, ureduceret
`ealKravOre`, blokering ved ugyldigt forlig, ureduceret bilag – står i `eet-snapshot-contract.md` §4.1 og er
testdækket i `src/__tests__/domain/erhvervsevnetab/eetForligGrundlag.test.ts`.

Kun et gyldigt forlig under 100 % reducerer. Ved 100 % (eller intet forlig) er
`differencekrav = differencekrav_før_forlig`, og forligssætningen udelades: et forlig på 100 % er en atypisk
indtastning, og opgørelsen forudsætter i forvejen, at modparten har anerkendt ansvaret.

### Særreglen i differencekrav

#### Endelig afgørelse ≤ 2 år før folkepension, virkning før 2-årsgrænsen

Skadelidte har i denne situation:
- fået løbende ydelser fra virkningsdatoen til og med dagen før 2-årsgrænsen
- fået et kapitalbeløb på den indtastede kapitaliseringsdato

Differencekravet fratrækker derfor både de løbende ydelser og kapitalbeløbet.

#### Endelig afgørelse ≤ 2 år før folkepension, virkning på eller efter 2-årsgrænsen

Skadelidte har i denne situation:
- ikke fået løbende ydelser
- fået et kapitalbeløb på den indtastede kapitaliseringsdato

Differencekravet fratrækker derfor kun kapitalbeløbet.

#### Endelig afgørelse > 2 år før folkepension, eller ikke-endelig afgørelse

I disse situationer er der ikke sket tvungen fuldkapitalisering efter hovedreglen. Differencekravet fraviger derfor ASL-forløbet på ét punkt:
- løbende ydelser fratrækkes kun til og med dagen før beregningsdatoen, dog aldrig efter dagen før folkepensionsdatoen
- hvis beregningsdatoen ligger inden for eller præcis 2 år til folkepension, og beregningsdatoen er før folkepensionsdatoen, proformakapitaliseres rest-EET med særfaktoren nedsat forholdsmæssigt (måneder til folkepensionsdatoen / 24); uden særfaktor i bekendtgørelsen (skader før 1. juli 2007) fratrækkes i stedet de resterende løbende ydelser frem til dagen før folkepensionsdatoen
- hvis beregningsdatoen ligger mere end 2 år før folkepension, proformakapitaliseres hele rest-EET på beregningsdatoen

---

## Del 2 – Teknisk reference for programmeringsassistenter

### Primære filer

- `src/domain/erhvervsevnetab/eetCalculationGraph.ts` – `computeEetDifferencekravCalculation` bygger grafen.
- `src/domain/erhvervsevnetab/eetDifferencekravCalculation.ts` – `composeEetDifferencekravCalculation` samler
  issues og fradrag.

### Interne hjælpefunktioner

| Funktion | Beskrivelse |
|---|---|
| `computeProformaKapitalisering(args, issues)` | Proformaberegning på beregningsdatoen; ved ≤ 2 år til folkepension med forholdsmæssigt nedsat særfaktor |
| `computeResterendeLoebendeYdelser(args, issues)` | Opgør resterende løbende ydelser frem til folkepensionsalderen ved beregningsdato inden for 2-årsgrænsen, når bekendtgørelsen ingen særfaktor har |
| `resolveLoebendeEetPct(afgoerelser, kapitaliseringer)` | Bestemmer tilbageværende løbende EET-procent |
| `skalFradragForetages(afgoerelseType, skadedato)` | Afgør om en afgørelse skal fratrækkes |
| `computeTilbagevirkendeKraftFradrag(midlertidig, endelig)` | Beregner fradraget når en endelig afgørelse gør midlertidig ydelse endelig med tilbagevirkende kraft (toggle), afkortet ved 2-årsgrænsen |
| `resolveAfkortetMidlertidigFradragTil(midlertidig, endelig)` | Afkorter det altid foretagne fradrag for midlertidige ydelser (skader før 16-06-2011) ved 2-årsgrænsen |

### Issues

Se [fejlkatalog.md](./fejlkatalog.md), herunder proformafejlene (fradrag 3) og mer-erstatningens fejl (fradrag 4).

---

## Kapitaliseringsdatoen og TAF

Udviklerens afgørelse:

> Det forudsætningsvise udgangspunkt for delvist endelige afgørelser er, at de i forhold til TAF burde
> behandles som endelige erhvervsevnetabsafgørelser, altså stoppe retten til TAF på
> kapitaliseringstidspunktet. Men der vil hypotetisk set kunne opstå situationer, hvor TAF alligevel
> fortsætter efter kapitalisering af en delvist endelig EET-afgørelse. Det er et alvorligt og absolut
> krav, at der ved TAF efter kapitaliseringsdatoen for en delvist endelig EET-afgørelse gives meddelelse
> til brugeren, men det skal kun være gule, ikke-blokerende advarsler.

Ligger en TAF-periode på Erstatningsopgørelsen på eller efter kapitaliseringsdatoen for en delvist endelig afgørelse,
får rækkens datoer en gul ring, og «Fejl og advarsler» viser en linje med link. Beregningen er uændret. Reglen er
normativ i `eo-snapshot-contract.md` §2.2a og `domain-boundary-contract.md` §9 pkt. 11
(`resolveTafEfterKapitaliseringAdvarsler`).

**Afgrænsning:** EO kender kun kategorierne «midlertidig» og «endelig»; en delvist endelig afgørelse har intet eget
felt på EO oplysninger, og ved skader før 16-06-2011 må brugeren registrere den som «midlertidig» for at afgrænse TAF.
Fradraget for `midlertidigt_eet` i TAF er ubetinget – uden 2011-grænse og uden afgørelsestype-afhængighed – hvilket
er i orden efter reglen. En automatisk afskæring ved kapitaliseringen kræver en ny specifikation fra udvikleren.
