import type * as React from 'react';
import { Box, MenuItem, Typography } from '@mui/material';
import ChoiceField from '../../../inputCore/react/fields/ChoiceField';
import PercentField, { DerivedPercentField } from '../../../inputCore/react/fields/PercentField';
import type { EditorLocation } from '../../../inputCore/editor/fieldEditorState';
import type { FieldRef } from '../../../inputCore/fieldDescriptor';
import type { FieldWarning } from '../../../inputCore/fieldWarning';
import type { FieldIssue } from '../../../inputCore/inputIssue';
import InfoTooltipIcon from '../InfoTooltipIcon';
import { useFieldLabel } from '../../../inputCore/react/useFieldLabel';
import type { Fritvalgsvalg } from '../../../data/offentligeLoenregler';
import type { OffentligSatsvisning } from '../../../domain/loen/loenpakkeOversigt';
import type { Satsfeltvisning } from '../../../domain/loen/satsvalg';

type Binding<T> = Readonly<{ field: FieldRef<T | undefined>; location: EditorLocation; name: string }>;

export type OffentligeSatsbindinger = Readonly<{
  pensionSatsvalg: Binding<string>;
  pensionPct: Binding<number>;
  fritvalgSatsvalg: Binding<Fritvalgsvalg>;
  fritvalgPct: Binding<number>;
  ferietillaegSatsvalg: Binding<string>;
  feriePct: Binding<number>;
  /** Kun hvor fladen har de to felter. */
  shSo?: Readonly<{ shSoPct: Binding<number>; storeBededagName: string }>;
}>;

/** Fejlen og den gule ring på feltets egen adresse. */
export type Feltfeedback = Readonly<{ crossFieldIssue?: FieldIssue; warning?: FieldWarning }>;

const PROCENTFELT_SX = { width: '100px' } as const;
/** To satser på én linje, når der er plads. Noten hører til sit eget felt, så felterne flugter foroven. */
const LINJE_SX = { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: 5, rowGap: '4px', py: '2px' } as const;

const Sats = ({ label, info, noter = [], children }: Readonly<{
  label: string;
  info?: string | undefined;
  noter?: readonly string[];
  children: React.ReactNode;
}>) => (
  <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
    <Typography className="row--text" sx={{ whiteSpace: 'nowrap', lineHeight: '32px' }}>
      {`${label}:`}
      {info === undefined ? null : <InfoTooltipIcon title={info} />}
    </Typography>
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>{children}</Box>
      {noter.map((note) => (
        <Typography key={note} sx={{ fontSize: '13px', color: 'var(--color-text-secondary)' }}>{note}</Typography>
      ))}
    </Box>
  </Box>
);

type SatsfeltProps<TValg extends string> = Readonly<{
  label: string;
  visning: Satsfeltvisning;
  valg?: Binding<TValg>;
  /** Listens bredde. Den åbne liste er så bred som sin længste tekst. */
  listebredde?: number;
  procent: Binding<number>;
  feedbackFor: <T>(field: FieldRef<T>) => Feltfeedback;
}>;

const Satsfelt = <TValg extends string>({ label, visning, valg, listebredde, procent, feedbackFor }: SatsfeltProps<TValg>): React.ReactElement => {
  const visProcentfelt = visning.slags === 'aabent' || (visning.slags === 'liste' && visning.visProcentfelt);
  return (
    <Sats label={label} info={visning.info} {...(visning.slags === 'laast' ? {} : { noter: visning.noter })}>
      {visning.slags === 'liste' && valg !== undefined ? (
        <ChoiceField<string>
          // Listens værdier kommer fra satsvisningen; codecet afgør, hvilke af dem feltet kan gemme.
          field={valg.field as FieldRef<string | undefined>}
          location={valg.location}
          name={valg.name}
          width={listebredde}
          placeholder="Vælg sats..."
          {...(visning.vist === undefined ? {} : { shownValue: visning.vist })}
          {...feedbackFor(valg.field)}
        >
          {visning.muligheder.map(({ vaerdi, tekst }) => <MenuItem key={vaerdi} value={vaerdi}>{tekst}</MenuItem>)}
        </ChoiceField>
      ) : null}
      {visProcentfelt ? (
        <PercentField
          field={procent.field}
          location={procent.location}
          name={procent.name}
          {...feedbackFor(procent.field)}
          sx={PROCENTFELT_SX}
        />
      ) : null}
      {visning.slags === 'laast' ? (
        <DerivedPercentField
          value={visning.pct}
          accessibleName={label}
          infoTooltipText={visning.forklaring}
          name={procent.name}
          sx={PROCENTFELT_SX}
        />
      ) : null}
    </Sats>
  );
};

/**
 * Satsfelterne, når de offentlige lønregler gælder: en liste, et åbent felt eller en låst værdi for hver sats, samlet på få
 * linjer som ved en privat arbejdsgiver. Hvad hvert felt viser, er afgjort i `domain/loen/satsvalg.ts`. Fælles for
 * Lønindkomst, Årsløn og angivet løn.
 */
const OffentligeSatsfelter = ({ visning, bindinger, feedbackFor }: Readonly<{
  visning: OffentligSatsvisning;
  bindinger: OffentligeSatsbindinger;
  feedbackFor: <T>(field: FieldRef<T>) => Feltfeedback;
}>) => {
  const feriePctLabel = useFieldLabel(bindinger.feriePct.field);
  const { satsfelter, storeBededag } = visning;
  return (
    <>
      <Box className="row--label-right-hover">
        <Box sx={LINJE_SX}>
          <Satsfelt label="Arbejdsgivers pensionsbidrag" visning={satsfelter.pension} valg={bindinger.pensionSatsvalg} listebredde={260} procent={bindinger.pensionPct} feedbackFor={feedbackFor} />
          <Satsfelt label="Fritvalg" visning={satsfelter.fritvalg} valg={bindinger.fritvalgSatsvalg} listebredde={240} procent={bindinger.fritvalgPct} feedbackFor={feedbackFor} />
        </Box>
      </Box>
      <Box className="row--label-right-hover">
        <Box sx={LINJE_SX}>
          <Satsfelt label={feriePctLabel} visning={satsfelter.ferieydelse} valg={bindinger.ferietillaegSatsvalg} listebredde={260} procent={bindinger.feriePct} feedbackFor={feedbackFor} />
          {bindinger.shSo === undefined ? null : (
            <>
              <Satsfelt label="SH/SO-sats" visning={satsfelter.shSo} procent={bindinger.shSo.shSoPct} feedbackFor={feedbackFor} />
              <Sats label="Store Bededagstillæg">
                <DerivedPercentField
                  value={storeBededag.pct}
                  accessibleName="Store Bededagstillæg"
                  {...(storeBededag.forklaring === undefined ? {} : { infoTooltipText: storeBededag.forklaring })}
                  name={bindinger.shSo.storeBededagName}
                  sx={PROCENTFELT_SX}
                />
              </Sats>
            </>
          )}
        </Box>
      </Box>
    </>
  );
};

export default OffentligeSatsfelter;
