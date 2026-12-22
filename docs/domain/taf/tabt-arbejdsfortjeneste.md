# Tabt arbejdsfortjeneste (TAF)

Domænedokument for beregningen af tabt arbejdsfortjeneste i erstatningsopgørelsen. Normative regler for
periodisering, clamping og projektioner står i `src/contracts/periodisering-contract.md` og
`src/contracts/eo-snapshot-contract.md`; dokumentregler i `src/contracts/document-output-contract.md`. Her står
fagreglerne og de bevidste valg, der ikke hører hjemme i en kontrakt.

---

## Del 1 – Fagregler

### Hvad beregnes?

Tabt arbejdsfortjeneste er kompensation for den indtægtsnedgang, skadelidte har lidt i den periode, vedkommende var
helt eller delvist uarbejdsdygtig som følge af skaden. Resultatet er et nettokrav i kroner: den indkomst, skadelidte
ville have haft, minus indtægterne i TAF-perioden og sygeferiegodtgørelsen.

### Beregningsenheden

Inden alt andet fastlægges det, om TAF beregnes i **måneder** eller **arbejdsdage**. Valget styrer alle
efterfølgende beregninger: periodisering af løn, fradrag af ferie og SH-dage og opgørelse af TAF-perioden.

**Prioriteret beslutningstræ** (`computeTafBeregningsenhed`):

1. `beregnesUdFra = "Angivet månedsløn"` → **Måneder**
2. `beregnesUdFra = "Angivet dagsløn"` → **Arbejdsdage**
3. `beregnesUdFra = "Beregningsperiode"`: har mindst ét ansættelsesforhold indtastet løn i en række, der
   overlapper beregningsperioden, og er «Løn på helligdage» ≠ «Almindelig løn» eller «Fuld løn under ferie» ≠ «Ja»
   for det ansættelsesforhold → **Arbejdsdage**; ellers → **Måneder**.

Beregningsgrundlaget (referenceperioden) og TAF-kravet følger altid samme enhed.

| Aspekt | Måneder | Arbejdsdage |
|---|---|---|
| Opgørelsesmetode | Kalenderdage, inkl. ferie og SH-dage | Hverdage (man-fre) ekskl. SH-dage og daterede feriedage |
| Løse ferie-/feriefridage | Fratrækkes **ikke** – kolonnen skjules i TAF-tabellen | Placeres på rækkens egne første ledige hverdage og fratrækkes |
| Øvrigt fravær uden løn | Reducerer **kun** beregningsgrundlaget (4,8 % af en måned pr. dag) | Reducerer **kun** beregningsgrundlaget |
| TAF-kravet selv | Påvirkes ikke af fravær (brugeren afgrænser perioderne manuelt) | Påvirkes ikke af «øvrigt fravær» (brugeren afgrænser perioderne manuelt) |

Faktor: 1 arbejdsdag = 0,048 måneder (4,8 %).

**Løn under ferie i arbejdsdage.** Der er ét dagtal og én dagsløn i opgørelsen, også når nogle ansættelsesforhold har
løn under ferie og andre ikke har. Registreret ferie udgår derfor altid af arbejdsdagene. Har et ansættelsesforhold løn
under ferie, udgår **lønnen for feriedagene også**, fordi feriegodtgørelsen, som regnes oven i, træder i stedet for den.
Udgik kun dagene, ville 420.000 kr. i årsløn med 12,5 % feriegodtgørelse og 25 feriedage give en sygemeldt uden ferie
ca. 522.000 kr. om året i stedet for ca. 472.500 kr. – overkompensationen (`feriegodtgoerelse-under-sygemelding.md`) blev
regnet med to gange. Regler og undtagelser: `periodisering-contract.md` §6.

- **Beregningsperioden:** lønnen nedsættes med feriedagenes andel af de arbejdsdage, ansættelsesforholdets lønrækker dækker.
  Eksempel: 420.000 kr. x 25/254 = 41.338,58 kr. udgår, og 425.994,10 kr. inkl. feriegodtgørelse deles med 229
  arbejdsdage: 1.860,24 kr. pr. dag. Opgørelsen viser det på linjen «Heraf udgår løn for 25 feriedage».
- **TAF-perioden:** faktisk løn for en feriedag fradrages ikke, fordi dagen ikke indgår i kravet. En lønseddel, der kun
  dækker ferie, fradrages slet ikke.
- **Helligdage** udgår af dagene, men lønnen for dem bliver i indkomsten.
- **Jobskifte i beregningsperioden:** dagtallet er fælles, selv om ferien kun lå i det ene job. Det giver en lille forskel:
  35.000 kr. om måneden med løn under ferie i 1. halvår og uden i 2. halvår, med ferien i 1. halvår, giver 469.395,96 kr. på et
  år. Løn under ferie hele året giver 470.640,72 kr.
- **Tillæg angivet som beløb** kan ikke skilles fra ferielønnen og nedsættes derfor med samme brøk.

**Hvorfor ét fælles beregningsgrundlag?** Udvikleren har accepteret det som udgangspunkt, også at helligdagslønnen bliver i
indkomsten. Alternativet, hvert job regnet for sig, ville give flere dagtal og flere dagslønninger i samme opgørelse. Forskellen er
lille (job A 35.000 kr. med løn under ferie, job B uden, 25 feriedage, 12,5 %, et helt år):

| Situation | Hvert job for sig | Mineo |
|---|---:|---:|
| A og B på 5.000 kr., fuldt uarbejdsdygtig | 547.074 | 545.215 |
| A og B på 5.000 kr., delvist, 25 feriedage i TAF-perioden | 491.700 | 491.340 |
| A og et bijob på 1 kr., fuldt uarbejdsdygtig | 472.515 | 470.656 |
| Skift 1. juli fra job med til job uden løn under ferie | 470.641 | 469.396 |

**Enheden afgøres kun af beregningsperioden.** Et nyt job i TAF-perioden ændrer den ikke; dets løn omregnes til den. Ellers kunne
lønnen før skaden skifte metode og beløb fra én opgørelse til den næste.

**Skjult i måneder, men ikke ferieperioderne.** Kolonnen «Løse ferie-/feriefridage» skjules i måneder, fordi hverken
TAF-kravet eller sygeferiegodtgørelsen læser den. Skjult er ikke udfyldt – descriptorens relevans
(`erTafLoseFeriedageRelevant`) giver værdien som tom for alle læsere, men den bevares og kommer tilbage, hvis enheden
skifter. «Evt. ferie i TAF-perioden» vises derimod altid, fordi sygeferiegodtgørelsen bruger ferieperioderne i begge
enheder.

**Tabellernes afledte kolonner tæller det, der regnes med, og info-tooltippet siger rammen.** «TAF-måneder» /
«TAF-arbejdsdage» tæller rækkens del inden for opgørelsen, og tooltippet siger «Kun TAF-måneder i EO-perioden
fremgår» henholdsvis «Kun TAF-arbejdsdage i EO-perioden fremgår». «Feriedage» tæller ferierækkens feriedage inden for
TAF-perioderne (`countFeriedageInRanges`, samme optælling som ferielinjen i dokumentet); tooltippet siger «Kun dage i
TAF-perioden fremgår». Findes ingen gyldig TAF-periode, tæller funktionen hele ferierækken, og tooltippet siger
«Tallet gælder hele ferierækken, når ingen gyldig TAF-periode er angivet». Beregningsgrundlagets ferietabel følger
samme regel med beregningsperioden.

**Ferieperiodens vindue spærrer.** En ferie før skadedatoen, efter dags dato eller på eller efter en afskæring
fradrages aldrig, men spærrer opgørelsen med rød celle og en besked i fladens sprog (fx «Ferien ligger på eller
efter den dato, differencekravet er opgjort pr. (01-07-2024)»), så brugeren retter den, før en senere ændret periode
gør den virksom. Reglen projekteres til cellen i `tafRowCellIssues.ts` sammen med overlappet i begge tabeller og
maksimum for løse feriedage.

**En TAF-periode uden én arbejdsdag** inden for opgørelsen (fx en weekend) giver i arbejdsdage en gul,
ikke-blokerende ring med «Perioden indeholder ingen arbejdsdage» og står i dokumentets periodeliste med
«(0 arbejdsdage)». En række, der ligger helt uden for opgørelsen, advares ikke – det er normaltilstanden fra 2.
opgørelse.

### Periodeafgrænsning

TAF-perioderne, som brugeren angiver, clampes automatisk til gældende grænser (den udtømmende model står i
`eo-snapshot-contract.md` §2):

- **Stille clamping** (ingen fejlindikation): perioden klemmes til EO's «Vedrører perioden»
  (`vedroererPeriodeFra`–`vedroererPeriodeTil`).
- **Fejlgivende clamping** (rød kant + tooltip): perioden må ikke nå op til eller forbi differencekravets dato,
  den endelige EET-afgørelses dato eller (ved skader før 16. juni 2011) den midlertidige EET-afgørelses dato.
  Differencekravsgrænsen gælder altid. EET-grænserne ophæves, hvis der er verserende klage over EET-afgørelsen.

En EET-afgørelses dato er virkningsdatoen, ellers afgørelsesdatoen. En afgørelse markeret som truffet, men uden
datoer, har ingen referencedato og afgrænser derfor ikke TAF; dokumentet oplyser den alligevel som truffet («Der er
truffet endelig afgørelse om erhvervsevnetab med 15 % eller derover.»), ellers påstår det det modsatte.

For skader **før 16. juni 2011** (`TAF_MIDLERTIDIG_EET_SKAERINGSDATO` i `helpers/eoConstants.ts`, re-eksporteret
fra `periodiseringsMotor.ts`) afgrænser en upåklaget midlertidig EET-afgørelse retten til tabt arbejdsfortjeneste på
præcis samme måde som en endelig afgørelse. Betingelserne: `midlertidigtEETAfgorelse = 'Ja'`, dato angivet og
`verserendeKlageEet ≠ 'Ja'`.

**Skæringsdatoen ved erhvervssygdom.** Lovændringen pr. 16. juni 2011 omfatter både arbejdsulykker og
erhvervssygdomme. For en erhvervssygdom er anmeldelsesdatoen afgørende: en erhvervssygdom anmeldt før 16. juni 2011
er omfattet af de tidligere regler, en anmeldt fra og med 16. juni 2011 af de nye (udviklerens afgørelse). Alle
2011-sammenligninger læser derfor `stamdata.skadedato`, som ved erhvervssygdom er anmeldelsesdatoen, og teksterne
siger «skaden er anmeldt» i stedet for «skaden er sket» (`resolveStamdataDatoReference`). Det gælder både
TAF-afskæringen her og fradragsreglen i differencekravet (`docs/domain/eet/differencekrav.md`). Brug aldrig en anden
dato (fx en debutdato) til denne grænse.

Afskæringen (anvendelsen) og afgørelsens dato (oplysningen) er to funktioner: `resolveMidlertidigEetDato` svarer på
«er der truffet en midlertidig afgørelse, og hvornår?» uden 2011-grænsen og uden klagen, og
`resolveMidlertidigEetDatoHvisAktiv` lægger 2011-grænsen oven på. Alle afskæringer – rød-celle-valideringen,
motorens clamping og dagsgrundlagets afskæringsmarkør – henter de aktive datoer fra `resolveTafCutoffDates`; en
verserende EET-klage ophæver de to EET-afskæringer, aldrig differencekravets.

Overlappende TAF-perioder merges til sammenhængende intervaller inden beregning for at undgå dobbeltoptælling.

**Hver TAF-række har en tilstand:** «Uarbejdsdygtig» eller «Delvist uarbejdsdygtig». Den er uden forvalg, og en udfyldt
række uden tilstand spærrer opgørelsen med linjen «Tilstand er ikke angivet». Rækker lægges kun sammen, når tilstanden er
ens, og den gule advarsel om en sammenhængende periode i to rækker gives kun da – et skift skal netop stå i to rækker.
Virkningen på beløbet står i §Fuld og delvis uarbejdsdygtighed.

**Huller mellem TAF-rækker advares ikke.** Et sygeforløb med afbrydelser er forventeligt, og en advarsel ville
næsten altid være falsk. Ønsket om en hul-advarsel er afvist og må ikke genforeslås.

### Fuld og delvis uarbejdsdygtighed

Mens skadelidte er fuldt uarbejdsdygtig, svarer erstatningen til 12 måneders løn plus feriegodtgørelse. Er skadelidte det ikke
længere, bortfalder overkompensationen (`feriegodtgoerelse-under-sygemelding.md`). «Tilstand» på hver TAF-række styrer det, og
beregningsenheden afgør hvordan:

| | Måneder | Arbejdsdage |
|---|---|---|
| Uarbejdsdygtig | 12 måneders løn + 12,5 % eller 15 % feriegodtgørelse | Løn for alle arbejdsdage + feriegodtgørelse |
| Delvist uarbejdsdygtig | 12 måneders løn + ferietillæg | Løn for arbejdsdage uden for ferien + feriegodtgørelse |
| Hvad skifter? | **Satsen** | **Antallet af dage** |
| Hvem gør det? | Programmet, ud fra «Tilstand» | Brugeren ved at registrere ferien; programmet minder om det |

Eksempler på et år uden pension: 35.000 kr. om måneden, 1 % ferietillæg og ret til 6. ferieuge giver 483.000 kr. ved fuld,
453.600 kr. ved et halvt år af hver og 424.200 kr. ved delvis uarbejdsdygtighed. 1.400 kr. pr. dag med 12,5 % og 250 arbejdsdage giver
393.750 kr. i begge tilstande, når ingen ferie er registreret, og 354.375 kr. med 25 feriedage.

De tekniske regler om lønpakker og regulering står i `periodisering-contract.md` §6A, advarslerne i `eo-snapshot-contract.md` §2.5 og
dokumenternes tekster i `document-output-contract.md` §A12.

**Bevidste valg:**

- **«Tilstand» har intet forvalg.** Valget kan betyde ca. 14 % af kravet og skal træffes bevidst.
- **Der er kun to valg.** En periode, hvor skadelidte er fuldt arbejdsdygtig, hører ikke til i tabellen.
- **I arbejdsdage bygges der ikke et automatisk fradrag for ferie.** Hvor meget ferie der ligger i perioden, er et faktum, som kun
  brugeren kender. Glemmes 25 feriedage, bliver kravet ca. 11 % for højt; derfor er advarslen om manglende ferie vigtig.
- **«Ret til 6. ferieuge» er et spørgsmål til brugeren,** fordi et ferietillæg på 1 % intet siger om 6. ferieuge. Udgangspunktet
  følger «Overenskomst», og kun et udtrykkeligt valg gemmes. Spørgsmålet stilles ikke, når ugen er indeholdt i overenskomstens
  fritvalgs- eller SH/SO-sats; så ville svaret Ja tælle den to gange (`feriepenge-begreber-contract.md` §2e).
- **Angivet månedsløn** er ét beløb, som programmet ikke kan skille ad. En delvis periode har derfor sit eget felt, «Månedslønnen ved
  delvis uarbejdsdygtighed udgør». Begge beløb reguleres med samme procent. Angivet dagsløn har intet ekstra felt.
- **Tillæg angivet som beløb** kan heller ikke skilles ad. Beregningen er den samme i begge tilstande, og der advares i måneder.
- **Satstabellen ved angivet løn** indeholder brugerens egne satser og omregnes ikke. Skifter tilstanden, tilføjer brugeren en række.
- **En tidligere opgørelse, der regnede forkert efter skiftet, rettes ikke.** Den nye opgørelse regner kun sin egen periode.
- **Et nyt job i den delvise periode** er et eget ansættelsesforhold med egen ferieform. Får skadelidte feriegodtgørelse dér, er den
  en reel indtægt og trækkes fra.

**Afvist, må ikke genforeslås:**

| Forslag | Hvorfor ikke |
|---|---|
| Udled tilstanden af svie/smerte-tabellen | Perioderne følges ikke altid ad, og svie/smerte kan være skjult eller ophørt |
| Én dato, «Delvist uarbejdsdygtig fra» | Kan ikke rumme et tilbagefald |
| Lad brugeren indtaste begge satser | Brugeren skal selv omregne og kan tælle den første procent to gange |
| Udled ret til 6. ferieuge af satsen | 1 % siger intet om 6. ferieuge |
| Fradrag af et standardantal feriedage | Programmet ville opfinde ferie, der måske ikke er holdt |
| Et særligt ansættelsesforhold for tiden efter skiftet | Kræver dobbelt indtastning og passer ikke med reguleringen |

### Måneds-optælling

For hver kalendermåned inden for perioden:

```
måneder_i_måned = antal_dage_i_perioden_den_måned / dage_i_måneden
måneder_i_alt = Σ måneder_i_måned
```

I beregningsgrundlaget fratrækkes øvrigt fravær herefter: `fravær_i_måneder = antal_fraværsdage × 0,048`.
Resultatet afrundes til 2 decimaler (halfAwayFromZero) til visning (`optaelMaanederAfrundet`).

### Arbejdsdage-optælling

```
hverdage = alle man-fre i perioden
SH-dage = helligdage der falder på hverdage (beregnes algoritmisk)
feriedage = daterede ferieperioder skåret til periodens hverdage
løse_feriedage = placeres på rækkens egne første ledige hverdage (ikke allerede SH eller ferie)
TAF-dage = hverdage − SH-dage − feriedage − løse_feriedage
```

SH-dage beregnes algoritmisk (påskerelaterede helligdage + faste datoer) via `beregnHelligdage`. Store Bededag er
helligdag til og med 2023 og almindelig arbejdsdag fra 1. januar 2024. Ved dagsløn er dagen dermed kompenseret
gennem antallet af arbejdsdage; hvem der i stedet har krav på Store Bededagstillægget, står i
`src/contracts/indskudte-loentillaeg-contract.md` §2b.

**Løse ferie-/feriefridage bliver i den TAF-række, de er skrevet i** (udviklerens afgørelse). Programmet kender ikke datoerne, men rækken
siger, hvilken periode ferien lå i, og dermed hvilken dagsløn der udgår, og hvilken løn under ferie der ikke trækkes fra.
Eksempel: 35.000 kr. om måneden før skaden, nyt job fra 1. juli 2025 med 10.000 kr., begge med løn under ferie, og 5 løse feriedage i rækken
1. juli – 31. december. Lønnen for 5 af julis 23 arbejdsdage (2.445,65 kr.) trækkes ikke fra, og kravet for 2025 er 396.285,17 kr., som når
ferien skrives med datoer. Står dagene i én række for hele året, ligger de i januar, og kravet er 393.839,52 kr.

**Maksimum for løse ferie-/feriefridage** i en TAF-række regnes på rækkens del inden for opgørelsen (samme clamping
som TAF-kolonnen) og kun mod TAF-afsnittets egne ferieperioder – det er dem, beregningen fradrager de løse dage
efter (`resolveTafLoseFeriedageMaksimum`). Er rækken afgrænset, navngiver beskeden den talte del: «… overstiger
mulige arbejdsdage i den del af perioden, der indgår i opgørelsen (dd-mm-åååå - dd-mm-åååå, maksimalt N)».

Offentligt ansattes særlige ferietillæg er typisk 0,95 % og fra 1. maj 2024 1,48 % ud over det almindelige på 1 %. Det indgår kun
efter de offentlige lønregler (`kl-loenberegning-contract.md` §3.2) og aldrig i en privat lønpakke (`indskudte-loentillaeg-contract.md` §6).

### Beregningsgrundlaget

**Beregningsperioden må ligge efter skadedatoen.** Den bruges, når der ikke findes en egnet periode før skaden, og
lønnen nedreguleres da til reguleringsdatoen (§Lønudvikling og regulering). Et loft ved skadedatoen er afvist.
Perioden må ikke overlappe TAF-perioden og ikke slutte efter dags dato.

Værn mod tastefejl i grundlaget. Røde fejl spærrer; gule advarsler spærrer ikke og ændrer ikke beregningen:

- Alt, der giver nævneren 0, er en rød feltfejl: ferie, der dækker alle arbejdsdage, en periode uden arbejdsdage,
  løse feriedage og fravær, der tilsammen æder perioden – og angivet månedsløn eller dagsløn på 0 kr.
- Fradrag, der efterlader under en fjerdedel af periodens arbejdsdage eller måneder, giver gul ring på de
  fradrag, der bidrager, og linjen «Fradragene efterlader kun N af M arbejdsdage i beregningsperioden» (i måneder:
  «Fraværet efterlader kun …»; `beregningsgrundlagFradragRules.ts`).
- Angivet dagsløn over 10.000 kr. («Dagslønnen er usædvanlig høj – er det en månedsløn?») eller positiv under
  100 kr. («Dagslønnen er usædvanlig lav – kontrollér kroner og øre») og angivet månedsløn positiv under 2.500 kr.
  («Månedslønnen er usædvanlig lav – er det en dagsløn?») giver gul ring. 100,00 kr. advares ikke; 0 kr. er den røde
  fejl uden advarsel oveni (`beregningsgrundlagFeltAdvarsler.ts`).
- Dele af beregningsperioden helt uden løn og ydelser giver en gul linje: «Der er hverken angivet løn eller
  offentlige ydelser for … i beregningsperioden». Kun huller med arbejdsdage tæller, og et hul dækket af en offentlig
  ydelse (fx dagpenge) er intet hul (`beregningsperiodeIndkomstHuller.ts`). Er der slet ingen indkomst i perioden,
  siger «Ingen indkomst i beregningsperioden» det, og der advares ikke oveni.
- Har en kilde en samlet negativ indtægt, vises kun den navngivne fejl (§Negative rækker), ikke «Ingen indkomst».
- **Øvrigt fravær uden løn** giver én linje pr. mangel: «Antal fraværsdage» sat til 0 og en tom «Årsag til fravær»
  giver hver en gul ring med linjens tekst; et tomt «Antal fraværsdage» spærrer uden ring.

### Indtægtsrækkernes advarsler

Løn- og ydelsesrækkernes advarsler er gule og ikke-blokerende; rækkerne regnes med uændret. Lønrækkerne deler
regler med Årsløn (`resolveStandardLoenRowWarnings`; den fælles beskrivelse står i
`src/contracts/aarsloen-contract.md` §2c). EO anvender dem sådan (`eoIncomeRowWarnings.ts`):

- **Identiske rækker.** To rækker for samme periode er lovlige og blokerer ikke (efterbetalinger, to lønsedler, to
  ansættelsesforhold). Kun en række, der ordret gentager en tidligere i alle indtastningsfelter (beløb målt på
  beregnet værdi), får gul ring og en linje. Lønindkomst kontrolleres pr. ansættelsesforhold, aldrig på tværs;
  offentlige ydelser i hele tabellen. Overlap og samme periode med forskellige beløb advares ikke – en
  overlapregel er afvist og må ikke genforeslås.
- **Lønperiode efter dags dato** er lovlig (lønsedler udstedes ofte forud) og får gul ring. En månedsrække markeres
  først, når hele måneden ligger efter dags dato; uge- og datorækker markerer den celle, der ligger efter.
- **Usandsynligt højt beløb.** En række over ti gange medianen af de øvrige rækker i samme gruppe giver en gul
  advarsel. Grupperne er lønindkomst pr. ansættelsesforhold og periode (beregningsperioden, erstatningsperioden,
  øvrige) og offentlige ydelser pr. ydelsestype og periode. Månedsrækker sammenlignes på samlet løn, uge- og
  datorækker og ydelser på beløb pr. kalenderdag. Der kræves mindst tre andre rækker; rækker under en uge, 0 kr. og
  negative beløb vurderes ikke og indgår ikke i medianen. Der advares aldrig om et usandsynligt lavt beløb –
  efterreguleringer og korte perioder ville give falske advarsler.
- **En periode uden arbejdsdage** giver gul ring på periodecellerne i både lønindkomsten og de arbejdsdagsperiodiserede
  ydelser; beløbet medregnes i perioden.

**Negative rækker modregnes.** En løn- eller ydelsesrække med negativt beløb – en tilbagebetaling, en
efterregulering – regnes med og trækkes fra kildens øvrige indtægt i perioden, i både beregningsperioden og
erstatningsperioden; rækken får en gul advarsel. Er en kildes (et ansættelsesforholds eller en ydelsestypes)
indtægt i hele beregningsperioden eller hele erstatningsperioden SAMLET negativ, spærrer opgørelsen med en navngiven
linje (`negativeIndkomstkilder.ts`). Sygeferiegodtgørelsens referenceløn modregner også negative rækker; er den
samlet negativ, spærrer opgørelsen.

**Delvist medregnede rækker forklares under bilagets tabel.** Bilagene «Lønindkomst» og «Offentlige ydelser»
trykker rækkerne som lønsedlerne med hele beløbet; skærer beregningsperioden eller erstatningsperioden igennem en
række, står der under tabellen én linje med antal medregnede dage og det medregnede beløb. Linjen læser de
rækkeandele, beregningen selv summerer (`buildIncomeRowSharesForRanges`); de relevante perioder afgøres af
`resolveEoBilagDelvisePerioder`. Beregningsperiodens rækker står i bilaget, når opgørelsen viser udregningen af
lønnen før skaden (`skalKomprimereIndkomstBeregning`).

### Netto-TAF-beregningen

```
tabt_arbejdsfortjeneste = max(0,
    (lønudvikling_total + offentlige_ydelser_udvikling_total)
  − taf_indtægter_total
  − sygeferiegodtgørelse_total)
```

Alle beløb håndteres internt i **øre** (heltal); slutresultatet vises i kroner.

Komponenterne:

- **Lønudvikling** (`buildLoenudviklingModel`): hvad skadelidte ville have tjent i TAF-perioden, baseret på
  indkomsten på skadestidspunktet og fremskrevet med den valgte regulering (§Lønudvikling og regulering).
- **Offentlige ydelsers udvikling** (`buildOffentligeYdelserUdviklingModel`): fremskriver de ydelser, der indgår i
  den hypotetiske indkomst, og LÆGGES derfor TIL lønudviklingen – ikke fra. Et transient midlertidigt EET fra
  Erhvervsevnetab-siden behandles her som øvrige offentlige ydelser.
- **TAF-indtægter** (`buildIncomeForRanges`): offentlige ydelser (sygedagpenge, dagpenge, kontanthjælp m.fl.) og
  eventuel lønindkomst i TAF-perioden. Fradraget for midlertidigt EET er UBETINGET: der er ingen 2011-grænse og
  ingen afhængighed af EET-afgørelsens type, så en delvist endelig afgørelses løbende ydelse fradrages på lige fod
  med en midlertidigs (jf. `docs/domain/eet/differencekrav.md` §«Delvist endelige afgørelser»). Midlertidigt EET
  hentet fra Erhvervsevnetab-siden afrundes til hele kroner, øvrige ydelser og manuelle rækker til øre; fradraget er
  summen af bilaget «Midlertidig EET»s periodeafrundede beløb, aldrig en afrundet totalsum
  (`roundIncomeBenefitAmountKroner`, `eo-snapshot-contract.md` §1.1).
- **Konsistens mellem afgørelse og ydelse** (`buildEoMidlertidigtEetKonsistensRows`): en truffet afgørelse er en
  oplysning, som altid trykkes og aldrig blokerer; den ydelse, afgørelsen normalt udløser, er en forventning,
  programmet kun kan påpege. Derfor to **ikke-blokerende** advarsler: afgørelse «Ja» med TAF efter afgørelsens dato,
  men intet midlertidigt EET blandt ydelserne – og midlertidigt EET blandt ydelserne uden en afgørelse. Midlertidigt
  EET indsat fra Erhvervsevnetab-siden tæller som angivet. Advarslerne må aldrig blive blokerende: retten til
  ydelsen kan være bortfaldet siden afgørelsen.
- **Sygeferiegodtgørelse**: trækkes fra kravet. Skadelidte har efter ferieloven og/eller overenskomsten krav på
  sygeferiegodtgørelse fra arbejdsgiveren under sygdom, så længe ansættelsen består. Fradraget er det tekniske
  krav på ydelsen – uanset om skadelidte faktisk har fået den. Rejser skadelidte ikke kravet over for
  arbejdsgiveren, er det manglende tabsbegrænsning, og beløbet fratrækkes alligevel (udviklerens afgørelse).
  Beregningen: `docs/domain/sygeferiegodtgoerelse/sygeferiegodtgoerelse.md`.

**Ydelsesforbeholdet.** Indgår kontanthjælp og/eller ressourceforløbsydelse i TAF-periodens indtægter, trykker
opgørelsen forbeholdet «Skadelidte har modtaget kontanthjælp i erstatningsperioden. Kræves ydelsen tilbagebetalt som
følge af erstatningsudbetaling, vil kravet blive forhøjet.» – med begge ydelser i flertal («kontanthjælp og
ressourceforløbsydelse», «ydelserne») (`tafForbehold.ts`). Placeringen står i `document-output-contract.md` §A11.

Offentlige ydelser periodiseres efter ydelsestypen (`src/data/ydelsestyper.ts`; `periodisering-contract.md` §4–5):

- Sygedagpenge og feriepenge: hverdage (ekskl. SH-dage). Undtagelse: sygedagpenge **før 2012-07-02** periodiseres
  på hverdage uden SH-fradrag.
- Alle øvrige ydelser (fx dagpenge, kontanthjælp, ressourceforløbsydelse, pension): kalenderdage.

### Lønudvikling og regulering

**Satserne på reguleringsdatoen.** Ved «Beregningsperiode» beregnes tillæg og AG-pension for hele
beregningsperioden med de satser, der gælder på reguleringsdatoen – ikke med periodens historiske satser
(udviklerens afgørelse). Grundlønnen og visningen «Indtægt før skadedatoen» bruger samme funktion
(`resolveBeregningsperiodeEmployerAtReguleringsdato`) og kan derfor ikke afvige.

**KL-lønaftaler, KRL satstabel og statistik er hver især den eneste reguleringssats** og anvendes på hele lønnen med tillæg og pension.
Stiger overenskomstens pension eller fritvalg efter reguleringsdatoen, føres stigningen ikke med (udviklerens afgørelse;
`src/contracts/eo-snapshot-contract.md` §1.1). Eksempel: En sygemeldt SOSU-ansat med 30.000 kr.
i pensionsgivende og 3.000 kr. i ikke-pensionsgivende løn har en lønpakke på 42.978,45 kr. i marts 2025. Pensionen stiger 1. april
fra 14,29 til 15,29 %, men lønnen er fortsat 42.978,45 kr., til formens egen sats stiger 1. oktober.

**Regulering før lønnens reguleringsdato.** TAF-perioder før reguleringsdatoen nedreguleres efter kildens
historiske forløb. Statistik, KRL og overenskomst bruger samme indeks-/pakkeforhold i begge retninger.
KL-lønaftaler dividerer baglæns med hvert trins faktor og afrunder lønnen til øre efter hvert trin
(`kl-loenaftaler-regulering.md` §1.2). Negative reguleringsprocenter afrundes symmetrisk med positive.

Kilden skal have en sats både på reguleringsdatoen og ved TAF-start. En dato før første sats blokerer altid og
markeres på feltet; indstillingen for udløbne tabeller vedrører kun TAF-slutningen
(`statistiske-reguleringsmodeller.md`). De to manuelle former kan ikke nedregulere: begynder TAF før
reguleringsdatoen, skal der vælges en anden reguleringsform. Store Bededag-knappen styrer kun tillæggets egen
komponent og ændrer ikke adgangen til historiske løn- eller pensionssatser.

**Offentlige ydelsers basisår.** Ved «Beregningsperiode» er ydelsernes basisår altid året for beregningsperiodens
slutdato. Et ansættelsesforholds «Evt. særlig fra-dato for regulering» påvirker aldrig ydelserne, og kortenes
rækkefølge har ingen betydning. Ved angivet løn bruges den anvendte reguleringsdato. Ydelser i en beregningsperiode
efter TAF-årene nedreguleres med den årlige satsregulering spejlet fra basisåret
(`regulerMedAkkumuleretReguleringssats`). Den fælles `opregulerMedAkkumuleretReguleringssats` beholder reglen
«målår ≤ kildeår → ingen regulering» for sine øvrige brugere (EET/EAL, erhvervsevnetab, TAF opreguleret).

**Rimelighedsadvarsler i lønudviklingen** (gule, spærrer ikke; `loenudviklingFieldWarnings.ts`):

- en manuel procentsats over 10 % («Usædvanligt stor regulering – kontrollér satsen»);
- en manuel grundløn over ti gange rækken før i datoorden («Grundlønnen er over ti gange højere end rækken før –
  kontrollér beløbet»);
- en forhøjet grundløn, omregnet til løntrinnets enhed, over løntrinnets løn («Den forhøjede grundløn er større end
  løntrinnets løn – kontrollér beløb og enhed»);
- et anciennitetstillæg, omregnet, over løntrinnets løn (§Kronetillæg);
- en manuel dagssats for sygeferiegodtgørelse over en dags registreret løn
  (`sygeferiegodtgoerelse.md` §8.4).

### Tillægssatser fra en overenskomst

- **Sygemeldte får feriegodtgørelse oven i fuld løn.** Satsen er 12,5 %, eller 15 % ved ret til 6. ferieuge. Det svarer
  til 12 måneders løn plus feriegodtgørelse og er juridisk korrekt, selv om lønnen dækker ferien. Brugeren angiver det faktiske
  ferietillæg, og programmet omregner det, så længe tilstanden er «Uarbejdsdygtig» (§Fuld og delvis uarbejdsdygtighed).
- **En privat overenskomst dikterer tillæggene.** Fritvalg, SH/SO og arbejdsgivers pension er låste, når en privat
  overenskomst er valgt; et tillæg, overenskomsten ikke giver, er 0 % og stadig låst. Brugeren kan ikke tilføje
  tillæg ud over overenskomstens. Satsdata håndhæver det ved modul-load
  (`assertPrivatOverenskomstFastsaetterTillaeg` i `src/data/overenskomstRates.ts`).
- **De offentlige overenskomster har deres egne regler.** Ydelserne lægges side om side i stedet for at ganges sammen (§Offentligt
  ansattes lønpakke). Overenskomsterne for de enkelte faggrupper giver selv pension, fritvalg og ferietillæg, og brugeren kan vælge en anden
  gruppe på listen. KL- og RLTN-overenskomsten dækker mange grupper, så brugeren skriver satserne. En tom pension spærrer; et tomt
  fritvalg er intet fritvalg. Pension over en grænse, der udbetales som løn, er en del af bidraget og lægges ikke oveni.
- **Kommunalt «egetbidrag» er rent teknisk.** Arbejdsgiveren betaler hele pensionsbidraget, også den 1/3, der kaldes
  egetbidrag; AG-pension er derfor det samlede bidrag (`kommunalt-egetbidrag.md`).
- **Programmet har ingen satser før overenskomstens første satsperiode.** Det skelnes fra 0 %
  (`OverenskomstSatsBinding.kind === 'utilgaengelig'` i `loenindkomstSatser.ts`):
  - Ligger datoen, satserne slås op på (reguleringsdatoen), før dækningen, kan beregningsgrundlaget ikke regnes.
    Felterne står låste og tomme, og én rød, blokerende linje med link til «Vælg overenskomst» siger fx
    «Bygge-/anlægsoverenskomsten (3F / Dansk Industri) har ingen satser før 01-03-2011 – vælg en senere
    reguleringsdato». Er datoen den særlige fra-dato, får feltet rød ring med samme tekst. Lønudviklingens egen
    dækningslinje om samme dato undertrykkes, så ét problem ikke får to linjer med hvert sit råd.
  - Ligger kun lønrækker før dækningen, regnes deres tillæg uden overenskomstens satser (0 %), og en gul,
    ikke-blokerende linje siger det.
- **Lønrækkerne følger lønsedlen, grundlaget følger beregningstidspunktet.** Tabellen og lønindkomstbilaget viser
  hver måneds tillæg med de satser, der gjaldt i måneden. Beregningsgrundlaget for TAF tager lønnen uden tillæg og
  lægger tillæg og pension til med satserne på reguleringsdatoen. Bilagets satslinjer står derfor under
  satsoverskriften med datoen. Opgørelsen forklarer ikke, at tabellens tillæg er regnet med månedens satser.

### Offentligt ansattes lønpakke

`Lp` er den pensionsgivende løn, `Li` den øvrige løn, `P` hele pensionsbidraget, `F` fritvalg udbetalt som løn og `C` det midlertidige
løntillæg, som nogle overenskomster giver 1. april – 31. december 2027. Det brede grundlag er `B = Lp + Li + F + C + P/3`. Lønpakken er
lønnen plus:

| Ydelse | Beregnes af | Periode |
|---|---|---|
| Pension, fritvalg og midlertidigt løntillæg | `Lp` | Pensionen altid; fritvalg til og med 2027 |
| Ferietillæg ved løn under ferie, når skadelidte er delvist uarbejdsdygtig | `Lp + Li` | Til og med 2027 |
| Feriegodtgørelse under sygemelding, 15 % med 6. ferieuge og fra 2027 12,5 % | `B` | Til og med 2027. Fra 2028 er den uafklaret og spærrer |
| Forhøjelsen af ferietillægget (satsen minus 1 %) | `Lp + Li` | Sammen med feriegodtgørelsen under sygemelding |
| Feriegodtgørelse uden løn under ferie, med forhøjelse og for timelønnede 6. ferieuge | `B` | Altid; forhøjelsen til og med 2027 og 6. ferieuge til og med 2026 |
| Store Bededagstillæg 0,45 %, kun månedslønnede | `Lp + Li + F + C + P` | 1.1.2024 til 30.4.2024; staten til 31.3.2024 |
| Årligt bidrag 2,35 %, staten 2,6 % | `B`; fra 2028 `Lp + Li + P/3` | Fra 1.1.2027 |
| Månedligt fritvalgsbidrag | `Lp + Li + P/3` | Fra 1.1.2028 |

Den øvrige løn giver aldrig pension. Programmet kender kun de to slags løn og har ingen satser for en bestemt del af lønnen.

Reglerne, udviklerens afgørelser og de forkastede løsninger står i `src/contracts/kl-loenberegning-contract.md`.

Eksempel: En lærer med 40.000 kr. har i december 2026 48.648,00 kr. ved delvis uarbejdsdygtighed og 54.692,40 kr. som sygemeldt.
Satserne og deres kilder står i `src/data/KL`, `src/data/RLTN` og `src/data/Stat`. «Beløb» beregnes som for private, og en offentlig
arbejdsgiver med en privat overenskomst følger den private formel. `offentligLoenIndependentOracle.test.ts` regner reglerne efter uden
programmets kode.

### Kronetillæg i lønpakken

«Evt. forhøjet grundløn udover løntrin» og anciennitetstillægget er kronetillæg. Pakkemodellen gælder: tillægget
lægges til løntrinssatsen og virker procentvis gennem forholdet; det lægges aldrig absolut oven i dags- eller
månedslønnen. Beløbet regnes om til pakkens enhed – «Ansættelse» ved offentlig overenskomst, overenskomstens
`grundloenAngivetPer` ved privat; TAF-enheden indgår aldrig. Begge felter har frit valg mellem «Time» og «Måned» på
begge flader, også ved angivet løn (`SatsEnhedChoiceField`); enheden gemmes med beløbet og udledes aldrig af et
andet felt. Der er én omregning (faktor 160,33, `convertAnciennitetSats`), afrundet til øre før brug og vist i
bilaget. «Dag» tilbydes ikke: det ville kræve en faktor mellem dag og time, som strider mod 0,048-faktoren og ikke
holder ved deltid. «Ansættelse» og TAF-enheden kobles ikke med en validering (en månedslønnet med «Fuld løn under
ferie» = Nej har TAF i arbejdsdage).

**Anciennitetstillæg** (`anciennitetstillaegRules.ts`). Blokken vises kun ved reguleringsformen Overenskomst.

- Slået til uden dato eller sats spærrer med linjen «Anciennitetstillæg er slået til, men datoen mangler» (… satsen
  / dato og sats) og et link til det første tomme felt, uden rød ring – brugeren har ikke skrevet i felterne.
- En dato på eller før reguleringsdatoen er en rød feltfejl («Datoen skal være efter …»).
- En dato efter erstatningsperioden giver en gul advarsel: «Tillægget opnås først efter EO-perioden og indgår ikke».
- Et tillæg, omregnet til løntrinnets enhed, over løntrinnets løn giver en gul advarsel
  («Anciennitetstillægget (…) er større end løntrinnets løn (…) – kontrollér sats og enhed»).
- En sats på 0 er udfyldt: bilaget «Regulering» viser «0,00 kr./måned fra dd-mm-åååå», ikke «Indtastning mangler».

### TAF fordelt på kalenderår

Til dokumentet «TAF fordelt på år» beregnes TAF pr. kalenderår. Segmenter splittes ved kalenderårsskift, fradrag
prorateres via overlap med TAF-perioderne, tidligere modtaget TAF fordeles efter vægt med største-rest-metoden
(`allocateOreByWeight`), og de enkelte årsbeløb afrundes. Summen af årsbeløb må højst afvige 1 kr. (100 øre) fra det
samlede TAF-krav; ellers returneres `kind: 'error'` med `afrunding_over_100`, og fordelingen vises ikke.

### Dokumentets TAF-afsnit

**Afgrænsningskilde.** Afsnittet viser **kun den tidligste afgrænsningskilde** (midlertidig EET, endelig EET eller
differencekrav). Kilder, der faktisk bringer TAF til ophør (TAF-perioden slutter dagen før kildens dato), går forud
for informative kilder; dernæst afgør datoen (`vaelgTafOphoersgrund`). De øvrige undertrykkes. Ophørsteksten for
midlertidig EET ved en skade før 16. juni 2011: «Da skaden er sket før 16. juni 2011, bringer afgørelsen retten til
tabt arbejdsfortjeneste til ophør.» (ved erhvervssygdom «skaden er anmeldt»).

**Arbejdsstatus dagen efter.** Dagen efter TAF-periodens slutning beskrives med en statuslinje
(`buildTafArbejdsstatusLinje`), fx:

- `Uarbejdsdygtig` → «Den [dato] var skadelidte fortsat uarbejdsdygtig.»
- `Fleksjob` → «Den [dato] var skadelidte bevilget fleksjob og således fortsat delvist uarbejdsdygtig.»
- `Fuldt arbejdsdygtig` → «Den [dato] blev skadelidte raskmeldt.», når opgørelsen er opgjort frem til periodens
  slutning; ellers «var skadelidte raskmeldt».

**Tilstanden** nævnes kun, når opgørelsen har en delvis periode. Teksterne står i `document-output-contract.md` §A12.

**Bilaget «SH-dage»** medtager beregningsperioden, når beregningsgrundlaget opgøres i arbejdsdage og derfor trækker
beregningsperiodens SH-dage fra – også når sygeferiegodtgørelsen ikke regner i arbejdsdage (`shDageSection.ts`).

---

## Del 2 – Teknisk reference

### Primære filer

| Fil | Ansvar |
|---|---|
| `src/domain/erstatningsopgoerelse/helpers/tafBeregningsenhed.ts` | Beregningsenhed: `computeTafBeregningsenhed`, `TAF_BEREGNES_SOM`, `TAF_ARBEJDSDAG_TIL_MAANED_FAKTOR` |
| `src/domain/erstatningsopgoerelse/engines/periodiseringsMotor.ts` | Central EO-periodiseringsmotor: optælling af måneder (`optaelMaanederPraecis`/`optaelMaanederAfrundet`) og arbejdsdage (`optaelArbejdsdageBreakdown`) samt periodisering af løn og offentlige ydelser |
| `src/domain/dates/maanedsbroek.ts` | Domæneneutral månedsbrøk for inklusive ISO-datointervaller |
| `src/domain/erstatningsopgoerelse/engines/tafBeregningsEngine.ts` | Merger overlappende perioder: `buildMergedTafGroups`, `computeTafArbejdsdageAggregation` |
| `src/domain/erstatningsopgoerelse/engines/tafNettoBeregning.ts` | Netto-TAF: `computeTafNettoBeregning` |
| `src/domain/erstatningsopgoerelse/validation/tafPeriodConstraints.ts` | Grænser og clamping: `resolveTafCutoffDates`, `resolveTafFejlgivendeBounds`, `resolveTafEoPeriodeBounds`, `resolveTafConstraintBounds`, `clampTafRange` |
| `src/domain/erstatningsopgoerelse/validation/tafRowRules.ts` | Rækkeregler: maksimum for løse feriedage, periode uden arbejdsdage, rækkenavne |
| `src/domain/erstatningsopgoerelse/engines/tafDaySets.ts` | Datosæt: ferie, SH, løse feriedage (`buildTafArbejdsdageSetFromRows`, `buildShDageSet`, `buildFerieDageSet`, `placeLoseFeriedage`, `buildFeriedageSetForRange`, `buildTafFeriedageSet`, `countFeriedageInRanges`) |
| `src/domain/erstatningsopgoerelse/helpers/tafRowDerived.ts` | Per-række UI-afledninger (merger IKKE): `buildTafDerived` |
| `src/domain/erstatningsopgoerelse/engines/tafCalculations.ts` | Tynde wrapper-funktioner over `periodiseringsMotor` |
| `src/domain/erstatningsopgoerelse/engines/tafPerYearDerived.ts` | TAF fordelt på kalenderår: `buildTafPerYearBuildOutcome` |
| `src/domain/erstatningsopgoerelse/tables/tafArbejdsstatusConfig.ts` | Statustekst pr. `Arbejdsstatus`: `buildTafArbejdsstatusLinje` |
| `src/domain/erstatningsopgoerelse/helpers/indtaegtPerioder.ts` | Indtægter i perioder: `buildIncomeForRanges`, `buildIncomeForBeregningsperiode`, `buildTafRanges` |
| `src/domain/erstatningsopgoerelse/helpers/indkomstFerieperioder.ts` | Ferieperioderne i hver sin periode og løn under ferie: `resolveIndkomstFerieperioder`, `udgaarLoenUnderFerie` |
| `src/domain/erstatningsopgoerelse/validation/eoIncomeRowWarnings.ts` | Indtægtsrækkernes gule advarsler |
| `src/domain/erstatningsopgoerelse/engines/tafRanges.ts` | TAF-perioderne med tilstand: `TafRange`, `mergeTafRanges`, `kraevTafTilstand` |
| `src/domain/erstatningsopgoerelse/helpers/loenpakke.ts` | Feriegodtgørelse eller ferietillæg på hver dag: `resolveLoenpakkeFordeling`, `resolveAnvendtFeriesats` |
| `src/domain/erstatningsopgoerelse/helpers/tafTilstandTekst.ts` | Dokumenternes tekster om tilstanden: `buildTilstandLinjer`, `buildFeriesatsPerioder` |
| `src/domain/erstatningsopgoerelse/validation/tafTilstandAdvarsler.ts` | Gule advarsler om «Tilstand»: `resolveTafTilstandAdvarsler` |

### Konstanter og afrunding

```typescript
TAF_ARBEJDSDAG_TIL_MAANED_FAKTOR = 0.048         // 1 arbejdsdag = 4,8 % af en måned
SYGEDAGPENGE_SH_CUTOFF = '2012-07-02'            // sygedagpenge før denne dato: ingen SH-fradrag
TAF_MIDLERTIDIG_EET_SKAERINGSDATO = '2011-06-16' // skader før denne dato: midlertidig EET afgrænser TAF
```

Netto-beregning og årsfordeling regner i `MoneyOre` (branded heltal). `tabtArbejdsfortjenesteOre` er altid ≥ 0 via
`clampMoneyOreToZero`.

### Kanonisk periodemerge i EO

EO-domænet bruger den fælles merge-helper i `src/domain/erstatningsopgoerelse/engines/isoRangeAlgebra.ts`:
`mergeIsoDateRanges(...)` for perioder på ISO-form og `mergeDateRanges(...)`, når en engine arbejder på
`Date`-intervaller. Nye EO-flow må ikke indføre lokale merge-varianter for TAF-, svie/smerte-, ferie- eller
SFGG-perioder uden eksplicit kontraktbegrundelse.

### Tests

| Testfil | Dækker |
|---|---|
| `src/__tests__/domain/erstatningsopgoerelse/tafBeregningsenhed.test.ts` | Beslutningstræet for beregningsenheden |
| `src/__tests__/domain/erstatningsopgoerelse/tafCalculations.test.ts` | Måneds- og arbejdsdagsoptælling |
| `src/__tests__/domain/erstatningsopgoerelse/tafCalculations.kalenderdage.test.ts` | Periodisering på kalenderdage |
| `src/__tests__/domain/erstatningsopgoerelse/tafDaySets.test.ts` | Datosæt (ferie, SH, løse feriedage) |
| `src/__tests__/domain/erstatningsopgoerelse/fradragAfFerieVedLoenUnderFerie.test.ts` | Løn under ferie i arbejdsdage: tab, dokumentlinje, årsfordeling, CSV, bilag og graf |
| `src/__tests__/domain/erstatningsopgoerelse/tafTilstandTekst.test.ts` | Teksterne om tilstanden, ét udfald ad gangen |
| `src/__tests__/document/tafTilstandDokumenter.test.ts` | Tilstanden i de tre TAF-dokumenter, PDF og Word, og i grafen |
| `src/__tests__/domain/erstatningsopgoerelse/tafBeregningsEngine.test.ts` | Aggregeret engine, overlap-merging |
| `src/__tests__/domain/erstatningsopgoerelse/tafRowDerived.test.ts` | Per-række UI-afledninger |
| `src/__tests__/domain/erstatningsopgoerelse/tafPeriodConstraints.test.ts` | Clamping |
| `src/__tests__/domain/erstatningsopgoerelse/tafPerYearDerived.test.ts` | TAF fordelt på kalenderår |
| `src/__tests__/domain/erstatningsopgoerelse/tafArbejdsstatusConfig.test.ts` | Statustekst pr. arbejdsstatus |
| `src/__tests__/domain/erstatningsopgoerelse/beregningsgrundlagGraenserOgAdvarsler.test.ts` | Beregningsgrundlagets værn |
| `src/__tests__/utils/pdf/tafFordeltPaaAarPdf.wiring.test.ts` | Dokumentwiring for årsfordelingen |
