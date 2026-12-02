# Fund S6b – `src/__tests__/AGENTS.md` og memory-henvisninger i kommentarer

Dokumentet er omskrevet til tolv afsnit: grundprincip, bevis (§2), hvad der testes (§3, inkl. værdiklasser og
DEV/produktion), arkitekturværn (§4), struktur og kørsel (§5), assertions/mocking/isolation (§6), snapshots og golden
masters (§7), coverage og mutationstest (§8), regression og vedligeholdelse (§9), ikke-testet (§10),
kontraktreference (§11) og kendte huller (§12).

## (a) Behandlede punkter

- 1/B10: indarbejdet i §2 (tekst låser sandhedsværdi, fravær kræver modprøve, synlig virkning).
- 2/B7: indarbejdet i §7 (dump før/efter ved opdatering af snapshot/golden-hash; efterprøvet mod
  `eetMoneyMigration.characterization.test.ts`).
- 6/B1, 6/B2, 6/B3: indarbejdet i §8.2 (efterprøvet mod `stryker.config.json`, `strykerCommandRunnerConfig.test.ts`;
  `@stryker-mutator/vitest-runner` er ikke en afhængighed).
- 6/B4: indarbejdet i §2 (generaliseret fra det tidligere guard-afsnit).
- 6/B5 (testmetodikken): indarbejdet i §2 «Uafhængigt facit» – se (b) punkt 1 om fixtures.
- 6/B6: indarbejdet i §6.3 (mønstret `try … finally` findes fx i `eetDifferencekravCalculation.test.ts`; der er
  ingen fælles helper).
- 6/B7: indarbejdet i §8.1 (coverage-include efterprøvet i `vite.config.ts`). «Tests under `components/` tæller
  ikke i domænets aggregat» er udeladt: coverage måler kildefiler, ikke testmapper, så sætningen siger intet ud
  over include-listen.
- 6/B8: indarbejdet i §3.8 (`vi.stubEnv('DEV', false)` bruges i `tableDuplicateRowDetection.test.ts`).
- 6/B9: indarbejdet i §6.2.
- 6/B10 (testdelen): indarbejdet i §4.1–§4.2 (efterprøvet: blindspot-tests for alle importformer i
  `quality/architecture/`, `storageBoundaryGlobalThisNegative.test.ts`, `EXPECTED_ARCHITECTURE_RULE_IDS` og
  AST-søgningen i `architectureRules.test.ts`).
- 6/B19: indarbejdet i §9.
- 7/B2: indarbejdet i §2 «Uafhængigt facit» og §3.1.
- 7/B3: indarbejdet i §3.7.
- 6/C5 (EET-kæden): hullet findes – ingen test fører alle EET-kombinationer gennem engine → snapshot → UI →
  dokument. Står i §12.
- 6/C6: ikke skrevet som kendt hul. Fejlen blev set én gang under parallel coverage og er ikke genskabt siden;
  senere er Vitests dobbeltindlæsning (lækkende mocks, `setup.ts`-vagten), act-værnet og
  `testTimeout`/`asyncUtilTimeout` rettet, hvilket er sandsynlige årsager. En «ukendt flakiness» uden reproduktion
  ville være en udaterbar statuslinje.
- 6/C7: hullet findes (coverage-include, mutation kun `money.ts`, ikke i CI, ingen EET-score). Står i §12.
- 6/C9: lukket eller bortfaldet –
  - `reguleringsPresentation.ts` måler nu 85 % branches (målt med coverage på dens testfil), ikke ca. 68 %;
  - `LoenudviklingKildeError` kastes og testes i `angivetLoenHelpers.test.ts`; ingen kalder fanger den, så der er
    ingen fallbackgren;
  - fødselsdato-fallbacken i EET-importen er en defensiv reservegren, som §8.1 siger ikke tvinges dækket;
  - «DATE-001 mangler en uafhængig håndregning» er for uspecifik til at efterprøve; datoområdet har nu en række
    `*IndependentOracle.test.ts`;
  - «validatorfixtures genbruger produktionsdefaults»: se (b) punkt 1.
- Memory-henvisninger: alle 13 erstattet (to med `document-output-contract.md` §A5.1 / `periodisering-contract.md`
  §3A, to med `form-contract.md` §12, fem med `src/__tests__/AGENTS.md` §4.2/§4.3, resten med begrundelsen skrevet
  ind). Ingen af de refererede memory-filer fandtes.

Rettet forældet i dokumentet: forbuddet mod «snapshot-tests af taloutput» stred mod praksis
(`eoCanonicalOutput.parity.test.ts` og dokument-golden-tests snapshotter output) – nu §7: snapshot kun som
karakteriseringsnet ved siden af håndregnede assertions. Filnavnsreglen omfatter nu aspekt-suffikser
(`.integration`, `Independent`, `.golden`). Kontraktreferencen peger på `COVERAGE_MATRIX` og har fået
`input-field-behavior-contract.md`. «Mock kun»-listen har fået IndexedDB.

## (b) Til udvikleren

1. **Fixtures og produktionsdefaults.** Udtrækket (6/B5) siger, at fixtures aldrig genbruger produktionens defaults.
   229 testfiler – heraf 39 `*Independent`-tests – bruger `*_INITIAL_VALUES`/`create*InitialValues()` som
   inputbasis (fx `erstatningsopgoerelseValidator.test.ts`). Dokumentet siger nu: facit afledes aldrig af defaults;
   input, som reglen afhænger af, skrives eksplicit; en default må kun bære irrelevante felter.
   **Anbefaling:** behold denne formulering. Et absolut forbud ville kræve omskrivning af hundredvis af tests uden
   at fange flere fejl, fordi risikoen ligger i et facit eller et regelrelevant input, der følger med en ændret
   default.
2. **DEV-tilstandsreglen (§3.8) er kun delvist overholdt.** Kun én test bruger `vi.stubEnv('DEV', false)`.
   `indtaegtPerioder.ts`, `tableValidationCommon.ts` og `offentligeYdelserTableValidation.ts` kaster under DEV og
   falder tilbage i produktion, men produktionsgrenen er ikke testet. **Anbefaling:** hovedagenten tilføjer
   produktionstilstandstests for de tre (rene testtilføjelser, ingen adfærdsændring).

## (c) Til andre dokumenter

- Rod-`AGENTS.md` §Kvalitetsgate: «senest målt ca. 12 minutter med coverage, 2026-11-02» er en dateret
  måling – skriv den om uden dato.
- `docs/architecture/contract-topology-procedure.md`: liveness-delen af 6/B10 (bart testfilnavn holder ikke en
  reference i live; symboler i kommentarer/strenge tæller ikke) hører også til dér (G6's punkt).
