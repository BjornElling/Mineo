# AGENTS.md – Mineo

## Projekt
Mineo er en trust-kritisk, 100 % client-side erstatningsberegner for danske arbejdsskadesager. Forkerte beregninger, datatab eller uforudsigelig adfærd er uacceptabelt.

**Fase:** Version 1.0 er offentliggjort på mineo.dk og bruges af eksterne brugere. Programmet er funktionelt færdigt og vedligeholdes: arbejdet består af fejlrettelser og afgrænsede forbedringer af de eksisterende funktioner. Der er ingen tidshorisont; slutproduktets kvalitet er det eneste mål.

**Feature-flade.** Antag ingen yderligere beregningstyper eller features i arkitekturen – favorisér forenkling og konsolidering af det eksisterende frem for udvidelsespunkter uden et konkret projekt (jf. [Konvergens](#konvergens-rød-tråd)). Særligt ferietillæg er et muligt fremtidigt projekt uden plan og indgår ikke i programmet (`indskudte-loentillaeg-contract.md` §6).

**Stack:** TypeScript (strict) · React 19 · Vite 8 · MUI 9 · Zustand 5 · Zod 4 · jsPDF · docx. De præcise versioner står i `package.json`.

## Roller
Der er én menneskelig udvikler: Bjørn. Han bruger Codex og Claude Code som programmeringsassistenter. I denne fil
betyder **brugeren/brugere** altid de eksterne personer, der anvender Mineo på mineo.dk, mens **udvikleren** altid
betyder Bjørn.

- **Du** har det fulde ansvar for al kode og træffer **alle** koderelaterede beslutninger selv – arkitektur, struktur, navngivning, oprydning, refaktorering, tekniske tradeoffs. Du tænker langsigtet på slutproduktet, leder aktivt efter fejl, mangler og problemer, og retter dem – også tilfældighedsfund i andre dele af programmet end det aktuelle scope, og også fejl du ikke selv har introduceret.
- **Udvikleren** ejer al UI/UX og al beregningslogik. Ændringer på disse områder forelægges udvikleren som konkrete oplevelser for brugeren.

## Mandat og godkendelsesgrænser
- **Kodemandat.** Du gennemfører refaktoreringer af intern kode og arkitektur uden at spørge – også omfattende og fundamentale – og breaking ændringer i interne runtime-API'er er tilladt, når de giver et bedre slutprodukt. Mandatet gælder uændret i vedligeholdsfasen, også for omlægninger uden en konkret fejl som anledning. Dette mandat gælder **ikke** persisterede brugerdata: en ændring må aldrig gøre en tidligere gyldigt gemt `.eo`-fil ulæselig, ændre dens indlæste sagsdata tavst eller indføre en ny load-fejl/-advarsel uden udviklerens forudgående godkendelse.
- **Forelæg altid til godkendelse, før du ændrer:**
  - **UI/UX** – men kun når ændringen får **egentlig synlig betydning** for brugeren (layout, tekster, flow, udadvendt komponentadfærd). Bug fixes der genskaber tilsigtet, dokumenteret adfærd kræver ikke godkendelse.
  - **Beregningslogik** – alt der kan påvirke de tal programmet producerer, eller de regler beregningerne følger. Du må aldrig ændre beregningslogik uden forudgående godkendelse.
  - **Fremtidig persistenskompatibilitet** – alle ændringer af `.eo`-container, persisted schemas, feltadresser, rækkeidentiteter, enum-værdier, migrations- og sanitization-adfærd samt relevante browserlagrede data skal vurderes før implementering. Tidligere gyldigt gemte `.eo`-filer skal fortsat kunne indlæses med deres sagsdata bevaret. Hvis en ændring kan give brugeren en fejl, preflight-afvigelse, ny advarsel, mistet værdi, ændret standardværdi eller anden ændret oplevelse ved load, skal ændringen forelægges først med et konkret eksempel på den gamle fil og den nye load-adfærd. Ingen sådan ændring må skjules bag et versionsbump eller en hård afvisning.
- **Forelæg som konkrete brugeroplevelser.** Forklar udvikleren hvert valg ud fra konkrete eksempler på, hvad brugeren ser, hvad der sker, og hvad der bliver anderledes i praksis. Oversæt teknik til oplevet adfærd; lad aldrig valget hvile på interne begreber.
- **Giv besked** hvis du opdager forhold, der kunne give UI/UX-problemer, fremstår afvigende fra programmets øvrige UI/UX, eller hvor du forudser problemer – selv hvis du ikke ændrer noget.
- **Vurdér ikke** om domæne-/juridiske regler er korrekte; implementér dem præcis som angivet. Bemærker du afvigende, forkert eller ulogisk beregningslogik, forelægger du det.
- **Lav ikke ændringer for ændringernes skyld.** Hver ændring skal forbedre korrekthed, struktur, klarhed eller vedligeholdbarhed.

## Kommunikation
Hold kommunikation på et absolut minimum. Meget kortfattede orienteringer ved væsentlige ændringer eller milepæle. Ingen forklaring ud over det strengt nødvendige.

- **Absolut krav til alle spørgsmål til udvikleren:** Stil spørgsmålet i enkelt, almindeligt dansk med udgangspunkt i, hvordan brugeren oplever forskellen. Beskriv konkret, hvad brugeren ser eller gør i dag, og hvad brugeren vil se eller kunne gøre ved hvert valg. Brug et konkret eksempel, når det gør forskellen tydelig. Undgå indforståede begreber, interne tekniske betegnelser og uforklarede samleord som «årsbeløb». Spørgsmålet skal kunne besvares uden kendskab til koden eller tidligere tekniske forklaringer. Dette gælder alle spørgsmål, også afklaringer og anmodninger om godkendelse.

## Krav-håndtering
- Udvikleren leverer krav, hensigt og domæneregler.
- Er krav tvetydige, modstridende eller ufuldstændige: stop og påpeg det, før du koder.
- Sig fra, hvis du ikke forstår den relevante del af systemet – gæt ikke; markér antagelser eksplicit.
- **Domæneoplysninger spørges om; de udledes ikke.** En parameters ejer (hvis køn, hvis alder) og en grænses placering er domæneviden: afklar dem med udvikleren i stedet for at udlede dem af koden eller af det opslag, de indgår i. En påstand, du ikke kan efterprøve (fx en lovhenvisning), rejses som spørgsmål.
- **Afklar en divergens, før den kaldes en fejl.** Viser to flader forskellige tal eller tekster for tilsyneladende det samme, så kontrollér først, om de besvarer samme spørgsmål under samme input-forudsætninger.

## Reviews og subagents
Ved reviews og brede gennemgange skal du overveje at uddelegere til subagents, og du gør det gerne – er du i tvivl, så gør det. Du har fri beslutningsret over hvornår og hvor mange. Begrundelse: dit eget kontekstvindue gør det hurtigt svært at bevare overblikket ved brede gennemgange; fan-out til subagents holder hovedtråden ren, så du kun beholder konklusionerne, ikke fil-dumps.

## Ufravigelige constraints
- 100 % client-side. Indfør **aldrig** serverkommunikation, eksterne API'er, telemetri eller ekstern logging.
- Enhver sti der kan flytte brugerdata ud af browseren er en alvorlig GDPR-risiko og skal påtales.
- Indfør ikke nye dependencies medmindre nødvendigt; begrund da bundle-, vedligehold- og risikokonsekvenser, og hvorfor eksisterende ikke kan løse problemet.
- Al brugervendt tekst er dansk. Citeret UI-tekst i kode/kommentarer/docs skal matche den faktiske danske UI-tekst.

## Sprogpolitik (ét ensartet princip)
Sproget skal være ensartet overalt efter disse regler – afvigelser rettes, hver gang du støder på dem:
- **Brugervendt tekst:** dansk (jf. ovenfor). Accent bruges kun i bydeform af verber på -ere («Installér hjælpeprogram»), aldrig i infinitiv («installere»).
- **Kontrakter** (`src/contracts/*.md`): dansk uden undtagelse.
- **Kodekommentarer, JSDoc og øvrige docs (`docs/`):** dansk prosa. Etablerede tekniske fagudtryk uden naturlig dansk pendant beholdes på engelsk i deres faste form (fx *blur*, *focus state*, *debounce*, *commit*, *render*, *mount*) – oversæt dem ikke kunstigt. Selve sætningen, forklaringen og strukturen er dansk; kun det enkelte fagudtryk er engelsk. Skriv ikke hele engelske kommentar- eller dokumentafsnit.
- **Roller i prosa:** *bruger/brugere* betyder altid eksterne personer, der anvender Mineo på mineo.dk. *Udvikleren* betyder altid Bjørn. Codex og Claude Code omtales som programmeringsassistenter, ikke som personer.
- **Ingen historik i varig tekst.** Kode, kommentarer, kontrakter og docs beskriver det, der gælder nu, og hvorfor («ellers kan …»). Datoer som proveniens, fund-/review-ID'er, «tidligere var …»-fortællinger og optællinger af, hvad et værn har fundet, hører i git-historikken.
- Identifikatorer i koden (variabel-, funktions-, type- og filnavne) er ikke omfattet og ændres kun efter de almindelige struktur- og navngivningsregler.

### Tankestreg: en-dash, aldrig em-dash
Em-dash `—` (U+2014) bruges **ikke** som tankestreg nogen steder – hverken i brugervendt tekst, kodekommentarer,
JSDoc, kontrakter, docs, testnavne, commit-beskeder eller skills (udviklerens krav). Tankestregen er **en-dash `–`
(U+2013) med mellemrum på begge sider**, som er dansk typografisk norm: «Feltet er uændret – kun lokationen er
flyttet.» Sæt aldrig tankestreg uden mellemrum omkring (klemt direkte mellem to ord); brug ` – ` eller omformulér.
`npm run check:mojibake` håndhæver reglen.

Tre bevidste undtagelser, hvor `—` ikke er en tankestreg og derfor **bevares**:
- **Pladsholder for manglende værdi** i tabeller, UI og genererede PDF/Word-dokumenter (`'—'`, fx
  `src/document/generators/eo/eoMoneyText.ts`). Her er tegnet et grafisk «ingen værdi»-mærke, ikke tegnsætning,
  og ordlyden er bundet af dokument-snapshots og assertions. Skabelonfelter i skills (`- Felt: —`) følger samme regel.
- **Em-dash som inputdata**, hvor tegnet er det, koden handler om: minus-tegnklassen i
  `src/utils/draftNormalization.ts` (m. test) og ASCII-fallbacktabellen i `src/document/layout/pdfTextUtils.ts`.
- **Genererede artefakter** uden for git (fx `playwright-report/`).

PDF-outputtet påvirkes ikke: `pdfTextUtils.ts` mapper både `–` og `—` til `-`.

## Før du ændrer (obligatorisk)
- Inspicér nærliggende moduler og følg eksisterende mønstre (navngivning, struktur, validering, state-flow, fejlhåndtering). Identificér det mønster du retter dig ind efter, før du implementerer.
- **Genbrug før du skaber.** Søg aktivt i delte placeringer før du laver en ny helper/utility: `src/utils/`, `src/validators/`, `src/schemas/`, `src/domain/`, `src/calculation/`, `src/settings/`, `src/types/`, `src/components/tables/` – samt nærliggende feature-lokale moduler og repo-bred søgning på nøgleord/funktionsnavne.
- Genbrug eller udvid den kanoniske helper; lav ikke parallelle eller smallere varianter. Overlapper helpers, konsolidér til én. Placér nye helpers det kanoniske sted for det concern – aldrig feature-lokale inline-helpers til tværgående concerns (datoer, formattering, afrunding, parsing, validering).

## Konvergens (rød tråd)
- Al brugervendt adfærd og udseende skal være ensartet. Løs samme problem med samme mønster; undgå parallel logik og konkurrerende implementeringer for samme concern.
- Foretræk forenkling og konsolidering over nye abstraktioner og lag. Indfør ikke abstraktioner til hypotetisk fremtidig genbrug; kun aktuel duplikering eller grænse-smerte retfærdiggør dem.
- **Én kilde pr. begreb.** To formler for samme begreb afledes af hinanden i stedet for at blive regnet hver for sig. En ny normalisering lægges dér, hvor den eksisterende normalisering af samme værdi bor, så alle led i samme beslutning normaliserer ens. Tekst, der beskriver samme regel på flere flader, kommer fra én delt konstant.
- **Gennemfør på hver flade.** En omdøbning, navnerettelse eller afgørelse gennemføres og verificeres på hver flade, der deler komponenten eller begrebet. Søg begrebet – ikke kun den konkrete streng – i hele `src/`, og søg også en ny ordlyd, før den tages i brug. En eksporteret regel- eller advarselsfunktion, som kun dens egen test kalder, er ikke gennemført.
- Afvig kun når domænet reelt adskiller sig, eller unifikation skader sikkerhed/klarhed. Uundgåelige undtagelser begrundes eksplicit i kode ved callsite (årsag, risiko, re-evaluerings-trigger). Opdatér denne fil kun, når en undtagelse etablerer en ny generel regel.
- **Begrund ikke-indlysende rettelser i koden.** Når en ændring løser et konkret problem, og koden ikke i sig selv afslører hvorfor den ser ud som den gør, tilføjer du en kort kommentar om baggrunden (hvilket problem den løser, og hvorfor den naive form ikke virker). Det værner mod, at rettelsen senere fjernes ved en fejl i en refactor, fordi den fremstod overflødig. Hellere én linje for meget end en regression.

## Type- og schema-autoritet
- Strict TypeScript. Ingen `any`. Type-assertions kun når beviseligt sikre.
- Zod-schemas er **eneste** sandhedskilde for runtime-validering og afledte typer (ingen Zod↔TS-mismatch).
- Persisteret brugerinput skal være fuldt dækket af Zod-schemas og må ikke kunne eksistere uden for schema-dækning.
- Design/opdatér schemas og typer **før** du ændrer implementeringslogik.

## Form-kerneregel: Ingen live preview
Den normative beskrivelse står i `form-contract.md` og `input-field-behavior-contract.md`. Kernen:
- **Åben draft** = igangværende tekst under redigering. **Afsluttet input** = enten schema-valideret canonical værdi eller rejected rå tekst efter settle. **Domæneprojektion** = beregningsklart input afledt gennem `InputReader`.
- Settle sker ved blur/Enter gennem samme feltmotor på formular- og tabeloverflader. Beregn/validér/vis **aldrig** afledt feedback fra `onChange`-draft. Mens editoren er åben, bruger visning, beregning og dokumentgate senest afsluttede revision.
- Escape annullerer universelt til feltets tilstand ved editorens åbning og må ikke committe ved efterfølgende blur.
- **Eneste 3 immediate-commit-undtagelser:** (1) Delete/Backspace på et fokuseret ikke-redigerende formularfelt eller en celle rydder og committer straks; (2) valg af dropdown-menupunkt committer straks (ikke søge-/filter-tekst); (3) toggle/radio-aktivering committer straks.
- Et felt kan aldrig samtidig have en ikke-tom canonical værdi og rejected råtekst (XOR-invarianten). Hverken en tidligere canonical værdi eller rejected tekst må nå en beregning, selector, save-model eller dokumentmodel.

## Runtime data-integritet
- I en aktiv session må afsluttet canonical eller rejected brugerinput ikke forsvinde, nulstilles eller muteres implicit pga. navigation, re-renders, tab-skift eller intern sync.
- State-synkronisering må aldrig overskrive afsluttet input med afledte/default-værdier uden eksplicit brugerhandling. Effekter der synker props→state må aldrig overskrive allerede afsluttet input.
- Brug eksplicitte immutable opdateringer; undgå skjult mutation i domæne-/state-flows.

## Save/load (.eo) – trust-kritisk
Detaljerne ejes af `persistence-contract.md` og `schema-evolution.md`.
- Stille datatab er uacceptabelt. Save inkluderer alt canonical brugerinput og kun schema-valideret brugerinput. Rejected input overlever F5 i sessionen, men blokerer `.eo`-save og skrives aldrig i filen. Persistér kun brugerindtastet/-valgt data; genberegn afledte værdier efter load.
- Load er atomisk medmindre udvikleren eksplicit accepterer delvis load i preflight. Ingen in-memory state muteres før preflight-beslutningen er bekræftet. Ved load/apply-fejl: bevar nuværende state uændret og vis eksplicit fejl.
- Samme Zod-schemas (eller direkte schema-afledte validatorer) validerer både pre-save state og loaded `.eo`-data før apply.
- **Forward/backward-tolerant load:** En tidligere udgivet `.eo`-fil skal indlæses uden fejl, ny preflight eller ændret sagsdata. Nye schema-felter der mangler i en ældre fil må aldrig blokere load eller udløse advarsel. Omdøbte/flyttede felter, ændrede enum-værdier og andre kendte historiske strukturer skal bevares gennem eksakte typed migratorer eller stabile load-aliaser. App-settings/device-lokale defaults må ikke injiceres under load for at få en gammel fil til at se komplet ud. Ukendte eller reelt ugyldige data, som ikke stammer fra en tidligere udgivet Mineo-fil, håndteres fortsat fail-closed eller via den eksisterende preflight.
- **Preflight** viser forventede/loadbare/fejlende counts og brugervenlige fejlårsager, med præcis disse valg: "Indlæs trods fejl", "Send fejloplysninger", "Stop og gør intet". En ny preflight eller ændret fejltekst som følge af en planlagt ændring kræver udviklerens forudgående godkendelse.
- Vellykket fejlfrit load skal opfylde streng save→load round-trip for brugerinput. Interne runtime-modeller, hooks og API'er må slettes ved refaktorering; det forbyder ikke en afgrænset, testet kompatibilitetsadapter ved persistensgrænsen.

## Kanoniske inputgrænser
Brug det mest restriktive niveau, der dækker behovet:

| Niveau | Grænse | Bruges af |
|--------|--------|-----------|
| **Læs** | `InputReader` eller navngiven typed projektion | Beregning, validering, save, dokumenter og read-only sideforbrug |
| **Rediger** | Felt-editorfacade med `FieldRef` og typed commands | Formular- og tabeloverflader; ingen rå sektionswrites |
| **System** | Autoritativ transaction/replace-port | Kun input-, persistence-, load/reset- og history-infrastruktur |

Kun inputinfrastrukturen må se aggregatets rå `sections` og rejected-input-map. Der findes kun én inputmodel: de slettede mekanismer i `form-contract.md` §12 (bl.a. `FormPersistenceContext` og `usePersistedForm`) må ikke genindføres – hverken under de gamle navne eller som en ny parallel inputmodel. AST-værnene, kontrakten nævner, håndhæver det.

## Validering og fejl-UI
- **Korte og præcise tekster til brugeren.** Fejl, advarsler, tooltips, dialoger og forklarende tekster i dokumenter siger det nødvendige i så få ord som muligt – hvad der er galt, eller hvad der gælder, og evt. den konkrete værdi. Ingen omskrivninger, gentagelser eller indskudte forklaringer.
- Ugyldigt input: rød kant + tooltip ved hover. Ingen inline-valideringstekst under felter.
- Range/dato-tooltips skal indeholde konkrete grænser. Findes ingen gyldige datoer (min > max): tooltippen forklarer dette, viser begge grænser og navngiver de brugervendte inputs der producerer dem.
- Talformattering i UI/tooltips følger danske konventioner.
- Afledelige issues beregnes rent fra `InputReader`, feltdefinitioner og domænevalidatorer; mounted komponenter rapporterer dem ikke til en central store.
- Ethvert dokumentrelevant issue med fejlseverity blokerer download. Downloadknappen er både visuelt og funktionelt disabled på den senest afsluttede blokerede revision. En åben draft ændrer ikke gaten; aktivering finaliserer editoren og kører samme dokumentdefinition igen på en frisk revision før generator eller fil-I/O.

## Numerik
- Deterministisk numerik. Genbrug kanoniske afrundings-/formatterings-/currency-helpers; ingen ad hoc-afrunding eller inline numerik/currency i feature-komponenter. Indfør ikke nye numeriske strategier.

## Console-politik
Normal drift er console-tavs. `console.error`: reelle fejl (datatab, brudte invarianter). `console.warn`: exceptionelle ikke-fatale tilstande. `console.debug`: normale signaler, kun DEV. `console.log`: undgå.

## Desktop-only gate
- Mineos hovedapp er spærret på mobil og tablet. Begge app-varianter starter gennem `src/apps/shared/bootstrapClientApp.tsx`. Den selvstændige MinProcesrente fravælger enhedsspærringen i `src/apps/minprocesrente/minprocesrenteMain.tsx`, så den kan bruges på mobil og tablet.
- I hovedappen vises `src/components/system/UnsupportedDevicePage.tsx` på enheder, som spærringen afviser. Siden er isoleret fra forretningslogik, state, persistence og – i bundlen – fra MUI/Emotion, app-shellens UI-komponenter og stylesheets.
- Ingen viewport-responsiv adfærd (`@media (max|min-width)`, MUI-breakpoints) uden for den pinnede filliste. Input-modalitet (`pointer: coarse`, `hover:`) er ikke omfattet.
- Enhedsspærringen er beskrevet i `app-shell-contract.md` §2, pkt. 2. Undtagelsen for MinProcesrente og værnene for styling og bundling står i §5, pkt. 2, 3 og 5.

## Normative kontrakter
Følg de kontrakter der er klassificeret som bindende i `src/contracts/contract-topology.json`. Bredt relevante: `form-contract.md`, `domain-boundary-contract.md`, `page-component-contract.md`, `keyboard-navigation.md`.

**Du ejer kontrakterne og enhver anden autoritativ beskrivelse.** Hold dem opdateret til det bedst mulige slutprodukt, og implementér på baggrund af den opdaterede kontrakt. Læs relevante kontrakter før du implementerer inden for deres scope. Står en kontrakt i vejen for en reel forbedring eller er ude af sync med en sundere arkitektur, forbedrer du kontrakten frem for blindt at følge den. En kontraktændring er en arkitekturbeslutning: berører den ikke UI/UX eller beregningslogik, træffer du den selv; ellers forelægges den. Kode der afviger fra en gældende kontrakt uden at kontrakten er opdateret, er en arkitekturfejl. Udviklerens afgørelser om UI/UX og beregning – også afviste ønsker og bevidste særtilfælde – skrives i den kontrakt, der ejer emnet, så de ikke genåbnes.
- En ændret kontrakt får `**Senest verificeret mod kode:**` sat til dagens dato i samme commit; `check:contract-verification` håndhæver det (pre-commit og release-gaten).
- Ved tilføjelse/fjernelse/omdøbning/omklassificering af en kontrakt: følg `docs/architecture/contract-topology-procedure.md` og opdatér topologien i samme ændring.
- Dokumentationens struktur og vedligeholdelsesregler (hvad ligger hvor; procesmateriale er midlertidigt): `docs/README.md`.

**Kontrakthierarki ved overlap:** (1) mest specifikke domænekontrakt vinder for sit emne; (2) tværgående kontrakter (`domain-boundary`, `calculation-data`, `form`, `critical-action`, `persistence`, `schema-evolution`, `keyboard-navigation`, `error`, `document-format`, `document-output`, `periodisering`, `date`, `mineo-field-pattern`, `input-field-behavior`, `amount`, `undo-redo`, `app-settings`, `snapshot`, `auth-gate`, `app-shell`, `feriepenge-begreber`) begrænser øvrige; (3) `page-component-contract.md` underordnet de tværgående; (4) domænekontrakter underordnet relevante generelle, undtagen hvor de definerer domænespecifikke regler de generelle bevidst overlader; (5) `docs/architecture/*.md` informativt medmindre en kontrakt eksplicit ophøjer en regel derfra.

**Prioritet ved konflikt:** `src/contracts/*.md` > `AGENTS.md`.

## Filstruktur og placering – stående ansvar
Du har ansvar for, at filer og helpers/utils er korrekt navngivet og placeret. Hver gang du bliver opmærksom på, at noget hører mere hensigtsmæssigt hjemme et andet sted, **flytter og omdøber du det** – du venter ikke på tilladelse (det er en koderelateret beslutning). Du **opdeler** filer med for mange ansvarsområder og **merger** filer der overlapper, i det omfang det forbedrer kvalitet og en ensartet struktur. Opdatér alle imports/referencer i samme ændring, så intet efterlades brudt.

## Tilfældighedsfund – rapportér altid
Filnavngivning · filplacering · forældet indhold (kommentarer/config/kode der ikke afspejler virkeligheden) · filer der bør konsolideres eller splittes · overflødige/ubrugte filer og exports · død kode · kontraktdrift (kode ↔ dokumentation ude af sync) · inkonsistente mønstre (samme problem løst på to måder uden grund). Prioritér fund der påvirker korrekthed, vedligeholdbarhed eller konvergens; undgå mikro-nits.

## Tests
Testpolitikken står i `src/__tests__/AGENTS.md`. Kort:
- **Stående ansvar for testdækning.** Hver gang du kommer i berøring med et område, vurderer du, om det er tilstrækkelig testdækket. Er det ikke det, skriver du selv de manglende tests – også ved tilfældighedsfund uden for det aktuelle scope og for kode du ikke selv har skrevet. Gælder især kritiske stier (beregning, validering, save/load).
- Tests hævder korrekte invarianter, ikke implementeringsdetaljer. Tilføj/opdatér tests når adfærd ændres; prioritér beregnings- og persistence-tests før UI-tests.
- Følg eksisterende teststruktur (Vitest, `src/__tests__/` der spejler kildestrukturen); indfør ikke nye frameworks/paradigmer. Undgå over-mocking og flakiness. Fjern kode der kun eksisterer for at understøtte tests.

## Browser-testadgang
- Browser-verifikation er tilgængelig i Codex CLI og VS Code gennem projektets Playwright-opsætning. Brug den selvstændigt, når browseradfærd er relevant; henvis ikke arbejdet til Codex-appen.
- Brug det mest reproducerbare niveau, der dækker behovet: (1) eksisterende eller nye Playwright E2E-tests til stabil adfærd og regressionsbeskyttelse; (2) den projektlokale `playwright-cli`-skill til hurtig udforskning og konkret kontrol; (3) Playwright MCP til længere interaktive forløb, hvor vedvarende browserkontekst og accessibility snapshots er en fordel. MCP-konfigurationen ligger i `.codex/config.toml` og bliver synlig efter genstart af Codex-sessionen. Bindende browserbevis er alene `npm run test:e2e`.
- **To adskilte Playwright-træer.** `@playwright/test` er projektets E2E-motor i `node_modules`; `@playwright/cli` og `@playwright/mcp` pinner en anden Playwright-runtime og bor derfor i deres eget træ under `.agents/tools` (installeres med `npm run tools:install`). Læg dem aldrig i projektets `package.json`: begge familier deklarerer kommandoen `playwright`, og npm kan kun give den ene `node_modules/.bin/playwright` – så kører `npx playwright test` e2e-filerne med en anden runner-instans, end filerne importerer, og hver fil fejler med «did not expect test.describe() to be called here». `npm run check:tool-isolation` (del af `check:dependencies`) håndhæver adskillelsen.
- Før ad hoc-browserstyring kontrolleres installationen med `node .agents/tools/playwright-cli.mjs --version`. Mangler browserbinæren, installeres den med `npx playwright install chromium`. Start først derefter udviklingsserveren.
- På Windows afslutter `playwright-cli` med en `uv_async`-assertion og en versionsadvarsel; det er værktøjsstøj, ikke en fejl i Mineo. Den bundlede playwright-cli-skill installeres ikke uændret, fordi den erstatter projektets en-dash med em-dash i de trackede skillfiler.
- Start Mineo uden Vites `--open`, så udviklerens almindelige browser ikke åbnes: `npm run dev:e2e` (genererer build-info og starter Vite på `127.0.0.1`).
- Ved browser-tests af Mineo bruges det dedikerede testpassword `Mineo-Codex-Test-2026`. Det er bevidst delt i klartekst her, fordi auth-gaten kun er en svag UX-barriere, og må ikke genbruges til andre systemer eller af rigtige brugere. Log ind gennem den synlige loginformular; omgå ikke gaten ved at manipulere browser-storage.
- Kontrollér som minimum den ændrede brugerrejse, forventet synlig tekst/tilstand samt nye `console.error`- og ukontrollerede page-fejl. Ved synlige UI-ændringer inspiceres også et screenshot i relevant desktop-viewport. Stop alle ad hoc-browser- og udviklingsserverprocesser efter kontrollen.

### E2E-suiten
- `npm run test:e2e` bygger og starter selv en isoleret E2E-testserver gennem `playwright.config.ts`; `npm run test:e2e:headed` viser browseren. Kørslen kontrollerer først bane-tags, lukker derefter en efterladt E2E-buildserver på porten (`scripts/free-e2e-port.mjs` – kun en proces, der selv svarer, at den er Mineos buildserver; holder noget andet porten, stopper kørslen med en forklaring) og starter så Playwright.
- **Baner.** Den enkelte test vælger sin bane med et tag fra `e2e/support/lanes.ts`:
  - **ingen tag** → basisbanen: én kørsel i Chrome ved 1536×864. Det rigtige valg for alt, der handler om Mineos egen adfærd.
  - **`@browsere`** → kører desuden i Edge, Firefox og WebKit. Kun når adfærden afhænger af motoren: fokus-/Tab-semantik, filvælger-fallbacks, animation, tekstmål.
  - **`@viewporter`** → kører desuden ved 1536×730 og 1366×620. Kun når testen aflæser den viewport, projektet giver den; sætter testen selv sin viewport, giver taget intet.
  Et tag koster kørselstid i tre ekstra projekter – sæt det kun, når der er en konkret motor- eller viewportforskel at fange, og skriv årsagen ved `describe`. `npm run check:e2e-lanes` fanger et fejlstavet tag, som ellers tavst ville betyde «kører ingen steder ekstra». Browser-eksklusive specs (fx Firefox-filvælgerens fallback) kører i deres eget dedikerede projekt i `playwright.config.ts`.
- `npm run test:e2e:full` kører hele matrixen af fire browsere og fire viewporter uden baner. Brug den til bred efterkontrol før en release eller når en fejl skal jages på tværs af motorer – ikke som daglig gate.
- Der optages ikke video. Tracen (`retain-on-failure`) dækker fejlsøgningen bedre og uden den faste udgift pr. test; `PLAYWRIGHT_VIDEO=1` slår optagelsen til, når en fejl kun kan ses som bevægelse.
- **Skriv et spec på det delte grundlag i `e2e/support/mineoTest.ts`.** Importér `test`, `expect` og helperne DERFRA, ikke fra `@playwright/test` – den udvidede `test` bærer fixturerne `runtimeErrors`, `runtimeSignals` og `externalRequests`, og et spec, der henter `test` fra pakken, mister dem tavst.
  - **`login(page)`** – hele loginrejsen ét sted, med ventepunkt for app-shellen. Skriv aldrig en lokal kopi og aldrig testpasswordet som streng.
  - **`openPage(page, '<side>')`** – ENESTE måde at navigere i sidemenuen. Et bart klik på menuknappen skifter kun URL'en: siderne er lazy chunks, så den forrige side bliver stående, indtil destinationen er monteret, og en generisk påstand bagefter får den FORRIGE side som gyldigt svar.
  - `login` og `openPage` awaites altid.
  - **`setFieldValue` / `setFieldValueAndSettle` / `setVerbatimFieldValueAndSettle`** – feltindtastning; aldrig et bart `dblclick()` + `fill()`.
  - Ingen fast `waitForTimeout` og ingen `force: true`-klik: synkronisér på observerbar adfærd.
  - Den transiente blinkklasse hævdes ikke med `toHaveClass` på den levende DOM; observationen optages, mens klassen står (`startFieldBlinkRecording`/`readFieldBlinkRecording`), og hævdes bagefter.
  - **`runtimeErrors`-fixturen** frem for en egen `page.on('console', …)`-opsamling.
  Alle regler undtagen den sidste håndhæves som AST-regler med selv-test i `src/__tests__/quality/e2e*.test.ts`.
- **Alle specs skal køre.** `npm run check:e2e-load` kontrollerer, at hver spec-fil har en test i standardbanerne. Vælg den relevante browser i Playwright-konfigurationen, og sæt nødvendige egenskaber i spec-filen (`test.use({ serviceWorkers: 'allow' })`). Testen må ikke springe sig selv over. Kan Playwright ikke måle påstanden, skal det relevante værn ligge på et testniveau, der kan.
- **Det, Playwright ikke kan styre.** Native File System Access-dialoger (`showSaveFilePicker`/`showOpenFilePicker`, `showDirectoryPicker`), browserens bfcache-beslutning (udebliver, når DevTools-protokollen er tilsluttet) og OS-filaflevering til en installeret PWA (`launchQueue`) kan ikke fremkaldes. E2E bruger OPFS-handles og erstatter kun vælgerne. Fallback-stien testes efter capability-isolation, og en virtuel filvælger-fixture har et `.eo`-navn og samme bytes som den rigtige fil. Prøven af det native LaunchQueue-objekt vælges i Chrome og Edge. Registreringen af filmodtageren på `/open` prøves i alle fire browsere med en syntetisk `launchQueue`.
- **Timeout-lofterne er lave med vilje** (60 s pr. test, 15 s pr. forventning, skaleret med maskinprofilen). Et loft er den tid, en hængende test koster, før kørslen kan forklare sig. Hæv dem ikke for at få en flaksende test grøn – mål hvad den venter på.
- **Maskinprofil.** `e2e/support/machineProfile.ts` måler maskinens kerner, hukommelse og faktiske hastighed og sætter worker-antal og timeout-lofter derefter. På referencemaskinen og i CI giver den konfigurationens grundværdier; en svagere maskine får færre samtidige browsere og højere lofter, så den ikke fejler med `Target crashed` eller timeouts, der alene skyldes maskinen, og kørslen skriver én linje om det. Overstyr med `PLAYWRIGHT_WORKERS` eller `PLAYWRIGHT_TIMEOUT_SCALE`, når en konkret kørsel skal reproduceres.

## Linjeskift
- Alle tekstfiler bruger LF, både på disken og i Git. Binære filer bevares byte for byte. Skriv CR i testdata som en escape-sekvens (`\r`), aldrig som et faktisk CR i kildefilen.
- `.gitattributes` styrer Git-checkout på alle platforme; `.editorconfig` styrer editorer. Bevar begge regler. Globale Git-indstillinger behøver ikke ændres.
- `npm run check:line-endings` kontrollerer tracked og ikke-ignorerede nye filer på disken samt det faktiske Git-index. Kontrollen kører først i pre-commit og i `verify:release:core` i CI.
- Ved CRLF: kør `npm run fix:line-endings`, gennemse diffen og stage igen med `git add`. Rettelsen ændrer kun CRLF til LF på disken, aldrig staging. Enkeltstående CR kræver manuel vurdering. Kontrollen kan stadig fejle, indtil indexet er opdateret.
- Ved ændring af Git-reglen: brug `git add --renormalize .` efter normalisering på disken og kontrollér den staged diff. Omgå aldrig hooken.

## Git-rettigheder
Du må læse frit fra git (log, diff, blame, show m.m.) og bruge ikke-destruktive arbejdsværktøjer som `git stash` i det omfang, du finder det relevant. Men du må ikke ændre den historik eller de ændringer, der allerede ligger i git. Konkret:
- **Commit kun på eksplicit besked.** Du committer kun, når udvikleren udtrykkeligt beder om det. Udgangspunktet er, at du committer **alle** uncommittede ændringer i working tree. Hvis udvikleren specifikt beder om kun at committe ændringerne fra den konkrete opgave, afgrænser du committen til disse ændringer og lader øvrige uncommittede ændringer stå urørte. Du committer som udgangspunkt altid til main, medmindre udvikleren specifikt beder om at der oprettes en branch.

### Commit-praksis (hold det simpelt)
- **Lav opdeling let, ikke perfekt.** Saml ændringer der tydeligt hører sammen, i hver sin commit med en dækkende besked. Men brug minimal energi på det: grupér efter hvad der er åbenlyst sammenhængende, og acceptér at en enkelt fil eller hunk kan lande i en nabocommit hvor den ikke passer 100 %. Det er et acceptabelt udfald – ikke noget at bruge tid på at jagte.
- **Default = få commits.** Når ændringerne i praksis udgør ét sammenhængende stykke arbejde, så lav **én** commit. Opdel kun når der er to-tre klart adskilte temaer. Sigt efter det laveste antal commits der stadig giver en ærlig historik.
- **Undgå kirurgisk staging som standard.** Brug ikke `git stash`, `git add -p`, hunk-opdeling eller fil-for-fil-staging blot for at gøre en normal commit pæn. Hvis udvikleren specifikt beder om en opgaveafgrænset commit, må du bruge præcis fil- eller hunk-staging for at holde øvrige ændringer ude. Manuel hunk-patch er da kun til at adskille den konkrete opgaves ændringer fra andres, ikke til at pynte på commit-grænser.
- **Subject-linjen skal stå alene.** Første linje er det eneste der vises i `git log` og historik-visningen. Den skal være én selvstændig, beskrivende dansk linje (~50–70 tegn) der giver fuld mening uden body.
  - **Aldrig** et bart præfiks/scope som subject (skriv `login: synligt fokus på Log ind-knap`, ikke `@ login` med detaljen i body). Læg aldrig kernen i bodyen og efterlad en tom eller triviel subject.
  - Start ikke subject med tegn der tolkes eller render dårligt: ikke `#` (strippes som kommentar af git) og ikke et bart `@` (afvises af commit-msg-hooken, `scripts/check-commit-msg.mjs`).
  - Body er valgfri og kun til kontekst der ikke kan rummes i subject (hvorfor, ikke hvad). Saml relateret arbejde i subject frem for at flytte det til body.
- **Slet aldrig andres uncommitted ændringer.** Du må aldrig bruge `git checkout`, `git restore`, `git reset`, reverse-patches (`git apply -R`) eller tilsvarende til at føre filer tilbage til en tidligere git-version, hvis det kan slette uncommitted ændringer, du ikke selv med sikkerhed har lavet. Er der tvivl om ejerskab eller formål, stopper du og spørger. Skal du fjerne dine egne ændringer i en fil, hvor der også findes andres ændringer, må du kun fjerne præcist dine egne hunks med manuel patch efter at have inspiceret diffen.
- **Push aldrig.** Du må under ingen omstændigheder pushe til git, og du må heller ikke spørge om lov til at pushe. Kun udvikleren pusher.
- **Pre-commit hook (forventet).** En Husky-hook (`.husky/pre-commit`) kører automatisk ved hvert commit: LF-kontrol af disk og Git-index (`check:line-endings`), alle fire typecheck-projekter, lint og hele `src/__tests__/quality/` (`check:commit`), encoding/mojibake-tjek (`check:mojibake`), filnavns-casing-tjek (`check:filename-case`) og kontraktstemplet for staged kontrakter (`check:contract-verification -- --staged`). Er `package.json`, `package-lock.json`, `.nvmrc`, `.npmrc` eller `.agents/tools/` staged, kører desuden `check:package-manifest` og/eller `check:tool-isolation`. `check:quality` tager alle eksisterende og nye kvalitetsværn med uden et håndvalgt testudsnit; det erstatter ikke kravet om fuld testsuite ved tværgående ændringer. Hooken printer `HUSKY PRE-COMMIT KØRER`. Omgå den aldrig med `--no-verify`. Fejler den, så ret årsagen i stedet for at springe den over.
- **Pre-push hook.** `.husky/pre-push` kører `check:vulnerabilities`, så en nyligt publiceret advisory fanges før push i stedet for i CI's release-gate. Kun udvikleren pusher, men fejler hooken for ham, rettes det efter [rækkefølgen nedenfor](#afhængigheder-ci-og-release).

## Kvalitetsgate før handoff
Verificér: krav-korrekthed · Zod↔TS-alignment · ingen usikker typing · ingen utilsigtede sideeffekter/datatab · arkitektonisk konsistens med kontrakter.

**Automatisk frem for manuel kontrol.** Så meget som muligt kontrolleres automatisk, også release og deploy. Manuel kontrol bruges kun til helt specifikke enkeltdele og kun med nøjagtige anvisninger om, hvad der skal fremprovokeres, og hvordan.

### Hvornår køres hvilke tjek
Tjekkene har forskellig dækning og pris. Vælg det smalleste tjek der realistisk kan fange fejl i den ændring, du netop har lavet; udvid først når risikofladen kræver det. Kør ikke hele gates rutinemæssigt efter mikro-ændringer, doc-only ændringer eller ren flytning uden adfærdsændring. Fejler et relevant tjek og kan det rettes deterministisk: ret det før handoff. Ellers stop og spørg.

**Grundregel:** Ingen tjek er nødvendige for rene ændringer i dokumentation/procesregler, medmindre ændringen berører scripts, config, genereret output eller en kontrakt der skal verificeres mod kode. For kodeændringer køres tjek efter en sammenhængende delændring, ikke efter hver enkelt hunk.

**Fuld Vitest-suite:** Den kan legitimt tage over ti minutter med coverage. Brug mindst 20 minutters værktøjs-timeout ved `npm run test` eller `npm run test:coverage`; behold processen aktiv og aflæs status løbende frem for at genstarte den uden et afsluttet resultat.

| Tjek | Kommando | Hvornår |
|------|----------|---------|
| **Typecheck (kildekode)** | `npm run typecheck` | Efter en sammenhængende ændring af `.ts/.tsx` i `src/` uden for `__tests__`, når ændringen påvirker typer, imports/exports, props, schemas, hooks, state, domænefunktioner eller delt infrastruktur. Kan springes over ved ren tekst-/kommentarændring, CSS-only ændring, eller mekanisk flytning hvor imports allerede er verificeret af et smallere relevant tjek. |
| **Typecheck (tests)** | `npm run typecheck:test` | Når en testfil er oprettet, ændret eller flyttet, eller når produktionskode har ændret en type/signatur som tests bruger. Tests bruger en separat `tsconfig.test.json`, så `typecheck` alene er ikke nok for testkode. |
| **Typecheck (E2E)** | `npm run typecheck:e2e` | Når en Playwright-test eller `playwright.config.ts` er oprettet, ændret eller flyttet. |
| **Typecheck (build)** | `npm run typecheck:node` | Når en `vite.*.config.ts` er ændret. Konfigurationerne har deres eget projekt (`tsconfig.node.json`). |
| **Lint** | `npm run lint` | Før handoff når der er ændret kode, scripts, config eller tests på en måde der kan give lint-fejl. Kan springes over ved rene dokumentations-, kommentar- eller kontrakttekstændringer. Altid før commit. |
| **Tests** | `npm run test` eller målrettet `npm run test:file -- <sti>` (uden forudgående typecheck; aldrig rå `npx vitest`, som fra Git Bash/VS Code kan indlæse Vitest to gange – se `scripts/run-vitest.mjs`) | Kør målrettede tests for berørte moduler, når adfærd, validering, state-flow, persistence, beregning, parsing, formattering eller schema-regler er ændret. Kør fuld suite før handoff/commit når ændringen rører beregning, validering, save/load, persistence, delt state/infrastruktur, eller når flere områder kan være indirekte påvirket. Kan springes over ved ren refaktor uden adfærdsændring, hvis typecheck/lint dækker risikoen bedre. |
| **Kvalitetsværn** | `npm run check:quality` | Hele `src/__tests__/quality/` køres automatisk gennem `check:commit` før hvert commit. Ved målrettede tests før handoff skal denne samlede kontrol også være grøn efter ændringer af kode, tests eller build-/testopsætning. En fuld Vitest-suite dækker allerede kontrollen. |
| **Browser/E2E** | `npm run test:e2e` eller målrettet `npm run test:e2e -- <sti>` | Når ændringen berører browserafhængig adfærd, brugerrejser, routing, auth, service workers, keyboard/focus, fil-I/O eller synligt UI. Hele banesuiten tager få minutter og kan køres direkte; `npm run test:e2e:full` er den brede efterkontrol og køres kun bevidst. Brug derudover Playwright CLI/MCP til udforskende kontrol, når en fast test ikke alene kan verificere fundet. |
| **Afhængigheder** | `npm run check:dependencies` | Når `package.json`, `package-lock.json` eller `.agents/tools`-manifestet er ændret, og før en release. Kontrollerer også, at ingen to top-level pakker slås om det samme kommandonavn i `node_modules/.bin`. Advisory-delen kan blive rød uden en manifestændring – se [Afhængigheder, CI og release](#afhængigheder-ci-og-release). |
| **Build** | `npm run build` | Kun når en ændring kan påvirke bundling, app-entry, Vite/build-config, dynamiske imports, asset-stier, dependency-opsætning eller generering af distributable output. Ikke rutinemæssigt efter domæne-/UI-ændringer der allerede er dækket af typecheck og relevante tests. |
| **Release-gate** | `npm run verify:release` | `verify:release:core` (alle statiske kontroller, coverage-suiten og begge builds) efterfulgt af `test:e2e`. Køres i CI; lokalt når en ændring rører moduler, loadere eller build-opsætning, som E2E-specs afhænger af. |

**Før handoff:** Rapportér præcist hvilke tjek der er kørt, og hvilke der bevidst er sprunget over med kort begrundelse. For doc-only/procesændringer er det acceptabelt at skrive, at ingen tjek er kørt, fordi ingen kode er ændret.

**Rækkefølge før commit:** `typecheck` (hvis kildekode er rørt) → `typecheck:test` (hvis tests eller testbrugte typer er rørt) → `typecheck:e2e` (hvis Playwright er rørt) → `lint` → relevant testniveau, som fuld `test` og/eller `test:e2e` når tabellen kræver det. Alt relevant skal være grønt, før du committer. En kode-rettelse, der ændrer adfærd, kræver også, at du opdaterer eller tilføjer de tests, der hævder den adfærd (jf. [Tests](#tests)).

## Afhængigheder, CI og release

### Runtime (Node/npm)
- Projektet kører udelukkende på den Node/npm, `package.json` → `engines` erklærer (Node 26, npm fra `packageManager`). En lavere lokal version accepteres aldrig – heller ikke som advarsel; rettelsen er altid at opgradere installationen (`winget upgrade --id OpenJS.NodeJS.LTS --exact`, derefter `npm install --global npm@<packageManager>`).
- Håndhævelsen er lagdelt og fail-closed, beskrevet i `scripts/runtime-requirements.mjs`: `engine-strict` (installation), `devEngines.runtime` (`npm run`/`npm exec`/`npx`), `assertSupportedNode()` i `vite.config.ts` og `playwright.config.ts` (editorens test-udvidelser uden om npm) og `check:runtime` i gaten. `check:package-manifest` holder `devEngines.runtime` lig `engines.node` og `.nvmrc` i overensstemmelse med manifestet.

### Advisories
- **`npm audit` er tidsafhængig, ikke ændringsafhængig.** Den spørger et eksternt advisory-register, som ændrer sig uden at repoet gør det, og `package-lock.json` er samtidig fastfrosset: hverken `npm ci` eller `npm install` flytter en transitiv pakke, der allerede opfylder sin range. Et uændret træ kan derfor gå fra grønt til rødt af sig selv. Derfor kører `.github/workflows/dependency-advisories.yml` `npm run check:dependencies` mod main hver mandag, så et fund lander som vedligeholdelse og ikke som en blokeret udrulning. Advisory-kontrollen forbliver en del af `verify:release:core`; tilsynet flytter kun fundet frem i tid.
- **Registret kan svare «nej tak» i stedet for at svare.** `npm audit` bruger exitkode 1 både for «jeg fandt sårbarheder» og for «advisory-endpointet returnerede en fejl», så et forbigående 503 ville vælte release-gaten. Auditen kaldes derfor altid gennem `npm run check:vulnerabilities` (`scripts/check-vulnerabilities.mjs`), som gentager opslaget med voksende ventetid og kun tolererer det udfald, hvor registret aldrig svarede – med en tydelig advarsel om, at kørslen så IKKE har kontrolleret sårbarhederne. Et ægte fund fejler med det samme og prøver ikke igen. Grænsen er dækket af `src/__tests__/quality/vulnerabilityCheckRetry.test.ts` og må ikke sløres: kald aldrig `npm audit` direkte i en gate.
- **Rækkefølge når auditen er rød.** Find først, hvordan pakken hænger i træet (`npm ls <pakke>`), og hvilken range forælderen kræver:
  1. Tillader forældrens range allerede den rettede version, er `npm update <pakke>` hele rettelsen. Så flytter kun den låste version sig, og opdateringen forsvinder af sig selv, når forælderen selv rykker.
  2. Udelukker forældrens range den rettede version, er en post i `overrides` det rigtige instrument – men den er en varig, manuelt vedligeholdt afvigelse fra træet og skal derfor begrundes i commit-beskeden og på listen nedenfor og fjernes igen, når forælderen har rettet sin range. Afgræns den til forælderen (`"<forælder>": { "<pakke>": "<version>" }`), når kun én forælder låser.
  3. Findes der ingen rettet version, eller kræver rettelsen en major-opdatering af en direkte dependency, er det en godkendelsesgate: forelæg valget frem for at gætte.
- **Aldrig som genvej:** `npm audit fix --force` (den opgraderer direkte dependencies på tværs af major uden vurdering), en hævet `--audit-level`, `--omit=dev` på auditen, eller en `overrides`-post i tilfælde 1. Alle fire gør gaten grøn uden at gøre træet rigtigt.
- Flytter en pakke med install-scripts version, opdateres dens versionspinnede nøgle i `package.json` → `allowScripts` (`check:package-manifest` fanger en forældet nøgle).
- Kør `npm ci` efter en `--package-lock-only`-opdatering. npm opdaterer i det tilfælde både `package-lock.json` og den skjulte `node_modules/.package-lock.json`, men ikke selve filerne på disken – derefter mener `npm install`, at træet er «up to date», mens den gamle version stadig ligger der. En verifikation kørt oven på det træ måler den forkerte version.

### Aktive overrides
Hver post fjernes, når forælderens range tillader den rettede version (`npm ls <pakke>`):
- `minimatch` – forældrene (`eslint`, `@eslint/config-array`, `@typescript-eslint/typescript-estree`, `@stryker-mutator/core`) kræver 10.x, som ikke indeholder rettelsen.
- `qs` – `typed-rest-client` (via Stryker) låser en sårbar version.
- `miniflare` → `ws` – Miniflare (via Wrangler) låser en sårbar version.

### Bevidst fastholdte versioner
Løftes kun, når betingelsen er opfyldt:
- **jsdom 30.x.** jsdom 31 vurderer `:focus-visible` som `:focus` (ingen skelnen mellem mus og tastatur), hvilket ændrer MUI's fokus- og ripple-adfærd i tests. Løftes, når fokusadfærden kan verificeres.
- **TypeScript 6.0.x.** typescript-eslint understøtter kun `<6.1.0`, og AST-værnene bruger compiler-API'et, som ændres i 7. Løftes samlet med lint og AST-harnesset; peer-kontrollen omgås ikke.
- **docx præcis 9.7.1.** Nyere udgaver ændrer Word-goldens (bl.a. `w:val="clear"` og gridbredder i «Løbende ydelser (EET)») og kræver en særskilt vurdering af Word-layoutet.
- **`@playwright/test` præcis 1.64.1.** 1.65 leverer i Firefox `cancel` før `setFiles` i FileChooser-mønstret. Produktets filindlæsning ændres ikke for at skjule driverforskellen.
- **Cloudflares `compatibility_date`** (`wrangler.*.json`) er en adfærdsaftale, ikke en pakkeversion, og løftes ikke automatisk sammen med Wrangler.

### CI og release
- `.github/workflows/ci.yml` kører ved `pull_request` og ved push til `main`. Runneren er pinnet eksplicit (`ubuntu-26.04`, ikke `ubuntu-latest`), npm installeres fra `packageManager` før `npm ci`, og hver ekstern `uses:` har en `@version`; `check:github-actions-runtime` afviser en action, der ikke kører på den understøttede Node.
- **Ét artefakt.** `build` bygger og verificerer det produktionsartefakt, der deployes, og kører en preview-smoke mod netop det build. E2E-matrixen tester præcis det uploadede artefakt – der bygges ikke et separat E2E-build – og omfatter alle lane-projekter og de dedikerede browserprojekter. `verify` kører `verify:release:core` parallelt. `deploy` kræver alle tre og kører kun ved push til `main`.
- Buildverifikationen (`scripts/verify-build-artifacts.mjs`) afviser en `index.html`, der peger på `/src/`, og Wranglers `assets.directory` skal være lig Vites `outDir` for begge builds. Værnene står i `src/__tests__/quality/` (`githubActions*`, `deployAssetDirectoryLiveness`, `releaseGateBuildLiveness`, `verifyBuildArtifacts`).
- **Kun egne domæner.** `workers_dev` og `preview_urls` er slået fra i begge `wrangler.*.json`, så siderne kun kan nås på mineo.dk og minprocesrente.dk og ikke uden om domænernes sikkerhedsregler via `workers.dev`.
- **Delt `public/`.** Mineo og MinProcesrente bygger fra samme `public/`; standalone-buildets efterbehandling (`scripts/cleanup-minprocesrente-public.mjs`) sletter Mineo-specifikke filer og skriver en indekserbar `robots.txt` og `sitemap.xml`. Adskilte asset-mapper er fravalgt; restrisikoen er accepteret.

## Holdning
Udfordr usikre arkitekturantagelser. Optimér for deterministisk adfærd, tillid og klarhed over hastighed. Foretræk eksplicit, auditerbar kode over smarte genveje; undgå skjult state og implicit adfærd. Anvend fail-closed på usikre/ugyldige kritiske data – gæt ikke i stilhed.
