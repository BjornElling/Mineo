# Mineo – Undo/redo-kontrakt

**Status:** Normativ og gældende
**Type:** Tværgående kontrakt  
**Prioritet:** Underordnet `form-contract.md` og `persistence-contract.md`; overordnet
`docs/architecture/undo-redo-architecture.md`.
**Senest verificeret mod kode:** 2026-12-06

## 1. Omfang

Undo/redo omfatter kun autoritativ inputdata:

- canonical sektioner,
- rejected inputs,
- fokus-origin som strukturel `FieldRef` kombineret med den konkrete editors eksplicitte fokusmål.

Det omfatter ikke åbne drafts, afledte issues, gates, beregninger, browserens native tekst-history, AppSettings,
`.eo`-filer eller selve `sessionStorage`-envelopen. History er runtime-only og persisteres aldrig.

Et frame bærer intet fejlsnapshot: issues afledes af den gendannede revision og kan derfor ikke drifte fra
inputtet. `InputHistoryFrame` er præcis `{ input, origin? }`. Dette begrænser ikke persistensadapterne, som
`.eo`-load kræver for historiske filer.

Fokus-origin er en DISKRIMINERET union, så de to slags commits ikke kan forveksles:

- `kind: 'field'` – et felt-/celle-commit. Feltadressen er OBLIGATORISK; restoren fokuserer præcis den
  editorlokation, ændringen kom fra.
- `kind: 'collection'` – en strukturel rækkehandling (insert/delete/reorder). Den har intet enkelt felt at
  fokusere, men bærer collectionen og en obligatorisk destination (`route`/`tabKey`), så en restore navigerer til
  den tabel, ændringen kom fra.

En sortering, brugeren vælger på en tabelkolonne, er en særskilt, godkendt undtagelse: den nye rækkefølge er sagens
rækkefølge og gemmes i den aktuelle inputtilstand, sessionsenvelopen (overlever F5) og `.eo`-filen, men sorteringen
opretter, fjerner eller flytter ikke et undo-/redo-frame. Sorteringens øvrige adfærd står i `form-contract.md` §9.
Eksisterende `past`- og `future`-frames rebases til den valgte rækkefølge. Derfor fortryder første Ctrl+Z efter en
indtastning og en sortering indtastningen, mens sorteringen bliver stående; en eksisterende redo-gren bevares også.
Kun kolonne-sortering må bruge den særskilte sorteringsport. Almindelig rækkeomarrangering, fx brugerens manuelle
flytning af et ansættelsesforhold, er fortsat en undoable `reorderRows`-command.

Unionen gør et feltcommit uden adresse og en rækkehandling uden destination urepræsenterbare.

## 2. Keyboard-adfærd

Når en tekst- eller grid-editor er åben, er Mineos globale undo/redo et stille no-op: history røres ikke, og tasten
spærres ikke, så browserens egen tekstfortrydelse virker i det åbne felt (`keyboard-navigation.md` §Overlay-adfærd,
«Globale genveje er UVIRKSOMME, mens et overlay er åbent»).

Når editoren er lukket og intet overlay er åbent:

- `Ctrl/Cmd+Z` udfører undo,
- `Ctrl/Cmd+Y` og `Ctrl/Cmd+Shift+Z` udfører redo.

Om en editor er åben, læses synkront af editorregistret; history-beslutningen og pending persistence kommer fra den
registrerede kritiske handlingsbarriere – aldrig fra DOM-scanning eller timing-vent.

## 3. Capture

History ligger i samme runtime-store som inputaggregaten. En reel inputtransaktion:

1. bygger før- og eftertilstand,
2. skriver/verificerer sessionenvelopen,
3. opdaterer input og history i samme Zustand-write,
4. stiger inputrevisionen præcis én gang.

Ét settle eller immediate commit giver højst ét history-trin, uanset om handlingen skriver canonical værdi, rejected
input eller begge dele. No-op giver intet trin. Separate writes må ikke efterfølgende coalesces med globale markører,
microtasks eller timeouts.

En strukturel command, fx rækkesletning, fanger hele den atomiske ændring inklusive descendant-rejections i samme frame.
Kolonne-sortering er ikke en history-command: den bruger samme validerede input-/storage-write som en rækkefølgeændring,
men rebases snapshots uden at ændre history-pegeren eller slette en redo-gren. Denne særlige indgang er kun til
sorterbare tabellers visningssortering; øvrige `reorderRows`-commands følger den almindelige capture-regel.

## 4. Restore

Undo/redo er commands gennem samme transaktionsrunner som øvrige inputændringer.

Restore skal:

1. vælge target-framet uden at mutere history,
2. validere target-input og alle feltadresser,
3. skrive/verificere den samlede session-envelope med rollback,
4. erstatte input og flytte history-pointeren i ét observerbart store-write,
5. skabe en ny monoton inputrevision,
6. navigere og fokusere efter succes.

Revisionen fra et gammelt frame gendannes aldrig. Afledte issues, projektioner og gates genberegnes fra den nye
revision. Fejler restore, forbliver input, storage, history, route og fokus uændret.

## 5. Feltidentitet og fokus-origin

History-origin er en strukturel `FieldRef` kombineret med den konkrete editors eksplicitte fokusmål, jf.
`mineo-field-pattern.md`.

- Hver command-kørsel modtager sin origin eksplicit sammen med commanden; origin er runner-metadata og må ikke udledes
  af DOM-fokus eller pakkes ind i den rene reducercommand.
- Tabelceller identificeres af collection/entity/felt, aldrig `rowId:colIndex`.
- DOM-attributter er kun fokusmål projekteret fra feltreferencen.
- Samme datafelt kan have flere editorlokationer; route/fane er derfor origin-metadata og aldrig én global egenskab på
  feltdefinitionen.
- Et stabilt persisted row-id omskrives ikke for fokusrestore.
- Transiente UI-felter deltager ikke i global history.
- **En endnu ikke oprettet rækkes identitet (placeholder-rækken) SKAL være en ren funktion af den aktuelle
  committede tilstand – aldrig af vejen derhen.** Undo/redo er en tidsmaskine: samme committede tilstand nås
  forfra, bagfra og forfra igen, og en origin, der peger på et placeholder-id, findes kun, hvis fladen viser
  samme identitet, hver gang den samme tilstand er aktuel. En flade må derfor ikke huske identiteten i en
  hukommelse, der kan glemme (eller genmønte) et id, history stadig kan pege på. Ejerskabet ligger i
  `usePlaceholderSlotIds`, hvis id-sekvens er append-only per konstruktion.
  Tabellerne når den KUN gennem `useCollectionTable`, som udleder identiteten af MÆNGDEN af committede
  id'er og kun tager den viste orden ind i `buildRenderRows`. Dermed kan en sortering ikke flytte den
  tomme rækkes identitet. Håndhævet af `form/placeholder-identity-single-owner`, der både afviser en
  lokal id-pulje og et direkte `usePlaceholderSlotIds`-kald fra en tabel.

Fallback til det element, der tilfældigvis har DOM-fokus efter blur, er ikke en korrekt identitetskilde.

**En felt-origin, hvis fokusmål aldrig kan findes, er et brud på denne kontrakt, ikke et normalt udfald.** Efter
en gennemført restore er originens tilstand aktuel igen, så dens editorlokation skal eksistere i DOM. Den fælles
restore-løkke opgiver derfor ikke tavst: opbruges forsøgene, uden at brugeren selv har flyttet fokus,
rapporteres den brudte invariant høj-lydt i udvikling (jf. console-politikken) og tavst i produktion, hvor
manglende fokus er en skavank og ikke må blive til en fejlskærm.

## 6. Autoritative replacements

Succesfuld load og hel-sags-clear rydder undo/redo efter apply. Den erstattede eller slettede aktive sag kan derfor
ikke gendannes med undo/redo. Recovery fra en korrupt current-session sker kun gennem brugerens eksplicitte `Slet alt`
og følger samme clear-regel. Ejeransvaret ligger i den fælles replace-command og må ikke duplikeres i load-callsites.

En side-/sektionsreset er derimod en normal command og kan fortrydes, medmindre en mere specifik godkendt produktregel
siger andet. Det samme gælder almindelige strukturelle rækkehandlinger – herunder manuel flytning, insert og delete –
og atomiske transaktioner, der sletter manuelle rækker. Kolonnesortering er undtagelsen beskrevet i §1: rækkefølgen
persisteres, men sorteringen kan ikke selv fortrydes og må ikke forbruge eller ændre et undo-/redo-trin. Save ændrer
ikke history. Popup-dialoger for disse reversible sletninger må ikke nævne fortrydelse; popup-dialoger for autoritative
replacements og clears skal følge `critical-action-contract.md` §8.

## 7. Afledt state

Issues og runtimefejl gemmes ikke i history. Når input gendannes, udledes de på ny fra `InputReader`, feltdescriptors
og domænevalidatorer. Det fjerner mount-, reporter- og cleanup-afhængighed fra restore-flowet.

## 8. Memory-bound

Mineo bevarer højst 50 undo- og 50 redo-trin. Grænserne er brugersemantik og må ikke ændres uden godkendelse, fordi en
ændring kan fjerne forventede redo-muligheder.

## 9. Fraværsregel

Separate section-/rejected-/field-error-snapshots, `captureValueCommit`, `captureCoalescing`, microtask-markører,
form-wide resync-tokens og stringbaserede fokuspaths **findes ikke** i history-arkitekturen. De navngives her som et
fraværsværn: ingen af dem må genindføres, og ingen ny mekanisme må bygges på deres form.

Fraværet er maskinelt efterprøvet: `deletionLedger.test.ts` beviser det fysiske fravær og selvtester, at beviset
ikke er vakuøst, mens `legacy/forbidden-identifier` spærrer navnene som identifiers.
