/**
 * Advarsler, når et ansættelsesforholds oplysninger ikke passer sammen med «Arbejdsgiver»
 * (`kl-loenberegning-contract.md` §5).
 *
 * De blokerer ikke. Et fund peger på det felt, der strider, og alle ansættelsesforholdets fund bliver til én linje. Ringen og
 * linjen kommer fra samme svar her. Kalderen giver kun de felter med, brugeren kan se, og som beregningen bruger.
 *
 * En offentlig arbejdsgiver med en privat overenskomst eller en anden reguleringsform er almindelig og giver ingen advarsel.
 */

import { OFFENTLIGE_LOENREGLER } from '../../data/offentligeLoenreglerRegister';
import type { OffentligtOmraade } from '../../data/offentligeLoenregler';
import { isOffentligOverenskomstId, resolveOverenskomstDisplay } from '../../data/overenskomstRates';
import type { JaNej } from '../../schemas/formSchemas';
import { LOEN_PAA_HELLIGDAGE } from '../../types/loen';
import { joinMedOg } from '../../utils/formatUtils';
import { resolveAktivOverenskomst } from './aktivOverenskomst';
import { beskrivNavnetolkning, tolkArbejdsstedsnavn } from './arbejdsgiverNavn';
import { harOverenskomstPaaListen, resolveGaeldendeLoenregler, type Ansaettelsesvalg } from './loenpakkeregler';
import { loenPctTekst } from './offentligeLoentekster';

export type Kontrolfelt =
  | 'arbejdsgiver' | 'offentligtOmraade' | 'overenskomstId' | 'loenudviklingBeregningsgrundlag'
  | 'loenPaaHelligdage' | 'fuldLoenUnderFerie' | 'retTilSjetteFerieuge'
  | 'feriePct' | 'pensionPct' | 'fritvalgPct' | 'shSoPct';

/** `raekkeId` er en række i satstabellen; uden er det ansættelsesforholdets eget felt. */
type Fund = Readonly<{ felt: Kontrolfelt; raekkeId?: string | undefined; led: string }>;
/** `besked` er teksten ved ringen: samme sætning som linjen, men kun om dette felt. */
export type Arbejdsgiverfund = Readonly<{ felt: Kontrolfelt; raekkeId?: string | undefined; besked: string }>;
export type Arbejdsgiveradvarsel = Readonly<{
  /** Hele linjen til «Fejl og advarsler». */
  tekst: string;
  /** Det første fund er det felt, linjen springer til. */
  fund: readonly [Arbejdsgiverfund, ...Arbejdsgiverfund[]];
}>;

/** Satser, brugeren selv har skrevet. En sats fra en overenskomst eller en liste hører ikke til her. */
export type EgneSatser = Readonly<{
  raekkeId?: string | undefined;
  /** Kun når satsen er et ferietillæg. */
  ferietillaegPct?: number | undefined;
  pensionPct?: number | undefined;
  fritvalgPct?: number | undefined;
  shSoPct?: number | undefined;
}>;

export type Arbejdsgiverkontrol = Ansaettelsesvalg & Readonly<{
  /** `undefined`, hvor fladen ikke spørger om arbejdsstedet. */
  navnPaaArbejdssted?: string | undefined;
  loenudviklingBeregningsgrundlag?: string | undefined;
  loenPaaHelligdage?: string | undefined;
  /** De to svar er `undefined`, når spørgsmålet ikke stilles. */
  fuldLoenUnderFerie?: JaNej | undefined;
  retTilSjetteFerieuge?: JaNej | undefined;
  egneSatser: readonly EgneSatser[];
}>;

/** Runde satser, som områderne tidligere har haft, forekommer også privat og siger intet om arbejdsgiveren. */
const OGSAA_PRIVATE_FERIETILLAEG_PCT: readonly number[] = [1.5, 2];
const OFFENTLIG_PENSION_FRA_PCT = 17;
const HELT_PENSIONSBIDRAG_FRA_PCT = 12;
const ELEVPENSION_PCT = 6;
const PRIVAT_FRITVALG_FRA_PCT = 7;
/** Findes i det offentlige for enkelte medhjælpere. */
const OFFENTLIG_SH_PCT = 3.5;

const OMRAADE_ADJEKTIV: Readonly<Record<OffentligtOmraade, string>> = { Kommune: 'kommunal', Region: 'regional', Stat: 'statslig' };
const OMRAADE_NAVN: Readonly<Record<OffentligtOmraade, string>> = { Kommune: 'kommuner', Region: 'regioner', Stat: 'staten' };

/** Hvilke områder har på et tidspunkt haft netop dette ferietillæg? */
const omraaderMedFerietillaeg = (pct: number): readonly OffentligtOmraade[] => OGSAA_PRIVATE_FERIETILLAEG_PCT.includes(pct)
  ? []
  : Object.values(OFFENTLIGE_LOENREGLER.omraader)
    .filter(({ ferieydelsesgrupper }) => ferieydelsesgrupper.loenUnderFerie
      .some(({ serie }) => serie.trin.some((trin) => 'pct' in trin && trin.pct === pct)))
    .map(({ omraade }) => omraade);

const offentligSatsTekst = (omraader: readonly OffentligtOmraade[]): string =>
  `en ${joinMedOg(omraader.map((omraade) => OMRAADE_ADJEKTIV[omraade]))} sats`;

/** Fundene, der taler for, at en arbejdsgiver angivet som privat er offentlig. */
const fundVedPrivat = (kontrol: Arbejdsgiverkontrol, offentligOverenskomstId: string | undefined): readonly Fund[] => {
  const { loenudviklingBeregningsgrundlag: grundlag } = kontrol;
  return [
    ...(offentligOverenskomstId === undefined ? [] : [{
      felt: 'overenskomstId' as const,
      led: `overenskomsten «${resolveOverenskomstDisplay(offentligOverenskomstId)}» er offentlig`,
    }]),
    ...(grundlag === 'KRL satstabel' || grundlag === 'KL-lønaftaler' ? [{
      felt: 'loenudviklingBeregningsgrundlag' as const,
      led: `lønudviklingen følger ${grundlag === 'KRL satstabel' ? 'en KRL-satstabel' : grundlag}`,
    }] : []),
    // Med en offentlig overenskomst er satserne dens egne. De siger ikke mere, end overenskomsten allerede gør.
    ...(offentligOverenskomstId !== undefined ? [] : kontrol.egneSatser.flatMap(({ raekkeId, ferietillaegPct, pensionPct }): Fund[] => {
      const omraader = ferietillaegPct === undefined ? [] : omraaderMedFerietillaeg(ferietillaegPct);
      return [
        ...(ferietillaegPct === undefined || omraader.length === 0 ? [] : [{
          felt: 'feriePct' as const, raekkeId, led: `ferietillægget på ${loenPctTekst(ferietillaegPct)} er ${offentligSatsTekst(omraader)}`,
        }]),
        ...(pensionPct === undefined || pensionPct < OFFENTLIG_PENSION_FRA_PCT ? [] : [{
          felt: 'pensionPct' as const, raekkeId, led: `pensionen på ${loenPctTekst(pensionPct)} er på et offentligt niveau`,
        }]),
      ];
    })),
  ];
};

/** Fundene, der ikke passer til en ansættelse efter de offentlige lønregler. */
const fundVedOffentligeRegler = (kontrol: Arbejdsgiverkontrol): readonly Fund[] => {
  const erTimeloennet = kontrol.ansaettelsesform === 'Timelønnet';
  const { loenPaaHelligdage, egneSatser } = kontrol;
  const harOffentligShSats = egneSatser.some(({ shSoPct }) => shSoPct === OFFENTLIG_SH_PCT);
  return [
    ...(loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.SH_UDBETALING && !harOffentligShSats ? [{
      felt: 'loenPaaHelligdage' as const, led: '«Løn på helligdage» er SH-udbetaling',
    }] : []),
    ...(loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.INGEN && !erTimeloennet ? [{
      felt: 'loenPaaHelligdage' as const, led: '«Løn på helligdage» er Ingen, selv om skadelidte er månedslønnet',
    }] : []),
    ...(kontrol.fuldLoenUnderFerie === 'Nej' && !erTimeloennet ? [{
      felt: 'fuldLoenUnderFerie' as const, led: '«Fuld løn under ferie» er Nej, selv om skadelidte er månedslønnet',
    }] : []),
    ...(kontrol.retTilSjetteFerieuge === 'Nej' && !erTimeloennet ? [{
      felt: 'retTilSjetteFerieuge' as const, led: '«Ret til 6. ferieuge» er Nej',
    }] : []),
    ...egneSatser.flatMap(({ raekkeId, fritvalgPct, pensionPct, shSoPct }): Fund[] => [
      ...(shSoPct === undefined || shSoPct === 0 || shSoPct === OFFENTLIG_SH_PCT ? [] : [{
        felt: 'shSoPct' as const, raekkeId, led: `SH/SO-satsen er ${loenPctTekst(shSoPct)}`,
      }]),
      ...(fritvalgPct === undefined || fritvalgPct < PRIVAT_FRITVALG_FRA_PCT ? [] : [{
        felt: 'fritvalgPct' as const, raekkeId, led: `fritvalg på ${loenPctTekst(fritvalgPct)} er på et privat niveau`,
      }]),
      ...(pensionPct === undefined || pensionPct === 0 || pensionPct >= HELT_PENSIONSBIDRAG_FRA_PCT || pensionPct === ELEVPENSION_PCT ? [] : [{
        felt: 'pensionPct' as const, raekkeId, led: `pensionen på ${loenPctTekst(pensionPct)} ligner kun en del af bidraget`,
      }]),
    ]),
  ];
};

/** Samme sats i flere af satstabellens rækker nævnes én gang, men hver celle får sin ring. */
const ledTekst = (fund: readonly Fund[]): string => {
  const led = Array.from(new Set(fund.map((post) => post.led)));
  return led.length <= 1 ? (led[0] ?? '') : `${led.slice(0, -1).join(', ')}, og ${led[led.length - 1]}`;
};

/** `undefined`, når intet strider. */
export const resolveArbejdsgiveradvarsel = (kontrol: Arbejdsgiverkontrol): Arbejdsgiveradvarsel | undefined => {
  const regler = resolveGaeldendeLoenregler(kontrol);
  const { overenskomstId } = resolveAktivOverenskomst(kontrol);
  const paaListen = harOverenskomstPaaListen(kontrol);
  const offentligOverenskomstId = paaListen && overenskomstId !== undefined && isOffentligOverenskomstId(overenskomstId)
    ? overenskomstId
    : undefined;
  const navn = kontrol.navnPaaArbejdssted ?? '';
  const tolkning = tolkArbejdsstedsnavn(navn);
  const navnefund = (felt: Kontrolfelt): readonly Fund[] =>
    tolkning === undefined ? [] : [{ felt, led: beskrivNavnetolkning(navn, tolkning) }];

  const fund: Arbejdsgiverfund[] = [];
  const saetninger: string[] = [];
  const tilfoej = (indledning: string, nye: readonly Fund[], ...efter: readonly string[]): void => {
    if (nye.length === 0) return;
    const saetning = (led: string): string => [`${indledning}${led}.`, ...efter].join(' ');
    fund.push(...nye.map(({ felt, raekkeId, led }) => ({ felt, raekkeId, besked: saetning(led) })));
    saetninger.push(saetning(ledTekst(nye)));
  };

  if (kontrol.arbejdsgiver === 'Privat') {
    tilfoej('Arbejdsgiveren er angivet som privat, men ', [
      ...fundVedPrivat(kontrol, offentligOverenskomstId),
      ...(tolkning?.arbejdsgiver === 'Offentlig' ? navnefund('arbejdsgiver') : []),
    ], ...(offentligOverenskomstId === undefined ? [] : ['Det kan være rigtigt, fx for en selvejende institution.']),
    'Kontrollér, om arbejdsgiveren er offentlig.');
  } else if (tolkning?.arbejdsgiver === 'Privat' && (kontrol.arbejdsgiver === 'Offentlig' || offentligOverenskomstId !== undefined)) {
    tilfoej(
      kontrol.arbejdsgiver === 'Offentlig' ? 'Arbejdsgiveren er angivet som offentlig, men ' : 'Overenskomsten er offentlig, men ',
      navnefund('arbejdsgiver'),
      'Kontrollér, om arbejdsgiveren er privat.',
    );
  }

  if (regler.slags === 'offentlig') {
    const { omraade } = regler.regelsaet;
    const [navnetsOmraade, ...andreOmraader] = tolkning?.arbejdsgiver === 'Offentlig' ? tolkning.omraader : [];
    // Peger navnet på flere områder, siger det kun, at arbejdsgiveren er offentlig.
    if (kontrol.arbejdsgiver !== 'Privat' && navnetsOmraade !== undefined && andreOmraader.length === 0 && navnetsOmraade !== omraade) {
      tilfoej(
        paaListen ? `Overenskomsten gælder for ${OMRAADE_NAVN[omraade]}, men ` : `«Offentligt område» er ${omraade}, men `,
        navnefund(paaListen ? 'overenskomstId' : 'offentligtOmraade'),
        paaListen ? 'Kontrollér overenskomsten.' : 'Kontrollér området.',
      );
    }
    tilfoej('Lønnen beregnes efter de offentlige regler, men ', fundVedOffentligeRegler(kontrol), 'Kontrollér oplysningerne.');
  }

  const [foerste, ...flere] = fund;
  return foerste === undefined ? undefined : { tekst: saetninger.join(' '), fund: [foerste, ...flere] };
};
