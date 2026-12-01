# Restliste – udtrækspunkter, der endnu ikke er behandlet

Lavet 2026-12-01 efter G1–G5: alle punkter i `udtraek-1` … `udtraek-7` fratrukket dem, fundfilerne `fund-G1` …
`fund-G5` har indarbejdet eller forkastet. Punkt `2/A29` er `udtraek-2`, afsnit A, punkt 29. Emnet er kun
punktets første linje – læs den fulde tekst i udtrækket, og efterprøv den mod koden før indarbejdelse. Find
punktet med Grep: i udtræk 1–5 `^29\. ` (nummereringen starter forfra i afsnit A, B og C – vælg træffet i det rigtige
afsnit), i udtræk 6–7 `^(\*\*)?A29\.`. Læs kun punktet og dets nabolinjer, ikke hele udtrækket.

Hver gruppe tager sine egne rækker. Ser et punkt i en anden gruppes tabel ud til at høre til dine dokumenter, så tag
det og skriv det i din fundfil. Behandlede punkter skrives i fundfilen som hidtil; denne liste opdateres ikke.

## G6 – `docs/architecture/`

| Punkt | Emne | Bemærkning |
|---|---|---|
| 1/B2 | Advarsler om en brugerindtastet tabel bor i tabellens eget modul som rene funktioner … |  |
| 1/B3 | En motorafvisning, som feltmodellen ikke kender, rettes i feltmodellen som `rule`-validator … |  |
| 1/B4 | Filtrerer en aggregator et issue væk, skal den efterprøve issuets bivirkninger, for … |  |
| 1/B14 | En forudsætningsrække må ikke ligge i en sektion, som en kalder slår fra med et `include*Header`-flag. … |  |
| 1/B15 | `eoValues` er en læseprojektion. En consumer, der udleder tælling, label eller selector … |  |
| 2/B6 | Når to dele af samme opgørelse regner samme tal, afledes den ene af den anden. Kilde: … |  |
| 6/A24 | EO-rækkeregler. - Manglende øvrige fraværsdage vises som «-» i beregningsgrundlaget, … |  |
| 6/B10 | Arkitekturværn. - Værnene fanger alle importformer: default, namespace, side-effect, … | arkitekturværnenes liveness-del → `docs/architecture/`; testdelen → `src/__tests__/AGENTS.md` (stykke 6) |
| 6/B23 | Issue-input til EO-rækkebuilders. Rækkebuilders får en afgrænset issue-projektion … |  |
| 6/C5 | Fysisk dokumentkontrol mangler. Rendering, klipning, sideskift og sidehoved/-fod … |  |
| 7/B1 | Reguleringslaget har ingen stille neutral fallback. Reguleringen slås op pr. dato … |  |
| 7/B9 | (se udtrækket) | alt undtagen «load fylder aldrig en fil op med app-defaults» (står i AS) |

## G7 – `docs/domain/**`

| Punkt | Emne | Bemærkning |
|---|---|---|
| 1/A8 | Huller i lønoplysningerne giver kun en gul advarsel, når hullet er helt uden indtægt. … |  |
| 1/A16 | To regler for lønudvikling og regulering mangler: - En forhøjet grundløn, der er … |  |
| 1/A21 | En ydelsesperiode uden arbejdsdage giver gul ring på ydelser og lønindkomst. Kilde: … |  |
| 1/A24 | (se udtrækket) | kun BB-432 (dagsløn under 100 kr.); resten står i EOS |
| 1/A25 | (se udtrækket) | kun huller mellem TAF-rækker; resten står i EOS §6.2 |
| 1/A27 | Urealistisk store satser for anciennitetstillæg og sygeferiegodtgørelsens dagssats … |  |
| 1/A28 | (se udtrækket) | kun hvilke valg der flytter SFGG-fraværsdagenes enhed; resten står i CA §8 |
| 1/A29 | Tekster i bilag, bekræftelser og graf mangler i kontrakterne: - SFGG-bilaget siger … | kun BB-453 (SFGG); resten står i EOS/DOC |
| 1/A40 | «EET efter EAL» viser ikke, hvilken kilde der blev brugt til årsløn og EET-procent. … |  |
| 1/A42 | Fem visningsønstre fra 11b og 11e er afvist eller delvist gennemført: - Linjen «Ikke … |  |
| 1/A48 | EAL-årslønnen har intet loft. Loftet ligger på det beregnede beløb. Kilde: S «Åbne … |  |
| 2/A1 | Allerede udbetalte måneder tælles dagbaseret. Domænedokumentet beskriver stadig hele … |  |
| 2/A4 | To lønrækker for samme periode er lovlige og blokerer ikke (fx to ansættelsesforhold). … | kun TAF-delen; Årsløn står i ÅL §2c |
| 2/A24 | «Kun relevant ved tidligere kapitalisering.» på tidl. kap.dato er tilstrækkelig, … |  |
| 2/A26 | Kapitalisering-fanen er bevidst uafhængig af beregningsdatoen (viser også kapitaliseringer … | kun mekanikken; reglen står i EET §4.3 |
| 2/A27 | Kapitalisering-fanen gengiver myndighedsafgørelser: lempet efterregningskrav (ingen … |  |
| 2/A28 | «Kapitaliseringsfaktor» er samme begreb i ASL (tabelopslag) og EAL (altid 10) og … |  |
| 2/A29 | EET efter EAL: uden særskilt EAL-procent bruges den seneste ASL-procent uden skelen … | forældet – motoren filtrerer på beregningsdatoen, og `eal-beregning.md` punkt 0 er rigtig; efterprøv kun |
| 2/A30 | Kilden til årsløn/EET-procent (EAL eller ASL-fallback) vises ikke i specifikationen … |  |
| 2/A32 | Differencekravets bilag er regnet på sagen pr. beregningsdatoen og må vise andre … |  |
| 2/A33 | Løbende ydelser regnes altid kun til og med dagen før en (proforma)kapitalisering; … |  |
| 2/A35 | «Ikke kapitaliseret.» bevares ved midlertidige afgørelser (pædagogisk værdi). Kilde: … |  |
| 2/A36 | Mer-erstatningens «Reguleringsprocent (ÅÅÅÅ)» viser bevidst satsåret, ikke en dato. … |  |
| 2/A37 | Niveauskift-noten (2003→2024) er tilstrækkelig forklaring på «Regulering»-kolonnens … |  |
| 2/A38 | Beregningsdatoen nævnes ikke som «beregningsdato» i Løbende ydelser-dokumentet; det … |  |
| 2/A42 | «(afrundet)» er nok; afrundingsenheden (nærmeste 500 kr.) skrives ikke. Kilde: FT … |  |
| 2/A44 | (se udtrækket) | kun «ingen formel ved 0 % aldersreduktion»; fortegnsreglen står i AC §6 |
| 2/A46 | EAL-loftet vises som minimum: «Højeste erstatningsniveau i beregningsåret ÅÅÅÅ», … |  |
| 2/A47 | Feltet hedder «Virkningsdato» overalt (domænedok. har «Startdato for de løbende ASL-ydelser» … |  |
| 3/A25 | Maksimum for løse ferie-/feriefridage regnes kun mod TAF-afsnittets egne ferieperioder. … |  |
| 3/A26 | Huller mellem TAF-rækker advares ikke. Det er forventeligt. Afvist: BB-428. Kilde: … |  |
| 3/A28 | Værn for beregningsgrundlaget: - Alt, der giver nævneren 0, er en rød feltfejl. Det … |  |
| 3/A30 | En beregningsperiode efter skadedatoen er lovlig. Den bruges, når der ikke findes … |  |
| 3/A34 | Øvrigt fravær uden løn giver én linje pr. mangel. Et 0 i «Antal fraværsdage» og en … |  |
| 3/A40 | Bilaget «SH-dage» medtager beregningsperioden, når grundlaget opgøres i arbejdsdage. … |  |
| 4/A2 | Overlap og samme periode med forskellige beløb advares ikke (afvist overlapregel). … |  |
| 4/A3 | Ti-gange-advarslens detaljer og afvist «ti gange mindre». Gruppe: Lønindkomst pr. … | kun TAF-delen; Årsløn står i ÅL §2c |
| 4/A4 | Fremtidig lønperiode: gul ring, men ikke den igangværende måned (lønsedler udstedes … | kun TAF-delen; Årsløn står i ÅL §2c |
| 4/A15 | Rimelighedsadvarsler i lønudviklingen (gule, spærrer ikke): procentsats over 10 % … |  |
| 4/A16 | Anciennitetstillæg: slået til uden dato/sats spærrer med linje og link, uden rød … |  |
| 4/A17 | Privat overenskomst før første satsperiode giver én linje – «… har ingen satser før … |  |
| 4/A23 | Enhedsskift for SFGG-fraværsdage: et valg, der flytter fraværsdagenes enhed (kalender↔arbejdsdage), … |  |
| 4/A24 | SFGG-bilag ved manuelle reguleringsformer siger «fra reguleringsdatoen (…)», når … |  |
| 6/A1 | (se udtrækket) | kun KL-lønaftalernes trinvise afrunding (`renter.md:90`); visningsreglen står i AC §6 |
| 6/A13 | TAF-ydelsesforbeholdet. Forbeholdet vises, når kontanthjælp og/eller ressourceforløbsydelse … |  |
| 6/A16 | ASL-fejl og EAL. Fejl i ASL-årsløn (`field-aarsloen-asl`) og i ASL-afgørelser (`field-asl-afgoerelser`) … |  |
| 6/A17 | Mer-erstatning ved 0 % kapitalisering. Er kapitaliseringen 0 %, gives ingen mer-erstatning … |  |
| 6/A21 | Midlertidigt EET i TAF-indtægter. Beløbet afrundes til hele kroner, mens øvrige ydelser … |  |
| 7/A1 | Offentlige ydelsers basisår ved «Beregningsperiode». Basisåret er altid året for … |  |
| 7/A2 | Ydelsesdelen nedreguleres også. Ydelser i en beregningsperiode efter TAF-årene reguleres … |  |
| 7/A3 | Kronetillæg i lønpakken (forhøjet grundløn, anciennitetstillæg). Pakkemodellen gælder: … |  |
| 7/A7 | SFGG ved direkte overenskomstsats: dage før første sats spærrer. Dage med krav, men … |  |
| 7/A11 | (se udtrækket) | kun anciennitetssats 0 i bilaget «Regulering»; resten står i EOS §17 |
| 7/A16 | EET-afgørelse uden datoer. En afgørelse markeret som truffet, men uden datoer, oplyses … |  |

## Stykke 6 – `AGENTS.md`

| Punkt | Emne | Bemærkning |
|---|---|---|
| 1/B6 | En normalisering lægges dér, hvor den eksisterende normalisering bor, så alle led … |  |
| 1/B8 | Omdøbninger og navnerettelser søges som begreb i hele `src/` og på hver flade, der … |  |
| 1/B9 | En afgørelse gennemføres og verificeres på hver flade, der deler komponenten. Eksporterede … |  |
| 1/B12 | To formler for samme begreb skal afledes af hinanden, ikke genberegnes hver for sig. … |  |
| 1/B19 | En parameters ejer og en grænses placering er domæneoplysninger. De afklares med … |  |
| 2/B1 | Tekst, der beskriver samme regel, skal komme fra én delt konstant – en godkendt ordlyd … |  |
| 2/B3 | Før en divergens mellem to flader registreres som fejl, afklares om de besvarer samme … |  |
| 2/B5 | En parameters ejer (hvis køn, hvis alder) er domæneviden og skal spørges om, ikke … |  |
| 5/A23 | (se udtrækket) | kun accentreglen («Installér»/«installere») → `AGENTS.md` §Sprogpolitik; resten står i PC §2.3 |
| 6/A25 | Ingen manuel kontrol. Udvikleren vil ikke være afhængig af manuel kontrol: så meget … |  |
| 6/B14 | Releasekæden i CI. - E2E i CI kører mod præcis det uploadede og verificerede produktionsartefakt, … |  |
| 6/B15 | Release- og CI-værn. - Buildverifikationen afviser en `index.html`, der peger på … |  |
| 6/B16 | E2E-konventioner. `openPage` og `login` skal awaites. Den transiente blinkklasse … |  |
| 6/B17 | Grænser for browsertest. - OS-filaflevering til en installeret PWA (`launchQueue`) … |  |
| 6/B18 | Støj fra `playwright-cli`. På Windows afslutter `playwright-cli` med en `uv_async`-assertion … |  |
| 6/B24 | Aktive overrides. De aktive `overrides` i `package.json` (`qs`, `minimatch`) er manuelle … |  |
| 6/B25 | Kendte, ikke-blokerende Vite-advarsler. Advarslerne om `configLoader: 'native'` og … |  |
| 7/B7 | Bevidst tilbageholdte afhængighedsversioner (grund og løftebetingelse). - jsdom 30.x: … |  |
| 7/B8 | Øvrige vedligeholdsregler. Cloudflares `compatibility_date` er en adfærdsaftale og … |  |
| 7/B9 | (se udtrækket) | kun build-asset-fravalget (fælles `public/`, standalone-efterbehandling); fra G6 |
| 7/B10 | E2E kan ikke styre native platformdialoger. Native File System Access-dialoger (`showSaveFilePicker`/`showOpen |  |

## Stykke 6 – `src/__tests__/AGENTS.md`

| Punkt | Emne | Bemærkning |
|---|---|---|
| 1/B10 | Fire regler om tests: - En test, der låser en tekst, låser også dens sandhedsværdi, … |  |
| 2/B7 | Opdatering af karakteriserings-golden-hashes kræver dump før/efter, der beviser at … |  |
| 6/B1 | Opsætning af mutationstest. Stryker kører med core command-runneren, en eksplicit … |  |
| 6/B2 | Triage af overlevende mutanter. Hver overlever får en konkret afgørelse: manglende … |  |
| 6/B3 | Prioritering af mutationstest. Ren, trust-kritisk TypeScript muteres først: engines, … |  |
| 6/B4 | Hvornår en test er bevis. - En test tæller kun, hvis den bliver rød ved mindst én … |  |
| 6/B5 | (se udtrækket) | kun testmetodikken → `src/__tests__/AGENTS.md`; resten står i CD §2 |
| 6/B6 | Gendan delte data. En test, der midlertidigt ændrer delte satstabeller, bekendtgørelsestabeller … |  |
| 6/B7 | Coverage. - V8-coverage måler kun `src/domain`, `utils`, `hooks`, `rowDrafts` og … |  |
| 6/B8 | DEV og produktion. Moduler, der kaster under `import.meta.env.DEV` men falder tilbage … |  |
| 6/B9 | Platformscases holdes adskilt. Cases for IndexedDB og File API ligger adskilt fra … |  |
| 6/B19 | Vedligeholdelse af testdækningen. - Nye features, beregningsregler, persisterede … |  |
| 6/C5 | (se udtrækket) | kun delpunktet om den fulde EET-kæde for alle kombinationer (kendt dækningshul); fra G6 |
| 6/C6 | Ikke-forklaret flakiness. `Loenindkomst.nestedLoentabel.integration.test.tsx` timede … |  |
| 6/C7 | Smalle coverage- og mutationsgrænser. - Coverage instrumenterer ikke `inputCore`, … |  |
| 6/C9 | Øvrige dækningshuller. - Validatorfixtures genbruger stadig delvist produktionsdefaults. … |  |
| 7/B2 | Kontrol og test må ikke dele det, de kontrollerer. Beregningsregler og enhedsfejl … |  |
| 7/B3 | Værdiklasse-skemaet ved ny beregning eller ny inputflade. Find klassificeringsstederne … |  |

## Stykke 6 – skills

| Punkt | Emne | Bemærkning |
|---|---|---|
| 2/B8 | Gennemgangsprøver værd at bevare: regn hver vist formel efter med de viste tal (skærm … |  |

## Stykke 6 – åbne punkter (C) til §5 eller som kendte huller

| Punkt | Emne | Bemærkning |
|---|---|---|
| 1/C2 | M-17 og BB-049: Den manuelle efterprøvning af Gem med to faner og to rigtige filer … |  |
| 1/C3 | M-36: Reguleringsformerne (`regulering/forms/*.ts`) er ikke prøvet for interne undtagelser … |  |
| 1/C4 | M-45: Tre kandidater er uverificerede: persistent storage i `fileHandleStorage.ts`, … |  |
| 1/C5 | M-47: Tre kandidater er kun kodeaflæst: standalone MinProcesrentes exit-guard, åbne … |  |
| 1/C6 | M-44: Om-sidens startsidevalg og de øvrige indstillinger er ikke prøvet på tværs … |  |
| 1/C7 | M-41: Det er uklart, om rettelsesreglen om en typet projektion for afledte consumers … |  |
| 1/C8 | M-33: «Sygeferiegodtgørelse beregnes ud fra» mangler muligvis i rækkebyggeren. Kandidaten … |  |
| 1/C11 | 11e: TAF-halvdelen afgrænser ikke TAF med EET's `kapDato`, og EO kender kun to afgørelseskategorier. … |  |
| 2/C1 | Uopnåelige motorissues: `warn-beregningsdato-foer-skadedato` og `eet-max-missing` … |  |
| 2/C3 | EET-oplysningers BB-139-slukning på andre flader: samme stamdata-afhængige ASL-skadesårsregel … |  |
| 2/C4 | Differencekrav før 16-06-2011 (alle løbende ydelser fradrages) er kun kildelæst, … |  |
| 4/C1 | Sygedagpenge-hjælperens datoer efter sideskift og genindlæsning: bevaret i produktionsbuild … |  |
| 4/C2 | Kontroltabellens «Ja (sidste værdi under 6 måneder før)» er kun kildeaflæst, aldrig … | kontrolfanerne er afviklet – formentlig bortfaldet |
| 5/C3 | Uverificerede kandidater: de øvrige tekstknapper uden fokusflade (`InlineActionButton`, … |  |
| 5/C5 | Dækningshuller, der ikke er lukket: - Den afledte røde markering efter skift af skadestype … |  |
| 6/C1 | Sygedagpengesats 2005. Produktdata angiver 88,51 kr./time (`src/data/sygedagpengeRates.ts:74`), … |  |
| 6/C2 | Differencekrav uden 2024-reguleringssats. `round2(NaN)` giver 0 (`src/utils/rounding.ts:96`), … |  |
| 6/C3 | Proveniens for satser og tabeller. - KL/RLTN-satserne har kun lokale Excel-kilder … | åbent punkt; CD §2 pkt. 3 forbyder allerede opdigtet proveniens |
| 6/C4 | Ingen arkiverede `.eo`-filer fra udgivelser. Repoet har kun rekonstruerede fixtures … | åbent punkt; SE §3.1a siger, at fixturerne er rekonstruerede |
| 6/C8 | Platformsbevis. - Den samlede kæde IndexedDB → hook → browser er ikke bevist i ét … |  |
| 7/C3 | Opdeling af to store komponenter er anbefalet, ikke udført. `AnsaettelsesforholdCard.tsx` … |  |
| 7/C5 | Dokumentlayout (ikke efterprøvet). Opgørelsens standardtekst kan i en kort sag efterlade … |  |
| 7/C6 | WebKit-login under fuld parallel smoke (ustabil). `Log ind`-klik ventede 120 s én … |  |
