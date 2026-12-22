# Feriegodtgørelse oven i fuld løn, mens skadelidte er sygemeldt

Faglig reference for en juridisk regneregel, der ser ud som en fejl, men er rigtig. Reglen er udviklerens juridiske
afgørelse og må ikke «rettes» uden en ny afgørelse.

## Reglen

**Så længe skadelidte er sygemeldt, beregnes der feriegodtgørelse af lønnen – også når skadelidte fik fuld løn under
sygdom.** Det følger af samspillet mellem ferieloven og erstatningsansvarsloven.

| Skadelidtes ret | Feriegodtgørelse |
|---|---:|
| Uden ret til 6. ferieuge | 12,5 % |
| Med ret til 6. ferieuge, som ikke er betalt gennem overenskomstens fritvalgs- eller SH/SO-sats | 15 % |

**6. ferieuge må ikke tælle med to gange.** I flere private overenskomster betaler fritvalgs- eller SH/SO-satsen allerede de fem
feriefridage. Satsen er da 12,5 %, selv om skadelidte har ret til 6. ferieuge, og overenskomstens egen sats står uændret
(`src/contracts/feriepenge-begreber-contract.md` §2e).

Resultatet er en erstatning, der svarer til **12 måneders løn plus feriegodtgørelse oveni**. De 12 måneders løn dækker i
forvejen ferien, så skadelidte bliver i en vis forstand overkompenseret. Det er ulogisk, men juridisk korrekt.

**Forhøjet ferietillæg.** Kun den del, der ligger ud over det almindelige ferietillæg på 1 %, lægges til de 12,5 % eller
15 %. Den almindelige procent er selve det tillæg, der er omregnet. For kommunalt ansatte med standardsatsen:

| Periode | Samlet ferietillæg | Heraf forhøjelse | Sats med 6. ferieuge |
|---|---:|---:|---:|
| Til og med 30. april 2024 | 1,95 % | 0,95 % | 15,95 % |
| 1. maj 2024 – 31. december 2026 | 2,48 % | 1,48 % | 16,48 % |

Fra 1. januar 2027 optjener kommunalt ansatte ikke længere 6. ferieuge, men et årligt fritvalgsbidrag på 2,35 %. Det
erstatter de 2,5 procentpoint for 6. ferieuge og må ikke lægges oven i dem. Satsen bliver 12,5 % + 2,35 % + 1,48 % i 2027.
Udvikleren har afgjort det. Fra 2028 er beregningen ikke afklaret, og programmet spærrer for sygemeldte med løn under ferie.

Kilder: Aftale om ferie (05.12) § 25 giver 1 %, og Aftale om 6. ferieuge m.m. (05.11) § 32 giver forhøjelsen. KL's
ferievejledning fra 2020 beskriver ydelsen som «et ferietillæg på 1 %» samt «et forhøjet ferietillæg på 0,95 %».

Eksempel: Skadelidte har 35.000 kr. i månedsløn og er sygemeldt et helt år. Lønnen er 420.000 kr. Med 12,5 % er grundlaget
472.500 kr., og med 15 % er det 483.000 kr. (før pension og øvrige tillæg).

## Hvornår reglen ophører

**Bliver skadelidte helt eller delvist raskmeldt, skal overkompensationen ikke længere medregnes.** Det gælder også ved
overgang til fleksjob. Fra det tidspunkt følger ferieydelsen den almindelige regel: Løn under ferie giver ferietillæg, og
ellers gives feriegodtgørelse (`src/contracts/feriepenge-begreber-contract.md` §2, regel 1–2).

| Situation | Ferieydelse ved løn under ferie |
|---|---|
| Sygemeldt | 12,5 % eller 15 % feriegodtgørelse |
| Delvist raskmeldt | Ferietillæg |
| Fuldt raskmeldt | Ferietillæg |
| Fleksjob | Ferietillæg |

Får skadelidte ikke løn under ferie, er feriegodtgørelsen den almindelige ydelse. Den fortsætter efter raskmeldingen og er
ikke overkompensation. Overkompensationen ligger dér i stedet i dagene: En delvist uarbejdsdygtig får erstatning for de uger,
hvor der ellers ville være arbejdet, men ikke for ferien. Det er i praksis ca. 46 uger plus feriegodtgørelse.

**Afgrænsningen af fuld uarbejdsdygtighed** (udviklerens afgørelse):

- Den afgøres af helbredet, ikke af om ansættelsen består. En opsagt skadelidt, der fortsat ikke kan arbejde, er omfattet.
- Den gælder personen og derfor alle ansættelsesforhold på samme tid.
- Bliver skadelidte igen fuldt uarbejdsdygtig, gælder reglen igen fra den dato.
- Er skadelidte fuldt arbejdsdygtig, er der ikke hjemmel til et krav, heller ikke når et job er mistet.
- **Fuld sygeløn giver 0 kr. i tab.** Ferieydelsen regnes ens i den forventede og den faktiske løn. Med 15 % på den ene side og
  1 % på den anden ville en skadelidt med fuld sygeløn på 35.000 kr. få et krav på 4.900 kr. om måneden.

## Betydning i Mineo

- **Erstatningsopgørelsens omregning af ferietillæg til 12,5 % eller 15 % er denne regel.** At månedslønnen allerede dækker
  ferien, er ikke et argument for at fjerne omregningen.
- **Brugeren angiver det faktiske ferietillæg, og programmet omregner det.** «Tilstand» på hver TAF-periode afgør, om
  overkompensationen regnes med: ved «Uarbejdsdygtig» bruges feriegodtgørelsen, ved «Delvist uarbejdsdygtig» ferietillægget.
- **Opgøres sagen i arbejdsdage, omregnes ferietillægget altid,** uanset tilstand. Dér udgår både feriedagene og lønnen for dem, så
  det er den registrerede ferie, der stopper overkompensationen (`periodisering-contract.md` §6 og §6A).
- **Årsløn er ikke omfattet.** Dér opgøres den faktiske ferieydelse (`feriepenge-begreber-contract.md` §2c).
- **«Helbredsforhold» og «Arbejdssituation» påvirker ikke satsen.** De beskriver kun status ved periodens udløb.
- **Tidligere gemte sager** får alle perioder sat til «Uarbejdsdygtig» (`schema-evolution.md` §3.1b). Vedrører en del af opgørelsen
  tiden efter en delvis raskmelding, skal brugeren selv vælge «Delvist uarbejdsdygtig» for den del.
