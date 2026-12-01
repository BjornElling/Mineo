# Fund – G7c (`docs/domain/taf/*`, `docs/domain/sygeferiegodtgoerelse/*`)

Ændrede dokumenter: `tabt-arbejdsfortjeneste.md` (omstruktureret), `kl-loenaftaler-regulering.md`,
`sygeferiegodtgoerelse.md`. `statistiske-reguleringsmodeller.md` er efterprøvet (ILON12 2025K4, dækning til
30-09-2026, SBLON2-noten, ASL-maksimum pr. kalenderår) og fundet sand; uændret.

Rettet drift (koden er rigtig, dokumentet forældet):
- TAF: `roundTafValue`, `buildFerieDageSetForPeriode`, `splitRangeByCalendarYearsInclusive` findes ikke;
  `resolveMidlertidigEetDatoHvisAktiv` er eksporteret; signatur- og typedumps fjernet fra Del 2 (driver let).
  Statusafsnittet «Regulering før lønnens reguleringsdato» flyttet ind i §Lønudvikling og regulering.
- KL: SFGG regulerer ikke med lønnens `deltaPct`, men har sin egen kæde (`sfggSegmentering.ts`) og validerer kun
  `deltaPct`; resolveren bygges i `regulering/reguleringOpslag.ts`; kolonnen hedder «Reguleret månedsløn/dagsløn».
- SFGG: sygelønslinjen siger «… i EO-perioden …» (ændret i commit e8173c8b, brugerblik 12l), ikke
  «erstatningsperioden»; bilagstabellen har seks kolonner (`Feriepenge-sats`, `AG-pension` m.fl.); ophørslinjen er
  «Retten bortfaldt/bortfalder ved ansættelsesforholdets ophør» + dato; dropdownens rækkefølge; RLTN er også
  ikke-fravigende; statusafsnittene («Implementeret», «Fejl, mangler …») fjernet; 12-måneders-advarslen samlet i §9.4.

## (a) Behandlede rapportpunkter

- udtraek-1/A8: indarbejdet i `tabt-arbejdsfortjeneste.md` §Beregningsgrundlaget.
- udtraek-1/A16: indarbejdet i `tabt-arbejdsfortjeneste.md` §Lønudvikling og regulering (forhøjet grundløn) og
  §Tillægssatser fra en overenskomst (linket til «Vælg overenskomst»).
- udtraek-1/A21: indarbejdet i `tabt-arbejdsfortjeneste.md` §Indtægtsrækkernes advarsler.
- udtraek-1/A24 (kun dagsløn under 100 kr.): indarbejdet i `tabt-arbejdsfortjeneste.md` §Beregningsgrundlaget.
- udtraek-1/A25 (kun huller mellem TAF-rækker): indarbejdet i `tabt-arbejdsfortjeneste.md` §Periodeafgrænsning.
- udtraek-1/A27: indarbejdet i `tabt-arbejdsfortjeneste.md` §Kronetillæg (anciennitet) og `sygeferiegodtgoerelse.md` §8.4.
- udtraek-1/A28 (kun SFGG-enhedsskiftet): indarbejdet i `sygeferiegodtgoerelse.md` §8.3.
- udtraek-1/A29 (kun SFGG-bilaget): indarbejdet i `sygeferiegodtgoerelse.md` §9.2.
- udtraek-2/A4 (kun TAF-delen): indarbejdet i `tabt-arbejdsfortjeneste.md` §Indtægtsrækkernes advarsler (henviser til ÅL §2c).
- udtraek-3/A25: indarbejdet i `tabt-arbejdsfortjeneste.md` §Arbejdsdage-optælling.
- udtraek-3/A26: indarbejdet i `tabt-arbejdsfortjeneste.md` §Periodeafgrænsning.
- udtraek-3/A28: indarbejdet i `tabt-arbejdsfortjeneste.md` §Beregningsgrundlaget.
- udtraek-3/A30: indarbejdet i `tabt-arbejdsfortjeneste.md` §Beregningsgrundlaget.
- udtraek-3/A34: indarbejdet i `tabt-arbejdsfortjeneste.md` §Beregningsgrundlaget.
- udtraek-3/A40: indarbejdet i `tabt-arbejdsfortjeneste.md` §Dokumentets TAF-afsnit.
- udtraek-4/A2: indarbejdet i `tabt-arbejdsfortjeneste.md` §Indtægtsrækkernes advarsler.
- udtraek-4/A3 (kun TAF-delen): indarbejdet i `tabt-arbejdsfortjeneste.md` §Indtægtsrækkernes advarsler.
- udtraek-4/A4 (kun TAF-delen): indarbejdet i `tabt-arbejdsfortjeneste.md` §Indtægtsrækkernes advarsler.
- udtraek-4/A15: indarbejdet i `tabt-arbejdsfortjeneste.md` §Lønudvikling og regulering. Udtrækket siger
  «anciennitetstillæg større end grundlønnen»; koden sammenligner med løntrinnets løn – skrevet efter koden.
- udtraek-4/A16: indarbejdet i `tabt-arbejdsfortjeneste.md` §Kronetillæg i lønpakken.
- udtraek-4/A17: indarbejdet i `tabt-arbejdsfortjeneste.md` §Tillægssatser fra en overenskomst.
- udtraek-4/A23: indarbejdet i `sygeferiegodtgoerelse.md` §8.3.
- udtraek-4/A24: indarbejdet i `sygeferiegodtgoerelse.md` §9.2.
- udtraek-6/A1 (kun KL-delen): indarbejdet i `kl-loenaftaler-regulering.md` §1.2 (henviser til AC §6).
- udtraek-6/A13: indarbejdet i `tabt-arbejdsfortjeneste.md` §Netto-TAF-beregningen (placering: DOC §A11).
- udtraek-6/A21: indarbejdet i `tabt-arbejdsfortjeneste.md` §Netto-TAF-beregningen.
- udtraek-7/A1: indarbejdet i `tabt-arbejdsfortjeneste.md` §Lønudvikling og regulering.
- udtraek-7/A2: indarbejdet i `tabt-arbejdsfortjeneste.md` §Lønudvikling og regulering.
- udtraek-7/A3: indarbejdet i `tabt-arbejdsfortjeneste.md` §Kronetillæg i lønpakken. Feltafsnittene i
  `input-field-behavior-contract.md` (udtrækkets andet hjem) er ikke rørt – det ligger uden for G7c.
- udtraek-7/A7: indarbejdet i `sygeferiegodtgoerelse.md` §4.1.
- udtraek-7/A11 (kun anciennitetssats 0): indarbejdet i `tabt-arbejdsfortjeneste.md` §Kronetillæg i lønpakken.
- udtraek-7/A16 (overladt af G7a): indarbejdet i `tabt-arbejdsfortjeneste.md` §Periodeafgrænsning.

Ikke taget: udtraek-2/A1 (forsørgertab, G7a/G7b) og øvrige EET-punkter i G7-tabellen (G7a/G7b).

## (b) Konflikter kode ↔ udviklerafgørelse

Ingen.

## (c) Uafklarede tvivlstilfælde

1. Netto-TAF trækker sygeferiegodtgørelsen FRA (`tafNettoBeregning.ts`:
   `løn + ydelser − indtægter − sygeferiegodtgørelse`), og dokumentet siger «trækkes fra som allerede afholdt».
   Dokumentet er skrevet efter koden; fortegnet er ikke efterprøvet fagligt i denne runde.
2. `sygeferiegodtgoerelse.md` §9.2 siger stadig, at ordvalget i ophørs- og 4-måneders-teksterne bevidst ikke er
   fastlåst, men angiver nu den aktuelle ordlyd. Om ordlyden skal låses, er ikke afgjort.

## Hovedagentens lukning af (c)

1. Forelagt udvikleren 2026-12-01: fradraget er rigtigt, men begrundelsen var forkert. Fradraget er skadelidtes
   tekniske krav på sygeferiegodtgørelse fra arbejdsgiveren (ferielov/overenskomst), uanset om det er udbetalt;
   rejses kravet ikke, er det manglende tabsbegrænsning. Skrevet ind i `tabt-arbejdsfortjeneste.md`.
2. Forelagt udvikleren 2026-12-01: ordlyden låses. Skrevet ind i `document-output-contract.md` §A11 pkt. 11 og
   `sygeferiegodtgoerelse.md` §9.2; `sfggEngine.test.ts` låser nu også «bortfalder».
- 7/A3's feltdel i `input-field-behavior-contract.md`: se nedenfor.
  Forkastet som dobbelt hjem: enhedsvalget (Time/Måned, ingen «Dag») står i `tabt-arbejdsfortjeneste.md`
  §Kronetillæg i lønpakken; én regel, ét hjem.
