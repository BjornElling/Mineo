# EET – Fejlkatalog

Fejl og advarsler i «Fejl og advarsler»-boksen på Erhvervsevnetabs resultatfaner. Normative regler for
blokering, feltfejl og fanernes afhængigheder står i `src/contracts/eet-snapshot-contract.md` og
`src/contracts/error-contract.md`; dette katalog beskriver de enkelte issues.

**Forkortelser:** F2 = Løbende ydelser, F3 = Kapitalisering, F4 = EET efter EAL, F5 = Differencekrav.
**Type:** F = fejl (rødt ikon, blokerer fanens beregning og download), A = advarsel (gult ikon, blokerer ikke).

---

## 1. Principper

- **Teksterne er ordrette.** Beskederne vises, som motoren skriver dem; de fleste har intet afsluttende punktum.
  `{Skadedato|Anmeldelsesdato}` følger skadestypen (`resolveStamdataDatoReference`).
- **Differencekravet samler de øvrige faner.** F5 kører F2 (til og med dagen før beregningsdatoen), F3 og F4 på
  afgørelser med virkning på eller før beregningsdatoen og viser deres issues. Kolonnen «Faner» nævner derfor kun F5,
  hvor F5 afviger. Undtaget fra samlingen er:
  - `no-endelig-afgoerelser` og `warn-ingen-kap-input` – differencekravet kan opgøres uden kapitalisering;
  - `asl-afgoerelser-empty` og `warn-dato-after-beregningsdato` fra underberegningerne, som F5 i stedet udleder af
    hele afgørelsestabellen;
  - `eal-aarsloen-missing`, når `aarsloen-missing` er aktiv – differencekravet kræver ASL-årslønnen;
  - `eet-pct-missing`, når afgørelsestabellen er tom, en række mangler sin EET %, eller en række har en EET %.
- **Advarsler kræver en beregning.** F2's og F4's advarsler og `warn-kap-pct-under-15` dannes først, når fanens
  fejl er væk. Derfor vises fx `warn-eal-aarsloen-empty-for-2024-07-01` aldrig sammen med en manglende årsløn.
- **Link.** Hver linje fører til sektionen i tabellernes overskrift (`resolveEetIssueNavigation`). Har issuet ét
  ansvarligt felt, en celle eller en række, følger den med som fokusmål og blinkmarkeres
  (`resolveEetIssueFocusTarget`); ellers blinkmarkeres sektionen.
- **Dubletter** samles på id, alvor og tekst; et afsluttende punktum tæller ikke (`dedupeIssuesByIdentity`).

---

## 2. Stamdata → Skadelidte

| ID | Type | Tekst | Faner | Betingelse |
|---|---|---|---|---|
| `skadedato-missing` | F | «{Skadedato\|Anmeldelsesdato} er ikke udfyldt» | F2, F3, F4 | Stamdatas skade-/anmeldelsesdato er tom. |
| `skadelidte-fodselsdato-missing` | F | «Fødselsdato er ikke udfyldt» | F2, F3, F4 | Fødselsdatoen er tom. |
| `alder-unresolved` | F | «Alder på {skadestidspunkt\|anmeldelsestidspunkt} kan ikke beregnes» | F4 | Begge datoer er udfyldt, men alderen kan ikke beregnes. Opstår ikke ved en manglende dato, fordi fanen da stopper før. |
| `stamdata-date-order:skadedato` | F | «Der er angivet en {skadedato\|anmeldelsesdato} før skadelidtes fødselsdato ({dato})» | alle | Skade-/anmeldelsesdatoen ligger før fødselsdatoen. |
| `stamdata-date-order:skadelidteFodselsdato` | F | «Fødselsdatoen ligger efter den angivne {skadedato\|anmeldelsesdato} ({dato})» | alle | Samme regel, ved fødselsdatofeltet. |

---

## 3. EET oplysninger → Grundlæggende oplysninger

| ID | Type | Tekst | Faner | Betingelse |
|---|---|---|---|---|
| `beregningsdato-missing` | F | «Beregningsdato er ikke udfyldt» | F2, F4 | Beregningsdatoen er tom. F3 læser den ikke. I EO-importen er TAF-slutdatoen opgørelsesdato, så fejlen opstår aldrig dér (`eo-snapshot-contract.md` §13). |
| `beregningsdato-invalid` | F | «Beregningsdato er ugyldig.» | F5 | Dagen før beregningsdatoen kan ikke beregnes. |
| `differencekrav-beregningsgrundlag-missing` | F | «Differencekravet kan ikke beregnes, fordi beregningsgrundlaget er ufuldstændigt.» | F5 | Reserve: en forudsætning (EAL-beregning, beregningsdato, skadedato, fødselsdato) mangler, uden at nogen anden fejl er meldt. |
| `missing-koen` | F | «Køn skal angives, når kapitaliseringen sker før 1. marts 2015» | F3, F5 | F3: en kapitalisering slås op i en kønsopdelt tabel (faktordato før 1. marts 2015), og særfaktoren bruges ikke direkte. F5: proformakapitaliseringen eller mer-erstatningen kræver en kønsopdelt tabel. Særfaktoren ved ≤ 2 år til folkepension er kønsneutral og kræver ikke køn. |
| `eet-max-missing` | F | «Maksimum for erhvervsevnetab mangler for år {år}» | F4 | Reserve: satsdata mangler `erhvervsevnetabEalMax` for beregningsåret. Kan ikke nås fra brugerfladen, fordi beregningsdatoen ligger mellem skadedatoen (tidligst 2005) og sidste år med fuld EET-datadækning (`eetYearBounds`). |
| `warn-beregningsdato-foer-skadedato` | A | «Beregningsdatoen ligger før {skadedatoen\|anmeldelsesdatoen}. Kravet opreguleres ikke – kontrollér datoerne» | F4 | Reserve: beregningsdatoen ligger før skadedatoen; kravet beregnes uden opregulering. Kan ikke nås fra brugerfladen, fordi en beregningsdato før skadedatoen er en rød feltfejl, der blokerer F4, før motoren kaldes. |
| `warn-dato-after-beregningsdato` | A | «En eller flere datoer i ASL-afgørelserne ligger efter beregningsdatoen ({dato}).» | F2, F5 | En afgørelsesdato, virkningsdato eller udfyldt kapitaliseringsdato ligger efter beregningsdatoen. De berørte datoceller får hver sin gule feltadvarsel. Undertrykkes i EO-importen (`eo-snapshot-contract.md` §13). |

### Proformakapitalisering af rest-EET (fradrag 3)

Opstår kun på F5, når rest-EET proformakapitaliseres på beregningsdatoen – også ved ≤ 2 år til folkepension, hvor
særfaktoren bruges.

| ID | Tekst | Betingelse |
|---|---|---|
| `proforma-kapitaliseringsbekendtgoerelse-missing` | «Der findes ingen gyldig kapitaliseringsbekendtgørelse for beregningsdatoen {dato}.» / «Kapitaliseringsdata mangler for {id}.» | Ingen bekendtgørelse eller dens data for skadedato × beregningsdato. |
| `proforma-kapitaliseringstabel-missing` | «Ingen kapitaliseringstabel matcher {skadedatoen\|anmeldelsesdatoen} og fødselsdato på beregningsdatoen» / «Ingen kapitaliseringsfaktorer for tabel {tabel}.» | Intet tabelvalg, eller tabellen har ingen faktorer. |
| `proforma-kapitaliseringsalder-under-minimum` | «Ingen kapitaliseringsfaktor for alder ({år} år, {mdr} mdr.) – tabellen starter ved {min} år.» | Alderen ligger under tabellens første alder. |
| `proforma-kapitaliseringsfaktor-unresolved` | Varierer, fx «Alder kan ikke beregnes på beregningsdatoen» eller «Særfaktor mangler for proformakapitalisering under 2 år til folkepension» | Faktoren kan ikke bestemmes. |

Alle er fejl.

---

## 4. EET oplysninger → Arbejdsskadesikringsloven

### Årsløn og satser

| ID | Type | Tekst | Faner | Betingelse |
|---|---|---|---|---|
| `aarsloen-missing` | F | «Skadelidtes årsløn (efter ASL) er ikke udfyldt» | F2, F3 | ASL-årslønnen er tom. |
| `aarsloen-zero` | F | «Skadelidtes årsløn (efter ASL) skal være større end 0 kr» | F2, F3, F4 | ASL-årslønnen er 0 eller negativ. På F4 kun, når EAL-årslønnen er tom, så ASL-årslønnen bruges. |
| `aarsloen-max-missing` | F | «ASL-maks-sats mangler for år {år} (satser findes kun for {fra}–{til}).» | F2, F3 | Satsdata mangler ASL-maksimum for skadesåret. |
| `aarsloen-over-max` | F | «Skadelidtes årsløn (efter ASL) kan ikke overstige maks årslønnen i {skadesåret\|anmeldelsesåret} ({beløb} kr.)» | F2, F3 | Kun ved et direkte motorkald; den normale vej viser samme regel som feltfejl på årslønnen. |
| `reguleringssats-missing` | F | «Reguleringssats mangler for år {år}» | F3, F4 | F3 og F5's proforma: ASL-reguleringssatsen for kapitaliseringsåret mangler. F4: EAL-reguleringssatsen mangler for et eller flere år (årene listes). |
| `reguleringssats-missing-{år}` | F | «Reguleringssats mangler for år {år}» | F2 | ASL-reguleringssatsen for et satsår mangler; ét issue pr. år. F5's rest-EET bruger `reguleringssats-missing-2024`. |
| `warn-asl-aarsloen-is-max` | A | «Skadelidtes årsløn efter EAL skal udfyldes med den fulde årsløn – ikke maks. årslønnen efter ASL» | F4 | EAL-årslønnen er tom, og ASL-årslønnen er præcis skadesårets maksimum. |

### Afgørelsestabellen

| ID | Type | Tekst | Faner | Betingelse |
|---|---|---|---|---|
| `asl-afgoerelser-empty` | F | «Ingen ASL-afgørelser er indtastet» | F2, F3, F5 | F2/F3: alle rækker er tomme. F5: ingen påbegyndt række kan beregnes, og ingen række har sin egen mangel (fx en række med kun en procent). |
| `no-asl-afgoerelser-known-at-beregningsdato` | F | «Der er ingen ASL-afgørelser med virkningsdato på eller før beregningsdatoen» | F5 | Alle beregnelige afgørelser har virkning efter beregningsdatoen. |
| `no-endelig-afgoerelser` | F | «Ingen endelig eller delvist endelig afgørelser indtastet» | F3 | Der er afgørelser med EET %, men ingen påbegyndt række er endelig eller delvist endelig. |
| `missing-afgoerelsesdato` | F | «Der er en afgørelse uden afgørelsesdato» | F2, F3 | En påbegyndt række mangler afgørelsesdato. |
| `missing-eet-pct` | F | «Der er en afgørelse uden EET %» | F2, F3, F4 | En påbegyndt række mangler EET % (tom eller 0). F4 bruger den i stedet for `eet-pct-missing`, når den manglende procent skyldes rækken. |
| `missing-afgoerelseType` | F | «Der er en afgørelse uden afgørelsestype» | F2, F3 | En påbegyndt række mangler type. |
| `invalid-eet-pct` | F | Feltreglens besked, fx «EET % skal være deleligt med 5.» | F2, F3 | En påbegyndt række har en EET % uden for 0–100, med decimaler eller ikke delelig med 5. |
| `invalid-afgoerelse-type` | F | «En afgørelse har en ukendt afgørelsestype og kan derfor ikke beregnes sikkert.» | F2 | Kun ved et direkte motorkald; formularen afviser værdien tidligere. |
| `asl-identiske-afgoerelser` | F | «Der er angivet to identiske afgørelser med samme afgørelsesdato og virkningsdato» | F2, F4 | To rækker har samme afgørelsesdato og virkningsdato; typen indgår ikke. F4 kun, når EET % efter EAL er tom eller 0. Begge rækker er desuden røde (`eet-snapshot-contract.md` §4). |
| `asl-selected-eet-pct-invalid` | F | Feltreglens besked, fx «EET % skal være deleligt med 5.» | F4 | Den ASL-afgørelse, F4 vælger, har en ugyldig EET %. |
| `warn-asl-eet-under-15` | A | «Der kan ikke tilkendes erhvervsevnetab under 15 %» | F2, F4 | F2: en afgørelse har EET % under 15. F4: EET % efter EAL er tom, og den valgte ASL-procent er under 15. |
| `warn-invalid-eet-pct-after-2024-07-01` | A | «Erhvervsevnetab fastsættes i trin af 10 % for skader fra 1. juli 2024 (indtastet {x} %).» | F2 | Skadedato fra 1. juli 2024, og en afgørelse har EET % over 15, der ikke er delelig med 10. Gul, så en teoretisk beregning er mulig. |
| `warn-non-endelig-after-endelig` | A | «Der er angivet en {midlertidig\|delvist endelig\|midlertidig og delvist endelig} afgørelse efter en endelig afgørelse.» | F2, F4 | En midlertidig eller delvist endelig afgørelse har senere afgørelsesdato end en endelig – eller samme afgørelsesdato og senere virkningsdato. F4 kun, når procenten hentes fra afgørelsestabellen. |

### Kapitalisering

| ID | Type | Tekst | Faner | Betingelse |
|---|---|---|---|---|
| `endelig-under-50-missing-kapitalisering` | F | «Endelig afgørelse under 50 % mangler oplysninger om kapitalisering» | F3 | En endelig afgørelse under 50 % har hverken kapitaliseringsdato eller -procent. Ikke ved tvungen kapitalisering efter toårsreglen (der gælder `missing-kap-dato`/`missing-kap-pct`) og ikke ved skader før 1. juli 2007 i toårsvinduet, hvor der ikke kapitaliseres. F2 beregner løbende ydelser uden kapitaliseringen og melder den ikke. |
| `delvist-endelig-missing-kapitalisering` | F | «Der er angivet en delvist endelig afgørelse uden kapitalisering» | F2, F3 | En delvist endelig afgørelse har hverken kapitaliseringsdato eller -procent. |
| `kap-dato-without-kap-pct` | F | «Der er indtastet kapitaliseringsdato men ikke -procent» | F2, F3 | En endelig eller delvist endelig række har kapitaliseringsdato uden procent (ikke ved tvungen kapitalisering). |
| `kap-pct-without-kap-dato` | F | «Der er indtastet kapitaliseringsprocent men ikke -dato» | F2, F3 | Omvendt. |
| `missing-kap-dato` / `missing-kap-pct` | F | Ved tvungen kapitalisering: «Angiv afgørelsesdatoen eller en senere dato som kapitaliseringsdato: …» / «Angiv hele det resterende EET % som kapitaliseringsprocent: …». Ellers: «Der mangler indtastning af kapitaliseringsdato.» / «… kapitaliseringsprocent.» | F2, F3 samt EO-import (tvungen); F3 (ellers) | Tvungen kapitalisering efter toårsreglen mangler et felt; tomme felter får ingen rød ring. Ellers på F3: der er kapitaliseringsinput, men ingen række giver en hel kapitalisering, og ingen mere præcis fejl er aktiv. |
| `invalid-kap-dato` | F | Feltreglens besked, fx «Kapitaliseringsdato er før virkningsdato.» | F2, F3 samt EO-import | En udfyldt kapitaliseringsdato bryder tabellens feltregel. Motoren afviser værdien frem for at regne bag den røde celle. |
| `invalid-kap-pct` | F | Feltreglens besked, fx «Kapitaliseringsprocent kan ikke overstige 50 % (inkl. tidligere kapitaliseringsprocenter).» | F2, F3 samt EO-import | En udfyldt kapitaliseringsprocent bryder tabellens feltregel (0, decimaler, ikke delelig med 5, afgørelsestypens grænser, ikke hele resten ved tvungen kapitalisering). |
| `virkningsdato-after-tidlkap-dato` | F | «Ved genoptagelse af en tidligere afgørelse skal den oprindelige virkningsdato angives» | F2, F3 | Tidligere kapitaliseringsdato er udfyldt, og virkningsdatoen ligger efter den. |
| `kap-dato-not-after-tidlkap-dato` | F | «Ved genoptagne afgørelser skal den nye kapitaliseringsdato angives» | F2, F3 | Kapitaliseringsdatoen ligger på eller før den tidligere kapitaliseringsdato. |
| `kap-dato-after-later-forced-kapitalisering` | F | «Kapitaliseringsdatoen skal være senest {dato}, hvor en senere endelig afgørelse kapitaliserer hele det resterende erhvervsevnetab.» | F2, F3 | En tidligere afgørelses delkapitalisering ligger efter en senere endelig afgørelses tvungne fuldkapitalisering. Samme afgørelsesdag ordnes efter virkningsdato; en kapitalisering på eller før fuldkapitaliseringens dato er tilladt. Cellen er rød med samme besked. |
| `kapitaliseringsbekendtgoerelse-missing-control-date` | F | «Kapitaliseringsbekendtgørelse mangler for {dato}.» / «Kapitaliseringsdata mangler for {id}.» | F3 | Ingen bekendtgørelse for skadedato × kontroldato (afgørelsesdato eller tidligere kapitaliseringsdato). |
| `kapitaliseringsbekendtgoerelse-missing-effective-date` | F | Som ovenfor | F3 | Som ovenfor, for faktordatoen. |
| `kapitaliseringstabel-missing` | F | «Ingen kapitaliseringstabel i {id} matcher {skadedatoen\|anmeldelsesdatoen} og fødselsdato på {kontroltidspunktet\|kapitaliseringstidspunktet}.» / «Ingen kapitaliseringsfaktorer indtastet for tabel {tabel}.» | F3 | Intet tabelvalg, eller tabellen har ingen faktorer. |
| `kapitaliseringsalder-under-minimum` | F | «Ingen kapitaliseringsfaktor indtastet for alder ({år} år, {mdr} måneder) – tabellen starter ved {min} år.» | F3 | Alderen ligger under tabellens første alder. |
| `kapitaliseringsfaktor-unresolved` | F | Varierer, fx «Kapitaliseringsfaktor kan ikke beregnes, fordi særfaktor mangler» | F3 | Alder, særfaktor eller faktor kan ikke bestemmes. |
| `warn-ingen-kap-input` | A | «Der er ikke angivet kapitaliseringsdato eller -procent for nogen afgørelse» | F3 | Der er påbegyndte rækker, ingen kapitaliseringsfelter er udfyldt, og ingen endelig afgørelse er omfattet af toårsreglen. |
| `warn-kap-pct-under-15` | A | «Der er angivet kapitalisering med mindre end 15 %» | F3 | Den første eller den samlede kapitalisering er under 15 % (`eet-snapshot-contract.md` §4). |
| `warn-kap-dato-efter-afgoerelsesdato` | A | «Ved ≤ 2 år til folkepension sker kapitalisering som udgangspunkt på afgørelsesdatoen» / «Ved genoptagelse fra 1. juli 2024 sker kapitalisering som udgangspunkt på afgørelsesdatoen» | F3 | Kapitaliseringsdatoen ligger efter afgørelsesdatoen ved en endelig afgørelse omfattet af toårsreglen eller ved en (delvist) endelig genoptagelse med afgørelsesdato fra 1. juli 2024. Datoen lægges til grund. Gul ring på Kap.dato. |
| `warn-kap-dato-inden-for-to-aar-til-fp` | A | «Kapitalisering inden for de sidste to år før folkepensionsalderen er som udgangspunkt udelukket» | F3 | En (delvist) endelig afgørelse kapitaliseres på eller efter toårsgrænsen, uden at toårsreglen kræver det. Kræver kendt skade- og fødselsdato. Cellens gule ring nævner grænsedatoen og viger for advarslen ovenfor. |

### Feltbeskeder i afgørelsestabellen

Cellernes egne røde beskeder går ind som `field-asl-afgoerelser` (afsnit 6). «Hvis genopt. - tidl. kap.dato» uden
en kapitaliseringsdato viser alene «Kun relevant ved tidligere kapitalisering.», også når datoen samtidig ligger uden
for sin datogrænse; én besked er nok.

---

## 5. EET oplysninger → Erstatningsansvarsloven

| ID | Type | Tekst | Faner | Betingelse |
|---|---|---|---|---|
| `eal-aarsloen-missing` | F | «Årslønnen mangler: angiv årslønnen efter EAL eller efter ASL» | F4 | Hverken EAL- eller ASL-årslønnen kan bruges. Nævner begge veje, fordi en ren EAL-sag ingen ASL-årsløn har. |
| `eal-aarsloen-zero` | F | «Skadelidtes årsløn efter EAL skal være større end 0 kr» | F4 | EAL-årslønnen er 0 eller negativ. Har forrang for `aarsloen-zero`. |
| `eet-pct-missing` | F | «Erhvervsevnetabsprocenten mangler: angiv EET % efter EAL, eller udfyld EET % på en afgørelse» | F4 | Ingen EET % efter EAL og ingen brugbar ASL-procent, uden at en afgørelsesrække selv mangler sin procent. |
| `eal-eet-pct-invalid` | F | Feltreglens besked, fx «EET % skal være deleligt med 5.» | F4 | EET % efter EAL er uden for 0–100, har decimaler eller er ikke delelig med 5. |
| `forlig-ansvarsgrad-invalid` | F | «Forlig om ansvarsgrad: {feltets besked}» / «Forlig om ansvarsgrad indeholder en ugyldig værdi» | F4, F5 | Forliget er ugyldigt; blokerer begge forligsfaner (`eet-snapshot-contract.md` §4.1). |
| `field-forlig-dato` | F | Feltets besked | F4, F5 | Forligsdatoen er ugyldig. |
| `warn-eal-eet-under-15` | A | «Der kan ikke tilkendes erhvervsevnetab under 15 %» | F4 | EET % efter EAL er over 0 og under 15. |
| `warn-eal-aarsloen-empty-for-2024-07-01` | A | «For skader fra 1. juli 2024 og frem beregnes årsløn forskelligt efter EAL og ASL.» | F4 | Skadedato fra 1. juli 2024, og EAL-årslønnen er tom. |
| `warn-eal-aarsloen-is-max` | A | «Skadelidtes årsløn efter EAL skal udfyldes med den fulde årsløn – ikke maks. årslønnen efter ASL» | F4 | EAL-årslønnen er præcis skadesårets ASL-maksimum. |

---

## 6. Feltfejl

En rød feltfejl på et felt, fanen læser, blokerer fanen og vises i boksen med feltets egen besked
(`eet-snapshot-contract.md` §2 «Hver fanes afhængigheder»). Linket fører til feltet eller cellen.

| ID | Felt | Faner |
|---|---|---|
| `field-skadedato` | Skadedato (Stamdata) | alle |
| `field-skadelidte-fodselsdato` | Fødselsdato (Stamdata) | alle |
| `field-beregningsdato` | Beregningsdato | F2, F4, F5 |
| `field-aarsloen-asl` | Skadelidtes årsløn (efter ASL) | F2, F3, F5; F4 kun, når EAL-årslønnen er tom |
| `field-asl-afgoerelser` | En celle i afgørelsestabellen – én linje pr. rød celle | F2, F3, F5; F4 kun, når EET % efter EAL er tom, og kun for afgørelsesdato, virkningsdato, EET % og type |
| `field-aarsloen-eal` | Skadelidtes årsløn efter EAL | F4, F5 |
| `field-eal-eet-pct` | EET % (hvis afviger fra ASL) | F4, F5 |

---

## 7. Uden link

- **Mer-erstatning (fradrag 4, F5):** `mer-erstatning-gammel-*` og `mer-erstatning-ny-*` med endelserne
  `-bekendtgoerelse-missing`, `-tabel-missing` og `-faktor-unresolved`, når et opslag ved den gamle eller nye
  folkepensionsalder fejler. Fradraget udgår, og fejlen blokerer, så differencekravet ikke tavst bliver for højt
  (`mer-erstatning-pensionsalder.md`).
- **`runtime-exception`:** en intern beregningsfejl eller et ugyldigt canonical output (`eet-snapshot-contract.md` §3).

EO-importens egne issues (`midlertidigt-eet-*`) står i `eo-snapshot-contract.md` §13.

---

## 8. Teknisk reference

- `EetIssue` er Zod-udledt i `eetTypes.ts`: `id`, `severity` (`error`/`warning`), `message` og et valgfrit
  `focusTarget`.
- `toIssue`/`toWarning` er defineret lokalt i hver beregningsfil. Delte beskeder og id'er bor i
  `eetIssueCatalog.ts`, `eetFieldWarnings.ts` og `eetAslAfgoerelser.ts` (`INCOMPLETE_ROW_ISSUE_IDS`,
  `collectIncompleteRowIssues`).
- Sektion: `resolveEetIssueNavigation` i `eetFormatUtils.ts`. Fokusmål: `resolveEetIssueFocusTarget` i
  `eetIssueFocusTargets.ts`. EO's visning af importerede EET-issues navigerer med
  `resolveMidlertidigtEetIssueNavigation` i `eetIssueNavigation.ts`.
- Tests: `eetAslAfgoerelser.test.ts`, `eetFormatUtils.test.ts`, `eetIssueFocusTargets.test.ts` og fanernes
  beregningstests i `src/__tests__/domain/erhvervsevnetab/`.
