# Mineo feltmønster

**Status:** Normativ og gældende
**Type:** Tværgående komponent-/adapterkontrakt  
**Prioritet:** Supplement til `form-contract.md`; ejer feltdescriptors, codecs, felt-editor og surface-adaptere.
**Senest verificeret mod kode:** 2026-12-10

Denne kontrakt fastlægger ét fælles feltmønster for formularfelter og tabelceller. Mønstret ER den
implementerede arkitektur; der findes ingen parallel inputmodel ved siden af den – se §10 og
`form-contract.md` §12.

## 1. Begreber

- **Åben draft:** rå tekst, der kun findes mens editoren er åben.
- **Afsluttet input:** enten canonical typet værdi eller rejected rå tekst efter settle.
- **Feltdescriptor:** codec og stabil præsentationsmetadata for én feltart.
- **Feltreference:** feltdescriptor bundet til en strukturel adresse.
- **Surface-adapter:** tynd integration til formular eller grid; den ejer ikke inputsemantik.

## 2. Lagdeling

### Lag A – UI-base

UI-basen ejer render, styling, a11y og videresendelse af input-, fokus- og keyboard-events.

Den må ikke:

- parse, formatere eller validere domæneværdier,
- kende persistence eller history,
- holde en alternativ rejected-/fejltilstand,
- eksponere DOM-events som domæne-API.

Den modtager en draft-string og en string-callback. Inputsemantiske handlers bindes til det faktiske input; musehandlers
kan bindes til feltroden for at bevare to-trins-aktiveringen.

**Tilgængeligt navn er en del af UI-base-kontrakten.** Enhver faktisk fokusérbar tekst-, tal-, dato- eller
valgkontrol skal have et tilgængeligt navn på selve DOM-kontrollen. For persisted `FieldRef`-felter kommer navnet
fra `useFieldLabel` og dermed descriptorens label; det må ikke kopieres fra placeholder, `name` eller en fri streng
på kaldsstedet. `StyledTextFieldBase` og `StyledTextAreaBase` kræver derfor navnet som den typede prop
`accessibleName`, `StyledDropdown` som `ariaLabel`, og skriver det på den faktiske input/combobox.
Formularskallerne leverer det fra `FieldRef`, så nye felter i en eksisterende familie automatisk følger reglen.
Grid-celler bruger descriptorens label, også for en placeholder-række, hvor en endnu ikke eksisterende entity
ikke kan læses af `InputReader`. Transiente eller indstillingskontroller uden `FieldRef` leverer en eksplicit
dansk label. En kontrol, der står i en etiketteret række (`LabeledControlRow`), får navnet fra rækkens synlige
tekst gennem `labelledBy`.

Descriptorens `label` er feltets synlige navn: det samme navn bruges som tilgængeligt navn og i de fejltekster,
der henviser til feltet, så skærm, skærmlæser og «Fejl og advarsler» siger det samme.

**Undtagelse (udviklerens afgørelse): toggles, hvis synlige tekst er et helt spørgsmål.** På EO oplysninger står
fem Ja/Nej-toggles med en sætning som tekst, fx «Truffet afgørelse om varige mén på 5 % eller derover». Deres
descriptor bærer et kort navn («Varige mén-afgørelse», «Midlertidigt EET-afgørelse», «Endeligt EET-afgørelse»,
«Verserende klage (mén)», «Verserende klage (EET)»), som fejltekster bruger. Det tilgængelige navn kommer fra skærmteksten
gennem `labelledBy`, så skærmlæseren siger det samme som skærmen. Ret ikke de korte navne til sætningerne.

**Undtagelse (udviklerens afgørelse): forkortede tabeloverskrifter.** Står en kolonneoverskrift forkortet af
pladshensyn, bærer descriptoren det fulde navn, som beskeder og det tilgængelige navn bruger
(`error-contract.md` §3 «Beskedernes ordvalg»). Erhvervsevnetabs afgørelsestabel: «Kap.dato» → «Kapitaliseringsdato»,
«Kap. %» → «Kapitaliseringsprocent», «Hvis genopt. - tidl. kap.dato» → «Tidligere kapitaliseringsdato».

### Lag B – fælles felt-editor

Én reducer/editor ejer for både formular og grid kun den åbne editors rå draft og lifecycle. Lukket visning er ikke
lokal state, men afledes direkte af `SettledFieldView`:

- rejected rå tekst vises ordret,
- canonical værdi vises med `codec.format`,
- åbning starter draften med rejected tekst eller `codec.formatForEdit`,
- blur, Enter og kritisk handling udsteder samme `settleField(FieldRef, raw)`; `raw` er draften, eller
  `codec.autocorrectDraft(draft)`, når draften er ændret siden åbningen, efter den fælles beslutning i
  `resolveAutocorrectedDraft` (`resolveSettleRaw`),
- Escape lukker uden command og undertrykker det efterfølgende blur-settle.

Der findes ingen lukket draftkopi, touched-kopi af input, pending-prop-guard, fingerprint eller epoch-resync. En
autoritativ replacement kan ikke passere commit-barrieren, mens editoren er åben. Editorlaget kalder kun den fælles
inputtransaktion og må ikke kende et konkret domæne eller have surface-specifik parsing.

### Lag C – feltdescriptor og codec

Hver inputfamilie har ét `FieldCodec<T>` (`src/inputCore/fieldCodec.ts`):

```ts
// udsnit; codec'en bærer også decimalPolicy?, maxDigits?, maxLength?, preservesLineBreaks? og options?.
type FieldCodec<T> = Readonly<{
  family: FieldCodecFamily;
  parseForSettle(raw: string): FieldResolution<T>;
  format(value: T): string;
  formatForEdit(value: T): string;
  acceptsInitialKey(key: string): boolean;
  normalizePaste?(raw: string): string;
  autocorrectDraft?(raw: string): string;
  signPolicy?: FieldSignPolicy;
}>;
```

`autocorrectDraft` retter åbenlyse skrivefejl uden selv at afvise noget (beløbsfamiliens regler står i
`input-field-behavior-contract.md` §2.2). Den ligger bevidst uden for `parseForSettle`: codecet genparser gemte
afviste råtekster ved hydrering af sessionen og kræver samme afvisning, så en rettelse inde i parseren ville gøre en
råtekst afvist før en programopdatering gyldig og sessionen umulig at genindlæse.

`decimalPolicy` er decimalpolitikken (`form-contract.md` §8.3 ejer reglen). `options` er den
maskinlæsbare opregning af et valgfelts mulige tilstande og er ikke kosmetik: den er det eneste sted,
en konsument kan udlede feltets fulde værdimængde uden at gætte.

`family` er obligatorisk og navngiver inputfamilien (`text`, `optionalText`, `selection`, `requiredChoice`,
`boolean`, `date`, `integer`, `amount`, `percent`, `stringBacked`, `year`, `week`, `fraction`). `signPolicy`
er fortegns-politikken; `form-contract.md` §8.2 ejer reglen om den.

Krav:

1. `parseForSettle` returnerer enten canonical værdi eller deterministisk ugyldighed. `FieldRejectReason` har
   præcis én værdi, `'format'` – en anden afvisningsgrund er urepræsenterbar, og det er dét, der gør krav 7
   og `form-contract.md` §8 sande i typesystemet frem for kun i prosa.
2. Tom tekst mapper til feltets canonical tomme værdi.
3. `format` er deterministisk og bruges kun for den lukkede visning af afsluttede gyldige værdier.
4. `formatForEdit` er obligatorisk og gendanner den revisionsbundne edit-tekst uden at læse en parallel draft. For
   beløbsudtryk bevares udtrykket her, selv om `format` viser det beregnede og dansk formaterede beløb.
5. Canonicalisering må kun ske ved settle og kun efter den eksisterende felt-/numerikregel.
6. Dato, beløb, procent, heltal, brøk, uge, år og tekst må ikke have separate form- og tabelcodecs.
7. En korrekt formateret tal-, år- eller ugeværdi, som kan valideres af det persisterede Zod-schema, bliver canonical
   input. Feltets aktive min/max samt kronologiske og tværgående domænegrænser hører til rene validatorer/projektioner
   og må ikke samtidig implementeres som rejection i settle-policyen.
8. Feltet blokerer tegn og længde, der ikke passer feltet, men ikke talværdi; brugeradfærden – også for paste,
   der behandles tegn for tegn som tastning – ejes af `input-field-behavior-contract.md` §1.2–§1.2a. En
   korrekt formateret værdi, der bryder feltets min/max, bliver canonical og får sit afledte bounds-issue efter
   regel 7, og et formatmæssigt ugyldigt resultat bevares som rejected råtekst.

   **Grænsen erklæres ét sted og håndhæves ad tre veje.** Politikken er DATA på codecet
   (`signPolicy`, `decimalPolicy`, `maxLength`) eller udledt af det gennem den delte
   `charLengthPolicy.ts`; den må ikke være et lokalt valg på kaldsstedet. Håndhævelsen sker i
   tegnfilteret (tastning), i `codec.normalizePaste` + `spliceDraftWithPaste` (paste) og i
   `codec.parseForSettle` (settle). Formular- og tabelfladen SKAL læse samme erklæring: konfigurerer de
   hver sit filter i hånden, bliver de uenige om samme felt.
9. Kronologiske min/max-datobounds er talværdi og afskærer hverken tastning eller paste; de forbliver afledte
   issues efter settle, mens formatmæssigt ugyldige kalenderdatoer bevares som rejected råtekst.

### Lag D – surface-adaptere

Form- og grid-adaptere må kun tilføje:

- konkret rendering og hit-area,
- grid-navigation,
- kopiér/indsæt-integration,
- registrering hos `CriticalActionCoordinator`,
- projektion af feltreference til DOM-fokusmetadata.

De må ikke parse, skrive persistence, eje history, oprette fingerprints eller holde parallelle draft-/invalid-stores.

## 3. Feltdescriptor, reference og adresse

```ts
// src/inputCore/fieldDescriptor.ts – udsnit; descriptoren bærer også id, template, contextualLabel?,
// emptyValue, isEmpty, readCanonical, writeCanonical, relevance?, validators?, dateBounds? og bind.
type FieldDescriptor<T> = Readonly<{
  codec: FieldCodec<T>;
  label: string;
  controlKind: FieldControlKind; // 'text' | 'choice' | 'toggle'
}>;

type FieldRef<T> = Readonly<{
  address: FieldAddress;
  descriptor: FieldDescriptor<T>;
}>;
```

`AnyFieldRef` er den type-udviskede variant, som `FieldIssue.field` bærer.

Regler:

1. Samme `FieldRef` følger feltet gennem render, settle, issue, projektion, gate og history.
2. Statiske felter kommer fra ét feltkatalog; dynamiske felter dannes af typed entity-/row-builders.
3. Adressen beskriver data strukturelt og versioneres/migreres som persistenceformat.
4. Label og kontroltype kommer fra descriptoren, aldrig fra parsing af en key eller fri streng.
5. Rækkeidentitet er datanøglen; kolonneindeks må ikke indgå i persistent feltidentitet.
6. Transiente UI-hjælpefelter (`components/inputs/transient/`) har ingen persisted `FieldRef`, deltager ikke i
   history og bruger hverken `FieldCodec` eller felt-editoren. De har deres egen draft-hook (`useTransientDraft`),
   men genbruger samme parse-kerner, tegnfiltre og bounds-beskeder som de persisterede felter
   (`form-contract.md` §12).
7. Felt- og collection-bindings samles i ét statisk, immutable `InputCatalog`; dynamiske refs skal både matche
   templaten og pege på entities, der findes i det konkrete input-snapshot.
8. History-origin kombinerer feltets `FieldAddress` med den konkrete editors fokusmål. Fokusmålet er
   overflademetadata, ikke en del af datafeltets descriptor; samme felt kan derfor have flere gyldige
   editorlokationer uden parallel dataidentitet.
   `HistoryOrigin` er en **diskrimineret union** på `kind`, ikke én type med et valgfrit felt:
   `FieldHistoryOrigin` bærer en PÅKRÆVET `field: FieldAddress`, mens `CollectionHistoryOrigin` slet
   ikke har feltet, men i stedet en påkrævet `collection` og en påkrævet destination. En strukturel
   rækkehandling har ikke ét felt – men et feltcommit må heller ikke kunne sendes uden adresse, og
   netop den fejl gør unionen urepræsenterbar. En rækkehandling bærer altid route og fane; et feltcommit
   bærer dem, når editorlokationen kender dem.

## 4. Settle-kontrakt

- `onChange` ændrer kun den åbne draft.
- Blur og Enter udløser samme `settle`.
- Escape gendanner præcis tilstanden ved editorens åbning og committer aldrig.
- Et succesfuldt settle skriver canonical værdi og fjerner tidligere rejection atomisk.
- Et ugyldigt settle rydder feltets canonical slot til tomværdien og skriver rejected rå tekst atomisk – gensidigt
  udelukkende (XOR). Der maskeres ingen tidligere canonical værdi; en afløst gyldig værdi findes kun i undo-historikken.
- Et no-op-settle skriver hverken storage eller history og stiger ikke revisionen.
- Kritiske handlinger bruger samme settle-handle; der findes ingen særskilt preflight-parser.
- Felt-editoren modtager ikke `value`, `parse`, `format`, `onCommit` eller rejected-callbacks som alternative porte.

Mens editoren er åben, forbliver resten af UI'et på seneste afsluttede revision. Den åbne draft må ikke drive
feltissues, beregning, resultatvisning eller download-gate.

En afledt, ikke-blokerende `FieldWarning` må præsenteres på den afsluttede revision. Den fælles form-/gridskal
viser gul ring og den bundne tooltipbesked; rød `FieldIssue` har forrang. Advarslen må ikke føres ind i editorens
canonical/rejected state.

## 5. Keyboard-policy

Standard for åbne teksteditorer:

- Blur → settle.
- Enter → settle og derefter den aftalte navigation.
- Escape → luk uden command, så den uændrede afsluttede starttilstand vises igen; efterfølgende blur undertrykkes.

Tilladte immediate commits:

- Delete/Backspace på et lukket, fokuseret formularfelt eller en celle rydder og committer uden at åbne editoren.
- Valg af dropdown-menupunkt committer straks; filtertekst gør ikke.
- Toggle/radio committer straks.

Den fulde navigationsadfærd ejes af `keyboard-navigation.md`.

## 6. Fejlvisning

Et felt viser højst ét aktivt issue ad gangen efter den centrale, deterministiske prioritet i `error-contract.md`.

- Ugyldigt input, range/bounds og domæneregler afledes fra senest afsluttede input.
- Den åbne draft viser ingen afledt fejlfeedback.
- Fejl vises som rød kant og tooltip ved hover; der vises ingen inline-valideringstekst under feltet.
- `error=true` kræver en ikke-tom dansk tooltip/a11y-beskrivelse.
- Monterede komponenter må ikke rapportere afledelige fejl til en central store.

## 7. Dynamiske tabeller

- Hver celle bruger den fælles felt-editor og feltets fælles codec.
- Grid-adapteren må ændre commit-triggeren ved navigation, men ikke commit-semantikken.
- Rækkeinfrastrukturen må ikke holde en ekstra værdibærende `draftRows`-kopi.
- Første settle i en tom UI-række promoverer rækken atomisk, også ved rejected input.
- Rækkesletning fjerner descendant-rejections i samme transaktion; efterfølgende reconcile-effects er forbudt.
- Paste-normalisering og første-tast-filter ligger i det fælles codec, ikke i den enkelte celle-komponent.

## 8. Immediate-commit-kontroller

Toggle, radio og dropdownvalg har ingen cancel-fase og committer i samme brugerhandling. De bruger fortsat
`FieldRef`, transaktionsrunner, issue-model og history-origin. Popupens `onClose` er en interaktionshændelse og må ikke
forveksles med et værdi-commit.

## 9. Skjulte domæneregler

Ikke-indlysende defaults og constraints skal være eksplicitte i feltdescriptoren eller den relevante domænekontrakt.
Eksempler er procentintervaller, tocifret årspolitik og sikkerhedsgrænser for cifferantal.

Årsfortolkningen af tocifrede år (`interpretYear` i `src/utils/dateInputValidation.ts`) er en låst, løbende regel: `20xx` bruges til og med fem år efter det aktuelle
kalenderår; senere tocifrede år fortolkes som `19xx`. Grænsen skal flytte sig med kalenderåret og må ikke erstattes af
et fast pivotår. Eksempel: `30` fortolkes som 1930 i 2024, men som 2030 fra og med 2025.

## 10. Reference og fraværsværn

Den normative reference er denne kontrakt sammen med `form-contract.md`.

Feltidentitet er den strukturelle `FieldRef`/feltadresse. Der findes ingen parallel draft-kanal, ingen
fingerprints og ingen `rowId:colIndex` som persistent identitet – genindfør dem ikke.

De slettede modulstier og symboler – herunder `useDraftField`, `useTableInputCore`, `useRowDrafts`,
`useCellInvalidDraftChannel` og `onFieldError` – er dækket af `input/deleted-legacy-architecture-import` og
`legacy/forbidden-identifier` (se `form-contract.md` §12). Navneværnet supplerer de ansvarsbaserede grænser;
det er ikke i sig selv inputarkitekturens bevis.

Lagdelingen i §Lag D er til gengæld håndhævet af `input/write-boundary`, `input/cell-binding-single-source`,
`input/programmatic-commit-uses-settle`, `input/derived-values-are-not-input-writes` og
`input/persisted-controls-use-field-family`.

## 11. Tjekliste

- Én feltdescriptor og ét codec pr. inputfamilie.
- Én felt-editor på tværs af formular og grid.
- Én strukturel `FieldRef` gennem hele flowet.
- Ingen parsing, validering eller afledt feedback under tastning.
- Ét atomisk settle med højst ét history-trin og én revision.
- Escape lukker uden command og viser igen det uændrede afsluttede input.
- Ingen lokal fallback-state for persisterede felter.
