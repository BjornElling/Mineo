import { buildFieldHistoryOrigin, immediateCommitCommand, type EditorDispatch } from '../../inputCore/editor/fieldEditorEngine';
import type { EditorLocation } from '../../inputCore/editor/fieldEditorState';
import type { FieldRef } from '../../inputCore/fieldDescriptor';
import { clearField, inputTransaction, inputTransactionStep, setImmediateField } from '../../inputCore/inputReducer';
import { isOffentligOverenskomstId } from '../../data/overenskomstRates';
import type { Fritvalgsvalg } from '../../data/offentligeLoenregler';

/**
 * Valg af overenskomst. En offentlig overenskomst har sine egne satsgrupper, så satsvalgene og feriesatsen fra den tidligere
 * følger ikke med: feltet viser den nyes forvalg eller står tomt. Alt sker i ét fortryd-trin.
 *
 * En privat overenskomst har ingen satsvalg at sætte. De skjulte valg bevares, og et skift til en privat rydder intet.
 */
export const createOverenskomstskiftCommit = (args: Readonly<{
  field: FieldRef<string | undefined>;
  location: EditorLocation;
  nuvaerende: string | undefined;
  satsfelter: Readonly<{
    pensionSatsvalg: FieldRef<string | undefined>;
    fritvalgSatsvalg: FieldRef<Fritvalgsvalg | undefined>;
    ferietillaegSatsvalg: FieldRef<string | undefined>;
    feriePct: FieldRef<number | undefined>;
  }>;
}>): ((value: string | undefined) => EditorDispatch<string | undefined>) => (value) => {
  if (value === undefined || value === args.nuvaerende || !isOffentligOverenskomstId(value)) {
    return immediateCommitCommand(args.field, value, args.location);
  }
  const { pensionSatsvalg, fritvalgSatsvalg, ferietillaegSatsvalg, feriePct } = args.satsfelter;
  return Object.freeze({
    command: inputTransaction([
      inputTransactionStep(setImmediateField(args.field, value)),
      inputTransactionStep(setImmediateField(pensionSatsvalg, undefined)),
      inputTransactionStep(setImmediateField(fritvalgSatsvalg, undefined)),
      inputTransactionStep(setImmediateField(ferietillaegSatsvalg, undefined)),
      inputTransactionStep(clearField(feriePct)),
    ]),
    origin: buildFieldHistoryOrigin(args.location, args.field),
  });
};
