# Skema-evolution og load-kompatibilitet – Mineo

**Status:** Normativ kontrakt
**Type:** Tværgående kontrakt
**Senest verificeret mod kode:** 2026-12-23
**Formål:** At fastlægge ufravigelige regler og EO-tjekliste for tilføjelse af nye felter til persisterede skemaer, så eksisterende `.eo`-filer fortsat kan indlæses, og ny funktionalitet kobles korrekt til alle relevante led.

---

## Grundregel

Dette dokument har to niveauer:

1. Generelle load-/schema-regler, som gælder alle persisted sektioner.
2. En konkret EO-tjekliste, fordi EO er det mest detaljerede domæne.

Tværgående save/load-regler er normativt samlet i `src/contracts/persistence-contract.md`.

`FILE_FORMAT_VERSION` og `PERSISTED_DATA_VERSION` er forskellige versionsbegreber, jf. `persistence-contract.md` §9. Denne kontrakt ejer reglerne for persisted sektionsschemas, kildeversions-resolution, migration og load-sanitization.

Load-mekanismen kører den fælles kæde pr. sektion: null-normalisering, eksakt versions-/aliasmigrering,
sanitization og derefter `schema.safeParse(data)`. Et ugyldigt bladfelt fjernes isoleret, når resten af sektionen
derefter kan parses sikkert; det rapporteres i preflight. Kan sektionen stadig ikke valideres, droppes **hele
sektionen** fail-closed og forklares i preflight.

---

## Del 0: Første beslutning – er det et sagsfelt eller et UI-hjælpefelt?

Ikke alle nye felter på skærmen er nye felter i sags-skemaet. Før implementering skal man klassificere feltet korrekt:

### 0.1 Sagsfelt (skal i schema)

Et felt er et **sagsfelt**, hvis det er en del af den autoritative brugerindtastning for sagen og derfor skal:
- gemmes i `.eo`
- indgå i inputaggregatets canonical sektion
- have en typed feltdefinition og strukturel `FieldRef`, hvis det kan redigeres
- kunne indlæses igen efter save/load
- kunne bruges af beregninger, dokumenter eller andre persisted flows gennem `InputReader`

For disse felter gælder hele resten af denne kontrakt uændret.

### 0.2 UI-hjælpefelt (må ikke i schema, men kan stadig kræve F5-bevarelse)

Et felt er et **UI-hjælpefelt**, hvis det kun understøtter et lokalt flow i UI'et, f.eks.:
- søge-/finderfelter
- import-/indsættelsesfelter ved en hjælpeknap
- overlay-/dialog-inputs der ikke i sig selv er en del af sagen

Sådanne felter må **ikke** lægges i sags-skemaet alene for at overleve F5.

Hvis brugeren skal kunne genindlæse siden (`F5`) uden at miste en indtastning i et UI-hjælpefelt, skal feltet i stedet persisteres som **UI-state i `sessionStorage`**:
- via en nøgle i `UI_STORAGE_KEYS` i `src/config/storageManifest.ts` med en reset-policy
  (`persistence-contract.md` §3.8a)
- med separat, eksplicit læs/skriv-logik
- uden at værdien kommer med i `.eo`

### 0.3 Forbudt mellemtilstand

Det er en fejl at indføre et brugerindtastningsfelt som:
- kun lokal `useState`, **når feltet efter brugerforventningen skal bevares ved F5**

Det er også en fejl at lægge et rent UI-hjælpefelt i sags-skemaet, hvis værdien ikke er en del af den autoritative sag.

Kort sagt:
- `.eo`-/domænefelt -> schema + initial values + denne kontrakt
- UI-hjælpefelt med F5-krav -> `UI_STORAGE_KEYS` + sessionStorage
- rent flygtigt view-state uden F5-krav -> lokal state er acceptabel

---

## Del 1: Load-kompatibilitet – hvad der kræves i skemaet

### Regel 1.1: Et nyt persisteret felt skal have `.optional()` eller `.default(…)`

Når et felt tilføjes, findes der gemte filer uden feltet. Feltet **skal** derfor have én af to egenskaber:

**`JaNej`-toggle:**
```ts
// Forkert – parser fejler hvis feltet mangler i gammel fil
visBilagsnumre: jaNejEnum,

// Korrekt
visBilagsnumre: jaNejEnum.default('Nej'),
```

**`z.enum(…)` og `z.boolean()`:**
```ts
// Forkert
minEnum: z.enum(['A', 'B', 'C']),
minBoolean: z.boolean(),

// Korrekt
minEnum: z.enum(['A', 'B', 'C']).default('A'),
minBoolean: z.boolean().default(false),
```

**Arrays:**
```ts
// Forkert
minTabel: z.array(rowSchema),

// Korrekt
minTabel: z.array(rowSchema).default([]),
```

**`optionalString`, `optionalIsoDateString`, `amountValue`, `decimalNumber` og `wholeNumber`:**
Disse er allerede `.optional()` og håndterer manglende felter korrekt – ingen yderligere ændring nødvendig.

De numeriske combinators validerer kun canonical syntaks og præcis repræsentation. Fortegn, min/max,
procentinterval, datoordensregler og øvrige domæneregler må ikke ligge i persistence-schemaet; de afledes som issues
fra feltdefinitioner og domænevalidatorer. En parsebar værdi uden for en domænegrænse skal derfor kunne roundtrippe
gennem save/load uden at blive muteret eller få hele sektionen droppet.

### Regel 1.2: Udvikleren vælger load-adfærden for hvert nyt persisteret felt

Før et nyt persisteret felt implementeres, skal udvikleren udtrykkeligt vælge én konkret oplevelse for tidligere
`.eo`-filer, der ikke indeholder feltet:

1. **Tavs standardværdi:** Feltet udfyldes med den værdi udvikleren angiver – også når værdien er schemaets
   default. Der vises ingen preflight, og den indsatte værdi indgår ikke i `expectedCount`, `loadedCount` eller
   `failedCount`, fordi den ikke kom fra filen.
2. **Preflight:** Feltet udfyldes med den værdi udvikleren angiver, men før indlæsning forklarer preflight, at
   den historiske fil ikke indeholdt feltet. Værdien indgår heller ikke i filens optælling.

Valget og den konkrete værdi registreres i `MISSING_PERSISTED_FIELD_POLICIES` i
`src/persistence/persistedLoadAdapter.ts` med de præcise kildeversioner og feltstien. Listen rummer i dag kun
Årsløns overenskomstfelter (§3.1b pkt. 6). En ny policy må aldrig tilføjes på agentens eget skøn: udviklerens
valg og værdi skal foreligge først. `silentDefault` realiserer valg 1; `preflight` realiserer valg 2. Begge
værdier indsættes af adapteren før schema-parse, mens `.eo`-loaderens optælling fortsat læser det oprindelige
filgrundlag. Aktiv browser-session har ingen preflightflade; rammes den af en `preflight`-policy, bevares de rå
sessionbytes og hydreringen stopper fail-closed, indtil udvikleren vælger en eksplicit recovery.

### Regel 1.3: Vælg skema-default konservativt

Skema-default bestemmer hvad et felt får, når en gammel fil ikke har det. Udgangspunktet er den **sikre, passive** tilstand – typisk `'Nej'`, `false`, `[]` eller `undefined`. Vælger udvikleren efter Regel 1.2 en aktiv standardværdi (fx differencekravets to toggles, `docs/domain/eet/differencekrav.md`), er det valget, der gælder. Default behøver ikke matche AppSettings-default (se Del 2, Regel 2.3).

### Regel 1.4: `.strict()` slår i begge retninger

Alle sub-skemaer bruger `.strict()`. Det betyder:
- Felter der er i filen men **ikke i skemaet** bliver strippet af `stripUnknownFieldsBySchema()` og rapporteret som "Feltet findes ikke i denne version" – dette er korrekt opførsel for fremtids-filer.
- Felter der er **påkrævede i skemaet men mangler i filen** medfører at hele sektionen fejler – dette er den fejl vi undgår med Regel 1.1.

---

## Del 2: Komplet tjekliste – generel skabelon og domænestier

### 2.1 Generel tjeklisteskabelon

Når et nyt persisted felt tilføjes, skal man altid gennemgå følgende typer steder:

1. **Skema (PÅKRÆVET)**
   - relevant fil under `src/schemas/formSchemas/sections/`
   - feltet må kun defineres ét sted
   - `.default(...)` eller `.optional()` skal være korrekt valgt jf. Del 1

2. **Initial values (PÅKRÆVET)**
   - relevant fil under `src/domain/<domaene>/...InitialValues.ts`
   - alle felter der forventes ved ny sag/oprettelse, skal være repræsenteret
   - parse-baserede initial values skal opdateres eksplicit

3. **UI/page/tab (PÅKRÆVET hvis feltet vises eller kan redigeres)**
   - relevant page-komponent og eventuelle tabs/underkomponenter
   - feltet skal registreres i feltkataloget med codec, label, kontroltype og strukturel adresse.
     `npm run verify:ledgers` er det maskinelle tjek på, at katalog og collections dækker schemaet:
     ledgerne i `src/inputCore/ledger/` udleder feltstier fra schemaet og fanger, at et nyt felt
     mangler en descriptor
   - formular og tabel skal bruge den fælles editor-state machine og settle-semantik
   - tabeller/række-generatorer skal opdateres hvis feltet lever i en række

4. **Validator / krydsregler (BETINGET)**
   - relevant validator eller domæne-regelmodul
   - især påkrævet ved tværfelt-afhængigheder, intervalregler eller PDF-gating

5. **Beregningslag (BETINGET)**
   - relevante domain engines / snapshots / output-projektioner
   - påkrævet hvis feltet påvirker beregning, kontrol eller afledte resultater

6. **Dokumentdefinition og output (BETINGET)**
   - relevante dokumentdependencies, projektioner og generatorer
   - påkrævet hvis feltet skal vises i eller gate PDF/Word-output
   - den reaktive gate og click-preflight skal fortsat bruge samme dokumentdefinition

7. **AppSettings (BETINGET)**
   - kun hvis feltet skal have brugerindstillingsstyret default
   - se `src/contracts/app-settings.md`

8. **Tests (PÅKRÆVET)**
   - initial values
   - load af ældre `.eo`-filer uden feltet
   - current-session-korruption (fail-closed) ved inkompatibel ændring af strukturel feltidentitet
   - validator/beregning/dokumentgate når feltet påvirker disse lag

### 2.2 Domænespecifikke stier

Brug denne tabel til at instantiere skabelonen ovenfor med de rigtige filer:

| Domæne/sektion | Skema | Initial values | Primær page | Typiske tabs/underkomponenter |
|---|---|---|---|---|
| `erstatningsopgoerelse` | `src/schemas/formSchemas/sections/erstatningsopgoerelseSchemas.ts` | `src/domain/erstatningsopgoerelse/helpers/erstatningsopgoerelseInitialValues.ts` | `src/components/pages/Erstatningsopgoerelse.tsx` | `src/components/pages/erstatningsopgoerelse/` |
| `erhvervsevnetab` | `src/schemas/formSchemas/sections/erhvervsevnetabSchemas.ts` | `src/domain/erhvervsevnetab/erhvervsevnetabInitialValues.ts` | `src/components/pages/Erhvervsevnetab.tsx` | `src/components/pages/erhvervsevnetab/` |
| `forsoergertab` | `src/schemas/formSchemas/sections/forsoergertabSchemas.ts` | `src/domain/forsoergertab/forsoergertabInitialValues.ts` | `src/components/pages/Forsoergertab.tsx` | `src/components/pages/forsoergertab/` |
| `varigemen` | `src/schemas/formSchemas/sections/varigeMenSchemas.ts` | `src/domain/varigemen/varigeMenInitialValues.ts` | `src/components/pages/VarigeMen.tsx` | `src/components/pages/varigemen/` |
| `stamdata` | `src/schemas/formSchemas/sections/stamdataSchemas.ts` | `src/domain/stamdata/stamdataInitialValues.ts` | `src/components/pages/Stamdata.tsx` | `src/components/pages/stamdata/` |
| `aarsloen` | `src/schemas/formSchemas/sections/aarsloenSchemas.ts` | `src/domain/aarsloen/aarsloenInitialValues.ts` | `src/components/pages/Aarsloen.tsx` | `src/components/pages/aarsloen/` |
| `faellesAarsloen` | `src/schemas/formSchemas/sections/faellesAarsloenSchemas.ts` | `src/domain/aslEalAarsloen/faellesAarsloenInitialValues.ts` | `src/components/pages/Erhvervsevnetab.tsx` / `src/components/pages/Forsoergertab.tsx` | `src/components/pages/erhvervsevnetab/EetOplysningerTab.tsx`, `src/components/pages/forsoergertab/useForsoergertabViewModel.ts` |
| `satser` | `src/schemas/formSchemas/sections/satserSchemas.ts` | `src/domain/satser/satserInitialValues.ts` | `src/components/pages/Satser.tsx` | `src/components/pages/satser/` |
| `renteberegning` | `src/schemas/formSchemas/sections/renteberegningSchemas.ts` | `src/domain/renteberegning/renteberegningInitialValues.ts` | `src/components/pages/Renteberegning.tsx` | `src/components/pages/renteberegning/` |

Feltarbejde på en side sker gennem sidens `useXxxViewModel` og dens sektionskomponenter i undermappen – ikke
inline i page-filen. `page-component-contract.md` §4.4 ejer den regel. Kolonnen «Primær page» navngiver derfor
sidens indgang, ikke stedet felterne bindes; sidste kolonne er der, arbejdet faktisk foregår.

`faellesAarsloen` er den eneste sektion, der deles af to sider: den bærer den fælles årsløn, som både EET og
forsørgertab regner på. Et felt dér skal derfor gennemgås for **begge** forbrugere – en ændring, der kun følges
til ende på den ene side, er den forudsigelige fejl i netop den række.

`minProcesrente` er ikke en `.eo`-sagssektion, medmindre den registreres i `persistenceRegistry`.

`persistenceRegistry.ts` er teknisk autoritet for persisted sektionskeys, og tabellen ovenfor skal dække præcis
de samme nøgler. Det er ikke en henstilling: `schemaEvolutionDomainTable.test.ts` parser tabellen og sammenligner
nøglesættet med `PERSISTED_SECTION_KEYS`, så en ny persisted sektion uden en række – eller en række uden en
sektion – gør testen rød. Står et domæne ikke i tabellen, må schema-arbejdet ikke fortsætte, før både registry
og kontrakt er opdateret.

Tabellens **stier** er dækket af `contractReferenceLiveness.test.ts`, der kræver, at hver navngiven fil og mappe
i en kontrakt findes. Det, ingen af de to værn kan se, er **parringen**: at netop dét schema hører til netop den
nøgle. Byttes to rækkers celler om, forbliver begge tests grønne. Parringen er derfor stadig et læseansvar, og
det er grunden til, at kolonnerne skal holdes korte og konkrete frem for at vokse til en beskrivelse.

### 2.3 EO som referenceimplementation

EO er den mest detaljeret beskrevne referenceimplementering. Ved EO-feltarbejde skal man derudover typisk kontrollere:

- `src/validators/erstatningsopgoerelseValidator.ts`
- `src/domain/erstatningsopgoerelse/snapshot/eoSnapshot.ts`
- `src/domain/erstatningsopgoerelse/snapshot/eoCanonicalOutput.ts`
- relevante engines under `src/domain/erstatningsopgoerelse/`
- relevante tabs under `src/components/pages/erstatningsopgoerelse/`

Typiske fejlsymptomer hvis EO-opdateringer glemmes:

- TypeScript-fejl i `ErstatningsopgoerelseValues`
- Zod-fejl ved oprettelse af ny sag
- feltet gemmes/indlæses, men påvirker ikke beregning eller PDF

---

## Del 3: Subtile faldgruber

### 3.1 fieldCount og load-advarslernes tal

`countFilledFields()` i `src/utils/dataCollection.ts` tæller rekursivt alle ikke-tomme værdier. Definitionen af "fyldt" er:
- `boolean` og `number`: **altid talt** – også `false` og `0`
- `string`: talt hvis `.trim().length > 0` – dvs. `'Nej'` tæller, `''` tæller ikke
- `undefined`/`null`: tæller ikke
- `array`: tæller hvis mindst ét element er meningsfuldt

**Konsekvens:** Et nyt `JaNej`-felt med default `'Nej'` øger `fieldCount` med 1 i alle nygemte filer. Ældre filer har ikke dette felt og rapporterer dermed et lavere `expectedCount`. Count-mismatch er ikke alene en fejlklassifikation. Brugervendt alvorlighed skal styres af issue-kategorier, ikke kun af expected/loaded tal.

**Preflight-tallene skal gå op for brugeren:** `indlæst-fra-fil + sat-til-standard = felter-i-fil`. Før optællingen fjerner load-adapteren i `src/persistence/persistedLoadAdapter.ts` de fire godkendte historiske udviklingsfelter (`persistence-contract.md` §1.1). De behandles derfor som om de aldrig fandtes i filen: de kommer ikke med i `expectedCount`, `loadedCount` eller `failedCount`, og de kan ikke skabe en preflight-issue. Derefter opgøres `loadedCount`/`failedCount` i preflight **felt-baseret** ud fra det rensede load-grundlag – IKKE som rå `countFilledFields(snapshot)`, der også tæller schema-defaults der udfylder huller i en gammel fil (et tal der ellers kan være ≥ `expectedCount` trods reelt tab). `failedCount` er antallet af udfyldte filfelter der gik tabt (strippet/droppet/ukendt sektion), opgjort via `countMeaningfulFields()`; `loadedCount = expectedCount − failedCount`. Migreringer bevarer data og tæller ikke som tab. `LoadFileResult.expectedFieldCount` bruger samme rensede optællingsgrundlag; den rå metadata-værdi er ikke en brugervendt load-optælling. (Bemærk: top-level `LoadFileResult.fieldCount` er fortsat `countFilledFields(snapshot)` til success-beskeden – det er et andet, ikke-reconcilierende tal.)

Et isoleret ugyldigt felt tæller på samme måde som strip som et tabt filfelt; det får issue-kategorien `invalidField`.

Issue-kategorier (`LoadIssueKind` i `src/types/fileOperations.ts`):

- `strippedUnknownField`: kendt sektion, felt findes ikke i current schema. **Surfaces i preflight** (gemt værdi kunne ikke indlæses → feltet sat til standardværdi).
- `invalidField`: kendt felt med ugyldig værdi, som blev isoleret fra en ellers loadbar sektion. **Surfaces i preflight.**
- `missingHistoricalField`: feltet manglede i en historisk filversion og er udfyldt af en `preflight`-policy (Regel 1.2). **Surfaces i preflight** med forklaringen om, at filen er gemt, før feltet blev indført.
- `sectionDropped`: sektion kunne ikke parses og indlæses ikke. **Surfaces i preflight.**
- `unknownSection`: sektionen kendes ikke i current registry. **Surfaces i preflight.**
- `migratedField`: eksplicit migrator har flyttet eller omsat et felt. Data bevares → **vises ikke** (vellykket indlæsning, ikke et tab) og tæller ikke som fejl.

**Skel mellem tavs og rapporteret:**
- Felter der *manglede* i filen og blev udfyldt via schema-default, optional eller en `silentDefault`-policy **rapporteres tavst** – det er harmløs forward-tolerance og må aldrig udløse advarsel (AGENTS.md §Save/load).
- Felter der *var i filen* men ikke kunne indlæses (`strippedUnknownField`/`invalidField`/`sectionDropped`/`unknownSection`) **rapporteres via preflight**. Stille datatab er uacceptabelt (`persistence-contract.md` §6 pkt. 4 og 6). Framingen er neutral ("sat til standardværdier"), ikke en teknisk fejl, og må ikke ende som en `logWarning`/console-advarsel: den udløser `DevtoolsIssueNotice` («Teknisk advarsel registreret»), som er forkert kanal for forventet schema-evolution.

### 3.1a Historiske schema-ændringer og load-kompatibilitet

Følgende ændringer påvirker load-kompatibiliteten:

1. feltomdøbning,
2. feltflytning mellem sektioner,
3. ændret felttype,
4. fjernet eller omdøbt enum-værdi,
5. ændret feltsemantik,
6. ændret row-identitet i tabeldata.

De er ikke tilladte breaking ændringer af tidligere gemte `.eo`-filer. En ændring skal enten bevare den historiske
værdi gennem den aktuelle schemaform eller have en eksplicit, testet migrering. Et versionsbump er et sporbarheds-
værn, ikke en tilladelse til at afvise eller tabe data. Hvis en sikker kompatibilitetsbevarende løsning ikke kan
bevises, skal arbejdet standses og forelægges udvikleren, før schemaet eller load-adfærden ændres.

`stripUnknownFieldsBySchema()` og schema-defaults må derfor ikke bruges til at håndtere et kendt historisk felt,
som programmet selv tidligere har gemt. Strip/default er kun korrekt for reelt fremmede eller korrupte data. En
historisk værdi, som ikke længere skal være redigerbar, skal stadig kunne læses, bevares i den kanoniske model eller
oversættes til en eksplicit, sikker repræsentation. Den eneste godkendte undtagelse er de fire historiske
udviklingsfelter i `persistence-contract.md` §1.1: de er ikke aktuelle sagsværdier og fjernes derfor af en
særskilt, eksplicit migrering uden preflight.

Hvis data kan bevares sikkert, skal der bruges en eksplicit migrator pr. `PersistedSectionKey`. Migrator kører i denne rækkefølge:

1. `nullToUndefinedDeep`
2. migrator for kendt gammel struktur
3. `stripUnknownFieldsBySchema`
4. `schema.safeParse`

Før trin 1 resolverer `.eo`-loaderen en eksplicit kildeversion fra
`_metadata.persistedDataVersion` eller `LEGACY_PERSISTED_DATA_VERSION`. Trin 1–2 ejes derefter af
`adaptPersistedSectionForLoad(pageKey, value, sourceVersion)` i
`src/persistence/persistedLoadAdapter.ts`: den normaliserer (`nullToUndefinedDeep`) før
et eksakt per-sektion `fromVersion -> current`-opslag. Kendte historiske feltnavne må desuden have en eksplicit
alias-migrering, når en tidligere udgivelse ikke havde tilstrækkelig versionsmærkning til at skelne gamle og nye
strukturer. Det er ikke et versionsgæt, men en navngiven mapping, der testes mod den gamle og den nye form.
Manglende register-entry er kun identity for en kilde, der ikke har en kendt historisk ændring; et tidligere udgivet
felt må aldrig overlades til tilfældig strip/default. Trin 3 ligger i
`sanitizePersistedValueForSchema()`, trin 4 hos kalderen. Denne pipeline er kun `.eo`-load; current-session-
hydrering anvender samme inbound-kæde for hver canonical sektion, men accepterer kun versionerne i
`PERSISTED_DATA_VERSION_HISTORY`. En ukendt/fremtidig version fail-closer før kæden, så den ikke kan blive tolket
som identity og få en semantisk ukendt værdi skrevet videre.

Migratorer må kun mappe kendte gamle strukturer til current struktur. De må ikke gætte domæneværdier. Migrator-
registeret er den obligatoriske kompatibilitetsmekanisme ved kendte ændringer, ikke et valgfrit extension point.
En ændring af et historisk felt er først færdig, når en fixture viser, at værdien kommer igennem load uden ny
preflight, fejl eller tavs ændring. Fixturerne i `src/__tests__/fixtures/persistence/` er rekonstruerede og
SHA-256-låste (`src/__tests__/utils/historicalEoFixtureIntegrity.test.ts`): de beviser, at load håndterer den rekonstruerede form, men
ikke, hvad en udgivet version faktisk gemte.

Fjernelse eller omdøbning af enum-værdier kræver enten:

1. entydig migrator før parse, eller
2. deprecated load-værdi i schema med eksplicit domain-/UI-håndtering, hvis værdien fortsat kan indlæses sikkert men ikke vælges fremadrettet, eller
3. tydelig preflight-fejl og hel-sektion-drop, når data er korrupt eller reelt fremmed og sikker feltisolation ikke
   kan gøre sektionen valid. Denne mulighed må ikke bruges som standardløsning på en ændring i Mineos egne udgivne
   `.eo`-data; en sådan ændring skal forelægges først.

### 3.1b Godkendte load-ændringer og nye regler på ældre filer

En indlæst værdi ændres kun af en navngiven, testet migrering i `src/persistence/` eller af
en godkendt default. De gældende er:

1. **Aliaser.** Omdøbte EO-felter (`EO_ROOT_FIELD_ALIASES`, `SFGG_ROW_FIELD_ALIASES`) flyttes til deres aktuelle
   navn. I versionsløse filer flyttes `faellesPersondata.skadelidteFodselsdato` til `stamdata` og EET-årslønnerne
   til `faellesAarsloen`. Findes både det gamle og det nye navn, bliver begge stående, så preflight viser
   konflikten i stedet for at vælge tavst.
2. **Afledte slots.** Ansættelsesforholdenes materialiserede `storeBededagPct` fjernes og genudledes; det
   rapporteres ikke som tabt indtastning.
3. **Store Bededagstillæg.** En fil uden `beregnStoreBededagstillaeg` får den værdi, programmet tidligere selv
   udledte af «Løn på helligdage» (`resolveDefaultStoreBededagstillaeg`). En gemt værdi røres aldrig.
4. **Kronetillæggenes enheder (filer før 3.15).** «Forhøjet grundløn ud over løntrin» får «Ansættelse»-enheden,
   som feltet altid viste. Angivet løns `anciennitetstillaegSatsAngivesPer` blev gemt med schemaets default, men
   hverken vist eller læst; den overskrives med den enhed, beregningen tvang (Time ved «Angivet dagsløn», Måned ved
   «Angivet månedsløn»), fordi en gemt, aldrig vist eller læst værdi ikke er brugerens valg. Ansættelseskortets
   synlige anciennitetsenhed migreres ikke. Den ændrede fortolkning af forhøjet grundløn gælder uden preflight eller
   advarsel. Migreringen styres af den eksplicitte kildeversion; mangler versionen i
   `PERSISTED_DATA_VERSION_HISTORY`, stopper modulet ved indlæsning frem for at gætte.
5. **«Ansættelse» (`offentligLoenType`).** Feltet kan ikke være tomt. En ældre fil uden værdi eller med tom værdi
   indlæses som «Månedsløn» – det, skærmen viste – uden advarsel.
6. **Årsløns overenskomstfelter (filer før 3.17).** Felterne forbliver tomme (`silentDefault`), så ældre
   årslønssager beholder tal og valg; hverken satsopslag eller Store Bededagstillæg aktiveres ved load.
7. **Udviklingsrester.** De fire felter i `persistence-contract.md` §1.1 fjernes.
8. **Satser for faktisk løn (filer før 3.18).** Ved angivet dags- eller månedsløn opretter
   `loenindkomstSatsTabelMigrering.ts` én række med de effektive satser pr. ansættelsesforhold, også
   ved «Beløb». De faste felter bevares. Første løndag med satsbehov eller tidligere sygedag med behov
   for brugerens pensionssats bestemmer datoen efter `eo-snapshot-contract.md` §18. Uden behov er datoen
   tom. En helt tom række uden afvist input udelades. «Beregningsperiode» får ingen række.
   Omlægningen kræver både stamdata og EO-oplysninger og sker derfor efter sektionsvalideringen, før
   sagen tages i brug. F5 følger samme regel og flytter afvist satsinput til den tilsvarende celle.
   Fra 3.18 er en tom tabel et selvstændigt valg og gendannes aldrig fra de faste felter.
   Ansættelsesforholdets Store Bededag-valg blev før 3.18 kun læst ved angivet løn, når den skjulte
   reguleringsform var «Overenskomst» eller «Manuelt angivet». Nu vises og læses valget efter lønnen
   (`indskudte-loentillaeg-contract.md`). Et tilvalg, der hidtil var uden virkning, sættes derfor til
   fravalgt ved omlægningen, så tillægget og beløbet er uændret; et tilvalg, der virkede, bevares synligt.
9. **Tilstand i TAF-perioden (filer før 3.19).** `uarbejdsdygtighedMigrering.ts` sætter «Uarbejdsdygtig» på hver
   TAF-række med indhold, også en ufuldstændig, uden preflight eller besked. En helt tom række røres ikke, da den ellers
   ville fremstå som påbegyndt; en række med kun en afvist indtastning i sessionen har indhold. Løse feriedage er skjulte
   og uden virkning, når sagen opgøres i måneder; en række, der dér kun har sådanne dage, står tom for brugeren og røres
   heller ikke, da den ellers ville få en ny spærrende besked om manglende datoer. Kildens version alene afgør, om
   trinnet gælder: i en fil fra 3.19 er en manglende tilstand et valg, brugeren endnu ikke har truffet.
10. **Ferietillæg ved løn under ferie (filer før 3.19).** Før 3.19 angav brugeren selv den omregnede feriegodtgørelse, også ved
   «Fuld løn under ferie» = Ja. `feriesatsMigrering.ts` regner satser på 12–25 % tilbage til det ferietillæg, der giver præcis
   samme sats, og gemmer «Ret til 6. ferieuge» på kortet: Ja, når alle kortets satser er mindst 15 %, ellers Nej (12,5 % bliver
   til 1 % og Nej, 15,95 % til 1,95 % og Ja). Rækkerne i den manuelle lønudviklingstabel følger med, når tillæggene angives i
   procent. En sats under 12 % er allerede et ferietillæg; den bevares, og uden andre satser gemmes intet valg om 6. ferieuge.
   Da perioderne bliver «Uarbejdsdygtig», stiger kravet i de sager (udviklerens afgørelse). «Nej», satstabellen ved angivet
   løn, tillæg i beløb og en afvist indtastning røres ikke. Svaret gælder, også når det er skjult ved angivet løn.
   Den ene undtagelse er en overenskomst, hvor 6. ferieuge allerede ligger i en anden sats: Her regnes en gemt sats på 15 % med
   12,5 %, for ellers var ugen talt med to gange. Kravet falder uden besked (udviklerens afgørelse).
   En bevaret sats under 0,5 %, fx 0 %, er en rød fejl efter indlæsningen (`feriepenge-begreber-contract.md` §2b).

11. **Arbejdsgiver (filer før 3.20).** `arbejdsgiverMigrering.ts` gemmer «Privat» på ansættelsesforhold, angivet løn og
   Årsløn, hvor der er tastet løn ind, og ingen overenskomst på programmets liste gjaldt. Et ansættelsesforhold med pension over 0 %
   tæller også, fordi pensionen kan indgå i sygeferiegodtgørelsen. Et felt, der aldrig er brugt, forbliver tomt. En sådan sag er beregnet efter de private regler, og
   svaret bevarer beregningen. Gjaldt en overenskomst på listen, gemmes intet, for svaret følger af den. Et id,
   programmet ikke kender, og et valg, der er bevaret, men slået fra, tæller ikke. Satser og beløb røres ikke, og der gives
   hverken preflight eller besked. Kildens version alene afgør, om trinnet gælder: i en fil fra 3.20 er et tomt felt et
   spørgsmål, brugeren endnu ikke har besvaret.

Punkt 8–11 kræver den validerede sag og køres af `omlaegSag` (`eoOmlaegning.ts`) for `.eo`-load og for den aktive session.
Rækkefølgen er 8, 10, 9, 11. Et nyt trin af samme art tilføjes dér, efter satstabellen. Trinnene må ikke ligge i
sektionsadapteren: den følger med i minProcesrente, som ikke må hente overenskomstlisten og lønsatserne.

Et load-alias kan også ligge i læsningen: en ydelsestype, der er gemt som sin viste label («Kontanthjælp»), forstås
som nøglen alle steder gennem `canonicalYdelsestypeKey`; filen ændres først, når brugeren vælger en ny type.
En værdi, som hverken migrering eller codec kan fortolke, bliver rød efter `persistence-contract.md` §6 pkt. 10.

**Løn under ferie i arbejdsdage gælder også ældre filer.** Reglen i `docs/domain/taf/tabt-arbejdsfortjeneste.md` om, at lønnen for feriedage udgår
ved løn under ferie, ændrer ingen gemt værdi, men beløbet kan falde i en ældre sag, der er opgjort i arbejdsdage. Løse feriedage, som tidligere var
skjulte og uden virkning, tæller med og giver en rød fejl, når der er flere end rækkens arbejdsdage.

**Nye valideringsregler gælder også ældre filer.** En ny blokerende regel eller advarsel må ramme tidligere gemte
filer – en ændring, der gælder sagerne, skal også gælde de gemte – men den er en særskilt godkendelsesgate
(`persistence-contract.md` §1.1). Efter godkendelse indlæses filen uændret uden preflight og uden ændrede værdier,
og fejlen eller advarslen vises bagefter i den almindelige validering. `e2e/erstatningsopgoerelse-tidligere-filer.spec.ts`
beviser det med den låste 3.14-fil.

### 3.2 `.strict()` i sammensatte skemaer

Sub-skemaernes `.shape` spredes ind i ét samlet `z.object(...).strict()`, og det er det samlede objekt, der er autoritativt ved parse. Et felt fra sub-skema A afvises derfor ikke som "ukendt" på grund af sub-skema B.

**Bemærk hvilket af de to skemaer der gælder hvor.** Filen eksporterer både `erstatningsopgoerelseSchema` (formens fulde værdiform, som `erstatningsopgoerelseInitialValues.ts` parser mod, jf. §3.3) og `persistedErstatningsopgoerelseSchema`. Det er sidstnævnte, der er registreret i `persistenceRegistry.ts`, og dermed dét, `.eo`-load faktisk `safeParse`r mod. Ved spørgsmål om load-adfærd er den persisterede variant den autoritative.

Et felt må dog kun defineres i ét sub-skema – hvis det ved en fejl ender i to, vinder det sidst spredte.

### 3.3 `erstatningsopgoerelseSchema.parse({…})` fejler hårdt

I `erstatningsopgoerelseInitialValues.ts` bruges `.parse()` (ikke `.safeParse()`). Det betyder at en glemt eller forkert feltværdi i initial values kaster en uncaught exception og crasher sags-oprettelsen. Der er ingen graceful fallback her – korrekthed er påkrævet.

### 3.4 Row-generatorer for tabel-felter

Nye felter inde i tabelrækker (f.eks. en ny kolonne i `svieSmertePeriodeRowSchema`) kræver opdatering af den
tilhørende row-generator (`ensureSvieRows`, `ensureTafRows` o.l.), collection-/entity-feltbuilderen og relevante
dokument-/beregningsdependencies. Der oprettes ikke en rækkevis værdibærende draftkopi; hver celle bruger den fælles
feltmotor. Disse led er ikke dækket af schema-defaulten alene.

### 3.4a Feltadresse- og envelope-evolution

Omdøbning/flytning af et redigerbart felt eller ændring af rækkeidentitet er en schemaændring for canonical
sektionsdata og følger `PERSISTED_DATA_VERSION`-mappingen. Der findes ingen selvstændig `fieldAddressVersion`;
oversættelsen af aktive sessioners `rejectedInputs` og fail-closed-reglen står i `persistence-contract.md` §9. Kan en
adresse ikke oversættes uden at gætte eller skjule rå tekst, må releasen ikke betragtes som kompatibel.

### 3.5 AppSettings

Se `src/contracts/app-settings.md` for den normative regel om nested merge-logik i `parseStoredSettings()`.

---

## Del 4: Flowdiagram – hvad sker der ved load

```
.eo-fil
  → decrypt
  → resolvér sourceVersion fra metadata eller legacy-sentinel
  → nullToUndefinedDeep(data)
  → eventuel eksakt migrator pr. PersistedSectionKey + sourceVersion
  → stripUnknownFieldsBySchema(schema, data)
      → felter i data men ikke i schema: strippes, rapporteres som "ikke indlæst"
  → schema.safeParse(stripped)
      → felter i schema med .default(): udfyldes automatisk hvis de mangler
      → felter i schema uden .default() og ikke .optional(): FEJLER → hele sektion droppes
      → felter i schema der er .optional(): sættes til undefined hvis de mangler
  → snapshot opdateres med sektionens data
```

Session-hydrering læser envelope-strukturen og passerer derefter hver canonical sektion gennem præcis samme
migrator → sanitize → schema-parse-kæde som `.eo`-load. Den afviser desuden ukendte/fremtidige kildeversioner før
sektionerne behandles. Et strip, en ukendt sektion eller en ikke-migrerbar adresse
må ikke blive til en ændret session; de rå bytes bevares fail-closed efter `persistence-contract.md` §4. Rejected input
valideres særskilt mod feltkataloget (kendt adresse + eksisterende entity + XOR). Zod-versioner og
`stripUnknownFieldsBySchema`'s `.shape`/pipe-afhængigheder skal verificeres ved Zod-opgradering, fordi fejl her kan give
forkert strip eller fingerprint-drift.

---

## Del 4A: Versionering

`PERSISTED_DATA_VERSION` bumpes ved:

1. ændring i et schema i `persistenceRegistry`,
2. ændret migrator-/parse-semantik,
3. ændret load-sanitization der påvirker sagsinput,
4. en ændring, der kræver en ny, dokumenteret load-mapping.

Et bump ændrer ikke kompatibilitetskravet: alle tidligere værdier, som en udgivet Mineo-version kunne gemme, skal
fortsat kunne indlæses. Hver bump skal derfor ledsages af en kompatibilitetsvurdering, relevante gamle fixtures
(§3.1a om deres bevisværdi), en ny post i `PERSISTED_DATA_VERSION_HISTORY` og en test af save → load med bevaret
brugerinput.

`CurrentInputEnvelope.envelopeVersion` bumpes ved ændring af sessionaggregatets serialiserede struktur og kræver en
eksakt envelope-adapter for stadig understøttede aktive sessioner. En inkompatibel ændring af strukturelle feltadresser
kræver en samtidig, testet `rejectedInputs`-oversættelse. Versionerne må ikke bumpes samlet uden klassifikation.

`FILE_FORMAT_VERSION` bumpes kun ved inkompatible containerændringer uden for persisted sektionsdata, fx nye obligatoriske load-krav, inkompatibel metadata-struktur eller krypterings-/indpakningsformat. Additive metadatafelter, som er optionelle ved load, kræver ikke bump.

En fremtidig `FILE_FORMAT_VERSION`-ændring kræver en adapter for alle tidligere understøttede container-versioner.
En gammel container-version må ikke afvises alene, fordi den nye version er indført. En ny container-version skal
så vidt muligt være additiv og load-tolerant; hvis en adapter ikke kan bygges sikkert, skal ændringen forelægges
udvikleren med den konkrete load-fejl eller afvigelse, før implementering.

---

## Del 5: Referenceimplementationer

Korrekte eksempler at kopiere ved tilføjelse af nye felter:

| Felttype | Schema-eksempel | Initial values-eksempel |
|---|---|---|
| Toggle (JaNej) fra AppSettings | `jaNejEnum.default('Nej')` | `safeSettings.defaultX ? 'Ja' : 'Nej'` |
| Toggle (JaNej) fast default | `jaNejEnum.default('Nej')` | `'Nej'` |
| Fritekst | `optionalString` | `undefined` eller `''` |
| Dato | `optionalIsoDateString` | `undefined` |
| Beløb | `amountValue` | `undefined` |
| Enum med default | `z.enum([…]).default('X')` | `'X'` |
| Boolean | `z.boolean().default(false)` | `false` |
| Tabel-array | `z.array(rowSchema).default([])` | `ensureXRows(undefined)` eller `[]` |
