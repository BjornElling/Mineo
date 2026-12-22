import { TAF_TILSTAND_LABELS, type TafTilstand } from '../../../schemas/formSchemas';
import { formatISOToDanish, formatIsoDateLong } from '../../../utils/dateFormatting';
import { formatDanishList } from '../../../utils/danishListFormatting';
import { getDayAfterIso, getDayBeforeIso, type IsoRange } from '../../../utils/isoDateHelpers';
import type { TafRangeMedTilstand } from '../engines/tafRanges';
import type { Loenpakke } from '../../loen/ferieydelse';
import type { LoenpakkeFordeling } from './loenpakke';

// ENESTE kilde til dokumenternes tekster om tilstanden (`document-output-contract.md` §A12). Teksterne nævner kun
// følger, der faktisk gælder i opgørelsen, og en opgørelse uden delvis uarbejdsdygtighed har ingen af dem.

const tilstandTekst = (tilstand: TafTilstand): string => TAF_TILSTAND_LABELS.labels[tilstand].toLowerCase();

/** « (delvist uarbejdsdygtig)» efter en periode, eller tomt uden tilstand. */
export const formatTilstandSuffiks = (tilstand: TafTilstand | undefined): string =>
  tilstand === undefined ? '' : ` (${tilstandTekst(tilstand)})`;

/**
 * Hvad tilstanden betyder for beregningen:
 * - `'ferietillaeg'`: måneder, og den forventede indkomst er forskellig med ferietillæg og med feriegodtgørelse.
 * - `'ferie'`: arbejdsdage. Beløbet følger ikke tilstanden, men ferien indgår ikke i kravet.
 * - `'ingen'`: måneder, hvor beløbet er det samme, fx tillæg i beløb eller kun offentlige ydelser. Tilstanden beskrives
 *   da uden at tillægge den en virkning.
 */
export type TilstandVirkning = 'ferietillaeg' | 'ferie' | 'ingen';

const FERIE_INDGAAR_IKKE = 'indgår ferie ikke i den tabte arbejdsfortjeneste';

const buildFoersteSkift = (
  foer: TafRangeMedTilstand,
  efter: TafRangeMedTilstand,
  virkning: TilstandVirkning
): string => {
  const til = formatIsoDateLong(foer.til);
  const fra = formatIsoDateLong(efter.fra);
  // Et ophold mellem de to perioder har ingen tilstand, så «herefter» ville være forkert.
  const skift = getDayAfterIso(foer.til) === efter.fra
    ? `Skadelidte var ${tilstandTekst(foer.tilstand)} til og med den ${til} og herefter ${tilstandTekst(efter.tilstand)}.`
    : `Skadelidte var ${tilstandTekst(foer.tilstand)} til og med den ${til} og ${tilstandTekst(efter.tilstand)} fra den ${fra}.`;
  const bliverDelvis = efter.tilstand === 'delvist-uarbejdsdygtig';
  switch (virkning) {
    case 'ferietillaeg':
      return `${skift} Fra den ${fra} beregnes indkomsten derfor med ${bliverDelvis
        ? 'ferietillæg i stedet for feriegodtgørelse'
        : 'feriegodtgørelse i stedet for ferietillæg'}.`;
    case 'ferie':
      return `${skift} ${bliverDelvis ? `Fra den ${fra}` : `Til og med den ${til}`} ${FERIE_INDGAAR_IKKE}.`;
    case 'ingen':
      return skift;
  }
};

/** Efter det første skift har begge tilstande været der, så hvert senere skift er en tilbagevenden. */
const buildSenereSkift = (efter: TafRangeMedTilstand, virkning: TilstandVirkning): string => {
  const bliverDelvis = efter.tilstand === 'delvist-uarbejdsdygtig';
  const igen = `Fra den ${formatIsoDateLong(efter.fra)} var skadelidte igen ${tilstandTekst(efter.tilstand)}`;
  switch (virkning) {
    case 'ferietillaeg':
      return `${igen}, og indkomsten beregnes igen med ${bliverDelvis ? 'ferietillæg' : 'feriegodtgørelse'}.`;
    case 'ferie':
      return bliverDelvis ? `${igen}, og ferie indgår igen ikke i den tabte arbejdsfortjeneste.` : `${igen}.`;
    case 'ingen':
      return `${igen}.`;
  }
};

const buildSammeTilstand = (antalPerioder: number, virkning: TilstandVirkning): string => {
  const tilstand = `Skadelidte var ${tilstandTekst('delvist-uarbejdsdygtig')} i ${antalPerioder > 1 ? 'alle perioderne' : 'hele perioden'}.`;
  switch (virkning) {
    case 'ferietillaeg':
      return `${tilstand} Indkomsten er derfor beregnet med ferietillæg.`;
    case 'ferie':
      return `${tilstand} Ferie indgår derfor ikke i den tabte arbejdsfortjeneste.`;
    case 'ingen':
      return tilstand;
  }
};

/**
 * Forklaringen under erstatningsperioderne: ét afsnit pr. skift i tilstand, eller ét samlet, når hele opgørelsen er
 * delvist uarbejdsdygtig. `perioder` er opgørelsens egne, beskårne perioder i kronologisk orden (`buildTafRanges`), så et
 * skift uden for opgørelsen aldrig nævnes.
 */
export const buildTilstandLinjer = (
  perioder: readonly TafRangeMedTilstand[],
  virkning: TilstandVirkning
): readonly string[] => {
  if (!perioder.some((periode) => periode.tilstand === 'delvist-uarbejdsdygtig')) return [];
  const linjer: string[] = [];
  perioder.forEach((periode, index) => {
    const forrige = perioder[index - 1];
    if (forrige === undefined || forrige.tilstand === periode.tilstand) return;
    linjer.push(linjer.length === 0
      ? buildFoersteSkift(forrige, periode, virkning)
      : buildSenereSkift(periode, virkning));
  });
  return linjer.length > 0 ? linjer : [buildSammeTilstand(perioder.length, virkning)];
};

const formatPeriode = ({ fra, til }: IsoRange): string =>
  fra === til ? formatISOToDanish(fra) : `${formatISOToDanish(fra)} - ${formatISOToDanish(til)}`;

/**
 * Perioderne for hver feriesats i bilaget, når opgørelsen bruger begge, ellers `undefined`. Feriegodtgørelsen gælder også
 * lønnen før og mellem TAF-perioderne, så dens perioder er alt det, der ikke er delvist uarbejdsdygtigt, frem til den
 * sidste TAF-periode.
 */
export const buildFeriesatsPerioder = (
  loenpakker: LoenpakkeFordeling,
  tafPerioder: readonly TafRangeMedTilstand[]
): Readonly<Record<Loenpakke, string>> | undefined => {
  const delvise = loenpakker.ferietillaegPerioder;
  const foerste = delvise[0];
  const sidste = delvise.at(-1);
  if (foerste === undefined || sidste === undefined) return undefined;
  const mellem = delvise.slice(1).map((periode, index) => formatPeriode({
    fra: getDayAfterIso(delvise[index].til),
    til: getDayBeforeIso(periode.fra),
  }));
  const fortsaetter = tafPerioder.some((periode) => periode.fra > sidste.til);
  return {
    feriegodtgoerelse: formatDanishList([
      `til og med ${formatISOToDanish(getDayBeforeIso(foerste.fra))}`,
      ...mellem,
      ...(fortsaetter ? [`fra ${formatISOToDanish(getDayAfterIso(sidste.til))}`] : []),
    ]),
    ferietillaeg: formatDanishList(delvise.map(formatPeriode)),
  };
};
