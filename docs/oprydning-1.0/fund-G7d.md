# Fund – G7d

Dokumenter: `docs/domain/renteberegning/renter.md`, `docs/domain/varigemen/varige-men.md`,
`docs/vejledninger/tilfoej-kapitaliseringsbekendtgoerelse.md`, `docs/vejledninger/tilfoej-overenskomst.md`
(flyttet med `git mv` fra `docs/`), `docs/implementation/README.md`. Henvisning opdateret i `README.md` (§Hjælpefiler
til opdateringer). Ingen andre henvisninger i `AGENTS.md`, `src/`, `.claude/`, `.agents/` eller `scripts/`.

## (a) Behandlede rapportpunkter

- udtraek-6/A1: indarbejdet i `renter.md` §Beregningsmetode («Afrunding»): kravets rente er summen af de afrundede
  halvårsbeløb (efterprøvet i `renteberegningEngine.ts`, `sumRoundedPeriodInterests`); henviser til
  `amount-contract.md` §6 for visningsreglen. KL-delen er ikke indarbejdet her: den hører ikke til renteberegning
  og står allerede i `docs/domain/taf/kl-loenaftaler-regulering.md` og `eo-snapshot-contract.md` (jf. fund-G3).
- Øvrige G7-punkter vedrører EET, TAF, SFGG og forsørgertab (G7b/G7c); ingen af dem hører til mine dokumenter.

## Rettet drift (kode er rigtig, dokumentet var forældet)

- `renter.md`: «Samlet rente afrundes til 2 decimaler» var forkert (rettet, se ovenfor). «Uden fejlmelding til
  brugeren» var forkert: beløb, forfaldsdato og tillægstid bærer røde feltfejl (`renteberegningDescriptors.ts`).
  Grænsen rentedato ≥ 01-01-2005 manglede. Del 2's signaturer var forældede (`computeRentekravRow` tager satser,
  `pdfContext` har perioder og total; `roundByMethod` bruges ikke direkte). Gentagelser af kontraktens §2.8–§2.10
  erstattet af henvisninger; afsnittet om fremtidige beregningsdatoer og `MAX_INTEREST_YEAR`-historik fjernet.
- `varige-men.md`: «Der er ingen fejlmeddelelser» var forkert (range-, bounds- og 1–4 %-advarsel findes); forkert
  teststi (`src/__tests__/docx/generators/varigeMenWordContent.test.ts` ligger i `src/__tests__/domain/varigemen/`);
  statuslinje fjernet; kontraktens §2.9-tekst om visning erstattet af henvisning.
- `tilfoej-overenskomst.md`: eksemplet ville kaste ved indlæsning (manglende obligatorisk `sfggPolicy`;
  `shSoSats: null` er forbudt for private overenskomster efter `assertPrivatOverenskomstFastsaetterTillaeg`).
  Tilføjet de load-værn, en ny post skal opfylde, katalogets golden-fingerprint og korrekte npm-scripts
  (`npm run typecheck`/`npm run test --` → `check:types`/`test:file --`).
- `tilfoej-kapitaliseringsbekendtgoerelse.md`: «Vurdering af fremgangsmåde» omskrevet til en grundstruktur;
  et punkt, der ikke var et forbud, flyttet fra «Forbudt i tabelfiler» til de bindende principper; henvisningen til
  «implementeringsdokumenterne» erstattet af `calculation-data-contract.md` og `kapitaliseret-eet.md`. Øvrigt
  indhold efterprøvet mod `kapitaliseringsTabeller/index.ts` og fundet sandt.
- `docs/implementation/README.md`: historikken fjernet; reglen bevaret, inkl. fejlretningen «slet ikke en uudført
  plan» som nutidig regel.

## (b) Konflikter kode ↔ udviklerafgørelse

Ingen.

## (c) Uafklarede tvivlstilfælde

1. `README.md:96` henviser til `src/data/kapitalisering/kapitaliseringsbekendtgørelser.ts`; filen hedder
   `kapitaliseringsbekendtgoerelser.ts`. Ikke rettet, fordi `README.md` ikke er tildelt mig ud over
   stihenvisningerne til de flyttede vejledninger.

## Hovedagentens lukning af (c)

- `README.md` linje 96: stien rettet til `kapitaliseringsbekendtgoerelser.ts`.
