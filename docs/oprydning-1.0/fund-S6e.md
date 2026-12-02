# Fund S6e – C-punkter fra udtræk 1, 4, 5 og 7

## (a) Behandlede punkter

- **1/C7 (typet projektion for afledte consumers): lukket.** Reglen står som norm i
  `docs/architecture/eo-row-evaluation-architecture.md` §1 (`eoValues` er en læseprojektion; tælling/label/selector af en
  kontekst-rød dato læser også issue-projektionen). Mekanismen findes: `createTrackedInputReader(…, { includeContextIssues: true })`
  (`src/inputCore/inputReader.ts`), brugt af svie/smerte-, TAF- og EO-projektionen i
  `erstatningsopgoerelseReaderProjection.ts`. De consumers, der motiverede reglen (kontrolfanernes ferie-/TAF-/overlaptælling),
  er afviklet. Intet generelt værn; accepteret som norm uden værn (jf. fund-G6b).
- **4/C2 (kontroltabellens «Ja (sidste værdi under 6 måneder før)» og sammentællingsuoverensstemmelse): bortfaldet og
  oprettet.** Sammentællingen (`control:sammentaelling_mismatch`) er væk med kontrolfanerne. Teksten levede videre i
  `eoRowIndkomstRows.ts` som `displayValue` på en ok-række, men ok-rækker vises ingen steder efter afviklingen
  (`extractStructuredMessage`/`extractStatusMessage` returnerer intet for `ok`). Den døde tekst er erstattet af «Ja».
  Toleranceregel (inden for grænsen ok, ud over den rød «Nej (kun indtil …)») er nu låst af ny test i
  `src/__tests__/domain/eoRowEvaluation/eoRowIndkomstRows.reguleringsCoverage.test.ts`, der læser kildens slutdato fra
  samme opslag som rækken. En misvisende testtitel i samme fil er rettet.
- **5/C3 (tekstknapper uden fokusflade): ingen fejl; værn tilføjet.** `InlineActionButton`, `LazyChunkRecoveryNotice` og
  `SpecifikationDownloadBox` er MUI-`Button` med fokus-ripple (temaet slår ikke ripple fra) og bærer
  `data-mineo-focusable-button`. `Overlay`s knap er en MUI-`IconButton` («Luk besked»), som efter KN bevidst står uden for
  Tab-ringen. Kun bare knapper (`<button>`/`component="button"`) mangler en egen fokusmarkering, og de to, der findes
  (`TextLinkButton`, «Nulstil»), har `.text-action-button`. `page-component-contract.md` §5 (tekstknappers fokusmarkering)
  er præciseret, og ny AST-regel `a11y/bare-text-button-focus-surface` (`src/__tests__/quality/architecture/rules/linkRules.ts`,
  registreret i `architectureRules.ts` og testens id-liste) kræver klassen på bare knapper under `src/components/`.
- **5/C5 (dækningshuller):**
  - Afledt rød markering efter skift af skadestype: lukket med ny test i
    `src/__tests__/domain/erstatningsopgoerelse/eoDateBoundsFieldIssues.test.ts` (samme svie/smerte-dato er lovlig ved
    erhvervssygdom og får `bounds`-fejl på cellens adresse ved arbejdsulykke). Evalueringen er en ren funktion af input, så
    skiftet kræver ingen browserprøve.
  - Meget unge skadelidte: lukket. Kapitalisering under tabellens laveste alder giver `kapitaliseringsalder-under-minimum`
    (`eetKapitaliseringCalculation.test.ts`), pensionsalder for årgang 2000/2023 er testet (`folkepensionAlderRates.test.ts`,
    `eetMerErstatningPensionsalderCalculation.test.ts`), forsørgertab interpolerer for 0 år og 9 måneder
    (`forsoergertabCalculation.test.ts`).
  - PWA-filåbning og native filvælgere: varigt kendt hul, skrevet i `src/__tests__/AGENTS.md` §12. launchQueue-consumeren
    er dækket af `e2e/pwa-file-open.spec.ts`; selve OS-dobbeltklikket og browserens dialoger kan ikke drives automatisk.
- **7/C3 (opdeling af `AnsaettelsesforholdCard.tsx` og `IndtaegtFoerSkadenSection.tsx`): udeladt.** En liste over mulige
  omlægninger er ikke en regel eller et hul; kodemandatet (AGENTS.md §Mandat) dækker omlægningen, når den bliver aktuel, og
  filstørrelsen kan ses af koden selv.
- **7/C5 (dokumentlayout):**
  - Lang «Beregnes som»-tekst mod labelen i PDF: reel fejl, rettet. `writeLeftRightText` i `src/pdf/infrastructure/pdfWriter.ts`
    klemte venstrekolonnen til mindst 30 mm, også når højreteksten kun levnede mindre; venstreteksten blev da tegnet oven i
    højreteksten. Nu flyttes højreteksten til egne linjer, når venstretekstens bredeste ord ikke kan stå ved siden af den.
    Uændret output i alle tilfælde uden overlap. To nye tests i `src/__tests__/utils/pdf/pdfWriter.test.ts` (den ene fejler
    uden rettelsen); reglen står i `document-output-contract.md` ved writer-API'erne. Alle PDF- og dokumenttests grønne.
  - Én linje alene på en næsten tom side før bilagene: afgjort af udvikleren og gennemført, se (b).

## (b) Forelæggelser til udvikleren

1. **Enkeltlinjer alene på en side i PDF: afgjort og gennemført.** Udvikleren godkendte anbefalingen: PDF-writerens
   ombrudte tekst (`writeStyledWrappedText` i `src/pdf/infrastructure/pdfWriter.ts`) flytter et afsnit på højst tre linjer
   samlet, og et længere afsnit har mindst to linjer på hver side af et sideskift; kun et afsnit højere end en hel side
   brydes uden hensyn. Reglen står i `document-output-contract.md` §B4.1 og er låst af fire tests i
   `src/__tests__/utils/pdf/pdfWriter.test.ts` (tre fejler uden rettelsen). Dokument-, PDF-, Word- og golden-tests er
   grønne uden ændrede golden-data.
