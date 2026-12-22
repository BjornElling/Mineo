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
| U1 | Felterne i data: «Tilstand», «Ret til 6. ferieuge», månedsløn ved delvis uarbejdsdygtighed, tilstandsbevidst sammenlægning | Ikke begyndt |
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
