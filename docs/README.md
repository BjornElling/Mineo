# Dokumentationen i Mineo

Hvad der ligger hvor, og hvordan dokumenterne holdes sande. Udviklingsregler, mandat og kvalitetsgate står i
[`AGENTS.md`](../AGENTS.md); testinstruksen i [`src/__tests__/AGENTS.md`](../src/__tests__/AGENTS.md).

## Struktur

| Sted | Indhold | Status |
|---|---|---|
| `src/contracts/` | Normative regler for adfærd, beregning, persistens og UI. Udviklerens afgørelser om UI/UX og beregning – også afviste ønsker og bevidste særtilfælde – står i den kontrakt, der ejer emnet. `contract-topology.json` klassificerer kontrakterne; `contract-template.md` er skabelonen. | Bindende |
| `docs/architecture/` | Hvordan koden er bygget, og hvorfor ikke-indlysende valg er truffet. | Informativt, medmindre en kontrakt udtrykkeligt ophøjer en regel herfra |
| `docs/domain/` | Domæneviden og fagregler: EET, forsørgertab, renter, sygeferiegodtgørelse, tabt arbejdsfortjeneste, varige mén. | Faglig reference for beregningerne |
| `docs/vejledninger/` | Faste arbejdsinstrukser, fx tilføjelse af en overenskomst eller en kapitaliseringsbekendtgørelse. | Stående |
| `docs/implementation/` | Planer for arbejde, der endnu ikke er udført. Reglen står i mappens `README.md`. | Midlertidigt |

Ved overlap gælder kontrakthierarkiet i `AGENTS.md` §Normative kontrakter; ved konflikt går en kontrakt forud for
`AGENTS.md`.

## Vedligeholdelse

- **Hold dokumentet sandt i samme ændring.** Ændres adfærd, beregning eller struktur, rettes kontrakten eller
  dokumentet, der beskriver det, i samme commit. Forældet viden rettes eller slettes – den står ikke tilbage som
  historik.
- **Stempel på kontrakter.** En ændret kontrakt i `src/contracts/` får `**Senest verificeret mod kode:**` sat til
  dagens dato; `check:contract-verification` håndhæver det. Tilføjes, fjernes eller omdøbes en kontrakt, følges
  `docs/architecture/contract-topology-procedure.md`. Dokumenterne i `docs/` har intet stempel.
- **Nutid, ingen historik.** Et dokument siger, hvad der gælder, og hvorfor («ellers kan …»). Datoer, fund-ID'er,
  reviewforløb og «tidligere var …» hører i git-historikken. Det samme gælder kodekommentarer og testtitler.
- **Procesmateriale er midlertidigt.** Reviewrapporter, auditspor, fundlister, statusfiler og overdragelsesnotater
  (fx `docs/overdragelse.md`, Brugerbliks `docs/testing/brugerblik/` og Jettes
  `docs/testing/runtime-input-audit/`) er arbejdsmateriale for et igangværende forløb. Når forløbet er afsluttet,
  skrives det varige ind, hvor det hører hjemme – afgørelser i ejerkontrakten, kendte testhuller i kontrakten eller
  `src/__tests__/AGENTS.md`, arkitektur i `docs/architecture/` – og materialet slettes i samme commit. Fund-ID'er
  er arbejdsnøgler og skrives aldrig ind i varige dokumenter, kode eller testtitler.
- **Sprog.** Dansk efter `AGENTS.md` §Sprogpolitik; en-dash ` – ` som tankestreg.
