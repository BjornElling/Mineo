# Oprydning til version 1.0 – arbejdsdokument

Midlertidigt styringsdokument for oprydningen. Hele mappen `docs/oprydning-1.0/` slettes i den sidste commit,
når tjeklisten er afkrydset. **Genoptag altid herfra:** læs §1–§3, tag det næste ikke-afkrydsede arbejdsstykke i
§4, og opdatér dette dokument og commit ved stykkets afslutning.

## 1. Opdrag (udvikleren, 2026-11-25)

Programmet er funktionelt færdigt; fremover kommer kun fejlrettelser og afgrænsede forbedringer.

1. Al procestekst (forløbsbeskrivelser, auditspor, reviewrapporter, statusfiler) skal væk. Det, der har varig
   værdi, skrives ind i de organiserede dokumenter, hvor det hører hjemme.
2. Alle kontrakter og al dokumentation efterprøves mod programmets faktiske adfærd. Forældet viden rettes eller
   slettes. Når arbejdet er færdigt, er alle tilbageværende dokumenter bevidste og velstrukturerede.
3. Kodekommentarer og anden tekst ryddes for historik på samme måde.
4. Versionen sættes til 1.0, og arbejdet afsluttes med commit.

**Arbejdsform (udvikleren, 2026-11-26):** Arbejdet deles i mindre bidder. Hvert arbejdsstykke i §4 afsluttes
med opdatering af dette dokument og en commit, før det næste påbegyndes. Start højst 3–4 subagenter ad gangen:
13 samtidige agenter opbrugte 5-timers-kvoten tre gange og efterlod halvfærdigt arbejde.

**Token-økonomi (2026-12-01):** En agents forbrug er domineret af, at hele konteksten læses igen ved hver tur;
G2–G4 nåede 216–262 ture og 350–390k kontekst. Derfor:
- højst 2–4 dokumenter (ca. 60–80 KB) pr. agent – to små agenter bruger mindre end én stor og arbejder i kortere
  kontekst;
- agenterne læser kun deres egne punkter i `restliste.md`, ikke alle udtræk;
- agenterne forbliver `general-purpose` på hovedmodellen: efterprøvning mod koden og ordrette citater kræver det.

**Fund rettes straks (udvikleren, 2026-11-26):** Hovedagenten har ansvaret for, at ethvert fund – fra fundfilerne
og fra eget arbejde – behandles i det arbejdsstykke, hvor det opstår, og ikke udskydes til senere stykker.
- Egentlige fejl (forældede kommentarer, døde markører, manglende tests, kode der strider mod en klar afgørelse uden
  at ændre det, brugeren ser) retter hovedagenten selv.
- Er noget uklart, eller vil rettelsen ændre UI/UX eller beregningslogik, forelægges det udvikleren straks med en
  anbefaling. Svaret skrives ind i den kontrakt, der ejer emnet, og rettelsen gennemføres i samme stykke.
- §5 rummer kun det, der venter på udviklerens svar; et stykke er først afsluttet, når dets fund er lukket.

## 2. Regler

**Varigt indhold** – det, en fremtidig udvikler eller programmeringsassistent skal vide for at ændre programmet
korrekt:
- normative regler for adfærd, beregning, persistens og UI → `src/contracts/`;
- udviklerens afgørelser om UI/UX og beregning, især afviste ønsker og bevidste særtilfælde, så de ikke
  genåbnes → den kontrakt, der ejer emnet;
- arkitektur og begrundelser for ikke-indlysende valg → `docs/architecture/` eller ved koden;
- domæneviden og fagregler → `docs/domain/`;
- faste arbejdsinstrukser → `docs/vejledninger/`, `AGENTS.md`, `src/__tests__/AGENTS.md`.

**Ikke varigt:** hvornår noget skete, hvem der fandt det, fund-ID'er (`BB-`, `BF-`, `NY-`, `M-`, `TD-`, `OBS-`,
`R1-F04` …), reviewforløb, «tidligere var …»-fortællinger, optællinger af hvad et værn fandt, statuslinjer.
Git-historikken bevarer det.

**Tekstform:** nutid; hvad der gælder og hvorfor («ellers kan …»). Dansk efter `AGENTS.md` §Sprogpolitik;
en-dash ` – ` som tankestreg.

**Detaljerede regler:** `kommentar-regler.md` (kodekommentarer og testtitler) og `kontrakt-regler.md`
(kontrakter og docs) i denne mappe. Begge er skrevet som subagent-instrukser og kan gives videre uændret.

**Faldgruber, der er sket:**
- Regex-rensning af `«BB-123 – titel»` skar en tankestreg midt over og efterlod ugyldig UTF-8. Kør altid
  `npm run check:mojibake` efter mekanisk rensning.
- Subagenter overskrev hinandens hjælpescripts i en fælles scratchpad. Giv hver agent sin egen mappe.
- Husky kræver, at en staged kontrakt har `**Senest verificeret mod kode:**` = dagens dato.

## 3. Materiale i denne mappe

| Fil | Indhold |
|---|---|
| `udtraek-1` … `udtraek-7` | Varigt indhold udtrukket af procesdokumenterne, før de slettes. Afsnit A = udviklerafgørelser, der mangler i kontrakterne; B = varige regler; C = åbne punkter. Hvert punkt har et foreslået hjem. |
| `restliste.md` | De udtrækspunkter, G1–G5 ikke har behandlet, fordelt på G6, G7 og arbejdsstykke 6. Agenterne læser kun deres egne punkter i udtrækkene. |
| `kommentar-regler.md`, `kontrakt-regler.md` | Instrukser til kommentarfasen (afsluttet) og dokumentfasen. |
| `fund-<gruppe>.md` | Skrives af dokumentfasen: behandlede rapportpunkter og konflikter, der skal forelægges. |

Må IKKE indarbejdes: den gamle afvisning af «Handlingen kan ikke fortrydes» – `critical-action-contract.md` §8
kræver linjen.

## 4. Tjekliste

### Afsluttet (commit «Oprydning til 1.0, del 1»)
- [x] Inventar, plan og regler.
- [x] Version 1.0.0 i `package.json`/`package-lock.json`. Udvikleren valgte visningen
      «Aktuel version: 1.0 (2026.11.1234.9c0b359)» på «Om Mineo» og siden for ikke-understøttede enheder:
      `VITE_APP_RELEASE` (fra `scripts/generate-build-info.mjs`) → `BUILD_INFO.release` → `DISPLAY_VERSION` i
      `src/config/buildInfo.ts`. Byggenummeret (`VERSION`) er uændret i fejlrapport, `.eo`-metadata og
      opdateringskontrol.
- [x] Udtræk af varigt indhold fra alle procesdokumenter (`udtraek-1` … `udtraek-7`).
- [x] ID-navngivne testfiler omdøbt (`td019*`, `td020*`, `*Brugerblik12x*`, `e2e/td-NNN-*`, `e2e/ui-0NN-*`,
      `e2e/calc-0NN-*`); Playwright-projektet hedder nu `firefox-fallback-filvaelger`.
- [x] Kommentarer og testtitler renset i: `src/domain/**`, `src/data/`, `src/validators/`, `src/schemas/`,
      `src/persistence/`, `src/settings/`, `src/config/`, `src/inputCore/`, `src/components/`, hele
      `src/__tests__/domain/`, størstedelen af resten af `src/__tests__/`, `e2e/`, `scripts/`, `.github/`, `.husky/`,
      config-filer.

### Afsluttet (commit «Oprydning til 1.0, del 2»)
- [x] Resten af kommentaroprydningen: `src/document/**`, `src/{styles,types,utils,hooks,apps,auth,contexts,pdf,docx,test}`,
      `src/__tests__/{utils,quality,components}`, assertion-beskeder i e2e/tests; `skjulteFelterRelevans12i.test.ts`
      → `loenindkomstSkjulteFelter.test.ts`. Tilbageværende ID-træf er testdata (journalnumre) eller værnenes
      egne mønstre/undtagelser. «§10 acceptkriterie 27» rettet til `input-architecture.md` §5.
- [x] `check:mojibake`, alle typechecks, `lint` og `src/__tests__/quality` grønne.
- Overført til arbejdsstykke 6: 13 kodekommentarer i `src/__tests__/quality/**`, `slimInputStore.ts` og
  `documentGatePreflightParity.test.ts` henviser til Claude-memory med `[[project_…]]`/`[[feedback_…]]`
  (`git grep -n "\[\[project_\|\[\[feedback_"`). Memory er ikke en del af repoet: skriv begrundelsen ind eller
  henvis til et bevaret dokument, før memoryen ryddes.

### Afsluttet (commit «Oprydning til 1.0, del 2b»)
- [x] Henvisninger til det slettede designdokuments nummerering omnummereret til `input-architecture.md`
      (§3→§2, §6→§3, §7→§4, §10→§5, §11→§6; gammel «§3.2a» → §2.2); henvisninger til migrationsplan/review
      fjernet med begrundelsen bevaret. Bare §-henvisninger, der reelt pegede på en kontrakt, har fået
      kontraktnavnet (fx `form-contract.md` §7.5, `schema-evolution.md` §3.1a, `persistence-contract.md` §11,
      `document-output-contract.md` §A5.1). «nu»/«tidligere»-historik omskrevet til nutid; ledger-headerne
      beskriver varige coverage-registre. Tilbageværende træf er navngivne kontrakter, testforløbstrin
      («Fase 1/2») og værnenes egne mønstre.
- [x] `check:mojibake`, alle typechecks, `lint`, `src/__tests__/{quality,inputCore,persistence}` grønne.

### Arbejdsstykke 3 – Kontrakter, gruppe G1–G2 (stort)
Instruks: `kontrakt-regler.md`. Én agent pr. gruppe, højst to ad gangen.
- [x] G1: `input-field-behavior-contract.md`, `mineo-field-pattern.md`, `form-contract.md`, `keyboard-navigation.md`.
      Fundfil `fund-G1.md`: alle fund lukket (fire forelagt og afgjort, resten rettet); seks udtrækspunkter
      overladt til G2–G5 (står i fundfilens (a) – G2–G5 skal tage dem).
- [x] G2: `eo-snapshot-contract.md`, `eet-snapshot-contract.md`, `forsoergertab-snapshot-contract.md`,
      `snapshot-contract.md`, `indskudte-loentillaeg-contract.md`, `feriepenge-begreber-contract.md`.
      Fundfiler `fund-G2a.md` (EOS) og `fund-G2b.md` (de fem øvrige): alle fund lukket (tre forelagt og afgjort,
      resten rettet). G7-noter i `fund-G2b.md` (indledningen): udtraek-2/A29 er forældet; `forsoergertab-beregning.md`
      §5.3 står stadig åben.
- [x] Gennemse fundfilerne; flyt konflikter til §5; commit.

### Arbejdsstykke 4 – Kontrakter, gruppe G3–G5
- [x] G3: `document-output-contract.md`, `document-format-contract.md`, `critical-action-contract.md`,
      `error-contract.md`, `amount-contract.md`, `date-contract.md`. Fundfil `fund-G3.md`: alle fund lukket (to
      forelagt og afgjort, resten rettet).
- [x] G4: `persistence-contract.md`, `schema-evolution.md`, `app-settings.md`, `undo-redo-contract.md`,
      `calculation-data-contract.md`, `domain-boundary-contract.md`, `periodisering-contract.md`. Fundfil
      `fund-G4.md`: alle fund lukket. Overladt til arbejdsstykke 6: udtraek-6/C3, C4, C8; udtraek-6/B5's testmetodik
      → `src/__tests__/AGENTS.md`.
- [x] G5: `app-shell-contract.md` (inkl. versionsvisningen), `auth-gate-contract.md`, `page-component-contract.md`,
      `aarsloen-contract.md`, `satser-contract.md`, `varigemen-contract.md`, `renteberegning-contract.md`,
      `contract-template.md`, `contract-topology.json`. Fundfil `fund-G5.md`: alle fund lukket (tre forelagt og
      afgjort). Til arbejdsstykke 6: `AGENTS.md`-hierarkiet mangler `input-field-behavior-contract.md` og
      `feriepenge-begreber-contract.md` blandt de tværgående kontrakter.
- [x] Gennemse fundfilerne; flyt konflikter til §5; commit.

### Arbejdsstykke 5 – Arkitektur- og domænedokumenter
Instruks: `kontrakt-regler.md` (gælder også for `docs/`; stempel kun på `src/contracts/`). Punkter: `restliste.md`
(G6- og G7-tabellen; hver agent tager rækkerne, hvis hjem er dens dokumenter). Højst tre agenter ad gangen.
- [x] G6a: `input-architecture.md` (omskrevet til beskrivelse; §5 uændret), `contract-topology-procedure.md`,
      `auth-gate-architecture.md`, `undo-redo-architecture.md`. Fundfil `fund-G6a.md`: alle fund lukket.
- [x] G6b: `calculation-architecture.md`, `date-interval-performance-architecture.md`,
      `document-output-architecture.md`, `eo-clamping-pipeline-architecture.md`, `eo-row-evaluation-architecture.md`.
      Fundfil `fund-G6b.md`: alle fund lukket; build-asset-delen af 7/B9 og EET-kæden fra 6/C5 er føjet til
      restlistens stykke 6-tabeller.
- [x] G7a: `docs/domain/eet/{differencekrav,fejlkatalog,loebende-eet,kapitaliseret-eet}.md`. Fundfil `fund-G7a.md`:
      alle fund lukket (fejlkataloget omskrevet; død navigationspost og forældede kommentarer rettet).
- [x] G7b: `docs/domain/eet/{eal-beregning,mer-erstatning-pensionsalder,under-to-aar-til-fp}.md`,
      `forsoergertab-beregning.md`. Fundfil `fund-G7b.md`: alle fund lukket (ét forelagt og afgjort – se §5).
- [x] G7c: `docs/domain/taf/*.md`, `sygeferiegodtgoerelse.md`. Fundfil `fund-G7c.md`: alle fund lukket (to forelagt
      og afgjort – se §5).
- [x] G7d: `renter.md`, `varige-men.md`; `docs/tilfoej-*.md` → `docs/vejledninger/`; `docs/implementation/README.md`
      indeholder kun reglen. Fundfil `fund-G7d.md`: alle fund lukket.
- [x] Gennemse fundfilerne; flyt konflikter til §5; commit.

### Efter oprydningen (ikke en del af 1.0-oprydningen)
- [x] Kontrolfanerne afviklet. Beregning har CSV-download af dagsgrundlaget. Se `eo-snapshot-contract.md` §6.

### Arbejdsstykke 6 – Topniveau, skills og sletning
- [x] `AGENTS.md`, `CLAUDE.md`, `README.md`, `src/__tests__/AGENTS.md` efterprøvet og renset; restlistens tabeller
      for `AGENTS.md` og `src/__tests__/AGENTS.md` indarbejdet (inkl. 6/C5-delen, C6, C7, C9 som kendte huller);
      memory-henvisninger i kommentarer erstattet. Fundfiler `fund-S6a.md`, `fund-S6b.md`: alle fund lukket (mandatet
      forelagt og afgjort – se §5; produktionsgrenene i `tableValidationCommon`, `offentligeYdelserTableValidation` og
      `indtaegtPerioder` har fået tests). Til fuld gate: lokal `node_modules` har `minimatch` 11.0.5 mod lockfilens
      11.0.10 – kør `npm ci` først.
- [x] Skills (`.claude/skills/brugerblik`, `.claude/skills/fix-it`, `.agents/skills/jette-interaktionsaudit`,
      `.agents/skills/playwright-cli`): Brugerblik og Jette har reglen om midlertidigt arbejdsmateriale (afgørelser
      → ejerkontrakten, mappen slettes ved rundens/auditens afslutning; fund-ID'er er arbejdsnøgler); Brugerblik
      læser tidligere afgørelser i kontrakterne i stedet for `docs/brugerfund-der-skal-rettes.md` og gamle
      rapporter; fladelisten uden kontrolfanerne og fund-ID'er; 2/B8 som prøvekatalogets B8; fix-it skriver
      udviklerens svar ind i ejerkontrakten; Jettes lease-script uden den gamle `test-results`-placering;
      playwright-cli-skillen siger, hvordan værktøjet kaldes i Mineo. Restlistens skills-tabel er dermed lukket.
- [x] Åbne C-punkter efterprøvet mod koden. Fundfiler `fund-S6c.md` (persistens/platform), `fund-S6d.md`
      (beregning/EET), `fund-S6e.md` (UI/dokument): fejl rettet med tests (sygedagpenge-hjælperens datoer,
      browserafvisninger uden teknisk alarm, manglende 2024-sats i differencekravet, PDF-label mod lang højretekst,
      død «Ja (sidste værdi …)»-tekst), kendte huller skrevet ind (CD §5 proveniens, `src/__tests__/AGENTS.md` §12,
      AS §4), ny AST-regel `a11y/bare-text-button-focus-surface`. `date-contract.md:37` rettet (liveness-værnet).
      Tre forelæggelser afgjort og gennemført (se §5).
- [x] Slettet `docs/review/`, `docs/testing/`, `docs/brugerfund-der-skal-rettes.md`,
      `docs/dependency-update-2026-11-07.md`; `udtraek-6` var komplet. Ingen henvisninger tilbage; skillsenes
      arbejdsmapper under `docs/testing/` oprettes af skillsene selv ved næste runde.
- [x] `docs/README.md` skrevet (struktur og vedligeholdelsesregler); henvist fra `AGENTS.md` §Normative kontrakter.
- [x] Claude-memory: proces-/statusminder og minder, som repoet allerede bærer, slettet (18 → 8); de øvrige renset
      for historik og fund-ID'er. To afgørelser, der kun stod i memory, er skrevet ind: EET gengiver ikke faste
      beregningsregler (EETS §4.4), og Reguleringsværdier viser basisrækken (EOS §1). To testtitler renset for ID'er.
- [x] Fuld gate efter `npm ci`: `typecheck`, `typecheck:test`, `typecheck:e2e`, `typecheck:node`, `lint`,
      `check:contract-verification`, `check:mojibake` og fuld `npm run test` (1034 filer, 11396 tests) grønne.
- [ ] Forelæg §5 for udvikleren; slet `docs/oprydning-1.0/`; afsluttende commit.

## 5. Forhold, der skal forelægges udvikleren

(Udfyldes fra fundfilerne: steder hvor koden strider mod en dokumenteret afgørelse om UI/UX eller beregning, og
åbne punkter fra udtrækkenes afsnit C.)

Afklaret (behandl ikke igen):
- `udtraek-3` C1: 16. juni 2011-grænsen gælder også erhvervssygdomme og læser anmeldelsesdatoen (bekræftet af
  udvikleren). Skrevet ind i `docs/domain/taf/tabt-arbejdsfortjeneste.md` §Periodeafgrænsning,
  `docs/domain/eet/differencekrav.md` og `loebende-eet.md`; koden læser allerede `stamdata.skadedato`.
  Kontraktfasen skal skrive «skade-/anmeldelsesdato» i `eo-snapshot-contract.md` ved 2011-reglen.
- `udtraek-1` C1 (BB-109/BB-110): ingen modstrid. Udviklerens afgørelser er de gældende, og koden følger dem
  (0 %-sats udelades, 0 kr. i tabellen bevares, tomt antal ferie-/SH-dage trykkes som 0); låst af
  `aarsloenDocumentIndependent.test.ts`. M-13/M-19 var generelle mønstre, som afgørelserne undtager. Kontraktfasen
  (G5) skriver `udtraek-2` A5–A7 ind i `aarsloen-contract.md`.
- G1 (2026-11-26), gennemført og skrevet ind i kontrakterne: dagfelter med loft 366 tager tre cifre (IFB §2.8);
  procentfelter med decimaler viser `0,00` også på formularer (FC §8.1); fejlboksen tager kun en Escape, som intet
  andet har brugt, og lukkeknappen står uden for Tab-ringen (KN §Escape); toggles med et spørgsmål som tekst
  beholder et kort navn i Inspektion og fejltekster (MFP §Lag A).
- G2 (2026-11-27), skrevet ind og gennemført: kontrolfanernes afvikling skrives ind i EOS §6 og udføres som et
  selvstændigt stykke efter 1.0; særligt ferietillæg har ingen plan (AGENTS.md, ILT §6, satser i TAF-domænedokumentet,
  memory slettet); angivet løns skjulte feriesats læses ikke (EOS §15).
- G3–G5 (2026-12-01), skrevet ind og gennemført: fejlbeskeder bruger fulde feltnavne, korte kun hvor det fulde navn
  gør sætningen for tung (EC §3; Kap.-felterne på Erhvervsevnetab har fået fulde labels); citerede skærmnavne i
  beskeder står i enkelte apostroffer (EC §3); méngrad 1–4 er en gul advarsel, ikke en rød fejl (VM §2.5–2.8);
  Årsløn viser «Beregnet årsløn: …» ved et helt år med omregning (ÅL §2d); Om-siden siger, at programmet er
  færdigudviklet og vedligeholdes.
- G6–G7 (2026-12-01), skrevet ind og gennemført: forsørgertabets løbende ydelser regnes til og med dagen før
  beregningsdatoen (FTS §4A; tests og orakler regnet om); TAF-fradraget for sygeferiegodtgørelse er skadelidtes
  tekniske krav mod arbejdsgiveren, uanset udbetaling (TAF-domænedokumentet); SFGG-ophørslinjernes ordlyd er låst
  (DOC §A11 pkt. 11).
- Stykke 6 (2026-12-02), skrevet ind: kodemandatet gælder uændret i vedligeholdsfasen, også for omlægninger uden en
  konkret fejl som anledning (AGENTS.md §Mandat).
- Stykke 6, C-punkter (2026-12-02), skrevet ind og gennemført: Gem til en fil uden `.eo`-endelse er en forventet
  filfejl uden teknisk alarm, med teksten «Filen skal have endelsen .eo. Prøv Gem igen, og behold .eo i filnavnet.»
  (PC §5, EC); sygedagpengesatsen 2005 er 88,30 kr./time (`sygedagpengeRates.ts`, CD §5); PDF-brødtekst holder
  mindst to linjer af et afsnit på hver side, og afsnit på højst tre linjer flyttes samlet (DOC §B4.1).
