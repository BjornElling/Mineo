# Fund – gruppe G4

Dokumenter: `persistence-contract.md` (PC), `schema-evolution.md` (SE), `app-settings.md` (AS), `undo-redo-contract.md`
(UR), `calculation-data-contract.md` (CD), `domain-boundary-contract.md` (DB), `periodisering-contract.md` (PD). Alle
syv er efterprøvet afsnit for afsnit, rettet og stemplet 2026-12-01.

Rettet mod koden (koden har ret):
- UR §2: browserens tekstfortrydelse spærres ikke i et åbent felt; Mineos undo/redo er blot uvirksom (samme regel som
  `keyboard-navigation.md`). Editorstatus læses synkront af editorregistret.
- SE Regel 1.2: `MISSING_PERSISTED_FIELD_POLICIES` er ikke tom – den rummer Årsløns fem overenskomstfelter
  (`silentDefault`, filer før 3.17). SE §3.1 manglede issue-kategorien `missingHistoricalField`.
- SE §3.1a og PC §3: sessionen accepterer alle versioner i `PERSISTED_DATA_VERSION_HISTORY`; typen i PC-kodeblokken
  var forkert (`persistedDataVersion` skrives som `typeof PERSISTED_DATA_VERSION`).
- SE Regel 1.1: «efter version 1.0» er fjernet (tvetydigt nu, hvor programmet er 1.0); reglen gælder ethvert nyt felt.
- AS: de to beregningstekniske valg læses også af `resolveLoenudviklingFieldWarnings` (manuel lønudviklings udløb), ikke
  kun af `buildEoIndkomstRows`. Startsiden er Om-siden («Om» i sidemenuen), ikke «Mineo-siden». «ny brugerhandling»
  → «ny række». Dobbeltbeskrivelsen af fælles commit på tværs af faner er samlet ét sted; «som hidtil» fjernet.
- DB §10: forligsfelterne står på «EET oplysninger» (de reducerer både EAL-kravet og differencekravet), ikke på
  Differencekrav-fanen; «store-slice» → det ene inputaggregat. DB §9: bilaget hedder «Midlertidigt EET».
- PC §3.8a: `CaseResetOperations` er den eneste, der rydder efter policyen; nøglerne leveres af manifestets
  `getCaseScopedSessionStorageKeys`. Brudt henvisning «§3.7» → «§3 pkt. 7».
- SE §3.1: brudt henvisning «persistence-contract §6.3 "Rapportér tab …"» (citatet findes ikke) → PC §6 pkt. 4 og 6.
- SE §3.2: sub-skemaerne merges ikke; deres `.shape` spredes ind i ét `z.object(...).strict()`.
- PD §6/§7: brugervendte navne («Evt. ferie i TAF-perioden», «Antal fraværsdage (mandag-fredag)»); «kontrol» →
  CSV-dagsgrundlaget.
- Gentagelser: de fire historiske udviklingsfelter har nu ét hjem (PC §1.1); AS og SE henviser. SE §3.4a henviser
  til PC §9 i stedet for at gentage reglen om `rejectedInputs`-oversættelse.
- Historik fjernet: datoer i overskrifter og undtagelser, «BB-394/395», «BB-187», «udviklerafgørelse 2026-10-02».
- CD og PD i øvrigt sande; kun stempel og de nævnte tilføjelser.

## (a) Behandlede rapportpunkter

- udtraek-1/A49 (sidste punkt, standardværdier gælder ikke Årsløn): forkastet for G4 – hører til `aarsloen-contract.md`
  (G5); afvisningen er forældet, `aarsloenNewCaseSeed.ts` bruger Indstillingernes standardværdier (jf. udtraek-2/A3).
- udtraek-1/A58: indarbejdet i AS §Kontrakter (skjult sagsdata, brevhoved, beregningsteknisk rækkefølge og «0»).
- udtraek-1/A69: indarbejdet i SE §3.1b («Nye valideringsregler gælder også ældre filer»).
- udtraek-1/B7: indarbejdet i PC §3.8a (sagsnære oplysninger kun i lager med sagens rækkevidde).
- udtraek-1/B17: indarbejdet i PC §3.8a («Ugemt arbejde», `hasChangedOpenDraft`).
- udtraek-2/A43: indarbejdet i DB §6.4 pkt. 8.
- udtraek-2/C5: afklaret uden ændring – `docs/domain/eet/differencekrav.md` dokumenterer, at ældre filer uden de to
  toggles får `true` ved load, og schemaets default er `true`.
- udtraek-3/B4: indarbejdet i SE §3.1b.
- udtraek-4/A5: persistensdelen står i UR §1; dokumenternes kronologiske rækkefølge hører til
  `document-output-contract.md` (G3).
- udtraek-4/A9: indarbejdet i SE §3.1b pkt. 5.
- udtraek-4/A27: allerede indarbejdet i IFB §3.6 (G1); intet til PD.
- udtraek-4/A30: indarbejdet i PD §3A pkt. 4 og «Bevidst forskel».
- udtraek-4/B5: «Samlet løn»-delen indarbejdet i PD §3A pkt. 5. Delen om rækker med kun tillæg/pension i bilaget er
  forkastet: den kunne ikke genfindes som selvstændig regel i koden.
- udtraek-4/B6: indarbejdet i SE §3.1b (load-alias i læsningen, `canonicalYdelsestypeKey`).
- udtraek-5/A2: indarbejdet i PC §3.8a («Ugemt arbejde»). G5 skal ikke gentage den i `app-shell-contract.md`.
- udtraek-5/A3: indarbejdet i PC §3.8a. Princippet «en handling, der ikke sletter, advarer ikke» hører til
  `critical-action-contract.md` (G3).
- udtraek-5/A7: indarbejdet i AS §Kontrakter (første punkt) og i undtagelsen («virker straks»).
- udtraek-5/A8: indarbejdet i AS («Brevhovedet er et tilbud»).
- udtraek-5/A9: indarbejdet i AS («Rækkefølgen er betydningsbærende»).
- udtraek-5/A11: persistensdelen indarbejdet i UR §1 (sessionsenvelope og F5; henviser til FC §9).
- udtraek-5/A20: indarbejdet i AS («Normal åbning af app/PWA»).
- udtraek-5/B2: indarbejdet i PC §5 pkt. 5.
- udtraek-5/B6: forkastet – kontrolfanerne er afviklet; `eo-snapshot-contract.md` §6.3 dækker de gamle indstillinger.
- udtraek-6/A2: indarbejdet i PC §1.1.
- udtraek-6/A6: indarbejdet i PC §5 «Filvælger og filmål».
- udtraek-6/A8: indarbejdet i PC §7.
- udtraek-6/A9: indarbejdet i PC §6 pkt. 9.
- udtraek-6/A10: forkastet – kontrolfanerne er afviklet (EOS §6.3).
- udtraek-6/A11: forkastet – udtrækket tager fejl: `defaultFuldLoenUnderFerie` er `true` i `DEFAULT_APP_SETTINGS`;
  testens `false` er en ikke-standardfixtur, der beviser, at indstillingen virker. Standardværdien ejes af koden.
- udtraek-6/A24: forkastet for PD – præsentationsregler for EO-rækker, ikke periodisering; hører til
  `docs/architecture/eo-row-evaluation-architecture.md` (G6).
- udtraek-6/B5: fingerprint-/provenienssætningen indarbejdet i CD §2 pkt. 4; testmetodikken hører til
  `src/__tests__/AGENTS.md` (arbejdsstykke 6).
- udtraek-6/B13: indarbejdet i SE §3.1a og Del 4A.
- udtraek-6/B20: klient-id-delen indarbejdet i PC §5; loggerdelen hører til `error-contract.md` (G3).
- udtraek-6/B21: indarbejdet i PC §5 («Eksterne filændringer»).
- udtraek-6/B22: afklaret – ingen modstrid. Håndtag og metadata (begge IndexedDB) skrives og slettes i én
  transaktion; id'et ligger i `localStorage` og er et andet lager. Begge forhold står nu i AS.
- udtraek-6/C3: overladt til arbejdsstykke 6 (åbent punkt); CD §2 pkt. 3 forbyder allerede opdigtet proveniens.
- udtraek-6/C4: overladt til arbejdsstykke 6; SE §3.1a siger nu, at fixturerne er rekonstruerede.
- udtraek-6/C8: overladt til arbejdsstykke 6.
- udtraek-7/A6: indarbejdet i PC §5 «Filvælger og filmål».
- udtraek-7/A9: indarbejdet i PC §6 pkt. 10 med henvisning fra SE §3.1b.
- udtraek-7/B5: indarbejdet i SE §3.1b pkt. 4.
- udtraek-7/B6: indarbejdet i PC §5 (størrelse før fingerprint, tidsstempel er ikke bevis, revision før `close()`),
  PC §6 pkt. 9 (annulleret valg vs. afbrudt læsning, sene svar) og AS (standardmappens opslag og fallback).
- udtraek-7/B9 (delen «load fylder aldrig en fil op med app-defaults»): allerede i AS §Kontrakter; resten hører til
  `docs/architecture/` (G6).

## (b) Konflikter kode ↔ udviklerafgørelse (forelægges)

Ingen.

## (c) Uafklarede tvivlstilfælde

1. **SE Regel 1.3 (skema-default skal være den passive tilstand) mod flere defaults på `'Ja'`/`true`.** Fx
   `kravPaaSvieSmerteGodtgoerelse`, `kravPaaTabtArbejdsfortjeneste`, `komprimerBeregningEfterFoersteOpgoerelse`
   (`'Ja'`), Årsløns `fuldLoenUnderFerie`/`retTilSjetteFerieuge` og EET's differencekrav-toggles (`true`). Brugeren
   ser i dag: en ældre fil uden et af felterne får `Ja`/slået til ved load, uden advarsel. For differencekrav-togglene
   er det en dokumenteret afgørelse (`differencekrav.md`); for de øvrige kan det ikke ses, om felterne fandtes i alle
   udgivne filer, så defaulten aldrig rammer en udgivet fil. Reglen er ikke ændret. Anbefaling: præcisér Regel 1.3
   til «et felt, der tilføjes efter en udgivelse», eller lad Regel 1.2's udtrykkelige valg erstatte den.

## Noter til hovedagenten (ikke kontraktændringer)

- Kodekommentarer med forkerte §-henvisninger: `src/utils/fileLoad.ts:95` og
  `src/__tests__/utils/fileLoad.normalLoad.test.ts:356` citerer «persistence-contract §6.3 "Rapportér tab eller strip
  via preflight"» (citatet findes ikke; reglen er PC §6 pkt. 4/6); `persistenceLoadApply.test.ts:190` og
  `testCommentLanguageGuard.test.ts:60–73` kalder load-applys to faser «§10» (det er PC §11);
  `midlertidigtEetTransientInjection.ts:221` henviser til DB «§10» (det er §9 pkt. 10); kommentaren i
  `appSettingsSchema.ts:139–143` siger «eneste produktions-callsite er buildEoIndkomstRows» (også
  `resolveLoenudviklingFieldWarnings`).
- DB §6.1 pkt. 7–10 er EET-beregningsregler (afløsning, `FS tilbageholdt EET`, advarslen om ikke-endelig efter
  endelig) i en grænsekontrakt. De er sande, men hører emnemæssigt til `eet-snapshot-contract.md` (G2-ejet), hvis
  hovedagenten vil samle dem.
- PC §3.8a ejer nu reglen om, at Mineo ikke viser gemt-status/filnavn (udtraek-5/A2–A3); G5 bør henvise dertil.

## Afslutning (hovedagenten, 2026-12-01)

- c1: lukket uden adfærdsændring – SE Regel 1.3 er præciseret: den passive default er udgangspunktet, og et
  udtrykkeligt valg efter Regel 1.2 går forud.
- Noterne om kodekommentarer er rettet (`fileLoad.ts`, `fileLoad.normalLoad.test.ts`, `persistenceLoadApply.test.ts`,
  `testCommentLanguageGuard.test.ts`, `midlertidigtEetTransientInjection.ts`, `appSettingsSchema.ts`).
- DB §6.1 pkt. 7–10 bliver stående: reglerne er sande og står kun ét sted.
