# Satser for faktisk lønindkomst ved angivet dags- eller månedsløn

Status: **PLANLAGT** – beslutninger truffet 2026-12-19. Brugerfladens og beregningens valg i afsnittet
«Trufne beslutninger» er godkendt af udvikleren. Kode er endnu ikke skrevet. Fravalgte løsninger og den
oprindelige formulering af åbne spørgsmål er bevaret som dokumentation i det sidste afsnit.

## Mål og afgørende prøve

Skaden og den angivne løn ligger i 2017. Skadelidte får arbejde i 2023. Brugeren skal kunne
angive de satser, der gælder for det nye arbejde, uden at konstruere en lønpakke for 2017.
TAF-grundlagets egen lønudvikling skal stadig tage udgangspunkt i den angivne løn.

Den vigtigste prøve er at indtaste januar 2024 med 9 % fritvalg og derefter januar 2023,
hvor satsen var 7 %. Inden brugeren har oplyst en sats for 2023, må Mineo hverken bruge
9 % eller 0 % for 2023. Efter rettelsen skal begge indtastningsrækkefølger give samme
resultat. Ved 10.000 kr. i fritvalgsgrundlag for hver måned skal fritvalgsdelen være
henholdsvis 900 og 700 kr. Der skal ikke efterlyses satser for måneder uden relevant løn.

## Diagnose

Ved angivet løn har ansættelsesforholdets satser kun én opgave: tillæg på den faktisk optjente løn.
Alligevel projiceres de til reguleringsdatoen (`resolveAnvendtReguleringsdato` i
`loenindkomstSatsProjection.ts`), som ved angivet løn er den angivne løns dato. Den dato har ingen
betydning for ansættelsesforholdet. Overenskomstleverede satser følger allerede tiden
(`buildLoenindkomstRateSegments` opdeler efter overenskomstens satsperioder). Det er alene brugerens egne
procenter – herunder altid feriegodtgørelse/-tillæg – der mangler en tidsdimension.

## Trufne beslutninger

| # | Spørgsmål | Afgørelse |
|---|---|---|
| A | Blokerende besked for udækket løn; gælder den ved begge ansættelsessvar og ved valgt overenskomst? | Ja, blokerende, i alle tre tilfælde. Rød ring på **datoen i den tidligste satsrække** (det er dér, rettelsen sker – lønrækken er ikke forkert). Tooltip fx «Satserne gælder først fra 01-01-2024. Der er løn fra 01-01-2023». Ved tom tabel: den tomme rækkes dato. Linjen i «Fejl og advarsler» navigerer dertil. |
| B | Skal uændrede satser gentages i en ny række? | **Ja.** Hver række er et komplet sæt; uændrede satser tastes igen, og en sats, der ændres til 0 %, tastes som 0. **En tom celle betyder «denne satstype har aldrig på noget tidspunkt været aktuel»** og må kun forekomme, hvis hele kolonnen er tom. Se «Tomme celler» nedenfor. |
| C | Sletning af en satsrække | Ingen bekræftelsesdialog. Fælles slet-knap og Fortryd som ét fortryd-trin. Slettes den første række, så der opstår udækket løn, viser A's besked sig igen. |
| D | Ansættelse midt i en måned | Lønrækkens periode afgør, hvilke dage der skal være satser for (en martsrække kræver dækning fra 01-03). Beskeden nævner den præcise dato. Ingen aflæsning af ansættelsesstart. |
| E | Løn før en privat overenskomsts første sats | Uændret: tillægget regnes som 0 med gul advarsel. En rød fejl er en særskilt beslutning uden for denne ændring. |
| F | Satsrække uden dato, før der er løn | Ingen fejl, før der er løn, der kræver satser. Derefter A's besked på den udaterede række. En dato opfindes aldrig. |
| G | Pension under sygdom (sygeferiegodtgørelse) | Hver sygedag bruger den sats, der gælder på dagen, også dage uden lønrække – **uanset kilde** (brugerens satstabel eller overenskomsten). Mangler en sats for en sygedag, der skal beregnes, gives A's besked. Sygedagene indgår i den fælles behovsfunktion (se nedenfor). Godkendt 2026-12-19, også når det ændrer resultatet i en gemt sag (rettelse R1). |
| H | Felter, overenskomsten leverer | Låste celler viser teksten «Overenskomst», intet tal. De faktiske satser pr. periode står i bilaget. Der kræves aldrig input i et låst felt. |
| I | To satsrækker med samme dato | Rød fejl på den seneste række: «Der er allerede en række pr. DD-MM-ÅÅÅÅ» – samme regel som den manuelle lønudvikling. |
| J | Skift fra Beregningsperiode til angivet løn i en ny sag | Tabellen er tom; A's besked kommer, så snart der er løn. Ingen automatisk overførsel af satser fra et andet tidspunkt. |
| K | Gemte sager | Tavs omlægning ved indlæsning til én dateret række. Se «Gemte .eo-filer». Erstatter den tidligere beslutning 2 (se «Fravalgt»). |
| L | Store Bededagstillæg ved angivet løn | Ved angivet dags-/månedsløn og «Procent» vises ansættelsesforholdets valg om Store Bededagstillæg, når der er almindelig løn på helligdage og løn fra 01-01-2024 eller senere. Tilvalgt beregnes tillægget fra 01-01-2024 uafhængigt af, hvordan lønrækkerne er opdelt. Godkendt 2026-12-19, også når det ændrer resultatet i en gemt sag (rettelse R2). |
| M | Ændrede resultater i gemte sager | Tilladt, når ændringen giver et juridisk og matematisk korrekt resultat (udviklerens afgørelse 2026-12-19). Hver ændring skal stå på listen «Godkendte rettelser af beregningsresultater» og være eftervist med forudberegnede tal. Indlæsning må fortsat aldrig give en ny fejl, advarsel eller preflight. |

### Tomme celler (beslutning B præciseret)

- En kolonne er enten **helt tom** (satstypen har aldrig været aktuel; regnes som 0 % i alle perioder)
  eller **udfyldt i alle rækker**.
- Er en kolonne udfyldt i mindst én række, er en tom celle i samme kolonne en rød feltplaceret fejl på
  cellen, fx «Angiv satsen – skriv 0 %, hvis den ikke længere gælder». Ingen automatisk kopiering og
  ingen arvede værdier.
- Feriegodtgørelse/-tillæg bevarer sine egne regler: feltet skal udfyldes, som i dag.
- Celler, overenskomsten leverer, er låste og indgår ikke i reglen (H).
- Pladsholderen i en tom celle følger den fælles konvention (`input-field-behavior-contract.md`). Den
  må ikke vises som en værdi, der regnes med, i en kolonne, som er udfyldt andre steder.

Reglen er bevidst konsistent med i dag: et tomt fritvalgs-, SH/SO- eller pensionsfelt regnes som 0
(`parsePercentToDecimal` i `standardLoenRowCalculations.ts`), og en gammel sag har kun ét sæt satser – en
tom kolonne i en omlagt sag betyder derfor præcis det samme som før.

## Afgrænsning

- Brug de faktiske valg «Angivet dagsløn» og «Angivet månedsløn». Der er ingen særskilt
  timelønsvariant i dette forslag. Vis tabellen under lønindkomsten ved «Procent».
  Ved «Beløb» bruger lønrækken sine beløb.
- Både ja og nej til «Ansat på skadedatoen». En ansat, der bliver samme sted fra 2017
  til 2024, kan også gå fra 3 til 9 % fritvalg. Valget har fortsat betydning for
  bl.a. sygeferiegodtgørelse.
- Med og uden aktiv overenskomst. Feriegodtgørelse/-tillæg på lønindkomsten angives
  af brugeren. Kravet om mindst én manuel sats er derfor allerede opfyldt ved
  «Procent». Det gælder ikke den særskilte angivne løn på EO-oplysninger.
- Lad «Beregningsperiode» beholde sine regler. Her kan samme ansættelsesforhold levere
  både løn før skaden og faktisk løn. «Manuelt angivet» har allerede satskolonner.
  Undersøg særskilt et nyt arbejde efter skaden og skiftende satser ved andre
  reguleringsformer. En ekstra tabel dér ville kunne give to svar på samme spørgsmål.

## Genbrug – ingen dobbelt logik

Princip (udviklerens afgørelse): der må ikke opfindes en ny mekanisme, hvor en eksisterende findes eller
mere hensigtsmæssigt kan udledes af eksisterende logik. Før hver ny funktion skrives, eftervises det, at
ingen af nedenstående dækker behovet.

| Behov | Eksisterende mekanisme, der skal genbruges |
|---|---|
| Seneste gældende række pr. dato | `findLatestByDateKeyInSortedList` (`engines/reguleringSeriesLookup.ts`) – også dens sorteringsinvariant |
| Opdeling af en lønrække ved satsskift | `buildLoenindkomstRateSegments` / `buildSegmentsFromPeriodStarts` (`helpers/loenindkomstSatser.ts`) – udvides med brugerens skæringsdatoer, ingen parallel segmentering |
| Kilde pr. felt og dato (overenskomst/bruger/utilgængelig) | `resolveOverenskomstSatsBindings` (`domain/loen/overenskomstSatser.ts`) |
| Lønrækkens dage | `parseAarsloenRowInterval` og de eksisterende fordelingsdatoer i `indtaegtPerioder.ts`; dag-løkker kun via `iterateDatesInclusive` |
| Rækkeberegning og afrunding | `standardLoenRowCalculations.ts`, `calculateLoenindkomstRowDerived` (`loenindkomstRowDerived.ts`) |
| Dubletdato-fejl og tekst | Reglen i `manualRegulationIssues.ts` – generaliseres, ikke kopieres |
| Slet række | `components/tables/RowDeleteButton.tsx` med ét fortryd-trin |
| Relevans (skjult = ikke læst) | Descriptor-`relevance` i `erstatningsopgoerelseLoenDescriptors.ts` og `empSatsRelevance`; samme prædikat styrer visning og læsning |
| Gem kun brugerinput | `omitDerivedLoenindkomstSatser` / `eoSaveProjection.ts` |
| Indlæsningsomlægning | `createPersistedSectionLoadAdapter` (`persistence/persistedLoadAdapter.ts`) med almindeligt versionsskifte og fingerprint-drift-test |
| Feltmotor, fokus, scroll | Fælles grid/feltmotor; `scrollTargetIntoView`; save-blokeret fokus via fuld feltadresse |

**Én behovsfunktion.** «Hvilke dage skal have satser for dette ansættelsesforhold?» besvares ét sted.
Den bruges af dækningskontrollen (A, D, F, G), af beregningen (afvisning før tilbagefald) og af
indlæsningsomlægningen (K). Der må ikke findes en særskilt regel kun for indlæsningen.

## Efterprøvning af den nuværende adfærd

Stier er relative til `src/`. Forskellen mellem kortets overskrift og en lønrækkes
beregning er afgørende for diagnosen.

| Spørgsmål | Fund og konsekvens |
|---|---|
| Er alle satser fastlåst i 2017? | `domain/erstatningsopgoerelse/loenindkomstSatsProjection.ts` og `helpers/satserHeading.ts` bruger reguleringsdatoen på kortet. `helpers/loenindkomstSatser.ts` opdeler allerede faktisk løn efter overenskomstens satsperioder. Det er brugerens egne faste procenter, der mangler en tidsdimension. |
| Kan skjult manuel lønudvikling bestemme lønnen? | Ikke ad den normale læsevej. `inputCore/catalog/erstatningsopgoerelseLoenDescriptors.ts`, `inputReader.ts` og `erstatningsopgoerelseReaderProjection.ts` gør ansættelsens reguleringsform tom ved angivet løn. En direkte test med et råt objekt beviser ikke det modsatte. Gem bruger en anden vej. |
| Spærrer en privat overenskomst uden satser i 2017 for løn fra 2023? | Ikke alene af den grund ved angivet løn. Både `validators/erstatningsopgoerelseValidator.ts` og `domain/eoRowEvaluation/eoRowIndkomstRows.ts` afgrænser den røde fejl på ansættelsens reguleringsdato til «Beregningsperiode» (bekræftet: `eoRowIndkomstRows.ts`, `reguleringsdatoUdenSatser`). Kommentaren i `loenindkomstSatser.ts` er for bred og skal præciseres. TAF-grundlagets egen overenskomst har sin egen kontrol. |
| Hvad hvis selve lønnen ligger før privat dækning? | De berørte overenskomsttillæg regnes som 0 med gul advarsel. Bevares (beslutning E). Et ukendt overenskomst-id skal testes særskilt fra en kendt aftale med en senere start. |
| Bevares feltværdier ved alle skift? | `empSatsRelevance` styrer Procent/Beløb. `eoSaveProjection.ts` og `omitDerivedLoenindkomstSatser` udelader låste felter ved gem og kan udelade første manuelle rækkes satser ved gemt «Manuelt angivet» og «Procent». En værdi, der vender tilbage i samme session, er ikke nødvendigvis med efter genåbning. |
| Læser alle advarsler én fast sats? | `eoIncomeRowWarnings.ts` bruger allerede `calculateLoenindkomstRowDerived`. `loenindkomstSatsAssessment.ts` vurderer én feriesats. Bevar den fælles rækkeberegning og udvid kontrollen dér, hvor den faktisk mangler. |
| Gemmes EO-opgørelsernes snapshots i `.eo`? | Nej. Kun de persisterede sektioner indlæses (`caseFileOperations.ts`, `PERSISTED_SECTION_KEYS`). Omlægningen skal derfor kun ramme den aktuelle EO-sektion. |
| Hvad betyder en tom tillægssats i dag? | 0 i lønrækken (`parsePercentToDecimal`). Et manglende feriefelt giver allerede i dag en fejl. |
| Følger sygeferiegodtgørelsens pension sygedagen? | Nej, ikke ved offentlig overenskomst. Eftervist med kørende test: HK/KL, angivet månedsløn fra 2024, ti sygedage i maj 2025, dagssats 100 kr. I dag 16,68 % og 1.166,80 kr.; efter G 17,00 % og 1.170,00 kr. Pensionen er overenskomstleveret, så en omlægning af gemte satser kan ikke bevare det gamle tal. Rettes som R1. |
| Kan et skjult Store Bededag-valg virke? | Ja. Ansættelsesforholdets valg fra «Beregningsperiode» kan fortsat aktivere tillægget efter skift til angivet månedsløn, selv om valget ikke vises. Det bryder princippet om, at skjult input ikke læses. Rettes med L: valget bliver synligt ved angivet løn, og den gemte værdi bruges åbent. |
| Afhænger Store Bededagstillægget af lønrækkernes opdeling? | Ja. 10.000 kr., 12,5 % feriegodtgørelse, 27-12-2023 til 05-01-2024: én samlet række giver 11.250,00 kr., to rækker opdelt ved nytår 11.272,50 kr. Forskellen (0,45 % af de 5.000 kr., der falder i 2024) slår igennem i TAF-fradraget. Den samlede række slår satsen op på sin startdato i 2023. Korrekt resultat: 11.272,50 kr. Rettes som R2. |

## Arbejdsgang for brugeren

1. Et nyt ansættelsesforhold viser én tom indtastningsrække, også før der er løn.
   Ingen automatisk dato, ingen fejl alene på grund af en tom tabel uden behov (F).
   Brugeren kan indtaste satser før løn og omvendt. Tabellen erstatter de enkeltstående
   satsfelter i denne visning. Den regulerer aldrig selve lønnen.
2. Vis «Gældende fra», feriegodtgørelse/-tillæg, fritvalg, SH/SO og arbejdsgivers
   pensionsbidrag med de fælles feltnavne. Hver række gælder fra og med datoen til
   dagen før næste ændring. Sidste række fortsætter fremad. Ældre rækker kan tilføjes
   senere. Bevar identitet og fokus ved ændring af rækkefølge.
3. Hver række er et komplet sæt satser (B). Uændrede satser tastes igen; ophørte tastes som 0 %.
   En tom celle er kun tilladt, når hele kolonnen er tom. Ingen automatisk kopiering.
4. Automatisk leverede felter vises låst som «Overenskomst» (H). Ved delvis offentlig dækning er de
   brugerbestemte felter tilgængelige. Undersøg perioder, hvor kilden skifter inden for samme aftale.
5. Mangler dækning, fx kun januar 2023: «Der mangler satser for 01-01-2023 til 31-01-2023.» Vis den
   konkrete udækkede del, også ved delvis dækning. Rød ring på den tidligste satsrækkes dato (A) med
   navigation fra «Fejl og advarsler». Undlad misvisende delsummer og blokér afhængige dokumenter. En sag
   under arbejde skal fortsat kunne gemmes med gyldige, ufuldstændige data efter de almindelige regler.
6. Sletning af løn sletter ingen satser. Sletning af en mellemliggende sats forlænger
   den foregående sats frem til næste ændring; det ses straks i tabellen og kan fortrydes (C).
   Ved sletning af den første række skal manglende dækning opdages igen.

## Beregning og afledte virkninger

- Udled behovet fra de datoer, der faktisk indgår i lønfordelingen, med den ene behovsfunktion.
  Brug `parseAarsloenRowInterval`, eksisterende fordelingsdatoer og samme afgrænsning i
  kontrol, beregning og indlæsning. Lønrækkens periode er afgørende (D).
  En ugyldig periode skal rettes ved kilden, aldrig udløse en gættet dato.
- Udvid `buildLoenindkomstRateSegments` med fælles skæringsdatoer for brugerens
  ændringer og automatiske satser. Slå seneste gældende række op pr. dato med
  `findLatestByDateKeyInSortedList`. Sammenfaldende skift giver én grænse. Afgør kilden pr.
  felt og dato med `resolveOverenskomstSatsBindings`. Privat uden dækning og offentlig
  uden en leveret sats er to forskellige situationer. Undgå at bruge en allerede
  overskrevet referencesats som brugerens værdi: ved angivet løn må `applyAutoSatsFields` ikke
  længere projicere brugerfelterne til reguleringsdatoen for ansættelsesforholdet.
- Genbrug `standardLoenRowCalculations.ts`, `loenindkomstRowDerived.ts` og
  `indtaegtPerioder.ts`. Afvis manglende dækning før de eksisterende tilbagefald til
  faste satser. Bevar fordeling, pensionens beregningsgrundlag og afrunding. Kontrollér
  at en ekstra række med uændrede satser giver præcis samme beløb.
- Store Bededagstillæg (L, R2) forbliver automatisk. Ingen redigerbar kolonne i satstabellen.
  - Tillæggets startdato (01-01-2024) indgår som en **fast skæringsdato i den samme segmentering**
    (`buildLoenindkomstRateSegments`) som brugerens og overenskomstens satsskift, så en lønrække, der
    krydser datoen, altid deles. Datoen hentes fra samme kilde som `resolveStoreBededagstillaegPct`
    bruger i dag – ingen ny konstant.
  - Rettelsen af opdelingen gælder alle veje gennem segmenteringen, også «Beregningsperiode», fordi
    det er samme kode og samme matematiske krav.
  - Synligheden ved angivet løn afgøres ved at tilpasse `erStoreBededagstillaegRelevant`, ikke med et
    nyt prædikat. Prædikatets datoinput (i dag særlig fra-dato eller beregningsperiodens slut) skal ved
    angivet løn være «der er løn fra 01-01-2024 eller senere», udledt af behovsfunktionen.
  - Valget er et afkrydsningsfelt uden «mangler»-tilstand, så synliggørelsen kan ikke give en ny
    fejl ved indlæsning. Gemte sager, hvor det skjulte valg i dag virker, beholder deres værdi – nu
    synligt.
  - Prøv 27-12-2023 til 05-01-2024 som én og som to rækker, med og uden et fritvalgsskift
    03-01-2024. Et fritvalgsskift må ikke bestemme, hvornår tillægget begynder. Forventet: 11.272,50 kr.
    i begge opdelinger uden fritvalgsskift.
- Sygeferiegodtgørelse (G, R1): `sfggEngine.ts` filtrerer på ansættelse på skadestidspunktet.
  `sfggSegmentering.ts` sender fritvalg med, men anvender lønsummen før tillæg i den
  pågældende beregning. Referencesatsen bruger fortsat 12,5 %. Pension indgår
  både i modtagne feriepenge og bruttokrav. Al pension slås op pr. sygedag med det fælles satsopslag –
  privat og offentlig overenskomst samt brugerens satstabel – ikke via ansættelsens projicerede
  pensionsværdi. Kun relevante pensionsskift deler beregningen. Testen skal bekræfte, at den anvendte
  sats efter overenskomstdataene faktisk gælder på sygedagene. Kontrollér afrunding, allerede betalt,
  årsfordeling og noten om afvigende feriesats i `sfggAnsaettelsesforhold.ts`. Undgå at ændre «Beløb»
  indirekte.
- Opdatér feriesatskrav, høje satser, feltplacering, rækkefejl og skjulte felter.
  `feriePctManglerByAfId` kan ikke alene afgøre, hvilke lønrækker der kan beregnes.
  Brug samme satser i kort, fejlliste, TAF, årsopdeling, dokumentgrundlag og bilag.
  `loenindkomstSection.ts` viser i dag ét sæt og filtrerer nul fra. Respektér
  bilagsvalget `okSatser`, vis anvendte perioder og gør ophør ved 0 % efterprøveligt.
  Skeln mellem ændringsdato og første viste løndag. Vis ingen løn i pauser.

## Gemte .eo-filer

Krav (M): Indlæsning må aldrig give en ny fejl, advarsel eller preflight. Beløb må kun ændre sig som
følge af en rettelse på listen «Godkendte rettelser af beregningsresultater». Tavse ændringer, der gør
filerne kompatible, er tilladt (udviklerens afgørelse 2026-12-19).

**Omlægning ved indlæsning.** Er sagen gemt med angivet dags- eller månedsløn, omlægges hvert
ansættelsesforholds faste satser i indlæsningsadapteren til **én dateret række** i den nye tabel. Datoen
er den tidligste dag, behovsfunktionen kræver satser for (lønrækker og sygeferiegodtgørelsens sygedage).
Brugeren ser derefter en almindelig dateret række, præcis som i en ny sag. Der findes ingen særlig
tilstand for gamle sager.

Betingelser:

1. **Samme behovsfunktion** som dækningskontrollen, kaldt med de samme data: både stamdata og
   EO-oplysninger, fordi sygedagene afhænger af begge. Ingen forenklet udgave kun til indlæsning.
   Dermed kan omlægningen pr. konstruktion ikke udløse A's besked.
2. **De effektive værdier, ikke kun de gemte.** Rækken skal indeholde de brugerbestemte satser, som
   beregningen faktisk bruger i dag. Ved delvist dækkende offentlig overenskomst kan en kolonne have
   været overenskomstleveret på reguleringsdatoen (og derfor udeladt ved gem), mens den på lønnens
   datoer er brugerbestemt; i dag regnes der da med den projicerede 2017-værdi. Den værdi skal skrives
   i rækken, så lønrækkens beløb er uændret (sygeferiegodtgørelsens overenskomstleverede pension ændres
   alene af R1). Værdierne udledes med den eksisterende projektion, ikke en ny.
3. **Tomme felter bevares tomme.** En tom tillægskolonne betyder efter B «aldrig aktuel» og regnes som
   0 – samme betydning som i dag. Et manglende feriefelt forbliver tomt, så den eksisterende fejl er den
   samme som før.
4. **Intet behov (ingen løn eller ingen gyldig løndato):** rækken oprettes med satserne, men uden dato
   (F). Ingen fejl ved indlæsning.
5. **De faste felter bevares i filen.** De bruges stadig ved «Beregningsperiode» (J).
6. **Beløb omlægges også**, så et senere skift til Procent viser de samme tal som i dag. Rækken er
   skjult og irrelevant, så længe Beløb er valgt. De skjulte procentsatser kræver særskilt håndtering:
   de må hverken gå tabt eller blive læst, så længe Beløb er valgt.
7. **Satser, som en overenskomst midlertidigt har overtaget**, skal bevares gennem gem og genåbning,
   så de vender tilbage, hvis overenskomsten fravælges.
8. **Sager gemt med «Beregningsperiode» omlægges ikke.**
9. **Kun den aktuelle EO-sektion** (snapshots gemmes ikke). Almindeligt versionsskifte, migreringstrin i
   `createPersistedSectionLoadAdapter` og opdateret fingerprint-drift-test.
10. **Alle indlæsningsveje.** Genopretning af sessionen ved genindlæsning (F5) er en anden vej end
    `.eo`-indlæsning. Omlægningen skal ske på begge, ellers kan de give forskellige tabeller. Ugyldige
    (afviste) indtastninger i de gamle satsfelter skal følge med over i den nye tabel som afvist tekst,
    ikke ryddes og ikke blive en værdi.

**Prøve.** Alle eksisterende testfiler indlæses, og resultaterne sammenlignes øre for øre med de gamle:
lønrækker, fradrag, totaler, sygeferiegodtgørelse og bilag. **Kun forskelle, der kan føres tilbage til en
rettelse på listen, godtages**, og de skal svare til forudberegnede forventede tal. Enhver anden forskel
er en fejl. Ingen ny fejl, advarsel eller preflight. Testfilerne skal mindst dække Procent og Beløb;
privat, offentlig delvis og ingen overenskomst; ansat på skadedatoen ja/nej; tom løn og tomme satser;
sygeferiegodtgørelse med sygedage før første lønrække; lønrækker over 01-01-2024; skjult Store
Bededag-valg; F5 med afviste indtastninger.

## Godkendte rettelser af beregningsresultater

Udtømmende liste over de rettelser, der må ændre et beløb i en gemt sag (M). Hver rettelse har sin
egen commit, adskilt fra tabelændringen, og sine egne forudberegnede tal.

| # | Rettelse | Hvorfor det nye resultat er korrekt | Kontroleksempel |
|---|---|---|---|
| R1 | Pension ved sygeferiegodtgørelse slås op pr. sygedag, uanset kilde (G). | Sygeferiegodtgørelse optjenes på sygedagene; den sats, der gælder på dagen, er den rigtige. Samme regel som lønindkomsten – ellers to svar på samme spørgsmål. | HK/KL, angivet månedsløn fra 2024, ti sygedage i maj 2025, dagssats 100 kr.: 16,68 % / 1.166,80 kr. → 17,00 % / 1.170,00 kr. |
| R2 | Store Bededagstillæg beregnes fra 01-01-2024 uafhængigt af lønrækkernes opdeling (L). | Samme løn må ikke give forskelligt resultat efter indtastningsmåde. Tillægget gælder løn optjent fra 01-01-2024. | 10.000 kr., 12,5 % ferie, 27-12-2023–05-01-2024 som én række: 11.250,00 → 11.272,50 kr. To rækker: uændret 11.272,50 kr. |
| R3 | Lønindkomstens brugerbestemte satser slås op pr. dato i satstabellen ved angivet løn. | Satserne skal være dem, der gjaldt, da lønnen blev optjent – ikke på den angivne løns dato. For gemte sager giver omlægningen samme satser som før, så R3 ændrer først tal, når brugeren selv tilføjer satsrækker. | Den afgørende prøve (900 / 700 kr.). |

**Til brugerne.** EO-opgørelser gemmes ikke som snapshots. En sag, hvor et dokument allerede er sendt,
kan derfor give andre tal, når dokumentet dannes igen. Rettelserne R1 og R2 nævnes i ændringsnoterne
til den version, der indfører dem, så brugeren kan forklare en eventuel forskel. Der vises ingen besked i
programmet ved indlæsning.

**Skift i samme session (uændret fra den oprindelige plan):**

- Hold daterede satser adskilt fra manuel lønudvikling og dens låste første række.
  Skift tilbage til «Beregningsperiode» skal vise dennes egne oplysninger. Ingen
  automatisk overførsel. Kun én aktiv kilde pr. felt og dato.
- Gem kun brugerinput. Bevar manuelle værdier, når en aftale midlertidigt overtager
  et felt. Test 7 % manuelt, vælg overenskomst, gem, genåbn og fravælg.
  Prøv også «Beregningsperiode» med manuel basis i «Beløb», så angivet løn med
  «Procent», gem, genåbn og skift tilbage. Forelæg påvist tab selvstændigt.
- Bevar gyldigt skjult input. Følg `form-contract.md` §§7.5–7.6 ved afvist tekst,
  skift og Fortryd. En række, hvis røde dato ryddes, må aldrig blive en udateret
  standardsats. Afprøv F5, Fortryd/Gentag, genåbning og fejl under indlæsning.

## Gennemførelse og accept

1. Fastlæg eksempler og forventede beløb med udvikleren. Reproducér de åbne fund med
   den rigtige inputlæser, gemmevej og dokumentkontrol. Hold rettelser med selvstændig
   betydning for beregning eller gamle filer adskilt fra tabelændringen: R1 og R2 får hver sin
   commit, gerne før tabelændringen, så deres talændringer kan efterprøves isoleret.
2. Skriv de trufne beslutninger og fravalg i ejerkontrakterne. Gennemgå især
   `eo-snapshot-contract.md` §15, ferie-, tillægs-, input-, dokument- og
   persistensreglerne. Bevar den låste basisrække for egentlig lønudvikling.
   Opdatér verifikationsdatoer. Definér Zod-schema, stabile række-id'er, feltadresser,
   relevans og kompatibilitetsprøver før beregningskode.
3. Implementér behovsfunktionen, det fælles satsopslag, dækning og validering. Tilslut beregning,
   sygeferiegodtgørelse, indlæsningsomlægning, tabel, fejlliste og dokumenter. Genbrug
   feltmotoren med afslutning ved Enter eller fokus væk, Escape uden ændring og
   ingen genberegning under indtastning. Kontrollér dokumentet igen ved download.
4. Udvid Vitest-prøverne for satser, projektion, skjulte felter, lønrækker,
   indkomstperioder, sygeferiegodtgørelse, dokumenter og gem/genåbn. Kør prøven under «Gemte .eo-filer».
5. Kør den afgørende prøve for dags- og månedsløn, flere ansættelser, måned, uge og
   datoer, bagudrettet indtastning, dubletdato, tom og ugyldig dato, skift på første
   og sidste dag og midt i perioden, pauser, sletning, samtidige satsændringer og
   kolonne udfyldt i én række men tom i en anden.
   Kontrollér særskilt én dag før og på privat dækningsstart samt 2017-grundlag med
   fuldt dækket 2023-løn. Sammenhold lønrække, fradrag, totaler og bilag i øre.
6. Kør `npm run test:e2e` med de berørte brugerrejser, kontrollér tastatur, fokus,
   synlige fejl, dokumentspærring og desktop-skærmbillede samt konsol- og sidefejl.
   Kør projektets kvalitetskontroller. Skriv ændringsnoterne om R1 og R2. Slet planen, når arbejdet er
   gennemført og varige beslutninger er dokumenteret.

---

## Fravalgt og afløst indhold

Bevaret som dokumentation. Hvert punkt angiver, hvad der blev fravalgt, og hvorfor.

### Fravalgte løsninger for første række

Den oprindelige sammenligning (den anbefalede løsning, «Redigerbar dato på alle rækker», er valgt):

| Forslag | Hvad sker der, når løn fra 2023 tilføjes? | Vurdering |
|---|---|---|
| Låst dato følger tidligste lønrække | 9 % flyttes til 2023. Sletning eller rettelse kan flytte datoen igen. Før første løn mangler datoen. | Forkastet. |
| Udateret «Fra start» og daterede ændringer | Datoen flytter sig aldrig, men 9 % bruges automatisk i 2023. Der er ingen huller i datodækningen, heller ingen kontrol af om satsen gjaldt. | Forkastet: opfylder ikke den afgørende prøve for nye indtastninger, og et bilag opdager ikke fejlen for brugeren. Fordelen ved gamle filer opnås i stedet med indlæsningsomlægningen. |
| Redigerbar dato på alle rækker | 9 % bliver stående fra 2024. Brugeren får besked om januar 2023 og kan tilføje en række eller selv ændre datoen. | **Valgt.** |
| Forslag om tidligste løndato, som brugeren aktivt accepterer | Samme sikkerhed som en indtastet dato, hvis forslaget aldrig gælder før accept. | Udskudt: sparer lidt indtastning, men kræver ekstra adfærd ved tomme, rettede og slettede perioder. |

### Gamle sager med «Alle perioder» (afløst af indlæsningsomlægningen)

Oprindelig tekst:

> En dato på første række kræver **ikke** en gættet dato ved indlæsning. Den gamle faste
> værdi kan bevares, indtil brugeren selv etablerer en dateret række. Den undtagelse skal
> være synlig og snæver. Den kan ikke give gamle sager samme sikkerhed uden en beslutning
> fra brugeren.

> **Forslag til kompatibilitet.** Bevar eksisterende felter og deres betydning i filer
> uden den nye tabel. En gammel sag med 9 % og løn i 2024 åbner med samme beløb, uden
> ny advarsel, startdato eller preflight. Vis den faste sats som «Alle perioder» i
> stedet for en opdigtet dato. Ved skift til daterede satser skal brugeren selv angive,
> fra hvornår de 9 % gælder. Tilføjes tidligere løn i en sådan sag, skal brugeren ved
> redigeringen tage stilling til, om de faste satser også gælder dér. Gør det muligt at
> indtaste datoen uden at genindtaste procenterne. Ingen dialog ved selve indlæsningen.
>
> - Afklar om beskyttelsen også skal gælde udvidelse bagud af en eksisterende periode,
>   indsættelse i et hul og sletning efterfulgt af genindtastning. En kontrol baseret
>   alene på den seneste tidligste løndato kan omgås. En enklere, sikrere variant er at
>   kræve dato ved første ændring af lønperioder eller manuelle satser i en gammel sag.
>   Anbefal denne variant, hvis den ekstra indtastning accepteres.
> - Skeln udtrykkeligt mellem fraværende tabel og en ny, tom tabel. Sletning af sidste
>   sats må aldrig genaktivere gamle værdier. Nye ansættelser skal kunne genkendes også
>   efter en gemt tom sag eller oprettelse i «Beløb» eller «Beregningsperiode».
>   Ingen dato, rækkeidentitet eller standardværdi må opfindes ved indlæsning.

**Begrundelse for fravalg:** Udvikleren har tilladt tavse ændringer, der gør gamle filer kompatible.
Omlægningen til én dateret række giver samme beløb ved åbning (bortset fra de godkendte rettelser R1 og
R2, som ikke skyldes omlægningen), men fjerner en særlig tilstand, som
skulle håndteres i resten af sagens levetid (bagududvidelse, huller, slet-og-genindtast, genkendelse af
nye ansættelser, «fraværende» vs. «tom» tabel). Efter omlægningen dækker den almindelige kontrol alle
disse tilfælde. Forbuddet mod at opfinde en dato er overholdt i ånden: datoen udledes deterministisk af
den samme behovsfunktion som kontrollen og er præcis den første dag, satserne allerede blev brugt.
Skelnen mellem fraværende og tom tabel er kun nødvendig inde i indlæsningsadapteren.

### Arvede værdier i tomme celler (fravalgt ved beslutning B)

Forslag i den forudgående vurdering: en tom celle i en senere række betyder «uændret» og viser den arvede
værdi i gråt; ophør tastes som 0.

**Begrundelse for fravalg:** Mineos hidtidige præmis er, at satser tastes igen, også når de er uændrede,
og den skal bevares (udviklerens afgørelse). En tom celle skal entydigt betyde, at satstypen aldrig har
været aktuel. Arv ville give tom celle to betydninger.

### Oprindeligt fuldt sæt med «udtrykkeligt 0 %» og afklaring af eksisterende sager

Oprindelig tekst (arbejdsgang pkt. 3):

> Anbefal et komplet sæt manuelle satser pr. ændring. Kræv udtrykkeligt 0 % for et
> manuelt tillæg, der ikke gælder, hvor nul er tilladt. Bevar feriefeltets egne regler.
> Det koster flere indtastninger, men en tom pensionscelle kan ellers betyde både
> uændret, ophørt og glemt. Ingen automatisk kopiering. Afklar dette før implementering,
> da tomme felter i eksisterende sager ikke må få nye krav.

**Ændring:** Det komplette sæt er bevaret. Kravet om udtrykkeligt 0 % for et tillæg, der *aldrig* har
gjaldt, er erstattet af reglen om helt tomme kolonner (B). Det løser også afklaringen om eksisterende
sager: en omlagt sag har én række, og en tom kolonne betyder det samme som i dag.

### Bekræftelse før sletning (fravalgt ved beslutning C)

Oprindelig tekst (arbejdsgang pkt. 6): «Vis konsekvensen ved sletning af en anvendt række, fx «7 %
fritvalg vil også gælde for marts til december 2024.»»

**Begrundelse for fravalg:** Sletning i Mineos tabeller sker med den fælles slet-knap og kan fortrydes
som ét trin. En særlig dialog her ville være en ny variant af en eksisterende mekanisme. Virkningen ses
straks i tabellen, og sletning af første række fanges af dækningskontrollen.

### Låste celler med tal (afløst af beslutning H)

Oprindelig tekst: «Vis automatisk leverede felter låst med kilden, fx «Overenskomst». Ét tal på en manuel
række kan være misvisende, hvis aftalen ændres midt i rækkens gyldighed.»

**Ændring:** Præciseret til at cellen viser teksten «Overenskomst» og intet tal; tallene pr. periode står
i bilaget.

### De oprindelige åbne beslutninger før kode

Bevaret ordret; afgørelserne står i «Trufne beslutninger».

1. Må brugeren få en blokerende besked for januar 2023, indtil en sats er angivet,
   og skal tabellen gælde begge ansættelsessvar og også ved valgt overenskomst? → **A**
2. Skal en gammel sag med 9 % åbne uændret og først kræve en dato, når brugeren
   ændrer lønperioder eller satser? Skal en ren rettelse af lønbeløbet være undtaget? → **K** (afløst af
   indlæsningsomlægningen; spørgsmålet bortfalder)
3. Skal brugeren ved skift fra 7 til 9 % fritvalg også gentage uændret pension og
   skrive 0 % for tillæg, der ikke findes? Skal sletning vise virkningen før accept? → **B** og **C**
4. Hvilke dage skal dækkes, hvis første månedsløn er for marts, men arbejdet starter
   15. marts? Skal der fortsat kun komme gul advarsel og 0 for manglende private
   overenskomsttillæg, når selve lønnen ligger før aftalens første sats? → **D** og **E**
5. Når pensionen stiger fra 8 til 10 % under sygdom, hvilken sats gælder så før og
   efter skiftet, også på dage uden løn? Hvad skal brugeren se, hvis der ingen
   pensionsoplysning er for en nødvendig sygedag? → **G**

### Fravalgt alternativ for sygeferiegodtgørelse

Én fast pensionssats for hele sygdommen (satsen på skadedatoen). **Begrundelse for fravalg:** satserne
skulle så stadig kunne gælde fra skadedatoen uafhængigt af lønnen, hvilket er en anden opslagsregel end
lønrækkernes – to svar på samme spørgsmål.

### Krav om uændrede beløb ved indlæsning (afløst af beslutning M)

Oprindelig tekst (afsnittet «Gemte .eo-filer»):

> Krav: tidligere gemte filer skal åbne uden fejl, ny advarsel, preflight eller ændret beløb.

**Begrundelse for ændring:** Gennemgangen eftervist med kørende tests, at G og den nødvendige rettelse af
Store Bededagstillægget ændrer resultater, som ingen omlægning af gemte satser kan bevare: pensionen ved
sygeferiegodtgørelse er overenskomstleveret, og tillæggets fejl ligger i beregningen, ikke i input.
Kravet var derfor uforeneligt med G. Udvikleren har accepteret ændrede resultater, når de er juridisk
og matematisk korrekte. Kravet om ingen ny fejl, advarsel eller preflight er uændret; beløbskravet er
erstattet af en udtømmende liste af godkendte rettelser, så testen stadig skelner en godkendt rettelse
fra en utilsigtet ændring.

### Oprindelig formulering om Store Bededagstillæg (afløst af beslutning L)

Oprindelig tekst (afsnittet «Beregning og afledte virkninger»):

> Store Bededagstillæg forbliver automatisk efter de gældende valg. Ingen redigerbar
> kolonne. Uden overenskomst eller manuel regulering kan satsfunktionen give ét segment
> for hele perioden ud fra startdatoen. Prøv 27-12-2023 til 05-01-2024 med og uden
> et fritvalgsskift 03-01-2024. Et fritvalgsskift må ikke bestemme, hvornår tillægget
> begynder. Efterprøv hele beregningsvejen og forelæg enhver talændring særskilt.

**Begrundelse for ændring:** Prøven er gennemført og afslørede to eksisterende fejl (skjult valg virker;
resultatet afhænger af lønrækkernes opdeling). Talændringen er forelagt og godkendt som R2. Den
foreslåede løsning genbruger segmenteringen og `erStoreBededagstillaegRelevant` frem for at indføre en
særskilt regel. Et alternativ – aldrig at beregne tillægget ved angivet løn – er fravalgt, fordi den
faktisk optjente løn skal medtage et tillæg, skadelidte faktisk har fået, og fordi det ville ændre
resultatet i de sager, hvor det skjulte valg i dag er tilvalgt.
