# Fund – gruppe G3

Dokumenter: `document-output-contract.md` (DOC), `document-format-contract.md` (DF), `critical-action-contract.md` (CA),
`error-contract.md` (EC), `amount-contract.md` (AC), `date-contract.md` (DC). Alle seks er efterprøvet afsnit for afsnit
og stemplet 2026-12-01. DF var sand og har kun fået nyt stempel; de fem øvrige er rettet.

Rettet mod koden (koden har ret):
- EC §1/§3, DOC §A2/§A2a: årsagerne hedder `format`/`bounds`/`schema`/`rule`/`missing` (`FieldIssueReason`,
  `ConsumerIssue`), ikke `invalid`/`range`.
- EC §3: der er otte bounds-validatorer (`positiveAmountBoundsValidator` manglede), ikke syv.
- EC §9 pkt. 1: «uden `Label:`-præfiks» var usandt (`fallbackIssueText` sætter rækkens label foran); omskrevet til
  «læsbar uden feltet foran sig». Pkt. 6 peger på CSV-afsnittet (§6.2) i stedet for de afviklede kontrolfaner.
  «Kontrolvisninger» hedder nu «Fejloversigter»; titlen er «Fejl- og advarselskontrakt».
- DOC §A2.1 og CA §4: en aktivering, der når preflight efter et settle med rødt felt, stoppes tavst – der vises ingen
  «eksisterende dansk advarsel» (`documentMessages.ts`: `gate-blocked`/`settle-failed` giver ingen tekst).
- DOC §A5.1: `page-errors`-teksten nævner det dokument, knappen henter (`buildDownloadBlockedByPageErrorsMessage`).
- DOC §C2: AST-reglen hedder `document/download-committed-state`, ikke `pdf/…`; §C1's «§A7.1» → §A7 pkt. 1.
- CA §1/§3: der findes ingen «brugerbekræftet PWA-genindlæsning efter en opdatering»; handlingen er «Genindlæs nu» i
  `LazyChunkRecoveryNotice` (`prepare('reload')`). CSV-udtrækket går også gennem barrieren (`prepare('download')`).
- Historik fjernet: datoer i overskrifter, `BB-`/`NY-`-ID'er, «udviklerbeslutning samme dag», Årsløns
  «Kritisk Fejl»-fortælling (omskrevet til begrundelse i nutid), «i slutarkitekturen», «i dag».
- `contractCoverageMatrix.test.ts`: `documentDefinitionFixtureRegistry.test.ts` tilføjet til DOC's matrix, fordi DOC
  §C2 nu navngiver suiten.

Tilfældighedsfund til kommentaroprydningen (kode, ikke rørt):
- `criticalActionCoordinator.ts`, `documentLifecycle.ts` og `useFileSaveLoad.ts` henviser til
  «`critical-action-contract.md` §1.4» – afsnittet findes ikke; handlingspolicyen står i §3.
- `eetLoebendeYdelserCalculation.ts:234` siger «Ordlyden siger nu, at beregningen ikke er lovmæssig» – forældet og i
  modstrid med EC §3 og testen i `eetFieldWarnings.test.ts`.

## (a) Behandlede rapportpunkter

- udtraek-1/A3: indarbejdet i EC §9.1 (sammendraget viser ingen beløb; henviser til EOS §8 pkt. 4).
- udtraek-1/A11: indarbejdet i EC §9 pkt. 10 og DOC §A10 pkt. 6. EO-kontrol-/Kontroltabel-delen forkastet (afviklet).
- udtraek-1/A12: indarbejdet i DOC §A10 pkt. 5.
- udtraek-1/A26 (G3-delen): indarbejdet i EC §3 (en udfyldt, rød værdi meldes ikke også som manglende).
- udtraek-1/A28: indarbejdet i CA §8 (bekræftelsen er en reversibel inputtransaktion uden fortrydelsestekst).
  Hvilke valg der flytter enheden, er domæneviden i `sygeferiegodtgoerelse.md` (G7).
- udtraek-1/A29: grafteksten indarbejdet i DOC §A11 pkt. 9, SFGG-bilaget i DOC §A11 pkt. 7, EET-kildeskiftets
  bekræftelse i CA §8. «Korte udsving vises i grafen» forkastet: grafens tegneregler hører til EOS' grafpunkter og er
  kun kildeaflæst (udtraek-4/C3).
- udtraek-1/A31: indarbejdet i DOC §A9 pkt. 4 (ingen indlejret font).
- udtraek-1/A39: indarbejdet i EC §3 («Beskedernes ordvalg»).
- udtraek-1/A43 (G3-delen): fanens manglende «Fejl og advarsler» indarbejdet i EC §3.1 pkt. 6; fulde feltnavne i EC §3
  («Beskedernes ordvalg») – se (b) 1.
- udtraek-1/A53: indarbejdet i DOC §B7 pkt. 5.
- udtraek-1/A55: «Slet alt advarer også, når der intet er at slette» indarbejdet i CA §8. Afvisningen af «Handlingen
  kan ikke fortrydes» forkastet (overhalet; CA §8 kræver linjen). Øvrige delpunkter hører til `app-shell-contract.md` (G5).
- udtraek-1/A61: indarbejdet i DOC §A10 pkt. 1.
- udtraek-1/A62: indarbejdet i DOC §A10 pkt. 2 og AC §5 (særreglen for Varige méns hele kroner må ikke udbredes).
- udtraek-1/A63: indarbejdet i DOC §A2 (allowlist forbudt) og §A4 (bilagsvalg aktivt kun ved trykt indhold); synligheden
  af inaktive valg står i `page-component-contract.md` §10.5.
- udtraek-1/A65: indarbejdet i EC §4.1 og §9 pkt. 9.
- udtraek-1/A68 (dokumentdelpunkterne): TAF-dokumenternes uafhængighed af svie/smerte m.m. står allerede i EOS (§13,
  dokumentlisten). SH-dage-gaten hører til `aarsloen-contract.md` (G5, jf. udtraek-6/A15). «Bilaget Regulering viser
  kun ansættelsesforhold med løn i beregningsperioden» ikke indarbejdet: reglen kunne ikke genfindes i dokumentlaget
  og hører, hvis den gælder, til EOS.
- udtraek-1/B4: forkastet for G3 – arkitekturregel for `docs/architecture/document-output-architecture.md` (G6).
- udtraek-1/B16: indarbejdet i EC §8.
- udtraek-1/C1: BB-109 afklaret mod koden – Årsløns dokument udelader en tillægssats på 0 % (`erSatsUdeladt`, bevidst);
  indarbejdet som undtagelse i DOC §A10 pkt. 1. BB-110 hører til `aarsloen-contract.md` (G5).
- udtraek-1/C9: forkastet – åbent testspor uden regel; Satser-undtagelsen står i DOC §C4.
- udtraek-2/A5: indarbejdet i AC §6 pkt. 1, rettet mod koden: 0 kr. er ikke kun en fejl i renteberegningen, men i alle
  felter med `positiveAmountBoundsValidator` (øvrige krav, angivet løn, manuel grundløn).
- udtraek-2/A6: indarbejdet i DOC §A10 pkt. 1.
- udtraek-2/A8: indarbejdet i DOC §A10 pkt. 3.
- udtraek-2/A9: indarbejdet i DOC §A10 pkt. 4.
- udtraek-2/A17: indarbejdet i EC §3.1 pkt. 6.
- udtraek-2/A20: indarbejdet i EC §3 («Beskedernes ordvalg») – se (b) 1.
- udtraek-2/A38: forkastet for G3 – EET-dokumentets ordvalg hører til `docs/domain/eet/loebende-eet.md` (G7).
- udtraek-2/A44: fortegnsreglen indarbejdet i AC §6 pkt. 3. «Ingen formel ved 0 % aldersreduktion» er domænetekst
  (G7).
- udtraek-2/A45: indarbejdet i DOC §A10 pkt. 2.
- udtraek-2/A48: indarbejdet i DOC §A2b pkt. 4.
- udtraek-2/B2: indarbejdet i DOC §A10 pkt. 2.
- udtraek-2/B4: indarbejdet i EC §3 («Beskedernes ordvalg»).
- udtraek-3/A4: indarbejdet i DOC §A11 pkt. 1.
- udtraek-3/A6: download-delen indarbejdet i DOC §A2b pkt. 3; load-delen er dækket af persistensgaten.
- udtraek-3/A10: indarbejdet i DC §Datogrænsernes tekster (IFB §2.1 henviser dertil).
- udtraek-3/A11: takstlinjen indarbejdet i DOC §A11 pkt. 6.
- udtraek-3/A14: indarbejdet i EC §9.1.
- udtraek-3/A19: indarbejdet i DOC §A11 pkt. 3.
- udtraek-3/A22: EO-kontrol-delen forkastet (afviklet); dækningsadvarslens ventetid står i EOS §2.2.
- udtraek-3/A35: indarbejdet i DOC §A11 pkt. 2.
- udtraek-3/A38: indarbejdet i EC §9 pkt. 10 og §9.1 (TAF-perioder ved spærret beregning).
- udtraek-3/A41: forkastet for CA – kortets handlinger og sletedialogens overskrift hører til
  `page-component-contract.md` (G5).
- udtraek-3/B1: indarbejdet i EC §9 pkt. 8, 9 og 12.
- udtraek-3/B2: indarbejdet i EC §4.
- udtraek-3/B3: «»-konventionen ikke indarbejdet – se (c) 1.
- udtraek-3/B5: indarbejdet i DOC §C2 (begge kanaler) og §A10 pkt. 7 (titler af udfyldte led).
- udtraek-4/A5: indarbejdet i DOC §A10 pkt. 5.
- udtraek-4/A6: indarbejdet i DOC §A11 pkt. 5.
- udtraek-4/A7: kolonnenavnene indarbejdet i DOC §A10 pkt. 4 (DF ejer kun kanalvalget). Tooltips → G5.
- udtraek-4/A19: indarbejdet i DOC §A11 pkt. 8.
- udtraek-4/A20: indarbejdet i DOC §A10 pkt. 3 for EO's reguleringsværdier og KRL. «Offentlige ydelsers
  reguleringsprocent med fire decimaler» forkastet: kunne ikke efterprøves – `offentligeYdelserUdviklingBeregning.ts`
  runder den til to decimaler.
- udtraek-4/A25: ordvalget («EO-perioden», «SFGG») indarbejdet i EC §9 pkt. 11; apostrof-delen – se (c) 1.
- udtraek-4/A29: indarbejdet i DOC §A11 pkt. 4.
- udtraek-4/A34: indarbejdet i DOC §A11 pkt. 10.
- udtraek-4/A35: indarbejdet i DOC §A11 pkt. 9.
- udtraek-4/A36: indarbejdet i EC §9.1. «Svie/smerte får TAF's advarsel» ikke indarbejdet: kunne ikke entydigt
  genfindes.
- udtraek-4/A37: forkastet – kontrolfanerne er afviklet.
- udtraek-4/A38: indarbejdet i DOC §A10 pkt. 6 (EO-kontrol/Kontroltabel forældet).
- udtraek-4/B1: indarbejdet i EC §9 pkt. 8. «Huller meldes ikke, før rækkefejlen er rettet» er undertrykkelse efter
  EC §9 pkt. 3 og arkitekturen.
- udtraek-4/B2: indarbejdet i EC §9 pkt. 9 (kontroltabel-delen forældet).
- udtraek-4/B3: indarbejdet i EC §3.
- udtraek-4/B9: indarbejdet i DC §Datogrænsernes tekster.
- udtraek-5/A4: indarbejdet i CA §8.
- udtraek-5/A8: indarbejdet i DOC §A2b pkt. 5 (app-settings ejer selve indstillingen, G4).
- udtraek-5/A13: indarbejdet i CA §8.
- udtraek-5/A17: indarbejdet i DOC §B7 pkt. 5.
- udtraek-5/A18: indarbejdet i DOC §A2b pkt. 1–3.
- udtraek-5/A29: indarbejdet i EC §4 (nedtoning).
- udtraek-5/B1: indarbejdet i DOC §A2b pkt. 4 og EC §3.1 pkt. 5.
- udtraek-5/B3: allerede i IFB §2.1 (G1); ordlyden står i DC §Datogrænsernes tekster.
- udtraek-5/C2: bekræftet; CA §8 er uændret på dette punkt.
- udtraek-5/C4: forkastet – samme som udtraek-1/C9.
- udtraek-6/A1: indarbejdet i AC §6 pkt. 2 og DOC §B7 pkt. 4. KL-«undtagelsen» ikke indarbejdet: KL-lønaftalernes
  trinvise afrunding er en beregningsregel i domænet, ikke en undtagelse fra visningsreglen. `renter.md:90` → G7.
- udtraek-6/A3: indarbejdet i EC §4.1.
- udtraek-6/A4: indarbejdet i EC §4.1.
- udtraek-6/A5: indarbejdet i DC §Regler.
- udtraek-6/B11: indarbejdet i DOC §C2.
- udtraek-6/B12: indarbejdet i DOC §A2a.
- udtraek-6/B20: logger-delen indarbejdet i EC §8; klient-id → `persistence-contract.md` (G4).
- udtraek-6/C5: forkastet for G3 – hører til `document-output-architecture.md` (G6); DOC §C2.1 dækker residualkravet.
- udtraek-7/A10: indarbejdet i AC §3.
- udtraek-7/B4: indarbejdet i AC §5.
- udtraek-7/C4: forkastet – kendte svagheder uden nåbar virkning; ingen kontraktregel.

## (b) Konflikter kode ↔ udviklerafgørelse (forelægges)

1. **Forkortede feltnavne i fejlbeskeder på Erhvervsevnetab.** Afgørelsen (udtraek-2/A20, udtraek-1/A43) er, at
   tabeloverskrifter må forkortes («Kap.dato», «Kap. %», «Hvis genopt. - tidl. kap.dato»), men henvisende prosa og
   fejlbeskeder bruger det fulde navn.
   - I dag er de forkortede overskrifter også feltdescriptorernes `label` (`erhvervsevnetabDescriptors.ts:472–474`).
     Derfor ser brugeren på resultatfanernes «Fejl og advarsler» fx «Der er udfyldt en ugyldig værdi i feltet
     'Kap.dato'» og linjer med «Kap.dato: …»-præfiks (`prefixFieldLabel`). Grænseteksten for tidligere
     kapitaliseringsdato er «Tidl. kap.dato skal være før afgørelsesdatoen (…)» (`dateRangeErrorMessages.ts:185`).
   - De håndskrevne domænebeskeder følger afgørelsen («Kapitaliseringsdato er før virkningsdato.»,
     «Kapitaliseringsprocent kan ikke overstige 50 % …»).
   - EC §3 bruger selv «Hvis genopt. - tidl. kap.dato» som eksempel på et label i en besked, så kontrakten har hidtil
     accepteret det korte navn i de genererede skabeloner.
   - Anbefaling: giv de tre felter fulde navne til beskeder (fx «Kapitaliseringsdato», «Kapitaliseringsprocent»,
     «Tidligere kapitaliseringsdato») og behold de korte kolonneoverskrifter, eller beslut, at genererede skabeloner må
     bruge overskriftens korte form. EC §3 er skrevet efter afgørelsen.

## (c) Uafklarede tvivlstilfælde

1. **Citationsformen for feltnavne i beskeder.** udtraek-3/B3 siger, at beskeder henviser til et sted på skærmen med
   skærmens navn i «»; udtraek-4/A25 siger, at feltnavne står i enkelte apostroffer. Koden bruger begge dele:
   - de genererede skabeloner og flere håndskrevne beskeder bruger apostroffer (`quoteFieldLabel`,
     `quoteLabelIfMultiWord`, «'Sygeferiegodtgørelse beregnes ud fra' er ikke valgt», «… under 'Vælg overenskomst'»);
   - andre bruger «» (««Udgift til» er ikke udfyldt», «… eller vælg «Ingen»», «Bilaget «Løbende ydelser» er
     fravalgt»).
   EC §3 fastlægger kun skabelonernes apostroffer og siger nu blot, at en besked bruger skærmens eget navn. Anbefaling:
   vælg én form til brugervendte beskeder og ensret; apostrofferne er de udbredte og ejes allerede af `quoteFieldLabel`.

## Afslutning (hovedagenten, 2026-12-01)

Alle punkter er lukket i arbejdsstykke 4:
- b1: forelagt; udvikleren valgte fulde navne som udgangspunkt – korte navne kun, hvor det fulde navn gør sætningen for
  lang og tung. Descriptorernes labels er nu «Kapitaliseringsdato», «Kapitaliseringsprocent» og «Tidligere
  kapitaliseringsdato» (også grænseteksterne og «Angivelse af kapitaliseringsprocent …»); kolonneoverskrifterne er
  uændrede. EC §3 «Beskedernes ordvalg» og en undtagelse i MFP §Lag A; tests og e2e-navne opdateret.
- c1: forelagt; udvikleren valgte enkelte apostroffer overalt. Ti beskeder i otte filer ensrettet med tests; reglen
  står i EC §3 «Citationsform».
- Kodekommentarerne: `criticalActionCoordinator.ts` henviser nu til CA §3 (de bare «§1.4» i øvrige filer peger på
  `input-architecture.md` §1.4 og er rigtige); `eetLoebendeYdelserCalculation.ts:234` omskrevet.
