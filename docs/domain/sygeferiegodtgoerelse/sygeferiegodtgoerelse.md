# Sygeferiegodtgørelse

Faglig reference for sygeferiegodtgørelse (`SFGG`). De bindende regler for Erstatningsopgørelsens snapshot
og perioder står i `src/contracts/eo-snapshot-contract.md` og `src/contracts/periodisering-contract.md`.
Begreberne feriepenge, feriegodtgørelse og ferietillæg står i `src/contracts/feriepenge-begreber-contract.md`.

---

## Del 1: Faglig forretningslogik

### 1. Grundidé og beregningsobjekt

SFGG er udtryk for forskellen i feriepengeoptjening efter en skade.

Den overordnede beregningsidé er:
- at identificere feriepengeoptjeningen før skaden eller før det relevante sygefravær
- at identificere feriepengeoptjeningen i SFGG-perioden
- at opgøre differencen efter de særlige regler nedenfor

I denne sammenhæng bruges `feriepenge` som fællesbetegnelse for:
- feriegodtgørelse
- ferietillæg

Kun lønindkomst indgår i SFGG-beregningen.
Offentlige ydelser indgår aldrig.

Hvis der er flere ansættelsesforhold, beregnes SFGG fuldstændigt separat for hvert ansættelsesforhold.
Der må ikke ske sammenblanding mellem ansættelsesforholdene.

### 2. Referencesats

Der skal beregnes eller fastlægges en referencesats.
Referencesatsen er feriepenge pr. relevant dag.

Der findes tre hovedmodeller:
- ferielovens referencesats
- overenskomstbestemt referencesats
- manuelt angivet referencesats

#### 2.0. Beregningsteknisk princip: feriepengesatsen for SFGG er altid 12,5 %

Dette er et bærende, ufravigeligt princip for hele SFGG-beregningen.

Når sygeferiegodtgørelse **ikke** udgør en overenskomstbestemt eller en manuelt angivet sats – altså når den i stedet beregnes som en **procentdel af den ferieberettigede løn** – er den anvendte feriepengeprocent **altid 12,5 %**.

Konkret betyder det:
- Den feriepengesats, brugeren har indtastet for lønindkomsten i ansættelsesforholdet (`feriePct`), bruges **aldrig** til at beregne sygeferiegodtgørelse. Den indtastede sats er ofte overenskomstforhøjet (fx 14,5 %) og dækker tillæg, der ikke indgår i SFGG.
- De 12,5 % anvendes **begge** steder, hvor feriepenge indgår i SFGG-beregningen:
  - i selve referencesatsen (jf. afsnit 2.1 og 5), og
  - i fradraget for feriepenge modtaget i perioden (jf. afsnit 5).
- Princippet gælder de spor, hvor SFGG beregnes som en procentdel af lønnen: ferielovens model og overenskomstmodellen, når overenskomsten beregnes efter ferieloven (eventuelt med en alternativ referenceperiode).
- Princippet er **ikke** relevant for direkte overenskomstsatser eller manuelt angivne satser, fordi disse satser ikke afledes som en procentdel af lønnen.

Som dokumentation i selve beregningsdokumentet (PDF/Word) gælder desuden: når lønindkomsten regnes med en feriegodtgørelse, der afviger fra 12,5 %, **og** sygeferiegodtgørelse beregnes som en procentdel af lønnen, skal der fremgå en note om, at sygeferiegodtgørelse beregnes med 12,5 % af den ferieberettigede løn (jf. afsnit 9.2).

**Sygeferiegodtgørelsen er den samme, uanset om skadelidte er fuldt eller delvist uarbejdsdygtig,** og trækkes fra i begge
tilstande (udviklerens afgørelse). Ved delvis uarbejdsdygtighed og løn under ferie indeholder den forventede løn kun
ferietillægget, mens fradraget fortsat er 12,5 %. Det ligner en fejl, men er tilsigtet og må ikke «rettes». Eksempel: 35.000 kr. i
løn og halv løn efter en delvis raskmelding giver et fradrag på 12,5 % af 17.500 kr., ca. 2.188 kr. om måneden. Reguleringen bruger
altid lønnen med feriegodtgørelse.

#### 2.1. Ferielovens model

Udgangspunktet er en referenceperiode på 4 uger.

Brugeren angiver referenceperioden manuelt med:
- fra-dato
- til-dato

Regler for denne model:
- systemet må ikke kontrollere, om perioden er præcis 4 uger
- referenceperioden må gerne ligge efter skadedatoen
- begge datoer skal ligge før den første indtastede TAF-periodes start
- forklaringstekst må ikke låse forståelsen til "inden skaden", men skal afspejle, at perioden er referenceperiode før sygefraværet
- en referenceperiode uden løn er en fejl i indtastningen: fra-datoen får rød ring, og opgørelsen spærres med
  «Der er ingen løn i referenceperioden (dd-mm-åååå – dd-mm-åååå) – angiv perioden før sygeforløbet». En samlet
  negativ løn spærrer med sin egen besked

**Korrekt og forventet adfærd: referenceperioden er fri** (udviklerens afgørelse). De 4 uger er
vejledende. Perioden må afvige fra 4 uger og må ligge på et hvilket som helst tidspunkt før første TAF-periode, også
langt før skaden:
- ved månedsløn er det forventet og korrekt at bruge en hel kalendermåned i stedet for 4 uger – lønnen tastes
  månedsvis, så perioden svarer til nøjagtig én lønseddel, og beregningen bliver let at efterprøve
- afspejler den seneste lønseddel ikke skadelidtes normale lønniveau, bruges en lønseddel længere tilbage i tiden

Programmet kontrollerer derfor hverken periodens længde eller dens placering (ud over grænsen før første TAF-periode)
og giver ingen advarsel om det.

**Bærende princip: referenceperioden må ikke bindes til skadedatoen** (udviklerens afgørelse). Det må
aldrig igen foreslås eller lægges til grund, at perioden skal slutte før skadedatoen. Skadelidte arbejder ofte videre
et stykke tid efter skaden, før sygemeldingen; andre sygemeldes straks, men får fuld løn under sygdom i en periode. I
de tilfælde er det ofte relevant med en periode, der begynder før skadedatoen og strækker sig hen over den, eller som
først begynder efter den. Den eneste tidsgrænse er første TAF-periode – tilsvarende er det for beregningsperioden kun
overlap med TAF-perioden, der er forbudt. Princippet er test-sikret i
`erstatningsopgoerelseReaderProjection.test.ts` («accepterer en referenceperiode efter skadedatoen …»).

Referencesatsen beregnes som:

```text
referencesats = (loenPlusLoen2PlusIkkePensLoen i referenceperioden x FP-sats) / relevante dage i referenceperioden
```

Kun den almindelige feriepengeprocent (`FP-sats`) indgår i referencesatsen.
Andre tillæg som fritvalg, SH/SO og Store Bededag indgår ikke i referencesatsen.

`FP-sats` er her **altid de lovbestemte 12,5 %** (afsnit 2.0).

#### 2.2. Relevante dage i referenceperioden

Optællingen afhænger af, hvordan TAF beregnes:
- hvis TAF beregnes som arbejdsdage, bruges arbejdsdage
- hvis TAF beregnes som måneder, bruges kalenderdage

Ved arbejdsdagsmodellen reduceres optællingen med:
- SH-dage
- daterede feriedage
- fraværsdage uden løn

Ved månedsmodellen reduceres optællingen kun med:
- daterede feriedage
- fraværsdage uden løn

Ved optælling af daterede feriedage gælder:
- hvis SFGG beregnes på kalenderdage, tæller alle kalenderdage i ferieperioden med, herunder lørdag og søndag
- hvis SFGG beregnes på arbejdsdage, tæller kun mandag-fredag med
- en SH-dag kan aldrig samtidig tælle som feriedag

Brugeren indtaster ikke SH-dage særskilt i SFGG-delen.
SH-dage skal komme fra den eksisterende centrale funktionalitet.

Brugeren indtaster ikke feriedage særskilt i SFGG-delen.
Feriedage skal komme fra de daterede ferieperioder, som allerede bruges centralt.

Ferieperioder behandles som fælles for alle ansættelsesforhold i SFGG-beregningen.

Feltet «Evt. ferie- og fraværsdage uden løn» følger derfor disse maksimumregler (den præcise grænse står i §8.3):
- ved arbejdsdagsmodellen: maksimalt de resterende arbejdsdage efter fradrag af SH-dage og daterede feriedage
- ved månedsmodellen: maksimalt periodens samlede kalenderdage efter fradrag af daterede feriedage

Hvis referenceperioden efter disse fradrag ikke indeholder nogen relevante dage, skal referenceperiodens datofelter markeres med fejl.

### 3. Overenskomster

Overenskomster kan fravige ferielovens SFGG-regler.

Når en overenskomst finder anvendelse, går dens regler forud for ferieloven i det omfang, overenskomsten faktisk fraviger.

Det afgørende triggerpunkt er, om ansættelsesforholdet er angivet som overenskomstdækket, og hvilken overenskomst der er valgt.

#### 3.1. Krav til overenskomstdata

Alle overenskomster skal have en eksplicit og konstant oplysning om, hvorvidt de fraviger ferielovens regler om SFGG.

Der skal være en eksplicit boolean:
- `true`, hvis overenskomsten fraviger ferielovens regler om SFGG
- `false`, hvis overenskomsten ikke fraviger ferielovens regler om SFGG

Dette må ikke udledes via en dynamisk formel.

Hvis en overenskomst mangler denne oplysning, er det en systemteknisk fejl.

Oplysningen ligger i overenskomstens `sfggPolicy` (`src/data/overenskomstRates.ts`) og håndhæves ved modul-load
(`assertValidSfggPolicy`).

Domæneregler:
- ingen af de offentlige overenskomster på listen fraviger ferielovens regler om SFGG. De får alle samme `sfggPolicy` af `offentligOverenskomst`
- en ny offentlig overenskomst behandles også som ikke-fravigende, indtil andet fastlægges

#### 3.2. To typer fravigelse

En overenskomst kan fravige på to kendte måder.

##### Type 1: Samme beregningsprincip, anden referenceperiode

Her gælder fortsat ferielovens beregningsprincip for referencesatsen.
Fravigelsen består alene i, at referenceperioden ikke er 4 uger.

Den alternative referenceperiode skal defineres konkret pr. overenskomst.
Den må ikke hardcodes som en generel regel.

##### Type 2: Direkte referencesats

Her bruges der ikke referenceperiode.
Overenskomsten angiver referencesatsen direkte.

Nogle overenskomster har én sats.
Andre har flere satser afhængigt af:
- faglært eller ufaglært
- København eller provinsen

I så fald skal brugeren vælge mellem præcis disse fire værdier:
- `Faglært-København`
- `Faglært-Provinsen`
- `Ufaglært-København`
- `Ufaglært-Provinsen`

#### 3.3. Arbejdsgiverbetalt sygeløn efter overenskomst

Der skal være en separat boolean på overenskomsten for, om der ikke er ret til SFGG, så længe arbejdsgiver betaler sygeløn.

Hvis denne boolean er `true`:
- skal programmet udlede sygelønsperioder fra lønindtastningerne på det konkrete ansættelsesforhold
- en lønperiode med indtastet løn skal behandles som en periode med arbejdsgiverbetalt sygeløn
- en lønperiode uden indtastet løn skal ikke behandles som arbejdsgiverbetalt sygeløn
- der må ikke beregnes SFGG i disse perioder

Hvis der er huller mellem sådanne perioder, skal der beregnes SFGG i hullerne, hvis hullerne indeholder relevante dage, som ikke allerede er undtaget.

### 4. Udvikling i satsen over tid

Referencesatsen kan ændre sig over tid i følgende tilfælde:

#### 4.1. Direkte overenskomstsats

Hvis referencesatsen fremgår direkte af overenskomsten:
- anvendes den relevante sats frem til den dato, hvor overenskomstdata angiver en forhøjelse
- fra denne dato anvendes den nye sats

Satsen følger overenskomstens egne daterede satser og reguleres ikke yderligere med TAF-reguleringen,
heller ikke når ansættelsesforholdets reguleringsform er fx KRL eller Statistik.

Dage med krav, men uden en overenskomstsats (fx før overenskomstens første direkte sats), indgår ikke i beregningen,
men spærrer opgørelsen med linjen «Dagssats kunne ikke fastsættes for den valgte overenskomst i TAF-perioden» – også
når kun nogle af dagene mangler sats (`foersteDagUdenSats` i `sfggResult.ts`). Ellers ville dagene udelades uden
besked.

#### 4.2. Sats beregnet fra en referenceperiode

Fastsættelse og udvikling af satsen er adskilt. Både Ferieloven og overenskomstens ferielovsmodel følger
ansættelsesforholdets valgte reguleringsform, uanset overenskomstdækning. Satsens basis er
referenceperiodens slutdato, som kan ligge før TAF-perioden og lønnens reguleringsdato:

`dagssats(dag) = referencesats × regulering(dag) / regulering(referenceperiodens slutdato)`

Der bruges kildeindeks eller lønpakkeværdier i fuld præcision. Den resulterende dagssats afrundes til øre
før dagtællingen.

KL-lønaftaler er en særskilt, godkendt regel: SFGG-dagssatsen har sin egen kæde med
referencesatsen som basis på referenceperiodens slutdato. Hvert efterfølgende KL-trin anvendes på
den foregående afrundede dagssats, som afrundes til øre igen. Den samme regel gælder i alle sager, også
når ansættelsesforholdet ikke har lønindkomst i TAF-beregningsperioden. TAF-lønnens størrelse og
reguleringsdato indgår ikke i denne kæde. Bilaget viser de faktisk anvendte trin, aldrig akkumuleret
regulering eller et forhold mellem to TAF-kædelønninger. Eksempel: 250,00 kr. pr. 31-01-2022 giver
256,38 kr. fra 01-10-2022, 257,15 kr. fra 01-04-2023 og 260,36 kr. fra 01-10-2023.
For de øvrige former afrundes det viste akkumulerede indeks til to decimaler; de faktiske kildeværdier
bevares til forklaring.
Reguleringsopslaget gælder også trin uden TAF-arbejdsdage, fx når løse feriedage fjerner et lønsegment.

Referenceperiodens slutdato før reguleringskildens første sats blokerer beregningen («Referenceperioden slutter
før reguleringsgrundlagets første sats (dd-mm-åååå). Vælg en anden reguleringsform.»). De to manuelle
reguleringsformer har ingen historiske værdier: slutter referenceperioden før reguleringsdatoen, anvendes
reguleringsdatoens niveau (advarslen står i §9.4). Ved reguleringsformen Ingen er satsen konstant.

#### 4.3. Manuel dagssats

En manuelt angivet dagssats er bevidst konstant gennem hele perioden. Den vil typisk være fastlagt ved
forlig med skadevolder, hvor der ikke er aftalt senere udvikling. Den følger derfor ingen TAF-regulering.

### 5. Beregning af kravet

Selve SFGG-kravet beregnes i følgende trin:

```text
referencesats = (loenPlusLoen2PlusIkkePensLoen i referenceperioden x FP-sats) / antal relevante dage i referenceperioden
```

Dernæst:

```text
(antal relevante dage i SFGG-perioden x referencesats)
- feriepenge af sygeløn i SFGG-perioden
- allerede betalt SFGG i perioden
= beregnet SFGG-krav
```

Feriepenge modtaget i perioden skal beregnes automatisk som feriepenge af sygeløn med tillæg af arbejdsgivers pension på feriepengebeløbet.
Pensionen udgår i dette afsnits formler for offentligt ansatte (se nederst i afsnittet).

Beregningen skal ske pr. dag i SFGG-perioden:

```text
dagens fradrag = (dagens loenPlusLoen2PlusIkkePensLoen x FP-sats) tillagt dagens AG-pension
```

Den samlede fradragslinje er summen af disse daglige beløb:

```text
feriepenge modtaget i perioden (+ AG-pension) = sum(dagens fradrag)
```

Fradraget omfatter feriepenge fra alle arbejdsgivere, også arbejdsgivere uden eget SFGG-krav (fx et nyt job
efter skaden). Hver modtaget krone fratrækkes dog kun én gang på tværs af SFGG-kravene. For hver dag gælder:

- hvert SFGG-krav fratrækker sine egne feriepenge for dagen
- feriepenge for dagen fra arbejdsgivere uden SFGG-krav den dag fordeles mellem dagens SFGG-krav i forhold til
  kravenes dagsbeløb (dagssats inkl. AG-pension)

Har kun ét ansættelsesforhold SFGG-krav, fratrækker det derfor alle arbejdsgiveres feriepenge for dagen
(udviklerens afgørelse). Ellers ville samme krone blive fratrukket flere gange.

Kun den almindelige feriepengeprocent indgår i dette fradrag.
Fritvalg, SH/SO og Store Bededag indgår ikke.

`FP-sats` i både referencesatsen og dette fradrag er altid de lovbestemte 12,5 % – aldrig den feriepengesats, brugeren har indtastet for lønindkomsten (jf. afsnit 2.0).

Pension må kun beregnes af feriepengebeløbet i fradragslinjen, ikke af den underliggende løn endnu en gang.
Hvis pensionssatsen ændrer sig i SFGG-perioden, skal hver dag beregnes med den pensionssats, der gælder netop den dag.

`Allerede betalt SFGG i perioden` er ét samlet manuelt indtastet beløb pr. ansættelsesforhold i den konkrete EO-periode.

I bruttokravet lægges arbejdsgivers pensionsbidrag til.
Pensionsprocenten følger ansættelsesforholdets almindelige pensionssats.

**Offentligt ansatte får ikke pension af sygeferiegodtgørelsen.** Der er ikke fundet hjemmel til det i aftalerne. Pensionen indgår da hverken i
kravet eller i fradraget for feriepenge af sygeløn (`sfggSegmentering.ts`).

SFGG-perioden følger som udgangspunkt TAF-perioden, men kan afkortes af:
- første sygedag-reglen efter 1. januar 2015
- bortfald under arbejdsgiverbetalt sygeløn
- ansættelsesophør
- 4-månedersgrænsen ved skader før 1. januar 2015

### 6. Tidsmæssige regler

#### 6.1. Skader før 1. januar 2015

Hvis skadedatoen er før `1. januar 2015`:
- beregnes SFGG fra første sygedag
- er retten tidsbegrænset til højst 4 måneder

Hver sygedag beregnes som:

```text
1 / x måned
```

hvor `x` er:
- antal arbejdsdage i måneden, når SFGG beregnes på arbejdsdage
- antal kalenderdage i måneden, når TAF beregnes som måneder

Ved arbejdsdagsmodellen gælder desuden:
- dage uden ret til SFGG på grund af SH-dage tæller ikke med
- dage uden ret til SFGG på grund af daterede feriedage tæller ikke med
- dage uden ret til SFGG alene fordi arbejdsgiver betaler sygeløn, tæller alligevel med til 4-månedersgrænsen

#### 6.2. Skader fra og med 1. januar 2015

Hvis skadedatoen er fra og med `1. januar 2015`:
- beregnes SFGG først fra anden sygedag
- er retten tidsubegrænset

Hvis der er tale om første erstatningsopgørelse:
- skal den første TAF-dag udgå af SFGG-beregningen
- hvis der er flere adskilte TAF-perioder, er det kun den kronologisk første sygedag i hele forløbet, der udgår

Hvis der samtidig gælder bortfald under arbejdsgiverbetalt sygeløn:
- skal den første sygedag-regel anses for opfyldt af den første sygedag i hele TAF-forløbet, også hvis denne dag allerede ligger i en periode uden ret til SFGG på grund af arbejdsgiverbetalt sygeløn
- den første dag efter ophør af arbejdsgiverbetalt sygeløn må derfor ikke udgå som en ekstra "første sygedag"

Hvis der ikke er tale om første erstatningsopgørelse, beregnes SFGG på alle TAF-dage.

#### 6.3. Kobling til TAF-perioden

SFGG beregnes i samme periode som den indtastede TAF-periode.
Der må ikke være en særskilt SFGG-periodeindtastning.

Når SFGG beregnes på arbejdsdage:
- udgår SH-dage
- udgår daterede feriedage
- udgår øvrige fraværsdage uden løn

Når SFGG beregnes på kalenderdage:
- udgår SH-dage ikke
- udgår daterede feriedage, og her tælles hele ferieperiodens kalenderdage med, herunder lørdag og søndag
- udgår øvrige fraværsdage uden løn
- en SH-dag udgår dog ikke som feriedag, fordi en SH-dag aldrig samtidig er en feriedag

#### 6.4. Ophør ved ansættelsesophør

Retten til SFGG ophører automatisk ved ansættelsesophør.

Dette ophør skal ske:
- uden fejlmeddelelse
- men med oplysning i PDF om dato og årsag

Ophørsdatoen er sidste dag med ret til SFGG.

Manglende lønindkomst i længere tid må aldrig i sig selv stoppe SFGG automatisk.
Den situation må højst give en advarsel om muligt stiltiende ophør.

### 7. Særlig 4-månederslogik før 2015

Når skaden er før `1. januar 2015`, bruges de indtastede TAF-perioder som grundlag for 4-månederstællingen.

Retten er sammenlagt 4 måneder fra tilskadekomsten, uanset omstændighederne, så længe skadelidte er sygemeldt –
i programmet udtrykt ved TAF-perioder. En ny erstatningsopgørelse starter **ikke** en ny 4-månedersperiode
(udviklerens afgørelse). Optællingen omfatter derfor ALLE indtastede TAF-perioder, også dem, der
ligger før opgørelsens egen periode («Vedrører perioden»); selve kravet beregnes fortsat kun for opgørelsens
periode. Er grænsen nået før opgørelsens periode, er kravet `0,00 kr.`, bilaget oplyser ophørsdatoen, og der gives
ingen fejl.

Der er ingen særskilt grid til supplerende sygeperioder.
I stedet vises en advarselstekst til brugeren om, at samtlige TAF-perioder siden skaden skal være indtastet, for at 4-månedersgrænsen beregnes korrekt.

Der skal tælles unikke datoer.
Overlappende perioder må aldrig medføre dobbeltoptælling.

Optællingsmetoden afhænger af `TAF beregnes som`:
- ved arbejdsdage tælles kun arbejdsdage med fradrag for SH-dage og daterede feriedage
- ved måneder tælles kalenderdage uden fradrag for ferie og SH-dage

Særlig regel ved bortfald under arbejdsgiverbetalt sygeløn:
- hvis en overenskomst eller manuel SFGG-regel medfører, at der ikke beregnes SFGG under arbejdsgiverbetalt sygeløn, tæller disse dage stadig med ved optællingen af de 4 måneder
- disse dage skal altså tælle med til 4-månedersgrænsen, men ikke til selve SFGG-kravet

Resultatet skal være én konkret dato:
- den dato, hvor summen bliver `>= 4` måneder

Denne dato er sidste dag med ret til SFGG.

Hvis der ikke er indtastet nogen TAF-perioder, accepteres tomt resultat.
Det er ikke fejl eller advarsel, at TAF-perioderne ikke nødvendigvis dækker et sammenhængende sygdomsforløb.

### 8. UI-flow

#### 8.1. Første valg

SFGG-sektionen vises pr. ansættelsesforhold som en del af lønindkomst-fanen, betinget af at ansættelsesforholdet er markeret som ansat på skadestidspunktet, og at TAF beregnes.

Det første og indledende valg er dropdownen:

`Sygeferiegodtgørelse beregnes ud fra`

Dropdownen har præcis disse fire valgmuligheder, i denne rækkefølge:
- `Overenskomst`
- `Ferieloven`
- `Manuelt angivet`
- `Ingen`

#### 8.2. Valg: Overenskomst

Hvis brugeren vælger `Overenskomst`, afhænger de efterfølgende felter af overenskomstens SFGG-regler.

Hvis overenskomsten ikke fraviger ferieloven:
- skal visningen svare til `Ferieloven`

Hvis overenskomsten kun fraviger ved anden referenceperiode:
- skal visningen svare til `Ferieloven`
- men forklaringsteksten skal oplyse den konkrete referenceperiode

Hvis overenskomsten bruger direkte referencesatser og er differentieret:
- skal der vises dropdown med de fire satsvalg

Hvis overenskomsten bruger direkte referencesatser uden differentiering:
- skal denne dropdown ikke vises

#### 8.3. Valg: Ferieloven

Hvis brugeren vælger `Ferieloven`, skal der vises:
- linjen `Referenceperiode` med `Fra` og `Til`
- linjen `Evt. ferie- og fraværsdage uden løn (kalenderdage)` – eller `(arbejdsdage)` – med integerfelt; enheden
  følger opgørelsen af sygeferiegodtgørelsen: kalenderdage, når kilden går via en referenceperiode og TAF opgøres i
  måneder, ellers arbejdsdage (`resolveSfggDayBasis`)

Der er ingen fast forklarende tekst om «4 uger før sygefraværet»: perioden er fri (§2.1). Etiketten
`Referenceperiode` har i stedet et info-ikon med tooltippen «Udgangspunktet er 4 uger før sygeforløbet. Ved månedsløn
bruges typisk en hel kalendermåned, så perioden svarer til én lønseddel. Perioden kan ligge længere tilbage, hvis de
seneste lønsedler ikke afspejler det normale lønniveau.» Ved en overenskomst, der følger ferieloven med egen længde,
står dens længde (`referenceperiodeLabel`) i stedet for «4 uger».

Bilaget skriver «Opgøres som den gennemsnitlige feriepengebetaling i referenceperioden.» og påstår ingen længde;
linjerne lige under viser den faktiske periode og antallet af dage.

For datofelterne gælder: en dato på eller efter første TAF-dag får rød ring med «Datoen skal ligge før første
TAF-periode (dd-mm-åååå)».

For integerfeltet gælder:
- minimum = `0`
- maksimum = de dage i referenceperioden, der er tilbage efter fradrag af ferie (og ved arbejdsdage SH-dage),
  **minus én**, så der altid er mindst én dag at dele lønnen med. Et højere tal giver rød ring med fx «Højst 27
  fraværsdage – referenceperioden har 28 kalenderdage» (`sfggReferenceperiodeRules.ts`)

**Enhedsskift kræver bekræftelse.** Enheden er ikke et valg på feltet, og TAF-enheden er sagsbred: «Beregnes ud
fra» og ét korts «Løn på helligdage» eller «Fuld løn under ferie» kan skifte enheden på alle kort. Et sådant valg,
der flytter enheden for et allerede indtastet antal (> 0), åbner bekræftelsen «Fraværsdagene skifter enhed»; valget
committes først ved «Ja, skift», og ét undo fortryder det (`useSfggEnhedsskiftBekraeftelse`,
`critical-action-contract.md`). Tallet omregnes ikke, fordi fraværets datoer ikke kendes. Enhedsskift via datoer,
lønrækker eller sletning af et ansættelsesforhold sker bevidst uden bekræftelse.

#### 8.4. Valg: Manuelt angivet

Hvis brugeren vælger `Manuelt angivet`, skal der vises:
- `Dagssats for sygeferiegodtgørelse (mandag-fredag)`
- `Beløbet er i henhold til`
- `Først sygeferiegodtgørelse efter ophør af sygeløn`

Togglens default er `nej`.
Hvis togglen sættes til `ja`, skal samme logik bruges som ved overenskomstbestemt bortfald under arbejdsgiverbetalt sygeløn.

Sygelønnen læses af kortets lønrækker i erstatningsperioden. Er der ingen, beregnes sygeferiegodtgørelse for hele
perioden; togglen har en info-tooltip, der siger det, og «Fejl og advarsler» viser den gule linje «Der er ikke
registreret sygeløn i EO-perioden – angiv sygelønnen som lønrækker, ellers beregnes sygeferiegodtgørelse for hele
perioden» – også ved en overenskomst med bortfald under sygeløn.

En manuel dagssats over en dags registreret løn fra samme ansættelsesforhold er usædvanlig – typisk en ekstra
nulgruppe. Den giver gul ring og den gule linje «Dagssatsen (… kr.) er højere end en dags løn (… kr.) – kontrollér
beløbet»; satsen bruges fortsat. En dags løn er lønrækkernes samlede løn delt med deres arbejdsdage efter SH-dage
og ferie (`resolveSfggManuelDagssatsAdvarsler`).

#### 8.5. Valg: Ingen

Hvis brugeren vælger `Ingen`:
- beregnes der ikke SFGG
- genereres der ikke nogen SFGG-side i PDF

### 9. Output, PDF og advarsler

#### 9.1. Tabelvisning

SFGG-beregningen skal kunne vises:
- som særskilt side i erstatningsopgørelse-PDF'en, hvis brugeren har valgt bilaget på EOBeregningTab

Tabellen har kolonnerne:
- `Fra-dato`
- `Til-dato`
- `Feriepenge-sats`
- `AG-pension`
- `Antal arbejdsdage` eller `Antal kalenderdage`
- `Samlet`

Der skal være en `I alt`-række, når tabellen indeholder mere end én datalinje.

`Samlet` er kravet inklusive arbejdsgivers pensionsbidrag før fradrag:

```text
(sats x antal dage) tillagt AG-pension
```

De efterfølgende fradrag hører til nettoopgørelsen efter tabellen og må ikke indbygges i tabellens `Samlet`.

Ved skader før `1. januar 2015` dokumenteres 4-månedersgrænsen med en forklaringslinje (jf. §9.2)
i opgørelsens bilag. Der vises
ikke en særskilt tabel over de perioder, der tælles op mod de 4 måneder; forklaringslinjen med den
konkrete ophørsdato er tilstrækkelig.

#### 9.2. PDF-oplysninger

PDF'en skal kunne oplyse:
- at SFGG ophørte på en bestemt dato på grund af ansættelsesophør
- at SFGG ophørte på en bestemt dato, fordi 4-månedersgrænsen blev nået
- at bestemte perioder er undtaget på grund af arbejdsgiverbetalt sygeløn efter overenskomsten
- at sygeferiegodtgørelse beregnes med 12,5 % af den ferieberettigede løn, når SFGG beregnes som en procentdel af lønnen, og den feriegodtgørelse, lønindkomsten regnes med, afviger fra 12,5 % (jf. afsnit 2.0). Et ferietillæg sammenlignes efter omregningen: 1 % uden ret til 6. ferieuge er 12,5 % og giver ingen note. Noten «Satsen udgør 12,5 % af den ferieberettigede løn.» vises i referencesats-blokken, umiddelbart efter linjen «Opgøres som den gennemsnitlige feriepengebetaling i referenceperioden.» og før referenceperioden.

Kravets forklaring siger, hvorfra satsen reguleres (her ved arbejdsdage): «Kravet beregnes per arbejdsdag med referencesatsen reguleret
efter lønudviklingen fra referenceperiodens slutdato.» – eller «… fra reguleringsdatoen (dd-mm-åååå).», når en
manuel reguleringsform regulerer derfra (§4.2). Ændres satsen ikke, står der blot «Kravet beregnes per arbejdsdag
med referencesatsen.», og afsnittet «Regulering af referencesatsen» trykkes kun, når satsen faktisk ændres.

Hvis både sygelønsperioder og senere ansættelsesophør er relevante, skal begge forklaringer vises i denne rækkefølge:
- først forklaring om ret først efter ophør af sygeløn
- derefter forklaring om ansættelsesophør

Teksten ved ansættelsesophør skal oplyse ophørsdatoen og årsagen.
Verbet afhænger af, om ophørsdatoen er passeret på opgørelsestidspunktet:
- er datoen passeret, bruges `bortfaldt`
- er datoen fremtidig, bruges `bortfalder`

Ved skader før `1. januar 2015` skal PDF'en oplyse, at retten er tidsbegrænset til 4 måneder, og angive den konkrete ophørsdato.

Ordlyden er låst (udviklerens afgørelse; `document-output-contract.md` §A11 pkt. 11, `sfggEngine.test.ts`). Bilaget
skriver, med datoen i højre kolonne (`formatSfggAfkortningPdfLine`):
- «Retten bortfaldt ved ansættelsesforholdets ophør» / «Retten bortfalder ved ansættelsesforholdets ophør»
- «Skaden er før 01-01-2015 og retten er begrænset til 4 måneder, som ophørte» – ved en erhvervssygdom «Skaden er
  anmeldt før 01-01-2015 …».

#### 9.3. Advarsel om muligt stiltiende ophør

Hvis der fortsat beregnes SFGG for et ansættelsesforhold 6 måneder efter sidste registrerede lønindkomst, skal der vises én samlet advarsel pr. ansættelsesforhold.

**Formål og alvor.** Fortsætter brugeren ukritisk med at opgøre sygeferiegodtgørelse længe
efter, at skadelidtes tilknytning til arbejdsgiveren er ophørt, kan det give alvorlige fejlberegninger. Advarslen skal
derfor gives, men kun i det omfang den afspejler, at der ikke længere er nogen form for lønydelse fra arbejdsgiveren:
de 6 måneder regnes fra udløbet af den seneste lønperiode fra arbejdsgiveren. Advarslen er gul og ikke-blokerende.

- **Lønydelse fra arbejdsgiveren** er enhver lønrække med et positivt beløb i lønkolonnerne (løn, sygeløn og løn efter
  ophør indtastes alle som lønrækker) og – i Beløb-tilstand, hvor de er indtastede beløb – også i «FP/FV/SH/SO/St.B.»
  eller «Arb.g. Pension». I Procent-tilstand er de to afledt af lønkolonnerne og tæller ikke selvstændigt.
- **Uden nogen registreret lønydelse** regnes de 6 måneder fra sygeferiegodtgørelsens første dag, og teksten udelader
  datoen.
- Afgrænsningen gælder kun advarslen; hvilke dage der beregnes SFGG for, er uændret.

Advarselsteksten er den samme på kortet (med gul markering) og i «Fejl og advarsler», hvor linket fører til togglen
«Opsagt fra stillingen». Begge læser samme beregnede liste (`findSfggSixMonthWarningEmploymentIds`) og samme tekst
(`buildSfggSeksMaanederBesked`), så de ikke kan drive fra hinanden:

`Der er ikke registreret løn fra <ansættelsesforhold> efter dd-mm-åååå. Er skadelidte opsagt, angives det under 'Opsagt fra stillingen' – retten til sygeferiegodtgørelse ophører da.`

Uden registreret lønydelse: `Der er ikke registreret løn fra <ansættelsesforhold>. Er skadelidte opsagt, …` (resten
som ovenfor).

#### 9.4. Advarsel om en gammel referenceperiode ved manuel regulering

Ved lønudviklingsformerne «Manuelt angivet» og «Manuel procentsats» regnes referenceperiodens løn som lønnen på
reguleringsdatoen. Slutter referenceperioden mere end 12 måneder før reguleringsdatoen, får til-datoen gul ring, og
«Fejl og advarsler» viser den gule linje «Referenceperioden slutter mere end 12 måneder før reguleringsdatoen
(dd-mm-åååå) – satsen er regnet med lønnen på reguleringsdatoen uden regulering».

---

## Del 2: Implementering

Implementationen ligger især i:
- `src/schemas/formSchemas/sections/erstatningsopgoerelseSchemas.ts` – persisteret model (`sfggAnsaettelsesforhold`)
- `src/components/pages/erstatningsopgoerelse/loenindkomst/SygeferiegodtgoerelseSection.tsx` – sektionen pr. ansættelsesforhold
- `src/validators/erstatningsopgoerelseValidator.ts` og `src/domain/erstatningsopgoerelse/sfggReferenceperiodeRules.ts`
  – validering; referenceperiodens regler (ingen relevante dage, maksimum for fraværsdage, før første TAF-periode,
  uden løn) projekteres til feltets egen adresse med rød ring og én linje med link i «Fejl og advarsler»
- `src/domain/erstatningsopgoerelse/engines/sfggEngine.ts`, `sfggAnsaettelsesforhold.ts`, `sfggKilde.ts`,
  `sfggReferencesats.ts`, `sfggPeriodisering.ts`, `sfggSegmentering.ts`, `sfggResult.ts` – beregningsmotoren
- `src/domain/erstatningsopgoerelse/engines/sfggWarnings.ts` – de gule advarsler
- `src/domain/erstatningsopgoerelse/helpers/sygeferiegodtgoerelseTexts.ts` – tekster
- `src/domain/eoRowEvaluation/eoRowSygeferiegodtgoerelseRows.ts` – linjerne i «Fejl og advarsler»
- `src/document/generators/eo/sections/eoBilagSections.ts` – bilaget
- `src/data/overenskomstRates.ts` – SFGG-policy pr. overenskomst (fravigelse, model, differentierede direkte satser,
  bortfald under arbejdsgiverbetalt sygeløn, referenceperiode-label)

**Skjulte felter bevares.** Skjulte SFGG-felter bevares i committed state, `sessionStorage` og `.eo`-save/load,
også når brugeren skifter beregningskilde, så felterne ikke længere vises. Beregning og validering ignorerer sådanne
værdier, når de ikke er aktive for den aktuelle beregningskilde (`eo-snapshot-contract.md` §14).

**Reguleringstabellen i bilaget** følger samme grundstruktur som den generelle reguleringstabel i EO: den viser de
reelle reguleringsdatoer og alle reguleringsperioder, der faktisk ligger TAF-datoer i. Er satserne på
reguleringsdatoen ikke allerede repræsenteret, indsættes reguleringsdatoen som reference-række på sin kronologiske
plads – også når den ligger før første kendte reguleringsoplysning. Reference-rækken behandles som en almindelig
række og kan bortfalde ved sammenklapning, hvis dens viste værdier er identiske med en nabos.
