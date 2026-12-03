# AGENTS.md – Testpolitik for Mineo

Dette dokument er den autoritative teststandard for Mineo. Det gælder alle tests under `src/__tests__/` og de
statiske værn i `src/__tests__/quality/`. E2E-konventionerne står i rodens `AGENTS.md`. Ved konflikt gælder
rodens `AGENTS.md`.

---

## 1. Grundprincip

Mineo er trust-kritisk. En test må kun eksistere, hvis den beskytter:

1. **numerisk korrekthed**,
2. **arkitektoniske grænser**,
3. **domæneinvarianter** eller
4. **regression på kendt adfærd**.

Tests, der ikke beskytter én af disse, fjernes. Invariant-dækning er afgørende; en coverage-procent er ikke et mål
i sig selv (§8).

Alle tests skal udføres i en almindelig testkørsel. Vitest kræver mindst én udført assertion pr. test.

---

## 2. Hvornår en test er bevis

En grøn test er ikke evidens i sig selv. En test tæller kun, når:

1. **Den bliver rød ved mindst én realistisk fejl.** Mutér koden eller fixturen og se testen fejle, før du
   stoler på den.
2. **Fixturen kan skelne reglen fra nærliggende forkerte regler.** To mekanismer, der er enige på alle prøvede
   inputs, er utestede. Skal en forrang bevises (fx at et eksplicit hint slår en tekst-heuristik), skal der findes
   en case, hvor de peger hver sin vej.
3. **Den ligger på det rette niveau** – unit, integration, E2E eller statisk værn – dér, hvor fejlen ville vise
   sig.
4. **Den hviler på en synlig virkning.** Synlighed bevises med `toBeVisible()`, ikke med at elementet findes i
   DOM'en.

Desuden:

- **Fravær kræver en modprøve.** En prøve på, at noget ikke sker eller ikke vises, ledsages af en case, der viser,
  at det var muligt (en negativ assertion eller en kontrolgruppe). Ellers er testen grøn af tomhed.
- **En test, der låser en tekst, låser også dens sandhedsværdi.** Kontrollér fixturen mod påstanden i teksten –
  en låst tekst, der siger noget forkert om tallene, er en låst fejl.
- **Ingen betingede assertions** (`if (blocked) expect(...)`). Testen skal bestemme grenen, ikke opdage den.
- **Uafhængigt facit.** Forventede værdier skrives i hånden og typet og afledes aldrig af produktionens helpers,
  defaults (`create*InitialValues`, schema-defaults), satstabeller, maps eller af motorens egen udregning. En
  kontrol, der bruger samme primitiv som motoren, kan ikke fange fejl i den. Input, som den prøvede regel afhænger
  af, skrives eksplicit i testen; en produktionsdefault må kun bære felter, der er irrelevante for reglen.
- **Validatortests** hævder præcis feltsti, besked og severity – ikke kun `success === false`.
- **Floating point** kontrolleres med en snæver, eksplicit tolerance.
- Et transformationsfacit beviser ikke kildens proveniens, og et data-fingerprint viser kun ændring fra baseline,
  ikke korrekthed.

---

## 3. Hvad der skal testes

### 3.1 Beregningslogik (absolut kritisk)

Engines, afledte værdier, periodisering, renter, regulering, TAF, varigt mén, årsløn og policy-filer, der styrer
flow.

Krav: konkrete, håndregnede taleksempler (ikke relative assertions), edge cases, grænseværdier, negative tal, 0,
store tal, DST-kryds hvor relevant og en eksplicit regressionstest ved bugfix.

Forbud: mocking af beregningsfunktioner; snapshots som eneste bevis for taloutput (§7).

### 3.2 Dato- og dagtælling (absolut kritisk)

`utcDayMath`, `isoDateHelpers`, `dateUtils` og brandede ISO-datoer. Krav: samme dag, én dags forskel,
månedsskifte, årsskifte, DST-start (marts) og DST-slut (oktober). Alle dagtællingsfunktioner har en DST-eksplicit
test.

### 3.3 Validering (absolut kritisk)

Zod-schemas, form- og række-validatorer. Krav: både gyldigt og ugyldigt input, grænseværdier, fejlstruktur
(§2) og at parsing ikke muterer input. Forbud: `as any` og `@ts-ignore`.

### 3.4 Persistens (absolut kritisk)

Save/load, serialisering, deserialisering, sanitering, migration og sessionStorage-synk. Krav: round-trip
(save → load → deep compare), fail-closed ved korrupt data, manglende og ukendte felter, ingen tavs fallback.

### 3.5 Utilities

Parsing, formattering, afrunding og numeriske helpers. Krav: `NaN`, `Infinity`, `-0`, tom streng, ugyldigt input og
dansk talformat, hvor det er relevant. Ingen trivielle tests.

### 3.6 UI-adfærd (begrænset)

Kun commit-kontrakt, draft/commit-semantik, tastaturnavigation og fokuskontrakter. Test adfærd, ikke
implementeringsdetaljer, og test ikke interne hooks via mocks.

### 3.7 Værdiklasser ved en ny beregning eller ny inputflade

Find klassificeringsstederne mekanisk i den ændrede kæde: `<= 0`, `continue`, `filter`, `?? 0`/`|| 0`,
`Math.max(0, …)`, division, afrunding og visning. Afgør for hvert sted, hvilke værdiklasser der kan nå dertil fra
et felt – fortegn, nul, tom, under mindste enhed, grænse og datoklasser (omvendt, én dag, årsskifte, uden for
perioden, overlap) – og hvad der sker. «Ikke nåbar» kræver en navngiven grænse. Tavs udeladelse eller ændring af
en tilladt værdi er et fund; ændrer det et tal, forelægges det udvikleren.

### 3.8 DEV og produktion

Moduler, der kaster under `import.meta.env.DEV` men falder tilbage i produktion, testes i begge tilstande
(`vi.stubEnv('DEV', false)` for produktionsgrenen).

---

## 4. Arkitekturværn

Værnene ligger i `src/__tests__/quality/`. De må læse kildefiler og fejle ved mønsterbrud.

### 4.1 Ét harness, ikke én walker pr. regel

Grænseregler hører i regelmanifestet under `src/__tests__/quality/architecture/` (`architectureRules.ts` og
`rules/`), ikke i en ny håndskrevet scanner. En regel med sit eget filglob får også sit eget liveness-gulv ved siden
af harnessets – og så gælder harnessets dækning ikke længere for den. Registret har en eksplicit forventningsliste
over regel-ID'er (`EXPECTED_ARCHITECTURE_RULE_IDS`) og en AST-søgning efter eksporterede regler, der ikke er
registreret.

### 4.2 Et værn skal kunne fejle

§2 gælder fuldt ud for værn. Derudover:

- **Målet skal stadig findes.** Et værn, der scanner et tomt sæt, er grønt af tomhed – den hyppigste fejlklasse:
  værnet overlever den kode, det bevogtede. Mutér mod den levende kilde, ikke kun mod syntetiske strenge, og lad
  reglen bære et mål (`liveTarget`), som harnesset efterprøver stadig findes.
- **Alle importformer fanges:** default, namespace, side-effect, `require`, `import =`, dynamisk `import()` og
  wildcard-re-export. Hver form har en negativ case.
- **Rå storage-adgang fanges også i bracket-form** (`globalThis["localStorage"]`).
- **Mål et kald, ikke et navn.** En `hasIdentifier`-probe forbliver sand ved en alias-import
  (`import { x as y }`), fordi navnet stadig står i import-clausen.
- **Strukturelle spørgsmål kræver AST.** Et linjefilter kan hverken se arvet `describe.skip` eller skelne kode fra
  kommentar og tvinger enten falske fund igennem eller en filundtagelse, der gør værnet tavst. Kun værn, der netop
  måler prosa, læser kommentarer (`sourceComments.ts`).
- **Liveness:** et bart testfilnavn holder ikke en produktionsreference i live, og symboler i kommentarer eller
  strenge tæller ikke som brug.

### 4.3 Kan grænsen udtrykkes i typesystemet, så gør det

En typegrænse slår en AST-regel, fordi den også lukker de indirekte veje. `safeSessionStorage`s brandede
`ManifestStorageKey` afviser en ikke-manifesteret nøgle i compileren – også når den kommer ind som en variabel, hvor
en AST-regel er blind. Brandede typer har dog et loft: `{} as Brand` kompilerer, så en smal AST-regel lukker
assertion-hullet. Stærkest er at fjerne kapabiliteten: kan et felt tages ud af en context eller en metode ud af en
eksporteret type, er der ingen regel tilbage at overtræde. En pro forma-regel oven på en compiler-håndhævet
invariant tilføjer ingen dækning.

### 4.4 Værn mod ansvaret, ikke kun mod navnet

En regel, der opremser historiske fil- og symbolnavne, værner mod det, vi kom fra, ikke mod det ansvar, de havde.
En ny fil, der genopfinder samme parallelle model under et andet navn, passerer. Navnelister supplerer en
ansvarsbaseret grænse; de erstatter den ikke.

---

## 5. Struktur og kørsel

- Alle tests ligger i `src/__tests__/`, og mappestrukturen spejler kildekoden. Ingen tests i produktionsmapper.
- Én testfil pr. kildefil som udgangspunkt. Filnavn: `<modul>.test.ts(x)`, evt. med et aspekt
  (`<modul>.integration.test.tsx`, `<emne>Independent.test.ts`, `.golden.test.ts`).
- Mindst ét top-level `describe('<modul-eller-funktion>')` pr. fil. Testnavne beskriver invarianten, ikke
  omlægningen eller sagen, testen blev skrevet under (`testNamingConvention.test.ts`).
- Standardmiljøet er Node. Tests, der skal bruge DOM, vælger `// @vitest-environment jsdom`.
- Kør altid via npm-scripts (`npm run test:file -- <sti>`, `npm test`, `npm run test:coverage`), aldrig rå
  `npx vitest`: `scripts/run-vitest.mjs` normaliserer drevbogstavet, så Vitest ikke indlæses to gange, og
  `src/test/setup.ts` fejler ved en dubleret modulgraf.
- `src/test/setup.ts` gør en React-`act`-advarsel til en fejl og forbyder, at en test skriver en PDF- eller
  Word-fil til disk – assertér på bytes i hukommelsen.

---

## 6. Assertions, mocking og isolation

### 6.1 Assertions

Tilladt: konkrete numeriske assertions, deep equality ved strukturer og eksplicit fejlverifikation.

Forbudt: `toBeGreaterThan(0)`, hvor et konkret tal kendes; test af interne funktionskald; meningsløse assertions;
timing-afhængige tests; forsinket `waitFor` uden deterministisk årsag.

### 6.2 Mocking

Mock kun systemgrænser: sessionStorage, localStorage, File API, IndexedDB og `crypto.subtle`. Mock aldrig
domænelogik, beregningsfunktioner eller afledte beregnere. Hooks testes med rigtige providers. Brug `userEvent`
frem for `fireEvent`.

Platformscases for IndexedDB og File API ligger i egne testfiler adskilt fra hook- og orkestreringstests, så en
mock i en hooktest ikke bliver falsk platformsbevis.

### 6.3 Isolation

En test er deterministisk og isoleret, deler ikke mutable state og afhænger hverken af runtime-tidszone eller
systemtid (mock uret, hvis nødvendigt). Fixtures bruger `structuredClone` og brandede ISO-helpers.

En test, der midlertidigt ændrer delte satstabeller, bekendtgørelsestabeller eller katalogdata for at nå en
fail-closed-gren, gendanner dem i `finally` – også når assertionen fejler.

---

## 7. Snapshots og golden masters

Et snapshot eller en golden-hash viser kun ændring fra en baseline, ikke korrekthed. De bruges som
karakteriseringsnet om en refaktorering eller kanalparitet og står altid ved siden af eksplicitte, håndregnede
assertions – aldrig som eneste bevis for et beregnet tal.

Opdatering af et snapshot eller en golden-hash kræver et dump før og efter, der beviser, at kun de tilsigtede felter
er ændret, og at intet beløb har flyttet sig. Hashen gøres platformsuafhængig (sortering på kodeenheder, ikke
`localeCompare`).

---

## 8. Coverage og mutationstest

### 8.1 Coverage

- V8-coverage (`npm run test:coverage`) måler kun `src/domain`, `src/utils`, `src/hooks`, `src/rowDrafts` og
  `src/contexts` (`vite.config.ts`). Øvrige mapper dækkes på andre testniveauer.
- Tærskler ændres aldrig for at få gaten grøn.
- En uopnåelig defensiv gren er et designspørgsmål og tvinges ikke dækket. Er en reservegren maskeret af en gate
  højere oppe, testes den synlige gate.

### 8.2 Mutationstest

- **Opsætning:** Stryker kører med core command-runneren, en eksplicit Vitest-kommando via
  `scripts/run-vitest.mjs`, `coverageAnalysis: off`, én worker og modulvis mutation (`npm run test:mutation`,
  `stryker.config.json`; låst af `strykerCommandRunnerConfig.test.ts`). `@stryker-mutator/vitest-runner` er fravalgt,
  fordi den dræbte 0 af 58 åbenlyse mutanter trods en grøn dry-run; valget revurderes ved en ny
  Stryker/Vitest-kombination. En runner er først kvalificeret, når en bevidst svækket test giver overlevende
  mutanter. Store motorer (EET) muteres i udsnit.
- **Prioritering:** ren, trust-kritisk TypeScript først – engines, afrunding, dato og satser – derefter schemas og
  validatorer, så persistens. React-komponenter muteres kun selektivt og med begrundelse.
- **Triage:** hver overlever får en konkret afgørelse: manglende test, ækvivalent, utilgængelig vej, runnerfejl
  eller bevidst undtagelse. Ækvivalens kræver en algebraisk, type- eller kontraktmæssig begrundelse for, at intet
  repræsentabelt input kan skelne mutanten fra originalen. Timeout og compiler- eller runnerfejl tæller ikke som
  dræbt. Der skrives ingen produktionskode alene for mutatorens skyld, og der sættes ingen global score uden analyse.

---

## 9. Regression og vedligeholdelse

- Ved enhver bugfix skrives først en fejlende test, derefter rettes koden. Testen må ikke fjernes.
- Slipper en regression forbi et værn, styrkes værnet.
- Nye features, beregningsregler, persisterede felter og brugerrejser lander kun med en testplan.
- Ændrede kritiske, rene moduler får selektiv mutationstest.
- Efter en væsentlig arkitekturændring, en ny persistensversion, en ny beregningsfamilie eller en opgradering af
  browser eller toolchain gennemgås testdækningen for det berørte område.

En testfil er først færdig, når alle offentlige funktioner, edge cases, DST (hvor relevant) og failure paths er
dækket uden overflødig mocking og uden type-omgåelser.

---

## 10. Det vi ikke tester

CSS, pixel-rendering, interne React-state-overgange, implementeringsdetaljer og coverage for coverage'ens skyld.

---

## 11. Kontraktreference

Tests for komponentadfærd verificerer kontrakterne i `src/contracts/` – især `form-contract.md`,
`input-field-behavior-contract.md`, `keyboard-navigation.md`, `mineo-field-pattern.md`, `date-contract.md` og
`domain-boundary-contract.md`. Verificerer en test en kontraktinvariant, refererer den til kontrakten i en
kommentar. Koblingen kontrakt → påkrævede testfiler står i `COVERAGE_MATRIX` i `contractCoverageMatrix.test.ts`;
omdøbes eller slettes en af testfilerne, opdateres matrixen.

---

## 12. Kendte huller

- Den fulde EET-kæde engine → snapshot → UI → dokument er ikke dækket for alle kombinationer; delene er testet hver
  for sig.
- Coverage instrumenterer ikke `inputCore`, `persistence`, `document`, `pdf`, `docx`, `schemas`, `validators`,
  `data` og `components`; deres dækning hviler på de øvrige testniveauer uden en målt grænse.
- Mutationstest omfatter kun `src/domain/money/money.ts` og kører ikke i CI. EET har ingen afsluttet
  mutationsscore.
- Styresystemets filtilknytning (dobbeltklik på en `.eo`-fil) og browserens egne filvælgerdialoger kan ikke drives
  automatisk. E2E-testene begynder ved `launchQueue`-consumeren (`e2e/pwa-file-open.spec.ts`) og erstatter
  `showOpenFilePicker`/`showSaveFilePicker` med stubbe.
