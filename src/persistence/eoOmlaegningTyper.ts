import type { RejectedInputs } from '../inputCore/settledInput';
import type { PersistedErstatningsopgoerelseValues, StamdataValues } from '../schemas/formSchemas';

/** Input til en omlægning af en ældre erstatningsopgørelse efter sektionsvalideringen. */
export type EoOmlaegningInput = Readonly<{
  /** Kildens persisted-data-version. Den alene afgør, om et trin gælder. */
  sourceVersion: string;
  erstatningsopgoerelse: PersistedErstatningsopgoerelseValues;
  stamdata: Pick<StamdataValues, 'skadedato'> | undefined;
  /** Kun den aktive session har afviste indtastninger; en `.eo`-fil har ingen. */
  rejectedInputs?: RejectedInputs | undefined;
}>;

export type EoOmlaegningResultat = Readonly<{
  erstatningsopgoerelse: PersistedErstatningsopgoerelseValues;
  rejectedInputs: RejectedInputs | undefined;
}>;

export type EoOmlaegning = (input: EoOmlaegningInput) => EoOmlaegningResultat;
