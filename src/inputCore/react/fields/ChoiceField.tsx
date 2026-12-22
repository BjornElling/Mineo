import * as React from 'react';
import type { SxProps, Theme } from '@mui/material/styles';
import StyledDropdown, {
  StyledDropdownDivider,
  type StyledDropdownValue,
} from '../../../components/inputs/StyledDropdown';
import type { FieldRef } from '../../fieldDescriptor';
import type { EditorLocation } from '../../editor/fieldEditorState';
import { useFieldEditor, type ImmediateCommitOverride } from '../useFieldEditor';
import { useRestoreTargetAttributes } from '../historyRestoreTarget';
import { resolveFieldIssueText } from '../fieldIssueText';
import type { FieldIssue } from '../../inputIssue';
import type { FieldWarning } from '../../fieldWarning';
import { useFieldLabel } from '../useFieldLabel';
import { resolveChoiceAllowEmpty } from './choiceEmptinessPolicy';

// Choice-felt (§1.3/§2.6): dropdown committer STRAKS via `commitImmediate` – ingen draft/settle-fase.
// Modtager kun sin `field`/`location` og sine options som children. Den viste værdi læses fra den afsluttede
// revision gennem editor-controlleren; valget dispatcher `setImmediateField` (som kører den styrende-valg-
// oprydning atomisk, §2.6). `StyledDropdown` ejer selv sin popover-interaktion og keyboard-navigation.

export type ChoiceFieldProps<
  TValue extends StyledDropdownValue,
  TCanonical extends TValue | undefined = TValue | undefined,
> = Readonly<{
  field: FieldRef<TCanonical>;
  location: EditorLocation;

  children?: React.ReactNode;
  placeholder?: string;
  width?: number | string;
  name?: string;
  disabled?: boolean;
  getOptionLabel?: (value: TValue) => string;
  /** UI-sentinel som vises for canonical tomhed; valg af værdien rydder feltet (fx EO-filterets "ALLE"). */
  emptyUiValue?: NoInfer<TValue>;
/**
 * Om det tomme placeholder-valg tilbydes.
 *
 * **Udledes af feltets codec.** Et `requiredChoice`-codec HAR en gyldig tomværdi ('dage', 'maaned' …) og
 * kan derfor pr. konstruktion ikke ryddes; et `selection`-codec kan. Et håndskrevet `allowEmpty={false}` pr.
 * kaldssted er skrøbeligt: en glemt prop lader brugeren rydde et påkrævet felt med Delete, og fejlen dukker
 * først op som et kast langt senere. Proppen kan stadig SKÆRPE et valgfrit felt (et domæne, der kræver et valg), men aldrig løsne et
 * påkrævet – det afvises.
 */
  allowEmpty?: boolean;
  sx?: SxProps<Theme>;
  listboxSx?: SxProps<Theme>;
  optionSx?: SxProps<Theme>;
  iconSx?: SxProps<Theme>;
  containerSx?: SxProps<Theme>;
  /** Domænespecifik atomisk immediate-commit, når valget samtidig skal ændre rækkestruktur. */
  immediateCommitOverride?: ImmediateCommitOverride<TCanonical>;
  /**
   * Et projekteret kryds-felt-issue (fx reguleringsgrundlagets dækning), som domænet adresserer til
   * netop dette valg. Feltets eget issue har forrang (§1.8) – samme kontrakt som `DateField`.
   */
  crossFieldIssue?: FieldIssue;
  /** Ikke-blokerende feltadvarsel (gul ring + tooltip) – samme kontrakt som `TextField`/`DateField`. */
  warning?: FieldWarning;
  /**
   * Den værdi, listen viser, når feltet selv er tomt og læses som et udgangspunkt fra et andet valg. Kun visning: et valg
   * gemmes altid i feltet. Samme kontrakt som `MappedToggleField.shownValue`.
   */
  shownValue?: NoInfer<TValue>;
}>;

const ChoiceField = <
  TValue extends StyledDropdownValue,
  TCanonical extends TValue | undefined = TValue | undefined,
>({
  field,
  location,
  children,
  placeholder,
  width,
  name,
  disabled,
  getOptionLabel,
  emptyUiValue,
  allowEmpty,
  sx,
  listboxSx,
  optionSx,
  iconSx,
  containerSx,
  immediateCommitOverride,
  crossFieldIssue,
  warning,
  shownValue,
}: ChoiceFieldProps<TValue, TCanonical>): React.ReactElement => {
  const accessibleName = useFieldLabel(field);
  const resolvedAllowEmpty = resolveChoiceAllowEmpty(field, allowEmpty, 'ChoiceField');
  const controller = useFieldEditor(field, location, undefined, undefined, immediateCommitOverride);
  const restoreTargetAttributes = useRestoreTargetAttributes(field.address, location);

  const handleChange = React.useCallback(
    (e: { target: { value: TValue | undefined } }) => {
      const next = e.target.value;
      // Tom-valg (placeholder) rydder feltet; ellers immediate-commit af den valgte værdi. Med `allowEmpty=false`
      // udsteder dropdownen aldrig `undefined`, så clear-grenen nås ikke for et påkrævet felt.
      if (next === undefined || (emptyUiValue !== undefined && Object.is(next, emptyUiValue))) {
        controller.clearImmediate();
        return;
      }
      controller.commitImmediate(next as TCanonical);
    },
    [controller, emptyUiValue]
  );

  const issueText = resolveFieldIssueText(controller.issue, crossFieldIssue);
  const hasError = issueText.message !== undefined;

  // `allowEmpty=false` kræver en defineret værdi; descriptorens tomværdi (fx 'dage') er den gyldige default.
  // Et vist udgangspunkt er også en værdi, så listen har ingen tom mulighed ved siden af det.
  if (!resolvedAllowEmpty || emptyUiValue !== undefined || shownValue !== undefined) {
    const value: TValue | undefined = controller.value ?? shownValue;
    if (value === undefined && emptyUiValue === undefined) {
      throw new Error(`ChoiceField(${field.descriptor.id}): allowEmpty=false kræver en defineret værdi`);
    }
    return (
      <StyledDropdown<TValue>
        ariaLabel={accessibleName}
        name={name}
        allowEmpty={false}
        value={value ?? emptyUiValue as TValue}
        onChange={handleChange}
        width={width}
        disabled={disabled}
        getOptionLabel={getOptionLabel}
        expectedOptionValues={field.descriptor.codec.options}
        error={hasError}
        helperText={issueText.message ?? ''}
        {...(issueText.tooltip === undefined ? {} : { tooltipText: issueText.tooltip })}
        {...(warning === undefined ? {} : { warning })}
        restoreTargetAttributes={restoreTargetAttributes}
        sx={sx}
        listboxSx={listboxSx}
        optionSx={optionSx}
        iconSx={iconSx}
        containerSx={containerSx}
      >
        {children}
      </StyledDropdown>
    );
  }

  return (
    <StyledDropdown<TValue>
      ariaLabel={accessibleName}
      name={name}
      value={controller.value}
      onChange={handleChange}
      placeholder={placeholder}
      width={width}
      disabled={disabled}
      getOptionLabel={getOptionLabel}
      expectedOptionValues={field.descriptor.codec.options}
      error={hasError}
      helperText={issueText.message ?? ''}
      {...(issueText.tooltip === undefined ? {} : { tooltipText: issueText.tooltip })}
      {...(warning === undefined ? {} : { warning })}
      restoreTargetAttributes={restoreTargetAttributes}
      sx={sx}
      listboxSx={listboxSx}
      optionSx={optionSx}
      iconSx={iconSx}
      containerSx={containerSx}
    >
      {children}
    </StyledDropdown>
  );
};

ChoiceField.displayName = 'ChoiceField';

/** Visuel gruppeseparator til options; den bærer ingen persisted state. */
export const ChoiceDivider = StyledDropdownDivider;

export default ChoiceField;
