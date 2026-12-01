# Fund G7a – `docs/domain/eet/` (differencekrav, fejlkatalog, løbende EET, kapitaliseret EET)

Ændrede dokumenter (4): `differencekrav.md`, `fejlkatalog.md`, `loebende-eet.md`, `kapitaliseret-eet.md`.

Ud over udtrækspunkterne er rettet drift fundet ved efterprøvning mod koden, bl.a.:
- `fejlkatalog.md` er omskrevet til tabeller pr. linksektion. Næsten alle citerede beskeder var forkerte (tilføjede
  punktummer, gamle ordlyde som «Der er indtastet en afgørelse med < 15 % erhvervsevnetab.», «EET % er ugyldig.»,
  «Skadedato er før fødselsdato.», «Maksimum årsløn mangler …», to forskellige `missing-koen`-tekster). Mange
  «Vises på» og links var forkerte (fx `missing-koen`, `warn-dato-after-beregningsdato` → Grundlæggende;
  `aarsloen-max-missing`/`reguleringssats-missing` har link; `endelig-under-50-missing-kapitalisering` vises ikke på
  F2; `asl-identiske-afgoerelser` vises på F4, ikke F3). Manglende issues tilføjet: `forlig-ansvarsgrad-invalid`,
  `field-forlig-dato`, `differencekrav-beregningsgrundlag-missing`, mer-erstatningens `mer-erstatning-{gammel,ny}-*`.
  Teknisk reference rettet (`dedupeIssuesByIdentity`, `focusTarget`, `resolveEetIssueFocusTarget`).
- `differencekrav.md`: togglens navn er «Indregn forhøjet pensionsalder»; dataflowet går gennem
  `eetCalculationGraph.ts`; særfaktorforklaringen står også på skærmen (dokumentet: kun i bilagets «Note»);
  forligsafsnittet henviser til EOS §4.1 i stedet for at gentage værnene.
- `loebende-eet.md`: grundløn uden `min(…)` (over maksimum blokerer); `grundydelse_rest` regnes fra grundlønnen, ikke
  som brøk af `grundydelse_fuld`; toårsgrænsen tilføjet som ophørsgrund.
- `kapitaliseret-eet.md`: opregulering til 2024-niveau før kapitaliseringsårets regulering.
- Datoer som proveniens, «Åbne forhold», «Implementeringsstatus» og «Status» fjernet.

## (a) Behandlede rapportpunkter

- `udtraek-2`/A24: indarbejdet i `fejlkatalog.md` §4 «Feltbeskeder i afgørelsestabellen».
- `udtraek-2`/A26: indarbejdet i `kapitaliseret-eet.md` §«Visning på fanen og i dokumentet» (reglen står i EOS §4.3).
- `udtraek-2`/A27: indarbejdet i `kapitaliseret-eet.md` §«Visning på fanen og i dokumentet».
- `udtraek-2`/A32: indarbejdet i `differencekrav.md` §Dataflow.
- `udtraek-2`/A33: indarbejdet i `loebende-eet.md` Trin 4 (ophørsdato).
- `udtraek-2`/A35: indarbejdet i `differencekrav.md` §Fradrag 2.
- `udtraek-2`/A37: indarbejdet i `loebende-eet.md` §«Visning på fanen og i dokumentet».
- `udtraek-2`/A38: indarbejdet i `loebende-eet.md` §«Visning på fanen og i dokumentet».
- `udtraek-6`/A16: indarbejdet i `fejlkatalog.md` §6 «Feltfejl».
- `udtraek-1`/A42: «Ikke kapitaliseret.» indarbejdet i `differencekrav.md` §Fradrag 2; forlig på 100 % stod i
  `differencekrav.md` §Forlig; niveauskift-noten i `loebende-eet.md`; de to toggles står i EOS §4.2;
  «Reguleringsprocent (dato)/(år)» overladt til G7b (`mer-erstatning-pensionsalder.md`).
- Overladt til G7b (`eal-beregning.md`): `udtraek-1`/A40, `udtraek-2`/A28, A29, A30, A42, A44.
- Overladt til G7b (`mer-erstatning-pensionsalder.md`): `udtraek-2`/A36, `udtraek-6`/A17.
- Overladt til G7b (`eal-beregning.md`/`forsoergertab-beregning.md`): `udtraek-1`/A48, `udtraek-2`/A46, A47.
- Overladt til G7c (`tabt-arbejdsfortjeneste.md`): `udtraek-7`/A16.

## Hovedagentens lukning af (c)

1. Accepteret: filtreringen i `eetDifferencekravCalculation.ts` er bevidst; kataloget følger koden.
2. `proforma-reguleringssats-missing` fjernet fra `GRUNDLAEGGENDE_IDS`.
3. Accepteret som det er (systemdata; intet bedre linkmål).
4. Kommentarerne i `eetDifferencekravPresentation.ts` og `eetCanonicalOutput.ts` rettet (månederne er uafrundede
   og vises med op til fem decimaler).
5. Behandles i stykke 6 under 2/C1.

## (b) Konflikter kode ↔ udviklerafgørelse

Ingen.

## (c) Uafklarede tvivlstilfælde

1. **`warn-ingen-kap-input` på Differencekrav.** Fejlkataloget sagde, at advarslen også vises på F5, «fordi
   differencekravet fortsat skal kunne opgøres uden kapitalisering» (ændret i dokumentet uden kodeændring). Koden har
   bevidst filtreret den fra F5 (`eetDifferencekravCalculation.ts`, `issue.id !== WARN_NO_KAP_INPUT_ID`). Brugeren ser
   i dag advarslen «Der er ikke angivet kapitaliseringsdato eller -procent for nogen afgørelse» kun på Kapitalisering.
   Kataloget er rettet til koden; udvikleren kan bekræfte.
2. **Død navigationspost:** `proforma-reguleringssats-missing` står i `GRUNDLAEGGENDE_IDS` (`eetFormatUtils.ts`), men
   intet producerer id'et; proformaens manglende sats meldes som `reguleringssats-missing`, der fører til
   Arbejdsskadesikringsloven-sektionen. Kodefund, ingen brugerkonsekvens.
3. **F4's `reguleringssats-missing`** gælder EAL-reguleringssatsen, men linket fører til Arbejdsskadesikringsloven.
   Det er systemdata, så linket hjælper ikke brugeren uanset sektion; kun noteret.
4. **Forældet kodekommentar:** `eetDifferencekravPresentation.ts` (`resolveNedsatSaerfaktorForklaring`) siger
   «måneder 4» decimaler; `formatMaaneder` viser op til fem.
5. **`warn-beregningsdato-foer-skadedato` og `eet-max-missing`** står i kataloget som i koden. Restlistens 2/C1 (stykke 6)
   siger, at de er uopnåelige; ikke efterprøvet her.
