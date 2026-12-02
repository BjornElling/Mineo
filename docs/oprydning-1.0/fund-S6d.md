# Fund S6d – åbne punkter 1/C3, 1/C8, 1/C11, 2/C1, 2/C3, 2/C4, 6/C1, 6/C2, 6/C3

## (a) Behandlede punkter

- **1/C3 (reguleringsformerne og interne undtagelser): lukket med test.** Formernes `throw`-grene forudsætter et
  grundlag større end 0. Feltgrænserne (grundløn større end 0, procentsatser 0–100) og validatoren holder dem
  uopnåelige, og motoren regulerer hvert ansættelsesforhold for sig (`buildPerAnsaettelseModel`), så `assertUniform`
  aldrig ser mere end ét forhold. Ny fejning i `src/__tests__/quality/eoReguleringInvariantReachability.test.ts`
  («lovlige randindtastninger»): grundløn 0,01 kr., procentsats 0 % og 100 %, alle tre statistikmodeller, alle fire
  KRL-tabeller, KL-lønaftaler og to ansættelsesforhold med forskellige grundlag og forskellige manuelle tabeller giver
  aldrig `runtime_exception`. Den forkerte kommentar «invariant: dækket af validator» ved `assertUniform`
  (`reguleringFormPrimitives.ts`) er erstattet af en forsvarskodenote.
- **1/C8 (SFGG «beregnes ud fra» i rækkebyggeren): lukket.** Rækken findes (`eoRowSygeferiegodtgoerelseRows.ts`,
  id `sfgg.beregningskilde.<forhold>`, «Intet valgt» som fejl). Låst af `eoRowSygeferiegodtgoerelseRows.test.ts`
  («viser en almindelig fejl-række …») og `eoRowIssueCatalogCoverage.test.ts` (linjen
  «'Sygeferiegodtgørelse beregnes ud fra' er ikke valgt» med fokus på feltet pr. ansættelsesforhold).
- **1/C11 (TAF-afgrænsning ved `kapDato`): lukket.** Udviklerens afgørelse (gul, ikke-blokerende advarsel) står i
  `docs/domain/eet/differencekrav.md` §«Kapitaliseringsdatoen og TAF», inkl. afgrænsningen til to EO-kategorier og
  at automatisk afskæring kræver en ny specifikation. Implementeret i `tafEfterKapitaliseringAdvarsel.ts`, låst af
  `tafEfterKapitaliseringAdvarsel.test.ts`.
- **2/C1 (uopnåelige motorissues): bevidst forsvarskode, noteret.**
  - `warn-beregningsdato-foer-skadedato`: beregningsdatoens feltgrænse er skadedatoen; den røde feltfejl blokerer F4,
    før motoren kaldes (`eetEngineGate.test.ts`).
  - `eet-max-missing`: beregningsdatoen ligger mellem skadedatoen (tidligst 2005) og sidste år med fuld
    EET-datadækning (`eetYearBounds`), og `erhvervsevnetabEalMax` dækker 2005 og frem.
  - Begge er markeret «Reserve: … Kan ikke nås fra brugerfladen …» i `docs/domain/eet/fejlkatalog.md` §3 (feltnavnet
    rettet til `erhvervsevnetabEalMax`) og har en kort kommentar i `eetEalCalculation.ts`.
  - `blockedProjectionForStamdata` på Forsørgertab: de stamdatafelter, der kan blive røde fra brugerfladen (fødsels-
    og skadedato), er beregningsinput, så fladens egen gate blokerer først. Kommentar i
    `forsoergertabDocumentDefinition.ts`; grenen er fortsat låst af `forsoergertabDocumentIndependent.test.ts`.
- **2/C3 (spejlet «Ugyldig værdi (ret i Stamdata)» på andre flader): lukket med test.** Forsørgertab viser altid
  skadedatoen som `MirroredStamdataRow`, også ved en afvist værdi. Ny test i
  `src/__tests__/components/pages/Forsoergertab.integration.test.tsx`: en afvist skadedato giver «Ugyldig værdi (ret i
  Stamdata)», linket markerer Stamdatas felt, og download er spærret. EO viser ikke ASL-årslønnen og har derfor ikke
  den regel, der kunne blive tavs; en rød skadedato blokerer EO direkte (`eoEngineGate.test.ts`).
- **2/C4 (differencekrav før 16-06-2011): lukket med test.** Ny tabeltest i
  `src/__tests__/domain/erhvervsevnetab/eetDifferencekravCalculation.test.ts` («fradrag 1 før og efter 16-06-2011»):
  skade 15-06-2011 og 16-06-2011 × Midlertidig/Delvist endelig/Endelig låser `fradragForetages` og beløbet efter
  tabellen i `differencekrav.md` §Fradrag 1. Afkortningen ved 2-årsgrænsen for ældre skader var allerede låst i
  `eetDifferencekravRetirementBoundaries.test.ts`.
- **6/C2 (differencekrav uden 2024-reguleringssats): rettet.** `computeResterendeLoebendeYdelser`
  (`eetDifferencekravCalculation.ts`) tjekker nu satsen før `round2`, som gør NaN til 0, så den lokale blokering
  `reguleringssats-missing-2024` faktisk kan slå til. Ingen ændring i beregnede tal: satsen findes i data, og
  løbende ydelser blokerer i forvejen (`eetDifferencekravCalculation.test.ts`, test med fjernet 2024-sats).
- **6/C3 (proveniens): skrevet ind** i `src/contracts/calculation-data-contract.md` §5 Kendte undtagelser (stempel
  2026-12-02). Punktet om kapitaliseringstabeller før 2025 var forældet: `uafhaengigeDataEndepunkter.test.ts` har
  literal-stikprøver fra en historisk (9921/2019) og den ældste PDF (1068/2003); undtagelsen siger nu, at stikprøver
  låser udtrækket, men ikke hver tabelværdi.
- **6/C1 (sygedagpengesats 2005): afgjort af udvikleren og gennemført**, se (b).

Kørt: `eoReguleringInvariantReachability`, `Forsoergertab.integration`, `eetDifferencekravCalculation`,
`eetDifferencekravRetirementBoundaries`, `eetEalCalculation`, `eetIndependentOracle`,
`forsoergertabDocumentIndependent`, `reguleringFormPrimitives`, `architectureRules` – grønne. `check:mojibake` og
`typecheck:test` grønne. `contractReferenceLiveness` fejler på `date-contract.md:37` («NaN»), som ingen af mine
ændringer rører (filen er uændret i arbejdstræet); sandsynligvis en anden agents igangværende ændring.

## (b) Forelæggelser til udvikleren

1. **Sygedagpengesatsen for satsåret 2005: afgjort og gennemført.** Udvikleren har valgt den officielle kilde:
   `src/data/sygedagpengeRates.ts` har nu `sygedagpengeTimesats: 88.30` med kilden (Retsinformation,
   `eli/mt/2004/102`) ved satsen. Fuld uge giver round(37 × 88,30) = 3.267 kr. (før 3.275 kr.).
   - Facit rettet i `src/__tests__/data/sygedagpengeRates.test.ts` (3275 → 3267) og katalogets golden-fingerprint for
     `sygedagpenge` i `src/__tests__/data/calculationDataCatalog.test.ts`. Ingen E2E-spec bruger satsen.
   - Gemte rækker ændres ikke: timesatsen læses kun af sygedagpenge-hjælperen (`sygedagpengeInsertRows.ts` via
     `OffentligeYdelserTab.tsx`), som indsætter rækker med beløbsudtryk; persistens, migration og
     `periodiseringsMotor.ts` (læser kun timefordelingen pr. ugedag) genberegner intet.
   - `calculation-data-contract.md` §5 siger nu, at kun 2005-satsen har sin kilde ved satsen.
   - Grønne: `calculationDataCatalog`, `sygedagpengeRates`, `sygedagpengeInsertRows`, `loenudviklingBeregning`,
     `uafhaengigSatsFacitmatrix`, `uafhaengigeDataEndepunkter`.
