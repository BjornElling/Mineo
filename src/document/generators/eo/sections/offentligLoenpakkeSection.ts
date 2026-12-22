/** En offentligt ansats lønpakke i erstatningsopgørelsens bilag «Lønindkomst» og «Regulering». */

import type { ErstatningsopgoerelseValues } from '../../../../schemas/formSchemas';
import type { ISODateString } from '../../../../types/branded';
import { formatISOToDanish as formatDateShort } from '../../../../utils/dateFormatting';
import type { Reguleringspakkegruppe } from '../../../../domain/erstatningsopgoerelse/engines/offentligeReguleringspakker';
import type { Loenpakke } from '../../../../domain/loen/ferieydelse';
import type { GaeldendeYdelse } from '../../../../domain/loen/kl/klRegelsaetOpslag';
import { resolveYdelsesnoter } from '../../../../domain/loen/loenpakkeOversigt';
import { beskrivYdelser, resolveKildetekster } from '../../../../domain/loen/ydelseslinjer';
import { amountValueToNumber } from '../../../../utils/expressionAmount';
import { getDayAfterIso } from '../../../../utils/isoDateHelpers';
import type { DocumentComposer } from '../../../model/documentModel';
import { buildYdelsestabel, skrivYdelsesnoter } from '../../ydelsestabel';

type Ansaettelsesforhold = ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];
type Writer = Pick<DocumentComposer, 'addSectionSpacer' | 'addTable' | 'writeWrappedText'>;

const LOENPAKKEN_VED: Readonly<Record<Loenpakke, string>> = {
  feriegodtgoerelse: 'Lønpakken ved uarbejdsdygtighed:',
  ferietillaeg: 'Lønpakken ved delvis uarbejdsdygtighed:',
};

/** Overskriften over den tabel, der følger lige efter. */
export const skrivLoenpakkeoverskrift = (writer: Pick<Writer, 'writeWrappedText'>, loenpakke: Loenpakke): void =>
  writer.writeWrappedText(LOENPAKKEN_VED[loenpakke], { keepWithNext: true });

/** Én opstilling for hver dato, lønnen eller en sats ændrer sig, og hver med sin sum. */
export const renderOffentligeReguleringspakker = (writer: Writer, grupper: readonly Reguleringspakkegruppe[]): void => {
  grupper.forEach(({ loenpakke, pakker }, index) => {
    if (index > 0) writer.addSectionSpacer();
    if (loenpakke !== undefined) skrivLoenpakkeoverskrift(writer, loenpakke);
    writer.addTable(buildYdelsestabel({
      datooverskrifter: ['Fra-dato'],
      medBeloeb: true,
      grupper: pakker.map(({ dato, linjer, ialt }) => ({ datoer: [formatDateShort(dato)], raekker: linjer, ialt })),
    }));
  });
};

const harIkkePensionsgivendeLoen = ({ indtaegtsoplysningerTableData }: Ansaettelsesforhold): boolean =>
  (indtaegtsoplysningerTableData ?? []).some(({ col4 }) => (amountValueToNumber(col4) ?? 0) !== 0);

/** Hvordan indekset er regnet, og hvor satserne kommer fra. */
export const skrivOffentligReguleringsforklaring = (
  writer: Writer,
  { ansaettelsesforhold, grupper, maalerKunStigningen }: Readonly<{
    ansaettelsesforhold: Ansaettelsesforhold;
    grupper: readonly Reguleringspakkegruppe[];
    /** Er lønnen og tillæggene brugerens egne beløb, så satserne kun viser stigningen? */
    maalerKunStigningen: boolean;
  }>,
): void => {
  const [fuld, delvis] = grupper.map(({ pakker }) => pakker.flatMap(({ ydelser }) => ydelser));
  const sidste = grupper.flatMap(({ pakker }) => pakker.map(({ dato }) => dato)).sort().at(-1);
  if (fuld === undefined || sidste === undefined) return;
  writer.addSectionSpacer();
  writer.writeWrappedText('Indekset er forholdet mellem de samlede lønpakker, der er stillet op under «Reguleringsværdier».');
  if (harIkkePensionsgivendeLoen(ansaettelsesforhold)) {
    writer.writeWrappedText('Lønpakkerne og indekset er regnet uden ikke-pensionsgivende løn.');
  }
  if (maalerKunStigningen) writer.writeWrappedText('Satserne er kun brugt til at beregne, hvor meget lønnen stiger.');
  skrivYdelsesnoter(writer, {
    noter: resolveYdelsesnoter(ansaettelsesforhold, sidste, fuld, delvis),
    kilder: resolveKildetekster([...fuld, ...(delvis ?? [])]),
  });
};

export type OffentligSatsperiode = Readonly<{
  fra: ISODateString;
  til: ISODateString;
  loenpakke: Loenpakke;
  ydelser: readonly GaeldendeYdelse[];
}>;

type Satslinje = Readonly<{ navn: string; sats: string; grundlag: string }>;

/**
 * Hver sats med hele den periode, den gælder. En sats, der ikke ændrer sig, når en anden gør, står derfor kun én gang. En
 * pause uden løn deler perioden. Satser med samme periode står samlet.
 */
const samlSatslinjer = (
  perioder: readonly OffentligSatsperiode[],
): readonly Readonly<{ fra: ISODateString; til: ISODateString; raekker: readonly Satslinje[] }>[] => {
  const linjer: { fra: ISODateString; til: ISODateString; linje: Satslinje }[] = [];
  for (const { fra, til, ydelser } of perioder) {
    for (const { ydelse: navn, sats, grundlag } of beskrivYdelser(ydelser)) {
      const forrige = linjer.find((post) => post.linje.navn === navn && post.linje.sats === sats
        && post.linje.grundlag === grundlag && getDayAfterIso(post.til) === fra);
      if (forrige === undefined) linjer.push({ fra, til, linje: { navn, sats, grundlag } });
      else forrige.til = til;
    }
  }
  const grupper = new Map<string, { fra: ISODateString; til: ISODateString; raekker: Satslinje[] }>();
  for (const { fra, til, linje } of linjer) {
    const gruppe = grupper.get(`${fra}|${til}`);
    if (gruppe === undefined) grupper.set(`${fra}|${til}`, { fra, til, raekker: [linje] });
    else gruppe.raekker.push(linje);
  }
  // Den længste periode først blandt dem, der begynder samme dag.
  return [...grupper.values()].sort((a, b) => a.fra.localeCompare(b.fra) || b.til.localeCompare(a.til));
};

/** De satser, lønnen i bilagets tabel er regnet med. Perioderne er lønnens egne, i rækkefølge. */
export const renderOffentligeSatsperioder = (
  writer: Writer,
  ansaettelsesforhold: Ansaettelsesforhold,
  perioder: readonly OffentligSatsperiode[],
): void => {
  const sidste = perioder.at(-1);
  if (sidste === undefined) return;
  const ydelserI = (valgt: Loenpakke): readonly GaeldendeYdelse[] =>
    perioder.filter(({ loenpakke }) => loenpakke === valgt).flatMap(({ ydelser }) => ydelser);
  const [fuld, delvis] = [ydelserI('feriegodtgoerelse'), ydelserI('ferietillaeg')];
  const harBegge = fuld.length > 0 && delvis.length > 0;
  writer.writeWrappedText('Satser:', { keepWithNext: true });
  writer.addTable(buildYdelsestabel({
    datooverskrifter: ['Fra', 'Til'],
    medBeloeb: false,
    grupper: samlSatslinjer(perioder).map(({ fra, til, raekker }) => ({
      datoer: [formatDateShort(fra), formatDateShort(til)],
      raekker,
    })),
  }));
  skrivYdelsesnoter(writer, {
    noter: resolveYdelsesnoter(ansaettelsesforhold, sidste.fra, fuld.length > 0 ? fuld : delvis, harBegge ? delvis : undefined),
    kilder: resolveKildetekster([...fuld, ...delvis]),
  });
};
