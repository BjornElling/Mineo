# Mineo - Årsløn domænekontrakt

**Status:** Normativ og gældende
**Type:** Domænekontrakt  
**Prioritet:** Underordnet `form-contract.md`, `domain-boundary-contract.md`, `amount-contract.md` og `periodisering-contract.md`.  
**Senest verificeret mod kode:** 2026-12-22

---

## 1. Nuværende Model (autoritativ)

Årsløn er et persisted domæne med sektionen `aarsloen`.

**Autoritativ beregningskilde:** `buildAarsloenReaderProjection` i `src/domain/aarsloen/aarsloenProjection.ts` samler reader-læste værdier, tabelvalidation, omregningsgate, beregning og dokumentstamdata fra én `InputReader`-revision. `src/domain/aarsloen/aarsloenCalculations.ts` (`beregnMetode`, `beregnOmregnetAarsloen`) er den kanoniske beregningskilde for årsløn; periodevisning ejes af `aarsloenPeriodDisplay.ts` og validering af `aarsloenValidationPolicies.ts` + `src/domain/policies/aarsloenPolicy.ts`. Ingen parallel beregningssti må indføres.

---

## 2. Kanoniske Regler

1. Beregning må kun bruge en `ready` projektion af `aarsloen` og autoriseret `stamdata` fra samme `InputReader`-revision.
2. Dagtælling og årslønsomregning følger den kategori, der er defineret i `periodisering-contract.md`.
3. Beløb og afrunding følger `amount-contract.md`. `omregnetAarsloen` i `AarsloenBeregningResult` angives i
   kroner som `number`.
4. Dokumentgaten skal være en typed dokumentdefinition med strukturelle dependencies og må ikke afhænge af rendererens
   interne fejl, lokale feltbooleans eller rå sektionslæsning.
5. Et felts synlighed og dets neutralisering i beregningen udledes af **samme** relevans-prædikat (ét sandt sted) i `src/domain/policies/aarsloenPolicy.ts` – fx `erAarsloenFerieFelterRelevant`, der fodrer både `shouldShowAarsloenFerieFields` (UI) og den kanoniske beregning. Sidekomponenter må ikke gen-introducere inline synligheds-betingelser på felter, hvis relevans ejes af et prædikat. Jf. `form-contract.md` §7.
6. En tabelrække med komplet periode og uden noget beløb er en blokerende `missing_amount`-fejl på første
   beløbscelle. Rækken må ikke aktivere helårsomregning eller passere dokumentgaten. En række med 0 kr. er derimod
   en lovlig indtastning (`amount-contract.md` §6).
7. Helårsomregningen må aldrig dele med nul eller færre dage; det gælder også tidligere gemte sager. Har perioderne
   ingen dage at omregne efter (metode A: hverdage minus SH-dage; metode B og dag-fallbacken: hverdage), er
   beregningen en fatal fejl: resultatet er «—», og årslønsdokumentet er spærret. Har de dage, kan «Antal
   feriedage» højst være antallet minus én; overskrides det, er feltet rødt med den konkrete grænse, og
   årslønsdokumentet er spærret (`aarsloenValidationPolicies.ts`).
8. En rød, udfyldt periodecelle meldes kun som ugyldig – ikke også som en ufuldstændig periode. `partial_period`
   meldes kun for en partnercelle, der faktisk er tom (den fælles `getStandardLoenTableValidation`).
9. En samlet negativ løn kan ikke danne en årsløn. Den spærrer beregning og dokument med linjen «Lønnen i tabellen
   er samlet negativ (… kr.) – kontrollér lønrækkerne» (`aarsloenBeregning.ts`).

---

## 2a. Persisteret model og load-tolerance

`aarsloenSchema` (`src/schemas/formSchemas/sections/aarsloenSchemas.ts`) er eneste sandhedskilde for sektionens persisterede form. For at en ældre `.eo` uden et felt ikke fejler hele sektionen (jf. `persistence-contract.md` forward/backward-tolerant load), bærer de påkrævede felter faste schema-defaults:

- `loenperiode` → `'maaned'`, `tillaegAngivesSom` → `'procent'`, `tableData` → `[]`, `omregningTilFuldtAar` → `false`, `fuldLoenUnderFerie` → `true`, `retTilSjetteFerieuge` → `true`, `loenPaaHelligdage` → `'Almindelig løn'`.
- Procentfelterne (`feriePct`, `fritvalgPct`, `shSoPct`, `storeBededagPct`, `pensionPct`) og `antalFeriedage` er optional; manglende værdi forbliver `undefined`. `feriePct` er dog påkrævet efter den fælles regel med erstatningsopgørelsen (`feriepenge-begreber-contract.md` §2c): uden fuld løn under ferie er et tomt felt en blokerende mangel uden rød ring, og beregningen vises ikke.
- `tillaegAngivesSom` bestemmer, hvordan lønindkomst-tillæg angives: `'procent'` lader programmet beregne FP/FV/SH/SO- og Arb.g. Pension-beløbene ud fra satserne, mens `'beloeb'` lader brugeren angive beløbene direkte i tabelrækkernes `fpFvShSoBeloeb`/`pensionBeloeb`-felter. Overenskomst udleder satserne fra den valgte overenskomst og dato. Kun den aktive tilstands input fodrer beregning og dokumenter – den fravalgte tilstands persisterede input bevares, men ignoreres (samme relevans-princip som §2-regel 5).

**Ny sag og «Slet alt» tager tre standardværdier fra Indstillinger:** «Løn indtastes som» (`loenperiode`), «Fuld løn under ferie» og «Løn på helligdage» (`resolveAarsloenNewCaseDefaults` i `aarsloenNewCaseSeed.ts`, brugt af både seeden og `createAarsloenInitialValues`). Schema-defaulterne for de samme felter er **bevidst statiske** og rammer kun load af en fil, hvor feltet helt mangler – `persistence-contract.md` forbyder at injicere device-lokale app-settings under load.

Skift af «Løn indtastes som» tømmer periodecellerne visuelt uden besked; værdierne bevares og vender tilbage ved skift tilbage (`form-contract.md` §7).

---

## 2b. Overenskomst som tillægsgrundlag

Årslønnens «Tillæg beregnes på baggrund af» har valgene Procent, Beløb og Overenskomst. EO beholder sit eksisterende valg mellem Procent og Beløb.

Siden er delt i bokse: **Lønforhold** (arbejdsgiver, tillægsgrundlag, overenskomstvælger, Reguleringsdato med info-ikon, offentligt område, ansættelsesform, i Overenskomst og ved offentlige lønregler Fuld løn under ferie og Løn på helligdage, Store Bededag-tilvalget), **Satser** (de fem procentfelter, eller satslisterne ved offentlige lønregler; skjult i Beløb), **Indtægtsoplysninger** (Løn indtastes som lige over tabellen), Beregningsprincipper, **Fejl og advarsler** og Beregning. Fuld løn under ferie og Løn på helligdage vises kun, når de læses – altid i Overenskomst og ved offentlige lønregler, ellers kun ved aktiv omregning – efter prædikatet `erAarsloenLoenforholdValgRelevante` i `aarsloenPolicy.ts`, som også styrer ferie-/SH-advarslerne (§2-regel 5).

**Siden udfyldes oppefra og ned:** et valg eller en indtastning må kun ændre, hvad der vises *længere nede* – aldrig få en ny række til at dukke op ovenfor. Derfor står Fuld løn under ferie og Løn på helligdage dér, hvor de læses: i Overenskomst og ved offentlige lønregler i Lønforhold (satsopslaget), ellers i Beregningsprincipper under omregningen, lige over de felter, de styrer (`loenforholdValgPlacering` i viewmodellen). Placeringen afhænger kun af arbejdsgiveren og tillægsgrundlaget, sidens første valg. Kan en række ikke placeres efter princippet, vises den hellere altid end betinget af noget nedenfor. Ét navn følger dog et valg nedenfor: feriesatsen i Satser hedder efter svaret på Fuld løn under ferie (`feriepenge-begreber-contract.md` §2a), også når svaret står i Beregningsprincipper. Ingen række flyttes eller skjules af det.

I Overenskomst vises samme organisationsfiltre og overenskomstvælger som på Lønindkomst samt en særskilt Reguleringsdato. `domain/loen/overenskomstSatser.ts` ejer fælles satsbindinger, dækning og tooltiptekster. Årsløn anvender den valgte datos satser på **alle** lønrækker, også før datoen og ved satsskift i perioden. Der periodiseres ikke, og der gives ikke advarsel om lønrækker før overenskomstens dækning. Manglende overenskomst/dato, ugyldig dato og privat overenskomst uden satser på datoen spærrer beregning og dokument; i samme tilstande viser løntabellens afledte kolonner «—» i stedet for at regne de ukendte tillæg som 0 % (`erAarsloenOverenskomstSatserUkendte`). Det samme gælder en manglende eller rød feriesats (`tabelSatserUkendte`). Årslønsdokumentets satsafsnit angiver overenskomsten og satsdatoen (`resolveAarsloenSatsKilde`).

Feriesatsen indtastes manuelt i private sager. Fritvalg, SH/SO og arbejdsgiverpension fastsættes og låses af en privat overenskomst; ved offentlige lønregler gælder afsnittet nedenfor. Indtil både overenskomst og en gyldig dato kendes, står de tre felter låste og tomme med en tooltip om det, der mangler; dækningsteksten bruges kun ved en dato før overenskomstens første satser. `resolveAarsloenSatsBindings` i `aarsloenTillaeg.ts` er det ene sted for låsningen, descriptor-relevansen og projektionen. Helligdagsvalget indgår i det fælles satsopslag, herunder tilpasning af både SH/SO og fritvalg.

**Offentlige lønregler.** Reglerne selv ejes af `kl-loenberegning-contract.md`; her står, hvordan Årsløn bruger dem. `resolveAarsloenLoenregler` (`aarsloenLoenregler.ts`) afgør ét sted, om årslønnen følger de offentlige regler, og giver
løntabellen, beregningen og dokumentet samme rækkeberegning. Årsløn regner med den faktiske ydelse: ferietillæg ved løn under ferie, ellers
feriegodtgørelse. I Overenskomst gælder satserne på reguleringsdatoen for alle rækker; uden overenskomst gælder satserne på rækkens egne dage, og rækken
deles ved hver skæringsdato. Store Bededagstillægget følger området og ikke tilvalget. En sats, der ikke kan fastslås, er en blokerende linje med den
manglende sats og perioden, og tabellen viser «—». «Beløb» beregnes som for private. I dokumentet erstatter «Lønpakken» satsafsnittet: ydelserne med
sats, grundlag og beløb over alle rækker, opdelt i perioder, når satserne skifter (`aarsloenLoenpakke.ts`, `document-output-contract.md` §A13).

**Arbejdsgiver og satslister.** «Arbejdsgiver» står øverst i Lønforhold, fordi svaret afgør resten af siden. «Offentligt område» og «Månedslønnet eller
timelønnet» vises efter `resolveRelevanteLoenregelfelter` (`domain/loen/loenpakkeregler.ts`), som også er felternes relevans. Har brugeren ikke selv
svaret, viser «Arbejdsgiver» det, der følger af overenskomsten. Mangler svaret, og er der løn at regne på, er det en manglende indtastning: en blokerende
linje uden rød ring, der nævner, hvad arbejdsstedets navn tyder på, hvor fladen kender navnet. I «Beløb» kræves det ikke.

Ved offentlige lønregler erstatter `OffentligeSatsfelter` procentfelterne på alle tre flader (Lønindkomst, Årsløn og angivet løn). Hver række er en liste, et åbent
felt eller en låst værdi med forklaring; `domain/loen/satsvalg.ts` afgør hvilken. Sagen gemmer gruppen, aldrig satsens tal, så satsen følger datoen. Er intet
valgt, vises overenskomstens forvalg, og det er også det, der regnes med. Uden en gyldig dato viser listen kun gruppernes navne. «Sådan beregnes lønnen»
under satserne kommer fra beregningens eget opslag (`domain/loen/loenpakkeOversigt.ts`).

Statens timelønnede har kun 6. ferieuge med ret til fuld løn under sygdom. Årslønnens svar kan ikke stå åbent, så et valg, der gør skadelidte til statsligt
timelønnet, sætter «Ret til 6. ferieuge» til Nej i samme fortryd-trin og tilbage til Ja, når det ikke længere gælder (`aarsloenLoenforholdCommit.ts`).

Oplysninger, der strider mod arbejdsgiveren, giver én samlet gul linje og en gul ring på hvert felt (`domain/loen/arbejdsgiverAdvarsler.ts`, samme regler som
Lønindkomst; `eo-snapshot-contract.md` §1.2).

Store Bededagstillæg har i Overenskomst samme til-/fravalg som på Lønindkomst. Valget vises kun ved Almindelig løn på helligdage, og satsen udledes af den valgte reguleringsdato og tilvalget gennem den eksisterende fælles regel: 0,45 % fra 1. januar 2024, ellers 0 %; uden gyldig dato er satsen ukendt og vises tom, ikke 0 %. Ved fravalg fra 2024 genbruges Lønindkomsts ikke-blokerende advarsel. Nye sager starter med tilvalget slået til. Procent- og Beløb-tilstandenes eksisterende adfærd ændres ikke.

Årslønnens eksisterende ferie-/SH-advarsler vurderes også uden helårsomregning i Overenskomst. Advarsler om 6. ferieuge vises fortsat kun ved aktiv omregning, hvor valget er synligt. En SH/SO-sats, overenskomsten selv har fastsat og låst, vurderes ikke. En feriesats over 20 % får i Procent og Overenskomst samme gule ring og tekst som på Lønindkomst – også i tidligere gemte sager; over 25 % er den rød. Feriegodtgørelse (12 % og derover) sammen med vist «Fuld løn under ferie» = Ja er en rød, blokerende feltfejl, ikke en advarsel, og advarselsteksterne navngiver ydelsen efter satsen (`feriepenge-begreber-contract.md` §2c–2d). EO’s tvungne både-og gælder ikke årsløn.

**Fejl og advarsler:** boksen er magen til de øvrige siders og samler ALLE blokerende fejl og mangler – feltfejl med feltets navn, «Overenskomst mangler»/«Reguleringsdato mangler», lønrækkernes cellefejl, en kritisk beregningsfejl og et afbrudt dokument – efterfulgt af advarslerne. Hver række linker til feltet eller cellen; en rækkeadvarsel linker til sin første markerede celle. Ved felterne er der kun rød ring og tooltip, ingen tekst. Rækkerne bygges i `aarsloenIssueRows.ts`.

Automatiske satser udledes kun i `readAarsloenValues`; de skrives ikke tilbage i inputaggregatet. Tidligere manuelt input bevares ved tilstandsskift og i save/load. Den fælles løntabel og dokumentgenerator modtager det afledte satsæt med normaliseret Procent-tilstand, så ingen parallel beregningsmotor indføres.

For filer fra før persisteret dataversion 3.17 uden `overenskomstId`, `overenskomstLoenmodtager`, `overenskomstArbejdsgiver`, `reguleringsdato` eller `beregnStoreBededagstillaeg` bevarer load de gemte værdier uden ny advarsel. De manglende felter forbliver `undefined`; lokale indstillinger og automatiske satser indsættes ikke.

---

## 2c. Lønrækkernes advarsler

Løntabellens rækkeadvarsler er gule og ikke-blokerende: de nuller ikke beregningen og spærrer ingen dokumenter. En
række med en rød fejl får ingen gul advarsel oveni. Reglerne er fælles med EO's lønrækker
(`resolveStandardLoenRowWarnings` i `src/domain/standardLoen/standardLoenRowWarnings.ts`); Årsløn bruger dem sådan:

1. **Identiske rækker.** To lønrækker for samme periode er lovlige (fx to ansættelsesforhold) og blokerer ikke. Kun en
   række, der gentager en tidligere ordret i alle synlige indtastningsfelter, får gul ring og en linje: beløb
   sammenlignes på beregnet værdi (`1000+1000` = `2000`), og kun 2., 3., … forekomst markeres
   (`findDuplicateRows`). Overlap eller samme periode med forskellige beløb advares ikke.
2. **Periode efter dags dato** er lovlig (lønsedler udstedes forud) og får gul ring med «Perioden ligger efter dags
   dato (…)». En månedsrække markeres først, når hele måneden ligger efter dags dato, så den igangværende måned ikke
   markeres; uge- og datorækker markerer den celle, der ligger efter.
3. **Negativ række** får samme gule advarsel som på EO. En samlet negativ løn spærrer (§2-regel 9).
4. **Usandsynligt højt beløb.** En række over ti gange medianen af tabellens øvrige lønrækker får en gul advarsel
   (`findAmountOutliers`). Hele tabellen er én gruppe; der kræves mindst tre andre rækker, og kun positive beløb
   tæller. Månedsrækker sammenlignes på samlet løn, uge- og datorækker på løn pr. kalenderdag; datorækker under en
   uge vurderes ikke. Der advares aldrig om et usandsynligt lavt beløb.

---

## 2d. Dokumenterne

1. Siden har to dokumenter, og downloadknappernes tooltips navngiver hvert sit: «Download årsløn som …» og
   «Download SH-dage som …».
2. **SH-dage-dokumentet blokeres kun af de felter, det selv bruger:** periodecellerne og «Løn på helligdage»
   (`evaluateShDageDownloadGate`). Årslønnens satser, overenskomst, feriedage og beløb spærrer det ikke, og identiske
   lønrækker er kun en gul advarsel. Et gyldigt input med 0 SH-dage spærrer, fordi dokumentet ellers ville være
   tomt; det samme gør et antal, der ikke kan beregnes.
3. SH-dage-dokumentet sammenlægger overlappende/sammenhængende perioder og skriver `Periode`/`Perioder` efter
   det sammenlagte antal. Flere perioder formateres med den fælles danske listehelper og `og` før sidste led.
4. Årslønsdokumentets satsafsnit udelader en tillægssats på 0 %, mens et beløb på 0 kr. i tabellen bevares
   (`document-output-contract.md` §A10 pkt. 1). Et tomt «Antal feriedage» og et ikke-beregnet antal SH-dage trykkes
   som `0`. Alle tre er bevidste valg (låst af `aarsloenDocumentIndependent.test.ts`).
5. Rækkerne trykkes kronologisk, uanset skærmens sortering (`document-output-contract.md` §A10 pkt. 5).
6. **Et helt år med omregning slutter med «Beregnet årsløn».** Udgør lønperioderne præcis et år (`erEtAar`), og er
   «Omregning til fuldt år» slået til, er summen fra tabellen selv årslønnen: domænet sætter `omregnetAarsloen` til
   summen uanset metode (`beregnOmregnetAarsloen`). Skærmens Beregning viser da sammentællingen og slutter med
   rækken «Beregnet årsløn: … kr.» uden formel og med downloadknappen; årslønsdokumentet (PDF og Word) slutter med
   afsnittet Beregning med den samme ene række. Mellemregningen udelades begge steder. Uden omregning vises
   linjen ikke.

**Afviste ønsker:** Løntabellens afledte kolonner («FP/FV/SH/SO/St.B.» og «Arb.g. Pension») har ingen tooltips, og
tillæggenes beregningsgrundlag forklares hverken på skærmen eller i dokumentet; målgruppen er professionel.

---

## 3. Arkitekturvalg: ikke snapshot-first (bevidst)

Årsløn er **bevidst ikke** snapshot-first. Den ready inputprojektion og section-lokale engine-/calculations-model i §1
er slutarkitekturen, ikke et mellemtrin mod et snapshot.

Begrundelse: snapshot-first findes for at eliminere parallelle, inkonsistente beregningsveje mellem UI, tab og PDF (jf. `snapshot-contract.md §1`). Det problem findes ikke her. Årsløns engine-resultat bygges ét sted i `buildAarsloenReaderProjection`, og PDF-stien **genbruger** det allerede beregnede `beregningsData` – den genberegner ikke domæneafledninger. Der er derfor hverken duplikering eller grænse-smerte at retfærdiggøre et snapshot-lag for, jf. konvergensreglen i `AGENTS.md` (ingen abstraktioner til hypotetisk fremtidig genbrug). Et snapshot-lag her ville tilføje vægt uden at fjerne en risiko.

Beslutningen er endelig. Snapshot-first er forbeholdt de tre tunge domæner (EO/EET/forsørgertab), jf. `snapshot-contract.md §6`.

---

## 4. Minimumstestflade

Tests skal dække:

1. tabelafledninger fra ready, afsluttede rækkeinput,
2. SH-/hverdagsregler,
3. dokumentgate ved missing, invalid, range/bounds og regelissues,
4. at dokument og UI bruger samme beregnede `beregningsData` uden genberegning.

---

## 5. Feriepenge-begreberne

De kanoniske regler for feriegodtgørelse, ferietillæg og fællesbetegnelsen 'feriepenge' er **ikke
årslønsspecifikke** – de samme formuleringer bruges i erstatningsopgørelsen (lønindkomst pr.
ansættelsesforhold, sygeferiegodtgørelse) og i begge fladers dokumenter. Reglerne står derfor i den
tværgående `feriepenge-begreber-contract.md` og gælder hele programmet.

Konsekvens her: satsfeltet hedder «Ferietillæg» ved fuld løn under ferie og ellers «Feriegodtgørelse». Stilles
spørgsmålet ikke, er navnet «Feriegodtgørelse/-tillæg». Sidens advarselstekster navngiver ydelsen efter satsen og kommer fra `beregnFejlmeddelelser`
(`aarsloenValidationPolicies.ts`) samt den fælles `resolveHoejFeriePctAdvarsel` – ikke som løs prosa i sidekomponenterne.
