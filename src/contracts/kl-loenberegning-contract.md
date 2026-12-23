# Offentligt ansattes løn – Mineo

**Status:** Gældende arkitektur (normativ)
**Type:** Domænekontrakt
**Prioritet:** Domænespecifik kontrakt for løn efter de offentlige lønregler. Underordnet de tværgående kontrakter (`amount-contract.md`,
`date-contract.md`, `feriepenge-begreber-contract.md`, `document-output-contract.md`).
**Senest verificeret mod kode:** 2026-12-23

## 1. Omfang

Kontrakten ejer reglerne for løn til ansatte i kommuner, regioner og staten: hvornår de gælder, hvordan ydelserne beregnes, hvordan
satserne er beskrevet som data, og hvornår programmet advarer om arbejdsgiveren. Den gælder Lønindkomst, Årsløn og angivet løn.

Den gentager ikke regler, der ejes andre steder:

| Emne | Ejer |
|---|---|
| Opgørelsens brug af ydelserne: ét opslag, delte perioder, afrunding, mangler | `eo-snapshot-contract.md` §1.2 |
| Årsløn | `aarsloen-contract.md` §2b |
| Linjer, noter og kilder i dokumenterne | `document-output-contract.md` §A13 |
| Feriegodtgørelse eller ferietillæg på den enkelte dag | `periodisering-contract.md` §6A |
| Ord og grænser for feriesatsen | `feriepenge-begreber-contract.md` §2 |
| Private lønregler og Store Bededagstillægget dér | `indskudte-loentillaeg-contract.md` |
| Fagreglerne samlet og et eksempel | `docs/domain/taf/tabt-arbejdsfortjeneste.md` (§Offentligt ansattes lønpakke) |

Ikke omfattet: vagtplaner, seniorbidrag, og tillæg angivet i «Beløb», hvor brugeren selv skriver
beløbene fra lønsedlen. Beregningen skal dække de fleste offentligt ansatte, ikke alle. Der er ingen særlige lønfelter til resten (§6).

## 2. Hvilke regler gælder?

`resolveGaeldendeLoenregler` (`src/domain/loen/loenpakkeregler.ts`) afgør det ét sted for felter, beregning, regulering og dokumenter:

| Overenskomst på listen | «Arbejdsgiver» | Regler |
|---|---|---|
| Valgt | Uden betydning | Overenskomstens egne: offentlige for en offentlig overenskomst, ellers den private formel |
| Ingen | Offentlig | Områdets fælles regler. «Offentligt område» (Kommune, Region eller Stat) skal være valgt |
| Ingen | Privat | Den private formel |
| Ingen | Tomt | Ingen. Svaret er en manglende indtastning |

1. **Overenskomsten går forud,** fordi en privat arbejdsgiver kan følge en offentlig overenskomst, fx en selvejende institution, og en
   offentlig arbejdsgiver kan følge en privat.
2. **Feltet begynder tomt.** Et forvalg på «Privat» ville give offentligt ansatte en forkert beregning uden varsel. Følger svaret af
   overenskomsten, viser feltet det (`resolveVistArbejdsgiver`). Kun et udtrykkeligt valg gemmes.
3. **Skift bevarer indtastningerne.** Felter uden betydning skjules og læses ikke (`resolveRelevanteLoenregelfelter`,
   `neutraliserLoenregelvalg`). Kun et skift til en offentlig overenskomst rydder feriesatsen og valgene på satslisterne.
4. **Listen over overenskomster viser altid alle.** De, der passer til «Arbejdsgiver», står øverst (`delOverenskomster`).
5. **Timelønnede bliver ikke spurgt om løn under ferie** (`erOffentligtTimeloennet`). De har det ikke efter de offentlige aftaler.

## 3. Beregningsprincipper

**Der er to lønindtastninger: pensionsgivende og ikke-pensionsgivende løn.** Programmet kan ikke vide, hvad en indtastet løn består af. Der er
derfor på ethvert tidspunkt én sats for hver af pension, fritvalg mv., og en sats for en bestemt del af lønnen må ikke findes i data, beregning,
felter eller dokumenter. Ikke-pensionsgivende løn giver aldrig pension, uanset overenskomst. Typerne `Grundydelse` og `AfledtYdelse`
(`klRegelsaetOpslag.ts`) kan ikke udtrykke andet: Pension og fritvalg beregnes af den pensionsgivende løn, og alle andre ydelser af hele lønnen.

### 3.1. Ydelserne beregnes side om side

Hver ydelse har sin egen sats og sit eget grundlag, og ingen ydelse beregnes af en anden ydelses procent. Den private formel, hvor
tillæggene ganges sammen, må aldrig bruges, når de offentlige regler gælder.

| Tegn | Betydning |
|---|---|
| Lp | Pensionsgivende løn |
| Li | Ikke-pensionsgivende løn |
| P | Hele pensionsbidraget. P/3 er egetbidraget, som arbejdsgiveren også betaler |
| F | Fritvalg udbetalt som løn: et selvstændigt fritvalgstillæg eller pension over en grænse |
| C | Midlertidigt løntillæg, som nogle overenskomster giver 1. april – 31. december 2027 |
| B | Det brede grundlag: Lp + Li + F + C + P/3 |

| Ydelse | Grundlag | Periode |
|---|---|---|
| Pension, fritvalgstillæg og midlertidigt løntillæg | Lp | Efter overenskomsten |
| Særlig feriegodtgørelse (ferietillæg) | Lp + Li | Til og med 2027 |
| Feriegodtgørelse | B | Altid. Fra 2028 kun uden løn under ferie |
| Store Bededagstillæg, kun månedslønnede | Lp + Li + F + C + P | Fra 1. januar 2024, til det er lagt ind i ferietillægget (§3.2, nr. 6) |
| Årligt fritvalgsbidrag | B, fra 2028 Lp + Li + P/3 | Fra 1. januar 2027 |
| Månedligt fritvalgsbidrag med overenskomstens supplement | Lp + Li + P/3 | Fra 1. januar 2028 |

1. **Pensionen er hele bidraget** og beregnes aldrig af ferieydelser, Store Bededagstillæg, udbetalt fritvalg eller fritvalgsbidrag
   (`docs/domain/taf/kommunalt-egetbidrag.md`).
2. **Pension over en grænse er en fordeling og ikke en ydelse.** Den del, der udbetales som løn, er allerede i P og må aldrig lægges
   oveni. Ved løn under ferie ændrer valget ikke lønpakken. Hvor der beregnes feriegodtgørelse, giver udbetaling lidt mere, fordi den
   udbetalte del indgår fuldt i B.
3. **Fra 1. januar 2028 går hele bidraget til pension,** uanset hvad der er valgt, fordi de eksisterende valg udløber.
4. **Ydelser følger optjeningen, ikke udbetalingen.** Satsen er den, der gælder på dagen.

### 3.2. Ferieydelsen

1. **Løn under ferie og «Delvist uarbejdsdygtig»:** særlig feriegodtgørelse af Lp + Li med hele den valgte sats.
2. **Løn under ferie og «Uarbejdsdygtig»:** feriegodtgørelse af B med grundsatsen og forhøjelsen (satsen minus den almindelige ene
   procent) af Lp + Li. De to dele har hvert sit grundlag og må ikke lægges sammen til én sats. Den juridiske regel står i
   `docs/domain/taf/feriegodtgoerelse-under-sygemelding.md`; `opdelFeriegodtgoerelse` ejer opdelingen.
3. **Uden løn under ferie:** grundsatsen og en forhøjelse, begge af B. Timelønnede får også 6. ferieuge kontant. Månedslønnede holder ugen
   med løn, så den lægges ikke til.
4. **6. ferieuge og det årlige bidrag afløser hinanden.** Optjeningen af ugen ophører 31. december 2026, og grundsatsen under sygemelding
   falder samme dag fra 15 til 12,5 %. De to må aldrig indgå for samme dag.
5. **Brugerens egen feriegodtgørelse på mindst 15 % er hele satsen.** Hverken 6. ferieuge eller det årlige bidrag lægges oveni.
6. **Store Bededagstillægget ophører, når kompensationen er lagt ind i ferieydelsen.** Fortsatte det, blev den regnet med to gange. Datoen er
   derfor data for hver ferieform (`storeBededag`). Brugerens tilvalg gælder kun private regler.
7. **Sygemeldte med løn under ferie fra 2028 er uafklaret** og spærrer. Aftalerne siger ikke, om fritvalgsbidraget indgår i
   feriegodtgørelsens grundlag.

Eksempel, december 2026: En lærer med 40.000 kr. pensionsgivende løn får pension 6.920,00 kr., fritvalgstillæg 656,00 kr. og særlig
feriegodtgørelse 1.072,00 kr., i alt 48.648,00 kr. Som sygemeldt er lønpakken 54.692,40 kr.

### 3.3. Områderne

Beregningsmåden er den samme i kommuner, regioner og staten. Satser og datoer er egne data for hvert område. Staten afviger på fire punkter:

- Ferietillægget har kun én sats, og der er ingen forhøjelse af feriegodtgørelsen.
- Timelønnede har kun 6. ferieuge, når de har ret til fuld løn under sygdom. Det samme gælder det årlige bidrag, der afløser ugen.
- Månedslønnede uden løn under ferie beholder Store Bededagstillægget til 31. december 2027, fordi intet andet afløser det.
- Løn under ferie holdes ude af fritvalgsbidragenes grundlag (`udenLoenUnderFerie`).

En sygemeldt statsansat følger samme princip som en kommunalt ansat (§7, nr. 11).

## 4. Datamodel og ejerskab

Overenskomsten er **data**: satser, grundlag, gyldighed og kilde. Beregningen har ingen særregler for den enkelte overenskomst.

| Del | Fil |
|---|---|
| Typer, opslag på dato og validering | `src/data/offentligeLoenregler.ts` |
| Register over områder og regelsæt | `src/data/offentligeLoenreglerRegister.ts` |
| Fælles aftaler | `src/data/KL/klFaellesaftaler.ts`, `src/data/RLTN/rltnFaellesaftaler.ts`, `src/data/Stat/statFaellesaftaler.ts` |
| Overenskomster | `src/data/KL/regelsaet/`, én fil pr. overenskomst |
| Gældende ydelser og skæringsdatoer | `src/domain/loen/kl/klRegelsaetOpslag.ts` |
| Beløb | `src/domain/loen/kl/klLoenpakke.ts` |
| Valg af regler og fælles indgang | `src/domain/loen/loenpakkeregler.ts` |
| Fra sagens felter til ydelser | `src/domain/loen/offentligeYdelserForSag.ts` |
| Satslister, linjer og oversigt | `src/domain/loen/satsvalg.ts`, `src/domain/loen/ydelseslinjer.ts`, `src/domain/loen/loenpakkeOversigt.ts` |
| Den private formel | `src/domain/loen/privatLoenpakke.ts` |

1. **Fælles regler skrives ét sted.** Et regelsæt har kun overenskomstens egne satser og afvigelser oven på områdets.
2. **Satserne står kun i data** med kilde ved hver sats: dokument, sted, link og `Kildestatus`. Dokumentation må forklare en regel med en
   sats, men er aldrig kilde til den. En sats fra et forlig eller en kopi er mærket, indtil den færdige tekst er læst. En ældre sats uden
   kontrol er mærket `ikkeGenkontrolleret`.
3. **En ukendt sats er aldrig 0.** Den er enten et `uafklaret` trin med en forklaring eller en dato før seriens begyndelse. Et aftalt nul
   skal have `aftaltNul`. Mangler `supplement` i et regelsæt, er supplementet ukendt, og beregning fra 2028 spærrer.
4. **En ydelse, der ophører, har en sidste dag** og føres aldrig videre som seneste kendte sats. Andre satser føres frem.
5. **Grundlaget er en type.** En ny ydelse eller et nyt grundlag er data eller én ydelse i opslaget, aldrig en betingelse i beregningen.
6. **En pensionsgruppe kan have egne regler** for fritvalg, midlertidigt løntillæg, supplement og ferietillæg (`egneRegler`).
   `medGruppensRegler` lægger dem oven på overenskomstens. Med «Anden sats» ved pensionen er gruppen ukendt, og kun de fælles regler gælder.
7. **Timelønnede er ikke omfattet af alle ydelser.** Et fritvalg, der kun gives månedslønnede, har `kunMaanedsloennede`; `medGruppensRegler`
   fjerner det for timelønnede.
8. **Dataene valideres ved indlæsning** (`validerOffentligeLoenregler`). Et hul, et overlap, en manglende kilde eller et dobbelt id kaster.
9. **Et id ændres eller slettes aldrig,** hverken gruppens eller overenskomstens. De gemmes i sagen.

Opskriften på en ny overenskomst står i `docs/vejledninger/tilfoej-overenskomst.md`. Kendte satser for overenskomster, der endnu ikke er i
programmet, står som et arbejdsgrundlag i `docs/domain/taf/offentlige-overenskomster-arbejdsgrundlag.md`.

### 4.1. Brugerens valg af sats

1. **Gruppen gemmes, ikke tallet.** To grupper kan have samme sats på én dato og forskellig sats senere. Programmet fører selv den valgte
   gruppes satser frem og tilbage i tiden.
2. **Et forvalg kræver, at overenskomsten har én almindelig sats.** For ferietillægget må den kun have én sats for ansættelsesformen. Ellers
   er feltet tomt, og det er en manglende indtastning.
3. **«Anden sats» findes kun ved pensionen** og er brugerens egen sats, som er ens i alle perioder. Det samme gælder pensionen, hvor
   programmet ingen liste har. Feltet siger det, og info-ikonet henviser til «Manuelt angivet» lønudvikling, når bidraget er steget undervejs.
4. **Ferietillægget vælges kun blandt aftalernes satser.** Muligheden begynder med procenten og har faggrupperne i parentes. En sag, der
   allerede har sin egen procent uden et valg af gruppe, beholder den: Den vises som «1,00 % (angivet i sagen)» og kan rettes, og den læses
   aldrig som en gruppe, selv om tallet er det samme.
5. **Når satsen ikke passer,** er udvejene «Anden sats» ved pensionen, den generelle KL- eller RLTN-overenskomst, eller «Beløb».
   Overenskomsten bør ikke fravælges, for så gælder den private formel.
6. **Beskeden om en ukendt sats nævner kun en udvej, feltet har** (`beskrivSatsmangler`), og kun hvor satslisterne vises.

## 5. Advarsler om arbejdsgiveren

`resolveArbejdsgiveradvarsel` (`src/domain/loen/arbejdsgiverAdvarsler.ts`) ejer reglerne. Alle er gule og spærrer ikke. Hvert ansættelsesforhold
får én samlet linje og en ring på hvert felt, der strider. Kun synlige felter, som beregningen bruger, kontrolleres.

**«Arbejdsgiver» er Privat, men**

- overenskomsten på listen er offentlig,
- lønudviklingen følger «KRL satstabel» eller «KL-lønaftaler»,
- ferietillægget er præcis en sats, et offentligt område har eller har haft (undtagen 1,50 og 2,00 %, som også forekommer privat),
- pensionen er 17 % eller mere, eller
- arbejdsstedets navn er offentligt.

**De offentlige regler gælder, men**

- «Løn på helligdage» er SH-udbetaling, eller SH/SO-satsen er over 0 % (undtagen 3,5 %, som enkelte medhjælpere har),
- skadelidte er månedslønnet, og «Løn på helligdage» er Ingen, «Fuld løn under ferie» er Nej, eller «Ret til 6. ferieuge» er Nej,
- fritvalget er 7 % eller mere,
- pensionen er over 0 og under 12 % (undtagen elevers 6 %), for så er formentlig kun en del af bidraget skrevet, eller
- arbejdsstedets navn hører til et andet område.

Et privat navn på en offentlig arbejdsgiver eller med en offentlig overenskomst advarer også.

1. **Navne tolkes ét sted** (`tolkArbejdsstedsnavn` i `src/domain/loen/arbejdsgiverNavn.ts`). Hele ord sammenlignes, og en selskabsform går
   forud: «Region Sjælland Taxa ApS» er privat. Et interessentskab, en forening eller en fond siger intet, for et kommunalt fællesskab er ofte
   et I/S. Det gør et offentligt navn efter «ved», «for» eller «af» heller ikke: «Studenterhuset ved Aarhus Universitet» er ikke nødvendigvis statsligt. Er
   «Arbejdsgiver» tomt, nævner linjen, hvad navnet tyder på; programmet udfylder ikke feltet.
2. **En offentlig arbejdsgiver med en privat overenskomst, statistik eller manuel regulering giver ingen advarsel.** Det er almindeligt.
3. **En fuldt korrekt sag må ikke have advarsler.** Hver regel testes derfor også på den nærmeste rigtige sag.

## 6. Særtilfælde

| Situation | Håndtering |
|---|---|
| Lønrække over en skæringsdato | Deles ved datoen |
| Sagens periode ligger før satserne | Brugeren angiver selv pensionen, eller manglen nævnes med periode. Aldrig 0 % |
| Den valgte gruppe mangler en sats i en del af perioden | Spærrer med perioden. Hovedgruppens sats bruges aldrig i stedet |
| Filen har en gruppe, programmet ikke kender | Værdien bevares, og satsen er en mangel |
| Fra 2028 uden et kendt supplement, herunder uden overenskomst på listen | Spærrer. Den tidligere ordning fortsætter aldrig |
| Overenskomsten skiftes til en offentlig | Feriesats og satsvalg ryddes, og den nye overenskomsts forvalg gælder. Lønnen bevares |
| Skift af stilling eller løngruppe i perioden | Nyt ansættelsesforhold med den nye gruppe. Hjælpeteksten siger det |
| Tjenestemand | Pensionen følger ikke satserne. Hjælpeteksten ved overenskomsten siger det |
| Fyldt 70 år, pensionskarens eller mange rådighedsvagter | «Beløb». Der er ingen aldersberegning og ingen ekstra lønkolonner |
| Timelønnet i kommune eller region med en egen feriegodtgørelse under 15 % | Gul forklaring om 6. ferieuge og forhøjelsen |
| Tom pension | Manglende indtastning, som spærrer. 0 % er et svar. Et tomt fritvalg er intet fritvalg |
| Sygeferiegodtgørelse | Ingen pension, hverken i kravet eller i fradraget for feriepenge af sygeløn |

## 7. Udviklerens afgørelser

Afgørelserne er bindende og genåbnes ikke uden ny viden.

| Nr. | Afgørelse | Begrundelse |
|---:|---|---|
| 1 | Pension, fritvalg og ferie beregnes hver for sig | Aftalerne giver hver ydelse sit eget grundlag |
| 2 | Under sygemelding beregnes feriegodtgørelse oven i fuld løn, og kun ferietillæggets forhøjelse ud over 1 % lægges til | Den ene procent er allerede omregnet til grundsatsen |
| 3 | «Tilstand» på TAF-perioden afgør skiftet til ferietillæg | Programmet skifter selv; brugeren ændrer ikke satsen |
| 4 | Store Bededagstillægget stopper af sig selv | Kompensationen er lagt ind i ferietillægget |
| 5 | Gemte sager med en offentlig overenskomst overgår tavst til reglerne | Ingen knap, besked, preflight eller gemt metode |
| 6 | Ingen pension af sygeferiegodtgørelse | Der er ikke fundet hjemmel i aftalerne |
| 7 | Det årlige bidrag lægges til fra 1. januar 2027 og afløser de 2,5 procentpoint for 6. ferieuge. Det indgår både i den løn, skadelidte har fået, og i den løn, skadelidte ville have fået, uanset hvordan lønudviklingen angives (`fritvalgsbidrag.ts`) | Tillæg regnes med, når de optjenes, og det sker løbende. Holder skadelidte fri for bidraget, falder den faktiske løn tilsvarende. En angivet månedsløn eller dagsløn og en manuel lønudvikling ændres ikke |
| 8 | Seniorbidrag indgår ikke | – |
| 9 | Satser med flere muligheder vælges på en liste, og programmet følger ændringerne | Satsen afhænger af stillingen, og kilderne dækker ikke alle perioder. En låst sats kunne derfor være forkert |
| 10 | Lønnen er kun pensionsgivende eller ikke-pensionsgivende, og hver ydelse har kun én sats på ethvert tidspunkt | Programmet kan ikke vide, hvad lønnen består af (§3) |
| 11 | Statsansatte under sygemelding følger nr. 2, selv om statens sats er én samlet ydelse | Samme juridiske princip |
| 12 | RLTN-overenskomsten følger regionernes regler, som KL-overenskomsten følger kommunernes | Samme lønpakke med og uden overenskomsten |
| 13 | En tom pension spærrer, også i gemte sager med KL- eller RLTN-overenskomsten, og et manglende ferietillæg spærrer også i Årsløn | Næsten alle offentligt ansatte har begge dele |
| 14 | Advarslen om overenskomst og regulering går kun fra privat arbejdsgiver til offentligt grundlag | Den omvendte kombination er almindelig |
| 15 | «KL-lønaftaler», «KRL satstabel» og statistik er hver især den eneste reguleringssats og anvendes på hele lønnen. Eneste undtagelse er nr. 7. Programmet advarer ikke om, at statistik eller lønaftaler kan være upræcise | `eo-snapshot-contract.md` §1.1 |
| 16 | Satser, der ændrer sig med alder eller anciennitet, er ikke med: pædagogers pension efter 15 år og medhjælperes ordning fra 55 år. En sats, der kun gælder de første år, skifter ikke af sig selv | Brugeren bruger «Anden sats» eller manuel lønudvikling. Anciennitetstillæg efter skaden har sit eget felt |
| 17 | Lønandele med deres egen pensionssats, fx aften-, nat- og weekendtillæg, omtales ikke og har ingen felter | Programmet skal være enkelt. Brugeren kan selv beregne en samlet månedsløn og angive den |

## 8. Forkastede løsninger

- **Den private formel omskrevet til ydelser.** Det kunne ændre ører i afsluttede sager uden gevinst for brugeren.
- **«Arbejdsgiver» skjuler overenskomster og reguleringsformer.** Et forkert valg ville fjerne det rigtige fra listen, og modstriden kunne ikke ses.
- **Programmet ændrer selv «Arbejdsgiver».** En tavs ændring kan flytte beløbet. Der advares i stedet.
- **Flere slags løn end de to,** eller en særskilt pensionssats for noget af lønnen (§3). «Beløb» dækker de særlige tilfælde.
- **Et felt for stilling.** Satslisterne viser gruppen.
- **At gemme tallet eller udlede gruppen af det.** To grupper kan have samme sats i dag og forskellig sats senere; et gæt ville regulere forkert uden varsel.
- **En gemt metodeversion for ældre sager.** Se §7, nr. 5.

## 9. Persistens og kompatibilitet

- Sagen gemmer «Arbejdsgiver», «Offentligt område», ansættelsesformen og satsvalgene, alle valgfrie. Et felt, brugeren ikke har besvaret, gemmes ikke.
- I en fil fra før felterne fandtes får et ansættelsesforhold uden overenskomst på listen «Privat», som er den beregning, det er lavet med.
  Omlægningen er tavs og sker i `omlaegSag` (`src/persistence/eoOmlaegning.ts`); reglerne står i `schema-evolution.md` §3.1b.
- Et ukendt gruppe-id er ikke en load-fejl. Det bevares og giver en mangel i beregningen.

## 10. Kendte grænser

- **Løn under ferie trækkes ikke særskilt fra.** `beregnKlLoenpakke` kan holde den ude af grundlaget, men ingen flade oplyser beløbet. Opgøres
  sagen i arbejdsdage, er lønnen for feriedagene allerede udgået, før ydelserne beregnes. I måneder bliver kravet derfor lidt for højt for
  statsansatte, der er delvist uarbejdsdygtige fra 2027, fordi det årlige bidrag på 2,60 % ikke skal beregnes af løn under ferie.
- **En opgørelse med begge tilstande spærrer fra 2028,** også når kun den delvise periode ligger dér. Motoren (`loenudviklingBeregning.ts`)
  regner hver lønpakke for hele TAF-perioden og beskærer bagefter, så den uafklarede feriegodtgørelse (§3.2, nr. 7) rammer begge.
- **Ikke-pensionsgivende løn indgår ikke i de lønpakker, «Overenskomst» måler stigningen på,** fordi den ikke er kendt på begge datoer.
  Dokumentet siger det. Den målte procent anvendes på hele lønnen.
- **Aftaler, der endnu ikke er trykt,** er kun læst som forlig: fritvalgsordningen fra 2028 og satserne for 70.01 og 31.01 fra 1. april 2027. De
  kontrolleres, når den færdige tekst kommer.

## 11. Testkobling

- `src/__tests__/data/offentligeLoenregler.test.ts` (validering, satser mod en uafhængig tabel, faste id'er)
- `src/__tests__/domain/loen/kl/klLoenpakke.test.ts` (facit, skæringsdatoer, side om side mod kumulativ, kun to slags løn)
- `src/__tests__/domain/loen/kl/kommunaleFaggrupper.test.ts` (facit for faggrupperne og ukendte satser)
- `src/__tests__/domain/loen/loenpakkeregler.test.ts` (§2)
- `src/__tests__/domain/loen/offentligeYdelserForSag.test.ts` (fra felter til ydelser)
- `src/__tests__/domain/loen/satsvalg.test.ts` (§4.1)
- `src/__tests__/domain/loen/arbejdsgiverAdvarsler.test.ts` og `src/__tests__/domain/loen/arbejdsgiverNavn.test.ts` (§5)
- `src/__tests__/domain/erstatningsopgoerelse/offentligLoenIndependentOracle.test.ts` (hele opgørelser regnet uden programmets
  kode og §7, nr. 15)
- `src/__tests__/domain/erstatningsopgoerelse/fritvalgsbidragIForventetLoen.test.ts` (§7, nr. 7)
- `src/__tests__/domain/aarsloen/aarsloenOffentligeRegler.test.ts` (Årsløn)
- `src/__tests__/document/offentligeLoenpakkerDokumenter.test.ts` (PDF og Word mod siden og beviset)
