# Fund S6c – åbne punkter fra udtræk 1, 4, 6 og 7

## (a) Behandlede punkter

- **1/C2 (Gem med to faner og to rigtige filer): lukket.** Scenariet er automatiseret i en rigtig browser:
  `e2e/file-changes-during-session.spec.ts` «en duplikeret fane kan ikke flytte den oprindelige fanes Gem til en
  identisk kopi». Den oprindelige fane gemmer i én OPFS-fil, kopien henter en anden fil med samme navn, og næste
  Gem i den oprindelige fane skriver i sin egen fil uden filvælger (filhåndtaget genbruges fra IndexedDB) og
  lader kopiens fil urørt. Kopien er en strengere prøve end to uafhængige faner, fordi sessionStorage kopieres, og
  navneprøven alene ikke kan skelne filerne. Mekanismen er desuden dækket af `fileHandleKvStore.test.ts`
  (klientscopede nøgler), `fileOperationClientSessionIsolation.test.ts` (kopieret fane får nyt scope) og
  `fileSaveTarget.test.ts` «håndtagets identitet».
- **1/C4 (forventede browserbegrænsninger som teknisk alarm), tre kandidater:**
  - *Persistent storage* (`fileHandleStorage.ts`): **rettet.** En browser uden `navigator.storage.persist`
    loggede «Persistent storage API ikke tilgængelig» som advarsel og tændte «Teknisk advarsel registreret»,
    i strid med `error-contract.md` («En normal browserbegrænsning … må ikke nå den tekniske fejlalarm»).
    Grenen er nu tavs; et uventet fejlende `persist()`-kald logges fortsat. Test:
    `fileHandleStorage.failurePaths.test.ts` «returnerer false uden teknisk advarsel, når browserens
    persist-kapabilitet mangler».
  - *Mappevælgerens øvrige afvisninger* (`useDefaultDirectorySetting.ts`): **rettet.** `NotAllowedError` og
    `SecurityError` fra `showDirectoryPicker` behandles nu som `AbortError`: tidligere valg står uændret, ingen
    teknisk advarsel. Andre fejl logges fortsat. Test: `defaultDirectoryRow.test.tsx` «bevarer det tidligere valg
    uden teknisk advarsel, når mappevælgeren ender med %s» (tre tilfælde).
  - *Forkert filendelse fra Gem-vælgeren* (`fileSystemAccess.ts`): **forelagt, afgjort og gennemført**, se (b) 1.
- **1/C5 (åben tekst i tabsbeskyttelsen), tre kandidater: lukket med nye tests.** Alle tre går gennem samme
  `hasChangedOpenDraft()`; testene låser nu hver indgang:
  - standalone MinProcesrentes exit-guard: `useStandaloneExitGuard.test.tsx` «advarer ved en ændret, åben
    indtastning, før noget er afsluttet» (testkoblingen i `app-shell-contract.md` §4 er opdateret);
  - åbne tabelceller: `criticalActionSurfaceParity.test.tsx` «melder en ændret, åben draft til
    tabsbeskyttelsen – men ikke en uændret åbning», kørt for både form- og grid-editoren;
  - PWA-Hent: `useFileSaveLoad.test.tsx` «spørger før en PWA-åbnet fil erstatter en tom sag med en ændret, åben
    indtastning».
- **1/C6 (Om-sidens startsidevalg og øvrige indstillinger på tværs af faner): lukket.** Alle indstillinger skrives
  gennem én vej, `updateSettings` i `AppSettingsContext.tsx`, som lægger feltvise patches oven på den senest
  læste værdi under en Web Lock; startsidevalget (`Mineo.tsx`) bruger samme kald. Ingen anden writer findes.
  Dækning: `e2e/indstillinger-persistens.spec.ts` (to faner, samtidige skrivninger, genindlæsning) og
  `AppSettingsContext.test.tsx` (andre faners nyere valg bevares).
- **4/C1 (sygedagpenge-hjælperens datoer efter sideskift og genindlæsning): egentlig fejl, rettet.**
  `OffentligeYdelserTab.tsx` hydrerede datoerne i en mount-effekt; skrive-effekten i samme runde så de tomme
  startværdier og ryddede sessionen. Produktionsbuildet kører effekterne én gang og reddede sig ved næste render;
  StrictMode (udviklingsserveren) gentager effekterne, og datoerne forsvandt. Datoerne læses nu som
  starttilstand. Test: `OffentligeYdelserTab.hjaelpedatoer.test.tsx` (monteret under StrictMode, to monteringer
  i træk; rød før rettelsen).
- **6/C4 (ingen arkiverede `.eo`-filer fra udgivelser): varig kendt grænse, allerede beskrevet.**
  `schema-evolution.md` §3.1a siger, at fixturerne er rekonstruerede og ikke beviser, hvad en udgivet version
  faktisk gemte. Ingen ændring.
- **6/C8 (platformsbevis):**
  - IndexedDB → hook → browser i ét forløb: **lukket** af samme e2e som 1/C2 (handle persisteres i IndexedDB og
    genbruges af Gem gennem `useFileSaveLoad` i Chromium).
  - Lazy chunk-recovery kun i jsdom: **bortfaldet**; `e2e/lazy-chunk-recovery.spec.ts` lader en byggets route-chunk
    svare 404 i alle fire browsere.
  - Native `launchQueue`: **dokumenteret grænse for browsertest** (`AGENTS.md` §E2E-suiten, «Det, Playwright ikke
    kan styre»). Testkoblingen for `e2e/pwa-file-open.spec.ts` i `app-shell-contract.md` §4 siger nu, at testen
    erstatter `launchQueue`, og at vejen fra consumer til ventende request dækkes af `pwaLaunchQueue.test.ts`.
- **7/C6 (WebKit-login ventede 120 s én gang): udeladt.** Enkeltstående, 0/56 i målrettede kørsler, ingen
  reproduktion – ikke varigt.

## (b) Forelæggelser

1. **Gem i en fil uden endelsen `.eo` – afgjort og gennemført.** Før: fejlbeskeden «Kunne ikke gemme fil: Kunne
   ikke vælge fil-placering: Filen skal have .eo extension» plus «Teknisk fejl registreret». Udvikleren godkendte
   anbefalingen: forventet filfejl uden teknisk alarm. `saveFileWithPicker` kaster nu en `FileHandleAccessError`
   med teksten «Filen skal have endelsen .eo. Prøv Gem igen, og behold .eo i filnavnet.» (ingen `logWarning`/
   `logError`; `fileSave.ts` og `useFileSaveLoad.ts` lader allerede `FileHandleAccessError` passere uden alarm).
   Afgørelsen står i `persistence-contract.md` §5 «Filvælger og filmål», og `error-contract.md` nævner brugerens
   eget filvalg blandt de normale udfald; begge stemplet 2026-12-02. Test: `fileSystemAccess.test.ts` «afviser
   valgt fil uden .eo-endelse som forventet handlingsfejl uden teknisk alarm» (fejltype, ordret tekst, ingen log);
   `useFileSaveLoad.test.tsx` «viser forventelig skrivefejl uden teknisk console.error» dækker visningen. Den gamle
   tekst findes ikke i `e2e/`.
