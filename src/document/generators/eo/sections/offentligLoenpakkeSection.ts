/** En offentligt ansats lønpakke i erstatningsopgørelsens bilag «Lønindkomst» og «Regulering». */

import type { ErstatningsopgoerelseValues } from '../../../../schemas/formSchemas';
import type { ISODateString } from '../../../../types/branded';
import { formatISOToDanish as formatDateShort } from '../../../../utils/dateFormatting';
import type { Reguleringspakkegruppe } from '../../../../domain/erstatningsopgoerelse/engines/offentligeReguleringspakker';
import type { Loenpakke } from '../../../../domain/loen/ferieydelse';
import type { GaeldendeYdelse } from '../../../../domain/loen/kl/klRegelsaetOpslag';
import { resolveYdelsesnoter, type Loenoversigt } from '../../../../domain/loen/loenpakkeOversigt';
import { beskrivYdelser, resolveKildetekster } from '../../../../domain/loen/ydelseslinjer';
import { amountValueToNumber } from '../../../../utils/expressionAmount';
import type { DocumentComposer } from '../../../model/documentModel';
import { buildYdelsestabel, skrivYdelsesnoter } from '../../ydelsestabel';

type Ansaettelsesforhold = ErstatningsopgoerelseValues['loenindkomstAnsaettelsesforhold'][number];
type Writer = Pick<DocumentComposer, 'addSectionSpacer' | 'addTable' | 'writeWrappedText'>;

const LOENPAKKEN_VED: Readonly<Record<Loenpakke, string>> = {
  feriegodtgoerelse: 'Lønpakken ved uarbejdsdygtighed:',
  ferietillaeg: 'Lønpakken ved delvis uarbejdsdygtighed:',
};

/** Én opstilling for hver dato, lønnen eller en sats ændrer sig, og hver med sin sum. */
export const renderOffentligeReguleringspakker = (writer: Writer, grupper: readonly Reguleringspakkegruppe[]): void => {
  grupper.forEach(({ loenpakke, pakker }, index) => {
    if (index > 0) writer.addSectionSpacer();
    if (loenpakke !== undefined) writer.writeWrappedText(LOENPAKKEN_VED[loenpakke]);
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

/** Satserne på reguleringsdatoen. Bruger opgørelsen begge lønpakker, har hver sin tabel med de perioder, den gælder. */
export const renderOffentligSatsoversigt = (
  writer: Writer,
  { oversigt, overskrift, perioder }: Readonly<{
    oversigt: Loenoversigt;
    overskrift: string;
    perioder: Readonly<Record<Loenpakke, string>> | undefined;
  }>,
): void => {
  oversigt.afsnit.forEach(({ loenpakke, titel, raekker }, index) => {
    if (index > 0) writer.addSectionSpacer();
    const periode = titel === undefined || perioder === undefined ? '' : `, ${titel.toLocaleLowerCase('da-DK')} ${perioder[loenpakke]}`;
    writer.writeWrappedText(`${overskrift}${periode}:`);
    writer.addTable(buildYdelsestabel({
      datooverskrifter: [],
      medBeloeb: false,
      grupper: [{ datoer: [], raekker: raekker.map(({ ydelse, ...resten }) => ({ navn: ydelse, ...resten })) }],
    }));
  });
  skrivYdelsesnoter(writer, oversigt);
};

/** Satserne i hver periode, når de følger lønnens egne datoer (angivet løn). */
export const renderOffentligeSatsperioder = (
  writer: Writer,
  ansaettelsesforhold: Ansaettelsesforhold,
  perioder: readonly Readonly<{ fra: ISODateString; til: ISODateString; ydelser: readonly GaeldendeYdelse[] }>[],
): void => {
  const sidste = perioder.at(-1);
  if (sidste === undefined) return;
  const alle = perioder.flatMap(({ ydelser }) => ydelser);
  writer.writeWrappedText('Satser:');
  writer.addTable(buildYdelsestabel({
    datooverskrifter: ['Fra', 'Til'],
    medBeloeb: false,
    grupper: perioder.map(({ fra, til, ydelser }) => ({
      datoer: [formatDateShort(fra), formatDateShort(til)],
      raekker: beskrivYdelser(ydelser).map(({ ydelse, sats, grundlag }) => ({ navn: ydelse, sats, grundlag })),
    })),
  }));
  skrivYdelsesnoter(writer, {
    noter: resolveYdelsesnoter(ansaettelsesforhold, sidste.fra, alle),
    kilder: resolveKildetekster(alle),
  });
};
