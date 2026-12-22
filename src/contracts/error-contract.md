# Mineo – Fejl- og advarselskontrakt

**Status:** Normativ og gældende
**Type:** Tværgående kontrakt
**Senest verificeret mod kode:** 2026-12-22

Kontrakten skelner mellem forventelige input-/domæneissues og systemtekniske runtimefejl. Afledelige issues er rene
projektioner af input og domæneregler; de er ikke en skrivbar runtime-store.

## 1. Issue-model

Et issue skal mindst kunne bære:

- strukturel `FieldRef` eller et eksplicit output-/systemmål,
- stabil maskinlæsbar `code`,
- `reason`,
- `severity`, som på et kerneissue altid er literalen `'error'` (se §4),
- deterministisk dansk besked,
- eventuel domænedetalje.

Et issue bærer **ingen** `blocksSave`- eller `blocksProjection`-boolean. Consumerkonsekvensen udledes strukturelt af
issuets klasse, dets placering og consumerens faktiske reads. Save-konsekvensen udledes af inputrepræsentationen:
rejected input blokerer, canonical input gør ikke (§1.1 og `form-contract.md` §8).

Der findes tre issue-klasser:

- **feltfejl** (rød): vises med rød kant + tooltip på feltet og blokerer enhver afhængig consumer,
- **consumerfejl** (fx `missing`): ingen rød markering; vises i contentboxen og blokerer kun den konkrete consumer,
- **warning**: vises, men blokerer aldrig beregning, dokument eller `.eo`.

Normative årsager (`FieldIssueReason` og `ConsumerIssue` i `src/inputCore/inputIssue.ts`):

- `format` – feltets afsluttede input er rejected, fordi råteksten ikke opfylder feltformatet eller ikke kan omsættes
  til en værdi i det persisterede Zod-schema; altid en **feltfejl**,
- `bounds` – canonical værdi ligger uden for konkrete grænser; en **feltfejl**,
- `schema` – runtime-schema kan ikke opfyldes; en **feltfejl**,
- `rule` – en feltplaceret domæneregel er brudt; en **feltfejl** (en output-/tværgående regel kan i stedet være en
  consumerfejl),
- `missing` – en consumer kræver et tomt canonical felt; altid en **consumerfejl**, aldrig en rød feltfejl og aldrig
  save-blokerende.

Tekniske runtimefejl er ikke inputissues og følger §8.

### 1.1 Konsekvensmatrix (normativ)

Konsekvensen er deterministisk og følger af klassen – ikke af et flag:

| Tilstand | Rød feltmarkering | Blokerer `.eo` globalt | Blokerer afhængig beregning/dokument | Blokerer uafhængig consumer |
|---|---:|---:|---:|---:|
| Ugyldigt format | Ja | Ja | Ja | Nej |
| Range/bounds-fejl på canonical værdi | Ja | Nej | Ja | Nej |
| Feltplaceret domæneregel på canonical værdi | Ja | Nej | Ja | Nej |
| Consumerplaceret domæneregel (`ConsumerIssue` med `reason: 'rule'`) | Nej | Nej | Ja | Nej |
| Tomt felt / `missing` | Nej | Nej | Ja, hvis consumeren kræver feltet | Nej |
| Warning | Nej | Nej | Nej | Nej |

UI- og consumerkonsekvensen er ens for de røde feltfejl; save-sondringen følger rejected/canonical-repræsentationen.
Matrixen må ikke omgås af et `blocksSave`- eller `blocksProjection`-flag.

## 2. Ren afledning og ejerskab

Issues bygges af rene funktioner fra:

- `InputReader`,
- feltets definition/codec,
- domænevalidatorer og snapshots,
- relevante AppSettings.

Der findes ingen central skrivbar `fieldErrors`-bus. Komponenter må ikke sætte/rydde domæneissues
ved mount, effect eller unmount. Samme afsluttede input skal give samme issues uanset route, aktiv tab og mount-strategi.

Issues persisteres hverken i `.eo`, `sessionStorage` eller history. De genafledes efter load, reset og undo/redo.

En projektion bærer sine relevante issues i både `ready`- og `blocked`-grenen. Blockers er en kontekstafhængig
delmængde: samme feltfejl kan gøre én consumer uanvendelig, mens en uafhængig consumer forbliver `ready`.
Beregningsblokering lagres derfor ikke som et flag på issueet, men følger af hvilke refs consumeren faktisk læser.
En flerfeltsprojektion opsamler issues under sine konkrete `FieldRef`-reads. En offentlig sektionsvis issueport og
efterfølgende tekstfiltrering er forbudt; dynamiske rækker enumereres som konkrete refs, før de læses.

`.eo`-save-gaten er strukturel: **ethvert aktivt relevant rejected input blokerer `.eo` globalt**, mens et rødt issue på
schema-gyldigt canonical input ikke blokerer save. `missing` og warnings blokerer heller aldrig `.eo`. Dokument-/
beregningspolicy er dependency-specifik: et relevant `error` (feltfejl eller consumerfejl på et læst felt) blokerer den
konkrete consumer; en warning blokerer aldrig.

Der findes ingen central skrivbar feltfejl-bus: `src/types/fieldErrors`, `useFormFieldErrorReporter`,
`onFieldError` og tabeltrackerne findes ikke, og ingen af dem må genindføres. Den rene issueprojektion er eneste
sandhedskilde.

Bemærk at **navnet** `fieldErrors` ikke er forbudt. Det lever videre som et almindeligt feltnavn i
domænesnapshots (`EetSnapshot.fieldErrors`), hvor det betegner en ren
issueprojektion – ikke en skrivbar kanal. Navnet står derfor bevidst uden for `legacy/forbidden-identifier`s
forbudsliste; der findes ingen allowlist-mekanik at undtage det fra, og forbuddet rammer de konkrete
legacy-symboler (`useFormFieldErrorReporter`, `onFieldError`, `collectPresentFieldErrors`), ikke feltnavnet.

## 3. Feltidentitet og beskeder

Feltidentitet kommer fra `FieldRef`; dynamiske felter bruger typed builders. Frie string keys, label-parsing og
kolonneindeks som identitet er forbudt.

Sondringen mellem `missing` og `format` afgøres af consumeren:

- tom canonical værdi kan være `missing`, hvis consumeren kræver den,
- ikke-tom rejected tekst er `format`.

En udfyldt, rød værdi meldes kun med sin egen konkrete fejl – aldrig også som manglende. `runProjection` giver kun et
`missing`-issue for et tomt felt; et felt med en aktiv feltfejl leverer sin feltfejl. Den præcise årsag vinder også
over den generiske følge længere nede i kæden: en samlet negativ indtægtskilde, en rød eneste indtægtsrække eller et
afvist beløbsudtryk giver den navngivne fejl, ikke tillige «Ingen indkomst i beregningsperioden» eller «mangler».

En korrekt formateret tal-, år- eller ugeværdi, som kan valideres af det persisterede Zod-schema, er canonical. Ligger
den uden for feltets aktive min/max, giver den et afledt `bounds`-issue. Et trecifret årstal er derimod en
`format`-fejl, fordi det ikke opfylder årsfeltets format.

De godkendte beskedskabeloner er:

| Årsag | Kontroltype | Skabelon |
|---|---|---|
| `missing` | Tekst-/talfelt | `Feltet <navn> er ikke udfyldt` |
| `missing` | Dropdown/valg | `<navn> er ikke valgt` |
| `missing` | Toggle/radio | `<navn> er ikke angivet` |
| `format` | Alle | `Der er udfyldt en ugyldig værdi i feltet '<navn>'` |
| `schema` | Alle | `Der er gemt en ugyldig værdi i feltet '<navn>'` |
| `bounds` | Alle | Domænets konkrete intervaltekst med relevante grænser |

Skabelonerne for `schema` og `bounds` produceres af `src/inputCore/catalog/boundsValidators.ts`, som ejer
bounds-validatorerne (`integerBoundsValidator`, `integerStringBoundsValidator`, `percentBoundsValidator`,
`amountBoundsValidator`, `positiveAmountBoundsValidator`, `yearBoundsValidator`, `yearStringBoundsValidator`,
`weekYearBoundsValidator`) og er eneste producent af `reason: 'schema'` – sidstnævnte gennem
`canonicalStringCodecValidator`, som netop IKKE er en bounds-validator. Datofelternes intervaltekster ejes af
`date-contract.md` §Datogrænsernes tekster.

Kontroltype og label kommer fra feltdescriptoren. Et bart `<felt> mangler` er forbudt. `prefixFieldLabel` sætter
feltets navn foran en besked i en oversigt, medmindre beskeden allerede navngiver feltet.

**Citationsform.** Et feltnavn eller andet skærmnavn (valg, fane, bilag, knap), der citeres i en brugervendt besked,
står i enkelte apostroffer – aldrig i «» (`'Vælg overenskomst'`). Beskeden læses i «Fejl og advarsler» UDEN feltet
foran sig, og labels indeholder selv punktummer og bindestreger («Evt. ferie i TAF-perioden»), som ellers løber
sammen med prosaen. `quoteFieldLabel` og `quoteLabelIfMultiWord` ejer formen. Dokumentationen og kodekommentarerne
bruger fortsat «».

**Beskedernes ordvalg.**

- En besked henviser til et felt eller et sted på skærmen med skærmens eget navn. Det fulde navn er udgangspunktet,
  også når feltets tabeloverskrift er forkortet af pladshensyn: Erhvervsevnetabs afgørelsestabel har overskrifterne
  «Kap.dato», «Kap. %» og «Hvis genopt. - tidl. kap.dato», mens descriptorernes labels – og dermed beskederne og det
  tilgængelige navn – er «Kapitaliseringsdato», «Kapitaliseringsprocent» og «Tidligere kapitaliseringsdato». Et kort
  navn må kun bruges i en besked, hvor det fulde navn ville gøre sætningen for lang og tung (fx en formellinje som
  «Grundløn x Kap. % x Erstatningsniveau»).
- En advarsel skal dække hver tilstand, reglen kan brydes i, og et udsagn – også årsagen til en deaktiveret knap –
  skal være sandt i hver tilstand, der kan udløse det.
- En advarsel beskriver tilstanden, ikke en juridisk vurdering: ingen tekst må påstå, at en beregning «ikke er
  lovmæssig». Hvad der kan bruges juridisk, er brugerens vurdering.

### 3.1 Hvor en manglende forudsætning meldes

En `missing`-melding hører hjemme på den flade, hvor oplysningen **bruges** – aldrig på den flade, der blot
bærer feltet.

Begrundelsen er udviklerens afgørelse: et felt kan være forudsætning for én beregning og fuldstændig uden betydning for en
anden. Renteberegning er fx uafhængig af skadelidtes stamdata, og en melding på Stamdata om, at noget «mangler»,
ville derfor være direkte forkert for den bruger, der kun regner renter. Der findes ingen flade, hvor
programmet kan vide, hvad brugeren har tænkt sig at regne – kun de enkelte beregningsflader ved det om sig selv.

Heraf følger:

1. **Stamdata melder aldrig manglende indtastninger.** Ingen `missing`-issues, ingen tomme-felt-markering, ingen
   "Fejl og advarsler"-boks. Tavsheden er tilsigtet.
2. **Forbrugssiden melder dem**, med en henvisning der både navigerer og markerer det felt, der mangler
   (mønsteret «Mangler (angiv i Stamdata)» med `blinkFieldAttention` via feltadressen).
3. **Afgrænsningen er normalt `missing`, ikke en feltfejl.** En værdi, brugeren faktisk har skrevet, og som er
   ugyldig eller bryder en parvis grænse, markeres fortsat dér, hvor den er skrevet – også på en flade, der ellers
   ikke melder noget. Det er brugerens eget input, ikke en forudsætning for en beregning, han måske aldrig laver.
   En consumer må dog spejle en ugyldig forudsætning med samme navigerbare række, når fejlen ellers gør consumerens
   egne afledte regler tavse. Rækken skal bruge den fælles «Ugyldig værdi (ret i Stamdata)»-vej og må aldrig være en
   fri, konkurrerende fejltekst. EET's stamdatadato før ASL-årslønnen er den konkrete anvendelse.
4. **Begge parter i en brudt parvis grænse markeres.** Udvejen er forskellig i hvert
   af de to felter, og hver tekst skal derfor beskrive den rettelse, brugeren kan foretage i netop det felt.

5. **Stamdata-datoreferencen er central og konsekvent.** Når skadestypen er Arbejdsulykke eller ukendt, bruges
   `Skadedato`/`skadedatoen`; ved Erhvervssygdom bruges `Anmeldelsesdato`/`anmeldelsesdatoen`. Den samme
   reference skal bruges i Stamdatas bounds- og datoordensissues samt i de forbrugssider, der omtaler datoen.
   Ved brudt datofølge har dato-feltet og fødselsdato-feltet hver sin besked, og begge beskeder skal vise den
   konkrete modgående dato.

   De to betegnelser ovenfor er de eneste gyldige brugervendte betegnelser for stamdatadatoen. Enhver anden
   stavemåde eller synonym formulering er en fejl og må ikke indføres i labels, tooltips, fejl-, warning- eller
   dokumenttekster. Interne identifikatorer for regler og data er ikke brugerfladetekst, men deres afledte tekst
   skal altid følge denne regel.

   Reglen omfatter også de afledte former og sætningsled: tidspunktet («skadestidspunktet»/«anmeldelsestidspunktet»),
   året («skadesår»/«anmeldelsesår») og udsagnsordet om, hvornår skaden ligger: kun en arbejdsulykke «sker» eller
   «indtræder», en erhvervssygdom er «anmeldt» («Skaden er sket/indtrådt før …»/«Skaden er anmeldt før …», «Da skaden
   er før …»/«Da skaden er anmeldt før …»). Selve ordet «skaden» bevares som fællesbetegnelse for arbejdsulykker og
   erhvervssygdomme («før skaden», «siden skaden»). Alle formerne leveres af `resolveStamdataDatoReference`
   (`src/domain/policies/stamdataCalculations.ts`) og må ikke skrives som tekstliteraler andre steder.
   `skadedatoTerminologyGuard.test.ts` afviser dem i `src/` uden for den kilde (med navngivne, begrundede
   undtagelser), og `dateBoundsStamdataDatoNavn.test.ts` kalder hvert datofelts grænser i en erhvervssygdomssag.

   Et dokument læser datoordet fra sagens egen skadestype (`readStamdataDatoReference`), aldrig fra brevhovedets
   stamdata, som er tomme ved fravalgt brevhoved (`document-output-contract.md` §A10).

6. **En ren indtastningsfane har ingen tekstlig oversigt.** «EET oplysninger» har ingen «Fejl og advarsler»-boks:
   fanen viser kun egne fejl og advarsler som rød eller gul ring med tooltip, og de tekstlige beskrivelser står på
   resultatfanerne, der bruger oplysningerne. Undtagelsen er den navigerbare stamdata-række i pkt. 3.

## 4. Prioritet og visning

Hvis flere issues rammer samme felt, vælger en central deterministisk resolver højst ét aktivt feltissue.
Prioriteten er `compareFieldIssues` (`src/inputCore/inputIssue.ts`) og følger denne rækkefølge:

1. **`format`** vinder altid. En afvist råtekst må aldrig skjules af en regel om den canonical værdi – fx skal en
   delvist indtastet dato fortsat vise `Fejl i indtastning`.
2. **`priority: 'context'`** vinder derefter. Den bruges kun af en feltplaceret regel, der afgør, at feltets
   canonical værdi ikke er meningsfuld i den valgte kontekst, fx kapitaliseringsdato ved en midlertidig afgørelse
   eller tidligere kapitaliseringsdato uden en ny kapitalisering.
3. Den almindelige rangorden `format` → `bounds` → `rule` → `schema` gælder for issues uden en kontekstprioritet;
   fordi `format` allerede er absolut første prioritet, betyder dette for øvrige issues `bounds` → `rule` → `schema`.
4. **`code`** leksikografisk.
5. **`message`** leksikografisk.

Komponentrækkefølge eller seneste reporter må aldrig påvirke den.

Et `context`-issue gør ikke en schema-repræsenterbar canonical værdi rejected. InputReaderen bevarer derfor værdien,
så et skift mellem synlige afgørelsestyper ikke sletter brugerinput; den domæneprojektion, der ejer kontekstreglen,
viser issuet og blokerer sin egen afhængighed.

**Hverken `source` eller `severity` indgår.** Der findes ingen `source`-dimension – §11 forbyder source-registre –
og `severity` er på et `FieldIssue`/`ConsumerIssue` den ENESTE literal `'error'`: et kerneissue er per definition
blokerende, og advarsler dannes i domænernes egne typer (`EetIssue.severity`, `EoRowStatus`,
`IntegrityIssue.severity`). En feltbundet domæneadvarsel repræsenteres særskilt som `FieldWarning`
(`src/inputCore/fieldWarning.ts`): den binder literal `warning` og en ikke-tom tooltipbesked sammen, men er
ikke et `InputIssue` og påvirker ingen gate. Et felt, der kun kan have én fejl, kan ikke sortere noget. En
prioritetsregel, der nævnte de to, ville beskrive dimensioner, modellen ikke har, og kunne læses som en
invitation til at genindføre dem.

Ugyldigt input vises med rød kant og tooltip ved hover. En `FieldWarning` vises med gul kant og sin bundne
tooltip; rød fejl har altid visuel forrang. En gul kant uden en ikke-tom tooltipbesked må ikke kunne renderes.
Et valgfelts tooltip skjules, mens dets liste er åben, så beskeden aldrig dækker de muligheder, der kan rette forholdet.
Ingen inline-valideringstekst vises under feltet. Range- og
datotooltips skal vise konkrete grænser. Hvis `min > max`, forklarer tooltippen, at ingen gyldige værdier findes, viser
begge grænser og navngiver de brugervendte input, der skabte dem.

**«Fejl i indtastning» vs. «Indtastning mangler» – programmets generelle princip.**
Skelnen er den samme overalt, hvor programmet forklarer en blokering, og den følger brugerens tilstand – ikke
den flade, der forklarer:

- **«Fejl i indtastning»** bruges, når der ER indtastet noget, men indtastningen er forkert, altså dér hvor
  feltet får rød ring. Det gælder uanset om årsagen er formatet eller en overskredet grænse.
- **«Indtastning mangler»** bruges, når en indtastning mangler.

Princippet gælder feltets eget tooltip (`FIELD_ISSUE_GENERIC_TOOLTIP`, tabellen nedenfor), enhver deaktiveret
handlingsknap (`ACTION_BLOCKED_*` i `src/components/inputs/actionGate.ts`) og enhver deaktiveret
downloadknap (`DOWNLOAD_BLOCKED_*`). De tre flader deler konstanterne frem for at kopiere dem.

Konsekvensen for en gate er, at klassen skal **udledes af de data, der kender svaret** – ikke hardkodes for
en betingelse, der dækker begge tilstande. `document-output-contract.md` §A5.1 ejer den regel, dens
årsagsform→klasse-tabel og dens håndhævelse.

**Tooltip vs. "Fejl og advarsler".** De to flader viser IKKE nødvendigvis samme tekst.
Boksen viser altid den fulde besked. Tooltippet afhænger af `reason` og en eventuel maskinlæsbar codec-detalje,
og `resolveFieldIssueTooltip` (`src/inputCore/inputIssue.ts`) er det ENE sted, valget træffes:

| `reason` | Tooltip |
|---|---|
| `bounds`, `rule` | den fulde besked, ordret |
| `format` med `detail.tooltip` | den konkrete codec-leverede tooltip |
| øvrige (`format`, `schema`) | den generiske `FIELD_ISSUE_GENERIC_TOOLTIP` = `Fejl i indtastning` |

Tabellen er en **allowlist**: `REASONS_WITH_SPECIFIC_TOOLTIP` rummer præcis `bounds` og `rule`, og en
`format`-detalje må kun levere feltets konkrete rettelsesvej gennem den strukturerede `tooltip`-nøgle. Enhver
anden eller ukendt årsag falder i den generiske gren. Det er den sikre default: en ukendt årsag lækker ikke en
uegnet tekst til tooltippet.

Har en `format`-afvisning en konkret tekst (`detail.tooltip`, eller datofeltets tekst udledt af `dateBounds`), er
den tekst også issuets fulde **besked**, så boksen og tooltippet siger det samme (for uger fx «Uge skal være mellem
1 og 52 i 2017»). Kun en afvisning uden konkret tekst får den generiske besked med feltnavnet.

**Tabellen ovenfor gælder feltets eget tooltip. Download-knappens tooltip følger en særskilt regel,**
fordi en downloadknap kan være blokeret af flere uafhængige input på én gang:

> En download-tooltip citerer kun en konkret besked, når gate-producenten eksplicit har angivet **præcis én**
> blokerende årsag med scope `field` eller `row` – inkl. feltets issue eller en stabil rækkeidentitet. Er
> årsagen aggregat-, multi-felt-, multi-række-, system- eller uklassificeret, bruges klasseteksten for
> årsagens `kind`.

Kravet er et **typekrav på producenten** (`DocumentBlockingCause` i `document/layout/documentGateTypes.ts`),
ikke en slutning fra beskedtekst eller fra issue-listens længde. Længden kan ikke bruges: `runProjection`
dedupper på `kind:code`, `require` registrerer ét `missing`-issue pr. tomt felt, og `buildFieldIssueSet`
beholder højst ét issue pr. feltadresse – så listens længde måler hverken antal felter eller antal årsager.

Begrundelsen er igen informationsværdi: en tooltip på "Download samlet oversigt", der citerer én tilfældig
rækkes datogrænse, får brugeren til at tro, det er den eneste fejl. De røde felter bærer selv deres konkrete
grænser, og klasseteksten sender brugeren derhen uden at love, at der kun er én. For et enkeltfeltsdokument er
den konkrete grænse derimod hele pointen og bevares.

Se `document-output-contract.md` §A5.1 for de fire klasser og deres prioritet.

Begrundelsen er informationsværdi, ikke længde: `bounds`/`rule` fortæller HVAD der er galt ("skal være mellem 0
og 100", "skal ligge efter skadedatoen"), og det er den eneste brugbare del i et tooltip. `format`/`schema`
tilføjer derimod kun feltets eget navn, som allerede står ved markøren. Skallerne
(`StyledTextFieldBase` m.fl.) modtager kun `error: boolean` + `helperText`/`tooltipText` og må derfor ALDRIG
udlede klassen af beskedteksten. Den visuelt skjulte a11y-tekst er fortsat den FULDE besked – en
skærmlæserbruger kan ikke se feltet, forkortelsen bygger på.

En feltbundet regel, der afhænger af ét felts værdi plus ét valg, vises ved feltet med samme tekst som i «Fejl og
advarsler». Teksten hentes ét sted, så de to kanaler ikke kan drive fra hinanden.

Linjer, der melder en mangel eller en fejl, tones aldrig ned, så netop de ikke overses; fejllinjer er røde via
`row--text-error`.

Fejloversigter må gruppere alle relevante issues, men må ikke gætte fra beskedtekst. Links skal bruge issueets
strukturelle fokusmål. Hver aktiv EO-fejl eller -advarsel med et navigationslink skal derfor have et eksplicit mål,
før den når UI'et: en kanonisk feltadresse, når ét konkret input ejer årsagen, eller et bevidst rækkeanker, når
årsagen er afledt af flere input. Et manglende mål er en invariantfejl i rækkeaggregeringen; UI'et må aldrig selv
falde tilbage til en grovere sektion eller contentbox. Henvises til en anden side, er kun sidens navn klikbart.

**En besked-boks findes kun MED indhold (normativ).** En fejl-/meddelelsesboks må aldrig være synlig uden en
læsbar besked. En boks med overskrift og tom brødtekst er værre end ingen boks: den påstår en fejl, den ikke kan
navngive, og brugeren har intet at handle på.

Tilstedeværelse afgøres derfor af typen, ikke af truthiness. Boksens indhold er en `PageMessage`
(`src/components/layout/pageMessage.ts`) – en diskrimineret union, hvor fravær er den eksplicitte variant
`NO_MESSAGE`, og hvor `pageMessage()` normaliserer `null`/`undefined`/tom/whitespace til netop den. En
tilstedeværende variant bærer altid ikke-tom, trimmet tekst.

- Render KUN gennem `PageMessageBox` (selvstændig boks med overskrift) eller `PageMessageRow` (linje i en
  eksisterende `ContentBox`) – begge i `src/components/layout/PageMessageBox.tsx`. De ejer værnet –
  `hasPageMessage` – så en side ikke håndruller sit eget.
- Et `??`-fallback på et besked-felt skal have besked-typen. Viewmodeller pinder deres besked-felter med
  `withPageMessages<'…'>()`, så en forkert typet værdi bliver en compile-fejl frem for en tom boks.
- Flere kilder til samme boks prioriteres med `firstPageMessage(...)`, ikke med `??`: `'' ?? b` giver `''`.

Truthiness er ikke et værn: `?? []` på et `string | null`-felt giver et tomt array, som er truthy og lovligt
renderer til ingenting, så et håndrullet `if (!fejl)` lader en tom boks stå. Hverken `??`, en infereret
viewmodel-returtype eller truthiness-værnet kan se fejlen alene. Grænsen håndhæves af
`ui/message-box-guarded-by-page-message` i AST-manifestet.

### 4.1 Sammenlægning af issues

- Identiske issues tælles én gang: EO-validatoren dedupliserer issues med samme `path`, besked og severity
  (`deduplicateValidationErrors`), også når to uafhængige valideringslag finder samme fejl. Forskellige årsager
  bevares.
- Skyldes flere fejl samme grundlæggende problem (fx samme manglende reguleringssats fra både satskravene og
  lønreguleringen), bærer de samme besked og vises som én linje. Fejl med forskellig årsag vises hver for sig.
- Ens linjer på forskellige rækker foldes kun ved en eksplicit gruppe (§9). Uden den får hver række sin linje og sit
  fokusmål.

## 5. Konsekvens for save, beregning og dokumenter

- En projektion kalder ikke beregningsmotoren, hvis et afhængigt issue gør input uanvendeligt.
- `.eo`-save blokeres af **ethvert aktivt relevant rejected input** i sagen. Canonical værdier med afledte røde
  range-/bounds-/rule-issues kan gemmes; `missing` og warnings blokerer heller aldrig save.
- Ethvert dokumentrelevant issue med `severity: 'error'` blokerer dokument-output, også `bounds`.
- Dokumentknappen er både visuelt og funktionelt disabled på den senest afsluttede blokerede revision.
- En åben draft ændrer ikke issues eller gate; settle skifter input og afledte issues atomisk til en ny revision.

Dokumentafhængighed udledes af dokumentdefinitionens feltdependencies. Et issue bærer ikke et manuelt global/sektion/
row-scope, der kan drifte fra datarelationen.

## 6. Fejloversigter

Fejloversigter («Fejl og advarsler» og tilsvarende bokse) modtager færdige issue-projektioner. De må:

- vise aktivt issue pr. felt,
- vise alle issues grupperet efter severity/reason,
- tilføje domænenær, målrettet tekst og parent-child-suppression.

De må ikke genvalidere rå sektioner, læse komponentlokal fejlstate eller vedligeholde en parallel issue-store.

## 7. `BugReportButton`

`BugReportButton` er kun til systemtekniske runtimefejl.

Tilladte placeringer:

- `ErrorFallback`,
- `DevtoolsIssueNotice`,
- fil-load-preflight som betinget ekstra handling ved en faktisk teknisk loadfejl.

Forbudte placeringer:

- normale input-, beregnings- og resultatvisninger,
- normale validerings- eller downloadblokeringer,
- download-fejldialoger.

Snapshot-issues må vise en neutral systemfejlrække, men ikke en inline `BugReportButton`. Rapportering går gennem det
centrale devtools-/systemissue-flow.

## 8. Systemtekniske runtimefejl

Uventede fejl efter en godkendt projektion, fx generatorfejl, routes gennem `reportSystemIssue(...)` og skal mindst
bære:

- schemaVersion,
- stabil kind/code og severity,
- kort dansk `userMessage`,
- teknisk area/context/route,
- UTC-timestamp,
- revision, når en revisionsbundet operation findes,
- nødvendig, sanitiseret evidence/diagnostics.

Persondata må ikke lægges i payloads. `console.error` bruges kun til reelle systemfejl og driver devtools-monitoren;
normal drift er console-tavs.

En normal browserbegrænsning (fx en afvist eller annulleret filvælger eller en manglende valgfri browserfunktion),
brugerens eget filvalg (fx et filnavn uden `.eo` ved Gem, `persistence-contract.md` §5) eller en valgfri, tom
sagsdel (fx Gem med tomme Stamdata) er aldrig en systemfejl og må ikke nå den tekniske fejlalarm. Reelle skrive- og
integritetsfejl er det fortsat.

Den lokale log (`src/utils/logStorage.ts`) gemmer kun fejl og advarsler i IndexedDB, højst 1.000 poster (de ældste
slettes først) og højst 30 dage. Filnavne hashes, før de logges. En fejl i logpersistensen bliver aldrig selv en
runtimefejl.

Dokumentgeneratorfejl er systemfejl: ingen fil downloades, ingen normal valideringsdialog oprettes, og brugeren får
ikke en `BugReportButton` i downloadflowet. Alle forhold, som kan forklares som input-/domæneissues, skal allerede have
disabled knappen og stoppet preflight.

## 9. Fejl og advarsler på Beregning

EO's række-evalueringsmotor og issue-katalog er de domænenære kilder til fejl/advarsler på Beregning-fanen. De må ikke
redefinere den tværgående dokumentgate. Arkitekturen bag står i `docs/architecture/eo-row-evaluation-architecture.md`.

Regler:

1. Hver EO-fejl/advarsel er kort, specifik og læsbar uden feltet foran sig.
2. Navigation bruger strukturelt felt-/cellemål og sætter både route og inputfane ved links ud af EO. Linket blinker
   netop det felt eller den celle, brugeren skal ændre.
3. Parent-child-suppression følger en deterministisk dependency-graf, ikke beskedordlyd.
4. Fokusfelt i perioder kommer fra strukturelt hint, ikke heuristik over dansk tekst.
5. Manglende datoer er forventelige inputissues, ikke runtimefejl.
6. CSV-udtrækket af dagsgrundlaget ved delvis beregning følger `eo-snapshot-contract.md` §6.2.
7. Når `Varige mén-afgørelse`, `Midlertidigt EET-afgørelse` eller `Endeligt EET-afgørelse` er `Ja`, er en helt
   manglende nødvendig afgørelses-/virkningsdato en gul, ikke-blokerende komplethedsadvarsel i "Fejl og advarsler".
   Den efterlader datofelterne uden rød markering og må ikke blokere dokumenter. En faktisk `FieldIssue` på et af
   de samme datofelter har altid forrang som rød fejl; den må aldrig maskeres som en manglende-dato-advarsel.
8. **Én linje pr. række.** En tabelrække med fejl eller advarsler giver højst én linje, som melder alle rækkens
   problemer på én gang og linker til den første berørte celle. Linjen navngiver rækken ved dens indhold – fx
   «Ydelsen Sygedagpenge 01-01-2024 - 31-01-2024» – eller ved dens nummer («Ydelsesrække 3»), når det, der skulle
   navngive den, selv er rødt eller mangler. En rød celle meldes med sin egen tekst, aldrig som «ikke angivet».
9. **Én linje pr. problem.** Samme felt giver aldrig to linjer, og ringen sidder på det felt, brugeren skal ændre. Ens
   linjer foldes kun, når rækkemodellen angiver `summaryDeduplicationGroup` – fx overlap i samme tabel, hvor hver række
   bærer en rød celle med modpartens periode. Ens fejl på forskellige felter eller ansættelsesforhold får hver sin
   linje.
10. **Ansættelsesforhold.** Et unavngivet ansættelsesforhold hedder «Ansættelsesforhold N» (positionen) overalt, og
    to ens navne skelnes med kortets overskrift (`resolveAnsaettelsesforholdNavn`). Med flere kort navngiver linkets
    tekst kortet («Ansættelsesforhold 2»); med ét kort hedder linket «Lønindkomst». Kortnavnet sættes aldrig foran
    beskeden. Et rødt felt på kortet giver sin egen linje med feltnavn og link.
11. **Ordvalg.** Korte former er tilladt, hvor pladsen kræver det: «EO-perioden» bruges i «Fejl og advarsler»,
    bilagsvalg og tooltips, mens feltnavne og dokumentet siger «erstatningsperioden»; «SFGG» kan stå for
    sygeferiegodtgørelse.
12. Blokerer en fejl i oversigten et dokument, siger knappens tooltip «Opgørelse kan ikke hentes, når der er fejl
    ovenfor»; TAF-dokumenternes knapper nævner deres eget dokument (`document-output-contract.md` §A5.1).

`fail_closed` med `schema_guard` eller `invariant_guard` vises som en neutral blokerende række uden
`BugReportButton`. `runtime_exception` rapporteres gennem systemissue-flowet og må højst give samme neutrale inline
række. Den interne invariante fejl `taf_per_year:afrunding_over_100` må både vises som systemfejlrække på Beregning og
rapporteres til devtools-monitoren; knappen til fejlrapportering findes kun i `DevtoolsIssueNotice`.

### 9.1 Sammendraget på Beregning

Sammendraget nævner alle tre krav og viser hvilke ydelser og perioder der indgår – aldrig beløb
(`eo-snapshot-contract.md` §8 pkt. 4). Svie/smerte, TAF og øvrige krav bruger samme ord for samme tilstand
(`eoBeregningSummaryTexts.ts`):

| Tilstand | Tekst |
|---|---|
| Kravet står på «Nej» | «Ikke rejst» |
| Kravet står på «Skjul» | «Ikke rejst (skjult)» |
| Svie/smerte: maksimum angivet som nået | «Maksimum nået i tidligere opgørelse» |
| Rejst, men ingen perioder | «Ingen perioder angivet» |
| Rejst, men alle perioder uden for EO-perioden | «Ingen periode i EO-perioden» |
| En række har en fejl, også kun en afvist dato | «Fejl» |
| Øvrige krav | «N poster»/«1 post» (antal, ikke beløb), «Ingen poster angivet» eller «Fejl» |

Er beregningen spærret af en fejl andetsteds, viser sammendraget fortsat de indtastede TAF-perioder med motorens
klipning, så det ikke skriver «Ingen perioder angivet» om en sag med perioder.

## 10. Tidsstempler og tidszone

Systemlogs gemmer canonical instants som UTC ISO 8601 via `getTimestamp()`. Alt tidsoutput, der vises til bruger eller
udvikleren, formateres i `Europe/Copenhagen` via de kanoniske dato-/tidshelpers. Dette omfatter fejlrapport, devtools-
notice og rapportfilnavne.

## 11. Ingen reporter-/store-model

Issues afledes rent fra `InputReader`, feltdescriptors og domænevalidatorer;
der findes ingen skrivbar feltfejl-bus, ingen source-registre, ingen cleanup-effects, ingen syntetiske
`invalid-draft`-entries og ingen mount-afhængige dokumentgates. Genindfør dem ikke.

**EO følger samme model uden en domænelokal issuealgebra.** Readerprojektionen filtrerer det kanoniske
`FieldIssueSet` på sektion, og række-, snapshot- og downloadlaget modtager de samme strukturelle
`FieldIssue`-adresser. Top-level felter slås op ved deres faktiske adresse; nested løncelleissues beholder
deres entity-sti. Der konstrueres ingen feltnøgle-map eller syntetisk `${id}:loenindkomst`-issue.

Følgende slettede navne er derfor forbudt som identifiers (`legacy/forbidden-identifier`):
`EoInputIssueSource`, `EoFieldIssuesBySource`, `collectPresentFieldErrors`, `blocksSave`.
