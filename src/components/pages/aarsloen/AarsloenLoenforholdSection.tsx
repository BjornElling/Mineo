import React from 'react';
import { Box, MenuItem, Typography } from '@mui/material';

import ContentBox from '../../layout/ContentBox';
import LabeledControlRow from '../../layout/LabeledControlRow';
import ChoiceField from '../../../inputCore/react/fields/ChoiceField';
import DateField from '../../../inputCore/react/fields/DateField';
import MappedToggleField from '../../../inputCore/react/fields/MappedToggleField';
import ToggleField from '../../../inputCore/react/fields/ToggleField';
import OverenskomstVaelger from '../../common/OverenskomstVaelger';
import { AnsaettelsesformRow, ArbejdsgiverRow, OffentligtOmraadeRow } from '../../common/loenregler/LoenregelRows';
import { OFFENTLIG_BELOEB_HJAELP } from '../../../domain/loen/offentligeLoentekster';
import InfoTooltipIcon from '../../common/InfoTooltipIcon';
import { LOEN_PAA_HELLIGDAGE, TILLAEG_ANGIVES_SOM } from '../../../types/loen';
import type { LoenPaaHelligdage } from '../../../schemas/formSchemas/enumSchemas';
import type { AarsloenTillaegsgrundlag } from '../../../schemas/formSchemas/sections/aarsloenSchemas';
import { useAarsloenVm } from './aarsloenContext';

/**
 * «Fuld løn under ferie» og «Løn på helligdage» står dér, hvor de læses: i Overenskomst og ved offentlige lønregler her i
 * Lønforhold (satsopslaget), ellers i Beregningsprincipper under omregningen (helårsomregningen). Placeringen afhænger kun af
 * arbejdsgiveren og tillægsgrundlaget øverst på siden – siden udfyldes oppefra og ned, og intet længere nede må få et nyt valg til at
 * dukke op ovenfor.
 */
export const AarsloenFuldLoenUnderFerieRow = React.memo(() => {
  const { fields, locations, visFuldLoenUnderFerie, warningFor } = useAarsloenVm();
  if (!visFuldLoenUnderFerie) return null;
  return (
    <LabeledControlRow label="Fuld løn under ferie:">
      {({ labelledBy, controlId }) => (
        <MappedToggleField
          name="fuldLoenUnderFerie"
          checkedValue={true}
          uncheckedValue={false}
          {...warningFor(fields.fuldLoenUnderFerie)}
          field={fields.fuldLoenUnderFerie}
          location={locations.fuldLoenUnderFerie}
          id={controlId}
          labelledBy={labelledBy}
        />
      )}
    </LabeledControlRow>
  );
});

AarsloenFuldLoenUnderFerieRow.displayName = 'AarsloenFuldLoenUnderFerieRow';

export const AarsloenSjetteFerieugeRow = React.memo(() => {
  const { fields, locations, warningFor } = useAarsloenVm();
  return (
    <LabeledControlRow label="Ret til 6. ferieuge:">
      {({ labelledBy, controlId }) => (
        <MappedToggleField
          name="retTilSjetteFerieuge"
          field={fields.retTilSjetteFerieuge}
          location={locations.retTilSjetteFerieuge}
          checkedValue={true}
          uncheckedValue={false}
          id={controlId}
          labelledBy={labelledBy}
          {...warningFor(fields.retTilSjetteFerieuge)}
        />
      )}
    </LabeledControlRow>
  );
});

AarsloenSjetteFerieugeRow.displayName = 'AarsloenSjetteFerieugeRow';

export const AarsloenLoenPaaHelligdageRow = React.memo(() => {
  const { fields, locations, warningFor } = useAarsloenVm();
  return (
    <Box className="row--label-right-hover">
      <Typography className="row--text">Løn på helligdage:</Typography>
      <Box className="row--label-right-hover__content">
        <ChoiceField<LoenPaaHelligdage>
          name="loenPaaHelligdage"
          field={fields.loenPaaHelligdage}
          location={locations.loenPaaHelligdage}
          {...warningFor(fields.loenPaaHelligdage)}
          width={185}
          allowEmpty={false}
        >
          <MenuItem value={LOEN_PAA_HELLIGDAGE.ALMINDELIG}>Almindelig løn</MenuItem>
          <MenuItem value={LOEN_PAA_HELLIGDAGE.SH_UDBETALING}>SH-udbetaling</MenuItem>
          <MenuItem value={LOEN_PAA_HELLIGDAGE.INGEN}>Ingen</MenuItem>
        </ChoiceField>
      </Box>
    </Box>
  );
});

AarsloenLoenPaaHelligdageRow.displayName = 'AarsloenLoenPaaHelligdageRow';

/**
 * Lønforhold: tillægsgrundlaget og de valg, satserne hviler på.
 *
 * «Arbejdsgiver» står først. «Offentligt område» og ansættelsesformen afhænger også af overenskomsten og står derfor under
 * den. Ellers følger rækkefølgen Lønindkomst-kortet: overenskomsten står før det, den låser. Boksens rækker afhænger kun af
 * valg i boksen selv, ovenfor – aldrig af noget længere nede på siden (se rækkerne ovenfor).
 */
const AarsloenLoenforholdSection = React.memo(() => {
  const vm = useAarsloenVm();
  const { fields, locations, values, loenforholdValgPlacering, commits, warningFor } = vm;
  const harOverenskomst = values.tillaegAngivesSom === 'overenskomst';

  return (
    <ContentBox className="content-box">
      <Typography className="section-header">Lønforhold</Typography>

      <ArbejdsgiverRow
        field={fields.arbejdsgiver}
        location={locations.arbejdsgiver}
        name="arbejdsgiver"
        valg={vm.loenregelvalg}
        commit={commits.arbejdsgiver}
        {...warningFor(fields.arbejdsgiver)}
      />

      <Box className="row--label-right-hover">
        <Typography className="row--text">
          Tillæg beregnes på baggrund af
          {vm.foelgerOffentligeRegler ? <InfoTooltipIcon title={OFFENTLIG_BELOEB_HJAELP} /> : null}
        </Typography>
        <Box className="row--label-right-hover__content">
          <ChoiceField<AarsloenTillaegsgrundlag>
            field={fields.tillaegAngivesSom}
            location={locations.tillaegAngivesSom}
            name="tillaegAngivesSom"
            immediateCommitOverride={commits.tillaegAngivesSom}
            width={185}
            allowEmpty={false}
          >
            <MenuItem value={TILLAEG_ANGIVES_SOM.PROCENT}>Procent</MenuItem>
            <MenuItem value={TILLAEG_ANGIVES_SOM.BELOEB}>Beløb</MenuItem>
            <MenuItem value="overenskomst">Overenskomst</MenuItem>
          </ChoiceField>
        </Box>
      </Box>

      {harOverenskomst && (
        <>
          <OverenskomstVaelger
            namePrefix="aarsloen"
            overenskomst={{
              field: fields.overenskomstId,
              location: locations.overenskomstId,
              commit: commits.overenskomstId,
              ...warningFor(fields.overenskomstId),
            }}
            valg={vm.loenregelvalg}
            flade="oevrige"
            loenmodtager={{ field: fields.overenskomstLoenmodtager, location: locations.overenskomstLoenmodtager, value: values.overenskomstLoenmodtager }}
            arbejdsgiver={{ field: fields.overenskomstArbejdsgiver, location: locations.overenskomstArbejdsgiver, value: values.overenskomstArbejdsgiver }}
          />
          <Box className="row--label-right-hover">
            <Typography className="row--text">
              Reguleringsdato
              <InfoTooltipIcon title="Overenskomstens satser på denne dato anvendes på alle lønrækker." />
            </Typography>
            <Box className="row--label-right-hover__content">
              <DateField field={fields.reguleringsdato} location={locations.reguleringsdato} name="reguleringsdato" />
            </Box>
          </Box>
        </>
      )}

      {vm.visOffentligtOmraade && (
        <OffentligtOmraadeRow
          field={fields.offentligtOmraade}
          location={locations.offentligtOmraade}
          name="offentligtOmraade"
          commit={commits.offentligtOmraade}
          {...warningFor(fields.offentligtOmraade)}
        />
      )}
      {vm.visAnsaettelsesform && (
        <AnsaettelsesformRow
          field={fields.ansaettelsesform}
          location={locations.ansaettelsesform}
          name="ansaettelsesform"
          valg={values}
          commit={commits.ansaettelsesform}
        />
      )}

      {loenforholdValgPlacering === 'loenforhold' && (
        <>
          <AarsloenFuldLoenUnderFerieRow />
          {vm.visSjetteFerieugeILoenforhold && <AarsloenSjetteFerieugeRow />}
          <AarsloenLoenPaaHelligdageRow />
        </>
      )}

      {harOverenskomst && !vm.foelgerOffentligeRegler && values.loenPaaHelligdage === LOEN_PAA_HELLIGDAGE.ALMINDELIG && (
        <LabeledControlRow label="Beregn Store Bededagstillæg fra 1. januar 2024:">
          {({ labelledBy, controlId }) => (
            <ToggleField
              field={fields.beregnStoreBededagstillaeg}
              location={locations.beregnStoreBededagstillaeg}
              name="beregnStoreBededagstillaeg"
              id={controlId}
              labelledBy={labelledBy}
            />
          )}
        </LabeledControlRow>
      )}
    </ContentBox>
  );
});

AarsloenLoenforholdSection.displayName = 'AarsloenLoenforholdSection';

export default AarsloenLoenforholdSection;
