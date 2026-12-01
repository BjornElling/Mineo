# Fund – G6a (`docs/architecture/`: input, contract-topology, auth-gate, undo-redo)

Ændrede dokumenter: `input-architecture.md`, `contract-topology-procedure.md`, `auth-gate-architecture.md`,
`undo-redo-architecture.md`.

## (a) Behandlede rapportpunkter

- udtraek-1/B3: indarbejdet i `input-architecture.md` §1.8 («Hvor en regel skal bo …»).
- udtraek-6/B10: liveness-delen (bart testfilnavn holder ikke en reference i live; symboler i kommentarer og
  strenge tæller ikke) indarbejdet i `contract-topology-procedure.md` §«Hvad de øvrige kontraktværn håndhæver».
  Efterprøvet mod `contractReferenceLiveness.test.ts` (`stripCommentsAndStrings`, basename-testen). Testdelen
  (importformer, bracket-storage, regelregistret) er stykke 6 / `src/__tests__/AGENTS.md`.
- udtraek-7/B9: indarbejdet i `input-architecture.md` §6 «Fravalgte retninger» for: headless dropdown-kerne,
  EO/EET-forligseditor (`forligInputPort`), feature-VM-lag, `GridSpec`, settings-register, `dateRanges.ts`,
  IndexedDB-databaserne over `indexedDbStore.ts` (efterprøvet: tre databaser – filhåndtag, app-settings, log).
  IKKE taget her (overladt til G6b): `Block[]`/`DocumentComposer`-grænsen og «intet globalt download-register»
  (`document-output-architecture.md`) samt «ingen universel `carryForwardSeries`» (`calculation-architecture.md`).
  «Load fylder aldrig en fil op med app-defaults» står allerede i AS (jf. restlisten). Build-asset-punktet: se (c).
- udtraek-1/B2, 1/B4, 1/B14, 1/B15, 2/B6, 6/A24, 6/B23, 6/C5, 7/B1: ikke behandlet her – deres hjem er G6b's
  dokumenter (calculation-, document-output-, eo-row-evaluation-architecture).

## (b) Konflikter kode ↔ udviklerafgørelse

Ingen.

## (c) Uafklarede tvivlstilfælde

1. udtraek-7/B9, build-asset-oprydningen («fravalgt af udvikleren; accepteret restrisiko: begge builds deler
   `public/`, og standalone-buildets efterbehandling sletter/omskriver variantfiler») har intet oplagt hjem i de
   ni arkitekturdokumenter. Mest naturligt i `AGENTS.md` (build/release) – kræver hovedagentens placering.
2. `src/__tests__/quality/contractCoverageMatrix.test.ts:29` (kommentar) henviser til AST-reglen
   `input/derived-writes-materialize-in-reduction`, som ikke findes. Den gældende regel er
   `input/derived-values-are-not-input-writes` (`inputBoundaryRules.ts`). Arkitekturdokumentet beskrev tilsvarende
   en ikke-eksisterende mekanisme (`DerivedInputWrite` materialiseret i dispatch-trin 4); dokumentet er rettet til
   koden. Kommentaren bør rettes (kodeændring, ikke foretaget).
3. Kodekommentarer henviser fortsat til `input-architecture.md` §-numre (fx `inputReader.ts` «§2.4 pkt. 3»,
   `fieldCodec.ts` «§4.1», `fieldAttentionBlink.ts` «§2.2»/«§1.7»). Afsnitsnummereringen er bevaret, så
   henvisningerne holder; `fieldAttentionBlink.ts`' header indeholder dog historik (`errorFlash`) – til
   kommentar-oprydningen.
