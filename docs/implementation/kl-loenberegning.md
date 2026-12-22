# KL-overenskomster: beregning af pension, fritvalg, ferie og øvrige tillæg

Status: **PLANLAGT** – udviklerens afgørelser står i §10. Klar til implementering, som først må
begynde efter udviklerens besked.

**Bygger på** «Tilstand» i TAF-perioden og feltet «Ferietillæg», som programmet selv omregner
(`src/contracts/periodisering-contract.md` §6A og `src/contracts/feriepenge-begreber-contract.md` §2). Brugeren indtaster aldrig en
grundsats.

Planen fastlægger beregningsprincipperne for KL-ansattes løn og den struktur, der skal bære dem i Mineo.
Rækkefølgen er: reglerne (§2–5), afvigelserne i dag (§6), strukturen (§7), brugeroplevelsen (§8), særtilfælde (§9),
afgørelser (§10), udførelse (§11) og kilder (§12).

---

## 1. Det korte billede

**Kommunale tillæg beregnes side om side – ikke oven på hinanden.** Hver ydelse har sin egen procentsats og sit eget
grundlag, og grundlaget fremgår af den bestemmelse, der giver ydelsen.

Lærer med løn under ferie, 40.000 kr. pensionsgivende månedsløn, december 2026:

| Ydelse | Beregnes af | Sats | Beløb |
|---|---|---:|---:|
| Pension | Pensionsgivende løn | 17,30 % | 6.920,00 |
| Fritvalgstillæg | Pensionsgivende løn | 1,64 % | 656,00 |
| Særlig feriegodtgørelse | Pensionsgivende og ikke-pensionsgivende løn | 2,68 % | 1.072,00 |
| **I alt inkl. løn** | | | **48.648,00** |

Mineos formel giver med samme satser 48.946,94 kr., fordi pensionen også regnes af fritvalg og ferietillæg.
Forskellen er 298,94 kr. pr. måned.

Eksemplet viser den løn, den ansatte optjener. **Er skadelidte fuldt uarbejdsdygtig, gælder en særlig juridisk regel om
feriegodtgørelse i stedet for ferietillægget (§2.7).**

**Arbejdsgiverens karakter – privat eller offentlig – afgør, hvilke regler der gælder,** når ansættelsesforholdet ikke har en
overenskomst, som programmet kender. Den angives tidligt på hvert ansættelsesforhold (§8.4).

**Fire forhold afgør beregningen for offentligt ansatte:**

1. **Overenskomsten** giver satserne. Har den flere, vælger brugeren på en liste (§8.1).
2. **Datoen** afgør, hvilke satser og hvilken ordning der gælder.
3. **Ferieformen** – løn under ferie eller feriegodtgørelse – afgør ferieydelsen og dens grundlag.
4. **«Tilstand» i TAF-perioden.** Mens skadelidte er «Uarbejdsdygtig», beregnes feriegodtgørelse også ved løn under ferie.

Resten følger af overenskomsten og skal ikke afgøres af brugeren.

### Afgrænsning

Beregningen skal dække **de fleste** KL-ansatte, ikke alle. Særlige ansættelsesforhold håndteres af brugeren selv (§8.1).
**Der kommer ingen nye lønfelter.** Lønnen indtastes i de kolonner, Mineo har i dag.

Ikke omfattet:

- Private overenskomster. Deres formel og resultater må ikke ændres.
- Regionale og statslige overenskomster med egne satser for pension og fritvalg. De fælles regler for regioner og staten er med
  (§2.13), når brugeren vælger området (§8.4) eller RLTN-overenskomsten på listen.
- Beregning af arbejdstidstillæg ud fra vagtplaner. Brugeren indtaster fortsat løndelene.
- Tilstanden «Beløb», hvor brugeren selv indtaster tillæggene fra lønsedlen.

---

## 2. Beregningsprincipper

### 2.1 Betegnelser

| Tegn | Betydning |
|---|---|
| `Lp` | Pensionsgivende løn: grundløn samt pensionsgivende funktions- og kvalifikationstillæg |
| `Li` | Ikke-pensionsgivende løn, herunder arbejdstidstillæg og tillæg aftalt som ikke-pensionsgivende |
| `P` | Det samlede pensionsbidrag, `Lp × p` |
| `P/3` | Egetbidraget. En rent teknisk andel; arbejdsgiveren betaler hele `P` |
| `F` | Fritvalgstillæg udbetalt som løn (type B, §2.4) |
| `C` | Midlertidigt løntillæg 1. april – 31. december 2027 (type C, §2.4) |
| `B` | Det brede grundlag: `Lp + Li + F + C + P/3` |
| `Lf` | Løn udbetalt under ferie |

### 2.2 Hvad indgår i hvilket grundlag?

Til og med 31. december 2027:

| Løndel | Pension | Fritvalg | Særlig feriegodtgørelse | Feriegodtgørelse og kontant 6. ferieuge |
|---|:-:|:-:|:-:|:-:|
| Pensionsgivende løn | Ja | Ja | Ja | Ja |
| Ikke-pensionsgivende løn | Nej¹ | Nej | Ja² | Ja² |
| Fritvalg og midlertidigt løntillæg udbetalt som løn | Nej | Nej | Nej³ | Ja |
| Egetbidrag til kollektiv pension (1/3) | Nej | Nej | Nej | Ja |
| Resten af pensionsbidraget (2/3) | Nej | Nej | Nej | Nej |
| Løn under ferie | Ja | Ja | Ja | Nej |
| Særlig feriegodtgørelse | Nej | Nej | Nej | Nej |

¹ Arbejdstidstillæg har i nogle overenskomster deres egen, lavere pensionssats (§2.8).
² Undtaget er bl.a. rådighedsvagttillæg, merarbejde, dispositionsvederlag og gruppeliv. Af de tre førstnævnte ydes
12,5 % + 2,5 % særskilt. Det bygges ikke ind (§9).
³ Aftalen tager forbehold for afvigelser i den enkelte overenskomst.

Kilder: 05.12 §§ 25, 29, 30 og 44; 05.11 §§ 16 og 32–37.

### 2.3 Pension

`P = Lp × p`, hvor `p` er det **samlede** bidrag. Der beregnes ikke pension af ferieydelser, Store Bededagstillæg,
udbetalt fritvalg, midlertidigt løntillæg eller fritvalgsbidrag.

- Bidraget må hverken nedsættes til 2/3 eller trækkes fra lønnen.
- **Karens:** Timelønnede og enkelte månedslønnede får først pension efter en periode. Kravet er typisk 21 år og et
  års forudgående beskæftigelse, men det varierer.
- **Fra 70 år** kan bidraget i flere overenskomster udbetales som løn. Beløbet er uændret, men ikke pensionsgivende,
  og der ydes ikke særlig feriegodtgørelse af det.
- **Resultatløn** er pensionsgivende i nogle overenskomster og ikke i andre (§4.3).

### 2.4 Fritvalg indtil 31. december 2027

Der er tre slags. De må ikke forveksles, for kun to af dem lægges oven i lønpakken:

| Type | Indhold | Beregning | Lægges oven i? |
|---|---|---|---|
| **A. Pension over en tærskel** | Bidraget over fx 15 % kan udbetales i stedet for at gå til pension | `Lp × (p − tærskel)` | **Nej** – det er en del af `p` |
| **B. Selvstændigt fritvalgstillæg** | Tillæg, som kan vælges som ekstra pension (lærere, ledere på undervisningsområdet, tandlæger) | `Lp × f` | Ja |
| **C. Midlertidigt løntillæg** | Gives kun 1. april – 31. december 2027. Særlig feriegodtgørelse er indeholdt i tillægget | `Lp × c` | Ja |

**Valget mellem løn og pension ændrer ikke lønpakken for ansatte med løn under ferie.** 17,00 % pension er det samme
beløb som 15,00 % pension og 2,00 % kontant. Hvor ansatte får feriegodtgørelse, er der en lille forskel: udbetalt fritvalg
indgår fuldt i grundlaget, men kun med 1/3, når det går til pension. For en sygemeldt lærer med 40.000 kr. er det 65,60 kr.
pr. måned.

**Valget står på en liste med et forvalg** (§8.1), så det kun skal ændres, når lønsedlen viser noget andet. For type A er
forvalget pension, som er aftalens standard, dog kontant på 78.01. For type B er forvalget tillægget.

**Fra 1. januar 2028** udløber de eksisterende valg (OK26-forliget, bilag 9). Uden et nyt valg går hele bidraget til pension.
Programmet regner derfor med fuld pension fra den dato, uanset hvad der er valgt før. Type B afløses af fritvalgsbidraget.

### 2.5 Særlig feriegodtgørelse – ansatte med løn under ferie

`T = (Lp + Li) × t`

`t` består af 1 % ferietillæg (05.12 § 25) og et forhøjet ferietillæg (05.11 § 32). Løn under ferie indgår i
grundlaget. Pension og udbetalt fritvalg gør ikke.

Den almindelige sats er **1,95 %** til og med 30. april 2024 og **2,48 %** fra 1. maj 2024. Nogle grupper har en højere
sats (§4.2).

**Satsen vælges som en satsgruppe i feltet «Ferietillæg».** Brugeren vælger på en liste den sats, der gælder på beregningstidspunktet, og programmet
følger selv gruppens senere og tidligere ændringer (§4.2). På specialoverenskomster med kun én sats er den udfyldt på
forhånd (§10, nr. 11).

### 2.6 Feriegodtgørelse – ansatte uden løn under ferie

`G = (B − Lf) × g`

| Ansættelse | Feriegodtgørelse | Forhøjelse til 30.4.2024 | Forhøjelse fra 1.5.2024 | I alt fra 1.5.2024 |
|---|---:|---:|---:|---:|
| Månedslønnet, der har valgt feriegodtgørelse (05.12 § 24) | 12,00 % | 0,45 % | 0,98 % | 12,98 % |
| Timelønnet | 12,50 % | 0,45 % | 0,45 % | 12,95 % |
| Praktikant/studerende i lønnet praktik | 12,50 % | 0,45 % | 0,98 % | 13,48 % |
| Månedslønnet på Sundhedskartellets område (70.01, 70.21, 71.01, 71.21), § 24-valg | 12,00 % | 0,80 % | 1,33 % | 13,33 % |

For timelønnede på 70.01 og 70.21 er forhøjelsen 0,80 % i begge perioder.

**6. ferieuge** er 2,5 % af samme grundlag, når den udbetales kontant (05.11 § 16).

- **Timelønnede** får den altid kontant (05.11 § 30, stk. 2). Den samlede sats er derfor 15,45 %, ikke 12,95 %.
- **Månedslønnede**, også ved § 24-valg, holder ugen med løn. Den er da indeholdt i månedslønnen og lægges ikke til.
- **Optjeningen ophører 31. december 2026** og afløses af det årlige bidrag på 2,35 % (§2.11).

HK-ansat på timeløn, 35.000 kr., 17 % pension: Grundlaget er `35.000 + 5.950/3 = 36.983,33`. Feriegodtgørelsen med
6. ferieuge er 5.713,93 kr. (15,45 %).

### 2.7 Tilstanden afgør ferieydelsen

«Sygemeldt» betyder i denne plan tilstanden «Uarbejdsdygtig» i TAF-perioden. Mens skadelidte er sygemeldt, medfører
samspillet mellem ferieloven og erstatningsansvarsloven, at der beregnes feriegodtgørelse oven i fuld løn. Satsen er 12,5 %, eller 15 % ved ret til 6. ferieuge. Reglen ophører ved hel eller delvis
raskmelding, herunder fleksjob (`docs/domain/taf/feriegodtgoerelse-under-sygemelding.md`).

| Den indtastede løn | «Uarbejdsdygtig» | «Delvist uarbejdsdygtig», herunder fleksjob |
|---|---|---|
| Omfatter løn under ferie (månedsløn, «Fuld løn under ferie» = Ja) | Feriegodtgørelse, 12,5 % eller 15 % | Særlig feriegodtgørelse, §2.5 |
| Omfatter ikke ferie (timeløn, «Fuld løn under ferie» = Nej) | Feriegodtgørelse og evt. 6. ferieuge, §2.6 | Det samme |

At månedslønnen allerede dækker ferien, er altså ikke en fejl under sygemelding. Årsløn er ikke omfattet af reglen.

**Opgøres sagen i arbejdsdage,** gælder kolonnen «Uarbejdsdygtig» i begge tilstande. Dér udgår både feriedagene og lønnen for dem
(`periodisering-contract.md` §6 og §6A).

**Sats for KL-ansatte under sygemelding.** Den ene procent i ferietillægget er omregnet til de 12,5 % eller 15 %. Kun
forhøjelsen (`t − 1 %`) lægges til. KL-ansatte har ret til 6. ferieuge. For satsgruppen «standard»
bliver den samlede sats:

| Periode | Beregning | Sats |
|---|---|---:|
| Til og med 30. april 2024 | 15,00 + 0,95 | 15,95 % |
| 1. maj 2024 – 31. december 2026 | 15,00 + 1,48 | 16,48 % |
| 1. januar – 31. december 2027 (§10, B) | 12,50 + 2,35 + 1,48 | 16,33 % |

De to dele har hvert sit grundlag: `B × 15 % + (Lp + Li) × (t − 1 %)`. Brugeren vælger kun `t` i feltet «Ferietillæg».
Grundsatsen følger af «Tilstand» og «Ret til 6. ferieuge», og programmet lægger selv forhøjelsen til. Brugeren skal derfor ikke regne
16,48 % ud og kan ikke tælle den første procent to gange. `opdelFeriegodtgoerelse` (`src/domain/loen/ferieydelse.ts`) giver de to dele
hver for sig. For en timelønnet beregnes begge dele af det brede grundlag (§2.6).

**Skiftet 1. maj 2024** sker automatisk: Har brugeren valgt 1,95 % på et tidspunkt før datoen, regnes der med 2,48 % fra
datoen, og omvendt. Dermed videreføres kompensationen for Store Bededag, når det tillæg stopper 30. april 2024.

HK-ansat, 35.000 kr., december 2026: `36.983,33 × 15 % = 5.547,50` og `35.000 × 1,48 % = 518,00`. Med pension på 5.950 kr.
bliver lønpakken 47.015,50 kr. Mineo giver med 16,95 % 47.891,03 kr.

**Fra 1. januar 2027** optjenes 6. ferieuge ikke længere. Af de 15 % er 2,5 procentpoint netop 6. ferieuge, så de erstattes
af det årlige bidrag på 2,35 %. De må ikke lægges oven i hinanden; det ville give en sygemeldt HK-ansat med 35.000 kr. ca.
937 kr. for meget pr. måned. Programmet foretager selv skiftet; svaret Ja på «Ret til 6. ferieuge» ændres ikke.

**Fra 1. januar 2028** bliver satsen 12,5 % plus fritvalgsbidragene, og den valgte satsgruppe ophører. Ferietillægget på 1 % er udtrykkeligt indregnet i det månedlige bidrag på 2,42 %, så efter samme princip lægges 1,42 % til sammen med
overenskomstens supplement og det årlige bidrag på 2,35 %. Om fritvalgsbidraget selv indgår i feriegodtgørelsens grundlag,
skal afklares i den ajourførte ferieaftale, før 2028-reglerne tages i brug.

**Raskmelding sker i samme opgørelse.** Fra den dag, perioden er «Delvist uarbejdsdygtig», regnes ferietillægget efter §2.5, fx
2,48 % af `Lp + Li`. Brugeren ændrer ikke satsen.

### 2.8 Arbejdstidstillæg

Tillæg for aften, nat og weekend indgår i ferieydelserne, men ikke i fritvalg (bl.a. 73.01 § 14, stk. 3). På
døgnområdet har de en særskilt pensionssats for **månedslønnede**:

| Område | Tillæg | Før 1.1.2025 | 1.1.2025 | 1.1.2026 |
|---|---|---:|---:|---:|
| 41.21, 41.41, 41.71, 73.01, 75.01, 77.01 uden for København | Aften og nat | 6,00 % | 7,82 % | 8,15 % |
| Samme | Lørdag, søn- og helligdag | 2,00 % | 7,23 % | 8,15 % |
| 70.01 | Arbejdstidstillæg | 5,00 % | 7,67 % | 8,15 % |
| 77.01 København | Arbejdstidstillæg | 1,00 % | 9,34 % | 9,34 % |

### 2.9 Søgnehelligdage

KL-overenskomsterne har som hovedregel **ingen SH-procent**.

- **Månedslønnede** får almindelig løn uden fradrag.
- **Timelønnede** får efter flere overenskomster sædvanlig timeløn, hvis de har været beskæftiget mindst seks
  arbejdsdage forud.
- **Fra 1. april 2026 er denne ret bortfaldet** for timelønnede på 5.60.01, 41.21, 41.41, 41.71, 61.01, 65.01 og 75.01.
  De får ingen løn på søgnehelligdage, hvor de ikke arbejder.
- **Undtagelse:** Medhjælpere for ejendomsfunktionærer i Københavns Kommune får 3,5 % (42.20 § 23, stk. 1).

SH/SO er dermed 0 % og låst, bortset fra undtagelsen.

### 2.10 Store Bededag

| Periode | Regel for månedslønnede |
|---|---|
| Til 31.12.2023 | Intet tillæg |
| 1.1.–30.4.2024 | Lovens tillæg på 0,45 % ved siden af de øvrige ydelser |
| Fra 1.5.2024 | Lovens tillæg er ophørt. Kompensationen er lagt ind i den særlige feriegodtgørelse, som steg 0,53 procentpoint |

**Grundlaget** er den sædvanlige og fast påregnelige løn **inklusive arbejdsgiverens pensionsbidrag**:
`(Lp + Li + P + F) × 0,45 %`. Loven siger «årslønnen» (lov nr. 214 af 6. marts 2023, § 3), og bemærkningerne til § 3
(lovforslag L 13) præciserer, at pensionsbidraget er indeholdt. Aftalens omregning til 0,53 procentpoint passer hermed: 0,45 % af
løn med ca. 17–18 % pension svarer til 0,53 % af lønnen alene.

Efter 30. april 2024 må de 0,45 % ikke lægges til. Ellers medregnes kompensationen to gange. Tillægget er ikke
pensionsgivende. Timelønnede har ikke ret til det, og deres forhøjelse på 0,45 % steg derfor heller ikke.

### 2.11 Den nye fritvalgsordning fra 1. januar 2028

Aftale 05.17 afløser særlig feriegodtgørelse, forhøjet feriegodtgørelse, 6. ferieuge og de selvstændige
fritvalgstillæg.

| Bidrag | Løn under ferie | § 24-valg | Timelønnet |
|---|---:|---:|---:|
| Månedligt basisbidrag | 2,42 % | 0,92 % | 0,45 % |
| Supplement | Efter overenskomst | Efter overenskomst | Efter overenskomst |
| Årligt bidrag, der afløser 6. ferieuge | 2,35 % | 2,35 % | Kontant hver måned⁴ |

⁴ Aftaleteksten er ikke entydig for alle grupper og skal efterprøves i den trykte overenskomst. For 70.01/70.21 er basis
0,80 % for timelønnede, og for praktikanter 0,92 % (1,27 % på Sundhedskartellets område).

**Grundlaget bliver bredere:** `Lp + Li + P/3`. Fra 2028 indgår altså både ikke-pensionsgivende løn og egetbidraget. Der
beregnes ikke pension af fritvalgsbidraget.

- **Det årlige bidrag optjenes fra 1. januar 2027**, et år før resten af ordningen, og optjeningen af 6. ferieuge ophører
  dagen før (OK26-forliget, bilag 9). Beløbet indsættes i januar 2028. Efter optjeningsprincippet (§3) lægges `B × 2,35 %`
  til fra 1. januar 2027 (§10, A). Det må ikke lægges oven i 6. ferieuge for samme optjeningsår.
- Optjente, ikke-afholdte 6. ferieugetimer kan bruges til 31. marts 2029. Det påvirker ikke lønpakken.
- Det årlige bidrag er en særskilt opsparing. Den kan udbetales, når en fridag holdes og trækkes i lønnen. Bidraget svarer
  dermed til feriegodtgørelse og **lægges til lønpakken** (§10, nr. 8).
- Særlig feriegodtgørelse optjent i 2027 udbetales senest 1. maj 2028. Det ændrer udbetalingen, ikke optjeningen.
- **Seniorbidrag** (typisk fra 60 år) indgår ikke i beregningen (§10, nr. 9).

Lærer, 40.000 kr., januar 2028: Grundlaget er `40.000 + 6.980/3 = 42.326,67`. Månedligt bidrag 4,18 % = 1.769,25 kr.
Årligt bidrag 2,35 % = 994,68 kr. pr. måned. Pension 17,45 % = 6.980 kr. I alt 49.743,93 kr., når skadelidte ikke er
sygemeldt.

### 2.12 De samlede formler

| Periode | Løn under ferie | Uden løn under ferie |
|---|---|---|
| Til 31.12.2026 | `Lp + Li + P + F + St.B. + T` | `Lp + Li + P + F + G` |
| 1.1.–31.12.2027 | `Lp + Li + P + F + C + T + B × 2,35 %` | `Lp + Li + P + F + C + G + B × 2,35 %` |
| Fra 1.1.2028 | `Lp + Li + P + (Lp + Li + P/3) × (2,42 % + s + 2,35 %)` | `Lp + Li + P + G + (Lp + Li + P/3) × (0,92 % + s + 2,35 %)` |

Kolonnen «Løn under ferie» gælder, når skadelidte ikke er sygemeldt. Under sygemelding erstattes `T` af
feriegodtgørelsen efter §2.7.

`s` er overenskomstens supplement. For timelønnede erstattes 0,92 % af 0,45 %. `C` gælder kun 1. april – 31. december 2027,
og `St.B.` kun 1. januar – 30. april 2024. Fra 2027 indeholder `G` ikke længere 6. ferieuge.

### 2.13 Regioner og staten

Beregningsmåden er den samme: Ydelserne beregnes side om side, særlig feriegodtgørelse af `Lp + Li`, og egetbidraget (1/3) indgår i
feriegodtgørelsens grundlag. **Satser og datoer er forskellige og er derfor egne data for hvert område:**

| | Kommuner (KL) | Regioner (RLTN) | Staten |
|---|---|---|---|
| Særlig feriegodtgørelse, standard | 1,95 → 2,48 % den 1.5.2024 | 1,95 → **2,49 %** den 1.5.2024 | 1,50 → **2,02 %** den **1.4.2024**; kun én sats |
| Store Bededagstillæg 0,45 % | 1.1.–30.4.2024 | 1.1.–30.4.2024 | 1.1.–**31.3.2024** |
| Forhøjelse af feriegodtgørelse, § 24-valg | 0,45 → 0,98 % | 0,45 → 0,99 % | Ingen |
| Forhøjelse af feriegodtgørelse, timelønnet | 0,45 % | 0,45 % | Ingen |
| 6. ferieuge (staten: særlige feriedage) | 2,5 % | 2,5 % | 2,5 %, kun ved ret til fuld løn under sygdom |
| Årligt bidrag, optjenes fra 1.1.2027 | 2,35 % | 2,35 % | **2,60 %** |
| Månedligt bidrag fra 1.1.2028: løn under ferie / § 24-valg / timelønnet | 2,42 / 0,92 / 0,45 % | 2,42 / 0,92 / 0,45 % | **2,30** / 0,60 % / ikke fundet |
| Grundlag for bidragene fra 2028 | `Lp + Li + P/3` | `Lp + Li + P/3` | `Lp + Li + P/3` **uden løn under ferie** |

- **Regionernes højere satsgrupper** (2,15–2,95 % før 1.5.2024) kendes kun fra et bilag fra 2020, og nogle af dem ændres med
  ansættelsestiden. De lægges ikke ind; brugeren vælger «Anden sats». Det samme gælder sygeplejerskers 3,39 % i de første år.
- **Regionernes udbetalte pension:** Pension over 15 %, der udbetales som løn, giver i regionerne også særlig feriegodtgørelse, modsat KL.
  Om der også skal beregnes pension af beløbet, er uafklaret. Det bygges ikke ind; «Beløb» kan bruges.
- **Staten under sygemelding:** Statens sats er én samlet ydelse i stedet for ferielovens 1 %. Princippet i §2.7 bruges alligevel,
  så 15 % bliver til 16,02 % (udviklerens afgørelse, §10, nr. 13).
- **Statens ordning fra 2028** er ikke udstedt endeligt pr. 17. december 2026. Beregning efter 31. december 2027 spærres for
  regioner og staten uden en overenskomst på listen, fordi supplementet afhænger af overenskomsten (§9). Det samme gælder kommuner.
- Satserne før 2019 er ikke undersøgt for regioner og staten. Dér bruges «Anden sats».

---

## 3. Tidslinje

| Dato | Ændring |
|---|---|
| 1.1.2024 | Store Bededagstillæg 0,45 % |
| 1.4.2024 | OK24 træder i kraft |
| 1.5.2024 | Store Bededagstillæg ophører; særlig feriegodtgørelse +0,53 procentpoint |
| 1.1.2025 / 1.1.2026 | Højere pension af arbejdstidstillæg |
| 1.4.2025 | OK24-forhøjelser af pension og fritvalg |
| 1.4.2026 | OK26 træder i kraft; timelønnedes søgnehelligdagsbetaling bortfalder i syv overenskomster |
| 1.1.2027 | Det årlige fritvalgsbidrag på 2,35 % afløser optjeningen af 6. ferieuge; enkelte tærskler sænkes |
| 1.4.2027 | OK26-forhøjelser af pension; midlertidigt løntillæg begynder |
| 31.12.2027 | Midlertidigt løntillæg og særlig feriegodtgørelse ophører |
| 1.1.2028 | Ny fritvalgsordning med bredere grundlag |

**Princip:** Ydelser henføres til den dato, de **optjenes**. Udbetalingsdatoen påvirker ikke beregningen. For den særlige
feriegodtgørelse bruges den sats, der er i kraft på datoen. Det giver et jævnt skifte 1. maj 2024, hvor Store
Bededagstillægget ophører.

---

## 4. Satser pr. overenskomst

Tabellerne dokumenterer, hvad strukturen skal kunne rumme, og er arbejdsgrundlag for dataindtastningen. **Hver sats skal
aflæses i kilden igen, før den lægges i programmet** (§11, fase 2). «O» er den færdige OK26-overenskomst; «F» er forliget,
hvor den endelige tekst endnu skal kontrolleres.

### 4.1 Pension og fritvalg

«C» er det midlertidige løntillæg 1.4.–31.12.2027. «2028» er det samlede månedlige bidrag for ansatte med løn under ferie.

| Nr. | Område | Pension nu → 1.4.2027 | Fritvalgstærskel | C | 2028 | Kilde |
|---|---|---|---|---:|---:|:-:|
| 30.01 | Chefer | 20,74 (kontrakt → 20,94; direktører 20,99 → 21,19) | 15,00 | 2,17 | 4,52⁵ | F |
| 30.11 | HK administration og it | 17,00 → 18,00 (trin 43–49: 18,71 → 19,71) | 15,00 | 1,12 (timeløn 1,10) | 3,50 | O |
| 30.31 | Socialrådgivere og -formidlere | 16,00 → 17,90 (ledere m.fl. 18,92 → 21,00) | 15,00 | 1,11/1,12 | 2,42 (ledere 3,48) | O |
| 31.01 | Akademikere | 21,00 | 15,00 | 2,44 | 4,75 | F |
| 32.11 | Teknisk Landsforbund | 19,32 → 20,01 | efterprøves | efterprøves | efterprøves | F |
| 33.01 | Beredskab | 16,10 → 16,56 (protokollat 1: 17,15) | 14,54 | 0,63 | 2,94 (prot. 1: 3,11) | F |
| 33.03 | Beredskab, ledere | 18,77/16,70 → 19,72 | efterprøves | – | 2,42 | F |
| 34.01 | Journalister | 19,44 → 20,00 | 15,00 | – | 2,42 | O |
| 35.11 | Laboratorie og miljø | 17,00 → 18,00 (trin 46+: 18,71 → 19,71) | 15,00 | timeløn 1,10 | efterprøves | O |
| 40.01 | Specialarbejdere, gartnere | 15,22 → 16,25 | 15,00 | – | 2,92 | F |
| 5.40.01/6.40.01 | Samme, Kbh./Frb. | 15,96 → 16,25 | efterprøves | – | 2,92 | F |
| 40.11 | Håndværkere og it-supportere | 19,85 (Kbh.-gruppe 21,88) | 15,00 | 2,49 | 4,73 | F |
| 40.21 | Assistenter, mestre, driftsledere | 20,02 → 20,29 | 15,00 | 2,62 | 4,75 | F |
| 40.31 | Arbejdsformænd | 17,70 | efterprøves | – | 2,92 | F |
| 40.41 | Forhandlingskartellet | 17,87–19,21 → 18,17–20,94 (pr. stilling) | 15,79 → 15,00 (1.1.2027) | 2,03/2,52 | 4,35/4,77 | F |
| 41.01 | Teknisk service | 15,00 | 14,01, bortfalder 1.4.2027 | 1,38 | 3,72 | F |
| 41.21, 41.41, 75.01 | Rengøring, køkken, husassistenter | 14,13 → 15,13 | intet valg | – | 2,82 | F |
| 41.71 | Serviceassistenter | 14,15 → 15,15 | intet valg | – | 2,82 | F |
| 42.20 | Sikkerhedspersonale m.fl. | 15,93–21,81 (pr. stilling) | 15,18/15,79 | – | 2,42 | O |
| 50.01, 50.62, 50.72, 52.01 | Lærere m.fl. | 17,30 → 17,45 (93-gruppen 19,80 → 19,95) | **Type B: 1,64 %** | – | 4,18 | O/F |
| 50.81, 50.65 | Ledere, undervisning | 17,30 → 17,45 | **Type B: 1,70 → 2,68 %** | – | 5,20 | F |
| 51.11 | Musikskolelærere | 16,75 | 15,40 | – | efterprøves | F |
| 53.01 | Tandlæger | 20,74 | 15,00 og **type B: 2,22 %** | efterprøves | efterprøves | F |
| 53.21 | Tandklinikassistenter | 17,00 → 18,00 | 15,00 | timeløn 1,10 | efterprøves | O |
| 60.01 | Pædagoger | 15,00 (15 års erfaring 17,00 → 18,00) | 15,00 | – | 2,42 | O |
| 5.60.01 | Pædagoger, Kbh. | 16,13/16,14 → 17,14 (15 år: 19,14) | efterprøves | – | efterprøves | F |
| 61.01 | Pædagogmedhjælpere og -assistenter | 14,16 → 15,41 (assistenter 15,91; senior særskilt) | 13,75 → 15,00 | – | 2,42 | O |
| 64.01 | Socialpædagoger | 14,95 → 15,10 (mellemledere m.fl. 18,00) | mellemledere 16,00 | – | 2,42 | O |
| 5.64.01 | Døgninstitutioner, Kbh. | 15,67 → 16,42 | efterprøves | – | efterprøves | F |
| 64.41 | Omsorgsmedhjælpere | 13,70 → 15,00 (assistenter 14,10 → 15,00) | efterprøves | 0,40 | 2,79 | F |
| 65.01 | Dagplejepædagoger | 15,47 → 16,07 (8 år: 18,17) | efterprøves | – | efterprøves | F |
| 66.01 | Dagplejere | 15,47 → 16,47 | 13,66 → 15,00 | – | 2,42 | O |
| 67.01 | Legepladser | 17,17 → 18,20 / 15,94 → 17,20 | efterprøves | – | efterprøves | F |
| 69.01 | Pædagogiske ledere | 21,44 | efterprøves | 1,38 | 3,74 | F |
| 69.21 / 69.31 | Forebyggende område / særlige stillinger | 15,59 → 16,10 / 15,96 → 16,50 | efterprøves | – | 2,42 | F |
| 70.01 | Sygeplejersker | 15,00 → 16,00 (øvrige grupper 15,00–21,00) | 15,00 | kandidater 2,44 | 2,77 (kandidater 4,75) | F |
| 70.21 | Ergo-, fysioterapeuter, jordemødre | 19,92 / 19,44 / 19,26 (kandidater 21,00) | 15,00 | efterprøves | efterprøves | F |
| 71.01 | Ledere, sundhedsområdet | 18,51 → 20,00 (trin L15/L16: 20,94; kostfaglige 14,64 → 18,00) | efterprøves | – | 2,77 | F |
| 73.01 | Social- og sundhedspersonale | 15,29 → 16,00 (ældre stillinger 14,29 → 16,00) | 14,00/13,00 → 14,71 | – | 2,42 | O |
| 74.01 | Selvudpegede hjælpere | 15,29 → 16,00 | efterprøves | – | efterprøves | O |
| 77.01 | Tilsynsførende assistenter | 14,85 → 15,55 → 16,00 | 13,80 → 14,50 | – | efterprøves | F |
| 78.01 | Handicapledsagere | 16,00 → 18,00 | 14,50 → 15,00 (standard er **kontant**) | – | 2,52 | O |

⁵ Forligsteksten nævner også 4,62. `2,42 + 2,10 = 4,52`, så 4,62 er formentlig en trykfejl. Skal afklares, før satsen bruges.

Lærere (50.01) er undtaget fra valget om pension over 15 % i 05.17 § 4, stk. 5. Type A må derfor kun findes, hvor
overenskomsten giver den.

**Satsgrupper for pension.** En gruppe kommer på listen (§8.1), når overenskomsten selv angiver både satsen og dens senere
ændringer. For de to første overenskomster er det:

| Overenskomst | Gruppe | Før 1.4.2027 | Fra 1.4.2027 |
|---|---|---:|---:|
| 30.11 | **Grundløn trin 14–42 (forvalgt)** | 17,00 % | 18,00 % |
| 30.11 | Grundløn trin 43–49 | 18,71 % | 19,71 % |
| 30.11 | UU-vejledere | 17,00 % | 18,94 % |
| 30.11 | Ledere og souschefer, forsorgshjem og krisecentre | 19,08 % | 20,08 % |
| 30.11 | Personlige ordninger, § 14, stk. 2 | 17,47 / 17,81 / 18,17 / 18,53 / 19,38 % | +1,00 procentpoint |
| 50.01 | **Lærere (forvalgt)** | 17,30 % | 17,45 % |
| 50.01 | 93-gruppen | 19,80 % | 19,95 % |
| 50.01 | Tidligere statslige erhvervsvejledere, § 10, stk. 12 | 17,34 % | 17,49 % |

For lærerne er satserne vist med fritvalgstillægget som løn. Vælges ekstra pension, er de 1,64 procentpoint højere til og med
31. december 2027. Elever holdes ude; de har egne satser, typisk 6,00 %.

### 4.2 Særlig feriegodtgørelse

Hver række er en satsgruppe med sin egen datostyrede serie. Tabellen er grundlag for listen i §8.1.

| Overenskomst | Til 30.4.2024 | Fra 1.5.2024 |
|---|---:|---:|
| **Standard**, bl.a. 30.11, 30.31, 31.01, 40.11, 60.01, 61.01, 64.01, 66.01 og 73.01 | 1,95 % | 2,48 % |
| 78.01 | 2,05 % | 2,58 % |
| 33.01, protokollat 1 | 2,12 % | 2,65 % |
| 50.01, 50.62, 50.65, 50.72, 50.81, 52.01 | 2,15 % | 2,68 % |
| 30.01, 6.30.11 og maskinmestre (40.41), alle i Frederiksberg | 2,25 % | 2,78 % |
| 70.01, 70.21, 71.01, 71.21 (kandidater dog standardsatsen) | 2,30 % | 2,83 % |
| 41.21, 41.41, 41.71, 53.01, 75.01 | 2,35 % | 2,88 % |
| 40.01, 5.40.01/6.40.01, 40.31 og 41.01 (Kbh./Frb.), 41.51, 40.41 (kort- og landmåling; maskinmestre Kbh.) | 2,45 % | 2,98 % |

Ferieaftalen fra 2015 har de samme satser som kolonnen «Til 30.4.2024» for de fleste grupper. Kandidater på 70.01 havde
2,30 % til 31. marts 2016. Skiftetidspunkter før 2015 er **ikke** verificeret. For 33.01 angiver overenskomsten 1. april
2025 og bilaget 1. maj 2024; det skal afklares.

**Regler for satsgrupperne:**

- **Gruppen gemmes, ikke tallet.** To grupper kan have samme sats på én dato og forskellig sats senere. Kandidater på 70.01
  er derfor en selvstændig gruppe.
- **Tidligst 1. april 2015.** Før den dato er satserne ikke verificeret, og kun «Anden sats» kan vælges.
- **33.01, protokollat 1** kan først reguleres automatisk, når datoen er afklaret. Indtil da bruges «Anden sats».
- **Timelønnede** har deres egne grupper: 0,45 % og, på 70.01/70.21, 0,80 %. De ændres ikke i 2024.
- **§ 24-valg** har 0,45 → 0,98 % og 0,80 → 1,33 % (§2.6).
- **Ophør 31. december 2027** gælder alle grupper.

**Forhåndsudfyldning af ferietillægget.** Den kræver, at overenskomsten kun har én sats for månedslønnede:

| Overenskomst | Forhåndsudfyldt | Grundlag |
|---|---|---|
| 50.01 Lærere | 2,15 → 2,68 % | Satsen står i overenskomsten og i 05.11, bilag 1 |
| 30.11 HK administration og it | 1,95 → 2,48 % | Standardsatsen. Frederiksberg har en højere sats, men er udtrykkeligt undtaget fra 30.11 og har sin egen overenskomst |
| Den generelle «KL-overenskomst» | Nej | Dækker alle grupper; brugeren skal vælge |

Nye overenskomster får kun en forhåndsudfyldt sats, hvis samme krav er opfyldt. 40.41 og 70.01 opfylder det ikke, fordi
satsen afhænger af stillingen. Er pensionsgruppen valgt, og svarer den til én bestemt ferietillægsgruppe, udfyldes feltet
efter den.

### 4.3 Resultatløn

- **Pensionsgivende som udgangspunkt:** 30.xx, 31.xx, 32.xx, 33.xx, 34.01, 35.11, 40.xx, 41.01, 41.91, 42.xx, 53.xx,
  72.01, 5.30.21, 5.50.91 og 6.30.xx.
- **Ikke pensionsgivende som udgangspunkt:** 41.21, 41.41, 41.51, 41.71, 44.01, 50.xx, 51.xx, 52.01, 6x.xx, 70.xx, 71.xx,
  73.01, 75.01, 77.01 og 78.01.

Lokale aftaler kan fravige udgangspunktet. Lønsedlen afgør derfor, hvilken kolonne beløbet hører til. Mineo skal vise
udgangspunktet som hjælpetekst og ikke flytte beløb.

---

## 5. Hvad er sikkert, og hvad er ikke?

| Emne | Status |
|---|---|
| Parallelle grundlag, ferie- og 6. ferieugegrundlag, Store Bededag, 05.17 | Læst i aftaleteksten |
| Satser 2024–2028 i §4 | Læst i OK24/OK26; skal genaflæses ved indtastning |
| Felter mærket «efterprøves» | Ikke fastslået; må ikke lægges i programmet |
| Pension og fritvalg før 1.4.2024 | Ikke undersøgt samlet. Overenskomsterne siden 2012 skal hentes, før perioden kan låses |
| Lønrelaterede undtagelser før 2015 | Ikke undersøgt |
| Overenskomstens supplement ved § 24-valg fra 2028 | Ikke fastslået. 30.11 og 50.01 henviser kun til 05.17 § 4, stk. 2 (0,92 %) |
| Timelønnedes afløsning af 6. ferieuge i 2027 | Optjeningen ophører 31.12.2026, men aftaleteksten nævner kun praktikanter ved de 2,35 %. Efterprøves i den trykte aftale |

En sats, der mangler, må aldrig behandles som 0 %. Mineo skal lade brugeren indtaste den og sige, hvilken periode der
mangler. Det svarer til den eksisterende tre-tilstands-binding.

---

## 6. Afvigelser i Mineo i dag

| # | Afvigelse | Virkning |
|---|---|---|
| 1 | Pension beregnes også af ferieydelse, fritvalg og Store Bededag | Lærer, 40.000 kr.: 298,94 kr. for meget pr. måned |
| 2 | Ingen afvigelse længere: Feriegodtgørelsen oven i fuld løn ophører, når perioden er «Delvist uarbejdsdygtig» | Resten af forskellen for perioden skyldes nr. 1 |
| 3 | Store Bededagstillægget fortsætter efter 30.4.2024 | Kompensationen medregnes to gange |
| 4 | Fritvalg beregnes også af ikke-pensionsgivende løn | Forkert før 2028, rigtigt fra 2028 |
| 5 | Egetbidraget indgår ikke i feriegodtgørelsens grundlag | For lav feriegodtgørelse til timelønnede |
| 6 | Feriesatsen er konstant i reguleringen | Stigningen 1.5.2024 og ophøret 31.12.2027 mangler |
| 7 | OK26-satser for lærere mangler | 17,45 % fra 1.4.2027 og 2028-ordningen |
| 8 | Ældre sager med 16,95 % er omlagt til et ferietillæg på 2,95 % (`schema-evolution.md` §3.1b) og beregnes uændret med 16,95 %. Det almindelige ferietillæg er dermed talt med to gange | HK, 35.000 kr. under sygemelding: 47.891,03 mod 47.015,50 kr. (inkl. nr. 1 og 5) |
| 9 | Sygeferiegodtgørelse tillægges fuld pension | Der er ikke fundet hjemmel hertil for KL-ansatte (05.12 § 44) |

Afvigelse 8 rettes ikke tavst. Satsen er brugerens og læses som «Anden sats» (§9), hvor 2,95 % er lettere at opdage end 16,95 %.

`docs/domain/taf/tabt-arbejdsfortjeneste.md` angiver desuden særligt ferietillæg til 0,96 %. Aftalen siger 0,95 %.

---

## 7. Strukturen

### 7.1 Bærende idé

Overenskomsten beskrives som **data**: en liste af ydelser med sats, grundlag og gyldighedsperiode. Beregningen kender kun
grundlagene og har ingen særregler for den enkelte overenskomst. En ny KL-overenskomst tilføjes ved at skrive data.

```
Overenskomst + satsvalg + dato + ferieform + ferieydelse
                  │
                  ▼
        Gældende ydelser på datoen          (opslag i data)
                  │
Løndele ─────────►▼
        Beløb pr. ydelse og samlet          (én beregning)
                  │
     ┌────────────┼─────────────┬──────────────┐
     ▼            ▼             ▼              ▼
  Lønrækker   Regulering   Dokumenter   Forklaring på siden
```

Alle fire modtagere læser samme resultat. Forklaringen kan dermed ikke komme til at beskrive en anden beregning end den,
der er udført.

### 7.2 Datamodel

```ts
type Loendel = 'pensionsgivende' | 'ikkePensionsgivende' | 'udbetaltFritvalg' | 'egetbidrag';

type Ferieform = 'loenUnderFerie' | 'feriegodtgoerelseEfterValg' | 'timeloennet';

type YdelseArt =
  | 'pension'
  | 'fritvalgstillaeg'          // type B
  | 'midlertidigtLoentillaeg'   // type C
  | 'saerligFeriegodtgoerelse'
  | 'feriegodtgoerelse'
  | 'sjetteFerieuge'
  | 'storeBededag'
  | 'soegnehelligdag'
  | 'fritvalgsbidrag'           // 05.17, månedligt
  | 'aarligtFritvalgsbidrag';   // 05.17, årligt

type KlSats = Readonly<{
  fraOgMed: ISODateString;
  tilOgMed?: ISODateString;     // påkrævet for ydelser, der ophører
  pct: number;
  kilde: KlKilde;               // overenskomstnr., paragraf, udgave
}>;

type KlYdelse = Readonly<{
  art: YdelseArt;
  grundlag: readonly [Loendel, ...Loendel[]];
  ferieformer: readonly [Ferieform, ...Ferieform[]];
  satser: readonly [KlSats, ...KlSats[]];
}>;

type KlRegelsaet = Readonly<{
  nummer: string;               // '50.01'
  navn: string;
  pensionsgrupper: readonly [KlSatsgruppe, ...KlSatsgruppe[]];
  forvalgtPensionsgruppe?: KlSatsgruppeId;
  resultatloenPensionsgivende: boolean;
  fritvalg?: KlFritvalg;        // type A (tærskel) eller B (tillæg), med forvalg og ophørsdato for valget
}>;

type KlSatsgruppe = Readonly<{
  id: KlSatsgruppeId;           // gemmes i sagen; ændres aldrig
  betegnelse: string;
  satser: readonly [KlSats, ...KlSats[]];
}>;

// Brugerens valg. Tallet på skærmen udledes altid af valg + dato.
type KlSatsvalg =
  | Readonly<{ slags: 'gruppe'; id: KlSatsgruppeId }>
  | Readonly<{ slags: 'andenSats'; pct: number }>;
```

- **Fælles regler skrives ét sted.** Ferieaftalen, 6. ferieuge, Store Bededag og 05.17 er standardydelser. En
  overenskomst angiver kun sine afvigelser.
- **Pension og ferietillæg bruger samme mekanisme** (`KlSatsgruppe` og `KlSatsvalg`) og samme opslag.
- **Satsgrupperne for ferietillæg er fælles data**, afgrænset pr. ansættelsesform. Et regelsæt har højst én `forhaandsvalgtFerietillaegsgruppe`. En test kræver, at den kun findes, hvor
  overenskomsten har én sats.
- **Type A er ikke en ydelse.** Den kan derfor ikke ved en fejl blive lagt oven i pensionen.
- **Grundlagsskiftet i 2028** er en ny ydelse med eget grundlag, ikke en betingelse i beregningen.
- **Grundlaget er en type**, så en ukendt løndel ikke kan kompilere.
- **Skiftet i 2027** er to daterede satser: 6. ferieuge med ophør 31. december 2026 og det årlige bidrag fra dagen efter.
- Data valideres ved indlæsning: ingen overlap eller huller i en ydelses satser, påkrævet kilde, ophørsdato på
  midlertidige ydelser, og mindst én pensionsgruppe.

### 7.3 Beregningen

`beregnKlLoenpakke(loendele, regelsæt, gruppe, dato, ferieform, ferieydelse)` returnerer én linje pr. ydelse (`grundlagsbeløb`, `pct`,
`beløb`, `grundlagstekst`) og den samlede sum. Rækkefølgen er fast: pension → egetbidrag → fritvalg → øvrige. Ingen ydelse
kan være sit eget grundlag.

`ferieydelse` er den eksisterende type fra `resolveFerieydelse` (`src/domain/loen/ferieydelse.ts`), som er det eneste sted, der kender
grundsatserne. Hvilken dag der har hvilken ydelse, afgøres af `resolveLoenpakkeFordeling`. Beregningen selv ser aldrig på satsens
størrelse.

**Den private formel bevares uændret.** En fælles indgang vælger mellem `privat` og `kl`:

```ts
type Loenpakkeregler =
  | Readonly<{ slags: 'privat'; satser: FormulaComponents }>
  | Readonly<{ slags: 'kl'; ydelser: readonly GaeldendeYdelse[] }>;
```

Forkastet: at omskrive den private formel til ydelsesmodellen. Det giver risiko for ændrede ører i afsluttede sager uden
en gevinst for brugeren.

### 7.4 Placering

| Del | Fil |
|---|---|
| Fælles KL-aftaler | `src/data/KL/klFaellesaftaler.ts` (ny) |
| Regelsæt pr. overenskomst | `src/data/KL/regelsaet/<nummer>.ts` (ny) |
| Opslag og validering | `src/domain/loen/kl/klRegelsaetOpslag.ts` (ny) |
| Beregning | `src/domain/loen/kl/klLoenpakke.ts` (ny) |
| Fælles indgang | `src/domain/loen/loenpakkeregler.ts` (ny). Navnet `loenpakke.ts` er optaget af erstatningsopgørelsens to lønpakker |

De nuværende satser for lærere og HK flyttes fra `overenskomstRates.ts`, så der kun er ét sted at rette.

### 7.5 Tilslutning til det eksisterende

| Sted | Ændring |
|---|---|
| `standardLoenRowCalculations.ts` | Kalder den fælles indgang. Kolonnen for ikke-pensionsgivende løn bærer `Li`. «Beløb» er uændret |
| `loenindkomstSatser.ts`, `overenskomstSatser.ts` | KL-satser bindes pr. ydelse. Skæringsdatoer kommer fra regelsættet |
| `overenskomstOffentligSegmenter.ts`, `overenskomstReguleringShared.ts` | Hvert segment beregnes med reglerne på sin egen dato; også ferieydelsen kan ændre sig |
| `indkomstSkadestidspunktBeregning.ts` | Én linje pr. ydelse i stedet for den samlede |
| `reguleringsbevis.ts`, `eoCanonicalOutput.ts` | Beviset bærer regelslags, ydelser, satser og grundlag. Kontrolberegningen bruger samme regelslags |
| `sfggSegmentering.ts`, `sfggReferencesats.ts` | Pensionstillægget styres af overenskomstens SFGG-politik (§10, nr. 7). Pensionen fjernes både fra kravet og fra fradraget for feriepenge af sygeløn |
| `storeBededagstillaeg.ts` | KL følger regelsættet; brugerens valg gælder kun private |

Reguleringsindekset er forholdet mellem to lønpakker. Ikke-pensionsgivende løn indgår derfor kun, hvis den er kendt på
begge datoer. Ellers beregnes indekset af `Lp` alene som i dag, og dokumentet siger det. Afvigelsen er lille: Stiger pensionen
fra 17 til 18 %, og er en tiendedel af lønnen ikke-pensionsgivende, er indekset 0,84 % mod 0,76 %.

KL-lønaftaler, KRL, statistik og manuel procentsats regulerer selve lønnen og ændres ikke. Lønpakken på
reguleringsdatoen følger dog stadig KL-reglerne, når ansættelsesforholdet har en KL-overenskomst.

---

## 8. Brugeroplevelsen

### 8.1 Hvad skal brugeren vælge?

| Valg | Hvornår vises det? |
|---|---|
| **Arbejdsgiver: Privat / Offentlig** | Altid, lige under «Navn på arbejdssted» (§8.4) |
| **Overenskomst** | Altid. Søgbar på navn og nummer |
| **Månedslønnet / timelønnet** | Kun når de offentlige regler gælder (§8.4). Forvalgt: Månedslønnet |
| **Fuld løn under ferie** | Som i dag. Ved timelønnet er svaret Nej og vises ikke |
| **Ret til 6. ferieuge** | Som i dag, når «Fuld løn under ferie» er Ja. Udgangspunktet er Ja for offentligt ansatte |
| **Ferietillæg** | Ved løn under ferie. Når de offentlige regler gælder (§8.4), er feltet en liste over de samlede satser |
| **Feriegodtgørelse** | Uden løn under ferie, samme felt under sit andet navn. Listen viser da de samlede satser i §2.6 |
| **Pension** | Som i dag. Liste, når overenskomsten har flere satser; låst felt, når den har én |
| **Fritvalg** | Som i dag. Liste, når den ansatte kan vælge mellem løn og pension; ellers låst |

**Satsfelter med liste.** Pension, fritvalg og ferietillæg virker ens:

- **Brugeren vælger den sats, der gælder på beregningstidspunktet.** Programmet beregner selv satserne i de øvrige perioder.
- **Listen viser sats og gruppe**, fx «17,00 % – grundløn trin 14–42» og «17,00 % – UU-vejleder». Betegnelsen er nødvendig, for
  de to stiger til hver sin sats 1. april 2027. Har én gruppe satsen, er valget entydigt.
- **Gruppen gemmes, ikke tallet.** Ændres datoen, vises gruppens sats på den nye dato.
- **Under feltet vises de kommende ændringer i sagens periode**, fx «Stiger til 18,00 % den 1. april 2027».
- **Hovedgruppen er forvalgt**, hvor overenskomsten har en (§4.1). Det er de satser, Mineo bruger i dag, så gemte sager får samme
  valg. Hvor ingen gruppe er den almindelige, er feltet tomt, og det er en manglende indtastning.
- **«Anden sats»** findes nederst på listen for pension og ferietillæg og åbner et procentfelt. Satsen er uændret i alle perioder,
  dog ophører ferietillægget 31. december 2027. Det står ved feltet.
- Listerne findes på alle flader, der viser satserne: Lønindkomst, Årsløn og angivet løn.

**Pension og fritvalg hænger sammen**, men kan ikke komme i strid med hinanden. Fritvalgslisten har to valg, og beløbene følger
af pensionsgruppen:

| Overenskomst | Fritvalg | Pensionen vises som |
|---|---|---|
| Lærere | «1,64 % – udbetales som løn» (forvalgt) | 17,30 % |
| Lærere | «0,00 % – går til pension» | 18,94 % |
| HK, trin 14–42 | «0,00 % – går til pension» (forvalgt) | 17,00 % |
| HK, trin 14–42 | «2,00 % – udbetales som løn» | 15,00 % |

Skiftes det ene valg, opdateres det andet felts tal, men ikke dets valg. En delvis fordeling mellem løn og pension understøttes ikke;
det nærmeste valg bruges. Ved «Anden sats» i pension kan fritvalg fortsat vælges.

**Listen «Ferietillæg»** viser samlet sats og eksempler, fx «2,48 % – de fleste, bl.a. HK, pædagoger og SOSU» og
«2,68 % – lærere».

- Lærere og HK er udfyldt på forhånd. Valget er ikke låst.
- Ved den generelle «KL-overenskomst» er feltet tomt. Det er en manglende indtastning: ingen rød ring, men en blokerende
  linje i «Fejl og advarsler».
- Skiftes overenskomst, udfyldes feltet på ny, hvis den nye har en forhåndsudfyldt sats. Ellers ryddes det.

Under feltet står som i dag, hvad ferietillægget bliver til: «Uarbejdsdygtig: 15,00 % + 1,48 % = 16,48 % feriegodtgørelse. Delvist
uarbejdsdygtig: 2,48 % ferietillæg.»

Brugeren bliver **ikke** spurgt om egetbidrag, Store Bededag, SH-sats eller
2028-ordningen. Felter for disse vises låst med værdi og forklaring.

**Når listen ikke passer**, har brugeren tre udveje:

1. **«Anden sats»**, når én sats afviger og er den samme i hele perioden.
2. **Den generelle «KL-overenskomst»** med egne satser for pension og fritvalg. Felterne er åbne som i dag, og tillæggene
   beregnes stadig hver for sig. Ændrer satserne sig undervejs, bruges reguleringsformen «Manuelt angivet».
3. **«Beløb»**, når tillæggene ikke kan udtrykkes som procent af de to lønkolonner.

Overenskomsten bør ikke fravælges helt, for så bruges den private formel, hvor pensionen også regnes af ferie og fritvalg.
Hjælpeteksten ved overenskomstvalget siger det. Der indføres ikke en særskilt oplåsning.

### 8.2 Forklaringen på siden

Under satserne vises en kort oversigt for den valgte overenskomst og dato:

> **Sådan beregnes lønnen – lærere (50.01), 1. december 2026**
>
> | | Sats | Beregnes af |
> |---|---:|---|
> | Pension | 17,30 % | Pensionsgivende løn |
> | Fritvalgstillæg | 1,64 % | Pensionsgivende løn |
> | Særlig feriegodtgørelse | 2,68 % | Al løn |
>
> Tillæggene beregnes hver for sig. Der beregnes ikke pension af fritvalg eller ferieydelser.

For type A står der én linje: «Pension over 15,00 % kan udbetales som løn. Ved løn under ferie ændrer det ikke den samlede løn.»
Fremtidige ændringer nævnes kun, når de falder i sagens periode.

Faste tekster, dannet af grundlaget:

| Ydelse | Tekst |
|---|---|
| Pension | «Beregnes af den pensionsgivende løn. Arbejdsgiveren betaler hele bidraget.» |
| Fritvalgstillæg | «Beregnes af den pensionsgivende løn.» |
| Særlig feriegodtgørelse | «Beregnes af al løn, også løn under ferie.» |
| Feriegodtgørelse | «Beregnes af al løn og en tredjedel af pensionen.» |
| Fritvalgsbidrag fra 2028 | «Beregnes af al løn og en tredjedel af pensionen.» |
| Store Bededag | «Gives kun fra 1. januar til 30. april 2024. Derefter indgår det i den særlige feriegodtgørelse.» |

### 8.3 Dokumenterne

Lønpakken skrives med én linje pr. ydelse: navn, sats, grundlag og beløb. Den nuværende samlelinje og teksten «af løn +
tillæg» bruges fortsat kun ved private overenskomster. Indekset vises som forholdet mellem to samlede lønpakker med
henvisning til opstillingen; den private produktformel må ikke vises for KL. Overenskomstens nummer og paragraf nævnes
under tabellen. Den særskilte HK-note om fritvalg via pension afløses af de fælles tekster.

Har opgørelsen begge tilstande, opstilles lønpakken for hver af dem, og navne og perioder følger `document-output-contract.md` §A12.

### 8.4 Arbejdsgiver: Privat eller Offentlig

**Formål.** Mange offentligt ansatte har en overenskomst, som ikke ligger i programmet. De skal have de samme felter og den samme
beregningsmåde som ansatte med en offentlig overenskomst på listen. Uden valget regnes de efter den private formel, hvor pension
også beregnes af ferietillæg og fritvalg.

**Feltet** hedder «Arbejdsgiver» og har valgene **Privat** og **Offentlig**. Det står lige under «Navn på arbejdssted» på hvert
ansættelsesforhold og før overenskomsten på Årsløn og ved angivet løn.

**«Offentligt område»: Kommune, Region eller Stat.** Vises lige under, når de offentlige regler gælder, og ingen offentlig overenskomst på
listen er valgt. Uden svaret kan programmet ikke vælge den rigtige sats og dato (§2.13). Der er intet forvalg; et tomt felt er en manglende
indtastning på samme vilkår som «Arbejdsgiver».

**Hvilke regler gælder?** Afgøres ét sted og læses af felter, beregning, regulering og dokumenter:

| Valgt overenskomst | Regler |
|---|---|
| En overenskomst på programmets liste | Overenskomstens egne, uanset «Arbejdsgiver» |
| Ingen, og arbejdsgiveren er offentlig | Områdets offentlige regler (§2.13): tillæggene beregnes hver for sig |
| Ingen, og arbejdsgiveren er privat | Den private formel, uændret |

Overenskomsten går forud, fordi en privat arbejdsgiver godt kan følge en offentlig overenskomst, fx en selvejende institution.
Den kombination giver en gul advarsel (§8.5), men ændrer ikke beregningen. Den omvendte, en offentlig arbejdsgiver med en privat
overenskomst, er almindelig og giver ingen advarsel.

**Offentlig uden overenskomst på listen:**

- «Månedslønnet / timelønnet» vises, og «Ferietillæg» er en liste. Listen følger området. For kommuner er den uden forvalg, som ved
  den generelle «KL-overenskomst». For regioner har den standardsatsen, uden forvalg. For staten er den eneste sats udfyldt på
  forhånd. Alle har «Anden sats».
- Pension og fritvalg er åbne procentfelter. Pensionen er det samlede bidrag; det står ved feltet.
- «Ret til 6. ferieuge» har udgangspunktet Ja, også når «Overenskomst» er slået fra. Brugerens eget valg går forud.
- «Beregn Store Bededagstillæg» vises ikke. Programmet følger områdets regler (§2.13).
- Alle reguleringsformer kan vælges, undtagen den, der kræver en overenskomst på listen.

**Når feltet er tomt.** Er en overenskomst på listen valgt, viser feltet det svar, der følger af den, og intet mangler. Ellers er det
en manglende indtastning: ingen rød ring, men en blokerende linje, når ansættelsesforholdet indgår i beregningen, og tillæggene er angivet i procent. Et
nyt ansættelsesforhold begynder tomt. Et forvalg på «Privat» ville give offentligt ansatte en forkert beregning uden varsel.
Kun et udtrykkeligt valg gemmes.

**Gemte sager.** Har sagen en overenskomst på listen, gemmes intet valg, og svaret følger af den. Har den ikke, sættes feltet tavst
til «Privat», som er den beregning, sagen har i dag. Beløbet er uændret, og sagen blokeres ikke. Tyder andre valg på en offentlig
arbejdsgiver, vises de gule advarsler i §8.5.

**Listen over overenskomster** viser fortsat alle. De, der passer til «Arbejdsgiver», står øverst. Intet skjules, for så ville en
modstrid ikke kunne opdages.

**Skiftes «Arbejdsgiver»**, bevares alle indtastninger. Felter, der ikke længere er relevante, skjules og indgår ikke.

### 8.5 Advarsler ved modstrid med «Arbejdsgiver»

Alle er gule og blokerer ikke. Ringen vises på det felt, der strider mod valget. I «Fejl og advarsler» får hvert ansættelsesforhold
**én samlet linje**, som nævner alle fund, fx: «Arbejdsgiveren er angivet som privat, men lønudviklingen følger KL-lønaftaler, og
ferietillægget på 2,48 % er en kommunal sats. Kontrollér, om arbejdsgiveren er offentlig.» Kun felter, der er synlige og bruges, kontrolleres.

**Arbejdsgiveren er privat:**

| Forhold | Hvorfor |
|---|---|
| Overenskomsten er offentlig (KL, RLTN, lærere, HK kommunal m.fl.) | Kan være rigtigt for selvejende institutioner; teksten siger det |
| Lønudviklingen følger «KRL satstabel» eller «KL-lønaftaler» | Gælder kun kommuner og regioner |
| Ferietillægget er præcis en af de offentlige satser i §4.2 eller §2.13, fx 1,95, 2,02, 2,48, 2,49 eller 2,68 %. Statens gamle sats på 1,50 % udelades, fordi den også forekommer privat | Et privat ferietillæg er typisk 1 % |
| Pensionen er 17 % eller mere | Almindeligt i det offentlige, sjældent privat |
| Arbejdsstedets navn er offentligt (se nedenfor) | Navnet er en meget klar indikation |

**Arbejdsgiveren er offentlig:**

En privat overenskomst eller et ikke-offentligt reguleringsgrundlag er normalt og forventeligt hos en offentlig arbejdsgiver og giver
**ingen** advarsel (udviklerens afgørelse). Er en privat overenskomst valgt, følger satser, helligdage og ferie den overenskomst. De
øvrige forhold kontrolleres derfor kun, når de offentlige regler gælder (§8.4); arbejdsstedets navn kontrolleres altid.

| Forhold | Hvorfor |
|---|---|
| «Løn på helligdage» er «SH-udbetaling», eller SH/SO-satsen er over 0 % | Findes i det offentlige kun som 3,5 % for enkelte medhjælpere (§2.9); den sats advares der ikke om |
| Månedslønnet, og «Løn på helligdage» er «Ingen» | Månedslønnede får almindelig løn på helligdage |
| Månedslønnet, og «Fuld løn under ferie» er Nej | Kun rigtigt, hvis den ansatte har valgt feriegodtgørelse. Nej er feltets udgangspunkt og bliver let stående |
| Timelønnet, og «Fuld løn under ferie» er Ja | Timelønnede får feriegodtgørelse. Kan kun opstå, når svaret er gemt, før «Timelønnet» vælges |
| «Ret til 6. ferieuge» er Nej | Offentligt ansatte har ugen |
| Fritvalg er 7 % eller mere | Niveauet er privat; de højeste offentlige satser ligger under (§4.1) |
| Pensionen er over 0 og under 12 %, men ikke 6 % (elever) | Tyder på, at kun arbejdsgiverens 2/3 er skrevet. Feltet skal rumme hele bidraget |
| Arbejdsstedets navn er privat (se nedenfor) | Selskabsformen er en klar indikation |
| Arbejdsstedets navn hører til et andet område end det valgte, fx «Aarhus Kommune» og «Region» | Området afgør satser og datoer (§2.13) |

**Arbejdsstedets navn.** Hele ord sammenlignes uden hensyn til store og små bogstaver. Ringen vises på «Arbejdsgiver» eller «Offentligt
område», ikke på navnet, for det er normalt valget, der er forkert:

| Navnet tyder på | Kendetegn |
|---|---|
| Kommune | Ordet «Kommune» eller «Kommunes», fx «Aarhus Kommune» og «Københavns Kommune, Socialforvaltningen» |
| Region | «Region» efterfulgt af Hovedstaden, Sjælland, Østdanmark, Syddanmark, Midtjylland eller Nordjylland, også i ejefald; ord, der begynder med «Regionshospital»; «Rigshospitalet» |
| Stat | Ord, der ender på «ministeriet» eller «styrelsen» (ikke «bestyrelsen»); «Politi», «Rigspolitiet», «Kriminalforsorgen», «Forsvaret»; «Universitet» |
| Privat | «A/S», «ApS», «I/S», «K/S», «P/S», «IVS» eller «P.M.B.A.» |

- **En selskabsform går forud:** «Region Sjælland Taxa ApS» er privat.
- Tyder navnet på flere områder, kontrolleres kun, at arbejdsgiveren er offentlig.
- Er «Arbejdsgiver» tomt, nævner linjen om den manglende indtastning, hvad navnet tyder på. Programmet udfylder ikke selv feltet.
- Kendetegnene ligger samlet i én liste, så nye kan tilføjes ét sted.

**Bevidst uden advarsel:** offentlig arbejdsgiver med privat overenskomst, statistik, manuel regulering og «Ingen» (bruges ved begge), stillingsbetegnelser (samme stilling findes begge
steder), fritvalg på 0 % og navne, der kun ligner, fx «Kommunekemi», «Region Taxa», «Privathospitalet» og «HK Kommunal». En fuldt korrekt sag
må ikke have advarsler, så hver regel testes også på den nærmeste rigtige sag.

---

## 9. Særtilfælde

| Situation | Håndtering |
|---|---|
| Lønrække krydser en skæringsdato | Rækken deles ved datoen, som i dag |
| Delvis raskmelding eller fleksjob midt i perioden | Samme opgørelse. Rækken «Delvist uarbejdsdygtig» regnes med ferietillægget (§2.7) |
| Gemt KL-sag | Beregningsmåden ændres tavst. Filen har intet valg af satsgruppe. Ferietillægget, som ældre filer får ved omlægningen (`schema-evolution.md` §3.1b), læses som «Anden sats», så sagen ikke blokeres. Det samme gælder en feriegodtgørelse uden løn under ferie. Pension og fritvalg får overenskomstens forvalg, som er de satser, sagen allerede bruger |
| Beregningsperioden ligger før satserne begynder | Brugeren indtaster; perioden nævnes. Aldrig 0 % |
| Sagens periode rækker ud over de kendte satser | Seneste sats føres frem. Ydelser med ophørsdato føres aldrig frem |
| Offentlig uden overenskomst på listen, og opgørelsen går ud over 31.12.2027 | Spærres med en forklaring, fordi supplementet ikke kendes |
| 1.1.2028 er nået, men supplementet mangler | Beregning med 2028-regler spærres for den overenskomst; den gamle ordning må ikke fortsætte |
| Overenskomst skiftes på et kort | Satsvalgene sættes til den nye overenskomsts forvalg eller ryddes synligt. Indtastet løn bevares |
| En valgt gruppe har ingen sats i en del af perioden | Perioden nævnes, og brugeren skal vælge en anden gruppe eller «Anden sats». Aldrig 0 % og aldrig hovedgruppens sats |
| Filen indeholder en gruppe, programmet ikke kender | Behandles efter de almindelige regler for ukendte valg; gruppe-id'er må derfor aldrig omdøbes eller slettes |
| Flere ansættelsesforhold, KL og privat | Hvert forhold bruger sine egne regler |
| Skift af stilling eller erfaringstrin i perioden (fx 60.01 efter 15 år) | Nyt ansættelsesforhold med den nye satsgruppe. Hjælpeteksten nævner det |
| Tjenestemand | Pension følger ikke satserne her. Overenskomsten må ikke vælges uden advarsel; særskilt afklaring |
| Ansat fyldt 70 år, eller karens ikke opfyldt | «Beløb» bruges. Hjælpetekst; ingen automatisk aldersberegning |
| Senioransat fra 2028 | Seniorbidrag indgår ikke |
| Arbejdstidstillæg med særskilt pension | Tillægget indtastes som ikke-pensionsgivende løn. På overenskomster med særskilt pension beregnes den automatisk af kolonnen (§10, C). Indtil de overenskomster er tilføjet, bruges den generelle «KL-overenskomst» eller «Beløb» |
| Rådighedsvagt, deltidsansattes merarbejde og dispositionsvederlag i større omfang (12,5 % + 2,5 % i stedet for ferietillæg) | «Beløb». Hjælpetekst; ingen egen lønkolonne |
| Timelønnet, og feriegodtgørelsen er 12,5 % under «Anden sats» | Gul, ikke-blokerende forklaring: Kommunalt timelønnede får også 2,5 % for 6. ferieuge og en forhøjelse (§2.6) |
| Fratrædelse | Feriegodtgørelsen ved fratræden er optjent løn og ændrer ikke lønpakken |
| Afrunding | Uændret (`amount-contract.md` §5): Hver ydelse beregnes uden mellemafrunding og afrundes til øre; totalen er summen af de viste beløb |

---

## 10. Udviklerens afgørelser

| # | Emne | Afgørelse |
|---|---|---|
| 1 | Ferieydelse under sygemelding | Feriegodtgørelse oven i fuld løn, 12,5 % eller 15 %. Reglen fastholdes |
| 2 | Ophør ved raskmelding | Afløst af en senere afgørelse: «Tilstand» på hver TAF-periode afgør det, og programmet skifter selv fra feriegodtgørelse til ferietillæg |
| 3 | Kommunalt forhøjet ferietillæg | Kun forhøjelsen ud over 1 % lægges til: 15,95 % og fra 1. maj 2024 16,48 %. Undersøgt og bekræftet i 05.12 § 25 og 05.11 § 32 |
| 4 | Pension, fritvalg og ferie | Beregnes hver for sig for KL-ansatte |
| 5 | Store Bededagstillæg | Stopper automatisk 30. april 2024 for KL-ansatte |
| 6 | Gemte sager | Overgår tavst til den nye beregning. Ingen knap, besked eller preflight |
| 7 | Pension af sygeferiegodtgørelse | Nej for KL-ansatte, når der ikke er hjemmel. Der er ikke fundet hjemmel i 05.12, 05.11, KL's vejledning eller de gennemgåede overenskomster |
| 8 | Årligt fritvalgsbidrag på 2,35 % | Lægges til. Det er en særskilt opsparing, der bruges på fridage (05.17 § 4, stk. 3, og § 8, stk. 6) |
| 9 | Seniorbidrag | Indgår ikke |
| 10 | Rækkefølge for overenskomster | 50.01 og 30.11, derefter 60.01, 61.01, 73.01, 70.01 og 31.01. Den generelle «KL-overenskomst» bevares |
| 11 | Kommunal forhøjelse | Vælges på en liste over satserne på beregningstidspunktet. Programmet følger selv ændringerne. Udfyldt på forhånd for lærere og HK, tom for den generelle «KL-overenskomst» |
| 12 | RLTN-overenskomsten på listen | Følger regionernes regler (§2.13) på samme måde, som den generelle «KL-overenskomst» følger kommunernes. Gemte RLTN-sager overgår tavst til den nye beregning som i nr. 6 |
| 13 | Statsansatte under sygemelding | Samme princip som i nr. 3: Kun den del af ferietillægget, der overstiger 1 %, lægges til. 15 % bliver til 16,02 % fra 1. april 2024 |

**Afgjort efter det kritiske review:**

| # | Emne | Afgørelse |
|---|---|---|
| A | Årligt bidrag på 2,35 % i 2027 | Lægges til fra 1. januar 2027, hvor optjeningen begynder. Lærer, 40.000 kr.: +1.010,09 kr. pr. måned; HK, 35.000 kr.: +881,06 kr. (juni 2027) |
| B | 6. ferieuge i sygemeldtes 15 % | De 2,5 procentpoint falder bort samtidig, fordi det årlige bidrag afløser dem. Satsen bliver 12,5 % + 2,35 % |
| C | Pension af aften-, nat- og weekendtillæg, fx 73.01 og 70.01 | Kolonnen for ikke-pensionsgivende løn får overenskomstens sats for arbejdstidstillæg (§2.8). Før 2026, hvor aften/nat og weekend har hver sin sats, bruges den laveste |
| D | Pension og fritvalg med flere mulige satser | Vælges på en liste ligesom det forhøjede ferietillæg. Brugeren vælger satsen på beregningstidspunktet, og programmet regulerer den selv (§8.1) |

**«Arbejdsgiver: Privat / Offentlig».** Udvikleren har foreslået valget og de gule advarsler ved modstrid, og har afgjort, at
advarslen om overenskomst og regulering kun går den ene vej: privat arbejdsgiver med offentligt grundlag. Udformningen
i §8.4 og §8.5 er implementørens og forelægges med det færdige arbejde. Det gælder især, at overenskomsten går forud for valget, at
feltet er tomt i nye ansættelsesforhold, underspørgsmålet «Offentligt område» og grænserne på 7, 12 og 17 %.

### Overvejet og fravalgt

- **At lade «Arbejdsgiver» skjule overenskomster og reguleringsformer:** Et forkert valg ville fjerne det rigtige fra listen, og
  modstriden ville ikke kunne ses.
- **At lade programmet selv ændre «Arbejdsgiver» efter senere valg:** En tavs ændring kan flytte beløbet. Der advares i stedet.
- **Flere lønkategorier** (vagter, merarbejde, resultatløn m.m.): Brugeren skal ikke indtaste flere lønfelter. Særlige
  løndele håndteres med «Beløb».
- **Et særskilt felt for stilling:** Satslisterne viser gruppen og gør feltet overflødigt.
- **At gemme det valgte tal i stedet for gruppen:** To grupper kan have samme sats i dag og forskellig sats senere.
- **At udlede gruppen automatisk af tallet:** Samme grund; et gæt ville kunne give en forkert regulering uden varsel.
- **Gemt metodeversion for ældre sager og seniorbidrag:** Afgjort i nr. 6 og 9.

### Hvorfor satsen vælges og ikke er låst

En låst sats krævede, at der ikke findes andre. Det kan ikke garanteres:

- Aftalen har otte niveauer for den samlede sats, fra 1,95 % til 2,45 % før 1. maj 2024 og fra 2,48 % til 2,98 % derefter.
- I nogle overenskomster afhænger satsen af stillingen (40.41 og 70.01).
- Kandidater på 70.01 skiftede sats i 2016, og for 33.01 er kilderne uenige om datoen for stigningen.
- Satser før 2015 er ikke verificeret, og kommende overenskomster kan ændre dem.

Listen løser det, fordi brugeren vælger gruppen, mens programmet kun fører den valgte gruppes kendte satser frem og tilbage.
Forbuddet mod særligt ferietillæg i `indskudte-loentillaeg-contract.md` §6 lempes tilsvarende: Det gælder fortsat private
overenskomster, og for KL må tillægget kun beregnes ud fra det viste valg.

---

## 11. Udførelse

Hver fase afsluttes med grønne kvalitetstjek og et samlet commit efter udviklerens besked.

### Fase 0 – Fastlås udgangspunktet
- Karakteriseringstest af private og offentlige lønpakker, regulering, SFGG og dokumenter.
- Gennemregn en HK-sag og en lærersag i måneder og arbejdsdage, med og uden en delvis periode, og bekræft afvigelserne i §6.
- *Færdig når:* de nuværende tal er låst, og afvigelserne er påvist i programmet.

### Fase 1 – Regler og beregning uden tilslutning
- Datamodel, validering, fællesaftaler, satsgrupper, regelsæt for 50.01 og 30.11, og `beregnKlLoenpakke`.
- «Arbejdsgiver» i data, og afgørelsen af, hvilke regler der gælder (§8.4), som én funktion.
- *Færdig når:* eksemplerne i §11.1 rammer på øren, og ingen synlig adfærd er ændret.

### Fase 2 – Dataindtastning
- Satserne aflæses i kilden af én gennemgang og kontrolleres uafhængigt af en anden. Alle «efterprøves» afklares eller
  udelades.
- Satser før 1.4.2024 hentes for de overenskomster, der medtages. Nye satser tilføjes kataloget og fingerprint-testen.

### Fase 3 – Tilslutning
- Lønrækker, Årsløn, skadestidspunkt, regulering, bevis og snapshot skifter samlet, så to flader aldrig viser hver sit tal.
- Gemte KL-sager overgår tavst til den nye beregning. Ingen metode gemmes i filen. Load-test med ældre `.eo`-filer viser, at
  de åbner uden preflight og uden datatab, og at private sager har uændret resultat.
- *Færdig når:* alle private karakteriseringstest er uændrede.

### Fase 4 – Brugerflade og dokumenter
- Feltet «Arbejdsgiver» på Lønindkomst, Årsløn og angivet løn (§8.4) og de gule advarsler (§8.5).
- Satslister, låste felter, forklaring, PDF og Word. Teksterne kommer fra samme resultat som beregningen.
- Feriesatsens grænser og linjen under feltet er uændrede (`feriepenge-begreber-contract.md` §2b). «Ferietillæg» bliver til en liste.
- Skærmbilleder forelægges udvikleren.

### Fase 5 – Flere overenskomster
- Én overenskomst ad gangen efter §10, nr. 10. Pension af arbejdstidstillæg skal være med, når 73.01 eller 70.01 tilføjes,
  fordi tillæggene dér er almindelige. Den beregnes af den eksisterende kolonne (§10, C).

### Fase 6 – Dokumentation
- Ny kontrakt `src/contracts/kl-loenberegning-contract.md` med §2, §7 og de forkastede alternativer.
- Ret `indskudte-loentillaeg-contract.md` §2a, og lemp §6 for KL. Værnet i `indskudteLoentillaeg.test.ts` skal fortsat
  fange særligt ferietillæg uden for KL.
  Ret desuden `feriepenge-begreber-contract.md` §2 og §2b, `aarsloen-contract.md` §2b, `kommunalt-egetbidrag.md`,
  `tabt-arbejdsfortjeneste.md` (0,96 → 0,95 %) og SFGG-dokumentet.
- Udvid `docs/vejledninger/tilfoej-overenskomst.md` med KL. Slet denne plan.

### 11.1 Facit til test

Tallene er regnet uden for programmet. Løn under ferie og ferietillæg («Delvist uarbejdsdygtig»), medmindre andet er angivet.
«Sygemeldt» er «Uarbejdsdygtig» med ret til 6. ferieuge. Facit 4, 5, 8, 9
og 16 er med det årlige bidrag (§10, A og B). Pension og fritvalg er forvalget, medmindre andet er angivet.
Ferietillæggets satsgruppe er valgt i testen.

| # | Situation | Facit |
|---|---|---:|
| 1 | Lærer, 40.000, april 2024 (17,30 + 1,38 + 2,15; Store Bededag 0,45 % af 47.472) | 48.545,62 |
| 2 | Lærer, 40.000, maj 2024 (17,30 + 1,38 + 2,68) | 48.544,00 |
| 3 | Lærer, 40.000, december 2026 | 48.648,00 |
| 4 | Lærer, 40.000, juni 2027 (17,45 + 1,64 + 2,68; 2,35 % af 42.982,67) | 49.718,09 |
| 5 | Lærer, 40.000, januar 2028 | 49.743,93 |
| 6 | Lærer, 40.000 pensionsgivende + 2.000 ikke-pensionsgivende, december 2026 | 50.701,60 |
| 7 | HK, 35.000, december 2026 | 41.818,00 |
| 8 | HK, 35.000, juni 2027 (18,00 + 1,12 + 2,48; 2,35 % af 37.492) | 43.441,06 |
| 9 | HK, 35.000, januar 2028 | 43.470,35 |
| 10 | HK timelønnet, 35.000, kun 1.–5. ferieuge, 12,95 % (delberegning, ikke en fuld lønpakke) | 45.739,34 |
| 11 | HK timelønnet, 35.000, december 2026, 15,45 % | 46.663,93 |
| 12 | HK, 35.000, december 2026, sygemeldt | 47.015,50 |
| 13 | HK, 35.000, marts 2024, sygemeldt (pension 16,68 %; Store Bededag 0,45 % af 40.838) | 46.896,17 |
| 14 | Lærer, 40.000, december 2026, sygemeldt | 54.692,40 |
| 15 | HK, 35.000, sygemeldt, valgt 1,95 % i marts 2024 og fremført til december 2026 | 47.015,50 |
| 16 | HK, 35.000, juni 2027, sygemeldt (12,50 + 2,35 % af 37.492; 1,48 % af 35.000) | 47.777,56 |
| 17 | Som nr. 14, men fritvalg går til pension (18,94 %) | 54.626,80 |
| 18 | UU-vejleder (30.11), 35.000, valgt 17,00 % i december 2026 og fremført til juni 2027 (18,94 %) | 43.772,64 |

Desuden kontrolleres:

- **Invarianter:** Valget løn/pension ændrer ikke totalen ved løn under ferie. Ingen ydelse beregnes af sig selv. Hver
  linjes beløb er grundlag × sats, og summen er totalen.
- **Satslister:** To grupper med samme sats på valgdatoen føres frem hver for sig (nr. 8 og 18). Skift af dato ændrer aldrig
  valget. Pension og fritvalg giver tilsammen samme bidrag ved begge fritvalg.
- **Skæringsdatoer:** Dagen før og dagen efter hver dato i §3.
- **Data:** Manglende sats giver aldrig 0 %. Type A kan ikke optræde som ydelse. Midlertidige ydelser har ophørsdato.
- **Enighed:** Siden, dokumentet og beviset viser samme satser, grundlag og beløb.
- **Værn:** Testdata skal kunne skelne parallel fra kumulativ beregning.
- **Arbejdsgiver:** Offentlig uden overenskomst og med samme løn og satser som nr. 12 giver samme beløb som nr. 12. Privat uden
  overenskomst giver samme beløb som før. En valgt overenskomst giver samme beløb ved begge svar. En ældre fil uden overenskomst åbner
  som «Privat» med uændret beløb og uden blokering, også når den bruger KL-lønaftaler; dér vises kun advarslen.
- **RLTN:** RLTN-overenskomsten og «Offentlig, Region» uden overenskomst giver samme beløb ved samme løn og satser. En gemt RLTN-sag åbner
  uden besked og med samme beløb som en ny sag med de samme oplysninger.
- **Staten under sygemelding:** Ferietillæg på 2,02 % og ret til 6. ferieuge regnes som 16,02 %.
- **Områder:** 40.000 kr., løn under ferie, ikke sygemeldt, december 2026: regional akademiker (20,57 + 2,49 %) 49.224,00 kr.; statslig
  akademiker (18,07 + 2,02 %) 48.036,00 kr. For staten prøves dagene omkring 1. april 2024, for regionerne 1. maj 2024.
- **Offentlig med privat overenskomst:** ingen advarsel, heller ikke om SH-sats, fritvalg eller pension, og uændret beløb.
- **Advarsler (§8.5):** Hver regel prøves på en sag, der skal udløse den, og på den nærmeste, der ikke skal.

---

## 12. Kilder

Alle dokumenter er offentliggjort af KL, medmindre andet er angivet.

**Fælles aftaler**

- 05.11, Aftale om 6. ferieuge m.m. (OK24): <https://www.kl.dk/media/djrgeyzr/ok24-0511-aftale-om-6-ferieuge-mm.pdf>
- 05.12, Aftale om ferie for personale ansat i kommuner, udgave 2015 (IDA):
  <https://ida.dk/media/4066/aftale-om-ferie-for-personale-ansat-i-kommuner-2015.pdf>
- KL's vejledning om ferie, 2020 (IDA): <https://ida.dk/media/7928/20-0069-82-kl-vejledning-om-ferie-aug2020.pdf>
- Lov nr. 214 af 6. marts 2023 om Store Bededag: <https://www.retsinformation.dk/eli/lta/2023/214>; bemærkningerne til § 3
  (L 13): <https://www.retsinformation.dk/api/pdf/234455>
- OK24-forlig mellem KL og Forhandlingsfællesskabet:
  <https://www.kl.dk/media/3hfcnsvt/aftale-mellem-kl-og-forhandlingsfaellesskabet-om-overenskomst-og-aftalefornyelsen-pr-1-april-2024.pdf>
- OK26-forlig, herunder fritvalgsordningen 05.17:
  <https://www.kl.dk/media/bidboycc/forlig-forhandlingsfaellesskabet-og-kl-ok26.pdf>

**Overenskomster og forlig, der er brugt i §2 og de første faser**

- 30.11 (OK26): <https://www.kl.dk/media/gvqmhxi2/ok26-3011-overenskomst-for-administration-og-it-mv.pdf>
- 31.01, 53.01, 70.21 (forlig): <https://www.kl.dk/media/vvepm0kf/forlig-akademikerne-og-kl-ok26.pdf>
- 42.20 (OK26):
  <https://www.kl.dk/media/bn3fbl31/ok26-4220-overenskomst-for-sikkerhedsmedarbejdere-ejendomsfunktionaerer-museumsbetjente-tilsynsfoerende-mfl.pdf>
- 50.01 (OK26):
  <https://www.kl.dk/media/xkvd12ay/ok26-5001-overenskomt-for-laerere-mfl-i-folkeskolen-og-ved-specialundervisning-for-voksne.pdf>
- Undervisningsområdet, 50.xx og 52.01 (forlig):
  <https://www.kl.dk/media/3z5aqnn3/ok26-forlig-lc-5001-5002-5081-5082-5062-5072-5201-5022.pdf>
- 60.01 (OK26):
  <https://www.kl.dk/media/kq0hze1q/ok26-6001-overenskomst-for-paedagoger-ved-daginstitutioner-skolefritidsordninger-klubber-mv.pdf>
- 61.01 (OK26):
  <https://www.kl.dk/media/aigfflsj/ok26-6101-overenskomst-for-paedagogmedhjaelpere-og-paedagogiske-assistenter.pdf>
- 70.01 og 71.01 (forlig): <https://www.kl.dk/media/utafzrap/ok26-forlig-sundhedskartellet.pdf>
- 73.01 (OK26): <https://www.kl.dk/media/pe1lrjri/ok26-7301-overenskomst-for-social-og-sundhedspersonale.pdf>
- 78.01 (OK26): <https://www.kl.dk/media/vpllpw3f/ok26-7801-overenskomst-for-handicapledsagere.pdf>
- Bortfald af søgnehelligdagsbetaling, FOA (pkt. 1.10):
  <https://www.kl.dk/media/4kmapxut/ok26-forlig-foa-faelles.pdf>
- Bortfald af søgnehelligdagsbetaling, rengøring og køkken (pkt. 10):
  <https://www.kl.dk/media/k5vlur1g/ok26-forlig-rengoering-og-koekken-samt-hus-og-serviceassistenter-foa-og-3f.pdf>

**Regioner (§2.13)**

- Ferievejledning 2020 med ferieaftalen og aftalen om 6. ferieuge: <https://www.regioner.dk/media/20288/vejledning-om-ferie-2020.pdf>
- Akademikere i regioner 2024, § 15–16:
  <https://djoef.dk/-/media/documents/k/kontrakter-og-overenskomster/region/overenskomster/overenskomst-for-akademikere-ansat-i-regioner-2024.pdf>
- OK24-forlig, pkt. 9: <https://www.dlf.org/media/16947152/forlig-mellem-ff-og-rltn.pdf> (læst i gengivelse)
- OK26-forlig: <https://sl.dk/media/oswoaxti/rltn-generelle-forlig.pdf>

**Staten (§2.13)**

- Ferieaftalen, cirkulære nr. 9298 af 17. maj 2024: <https://www.retsinformation.dk/eli/retsinfo/2024/9298/pdf>
- Ophør af Store Bededagstillæg, cirkulære nr. 9299 af 17. maj 2024: <https://www.retsinformation.dk/eli/retsinfo/2024/9299/pdf>
- Ferievejledning 2019: <https://medst.dk/media/kp4fffy1/ferievejledning-2019.pdf>
- Akademikere i staten, cirkulære nr. 9333 af 11. april 2025: <https://www.retsinformation.dk/api/pdf/249233>
- Bilag til CFU-forliget 2026: <https://medst.dk/media/nqmhgcpe/bilag-til-cfu-forliget-2026.pdf>
- Fritvalgs Lønkonto, cirkulære af 17. december 2026: <https://cirkulaere.medst.dk/media/ybzdvfxv/089-26.pdf>

De øvrige numre i §4 findes i KL's samling af OK24- og OK26-dokumenter. Linket til hvert dokument skrives i regelsættets
`kilde`, når satserne indtastes.
