# Fund – gruppe G5

Dokumenter: `app-shell-contract.md` (AS), `auth-gate-contract.md` (AG), `page-component-contract.md` (PC),
`aarsloen-contract.md` (ÅL), `satser-contract.md` (SA), `varigemen-contract.md` (VM), `renteberegning-contract.md` (RB),
`contract-template.md` og `contract-topology.json`. De syv kontrakter er efterprøvet afsnit for afsnit, rettet og stemplet
2026-12-01. Skabelonen og topologien er sande og uændrede: topologien klassificerer alle 30 kontrakter efter deres
`Type`-felt, underordnelseslisten er lig det tværgående sæt, og alle otte informative arkitekturdokumenter er med.

Rettet mod koden (koden har ret):
- ÅL §2a: ny sag og «Slet alt» tager tre standardværdier fra Indstillinger (`resolveAarsloenNewCaseDefaults`), ikke kun
  `loenperiode`; schema-defaulterne er kun load-fallback.
- ÅL §2 regel 7: en for høj «Antal feriedage» spærrer kun årslønsdokumentet, ikke «begge dokumenter» – SH-dage-gaten
  læser ikke feltet (`evaluateShDageDownloadGate`).
- VM §2.6: feltdescriptoren deler ikke `VARIGE_MEN_MAX_MENGRAD`; den har sine egne `MENGRAD_MIN`/`MENGRAD_MAX`, og
  motoren afviser selv over `VARIGE_MEN_MAX_MENGRAD`.
- SA §1/§2/§4: ingen anden consumer end Satser-siden og dens dokument læser satsåret; «andre domæner må læse `satser`»
  og testkravet om det er omskrevet.
- PC: `page-errors`-teksten nævner dokumentet (`buildDownloadBlockedByPageErrorsMessage`); kontrolfaner/«kontrol-view»
  fjernet (afviklet); «Version: 0.3» og «versionsstyrede» fjernet (aldrig vedligeholdt).
- AS §4: `uiScale.test.ts` tester ikke hysterese (skalaen er historieløs); beskrivelsen er rettet.
- Historik fjernet: datoer, `BB-`-ID'er, «M-05», «udviklerbeslutning …», «Den tidligere generelle `preventDefault()`»,
  «Grænsen faldt fra 1244 til 1181», «testes IKKE længere her», «Det tidligere `StyledToggleSwitchHandle`», historien om
  Renteberegnings rækkeknapper og EO's fire knapper (omskrevet til begrundelser i nutid).
- `contractCoverageMatrix.test.ts`: `src/__tests__/config/buildInfo.test.ts` tilføjet til AS, fordi AS §4 nu navngiver den.

Nyt i AS: versionsvisningen (§2.12; efterprøvet mod `buildInfo.ts`, `generate-build-info.mjs`, `Mineo.tsx`,
`UnsupportedDevicePage.tsx`, `bugReport.ts`, `eoFileCodec.ts`, `documentFooterImage.ts`, `serviceWorkerBootstrap.ts`).
Om-siden har titlen «Mineo» og hedder «Om» i sidemenuen; AS og PC kalder den «Om-siden».

## (a) Behandlede rapportpunkter

- udtraek-1/A13: indarbejdet i ÅL §2c pkt. 2.
- udtraek-1/A14: indarbejdet i ÅL §2d (afviste ønsker).
- udtraek-1/A22: forkastet for PC – står i `document-output-contract.md` §A11 pkt. 10 (G3, udtraek-4/A34).
- udtraek-1/A33: indarbejdet i PC §10.6 pkt. 7.
- udtraek-1/A34: indarbejdet i PC §10.6 pkt. 6.
- udtraek-1/A36: forkastet for PC – numerisk sortering står i `form-contract.md` §9 (G1, udtraek-4/B7).
- udtraek-1/A49: BB-105 indarbejdet i ÅL §2a (henviser til `form-contract.md` §7); BB-109/BB-110 i ÅL §2d pkt. 4;
  BB-116 står i `form-contract.md` §9 (G1); BB-106 forkastet – overhalet, standardværdierne gælder nu Årsløn (ÅL §2a).
- udtraek-1/A50: indarbejdet i SA §3a.
- udtraek-1/A51: indarbejdet i RB §2.8 (forbeholdet) og §2.12 (negative satser); sorteringen står i `form-contract.md` §9.
- udtraek-1/A52: indarbejdet i PC §10.6 pkt. 1–2 (nedtoningen henviser til `error-contract.md` §4).
- udtraek-1/A55: «Log ud» indarbejdet i AG §2.1. Gemt-status/F5 står i `persistence-contract.md` §3.8a (G4; AS §3
  henviser dertil), «Slet alt» i `critical-action-contract.md` §8 (G3).
- udtraek-1/A57: indarbejdet i PC §2.3 (Om-siden); navngivningen i AS §2.13.
- udtraek-1/A59: indarbejdet i PC §2 (indledningen).
- udtraek-1/A68 (Årsløn-delpunkterne): SH-dage-gaten indarbejdet i ÅL §2d pkt. 2; rækkeadvarslernes link i ÅL §2b
  («Fejl og advarsler»). De øvrige delpunkter er ikke Årsløn.
- udtraek-1/B13: indarbejdet i PC §10.6 pkt. 1.
- udtraek-1/B18: allerede i AS §5.3.
- udtraek-1/C1: afklaret i README §5; indarbejdet i ÅL §2d pkt. 4.
- udtraek-1/C5: overladt til arbejdsstykke 6 (exit-guarden har jsdom-dækning i `useStandaloneExitGuard.test.tsx`).
- udtraek-1/C6: overladt til arbejdsstykke 6.
- udtraek-1/C9: forkastet – åbent testspor uden regel (som G3).
- udtraek-1/C10: lukket – de nævnte døde `color`-props findes ikke længere.
- udtraek-2/A3: indarbejdet i ÅL §2a.
- udtraek-2/A4: indarbejdet i ÅL §2c pkt. 1; TAF-delen hører til `tabt-arbejdsfortjeneste.md` (G7).
- udtraek-2/A5: står i `amount-contract.md` §6 pkt. 1 (G3); ÅL §2 regel 6 henviser.
- udtraek-2/A6: indarbejdet i ÅL §2d pkt. 4 (henviser til `document-output-contract.md` §A10 pkt. 1).
- udtraek-2/A7: indarbejdet i ÅL §2d pkt. 4.
- udtraek-2/A10: indarbejdet i ÅL §2a.
- udtraek-2/A12: indarbejdet i ÅL §2d (afviste ønsker).
- udtraek-2/A13: indarbejdet i ÅL §2c pkt. 2.
- udtraek-2/A14: ikke indarbejdet – se (b) 2.
- udtraek-2/A15: forkastet – overhalet af togglereglen i PC §11.1b: «Omregning til fuldt år» er aktiv, ryster ved
  afvisning og peger på årsagen (`useOmregningToggle`); PC §11.1b bruger den som eksempel.
- udtraek-2/A16: indarbejdet i PC §11.1 og ÅL §2d pkt. 1.
- udtraek-2/A40: forkastet – dækket af `AGENTS.md` §Validering og fejl-UI («Korte og præcise tekster»).
- udtraek-2/A45: PC-delen forkastet – `document-output-contract.md` §A10 pkt. 2 gælder skærm og dokument.
- udtraek-3/A41: indarbejdet i PC §10.6 pkt. 6–7. Rettet mod koden: sletedialogens titel er «Slet ansættelsesforhold»;
  kortets overskrift står i beskeden.
- udtraek-4/A1: indarbejdet i ÅL §2c pkt. 1.
- udtraek-4/A3: indarbejdet i ÅL §2c pkt. 4; TAF-delen → G7.
- udtraek-4/A4: indarbejdet i ÅL §2c pkt. 2; TAF-delen → G7.
- udtraek-4/A7 (tooltip-delen): indarbejdet i ÅL §2d (afviste ønsker).
- udtraek-4/A26: indarbejdet i PC §10.6 pkt. 3.
- udtraek-4/A36 (PC-delen): forkastet – står i `error-contract.md` §9.1 (G3).
- udtraek-5/A6: indarbejdet i AS §2.2.
- udtraek-5/A10: indarbejdet i RB §2.8.
- udtraek-5/A12: indarbejdet i RB §2.12.
- udtraek-5/A14: indarbejdet i RB §2.9.
- udtraek-5/A15: indarbejdet i PC §10.6 pkt. 4 (VM §2.12 henviser).
- udtraek-5/A16: indarbejdet i RB §2.12.
- udtraek-5/A20 (PC-delen): indarbejdet i PC §2.3; indstillingen står i `app-settings.md` (G4).
- udtraek-5/A21: indarbejdet i AS §2.13.
- udtraek-5/A22: indarbejdet i PC §2.3.
- udtraek-5/A23: indarbejdet i PC §2.3. Accentreglen («Installér» i bydeform, «installere» i infinitiv) hører til
  `AGENTS.md` §Sprogpolitik (arbejdsstykke 6).
- udtraek-5/A24: indarbejdet i SA §1 og §3a pkt. 1.
- udtraek-5/A25: indarbejdet i SA §3a pkt. 3.
- udtraek-5/A26: indarbejdet i SA §3a pkt. 2.
- udtraek-5/A29: forkastet for PC – står i `error-contract.md` §4 (G3); PC §10.6 pkt. 1 henviser.
- udtraek-5/A30: indarbejdet i VM §2.9. Rettet mod koden: nulreduktionen vises «0 kr.» i hele kroner efter §2.9, ikke
  «0,00 kr.».
- udtraek-5/A31: indarbejdet i PC §10.6 pkt. 2.
- udtraek-5/A32: indarbejdet i VM §2.12.
- udtraek-5/B4: indarbejdet i PC §11.1.
- udtraek-5/B5: indarbejdet i PC §10.6 pkt. 5.
- udtraek-5/C1: se (b) 1.
- udtraek-5/C3: overladt til arbejdsstykke 6.
- udtraek-5/C4: forkastet – som udtraek-1/C9.
- udtraek-5/C5: overladt til arbejdsstykke 6.
- udtraek-5/C6: kodekommentaren står stadig i `src/domain/policies/satserCalculations.ts:11` (`usePersistedForm`) – til
  kommentaroprydningen.
- udtraek-6/A7: indarbejdet i AS §2.6.
- udtraek-6/A15: indarbejdet i ÅL §2d pkt. 2.
- udtraek-6/C8: overladt til arbejdsstykke 6.
- udtraek-7/A8: indarbejdet i ÅL §2 regel 9 og §2c pkt. 3.
- udtraek-7/A15: indarbejdet i RB §2.12.
- udtraek-7/A17: se (c) 2.
- fund-G4 (note om PC §3.8a): AS §3 henviser til `persistence-contract.md` §3.8a.

## (b) Konflikter kode ↔ udviklerafgørelse (forelægges)

1. **Méngrad 1–4 på Varige mén er en rød fejl, ikke en gul advarsel.** Udviklerens svar på BB-063 var: «Der skal ikke
   gives advarsel ved 5 %. Kun når den indtastede méngrad er lavere end 5 %, dvs. 1–4 %, … Tooltip-meddelelsen ved 0 %
   bør i øvrigt ændres til, at værdien skal være mellem 5 og 120 %». VM §2.5–2.8 siger det samme: 1–120 er gyldigt
   beregningsinput, og 1–4 giver den ikke-blokerende advarsel «Der kan ikke tilkendes varige mén under 5 %».
   - I dag: brugeren taster `3`. Feltet bliver rødt med «Værdi skal være mellem 5 og 120», beregningen vises ikke, og
     downloadknappen er spærret. Advarslen vises aldrig (`MENGRAD_MIN = 5` i `varigeMenDescriptors.ts`; advarslen læser
     kun en brugbar værdi, så `resolveVarigeMenWarning`/`VARIGE_MEN_FEM_PROCENT_WARNING` er død kode).
   - Efter afgørelsen: `3` giver gul ring med advarslen, beregningen vises, og dokumentet kan hentes; kun `0` og over
     `120` er røde.
   - Kontrakten er ikke ændret på dette punkt. Anbefaling: spørg, om 1–4 skal kunne beregnes med advarsel (afgørelsens
     ordlyd) eller være en spærrende fejl (koden). Vælges koden, rettes VM §2.5–2.8, og den døde advarsel slettes.
2. **Et helt kalenderår viser ingen «Beregnet årsløn».** Udviklerens svar på BB-101 («Jeg anerkender og er enig i dit
   fund og dit forslag til rettelse») godkendte en afsluttende linje «Beregnet årsløn: 360.000,00 kr.» (uden formel) på
   skærm og i dokument, når perioderne udgør præcis et år og omregningen er slået til. Fundet står som implementeret.
   - I dag: tolv måneder à 30.000 kr. med «Omregning til fuldt år» slået til giver kun «Sammentælling af løn fra
     tabellen: 360.000,00 kr.» med downloadikonet; ordet «årsløn» står ikke i resultatet, og dokumentet ender med
     tabellens «I alt» (`erEtAar` i `AarsloenBeregningSection.tsx` og `aarsloenDocument.ts`).
   - Afgørelsens anden halvdel (felter uden virkning skjules eller forklares) er heller ikke gennemført.
   - Anbefaling: gennemfør linjen som godkendt, eller få afgørelsen omgjort; ÅL nævner ikke tilfældet.

## (c) Uafklarede tvivlstilfælde

1. **Om-sidens statustekst og version 1.0.** «Status» siger: «Programmet er fortsat under udvikling og vil løbende blive
   opdateret og få nye funktioner.» og «… nye funktionaliteter blive implementeret, når tid og mulighed tillader det.»
   Ved 1.0 er fasen vedligehold med fejlrettelser og afgrænsede forbedringer (README §1). Teksten er UI og er ikke
   ændret; det er uklart, om den skal følge med versionsskiftet.
2. **udtraek-7/A17 (BF-024): «tabeller kun for skader før 2005 er fjernet fra PDF-dokumentationen».** Det kunne ikke
   afgøres, hvilke tabeller eller hvilken dokumentation punktet gælder: Satser-dokumentet har ingen 2005-afgrænsning,
   og satsdataene har stadig år før 2005. Ikke indarbejdet.

## Noter til hovedagenten (ikke kontraktændringer)

- To konstanter for samme grænse: `MENGRAD_MAX = 120` i `varigeMenDescriptors.ts` og `VARIGE_MEN_MAX_MENGRAD = 120` i
  `varigeMenPolicy.ts`. Kan samles, når (b) 1 er afgjort.
- `AGENTS.md` §Normative kontrakter (hierarkiet) nævner ikke `input-field-behavior-contract.md` og
  `feriepenge-begreber-contract.md` blandt de tværgående, selv om topologien klassificerer dem sådan (arbejdsstykke 6).
- `contractCoverageMatrix.test.ts:336–337` har en historisk kommentar («stod i kontraktens eget §4, men manglede her») –
  til kommentaroprydningen.

## Afslutning (hovedagenten, 2026-12-01)

Alle punkter er lukket i arbejdsstykke 4:
- b1: forelagt; udvikleren valgte gul advarsel. `MENGRAD_MIN = 1`, `MENGRAD_MAX` læser `VARIGE_MEN_MAX_MENGRAD`;
  méngrad 1–4 beregner, kan hentes og viser advarslen (ny test i `MenberegningTab.integration.test.tsx`). VM §2.5–2.8
  var allerede rigtige.
- b2: forelagt; udvikleren valgte at indføre linjen. «Beregnet årsløn: …» vises sidst på skærm og i dokument ved et
  helt år med omregning; for et helt år er den omregnede årsløn summen fra tabellen for alle metoder. ÅL §2d pkt. 6.
- c1: forelagt; Om-sidens første statusafsnit lyder nu «Programmet er færdigudviklet, men vedligeholdes løbende med
  fejlrettelser og afgrænsede forbedringer.»
- c2: lukket uden indarbejdelse (ingen tabeller at koble punktet til).
- Den historiske kommentar i `contractCoverageMatrix.test.ts` er fjernet. AGENTS.md-hierarkiet tages i arbejdsstykke 6.
