# Overdragelse – uarbejdsdygtighed og KL-løn

Midlertidigt arbejdsdokument for branchen `kl-loen-og-uarbejdsdygtighed`. Slettes, når arbejdet er afsluttet, og punkterne under
«Til udvikleren» er forelagt.

Planer: `docs/implementation/uarbejdsdygtighed-i-taf-perioden.md` (U) og `docs/implementation/kl-loenberegning.md` (K).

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
| U0 | Ét beregningsgrundlag i dagsløn (U §4.4a) | Gennemført |
| U1 | Felterne i data: «Tilstand», «Ret til 6. ferieuge», månedsløn ved delvis uarbejdsdygtighed, tilstandsbevidst sammenlægning | Gennemført |
| U2 | Omregning af ferietillæg, to lønpakker i måneder og omlægning af gemte satser | Ikke begyndt |
| U3 | Brugerflade og advarsler (U §4.1–4.3, §4.6–4.7, §5) | Ikke begyndt |
| U4 | Dokumenter (U §6) og dokumentation (U §12, fase 5) | Ikke begyndt |
| K1 | KL-satser aflæst i kilderne og kontrolleret uafhængigt | Ikke begyndt |
| K2 | Datamodel, regelsæt og beregning uden tilslutning | Ikke begyndt |
| K3 | Tilslutning på alle flader (K §7.5) | Ikke begyndt |
| K4 | Brugerflade og dokumenter (K §8) | Ikke begyndt |
| K5 | 60.01, 61.01, 73.01, 70.01 og 31.01 | Ikke begyndt |
| K6 | Dokumentation; begge planer slettes | Ikke begyndt |
| R | Uafhængigt review, fuld testkørsel og e2e | Ikke begyndt |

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
- Feriesatsen er fortsat den, brugeren har skrevet. U2 skal omregne ferietillægget i arbejdsdage, før den bruges på den nedsatte løn.
- Facit fra planens §4.4a er låst i `fradragAfFerieVedLoenUnderFerie.test.ts` med 12,5 % indtastet.

**Fra U1 – felterne i data og perioder med tilstand**

- `engines/tafRanges.ts` ejer perioderne: `TafRange` er `{ fra, til, tilstand }`, og `mergeTafRanges` lægger kun perioder
  med samme tilstand sammen. Tilstanden følger med gennem opgørelsens grænser, afskæringerne, dagtællingen, årsopdelingen og
  `periodiseringer.tafPerioder[].tilstand` i det kanoniske output. `kraevTafTilstand` kaster, hvis en række uden tilstand når
  motoren; validatoren har da allerede spærret.
- Løse feriedage placeres pr. række af `placeLoseFeriedageForRows` (`tafDaySets.ts`), så de bliver i deres egen tilstand.
- Beløbene regnes fortsat på perioder lagt sammen efter dato: `computeTafNettoBeregning` og `buildTafPerYearBuildOutcome` samler
  dem i begyndelsen. U2 skal dele månederne efter tilstand, **før** de samles, og kun i måneder. I arbejdsdage må et skift i
  tilstand aldrig ændre beløbet.
- `maanedsloenenVedDelvisUarbejdsdygtighedUdgoer` er i skema, felt, relevans og EO-værdier, men med vilje ikke i
  `TafCalculationValues`; U2 tilføjer det dér sammen med kravet om, at det er udfyldt.
- `resolveRetTilSjetteFerieuge` (`helpers/retTilSjetteFerieuge.ts`) er eneste vej til valget. Kun et udtrykkeligt valg gemmes.
- Filversionen er 3.19. `omlaegErstatningsopgoerelse` (`persistence/eoOmlaegning.ts`) kører satstabellen og derefter
  `omlaegUarbejdsdygtighed`. U2 lægger omregningen af feriesatser i samme kæde **efter** satstabellen og for versioner før 3.19. En fil gemt
  med 3.19 mellem U1 og U2 får den ikke; branchen er ikke udgivet.
- U3 mangler kun visningen af «Ret til 6. ferieuge» og månedslønnen ved delvis uarbejdsdygtighed samt §5's advarsler. Felter
  og relevans ligger i `erstatningsopgoerelseDescriptors.ts` og `eoInputRelevance.ts`, og teksterne til tilstandene i
  `TAF_TILSTAND_LABELS`. Så længe månedslønnen ikke vises, siger programmet intet om, at den mangler.
- E2e: `vaelgTafTilstand(page, raekke, tilstand)` i `e2e/support/mineoTest.ts`. En sag med TAF-perioder skal have tilstand.

## Til udvikleren

### Fra U0 – ferie i sager, der opgøres i arbejdsdage

Ingen af punkterne standser arbejdet. De er valg, hvor planen var tavs, eller følger, som er værd at kende.

1. **Åbnede sager kan få et andet beløb.** Det gælder sager i arbejdsdage, hvor et job har «Fuld løn under ferie» = Ja, og der er
   registreret ferie. Eksempel: et hovedjob på 35.000 kr. med løn under ferie og et bijob på 5.000 kr. uden, 25 feriedage og et års
   sygemelding gav før 596.594 kr. og giver nu 545.215 kr. Programmet siger det ikke ved åbning. Det følger planen.
2. **Løse feriedage regnes som de første arbejdsdage i perioden,** fordi programmet ikke ved, hvornår de blev holdt. Begynder
   skadelidte i et nyt job 1. juli med 10.000 kr. om måneden og løn under ferie, og skrives 5 løse feriedage for hele året, lægges de i
   januar, og hele lønnen fra juli trækkes fra. Skrives ferien i stedet med datoer i juli, trækkes 2.445,65 kr. mindre fra. Datoer er
   derfor mest præcise.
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
