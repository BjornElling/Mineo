# Auth-gate-arkitektur

**Type:** Informativ. De bindende regler ejes af `src/contracts/auth-gate-contract.md`; dette dokument forklarer
trusselsmodel, afgrænsning og migrationsudløsere og må ikke modsige kontrakten.
**Omfang:** Login-gaten i klienten (`src/auth/*`).

## Formål

Auth-gaten i Mineo er en **permanent UX-barriere** mod utilsigtet adgang. Den er et bevidst designvalg og ikke en
midlertidig løsning. Den er **ikke** en sikkerhedsgrænse.

## Trusselsmodel

Auth-gaten beskytter mod:
- utilsigtet åbning af appen af en almindelig bruger på samme enhed (en kollegas maskine);
- simpel «klik-ind»-adgang uden kendskab til en delt adgangskode.

Auth-gaten beskytter ikke mod:
- en teknisk bruger med DevTools-adgang;
- manipulation af `localStorage`;
- reverse engineering af klientkoden;
- krav om målrettet adgangskontrol (identitet, roller, revision, sporbarhed).

## Teknisk afgrænsning

Implementationen er klient-side: adgangskoden hashes lokalt og sammenlignes med hardcodede hashes i
`src/auth/authConfig.ts`, og login-status gemmes som et bekvemmelighedsflag i `localStorage`. Login-status kan
derfor ændres uden for appens UI, og mekanismen må ikke beskrives eller behandles som egentlig sikkerhed. Den svage
styrke er tilstrækkelig til formålet og matcher appens klient-side-only arkitektur.

Browser-agentens dedikerede testadgang er reguleret i kontraktens §2 pkt. 9.

## Udløsere for migration til reel auth

Følgende krav udløser migration til server-/infrastruktur-auth:
- reel adgangskontrol pr. bruger eller rolle;
- revisionsspor for login/adgangshændelser;
- central sessionstyring eller tvungen logout;
- compliance, hvor en lokal UX-gate ikke er tilstrækkelig.

Ved migration flyttes auth-funktionen ud af klientens tillidsgrænse.

## Ikke omfattet

Server-login, token-/session-infrastruktur samt kryptering og hemmelighedshåndtering.

## Kommunikation

Kommunikationsreglen – beskriv mekanismen som **UX-gate**, ikke som sikkerhed og ikke som midlertidig – er bindende
og ejes af `src/contracts/auth-gate-contract.md` §2.
