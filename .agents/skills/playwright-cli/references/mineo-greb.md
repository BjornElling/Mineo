# Mineo: de faste greb

Gentagne fejlgreb i browserstyringen koster mere tid end Mineo selv. Følg disse regler, før en handling
gentages eller registreres som fejl. `playwright-cli` står nedenfor for `node .agents/tools/playwright-cli.mjs`.

## Locator-rækkefølgen er fast

Brug den første mulighed, der kan bruges, og gå aldrig direkte til en rå CSS-selector:

1. `data-mineo-field-address` er Mineos ENESTE feltidentitet i DOM (`keyboard-navigation.md` §Feltidentitet)
   og sidder på selve det fokuserbare element. Den er entydig også når to felter deler synligt navn, og den
   skelner tabelrækker via `entityId`. Find adressen med `eval` og målret den derefter:
   ```powershell
   playwright-cli -s=chrome --raw eval "JSON.stringify([...document.querySelectorAll('[data-mineo-field-address]')].map(el => el.getAttribute('data-mineo-field-address')))"
   playwright-cli -s=chrome click "[data-mineo-field-address='<den ordrette adresse>']"
   ```
2. Ellers en frisk snapshot-`ref` fra samme kommando-kæde.
3. Ellers en Playwright-rolle-locator (`getByRole('button', { name: 'Slet rækken' })`), afgrænset til
   en række med `.filter()`/`.nth()`, når navnet går igen.

Rå CSS med accessible name (`input[aria-label=Årsløn]`) fejler på manglende citationstegn, på mellemrum i
labels, på felter uden `aria-label` og på strict-mode, når navnet går igen. Brug den ikke.

## Snapshot-refs er kun gyldige indtil næste re-render

Refs som `e569` invalideres af ethvert valg, enhver commit og enhver navigation, og præfikser (`e1e17`,
`f2…`) hører til én bestemt browserkontekst. Sammensæt aldrig refs på tværs af kommandoer, og genbrug aldrig
en ref fra en tidligere turn eller session. Skal flere handlinger udføres i træk efter en re-render, brug
feltadresse eller rolle-locator i stedet.

## Mineo-felter er read-only, indtil editoren er åbnet

Direkte `fill` timeouter på både formular- og tabelfelter. Den korrekte sekvens er altid `dblclick` → `fill`
→ `Tab`/`Enter` (settle). Det er dokumenteret produktadfærd, ikke et fund.

## `beforeunload` håndteres FØR navigation, ikke bagefter

Når sagen har afsluttede ændringer, åbner `reload`, `goto` og browser tilbage/frem produktets
beforeunload-dialog. Dialogen holder kaldet åbent, til CLI'ens 60-sekunders timeout rammer, og derefter
afvises `snapshot`, `run-code` og `reload` med modal state. `page.on('dialog')` inde i `run-code` fanger den
ikke. Kør derfor altid navigation som:

```powershell
playwright-cli -s=chrome reload      # rammer dialogen og timeouter – forventet
playwright-cli -s=chrome dialog-accept
playwright-cli -s=chrome snapshot
```

`dialog-accept` uden aktiv dialog giver exit 1 – kontrollér med `snapshot`, om dialogen allerede er væk, før
accept gentages.

## Kommandofladen er den, `--help` viser

Kontrollér `playwright-cli --help <kommando>` før en ukendt kommando bruges. Kendte faldgruber:

- Der findes ingen `wait-for-time` og ingen `pageerrors`. Brug `snapshot` (som venter selv) og `console`.
- `console` tager niveauet `warning`, ikke `warn`.
- `screenshot` tager en target-locator, ikke en filsti; filnavn sættes med `--filename=…`.
- `open` har ingen `--viewport-size`; brug `resize <w> <h>` efter `open`.
- Viewporten er 1280×720 som standard. Sæt den eksplicit med `resize` efter hver `open`, og verificér den,
  før et screenshot bruges som viewport-evidens.
- Hver kommando skal bære `-s=<session>` præcis én gang. Manglende option rammer default-sessionen
  ("browser default is not open"); to gange giver sessionsnavnet `chrome,chrome`.

## PowerShell-quoting ved `run-code`

Indre dobbelte anførselstegn splitter kommandoen, før CLI'en ser den, og `window` findes ikke i
`run-code`-omgivelserne (brug `page.evaluate`). Skriv derfor kode med mere end ét udtryk til en fil og kør den
med `--filename` i stedet for at escape den inline:

```powershell
Set-Content -Path test-results/playwright-cli/step.js -Value $code -Encoding utf8
playwright-cli -s=chrome run-code --filename=test-results/playwright-cli/step.js
```

Hold `run-code`-scripts korte. Et samlet setup-script, der fejler på locator nr. 7, efterlader en halvt
etableret tilstand, som ikke kan bruges som baseline; små trin med frisk locator pr. trin er hurtigere.

## Serverstart

Start aldrig Vite via `node vite.js` eller sammensatte `Start-Process`-kommandoer. Brug projektets egne
scripts, som allerede er `--open`-fri, og vent på, at porten faktisk svarer, før browserarbejdet begynder:

```powershell
npm run generate:build-info
Start-Process npm.cmd -WindowStyle Hidden -ArgumentList @('run','dev:e2e','--','--port','4173')
```

Verificér med et HTTP-svar (ikke en fast ventetid), og find den PID, der reelt ejer porten, med
`Get-NetTCPConnection -LocalPort 4173`, før en proces stoppes. En forudkendt PID er ikke evidens.

## Klar-orakel efter navigation

URL'en alene er ikke et færdigthedsorakel. Mineos sider er lazy-loadede og kan kortvarigt vise shellen med et
tomt `main`; vent på den route-specifikke synlige sidekontrol eller tekst, før scenariet fortsætter.
