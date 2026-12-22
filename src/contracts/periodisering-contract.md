# Mineo – Periodiseringskontrakt

**Status:** Gældende arkitektur (normativ)  
**Type:** Tværgående kontrakt  
**Prioritet:** Underordnet `form-contract.md`, `domain-boundary-contract.md` og relevante domænekontrakter.  
**Senest verificeret mod kode:** 2026-12-23

Dette dokument fastlægger den bindende taksonomi for periodisering, dagtælling og fradragsregler i Mineo.

Kode, der periodiserer beløb eller tæller periodiseringsdage uden at følge den relevante kategori i denne kontrakt, betragtes som arkitektonisk fejl.

---

## 1. Periodiseringstaksonomi

Mineo har flere legitime periodiseringskategorier. De må ikke blandes:

1. EO-TAF/offentlige ydelser: kanonisk motor `src/domain/erstatningsopgoerelse/engines/periodiseringsMotor.ts`.
2. Årsløn/omregning: kanoniske helpers i `src/utils/periodeBeregning.ts` og domænets årslønsmoduler.
3. EET-løbende ydelser: kanonisk EET-motor/projektion, jf. `eet-snapshot-contract.md`. Afløsning mellem afgørelser, periodisering af tilbagevirkende overlap og virkningen af `FS tilbageholdt EET` hører alle til i denne motor; de må ikke genimplementeres i EO-import, UI eller dokumenter.
4. Forsørgertab/kapitalisering: kanonisk Forsørgertab-snapshot og domænemotorer, jf. `forsoergertab-snapshot-contract.md`.

EO's periodiseringsmotor må ikke automatisk antages at gælde for Årsløn, EET eller Forsørgertab.

Den rene, domæne-neutrale månedsbrøk for et inklusivt ISO-datointerval ejes af
`src/domain/dates/maanedsbroek.ts`. Domæner må genbruge denne algebra, men fradrag,
afrunding og øvrige periodiseringsregler forbliver hos det enkelte domæne.

---

## 1A. Kanonisk EO-motor

Den kanoniske kilde til sandhed for EO-periodisering er:

- `src/domain/erstatningsopgoerelse/engines/periodiseringsMotor.ts`

Følgende ansvar hører normativt hjemme dér:

- **dagSÆTTET** for lønperiodisering på både kalenderdage og arbejdsdage (`buildLoenArbejdsdageSet`,
  `buildFallbackAllocationDaysForInterval`)
- dagtælling for offentlige ydelser
- EO's fraværsjusterede optælling og afrunding af måneder
- optælling af arbejdsdage
- SH-/ferie-/fraværsregler, når de indgår i periodiseringssemantikken
- domænespecifikke undtagelser, fx sygedagpenge før `2012-07-02`

**Selve overlaps-periodiseringen af lønBELØB hører derimod til den kanoniske forbruger
`src/domain/erstatningsopgoerelse/helpers/indtaegtPerioder.ts`** (`buildAllocationDates`), som fordeler
beløbet over det dagsæt, motoren leverer. Delingen er bevidst og står også i motorens egen normative
kommentarblok: motoren ejer *hvilke dage der tælles*, forbrugeren ejer *hvordan beløbet fordeles på dem*.
Begge er kanoniske inden for hver sin halvdel, og ingen af dem må reimplementeres andetsteds.

Wrappers og adaptere er tilladt, når de kun:

- konverterer inputformat
- tilpasser returtype til forbrugerens API
- videresender til den kanoniske motor uden parallel domænelogik

Wrappers må ikke genimplementere periodiseringsregler.

---

## 2. Begreber

- `Kalenderdage`: alle dage i intervallet inkl. weekend og helligdage.
- `Hverdage`: mandag-fredag uden fradrag for SH-dage eller ferie.
- `Arbejdsdage`: hverdage efter de fradrag som den konkrete domæneregel kræver.

`Hverdage` og `arbejdsdage` må ikke bruges som synonymer.

`Hverdage` er basisbegrebet. Domænespecifikke regler kan gøre `arbejdsdage` lig `hverdage` for konkrete perioder, fx sygedagpenge før overgang.

---

## 3. Lønindkomst i EO

For lønindkomst i EO gælder følgende bindende regel:

- Hvis TAF beregnes som `Måneder`, periodiseres løn på kalenderdage.
- Hvis TAF beregnes som `Arbejdsdage`, periodiseres løn på arbejdsdage.

Denne regel gælder for samtlige ansættelsesforhold i samme EO-beregning.
Valget foretages centralt via `computeTafBeregningsenhed(...)` (`src/domain/erstatningsopgoerelse/helpers/tafBeregningsenhed.ts`) og må ikke genfortolkes lokalt i enkelte callsites.

Ved lønperiodisering:

- ferieperioder og SH-dage udgår ikke i måneders-sporet
- SH-dage udgår i arbejdsdags-sporet
- ferieperioder udgår i arbejdsdags-sporet. Har ansættelsesforholdet løn under ferie, fordeles lønnen også på
  feriedagene, og feriedagenes andel udgår af indkomsten (§6)
- løse ferie-/fraværsdage er ikke del af lønperiodiseringsgrundlaget

---

## 3A. Indkomst må aldrig forsvinde (fald-tilbage-fordeling)

En sjælden, men lovlig situation: en indkomstpost angives for en periode i beregningsperioden,
hvor der ingen periodiseringsdage er efter postens normale regel – fx en lønperiode (arbejdsdags-
sporet) der udelukkende består af feriedage, eller en arbejdsdags-periodiseret offentlig ydelse i en
ren weekend-/helligdagsperiode. Al indkomst i beregningsperioden skal indgå i "løn før skaden";
indkomsten må derfor **aldrig** bare udgå, forsvinde eller undlades i tællingen.

**Eneste undtagelse: løn for feriedage ved løn under ferie i arbejdsdage udgår (§6).** Udgår kun ferielønnen, forsvinder
den ikke tavst: feriegodtgørelsen, som altid regnes oven i lønnen, træder i stedet for den, og opgørelsen viser beløbet.
En lønrække, der kun består af feriedage, bidrager da med 0 kr. Uden løn under ferie, for ydelser og for
rækker på rene weekend-/helligdagsperioder gælder reglen nedenfor uændret.

Bindende regel:

1. Har en indkomstpost intet naturligt periodiseringsdag-sæt, fordeles beløbet i stedet på
   **fald-tilbage-dage**, så indkomsten medregnes. Fald-tilbage-dagene er (kanonisk
   `buildFallbackAllocationDaysForInterval` i EO-motoren):
   - periodens hverdage (man-fre) minus helligdage ("som om ferien ikke var markeret"), og
   - er der ingen hverdage overhovedet: alle periodens kalenderdage.
2. Fald-tilbage-dagene bruges **udelukkende** til beløbsfordelingen. De tælles **aldrig** som
   arbejdsdage: dagtællingen (`optaelArbejdsdageBreakdown` m.fl.) er uændret, dagene forbliver
   feriedage i alle andre sammenhænge, og nævneren i "løn før skaden" (arbejdsdage/måneder)
   forøges ikke. Resultatet er, at per-dag-satsen kan stige, mens dagtallet er uændret.
3. Reglen anvendes **ensartet** overalt hvor indkomst periodiseres for samme semantik: beregnings-
   grundlaget, TAF-indtægter, sygeferiegodtgørelsens referenceløn og EO-dagsgrundlaget
   skal alle fange beløbet på samme fald-tilbage-dage (så "vist = beregnet"-invarianten holder).
4. Situationen er ikke en fejl. Den udløser derfor **ingen** blokerende fejl og spærrer ikke for
   download – kun en ikke-blokerende advarsel: gul ring på rækkens periodeceller og en linje i «Fejl og
   advarsler» i TAF-perioderne, Lønindkomst og Offentlige ydelser.
5. Tabellernes visning følger beregningen: rækkens dagkolonner og «Samlet løn» bruger fald-tilbage-dagene,
   så rækken ikke vises som 0,00 kr., mens grundlaget regner dens løn med.

Bevidst forskel: har selve beregningsperioden eller sygeferiegodtgørelsens referenceperiode ingen arbejdsdage, er
det en rød feltfejl (fx «Beregningsperioden indeholder ingen arbejdsdage»), fordi der da ikke kan dannes en dagsats.

For sygeferiegodtgørelse gælder særligt: fald-tilbage-dagene indgår i referencelønnen (per-dag-
satsens tæller), men da de er feriedage, indgår de aldrig i den dag-baserede feriepengeudbetaling
(kun ferie-ekskluderede dage udbetales).

---

## 4. Offentlige ydelser

Offentlige ydelser periodiseres efter den regel, der er deklareret på ydelsestypen i:

- `src/data/ydelsestyper.ts`

Den deklarerede `periodisering` er autoritativ.
Callsites må ikke hardcode egne periodiseringsregler for en ydelsestype, medmindre kontrakten udtrykkeligt kræver en dokumenteret undtagelse.

Samme modul ejer også ydelsestypernes **valgrækkefølge** i dropdownen (`primaereYdelsestypeKeys` og
`supplerendeYdelsestypeKeys`): to grupper adskilt af en streg, hver sorteret alfabetisk efter den viste label
med dansk kollation. Callsites må ikke opbygge deres egen liste eller gruppering – objektliteralens
nøglerækkefølge er ikke visningsrækkefølgen, da nøgler og labels sorterer forskelligt.

---

## 5. Sygedagpenge

Sygedagpenge er en domænespecifik undtagelse med særregel:

- Hvis ydelsesrækkens slutdato er før `2012-07-02`, medregnes SH-dage ved arbejdsdagsperiodisering.
- Hvis ydelsesrækkens slutdato er `2012-07-02` eller senere, fratrækkes SH-dage.

Perioder der krydser overgang opdeles ikke automatisk dag-for-dag af denne regel; klassifikationen følger ydelsesrækkens slutdato, medmindre en senere domæneregel eksplicit ændrer dette.

Denne regel skal håndhæves centralt samme sted for:

- dagtælling
- beløbsperiodisering
- ugeopdeling til indsættelse af maksimal sygedagpengesats, ATP og obligatorisk pension

Ved "Indsæt maksimal sygedagpengesats" beregnes sygedagpenge på timer pr. kalenderuge:

- en fuld uge er altid 37 timer
- mandag-torsdag tæller hver 8 timer
- fredag tæller 5 timer
- lørdag-søndag tæller 0 timer
- SH-dage følger cutoff-reglen ovenfor og bidrager med 0 timer, når de ikke medregnes

Afrunding sker altid pr. kalenderuge (mandag-søndag), aldrig pr. dag og aldrig samlet for en længere brugerperiode. Samme ugegrundlag skal bruges til sygedagpenge, ATP og obligatorisk pension.

Det er arkitektonisk fejl, hvis forskellige sygedagpenge-flow kan nå forskellige dagtal eller timegrundlag for samme interval.

---

## 6. Ferie og fravær

Ferie-/fraværsfradrag skal følge den konkrete domænesemantik, ikke UI-bekvemmelighed.

For EO gælder:

- `ferieperioder` og `fravaerPerioder` indgår i lønsporets arbejdsdagsberegning – hver kun i sin egen periode:
  `fravaerPerioder` («Ferie i beregningsperioden») i beregningsperioden og `ferieperioder` («Evt. ferie i
  TAF-perioden») i TAF-perioderne (`resolveIndkomstFerieperioder`, udviklerens afgørelse). Ellers kunne en
  TAF-ferie ændre fordelingen af beregningsperiodens løn uden at ændre nævneren
- i arbejdsdage er dagtællingen fælles for alle ansættelsesforhold: hverdage minus SH-dage minus registreret ferie
  (daterede og løse dage), både i beregningsperioden og i TAF-perioden – også når ferien er betalt med løn
- har et ansættelsesforhold «Fuld løn under ferie» = Ja, udgår **både feriedagene og lønnen for dem**
  (`udgaarLoenUnderFerie`). Et fradrag alene i dagene gør dagslønnen for høj og regner ferien med to gange, fordi
  feriegodtgørelsen regnes oven i:
  - **beregningsperioden:** ansættelsesforholdets samlede indkomst – også ATP og tillæg angivet som beløb – nedsættes med
    feriedagenes andel af de arbejdsdage, dets egne lønrækker dækker. Resultatet afhænger dermed ikke af, hvornår ferien
    lå, og et ansættelsesforhold, hvis rækker ikke dækker ferien, nedsættes ikke. En række uden løn dækker ingen dage
  - **TAF-perioden:** lønnen for hver feriedag udgår af den lønrække, den ligger i
  - **SH-dage:** dagene tælles ikke, men lønnen for dem bliver i indkomsten; intet andet erstatter den
- de løse feriedage er de samme dage i dagtællingen og i indkomsten: de første ledige hverdage i beregningsperioden, og i
  TAF-perioden i den række, de er skrevet i (`buildFeriedageSetForRange`, `buildTafFeriedageSet`; `eo-snapshot-contract.md` §2.3).
  Beregnes kun en del af perioden (et kalenderår), placeres de stadig fra hele rækkens start
- ved angivet løn stilles spørgsmålet om løn under ferie ikke, og indkomsten i TAF-perioden er uændret. I måneder
  fradrages ferie aldrig
- enhver beregning, kontrol og visning af beregningsperiodens indkomst går gennem `buildIncomeForBeregningsperiode`
- reglen gælder ikke sygeferiegodtgørelsen, der aldrig beregnes for feriedage og altid læser `ferieperioder`
- «Antal fraværsdage (mandag-fredag)» under «Øvrigt fravær uden løn» (`oevrigeFravaersdage`) reducerer
  beregningsgrundlaget, men ikke selve TAF-kravet
- hvis fraværsdage skal udgå af TAF-kravet, skal de udelades af de angivne TAF-perioder

Hvis en beregning bevidst afviger fra de normale løn-/TAF-regler, skal afvigelsen være dokumenteret som domæneregel ved callsite eller i en mere specifik kontrakt.

---

## 6A. Lønpakker efter tilstand i TAF-perioden

En **lønpakke** er lønnen med én bestemt ferieydelse. Den ene regner et ferietillæg om til feriegodtgørelse
(`feriepenge-begreber-contract.md` regel 3), den anden bruger ferietillægget, som det er. Alt andet i lønnen er ens.
`resolveLoenpakkeFordeling` (`helpers/loenpakke.ts`) afgør ét sted, hvilken lønpakke hver dag har:

| Dag | Måneder | Arbejdsdage |
|---|---|---|
| «Uarbejdsdygtig» | Feriegodtgørelse | Feriegodtgørelse |
| «Delvist uarbejdsdygtig» | Ferietillæg | Feriegodtgørelse |
| Uden for TAF-perioderne | Feriegodtgørelse, når mindst én periode er «Uarbejdsdygtig»; ellers ferietillæg | Feriegodtgørelse |

- **Den forventede og den faktiske løn har altid samme ferieydelse på samme dag.** Ellers ville fuld sygeløn give et krav.
- **Regulering:** hver lønpakke reguleres for sig med samme ferieydelse på begge datoer, så et skift i tilstand aldrig selv er
  en lønudvikling.
- **Et skift i tilstand deler kun lønnen i måneder, og kun når lønnen er forskellig i de to tilstande.** Dagen før skiftet
  følger den gamle tilstand og dagen selv den nye. En lønrække hen over skiftet deles ved datoen.
- **I arbejdsdage ændrer tilstanden aldrig beløbet.** Dér stopper den registrerede ferie overkompensationen (§6).
- **Beregningsperioden har ingen tilstand.** Lønpakken gives som et udtrykkeligt argument, aldrig ud fra datoen.
- **Sygeferiegodtgørelsen** er den samme i begge tilstande.
- **Offentligt ansattes lønpakke deles desuden ved regelsættets skæringsdatoer** (`eo-snapshot-contract.md` §1.2). Lønnen før skaden
  regnes i satserne på reguleringsdatoen, som for private.
- **Angivet månedsløn** bruger «Månedslønnen ved delvis uarbejdsdygtighed udgør» på de delvise dage, når feltet er udfyldt,
  ellers den almindelige månedsløn. Reguleringsprocenten er den samme.

---

## 7. Forbudte mønstre

Følgende er ikke tilladt:

- lokale ad hoc-beregninger af periodiseringsdage i featurekode
- parallelle arbejdsdagsdefinitioner for samme domæne
- lokale SH-regler udenom den centrale motor
- et valg mellem feriegodtgørelse og ferietillæg ud fra en dato uden om `resolveLoenpakkeFordeling`
- særskilt fradrag for ferie/SH i UI-komponenter eller PDF-renderere
- forskellig dagtælling mellem beregning, CSV-dagsgrundlaget og dokumenter for samme semantik

---

## 8. Ændringsregel

Når en periodiseringsregel ændres:

- den kanoniske motor skal opdateres først
- denne kontrakt skal opdateres i samme commit, hvis den normative regel ændres
- regressionstests skal opdateres eller tilføjes for både domæneregel og evt. undtagelser
