import React from 'react';
import { Box, Typography } from '@mui/material';

import ContentBox from '../../layout/ContentBox';
import PercentField, { DerivedPercentField } from '../../../inputCore/react/fields/PercentField';
import { useFieldLabel } from '../../../inputCore/react/useFieldLabel';
import { createFieldWarning } from '../../../inputCore/fieldWarning';
import { resolveHoejFeriePctAdvarsel } from '../../../domain/loen/feriePctYdelse';
import { resolveAarsloenLaastSatsTooltip, resolveAarsloenSatsBindings } from '../../../domain/aarsloen/aarsloenTillaeg';
import type { OverenskomstSatsField } from '../../../domain/loen/overenskomstSatser';
import OffentligeSatsfelter from '../../common/loenregler/OffentligeSatsfelter';
import Loenoversigt from '../../common/loenregler/Loenoversigt';
import type { FieldRef } from '../../../inputCore/fieldDescriptor';
import { TILLAEG_ANGIVES_SOM } from '../../../types/loen';
import { useAarsloenVm } from './aarsloenContext';

/**
 * Satser: de fem procentsatser. Boksen skjules i Beløb-tilstand – værdierne bevares, men ignoreres af beregningen.
 *
 * Procentfelternes 0–100-grænser er canonical bounds-feltvalidatorer, ikke props; et input uden for intervallet
 * er en rød feltfejl, som gater beregningen (§1.6). I Overenskomst er fritvalg, SH/SO og pension låste, indtil
 * overenskomst og gyldig dato kendes; Store Bededagstillæg er altid afledt.
 */
const AarsloenSatserSection = React.memo(() => {
  const { fields, locations, values, feriePctRuleIssue, offentligSatsvisning, warningFor } = useAarsloenVm();
  const feriePctLabel = useFieldLabel(fields.feriePct);
  if (values.tillaegAngivesSom === TILLAEG_ANGIVES_SOM.BELOEB) return null;

  const harOverenskomst = values.tillaegAngivesSom === 'overenskomst';
  // Højst ét fund pr. felt: den røde regel tier den gule advarsel om en høj sats.
  const hoejFerieAdvarsel = feriePctRuleIssue === undefined ? resolveHoejFeriePctAdvarsel(values.feriePct) : undefined;
  const ferieFeedback = {
    ...warningFor(fields.feriePct),
    ...(hoejFerieAdvarsel === undefined ? {} : { warning: createFieldWarning(hoejFerieAdvarsel) }),
    ...(feriePctRuleIssue === undefined ? {} : { crossFieldIssue: feriePctRuleIssue }),
  };
  if (offentligSatsvisning !== undefined) {
    const binding = <TName extends keyof typeof fields>(name: TName) => ({ field: fields[name], location: locations[name], name });
    return (
      <ContentBox className="content-box">
        <Typography className="section-header">Satser</Typography>
        <OffentligeSatsfelter
          visning={offentligSatsvisning}
          bindinger={{
            pensionSatsvalg: binding('pensionSatsvalg'),
            pensionPct: binding('pensionPct'),
            fritvalgSatsvalg: binding('fritvalgSatsvalg'),
            fritvalgPct: binding('fritvalgPct'),
            ferietillaegSatsvalg: binding('ferietillaegSatsvalg'),
            feriePct: binding('feriePct'),
            shSo: { shSoPct: binding('shSoPct'), storeBededagName: 'storeBededagPct' },
          }}
          feedbackFor={<T,>(field: FieldRef<T>) =>
            field.descriptor.id === fields.feriePct.descriptor.id ? ferieFeedback : warningFor(field)}
        />
        <Loenoversigt oversigt={offentligSatsvisning.oversigt} />
      </ContentBox>
    );
  }
  const bindings = resolveAarsloenSatsBindings(values);
  const renderSats = (sats: OverenskomstSatsField) => {
    const binding = bindings[sats];
    return binding.kind === 'bruger'
      ? <PercentField field={fields[sats]} location={locations[sats]} name={sats} {...warningFor(fields[sats])} sx={{ width: '100px' }} />
      : <DerivedPercentField value={values[sats]} accessibleName={fields[sats].descriptor.label} name={sats} placeholder="" infoTooltipText={resolveAarsloenLaastSatsTooltip(binding, values)} sx={{ width: '100px' }} />;
  };

  return (
    <ContentBox className="content-box">
      <Typography className="section-header">Satser</Typography>

      <Box className="row--label-right-hover">
        <Box sx={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography className="row--text" sx={{ minWidth: '160px' }}>{`${feriePctLabel}:`}</Typography>
            <PercentField field={fields.feriePct} location={locations.feriePct} name="feriePct" {...ferieFeedback} sx={{ width: '100px' }} />
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography className="row--text" sx={{ minWidth: '60px' }}>Fritvalg:</Typography>
            {renderSats('fritvalgPct')}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography className="row--text" sx={{ minWidth: '140px' }}>SH/SO-sats:</Typography>
            {renderSats('shSoPct')}
          </Box>
        </Box>
      </Box>

      <Box className="row--label-right-hover">
        <Box sx={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography className="row--text" sx={{ minWidth: '160px' }}>Store Bededagstillæg:</Typography>
            {harOverenskomst
              ? <DerivedPercentField value={values.storeBededagPct} accessibleName="Store Bededagstillæg" name="storeBededagPct" placeholder="" sx={{ width: '100px' }} />
              : <PercentField field={fields.storeBededagPct} location={locations.storeBededagPct} name="storeBededagPct" sx={{ width: '100px' }} />
            }
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Typography className="row--text" sx={{ minWidth: '190px' }}>Arbejdsgivers pensionsbidrag:</Typography>
            {renderSats('pensionPct')}
          </Box>
        </Box>
      </Box>
    </ContentBox>
  );
});

AarsloenSatserSection.displayName = 'AarsloenSatserSection';

export default AarsloenSatserSection;
