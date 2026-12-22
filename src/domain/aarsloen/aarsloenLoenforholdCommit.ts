import { buildFieldHistoryOrigin, immediateCommitCommand, type EditorDispatch } from '../../inputCore/editor/fieldEditorEngine';
import type { EditorLocation } from '../../inputCore/editor/fieldEditorState';
import type { FieldRef } from '../../inputCore/fieldDescriptor';
import { inputTransaction, inputTransactionStep, setImmediateField } from '../../inputCore/inputReducer';
import { aarsloenRetTilSjetteFerieugeField } from '../../inputCore/catalog/aarsloenDescriptors';
import type { AarsloenValues } from '../../schemas/formSchemas';
import { erAarsloenSjetteFerieugeISatsen } from '../policies/aarsloenPolicy';

/**
 * Et valg i «Lønforhold». Statens timelønnede har kun 6. ferieuge med ret til fuld løn under sygdom, så svaret begynder som
 * Nej, når valget gør dem til det, og som Ja igen, når det ikke længere gælder. Årslønnens svar kan ikke stå åbent, og et
 * stående Ja ville lægge en ferieuge til, som ingen har taget stilling til. Alt sker i ét fortryd-trin.
 */
export const createAarsloenLoenforholdCommit = <T,>(args: Readonly<{
  values: AarsloenValues;
  field: FieldRef<T>;
  location: EditorLocation;
  efter: (value: T) => Partial<AarsloenValues>;
  /** Valgets egen dispatch, når det også ændrer andre felter. */
  base?: (value: T) => EditorDispatch<T>;
}>): ((value: T) => EditorDispatch<T>) => (value) => {
  const dispatch = args.base?.(value) ?? immediateCommitCommand(args.field, value, args.location);
  const efter = erAarsloenSjetteFerieugeISatsen({ ...args.values, ...args.efter(value) });
  if (efter === erAarsloenSjetteFerieugeISatsen(args.values)) return dispatch;
  return Object.freeze({
    command: inputTransaction([
      inputTransactionStep(dispatch.command),
      inputTransactionStep(setImmediateField(aarsloenRetTilSjetteFerieugeField.bind(), !efter)),
    ]),
    origin: buildFieldHistoryOrigin(args.location, args.field),
  });
};
