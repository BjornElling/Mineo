# Mineo Erstatningsberegner

Mineo er en browserbaseret erstatningsberegner til arbejdsskadesager. Regler for udvikling står i `AGENTS.md`.

Appen er udviklet i TypeScript og kører 100 % client-side. Alle data bevares lokalt i browseren og kan eksporteres/importeres som filer af typen `.eo`.

## Kom i gang

Forudsætninger:
- Node.js 26 LTS (mindst 26.13.0)
- npm 12 (mindst 12.2.2)
- Git

Installation:
```bash
git clone https://github.com/BjornElling/mineo.git
cd mineo
winget upgrade --id OpenJS.NodeJS.LTS --exact   # Windows med MSI-installation; ellers: nvm install
npm install --global npm@12.2.2
node --version; npm --version # i en NY terminal: mindst 26.13.0 og 12.2.2
npm ci
```

En lavere Node accepteres ikke, heller ikke lokalt: `npm install`/`npm ci` (engine-strict), `npm run`/`npx`
(`devEngines.runtime`) og Vite/Vitest/Playwright – også startet fra editoren – stopper med en anvisning på
opgraderingen. Se `scripts/runtime-requirements.mjs`.

Start udviklingsserver:
```bash
npm run dev
```

Åbn: `http://localhost:3000`

Start procesrente som standalone-app:
```bash
npm run dev:minprocesrente
```

## Scripts

Udvikling:
```bash
npm run dev                  # Mineo-appen
npm run dev:minprocesrente   # standalone procesrente-app
npm run preview              # preview af produktions-build
```

Build:
```bash
npm run build                # bygger Mineo (build:mineo)
npm run build:minprocesrente # bygger standalone procesrente-app
npm run build:all            # bygger begge apps
```

Kvalitetstjek:
```bash
npm run check:types     # alle fire TypeScript-projekter under ét
npm run typecheck       # kildekode (tsconfig.app.json)
npm run typecheck:test  # testkode (tsconfig.test.json – egne globals)
npm run typecheck:e2e   # Playwright-suiten (tsconfig.e2e.json)
npm run typecheck:node  # vite-konfigurationerne (tsconfig.node.json)
npm run check:commit    # typecheck, lint og kvalitetsværn (kernen i pre-commit)
npm run lint            # eslint (--max-warnings 0)
npm run test            # samlet typecheck efterfulgt af hele testsuiten (Vitest)
npm run test:file -- <sti>  # udvalgte testfiler
npm run test:watch      # Vitest i watch-mode
npm run test:e2e        # Playwright-suiten mod et isoleret build
npm run verify:release  # hele release-gaten, som CI kører
```

I PowerShell bruges `npm.cmd`, når flag skal sendes videre til et script. PowerShell fjerner ellers
separatoren `--` fra `npm.ps1`, og npm 12 afviser derefter fx `--project` som et ukendt npm-flag:
```powershell
npm.cmd run test:e2e -- --project=chrome-desktop
```

Hvis Windows stadig finder den gamle npm efter den globale opdatering, ligger Node-mappen før
brugerens npm-mappe i PATH. Prioritér den opdaterede npm i den aktuelle PowerShell og kontrollér igen:
```powershell
$mineoNpmPrefix = npm.cmd prefix --global
$env:Path = "$mineoNpmPrefix;$env:Path"
npm.cmd --version
```

Data:
```bash
npm run import:loen     # importér offentlige løndata (KL/RLTN) fra Excel
```

## Data der skal opdateres løbende

- EAL/ASL-satser i `src/data/lovbestemteRates.ts`
- Statistiske satser i `src/data/statistiskeRates.ts`
- Rentesatser i `src/data/interestRates.ts`
- Private løndata i `src/data/overenskomstRates.ts`
- Offentlige løndata (KL/RLTN) via `npm run import:loen`
- KRL-reguleringssatser i `src/data/krlRates.ts`
- Kapitaliseringsbekendtgørelser i `src/data/kapitalisering/kapitaliseringsbekendtgoerelser.ts`
- Sygedagpengesatser og obligatorisk pension (OP) i `src/data/sygedagpengeRates.ts`
- Folkepensionsalderen ved lovændringer i `src/data/folkepensionAlderRates.ts` og
  `src/data/kapitalisering/forhoejetPensionsalderEvents.ts`

## Hjælpefiler til opdateringer

- Overenskomst: `docs/vejledninger/tilfoej-overenskomst.md`
- Kapitaliseringsbekendtgørelser: `docs/vejledninger/tilfoej-kapitaliseringsbekendtgoerelse.md`

## Licens

MIT License, se `LICENSE`.

## Kontakt

Bjørn Elling
- GitHub: [@BjornElling](https://github.com/BjornElling)
- Mail: bel@fho.dk

---

**Status**: Version 1.0 – offentliggjort og vedligeholdes med fejlrettelser og afgrænsede forbedringer.
