import type * as React from 'react';
import { Box, MenuItem, Typography } from '@mui/material';
import ChoiceField from '../../../inputCore/react/fields/ChoiceField';
import PercentField, { DerivedPercentField } from '../../../inputCore/react/fields/PercentField';
import type { EditorLocation } from '../../../inputCore/editor/fieldEditorState';
import type { FieldRef } from '../../../inputCore/fieldDescriptor';
import type { FieldWarning } from '../../../inputCore/fieldWarning';
import type { FieldIssue } from '../../../inputCore/inputIssue';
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

const Note = ({ children }: Readonly<{ children: React.ReactNode }>) => (
  <Typography sx={{ fontSize: '13px', color: 'var(--color-text-secondary)', textAlign: 'right' }}>{children}</Typography>
);

type SatsRowProps<TValg extends string> = Readonly<{
  label: string;
  visning: Satsfeltvisning;
  valg?: Binding<TValg>;
  procent: Binding<number>;
  feedbackFor: <T>(field: FieldRef<T>) => Feltfeedback;
}>;

const SatsRow = <TValg extends string>({ label, visning, valg, procent, feedbackFor }: SatsRowProps<TValg>): React.ReactElement => {
  const noter = visning.slags === 'laast' ? [] : visning.noter;
  const visProcentfelt = visning.slags === 'aabent' || (visning.slags === 'liste' && visning.visProcentfelt);
  return (
    <Box className="row--label-right-hover" sx={noter.length === 0 ? undefined : { py: '2px' }}>
      <Typography className="row--text">{`${label}:`}</Typography>
      <Box className="row--label-right-hover__content">
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            {visning.slags === 'liste' && valg !== undefined ? (
              <ChoiceField<string>
                // Listens værdier kommer fra satsvisningen; codecet afgør, hvilke af dem feltet kan gemme.
                field={valg.field as FieldRef<string | undefined>}
                location={valg.location}
                name={valg.name}
                width={500}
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
          </Box>
          {noter.map((note) => <Note key={note}>{note}</Note>)}
        </Box>
      </Box>
    </Box>
  );
};

/**
 * Satsfelterne, når de offentlige lønregler gælder: én række pr. sats med liste, åbent felt eller låst værdi. Hvad hver række
 * viser, er afgjort i `domain/loen/satsvalg.ts`. Fælles for Lønindkomst, Årsløn og angivet løn.
 */
const OffentligeSatsfelter = ({ visning, bindinger, ferieydelseTekst, feedbackFor }: Readonly<{
  visning: OffentligSatsvisning;
  bindinger: OffentligeSatsbindinger;
  /** Hvad ferietillægget bliver til i hver tilstand. */
  ferieydelseTekst?: string | undefined;
  feedbackFor: <T>(field: FieldRef<T>) => Feltfeedback;
}>) => {
  const feriePctLabel = useFieldLabel(bindinger.feriePct.field);
  const { satsfelter, storeBededag } = visning;
  return (
    <>
      <SatsRow label="Arbejdsgivers pensionsbidrag" visning={satsfelter.pension} valg={bindinger.pensionSatsvalg} procent={bindinger.pensionPct} feedbackFor={feedbackFor} />
      <SatsRow label="Fritvalg" visning={satsfelter.fritvalg} valg={bindinger.fritvalgSatsvalg} procent={bindinger.fritvalgPct} feedbackFor={feedbackFor} />
      <SatsRow label={feriePctLabel} visning={satsfelter.ferieydelse} valg={bindinger.ferietillaegSatsvalg} procent={bindinger.feriePct} feedbackFor={feedbackFor} />
      {ferieydelseTekst === undefined ? null : (
        <Box className="row--label-right-hover">
          <Typography className="row--text">{ferieydelseTekst}</Typography>
        </Box>
      )}
      {bindinger.shSo === undefined ? null : (
        <>
          <SatsRow label="SH/SO-sats" visning={satsfelter.shSo} procent={bindinger.shSo.shSoPct} feedbackFor={feedbackFor} />
          <Box className="row--label-right-hover">
            <Typography className="row--text">Store Bededagstillæg:</Typography>
            <Box className="row--label-right-hover__content">
              <DerivedPercentField
                value={storeBededag.pct}
                accessibleName="Store Bededagstillæg"
                {...(storeBededag.forklaring === undefined ? {} : { infoTooltipText: storeBededag.forklaring })}
                name={bindinger.shSo.storeBededagName}
                sx={PROCENTFELT_SX}
              />
            </Box>
          </Box>
        </>
      )}
    </>
  );
};

export default OffentligeSatsfelter;
