import {
  FERIETILLAEG_ADVARSEL_OVER_PCT,
  FERIETILLAEG_ADVARSEL_UNDER_PCT,
  FERIETILLAEG_MIN_PCT,
  ferieSatsFeltnavn,
  ferieYdelseNavn,
  formatFeriegodtgoerelseSomFerietillaegBesked,
  resolveFerieYdelse,
  resolveHoejFeriePctAdvarsel,
  resolveManglendeForhoejelseAdvarsel,
} from '../../loen/feriePctYdelse';
export { FERIE_PCT_ADVARSELSGRAENSE } from '../../loen/feriePctYdelse';
import { erOffentligtLoenreguleret, harOverenskomstensFerieydelse, type OffentligLoenejer } from '../../loen/offentligeYdelserForSag';
import { erFeriesatsBrugerens, manglerOffentligtOmraade } from '../../loen/loenpakkeregler';
import { resolveTimeloennetFeriesatsAdvarsel } from '../../loen/satsvalg';
import { erFeriePctPaakraevet, feriePctManglerBesked } from '../../loen/feriePctKrav';
import type { ErstatningsopgoerelseValues, LoenindkomstAnsaettelsesforhold } from '../../../schemas/formSchemas';
import { formatPercent } from '../../../utils/formatUtils';
import { eoAngivetLoenFields } from '../../../inputCore/catalog/erstatningsopgoerelseLoenDescriptors';
import { toAnyFieldRef, type AnyFieldRef } from '../../../inputCore/fieldDescriptor';
import { resolveLoenudviklingKilde } from '../helpers/angivetLoenHelpers';
import {
  erAngivetLoenLoenudviklingRelevant,
  erTabtArbejdsfortjenesteSektionAktiv,
  resolveFeriesatsSvar,
} from '../helpers/eoInputRelevance';
import { TILLAEG_ANGIVES_SOM } from '../../../types/loen';
import { erLoenindkomstSatsTabelAktiv, sortDateredeSatsRaekker } from '../helpers/loenindkomstSatsTabel';
import { harDageMedFeriegodtgoerelse, type LoenpakkeFordelingInput } from '../helpers/loenpakke';
import { getDayBeforeIso } from '../../../utils/isoDateHelpers';
import { isLoenindkomstSatsRowEmpty } from '../helpers/rowEmpty';

/**
 * ÉN sats-vurdering for et lønindkomst-ansættelsesforhold.
 *
 * Satserne må ikke vurderes af to aktive regelsæt – ét for de røde feltfejl i brugerfladen og ét, der gater
 * beregning og dokumentdownload. Dette modul er den ENE kilde, som både
 * feltvisningen, rækken i «Fejl og advarsler» og validatoren aftager; ét regelsæt kan ikke drifte fra sig selv.
 *
 * Feriegodtgørelsen er påkrævet, når kortet har lønoplysninger i procent-tilstand – UANSET beregningsmåde og
 * reguleringsform. Lønrækkernes tillæg, fradraget for indtægt efter skaden og beregningsgrundlaget læser feltet
 * i alle former, og en lønmodtager får altid enten feriegodtgørelse eller ferietillæg
 * (`feriepenge-begreber-contract.md` regel 1). Krævedes feltet kun ved enkelte former, ville et tomt felt
 * tavst fjerne 12,5 % af lønnen fra kravet ved de øvrige.
 *
 * Et TOMT felt er en manglende indtastning, ikke en forkert: det giver ingen rød ring – brugeren har ikke
 * skrevet noget – men en blokerende linje i «Fejl og advarsler» (jf.
 * `error-contract.md` §`missing`). En indtastet værdi vurderes af {@link vurderEoFeriesats}.
 *
 * AFGRÆNSNING mod de LÅSTE satser. Fritvalg, SH/SO, Store Bededagstillæg og arbejdsgiverpension vurderes
 * IKKE her: domæneprojektionen erstatter deres eventuelle historiske inputslot med den aktuelle
 * overenskomst-/lovsats, før UI, beregning og dokumenter læser modellen.
 */

/** Satsfelterne, vurderingen kan udpege: procenten eller for en offentligt ansat listen, der skal vælges fra. */
export type SatsField = 'feriePct' | 'ferietillaegSatsvalg';

/**
 * Ét satsfund.
 * - `missing`: tomt, men påkrævet. Ingen ring; blokerende linje i boksen.
 * - `deviation`: satsen modsiger svaret på «Fuld løn under ferie» – 12 % eller mere (eller under 0,5 %) ved Ja, under
 *   12 % ved Nej. Rød ring; blokerer.
 * - `unusual`: en usædvanlig sats, der kan være rigtig. Gul ring; blokerer ikke.
 */
export type SatsFinding = Readonly<{
  /** Feltets navn, som brugeren ser det. */
  label: string;
  message: string;
  severity: 'error' | 'warning';
  /**
   * Satstabellens række ved angivet løn (`loenindkomstSatsTabel.ts`). Uden id gælder fundet ansættelsesforholdets
   * faste satsfelt.
   */
  satsRaekkeId?: string;
}> & (
  | Readonly<{ kind: 'missing'; field: SatsField }>
  | Readonly<{ kind: 'deviation' | 'unusual'; field: 'feriePct' }>
);

type FeriePctRequirementInput = Pick<
  LoenindkomstAnsaettelsesforhold,
  'tillaegAngivesSom' | 'indtaegtsoplysningerTableData' | 'fuldLoenUnderFerie'
> & OffentligLoenejer;

/**
 * «Skal feriegodtgørelsen være udfyldt?» for ét ansættelsesforhold – den fælles regel med Årsløn
 * (`domain/loen/feriePctKrav.ts`). Beløb-tilstand angiver tillæggene som beløb i tabellen, så det skjulte
 * procentfelt hverken markeres eller blokerer dér. EO omregner altid satsen, mens skadelidte er uarbejdsdygtig (regel 3).
 * En offentligt ansats overenskomst kan selv give ferieydelsen; så er feltet ikke nødvendigt. Mangler «Offentligt område»,
 * kan satslisten endnu ikke give satsen, og området har sin egen linje (`helpers/manglendeLoenregelsvar.ts`).
 */
export const isFeriePctPaakraevet = (
  af: FeriePctRequirementInput,
  beregnesUdFra: ErstatningsopgoerelseValues['beregnesUdFra'],
): boolean =>
  !manglerOffentligtOmraade(af) && !harOverenskomstensFerieydelse(af, resolveFeriesatsSvar({ beregnesUdFra }, af)) && erFeriePctPaakraevet({
    satserErIBrug: af.tillaegAngivesSom !== TILLAEG_ANGIVES_SOM.BELOEB,
    loenraekker: af.indtaegtsoplysningerTableData ?? [],
    satsenOpgoeresSomFeriegodtgoerelse: true,
  });

/** Den indtastede satsfejl eller -advarsel – uden felt; ansættelsesforholdet og den manuelle tabel adresserer den selv. */
export type EoFeriesatsFund = Readonly<{ kind: 'deviation' | 'unusual'; message: string }>;

/**
 * Vurderer en INDTASTET feriesats i erstatningsopgørelsen (`feriepenge-begreber-contract.md` §2b). Deles af
 * ansættelsesforholdets satsfelt og den manuelle lønudviklingstabels kolonne, som er samme sats fra en senere dato.
 *
 * Med løn under ferie er satsen et ferietillæg, som programmet selv omregner. En sats på 12 % eller mere er derfor en
 * feriegodtgørelse skrevet i det forkerte felt, og omregningen ville tælle den med to gange. Uden løn under ferie er
 * satsen feriegodtgørelsen, og en sats under 12 % modsiger svaret. Begge dele er rødt.
 * Uden et svar omregnes satsen ikke. Så advares der kun, og kun om et ferietillæg på dage, hvor lønnen skal have
 * feriegodtgørelse (`kunFerietillaeg`).
 * Satser over 25 % er feltets egen røde grænse (descriptoren), så de når ikke hertil.
 *
 * Offentligt ansattes satser er højere end de private, så dér henviser beskederne til satslisten, og 1 % giver en advarsel.
 *
 * @param svar Hvad satsen er (`resolveFeriesatsSvar`).
 * @param kunFerietillaeg Er skadelidte delvist uarbejdsdygtig i hele den periode, satsen dækker? Så er et ferietillæg rigtigt.
 */
export const vurderEoFeriesats = (
  feriePct: number,
  svar: 'Ja' | 'Nej' | undefined,
  offentligeRegler: boolean,
  kunFerietillaeg = false,
): EoFeriesatsFund | undefined => {
  const erFerietillaeg = resolveFerieYdelse(feriePct) === 'ferietillaeg';
  const navngivetSats = `${ferieYdelseNavn(feriePct)} på ${formatPercent(feriePct)}`;
  if (svar === 'Ja') {
    if (!erFerietillaeg) return { kind: 'deviation', message: formatFeriegodtgoerelseSomFerietillaegBesked(feriePct, offentligeRegler) };
    if (feriePct < FERIETILLAEG_MIN_PCT) {
      return { kind: 'deviation', message: `${navngivetSats} er for lavt${offentligeRegler ? ' – se satslisten' : '. Ferietillægget er mindst 1 %'}` };
    }
    if (feriePct < FERIETILLAEG_ADVARSEL_UNDER_PCT) {
      return {
        kind: 'unusual',
        message: `${navngivetSats} er usædvanligt${offentligeRegler ? ' lavt – se satslisten' : '. Ferietillægget er normalt mindst 1 % – kontrollér satsen'}`,
      };
    }
    const manglendeForhoejelse = offentligeRegler ? resolveManglendeForhoejelseAdvarsel(feriePct) : undefined;
    if (manglendeForhoejelse !== undefined) return { kind: 'unusual', message: manglendeForhoejelse };
    return feriePct > FERIETILLAEG_ADVARSEL_OVER_PCT
      ? {
        kind: 'unusual',
        message: `Ferietillæg over ${String(FERIETILLAEG_ADVARSEL_OVER_PCT)} % er usædvanligt – kontrollér satsen`,
      }
      : undefined;
  }
  if (erFerietillaeg) {
    if (svar === undefined && kunFerietillaeg) {
      const manglendeForhoejelse = offentligeRegler ? resolveManglendeForhoejelseAdvarsel(feriePct) : undefined;
      return manglendeForhoejelse === undefined ? undefined : { kind: 'unusual', message: manglendeForhoejelse };
    }
    return svar === 'Nej'
      ? {
        kind: 'deviation',
        message: `${navngivetSats} forudsætter løn under ferie, men 'Fuld løn under ferie' er Nej. `
          + (offentligeRegler
            ? 'Uden løn under ferie angives feriegodtgørelsen – se satslisten'
            : 'Uden løn under ferie angives feriegodtgørelsen: typisk 12,5 %, eller 15 % ved ret til 6. ferieuge'),
      }
      : {
        kind: 'unusual',
        message: `${navngivetSats}: satsen omregnes ikke her. ${offentligeRegler
          ? 'Angiv den samlede feriegodtgørelse med 6. ferieuge og forhøjelse, mens skadelidte er uarbejdsdygtig, og ellers '
            + `ferietillægget med forhøjelse${resolveManglendeForhoejelseAdvarsel(feriePct) === undefined ? '' : '. 1 % er uden forhøjelsen'}`
          : 'Mens skadelidte er uarbejdsdygtig, angives feriegodtgørelsen – 12,5 %, eller 15 % ved ret til 6. ferieuge, '
            + 'plus et eventuelt forhøjet ferietillæg'}`,
      };
  }
  const hoejSatsAdvarsel = resolveHoejFeriePctAdvarsel(feriePct);
  return hoejSatsAdvarsel === undefined ? undefined : { kind: 'unusual', message: hoejSatsAdvarsel };
};

/**
 * Vurderer satserne for ét ansættelsesforhold. Højst ét fund pr. felt (§1.8).
 *
 * `beregnesUdFra`: «Fuld løn under ferie» stilles kun ved beregningsperiode; et skjult valg læses som ubesvaret
 * (`resolveFeriesatsSvar`).
 * `feriePctHarFeltfejl`: feltet har allerede sin egen røde fejl (fx over 25 %). Readeren giver da feltet som tomt
 * til alle læsere, og vurderingen må ikke kalde en ugyldig indtastning for «ikke udfyldt».
 */
export const assessLoenindkomstSatser = (
  af: LoenindkomstAnsaettelsesforhold,
  options: Readonly<{
    beregnesUdFra: ErstatningsopgoerelseValues['beregnesUdFra'];
    /**
     * Har feriefeltet sin egen røde fejl? Ved angivet løn spørges pr. satsrække (`satsRaekkeId`), ellers for
     * ansættelsesforholdets faste felt (`undefined`).
     */
    feriePctHarFeltfejl?: (satsRaekkeId: string | undefined) => boolean;
    /** Sagen, som afgør, hvilken feriesats satstabellens rækker skal have. */
    sag: LoenpakkeFordelingInput;
  }>,
): readonly SatsFinding[] => {
  if (af.tillaegAngivesSom === TILLAEG_ANGIVES_SOM.BELOEB) return [];

  const svar = resolveFeriesatsSvar(options, af);
  const label = ferieSatsFeltnavn(svar);
  const finding = (
    message: string,
    kind: SatsFinding['kind'],
    satsRaekkeId: string | undefined,
  ): SatsFinding =>
    Object.freeze({
      field: 'feriePct' as const,
      label,
      message,
      kind,
      severity: kind === 'unusual' ? 'warning' as const : 'error' as const,
      ...(satsRaekkeId === undefined ? {} : { satsRaekkeId }),
    });
  const vurder = (feriePct: number | undefined, satsRaekkeId: string | undefined, kunFerietillaeg = false): SatsFinding | undefined => {
    if (feriePct === undefined) {
      if (options.feriePctHarFeltfejl?.(satsRaekkeId) === true) return undefined;
      if (!isFeriePctPaakraevet(af, options.beregnesUdFra)) return undefined;
      const vaelgesFraListen = satsRaekkeId === undefined && erOffentligtLoenreguleret(af) && !erFeriesatsBrugerens(af);
      return vaelgesFraListen
        ? Object.freeze({
          field: 'ferietillaegSatsvalg' as const, label, message: `${label} er ikke valgt`, kind: 'missing' as const, severity: 'error' as const,
        })
        : finding(feriePctManglerBesked(label), 'missing', satsRaekkeId);
    }
    const fund = vurderEoFeriesats(feriePct, svar, erOffentligtLoenreguleret(af), kunFerietillaeg);
    if (fund !== undefined) return finding(fund.message, fund.kind, satsRaekkeId);
    const advarsel = resolveTimeloennetFeriesatsAdvarsel(af, feriePct);
    return advarsel === undefined ? undefined : finding(advarsel, 'unusual', satsRaekkeId);
  };

  // Ved angivet løn står feriesatsen i hver satsrække; hver række er et komplet sæt, så hver række vurderes. En helt
  // tom række er den tomme indtastningsrække og ikke en manglende sats.
  if (erLoenindkomstSatsTabelAktiv(options.beregnesUdFra)) {
    const raekker = af.loenindkomstSatsTableData ?? [];
    const daterede = sortDateredeSatsRaekker(raekker);
    // En række uden dato har ingen kendt periode og vurderes som en feriegodtgørelse.
    const kunFerietillaegFor = (raekkeId: string): boolean => {
      const index = daterede.findIndex(({ row }) => row.id === raekkeId);
      if (index === -1) return false;
      const naeste = daterede[index + 1];
      return !harDageMedFeriegodtgoerelse(
        options.sag, daterede[index].startDato, naeste === undefined ? undefined : getDayBeforeIso(naeste.startDato),
      );
    };
    return Object.freeze(raekker
      .filter((row) => !isLoenindkomstSatsRowEmpty(row))
      .flatMap((row) => {
        const fund = vurder(row.feriePct, row.id, kunFerietillaegFor(row.id));
        return fund === undefined ? [] : [fund];
      }));
  }

  const fund = vurder(af.feriePct, undefined);
  return fund === undefined ? [] : Object.freeze([fund]);
};

/**
 * Den angivne løns egen feriesats ved «Overenskomst». Satsen måler kun, hvor meget lønnen stiger, så et fund advarer uden at
 * spærre. `undefined`, når de private regler gælder, eller satsen kommer fra listen.
 */
export const resolveAngivetLoenFeriesatsAdvarsel = (
  values: ErstatningsopgoerelseValues,
): Readonly<{ felt: AnyFieldRef; besked: string }> | undefined => {
  if (!erTabtArbejdsfortjenesteSektionAktiv(values) || !erAngivetLoenLoenudviklingRelevant(values)) return undefined;
  const [kilde] = resolveLoenudviklingKilde(values);
  if (kilde?.feriePct === undefined || !erOffentligtLoenreguleret(kilde)) return undefined;
  const besked = kilde.ansaettelsesform === 'Timelønnet'
    ? resolveTimeloennetFeriesatsAdvarsel(kilde, kilde.feriePct)
    : vurderEoFeriesats(kilde.feriePct, 'Ja', true)?.message;
  return besked === undefined ? undefined : { felt: toAnyFieldRef(eoAngivetLoenFields.feriePct.bind()), besked };
};
