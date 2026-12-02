import type { ErhvervsevnetabComposedValues, AslAfgoerelseRow } from '../../schemas/formSchemas';
import type { Skadestype } from '../../schemas/formSchemas/enumSchemas';
import type { EetIssue } from './eetTypes';
import {
  EET_EAL_AARSLOEN_MAX_WARNING,
  EET_UNDER_15_WARNING,
  hasEetAslAarsloenMaxWarning,
  hasEetEalAarsloenMaxWarning,
} from './eetFieldWarnings';
import { MISSING_BEREGNINGSDATO_ISSUE } from './eetIssueCatalog';
import type { ISODateString } from '../../types/branded';
import { coerceToISODateString, parseISODate } from '../../types/branded';
import type { YearlyRate } from '../../data/lovbestemteRates';
import { calculateUtcAgeInWholeYears } from '../../utils/dateUtils';
import { amountValueToNumber } from '../../utils/expressionAmount';
import { dedupeIssuesByIdentity } from '../../utils/issueUtils';
import { isoYear } from '../../utils/isoDateHelpers';
import { roundByMethod } from '../../utils/rounding';
import {
  ASL_IDENTICAL_AFGOERELSER_ID,
  hasIdenticalAfgoerelser,
  hasStartedRowMissingEetPct,
  INCOMPLETE_ROW_ISSUE_IDS,
  MISSING_EET_PCT_MESSAGE,
  NON_ENDELIG_AFTER_ENDELIG_WARNING_ID,
  parseCommittedPercent,
  resolveNonEndeligAfterEndeligRows,
  resolveNonEndeligAfterEndeligWarning,
  validatePercentDivisibleBy5,
  validatePercentDivisibleBy5FromValue,
  resolveAslVirkningsdato,
} from './eetAslAfgoerelser';
import { round0, round4 } from '../../utils/roundingShortcuts';
import { SKAERING_2024_07_01 } from './eetSkaeringsdatoer';
import { opregulerMedAkkumuleretReguleringssats } from '../satser/opreguleringsmotorer';
import {
  clampMoneyOreToZero,
  fromKroner,
  subtractMoneyOre,
  toKroner,
} from '../money/money';
import type { EetEalComputation } from './eetCanonicalOutput';
import { resolveStamdataDatoReference } from '../policies/stamdataCalculations';
import {
  SKADELIDTES_AARSLOEN_ASL_LABEL,
  SKADELIDTES_AARSLOEN_EAL_LABEL,
} from '../aslEalAarsloen/aarsloenLabels';

export type { EetEalComputation } from './eetCanonicalOutput';

export type EetEalResolvedEetPct = Readonly<{
  value: number;
  source: 'eal' | 'asl';
  rowId?: string;
}>;

export type EetEalCalculationResult = Readonly<{
  issues: readonly EetIssue[];
  computation: EetEalComputation | null;
}>;

/**
 * EAL-beregningen læser kun fem felter fra erhvervsevnetab-sektionen. Vi udstiller derfor
 * en smal input-type (i stedet for hele `ErhvervsevnetabComposedValues`), så kaldere som
 * forsørgertab ikke tvinges til at konstruere dødvægts-felter (bilagvalg, toggles, køn) blot
 * for at tilfredsstille typen. `ErhvervsevnetabComposedValues` er strukturelt tildelbar til
 * denne Pick, så eksisterende kaldere der sender det fulde objekt er uændrede.
 */
export type EetEalInputValues = Pick<
  ErhvervsevnetabComposedValues,
  'beregningsdato' | 'aslAarsloen' | 'ealAarsloen' | 'ealEetPct' | 'aslAfgoerelser'
>;

/**
 * Forligsgraden, som den skal anvendes på DETTE EAL-krav.
 *
 * `factor` er altid > 0 og < 1: et forlig på 100 % reducerer intet og skal derfor sendes som `null`,
 * så beregningen ikke skriver en forligsblok, der oplyser en reduktion på 0 kr.
 */
export type EetEalForligInput = Readonly<{
  factor: number;
  label: string;
  dato: ISODateString | null;
}>;

type Input = Readonly<{
  erhvervsevnetab: EetEalInputValues;
  skadedato: ISODateString | undefined;
  skadestype?: Skadestype;
  skadelidteFodselsdato: ISODateString | undefined;
  reguleringssats: YearlyRate;
  erhvervsevnetabEalMax: YearlyRate;
  aarsloenAslMax: YearlyRate;
  /**
   * PÅKRÆVET og bevidst uden default: hver kalder skal tage stilling til, om forliget hører til
   * netop dens opgørelse.
   *
   * Kun «EET efter EAL»-fanen sender et forlig. Differencekravets graf og Forsørgertab sender
   * `null`, fordi de aftager det UREDUCEREDE `ealKravOre` og selv anvender forligsgraden på deres
   * eget beløb. Var argumentet optional, kunne et forlig sive ind i differencekravets EAL-krav ved
   * en uopmærksom ændring, og differencekravet ville blive markant for lavt (dobbelt reduktion).
   * Se `eetEalForligSchema` og `eet-snapshot-contract.md` §4.1.
   */
  forlig: EetEalForligInput | null;
}>;

const round500 = (value: number): number => roundByMethod(value / 500, 0, 'halfAwayFromZero') * 500;

const toIssue = (id: string, message: string): EetIssue => ({
  id,
  severity: 'error',
  message,
});

const toWarning = (id: string, message: string): EetIssue => ({
  id,
  severity: 'warning',
  message,
});

/**
 * Beskeden når hverken en EAL-procent eller en afgørelse kan give erhvervsevnetabsprocenten.
 *
 * Nævner BEGGE veje, fordi begge er lovlige udgange, og fanen ikke kan vide hvilken sagen har:
 * erstatningsansvarsloven er udgangspunktet – en sag kan være omfattet af EAL alene – men
 * er sagen også en arbejdsskadesag, er en afgørelse den sædvanlige kilde. Beskeden linker til
 * EAL-feltet, fordi det er den vej, der altid er åben; den anden nævnes i teksten.
 *
 * Den hedder bevidst ikke blot «Erhvervsevnetabsprocent er ikke udfyldt»: det navngiver et begreb frem
 * for et felt og fortæller ikke, at der er to måder at afhjælpe manglen.
 */
export const EAL_AARSLOEN_MISSING_ID = 'eal-aarsloen-missing';
export const EAL_AARSLOEN_MISSING_MESSAGE = 'Årslønnen mangler: angiv årslønnen efter EAL eller efter ASL';

export const EET_PCT_MISSING_MESSAGE =
  'Erhvervsevnetabsprocenten mangler: angiv EET % efter EAL, eller udfyld EET % på en afgørelse';

const calculateAgeInWholeYears = (fodselsdato: ISODateString, skadedato: ISODateString): number | null => {
  const birthDate = parseISODate(fodselsdato);
  const injuryDate = parseISODate(skadedato);
  if (!birthDate || !injuryDate) return null;
  return calculateUtcAgeInWholeYears(birthDate, injuryDate) ?? null;
};

const calculateAldersreduktionPct = (ageAtInjury: number): number => {
  if (!Number.isFinite(ageAtInjury) || ageAtInjury <= 29) return 0;
  const cappedAge = Math.min(ageAtInjury, 69);
  const base = cappedAge - 29;
  const extra = ageAtInjury > 54 ? 2 * (cappedAge - 54) : 0;
  return base + extra;
};


const resolveEetPctFromAslRows = (
  rows: readonly AslAfgoerelseRow[]
): { resolved: EetEalResolvedEetPct | null; issues: EetIssue[] } => {
  const issues: EetIssue[] = [];
  const rowsWithAfgoerelsesdato = rows
    .map((row) => ({ row, afgoerelsesdato: coerceToISODateString(row.afgoerelsesDato) }))
    .filter((entry): entry is { row: AslAfgoerelseRow; afgoerelsesdato: ISODateString } => entry.afgoerelsesdato !== undefined);

  if (rowsWithAfgoerelsesdato.length === 0) {
    return { resolved: null, issues };
  }

  const latestAfgoerelsesdato = rowsWithAfgoerelsesdato.reduce((latest, current) => {
    return current.afgoerelsesdato > latest ? current.afgoerelsesdato : latest;
  }, rowsWithAfgoerelsesdato[0].afgoerelsesdato);

  const sameAfgoerelsesdato = rowsWithAfgoerelsesdato.filter(
    (entry) => entry.afgoerelsesdato === latestAfgoerelsesdato
  );

  const withVirkningsdato = sameAfgoerelsesdato
    .map((entry) => ({ ...entry, virkningsdato: resolveAslVirkningsdato(entry.row) }))
    .filter(
      (entry): entry is { row: AslAfgoerelseRow; afgoerelsesdato: ISODateString; virkningsdato: ISODateString } =>
        entry.virkningsdato !== undefined
    );

  const maxVirkningsdato = withVirkningsdato.length > 0
    ? withVirkningsdato.reduce((latest, current) => {
      return current.virkningsdato > latest ? current.virkningsdato : latest;
    }, withVirkningsdato[0].virkningsdato)
    : null;

  const tiedOnDates =
    maxVirkningsdato === null
      ? sameAfgoerelsesdato
      : withVirkningsdato.filter((entry) => entry.virkningsdato === maxVirkningsdato);

  const endelig = tiedOnDates.filter((entry) => entry.row.afgoerelseType === 'Endelig');
  const delvist = tiedOnDates.filter((entry) => entry.row.afgoerelseType === 'Delvist endelig');
  const selected = endelig[0] ?? delvist[0] ?? tiedOnDates[0];
  if (!selected) return { resolved: null, issues };

  const eetPctDivisibleError = validatePercentDivisibleBy5(selected.row.eetPct, 'EET %');
  if (eetPctDivisibleError) {
    issues.push(toIssue('asl-selected-eet-pct-invalid', eetPctDivisibleError));
    return { resolved: null, issues };
  }

  const parsed = parseCommittedPercent(selected.row.eetPct);
  if (parsed === undefined || parsed === 0) {
    return { resolved: null, issues };
  }

  return {
    resolved: {
      value: parsed,
      source: 'asl',
      rowId: selected.row.id,
    },
    issues,
  };
};

const resolveEetPct = (
  values: EetEalInputValues
): { resolved: EetEalResolvedEetPct | null; issues: EetIssue[] } => {
  const issues: EetIssue[] = [];

  const ealDivisibleError = validatePercentDivisibleBy5FromValue(values.ealEetPct, 'EET %');
  if (ealDivisibleError) {
    issues.push(toIssue('eal-eet-pct-invalid', ealDivisibleError));
    return { resolved: null, issues };
  }

  if (values.ealEetPct !== undefined && values.ealEetPct !== 0) {
    return {
      resolved: {
        value: values.ealEetPct,
        source: 'eal',
      },
      issues,
    };
  }

  const fallback = resolveEetPctFromAslRows(values.aslAfgoerelser ?? []);
  issues.push(...fallback.issues);
  return { resolved: fallback.resolved, issues };
};

const resolveAarsloen = (values: EetEalInputValues): { value: number | null; source: 'eal' | 'asl' | null } => {
  const ealAarsloen = amountValueToNumber(values.ealAarsloen);
  if (typeof ealAarsloen === 'number' && Number.isFinite(ealAarsloen) && ealAarsloen > 0) {
    return { value: ealAarsloen, source: 'eal' };
  }
  const aslAarsloen = amountValueToNumber(values.aslAarsloen);
  if (typeof aslAarsloen === 'number' && Number.isFinite(aslAarsloen) && aslAarsloen > 0) {
    return { value: aslAarsloen, source: 'asl' };
  }
  return { value: null, source: null };
};

const computeEalReguleringsfaktorFromYearlyChain = (
  skadesaar: number,
  beregningsaar: number,
  reguleringssats: YearlyRate
): Readonly<{ reguleringsaar: number[]; manglendeAar: number[]; faktor: number }> => {
  // Den faktiske opregulering (akkumuleret reguleringssats / "tilpasningsprocenten
  // plus to procent") ligger i den fælles motor. Listen af mellemliggende år
  // (reguleringsaar) bevares her, da EAL-beregningen bruger den til visning/evidens.
  const reguleringsaar: number[] = [];
  for (let year = skadesaar + 1; year <= beregningsaar; year += 1) {
    reguleringsaar.push(year);
  }

  const { faktor, manglendeAar } = opregulerMedAkkumuleretReguleringssats(
    { kildeAar: skadesaar, maalAar: beregningsaar },
    reguleringssats
  );

  return { reguleringsaar, manglendeAar: [...manglendeAar], faktor };
};

export const computeEetEalCalculation = (input: Input): EetEalCalculationResult => {
  const issues: EetIssue[] = [];
  const values = input.erhvervsevnetab;

  const beregningsdato = coerceToISODateString(values.beregningsdato);
  const skadedato = input.skadedato;
  const stamdataDatoReference = resolveStamdataDatoReference(input.skadestype);
  const fodselsdato = input.skadelidteFodselsdato;

  const aarsloen = resolveAarsloen(values);
  // Fortegn er et afledt domæneissue. Rækkefølgen er intentionel: et udfyldt
  // ikke-positivt beløb er en konkret fejl; kun undefined er "mangler".
  const ealAarsloenRaw = amountValueToNumber(values.ealAarsloen);
  const aslAarsloenRaw = amountValueToNumber(values.aslAarsloen);
  if (ealAarsloenRaw !== undefined && ealAarsloenRaw <= 0) {
    issues.push(toIssue('eal-aarsloen-zero', `${SKADELIDTES_AARSLOEN_EAL_LABEL} skal være større end 0 kr`));
  } else if (ealAarsloenRaw === undefined && aslAarsloenRaw !== undefined && aslAarsloenRaw <= 0) {
    // ASL-årslønnen er kun en EAL-afhængighed ved fallback. En ugyldig ASL-værdi må derfor ikke blokere
    // EAL-fanen, når brugeren allerede har angivet en positiv EAL-årsløn.
    issues.push(toIssue('aarsloen-zero', `${SKADELIDTES_AARSLOEN_ASL_LABEL} skal være større end 0 kr`));
  } else if (aarsloen.value === null || aarsloen.source === null) {
    // Begge årslønninger kan bære EAL-kravet, og en ren EAL-sag har ingen ASL-årsløn. Beskeden nævner derfor
    // begge veje og fører til EAL-feltet, som EET_PCT_MISSING_MESSAGE.
    issues.push(toIssue(EAL_AARSLOEN_MISSING_ID, EAL_AARSLOEN_MISSING_MESSAGE));
  }

  // Identiske ASL-afgørelser er kun relevante, når EAL-EET-procenten skal findes via ASL-fallbacken.
  // Med en positiv EAL-procent læser denne beregning ikke afgørelsestabellen.
  if ((values.ealEetPct === undefined || values.ealEetPct === 0) && hasIdenticalAfgoerelser(values.aslAfgoerelser ?? [])) {
    issues.push(toIssue(ASL_IDENTICAL_AFGOERELSER_ID, 'Der er angivet to identiske afgørelser med samme afgørelsesdato og virkningsdato'));
  }

  const eetPctResolution = resolveEetPct(values);
  issues.push(...eetPctResolution.issues);
  if (!eetPctResolution.resolved && eetPctResolution.issues.length === 0) {
    // To tilstande efterlader fanen uden en procent, og de kræver hver sit svar.
    //
    // Erstatningsansvarsloven er udgangspunktet her: brugeren angiver procenten specifikt for EAL, og
    // en sag kan være omfattet af EAL alene, hvor det ville være meningsløst at pege på ASL. Derfor
    // hører den generelle mangel ved EAL-feltet.
    //
    // Men er en afgørelsesrække PÅBEGYNDT og mangler blot sin procentcelle, er det ikke et valg om
    // lovsæt – det er en halvfærdig indtastning i ASL-tabellen. Peger fanen dér på EAL-feltet,
    // udfylder brugeren en afvigelse han ikke mente, mens afgørelsen står tilbage uden sin procent, så
    // de tre andre faner blokeres uden at han har rørt dem. De tre faner bruger allerede
    // `missing-eet-pct` med samme ordlyd og med afgørelsens egen celle som fokusmål.
    if (hasStartedRowMissingEetPct(values.aslAfgoerelser ?? [])) {
      issues.push(toIssue(INCOMPLETE_ROW_ISSUE_IDS.missingEetPct, MISSING_EET_PCT_MESSAGE));
    } else {
      issues.push(toIssue('eet-pct-missing', EET_PCT_MISSING_MESSAGE));
    }
  }

  // Fanen valgte sin procent ved en sortering, brugeren ikke kan se, og en midlertidig afgørelse kan
  // vinde over en tidligere endelig. Udvælgelsen er bevidst: EAL kender ikke et
  // midlertidigt erhvervsevnetab, så den seneste ASL-procent gælder uanset type. Men fanen var helt
  // tavs om, at der VAR mere end én afgørelse at vælge imellem, mens Løbende ydelser og
  // Differencekrav advarede i samme sag. Advarslen er kun relevant ved fallbacken – med en udfyldt
  // EAL-procent læser beregningen ikke tabellen.
  if (eetPctResolution.resolved?.source === 'asl') {
    const nonEndeligAfterEndelig = resolveNonEndeligAfterEndeligWarning(
      resolveNonEndeligAfterEndeligRows(values.aslAfgoerelser ?? [])
    );
    if (nonEndeligAfterEndelig !== undefined) {
      issues.push(toWarning(NON_ENDELIG_AFTER_ENDELIG_WARNING_ID, nonEndeligAfterEndelig));
    }
  }

  if (!fodselsdato) {
    issues.push(toIssue('skadelidte-fodselsdato-missing', 'Fødselsdato er ikke udfyldt'));
  }
  if (!beregningsdato) {
    issues.push(MISSING_BEREGNINGSDATO_ISSUE);
  }
  if (!skadedato) {
    issues.push(toIssue('skadedato-missing', `${stamdataDatoReference.label} er ikke udfyldt`));
  }

  const hasBlockingIssues = issues.some((issue) => issue.severity === 'error');
  if (hasBlockingIssues || !aarsloen.value || !aarsloen.source || !eetPctResolution.resolved || !beregningsdato || !skadedato || !fodselsdato) {
    return { issues: dedupeIssuesByIdentity(issues), computation: null };
  }

  const skadesaar = isoYear(skadedato);
  const beregningsaar = isoYear(beregningsdato);

  // Datoorden-værn: beregningsdato bør aldrig ligge før skadedato. Sker det, giver opreguleringskæden
  // faktor 1 (ingen opregulering) – et tvivlsomt, uopreguleret krav. ISO-datoer (YYYY-MM-DD) kan
  // sammenlignes leksikografisk = kronologisk. Ikke-blokerende advarsel.
  // Forsvarskode: beregningsdatoens feltgrænse er skadedatoen, og den røde feltfejl blokerer F4, før motoren
  // kaldes. Ellers kan en omgået feltgrænse give et uopreguleret krav uden et ord.
  if (beregningsdato < skadedato) {
    issues.push(
      toWarning(
        'warn-beregningsdato-foer-skadedato',
        `Beregningsdatoen ligger før ${stamdataDatoReference.labelLower}. Kravet opreguleres ikke – kontrollér datoerne`
      )
    );
  }

  const ealRegulering = computeEalReguleringsfaktorFromYearlyChain(skadesaar, beregningsaar, input.reguleringssats);
  const reguleringsaar = ealRegulering.reguleringsaar;
  const manglendeReguleringsaar = ealRegulering.manglendeAar;
  if (manglendeReguleringsaar.length > 0) {
    issues.push(
      toIssue(
        'reguleringssats-missing',
        `Reguleringssats mangler for år ${manglendeReguleringsaar.join(', ')}`
      )
    );
  }

  // Forsvarskode: beregningsdatoen ligger mellem skadedatoen (tidligst 2005) og sidste år med fuld EET-datadækning
  // (`eetYearBounds`), så maksimum findes altid. Ellers kan et beregningsår uden sats nå beregningen.
  const eetMaks = input.erhvervsevnetabEalMax[beregningsaar];
  if (!Number.isFinite(eetMaks)) {
    issues.push(toIssue('eet-max-missing', `Maksimum for erhvervsevnetab mangler for år ${beregningsaar}`));
  }

  const alderVedSkade = calculateAgeInWholeYears(fodselsdato, skadedato);
  if (alderVedSkade === null) {
    // Samme navneregel som de to øvrige issues i denne funktion; referencen er udledt ovenfor.
    issues.push(toIssue('alder-unresolved', `Alder på ${stamdataDatoReference.tidspunkt} kan ikke beregnes`));
  }

  const blockingIssues = issues.some((issue) => issue.severity === 'error');

  if (values.ealEetPct !== undefined && values.ealEetPct !== 0 && values.ealEetPct < 15) {
    issues.push(toWarning('warn-eal-eet-under-15', EET_UNDER_15_WARNING));
  }

  if (
    (values.ealEetPct === undefined || values.ealEetPct === 0) &&
    eetPctResolution.resolved?.source === 'asl' &&
    eetPctResolution.resolved.value < 15
  ) {
    issues.push(toWarning('warn-asl-eet-under-15', EET_UNDER_15_WARNING));
  }

  const ealAarsloenInput = amountValueToNumber(values.ealAarsloen);
  // Ordlyden ejes af feltadvarslen, så den gule ring på EAL-årslønsfeltet og linjen i «Fejl og
  // advarsler» er ordret den samme besked.
  const maxAarsloenWarningMessage = EET_EAL_AARSLOEN_MAX_WARNING;
  const isSkadeFraJuli2024EllerSenere = skadedato >= SKAERING_2024_07_01;

  if (
    isSkadeFraJuli2024EllerSenere &&
    (ealAarsloenInput === undefined || !Number.isFinite(ealAarsloenInput))
  ) {
    issues.push(
      toWarning(
        'warn-eal-aarsloen-empty-for-2024-07-01',
        'For skader fra 1. juli 2024 og frem beregnes årsløn forskelligt efter EAL og ASL.'
      )
    );
  }

  // Samme to prædikater som feltringen bruger, i samme rækkefølge: en udfyldt EAL-årsløn
  // på maksimum er det konkrete problem; først når feltet er tomt, handler advarslen om ASL-værdien.
  if (hasEetEalAarsloenMaxWarning(values.ealAarsloen, skadedato, input.aarsloenAslMax)) {
    issues.push(toWarning('warn-eal-aarsloen-is-max', maxAarsloenWarningMessage));
  } else if (hasEetAslAarsloenMaxWarning(
    values.aslAarsloen,
    values.ealAarsloen,
    skadedato,
    input.aarsloenAslMax,
  )) {
    issues.push(toWarning('warn-asl-aarsloen-is-max', maxAarsloenWarningMessage));
  }

  if (blockingIssues || !Number.isFinite(eetMaks) || alderVedSkade === null) {
    return { issues: dedupeIssuesByIdentity(issues), computation: null };
  }

  const reguleringsfaktor = ealRegulering.faktor;

  const reguleringsPctRounded4 = round4((reguleringsfaktor - 1) * 100);
  const reguleringsfaktorRounded4 = 1 + reguleringsPctRounded4 / 100;
  const aarsloenOre = fromKroner(aarsloen.value);
  const reguleretAarsloenOre = fromKroner(reguleringsaar.length > 0
    ? round500(aarsloen.value * reguleringsfaktorRounded4)
    : aarsloen.value);

  // De lovbestemte round0-/maksimumgrænser ligger fortsat i kroner. Først derefter bliver
  // beløbene brandet, så MoneyOre-migrationen ikke flytter en eneste afrunding.
  const eetBeregnetOre = fromKroner(round0(
    toKroner(reguleretAarsloenOre) * 10 * (eetPctResolution.resolved.value / 100)
  ));
  const eetMaksOre = fromKroner(eetMaks);
  const eetReduceretTilMaks = eetBeregnetOre > eetMaksOre;
  const eetAnvendtOre = eetReduceretTilMaks ? eetMaksOre : eetBeregnetOre;

  const alderVedSkadeCapped = Math.min(alderVedSkade, 69);
  const aldersreduktionPct = calculateAldersreduktionPct(alderVedSkade);
  const aldersreduktionBeloebOre = fromKroner(round0(
    toKroner(eetAnvendtOre) * (aldersreduktionPct / 100)
  ));
  const ealKravOre = clampMoneyOreToZero(
    subtractMoneyOre(eetAnvendtOre, aldersreduktionBeloebOre)
  );

  // Forligsreduktionen afrundes til hele KRONER (round0) som differencekravets egen forligsreduktion,
  // så de to flader bruger samme afrundingsregel på samme slags størrelse. Grundlaget er derimod
  // forskelligt med vilje: her det rene EAL-krav, dér beløbet efter alle fire ASL-fradrag.
  const forlig: EetEalComputation['forlig'] = input.forlig === null
    ? null
    : {
      label: input.forlig.label,
      dato: input.forlig.dato,
      ealKravEfterForligOre: fromKroner(round0(toKroner(ealKravOre) * input.forlig.factor)),
    };

  const computation: EetEalComputation = {
    beregningsdato,
    skadedato,
    // Skadestypen følger med ud, så skærm og dokument kan navngive datoen ens.
    skadestype: input.skadestype,
    fodselsdato,
    skadesaar,
    beregningsaar,
    aarsloenOre,
    aarsloenSource: aarsloen.source,
    reguleringsaar,
    reguleringsPctRounded4,
    reguleretAarsloenOre,
    eetPct: eetPctResolution.resolved.value,
    eetPctSource: eetPctResolution.resolved.source,
    kapitaliseringsfaktor: 10,
    eetBeregnetOre,
    eetMaksOre,
    eetAnvendtOre,
    eetReduceretTilMaks,
    alderVedSkade,
    alderVedSkadeCapped,
    aldersreduktionPct,
    aldersreduktionBeloebOre,
    ealKravOre,
    forlig,
  };

  return {
    issues: dedupeIssuesByIdentity(issues),
    computation,
  };
};

export { buildAldersreduktionEtiket } from './eetAldersreduktionFormel';
