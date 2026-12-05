# Mineo – Persistence-kontrakt

**Status:** Normativ og gældende
**Type:** Tværgående kontrakt
**Prioritet:** Overordnet `schema-evolution.md` for save/load-invarianter.
**Senest verificeret mod kode:** 2026-12-06

Denne kontrakt samler de trust-kritiske regler for runtime-persistence, `.eo`, save/load og autoritative replacements.
Der findes ingen per-sektion-storage og ingen `invalidDrafts`: sagsinput ligger i én current-session-envelope med ét
`rejectedInputs`-map i det autoritative aggregat.

## 1. Omfang og dataklasser

Kontrakten gælder:

- runtime-aggregatet for sagsinput,
- den ene `sessionStorage`-envelope for aktiv sag,
- `.eo` save/load,
- atomiske inputtransaktioner og replacements,
- schema- og adresse-evolution.

AppSettings og uafhængig UI-sessionstate er ikke sagsinput og ligger fortsat under deres egne kontrakter/nøgler.

## 1.1 Permanent kompatibilitetskrav for `.eo`

En `.eo`-fil, som er skrevet af en tidligere udgivet Mineo-version og ikke er korrupt, er et permanent understøttet
inputformat. Den skal kunne indlæses i senere versioner med alt tidligere gemt sagsinput bevaret. En ændring af
intern runtime-arkitektur, Zod-schema, feltadresse, rækkeidentitet, enum eller containerformat må derfor ikke i sig
selv gøre en sådan fil ulæselig, give den en ny preflight eller ændre en indlæst værdi.

Kompatibiliteten ejes ved persistensgrænsen: eksakte typed migratorer, load-aliaser og container-adaptere er tilladte
og påkrævede, når de er nødvendige for at bevare gamle filer. De må ikke brede sig ind i den aktuelle runtime-model.
Før en ændring af persistensformen skal der foreligge en konkret vurdering af berørte historiske versioner, bevarede
værdier, migrering og round-trip-test. Et versionsbump eller en ny nøgle er aldrig i sig selv en kompatibilitetsplan.

Hvis den planlagte ændring kan give en bruger en fejl, preflight, advarsel, ændret standardværdi, mistet værdi eller
anden afvigelse under load af en tidligere udgivet fil, skal ændringen forelægges udvikleren før implementering med
eksempel på filen og den oplevede load-adfærd. Den må ikke indføres tavst. Godkendte load-ændringer og reglen for
nye valideringsregler på ældre filer står i `schema-evolution.md` §3.1b.

Forpligtelsen gælder udgivne versioner. En `.eo`-fil fra en intern udviklingsudgave er ikke omfattet: dens struktur
får ingen særlig indlæsning, og en preflight for en sådan fil er accepteret.

Eneste særbehandling af udviklingsrester: Filer fra den interne udviklingsfase kan indeholde de device-lokale
felter `allowReguleringMedOverenskomstDerIkkeDaekkerHelePerioden` og `allowReguleringMedUdloebMedMaaneder` og
udviklingsfelterne `opsagtFraStilling` og `sfggSygeperioderFoer2015`. De er ikke aktuelle sagsdata og må ikke påvirke
computerens indstillinger. Load-adapteren fjerner dem eksplicit uden preflight (§6). De fire navne er en lukket
historisk liste, ikke en generel tilladelse til at ignorere gamle sagsværdier eller ukendte felter.

Sagsinput har to autoritative dele:

1. Zod-validerede canonical sektioner.
2. Zod-validerede rejected inputs med rå tekst og strukturel feltadresse.

Rejected input er afsluttet brugerinput, men ikke canonical domænedata. Det overlever F5 og undo/redo, men skrives
aldrig til `.eo` og må aldrig nå beregning eller dokument-output som en tidligere gyldig værdi.

Afledte issues, beregninger, gates, runtimefejl, åbne drafts og history er ikke sagsdata.

## 2. Én runtime-sandhed og én transaktionsgrænse

Den autoritative runtime-sandhed er ét inputaggregate med én monoton revision. Alle ændringer går gennem én intern
command-runner, herunder:

- settle og immediate commit,
- insert/delete/reorder af rækker,
- reset af sektion,
- replace/clear af sag,
- undo/redo.

For hver reel transaktion gælder:

1. Læs ét før-snapshot.
2. Byg kandidattilstanden med en ren reducer.
3. Valider berørte canonical sektioner med deres Zod-schemas.
4. Valider rejected inputs og adresser mod rejected-schema og feltkatalog.
5. Afvis semantisk no-op uden write, history eller revisionsstigning.
6. Serialisér hele inputenvelopen.
7. Skriv og verificér den ene sessionnøgle.
8. Opdatér aggregate og history i ét observerbart store-write; stig revisionen én gang.

Ved fejl skal storage, aggregate og history stå i før-tilstand. Delvis mutation må aldrig blive observerbar.

Offentlige sektionswrites, særskilte rejected-input-writes og fejlreporter-writes er forbudt som slut-API. Editorlaget
udsteder typed commands; consumers får read-only `InputReader` eller godkendte projektioner.

## 3. Én `sessionStorage`-envelope

Aktiv sagsinput lagres under én namespace-aware Mineo-nøgle:

```ts
// src/inputCore/runtime/currentSessionEnvelope.ts – valideres af currentInputEnvelopeSchema.
type CurrentInputEnvelope = Readonly<{
  envelopeVersion: typeof CURRENT_INPUT_ENVELOPE_VERSION;   // z.literal, ikke string
  persistedDataVersion: typeof PERSISTED_DATA_VERSION;      // skrives altid som den aktuelle version
  input: SettledInput;
}>;
```

`envelopeVersion` er en `z.literal(...)`: en ukendt aggregatstruktur er korruption. `persistedDataVersion` er derimod
den konkrete kildes version og passerer til den fælles sektionsmigrering; en åben session skal kunne overleve en
schema-opdatering på samme måde som en `.eo`-fil. Ved læsning accepteres enhver version i
`PERSISTED_DATA_VERSION_HISTORY`; en ukendt version er korruption (§4). Versionen må aldrig gættes ud fra payloadens
form.

Nøglen opslås gennem `getCurrentInputEnvelopeStorageKey()`; suffikset er `input_v2`.

Envelopen har én current aggregatstruktur. Canonical sektioner er versionerede og migreres per sektion. Feltadresser
er fortsat aktuelle kanoniske adresser, valideret mod kataloget; ændres de, skal releasen samtidig levere en eksplicit,
testet adresseoversættelse for aktive sessioners `rejectedInputs`.

Regler:

1. Envelopen og alle underdele er Zod-dækket.
2. `sessionStorage` er durable browsercache, ikke en parallel runtime-sandhed.
3. Hydrering sker én gang før React-render, efter appens namespace er fastlagt.
4. Provider-mount/remount må ikke genhydrere eller overskrive aktiv inputtilstand.
5. En storage-write, som fejler eller ikke kan verificeres, må ikke ændre runtime.
6. Skjult canonical sagsinput bevares, indtil brugeren eksplicit ændrer/sletter det eller en godkendt load/reset erstatter
   det.
7. UI-sessionstate som aktive faner forbliver i egne manifest-ejede nøgler og er ikke del af inputenvelopen.
8. `Slet alt` rydder inputenvelope og den SAGSNÆRE Mineo-ejede UI-sessionstate; fil-load erstatter kun
   sagsinput og ændrer ikke uafhængig UI-sessionstate.

Storage keys ejes af `src/config/storageManifest.ts`. Rename/fjernelse kræver eksplicit migrations- eller rydningspolitik.

**Skrivegrænsen er typet, ikke kun bevogtet.** `safeSessionStorage`s skrivefunktioner tager en branded
`ManifestStorageKey`, som kun manifestet selv kan producere. En nøgle uden for manifestet afvises derfor af
COMPILEREN – også når den kommer ind som en variabel, hvor en AST-regel principielt er blind. Det er grunden
til, at §10's forbud ikke kan omgås ad en indirekte vej. `storage/session-storage-manifest-key` bevares som
sekundær diagnostik og dækker begge skriveveje.

### 3.8a Reset-policyen

Reset-policyen er en egenskab ved NØGLEN, ikke ved den use-case der kalder `Slet alt`. Den bor derfor i
manifestet (`SESSION_RESET_POLICY`), hvor hver UI-nøgle er klassificeret som præcis én af:

- **`caseScoped`** – sagsnær tilstand: brugerindtastede hjælpeværdier og filnavns-/filhåndtags-metadata, der
  hører til den sag, der slettes. `Slet alt` SKAL rydde dem; overlever de en bekræftet hel-sags-clear, kan de
  hydrere ind i den næste, tomme sag og påvirke den.
- **`deviceScoped`** – uafhængig UI-præference eller devtools-tilstand, som ikke beskriver sagen. `Slet alt`
  rydder dem bevidst IKKE: §3 pkt. 7 holder dem uden for inputenvelopen, og en bruger, der sletter sin sag, har
  ikke bedt om at få sidemenuen foldet sammen.

Sagsnære oplysninger lagres kun i et lager med sagens rækkevidde: en `caseScoped`-nøgle i fanens sessionStorage
eller en klientafgrænset IndexedDB-post (§5). De kopieres aldrig til et lager, der deles mellem faner eller
overlever `Slet alt`, og en identitet, der allerede findes på objektet (fx filhåndtagets `name`), bruges frem for
en parallel kopi.

Klassifikationen er udtømmende og compiler-håndhævet for manifestets STATISKE UI-nøgler: `satisfies`-
constraintet er nøglet til `keyof typeof UI_STORAGE_KEY_SUFFIXES`, så en ny sådan nøgle ikke kan undlade at
vælge side.

**Aktive-fane-nøglerne er en caseScoped dynamisk nøglefamilie** dannet af
`createActiveTabStorageKey(pageId)`. En fane er ikke sagsinput og kommer derfor ikke med i `.eo`-filer, men
den beskriver den konkrete sag i browserens session: `Slet alt` SKAL rydde den, så hver fagside åbner på sin
standardfane i den nye, tomme sag. Medlemmerne udledes af `PAGE_DEFAULT_TAB`, så en ny side med persisteret
fanevalg automatisk indgår i oprydningen. En ny dynamisk nøglefamilie skal tilsvarende have en eksplicit
reset-policy her og i manifestet.

**Ugemt arbejde.** Programmet viser ikke, om sagen er gemt, og heller ikke filnavnet; brugeren gemmer selv.
Beskyttelsen mod tab er browserens advarsel, når fanen lukkes, genindlæses eller forlades (`beforeunload`). Den
vises, når sagen har afsluttede ændringer siden sidste gem/hent, eller når et åbent felt bærer faktisk ændret tekst
(`hasChangedOpenDraft`) – uden at den åbne tekst dermed går videre til beregning. Den vises også ved F5, selv om
sagen overlever, fordi browseren ikke kan skelne lukning fra genindlæsning; der tilføjes ingen beroligende tekst om
F5.

**Markeringen af ugemt arbejde (`unsavedWork`) er caseScoped og har samme levetid som inputenvelopen.**
`useUnsavedChangesGuard` skriver den, mens sagen har afsluttede ændringer siden sidste gem/hent, og læser den
ved mount. Ellers ville exit-advarslen behandle gendannet, aldrig gemt arbejde som sikret efter F5. Kun et
vellykket gem/download eller en autoritativ erstatning efter mount fjerner den.

Hele reset-transaktionen (inputenvelope, sagsnær sessionstate, filhåndtag) ejes af `CaseResetOperations`, som
er det ENESTE sted, der rydder efter policyen (manifestets `getCaseScopedSessionStorageKeys` leverer nøglerne).
Hver oprydningsgrænses resultat skal kontrolleres, og en
oprydning, der ikke kunne verificeres, rapporteres som en REST i handlingens resultat. `Slet alt` må aldrig
melde fuld succes, når en rest kan bestå.

`Slet alt` afsluttes inde i appen, som fil-load: begge er autoritative hel-sags-replacements gennem samme
grænse og må ikke ende to forskellige steder. En fuld sidegenindlæsning er ikke en lovlig afslutning.

## 4. Bootstrap og current-session-korruption

Programmet deployes hele døgnet, også mens sager er åbne eller står natten over. En aktiv session skal derfor hydreres
gennem samme per-sektion-kæde som `.eo`-load: kildeversion → eksakt migrator → sanitize → schema-parse. Hver kendt,
migrerbar canonical værdi skal overleve. En migration må aldrig gætte en domæneværdi eller stille strippe brugerdata.
Opdager hydration et ukendt felt, en ukendt sektion, en ikke-migrerbar struktur eller en `rejectedInputs`-adresse uden
en eksplicit oversættelse, bevares rå envelopen uændret og writes blokeres med den danske dataintegritetsfejl. Det er
fail-closed, ikke tavst datatab. En sådan tilstand må kun være korruption eller et uunderstøttet fremmed input; en
forventelig ændring i Mineos egen gemte struktur skal løses med den nødvendige migrering før release.

Bootstrap læser kun den nye, manifest-ejede current-session-nøgle én gang før React-render. Data under pensionerede
browsernøgler læses eller dekodes aldrig og er derfor hverken current-data eller current-korruption. En inkompatibel
envelopeændring kræver en ny nøgle; kun indhold under den aktuelle nøgle klassificeres efter følgende regler:

1. Findes ingen envelope, starter sagen tom.
2. Findes en komplet migrerbar envelope, hydreres den. Hydration må ikke skrive eller opgradere den rå envelope; først
   den næste fuldførte, atomiske inputtransaktion skriver current-versionens envelope.
3. Er den tilstedeværende envelope korrupt (kan ikke parses/valideres mod current-format), håndteres det **fail-closed**
   som dataintegritet, ikke versionskompatibilitet: den rå envelope bevares uændret, alle normale inputwrites blokeres,
   og brugeren får den eksisterende eksplicitte danske systemfejl. Bootstrap må aldrig stiltiende starte tomt og senere
   overskrive den korrupte kilde. Kun brugerens eksplicitte `Slet alt` må fjerne den korrupte kilde og starte en tom sag.

Current-formatets serialiserede feltadresse har én byte-for-byte kanonisk JSON-repræsentation. Alternative
property-rækkefølger, ekstra whitespace og øvrige ækvivalente JSON-varianter accepteres ikke som current keys.

## 5. `.eo` save-garantier

### Filvælger og filmål

File System Access bruges kun, når både `showSaveFilePicker` og `showOpenFilePicker` faktisk kan kaldes
(`isFileSystemAccessSupported`); ellers bruges den almindelige filvælger og browserdownload ved både Gem og Hent.
En fejl i filvælgeren ved Gem må aldrig koste brugeren indtastninger.

Vælger brugeren i Gem-vælgeren et filnavn uden endelsen `.eo` (fx via «Alle filer»), skrives intet. Det er brugerens
eget valg og vises som en forventet filfejl uden teknisk alarm, med teksten «Filen skal have endelsen .eo. Prøv Gem
igen, og behold .eo i filnavnet.»

Windows' egen Gem-dialog bevares, selv om Chromium kan tømme en eksisterende fil ved overskrivning gennem dialogen,
før Mineo får håndtaget, så en fejl efter brugerens accept kan efterlade filen tom. Når Chromium har overtaget et
fil- eller tilladelsesvalg, eller den endelige skrivning er startet, gentager Mineo aldrig automatisk.

### Eksterne filændringer

Sletning, flytning og tilbagekaldt adgang er forventelige filhændelser, ikke tekniske runtimefejl.
Et ubrugeligt tidligere gem-mål kasseres verificerbart, og brugeren vælger filplacering igen.
Annullering ændrer ikke sagsinput og må ikke markere sagen som gemt.

Før direkte overskrivning sammenlignes filens aktuelle indhold med SHA-256 af det indhold, der faktisk
blev indlæst eller sidst gemt. Afviger indholdet, vælger brugeren mellem **Overskriv**, **Gem i en anden fil**
og **Annuller**. Mangler et gyldigt tidligere fingerprint, forklarer samme dialog, at Mineo ikke kan afgøre,
om filen er ændret. Fingerprint er valideret, sagsnær browsermetadata og ændrer aldrig `.eo`-formatet.
Kun indholdet er bevis for ændring – aldrig filens tidsstempel. Filens størrelse kontrolleres, før indholdet læses
til fingerprint. En allerede åben session uden fingerprint kræver et eksplicit valg før første direkte
overskrivning. F5 bevarer et gyldigt fingerprint; `Slet alt` fjerner det.

Den accepterede filrevision og sagsrevisionen kontrolleres igen efter åbning af en eksklusiv skrivestream og igen
efter skrivningen, før `close()` erstatter filen. Ændres en af dem undervejs, afbrydes uden `close()`. En fejlet
skrivning lukkes aldrig som et commit: streamen afbrydes med `abort()`, og en fejlet oprydning må ikke maskere den
oprindelige fejl. Fejler `close()` efter en vellykket skrivning, er gemningen fejlet. En gemning kvitteres først
efter verificeret read-back. Der kan ikke loves en atomisk sammenlign-og-skriv-transaktion mod eksterne programmer
eller cloudsync; en ændring efter sidste kontrol opdages ved read-back eller næste Gem, afhængigt af tidspunktet.

Er læseadgangen til et gemt håndtag afvist eller ubesvaret, læses filen ikke (`getFile()` kaldes ikke), og brugeren
får anvisningen «… Vælg filen igen via Hent.».

Før en indlæst sag anvendes, fjernes den gamle filnavnsbasis verificerbart. Kan dette ikke bekræftes,
afbrydes indlæsning med den eksisterende apply-fejl, og sagsinput bevares. Senere fejl i handle-/metadata-
synkronisering må ikke efterlade den tidligere fil som et godkendt gem-mål, heller ikke ved samme navn
og stamdata eller efter F5.

1. `.eo` indeholder alt schema-valideret brugerinput og kun canonical sagsinput.
2. Rejected inputs, åbne drafts, UI-state, device-lokale defaults, issues, history og afledte værdier inkluderes ikke.
   Felter, der kun er redigerbare uden en aktiv referencesats, gemmes kun som input i den redigerbare gren.
   Er feltet låst, udelades slotværdien, og referencesatsen genudledes i EO's typed domæneprojektion efter load.
3. Skjult canonical input gemmes, medmindre brugeren eksplicit har slettet det.
4. Save må først læse input efter `prepare('save')=committed` fra den kritiske handlingsbarriere.
5. Save-projektionen skal være `ready`: den kræver fravær af rejected input og et schema-gyldigt canonical snapshot,
   men blokeres ikke af afledte issues på canonical værdier. En sag med tomme sektioner (fx tomme Stamdata) gemmes
   uden advarsel om manglende sektioner og uden teknisk alarm; en urørt sag svarer «Ingen data fundet at gemme».
6. Canonical snapshot valideres med de samme Zod-schemas som load.
7. Artefaktet bygges og verificeres før sink. In-memory download verificeres før browserdownload; en read-back-sink
   verificeres mod de faktisk skrevne bytes.
8. En browser-download kan ikke overskrive en eksisterende fil og kan ikke oplyse Mineo om browserens eventuelle
   navneændring. Hvert download-mål er en ny `.eo`-fil med sagens filnavn uden tilføjet dato og klokkeslæt.
   Browseren kan selv tilføje et nummer, hvis filnavnet allerede findes. Den synlige gem-kvittering skal
   angive, at brugeren skal vælge netop den nyeste fil ved næste `Hent`. Et genbrugt filnavn med en generisk
   «Gemt»-kvittering er forbudt, fordi brugeren ellers let åbner den ældre fil og oplever det som datatab.

Filnavnet følger `Mineo - [Skadelidte] - [Skadestype] - [Skadedato]` med de udfyldte oplysninger.
Mangler alle tre, er reserven `Mineo - [Journalnr] - Erstatningsopgørelse`; mangler journalnummeret også,
bruges `Mineo - Erstatningsopgørelse`. `.eo` tilføjes som filendelse. Skadedatoen er en sagsoplysning,
ikke et tidspunkt for gemningen. Tegn, Windows tillader, bevares i filnavnet.

`.eo`-save-gaten er strukturel: ethvert aktivt relevant rejected input blokerer save globalt og skrives aldrig til
filen. Et afledt rødt range-/bounds-/rule-issue på en ellers schema-gyldig canonical værdi blokerer ikke save; værdien
gemmes uændret. `missing` og warnings blokerer heller aldrig save (se `form-contract.md` §8).

Sektionsschemas validerer canonical syntaks, shape og sikker numerisk repræsentation – ikke feltets fortegn, min/max,
tværfeltsrelationer eller øvrige domæneregler. Sådanne regler afledes som issues fra samme canonical snapshot og må
ikke gøre værdien urepræsenterbar eller få en loadbar sektion droppet.

Al inbound `.eo`-afkodning går gennem én `EoFileCodec`. Save-read-back-verifikation er en separat strikt
integritetskontrol og må ikke blandes med loadens tolerante migrering.

Load- og savekilder/sinks er typede porte med diskriminerede resultater. Egentlige fejl kastes; cancel er et eksplicit
resultat. Højst én filhandling må være aktiv ad gangen. En PWA-loadrequest under en aktiv filhandling må ikke tabes:
seneste request bevares og tilbydes med `Indlæs fil`/`Annuller`, når den aktive handling er afsluttet.

**Et persisteret filhåndtag må kun genbruges til direkte overskrivning i den klient, der valgte
det.** IndexedDB er fælles for browserens vinduer, så hver klient får et stabilt, lokalt session-id i
sessionStorage og bruger det som del af handle-nøglen. Mangler `crypto.randomUUID`, dannes id'et som
`client-<tid>-<tilfældigt>`; en ugyldig gemt værdi erstattes. To åbne faner eller PWA-vinduer kan derfor
aldrig se eller overskrive hinandens direkte-gem-håndtag. Klientens egen `lastSavedFilename` og
håndtagets `name` sammenlignes fortsat som et ekstra fail-closed værn: filnavns-relevant stamdata
skal være uændret, OG navnene skal være identiske. Er navnene forskellige, kasseres håndtaget, og
gem-flowet går til filvælgeren med fanens eget filnavn som forslag; brugeren skal desuden have
oplyst, hvorfor vælgeren kom, når han bad om et direkte gem.

Uden klientafgrænsningen kunne `Gem` i fane A skrive sag A ind i den fil, fane B sidst gemte til –
uden filvælger, uden advarsel og med ordet «Gemt» som kvittering. Det er det værst mulige udfald:
brugerarbejde forsvinder uden brugerens handling, og programmet melder succes. Navneprøven er et
sekundært værn mod forkert eller forældet handle i samme klient. Fail-closed-reglen gælder som ellers:
kan det kasserede håndtag ikke ryddes verificerbart, afbrydes gemningen.

`sessionStorage` kan kopieres ved duplikering af en fane og er derfor ikke alene bevis for ejerskab.
Klientscopet kræver en eksklusiv Web Lock før klientafgrænsede IndexedDB-operationer. Et optaget ID
giver et nyt scope; den anden klients records må ikke læses eller flyttes. Nye ejerskabs-ID'er er
markeret med `owned:`, så allerede åben kode fra en tidligere udgivelse ikke kan dele dette scope.
Et legacy-scope giver ingen direkte-gem-handle i den nye kode; første Gem går til filvælgeren. Uden Web Locks
bruges et `runtime-`-scope, der aldrig genbruges efter F5.

`pagehide` frigiver ejerskabet, når allerede startede storage-operationer er afsluttet. Ved senere
genoptagelse bruges nyt scope med genpersistens af dokumentets egne kendte handles og ventende
requests. Et ukendt mål fører sikkert til filvalg; sagsinput og drafts berøres ikke. Der indføres ingen
`pageshow`-genindlæsning. Uden bekræftet, reload-stabilt ejerskab må en pending PWA-handoff ikke
meldes durable og udløse en versionsreload.

Overgangen fra tidligere udgivelser bevarer en eksakt legacy pending-request via en særskilt,
valideret alias. Alias etableres verificerbart før klient-ID'et udskiftes og ryddes først efter sikker
overtagelse. Kun pending-requesten læses; den gamle klients scope skrives eller slettes aldrig.
En overtaget request har `requiresConfirmation=true` og tilbydes med **Indlæs fil**/**Annuller**,
også når sagen ellers er tom.

**Ændret filnavns-relevant stamdata giver en NY fil, ikke en dialog (udviklerens afgørelse).** Skadelidtes navn, skadestype og skadedato afgør, hvilket filnavn `Gem` foreslår. Retter
brugeren en af dem efter et gem – fx en stavefejl i navnet – kasseres håndtaget efter prøven ovenfor,
og næste `Gem` går til filvælgeren med det NYE filnavn som forslag. Resultatet er to filer for samme
sag, og **det er det rigtige udfald**: filnavnet følger sagens egne oplysninger, og en fil, der er
skrevet under det gamle navn, forbliver den, den var. Programmet skal derfor **ikke** spørge «Skal
sagen gemmes i den hidtidige fil eller i en ny?», og det skal heller ikke tavst skrive videre til den
hidtidige fil under et navn, der ikke længere passer til sagen.

En PWA-filrequest registreres før service-worker-opstart og React-render. Dens fil-handle ligger i memory straks og
persisteres under den aktuelle klients id som pending request. En live launchQueue-request, der ankommer mens en
ældre request hydreres, vinder altid; den gamle request må aldrig overskrive brugerens seneste filåbning. Når brugeren
har indlæst filen eller valgt `Stop og gør intet`, markeres requesten først som afsluttet i klientens sessionStorage og
ryddes derefter fra IndexedDB. Fejler oprydningen, må samme request aldrig genopstå i klienten efter reload. Kan
IndexedDB ikke læses, fortsætter opstarten uden pending request og med en kontrolleret warning; den aktuelle sag
muteres ikke.

## 6. Load-garantier

1. Load er atomisk, medmindre brugeren eksplicit accepterer delvis load i preflight.
2. Ingen runtime-, storage- eller history-state muteres før preflight-beslutningen.
3. Ved apply-fejl bevares den aktive sag uændret.
4. Ukendte eller korrupte felter og sektioner, som ikke tilhører en tidligere understøttet Mineo-struktur, rapporteres
   og holdes ude af apply-snapshotet. Tidligere udgivne Mineo-felter skal først gennem den relevante migrering og må
   ikke behandles som ukendte.
5. Manglende nyere felter må ikke alene blokere eller advare; de håndteres med `optional()`, sikker schema-default eller
   eksplicit migrator.
6. Et ugyldigt bladfelt fra korrupt eller fremmed input fjernes isoleret og forklares i preflight, når resten af sektionen
   kan parses sikkert. Kun en sektion, der fortsat ikke sikkert kan parses, droppes som hel sektion og forklares i
   preflight. En tidligere udgivet Mineo-værdi må ikke gøres ugyldig af en ny schemaændring.
7. Godkendt load oversætter canonical sektioner til gyldige settled felter, har ingen rejected inputs og erstatter hele
   inputaggregaten i én transaktion.
8. Manuel og PWA-initieret load må først starte fil-I/O efter `prepare('load')=committed`.
9. En load-fejl ændrer hverken sag, journalnummer eller URL. En fil uden `.eo`-endelse afvises med «Valgt fil er
   ikke en .eo fil». En flyttet eller slettet fil eller en fil uden adgang giver en handlingsanvisende besked
   («… Vælg filen igen via Hent.») uden læseforsøg. Hent skelner et annulleret filvalg (intet sker) fra en afbrudt
   læsning (besked), og et sent svar fra en filåbning eller læsning kan aldrig anvende en sag.
10. En indlæst, schema-gyldig værdi, som feltets codec eller katalog ikke kan fortolke, bevares uændret og bliver
    rød – den forsvinder aldrig tavst fra beregningen. Eksempler: en ukendt ydelsestype («Ukendt ydelsestype «…» –
    vælg en ydelsestype»), ASL-/EAL-årsløn med øre («Beløbet skal angives i hele kroner») og EO's måneds-/ugekolonner
    med en streng som «1.5». Der vises ingen preflight, og værdien ændres ikke.

Begge filåbningsveje kontrollerer dekrypteret JSON iterativt før rekursiv normalisering og migrering.
Mere end 128 objekt-/arrayniveauer afvises med den eksisterende formatfejl. Loftet ligger langt over de faste
gyldige sagsstrukturer og ændrer hverken filformat, historiske migreringer eller gyldige feltværdier.
Filnøgler må ikke ændre objekters prototype eller vælge arvede schemafelter/adaptertrin; de behandles som data.

Den kanoniske rækkefølge er:

1. læs/dekryptér og resolvér kildeversion,
2. fjern den lukkede liste af godkendte, tavst ignorerede historiske udviklingsfelter fra load-grundlaget,
3. normalisér og anvend eventuel eksakt migrator,
4. strip ukendte felter/sektioner og isolér sikkert ugyldige bladfelter,
5. valider hver sektion og byg kandidat,
6. vis preflight og afvent beslutning,
7. replace hele aggregaten atomisk,
8. ryd history ved succesfuld hel-sags-erstatning og udsted ny revision.

De godkendte historiske udviklingsfelter fjernes før både schema-behandling og optælling. De må derfor ikke kunne
udløse preflight, indgå i load-tallene eller nå snapshot, apply, overlay eller efterfølgende metadata. Hvis der ikke
findes andre fejl, returnerer load status `loaded`, og den almindelige succesbesked bruges. En fil med kun sådanne
felter har stadig intet aktuelt indlæseligt sagsinput og stoppes af tomheds-gaten.

Ingen page, hook eller domæneconsumer må omgå rækkefølgen.

## 7. Preflight

Preflight viser mindst:

- forventede/loadbare/fejlende antal,
- brugerrettede årsager per fejl.

Den tilbyder præcis:

- `Indlæs trods fejl`,
- `Send fejloplysninger`,
- `Stop og gør intet`.

`Indlæs trods fejl` erstatter hele sagen med de loadbare sektioner; fejlede sektioner bevares ikke fra den aktive sag.
Har den aktive sag data, bekræfter brugeren derefter erstatningen i samme dialog («Erstat de aktuelle
indtastninger?»). `Send fejloplysninger` åbner et lokalt fejlrapport-preview med feltstier og årsager, som brugeren
gennemgår; intet sendes automatisk, og intet forlader browseren uden brugerens egen handling. Vælger brugeren «Luk» i
previewet, lukkes både previewet og preflight-dialogen. `Stop og gør intet` må ikke mutere noget.

Hvis filen ikke indeholder ét eneste meningsfuldt felt, der kan indlæses, stoppes fail-closed før preflight; en tom
destruktiv erstatning må ikke tilbydes.

## 8. Autoritative replacements og history

- Load og hel-sags-clear, der erstatter hele sagen, er autoritative replacements. Recovery fra en korrupt current-
  session sker kun gennem brugerens eksplicitte `Slet alt` og er samme hel-sags-clear, ikke en migrator.
- Hele kandidataggregaten valideres før apply.
- Rejected inputs erstattes/ryddes som del af samme aggregate, aldrig i en efterfølgende cleanup.
- Afledte issues genberegnes og lagres ikke.
- En succesfuld hel-sags-erstatning rydder history; save påvirker ikke history.
- En side-reset er en almindelig inputtransaktion og kan fortrydes, medmindre en mere specifik produktregel siger andet.
- Hver succesfuld replacement skaber en ny runtime-revision; en gammel revision genbruges ikke.
- Callbacken omkring selve replacement-/reset-transactionen er typehåndhævet synkron og runtime-afviser
  `PromiseLike`-retur. Asynkron filmetadata og anden efterbehandling ligger uden for transaktionsgrænsen.

## 9. Schema- og versionsansvar

`FILE_FORMAT_VERSION`, `PERSISTED_DATA_VERSION` og `CurrentInputEnvelope.envelopeVersion` er forskellige:

- filformatversion: container/indpakning,
- persisted dataversion: canonical sektionsschemas og load-semantik,
- envelopeversion: sessionaggregatets struktur.

Der findes **ingen** særskilt feltadresseversion: feltadresser er altid current-formatet. De øvrige versioner bumpes kun
ved ændringer i deres eget ansvar. `.eo`-load-migrationer er eksakte og typed; der gættes aldrig ud fra shape eller
versionssortering. Alle kendte historiske versioner skal have den mapping, deres ændrede felter kræver. En ukendt eller
fremtidig `.eo`-version må kun indlæses uden advarsel, når de konkrete værdier er current-kompatible; værdier uden
sikker mapping går til den eksisterende preflight. En inkompatibel ændring af de strukturelle feltadresser kræver en
eksplicit, testet oversættelse af aktive sessioners `rejectedInputs`; uden den bliver sessionen fail-closed efter §4
med rå bytes bevaret.

Der findes ingen runtimekode, som alene eksisterer for at betjene gamle interne modeller. Denne regel forbyder ikke
afgrænsede adaptere i `.eo`-loadgrænsen eller migrering af den aktuelle session, når de alene bevarer tidligere
persisterede data.

## 10. Runtime-read-grænser

Kun inputinfrastrukturen må se aggregate-internals. Den eksponerer:

- editorfacader til typed commands og feltstate,
- read-only `InputReader` til domæne/projektion,
- autoritative replace-porte til persistence-infrastruktur.

Rå sektionsselectors, `FormPersistenceContext` som generel broker og offentlige `persistData`-/`commitInvalidDraft`-
lignende API'er er forbudt. Tværsektion-consumers modtager en navngiven typed projektion, ikke et vilkårligt
aggregate-udsnit.

Fraværet er håndhævet: `deletionLedger.test.ts` beviser det fysiske fravær (og selvtester, at beviset ikke er
vakuøst), mens `input/deleted-legacy-architecture-import` og `legacy/forbidden-identifier` spærrer
genindførelse. Den typede skrivegrænse i §3 lukker den indirekte vej.

## 11. Post-apply metadata

Load har to resultater:

1. atomisk apply af sagsinput,
2. efterfølgende synkronisering af filnavn, handle og PWA-metadata.

Fejler fase 1, er intet indlæst. PWA-requesten afsluttes før den øvrige metadata-synkronisering, så en fejl i
filnavn eller direkte Gem-kobling aldrig kan genstarte samme PWA-load. Fejler resten af fase 2 efter en vellykket
fase 1, skal UI sige, at sagen er indlæst, men at filmetadata eller direkte Gem-kobling muligvis ikke er synkroniseret.
Det må ikke fremstilles som en rollback af sagen.
