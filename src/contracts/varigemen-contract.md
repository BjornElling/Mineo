# Mineo - Varige mén domænekontrakt

**Status:** Normativ og gældende
**Type:** Domænekontrakt  
**Prioritet:** Underordnet `form-contract.md`, `domain-boundary-contract.md`, `date-contract.md` og `amount-contract.md`.  
**Senest verificeret mod kode:** 2026-12-06

---

## 1. Nuværende Model (autoritativ)

Varige mén er et persisted domæne med sektionen `varigemen`.

**Autoritativ beregningskilde:** `src/domain/varigemen/varigeMenEngine.ts` (`computeVarigeMenEngine`) er den kanoniske engine; underberegninger ejes af `varigeMenCalculations.ts`. UI og dokumentdefinition genbruger samme engine-resultat fra den ready projektion. Ingen parallelle afledninger må indføres, og beregning må kun ske via engine-modulet.

---

## 2. Kanoniske Regler

1. Siden må læse `stamdata` og egen `varigemen`-sektion.
2. Beregning må kun modtage en `ready`, `EvaluationSourceToken`-bundet projektion af `stamdata` og `varigemen`; rå canonical
   sektioner, åben draft og lokal UI-state er ikke engine-input.
3. Dokumentdownload gates før renderer-kald af en typed dokumentdefinition. Den samme definition driver reaktiv gate
   og click-preflight og aggregerer alle relevante fejlissues; lokale feltbooleans er ikke gatekilder.
4. Runtimefejl må ikke give gyldige totals eller PDF-projektion.
5. **Bevidst domænebeslutning:** Méngrad er et heltal fra og med 1 til og med 120. Værdier over 100 er gyldigt beregningsinput og anvendes direkte i samme formel som øvrige méngrader.
6. **Bevidst valideringsbeslutning:** En parsebar heltals-méngrad uden for 1..120 committes canonical og giver et
   afledt **rødt** range-issue. Værdien bevares canonical (den maskeres ikke), men den røde feltfejl blokerer efter den
   dependency-specifikke gate (`form-contract.md` §8): den må hverken nå beregningsmotoren eller passere PDF-gaten,
   men den må gemmes i `.eo`. Persistence-schemaet validerer heltalssyntaks. Grænserne håndhæves af feltdescriptorens
   bounds-validator (`varigeMenMengradField` i `src/inputCore/catalog/varigeMenDescriptors.ts`); motoren afviser
   desuden selv en méngrad over `VARIGE_MEN_MAX_MENGRAD` (`src/domain/varigemen/varigeMenPolicy.ts`).
7. Beregningsdato skal ligge på eller efter skadedatoen. Grænsen er et canonical bounds-issue med konkret
   tooltip og blokerer engine/dokument, men ikke `.eo`-save.
8. Méngrad **1–4** giver den ikke-blokerende feltadvarsel `Der kan ikke tilkendes varige mén under 5 %` – altså
   netop de værdier, hvor der ikke kan tilkendes mén. Advarslen ændrer ingen beregning eller gate og skal læses
   af méngradfeltets EGET read, ikke af sidens projektion (den ville først findes, når hele siden er regneklar).
9. **Bevidst visningsbeslutning (specifik regel efter `amount-contract.md` §5): alle beløb i varige mén vises i
   hele kroner uden decimaler** – på skærmen, i PDF'en og i Word-udgaven, og i både satstabellen, satsrækken,
   grundbeløbet, aldersreduktionen og slutbeløbet. Enheden hentes fra `formatKr`, aldrig fra en inline
   `" kr."`-streng. Reglen er **unik for denne ydelse** og må ikke udbredes til andre domæner, hvor
   to-decimal-standarden i `amount-contract.md` §5 fortsat gælder.

   Beregningsresultatets beløb er kroner som `number`. Motoren afrunder slutgodtgørelsen op til hele kroner
   og bevarer `grundbeloebUdenReduktion` og `aldersreduktionBeloeb` uafrundet. De tre viste linjer
   afstemmer stadig nøjagtigt, også hvis en fremtidig sats får ører: `aldersreduktionBeloeb` er defineret som
   `grundbeloebUdenReduktion − beregnetGodtgoerelse`, så de to uafrundede beløb har samme decimaldel og
   forskydes ens af visningens afrunding.

   En aldersreduktion på 0 % bevares som række og vises uden fortegn: «Aldersreduktion, 25 år = 0 %» → «0 kr.»
   (`amount-contract.md` §6 pkt. 3).
10. **Beregningsdato forudfyldes ikke.** Feltet er tomt, når fanen åbnes;
    brugeren udfylder selv eller bruger «Indsæt dags dato». Det gælder, selv om beregningsdatoen i
    praksis næsten altid er «i dag»: en urørt sag må ikke bære en værdi, brugeren ikke selv har
    skrevet, for så er «Slet alle indtastninger» aktiv fra begyndelsen, og `Gem` har noget at gemme,
    som ikke er brugerens indtastning. `VARIGE_MEN_INITIAL_VALUES` sætter derfor
    `beregningsdato: undefined`. Afgørelsen gælder de tre flader med samme felt (Varige mén,
    Renteberegning og standalone MinProcesrente).
11. **Afstanden mellem skadedato og beregningsdato udløser ingen advarsel.** En sag med skadedato i 2006 og beregningsdato i 2026 beregnes med 2026-satsen uden
    en indvending, og det er den rigtige adfærd. Tyve år mellem de to datoer er lovligt, forekommer i
    praksis, og målgruppen er professionelle brugere, der ved, hvilken dato der styrer satsopslaget.
    Fanen må derfor ikke få en gul feltadvarsel, en forklarende linje eller anden markering af «stor
    afstand», og en sådan grænse må ikke opfindes i domænet. Reglen afgrænser princippet om advarsel ved
    en værdi, der er usandsynlig i sagens egen sammenhæng (`input-field-behavior-contract.md` §1.3): afstanden
    mellem de to datoer er ikke i sig selv usandsynlig, og en advarsel her ville ramme almindelige, korrekte sager.
12. **Terminologi.** Satsen hedder «Sats pr. méngrad i beregningsår {år}» på skærm og i dokument, og satsfanens
    kolonne hedder «Beregningsår» (ikke «per» og ikke «Opgørelsesår»). Fanerne hedder «Beregning» og «Satser»
    (`page-component-contract.md` §10.6).

---

## 3. Arkitekturvalg: ikke snapshot-first (bevidst)

Varige mén er **bevidst ikke** snapshot-first. Inputprojektionen og engine-modellen i §1 er slutarkitekturen, ikke et
mellemtrin mod et snapshot.

Begrundelse: snapshot-first findes for at eliminere parallelle, inkonsistente beregningsveje mellem UI, tab og PDF (jf. `snapshot-contract.md §1`). Det problem findes ikke her. Engine-resultatet (`computeVarigeMenEngine`) beregnes ét sted (`varigeMenReaderProjection`), og både `MenberegningTab` og PDF-stien **genbruger** det allerede beregnede `beregningsResultat` – de genberegner ikke. Domænet er en enkelt beregning uden tabber eller selvstændige delberegninger, et snapshot skulle samle. Et snapshot-lag ville her tilføje vægt uden at fjerne en risiko, hvilket strider mod konvergensreglen i `AGENTS.md`.

Beslutningen er endelig. Snapshot-first er forbeholdt de tre tunge domæner (EO/EET/forsørgertab), jf. `snapshot-contract.md §6`.

---

## 4. Minimumstestflade

Tests skal dække:

1. engine-resultat fra ready, afsluttet input,
2. dokumentgate ved missing, invalid og range/bounds,
3. runtime exception som blokeret output,
4. at PDF og UI bruger samme beregnede `beregningsResultat` (PDF genberegner ikke).
5. grænseværdierne 120 (gyldig og beregnet) og 121 (canonical, range-markeret og blokeret før engine/PDF).
6. at §2.9 holder i begge kanaler: ingen beløbsvisning på fanens to faner eller i dokumentet må bære
   decimaler, og de tre viste linjer skal fortsat gå op.
