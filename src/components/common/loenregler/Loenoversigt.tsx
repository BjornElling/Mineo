import { Box, Typography } from '@mui/material';
import StandardDisplayTable, { type StandardDisplayTableColumn } from '../../tables/StandardDisplayTable';
import type { Loenoversigt as LoenoversigtData } from '../../../domain/loen/loenpakkeOversigt';

const FOERSTE_KOLONNE = { cellSx: { pl: 2 }, headerSx: { pl: 2 } } as const;
const SIDSTE_KOLONNE = { cellSx: { pl: 6 }, headerSx: { pl: 6 } } as const;

const KOLONNER: readonly StandardDisplayTableColumn[] = [
  { header: 'Ydelse', align: 'left', width: '35%', ...FOERSTE_KOLONNE },
  { header: 'Sats', align: 'right', width: '15%' },
  { header: 'Beregnes af', align: 'left', width: '50%', ...SIDSTE_KOLONNE },
];

/** «Sådan beregnes lønnen». Tal og tekster kommer fra beregningens eget resultat (`loenpakkeOversigt.ts`). */
const Loenoversigt = ({ oversigt }: Readonly<{ oversigt: LoenoversigtData | undefined }>) => oversigt === undefined ? null : (
  <Box data-section-id="loenoversigt">
    <Typography className="row--subheading">{oversigt.overskrift}</Typography>
    {oversigt.afsnit.map(({ loenpakke, titel, raekker }) => (
      <Box key={loenpakke} data-loenpakke={loenpakke}>
        {titel === undefined ? null : (
          <Box className="row--label-right-hover"><Typography className="row--text">{`${titel}:`}</Typography></Box>
        )}
        <StandardDisplayTable
          columns={KOLONNER}
          rows={raekker.map(({ ydelse, sats, grundlag }) => ({ key: ydelse, cells: [ydelse, sats, grundlag] }))}
        />
      </Box>
    ))}
    <Box className="row--label-right-hover" sx={{ py: '2px' }}>
      <Box>
        {oversigt.noter.map((note) => <Typography key={note} className="row--text">{note}</Typography>)}
      </Box>
    </Box>
  </Box>
);

export default Loenoversigt;
