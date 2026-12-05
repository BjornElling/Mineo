# Mineo - Satser domænekontrakt

**Status:** Normativ og gældende
**Type:** Domæne-/sagsglobal kontrakt  
**Prioritet:** Underordnet `form-contract.md`, `domain-boundary-contract.md` og `persistence-contract.md`.  
**Senest verificeret mod kode:** 2026-12-06

---

## 1. Omfang

`satser` er en sags-global persisted sektion og skrives kun fra siden `Satser`. Den persisterede sektion indeholder udelukkende det valgte **satsår** (`aargang`, jf. `src/schemas/formSchemas/sections/satserSchemas.ts`); selve sats- og rentetabellerne er programdata og gemmes ikke. Satsåret læses kun af Satser-siden og dens dokument (`projectSatser`); ingen beregning læser det.

Satser-domænet kan samtidig læse lovbestemte reference-data fra `src/data/lovbestemteRates.ts`. Denne kontrakt adskiller derfor brugerens sagsspecifikke satsgrundlag (det valgte satsår) fra reference-data.
Reference-dataenes katalogmetadata og integritetskrav følger desuden `calculation-data-contract.md`.

**Autoritativ beregningskilde:** `projectSatser` i `src/domain/satser/satserProjection.ts` er den eneste
autoritative satsårs-projektion for sidevisning og dokumentgate. `resolveSatserDefaultAargang` i
`src/domain/policies/satserCalculations.ts` er den ENESTE kilde til satsårets default og beregner aldrig
en sats. Den har to bevidst adskilte kaldere: ny-sags-seeden (`satserNewCaseSeed.ts`), som er den, der
lander i en frisk sag, og `SATSER_INITIAL_VALUES` (`satserInitialValues.ts`), der bevidst tager året som
et **øjebliksbillede ved app-load** for at holde objektets referenceidentitet stabil på tværs af renders.
Ved uenighed er ny-sags-seeden autoritativ for hvad en sag faktisk får; grænsen for hvad brugeren MÅ
indtaste er live og ejes af feltvalidatorerne, ikke af nogen af de to defaults.

Den fælles regulering fra ét år til et andet ejes af `src/domain/satser/opreguleringsmotorer.ts`
(`opregulerMedAslAarsloensmaksimum` og `opregulerMedAkkumuleretReguleringssats`). Domæner bruger disse
motorer, når de regulerer med de fælles lovbestemte serier. Der gælder to domænespecifikke afgrænsninger:

- EET's løbende ASL-ydelser, ASL-kapitalisering og ASL-delen af differencekravet bruger
  `src/domain/erhvervsevnetab/eetReguleringRater.ts`. For skader før 1. juli 2024 er 2024 referenceår med
  faktor 1, fordi opreguleringen allerede indgår i grundydelsen. Skader fra 1. juli 2024 bruger den særskilte
  serie for alle år. EET efter EAL bruger den fælles akkumulerede reguleringssats.
- Forsørgertabs løbende ASL-ydelser bruger forholdet mellem ydelsesårets og skadeårets årslønsmaksimum
  direkte i `forsoergertabAslYdelser.ts`. Ydelser før skadeåret kan dermed få en faktor under 1.
  Forsørgertabs fremskrivning til kapitalberegningen bruger den fælles ASL-motor.

**Fail-closed for manglende satsdækning:** Begge motorer returnerer `manglendeAar` (de år hvor nødvendigt indeks/sats mangler). Er listen ikke-tom, er `faktor`/`deltaPct` **ikke** pålidelige, og kalderen skal fail-close (synligt issue frem for et tavst "ingen regulering"-resultat). Den akkumulerede reguleringssats kræver satsdækning for start-, slut- **og** alle mellemår, også når start-årets sats ikke multipliceres ind i selve faktoren – datadækningen er en selvstændig invariant.

De lovbestemte årsserier valideres desuden ved modul-load: serien skal være ikke-tom, alle
repræsenterede år skal have finite værdier, og intervallet mellem første og sidste år må ikke
have skjulte huller. Den eneste aktuelle allowlistede undtagelse er `aarsloenAslMin[2024]`,
fordi året er repræsenteret af de særskilte før/fra 1. juli-serier.

---

## 2. Kildehierarki

1. Lovbestemte reference-tabeller er statiske programdata og gemmes ikke som brugerinput.
2. Persisted `satser` er brugerens sagsspecifikke satsgrundlag og gemmes i `.eo`.
3. Andre domæner læser ikke `satser`. Skal et domæne en dag læse satsåret, kræver det en udtrykkelig regel i dets
   domænekontrakt og en autoriseret projektion.
4. Satser-dokumentet (PDF og Word) skal bruge samme kildehierarki og må ikke blande reference-data og brugerinput implicit.
5. Satsår og øvrige sagsspecifikke dependencies læses gennem en `EvaluationSourceToken`-bundet inputprojektion. Rejected input,
   manglende valg, range/bounds og domænefejl med fejlseverity blokerer dokumentdefinitionen; direkte sektionslæsning
   og lokale feltbooleans er ikke gyldige dokumentgates.

---

## 3. Save/load

Kun schema-valideret brugerindtastet eller brugervalgt satsdata må ligge i `satser`-sektionen.

Reference-data må ikke injiceres under load blot for at gøre en gammel fil komplet.

---

## 3a. Satsfladerne er opslagsværker

Gælder Satser-siden i sidemenuen og satsfanerne på Varige mén og Renteberegning.

1. **Ingen kobling til sagen.** En satstabel markerer, fremhæver eller filtrerer aldrig efter sagens værdier. Siden
   siger ikke, at satsåret ikke påvirker beregningerne, og advarer ikke om et satsår langt fra skadedatoen.
2. **Delvis dækning.** Et år vises med de satser, der findes; der bruges aldrig et tidligere års tal som fallback.
   Skærm og specifikation siger konkret, hvilke kategorier der mangler (`describeMissingSatserCoverage`), og en helt
   tom sektion udelades (`hasAnyEalSats`). En sats på 0 er en oplysning og vises begge steder; en række skjules kun,
   når satsen mangler (`hasRateValue` i dokumentet), og fri proces filtreres pr. linje.
3. **Afviste forbedringer**, som ikke genforeslås:
   - Satsårets dækkede interval annonceres ikke på forhånd; det oplyses først, når grænsen rammes.
   - «Satser» må gerne være navn på flere forskellige visningsformer.
   - Velkendte lovhenvisninger og etiketter (fx «(fra 2024)», «skader før/fra 1.7.2024») får ingen forklarende tooltip.
   - En tooltips uddybende indhold (fri proces' indkomstgrundlag) kommer ikke med i dokumentet.
   - Méngodtgørelsessatsen er fælles for erstatningsansvarsloven og arbejdsskadesikringsloven; den står under
     arbejdsskadesikringsloven på Satser-siden, og Varige méns satsfane henviser til begge love.
   - Varige méns kolonne «Beregningsår» forklares ikke.

---

## 4. Minimumstestflade

Tests skal dække:

1. hvad der gemmes i `.eo`,
2. hvad der kommer fra reference-data,
3. at satsåret kun læses gennem den autoriserede, `EvaluationSourceToken`-bundne projektion (`projectSatser`),
4. at Satser-dokumentet følger samme kildehierarki,
5. at rejected og øvrige dokumentrelevante fejlissues blokerer samme definition i reaktiv gate og click-preflight,
6. at begge opregulerings-motorer fail-closer med ikke-tom `manglendeAar` ved manglende indeks/sats – herunder at akkumuleret reguleringssats kræver dækning for start-, slut- og mellemår (`src/__tests__/domain/satser/opreguleringsmotorer.test.ts`).
