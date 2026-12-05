# Løbende EET – ASL (fane 2)

Denne fil beskriver beregningslogikken for løbende erhvervsevnetabsydelser efter Arbejdsskadesikringsloven (ASL). Beregningen udgør fane 2 på EET-siden.

Se også:
- [kapitaliseret-eet.md](./kapitaliseret-eet.md) – fane 3
- [eal-beregning.md](./eal-beregning.md) – fane 4
- [differencekrav.md](./differencekrav.md) – fane 5
- [fejlkatalog.md](./fejlkatalog.md) – alle fejl og advarsler
- [under-to-aar-til-fp.md](./under-to-aar-til-fp.md) – særregel for ≤ 2 år til folkepensionsalderen

---

## Del 1 – For dig

### Hvad beregner denne fane?

Fane 2 opgør, hvad skadelidte har haft ret til i løbende månedlig ydelse fra erhvervsevnetabet, fra den første afgørelses virkningsdato frem til og med beregningsdatoen. Beregningen sker per afgørelse og opdeles i kalenderårs-rækker, fordi den løbende ydelse reguleres hvert år pr. 1. januar.

Resultatet bruges direkte i differencekravet (fane 5) – med den ene forskel at fane 5 beregner frem til og med dagen før beregningsdatoen i stedet for beregningsdatoen selv.

Beregningsdatoen bringer ikke ydelsen til ophør; den er blot det punkt, kravet gøres op til. Et indtastet erhvervsevnetab forudsættes at løbe fortløbende frem til dagen før folkepensionsdatoen, medmindre det kapitaliseres eller afløses af en senere afgørelse (Trin 4). Samme kerne bruges, når Erstatningsopgørelsen henter midlertidigt EET: dér er TAF-periodens slutdato opgørelsesdatoen, og fanens beregningsdato indgår slet ikke (`eo-snapshot-contract.md` §13).

### Centrale skæringsdatoer

Fire datoer styrer beregningsreglerne:

| Dato | Betydning |
|---|---|
| **01-07-2007** | Måneds-afhængige kapitaliseringsfaktorer indføres (gælder primært fane 3) |
| **01-01-2011** | Erstatningsniveau hæves fra 80 % til 83 %. AM-bidragsfradrag (8 %) indføres |
| **16-06-2011** | Grænse for fradragsregler i differencekravet (gælder primært fane 5) |
| **01-07-2024** | Nyt lønniveau: ASL-maksimum hæves fra 367.000 kr. til 608.000 kr. |

Alle skæringsdatoer sammenlignes med sagens skade-/anmeldelsesdato (`stamdata.skadedato`): ved en arbejdsulykke
datoen for ulykken, ved en erhvervssygdom datoen for anmeldelsen. En erhvervssygdom anmeldt før en skæringsdato
følger de tidligere regler, en erhvervssygdom anmeldt på eller efter datoen de nye. For 16-06-2011 er det
bekræftet af udvikleren (se `docs/domain/taf/tabt-arbejdsfortjeneste.md` §Periodeafgrænsning).

### Trin-for-trin beregning

#### Trin 1 – Grundløn (beregnes én gang per skade)

Grundlønnen omregner den faktiske årsløn til et fast niveau, så årsydelsen kan reguleres herfra. Niveauet afhænger af skadsdatoen:

**Skade før 01-07-2024 (2003-niveau):**
```
grundløn = round0(årsløn_afrundet_1000 × 367.000 / aarsloenMax[skadesår])
```

**Skade fra 01-07-2024 (2024-niveau):**
```
grundløn = round0(årsløn_afrundet_1000 × 608.000 / aarsloenMax[skadesår])
```

`aarsloenMax[skadesår]` er ASL-maksimum for skadesåret. En årsløn over maksimum afskæres ikke: den bevares som brugerinput, men er en rød feltfejl, der blokerer beregningen. Motoren gentager reglen for direkte kald (`aarsloen-over-max`) og giver da intet resultat.

#### Trin 2 – Grundydelse per afgørelse

Grundydelsen beregnes ud fra den EET-procent, der opgøres i den enkelte delperiode.
Kapitalisering og ændret tidligere dækning kan derfor ændre grundydelsen inden for samme afgørelse.

**Skade fra 01-01-2011:**
```
grundydelse = round2(grundløn × eet_pct × 0,83 × 0,92)
```

**Skade før 01-01-2011:**
```
grundydelse = round2(grundløn × eet_pct × 0,80)
```

Faktoren `0,92` er `(1 − 0,08)`, dvs. AM-bidragsaftrækket på 8 %. Skader fra før 2011 er fritaget.

**2024-grundydelse (kun for skader før 01-07-2024):**

For skader på 2003-niveau oprettes en separat "2024-grundydelse" til brug fra januar 2024:
```
grundydelse_2024 = round2(grundydelse × (1 + reguleringsprocentErhvervsevnetabFoer2024[2024] / 100))
```
Denne regulering svarer til den kumulerede opjustering til 2024-niveau (65,7 %). Fra og med 2024 benyttes `grundydelse_2024` som beregningsbase i stedet for den originale `grundydelse`.

**Ved delvis kapitalisering** beregnes to grundydelser per afgørelse:
```
eet_pct_før_aktuel_kap = afgørelsens_eet_pct − andre afgørelsers kapitaliseringsprocenter, der gælder på kapitaliseringsdatoen
grundydelse_fuld    = round2(grundløn × eet_pct_før_aktuel_kap × erstatningsniveau × amFaktor)
rest_eet_pct        = eet_pct_før_aktuel_kap − aktuel_kapitaliseringsprocent
grundydelse_rest    = round2(grundløn × rest_eet_pct × erstatningsniveau × amFaktor)
```

En ny afgørelses EET-procent erstatter altid den forrige i sin helhed – procenter lægges ikke oven på hinanden. Kapitaliseringsprocenter fra tidligere afgørelser fratrækkes dog kumulativt, fordi de procentpoint allerede er udbetalt som engangsbeløb.

Afgørelser sorteres efter afgørelsesdato, derefter virkningsdato og derefter række-id.
Afløsningsrækkefølgen følger denne sortering; overlapfradraget følger de faktisk opgjorte bidrag
fra alle tidligere afgørelser i den konkrete delperiode.

#### Overlap mellem afgørelser

For en afgørelse B med forgænger A er den normale skæringsdato:
```
skæringsdato(B) = første dag i måneden efter afgørelsesdato(B)
```

Dette gælder også, når afgørelsen træffes den første i måneden. Kapitalisering følger derimod
altid sin eksakte dato og kan reducere eller afslutte ydelsen før månedens udgang.

Hvis B's virkningsdato ligger før skæringsdatoen, og A ikke har `FS tilbageholdt EET = Ja`, opstår der en overlapsperiode:
```
overlapsperiode(B) = virkningsdato(B) til og med dagen før skæringsdato(B)
```

I overlapsperioden fortsætter A med sin løbende rest-EET. B bidrager kun med den positive difference mellem B's løbende rest-EET og A's løbende rest-EET:
```
overlap_eet_pct = max(0, rest_eet_pct(B) − sum(faktisk tidligere opgjorte bidragsprocenter))
```

Ved kun én tidligere afgørelse er fradraget dennes løbende rest. Ved flere afgørelser indgår
de faktiske bidrag fra hver delperiode. En mellemliggende nedsættelse, som gav nul ekstra,
må ikke bruges i stedet for den ældre ydelse, der fortsat blev opgjort.

Hvis differencen giver 0 kr. for en delperiode, vises delperioden ikke i tabellen eller PDF'en. De viste periode-rækker er derfor kravlinjer for faktiske beløb, ikke en komplet teknisk periodisering.

Fra skæringsdatoen yder B sin fulde løbende rest-EET, og A er ophørt.

Ved flere afgørelser truffet samme dag afløser de hinanden på deres virkningsdatoer.
Hver af disse virkningsperioder skal stadig fratrække en ældre afgørelses fortsatte ydelse.
Eksempel: En ældre afgørelse på 30 % fortsætter juni ud. To afgørelser fra samme dag i juni
fastsætter 40 % fra januar og 50 % fra april. De giver henholdsvis 10 % ekstra i januar–marts
og 20 % ekstra i april–juni; fra juli gives alene 50 % efter den sidste afgørelse.

#### FS tilbageholdt EET

`FS tilbageholdt EET` er et overgangsfelt på afgørelsen, der senere afløses. Når A har `FS tilbageholdt EET = Ja`, må A ikke bruges som den betalte forgænger i B's overlapberegning:

- A's selvstændige periode beregnes fortsat. Ved tilbagevirkende B ophører A dog senest dagen før B's faktiske virkningsdato.
- B's overlapdel beregnes mod en eventuel ældre, faktisk udbetalt afgørelse – ikke mod A. Findes ingen sådan forgænger, bliver der ingen synlig overlapdifference.
- B's almindelige del starter fra den gældende skæringsdato eller, når der ikke er en overlapperiode, fra B's faktiske virkningsdato.

Reglen gælder uanset om EET-procenten stiger, falder eller er uændret. Feltet på den sidste afgørelse har ingen beregningsmæssig effekt, fordi afgørelsen ikke afløses af en senere afgørelse. Den bindende beskrivelse findes i `src/contracts/domain-boundary-contract.md` §6.1, pkt. 7–9.

#### Trin 3 – Årsydelse for et givet beregningsår

Årsydelsen bestemmer den månedlige ydelse for et konkret kalenderår. Reguleringslogikken afhænger af grundlønsniveauet:

**Skade før 01-07-2024 (grundydelse i 2003-niveau):**

| Beregningsår | Formel |
|---|---|
| ≤ 2023 | `grundydelse × (1 + reguleringsprocentErhvervsevnetab[år] / 100)` |
| 2024 | `grundydelse_2024 × 1,000` |
| ≥ 2025 | `grundydelse_2024 × (1 + reguleringsprocentErhvervsevnetabFra2024[år] / 100)` |

**Skade fra 01-07-2024 (grundydelse i 2024-niveau):**

| Beregningsår | Formel |
|---|---|
| 2024 | `grundydelse × 1,000` |
| ≥ 2025 | `grundydelse × (1 + reguleringsprocentErhvervsevnetabFra2024[år] / 100)` |

Reguleringsopslaget er et direkte tabelopslag per kalenderår – ikke en kædeberegning som i EAL-sporet.

Årsydelsen rundes op til nærmeste hele kronebeløb deleligt med 12:
```
årsydelse = ceil12(beregnet_årsydelse)
månedlig_ydelse = årsydelse / 12
```
`ceil12(x) = Math.ceil(x / 12) × 12`. Der rundes aldrig ned.

#### Trin 4 – Periodeafgrænsning

**Hvad er beregningsåret (satsen)?**

Satsen for den første periode i en afgørelses fuld-sektion bestemmes af:

| Situation | Beregningsår (sats) |
|---|---|
| virkningsdato ≤ afgørelsesdato | Afgørelsesdatoens kalenderår |
| virkningsdato > afgørelsesdato | Virkningsdatoens kalenderår |

**Særregel – tilbagevirkende kraft:** Hvis virkningsdatoen ligger i et tidligere kalenderår end afgørelsesdatoen, gælder afgørelsesårets sats for hele perioden fra virkningsdatoen frem til 31-12 i afgørelsesåret. Fra 01-01 det følgende år reguleres normalt.

**Ophørsdato** er den tidligste af:
1. Beregningsdatoen
2. Dagen før næste afgørelses afløsningsdato
3. Dagen før kapitaliseringsdatoen (kun når afgørelsen faktisk kapitaliseres)
4. Dagen før folkepensionsdatoen
5. Dagen før 2-årsgrænsen ved en endelig afgørelse omfattet af toårsreglen (se nedenfor)

Kun beregningsdatoen medregner selve dagen. En løbende ydelse regnes altid kun til og med dagen før en
kapitalisering – også differencekravets proformakapitalisering på beregningsdatoen, hvorfor differencekravet opgør
løbende ydelser til og med dagen før beregningsdatoen. En beregning, der medtager kapitaliseringsdagen, er en fejl.

Folkepensionsdatoen beregnes centralt i `src/data/folkepensionAlderRates.ts` ud fra skadelidtes fødselsdato og afgørelsens kontroltidspunkt. Løbende EET må ikke udlede folkepensionsalder fra kapitaliseringstabelfilerne.

Næste afgørelses afløsningsdato er:
- næste afgørelses faktiske virkningsdato, hvis den nuværende afgørelse har `FS tilbageholdt EET = Ja`
- næste afgørelses skæringsdato, hvis overlapreglen bruges
- næste afgørelses faktiske virkningsdato, hvis der ikke er overlap

**Særreglen ved ≤ 2 år til folkepension gælder kun for `Endelig` og skader fra 1. juli 2007:**
- Hvis en endelig afgørelse træffes mere end 2 år før folkepensionsalderen, sker der ingen tvungen kapitalisering. Løbende ydelser fortsætter til og med dagen før folkepensionsdatoen.
- Hvis en endelig afgørelse træffes inden for eller præcis 2 år før folkepensionsalderen, skal hele det resterende erhvervsevnetab kapitaliseres, som udgangspunkt på afgørelsesdatoen. En senere indtastet kapitaliseringsdato er tilladt med gul advarsel.
- Hvis virkningsdatoen i dette tilfælde ligger før 2-årsgrænsen, løber ydelserne fra virkningsdatoen til og med dagen før 2-årsgrænsen. Der er ingen løbende ydelser i toårsvinduet, heller ikke ved en senere kapitaliseringsdato.
- Hvis virkningsdatoen ligger på eller efter 2-årsgrænsen, tilkendes ingen løbende ydelser.

For skader før 1. juli 2007 sker ingen tvungen kapitalisering, heller ikke ved en endelig afgørelse på eller efter folkepensionsdatoen. Løbende ydelser opgøres frem til og med dagen før folkepensionsdatoen; tomme kapitaliseringsfelter er i denne situation også tilladt under 50 % EET.

Ved genoptagelse med afgørelsesdato før 1. juli 2024 vurderes 2-årsreglen på den tidligere kapitaliseringsdato; fra 1. juli 2024 på den nye afgørelsesdato. Ligger denne mere end to år før folkepension, fortsætter den ikke-kapitaliserede rest efter de almindelige regler, også selv om den nye afgørelse træffes i 2-årsvinduet. Den tidligere afgørelses kapitalisering må ikke ligge efter en senere tvungen fuldkapitalisering; en sådan dato markeres rød og blokerer beregningen. Se [den samlede særregel](./under-to-aar-til-fp.md).

`Delvist endelig` og `Midlertidig` følger ikke denne tvungne fuldkapitalisering. De løbende ydelser fortsætter derfor til og med dagen før folkepensionsdatoen, medmindre afgørelsen ophører tidligere på grund af næste afgørelse eller en faktisk kapitalisering.

**Rest-sektionen** (ved delvis kapitalisering med rest-EET > 0):

Starter på kapitaliseringsdatoen og løber til den tidligste af beregningsdatoen, dagen før næste afgørelses afløsningsdato og dagen før folkepensionsdatoen.

Kapitalisering er global og datoafhængig: alle kapitaliseringer med dato på eller før en delperiodes startdato reducerer løbende rest-EET for alle afgørelser. Det gælder både fuld-ydelsesperioder og overlapsperioder.

Hvis en senere kapitalisering reducerer en tidligere afgørelses løbende rest til nul, ophører
den tidligere ydelse dagen før kapitaliseringsdatoen. Det er denne dato og årsagen
«Kapitalisering», der vises over tabellen; den senere nominelle afløsningsdato må ikke vises
som ydelsens ophør. Tekniske nulperioder bevares som grundlag for overlap og forklaringer.

#### Trin 5 – Beregnet EET per periode-række

```
beregnet_eet = round0(måneder_præcis × månedlig_ydelse)
```

Direkte tilstødende intervaller med samme satsår, grundydelse, regulering og månedsydelse
samles før denne afrunding. En neutral teknisk deling må ikke ændre beløbet: én hel måned
med 2.661 kr./md. giver 2.661 kr., også hvis kapitalisering midt i måneden ændrer både den
tidligere og den nye rest lige meget. Forklaringen bevarer kapitaliseringens eksakte grænse.

Måneder opgøres med den domæne-neutrale `sumMaanedsbroekForInterval` fra
`domain/dates/maanedsbroek.ts`, som tæller dage/dage-i-måneden for hver dag i perioden. Det fulde
decimaltal bruges i beregningen.

I alt per afgørelse: summen af alle rækker (fuld + rest sektion). Der er ingen samlet total på tværs af afgørelser.

### Visning på fanen og i dokumentet

- Over tabellen står ophøret som «Løbende ydelse ophører» ved en ægte ophørsårsag og som «Løbende ydelse opgjort
  til og med», når beregningsdatoen afgrænser (`eet-snapshot-contract.md` §4.4). Dokumentet nævner ikke
  beregningsdatoen som sådan; det er nok, at opgørelsens slutdato fremgår.
- Ved 2003-grundløn og rækker både før og fra 2024 står noten «Frem til 1. januar 2024 beregnes grundydelsen i
  2003-niveau og derefter i 2024-niveau.» (`visGrundydelseNiveauSkift`). Den er tilstrækkelig forklaring på
  «Regulering»-kolonnens skift.

### Afrundingsregler (oversigt)

| Situation | Metode |
|---|---|
| Grundløn | `round0` – halvt-væk-fra-nul til hele kr. |
| Grundydelse | `round2` – halvt-væk-fra-nul til 2 decimaler |
| Årsydelse | `ceil12` – op til nærmeste 12-delelige |
| Månedlig ydelse | Ingen afrunding – altid hele kr. (`årsydelse / 12`) |
| Beregnet EET | `round0` – halvt-væk-fra-nul til hele kr. |

---

## Del 2 – Teknisk reference for programmeringsassistenter

### Primær fil

`src/domain/erhvervsevnetab/eetLoebendeYdelserCalculation.ts`

Den fælles periodeplan ligger i `src/domain/erhvervsevnetab/eetLoebendePerioder.ts`.
Herfra afledes både pengetabellens intervaller og ophørsoplysninger. Overlapforklaringen
bruger planens komplette delperioder, også når de er udeladt som nulkrav i pengetabellen.

### Interne hjælpefunktioner

`collectResolvedAfgoerelser` ligger i beregningsfilen, resten i `eetLoebendePerioder.ts`.

| Funktion | Beskrivelse |
|---|---|
| `collectResolvedAfgoerelser()` | Filtrerer og sorterer afgørelser |
| `resolveAfgoerelseTransition()` | Afgør om overgangen bruger overlap-skæringsdato eller faktisk virkningsdato |
| `buildComputedSectionRows()` | Bygger kravlinjer for overlap og fuld løbende ydelse |
| `buildLoebendePeriodeplan()` | Samler afgrænsninger og faktiske bidrag for hele afgørelseskæden |
| `buildFullSectionPeriods()` | Bygger fuld-ydelsesperioder inkl. satsår ved tilbagevirkende kraft |
| `buildCalendarYearSectionPeriods()` | Bygger kalenderårssplit til overlapperioder |
| `buildKapitaliseringEvents()` | Opløser globale kapitaliseringer og deres datoer |
| `resolveFolkepensionsDagFoer()` | Beregner dagen før folkepensionsdatoen som ophørskandidat via `src/data/folkepensionAlderRates.ts` |

### Tests

`src/__tests__/domain/erhvervsevnetab/eetLoebendeYdelserCalculation.test.ts`

Dækker beregningen af løbende ydelser, herunder særreglen for `Endelig` ved `≤ 2 år` til folkepension.

