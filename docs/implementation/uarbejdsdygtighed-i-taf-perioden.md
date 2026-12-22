# Fuld og delvis uarbejdsdygtighed i TAF-perioden

Status: **PLANLAGT** – gennemføres på en særskilt branch. Afgørelserne står i §11. Beregningsgrundlaget i dagsløn (§4.4a) er et foreløbigt
udgangspunkt, som udvikleren har accepteret at arbejde ud fra.

Planen beskriver, hvordan erstatningsopgørelsen skal stoppe «overkompensationen» (12 måneders løn plus feriegodtgørelse),
når skadelidte ikke længere er fuldt uarbejdsdygtig.

Rækkefølgen er: overblik (§1), forudsætninger (§2), programmet i dag (§3), løsningen (§4), advarsler (§5), dokumenterne (§6),
gamle filer (§7), særtilfælde (§8), afledte virkninger (§9), KL-planen (§10), afgørelser og spørgsmål (§11), udførelse (§12) og facit (§13).

---

## 1. Overblik

**Løsningen er en kolonne «Tilstand» i tabellen «Samlet TAF-periode»**, hvor hver periode er «Uarbejdsdygtig» eller «Delvist
uarbejdsdygtig». Ved løn under ferie indtaster brugeren det faktiske ferietillæg, og programmet omregner det selv til
feriegodtgørelse i de perioder, hvor skadelidte er fuldt uarbejdsdygtig.

**Opgørelsen har ét beregningsgrundlag, og grundlaget afgør mekanikken** (§4.4 og §4.4a). Måneder bruges kun, når alle job i
beregningsperioden har løn under ferie og almindelig løn på helligdage. Ellers opgøres alle job i dagsløn:

| | Måneder | Dagsløn |
|---|---|---|
| Fuldt uarbejdsdygtig | 12 måneders løn + 12,5 % eller 15 % feriegodtgørelse | Løn for alle arbejdsdage + feriegodtgørelse |
| Delvist uarbejdsdygtig | 12 måneders løn + ferietillæg | Løn for arbejdsdage **uden for ferien** + feriegodtgørelse |
| Hvad skifter? | **Satsen** | **Antallet af dage** |
| Hvem gør det? | Programmet, ud fra «Tilstand» | Brugeren, ved at registrere ferien. Programmet minder om det |

**Eksempel 1 – måneder.** 35.000 kr. pr. måned, 1 % ferietillæg, ret til 6. ferieuge, uden pension:

| Et år | Beregning | Forventet indkomst |
|---|---|---:|
| Fuldt uarbejdsdygtig hele året (som i dag) | 12 × 40.250 | 483.000 kr. |
| 6 måneder fuldt, 6 måneder delvist | 6 × 40.250 + 6 × 35.350 | 453.600 kr. |
| Delvist uarbejdsdygtig hele året | 12 × 35.350 | 424.200 kr. |

I dag giver alle tre rækker 483.000 kr., medmindre brugeren selv deler opgørelsen op.

**Eksempel 2 – dagsløn.** 1.400 kr. pr. dag og 12,5 % feriegodtgørelse (1.575 kr.), et år med 250 arbejdsdage:

| Et år | Beregning | Forventet indkomst |
|---|---|---:|
| Fuldt uarbejdsdygtig | 250 × 1.575 | 393.750 kr. |
| Delvist uarbejdsdygtig, 25 feriedage registreret | 225 × 1.575 | 354.375 kr. |
| Delvist uarbejdsdygtig, **ferien glemt** | 250 × 1.575 | 393.750 kr. |

Den sidste linje er fejlen, som kun en advarsel kan fange. Et skift af «Tilstand» ændrer ikke i sig selv noget i dagsløn.

---

## 2. Juridiske og faktuelle forudsætninger

### 2.1 Fastlagt af udvikleren

1. **Fuldt uarbejdsdygtig:** Erstatningen svarer til 12 måneders løn om året plus feriegodtgørelse, selv om de 12 måneders løn
   allerede dækker ferien. Det følger af samspillet mellem ferieloven og erstatningsansvarsloven.
2. **Ikke længere fuldt uarbejdsdygtig:** Overkompensationen bortfalder.
   - Ved løn under ferie gives 12 måneders løn og ferietillæg.
   - Uden løn under ferie gives erstatning for de uger, hvor skadelidte ellers ville have arbejdet, men ikke for ferien. Dertil
     kommer feriegodtgørelsen. Det er i praksis ca. 46 uger plus feriegodtgørelse.
3. **Feriegodtgørelsen er 12,5 %**, eller 15 % ved ret til 6. ferieuge.
4. **Et forhøjet ferietillæg** lægges kun til med den del, der overstiger 1 %. Den første procent er omregnet til de 12,5 % eller 15 %.
5. **Fleksjob** er ikke fuld uarbejdsdygtighed.
6. En lønmodtager får enten ferietillæg eller feriegodtgørelse, aldrig begge. Løn under ferie giver ferietillæg.
7. Årsløn (årslønsberegningen) er ikke omfattet af reglen. Dér opgøres den faktiske ferieydelse.
8. **Fuld sygeløn giver 0 kr. i tab.** Ferieydelsen regnes ens i den forventede og den faktiske løn.
9. **Sygeferiegodtgørelse trækkes fra i begge tilstande**, også ved delvis uarbejdsdygtighed og løn under ferie.
10. **Er skadelidte fuldt arbejdsdygtig, er der ikke hjemmel til et krav.** En sådan periode hører ikke til i TAF-tabellen.

Kilder i repoet: `docs/domain/taf/feriegodtgoerelse-under-sygemelding.md` og `src/contracts/feriepenge-begreber-contract.md`.

### 2.2 Afgrænsning af «fuldt uarbejdsdygtig»

Fastlagt af udvikleren:

- Bliver skadelidte igen fuldt uarbejdsdygtig, gælder reglen igen fra den dato.
- Tilstanden gælder personen og derfor alle ansættelsesforhold på samme tid.
- «Fuldt uarbejdsdygtig» afgøres af helbredet, ikke af om ansættelsen består. En opsagt skadelidt, der fortsat ikke kan arbejde,
  er omfattet.

### 2.3 Faktiske forhold

- Ferietillægget er mindst 1 %. Kommunalt er det samlet 1,95–2,98 %.
- En fuldt sygemeldt holder normalt ikke ferie, fordi sygdom er en feriehindring. Registreret ferie i en sådan periode er derfor
  et tegn på, at tilstanden eller ferien er forkert.
- Sygeløn er normalt under fuld uarbejdsdygtighed. Lønindkomst er derfor ikke i sig selv et tegn på arbejde (§5.2).
- Erstatningsopgørelsen har i dag intet felt for ret til 6. ferieuge. **Uden det kan programmet ikke omregne et ferietillæg.**

---

## 3. Programmet i dag

- `tafPerioder` har `fra`, `til` og `loseFeriedage`, men ingen tilstand. Tilstødende rækker lægges sammen, før der regnes.
- Hvert ansættelsesforhold har én feriesats, som bruges i beregningsgrundlaget, reguleringen, den forventede indkomst og
  fradraget for faktisk løn.
- Vejledningen beder ved løn under ferie brugeren om selv at omregne ferietillægget til 12,5 % eller 15 %.
- **TAF opgøres i måneder**, når alle ansættelsesforhold med løn i beregningsperioden har «Fuld løn under ferie» = Ja og almindelig
  løn på helligdage. Ferie fradrages da ikke.
- **TAF opgøres i arbejdsdage**, når blot ét ansættelsesforhold afviger, eller ved angivet dagsløn. Helligdage fradrages da.
  Registreret ferie og løse feriedage fradrages også. Har et ansættelsesforhold løn under ferie, udgår lønnen for feriedagene af dets
  indkomst (`udgaarLoenUnderFerie`, §4.4a).
- «Helbredsforhold» og «Arbejdssituation» beskriver kun status ved periodens udløb og indgår ikke i beregningen.

---

## 4. Løsningen

### 4.1 Kolonnen «Tilstand»

| Fra o.m. | Til o.m. | Tilstand | TAF-måneder |
|---|---|---|---:|
| 01-03-2025 | 31-08-2025 | Uarbejdsdygtig | 6 |
| 01-09-2025 | 31-12-2025 | Delvist uarbejdsdygtig | 4 |

- Kolonnen vises altid, både i måneder og arbejdsdage. Den står efter datoerne og før «Løse ferie-/feriefridage». Den virker som
  «Tilstand» i svie/smerte-tabellen.
- **Der er intet forvalg på en ny række.** Valget kan betyde ca. 14 % af kravet og skal træffes bevidst. En række med datoer uden
  tilstand er en manglende indtastning: ingen rød ring, men en blokerende linje i «Fejl og advarsler».
- En tooltip ved overskriften forklarer: «Vælg 'Delvist uarbejdsdygtig' fra den dag, skadelidte ikke længere er fuldt sygemeldt –
  også ved fleksjob. Fra den dato beregnes der ikke længere feriegodtgørelse oven i løn under ferie.»
- **Der er kun de to valg.** Er skadelidte fuldt arbejdsdygtig, er der ikke hjemmel til et krav, og perioden skal ikke stå i tabellen.
- De eksisterende regler om overlap er uændrede. Skiftedatoen må kun stå i én af rækkerne.
- Den gule advarsel om en sammenhængende periode i to rækker må kun vises, når rækkerne har **samme** tilstand.

### 4.2 Satsfeltet

| «Fuld løn under ferie» | Feltet hedder | Rød, blokerende | Gul, ikke-blokerende |
|---|---|---|---|
| Ja | **Ferietillæg** | 12 % og derover; under 0,5 % | Under 1 %; over 6 % |
| Nej | **Feriegodtgørelse** | Under 12 %; over 25 % | Over 20 % |

- **Rød besked ved Ja og 12 % eller mere:** «12,5 % er en feriegodtgørelse. Ved løn under ferie angives ferietillægget – typisk 1 %.
  Programmet omregner det selv, mens skadelidte er uarbejdsdygtig.»
- **Rød besked ved Nej og under 12 %** svarer til den nuværende.
- Grænsen på 6 % svarer til den nuværende gule grænse på 20 % (15 + 6 − 1). Grænsen på 0,5 % findes, fordi en gammel sag med 12,00 %
  bliver til 0,50 % (§7).
- **Skiftes «Fuld løn under ferie», ændres den indtastede sats ikke.** Er den i strid med det nye svar, bliver den rød. En tavs
  omregning ville kunne ændre et tal, brugeren har aflæst på en lønseddel.
- Det tomme felt er fortsat en blokerende mangel, nu med feltets konkrete navn: «Ferietillæg er ikke udfyldt».
- Kolonnen i den manuelle lønudviklingstabel på samme kort følger samme navn, grænser og omregning. Den er samme sats fra en senere
  dato. Bliver den ikke fulgt med, ganges et ferietillæg og en feriegodtgørelse sammen i reguleringen.

### 4.3 Nyt spørgsmål: «Ret til 6. ferieuge»

Vises lige under «Fuld løn under ferie», og kun når svaret er Ja. Uden løn under ferie skriver brugeren selv 12,5 % eller 15 %.

**Udgangspunktet følger «Overenskomst»:** Ja, når ansættelsesforholdet har en overenskomst, ellers Nej. Et nyt ansættelsesforhold har
overenskomst slået til og står derfor på Ja. Slås «Overenskomst» fra eller til, følger svaret med, indtil brugeren selv har valgt.
Derfor gemmes kun et udtrykkeligt valg; et felt uden valg læses som udgangspunktet.

Under satsfeltet vises omregningen, så brugeren kan kontrollere den:

> Uarbejdsdygtig: 15,00 % + 0,95 % = **15,95 %** feriegodtgørelse. Delvist uarbejdsdygtig: **1,95 %** ferietillæg.

Formel: `grundsats + (ferietillæg − 1)`, hvor grundsatsen er 12,5 eller 15. Beregningen sker i hele hundrededele, så 1,95 giver
præcis 15,95.

### 4.4 Beregning i måneder

I måneder har alle job i grundlaget løn under ferie. Hvert ansættelsesforhold får **to lønpakker**, som kun adskiller sig i ferieydelsen:

1. **Grundlønnen** beregnes to gange af samme løn i beregningsperioden: én gang med feriegodtgørelse og én gang med ferietillæg.
2. **Reguleringen** beregnes for hver lønpakke med samme ferieydelse på begge datoer. Ellers ville skiftet i ferieydelse blive
   opfattet som en lønudvikling. Stiger fritvalget fra 5 % til 7 %, er stigningen 1,70 % med 12,5 % og 1,89 % med 1 %.
3. **TAF-perioden** deles ved et reelt skift i tilstand, og hvert stykke bruger sin egen lønpakke.
4. **Faktisk løn** i TAF-perioden får ferieydelsen efter den tilstand, hver løndag ligger i. En lønrække hen over skiftet deles ved
   datoen, som ved andre satsskift.

En sag, hvor alle perioder er «Uarbejdsdygtig», deles aldrig og giver præcis samme resultat som i dag,
bortset fra §7.3.

**Beregningsperioden får sin sats som et udtrykkeligt argument**, ikke ud fra datoen. Den ligger før skaden og har ingen tilstand.
Lønrækker uden for TAF-perioderne vises på siden med feriegodtgørelsen, når opgørelsen har mindst én periode med fuld
uarbejdsdygtighed, ellers med ferietillægget.

**Hvorfor ferieydelsen skal være ens på begge sider.** Får skadelidte fuld sygeløn på 35.000 kr., er der i dag intet tab. Blev
den forventede løn beregnet med 15 %, men sygelønnen med 1 %, ville der opstå et krav på 4.900 kr. pr. måned. Udvikleren har
afgjort, at tabet fortsat er 0 kr.

### 4.4a Beregning i dagsløn

Der er kun ét beregningsgrundlag. Kræver ét job i beregningsperioden dagsløn, opgøres alle job i dagsløn med samme antal arbejdsdage:

| Regel i dagsløn, ens for alle job | Begrundelse |
|---|---|
| Arbejdsdage = hverdage − helligdage − registreret ferie, i begge perioder | Ét dagtal og én dagsløn i opgørelsen |
| Har jobbet løn under ferie, udgår **både feriedagene og lønnen for dem**, og ferieydelsen er 12,5 % eller 15 % | Feriegodtgørelsen træder i stedet for ferielønnen. I dag udgår kun dagene, så ferien regnes med to gange |
| Det samme gælder løn, der modtages i TAF-perioden | Ellers fradrages ferieløn for dage, der ikke indgår i kravet |
| Helligdagene udgår, men **lønnen for dem bliver i indkomsten** | Intet andet erstatter den. Helligdage ligger ens i begge perioder; feriedage gør ikke |

**Enheden afgøres kun af beregningsperioden.** Et nyt job i TAF-perioden ændrer den ikke, men omregnes til den. Ellers kunne lønnen før
skaden skifte metode og beløb fra én opgørelse til den næste.

**Beregningsperioden:** Et jobs løn nedsættes med `feriedage / arbejdsdage` inden for de dage, jobbets lønrækker dækker. Så er resultatet det
samme, uanset hvornår ferien lå. **TAF-perioden:** Lønnen for ferien tages ud af den lønrække, den ligger i.

**«Tilstand» styrer ikke satsen i dagsløn.** Alle job har feriegodtgørelse i begge tilstande, og overkompensationen stoppes af den
registrerede ferie (§4.5). Et ferietillæg omregnes derfor altid til 12,5 % eller 15 % plus forhøjelsen. Der er kun én lønpakke pr. job.

**Kan ferielønnen ikke skilles ud, fordi tillæggene er angivet som beløb,** udgår den stadig med samme brøk af hele jobbets indkomst.

**Løse feriedage** tæller med i `feriedage` på samme måde som daterede.

**Rækker, der kun består af ferie,** udgår helt ved løn under ferie. Det er en udtrykkelig undtagelse fra «Indkomst må aldrig forsvinde»
(`periodisering-contract.md` §3A). Uden løn under ferie gælder §3A uændret.

**Rettelsen i `4dddd4f6` afløses.** Dér blev ferien slet ikke fradraget, når alle job har løn under ferie. Beløbet ved fuld
uarbejdsdygtighed er det samme (470.640,72 kr.), men feriefelterne vises igen, og ferie i en delvis TAF-periode får virkning.

Offentlige ydelser i beregningsperioden, angivet dagsløn, sygeferiegodtgørelse og sager i måneder ændres ikke.

Afprøvet i programmet med omregnede lønrækker. A: 35.000 kr. med løn under ferie. B: 5.000 kr. uden. 25 feriedage, 12,5 % og et helt år:

| Situation | Facit | I dag | Modellen |
|---|---:|---:|---:|
| A og B, fuldt uarbejdsdygtig | 547.074 | 596.594 | 545.215 |
| A og bijob på 1 kr., fuldt | 472.515 | 522.035 | 470.656 |
| A og B, delvist, 25 feriedage i TAF | 491.700 | 537.642 | 491.340 |
| A og bijob på 1 kr., fuld sygeløn i A: tab | 0 | 49.535 | 0 |
| Skift 1. juli fra job med til job uden løn under ferie, ferien i det første | 470.641 | 522.020 | 469.396 |
| Før: 35.000 kr. uden løn under ferie. Nu: 20.000 kr. med, 25 feriedage: tab | 228.037 | 200.437 | 225.133 |

Facit er hvert job regnet for sig, i måneder ved løn under ferie. Den sidste række viser, at fejlen også kan gå ud over skadelidte. «I dag»
forudsætter dér, at brugeren har skrevet 12,5 %, som vejledningen beder om.

### 4.5 Ferien i dagsløn

Satsen er den samme i begge tilstande. Ferien fradrages allerede, når den er registreret under «Evt. ferie i TAF-perioden» eller som
løse feriedage. Der bygges **ikke** et automatisk fradrag: Hvor meget ferie, der ligger i perioden, er et faktum, som kun brugeren
kender. I stedet kommer der en advarsel (§5.3).

**Løse feriedage skal blive i deres egen række.** I dag placeres de på de første ledige hverdage i den sammenlagte periode. Har den
delvise periode 10 løse dage, ville de ellers blive placeret i den fulde. Rækker må derfor kun lægges sammen, når tilstanden er ens.

### 4.6 Angivet løn

**Angivet månedsløn** er ét samlet beløb. Programmet ved ikke, hvor meget der er feriegodtgørelse, og kan derfor ikke fjerne den.

- Når opgørelsen har en periode med «Delvist uarbejdsdygtig», vises et ekstra felt: **«Månedslønnen ved delvis uarbejdsdygtighed
  udgør»** med hjælpeteksten «Løn med ferietillæg, men uden feriegodtgørelse».
- Er feltet tomt, bruges den almindelige månedsløn, og der vises en gul advarsel. Er beløbet højere end den almindelige månedsløn,
  vises også en gul advarsel.
- Begge beløb reguleres med samme procent.

**Angivet dagsløn** opgøres i arbejdsdage og følger §4.5. Der kommer ikke et ekstra felt.

**Satstabellen til faktisk løn** ved angivet løn har daterede rækker og indeholder brugerens egne satser. Den omregnes ikke. Skifter
tilstanden, kan brugeren tilføje en række fra datoen. Kolonnen beholder navnet «Feriegodtgørelse/-tillæg».

### 4.7 Tillæg angivet som beløb

Feriegodtgørelse, fritvalg og SH-betaling står da i ét beløb og kan ikke skilles ad. Beregningen er den samme i begge tilstande, og
der vises i måneder en gul advarsel, når der både er løn under ferie og en periode med «Delvist uarbejdsdygtig»: «Tillæggene er angivet som
beløb. Programmet kan derfor ikke fjerne feriegodtgørelsen, når skadelidte er delvist uarbejdsdygtig. Angiv tillæggene i procent,
hvis beløbene indeholder feriegodtgørelse.»

### 4.8 Sygeferiegodtgørelse

**Sygeferiegodtgørelsen beregnes og trækkes fra i hele TAF-perioden, uanset tilstand.** Det er udviklerens afgørelse og svarer til
programmet i dag.

Ved delvis uarbejdsdygtighed og løn under ferie indeholder den forventede løn kun ferietillægget, mens fradraget fortsat er 12,5 %.
Det kan ligne en fejl, men er tilsigtet og må ikke «rettes». Eksempel: 35.000 kr. i løn og halv løn efter delvis raskmelding giver
et fradrag på 12,5 % af 17.500 kr., altså ca. 2.188 kr. pr. måned.

Reguleringen af sygeferiegodtgørelsen bruger fortsat lønpakken med feriegodtgørelse, så den er uændret i sager uden skift. Noten i
dokumentet om, at satsen er 12,5 % uanset den indtastede sats, sammenligner fremover med den **omregnede** sats, så den ikke
dukker op, blot fordi feltet nu indeholder et ferietillæg.

### 4.9 Forslag, der er overvejet og fravalgt

| Forslag | Hvorfor ikke |
|---|---|
| Udled tilstanden af svie/smerte-tabellen | Perioderne følges ikke altid ad, og svie/smerte kan være skjult eller ophørt |
| Én dato, «Delvist uarbejdsdygtig fra» | Kan ikke rumme et tilbagefald |
| Lad brugeren indtaste begge satser | Brugeren skal selv omregne og kan tælle den første procent to gange |
| Udled ret til 6. ferieuge af satsen | 1 % siger intet om 6. ferieuge |
| Fradrag af et standardantal feriedage | Programmet ville opfinde ferie, der måske ikke er holdt |
| Et særligt ansættelsesforhold for tiden efter skiftet | Kræver dobbelt indtastning og passer ikke med reguleringen |

---

## 5. Advarsler

Alle er gule og blokerer ikke. De vises som gul ring på «Tilstand» og som linje i «Fejl og advarsler». Hver række får højst én
linje pr. emne, som nævner alle fund. Kun dage, hvor både TAF-perioden og ydelsen faktisk ligger, tæller med.

### 5.1 Offentlige ydelser under fuld uarbejdsdygtighed

| Ydelse | Advarsel? | Begrundelse |
|---|:-:|---|
| Flekstilskud, ledighedsydelse, dagpenge, kontanthjælp | Ja | Udviklerens ønske |
| Uddannelseshjælp, revalideringsydelse, SU, efterløn | Nej | Ingen af dem er udtryk for, at arbejdet er genoptaget (udviklerens afgørelse) |
| Sygedagpenge, midlertidigt EET | Nej | Forventelige |
| Ressourceforløbsydelse, førtidspension | Nej (forslag) | Kan forenes med fuld uarbejdsdygtighed |
| Pension, andet | Nej | Siger intet om arbejdsevnen |
| Feriepenge | Som ferie, §5.3 | Tyder på afholdt ferie |

Tekst: «Der er registreret flekstilskud fra 01-06-2025 til 31-08-2025, men skadelidte er angivet som uarbejdsdygtig. Kontrollér
tilstanden.»

Kontanthjælp kan også gives til en syg. Advarslen er derfor formuleret som en kontrol, ikke som en fejl.

### 5.2 Lønindkomst under fuld uarbejdsdygtighed

En advarsel ved al lønindkomst ville komme i næsten alle sager med sygeløn og hurtigt blive ignoreret. Der advares derfor kun ved
løn, der tyder på arbejde (afgjort, §11, nr. 7):

1. løn fra et ansættelsesforhold, hvor «Ansat på skadestidspunktet» er Nej, og
2. løn, der begynder igen efter mindst en hel måned uden løn fra samme arbejdsgiver.

Restudbetalinger og efterreguleringer kan udløse nr. 2. Rækker med negativt beløb tæller ikke med.

### 5.3 Ferie og tilstand

| Situation | Advarsel |
|---|---|
| Delvist uarbejdsdygtig, TAF opgøres i dagsløn, periode på mindst 3 måneder og ingen ferie registreret i den | «Der er ikke registreret ferie i perioden. Skadelidte har ikke krav på erstatning under ferie, når uarbejdsdygtigheden er delvis.» |
| Uarbejdsdygtig, og der er registreret ferie, løse feriedage eller feriepenge i perioden | «Der er registreret ferie, mens skadelidte er angivet som uarbejdsdygtig. Kontrollér tilstanden og ferien.» I dagsløn nedsætter ferien kravet |

Den første er **den vigtigste advarsel i planen**: I dagsløn er den det eneste, der forhindrer overkompensation,
også for job med løn under ferie. Glemmes 25 feriedage, bliver kravet ca. 11 % for højt.

### 5.4 Modstrid mellem oplysninger

- **Svie/smerte:** Samme dag er «Sygemeldt» i den ene tabel og «Delvist uarbejdsdygtig» i den anden eller omvendt. Kontrolleres kun,
  når der er krav om svie/smerte.
- **Arbejdssituation:** Den sidste TAF-periode går til opgørelsens slutdato, men passer ikke med «Arbejdssituation». «Delvist
  raskmeldt» og «Fleksjob» passer til delvist. «Uarbejdsdygtig» og «Førtidspension» passer til fuldt. De øvrige kontrolleres ikke.
  Det gælder også «Revalidering», som ikke er udtryk for, at arbejdet er genoptaget.

### 5.5 Bevidst uden advarsel

Delvist uarbejdsdygtig uden lønindkomst. Det er almindeligt, fx ved opsigelse eller sygedagpenge.

---

## 6. Dokumenterne

**Er hele opgørelsen «Uarbejdsdygtig», er dokumentet uændret.** Teksterne nedenfor kommer kun ved delvis uarbejdsdygtighed.

**Perioderne** skrives med tilstand:

> 01-03-2025 - 31-08-2025 (uarbejdsdygtig)
> 01-09-2025 - 31-12-2025 (delvist uarbejdsdygtig)

**Forklaringen** følger umiddelbart efter og afhænger af beregningsgrundlaget:

| Situation | Tekst |
|---|---|
| Skift, måneder | «Skadelidte var uarbejdsdygtig til og med den 31. august 2025 og herefter delvist uarbejdsdygtig. Fra den 1. september 2025 beregnes indkomsten derfor med ferietillæg i stedet for feriegodtgørelse.» |
| Skift, dagsløn | «… Fra den 1. september 2025 indgår ferie ikke i den tabte arbejdsfortjeneste.» |
| Delvist hele perioden, måneder | «Skadelidte var delvist uarbejdsdygtig i hele perioden. Indkomsten er derfor beregnet med ferietillæg.» |
| Delvist hele perioden, dagsløn | «Skadelidte var delvist uarbejdsdygtig i hele perioden. Ferie indgår derfor ikke i den tabte arbejdsfortjeneste.» |
| Tilbagefald | Én sætning pr. skift |

**Beregningsgrundlaget i dagsløn** får én linje pr. job med løn under ferie: «Heraf udgår løn for 25 feriedage: 41.338,58 kr.»
Dagsindkomsten vises fortsat med ét dagtal.

**Beregningsgrundlaget i måneder** viser begge lønninger, når begge bruges:

> Månedsindkomst ved uarbejdsdygtighed = 40.250,00 kr.
> Månedsindkomst ved delvis uarbejdsdygtighed = 35.350,00 kr.

- **Forventet indkomst** får en linje pr. periode og enhedsløn. Det følger af den eksisterende opdeling.
- **Fra 2. opgørelse**, hvor grundlaget er komprimeret, nævner linjen «Månedsindkomst er i tidligere erstatningsopgørelse beregnet
  til …» den eller de lønninger, der bruges i denne opgørelse. Er lønnen ved delvis uarbejdsdygtighed ny, står den som et nyt
  resultat og ikke som tidligere beregnet.
- **Bilaget for lønindkomst** viser begge satser med deres perioder og korrekte navne.
- Samme tekster bruges i Word, PDF og «TAF opreguleret til beregningsåret».
- Dokumentet bruger «uarbejdsdygtig» og «delvist uarbejdsdygtig». Ordet «overkompensation» bruges aldrig.

---

## 7. Tidligere gemte filer

**Alle TAF-perioder i gamle sager sættes tavst til «Uarbejdsdygtig».** Filen åbner uden spørgsmål, besked eller preflight. Derefter
gælder de samme gule ringe og advarsler (§5), som hvis brugeren selv havde valgt tilstanden. Det er udviklerens afgørelse.

Beregningen er uændret i alle gamle sager undtagen dem i §7.3 og dem i dagsløn, hvor et job har løn under ferie (§4.4a).

### 7.1 Løn under ferie = Ja og en sats på 12 % eller mere

Satsen omregnes, så resultatet er det samme:

| Gemt sats | Bliver til ferietillæg | Ret til 6. ferieuge | Beregnes med |
|---:|---:|:-:|---:|
| 12,00 % | 0,50 % | Nej | 12,00 % |
| 12,50 % | 1,00 % | Nej | 12,50 % |
| 14,50 % | 3,00 % | Nej | 14,50 % |
| 15,00 % | 1,00 % | Ja | 15,00 % |
| 15,95 % | 1,95 % | Ja | 15,95 % |
| 16,48 % | 2,48 % | Ja | 16,48 % |
| 16,95 % | 2,95 % | Ja | 16,95 % |

- **Resultatet er uændret på øren.** 16,95 % er en følge af en tidligere, forkert vejledning. Fejlen rettes ikke tavst, men
  «Ferietillæg 2,95 %» er lettere at opdage.
- Rækkerne i den manuelle lønudviklingstabel omregnes på samme måde. Har kortet både en sats under 15 % og en på 15 % eller mere,
  sættes «Ret til 6. ferieuge» til Nej for hele kortet, så alle rækker kan bevare deres værdi.
- Satsen omregnes efter det gemte svar på «Fuld løn under ferie», også når svaret er skjult ved angivet løn. Et senere skift til
  «Beregningsperiode» viser da det samme som før.

### 7.2 Løn under ferie = Nej

Satsen og resultatet er uændret. Det samme gælder angivet løn og tillæg i beløb.

### 7.3 Løn under ferie = Ja og en sats under 12 %

Brugeren har allerede selv indtastet et ferietillæg, typisk fordi opgørelsen vedrører tiden efter en delvis raskmelding. Satsen
bevares som ferietillæg. Da perioden bliver «Uarbejdsdygtig», omregner programmet nu tillægget, og **kravet stiger**:

| 35.000 kr. pr. måned, 1 % ferietillæg, 12 måneder | Forventet indkomst |
|---|---:|
| Gemt sag i dag | 424.200 kr. |
| Efter omlægning, ansættelsesforhold uden overenskomst (12,5 %) | 472.500 kr. |
| Efter omlægning, ansættelsesforhold med overenskomst (15 %) | 483.000 kr. |

Stigningen følger af afgørelsen om, at alle perioder sættes til «Uarbejdsdygtig». Brugeren får det gamle tal tilbage ved at vælge
«Delvist uarbejdsdygtig». «Ret til 6. ferieuge» følger udgangspunktet i §4.3, fordi filen intet indeholder om det.

**Udgangspunktet bruges ikke i §7.1.** Dér viser den gemte sats selv, om 6. ferieuge er regnet med. Et ansættelsesforhold med
overenskomst og 12,5 % får derfor Nej, så resultatet er uændret.

Advarslerne i §5 fanger kun sagen, hvis der også er fx flekstilskud eller løn fra et nyt job. Et ferietillæg på 1 % er i sig selv
en korrekt indtastning og udløser ingen advarsel.

### 7.4 Blandede sager

Har sagen både satser over og under 12 % ved løn under ferie, følger hver sats sin egen regel: Satser på 12 % og derover efter §7.1,
satser under 12 % efter §7.3. «Ret til 6. ferieuge» på et kort afgøres af kortets satser på 12 % og derover.

### 7.5 Tekniske krav

- Ny persisted-data-version. Omlægningen styres af filens version, aldrig af værdierne; ellers ville et ferietillæg blive omregnet
  to gange.
- Rækkefølge: først den eksisterende omlægning til satstabellen (`loenindkomstSatsTabelMigrering.ts`), som læser det faste satsfelt,
  derefter denne.
- En afvist indtastning, fx «15,x», bevares som afvist tekst.
- Samme omlægning gælder den aktive session i browseren, ikke kun `.eo`-filer.

---

## 8. Særtilfælde

| Situation | Håndtering |
|---|---|
| Skift midt i en måned | Måneden deles efter kalenderdage, som ved satsskift. Summen af delene er hele måneden |
| Fuldt → delvist → fuldt | Tre rækker. Hver følger sin tilstand |
| Skiftet ligger før opgørelsens periode | Kun perioder inden for opgørelsen beregnes og beskrives. Der står «delvist uarbejdsdygtig i hele perioden» |
| Skiftet er på opgørelsens første eller sidste dag | Ingen tom periode og ingen tekst om et skift uden for perioden |
| Ophold mellem to rækker | Som i dag; ingen tilstand i opholdet |
| Tidligere opgørelse regnede forkert efter skiftet | Rettes ikke automatisk. Den nye opgørelse regner kun egen periode |
| To job, ét med og ét uden løn under ferie | Opgøres i dagsløn efter §4.4a. Tilstanden er fælles og ændrer ikke satsen. Ferieadvarslen gælder begge |
| Løn under ferie, men SH-udbetaling | Opgøres i dagsløn efter §4.4a som alle andre |
| Jobskifte i beregningsperioden | Ét fælles dagtal. Ferielønnen udgår kun af det job, hvis lønrækker dækker ferien |
| Nyt job med anden ferieform i TAF-perioden | Ændrer ikke enheden; lønnen omregnes til den |
| Intet ansættelsesforhold har løn, kun offentlige ydelser i grundlaget | Tilstanden påvirker ikke beløbet, men beskrives i dokumentet |
| Nyt job i den delvise periode | Eget ansættelsesforhold med egen ferieform. Får det nye job feriegodtgørelse, er det en reel indtægt og trækkes fra |
| Fuldt arbejdsdygtig, men stadig tab, fx et mistet job | Ingen hjemmel til et krav. Perioden skal ikke indtastes |
| Lønudvikling ved KL-lønaftaler, KRL, statistik eller manuel procent | Procenten er den samme i begge tilstande; kun grundlønnen skifter |
| Fuld løn under ferie ændres, mens der er delvise perioder | Beregningen følger det nye svar. En sats i strid med svaret bliver rød |
| Rækken slettes eller fortrydes | «Tilstand» indgår i samme fortryd-trin som datoerne |

---

## 9. Afledte virkninger i programmet

| Område | Ændring |
|---|---|
| TAF-perioder | Sammenlægning, løse feriedage, dagtælling og skæring mod EET og differencekrav bærer tilstanden med |
| TAF pr. år og TAF opreguleret | Skifter lønnen midt i et år, skal årets beløb bruge begge lønpakker |
| Reguleringsbevis og kontrolberegning | Beviset angiver tilstanden og bruger samme lønpakke som beregningen |
| Dagsgrundlag, CSV og TAF-graf | Følger de delte perioder. Et fald i kurven ved skiftet er korrekt |
| Delvise perioder i bilag | En lønrække kan være delt af et tilstandsskift, ikke kun af TAF-perioden |
| «Fejl og advarsler» | Nye linjer med spring til «Tilstand», satsfeltet og 6. ferieuge |
| Programindstillinger | Ingen ny indstilling. «Ret til 6. ferieuge» følger «Overenskomst» (§4.3) |
| Årsløn | Beregningen er uændret. Feltet hedder «Ferietillæg» ved løn under ferie og ellers «Feriegodtgørelse» |

---

## 10. Forholdet til KL-planen

**Denne plan gennemføres først.** `kl-loenberegning.md` bygger på, at brugeren selv indtaster en grundsats på 15 %, 12,5 % eller 1 %
og et forhøjet ferietillæg ved siden af. Med denne plan er der kun ét felt: ferietillægget.

| KL-planen | Ændres til |
|---|---|
| §8.1: «Feriegodtgørelse/-tillæg» og «Forhøjet ferietillæg» | Ét felt. Listen over satsgrupper (fx 2,48 %) **er** feltet «Ferietillæg» |
| §2.7: Grundsatsen vælges af brugeren | Grundsatsen følger af «Tilstand» og «Ret til 6. ferieuge» |
| §9: Raskmelding opgøres særskilt | Sker i samme opgørelse |
| §9: Gemte KL-sager har «Indgår i satsen ovenfor» | Bortfalder. Det omregnede ferietillæg læses som «Anden sats» |
| §9: Advarsler om grundsats over 15 % og 16,95 % | Bortfalder. Afløses af §4.2 |
| §10, nr. 2: Ingen automatik ved raskmelding | Afløses af denne plan |

KL-planens satser og facit er uændrede. «Ret til 6. ferieuge» er altid Ja for KL-ansatte, og den 1. januar 2027 afløses de
2,5 procentpoint af det årlige bidrag på 2,35 %. Gennemføres KL-planen først, skal gamle filer omlægges to gange.

---

## 11. Afgørelser og åbne spørgsmål

### 11.1 Afgjort

| Nr. | Emne | Afgørelse |
|---|---|---|
| 1 | Fuld sygeløn | Giver fortsat 0 kr. i tab |
| 2 | Sygeferiegodtgørelse ved delvis uarbejdsdygtighed og løn under ferie | Trækkes fortsat fra |
| 3 | Fuldt arbejdsdygtig | Ingen hjemmel til et krav. Der er kun to valg i «Tilstand» |
| 3 | Fuldt uarbejdsdygtig | Gælder igen ved tilbagefald, er fælles for alle job og omfatter også en opsagt skadelidt (§2.2) |
| 4 | 6. ferieuge | Nyt spørgsmål «Ret til 6. ferieuge». Udgangspunktet er Ja med overenskomst og Nej uden (§4.3) |
| 5 | Angivet månedsløn | Ekstra felt til månedslønnen ved delvis uarbejdsdygtighed, når der er en delvis periode (§4.6) |
| 6 | Tillæg som beløb | Gul advarsel; beregningen ændres ikke (§4.7) |
| 7 | Ydelser med advarsel | Flekstilskud, ledighedsydelse, dagpenge og kontanthjælp. Listen udvides ikke (§5.1) |
| 7 | Advarsel ved lønindkomst | Kun ved nyt job eller løn, der genoptages (§5.2) |
| 7 | Advarsel om manglende ferie | Vises i dagsløn ved en længere delvis periode uden registreret ferie (§5.3) |
| 8 | Gamle sager | Alle TAF-perioder sættes tavst til «Uarbejdsdygtig». De nye gule ringe og advarsler vises som i andre sager |
| 8 | 6. ferieuge i gamle sager med ferietillæg | Følger overenskomsten som i nye sager (§7.3) |
| 9 | Årsløn | Feltet skifter også dér navn mellem «Ferietillæg» og «Feriegodtgørelse» |
| 11 | Rækkefølge | Denne plan før KL-planen, så gamle filer kun omlægges én gang |

### 11.2 Foreløbigt udgangspunkt

| Nr. | Emne | Udgangspunkt |
|---|---|---|
| 10 | Ét fælles beregningsgrundlag i dagsløn | Reglerne i §4.4a. Accepteret af udvikleren som foreløbigt udgangspunkt, også at helligdagslønnen bliver i indkomsten |

---

## 12. Udførelse

Hver fase afsluttes med grønne kvalitetstjek og et samlet commit efter udviklerens besked.

### Fase 0 – Fastlås udgangspunktet
- Karakteriseringstest af sager i måneder og arbejdsdage, alle reguleringsformer, SFGG, 2. opgørelse og dokumenter.
- Eftervis eksemplerne i §1 og §4.8 i programmet.
- *Færdig når:* de nuværende tal er låst.

### Fase 0a – Ét beregningsgrundlag i dagsløn
- §4.4a med dokumentlinje, kontrakter og tests. Gennemføres før «Tilstand», fordi den ændrer eksisterende sager og forenkler resten.
- *Færdig når:* tabellen i §4.4a rammer, og sager i måneder er uændrede.
- **Gennemført.** Reglen står i `periodisering-contract.md` §6; «I dag»-kolonnen i §4.4a beskriver programmet før fasen.

### Fase 1 – Tilstanden i data, uden virkning
- Ny enum og `tilstand` på `tafPeriodeRowSchema`; `retTilSjetteFerieuge` på ansættelsesforholdet; beløbet ved delvis uarbejdsdygtighed.
- Descriptors, ledgers, reader-projektion, version, omlægning og load-test med ældre filer.
- Tilstandsbevidst sammenlægning (`mergeIsoDateRanges`-kaldene for TAF, `tafDaySets.ts`, `tafPeriodConstraints.ts`).
- *Færdig når:* alle gamle testfiler giver uændrede tal. Virkningen i §7.3 kommer først med fase 2.

### Fase 2 – Beregningen
- Én ren funktion ejer omregningen: `resolveFerieydelse({ sats, fuldLoenUnderFerie, retTilSjetteFerieuge, tilstand })` i
  `src/domain/loen/`. Ingen anden kode må lægge 12,5 eller 15 til.
- Returværdien er en type med ydelsens navn og sats, så et ferietillæg ikke kan bruges som feriegodtgørelse ved en fejl.
- To lønpakker (kun i måneder) i `indkomstSkadestidspunktBeregning.ts` og `loenudviklingBeregning.ts`; tilstandsskift som skæringsdato i
  `buildLoenindkomstRateSegments`. SFGG beregnes uændret i begge tilstande (§4.8).
- TAF pr. år, opregulering, bevis, dagsgrundlag og canonical output.
- *Færdig når:* §13 rammer på øren, og sager uden delvise perioder er uændrede, bortset fra §7.3.

### Fase 3 – Brugerfladen
- «Tilstand», dynamisk feltnavn, 6. ferieuge, omregningslinje, felt ved angivet månedsløn og advarslerne i §5.
- Tastaturnavigation, sortering og fortryd i TAF-tabellen med den nye kolonne.
- Fase 2 og 3 frigives samlet. Ellers ville felterne bede om 12,5 %, mens beregningen forventer 1 %.
- Skærmbilleder forelægges udvikleren.

### Fase 4 – Dokumenterne
- Teksterne i §6 i PDF og Word, bilag og graf. Eksempeldokumenter forelægges udvikleren.

### Fase 5 – Dokumentation
- Ret `feriepenge-begreber-contract.md` §2, §2a, §2b og §2d, `eo-snapshot-contract.md`, `document-output-contract.md`,
  `periodisering-contract.md`, `persistence-contract.md`, `feriegodtgoerelse-under-sygemelding.md` («Ophøret er ikke bygget ind»),
  `tabt-arbejdsfortjeneste.md` og `sygeferiegodtgoerelse.md`.
- Ret KL-planen efter §10. Slet denne plan.

### Største risici

| Risiko | Værn |
|---|---|
| Et sted bruger stadig den rå feriesats | Typen fra fase 2 og en arkitekturtest, der kun tillader læsning af `feriePct` i omregningen, inputlaget og migreringen |
| Forventet og faktisk løn får forskellig ferieydelse | Test: fuld sygeløn giver 0 kr. i tab i begge tilstande |
| Gammel fil omregnes to gange | Omlægningen er bundet til versionen. Test: gem og åbn igen uden ændring |
| Løse feriedage flytter sig til den forkerte tilstand | Test med løse dage i kun den ene række |
| Side og dokument viser hver sin sats | Begge læser samme resultat |

---

## 13. Facit til test

Tallene er regnet uden for programmet. Uden pension og øvrige tillæg, medmindre andet er angivet.

| # | Situation | Facit |
|---|---|---:|
| 1 | 35.000, tillæg 1 %, 6. ferieuge, 12 måneder fuldt | 483.000,00 |
| 2 | Som 1, uden 6. ferieuge | 472.500,00 |
| 3 | Som 1, 6 måneder fuldt og 6 delvist | 453.600,00 |
| 4 | Som 1, 12 måneder delvist | 424.200,00 |
| 5 | Som 4, halv løn udbetalt: tab pr. måned | 17.675,00 |
| 6 | Som 1, fuld sygeløn: tab, både ved fuldt og delvist | 0,00 |
| 7 | Dagsløn 1.400 med 12,5 %, 250 arbejdsdage, fuldt | 393.750,00 |
| 8 | Som 7, delvist med 25 feriedage | 354.375,00 |
| 9 | Fritvalg 5 → 7 %, ferieydelse 12,5 %: regulering | 1,70 % |
| 10 | Som 9, ferieydelse 1 %: regulering | 1,89 % |

Facit 5 og 6 er før sygeferiegodtgørelse.

Desuden kontrolleres:

- **Uændret:** Enhver sag med kun «Uarbejdsdygtig» giver samme tal, dokument og bevis som før, bortset fra §7.3 og §4.4a.
- **Opdeling:** To rækker med samme tilstand giver samme resultat som én samlet række.
- **Skiftedatoen:** Dagen før følger den gamle tilstand, dagen selv den nye.
- **Omregning:** Hver sats i §7.1 giver efter omlægning præcis den gamle sats.
- **Gamle sager:** Alle perioder er «Uarbejdsdygtig», og en sag med flekstilskud viser den gule ring uden at brugeren har rørt noget.
  Sagen i §7.3 giver 483.000 kr. med overenskomst og 472.500 kr. uden.
- **Sygeferiegodtgørelse:** Fradraget er det samme i begge tilstande.
- **Dagsløn:** Skift af tilstand ændrer ikke beløbet, når den registrerede ferie er den samme.
- **Advarsler:** Hver advarsel har en test, hvor den vises, og en nærliggende situation, hvor den ikke gør.
