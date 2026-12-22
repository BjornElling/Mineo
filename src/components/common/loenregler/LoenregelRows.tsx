import type * as React from 'react';
import { Box, MenuItem, Typography } from '@mui/material';
import ChoiceField from '../../../inputCore/react/fields/ChoiceField';
import type { EditorLocation } from '../../../inputCore/editor/fieldEditorState';
import type { FieldRef } from '../../../inputCore/fieldDescriptor';
import type { FieldWarning } from '../../../inputCore/fieldWarning';
import type { ImmediateCommitOverride } from '../../../inputCore/react/useFieldEditor';
import type { OffentligtOmraade } from '../../../data/offentligeLoenregler';
import type { Ansaettelsesform, Arbejdsgiver } from '../../../schemas/formSchemas';
import {
  ansaettelsesformEnum,
  arbejdsgiverEnum,
  offentligtOmraadeEnum,
} from '../../../schemas/formSchemas/enumSchemas';
import { resolveVistAnsaettelsesform, resolveVistArbejdsgiver, type Arbejdsgivervalg } from '../../../domain/loen/loenpakkeregler';

/**
 * Spørgsmålene, der afgør, om de private eller de offentlige lønregler gælder. Fælles for Lønindkomst, Årsløn og angivet løn.
 * Hvornår de stilles, afgøres af `resolveRelevanteLoenregelfelter`, som også er felternes relevans.
 */

type ValgProps<T extends string> = Readonly<{
  field: FieldRef<T | undefined>;
  location: EditorLocation;
  name: string;
  /** Når valget også ændrer andre felter eller først skal bekræftes. */
  commit?: ImmediateCommitOverride<T | undefined>;
  warning?: FieldWarning;
}>;

const ValgRow = <T extends string>({
  label, options, shownValue, field, location, name, commit, warning,
}: ValgProps<T> & Readonly<{ label: string; options: readonly T[]; shownValue?: NoInfer<T> }>): React.ReactElement => (
  <Box className="row--label-right-hover">
    <Typography className="row--text">{label}</Typography>
    <Box className="row--label-right-hover__content">
      <ChoiceField<T>
        field={field}
        location={location}
        name={name}
        width={185}
        placeholder="Vælg..."
        {...(shownValue === undefined ? {} : { shownValue })}
        {...(commit === undefined ? {} : { immediateCommitOverride: commit })}
        {...(warning === undefined ? {} : { warning })}
      >
        {options.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
      </ChoiceField>
    </Box>
  </Box>
);

/** Uden et eget svar viser feltet det, der følger af en valgt overenskomst. */
export const ArbejdsgiverRow = ({ valg, ...binding }: ValgProps<Arbejdsgiver> & Readonly<{ valg: Arbejdsgivervalg }>) => {
  const vist = resolveVistArbejdsgiver(valg);
  return (
    <ValgRow
      label="Arbejdsgiver"
      options={arbejdsgiverEnum.options}
      {...binding}
      {...(vist === undefined ? {} : { shownValue: vist })}
    />
  );
};

export const OffentligtOmraadeRow = (binding: ValgProps<OffentligtOmraade>) => (
  <ValgRow label="Offentligt område" options={offentligtOmraadeEnum.options} {...binding} />
);

export const AnsaettelsesformRow = ({ valg, ...binding }: ValgProps<Ansaettelsesform> & Readonly<{
  valg: Readonly<{ ansaettelsesform?: Ansaettelsesform | undefined }>;
}>) => (
  <ValgRow
    label="Månedslønnet eller timelønnet"
    options={ansaettelsesformEnum.options}
    shownValue={resolveVistAnsaettelsesform(valg)}
    {...binding}
  />
);
