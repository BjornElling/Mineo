# Mineo - Feriepenge-begreber

**Status:** Gældende arkitektur (normativ)
**Type:** Tværgående kontrakt
**Prioritet:** Sideordnet de øvrige tværgående kontrakter. Begrænser enhver domænekontrakt, der producerer
brugervendt tekst om ferieydelser – herunder `aarsloen-contract.md` og erstatningsopgørelsens kontrakter.
**Senest verificeret mod kode:** 2026-12-23

---

## 1. Omfang

Kontrakten fastlægger **sprogbrugen** om ferieydelser i al brugervendt tekst: feltlabels, advarsler,
tooltips, fejlbeskeder, rækketekster i «Fejl og advarsler» og genererede PDF/Word-dokumenter.

Den gælder **hele programmet**, ikke én flade. Feriepenge-formuleringer optræder mindst i:

- **Årsløn** – satsfeltet og sidens advarsler,
- **Erstatningsopgørelsen** – lønindkomst pr. ansættelsesforhold og sygeferiegodtgørelse,
- de **dokumenter**, begge flader producerer.

Kontrakten regulerer primært **ord**. Den ændrer ingen beregning; hvilke procentsatser der faktisk anvendes, ejes af
beregningsdomænerne. Men fordi den indtastede sats afgør, hvilken ydelse der er tale om (§2d), fastlægger den også
de valideringsregler, der holder satsen og «Fuld løn under ferie» i overensstemmelse med hinanden (§2b–2c).

---

## 2. Normative regler

Udviklerens afgørelse:

1. **En lønmodtagers løn tillægges enten a) feriegodtgørelse eller b) ferietillæg. Aldrig begge.**
2. **Hvad der udløser hvad:** Får lønmodtageren løn under ferie, får vedkommende **ferietillæg**. Ellers
   får vedkommende **feriegodtgørelse**.
3. **Beregningsteknisk omregning:** Mens skadelidte er uarbejdsdygtig, opgøres et ferietillæg som feriegodtgørelse:
   `grundsats + (ferietillæg − 1)`. Grundsatsen er
   - **12,5 %** uden ret til 6. ferieuge,
   - **15 %** med ret til 6. ferieuge.

   Den ene procent er det almindelige ferietillæg, som allerede er regnet med i grundsatsen. Kun en forhøjelse lægges til.
   Kommunalt ansatte har typisk et samlet ferietillæg på 1,95 % til og med 30. april 2024 og 2,48 % derefter. Med ret til
   6. ferieuge er satsen derfor **15,95 %** og fra 1. maj 2024 **16,48 %** – ikke 16,95 %. Nogle grupper har en højere
   forhøjelse.
   **Omregningen er en juridisk regel, ikke en regnefejl.** Mens skadelidte er sygemeldt, medfører samspillet mellem
   ferieloven og erstatningsansvarsloven, at der beregnes feriegodtgørelse oven i fuld løn. Ved hel eller delvis
   raskmelding, herunder fleksjob, skal den ikke længere medregnes. Reglen står i
   `docs/domain/taf/feriegodtgoerelse-under-sygemelding.md`.

   **Hos offentligt ansatte har de to dele hvert sit grundlag.** Feriegodtgørelsen beregnes af lønnen, fritvalget og en tredjedel af
   pensionen, forhøjelsen kun af lønnen. Fra 1. januar 2027 er grundsatsen for kommuner, regioner og staten 12,5 %, fordi 6. ferieuge
   afløses af et årligt bidrag. Fra 1. januar 2028 er beregningen ikke afklaret, og programmet spærrer med en besked
   (`kl-loenberegning-contract.md` §3.2).

   **Programmet omregner selv; brugeren gør det aldrig.** `resolveFerieydelse` (`src/domain/loen/ferieydelse.ts`) ejer
   formlen og er det eneste sted, der kender grundsatserne. Resultatet er en `Ferieydelse`: ydelsens navn og sats. Hvilke
   dage der regnes med feriegodtgørelse og hvilke med ferietillæg, følger «Tilstand» i TAF-perioden
   (`periodisering-contract.md` §6A).
4. **'Feriepenge' er en sproglig fællesnævner** for den formelle RET til en af de to ydelser, og bruges
   kun dér, hvor det potentielt kan være den ene eller den anden. **Om selve procentsatsen bruges altid
   den konkrete ydelses korrekte navn** – aldrig fællesbetegnelsen.

### 2a. Konsekvens for satsfeltet

- **Erstatningsopgørelsen:** Feltet på et ansættelsesforhold hedder efter svaret på «Fuld løn under ferie»: **«Ferietillæg»**
  ved Ja og **«Feriegodtgørelse»** ved Nej (`ferieSatsFeltnavn`). Er der intet svar, der bestemmer satsen – spørgsmålet
  stilles ikke, eller satsen er brugerens egen – hedder det «Feriegodtgørelse/-tillæg». `resolveFeriesatsSvar` afgør det ét
  sted. Kolonnen i kortets manuelle lønudviklingstabel har samme navn.
- **Årsløn:** Samme navne efter samme svar, når brugeren har valgt overenskomst eller helårsomregning. Ellers stilles
  spørgsmålet ikke, satsen kan være begge ydelser, og feltet hedder «Feriegodtgørelse/-tillæg».

Navnet skifter aldrig med den indtastede sats.

Al **anden** brugervendt tekst om en indtastet sats – advarsler, fejl, rækketekster, tabeloverskrifter og
dokumenter – navngiver ydelsen efter satsen (§2d): «Ferietillæg på 1 %», «Feriegodtgørelse: 12,5 %». Kun hvor der
ingen sats er at navngive efter, bruges feltets eget navn («Ferietillæg er ikke udfyldt»), og hvor en kolonne rummer satser
af begge slags, det generiske. Et dokument viser den **anvendte** sats: et ferietillæg, der er omregnet, står som den
feriegodtgørelse, der er regnet med. Bruger opgørelsen begge, viser den begge med deres perioder
(`document-output-contract.md` §A12).

Ordene **«feriepengesats»** og **«feriegodtgørelsessats»** må ikke bruges om dette felts sats.

### 2b. Krav og grænser på erstatningsopgørelsens satsfelt

Gælder satsfeltet på et ansættelsesforhold under Lønindkomst og samme sats i den manuelle lønudviklingstabel («Manuelt
angivet»), som er satsen fra en senere dato (`src/domain/erstatningsopgoerelse/validation/loenindkomstSatsAssessment.ts`,
`vurderEoFeriesats`):

1. **Påkrævet, når kortet har lønoplysninger i procent-tilstand** – uanset beregningsmåde og reguleringsform.
   Lønrækkernes tillæg, fradraget for indtægt efter skaden og beregningsgrundlaget læser feltet i alle former,
   og efter regel 1 får en lønmodtager altid en af de to ydelser. Giver en offentlig overenskomst selv satsen, må feltet stå tomt.
2. **Et tomt felt er en manglende indtastning**: ingen rød ring (brugeren har ikke skrevet noget), men en
   blokerende linje i «Fejl og advarsler» med feltets navn – «Ferietillæg er ikke udfyldt».
3. **Satsen skal passe til svaret på «Fuld løn under ferie»:**

   | Svar | Rød, blokerende | Gul, ikke-blokerende |
   |---|---|---|
   | Ja (ferietillæg) | 12 % og derover; under 0,5 % | Under 1 %; over 6 % |
   | Nej (feriegodtgørelse) | Under 12 %; over 25 % | Over 20 % |
   | Intet svar | Over 25 % | Under 12 %; over 20 % |

   Et ferietillæg over 6 % svarer med ret til 6. ferieuge til en feriegodtgørelse over 20 %. Den røde grænse på 0,5 % er den laveste
   værdi, en tidligere gemt sats på 12 % kan blive til (`schema-evolution.md` §3.1b).
   En feriegodtgørelse i feltet «Ferietillæg» er rød, fordi omregningen ellers ville regne den med to gange. Det gælder også
   over 25 %, hvor beskeden er den samme.
   Uden et svar er en sats under 12 % kun gul, når skadelidte er fuldt uarbejdsdygtig i mindst en del af den periode, satsen dækker
   (`harDageMedFeriegodtgoerelse`). Ellers er et ferietillæg rigtigt, og advarslen ville være misvisende.
   For offentligt ansatte henviser beskeden til satslisten i stedet for «typisk 1 %», og et ferietillæg på præcis 1 % er gult, fordi det
   forhøjede ferietillæg så mangler (`resolveManglendeForhoejelseAdvarsel`). Det gælder også Årsløn og satserne ved angivet løn.
4. **Skiftes svaret, ændres den indtastede sats ikke.** Strider den mod det nye svar, bliver den rød. En tavs omregning
   kunne ændre et tal, brugeren har aflæst på en lønseddel.
5. **«Ret til 6. ferieuge»** vises under «Fuld løn under ferie», når svaret er Ja. Uden et eget valg følger svaret
   «Overenskomst» (`resolveRetTilSjetteFerieuge`). For offentligt ansatte er udgangspunktet Ja. Statens timelønnede har kun ugen med
   ret til fuld løn under sygdom; her er udgangspunktet Nej, og spørgsmålet stilles uden «Fuld løn under ferie». Kortet viser altid det
   svar, der regnes med. Er ugen indeholdt i overenskomstens fritvalgs- eller SH/SO-sats, vises
   forklaringen i §2e i stedet for spørgsmålet.
6. **Brugerens egne satser omregnes aldrig.** Det gælder satstabellen ved angivet løn og den manuelle lønudviklingstabel, når
   tillæggene angives i beløb. Kun ansættelsesforholdets satsfelt og den manuelle tabels rækker i procent omregnes, og de
   omregnes ens.
7. I beløb-tilstand er procentfeltet skjult og hverken påkrævet eller markeret. Den manuelle tabels basisrække er da
   brugerens egen indtastning og vurderes; i procent-tilstand er den en låst kopi af ansættelsesforholdets felt.
8. **Under satsfeltet står, hvad ferietillægget bliver til** (`resolveFerieydelseOmregningTekst`), fx «Uarbejdsdygtig: 15,00 % +
   0,95 % = 15,95 % feriegodtgørelse. Delvist uarbejdsdygtig: 1,95 % ferietillæg.» Opgøres der i arbejdsdage, gælder samme sats i
   begge tilstande, og linjen siger det. Den vises kun, når satsen omregnes, er udfyldt og ikke er rød. Hos offentligt ansatte
   beregnes de to dele af hver sit grundlag og kan ikke lægges sammen; de står i stedet hver for sig i «Sådan beregnes lønnen»
   (`loenpakkeOversigt.ts`).
9. **En rød sats giver ingen beløb.** Løntabellens afledte kolonner viser «—», som ved enhver anden rød eller manglende sats. Ellers
   ville skærmen vise beløb regnet med en sats, der spærrer dokumenterne. Det samme gælder Årsløns røde både-og (§2c).

`feriePct` og den manuelle tabels `feriepenge` må i erstatningsopgørelsen kun læses råt af inputlaget, omregningen
(`helpers/loenpakke.ts`), vurderingen og omlægningen af gemte filer. Arkitekturreglen
`domain/eo-raw-feriesats-boundary` håndhæver det, og `domain/ferie-grundsats-single-source` holder grundsatserne i ét modul.

### 2c. Ét krav for begge lønflader

Om satsen er påkrævet, afgøres ÉT sted for både Årsløn og erstatningsopgørelsens ansættelsesforhold:
`erFeriePctPaakraevet` i `src/domain/loen/feriePctKrav.ts`. De to flader skal følges ad, så en ændret forudsætning ændres
begge steder. Satsen er påkrævet, når

1. satserne er i brug (tillæggene angives i procent, ikke som beløb),
2. løntabellen har indtastede beløb (`hasIndtastetLoenoplysninger`, `src/domain/standardLoen/loenoplysningerInput.ts`), og
3. satsen OPGØRES som feriegodtgørelse.

Led 3 er den eneste bevidste forskel og gives som argument. Erstatningsopgørelsen omregner satsen til feriegodtgørelse, mens
skadelidte er uarbejdsdygtig (regel 3), så dér er kravet ubetinget. Årsløn regner med den faktiske ydelse: ved «Fuld løn under ferie» er satsen
ferietillægget, og feltet må stå tomt. Er valget skjult, tæller det som sin standardværdi (fuld løn). Manglen meldes
ens på begge flader – uden rød ring – med `feriePctManglerBesked` og feltets navn dér, hvor brugeren står, og blokerer.

Årsløn omregner aldrig satsen (§2 regel 3). Dér er en **feriegodtgørelse** (12 % og
derover) sammen med «Fuld løn under ferie» = Ja en **rød, blokerende** feltfejl på satsen, når valget vises
(`resolveAarsloenFeriegodtgoerelseVedFuldLoenIssue` i `aarsloenProjection.ts`): lagt oven i en løn, der dækker ferien,
bliver årslønnen ca. 11,5 % for høj. Et ferietillæg uden fuld løn under ferie er fortsat en advarselslinje. Grænserne
over 20 % (gul) og over 25 % (rød) er de samme som for feriegodtgørelse i §2b.

### 2d. Satsen afgør ydelsen

Én skillelinje i hele programmet (`src/domain/loen/feriePctYdelse.ts`, `FERIEGODTGOERELSE_MIN_PCT`):

- **under 12 %** er satsen et **ferietillæg** – 1 %, eller et forhøjet ferietillæg (typisk op til ca. 3 %);
- **12 % og derover** er satsen **feriegodtgørelse** – 12 %, 12,5 % eller 15 % ved ret til 6. ferieuge, evt. med et
  forhøjet ferietillæg lagt oven i. Feriegodtgørelse er næppe over 20 % og aldrig over 25 %.

`ferieYdelseNavn` giver navnet til al tekst efter §2a; `resolveFaellesFerieYdelse` afgør en kolonnes overskrift
(reguleringsværdiernes «Feriegodtg.»/«Ferietill.», generisk «Feriegodtg./-till.» ved blandede satser).

### 2e. 6. ferieuge tæller kun med én gang

I flere private overenskomster betaler fritvalgs- eller SH/SO-satsen allerede de fem feriefridage. Udviklerens afgørelse:

1. **Er 6. ferieuge indeholdt i en sats, lægges den ikke også til feriegodtgørelsen.** Omregningen bruger da grundsatsen
   12,5 % og ikke 15 %, også når der tidligere er gemt et Ja til «Ret til 6. ferieuge». Valget bevares i sagen og gælder igen,
   hvis overenskomsten skiftes.
2. **Overenskomstens sats nedsættes aldrig** for at gøre plads til ugen. Den er fastsat som ét tal og skal kunne genfindes i
   overenskomsten.
3. **Hver private overenskomst angiver det selv** i det påkrævede felt `sjetteFerieuge` (`src/data/overenskomstRates.ts`):
   hvilken sats ugen er en del af, og om den bliver i satsen ved almindelig løn på helligdage. Modulet afviser ved indlæsning en
   post, hvor ugen siges at ligge i en sats på 0 %.
4. **Brugeren får det forklaret** på ansættelsesforholdet og i opgørelsens lønindkomstbilag under satserne, fx «6. ferieuge er
   indeholdt i overenskomstens fritvalgssats og lægges derfor ikke til feriegodtgørelsen.» Uden løn under ferie skriver brugeren
   selv feriegodtgørelsen; feltet siger da, at ugen ikke skal regnes med, og bilaget kun, at den er indeholdt. Teksten udelades ved
   angivet løn og med tillæg i beløb, hvor overenskomstens satser ikke bruges, og bilaget nævner den ikke, når der kun regnes
   med ferietillæg.
5. **Årsløn** anbefaler ikke 15 % feriegodtgørelse, når ugen er indeholdt i den valgte overenskomsts satser.

Alle flader spørger `resolveSatsMedSjetteFerieuge` (`src/domain/loen/sjetteFerieuge.ts`). De offentlige overenskomster har 6. ferieuge
som en selvstændig ydelse og er ikke omfattet.

---

## 3. Autoritative kilder

- **Feltnavnet, skillelinjen og grænserne** ejes af `src/domain/loen/feriePctYdelse.ts` (`FERIE_SATS_FELTNAVN`,
  `FERIEGODTGOERELSE_MIN_PCT`, `FERIE_PCT_MAKS`), som begge descriptor-kataloger binder sig til:
  `src/inputCore/catalog/aarsloenDescriptors.ts` og `src/inputCore/catalog/erstatningsopgoerelseLoenDescriptors.ts`.
- **Omregningen** ejes af `resolveFerieydelse` i `src/domain/loen/ferieydelse.ts`; erstatningsopgørelsen når den kun gennem
  `anvendtFeriesats` og `resolveAnvendtFeriesats` i `src/domain/erstatningsopgoerelse/helpers/loenpakke.ts`. Linjen under
  satsfeltet viser samme omregning delt op af `opdelFeriegodtgoerelse`.
- **Om 6. ferieuge er indeholdt i en sats**, ejes af `src/domain/loen/sjetteFerieuge.ts`; `laeggesSjetteFerieugeTil` i
  `src/domain/erstatningsopgoerelse/helpers/retTilSjetteFerieuge.ts` er omregningens eneste vej til svaret (§2e).
- **Kravet om udfyldelse** ejes af `erFeriePctPaakraevet` i `src/domain/loen/feriePctKrav.ts` (§2c).
- **Årsløns advarselstekster** dannes ét sted: `beregnFejlmeddelelser` i
  `src/domain/aarsloen/aarsloenValidationPolicies.ts`. Sidekomponenterne renderer dem og formulerer dem
  ikke – en tekst, der er hardkodet i en komponent, står uden om både den kanoniske
  procentformattering og relevans-gatingen.
- **Procentformattering** følger den kanoniske `formatPercent` i `src/utils/formatUtils.ts`.

---

## 4. Testkobling

- `src/__tests__/domain/loen/loenSatsAdvarsler.test.ts` – hævder §2d: skillelinjen ved 12 %, navnene og den
  fælles ydelse for en kolonne, samt grænserne 20 % og 25 %.
- `src/__tests__/domain/aarsloen/aarsloenValidationPolicies.test.ts` – hævder, at Årsløns
  advarselstekster navngiver ydelsen efter satsen med den kanoniske procentformattering.
- `src/__tests__/domain/aarsloen/aarsloenOverenskomst.test.ts` – hævder §2c's røde både-og på Årsløn, at et skjult
  valg ikke vurderes, feltets navn, at en rød sats ikke giver beløb, og grænsen over 25 %.
- `src/__tests__/domain/loen/ferieydelse.test.ts` – hævder regel 3's formel i begge retninger.
- `src/__tests__/domain/erstatningsopgoerelse/ferieydelseOmregning.test.ts` – hævder §2b pkt. 8.
- `src/__tests__/domain/loen/sjetteFerieuge.test.ts` – hævder §2e for hver private overenskomst, og at en modstridende post afvises.
- `src/__tests__/domain/erstatningsopgoerelse/retTilSjetteFerieuge.test.ts` – hævder §2e's sats og tekster.
- `src/__tests__/document/tafTilstandDokumenter.test.ts` – hævder §2e's forklaring i de færdige PDF- og Word-filer.
- `src/__tests__/components/pages/erstatningsopgoerelse/LoenindkomstTab.ferietillaeg.test.tsx` – hævder feltets navn, linjen
  under det og §2b pkt. 9 på skærmen.
- `src/__tests__/domain/erstatningsopgoerelse/loenindkomstSatsAssessment.test.ts` – hævder §2b pkt. 3's tabel, og at et
  skjult valg aldrig gør en sats rød.
- `src/__tests__/domain/erstatningsopgoerelse/manualRegulationIssues.test.ts` – hævder samme regler for den manuelle
  lønudviklingstabels feriesats.
- `src/__tests__/domain/loen/feriePctKrav.test.ts` – hævder §2c: erstatningsopgørelsens krav er den fælles regel, og
  begge flader skriver samme linje. `src/__tests__/domain/aarsloen/aarsloenProjection.test.ts` hævder Årsløns tilstande.
- `src/__tests__/domain/erstatningsopgoerelse/reguleringsPresentation.test.ts` – hævder
  reguleringstabellernes kolonneoverskrift for feriesatsen efter rækkernes ydelse.

---

## 5. Kendte undtagelser

**Sygeferiegodtgørelse (SFGG).** `docs/domain/sygeferiegodtgoerelse/sygeferiegodtgoerelse.md` og
SFGG-motorerne bruger «feriepengesats» om den **lovbestemte** sats på 12,5 %, som altid anvendes uanset
hvad brugeren har indtastet for lønindkomsten. Her er ordet korrekt efter regel 4: teksten omtaler den
generelle ret og ikke ét felts indtastede sats.

Skal en SFGG-tekst navngive et felts indtastede sats, gælder regel 4's hovedregel.
