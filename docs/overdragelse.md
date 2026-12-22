# Overdragelse – uarbejdsdygtighed og KL-løn

Midlertidigt arbejdsdokument for branchen `kl-loen-og-uarbejdsdygtighed`. Slettes, når arbejdet er afsluttet, og punkterne under
«Til udvikleren» er forelagt.

Begge planer er gennemført og slettet.

- **Uarbejdsdygtighed (U):** `docs/domain/taf/tabt-arbejdsfortjeneste.md` (§Fuld og delvis uarbejdsdygtighed),
  `docs/domain/taf/feriegodtgoerelse-under-sygemelding.md`, `periodisering-contract.md` §6–6A, `feriepenge-begreber-contract.md` §2,
  `eo-snapshot-contract.md` §2.5 og `document-output-contract.md` §A12.
- **KL-løn (K):** `src/contracts/kl-loenberegning-contract.md` (regler, afgørelser og forkastede løsninger), `eo-snapshot-contract.md` §1.2,
  `document-output-contract.md` §A13 og `aarsloen-contract.md` §2b.

## Mandat

Udvikleren har bedt om, at begge planer implementeres fuldt ud uden spørgsmål undervejs. Planernes afgørelser er godkendt, også
ændringer i UI, beregning og gemte filer, **så længe de følger planerne**. Er en plan tavs eller tvetydig, vælges den løsning, der
er mest forsigtig og mest i tråd med planens principper, og valget skrives under «Til udvikleren».

## Faste regler for hver fase

- Læs `AGENTS.md`, `CLAUDE.md`, `src/__tests__/AGENTS.md` og de kontrakter, fasen berører, før der kodes.
- Push aldrig, og foreslå det ikke. Omgå aldrig hooks (`--no-verify`). Slet eller nulstil aldrig andres ændringer.
- Alt er 100 % client-side. Ingen projektoplysninger sendes ud af maskinen; offentlige kilder må læses.
- Dansk prosa, en-dash ` – `, ingen historik i varig tekst. Ændrede kontrakter får dagens dato i «Senest verificeret mod kode».
- Tests skal bevise reglen og kunne skelne den fra den nærliggende forkerte regel. Et snapshot opdateres kun, når ændringen er
  forklaret af planen.
- Langsomme tjek deles og køres samtidigt: `npm test -- --shard=1/2` og `--shard=2/2`, og `npm run check:types` sammen med
  `npm run lint`. Kør altid tests gennem `npm test`, aldrig `npx vitest`. Relevante e2e-specs køres, når brugerfladen ændres.
- Commit ved fasens slutning på denne branch med grønne tjek. Dansk subject-linje uden `@`/`#`, ægte heredoc fra Bash, og afslut med
  `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Verificér med `git log -1 --format='%s'`.
- Opdatér dette dokument i samme commit: status, afvigelser fra planen og punkter til udvikleren.

## Faser

| Fase | Indhold | Status |
|---|---|---|
| U0 | Ét beregningsgrundlag i dagsløn | Gennemført |
| U1 | Felterne i data: «Tilstand», «Ret til 6. ferieuge», månedsløn ved delvis uarbejdsdygtighed, tilstandsbevidst sammenlægning | Gennemført |
| U2 | Omregning af ferietillæg, to lønpakker i måneder og omlægning af gemte satser | Gennemført |
| U3 | Brugerflade og advarsler | Gennemført |
| U4 | Dokumenter og dokumentation; KL-planen rettet, U-planen slettet | Gennemført |
| K1 | KL-satser aflæst i kilderne og kontrolleret uafhængigt | Gennemført; `kl-satser.md`, `kl-satser-kontrol.md` og `offentlige-arbejdsgivere.md` i hovedsessionens scratchpad |
| K2 | Datamodel, regelsæt og beregning uden tilslutning | Gennemført |
| K3 | Tilslutning på alle flader | Gennemført |
| K4a | Brugerflade: arbejdsgiver, satslister, advarsler og oversigt | Gennemført |
| K4b | Dokumenter | Gennemført |
| K5 | 60.01, 61.01, 73.01, 70.01 og 31.01 | Gennemført |
| K6 | Dokumentation; KL-planen slettet | Gennemført |
| R | Uafhængigt review, rettelser, fuld testkørsel og e2e | Gennemført |
| S | Udviklerens afgørelser efter reviewet (se «Næste opgaver») | Ikke begyndt |

## Udviklerens afgørelser efter reviewet

Afgjort og ikke længere åbne spørgsmål:

- **Skjulte feriefelter, der bliver synlige i gamle sager,** er godkendt. Ugyldige gamle datoer spærrer, til de er rettet.
- **Reguleringen er uden ikke-pensionsgivende løn.** Et ansættelsesforhold har én pensionsgivende og én ikke-pensionsgivende lønsum og på
  ethvert tidspunkt kun én sats for hver af pension, fritvalg mv. Ingen særskilte satser for bestemte dele af lønnen.
- **Reguleringsformerne ændres ikke.** KL-lønaftaler, KRL satstabel og de statistiske modeller er hver især den eneste reguleringssats og
  anvendes på den fulde samlede løn. Ingen note eller advarsel om satser, der ikke er med.
- **Løse feriedage bliver i den række, de er skrevet i.**

## Næste opgaver

1. Fjern den særskilte pension af arbejdstidstillæg (73.01 og 70.01) fra data, beregning, sider, dokumenter og kontrakter.
2. Lad løse feriedage blive i deres egen række.
3. Fjern det ubrugte `resultatloenPensionsgivende` og omtalen af resultatløn i `kl-loenberegning-contract.md` §6, §8 og §10. Programmet må
   ikke kende eller omtale særskilte dele af lønnen.

## Noter til næste fase

**Fra U0 – hvem ejer hvad**

- Enheden (måneder/arbejdsdage) ejes alene af `computeTafBeregningsenhed`. Prædikatet `fradragesFerieITafArbejdsdage` findes ikke
  længere: ferie udgår af dagene i alle sager i arbejdsdage.
- `helpers/indkomstFerieperioder.ts`: `udgaarLoenUnderFerie(values, af)` afgør pr. job, om lønnen for feriedage udgår (kun ved
  «Beregningsperiode» og «Fuld løn under ferie» = Ja). Kalderen har selv sikret sig, at enheden er arbejdsdage.
- `helpers/indtaegtPerioder.ts`: `buildIncomeForBeregningsperiode` er eneste vej til beregningsperiodens indkomst, og beløbene
  er allerede nedsat. `buildIncomeForRanges` bruges til TAF-perioden, hvor feriedagenes løn udgår dag for dag. Forskellen ligger i
  kontekstens `LoenUnderFerieRegel`. En kontekst skal bygges til hele TAF-perioden, før den bruges på et enkelt år.
- `engines/tafDaySets.ts`: `buildFeriedageSetForRange` og `buildTafFeriedageSet` ejer, hvilke dage der er ferie, også de løse. Når U1
  indfører tilstandsbevidst sammenlægning, skal både dagtællingen og `buildTafFeriedageSet` have de samme perioder ind; ellers udgår
  lønnen for andre dage end dem, der tælles fra.
- Dokumentlinjen kommer fra `arbejdssteder[].loenUnderFerie` i `IndkomstSkadestidspunktModel`. De viste linjer summerer til «I alt» i øre.
- Facit for to job i samme opgørelse (tabellen i `tabt-arbejdsfortjeneste.md`) er låst i `fradragAfFerieVedLoenUnderFerie.test.ts` med ferietillæg på 1 % uden ret til 6. ferieuge.

**Fra U1 – felterne i data og perioder med tilstand**

- `engines/tafRanges.ts` ejer perioderne: `TafRange` er `{ fra, til, tilstand }`, og `mergeTafRanges` lægger kun perioder
  med samme tilstand sammen. Tilstanden følger med gennem opgørelsens grænser, afskæringerne, dagtællingen, årsopdelingen og
  `periodiseringer.tafPerioder[].tilstand` i det kanoniske output. `kraevTafTilstand` kaster, hvis en række uden tilstand når
  motoren; validatoren har da allerede spærret.
- Løse feriedage placeres pr. række af `placeLoseFeriedageForRows` (`tafDaySets.ts`), så de bliver i deres egen tilstand.
- `resolveRetTilSjetteFerieuge` (`helpers/retTilSjetteFerieuge.ts`) er eneste vej til valget. Kun et udtrykkeligt valg gemmes.
- Tilstanden kom til i filversion 3.19. `omlaegErstatningsopgoerelse` (`persistence/eoOmlaegning.ts`) kører satstabellen,
  feriesatserne og derefter `omlaegUarbejdsdygtighed`. En fil gemt med 3.19 mellem U1 og U2 får ikke feriesatserne omregnet; branchen er ikke udgivet.
- Felter og relevans ligger i `erstatningsopgoerelseDescriptors.ts` og `eoInputRelevance.ts`, og teksterne til tilstandene i
  `TAF_TILSTAND_LABELS`.
- E2e: `vaelgTafTilstand(page, raekke, tilstand)` i `e2e/support/mineoTest.ts`. En sag med TAF-perioder skal have tilstand.

**Fra U2 – omregning og lønpakker**

- `domain/loen/ferieydelse.ts` ejer formlen, og `helpers/loenpakke.ts` er eneste vej fra en indtastet sats til den anvendte
  (`anvendtFeriesats`, `resolveAnvendtFeriesats`). To arkitekturregler i `rules/loenRules.ts` spærrer for andre læsere.
- `resolveLoenpakkeFordeling` afgør, hvilken lønpakke hver dag har, både for forventet og faktisk løn. Reglerne står i
  `periodisering-contract.md` §6A.
- `resolveFeriesatsSvar` (`eoInputRelevance.ts`) afgør, hvad satsen er: «Ja» = ferietillæg, «Nej» = feriegodtgørelse, uden svar =
  brugerens egen sats. Feltets navn, grænserne og omregningen læser alle dette ene svar.
- Et feltnavn må afhænge af rækken: `ContextualLabelRule` får feltets adresse med. `MappedToggleField` har `shownValue` til et
  svar, der vises, men ikke er gemt.
- Modellen har `indkomstSkadestidspunkt.vedDelvisUarbejdsdygtighed` og `tilstand` på hvert segment, men kun når lønnen er forskellig i
  de to tilstande.
- Sygeferiegodtgørelsen er ens i begge tilstande, og noten om 12,5 % sammenligner med den omregnede sats.

**Fra U3 – brugerflade og advarsler**

- `validation/tafTilstandAdvarsler.ts` ejer alle advarsler om «Tilstand» (`eo-snapshot-contract.md` §2.5). Ringen og linjen i
  «Fejl og advarsler» læser samme resultat; rækkernes id er `taf.tilstand.<emne>.<rækkens id>`.
- `helpers/ferieydelseOmregning.ts` skriver linjen under «Ferietillæg», og `opdelFeriegodtgoerelse` (`domain/loen/ferieydelse.ts`) giver
  dens tal. K2 kan bruge samme opdeling, fordi de to dele har hvert sit grundlag for KL-ansatte.
- `GridChoiceCell` har fået `warning` som de øvrige celler, og et valgfelts tooltip skjules, mens listen er åben.
- `joinMedOg` (`utils/formatUtils.ts`) er programmets danske opremsning («a, b og c»).
- Feltet «Ferietillæg»/«Feriegodtgørelse» i Årsløn har et navn, der afhænger af sagen. Byg derfor en `AnyFieldRef` med
  `toAnyFieldRefWithLabel(ref, reader.labelOf(ref))`; `toAnyFieldRef(ref)` kaster. Årsløns dokument navngiver efter satsen og er uændret.
- E2e: `erstatningsopgoerelse-tilstand-advarsler.spec.ts` indlæser en fiktiv `.eo`-fil med valgfri filversion og kan bruges som mønster.

**Fra U4 – dokumenter**

- `helpers/tafTilstandTekst.ts` ejer alle dokumenttekster om tilstanden: forklaringen under perioderne (`tilstandLinjer` i modellen),
  tilstanden efter en periode og satsernes perioder i bilaget. Reglerne står i `document-output-contract.md` §A12.
- `tafTilstandDokumenter.test.ts` læser teksterne i rigtige PDF- og Word-filer og kan udvides med KL-sager.
- **K4b:** Lønnen kan forekomme to gange i beregningsgrundlaget (fuld og delvis). Linjerne pr. ydelse skal derfor bygges inde i
  `renderArbejdssteder` og `renderMaanedsindkomst` i `tafBeregningsgrundlagSection.ts`, så begge får dem.
- **K2:** Navnet `loenpakke.ts` og typen `Loenpakke` betyder allerede «feriegodtgørelse eller ferietillæg». De offentlige regler bruger derfor
  `loenpakkeregler.ts`. Grundsatserne må kun stå i `domain/loen/ferieydelse.ts`; en arkitekturregel håndhæver det, også for K.
- **K2–K4:** Der er ét felt, «Ferietillæg». Timelønnede og ansatte, der har valgt feriegodtgørelse, har samme felt under navnet
  «Feriegodtgørelse», og listen viser dér de samlede satser.

**Fra K2 – regler og beregning uden tilslutning**

- **Ejerskab.** `data/offentligeLoenregler.ts`: typer, `slaaSatsOp` og validering. `data/offentligeLoenreglerRegister.ts`
  (`OFFENTLIGE_LOENREGLER`): områder og regelsæt, valideret ved indlæsning. `domain/loen/kl/klRegelsaetOpslag.ts`: hvilke ydelser
  der gælder på en dato. `domain/loen/kl/klLoenpakke.ts`: beløbene. `domain/loen/loenpakkeregler.ts`: hvilke regler der gælder, hvilke
  felter der har betydning, og indgangen `beregnLoenpakke`. Den private formel er flyttet uændret til `domain/loen/privatLoenpakke.ts`.
- **Ét sted med satser.** Lærernes og HK's satser står kun i regelsættene, også for de perioder, K1 ikke kontrollerede. Dér er kilden
  mærket som programmets hidtidige, ikke-genkontrollerede sats.
- **Satsvalg.** Værdien er en gruppes id eller `ANDEN_SATS` («andenSats»); procenten står i det eksisterende procentfelt. En gemt
  procent uden et valg læses som brugerens egen sats. En gruppe fra en anden ansættelsesform giver overenskomstens forvalg eller
  en mangel.
- **Relevans.** Satsvalgene på et ansættelsesforhold følger procentfelterne, så de er uden virkning ved satstabellen (angivet løn) og
  ved «Beløb».
- **Omlægning.** Filversionen er 3.20. `omlaegSag` (`persistence/eoOmlaegning.ts`) er eneste indgang for både fil og session og
  omlægger også Årsløn. Læg ikke noget, der bruger overenskomstlisten, i `persistedLoadAdapter.ts`; den følger med i minProcesrente.
- **Nyt regelsæt:** Én fil i `data/KL/regelsaet/` og én linje i registeret under overenskomstens id. Fingerprintet i
  `calculationDataCatalog.test.ts` skal opdateres.

**Fra K3 – tilslutningen**

- **Én indgang.** `domain/loen/offentligeYdelserForSag.ts` oversætter sagens felter til ydelser. Reglerne for ens tal, delte perioder,
  afrunding, manglende satser og angivet løn står i `eo-snapshot-contract.md` §1.2, formlerne i `tabt-arbejdsfortjeneste.md`
  (§Offentligt ansattes lønpakke) og Årsløn i `aarsloen-contract.md` §2b.
- **Mangler:** `helpers/offentligeSatsmangler.ts` for opgørelsen og `aarsloen/aarsloenLoenregler.ts` for Årsløn. En ny forbruger af satserne
  skal med dér, ellers kaster beregningen uden besked.
- **Tests:** `helpers/offentligEoSag.ts` bygger og regner en hel opgørelse med én offentligt ansat.
  `offentligLoenIndependentOracle.test.ts` regner efter uden programmets kode og har håndregnede facit for hele
  opgørelser; facit for enkelte ydelser ligger i `klLoenpakke.test.ts`. `privatLoenKarakterisering.test.ts` låser private beløb fra før tilslutningen.
- **K4b – visninger, der er neutrale nu:** Opgørelsen nævner ydelserne med navn og sats, og reguleringens formel viser lønpakkens beløb
  uden at gange satser sammen. Linjerne pr. ydelse med grundlag mangler. Sygeferiegodtgørelsen viser «+ 0,00 %» pension.
- **Forvalg:** Læreroverenskomsten, HK og staten må have et tomt feriefelt i opgørelsen; feltet viser forvalget. I Årsløn kræves satsen fortsat, når
  der ikke er løn under ferie, eller svaret er skjult. Årsløns ferieform følger «Fuld løn under ferie».
- **Ikke rettet:** En sag med både «Uarbejdsdygtig» og «Delvist uarbejdsdygtig» spærres fra 2028, også når kun den delvise periode ligger dér.
  Motoren (`loenudviklingBeregning.ts`) regner hver lønpakke for hele TAF-perioden og beskærer bagefter, så feriegodtgørelsen i 2028 ville
  kaste, hvis manglen blev fjernet. Rettelsen kræver, at pakkerne kun regnes i deres egne dage, også i sygeferiegodtgørelsen og KL-kæden.

**6. ferieuge i private overenskomsters satser**

- **Data:** Hver privat overenskomst i `overenskomstRates.ts` angiver i `sjetteFerieuge`, om fritvalgs- eller SH/SO-satsen allerede dækker
  ugen. `domain/loen/sjetteFerieuge.ts` ejer opslaget. Reglerne står i `feriepenge-begreber-contract.md` §2e.
- **To svar:** `resolveRetTilSjetteFerieuge` er feltets svar. Den private beregning læser kun `laeggesSjetteFerieugeTil`, som er Nej, når
  satsen dækker ugen.
- **Offentligt ansatte er ikke berørt.** Opslaget kender kun private overenskomster, og Ja er fortsat udgangspunktet for offentligt ansatte.

**Fra K4a – brugerfladen til de offentlige regler**

- **Hvem ejer hvad (`domain/loen`):** `loenpakkeregler.ts` afgør, hvilke felter der vises og læses. `loenregelsvar.ts` har teksten om et
  manglende svar, `satsvalg.ts` satslisterne, `loenpakkeOversigt.ts` oversigten, `arbejdsgiverAdvarsler.ts` advarslerne, `arbejdsgiverNavn.ts`
  kendetegn i navne, `overenskomstliste.ts` rækkefølgen i listen og `offentligeLoentekster.ts` fælles formuleringer. Komponenterne i
  `components/common/loenregler` viser kun resultatet og er fælles for Lønindkomst, Årsløn og angivet løn.
- **K4b – brug oversigten.** `resolveLoenoversigt` giver ydelser, satser, grundlag og noter på en dato fra beregningens eget opslag.
  Dokumenternes linjer og «Således beregnes lønpakken» skal dannes af den eller af de samme ydelser, så skærm og dokument ikke kan blive uenige.
- **K4b – det, dokumentet skriver i dag:** Lærersagen skriver «Fritvalgstillæg (1,64 %) + Feriegodtgørelse (15,00 %) + Forhøjelse af ferietillæg
  (1,68 %)» i én linje og bilaget «Feriegodtgørelse: 16,68 %». Beløbene er rigtige; formen skal ændres til én linje pr. ydelse.
- **K4b – angivet løn** har nu pension og ferietillæg, og de indgår i reguleringen. Bilaget «Regulering» bør vise dem.
- **Feltnavne:** Feriefeltets navn afhænger af sagen. En fejl eller advarsel om det bygges med `ferieSatsFeltnavn` og `toAnyFieldRefWithLabel`;
  `toAnyFieldRef` kaster.
- **Flere felter i ét fortryd-trin:** Tekstfelter, også procentfelter, ryddes med `clearField`. `setImmediateField` er kun til valg og toggles og kaster ellers.
- **Tests:** `erstatningsopgoerelse-offentlige-loenregler.spec.ts` har ti hele forløb. Specs, der selv taster løn ind, skal svare på «Arbejdsgiver»
  med `vaelgArbejdsgiver`. En testsag uden svar er spærret, når den har løn.

**Fra K4b – dokumenterne**

- **Én linjekilde.** `domain/loen/ydelseslinjer.ts` danner alle linjer (navn, sats, grundlag, beløb), noter og kilder for side, PDF og Word. En ny
  ydelse eller et nyt grundlag kommer med alle steder, når `klLoenpakke.ts` kender den. Reglerne står i `document-output-contract.md` §A13.
- **Opstillinger:** `offentligeReguleringspakker.ts` (reguleringens lønpakker, læst af beviset), `aarsloenLoenpakke.ts` (Årsløn over alle rækker),
  `document/generators/ydelsestabel.ts` (tabellen) og `eo/sections/offentligLoenpakkeSection.ts` (bilagene).
- **Kilder:** «Kilder til satserne» trykker regelsættets `kilde` ordret (`dokument` og `sted`). Skriv dem, så de kan læses af en modpart.
  Programmets egne noter i parentes, «(kopi)» og «(læst i gengivelse)», skæres væk, og en ikke-genkontrolleret sats nævnes ikke.
- **Bredder:** Kolonnen «Ydelse» er 50 mm og passer til «Særlig feriegodtgørelse (ferietillæg)». Et længere navn brydes. Se på Word.
- **Tests:** `offentligeLoenpakkerDokumenter.test.ts` læser færdige PDF- og Word-filer og holder dem op mod siden og beviset.
- **HK-noten** om fritvalg via pension er slettet; `buildYdelsesnoter` skriver den fælles tekst efter tilstanden.

**Fra K5 – fem kommunale overenskomster mere**

- **Data:** `data/KL/regelsaet/60.01.ts`, `61.01.ts`, `70.01.ts`, `73.01.ts` og `31.01.ts`. Id'erne er `paedagog-`, `paedagogmedhjaelper-`,
  `sygeplejerske-`, `sosu-` og `akademiker-overenskomsten`. Gruppe- og overenskomst-id'er gemmes i `.eo` og må aldrig ændres.
- **Regler pr. gruppe:** En pensionsgruppe kan have egne regler for fritvalg, midlertidigt løntillæg, supplement, ferietillæg og
  timelønnedes pension (`egneRegler`, `timeloennet`). `forvalgSkifter` skifter standarden for udbetaling på en dato. `uafklaret` er en
  sats, kilderne er uenige om; den er en mangel og aldrig 0 %.
- **Nummeret** indgår i overenskomstens navn, og valglisten kan søges på det (`keyboard-navigation.md` §Dropdown-typeahead).
- **Tests:** `kommunaleFaggrupper.test.ts` har håndregnede facit og alle skæringsdatoer. `offentligeLoenregler.test.ts` holder regelsættene op mod
  en tabel, der er skrevet direkte fra kontrolfilen.

**Fra K6 – dokumentationen**

- **Kontrakten** `kl-loenberegning-contract.md` beskriver koden, som den er. §10 har de kendte grænser.
- **Overenskomster, der ikke er lagt ind,** står i `docs/domain/taf/offentlige-overenskomster-arbejdsgrundlag.md`. Satserne dér er noter og skal
  genaflæses. `docs/vejledninger/tilfoej-overenskomst.md` afsnit 7–13 er opskriften.
- **Input uden virkning:** `loenUnderFerie` i `beregnKlLoenpakke` gives ikke af nogen kalder i programmet.

**Fra R – rettelser efter reviewet**

- **Bilaget «Lønindkomst»** danner nu altid en offentligt ansats satser af lønrækkerne (`resolveAnvendteSatsperioder` og
  `renderOffentligeSatsperioder`), ikke af reguleringsdatoen. `resolveLoenoversigt` bruges kun på siderne.
- **Overskrifter over tabeller** skrives med `keepWithNext` (`document-output-contract.md`, afsnit B). Private dokumenter bruger det ikke endnu.

## Til udvikleren

### Fra R – det afsluttende review

1. **Statsansatte, der er delvist uarbejdsdygtige fra 2027, får et lidt for højt krav.** Det årlige bidrag på 2,60 % skal ikke regnes af løn
   under ferie, men i en sag opgjort i måneder kender programmet ikke ferielønnen. Ved 40.000 kr. om måneden skønnes kravet ca. 106 kr. pr.
   måned for højt. Det er ikke rettet.
2. **Fra 2028 spærres en sag med både «Uarbejdsdygtig» og «Delvist uarbejdsdygtig»,** også når skadelidte kun er delvist uarbejdsdygtig i 2028.
   Feriegodtgørelsen fra 2028 er uafklaret, men bruges ikke i den del af sagen. Det kræver en større ændring af beregningen og er ikke rettet.
3. **Ydelsen hedder nu «Flekstilskud» alle steder,** også i listen og i private dokumenter. Gemte sager er uændrede.
4. **Skriver en offentligt ansat 1 % i ferietillæg, kommer der en gul advarsel,** fordi det forhøjede ferietillæg mangler. Den spærrer ikke.
5. **Siden Lønindkomst gik ned ved enhver gul advarsel om feriesatsen,** også for private, fx et ferietillæg over 6 %. Fejlen fandtes kun på
   denne branch og er rettet.

### Fra U0 – ferie i sager, der opgøres i arbejdsdage

Ingen af punkterne standser arbejdet. De er valg, hvor planen var tavs, eller følger, som er værd at kende.

1. **Åbnede sager kan få et andet beløb.** Det gælder sager i arbejdsdage, hvor et job har «Fuld løn under ferie» = Ja, og der er
   registreret ferie. Eksempel: et hovedjob på 35.000 kr. med løn under ferie og et bijob på 5.000 kr. uden, 25 feriedage og et års
   sygemelding gav før 596.594 kr. og giver nu 545.215 kr. Programmet siger det ikke ved åbning. Det følger planen.
2. **Løse feriedage regnes som de første arbejdsdage i perioden,** fordi programmet ikke ved, hvornår de blev holdt. Begynder
   skadelidte i et nyt job 1. juli med 10.000 kr. om måneden og løn under ferie, og skrives 5 løse feriedage for hele året, lægges de i
   januar, og hele lønnen fra juli trækkes fra. Skrives ferien i stedet med datoer i juli, trækkes 2.445,65 kr. mindre fra. Datoer er
   derfor mest præcise. Udvikleren har afgjort, at dagene skal blive i den række, de er skrevet i (se «Næste opgaver»).
3. **Angivet dagsløn er uændret.** Dér spørger programmet ikke, om et job har løn under ferie. Holder skadelidte ferie med løn i
   TAF-perioden, udgår feriedagene af kravet, men lønnen for dem trækkes stadig fra. Skal det rettes, må spørgsmålet også vises dér.
4. **ATP og tillæg angivet som beløb nedsættes også.** I opgørelsen får linjerne tilføjelsen «(uden feriedage)», så beløbet
   ikke ligner lønsedlens. Eksempel: 3.048 kr. i ATP bliver til 2.748 kr. ved 25 feriedage ud af 254.
5. **En lønseddel på 0 kr. tæller ikke som løn under ferie.** Står juli til 0 kr., og lå ferien i juli, trækkes der ingen
   ferieløn ud, for der blev ikke betalt nogen.
6. **Dækker et jobs lønsedler i beregningsperioden kun ferien, bliver jobbets løn 0 kr.** Er det det eneste job, siger programmet, at
   der ingen indkomst er i perioden.
7. **Bilaget «Lønindkomst» viser hele lønsedlen** og forklarer under tabellen, hvad der ikke er regnet med, fx «0 af 23 arbejdsdage
   i erstatningsperioden, 0,00 af 11.250,00 kr.; løn for 23 feriedage udgår». Teksten er ny.
8. **Grafen viser ferie med løn som et uændret lønniveau** uden dyk og uden båndet «Ferie uden løn».
9. **CSV-filen fordeler nedsættelsen i beregningsperioden på alle dage med løn,** så også feriedagene har et beløb dér. I
   TAF-perioden er feriedagene tomme.

### Fra U1 – «Tilstand» i TAF-perioden

Ingen beløb er ændret i åbnede sager. Punkterne er valg, hvor planen var tavs.

1. **Tomme rækker i ældre sager får ingen tilstand.** Det gælder også en række, der kun har løse feriedage i en sag, der opgøres i
   måneder. Dér er dagene skjult, så rækken ser tom ud. Fik den «Uarbejdsdygtig», ville sagen pludselig blive spærret, fordi rækken
   mangler datoer. Skiftes sagen senere til arbejdsdage, viser programmet rækken og beder om både datoer og tilstand.
2. **Mangler tilstanden, spærrer det altid,** også når perioden ligger helt uden for den periode, opgørelsen vedrører. Linjen lyder fx
   «TAF-perioden 01-01-2024 - 31-03-2024: Tilstand er ikke angivet».
3. **Tabellen er blevet bredere** for at give plads til hele teksten «Delvist uarbejdsdygtig».

### Fra U2 – ferietillægget omregnes af programmet

Sager med en feriesats på 12 % eller mere giver samme beløb som før. Det er kontrolleret ved at sammenligne den gamle og den nye
beregning på 1.300 opdigtede sager. Punkterne nedenfor er undtagelserne og følger af planen.

1. **Kravet stiger i ældre sager med et ferietillæg under 12 %.** Eksempel: 35.000 kr. om måneden og 1 % i 12 måneder går fra
   424.200 kr. til 472.500 kr., eller 483.000 kr. når jobbet har en overenskomst. Programmet siger det ikke ved åbning. Vælges «Delvist
   uarbejdsdygtig», er beløbet igen 424.200 kr.
2. **Et ferietillæg under 0,5 % ved løn under ferie bliver rødt og spærrer,** også 0 %. Før var det kun gult. Værdien er bevaret i
   filen, men skal rettes, før dokumenter kan hentes.
3. **Et kort med meget forskellige satser kan blive spærret.** Har den manuelle lønudviklingstabel både en sats under 15 % og en på
   23,5 % eller mere, bliver den høje til et ferietillæg på 12 % eller mere, som er rødt. Alle satser kan ikke bevares med ét svar om
   6. ferieuge. Beløbet er uændret, men dokumenterne spærres. Så høje satser er næppe brugt i praksis.
4. **12,00 % til 12,49 % bliver til 0,50 % til 0,99 % og får en gul ring.** Beløbet er uændret, og intet spærres.
5. **Ferietillæg over 6 % får en gul ring.** Det svarer til den gamle grænse på 20 %, men kun ved 6. ferieuge. Uden 6. ferieuge kommer
   ringen nu allerede ved det, der før hed 17,5 %.
6. **Skifter en ældre sag senere fra tillæg i beløb til procent,** kan satser i den manuelle tabel, fx 12,5 %, blive røde. Med beløb er
   de brugerens egne satser og omregnes ikke; med procent er de et ferietillæg.
7. **Skriver brugeren 12,5 % ved løn under ferie,** er feltet rødt, og ingen dokumenter kan hentes. Løntabellen viser imens «—» i
   stedet for beløb, som ved andre røde satser. Det samme gælder nu Årsløn.

### Fra U3 – advarsler og felter på skærmen

Ingen beløb er ændret. Advarslerne er gule og spærrer ikke. De vises også i ældre sager, så snart de åbnes. Punkterne er valg, hvor
planen var tavs.

1. **Skifter tilstanden midt i en måned, advarer programmet ikke om den måneds løn.** Er skadelidte sygemeldt til den 15. og
   begynder i et nyt job den 16., kan hele månedslønnen være tjent bagefter. Det samme gælder ugeløn. Løn med datoer vurderes præcist.
2. **«Løn, der begynder igen» måles fra TAF-periodens første dag.** Ellers ville almindelig sygeløn blive kaldt genoptaget, blot fordi
   lønnen lige før skaden ikke er tastet ind. En sen efterbetaling, fx af feriepenge måneder efter fratrædelsen, kan stadig give advarslen.
3. **Glemt ferie meldes én gang pr. sammenhængende periode,** på den første række. Modtager skadelidte feriepenge i en delvis periode,
   tæller det ikke som registreret ferie, så programmet minder stadig om at registrere ferien.
4. **Er skadelidte delvist raskmeldt lige efter opgørelsens sidste dag,** og vælges «Delvist raskmeldt» som arbejdssituation, kommer der
   en advarsel, selv om begge dele er rigtige. Programmet kan ikke kende forskel.
5. **Advarslen og listen under Offentlige ydelser** skriver nu begge «flekstilskud».
6. **I Årsløn hedder feltet stadig «Feriegodtgørelse/-tillæg»,** når der hverken er valgt overenskomst eller omregning til et helt år. Dér
   spørger programmet ikke om løn under ferie og kan ikke vide, hvad satsen er. Planen siger «Feriegodtgørelse» i alle andre tilfælde end
   løn under ferie. Med omregning til et helt år står spørgsmålet længere nede på siden end feltet, så feltets navn ovenfor skifter, når
   svaret ændres. Ingen rækker flytter sig.
7. **Advarslen om tillæg som beløb vises kun ved «Beregningsperiode».** Ved angivet månedsløn spørger programmet ikke om løn under
   ferie.
8. **En fejl eller advarsel på et valgfelt skjules nu, mens listen er åben.** Den lagde sig oven på de muligheder, brugeren skulle vælge
   mellem. Det gælder alle valgfelter i programmet.

### Fra U4 – tilstanden i dokumenterne

Ingen beløb er ændret. Er hele opgørelsen «Uarbejdsdygtig», har dokumentet samme indhold som før. Punkterne er valg, hvor planen var tavs.

1. **Ingen påstand om ferietillæg, når beløbet ikke ændrer sig.** Er tillæggene fx angivet i kroner, eller er der kun offentlige ydelser,
   skriver dokumentet, hvornår skadelidte var delvist uarbejdsdygtig, men ikke, at indkomsten er beregnet anderledes.
2. **Fra 2. opgørelse** står lønnen ved delvis uarbejdsdygtighed som «Månedsindkomst ved delvis uarbejdsdygtighed udgør …», også når
   hele opgørelsen er delvis. Programmet ved ikke, om den løn også stod i en tidligere opgørelse, og hævder det derfor ikke.
3. **Ophold mellem perioderne.** Var skadelidte ikke syg i en mellemliggende periode, skriver dokumentet «… og delvist uarbejdsdygtig fra
   den …» i stedet for «herefter», og «i alle perioderne» i stedet for «i hele perioden».
4. **Bilaget «Lønindkomst»** skriver «Feriegodtgørelse til og med 31-08-2025: 15 %» uden startdato, fordi satsen også er brugt på
   lønnen før erstatningsperioden.
5. **«TAF fordelt på kalenderår» har fået de samme tekster,** selv om planen kun nævner de to andre dokumenter. Ellers ville to
   månedslønninger i samme år stå uden forklaring.
6. **Grafen** har ingen tekst om tilstanden. Kurven falder på selve skiftedagen; før begyndte faldet først ved månedens grænse.
7. **Beløbet på «I alt»-linjer i Word stod ca. 4 mm lavere end teksten «I alt».** Det er rettet i alle Word-dokumenter, også uden for
   erstatningsopgørelsen. PDF er uændret.
8. **I Word kan «I alt» stadig stå alene øverst på en side,** fordi Word selv bestemmer sidebruddet. Det var også sådan før.

### Fra K2 – regler for offentligt ansatte

Punkterne er valg, hvor planen var tavs, eller steder, hvor kilderne ikke giver svar.

1. **Ældre sager uden overenskomst bliver stille til «Privat»,** når de åbnes. Det bevarer beløbet. Er skadelidte i virkeligheden
   kommunalt ansat, skal brugeren selv ændre svaret. Det følger planen.
2. **Programmet siger, at en sats mangler, frem for at gætte.** Det sker fra 2028 for ansatte, der har valgt
   feriegodtgørelse, for sygemeldte med løn under ferie og for andre kommunale og regionale overenskomster end de kendte. Aftalerne giver ikke et sikkert svar endnu.
3. **Satserne for regioner og staten begynder 1. januar 2020.** Planen nævner 2019, men de læste kilder er fra december 2019 og 2020.
   For tidligere perioder skriver brugeren selv satsen.
4. **Nogle ældre satser er ikke kontrolleret igen.** Lærernes og HK's satser fra før de kontrollerede perioder er dem, programmet hele tiden
   har brugt, fx HK's pension på 16,68 % i marts 2024. De er flyttet med, så ældre sager ikke mister dem.
5. **Fem sjældne ferietillæg i kommunerne er ikke på listen** (2,05, 2,12, 2,25, 2,35 og 2,45 %), fordi de ikke står i den kontrollerede
   tabel. Brugeren kan selv skrive satsen. Det samme gælder regionernes højere satser. Tjenestemandsansatte læreres supplement på
   1,80 % fra 2028 er heller ikke med; de får som andre lærere 1,76 %, hvis brugeren vælger læreroverenskomsten.
6. **Skriver brugeren selv feriegodtgørelsen, og er den mindst 15 %, dækker den det hele.** Programmet lægger da hverken 6. ferieuge
   eller det årlige bidrag fra 2027 oveni. Er den lavere, fx 12,5 %, lægges det årlige bidrag til fra 2027.
7. **Statsligt timelønnede får kun 6. ferieuge regnet med, hvis brugeren svarer Ja.** Er der ikke svaret, regnes den ikke med.
8. **Store Bededagstillægget i staten ophører 31. marts 2024 for alle.** Kilden kan læses sådan, at ansatte, der har valgt 12 %
   feriegodtgørelse, beholder 0,45 % til udgangen af 2027. Det er ikke afklaret. Er det rigtigt, er kravet for dem lidt for lavt.
9. **Et tomt fritvalg betyder intet fritvalg, men en tom pension er en mangel.** Mange har ikke et fritvalg, mens næsten alle offentligt
   ansatte har pension.
10. **En sats, der allerede står i en ældre sag, bliver stående som brugerens egen,** også når den svarer til en sats på listen. Programmet
    vælger ikke listen for brugeren. Satsen følger derfor ikke med op, når overenskomstens sats stiger, før brugeren vælger på listen.

### Fra K3 – de nye regler er taget i brug

Private sager giver samme beløb som før. Det er kontrolleret på 576 opdigtede sager. Sager med en offentlig overenskomst får nye
beløb, når de åbnes, og programmet siger det ikke. Det følger planen.

1. **Så meget ændrer kravet sig typisk.** Et års sygemelding i 2025 uden løn, regnet af lønnen i 2024:

   | Ansat | Tilstand | Før | Nu | Forskel |
   |---|---|---:|---:|---:|
   | HK, 35.000 kr. | Uarbejdsdygtig | 572.711,61 | 562.702,25 | −10.009,36 |
   | HK, 35.000 kr. | Delvist uarbejdsdygtig | 503.828,76 | 500.234,83 | −3.593,93 |
   | Lærer, 40.000 kr. | Uarbejdsdygtig | 665.546,94 | 653.725,39 | −11.821,55 |
   | Lærer, 40.000 kr. | Delvist uarbejdsdygtig | 586.567,73 | 581.113,32 | −5.454,41 |

   Kravet falder mest, fordi pensionen ikke længere beregnes af feriegodtgørelse og tillæg. I opdigtede sager med løn i perioden lå
   ændringen for de fleste mellem −0,4 % og +1,5 %. Årsløn ændrer sig højst et par procent.
2. **Timelønnede i kommuner og regioner får det årlige bidrag på 2,35 % fra 2027.** Aftalen nævner det ikke tydeligt for timelønnede. Satsen
   er mærket som ikke entydigt belagt.
3. **Et ferietillæg, brugeren selv har skrevet, følger ikke med op 1. maj 2024.** Samme dag ophører Store Bededagstillægget. I en ældre sag med
   1,95 % falder lønnen derfor ca. 0,45 % den dag, til brugeren retter satsen eller vælger den på listen.
4. **Ved tillæg i «Beløb», og når felterne ved angivet løn står tomme,** kender programmet ikke pension og ferietillæg. Reguleringen bruger
   da områdets almindelige ferietillæg og ingen pension. Den 1. maj 2024 giver det en stigning på ca. 0,07 %.
5. **Skriver brugeren en sats for søgnehelligdage i en offentlig sag,** lægges den oven i og beregnes af al løn, men ikke af pensionen.
6. **En sjælden fejl i private sager er rettet.** Med reguleringsformen «KL-lønaftaler» kunne en halv måned give et beløb, der endte på en
   halv øre. Så stoppede programmet med «intern beregningsfejl», og ingen dokumenter kunne hentes. Alle andre beløb er uændrede.

### Fra K4a – de nye felter på skærmen

Private beløb er uændrede. Punkterne er valg, hvor planen var tavs.

1. **Nye sager skal svare på «Arbejdsgiver».** Så snart et kort eller Årsløn har løn, og der ikke er valgt en overenskomst på listen, spærrer et
   tomt svar, og løntabellen viser «—» i stedet for tillæggene. Linjen fortæller, hvad arbejdsstedets navn tyder på. Ældre sager bliver stille til
   «Privat» og spærres ikke.
2. **Vælges en offentlig overenskomst på et job, der står som «Privat»,** ændrer programmet ikke svaret. Lønnen beregnes efter overenskomsten, og der
   kommer en gul linje. Har brugeren ikke svaret, viser feltet «Offentlig» af sig selv.
3. **Skiftes til en offentlig overenskomst, ryddes feriesatsen.** Ellers ville fx 1 % fra en privat ansættelse følge med. Ctrl+Z giver både
   overenskomst og sats tilbage. Skiftes «Arbejdsgiver», bevares alle satser.
4. **Mens «Offentligt område» mangler,** vises de almindelige satsfelter. Listerne kommer, når området er valgt.
5. **Årslønssiden:** «Arbejdsgiver» står øverst, men «Offentligt område» og «Månedslønnet eller timelønnet» står under overenskomsten, fordi det afhænger
   af den, om de skal vises. Statens timelønnede får «Ret til 6. ferieuge» sat til Nej i samme øjeblik, de vælges, for dér kan feltet ikke stå uden svar.
6. **Timelønnede bliver ikke spurgt om løn under ferie.** De har det aldrig efter de offentlige aftaler. Et tidligere svar bevares.
7. **SH/SO-satsen er låst på 0 % ved almindelig løn på helligdage,** når de offentlige regler gælder. Store Bededagstillægget er også låst, fordi det
   følger områdets aftale. Begge felter forklarer hvorfor.
8. **Tomme satser ved angivet løn spærrer ikke.** De bruges kun til at beregne, hvor meget lønnen stiger, og feltets tekst siger, at de kan stå tomme.
9. **En pension mellem 0 og 12 % giver en advarsel** om, at den ligner kun en del af bidraget. 6 % er undtaget, fordi elever har den sats.
10. **Et privat navn på et job med en offentlig overenskomst giver en advarsel,** fx «Hansen ApS» med HK-overenskomsten for kommuner.
11. **Oversigten «Sådan beregnes lønnen»** skriver «Særlig feriegodtgørelse (ferietillæg)», så begge navne er med. Den viser den lønpakke, sagen regner med, og
    begge, når opgørelsen har både «Uarbejdsdygtig» og «Delvist uarbejdsdygtig» (se K4b).
12. **Nye advarsler i ældre sager.** En ældre sag, der stille er blevet «Privat», men har fx pension på 18 % eller navnet «Aarhus Kommune», viser en gul
    linje, når den åbnes. Den spærrer ikke, og det er meningen: Det er de sager, hvor svaret bør rettes.

### Fra K4b – dokumenterne for offentligt ansatte

Ingen beløb er ændret, og private dokumenter er uændrede. Punkterne er valg, hvor planen var tavs, eller noget, der er værd at kende.

1. **«Sådan beregnes lønnen» forklarer nu beløbet i løntabellen.** Er skadelidte uarbejdsdygtig, viser oversigten feriegodtgørelsen og forhøjelsen af
   ferietillægget hver for sig. Er skadelidte også delvist uarbejdsdygtig i opgørelsen, er der en opstilling for hver tilstand.
2. **Linjen «Uarbejdsdygtig: 15,00 % + 1,48 % = 16,48 %» under ferietillægget er fjernet for offentligt ansatte.** De to satser beregnes af hver sit beløb og
   kan ikke lægges sammen. Private sager har stadig linjen.
3. **Teksten om pension over 15 %** siger nu, at udbetaling som løn giver lidt højere feriegodtgørelse ved uarbejdsdygtighed og ingen forskel ved
   delvis uarbejdsdygtighed.
4. **«Kilder til satserne» er ikke altid komplet.** Ældre satser, som ikke er kontrolleret mod aftalen, og satser, brugeren selv har skrevet, står uden
   kilde. Eksempel: HK's pension på 16,68 % i marts 2024.
5. **I reguleringen kan indekset i sjældne tilfælde afvige 0,01** fra det, man får ved at dividere de viste summer. Programmet regner med beløb, der ikke
   er afrundet, og viser dem i hele øre.
6. **HK's løn falder 0,12 % den 1. januar 2027 for uarbejdsdygtige.** Feriegodtgørelsen går fra 15 % til 12,5 % plus et årligt bidrag på 2,35 %. Det følger
   aftalen, men ser besynderligt ud i bilaget.
7. **I Årsløn er en linje nogle gange rettet med en øre eller få.** Hver måned afrundes for sig, og linjerne skal ende på årslønnen.
8. **En lønpakke i bilaget «Regulering» kan blive delt over to sider.** Programmet kan ikke holde rækker sammen i en tabel.
9. **Årsløn viser ikke længere satsen for sig,** når de offentlige regler gælder, men «Lønpakken» med sats, grundlag og beløb. Skifter satserne i årets
   løb, er der en opstilling for hver periode.

### Fra K5 – pædagoger, medhjælpere, SOSU, sygeplejersker og akademikere i kommuner

Eksisterende sager er uændrede; de nye overenskomster gælder først, når brugeren vælger dem. Punkterne er valg, hvor planen eller kilderne
var tavse.

1. **Aften- og nattillæg før 2026 giver lidt for lav pension.** SOSU-ansatte havde én pensionssats for aften og nat og en lavere for weekend, og
   programmet spørger ikke, hvilke tillæg der er tale om. Det bruger den laveste. Eksempel: 3.000 kr. i nattillæg i 2025 giver 216,90 kr. i pension
   mod 234,60 kr. I 2024 er forskellen større: 60 kr. mod 180 kr. Fra 2026 er satserne ens.
2. **En tredjedel af pensionen af tillæggene indgår i feriegodtgørelsen** som anden pension. Aftalerne siger det ikke udtrykkeligt. Pensionen
   af 3.000 kr. i tillæg øger derfor feriegodtgørelsen med ca. 12 kr. om måneden.
3. **Timelønnede får ingen pension af arbejdstidstillæg.** For sygeplejersker kan overenskomsten læses sådan, at timelønnede også har
   den. Er det rigtigt, er kravet for dem lidt for lavt.
4. **SOSU og medhjælpere fik pension i stedet for løn som standard.** Skiftet gjaldt nyansatte 1. april 2025 og alle andre 1. januar 2026.
   Programmet bruger 1. januar 2026 for alle. En nyansat fra 2025 kan selv vælge «går til pension».
5. **Stigningen er regnet uden aften- og weekendtillæg.** Det er samme regel som for alle andre med ikke-pensionsgivende løn, men betyder mere for SOSU og
   sygeplejersker. Dokumentet siger det. Udvikleren har afgjort, at det skal være sådan.
6. **Sygeplejersker og akademikere har deres egne løntrin, som programmet ikke kender.** Brugeren vælger det trin på KL's lønskala, der har samme
   grundløn, og trinnet bruges kun til at måle stigningen. Både siden og dokumentet forklarer det. En anden reguleringsform kan også vælges.
7. **Nogle satser er udeladt, fordi kilderne mangler eller er uenige.** Vælges en af dem, eller ligger lønnen før den første kendte sats, siger programmet,
   hvilken sats der mangler, og spærrer dokumenterne. Brugeren kan vælge «Anden sats» og skrive den selv. Det gælder:
   - pensionen for pædagogmedhjælpere og -assistenter før 1. april 2024, for sygeplejerskeoverenskomsten før 1. april 2016 og for de øvrige tre før 1. april 2022
   - pension af arbejdstidstillæg for SOSU før 1. april 2024 og for sygeplejersker før 1. april 2018. Her er der intet felt til satsen, og det
     spærrer kun, når der er skrevet ikke-pensionsgivende løn. Vælges den generelle KL-overenskomst i stedet, skriver brugeren selv
     satserne, men så beregnes der ingen pension af tillæggene
   - ferietillægget for kandidater på sygeplejerskeoverenskomsten i 2016
   - psykomotoriske terapeuters pension fra 2028 og timelønnede hjemmehjælpere, sygehjælpere, plejere m.fl.
   - hvor meget af pensionen kandidater på sygeplejerskeoverenskomsten kunne få som løn 2022–2025, og hvor meget alle på den overenskomst kan få fra 1. april 2027.
     Det spærrer kun, når udbetaling som løn er valgt
   - bygningskonstruktører, som har deres egen overenskomst, og bibliotekarer, der er tilkaldevikarer
8. **Vælges «Anden sats» for pensionen på sygeplejerskeoverenskomsten,** skal brugeren også vælge ferietillæg, for det afhænger af faggruppen. Udbetaling af
   pension som løn kan da ikke vælges.
9. **Pædagoger med 15 års beskæftigelse har 14,42 % før april 2025.** Det er forligets tal for den dag, satsen steg til 17 %.
10. **Overenskomsternes numre står nu i navnene,** også for lærere (50.01) og HK (30.11), på siden og i dokumenterne. Brugeren kan taste nummeret, når feltet
    er valgt. Er listen lukket, vælges der først, når cifrene kun passer på én. Navnet på sygeplejerskeoverenskomsten er for langt til det lukkede felt og
    bliver skåret af; hele navnet står i listen og i dokumenterne.
11. **Regionernes ferietillæg henviser nu til den fælles aftale om 6. ferieuge og ferieaftalen** i stedet for akademikernes overenskomst.
12. **Ens måneder viste nogle gange beløb med en øres forskel** hos offentligt ansatte. Det er rettet. Private sager er uændrede.

### Fra K6 – fund under gennemgangen af dokumentation og tekster

Intet er ændret i programmet. Punkterne er tekster og funktioner, der kan overvejes.

1. **Ved angivet dags- eller månedsløn omregner programmet ikke satserne i satstabellen.** Teksten siger det og beder brugeren angive
   feriegodtgørelsen under uarbejdsdygtighed. Det gælder også offentligt ansatte.
2. **Har skadelidte løn under ferie i en sag, der opgøres i måneder,** beregnes ferieydelsen også af lønnen i ferien. Aftalerne holder den ude for nogle
   ydelser. Det betyder mest for statsansatte, og kravet bliver da lidt for højt.
3. **En tjenestemand får kun en hjælpetekst,** ikke en advarsel, selv om reglerne ikke dækker tjenestemandspension.

### 6. ferieuge i private overenskomster

6. ferieuge tæller nu kun én gang, når overenskomstens fritvalgs- eller SH/SO-sats allerede dækker den. Satsen er uændret. De
2,5 % lægges i stedet ikke til feriegodtgørelsen, og kortet og opgørelsen forklarer hvorfor.

1. **Åbnede sager kan få et lavere beløb.** Det gælder sager med løn under ferie og en af de berørte overenskomster, også når der er gemt
   Ja til 6. ferieuge. Programmet siger det ikke ved åbning.
2. **Har brugeren selv skrevet 15 % i feriegodtgørelse,** retter programmet det ikke. Feltets tekst siger, at ugen ikke skal regnes med.
3. **Postoverenskomsten er usikker.** Den er sat til, at satsen ikke dækker ugen, men kilden er ikke klar. Er det forkert, er kravet for højt.
