import { z } from 'zod';
import {
  PERSISTED_DATA_VERSION,
  PERSISTED_DATA_VERSION_HISTORY,
} from '../../config/persistenceVersion';
import { PERSISTED_SECTION_KEYS, type PersistedSectionKey, type PersistedSectionMap } from '../../config/persistenceRegistry';
import type { omlaegLoenindkomstSatsTabel } from '../../persistence/loenindkomstSatsTabelMigrering';
import { cloneAndDeepFreeze } from '../../utils/deepFreeze';
import { parseInboundPersistedSection } from '../../utils/inboundPersistedSection';
import {
  createEmptyPersistedInputSections,
  rejectedInputsSchema,
  settledInputBaseSchema,
  type PersistedInputSections,
  type SettledInput,
} from '../settledInput';

// Input-runtime (§2.7): ÉN sessions-envelope. Envelopens struktur er current-only, men canonical
// sektionsdata passerer den samme versionerede inbound-kæde som `.eo`-load. Det er afgørende ved deployment
// midt i en aktiv session: et schema-bump må ikke gøre gårsdagens afsluttede input til tom data.
// Katalog-afhængig XOR-/eksistens-validering ligger på `InputCatalog` og køres af hydration/dispatch.

export const CURRENT_INPUT_ENVELOPE_VERSION = '2';

// Envelopen er current-only, men dens canonical sektionsdata kan stamme fra enhver kendt historisk
// persisted-data-version. Historikken er eksplicit, så en ukendt/fremtidig version aldrig behandles
// som identity, selv hvis dens payload tilfældigvis ligner det aktuelle schema.
const CURRENT_SESSION_SOURCE_VERSIONS = new Set<string>(PERSISTED_DATA_VERSION_HISTORY);

const currentInputEnvelopeSchema = z.object({
  envelopeVersion: z.literal(CURRENT_INPUT_ENVELOPE_VERSION),
  // Versionen er kildens autoritative nøgle til den delte sektionsmigrering. Den må ikke udledes af
  // payloadens form, da samme form kan forekomme i to schema-versioner med forskellig semantik.
  persistedDataVersion: z.string().min(1),
  input: z.object({
    sections: z.record(z.string(), z.unknown()),
    rejectedInputs: rejectedInputsSchema,
  }).strict(),
}).strict().readonly();

export type CurrentInputEnvelope = Readonly<{
  envelopeVersion: typeof CURRENT_INPUT_ENVELOPE_VERSION;
  persistedDataVersion: typeof PERSISTED_DATA_VERSION;
  input: SettledInput;
}>;

/** Serialiserer den aktuelle programversions afsluttede input til den ene sessionsnøgle. */
export const serializeCurrentEnvelope = (input: SettledInput): string => JSON.stringify({
  envelopeVersion: CURRENT_INPUT_ENVELOPE_VERSION,
  persistedDataVersion: PERSISTED_DATA_VERSION,
  input,
} satisfies CurrentInputEnvelope);

/**
 * Parser og normaliserer envelopen. Hver canonical sektion går gennem den fælles kæde
 * migrator → sanitize → schema-parse med envelope-versionens `persistedDataVersion`. Et input, som ikke kan
 * migreres helt uden at strippe en brugeroplysning, afvises fail-closed; bootstrap bevarer da de rå bytes i
 * stedet for at overskrive dem. Returnerer et dybtfrossent `SettledInput` uden katalog-XOR – det udfører
 * `catalog.validateSettledInput` i hydration/dispatch.
 */
export const parseCurrentEnvelope = (raw: string, migrateEo?: typeof omlaegLoenindkomstSatsTabel): SettledInput => {
  const parsed = currentInputEnvelopeSchema.parse(JSON.parse(raw));
  if (!CURRENT_SESSION_SOURCE_VERSIONS.has(parsed.persistedDataVersion)) {
    throw new Error(`Sessionen indeholder en ukendt persisted-data-version: ${parsed.persistedDataVersion}.`);
  }
  const rawSections = parsed.input.sections;

  for (const sectionKey of Object.keys(rawSections)) {
    if (!PERSISTED_SECTION_KEYS.includes(sectionKey as PersistedSectionKey)) {
      throw new Error(`Sessionen indeholder en ukendt sektion: ${sectionKey}.`);
    }
  }

  const sections = {
    ...createEmptyPersistedInputSections(),
  } as Record<PersistedSectionKey, unknown>;
  for (const sectionKey of PERSISTED_SECTION_KEYS) {
    const rawSection = rawSections[sectionKey];
    if (rawSection === undefined || rawSection === null) continue;

    const inbound = parseInboundPersistedSection(sectionKey, rawSection, parsed.persistedDataVersion);
    // `.eo`-load kan vise en eksplicit preflight for strippede felter. Session-bootstrap har ingen
    // sådan godkendelsesflade, så den eneste sikre adfærd er at bevare den rå envelope og låse writes.
    if (
      !inbound.ok
      || inbound.unknownPaths.length > 0
      || inbound.invalidPaths.length > 0
      || inbound.preflightMissingFields.length > 0
    ) {
      throw new Error(`Sessionens sektion ${sectionKey} kan ikke migreres uden datatab.`);
    }
    sections[sectionKey] = inbound.data;
  }

  // Samme tværsektionelle omlægning som `.eo`-load (`fileLoad.ts`): en session fra en ældre version må ikke få en
  // anden satstabel end den samme sag åbnet fra fil. Afviste indtastninger i de gamle satsfelter flyttes med.
  let rejectedInputs = parsed.input.rejectedInputs;
  const eoSection = sections.erstatningsopgoerelse as PersistedSectionMap['erstatningsopgoerelse'] | null | undefined;
  if (migrateEo && eoSection !== null && eoSection !== undefined) {
    const omlagt = migrateEo({
      sourceVersion: parsed.persistedDataVersion,
      erstatningsopgoerelse: eoSection,
      stamdata: (sections.stamdata ?? undefined) as PersistedSectionMap['stamdata'] | undefined,
      rejectedInputs,
    });
    sections.erstatningsopgoerelse = omlagt.erstatningsopgoerelse;
    rejectedInputs = omlagt.rejectedInputs ?? rejectedInputs;
  }

  const normalized = settledInputBaseSchema.parse({
    sections: sections as PersistedInputSections,
    rejectedInputs,
  });
  return cloneAndDeepFreeze(normalized) as SettledInput;
};
