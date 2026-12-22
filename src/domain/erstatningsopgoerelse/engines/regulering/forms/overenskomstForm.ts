import { isISODateString } from '../../../../../types/branded';
import type { IsoRange } from '../../../helpers/indtaegtPerioder';
import { amountValueToNumber } from '../../../../../utils/expressionAmount';
import { LOEN_PAA_HELLIGDAGE } from '../../../../../types/loen';
import {
  getReguleringsDatoIntervalForOverenskomst,
  getOffentligOverenskomstTypeById,
} from '../../../../../data/overenskomstRates';
import { hasIndtastetLoenoplysninger } from '../../../../standardLoen/loenoplysningerInput';
import {
  assertUniform,
  resolveOffentligLoenSelection,
  toKildeReguleringsIntervalIso,
} from '../reguleringFormPrimitives';
import { buildOverenskomstSegmentContext } from './overenskomstSegmentContext';
import { buildOffentligOverenskomstSegmenter } from './overenskomstOffentligSegmenter';
import { buildPrivatOverenskomstSegmenter } from './overenskomstPrivatSegmenter';
import { resolveAnvendtFeriesats } from '../../../helpers/loenpakke';
import { harValgtStoreBededagstillaeg } from '../../../../loen/storeBededagstillaeg';
import { erOffentligtLoenreguleret, resolveLoenregelfelter } from '../../../../loen/offentligeYdelserForSag';
import { resolveOffentligReguleringskilde } from '../../../helpers/offentligRegulering';
import type {
  FormKonsoliderContext,
  KildeReguleringsInterval,
  KonsolideretLoenudvikling,
  LoenudviklingAf,
  ReguleringForm,
  ReguleringResultat,
  ResolvedStrategi,
} from '../reguleringForm';

const resolveEffektivEkstraGrundloen = (af: LoenudviklingAf): number => {
  const value = amountValueToNumber(af.offentligLoenEkstraGrundloen);
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
};

const konsolider = (ctx: FormKonsoliderContext): ResolvedStrategi => {
  const {
    active,
    angivetLoen,
    beregnesUdFra,
    loenpakke,
    anvendtReguleringsdato,
    tafRanges,
    kraeverFeriePctVedBeregningsperiode,
    activeMedSynligeSatserOgLoenoplysninger,
  } = ctx;

  assertUniform(active, (af) => af.overenskomstId ?? '', 'overenskomst');
  assertUniform(active, (af) => af.loenPaaHelligdage ?? '', 'loen paa helligdage');
  // En skjult toggle er ikke en beregningsindstilling. Sammenlign derfor kun den effektive værdi, så
  // tidligere skjulte true/false-værdier ikke kan blokere en ellers gyldig lønudvikling.
  assertUniform(active, (af) => harValgtStoreBededagstillaeg(af), 'Store Bededagstillæg');
  assertUniform(active, (af) => af.harAnciennitetstillaegEfterSkadedatoen ?? false, 'anciennitetstillæg');
  assertUniform(
    active,
    (af) => (isISODateString(af.anciennitetstillaegDato) ? af.anciennitetstillaegDato : ''),
    'dato for anciennitetstillæg'
  );
  assertUniform(active, (af) => af.anciennitetstillaegSatsAngivesPer ?? 'Måned', 'satsen angives per');
  assertUniform(
    active,
    (af) => (typeof af.anciennitetstillaegSats?.value === 'number' ? af.anciennitetstillaegSats.value : null),
    'sats for anciennitetstillæg'
  );
  if (!angivetLoen) {
    if (activeMedSynligeSatserOgLoenoplysninger.length > 1) {
      assertUniform(
        activeMedSynligeSatserOgLoenoplysninger,
        (af) => resolveAnvendtFeriesats(af, beregnesUdFra, loenpakke) ?? null,
        'feriepct'
      );
    }
  }

  const offentligTypeForUniform = active[0].overenskomstId
    ? getOffentligOverenskomstTypeById(active[0].overenskomstId)
    : undefined;
  if (offentligTypeForUniform) {
    assertUniform(active, (af) => af.offentligLoenType ?? '', 'offentlig løntype');
    assertUniform(active, (af) => af.offentligLoenTrin ?? null, 'offentlig løntrin');
    assertUniform(active, (af) => af.offentligLoenGruppe ?? null, 'offentlig løngruppe');
    assertUniform(active, resolveEffektivEkstraGrundloen, 'offentlig løn ekstra grundløn');
    // Enheden har kun betydning, når der er et beløb. Uden beløb må en forskellig (skjult) enhed ikke
    // blokere en ellers ensartet lønudvikling – samme princip som Store Bededag-knappen ovenfor.
    assertUniform(
      active,
      (af) => (resolveEffektivEkstraGrundloen(af) > 0 ? af.offentligLoenEkstraGrundloenAngivesPer : null),
      'forhøjet grundløn angives per'
    );
  }

  assertUniform(active, (af) => JSON.stringify(resolveLoenregelfelter(af)), 'offentlige lønregler');

  const label = 'Overenskomst';

  if (!active[0].overenskomstId) {
    throw new Error('Loenudvikling kan ikke beregnes: overenskomst mangler');
  }
  if (kraeverFeriePctVedBeregningsperiode && active.some((af) => !erOffentligtLoenreguleret(af) &&
    af.tillaegAngivesSom !== 'beloeb' && hasIndtastetLoenoplysninger(af.indtaegtsoplysningerTableData ?? []) && resolveAnvendtFeriesats(af, beregnesUdFra, loenpakke) === undefined
  )) {
    throw new Error('Loenudvikling kan ikke beregnes: feriepct mangler');
  }
  const loenPaaHelligdage = active[0].loenPaaHelligdage ?? '';
  const gyldigLoenPaaHelligdage =
    loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.ALMINDELIG
    || loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.SH_UDBETALING
    || loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.INGEN;
  if (!gyldigLoenPaaHelligdage) {
    throw new Error('Loenudvikling kan ikke beregnes: loen paa helligdage er ugyldig');
  }
  const offentligType = getOffentligOverenskomstTypeById(active[0].overenskomstId);
  const offentlig = offentligType
    ? resolveOffentligLoenSelection(active[0], offentligType)
    : null;
  const feriePct = resolveAnvendtFeriesats(active[0], beregnesUdFra, loenpakke) ?? 0;
  const fritvalgPct = typeof active[0].fritvalgPct === 'number' ? active[0].fritvalgPct : 0;
  const shSoPct = typeof active[0].shSoPct === 'number' ? active[0].shSoPct : 0;
  const pensionPct = typeof active[0].pensionPct === 'number' ? active[0].pensionPct : 0;
  return {
    strategi: 'overenskomst',
    label,
    konsolideret: {
      strategi: 'overenskomst',
      label,
      reguleringsdato: anvendtReguleringsdato,
      overenskomstId: active[0].overenskomstId,
      loenPaaHelligdage,
      beregnStoreBededagstillaeg: active[0].beregnStoreBededagstillaeg,
      feriePct,
      fritvalgPct,
      shSoPct,
      pensionPct,
      harAnciennitetstillaegEfterSkadedatoen: active[0].harAnciennitetstillaegEfterSkadedatoen,
      anciennitetstillaegDato: isISODateString(active[0].anciennitetstillaegDato) ? active[0].anciennitetstillaegDato : undefined,
      anciennitetstillaegSatsAngivesPer: active[0].anciennitetstillaegSatsAngivesPer ?? 'Måned',
      anciennitetstillaegSatsValue: active[0].anciennitetstillaegSats?.value,
      offentligLoenEkstraGrundloen: resolveEffektivEkstraGrundloen(active[0]),
      offentligLoenEkstraGrundloenAngivesPer: active[0].offentligLoenEkstraGrundloenAngivesPer,
      offentlig,
      offentligeRegler: anvendtReguleringsdato === undefined
        ? undefined
        : resolveOffentligReguleringskilde(active[0], beregnesUdFra, loenpakke, anvendtReguleringsdato),
      tafRanges,
    },
  };
};

// Overenskomst dækker to fundamentalt forskellige former under ét grundlag: privat pakke-indeks
// og offentlig løntrin. `konsolider` og `coverageInterval` er ægte delte (samme uniformitets-
// kontrakt og dæknings-interval), mens segment-byggeriet dispatches til hver sin selvindeholdte
// bygger baseret på `konsolideret.offentlig` (jf. `overenskomstSegmentContext.ts`).
const byggResultat = (
  konsolideret: KonsolideretLoenudvikling,
  segmentRanges: readonly IsoRange[] = konsolideret.tafRanges
): ReguleringResultat => {
  if (konsolideret.strategi !== 'overenskomst') {
    throw new Error('Loenudvikling kan ikke beregnes: overenskomststrategi mangler');
  }
  const ctx = buildOverenskomstSegmentContext(konsolideret);
  // Satsvalg og pakkeformler bæres på segmenternes reguleringsbevis til alle visninger.
  const segmenter = konsolideret.offentlig
    ? buildOffentligOverenskomstSegmenter(konsolideret, konsolideret.offentlig, ctx, segmentRanges)
    : buildPrivatOverenskomstSegmenter(konsolideret, ctx, segmentRanges);
  return { segmenter };
};

const coverageInterval = (af: LoenudviklingAf): KildeReguleringsInterval | undefined =>
  toKildeReguleringsIntervalIso(getReguleringsDatoIntervalForOverenskomst(af.overenskomstId ?? ''));

export const overenskomstForm: ReguleringForm = {
  id: 'Overenskomst',
  strategi: 'overenskomst',
  konsolider,
  byggResultat,
  coverageInterval,
};
