import type { LoenindkomstAnsaettelsesforhold, StamdataValues } from '../../../schemas/formSchemas';
import type { TafCalculationValues } from './tafCalculationInput';
import { isISODateString, type ISODateString } from '../../../types/branded';
import { amountValueToNumber } from '../../../utils/expressionAmount';
import { formatAsAmount, isSingularCount } from '../../../utils/formatUtils';
import { parsePercentPointString } from '../../../utils/numberParsing';
import {
  calculateStandardLoenDerivedFromAmounts,
  type StandardLoenProjectedAmounts,
  type StandardLoenSatserInput,
} from '../../aarsloen/standardLoenRowCalculations';
import { buildIncomeForBeregningsperiode, ansaettelsesforholdNavne, resolveAnsaettelsesforholdNavn, type IncomeEmployerAmount, type IncomePeriodResult } from '../helpers/indtaegtPerioder';
import { resolveOffentligeSatserPaaDato, buildLoenindkomstRateSegments, resolveAutoStoreBededagPct } from '../helpers/loenindkomstSatser';
import {
  konstantLoenpakke,
  resolveAnvendtFeriesats,
  anvendtFeriesats,
  resolveLoenpakkeFordeling,
} from '../helpers/loenpakke';
import type { Loenpakke } from '../../loen/ferieydelse';
import { resolveStandardLoenColumnLabel } from '../../aarsloen/standardLoenTableColumns';
import { calculateTafAntalMaanederPraecis, calculateTafArbejdsdageBreakdown } from '../engines/tafCalculations';
import { sumMaanedsbroekForInterval } from '../../dates/maanedsbroek';
import { TAF_ARBEJDSDAG_TIL_MAANED_FAKTOR, TAF_BEREGNES_SOM, type TafBeregningsenhed } from '../helpers/tafBeregningsenhed';
import { getAngivetLoenBaseretPaa, resolveAngivetMaanedsloen } from '../helpers/angivetLoenHelpers';
import { formatDocumentMaanederTrimmed } from '../../../utils/documentMaanederFormatting';
import type { Calculable, IndkomstSkadestidspunktModel } from '../shared/eoTypes';
import type { MoneyOre } from '../../money/money';
import {
  addMoneyOre,
  clampMoneyOreToZero,
  fromKroner,
  roundKroner,
  subtractMoneyOre,
  sumMoneyOre,
  toKroner,
  zeroMoneyOre,
} from '../../money/money';
import { asCalculable } from '../shared/eoTypes';
import { formatPercentFixed2, resolveAnvendtReguleringsdato } from '../helpers/eoSharedUtils';
import { formatISOToDanish as formatDateShort } from '../../../utils/dateFormatting';
import { ferieYdelseNavn } from '../../loen/feriePctYdelse';
import { beregnKlLoenpakke, type Loenpakkelinje } from '../../loen/kl/klLoenpakke';
import { erOffentligtLoenreguleret } from '../../loen/offentligeYdelserForSag';

const notCalculable = <T>(reason: string): Calculable<T> => ({ status: 'not_calculable', reason });
const notCalculableMoney = (reason: string): Calculable<MoneyOre> => notCalculable<MoneyOre>(reason);
// Pct-point-parsing via den kanoniske parser (dansk locale, ingen lossy /100*100-round-trip).
// Bevarer den oprindelige fallback: tom/undefined -> undefined; ikke-parsbar streng -> 0.
const parsePctPoint = (value: string | number | undefined): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') return parsePercentPointString(value) ?? 0;
  return undefined;
};

// Beregningsperiode-indkomsten opgøres for hele perioden med de satser, der gælder på reguleringsdatoen
// (bevidst valg), ikke med periodens historiske satser. Både visningen af
// «Indtægt før skadedatoen» og lønudviklingens grundløn bruger denne ene funktion, så de ikke kan afvige.
//
// `loenpakke` er et udtrykkeligt argument: beregningsperioden ligger før skaden og har ingen tilstand. Grundlønnen
// beregnes derfor én gang for hver lønpakke, opgørelsen bruger, af samme løn.
const resolveReguleringsdatoFor = (
  values: TafCalculationValues,
  af: LoenindkomstAnsaettelsesforhold,
  skadedato: ISODateString | null,
): ISODateString | undefined => resolveAnvendtReguleringsdato({
  beregnesUdFra: values.beregnesUdFra,
  angivetLoenMetodeOpreguleresFraDato: undefined,
  saerligFraDatoRegulering: isISODateString(af.saerligFraDatoRegulering) ? af.saerligFraDatoRegulering : undefined,
  beregningsperiodeTil: values.tafBeregningsperiodeTil,
  skadedato: skadedato ?? undefined,
});

export const resolveBeregningsperiodeEmployerAtReguleringsdato = (
  values: TafCalculationValues,
  af: LoenindkomstAnsaettelsesforhold,
  entry: IncomeEmployerAmount,
  skadedato: ISODateString | null,
  loenpakke: Loenpakke
) => {
  const anvendtReguleringsdato = resolveReguleringsdatoFor(values, af, skadedato);
  const mode = af.tillaegAngivesSom;
  const satser = (() => {
    const baseSatser = {
      feriePct: resolveAnvendtFeriesats(af, values.beregnesUdFra, loenpakke),
      fritvalgPct: af.fritvalgPct,
      shSoPct: af.shSoPct,
      storeBededagPct: af.storeBededagPct,
      pensionPct: af.pensionPct,
    };
    // Beløb-tilstand: satser bruges aldrig (kernen ignorerer dem), og 'Manuelt angivet'
    // procent-grenen skal ikke kunne køre. Returnér base uændret.
    if (mode === 'beloeb') return baseSatser;
    if (erOffentligtLoenreguleret(af)) {
      const dato = anvendtReguleringsdato ?? values.tafBeregningsperiodeTil;
      const satser = dato && resolveOffentligeSatserPaaDato(af, values.beregnesUdFra, loenpakke, dato);
      // Satskontrollen spærrer beregningen, når en sats mangler på datoen (`offentligeSatsmangler.ts`).
      if (!satser) throw new Error('Indkomsten før skaden kan ikke beregnes: en sats mangler');
      return satser;
    }
    if (!anvendtReguleringsdato) return baseSatser;
    if (af.loenudviklingBeregningsgrundlag === 'Manuelt angivet') {
      const manualRows = af.loenudviklingManuelTableData ?? [];
      // Basisrækken (række 0) repræsenterer satserne pr. reguleringsdatoen og indgår derfor også.
      const datedRow = manualRows
        .filter((row) => {
          return Boolean(row.dato && row.dato <= anvendtReguleringsdato);
        })
        .sort((left, right) => {
          return (left.dato ?? '').localeCompare(right.dato ?? '');
        })
        .at(-1);
      return {
        feriePct: anvendtFeriesats(af, values.beregnesUdFra, parsePctPoint(datedRow?.feriepenge) ?? af.feriePct, loenpakke),
        fritvalgPct: parsePctPoint(datedRow?.fritvalg) ?? af.fritvalgPct,
        shSoPct: parsePctPoint(datedRow?.shSoSats) ?? af.shSoPct,
        storeBededagPct: resolveAutoStoreBededagPct(af, anvendtReguleringsdato),
        pensionPct: parsePctPoint(datedRow?.agPension) ?? af.pensionPct,
      };
    }
    const satssegment = buildLoenindkomstRateSegments({
      ansaettelsesforhold: af,
      beregnesUdFra: values.beregnesUdFra,
      loenpakker: konstantLoenpakke(loenpakke),
      skadedato: skadedato ?? undefined,
      fra: anvendtReguleringsdato,
      til: anvendtReguleringsdato,
    })?.[0];
    return satssegment?.satser ?? baseSatser;
  })();
  return { satser, breakdown: recalculateBeregningsperiodeBreakdown(entry.breakdown, satser, mode) };
};

const recalculateBeregningsperiodeBreakdown = (
  breakdown: IncomeEmployerAmount['breakdown'],
  satser: StandardLoenSatserInput,
  mode: LoenindkomstAnsaettelsesforhold['tillaegAngivesSom'],
) => calculateStandardLoenDerivedFromAmounts(
    {
      loen: breakdown.loenPlusLoen2,
      loen2: 0,
      ikkePensionsgivende: breakdown.loenPlusLoen2PlusIkkePensLoen - breakdown.loenPlusLoen2,
      atp: breakdown.atp,
      // I Beløb-tilstand er tillæggene de allerede periodiserede, indtastede beløb;
      // de genberegnes ikke fra satser (mode='beloeb' læser disse, ikke satserne).
      fpFvShSoBeloeb: breakdown.fpFvShSo,
      pensionBeloeb: breakdown.pension,
    },
    {
      feriePct: satser.feriePct,
      fritvalgPct: satser.fritvalgPct,
      shSoPct: satser.shSoPct,
      storeBededagPct: satser.storeBededagPct,
      pensionPct: satser.pensionPct,
      offentligeYdelser: satser.offentligeYdelser,
    },
    mode
);

type OffentligeBeloeb = Readonly<{
  oevrige: readonly Readonly<{ betegnelse: string; pct: number; beloebOre: MoneyOre }>[];
  pensionOre: MoneyOre;
}>;

/**
 * De offentlige ydelser i opgørelsen. Hver ydelse afrundes for sig, så linjerne kan lægges sammen til arbejdsstedets sum.
 * Den del af pensionen, der er udbetalt som løn, står sammen med de øvrige ydelser, som i lønrækkerne.
 */
const beregnOffentligeBeloeb = (
  breakdown: IncomeEmployerAmount['breakdown'],
  satser: StandardLoenSatserInput,
): OffentligeBeloeb | null => {
  if (satser.offentligeYdelser === undefined) return null;
  const { linjer } = beregnKlLoenpakke({
    pensionsgivende: breakdown.loenPlusLoen2,
    ikkePensionsgivende: breakdown.loenPlusLoen2PlusIkkePensLoen - breakdown.loenPlusLoen2,
  }, satser.offentligeYdelser);
  const erPension = ({ art }: Loenpakkelinje): boolean => art === 'pension' || art === 'pensionAfArbejdstidstillaeg';
  const udbetaltPct = satser.offentligeYdelser.reduce(
    (sum, ydelse) => sum + (ydelse.art === 'pension' ? ydelse.udbetalesSomLoenPct : 0), 0);
  const udbetaltOre = fromKroner(roundKroner((breakdown.loenPlusLoen2 * udbetaltPct) / 100));
  return {
    oevrige: [
      ...(udbetaltPct === 0 ? [] : [{ betegnelse: 'Fritvalg udbetalt som løn', pct: udbetaltPct, beloebOre: udbetaltOre }]),
      ...linjer.filter((linje) => !erPension(linje) && linje.pct !== 0)
        .map(({ betegnelse, pct, beloeb }) => ({ betegnelse, pct, beloebOre: fromKroner(beloeb) })),
    ],
    pensionOre: subtractMoneyOre(sumMoneyOre(linjer.filter(erPension).map(({ beloeb }) => fromKroner(beloeb))), udbetaltOre),
  };
};

const scaleProjectedAmounts = (amounts: StandardLoenProjectedAmounts, faktor: number): StandardLoenProjectedAmounts => ({
  grundloen: amounts.grundloen * faktor,
  tillaeg: amounts.tillaeg * faktor,
  ikkePensionsgivende: amounts.ikkePensionsgivende * faktor,
  atp: amounts.atp * faktor,
  loenPlusLoen2: amounts.loenPlusLoen2 * faktor,
  loenPlusLoen2PlusIkkePensLoen: amounts.loenPlusLoen2PlusIkkePensLoen * faktor,
  fpFvShSo: amounts.fpFvShSo * faktor,
  pension: amounts.pension * faktor,
  samlet: amounts.samlet * faktor,
});

type IndkomstSkadestidspunktOptions = Readonly<{
  incomeForBeregningsperiode?: IncomePeriodResult | null;
  projectIncomeDays?: (id: string, project: (amounts: StandardLoenProjectedAmounts) => StandardLoenProjectedAmounts) => void;
}>;

const harUkendtFeriegodtgoerelse = (values: TafCalculationValues, { skadedato }: StamdataValues): boolean =>
  values.beregnesUdFra === 'Beregningsperiode' && (values.loenindkomstAnsaettelsesforhold ?? []).some((af) => {
    if (af.tillaegAngivesSom === 'beloeb' || !erOffentligtLoenreguleret(af)) return false;
    const dato = resolveReguleringsdatoFor(values, af, isISODateString(skadedato) ? skadedato : null) ?? values.tafBeregningsperiodeTil;
    return dato !== undefined && resolveOffentligeSatserPaaDato(af, values.beregnesUdFra, 'feriegodtgoerelse', dato) === null;
  });

/**
 * Indkomsten før skaden med den lønpakke, opgørelsen bruger. Har opgørelsen både fuld og delvis uarbejdsdygtighed, og er
 * lønnen forskellig i de to, bærer modellen begge (`vedDelvisUarbejdsdygtighed`). Er hele opgørelsen delvist
 * uarbejdsdygtig, og ville lønnen være en anden med feriegodtgørelse, siger `kunMedFerietillaeg` det.
 */
export const buildIndkomstSkadestidspunkt = (
  values: TafCalculationValues,
  stamdataValues: StamdataValues,
  tafBeregningsenhed: TafBeregningsenhed,
  options?: IndkomstSkadestidspunktOptions
): IndkomstSkadestidspunktModel => {
  const loenpakker = resolveLoenpakkeFordeling(values);
  const model = buildIndkomstForLoenpakke(values, stamdataValues, tafBeregningsenhed, loenpakker.standard, options);
  const harBegge = loenpakker.ferietillaegPerioder.length > 0;
  if (!harBegge && loenpakker.standard === 'feriegodtgoerelse') return model;
  // Er hele opgørelsen delvist uarbejdsdygtig, bruges feriegodtgørelsen kun til at sige, at lønnen ville være en anden.
  // Kan den ikke beregnes endnu, er lønpakkerne forskellige, og beregningen behøver den ikke.
  if (!harBegge && harUkendtFeriegodtgoerelse(values, stamdataValues)) return { ...model, kunMedFerietillaeg: true };
  const anden = buildIndkomstForLoenpakke(
    values, stamdataValues, tafBeregningsenhed, harBegge ? 'ferietillaeg' : 'feriegodtgoerelse',
    { incomeForBeregningsperiode: options?.incomeForBeregningsperiode }
  );
  const loenErForskellig = model.maanedsloen.status === 'ok' && anden.maanedsloen.status === 'ok'
    && model.maanedsloen.value !== anden.maanedsloen.value;
  if (!loenErForskellig) return model;
  return harBegge ? { ...model, vedDelvisUarbejdsdygtighed: anden } : { ...model, kunMedFerietillaeg: true };
};

const buildIndkomstForLoenpakke = (
  values: TafCalculationValues,
  stamdataValues: StamdataValues,
  tafBeregningsenhed: TafBeregningsenhed,
  loenpakke: Loenpakke,
  options?: IndkomstSkadestidspunktOptions
): IndkomstSkadestidspunktModel => {
  const beregnesUdFra = values.beregnesUdFra;
  const loenBaseretPaa = getAngivetLoenBaseretPaa(values)?.trim() ?? '';
  const skadedato = isISODateString(stamdataValues.skadedato) ? stamdataValues.skadedato : null;

  const tafBeregningsperiodeFra = values.tafBeregningsperiodeFra;
  const tafBeregningsperiodeTil = values.tafBeregningsperiodeTil;
  const periodeTilBeregning =
    tafBeregningsperiodeFra && tafBeregningsperiodeTil
      ? { fra: tafBeregningsperiodeFra, til: tafBeregningsperiodeTil }
      : null;

  const ansaettelser = values.loenindkomstAnsaettelsesforhold ?? [];
  const ansaettelserNavne: string[] = [];

  const arbejdssteder: Array<IndkomstSkadestidspunktModel['arbejdssteder'][number]> = [];
  let offentligeYdelser: Array<IndkomstSkadestidspunktModel['offentligeYdelser'][number]> = [];
  let offentligeYdelserTotalOre: MoneyOre = zeroMoneyOre();
  let samletBeregningsgrundlagOre: MoneyOre | null = null;
  let totalBreakdown: IndkomstSkadestidspunktModel['totalBreakdown'] = null;
  let arbejdsdage: number | null = null;
  let maaneder: number | null = null;
  let maanedsloen: Calculable<MoneyOre> = notCalculableMoney('Ikke angivet');
  let dagsloen: Calculable<MoneyOre> = notCalculableMoney('Ikke angivet');
  let beregningsperiodeLabel: string | null = null;
  let beregningsgrundlagMellemregningLabel: string | null = null;
  let beregningsgrundlagMellemregningResultat: string | null = null;

  if (beregnesUdFra === 'Beregningsperiode') {
    if (periodeTilBeregning) {
      const fraText = formatDateShort(periodeTilBeregning.fra);
      const tilText = formatDateShort(periodeTilBeregning.til);
      if (fraText && tilText) {
        beregningsperiodeLabel = `Opgøres på baggrund af indkomsten i perioden ${fraText} - ${tilText}.`;
      }
    }

    if (periodeTilBeregning) {
      // Satserne genberegnes på reguleringsdatoen nedenfor (resolveBeregningsperiodeEmployerAtReguleringsdato),
      // så skadedato sendes ikke med her.
      const incomeForBeregningsperiode =
        options?.incomeForBeregningsperiode
        ?? buildIncomeForBeregningsperiode(values, periodeTilBeregning);
      const sums = { loenPlusLoen2: 0, loenPlusLoen2PlusIkkePensLoen: 0, fpFvShSo: 0, pension: 0, atp: 0, samlet: 0 };

      for (const entry of incomeForBeregningsperiode.employers) {
        const af = ansaettelser[entry.index];
        if (!af) continue;
        const { satser, breakdown: recalculatedBreakdown } =
          resolveBeregningsperiodeEmployerAtReguleringsdato(values, af, entry, skadedato, loenpakke);
        const mode = af.tillaegAngivesSom;
        // Dagsgrundlaget skal bruge samme reguleringsdato og satser som det samlede arbejdssted.
        // Lønnen for feriedage er taget ud af hele perioden, ikke af bestemte dage; hver dag bærer derfor sin andel.
        const restandel = 1 - (entry.loenUnderFerie?.andel ?? 0);
        options?.projectIncomeDays?.(entry.id, (dagensAmounts) => {
          const amounts = scaleProjectedAmounts(dagensAmounts, restandel);
          return { ...amounts, ...recalculateBeregningsperiodeBreakdown(amounts, satser, mode) };
        });
        const feriePct = parsePctPoint(satser.feriePct);
        const fritvalgPct = parsePctPoint(satser.fritvalgPct);
        const shSoPct = parsePctPoint(satser.shSoPct);
        const storeBededagPct = parsePctPoint(satser.storeBededagPct);
        const pensionPct = parsePctPoint(satser.pensionPct);
        // Beløb-tilstand: labels må ikke påstå procentsatser, da tillæggene er indtastede beløb.
        const pctParts: string[] = [];
        const offentligeBeloeb = mode === 'beloeb' ? null : beregnOffentligeBeloeb(entry.breakdown, satser);
        if (offentligeBeloeb !== null) {
          pctParts.push(...offentligeBeloeb.oevrige.map(({ betegnelse, pct }) => `${betegnelse} (${formatPercentFixed2(pct)})`));
        } else if (mode !== 'beloeb') {
          // En PROCENTSATS navngives med den konkrete ydelse, den er – ferietillæg under 12 %, ellers
          // feriegodtgørelse – ikke med fællesbetegnelsen «Feriepenge» (`feriepenge-begreber-contract.md` §2d).
          if (feriePct && feriePct !== 0) pctParts.push(`${ferieYdelseNavn(feriePct)} (${formatPercentFixed2(feriePct)})`);
          if (fritvalgPct && fritvalgPct !== 0) pctParts.push(`Fritvalg (${formatPercentFixed2(fritvalgPct)})`);
          if (shSoPct && shSoPct !== 0) pctParts.push(`SH/SO (${formatPercentFixed2(shSoPct)})`);
          if (storeBededagPct && storeBededagPct !== 0) {
            pctParts.push(`Store Bededagstillæg (${formatPercentFixed2(storeBededagPct)})`);
          }
        }
        const loenFoerFradragOre = fromKroner(roundKroner(
          entry.loenUnderFerie?.loenFoerFradrag ?? entry.breakdown.loenPlusLoen2PlusIkkePensLoen
        ));
        const loenUnderFerie = entry.loenUnderFerie && entry.loenUnderFerie.feriedage > 0
          ? {
            feriedage: entry.loenUnderFerie.feriedage,
            loenFoerFradragOre,
            fradragOre: fromKroner(roundKroner(entry.loenUnderFerie.loenFoerFradrag * entry.loenUnderFerie.andel)),
          }
          : null;
        // Et indtastet beløb, der er nedsat for ferien, skal kunne skelnes fra lønsedlens. Tillæg og pension i procent
        // er regnet af lønnen efter fradraget og siger det selv.
        const indtastetSuffiks = loenUnderFerie ? ' (uden feriedage)' : '';
        const beloebSuffiks = mode === 'beloeb' ? indtastetSuffiks : '';
        const fpLabel = `${pctParts.length > 0 ? pctParts.join(' + ') : 'Feriepenge m.v.'}${beloebSuffiks}`;
        const pensionLabel = mode !== 'beloeb' && pensionPct && pensionPct !== 0
          ? `Arbejdsgivers pensionsbidrag (${formatPercentFixed2(pensionPct)} af ${offentligeBeloeb === null ? 'løn + tillæg' : 'pensionsgivende løn'})`
          : `Arbejdsgivers pensionsbidrag${beloebSuffiks}`;
        // Kolonnens eget navn, så linjen kan genkendes i bilagets tabel og på skærmen.
        const atpLabel = `${resolveStandardLoenColumnLabel('col5')}${indtastetSuffiks}`;
        const navn = resolveAnsaettelsesforholdNavn(af.navnPaaArbejdssted, entry.index, ansaettelsesforholdNavne(ansaettelser));

        sums.loenPlusLoen2 += entry.breakdown.loenPlusLoen2;
        sums.loenPlusLoen2PlusIkkePensLoen += entry.breakdown.loenPlusLoen2PlusIkkePensLoen;
        sums.fpFvShSo += recalculatedBreakdown.fpFvShSo;
        sums.pension += recalculatedBreakdown.pension;
        sums.atp += entry.breakdown.atp;
        sums.samlet += recalculatedBreakdown.samlet;

        // "I alt:" skal kunne efterregnes fra de viste komponentlinjer. Summér derfor de
        // AFRUNDEDE komponent-ører (samme værdier som vises), i stedet for at runde den præcise
        // sum én gang – ellers kan Σ(viste linjer) afvige fra "I alt:" med nogle få øre.
        // Med løn under ferie vises både lønnen og fradraget, og den nedsatte løn er forskellen mellem de to.
        const loenPlusLoen2PlusIkkePensLoenOre =
          subtractMoneyOre(loenFoerFradragOre, loenUnderFerie?.fradragOre ?? zeroMoneyOre());
        const fpFvShSoOre = offentligeBeloeb === null
          ? fromKroner(roundKroner(recalculatedBreakdown.fpFvShSo))
          : sumMoneyOre(offentligeBeloeb.oevrige.map(({ beloebOre }) => beloebOre));
        const pensionOre = offentligeBeloeb?.pensionOre ?? fromKroner(roundKroner(recalculatedBreakdown.pension));
        const atpOre = fromKroner(roundKroner(entry.breakdown.atp));
        arbejdssteder.push({
          navn,
          fpLabel,
          pensionLabel,
          atpLabel,
          loenUnderFerie,
          breakdown: {
            loenPlusLoen2Ore: fromKroner(roundKroner(entry.breakdown.loenPlusLoen2)),
            loenPlusLoen2PlusIkkePensLoenOre,
            fpFvShSoOre,
            pensionOre,
            atpOre,
            samletOre: clampMoneyOreToZero(sumMoneyOre([
              loenPlusLoen2PlusIkkePensLoenOre,
              fpFvShSoOre,
              pensionOre,
              atpOre,
            ])),
          },
        });
      }

      for (const arbejdssted of arbejdssteder) {
        if (arbejdssted.navn !== '' && !ansaettelserNavne.includes(arbejdssted.navn)) {
          ansaettelserNavne.push(arbejdssted.navn);
        }
      }

      if (arbejdssteder.length > 0) {
        totalBreakdown = {
          loenPlusLoen2Ore: fromKroner(roundKroner(sums.loenPlusLoen2)),
          loenPlusLoen2PlusIkkePensLoenOre: fromKroner(roundKroner(sums.loenPlusLoen2PlusIkkePensLoen)),
          fpFvShSoOre: fromKroner(roundKroner(sums.fpFvShSo)),
          pensionOre: fromKroner(roundKroner(sums.pension)),
          atpOre: fromKroner(roundKroner(sums.atp)),
          // Samlet beregningsgrundlag summerer de allerede-afrundede arbejdssted-totaler, så
          // "Månedsindkomst: (A + B + …) / N" er efterregnelig fra de viste arbejdssted-"I alt:"-beløb.
          samletOre: clampMoneyOreToZero(
            sumMoneyOre(arbejdssteder.map((arbejdssted) => arbejdssted.breakdown.samletOre))
          ),
        };
      }

      offentligeYdelser = incomeForBeregningsperiode.benefits
        .map((benefit) => ({
          label: benefit.label,
          amountOre: clampMoneyOreToZero(fromKroner(roundKroner(benefit.amount))),
        }))
        .filter((benefit) => benefit.amountOre > 0);
      offentligeYdelserTotalOre = sumMoneyOre(
        offentligeYdelser.map((benefit) => benefit.amountOre)
      );
    }
    const samletLoenOre = totalBreakdown?.samletOre ?? zeroMoneyOre();
    samletBeregningsgrundlagOre = clampMoneyOreToZero(
      addMoneyOre(samletLoenOre, offentligeYdelserTotalOre)
    );

    const oevrigeFravaersdage =
      values.oevrigtFravaerUdenLoen === 'Ja' && typeof values.oevrigeFravaersdage === 'number'
        ? values.oevrigeFravaersdage
        : 0;
    if (periodeTilBeregning) {
      const formatDaNumber = (value: number): string => formatAsAmount(value, 0);
      const formatMaaneder = formatDocumentMaanederTrimmed;
      const dagOrd = (value: number, singular: string, plural: string): string => (isSingularCount(value) ? singular : plural);

      const maanederResult = calculateTafAntalMaanederPraecis(
        periodeTilBeregning.fra,
        periodeTilBeregning.til,
        oevrigeFravaersdage
      );
      maaneder = maanederResult;
      if (maanederResult && samletBeregningsgrundlagOre && samletBeregningsgrundlagOre > 0) {
        const base = toKroner(samletBeregningsgrundlagOre) / maanederResult;
        maanedsloen = asCalculable(fromKroner(roundKroner(base)));
      }

      if (tafBeregningsenhed === TAF_BEREGNES_SOM.MAANEDER && maanederResult !== null) {
        const oevrigeFravaersdageValue = oevrigeFravaersdage;
        // Samme "antal måneder ud fra dage"-princip som beregningsgrundlaget; brug den kanoniske
        // motor-helper i stedet for en lokal dag-for-dag-løkke (ingen materialiseret dag-Set, og
        // ingen anden implementering at drive fra).
        const totalMaaneder = sumMaanedsbroekForInterval(periodeTilBeregning.fra, periodeTilBeregning.til);
        const fravaerMaaneder = oevrigeFravaersdageValue * TAF_ARBEJDSDAG_TIL_MAANED_FAKTOR;
        const maanederEfterFradrag = Math.max(0, totalMaaneder - fravaerMaaneder);
        if (oevrigeFravaersdageValue === 0) {
          const maanedsOrd = dagOrd(totalMaaneder, 'måned', 'måneder');
          beregningsgrundlagMellemregningLabel = `I perioden var der ${formatMaaneder(totalMaaneder)} ${maanedsOrd}.`;
          beregningsgrundlagMellemregningResultat = null;
        } else {
          const fravaerBeskrivelse =
            values.oevrigtFravaerUdenLoen === 'Ja'
              ? values.oevrigeFravaersdageBeskrivelse?.trim()
              : '';
          const fravaersdagOrd = dagOrd(oevrigeFravaersdageValue, 'fraværsdag', 'fraværsdage');
          const fravaerLabelTekst = fravaerBeskrivelse && fravaerBeskrivelse !== ''
            ? `${fravaersdagOrd} pga. ${fravaerBeskrivelse}`
            : fravaersdagOrd;
          const fravaerLabel = `${formatDaNumber(oevrigeFravaersdageValue)} ${fravaerLabelTekst} uden løn x 4,8 % måned`;
          beregningsgrundlagMellemregningLabel =
            `I perioden var der ${formatMaaneder(totalMaaneder)} - ${formatMaaneder(fravaerMaaneder)} måneder (${fravaerLabel}) =`;
          beregningsgrundlagMellemregningResultat = `${formatMaaneder(maanederEfterFradrag)} måneder`;
        }
      }

      const loseFeriedage = typeof values.uspecificeredeFerieFridage === 'number' ? values.uspecificeredeFerieFridage : 0;
      const arbejdsdageBreakdown = calculateTafArbejdsdageBreakdown(
        periodeTilBeregning.fra,
        periodeTilBeregning.til,
        values.fravaerPerioder ?? [],
        loseFeriedage,
        { kind: 'beregningsgrundlag', oevrigeFravaersdage }
      );
      if (arbejdsdageBreakdown) {
        arbejdsdage = Math.max(0, arbejdsdageBreakdown.tafDage);
        if (
          arbejdsdage > 0 &&
          samletBeregningsgrundlagOre &&
          samletBeregningsgrundlagOre > 0 &&
          tafBeregningsenhed === TAF_BEREGNES_SOM.ARBEJDSDAGE
        ) {
          const base = toKroner(samletBeregningsgrundlagOre) / arbejdsdage;
          dagsloen = asCalculable(fromKroner(roundKroner(base)));
        }

        if (tafBeregningsenhed === TAF_BEREGNES_SOM.ARBEJDSDAGE) {
          const samletFeriedage = arbejdsdageBreakdown.feriedage + arbejdsdageBreakdown.loseFeriedage;
          const basePart = `${formatDaNumber(arbejdsdageBreakdown.arbejdsdage)} ${dagOrd(arbejdsdageBreakdown.arbejdsdage, 'hverdag', 'hverdage')}`;
          const fradragComponents: Array<{ value: number; label: string }> = [
            { value: arbejdsdageBreakdown.shDage, label: dagOrd(arbejdsdageBreakdown.shDage, 'SH-dag', 'SH-dage') },
            { value: samletFeriedage, label: dagOrd(samletFeriedage, 'ferie-/feriefridag', 'ferie-/feriefridage') },
            { value: arbejdsdageBreakdown.oevrigeFravaersdage, label: dagOrd(arbejdsdageBreakdown.oevrigeFravaersdage, 'øvrig fraværsdag', 'øvrige fraværsdage') },
          ];
          const fradragParts = fradragComponents
            .filter((component) => component.value > 0)
            .map((component) => `${formatDaNumber(component.value)} ${component.label}`);
          beregningsgrundlagMellemregningLabel = fradragParts.length > 0
            ? `I perioden var der ${basePart} - ${fradragParts.join(' - ')} =`
            : 'I perioden var der';
          beregningsgrundlagMellemregningResultat = `${formatDaNumber(arbejdsdage)} ${dagOrd(arbejdsdage, 'arbejdsdag', 'arbejdsdage')}`;
        }
      }
    }
  } else if (beregnesUdFra === 'Angivet månedsløn') {
    const value = resolveAngivetMaanedsloen(values, loenpakke);
    if (value !== undefined) {
      maanedsloen = asCalculable(fromKroner(value));
    } else {
      maanedsloen = notCalculableMoney('Månedsløn mangler');
    }
  } else if (beregnesUdFra === 'Angivet dagsløn') {
    const value = amountValueToNumber(values.dagsloenenUdgoer);
    if (value !== undefined) {
      dagsloen = asCalculable(fromKroner(value));
    } else {
      dagsloen = notCalculableMoney('Dagsløn mangler');
    }
  }

  return {
    beregningsenhed: tafBeregningsenhed,
    beregnesUdFra,
    loenBaseretPaa: loenBaseretPaa !== '' ? loenBaseretPaa : null,
    skadedato,
    periodeTilBeregning,
    ansaettelserNavne,
    arbejdssteder,
    offentligeYdelser,
    offentligeYdelserTotalOre,
    samletBeregningsgrundlagOre,
    totalBreakdown,
    arbejdsdage,
    maaneder,
    maanedsloen,
    dagsloen,
    beregningsperiodeLabel,
    beregningsgrundlagMellemregningLabel,
    beregningsgrundlagMellemregningResultat,
  };
};
