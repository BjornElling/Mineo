# Fund G6b – `docs/architecture/` (beregning, dato, dokument, EO-clamping, EO-rækkeevaluering)

Ændrede dokumenter: `calculation-architecture.md`, `date-interval-performance-architecture.md`,
`document-output-architecture.md`, `eo-clamping-pipeline-architecture.md`, `eo-row-evaluation-architecture.md`.

Rettet drift ud over udtræk:
- `eo-clamping-pipeline-architecture.md`: «via EOBeregningTab» → downloadgaten (komponenten hedder
  `EOberegningTab` og blokerer ikke selv); EET-afskæringernes dato er virkningsdato, ellers afgørelsesdato;
  klage ophæver de to EET-grænser, ikke differencekravet («alle tre» var forkert); «EOBeregning» → dokumenterne;
  «målarkitektur», «kan fortsat», «ikke længere» fjernet.
- `eo-row-evaluation-architecture.md`: gatens symbol er `evaluateErstatningsopgoerelseDownloadGates`.
- `date-interval-performance-architecture.md`, `document-output-architecture.md`: historik-/«fortsat»-formuleringer.

## (a) Behandlede rapportpunkter

- 1/B2: indarbejdet i `calculation-architecture.md` §Placering.
- 1/B3: ikke behandlet her – hjemmet er `input-architecture.md` (G6a).
- 1/B4: indarbejdet i `document-output-architecture.md` §Domæne- og livscykluslag.
- 1/B14: indarbejdet i `document-output-architecture.md` §Domæne- og livscykluslag (efterprøvet mod
  `eetEfterEalDocument.ts`/`differencekravDocument.ts`).
- 1/B15: indarbejdet i `eo-row-evaluation-architecture.md` §1. Reglen håndhæves ikke mekanisk; se (c).
- 2/B6: indarbejdet i `calculation-architecture.md` §Placering.
- 6/A24: forkastet her – se (c).
- 6/B10: ikke behandlet her – liveness-delen hører i `contract-topology-procedure.md` (G6a).
- 6/B23: indarbejdet i `eo-row-evaluation-architecture.md` §2, i rettet form: kun builderne for lønindkomst,
  offentlige ydelser og SFGG får afgrænsede projektioner; de øvrige builders får hele `ctx.eoErrors`
  (`eoRowBuilderRegistry.ts`). Påstanden «aldrig hele `eoErrors.all`» om alle builders er ikke sand, og der
  findes ingen regel i `inputBoundaryRules.ts`, der håndhæver den.
- 6/C5: indarbejdet i `document-output-architecture.md` §Verifikation (efterprøvet: ingen renderer eller
  parser i `package.json`). Kildens delpunkt om den fulde EET-kæde for alle kombinationer er ikke indarbejdet;
  se (c).
- 7/B1: indarbejdet i `calculation-architecture.md` §Regulering (efterprøvet mod `reguleringOpslag.ts`).
- 7/B9: delvist indarbejdet – `Block[]`/`DocumentComposer` og intet globalt download-register i
  `document-output-architecture.md`; ingen `carryForwardSeries` i `calculation-architecture.md` §Regulering.
  Resten: se (c).

## Hovedagentens lukning af (c) og fund-G6a (c)

- G6b (c)1, 6/A24: forkastet. Den samlede advarselsrække er forældet (én linje pr. periode). «-»-delpunktet og
  de to øvrige var låst af `eoInspektionLoenCoreModel*`-tests, der forsvandt med kontrolfanerne; reglerne er
  interne følger af motoren (ingen række uden sats/satsår) og kræver ikke en kontraktregel.
- G6b (c)2 / G6a (c)1, 7/B9: `dateRanges.ts` står i `input-architecture.md` §6. Build-asset-fravalget flyttes til
  stykke 6 (`AGENTS.md`, build/release).
- G6b (c)3, 1/B15: accepteret som norm uden værn.
- G6b (c)4, 6/C5 EET-kæden: flyttes til stykke 6 (`src/__tests__/AGENTS.md`, kendt dækningshul).
- G6a (c)2: kommentaren i `contractCoverageMatrix.test.ts` peger nu på `input/derived-values-are-not-input-writes`.
- G6a (c)3: historikken i `fieldAttentionBlink.ts`-headeren er fjernet; «fortsat» fjernet i reglens rationale.

## (b) Konflikter kode ↔ udviklerafgørelse

Ingen.

## (c) Uafklarede tvivlstilfælde

1. **6/A24 (EO-rækkeregler).** Delpunktet «to beløbsfri dagpengeperioder samles i én advarselsrække» er
   forældet: `eoRowIndkomstModelIndependent.test.ts` låser nu én linje pr. beløbsfri periode med rækkens periode.
   De tre øvrige delpunkter («-» for manglende øvrige fraværsdage, ingen offentlig løndag før første gældende
   regulering, ingen svie/smerte-satsdag uden satsår) er beregnings-/visningsregler, ikke arkitektur; deres hjem
   er `eo-snapshot-contract.md`/`periodisering-contract.md`. De nævnte `eoInspektionLoenCoreModel*Independent`-
   tests findes ikke, så delpunkterne er ikke efterprøvet.
2. **7/B9, resten uden hjem i mine dokumenter.** Headless dropdown-kerne, fælles EO/EET-forligseditor,
   `GridSpec`, feature-VM-lag og settings-register hører i `input-architecture.md` (G6a); IndexedDB key/value vs.
   append-only log hører i `undo-redo-architecture.md` eller persistens (G6a). `dateRanges.ts`
   (`src/config/dateRanges.ts`) som ét katalog hører i `date-contract.md`, ikke i interval-performance-
   dokumentet. Build-asset-fravalget (fælles `public/`, standalone-efterbehandling) har intet oplagt hjem i
   `docs/architecture/`.
3. **1/B15 (`eoValues`).** Reglen er skrevet ind som norm, men der findes intet værn, og jeg har ikke kunnet
   efterprøve, at alle consumers, der tæller eller labeler en kontekst-rød dato, faktisk læser issues.
4. **6/C5, EET-kæden.** Om den fulde EET-kæde engine → snapshot → UI → dokument skal dækkes for alle
   kombinationer, er et åbent testdækningsspørgsmål uden arkitekturhjem; det hører i `src/__tests__/AGENTS.md`
   eller EET-kontrakten.
