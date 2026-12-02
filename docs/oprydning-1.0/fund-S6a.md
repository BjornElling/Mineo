# Fund S6a – `AGENTS.md` og `README.md`

Ændrede dokumenter: `AGENTS.md`, `README.md`.

## (a) Behandlede rapportpunkter

- 1/B6: indarbejdet i `AGENTS.md` §Konvergens («Én kilde pr. begreb», normalisering).
- 1/B8: indarbejdet i `AGENTS.md` §Konvergens («Gennemfør på hver flade»).
- 1/B9: indarbejdet i `AGENTS.md` §Konvergens («Gennemfør på hver flade», inkl. eksporterede funktioner, som kun deres egen test kalder).
- 1/B12: indarbejdet i `AGENTS.md` §Konvergens («Én kilde pr. begreb», formler afledes af hinanden).
- 1/B19 + 2/B5 (samme regel, slået sammen): indarbejdet i `AGENTS.md` §Krav-håndtering («Domæneoplysninger spørges om»).
- 2/B1: indarbejdet i `AGENTS.md` §Konvergens (én delt konstant; «søges som begreb» står under «Gennemfør på hver flade»).
- 2/B3: indarbejdet i `AGENTS.md` §Krav-håndtering («Afklar en divergens, før den kaldes en fejl»).
- 5/A23: accentreglen indarbejdet i `AGENTS.md` §Sprogpolitik; efterprøvet mod `src/components/pages/Mineo.tsx` («Installér hjælpeprogram», «installere»).
- 6/A25: indarbejdet i `AGENTS.md` §Kvalitetsgate («Automatisk frem for manuel kontrol»).
- 6/B14: indarbejdet i `AGENTS.md` §Afhængigheder, CI og release › CI og release; efterprøvet mod `.github/workflows/ci.yml` (build → upload, E2E med `PLAYWRIGHT_USE_VERIFIED_ARTIFACT`, preview-smoke `production-artifact-smoke.spec.ts`, matrix med seks lane- og fire dedikerede projekter, `deploy` kræver build/verify/e2e).
- 6/B15: indarbejdet samme sted; efterprøvet mod `scripts/verify-build-artifacts.mjs`, `wrangler.*.json`, `githubActions*`-værnene og `scripts/run-e2e.mjs` (lane-tjek → portoprydning → Playwright; står i §E2E-suiten).
- 6/B16: indarbejdet i `AGENTS.md` §E2E-suiten (await af `login`/`openPage`; blinkklassen via `startFieldBlinkRecording`/`readFieldBlinkRecording`). «Håndhæver alle fem» var forkert: `runtimeErrors`-reglen har intet værn, mens `waitForTimeout`, `force: true` og blinkklassen har – listen og håndhævelsessætningen er rettet.
- 6/B17: indarbejdet i `AGENTS.md` §E2E-suiten («Det, Playwright ikke kan styre»); efterprøvet mod `e2e/pwa-file-open.spec.ts` og de dedikerede projekter i `playwright.config.ts`.
- 6/B18: indarbejdet i `AGENTS.md` §Browser-testadgang. Ikke efterprøvbart på denne maskine uden at køre værktøjet; skrevet ind som værktøjsstøj.
- 6/B24: indarbejdet i `AGENTS.md` › Aktive overrides. Efterprøvet mod `package.json` og `package-lock.json`: der er nu tre poster – også `miniflare` → `ws` (Miniflare låser `ws` 8.21.0). Forældrenes minimatch-ranges er `^10.2.x`/`~10.2.4`; `typed-rest-client` (forælder `@stryker-mutator/core`) låser `qs` 6.15.1. Versionsnumre er udeladt i listen, så den ikke driver fra `package.json`.
- 6/B25: forkastet. Advarslerne kan ikke efterprøves uden en build-kørsel (Vite 8.3.6's kilde viser ingen `configLoader`-advarsel), og punktet har lav værdi.
- 7/B7: indarbejdet i `AGENTS.md` › Bevidst fastholdte versioner; versionerne efterprøvet (`jsdom ^30.1.3`, `typescript ^6.0.3` med typescript-eslint-peer `<6.1.0`, `docx 9.7.1`, `@playwright/test 1.64.1`).
- 7/B8: indarbejdet i `AGENTS.md` (compatibility_date under fastholdte versioner; runner og npm fra `packageManager` under CI og release); efterprøvet mod `wrangler.*.json` og begge workflows.
- 7/B9 (kun build-asset-delen): indarbejdet i `AGENTS.md` › CI og release («Delt `public/`»); efterprøvet mod `scripts/cleanup-minprocesrente-public.mjs`.
- 7/B10: indarbejdet i `AGENTS.md` §E2E-suiten sammen med 6/B17.
- README §1 (G5-overdragelse): `input-field-behavior-contract.md` og `feriepenge-begreber-contract.md` tilføjet hierarkiet; listen er nu lig `crossCuttingContracts` i `contract-topology.json` (21 kontrakter).

Øvrige rettelser mod koden:
- `AGENTS.md`: stack Vite 7/MUI 7 → Vite 8/MUI 9 (+ docx); pre-commit-beskrivelsen manglede `check:contract-verification -- --staged` og de betingede manifest-/værktøjskontroller; commit-msg-hooken (bart `@`) nævnt; ad hoc-start bruger `npm run dev:e2e` i stedet for to manuelle kommandoer; slettede inputmekanismer henviser til `form-contract.md` §12 i stedet for en dato; release-gaten (`verify:release`) tilføjet tabellen; `allowScripts`-reglen flyttet fra pre-push-punktet til advisories.
- `README.md`: `src/data/KRLrates.ts` → `src/data/krlRates.ts` (filen hedder med småt; Windows skjulte fejlen); `check:commit` omfatter også kvalitetsværnene; folkepensionsalderens datafiler tilføjet listen over løbende data; `test:file`, `test:e2e` og `verify:release` tilføjet scripts; statuslinjen siger version 1.0.
- Historik fjernet: 1232 kørsler/77 tests, «90 sekunders timeout … indtil det blev målt», «skete 2026-09-04», «Beslutning 2026-08-19 (brugerkrav)», «udviklerens krav 2026-11-24», «SLETTET (2026-07-25)», «senest målt … 2026-11-02», «lå tidligere uden for ethvert projekt», «Autofill-suggest er implementeret 2026-09-07».
- Afkortet med henvisning til ejeren: Form-kerneregel (`form-contract.md`, `input-field-behavior-contract.md`), Desktop-only gate (`app-shell-contract.md` §5), Tests (`src/__tests__/AGENTS.md`). Save/load-afsnittet er bevaret ordret (udviklerens persistensregler) og har kun fået en henvisning.
- Ingen henvisninger til `docs/review/`, `docs/testing/`, `docs/brugerfund-der-skal-rettes.md`, `docs/dependency-update-*` eller `docs/oprydning-1.0/` i de to filer.

Til `src/__tests__/AGENTS.md` (anden agent): intet af stykke 6-`AGENTS.md`-punkterne hører hellere dér. E2E-konventionerne (6/B16, 6/B17, 7/B10) står i `AGENTS.md` §E2E-suiten, fordi resten af E2E-reglerne bor dér; vil den anden agent samle E2E-metodik i testpolitikken, bør hele §E2E-suiten flyttes samlet.

Uden for mine filer (til hovedagenten):
- Det lokale `node_modules` har `minimatch` 11.0.5, mens lockfilen siger 11.0.10 (`npm ls minimatch` viser «invalid»). `npm ci` mangler efter seneste afhængighedscommit.
- `CLAUDE.md` bruger stadig «greenfield» om mandatet; `AGENTS.md` siger nu «refaktoreringer … også omfattende og fundamentale» med vedligeholdsfasens forbehold (se (c)1).

## (b) Konflikter kode ↔ udviklerafgørelse

Ingen.

## (c) Uafklarede tvivlstilfælde

1. **Mandatets omfang i vedligeholdsfasen.** `AGENTS.md` gav et «bredt kodemandat» til «omfattende, fundamentale og greenfield-refaktoreringer … Omfang er ingen hindring». Jeg har bevaret mandatet (ingen godkendelse for intern refaktorering, breaking interne API'er tilladt), fjernet ordet «greenfield» og tilføjet: «I vedligeholdsfasen udspringer en omlægning af et konkret problem (fejl, uklarhed, dobbelt logik), ikke af ønsket om en ny arkitektur.» Persistensgrænsen og godkendelsesgates er ordret uændrede. Spørgsmål til udvikleren: Skal programmeringsassistenten stadig kunne lave store omlægninger af koden uden at spørge, så længe brugeren intet mærker, eller skal større omlægninger nu forelægges først? **Anbefaling:** behold formuleringen som skrevet – mandatet uden godkendelse, men begrænset til omlægninger med et konkret problem bag; ret `CLAUDE.md` tilsvarende.
