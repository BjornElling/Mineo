# EET efter EAL (fane 4)

Denne fil beskriver beregningslogikken for erhvervsevnetab efter Erstatningsansvarsloven (EAL). Beregningen udgør fane 4 på EET-siden og danner udgangspunktet for differencekravet.

Se også:
- [loebende-eet.md](./loebende-eet.md) – fane 2
- [kapitaliseret-eet.md](./kapitaliseret-eet.md) – fane 3
- [differencekrav.md](./differencekrav.md) – fane 5
- [fejlkatalog.md](./fejlkatalog.md) – alle fejl og advarsler

---

## Del 1 – For dig

### Hvad beregner denne fane?

Fane 4 beregner det fulde kapitaliserede EET-krav efter EAL. EAL-beregningen er principielt anderledes end ASL-beregningen: der er ingen løbende ydelse – resultatet er altid et kapitaliseret engangsbeløb. Kapitaliseringsfaktoren er fastsat til **10** ved lov og varierer aldrig.

EAL-beregningen er adskilt fra ASL-beregningen: ingen ASL-satser, -tabeller eller -mellemresultater indgår i
regnestykket. ASL-sporet leverer kun inputværdier som fallback (nedenfor), og ASL-årslønsmaksimummet bruges alene til
advarslen om en EAL-årsløn på maksimum.

### Inputprioritet

| Felt | Logik |
|---|---|
| **Årsløn** | EAL-årsløn bruges hvis udfyldt og > 0. Ellers ASL-årsløn. |
| **EET-procent** | EAL EET-% bruges hvis udfyldt og > 0 (0 betyder ikke udfyldt). Ellers fallback til en ASL-afgørelse (se nedenfor). |

ASL-felterne er kun afhængigheder, når fallbacken faktisk bruges; en rød ASL-værdi blokerer derfor ikke fanen, når
den tilsvarende EAL-værdi er udfyldt (`src/contracts/eet-snapshot-contract.md` §2).

**Fallback-regel for EET-% fra ASL:**
0. Afgørelser med virkning efter beregningsdatoen indgår ikke (`filterAslRowsKnownAtBeregningsdato`) – samme
   afgrænsning som differencekravet, så fanen «EET efter EAL» og differencekravet altid regner med samme afgørelse.
1. Find afgørelsen med den seneste afgørelsesdato
2. Ved uafgjort: vælg afgørelsen med den seneste virkningsdato
3. Ved fortsat uafgjort: prioritér `Endelig` > `Delvist endelig` > øvrige
4. Har to afgørelser (uanset type) samme afgørelses- og virkningsdato, er det en fejl (`asl-identiske-afgoerelser`)

Udvælgelsen ser ikke på, om afgørelsen er midlertidig eller endelig: EAL kender ikke et midlertidigt
erhvervsevnetab, så den seneste ASL-procent gælder uanset type. Fanen giver dog samme advarsel som Løbende ydelser
og Differencekrav, når en midlertidig eller delvist endelig afgørelse ligger efter en endelig
(`warn-non-endelig-after-endelig`). Procentrækken hedder «Erhvervsevnetab» uanset kilden.

Specifikationen viser ikke, om årsløn og EET-procent kom fra EAL-felterne eller fra ASL-fallbacken
(`aarsloenSource`/`eetPctSource` er bevidst urenderede): fallbacken er velkendt for målgruppen.

### Trin-for-trin beregning

#### Trin 1 – Regulering af årsløn

Årslønen reguleres fra skadesår til beregningsår med kæde-opregning:

```
reguleringsår = [skadesår+1, skadesår+2, ..., beregningsår]
reguleringsfaktor = ∏ (1 + reguleringssats[år] / 100) for hvert år
```

`reguleringssats` er den generelle EAL-sats fra `lovbestemteRates.ts` (ikke ASL-EET-satsen).

Reguleringsprocenten afrundes til 4 decimaler til visning og beregning:
```
reguleringsPctRounded4 = round4((reguleringsfaktor − 1) × 100)
reguleringsfaktorRounded4 = 1 + reguleringsPctRounded4 / 100
```

Reguleret årsløn:
```
reguleret_årsløn = round500(årsløn × reguleringsfaktorRounded4)
```

`round500` = afrunding til nærmeste 500 kr. Formellinjen bærer kun «(afrundet)»; afrundingsenheden skrives ikke.
Hvis skadesår = beregningsår (eller beregningsdatoen ligger før skadedatoen) sker ingen regulering, og
reguleringslinjerne vises ikke.

#### Trin 2 – Beregning af EET-beløb

```
eet_beregnet = round0(reguleret_årsløn × 10 × (eet_pct / 100))
```

Faktoren **10** er lovbestemt og er uforanderlig. Rækken hedder «Kapitaliseringsfaktor» som i ASL, hvor faktoren
er et tabelopslag: det er samme begreb, og navnet er ens. `eet_beregnet` sammenlignes herefter med loftet:

```
eet_maks = erhvervsevnetabEalMax[beregningsår]
```

- Hvis `eet_beregnet ≤ eet_maks`: bruges `eet_beregnet`
- Hvis `eet_beregnet > eet_maks`: bruges `eet_maks` (reduceret til lovbestemt maksimum)

`eet_anvendt` er den valgte værdi. Loftet ligger på det beregnede beløb; selve EAL-årslønnen har intet loft.

#### Trin 3 – Aldersreduktion

Alderen opgøres i **hele opnåede år** på skadedatoen (måneder og dage ignoreres):

```
alder = floor((skadedato − fødselsdato) i hele år)
```

Aldersreduktionsprocenten:
```
hvis alder ≤ 29: reduktion_pct = 0
ellers:
  cappet_alder = min(alder, 69)
  reduktion_pct = (cappet_alder − 29) + (alder > 54 ? 2 × (cappet_alder − 54) : 0)
```

Det naturlige loft på 70 % fremkommer automatisk via `min(alder, 69)`. Eksempler:

| Alder ved skade | Formel | Reduktion |
|---|---|---|
| ≤ 29 | 0 | 0 % |
| 30 | (30−29) | 1 % |
| 54 | (54−29) | 25 % |
| 55 | (55−29) + 2×(55−54) | 28 % |
| 69 | (69−29) + 2×(69−54) | 70 % |
| 86 | (69−29) + 2×(69−54) | 70 % |

```
aldersreduktion_beløb = round0(eet_anvendt × (reduktion_pct / 100))
```

Etiketten bygges af `buildAldersreduktionEtiket` (delt med Forsørgertab): «Aldersreduktion (45 - 29) =». Ved 0 %
er der intet at regne, og rækken hedder blot «Aldersreduktion» uden formel.

#### Trin 4 – Beregnet EET (efter EAL)

```
eal_krav = max(0, round0(eet_anvendt − aldersreduktion_beløb))
```

Resultatet kan ikke være negativt. Bundlinjens underoverskrift hedder «Beregnet EET (efter EAL)» på
skærm og i dokument (`BEREGNET_EET_EFTER_EAL_LABEL`): fanen opgør erhvervsevnetabet efter
erstatningsansvarsloven, og navnet siger, hvad tallet er, frem for hvilket lovsæt det kommer fra.
Forsørgertab beholder bevidst underoverskriften «Beregnet EAL-krav» på skærm og i dokument, fordi den flade opgør et
forsørgertab.

#### Trin 5 – Forlig om ansvarsgrad

Er der indgået forlig om ansvarsgraden, er fanens krav forligsgraden af det beregnede EAL-krav:

```
eal_krav_efter_forlig = round0(eal_krav × forligsgrad)
```

Forligssætningen indleder «Beregnet EET (efter EAL)»-afsnittet og har **ikke** sin egen
underoverskrift – samme opsætning som differencekravets «Differencekrav»-afsnit:

```
Beregnet EET (efter EAL)
Der er den 1. maj 2022 indgået forlig i sagen på betaling af 50 %.
50 % x (2.787.000 kr. - 501.660 kr.) =                      1.156.605 kr.
```

Forligsfelterne (procent eller brøk, plus en valgfri forligsdato) står på **EET oplysninger** under
«Erstatningsansvarsloven» og deles med Erstatningsopgørelsen. Kun et gyldigt forlig **under** 100 %
giver en reduktion; ved 100 % eller intet forlig skrives ingen forligssætning, og bundlinjen er den
rene subtraktion. Et ugyldigt forlig blokerer fanen.

> **Grundlaget er fanens EGET krav, og det må ikke overføres til differencekravet.**
> `EetEalComputation.ealKravOre` er det UREDUCEREDE krav; reduktionen ligger i den
> selvstændige `forlig`-blok (`ealKravEfterForligOre`) ved siden af. Differencekravet aftager `ealKravOre` og anvender
> forligsgraden på sit eget beløb EFTER alle fire ASL-fradrag – se
> [differencekrav.md § Forlig om ansvarsgrad](./differencekrav.md#forlig-om-ansvarsgrad) og
> `src/contracts/eet-snapshot-contract.md` §4.1. Et differencekrav, der reducerede det rene EAL-krav,
> er en alvorlig beregningsfejl.
>
> Derfor tager `computeEetEalCalculation` `forlig` som et PÅKRÆVET argument: kun fane 4's projektion
> sender et forlig, mens differencekravets graf og Forsørgertab sender `null`.

### Regulering i EAL vs. ASL

EAL og ASL bruger **fundamentalt forskellige reguleringsmetoder**:

| | EAL | ASL |
|---|---|---|
| Metode | Kæde-opregning fra skadesår til beregningsår | Direkte tabelopslag for kapitaliseringsåret |
| Sats | `reguleringssats` (generel EAL-sats) | `reguleringsprocentErhvervsevnetab*` (EET-specifik ASL-sats) |
| Afrunding | `round4` på procenten, `round500` på beløbet | `round2` på årsydelsen |
| Skæringsår 2024 | 2024 indgår som reguleringsår med sin sats | 2024 er referenceår (faktor = 1) |

De to må **aldrig** dele beregningssti eller helper. EAL-kæden regnes af den fælles motor
`opregulerMedAkkumuleretReguleringssats` (`src/domain/satser/opreguleringsmotorer.ts`), som ASL-EET ikke bruger.

### Aldersreduktionen i praksis

Aldersreduktionsprocenten beregnes ét sted: `calculateAldersreduktionPct` i `eetEalCalculation.ts`,
med alderen fra `calculateAgeInWholeYears` opgjort på **skadedatoen** (ikke beregningsdatoen). Forsørgertab
genbruger procenten fra samme beregning.
Formlen og dens eksempeltabel står under trin 3 ovenfor; det er den autoritative beskrivelse.

Denne fil rummer bevidst intet gennemregnet taleksempel for hele fane 4-forløbet: resultatet afhænger
af de konkrete reguleringssatser for skadesår→beregningsår og af det gældende `erhvervsevnetabMax`,
og et hårdkodet eksempel ville rådne med satstabellerne. Se i stedet
`src/__tests__/domain/erhvervsevnetab/eetEalCalculation.test.ts` for gennemregnede tilfælde,
der holdes i sync med koden.

---

## Del 2 – Teknisk reference for programmeringsassistenter

### Primær fil

`src/domain/erhvervsevnetab/eetEalCalculation.ts`

### Indgangspunkt

```typescript
computeEetEalCalculation(input: Input): EetEalCalculationResult
```

`Input` indeholder `erhvervsevnetab` (den smalle type `EetEalInputValues`: beregningsdato, ASL-/EAL-årsløn,
EAL-procent og afgørelsestabellen), `skadedato`, `skadestype`, `skadelidteFodselsdato`, tre rate-tabeller af typen
`YearlyRate` fra `src/data/lovbestemteRates.ts` (`reguleringssats`, `erhvervsevnetabEalMax`, `aarsloenAslMax`) og det
påkrævede `forlig`. Der er tre kaldere: fane 4 (`eetSnapshot.ts`), differencekravets graf (`eetCalculationGraph.ts`)
og Forsørgertab (`forsoergertabEalKrav.ts`). Fane 4 og grafen filtrerer afgørelsestabellen til beregningsdatoen, før
de kalder.

### Nøgletyper

`EetEalComputation` er **Zod-udledt** (`z.infer`) af `eetEalComputationSchema` og bor i
`src/domain/erhvervsevnetab/eetCanonicalOutput.ts` – ikke i `eetEalCalculation.ts`, som blot
re-eksporterer typen. Skemaet er `.strict().readonly()`, og alle beløbsfelter bærer
`moneyOreSchema` og dermed `Ore`-suffikset:

```typescript
EetEalCalculationResult = { issues, computation: EetEalComputation | null }

EetEalComputation = {
  beregningsdato, skadedato, fodselsdato,   // isoDateString
  skadestype?,                              // navngiver datoen ens på skærm og i dokument
  skadesaar, beregningsaar,                 // integer
  aarsloenOre: MoneyOre,
  aarsloenSource: 'eal' | 'asl',
  reguleringsaar: readonly number[],
  reguleringsPctRounded4: number,
  reguleretAarsloenOre: MoneyOre,
  eetPct: number, eetPctSource: 'eal' | 'asl',
  kapitaliseringsfaktor: 10,      // z.literal(10) – altid 10, aldrig andet
  eetBeregnetOre: MoneyOre,
  eetMaksOre: MoneyOre,
  eetAnvendtOre: MoneyOre,
  eetReduceretTilMaks: boolean,
  alderVedSkade: number,          // hele opnåede år på skadedatoen
  alderVedSkadeCapped: number,    // min(alderVedSkade, 69) – capværdien bag reduktionsformlen
  aldersreduktionPct: number,
  aldersreduktionBeloebOre: MoneyOre,
  ealKravOre: MoneyOre,
  forlig: { label, dato, ealKravEfterForligOre } | null
}

EetEalResolvedEetPct = {
  value: number, source: 'eal' | 'asl', rowId?: string
}
```

### Interne hjælpefunktioner

| Funktion | Beskrivelse |
|---|---|
| `resolveEetPct(values)` | Prioriteret opslag: EAL-felt → ASL-fallback. Returnerer `{ resolved, issues }` |
| `resolveEetPctFromAslRows(rows)` | ASL-fallback-logik: seneste afgørelsesdato → seneste virkningsdato → Endelig > Delvist endelig > øvrige |
| `resolveAarsloen(values)` | EAL-årsløn → ASL-årsløn fallback. Returnerer `{ value, source }` |
| `computeEalReguleringsfaktorFromYearlyChain(skadesaar, beregningsaar, sats)` | Kæde-opregning. Returnerer `{ reguleringsaar, manglendeAar, faktor }` |
| `calculateAgeInWholeYears(fodselsdato, skadedato)` | Hele opnåede år via `calculateUtcAgeInWholeYears` |
| `calculateAldersreduktionPct(alder)` | Reduktionsformel med cap ved alder 69 |

### Afrunding

`round0` og `round4` importeres fra `src/utils/roundingShortcuts.ts`. `round500` er **kun** defineret
lokalt i `eetEalCalculation.ts`:
```typescript
const round500 = (value: number): number =>
  roundByMethod(value / 500, 0, 'halfAwayFromZero') * 500;
```

Afrundingerne er uændrede af øre-brandingen: `round500`, `round0` og `round4` anvendes fortsat på
**kronebeløb**, og først derefter brandes resultatet til `MoneyOre` med `fromKroner`. Hvor et allerede
brandet beløb skal indgå i en kroneafrunding, konverteres det tilbage med `toKroner` først – de
lovbestemte grænser og afrundinger ligger dermed uændret i kroner.

### Afhængigheder

| Import | Kilde |
|---|---|
| Rate-tabellerne | `src/data/lovbestemteRates.ts` (injiceret af kalderen, ikke importeret) |
| Procentvalidering, identiske afgørelser, advarslen om ikke-endelig efter endelig | `eetAslAfgoerelser.ts` |
| Kæde-opreguleringen | `src/domain/satser/opreguleringsmotorer.ts` |
| `round0`, `round4` / `roundByMethod` | `src/utils/roundingShortcuts.ts` / `src/utils/rounding.ts` |

### Fejl og advarsler (fane 4)

Se [fejlkatalog.md](./fejlkatalog.md) for komplet katalog. Fane 4 producerer:

**Blokerende fejl:** `eal-aarsloen-missing`, `aarsloen-zero` (kun ved fallback), `eal-aarsloen-zero`, `eet-pct-missing`, `missing-eet-pct` (en påbegyndt afgørelse mangler sin procent), `eal-eet-pct-invalid`, `asl-selected-eet-pct-invalid`, `asl-identiske-afgoerelser` (kun ved ASL-fallback), `skadelidte-fodselsdato-missing`, `beregningsdato-missing`, `skadedato-missing`, `reguleringssats-missing`, `eet-max-missing`, `alder-unresolved`.

**Advarsler:** `warn-beregningsdato-foer-skadedato`, `warn-non-endelig-after-endelig` (kun ved fallback), `warn-eal-eet-under-15`, `warn-asl-eet-under-15`, `warn-eal-aarsloen-empty-for-2024-07-01`, `warn-eal-aarsloen-is-max`, `warn-asl-aarsloen-is-max`.

### Tests

`src/__tests__/domain/erhvervsevnetab/eetEalCalculation.test.ts`

Dækker: kæde-regulering, aldersreduktionsformel, EET-% prioritering (EAL vs. ASL fallback), lofts-capping.
