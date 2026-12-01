# Fund – G7b (EAL, mer-erstatning, ≤ 2 år til FP, forsørgertab)

Ændrede dokumenter (4): `docs/domain/eet/eal-beregning.md`, `docs/domain/eet/mer-erstatning-pensionsalder.md`,
`docs/domain/eet/under-to-aar-til-fp.md`, `docs/domain/forsoergertab/forsoergertab-beregning.md`.

Ud over rapportpunkterne er rettet drift mod koden: EAL-motorens inputnavne (`erhvervsevnetabEalMax`,
`aarsloenAslMax`, `skadelidteFodselsdato`, `skadestype`, påkrævet `forlig`) og tre kaldere; identiske afgørelser
gælder alle typer, ikke kun `Endelig`; manglende issues (`missing-eet-pct`, `warn-non-endelig-after-endelig`);
mer-erstatningens udvælgelse og fradrag ligger i `composeEetDifferencekravCalculation`, ikke i grafen;
`resolveFolkepensionsDagFoer` ligger i `eetLoebendePerioder.ts`; den nedsatte særfaktor er
`round3(round3(særfaktor) × måneder / 24)`; delvist endelig kapitalisering er højst 50 % inklusive tidligere;
Kap.dato-advarslens genoptagelsesvariant; forsørgertabs felt-/feltnavne med `Ore`-suffiks, aldersrækken kan
interpoleres (ikke kun eksakt), UI-bokse og -tekster ordret efter koden. Datoproveniens, BB-ID'er,
«Status»/«Implementeringsstatus»-afsnit og «tidligere …»-fortællinger er fjernet.

## (a) Behandlede rapportpunkter

- 1/A40: indarbejdet i `eal-beregning.md` §Inputprioritet (kilden vises ikke) og Trin 2 («Kapitaliseringsfaktor» hedder ens).
- 1/A42: delpunktet BB-198 («Reguleringsprocent (dato)/(år)» i nabobokse) indarbejdet i `mer-erstatning-pensionsalder.md` §Hvordan beregnes beløbet?; øvrige delpunkter (BB-201, BB-197, BB-157, BB-164) overladt til G7a (`differencekrav.md`/`loebende-eet.md`/EET-kontrakten).
- 1/A48: indarbejdet i `forsoergertab-beregning.md` §4.2 og `eal-beregning.md` Trin 2 (EAL-årslønnen har intet loft; loftet ligger på det beregnede beløb).
- 2/A1: indarbejdet i `forsoergertab-beregning.md` §5.3 (omskrevet til dagbaseret sum af tabellens måneder; henviser til `forsoergertab-snapshot-contract.md` §4A; nyt eksempel fra testen).
- 2/A28: indarbejdet i `eal-beregning.md` Trin 2.
- 2/A29: efterprøvet. Punkt 0 er rigtigt (fane 4 og grafen filtrerer med `filterAslRowsKnownAtBeregningsdato`); udtrækkets «en afgørelse efter beregningsdatoen bærer kravet uden advarsel» er forældet og forkastet. Typeuafhængig udvælgelse, advarslen om ikke-endelig efter endelig og rækkenavnet «Erhvervsevnetab» indarbejdet i `eal-beregning.md` §Inputprioritet.
- 2/A30: indarbejdet i `eal-beregning.md` §Inputprioritet (samme som 1/A40).
- 2/A36: indarbejdet i `mer-erstatning-pensionsalder.md` §Hvordan beregnes beløbet?.
- 2/A42: står allerede i `forsoergertab-snapshot-contract.md` §4B; for EAL-fanen indarbejdet i `eal-beregning.md` Trin 1, og `forsoergertab-beregning.md` §10 nævner det.
- 2/A44 (kun «ingen formel ved 0 % aldersreduktion»): indarbejdet i `eal-beregning.md` Trin 3 (delt etiket `buildAldersreduktionEtiket`); `forsoergertab-beregning.md` §10 henviser.
- 2/A46: forkastet, fordi den er forældet. Koden har siden delt grænserne: maksimum rammer det fulde erhvervsevnetab («Maksimalt erhvervsevnetab i beregningsåret ÅÅÅÅ», tvedelt sætning), minimum rammer andelen («Mindste erstatningsniveau i beregningsåret ÅÅÅÅ», tvedelt sætning). Dokumentets §4.2 og §10 beskriver den gældende model. Delpåstanden «intet rimelighedssignal» på EAL-årslønnen er også forældet: ASL-maksimum-oplysningen vises som gul `FieldWarning` (kontraktens §4).
- 2/A47: indarbejdet i `forsoergertab-beregning.md` §2 (felttabel) og §10.
- 6/A16: står allerede i `eet-snapshot-contract.md` §2; `eal-beregning.md` §Inputprioritet henviser. Rettelsen af `fejlkatalog.md` (afhængigheden angives uden betingelse i tabellen «Felt-fejl») overlades til G7a.
- 6/A17: indarbejdet i `mer-erstatning-pensionsalder.md` §Hvornår udløses mer-erstatning? og §Internt flow.
- Overladt til G7a (hjem i deres dokumenter): 2/A24 (`fejlkatalog.md`), 2/A26, 2/A27 (`kapitaliseret-eet.md`), 2/A32, 2/A35 (`differencekrav.md`), 2/A33, 2/A37, 2/A38 (`loebende-eet.md`).

## (b) Konflikter kode ↔ udviklerafgørelse

Ingen.

## (c) Uafklarede tvivlstilfælde

1. **Forsørgertab: medtages beregningsdatoen i de løbende ydelser?** Dokumentet sagde (§5a.1–5a.2), at de løbende
   ydelser fradrages «til og med dagen før beregningsdatoen» (`beregningsdato - 1 dag`). Koden
   (`computeLobendeYdelser` i `forsoergertabAslYdelser.ts`) har siden første version brugt `beregningsdato` selv som
   sidste dag, og to tests låser det (`forsoergertabCalculation.test.ts`: beregningsdato 31-03-2025 giver
   `tilDato` 31-03-2025 og 17/31 måned; `forsoergertabIndependentOracle.test.ts`: beregningsdato 01-01-2013 giver
   1/31 måned). Brugeren ser i dag én dag mere i «Løbende ydelser» og tilsvarende én dag mindre i den resterende
   periode, end det gamle dokument beskrev. På EET-siden stopper løbende ydelser derimod dagen før
   (proforma)kapitaliseringen (`loebende-eet.md`, udtræk 2/A33). Ingen dokumenteret afgørelse er fundet for
   Forsørgertab. Dokumentet beskriver nu kodens adfærd («til og med beregningsdatoen»), fordi testene og det
   uafhængige facit bygger på den; udvikleren bør bekræfte, at forskellen til EET er tilsigtet.
2. **Testhul (kun til orientering):** det gamle dokument noterede, at ingen test asserterer, at
   `beregningsdato < virkningsdato` markerer **både** beregningsdato- og virkningsdatofeltet (snapshottet fordeler
   ét issue til begge i `helperIssues`). Det er fortsat ikke asserteret i `forsoergertabSnapshot.test.ts`. Noten er
   fjernet fra dokumentet som status.

## Hovedagentens lukning af (c)

1. Forelagt udvikleren 2026-12-01: de løbende ydelser regnes til og med dagen før beregningsdatoen. Rettet i
   `forsoergertabAslYdelser.ts`; skrevet ind i `forsoergertab-snapshot-contract.md` §4A og
   `forsoergertab-beregning.md` §5a; tests og orakler regnet om.
2. Testhullet lukket med en test i forsørgertabets snapshottests.

## Kontroltest

- `npm run test:file -- src/__tests__/quality/contractReferenceLiveness.test.ts src/__tests__/quality/contractCoverageMatrix.test.ts`: 2 filer, 22 tests bestået.
- `npm run check:mojibake`: OK.
