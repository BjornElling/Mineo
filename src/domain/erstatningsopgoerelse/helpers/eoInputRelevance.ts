import type { ErstatningsopgoerelseValues, JaNej, TafPeriodeRow } from '../../../schemas/formSchemas';
import type { Beregningsmetode } from '../../../schemas/formSchemas/enumSchemas';
import { erDetteFoersteErstatningsopgoerelse } from '../validation/eoNummerValidering';
import { isFerieRowEmpty, isOevrigeKravRowEmpty, isSvieSmerteRowEmpty, isTafRowEmpty } from './rowEmpty';
import { computeTafBeregningsenhed, TAF_BEREGNES_SOM, type TafBeregningsenhedInput } from './tafBeregningsenhed';
import { resolveFerieform, resolveOffentligSjetteFerieuge } from '../../loen/kl/klRegelsaetOpslag';
import {
  erOffentligtTimeloennet,
  neutraliserLoenregelvalg,
  resolveRelevanteLoenregelfelter,
  type Ansaettelsesvalg,
  type RelevanteLoenregelfelter,
} from '../../loen/loenpakkeregler';
import { resolveOffentligtRegelsaet } from '../../loen/offentligeYdelserForSag';
import { resolveSatsMedSjetteFerieuge, type SjetteFerieugeValg } from '../../loen/sjetteFerieuge';
import { isOffentligOverenskomstId } from '../../../data/overenskomstRates';

/**
 * Relevans-/neutraliseringslag for erstatningsopgørelse-input.
 *
 * BAGGRUND: Synligheden af felter og rækker i EO-UI'en styres af betingelser
 * (sektions-toggles, "tidligere beregnet S/S til max", første-opgørelse osv.).
 * Læser en motor et af disse felter ubetinget – fx `svieSmerteTidligereTotal` trukket fra
 * svie/smerte-loftet ved FØRSTE opgørelse, hvor feltet er skjult i UI'en – kan en skjult
 * (irrelevant) indtastning sænke det beregnede krav. Defineres synlighed to gange – i UI'en og
 * spejlet i hånden inde i hver motor – kan de to definitioner divergere.
 *
 * Dette modul er den ENESTE autoritative kilde til "hvilke input er relevante givet de
 * aktuelle valg". Prædikaterne har to roller:
 *  1. UI'en bruger dem til at vise/skjule felter, så synlighed defineres ét sted (ikke
 *     spredt som inline `values.x === 'Ja'`-betingelser i sidekomponenterne).
 *  2. `neutralizeIrrelevantEoInputs` blanker de irrelevante input der FØDER ET TAL, FØR
 *     motorerne kører, så ingen motor (nuværende eller fremtidig) kan se en forældet skjult
 *     værdi. Fail-closed: glemmer en motor at spejle en synligheds-betingelse, er værdien
 *     allerede neutraliseret her.
 *  3. EO-descriptorerne bærer dem som `relevance` (`erstatningsopgoerelseDescriptors.ts`). Det er
 *     inputCores fælles læsegrænse: readeren returnerer feltets tomværdi, `deriveFieldIssueSet`
 *     danner ingen rød ring for det, og et valg, der skjuler et rødt felt, rydder det
 *     (`form-contract.md` §7.5). Dermed ser ALLE læsere – validatoren, rækkebyggerne, dependency-projektionen, dokumentet – det
 *     skjulte felt som ikke udfyldt, også de ikke-talfødende felter nedenfor. Så kun motorerne
 *     neutraliserede værdier, kunne en skjult, halvudfyldt række spærre opgørelsen i validatoren
 *     med en fejl, brugeren ikke kan finde.
 *     Prædikaterne tager derfor kun de felter, de læser (`Pick`), så en relevansregel kan kalde dem.
 * Fordi UI og beregning læser samme prædikat, kan "skjult i UI" og "ignoreret i beregning"
 * ikke divergere. Predikater der kun gater rene visnings-/dokumentfelter (datoer, klage,
 * bilagsnumre) bruges af UI/PDF-laget; de neutraliseres ikke her, fordi de ikke indgår i
 * noget beregnet tal – neutralisering forbeholdes talfødende input (fail-closed-garantien
 * gælder netop tallene).
 *
 * BEVIDST UNDTAGELSE – komprimering ved EO 2+: Når
 * `komprimerBeregningEfterFoersteOpgoerelse === 'Ja'` fra og med 2. opgørelse, skjules
 * løn-/beregningsgrundlags-felterne (`beregnesUdFra`, beregningsperiode, fravær, angivet
 * løn, lønindkomst, lønudvikling, anciennitet) i UI'en, MEN de forbliver aktive input:
 * tabt arbejdsfortjeneste genberegnes fra dem, og PDF'en viser resuméet "Månedsløn er i
 * tidligere erstatningsopgørelse beregnet til X". Disse felter neutraliseres derfor IKKE
 * her. Mode-gating af beregningsgrundlaget (hvilket løn-felt der er aktivt afhængigt af
 * `beregnesUdFra`) ejes fortsat af indkomst-motoren, fordi den aktive mode altid er et
 * relevant input – også når UI'en er komprimeret.
 * UI'en skjuler kun et GYLDIGT grundlag (`kanIndkomstBeregningenSkjules`): er det tomt eller rødt, vises det trods
 * togglen, så et skjult felt aldrig kan spærre opgørelsen uden at kunne ses.
 *
 * Relevansen efter mode er derimod IKKE komprimeringen: felterne i en fravalgt gren af «Beregnes ud fra»
 * (og bag «Øvrigt fravær uden løn» eller enheden) bærer descriptor-relevans fra prædikaterne nedenfor, så en
 * skjult værdi i en fravalgt gren hverken spærrer eller fodrer noget. En komprimeret, men valgt
 * gren forbliver relevant.
 */

/** Svie/smerte-sektionen er aktiv (krav medregnes). */
export const erSvieSmerteSektionAktiv = (values: Pick<ErstatningsopgoerelseValues, 'kravPaaSvieSmerteGodtgoerelse'>): boolean =>
  values.kravPaaSvieSmerteGodtgoerelse === 'Ja';

/** Tidligere opbrugt maksimum kan oplyses, selv om der ikke rejses et aktuelt krav. */
export const erSvieSmerteTidligereMaxRelevant = (values: Pick<ErstatningsopgoerelseValues, 'kravPaaSvieSmerteGodtgoerelse'>): boolean =>
  values.kravPaaSvieSmerteGodtgoerelse !== 'Skjul';

/**
 * Svie/smerte-periodeinput (perioder, sats-år, "allerede modtaget") er relevant.
 * Skjules når sektionen er fra, eller når "tidligere beregnet S/S til max" er slået til.
 */
export const erSvieSmertePeriodeInputRelevant = (
  values: Pick<ErstatningsopgoerelseValues, 'kravPaaSvieSmerteGodtgoerelse' | 'tidligereSsMax'>
): boolean =>
  erSvieSmerteSektionAktiv(values) && values.tidligereSsMax !== 'Ja';

/**
 * "Svie/smerte-krav i tidligere erstatningsopgørelser" er relevant.
 * Ud over periode-relevansen kræver det, at dette IKKE er første opgørelse – der findes
 * ingen tidligere opgørelse at fradrage ved første opgørelse. UI'en skjuler feltet ved første
 * opgørelse, og motoren må derfor heller ikke fradrage det.
 */
export const erSvieSmerteTidligereTotalRelevant = (
  values: Pick<ErstatningsopgoerelseValues, 'kravPaaSvieSmerteGodtgoerelse' | 'tidligereSsMax' | 'eoNummer'>
): boolean =>
  erSvieSmertePeriodeInputRelevant(values) && !erDetteFoersteErstatningsopgoerelse(values.eoNummer);

/** Tabt arbejdsfortjeneste-sektionen er aktiv (krav medregnes). */
export const erTabtArbejdsfortjenesteSektionAktiv = (values: Pick<ErstatningsopgoerelseValues, 'kravPaaTabtArbejdsfortjeneste'>): boolean =>
  values.kravPaaTabtArbejdsfortjeneste === 'Ja';

/**
 * TAF-periodernes «Løse ferie-/feriefridage» er relevante: sektionen er aktiv, og TAF opgøres i ARBEJDSDAGE.
 *
 * I måneder fradrages løse feriedage ikke (`tafBeregningsenhed.ts`), og hverken TAF-kravet eller
 * sygeferiegodtgørelsen læser dem – kolonnen skjules da (bevidst valg). Ferie-
 * PERIODERNE er derimod ikke omfattet: sygeferiegodtgørelsen bruger dem i begge enheder.
 *
 * Enheden udledes af «Beregnes ud fra» og – ved en beregningsperiode – af lønindkomstens rækker, så
 * relevansen kan skifte ved en almindelig indtastning under Lønindkomst, ikke kun ved et valg.
 */
export const erTafLoseFeriedageRelevant = (
  values: Pick<ErstatningsopgoerelseValues, 'kravPaaTabtArbejdsfortjeneste'> & TafBeregningsenhedInput
): boolean =>
  erTabtArbejdsfortjenesteSektionAktiv(values)
  && computeTafBeregningsenhed(values) === TAF_BEREGNES_SOM.ARBEJDSDAGE;

// ── Beregningsgrundlagets mode-felter ─────────────────────────────────────────────────────────
//
// Felterne under «Beregnes ud fra» er relevante efter den GREN, de står i – ikke efter, om sektionen er
// komprimeret ved EO 2+ (komprimerings-undtagelsen i moduldokumentationen gælder fortsat: en skjult, men
// aktiv gren bliver ved med at fodre beregningen). Uden relevans ville en værdi i en fravalgt gren – fx 400
// fraværsdage bag et slukket «Øvrigt fravær uden løn» – spærre opgørelsen med en fejl om et felt, brugeren
// ikke kan se.
//
// Alle felterne – også periodens to datoer – kræver, at TAF-sektionen er aktiv, som sektionens egen synlighed.
// Periodens datoer må ikke kun følge «Beregnes ud fra», selv om Lønindkomst læser dem som reguleringsdato:
// uden TAF ville en skjult, rød dato ellers spærre hele opgørelsen.

/** Grundlaget er en beregningsperiode (lønudviklingsblokken på ansættelsesforholdene vises). */
export const erBeregningsperiodeValgt = (values: Readonly<{ beregnesUdFra: Beregningsmetode | undefined }>): boolean =>
  values.beregnesUdFra === 'Beregningsperiode';

/**
 * Beregningsperiodens input («Periode til beregning af før-løn» og fraværet) er relevant: TAF-sektionen er aktiv,
 * og grundlaget er en beregningsperiode.
 */
export const erBeregningsperiodeInputRelevant = (
  values: Pick<ErstatningsopgoerelseValues, 'kravPaaTabtArbejdsfortjeneste' | 'beregnesUdFra'>
): boolean =>
  erTabtArbejdsfortjenesteSektionAktiv(values) && erBeregningsperiodeValgt(values);

/**
 * «Ferie i beregningsperioden» og «Løse ferie-/feriefridage» er relevante: grundlaget er en beregningsperiode,
 * og TAF opgøres i ARBEJDSDAGE.
 *
 * I måneder fradrages ferie ikke, og intet andet læser de to input: sygeferiegodtgørelsen bruger TAF-afsnittets
 * EGNE ferieperioder, ikke beregningsperiodens. Felterne skjules da som
 * TAF-periodernes løse feriedage. Enheden kan skifte ved en indtastning under Lønindkomst; de skjulte
 * værdier bevares og kommer tilbage med enheden.
 */
export const erBeregningsperiodeFerieRelevant = (
  values: Pick<ErstatningsopgoerelseValues, 'kravPaaTabtArbejdsfortjeneste'> & TafBeregningsenhedInput
): boolean =>
  erBeregningsperiodeInputRelevant(values)
  && computeTafBeregningsenhed(values) === TAF_BEREGNES_SOM.ARBEJDSDAGE;

/** «Antal fraværsdage» og «Årsag til fravær» er relevante: beregningsperiode og «Øvrigt fravær uden løn» slået til. */
export const erOevrigtFravaerRelevant = (
  values: Pick<ErstatningsopgoerelseValues, 'kravPaaTabtArbejdsfortjeneste' | 'beregnesUdFra' | 'oevrigtFravaerUdenLoen'>
): boolean =>
  erBeregningsperiodeInputRelevant(values) && values.oevrigtFravaerUdenLoen === 'Ja';

/** Den angivne løns felter er relevante i deres egen gren: TAF-sektionen er aktiv, og «Beregnes ud fra» er grenen. */
export const erAngivetLoenGrenRelevant = (
  values: Pick<ErstatningsopgoerelseValues, 'kravPaaTabtArbejdsfortjeneste' | 'beregnesUdFra'>,
  gren: 'Angivet månedsløn' | 'Angivet dagsløn',
): boolean =>
  erTabtArbejdsfortjenesteSektionAktiv(values) && values.beregnesUdFra === gren;

/**
 * «Månedslønnen ved delvis uarbejdsdygtighed udgør» er relevant: grundlaget er en angivet månedsløn, og mindst én
 * TAF-periode er «Delvist uarbejdsdygtig». Uden en delvis periode er der ingen måneder at bruge beløbet på.
 */
export const erMaanedsloenVedDelvisRelevant = (
  values: Pick<ErstatningsopgoerelseValues, 'kravPaaTabtArbejdsfortjeneste' | 'beregnesUdFra'>
    & Readonly<{ tafPerioder: readonly Pick<TafPeriodeRow, 'tilstand'>[] }>,
): boolean =>
  erAngivetLoenGrenRelevant(values, 'Angivet månedsløn')
  && values.tafPerioder.some((row) => row.tilstand === 'delvist-uarbejdsdygtig');

/** Den angivne løns lønudvikling vises: TAF-sektionen er aktiv, og «Beregnes ud fra» er en af de to angivne lønninger. */
export const erAngivetLoenLoenudviklingRelevant = (
  values: Pick<ErstatningsopgoerelseValues, 'kravPaaTabtArbejdsfortjeneste' | 'beregnesUdFra'>,
): boolean =>
  erAngivetLoenGrenRelevant(values, 'Angivet månedsløn') || erAngivetLoenGrenRelevant(values, 'Angivet dagsløn');

// ── Lønudvikling og anciennitetstillæg ────────────────────────────────────────────────────────
//
// Blokken findes to steder – pr. ansættelsesforhold ved «Beregningsperiode» og for den angivne løn – og hver
// reguleringsform åbner sine egne felter. Synligheden må ikke kun stå som JSX-betingelser: ellers bliver en rød
// anciennitetsdato, et rødt løntrin eller en rød manuel dato ved med at spærre opgørelsen, efter at
// brugeren har valgt en anden form, med et link til et felt, der ikke er på skærmen.

/** Et felt (eller en tabel) i lønudviklingsblokken, opdelt efter den betingelse, der viser det. */
export type LoenudviklingFelt =
  | 'grundlag'
  | 'statistikModel'
  | 'krlSatstabel'
  | 'overenskomst'
  | 'manueltAngivet'
  | 'manuelProcentsats'
  | 'offentligLoen'
  | 'anciennitet'
  | 'anciennitetDetaljer'
  | 'loenPaaHelligdageVedAngivetLoen';

export type LoenudviklingRelevansInput = Readonly<{
  /** Blokken vises overhovedet (ansættelsesforhold: «Beregningsperiode»; angivet løn: dens egen gren). */
  blokVist: boolean;
  grundlag: string | undefined;
  overenskomstId: string | undefined;
  harAnciennitetstillaeg: boolean;
}>;

const harOverenskomstValgt = (input: LoenudviklingRelevansInput): boolean =>
  input.grundlag === 'Overenskomst' && (input.overenskomstId?.trim() ?? '') !== '';

/**
 * Om feltet vises – og dermed læses – i den aktuelle tilstand. Samme betingelser som `LoenudviklingFields` og
 * `AnciennitetstillaegFields`; kortet og EO-oplysningerfanen afgør selve blokkens synlighed (`blokVist`).
 */
export const erLoenudviklingFeltRelevant = (felt: LoenudviklingFelt, input: LoenudviklingRelevansInput): boolean => {
  if (!input.blokVist) return false;
  switch (felt) {
    case 'grundlag':
      return true;
    case 'statistikModel':
      return input.grundlag === 'Statistik';
    case 'krlSatstabel':
      return input.grundlag === 'KRL satstabel';
    case 'overenskomst':
      return input.grundlag === 'Overenskomst';
    case 'manueltAngivet':
      return input.grundlag === 'Manuelt angivet';
    case 'manuelProcentsats':
      return input.grundlag === 'Manuel procentsats';
    case 'offentligLoen':
      return harOverenskomstValgt(input) && isOffentligOverenskomstId(input.overenskomstId ?? '');
    case 'anciennitet':
      return harOverenskomstValgt(input);
    case 'anciennitetDetaljer':
      return harOverenskomstValgt(input) && input.harAnciennitetstillaeg;
    case 'loenPaaHelligdageVedAngivetLoen':
      // Under angivet løn læses «Løn på helligdage» kun af de to former, der regner med helligdagene
      // (overenskomstens SH-regel og den manuelle forms Store Bededag). Ved de øvrige ændrer valget intet
      // tal, og brugeren skal ikke tage stilling til det.
      return input.grundlag === 'Overenskomst' || input.grundlag === 'Manuelt angivet';
    default: {
      const _exhaustive: never = felt;
      return _exhaustive;
    }
  }
};

type AngivetLoenRegelvalg = Omit<Ansaettelsesvalg, 'harOverenskomst'> & Readonly<{ loenudviklingBeregningsgrundlag?: string | undefined }>;

/** Den angivne løns valg af lønregler. Overenskomsten gælder kun, når lønudviklingen beregnes ud fra den. */
export const resolveLoenregelvalgVedAngivetLoen = <T extends AngivetLoenRegelvalg>(
  loenudvikling: T,
): T & Readonly<{ harOverenskomst: boolean }> => ({
  ...loenudvikling,
  harOverenskomst: loenudvikling.loenudviklingBeregningsgrundlag === 'Overenskomst',
});

/** Hvilke valg kan ændre den angivne løns udvikling eller siger, hvilke satser der er offentlige? */
export const resolveRelevanteLoenregelfelterVedAngivetLoen = (loenudvikling: AngivetLoenRegelvalg): RelevanteLoenregelfelter => {
  const valg = resolveLoenregelvalgVedAngivetLoen(loenudvikling);
  const relevante = resolveRelevanteLoenregelfelter(valg);
  return {
    // Ved «Overenskomst» følger området af overenskomsten.
    offentligtOmraade: relevante.offentligtOmraade && !valg.harOverenskomst,
    ansaettelsesform: relevante.ansaettelsesform && (valg.harOverenskomst || valg.loenudviklingBeregningsgrundlag === 'Manuelt angivet'),
    // «Manuelt angivet» har sine satser i tabellen.
    pensionSatsvalg: relevante.pensionSatsvalg && valg.harOverenskomst,
    fritvalgSatsvalg: relevante.fritvalgSatsvalg && valg.harOverenskomst,
    ferietillaegSatsvalg: relevante.ferietillaegSatsvalg && valg.harOverenskomst,
  };
};

/** Øvrige erstatningskrav-sektionen er aktiv (krav medregnes). */
export const erOevrigeKravSektionAktiv = (values: Pick<ErstatningsopgoerelseValues, 'kravPaaOevrigeErstatningskrav'>): boolean =>
  values.kravPaaOevrigeErstatningskrav === 'Ja';

/**
 * «Offentlige ydelser i beregningsperioden reguleres» er relevant.
 *
 * Reguleringen indgår kun i et tal, når der faktisk findes en beregningsperiode at regulere over:
 * motoren bygger reguleringsmodellen ud fra `incomeForBeregningsperiode`, som kun dannes, når TAF-
 * sektionen er aktiv OG `beregnesUdFra === 'Beregningsperiode'`. Ved angivet måneds-/dagsløn er
 * feltet uden virkning.
 *
 * Prædikatet har sit eget navn, så betingelsen ikke kun står som en JSX-condition: feltet må ikke
 * risikere at få en anden – bredere – synlighed end den, beregningen faktisk har.
 */
export const erOffentligeYdelserReguleringRelevant = (values: ErstatningsopgoerelseValues): boolean =>
  erTabtArbejdsfortjenesteSektionAktiv(values) && values.beregnesUdFra === 'Beregningsperiode';

/**
 * "Tidligere modtaget tabt arbejdsfortjeneste" er relevant. Fradraget anvendes kun, når
 * TAF-sektionen er aktiv, så feltet er irrelevant uden for sektionen.
 */
export const erTidligereModtagetTafRelevant = (values: Pick<ErstatningsopgoerelseValues, 'kravPaaTabtArbejdsfortjeneste'>): boolean =>
  erTabtArbejdsfortjenesteSektionAktiv(values);

type EmploymentRelevanceValues = Pick<
  ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number],
  'ansatPaaSkadestidspunktet' | 'ansaettelsesforholdOphoert'
>;

/** Opsigelsesvalget vises kun for en skadelidt, der var ansat på skadestidspunktet. */
export const erAnsaettelsesforholdOphoertRelevant = (
  employment: EmploymentRelevanceValues,
): boolean => employment.ansatPaaSkadestidspunktet;

/** Sidste arbejdsdag er kun relevant, når både ansættelse og opsigelse er valgt. */
export const erSidsteArbejdsdagRelevant = (
  employment: EmploymentRelevanceValues,
): boolean =>
  erAnsaettelsesforholdOphoertRelevant(employment) && employment.ansaettelsesforholdOphoert;

/**
 * «Fuld løn under ferie» læses kun til at udlede TAF-enheden (måneder/arbejdsdage), til at tage lønnen for
 * feriedage ud af indkomsten i arbejdsdage (`udgaarLoenUnderFerie`) og til ferieadvarslen – alle kun ved
 * «Beregningsperiode». Ved angivet måneds- eller dagsløn er enheden fastlagt af valget, og feltet
 * ændrer intet tal, ingen gate og intet dokument. Det skjules derfor;
 * værdien bevares og gælder igen, når beregningsperioden vælges. Offentligt timelønnede har aldrig løn under ferie, så
 * dér er svaret givet.
 */
export const erFuldLoenUnderFerieRelevant = (
  values: Readonly<{ beregnesUdFra: Beregningsmetode | undefined }>,
  employment: Ansaettelsesvalg,
): boolean => values.beregnesUdFra === 'Beregningsperiode' && !erOffentligtTimeloennet(employment);

/** Svaret på «Fuld løn under ferie», som det gælder for ansættelsen. */
export const resolveFuldLoenUnderFerie = (employment: Ansaettelsesvalg & Readonly<{ fuldLoenUnderFerie: JaNej }>): JaNej =>
  erOffentligtTimeloennet(employment) ? 'Nej' : employment.fuldLoenUnderFerie;

/**
 * «Ret til 6. ferieuge» stilles kun ved løn under ferie: uden den indtaster brugeren selv feriegodtgørelsen med
 * den rigtige sats. Er spørgsmålet om løn under ferie skjult, er dette det også. Er ugen allerede indeholdt i overenskomstens
 * fritvalgs- eller SH/SO-sats, ændrer svaret intet; så vises forklaringen i stedet for feltet, og valget bevares.
 * Offentligt ansatte følger {@link resolveOffentligSjetteFerieuge}.
 */
export const erRetTilSjetteFerieugeRelevant = (
  values: Pick<ErstatningsopgoerelseValues, 'beregnesUdFra'>,
  employment: Pick<ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number], 'fuldLoenUnderFerie'>
    & SjetteFerieugeValg & Ansaettelsesvalg,
): boolean => {
  if (!erBeregningsperiodeValgt(values)) return false;
  const regelsaet = resolveOffentligtRegelsaet(employment);
  return regelsaet === undefined
    ? resolveFuldLoenUnderFerie(employment) === 'Ja' && resolveSatsMedSjetteFerieuge(employment) === undefined
    : resolveOffentligSjetteFerieuge(regelsaet.omraade, resolveFerieform(employment), undefined).spoerges;
};

/**
 * Hvad ansættelsesforholdets feriesats er – i det faste felt og i den manuelle lønudviklings kolonne: `'Ja'` = et
 * ferietillæg, som programmet omregner, `'Nej'` = en feriegodtgørelse, `undefined` = brugerens egen sats, som ikke
 * omregnes. Feltets navn, dets grænser og beregningen (`omregnesFeriesats`) læser alle svaret her.
 *
 * Uden omregning er der to tilfælde: ved angivet løn stilles spørgsmålet ikke, og med tillæg i beløb og løn under ferie
 * er de eneste satser brugerens egne i den manuelle lønudvikling.
 */
export const resolveFeriesatsSvar = (
  values: Readonly<{ beregnesUdFra: Beregningsmetode | undefined }>,
  employment: Pick<ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number], 'fuldLoenUnderFerie' | 'tillaegAngivesSom'>
    & Ansaettelsesvalg,
): 'Ja' | 'Nej' | undefined => {
  if (!erBeregningsperiodeValgt(values)) return undefined;
  const svar = resolveFuldLoenUnderFerie(employment);
  return svar === 'Ja' && employment.tillaegAngivesSom === 'beloeb' ? undefined : svar;
};

/* ----------------------------------------------------------------------------------------
 * Rene synligheds-prædikater (afgørelsesdatoer, klage, bilagsnumre).
 * Gater UI-/PDF-felter der ikke indgår i et beregnet tal. De neutraliseres derfor IKKE i
 * neutralizeIrrelevantEoInputs, men deles med UI'en, så synlighed har ét sandt sted.
 * ------------------------------------------------------------------------------------- */

/** Varige mén-afgørelse er truffet (gater afgørelsesdato + verserende klage). */
export const erVarigeMenAfgoerelseAktiv = (values: Pick<ErstatningsopgoerelseValues, 'varigeMenAfgorelse'>): boolean =>
  values.varigeMenAfgorelse === 'Ja';

/** Midlertidig EET-afgørelse er truffet (gater afgørelses- og virkningsdato). */
export const erMidlertidigtEETAfgoerelseAktiv = (values: Pick<ErstatningsopgoerelseValues, 'midlertidigtEETAfgorelse'>): boolean =>
  values.midlertidigtEETAfgorelse === 'Ja';

/** Endelig EET-afgørelse er truffet (gater afgørelses- og virkningsdato). */
export const erEndeligtEETAfgoerelseAktiv = (values: Pick<ErstatningsopgoerelseValues, 'endeligtEETAfgorelse'>): boolean =>
  values.endeligtEETAfgorelse === 'Ja';

/** Verserende klage over EET-afgørelse er relevant (mindst én EET-afgørelse er truffet). */
export const erEETKlageRelevant = (
  values: Pick<ErstatningsopgoerelseValues, 'midlertidigtEETAfgorelse' | 'endeligtEETAfgorelse'>
): boolean =>
  erMidlertidigtEETAfgoerelseAktiv(values) || erEndeligtEETAfgoerelseAktiv(values);

/** Bilagsnumre-felterne vises (brugeren har slået "Vis bilagsnumre" til). */
export const erBilagsnumreRelevant = (values: Pick<ErstatningsopgoerelseValues, 'visBilagsnumre'>): boolean =>
  values.visBilagsnumre === 'Ja';

/**
 * Returnerer en kopi af EO-værdierne, hvor alle input i skjulte/irrelevante felter og
 * rækker er neutraliseret til deres tomme værdi (undefined / []). Committed brugerinput
 * mutateres ikke – kun den effektive beregningskopi.
 *
 * Bruges af `computeEoSnapshot` til at danne `effectiveEoValues`, som alle motorer,
 * præsentation og kontrollaget læser fra. Se moduldokumentationen for den bevidste
 * komprimerings-undtagelse, der bevidst IKKE neutraliseres her.
 */
export const neutralizeIrrelevantEoInputs = (
  values: ErstatningsopgoerelseValues,
): ErstatningsopgoerelseValues => {
  const patch: Partial<ErstatningsopgoerelseValues> = {};

  const effectiveEmployments = values.loenindkomstAnsaettelsesforhold.map((indtastet) => {
    const medLoenregler = neutraliserLoenregelvalg(indtastet, indtastet);
    const fuldLoenUnderFerie = resolveFuldLoenUnderFerie(medLoenregler);
    const medRelevanteLoenregler = fuldLoenUnderFerie === medLoenregler.fuldLoenUnderFerie
      ? medLoenregler
      : { ...medLoenregler, fuldLoenUnderFerie };
    const employment = indtastet.retTilSjetteFerieuge !== undefined && !erRetTilSjetteFerieugeRelevant(values, indtastet)
      ? { ...medRelevanteLoenregler, retTilSjetteFerieuge: undefined }
      : medRelevanteLoenregler;
    if (erAnsaettelsesforholdOphoertRelevant(employment)) {
      if (erSidsteArbejdsdagRelevant(employment) || employment.sidsteArbejdsdag === undefined) {
        return employment;
      }
      return { ...employment, sidsteArbejdsdag: undefined };
    }
    if (employment.ansaettelsesforholdOphoert === false && employment.sidsteArbejdsdag === undefined) {
      return employment;
    }
    return {
      ...employment,
      ansaettelsesforholdOphoert: false,
      sidsteArbejdsdag: undefined,
    };
  });
  if (effectiveEmployments.some((employment, index) => employment !== values.loenindkomstAnsaettelsesforhold[index])) {
    patch.loenindkomstAnsaettelsesforhold = effectiveEmployments;
  }

  const angivetLoen = values.eoAngivetLoenLoenudvikling;
  const effektivAngivetLoen = neutraliserLoenregelvalg(angivetLoen, {
    ...angivetLoen,
    harOverenskomst: angivetLoen.loenudviklingBeregningsgrundlag === 'Overenskomst',
  });
  if (effektivAngivetLoen !== angivetLoen) patch.eoAngivetLoenLoenudvikling = effektivAngivetLoen;

  // Array-felter blankes kun, når de faktisk indeholder ikke-tomt indhold. Tomme
  // placeholder-rækker (fra ensure*Rows) påvirker ikke beregning, og at fjerne dem ville
  // blot give unødig afvigelse i kontrol/præsentation.
  const harIndhold = <T>(rows: readonly T[], isEmpty: (row: T) => boolean): boolean =>
    rows.some((row) => !isEmpty(row));

  // Svie/smerte: periodeinput
  if (!erSvieSmertePeriodeInputRelevant(values)) {
    if (harIndhold(values.svieSmertePerioder, isSvieSmerteRowEmpty)) patch.svieSmertePerioder = [];
    if (values.svieSmerteSatserAar !== undefined) patch.svieSmerteSatserAar = undefined;
    if (values.svieSmerteAktuelPeriode !== undefined) patch.svieSmerteAktuelPeriode = undefined;
  }

  // Svie/smerte: "tidligere erstatningsopgørelser" (den oprindelige fejl)
  if (!erSvieSmerteTidligereTotalRelevant(values) && values.svieSmerteTidligereTotal !== undefined) {
    patch.svieSmerteTidligereTotal = undefined;
  }

  // Tabt arbejdsfortjeneste: perioder, ferieperioder og "tidligere modtaget TAF" (kun
  // sektions-niveau – beregningsgrundlaget undtages bevidst, jf. komprimerings-undtagelsen ovenfor)
  if (!erTabtArbejdsfortjenesteSektionAktiv(values)) {
    if (harIndhold(values.tafPerioder, isTafRowEmpty)) patch.tafPerioder = [];
    if (harIndhold(values.ferieperioder, isFerieRowEmpty)) patch.ferieperioder = [];
    if (values.tidligereModtagetTaf !== undefined) patch.tidligereModtagetTaf = undefined;
  } else if (!erTafLoseFeriedageRelevant(values) && values.tafPerioder.some((row) => row.loseFeriedage !== undefined)) {
    // I måneder har løse feriedage ingen virkning; neutraliseringen er forsvar i dybden for kald uden reader.
    patch.tafPerioder = values.tafPerioder.map((row) =>
      row.loseFeriedage === undefined ? row : { ...row, loseFeriedage: undefined });
  }

  if (!erMaanedsloenVedDelvisRelevant(values) && values.maanedsloenenVedDelvisUarbejdsdygtighedUdgoer !== undefined) {
    patch.maanedsloenenVedDelvisUarbejdsdygtighedUdgoer = undefined;
  }

  // Øvrige erstatningskrav
  if (!erOevrigeKravSektionAktiv(values) && harIndhold(values.oevrigeKravPerioder, isOevrigeKravRowEmpty)) {
    patch.oevrigeKravPerioder = [];
  }

  if (Object.keys(patch).length === 0) return values;
  return { ...values, ...patch };
};
