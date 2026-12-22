# Tilføj en privat overenskomst

Fast opskrift til at indlægge en ny privat overenskomst i `overenskomster` i `src/data/overenskomstRates.ts`.
De offentlige overenskomster (`offentligeOverenskomster`) følger ikke denne opskrift. Deres satser står i `src/data/KL/regelsaet/`
og samles i `src/data/offentligeLoenreglerRegister.ts`.

## 1. Afklar inddata før kodning

- Navn (præcis UI-tekst).
- ID i kebab-case, unikt. ID'et gemmes i `.eo`-filer og må aldrig ændres eller genbruges, når det først er udgivet.
- Lønmodtager- og arbejdsgiverorganisation(er) (lister).
- Grundløn angivet pr. `'Time'` eller `'Måned'`.
- Satsperioder med konkrete ikrafttrædelsesdatoer: grundløn, SH/SO-sats, fritvalg, AG-pension og eventuelle
  direkte SFGG-satser (standard eller differentieret faglært/ufaglært × København/provins).
- SFGG-ordningen (`sfggPolicy`): følger overenskomsten ferieloven med en referenceperiode (fx «4 uger»), eller
  har den en direkte SFGG-sats? Bortfalder SFGG under arbejdsgiverbetalt sygeløn?
- Om SH-dage regnes med en afvigende sats (`shDageAlmindeligLoenRegel`: `fritvalgDelta`, `shSoDelta`,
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
