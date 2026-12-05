# Kritiske handlinger og inputbarriere

**Status:** Normativ og gældende
**Type:** Tværgående kontrakt
**Prioritet:** Underordnet form-, persistence- og dokument-output-kontrakterne for deres dataregler.
**Senest verificeret mod kode:** 2026-12-06

## 1. Omfang

Kontrakten gælder handlinger, der aflæser, erstatter eller kan unmount'e autoritativ sagsinput:

- Gem,
- manuel/PWA-indlæsning,
- sidenavigation,
- faneskift inden for en side,
- global undo/redo,
- dokument-output og CSV-udtrækket af EO's dagsgrundlag,
- brugerudløst genindlæsning efter en manglende programdel («Genindlæs nu» i `LazyChunkRecoveryNotice`).

## 2. Én coordinator

Én `CriticalActionCoordinator` pr. app-runtime er den eneste barriere. Formular- og gridflader registrerer typede
deltagere med symmetrisk lifecycle.

- Deltagere opdages aldrig gennem DOM-scanning.
- Coordinatoren må ikke have egen parsing, validering eller persistence.
- Den udløser feltmotorens normale settle/cancel-policy og afventer inputtransaktionens eksplicitte resultat.
- Promise-ticks, animation frames, timeouts og effekter er ikke kvitteringer.
- Samtidige preparations serialiseres, så samme editor ikke finaliseres parallelt.
- Exception, afvist promise, låst editor eller storagefejl håndteres fail-closed med årsag og fokusmål.
- Autoritativ load/reset/clear udføres gennem coordinatorens replacement-port: apply kører først, og en åben draft
  kasseres kun efter en vellykket transaktion. En preparation alene må aldrig kassere draften.

## 3. Handlingspolicy

Policyen er ens for form- og grid-editoren; korrekthed må aldrig afhænge af browserens blur/click-rækkefølge.

| Handling | Åben editor (form og grid) | Pending inputtransaktion |
|---|---|---|
| Gem | settle først, evaluér derefter frisk input-/settingssnapshot | afvent |
| Dokument-output | settle først, evaluér derefter frisk input-/settingssnapshot | afvent |
| Sidenavigation | settle og fortsæt (også ved fejlende settle) | afvent |
| Faneskift | settle og fortsæt (også ved fejlende settle) | afvent |
| Genindlæsning («Genindlæs nu») | settle og fortsæt (også ved fejlende settle) | afvent |
| Manuel/PWA-indlæsning | gennemfør uden settle; den åbne draft må aldrig blokere handlingen | afvent |
| Load, reset og `Slet alt` | gennemfør uden settle; den åbne draft må aldrig blokere handlingen | afvent |
| Undo/redo | stille no-op; den åbne draft ændres ikke | afvent |

Load, reset og `Slet alt` er anderledes end save/navigation, fordi en gennemført handling under alle omstændigheder
erstatter eller sletter det input, draften kunne være blevet til. De må derfor hverken settle, validere eller bevare
draften som en del af handlingen. Ved en handling med bekræftelse/preflight forbliver draften urørt, indtil brugeren
faktisk godkender apply: ved succes bortfalder draften sammen med den erstattede tilstand; ved annullering eller
apply-fejl forbliver både afsluttet input og åben draft uændret.

Klargøring må ikke starte fil-I/O, routeændring, history-restore eller dokumentgenerator ved et blokeret resultat.

**Faneskift bruger `navigate`-handlingen, ikke sin egen klasse.** Et faneskift skifter hvilke felter der
er monteret, præcis som et sideskift, og har derfor samme policy: settle og fortsæt. En selvstændig
klasse ville tillade, at de to kom til at behandle den åbne editor forskelligt, uden at nogen
opdagede det. Barrieren kaldes i den DELTE `PageTabs`, så ingen side kan tegne faner uden om den.

Skiftet må ikke bygge på, at et museklik i sig selv blur'er det åbne felt. Den bivirkning er ægte, men
den er browserens, ikke fanens: fanerne står bevidst uden for Tab-rækkefølgen, men bliver de
tastaturtilgængelige, eller udløser programmet selv et skift, findes bivirkningen ikke, og en
igangværende indtastning ville gå tabt uden varsel. Klargøringen skal derfor ske FØR skiftet, uanset
hvordan det blev udløst.

## 4. Dokument-output og åben editor

Den reaktive dokumentgate læser senest afsluttede input. Mens editoren er åben, ændrer den åbne draft derfor hverken
visning eller gate. En knap kan fortsat være aktiv på baggrund af den tidligere gyldige afsluttede tilstand.

Ved pointerklik sker blur normalt før click. Blur settler synkront og udsteder en ny revision; et relevant fejl-issue
gør straks knappen disabled, så browseren normalt ikke leverer clicket. Korrekthed må ikke afhænge af denne eventorden.

Enhver aktivering, også tastatur/programmatisk og et click der allerede er leveret, følger derfor:

1. finalisér eventuel åben editor gennem normal settle,
2. afvent transaktionens resultat,
3. læs en ny `InputReader`,
4. evaluer dokumentets typed definition,
5. stop før lazy-load, generator og fil-I/O ved blokering,
6. send kun et `EvaluationSourceToken`-bundet `PreparedDocument` videre.

Ved ugyldigt settle bliver knappen visuelt og funktionelt disabled. Nåede aktiveringen allerede preflight, stoppes
handlingen tavst: det røde felt er selv signalet, og en gate-blokering svarer aldrig med tekst
(`document-output-contract.md` §A5). Kunne editoren slet ikke finaliseres, fokuseres den. Dette er
defense-in-depth; normal pointeradfærd skal allerede have opdateret gaten.

Coordinatoren ejer kun editor-/transaktionsklargøring. Dokumentets dependencies, domæneprojektion og output-invariants
ejes af dokumentdefinitionen efter `document-output-contract.md`.

## 5. Friskhed

Efter en vellykket preparation skal consumeren læse et snapshot bundet til et nyt `EvaluationSourceToken` (input- +
settingsrevision). En godkendelse eller projektion fra et tidligere token må ikke genbruges.

Async flows genlæser og sammenligner hele tokenet efter lazy-load og umiddelbart før irreversible handlinger. Er enten
input- eller settingsrevisionen ændret, evalueres preflight på ny, eller handlingen stoppes fail-closed.

## 6. Autoritative grænser

- Coordinator og policy ligger i den fælles critical-action-infrastruktur.
- Felt-editor-state machine og grid-adaptere er registrerede deltagere.
- Inputtransaktionsrunneren ejer settle og storagekvittering.
- Dokumentdefinitionen ejer gate/preflight; dokumentlivscyklussen ejer afvikling og download.

Deltager-registreringen sker ét sted: `useFieldEditor`, som både form-fladen (`useFormFieldSurface`) og
grid-fladen (`useGridCellSurface`) bygger på. Navnet er en implementering, ikke et normativt API-navn –
kontrakten binder deltager-ROLLEN, ikke hooket.


## 7. Reset, `Slet alt` og load – ingen settle

Load, reset og `Slet alt` følger den samme regel (jf. §3): de gennemføres uden settle, den åbne draft blokerer aldrig
handlingen, og draften kasseres først ved en vellykket apply. Det er korrekt netop fordi en gennemført handling under
alle omstændigheder erstatter eller sletter det input, draften kunne være blevet til – commit-klargøring har derfor ingen
databevarende funktion. Annullering (eller apply-fejl) bevarer både afsluttet input og åben draft og genskaber fokus.

Reset/`Slet alt` ejes af `CaseResetOperations`-porten og routes gennem den samme replacement-command som load.
Handlingen afsluttes med en almindelig navigation, ikke med en fuld sidegenindlæsning: en reload ville rive
komponenttræet ned og dermed kræve sidekanaler for at overleve sig selv. Den mekanik findes ikke.
Baseline nulstilles ad den almindelige vej gennem `authoritativeSnapshotEpoch`, som hel-sags-clear selv bumper.

## 8. Bekræftelsesdialoger ved irreversibelt datatab

En popup-dialog, der beder brugeren bekræfte en sletning, erstatning eller genindlæsning, skal klassificeres efter
den faktiske operation – ikke efter knappens eller dialogens navn:

- Hvis handlingen er en almindelig inputtransaktion med et history-trin, der kan gendanne hele den slettede tilstand,
  må dialogen ikke skrive, at handlingen kan eller ikke kan fortrydes.
- Hvis handlingen sletter eller erstatter brugerdata uden et muligt undo, skal dialogen indeholde den ordrette
  oplysning **«Handlingen kan ikke fortrydes.»** før bekræftelsen.
- Oplysningen må ikke udelades, fordi handlingen også har andre effekter, fx filmetadata- eller navigationsarbejde.
- Den komponent, der ejer handlingen, ejer også klassifikationen og teksten. `ConfirmationDialog` må ikke gætte
  irreversibilitet ud fra `confirmColor`, titel eller knaptekst.

De aktuelle irreversibilitetsgrænser er:

- `Slet alt` (`clearCase` gennem `CaseResetOperations`) – autoritativ hel-sags-erstatning, undo-historikken ryddes.
- `Erstat` efter filindlæsning (`replaceCase`) – den aktive sag erstattes, og den tidligere sag kan ikke gendannes
  med undo.
- `Genindlæs siden` fra fejlskærmen – ikke-gemt arbejde, der kasseres ved reload, kan ikke gendannes bagefter.

De aktuelle reversible sletninger er sektionsreset på Renteberegning, rækkesletning af ansættelsesforhold og sletning
af manuelle Midlertidigt EET-rækker. De er almindelige inputtransaktioner og skal derfor ikke indeholde en
fortrydelsesbemærkning. Dialogen før sletningen af de manuelle Midlertidigt EET-rækker siger desuden, når skiftet ikke
henter noget fradrag (`MIDLERTIDIGT_EET_SKIFT_UDEN_FRADRAG_TEKST`). Det samme gælder bekræftelsen før et valg, der flytter enheden for et allerede indtastet tal
(fraværsdagene uden løn i sygeferiegodtgørelsen, `useSfggEnhedsskiftBekraeftelse`): valget committes først ved
bekræftelsen, og ét undo fortryder det.

**Dialogens overskrift navngiver handlingen.** Overskriften gentager den knap, der åbnede dialogen, og samme ordlyd
må aldrig betegne to forskellige handlinger: den globale `Slet alt` åbner dialogen «Slet alt», mens
Renteberegnings «Slet alle indtastninger» åbner «Slet indtastningerne på denne side».

**`Slet alt` advarer og kvitterer altid.** Dialogen viser den fulde advarsel, og handlingen kvitterer med «Alle
indtastninger slettet», også på en urørt sag. Der findes ingen særskilt «intet at slette»-besked: handlingen
garanterer, at alt er slettet, uanset hvad der stod. `Gem` på en urørt sag svarer derimod «Ingen data fundet at
gemme», fordi svaret ændrer handlingen.
