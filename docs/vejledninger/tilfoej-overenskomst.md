# Tilføj en overenskomst

Private og offentlige overenskomster har hver sin opskrift, fordi lønnen beregnes forskelligt:

- **Private** (afsnit 1–6): én post i `overenskomster` i `src/data/overenskomstRates.ts`.
- **Offentlige** (afsnit 7–13): et regelsæt i `src/data/KL/regelsaet/` og en post i `offentligeOverenskomster`.

# Private overenskomster

## 1. Afklar inddata før kodning

- Navn (præcis UI-tekst).
- ID i kebab-case, unikt. ID'et gemmes i `.eo`-filer og må aldrig ændres eller genbruges, når det først er udgivet.
- Lønmodtager- og arbejdsgiverorganisation(er) (lister).
- Grundløn angivet pr. `'Time'` eller `'Måned'`.
- Satsperioder med konkrete ikrafttrædelsesdatoer: grundløn, SH/SO-sats, fritvalg, AG-pension og eventuelle
  direkte SFGG-satser (standard eller differentieret faglært/ufaglært × København/provins).
- SFGG-ordningen (`sfggPolicy`): følger overenskomsten ferieloven med en referenceperiode (fx «4 uger»), eller
  har den en direkte SFGG-sats? Bortfalder SFGG under arbejdsgiverbetalt sygeløn?
- Om SH-dage regnes med en afvigende sats (`shDageAlmindeligLoenRegel`: `fritvalgDelta`, `fritvalgDeltaFra`, `shSoDelta`,
  `shSoOverride`).
- Om en af satserne allerede betaler 6. ferieuge (de fem feriefridage) – helt, eller kun når der ikke er almindelig løn på
  helligdage (`sjetteFerieuge`). Angiv bestemmelsen i en kommentar over feltet.

Ved tvivl om domænedata: stop og afklar før implementering.

## 2. Posten

Tilføj posten i `overenskomster` med samme tabellignende opstilling som de eksisterende:

```ts
  // <Navn>
  {
    meta: {
      id:               toOverenskomstId('<nyt-id>'),
      navn:             '<Navn>',
      loenmodtagerOrg:  ['...'],
      arbejdsgiverOrg:  ['...'],
      grundloenAngivetPer: 'Time',
      sfggPolicy: {
        fravigerFerielov: false,
        model: 'ferielov',
        direkteSatsErDifferentieret: false,
        bortfalderUnderArbejdsgiverbetaltSygeloen: false,
        referenceperiodeLabel: '4 uger',
      },
    },
    shDageAlmindeligLoenRegel: { shSoDelta: -0.059 }, // kun hvis relevant
    // § <nr.>: <hvad overenskomsten siger om betaling af feriefridage>
    sjetteFerieuge: { indeholdtI: 'shSo', ogsaaVedAlmindeligLoenPaaShDage: false }, // eller 'ikkeIndeholdt'
    satser: satserFromTable(
      { fritvalg: 0, sfgg: null, sfggFaglKbh: null, sfggFaglProv: null, sfggUfaglKbh: null, sfggUfaglProv: null },
      [
        // fraDato          │ Grundløn         │ SH/SO-sats          │ AG-pens.
        ['01-03-2026',            146.08,             0.100,            0.1100 ],
        ['01-05-2025',            142.51,             0.090,            0.1100 ],
      ]
    ),
  },
```

`satserFromTable` tager de felter, der er ens i alle perioder, som første argument; rækkerne indeholder `fraDato`,
grundløn og derefter – i fast rækkefølge – de af SH/SO-sats, fritvalg, AG-pension, `sfgg`, `sfggFaglKbh`,
`sfggFaglProv`, `sfggUfaglKbh` og `sfggUfaglProv`, der ikke står i det første argument. Et forkert antal kolonner
kaster ved indlæsning. Kolonnekommentaren over rækkerne skal navngive netop de kolonner, rækkerne har.

## 3. Datakrav

Modulet afviser ved indlæsning en post, der bryder dem:

- Satserne står strengt nyeste først, med unikke `fraDato` i formatet `dd-mm-åååå`.
- En privat overenskomst fastsætter SH/SO-sats, fritvalg og AG-pension i hver periode. Et tillæg, den ikke giver,
  skrives som `0`; `null` ville åbne feltet for brugerens egen indtastning. `shSoOverride` må ikke være `null`.
- `sfggPolicy` er internt konsistent og matcher satserne: `model: 'direkte_sats'` ⇔ der findes direkte
  SFGG-satser (og så er `referenceperiodeLabel` `null`); `direkteSatsErDifferentieret` ⇔ der findes
  differentierede satser; `fravigerFerielov` er sand ved direkte sats, ved bortfald under arbejdsgiverbetalt
  sygeløn og ved en anden referenceperiode end «4 uger».
- Er 6. ferieuge indeholdt i en sats, er satsen over 0 i hver periode, også efter SH-dage-reglen, når ugen siges at blive i
  satsen. Den kan kun udgå ved almindelig løn på helligdage, når der er en `shDageAlmindeligLoenRegel`.
- ID'et er unikt blandt både private og offentlige overenskomster.

Procenter skrives som decimaler (`0.1550` = 15,5 %), og `null` bruges kun om felter, overenskomsten ikke har.

## 4. Formatering

- Én tom linje over hver `// <Navn>`-kommentar og ingen ekstra tomme linjer mellem posterne.
- Kolonnerne i `meta` og satsrækkerne står på linje som i de eksisterende poster.
- Ingen trailing whitespace.

## 5. Gennemslag

Posten bliver automatisk tilgængelig i opslagene (`getOverenskomstMetaById`, `getOverenskomsterByOrg`,
`getAlleLoenmodtagerOrg`, `getAlleArbejdsgiverOrg`, `getEffektiveSatserForDato`, `getEffektiveSatserForPeriode`
m.fl.), så UI-komponenterne kræver typisk ingen ændringer.

## 6. Tests og verifikation

- Tilføj i `src/__tests__/data/overenskomstRates.test.ts` en test af, at ID'et findes via
  `getOverenskomstMetaById`, og af en eventuel `shDageAlmindeligLoenRegel`. Brug `toBeCloseTo` ved
  decimalsammenligning.
- Tilføj overenskomsten i facit i `src/__tests__/domain/loen/sjetteFerieuge.test.ts`.
- Opdatér katalogets golden-fingerprint for `overenskomster` i `src/__tests__/data/calculationDataCatalog.test.ts`
  med en begrundelse.
- Kør `npm run check:types` og
  `npm run test:file -- src/__tests__/data/overenskomstRates.test.ts src/__tests__/data/calculationDataCatalog.test.ts`.

# Offentlige overenskomster

Reglerne står i `src/contracts/kl-loenberegning-contract.md`. Overenskomsten er kun data; er der brug for en betingelse i beregningen, så stop
og afklar. Brug `src/data/KL/regelsaet/73.01.ts` som mønster til en enkel overenskomst og `70.01.ts` til en med mange grupper.

## 7. Aflæs satserne i kilden

Noter i `docs/domain/taf/offentlige-overenskomster-arbejdsgrundlag.md` er et udgangspunkt, ikke en kilde. Aflæs hver sats i overenskomsten, og
lad en anden aflæsning kontrollere den. Find:

- pensionen for hver gruppe som **samlet bidrag** med datoer, og om timelønnede har en anden sats
- om en del af pensionen kan udbetales som løn, fra hvilken grænse, for hvem, og hvad der er standard
- om der er et selvstændigt fritvalgstillæg eller et midlertidigt løntillæg i 2027
- overenskomstens supplement til fritvalgsbidraget fra 1. januar 2028 for hver ansættelsesform
- ferietillægget, og om overenskomsten har én sats eller flere
- om lønnen følger overenskomstens egne løntrin

Programmet har kun pensionsgivende og ikke-pensionsgivende løn. Har overenskomsten en særskilt pensionssats for en bestemt del af lønnen, lægges den ikke
ind (`src/contracts/kl-loenberegning-contract.md` §3).

En sats, kilderne ikke giver et sikkert svar på, skrives som et `uafklaret` trin med en forklaring til brugeren. Den må aldrig sættes til 0 eller gættes.

## 8. Regelsættet

Opret `src/data/KL/regelsaet/<nummer>.ts` med en `Regelsaet`-konstant, fx `REGELSAET_78_01`. Filens første kommentar siger, hvem den gælder, og
hvilke perioder der er ukendte.

1. **Kilder:** Én funktion pr. dokument (`ok26`, `ok24`, `forligOk26`), der giver `dokument`, `sted`, `link` og `status`. `dokument` og `sted`
   trykkes i dokumenterne og skal kunne læses af en modpart. `status` er `faerdigTekst`, `kopi`, `forlig` eller `ikkeEntydigt`.
2. **Pension:** `pension` med `slags: 'satsgrupper'` og én gruppe pr. sats. Gruppens `id` begynder med nummeret og **må aldrig ændres**, for det gemmes i
   sagen. `betegnelse` er teksten på listen. `forvalgt` er den almindelige gruppe; den skal også gælde timelønnede. En gruppe, som timelønnede
   ikke kan have, får `kunMaanedsloennede`, og en anden timelønssats står i `timeloennet`.
3. **Fritvalg:** `pensionOverTaerskel` for pension over en grænse, `tillaeg` for et selvstændigt tillæg, og intet felt, når der ikke er noget valg.
   Skifter standarden, bruges `forvalgSkifter`; er valget først kommet senere, bruges `indfoert`. Grænser fra 2028 skal ikke med.
4. **Særregler for en gruppe** står i gruppens `egneRegler`. Alt, der er ens for hele overenskomsten, står på regelsættet.
5. **Supplementet:** `supplement` for hver ansættelsesform. Siger overenskomsten, at der ikke er noget, bruges `intetSupplement`. En ansættelsesform uden svar
   udelades; den spærrer da fra 2028.
6. **Ferietillæg:** `forhaandsvalgtFerieydelsesgruppe` peger på en gruppe i `klFaellesaftaler.ts`, men kun når overenskomsten har én sats for
   ansættelsesformen. Findes satsen ikke, tilføjes en ny gruppe dér.
7. **Øvrigt:** `midlertidigtLoentillaeg` og `egneLoentrin`, når overenskomsten har dem.

Modsat de private satser skrives procenten som et tal (`17.3` = 17,3 %), datoer som `iso('2027-04-01')`, og de **ældste satser står først**. Et aftalt
nul skal have `aftaltNul: true`.

## 9. Registrér den

1. `offentligeOverenskomster` i `src/data/overenskomstRates.ts`: `offentligOverenskomst('KL', '<id>', '<Navn>, <nummer>', ['<organisation>'])`. Id'et er i
   kebab-case og må aldrig ændres. Nummeret skal med i navnet, så listen kan søges på det.
2. `OFFENTLIGE_LOENREGLER.overenskomster` i `src/data/offentligeLoenreglerRegister.ts`: samme id som nøgle til regelsættet.
3. Filstien under `offentlige-loenregler` i `src/data/catalog/beregningsdataCatalog.ts`.
4. Slet overenskomstens rækker i arbejdsgrundlaget.

En regional overenskomst følger samme vej med `'RLTN'`, `omraade: 'Region'` og sin fil under `src/data/RLTN/`. En statslig kræver først, at
`OffentligOverenskomstType` udvides, for typen vælger også løntrinsskalaen.

## 10. Datakrav

`validerOffentligeLoenregler` afviser ved indlæsning bl.a.:

- datoer, der ikke er strengt stigende, en kilde uden sted eller link, og et nul uden `aftaltNul`
- et midlertidigt tillæg eller fritvalgstillæg uden ophør før 1. januar 2028
- et supplement, der ikke begynder 1. januar 2028, eller to satser for samme ansættelsesform
- et gruppe-id, der findes i forvejen, og et forvalg, der ikke findes eller kun gælder månedslønnede
- `indfoert`, der ikke er grænsens første dato

Valideringen kan ikke se, om et tal er skrevet forkert. Det kan kun testene i afsnit 12.

## 11. Gennemslag

Felter, satslister, «Sådan beregnes lønnen», regulering, PDF, Word og advarslerne om arbejdsgiveren læser regelsættet. Der er normalt ingen
kode at ændre uden for `src/data/`.

## 12. Tests

- `src/__tests__/data/offentligeLoenregler.test.ts`: tilføj gruppernes id'er til listen over faste id'er, og skriv satserne ind i tabellerne **direkte fra
  kilden** og ikke fra regelsættet. Listen over forvalgte ferietillæg skal også passe.
- `src/__tests__/domain/loen/kl/kommunaleFaggrupper.test.ts`: tilføj regelsættet, mindst ét facit regnet i hånden som rask og som sygemeldt, satsen
  dagen før og på hver skæringsdato, og hver ukendt sats som en mangel.
- `src/__tests__/domain/loen/overenskomstliste.test.ts`: tilføj navnet på listen for en kommune.
- `src/__tests__/domain/erstatningsopgoerelse/helpers/eoRuntimeInputArbitrary.ts`: tilføj id'et, så de opdigtede sager også bruger overenskomsten.
- `src/__tests__/data/calculationDataCatalog.test.ts`: opdatér fingerprintet for både `overenskomster` og `offentlige-loenregler`.

## 13. Verifikation

Kør `npm run check:types` og `npm run test:file --` med de fire testfiler i afsnit 12. Åbn derefter programmet, vælg overenskomsten på Lønindkomst, og
kontrollér listen over grupper og «Sådan beregnes lønnen» på en dato før og efter hvert satsskift. Se også på bilaget i Word; lange navne kan blive brudt.
