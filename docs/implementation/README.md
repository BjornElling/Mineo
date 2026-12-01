# `docs/implementation/` – arbejdsplaner

Mappen samler afgrænsede planer for arbejde, der endnu ikke er udført. En plan er en arbejdsbeskrivelse, ikke
dokumentation af programmets adfærd. Mappen kan være tom.

## Reglen

1. **Kun uudført arbejde.** Hver plan har en statuslinje inden for de første ti linjer:
   `Status: **PLANLAGT**` eller `Status: **UDSKUDT**`, eventuelt med en kort tilføjelse.
2. **En udført plan slettes.** Når arbejdet er færdigt, flyttes det varige indhold – invarianter, forkastede
   alternativer, bevidste konsekvenser – til den kontrakt i `src/contracts/` eller det dokument i
   `docs/architecture/`, der ejer emnet, og planfilen slettes. En plan om noget, koden allerede gør, er en
   dublet af kontrakten og bliver før eller siden usand.
3. **En plan slettes ikke, mens arbejdet står ud.** Statuslinjen er det, der adskiller en udført plan fra en
   uudført; ryd derfor aldrig mappen i ét hug uden at læse statuslinjerne.
4. **Planer ligger her, ikke løst i `docs/`.** `docs/`-roden og `docs/vejledninger/` er til stående dokumenter.

`src/__tests__/quality/implementationPlanFolder.test.ts` håndhæver reglen: testen er rød, hvis en plan mangler
den åbne statuslinje, hvis en plan erklærer `Status: **IMPLEMENTERET**`, eller hvis en `plan-*.md` ligger i
`docs/`-roden.
