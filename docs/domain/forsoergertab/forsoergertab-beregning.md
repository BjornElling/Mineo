# Forsørgertab

## 1. Formål

Dette dokument fastlægger den normative beregningslogik for forsørgertab i Mineo. Snapshot, dokumentgate,
feltvisning, tællemetoden for allerede udbetalte måneder og visningen af forsørgertabserstatningen står i
`src/contracts/forsoergertab-snapshot-contract.md` og gentages ikke her.

Forsørgertab beregnes som:

```text
Nettokrav = max(0, ealKrav - aslLobendeYdelserTotal - aslKapitalbelob)
```

Begge led beregnes udelukkende på baggrund af data i `forsoergertab`, `faellesAarsloen` og `stamdata`.
Persisted data fra `erhvervsevnetab` bruges ikke.

## 2. Input

### `forsoergertab`

| Felt | Type | Betydning |
|---|---|---|
| `efterladteFodselsdato` | `ISODateString` | Den efterladte ægtefælle/samlevers fødselsdato. Senest virkningsdatoen (samme dag tilladt) |
| `beregningsdato` | `ISODateString` | Omsætningstidspunktet |
| `virkningsdato` | `ISODateString` | Virkningsdatoen for de løbende ASL-ydelser. Feltet hedder «Virkningsdato» overalt |
| `tilkendtForPeriodeAar` | `number` | Tilkendt periode i hele år, 1-10 |
| `koen` | `Koen` \| `undefined` | Skadelidtes køn («Skadelidtes køn»). Bruges kun til tabelopslag ved beregningsdato før 2015-03-01; synlighed og krav står i kontrakten §4 |

### `faellesAarsloen`

| Felt | Type | Betydning |
|---|---|---|
| `aslAarsloen` | `AmountValue` | Årsløn til ASL-beregningen |
| `ealAarsloen` | `AmountValue` | Årsløn til EAL-beregningen, med `aslAarsloen` som fallback |

### `stamdata`

| Felt | Type | Betydning |
|---|---|---|
| `skadedato` | `ISODateString` | Skadedato (anmeldelsesdato ved erhvervssygdom) |
| `skadelidteFodselsdato` | `ISODateString` | Skadelidtes fødselsdato. Bruges kun til EAL-aldersreduktion |

## 3. Overordnede valideringsregler

Disse forhold er blokerende fejl og forhindrer download af specifikationen:

- `beregningsdato`, `virkningsdato`, `tilkendtForPeriodeAar`, `skadedato` eller `efterladteFodselsdato` mangler
- EAL-årsløn eller ASL-årsløn kan ikke fastlægges, er 0 eller negativ
- ASL-årslønnen overstiger årslønsmaksimum for skadesåret (§5.1)
- `tilkendtForPeriodeAar` er ikke et heltal mellem 1 og 10
- `beregningsdato < virkningsdato`; begge felter markeres med fejl, og EAL-delen vises fortsat
- `efterladteFodselsdato > virkningsdato` (feltet markeres rødt; EAL-delen vises fortsat)
- Årslønsmaksimum mangler for skadesåret, beregningsåret eller et mellemliggende år i ydelsesperioden
- Forsørgertabets minimumsbeløb mangler for beregningsåret (§4.4)
- Der kan ikke findes relevant kapitaliseringsbekendtgørelse, eller dens tabeldata mangler
- Folkepensionsalderen eller den efterladtes alder kan ikke fastlægges
- Der kan ikke findes relevant forsørgertabstabel eller aldersrække (§7.2)
- Der kræves køn til tabelopslag, men køn er ikke valgt

## 4. EAL-krav

### 4.1 Hovedregel

Forsørgertabet udgør 30 % af det erhvervsevnetab, afdøde ville have haft ved et **fuldt** tab af
erhvervsevnen. Det er altså ikke et erhvervsevnetab på 30 %, der beregnes, men 30 % af et
erhvervsevnetab på 100 %.

EAL-kravet beregnes ved at genbruge EET efter EAL-logikken (`docs/domain/eet/eal-beregning.md`) med disse faste
regler:

- EET-procenten er fast `100`
- `beregningsdato` kommer fra `forsoergertab.beregningsdato`
- `skadedato` kommer fra `stamdata.skadedato`
- skadelidtes fødselsdato kommer fra `stamdata.skadelidteFodselsdato`
- `ealAarsloen` prioriteres
- `aslAarsloen` bruges som fallback, hvis `ealAarsloen` ikke findes
- der sendes intet forlig om ansvarsgrad; Forsørgertab har ingen forligsfelter

Beregningen er en selvstændig wrapperfunktion, `computeForsoergertabEalKrav` i
`src/domain/forsoergertab/forsoergertabEalKrav.ts`, som kalder den fælles EAL-beregning
(`computeEetEalCalculation`) med en fast override på 100 % og derefter tager forsørgertabets andel.

### 4.2 Rækkefølge og de to lovbestemte grænser

Grænserne rammer to forskellige størrelser, og rækkefølgen er derfor normativ:

```text
eetBeregnet   = round0(reguleretAarsloen * 10 * 100 %)
eetMaks       = erhvervsevnetabEalMax[beregningsaar]
eetAnvendt    = min(eetBeregnet, eetMaks)

forsoergertabBeregnet = round0(eetAnvendt * 30 %)
forsoergertabMin      = foersoergertabEalMin[beregningsaar]
forsoergertabAnvendt  = max(forsoergertabBeregnet, forsoergertabMin)

aldersreduktionBeloeb = round0(forsoergertabAnvendt * (aldersreduktionPct / 100))
ealKrav               = max(0, forsoergertabAnvendt - aldersreduktionBeloeb)
```

- **Maksimumsbeløbet** for erhvervsevnetab efter EAL rammer det fulde erhvervsevnetab, altså **før**
  andelen på 30 % tages. EAL-årslønnen har intet loft; loftet ligger på det beregnede beløb.
- **Mindstebeløbet** for forsørgertab rammer den færdige andelsberegning, altså **efter** at de 30 %
  er taget.
- Aldersreduktionsprocenten er EAL-beregningens, opgjort på skadelidtes alder på skadedatoen.

### 4.3 Afrunding

`ealKrav` følger samme afrundingsregler som EET efter EAL og ender som helt kronebeløb.

### 4.4 Eksponering til UI og dokument

- `eetPct`, `eetBeregnetOre`, `eetMaksOre`, `eetAnvendtOre`, `eetReduceretTilMaks`: det fulde erhvervsevnetab
  og maksimumsgrænsens virkning
- `forsoergertabPct`, `forsoergertabBeregnetOre`, `forsoergertabAnvendtOre`: andelen og mindstebeløbets virkning
- `foersoergertabEalMinSatsOre`: minimumssatsen for beregningsåret (eller `null` hvis data mangler)
- `foersoergertabForhoejtetTilMin`: `true` hvis forhøjelse er sket, ellers `false`

Mangler minimumssatsen for beregningsåret, fejler beregningen lukket med
`foersoergertab-eal-min-missing`; et forsørgertabskrav beregnes ikke uden minimumsgaranti.

## 5. ASL-ydelser

### 5.1 Årsløn

ASL-beregningen følger samme struktur som ASL-kapitalisering i EET:

```text
aslAarsloenAfrundet1000 = roundNearest1000(aslAarsloen)
benyttetAarsloen = aslAarsloenAfrundet1000
```

En ASL-årsløn over maksimum for skadesåret giver en blokerende fejl. Den må
ikke reduceres stiltiende til maksimum; den samme regel håndhæves både af den
fælles feltvalidering og af den direkte beregningsmotor.

### 5.2 Årlig ASL-erstatning

Den løbende forsørgertabsydelse efter ASL udgør 30 % af skadelidtes ASL-årsløn opreguleret til beregningsåret.

Opregulering:

```text
opreguleringsfaktor = aarsloenMax[beregningsaar] / aarsloenMax[skadesaar]
opreguleretAarligYdelse = round2(0.30 * benyttetAarsloen * opreguleringsfaktor)
```

Normativ præcisering:

- Der beregnes ikke grundløn i forsørgertab efter ASL.
- Der anvendes en fast forsørgertabsprocent på 30 % i den løbende ASL-ydelse.
- Der anvendes ikke særskilt AM-bidragsreduktion i den løbende ASL-ydelse.
- Der sker ikke oprunding til nærmeste højere beløb deleligt med 12.
- Der sker alene afrunding til 2 decimaler på den opregulerede årlige ydelse.
- `opreguleretAarligYdelse` bruges **udelukkende** som grundlag for kapitalisering (§8). De løbende ydelsers månedlige beløb beregnes efter en separat formel i §5a.4, som bruger `ceilNearest12` i stedet for `round2`.

### 5.3 Resterende periode

Ydelserne behandles som månedsvise ydelser. De allerede udbetalte måneder er summen af de løbende ydelsers
månedstal (§5a.5) og tælles dermed dagbaseret; reglen og begrundelsen står i kontrakten §4A.

```text
alleredeUdbetaltMaaneder = sum af lobendeYdelser[].maaneder
samletMaaneder           = tilkendtForPeriodeAar * 12
resterendeMaanederTotal  = max(0, samletMaaneder - alleredeUdbetaltMaaneder)
```

`resterendeMaanederTotal` bevarer decimalerne. Først ved opslaget i kapitaliseringstabellen afkortes resten til
hele år og måneder:

```text
resterendeAar      = floor(resterendeMaanederTotal / 12)
resterendeMaaneder = floor(resterendeMaanederTotal % 12)
```

Eksempel: virkningsdato 29-02-2024, beregningsdato 01-03-2024 og tilkendt periode 1 år giver
1/29 ≈ 0,03448 udbetalte måneder (kun 29-02-2024), en rest på ≈ 11,96552 måneder og opslagsnøglen 0 år og
11 måneder.

Brugerfladen og dokumentet viser opslagsnøglen som hele år og måneder («0 år og 11 måneder») under etiketten
«Resterende periode (hele år og måneder)».

Hvis `resterendeMaanederTotal === 0`, er `aslKapitalbelob = 0`, og der skal ikke foretages tabelopslag.

## 5a. Løbende ydelser (fradrag)

### 5a.1 Formål

Ud over kapitaliseringen af den fremtidige resterende periode fradrages de løbende ydelser, der allerede er
forfaldne i perioden fra virkningsdatoen til og med dagen før beregningsdatoen. Fra beregningsdatoen dækker
kapitaliseringen (udviklerens afgørelse, som på Erhvervsevnetab).

### 5a.2 Afgrænsning

- Fra-dato: `virkningsdato` (inklusiv)
- Til-dato: den mindste af `beregningsdato - 1 dag` og `virkningsdato + tilkendtForPeriodeAar - 1 dag` (inklusiv)
- Perioden afkortes altså af periodens naturlige slutdato, hvis den falder før dagen før beregningsdatoen.
- Hvis til-dato beregnet som ovenfor er tidligere end `virkningsdato`, er tabellen tom og `aslLobendeYdelserTotal = 0`.

### 5a.3 Opdeling i kalenderårsrækker

Der beregnes én række pr. kalenderår. Skæringen sker ved kalenderårsskiftet (1. januar).

### 5a.4 Månedlig ydelse pr. år

**Skadesåret:**

```text
aarligYdelseSkadesaar = ceilNearest12(0,30 × benyttetAarsloen)
maanedligYdelse = aarligYdelseSkadesaar / 12
```

**Øvrige år** (også år før skadesåret, hvor faktoren er under 1):

```text
aarligYdelseForAar = ceilNearest12(0,30 × benyttetAarsloen × (aarsloenMax[år] / aarsloenMax[skadesaar]))
maanedligYdelse = aarligYdelseForAar / 12
```

`ceilNearest12(x)` = mindste heltal deleligt med 12, som er ≥ x.

### 5a.5 Måneder pr. delperiode

Delvise måneder beregnes dag for dag som 1/x-del af en månedlig ydelse, hvor x er antallet af kalenderdage i den pågældende måned.

```text
delvisFirsteMaaned = (daysInMonth(startMaaned) - startDag + 1) / daysInMonth(startMaaned)
fulde måneder = antal hele kalendermåneder mellem første og sidste delvis måned
delvisSidsteMaaned = slutDag / daysInMonth(slutMaaned)
maaneder = delvisFirsteMaaned + fuldeMaaneder + delvisSidsteMaaned
```

Særtilfælde: hvis start- og slutdato er i samme måned:

```text
maaneder = (slutDag - startDag + 1) / daysInMonth(maaned)
```

`maaneder` afrundes ikke; den vises med fem decimaler.

### 5a.6 Ydelse i alt pr. række

```text
ydelseIAlt = round0(maanedligYdelse × maaneder)
```

### 5a.7 Samlet fradrag

```text
aslLobendeYdelserTotal = sum af alle rækkers ydelseIAlt
```

Da hvert `ydelseIAlt` allerede er afrundet til 0 decimaler med `round0`, er summen altid et heltal. Der foretages ingen yderligere afrunding på summationsniveauet.

## 6. Kapitaliseringsbekendtgørelse og tabelvalg

### 6.1 Bekendtgørelse

Bekendtgørelse vælges med samme opslag som i EET:

```text
resolveKapitaliseringsbekendtgoerelseId(skadedato, beregningsdato)
```

Folkepensionsalderen for den efterladte på beregningsdatoen fastlægges direkte i `src/data/folkepensionAlderRates.ts` (`getFolkepensionAlder`) – ikke via et EET-tabelvalg for den efterladtes fødselsdato. Bekendtgørelsen bruges alene til at vælge forsørgertabstabel.

### 6.2 Relevant forsørgertabstabel

Den relevante forsørgertabstabel vælges ud fra:

- skadedato
- beregningsdato
- om bekendtgørelsen bruger kønsneutral eller kønsopdelt forsørgertabstabel
- køn, når beregningsdato er før 2015-03-01

Normative regler:

- Hvis `beregningsdato >= 2015-03-01`, anvendes kønsneutral forsørgertabstabel.
- Hvis `beregningsdato < 2015-03-01`, anvendes kønsafhængig forsørgertabstabel.
- Når `beregningsdato < 2015-03-01`, er `koen` påkrævet input.
- Systemet skal kunne slå korrekt op i `forsoergertabTabellerMaend` og `forsoergertabTabellerKvinder`.
- Tabellen vælges udelukkende fra kildens `forsoergertabTabelvalg`: det seneste afsnit med `skadedatoFra ≤ skadedato`.
  Et kønsopdelt afsnit angiver `tabelMaend`/`tabelKvinder`, et kønsneutralt `tabel`. Domænekoden har ingen
  egen tabelliste pr. bekendtgørelse.
- Hvis afsnittets kønsopdeling ikke svarer til reglen ovenfor, eller tabellen mangler, er det en blokerende fejl.
  Integritetskontrollen sikrer, at det ikke sker med registrets kilder.

Den samlede kapitaliseringsaggregator (`src/data/kapitalisering/kapitaliseringsTabeller/index.ts`)
eksponerer derfor pr. bekendtgørelse:

- `forsoergertabTabelvalg`
- `forsoergertabTabeller`
- `forsoergertabTabellerMaend`
- `forsoergertabTabellerKvinder`

### 6.3 Afgrænsning mod afløsningsbeløb efter ældre love

Kapitaliseringsvejledningerne kan desuden indeholde særskilte tabeller med «Værdi af afløsningsbeløb ved det fyldte 65./67. år». De bruges efter de ældre arbejdsskadelove til at forhøje kapitalbeløbet for efterladte, som særskilt er berettiget til et afløsningsbeløb. De må ikke forveksles med de ovenstående restperiodetabeller.

Mineo accepterer skader/anmeldelser fra 1. januar 2005. De ældre ordninger med afløsningsbeløb ligger derfor uden for den understøttede sagsflade. Forsørgertab-beregningen anvender alene restperiodetabellerne og tilføjer ikke et afløsningsbeløb.

## 7. Kapitalfaktor

### 7.1 Alder

Den efterladtes alder beregnes som fyldt alder i hele år på beregningsdatoen.

```text
alderHeleAar = calculateAgeYearsMonths(efterladteFodselsdato, beregningsdato).years
```

### 7.2 Aldersrække

Normalt har tabellen en række for hver alder, og der bruges eksakt match.

Normative regler:

- Find rækken hvor `alder === alderHeleAar`
- Angiver kilden kun udvalgte aldre (BEK 1068/2003 tabel D og E: 18, 20, 25, …, 50–66), foreskriver dens § 3
  mellemliggende faktorer: rækken interpoleres lineært pr. kolonne mellem nærmeste lavere og højere alder.
- Ligger alderen uden for tabellens aldre, skal systemet vise fejl og ikke beregne
- Der må aldrig bruges nærmest lavere eller nærmest højere alder i stedet for interpolation

### 7.3 Faktor for restperiode

Forsørgertabstabellen indeholder faktorer for hele år.
Når restperioden indeholder både år og måneder, skal der interpoleres lineært mellem hele år i overensstemmelse med BEK nr. 1276 af 28. november 2024 § 3, stk. 2.

Hvis `faktorerPraHeleAar` er 0-indekseret, gælder:

- `faktorerPraHeleAar[0]` = faktor for 1 år
- `faktorerPraHeleAar[1]` = faktor for 2 år
- `faktorerPraHeleAar[n - 1]` = faktor for `n` år

Regler:

- Ved `0 år og 0 måneder` bruges ingen faktor, fordi kapitalbeløbet allerede er `0`
- Ved `0 år og X måneder` interpoleres mellem `0` og faktoren for `1 år`
- Ved `X hele år og 0 måneder` bruges faktoren for `X år` direkte
- Ved `X hele år og Y måneder`, hvor `0 < Y < 12`, interpoleres mellem faktoren for `X år` og faktoren for `X + 1 år`

Formel:

```text
faktorX = faktor for X år
faktorXplus1 = faktor for X + 1 år
interpoleretFaktor = faktorX + (faktorXplus1 - faktorX) * (Y / 12)
```

Særligt for `0 år og X måneder`:

```text
interpoleretFaktor = faktorFor1Aar * (X / 12)
```

Kapitalfaktoren afrundes til 3 decimaler.

Hvis der mangler en nødvendig faktor i tabellen for interpolation, er det en blokerende fejl.

## 8. Kapitalbeløb

### 8.1 Folkepensionsalder nået på beregningsdatoen

Hvis den efterladte på beregningsdatoen har nået folkepensionsalderen, fastlagt centralt i `src/data/folkepensionAlderRates.ts` med efterladtes fødselsdato og beregningsdatoen, beregnes der ikke kapitalværdi af resterende løbende ydelser:

- der udføres intet opslag i forsørgertabstabel
- `kapitalbelob = 0`
- dette er ikke en fejltilstand

ASL-boksen viser i denne situation rækken «Værdien af løbende ydelser efter folkepensionsalderen udgør» med 0 kr.,
uden mellemregning for kapitalfaktor eller kapitaliseringstabel.

### 8.2 Kapitalbeløb i øvrige tilfælde

```text
kapitalbelob = ceil0(opreguleretAarligYdelse * kapitalfaktor)
```

Normative regler:

- Den årlige ydelse er allerede afrundet til 2 decimaler
- Kapitalfaktoren er afrundet til 3 decimaler
- Slutproduktet afrundes opad til nærmeste hele krone

## 9. Nettoresultat

```text
nettokrav = max(0, ealKrav - aslLobendeYdelserTotal - aslKapitalbelob)
```

Alle fire outputtal vises som hele kronebeløb i boksen «Beregnet forsørgertab»: «EAL-krav», «Løbende ydelser
(efter ASL)», «Kapitalbeløb (efter ASL)» og «Forsørgertabserstatning». Visningen af et negativt regnestykke står i
kontrakten §4B.

## 10. UI

Siden består af disse bokse i rækkefølge:

1. **Beregning:** «Beregningsdato» og «Download specifikation».
2. **Grundlæggende oplysninger:** skadelidtes fødselsdato og skadedato vist read-only fra Stamdata med link til
   feltet (kontrakten §4), «Skadelidtes køn» når det er relevant, «Skadelidtes årsløn (efter ASL)», «Virkningsdato»,
   «Tilkendt for periode», «Efterladte ægtefælle/samlevers fødselsdato» og «Skadelidtes årsløn efter EAL (hvis
   forskellig fra ASL)».
3. **Beregnet forsørgertab** (§9).
4. **EAL-krav.**
5. **ASL-ydelser.**

EAL-kravets boks indledes med den pædagogiske linje «Forsørgertabserstatning beregnes som 30 % af skadelidtes fulde
erhvervsevnetab (jf. EAL § 13)» og viser derefter mellemregningen med underoverskrifterne «Årsløn», «Fuldt
erhvervsevnetab» (det fulde tab og maksimumsgrænsen), «Forsørgertab» (andelen på 30 % og mindstebeløbet),
«Aldersreduktion» og «Beregnet EAL-krav». Grænserne vises som «Maksimalt erhvervsevnetab i beregningsåret ÅÅÅÅ» og
«Mindste erstatningsniveau i beregningsåret ÅÅÅÅ»; sætningen efter hver grænse siger, om den har ændret beløbet
(«Skadelidtes erhvervsevnetab reduceres til det lovbestemte maksimum» / «… skal ikke reduceres, dvs. udgør» og «Det
beregnede forsørgertab skal forhøjes til minimum, dvs. udgør» / «… skal ikke forhøjes, dvs. udgør»). Afrundede led
bærer kun «(afrundet)»; ved 0 % aldersreduktion vises ingen formel (`eal-beregning.md` trin 3).

## 11. Domænesnit

Beregningen er skåret op i disse moduler under `src/domain/forsoergertab/`:

- `forsoergertabEalKrav.ts`, `forsoergertabAslYdelser.ts`, `forsoergertabCalculation.ts` – beregningen
- `forsoergertabTypes.ts` – typerne
- `forsoergertabSnapshot.ts`, `forsoergertabReaderProjection.ts`, `forsoergertabIssueFields.ts`,
  `forsoergertabDownloadGate.ts`, `forsoergertabDocumentDefinition.ts` – snapshot, feltfejl og dokumentgate
  (kontrakten)
- `forsoergertabLabels.ts`, `forsoergertabEalTekster.ts` – delte tekster for skærm og dokument

### `computeForsoergertabEalKrav`

- bygge syntetisk input til EAL-beregningen
- tvinge EET-procent til 100
- tage forsørgertabets andel på 30 % af det maksimumsreducerede erhvervsevnetab (§4.2)
- forhøje til minimumssatsen og eksponere `foersoergertabEalMinSatsOre`/`foersoergertabForhoejtetTilMin` (§4.4)
- beregne aldersreduktion og EAL-krav af den færdige andelsberegning
- returnere EAL-computation og issues

### `computeForsoergertabAslYdelser`

- validere ASL-input
- beregne opreguleret årlig ydelse
- beregne de løbende ydelsers rækker og samlede fradrag (§5a)
- beregne restperiode af rækkernes sum (§5.3)
- vælge bekendtgørelse og kønsopdelt eller kønsneutral tabel
- finde aldersrækken (eksakt eller interpoleret, §7.2)
- afkorte kapitalisering helt, når folkepensionsalderen er nået på beregningsdatoen
- interpolere kapitalfaktor
- beregne kapitalbeløb

`FORSOERGERTAB_MISSING_INPUT_ISSUE_IDS` i samme fil er sættet af issues, der alene betyder «ikke udfyldt endnu»;
dokumentgaten læser det for at skelne en mangel fra en afvist beregning.

### `computeForsoergertabCalculation`

- kalde EAL- og ASL-delen, hver kun når dens egen dependency-gruppe ikke er blokeret (`ealBlocked`/`aslBlocked`)
- aggregere issues
- beregne nettokrav, når begge led er gyldige

## 12. Tests

Testfladen ligger i `src/__tests__/domain/forsoergertab/`: `forsoergertabCalculation.test.ts` (domæneberegningen),
`forsoergertabIndependentOracle.test.ts` (uafhængigt håndregnet facit), `forsoergertabKapitaliseringstabelvalg.test.ts`
(tabelvalg fra kilden) samt `forsoergertabSnapshot.test.ts`, `forsoergertabReaderProjection.test.ts`,
`forsoergertabIssueFields.test.ts`, `forsoergertabEngineGate.test.ts` og `forsoergertabDownloadGate.test.ts`.
