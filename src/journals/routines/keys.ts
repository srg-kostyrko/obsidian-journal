import { reservedFrontmatterKeys } from "../config";
import { DEFAULT_NOTELET_COUNTER_KEY } from "../notelets/config";

import type { JournalConfig } from "../config";
import type { RoutineId } from "./config";

export function routineKeys(config: Pick<JournalConfig, "routines">): string[] {
  return config.routines.map((routine) => routine.frontmatterKey);
}

/** Every property name a routine on this journal's period notes may not take. */
export function takenRoutineKeys(config: JournalConfig, exceptId?: RoutineId): string[] {
  return [
    ...config.prompts.map((prompt) => prompt.frontmatterKey),
    // Clearing a period note deletes every notelet type's keys, so a shared one would erase routine values.
    ...Object.values(config.notelets).flatMap((type) => [
      type.counter.frontmatterKey,
      ...type.prompts.map((prompt) => prompt.frontmatterKey),
    ]),
    // A notelet type added later takes this counter key unasked.
    DEFAULT_NOTELET_COUNTER_KEY,
    ...config.numbering.sources.map((source) => source.frontmatterKey),
    ...reservedFrontmatterKeys(config),
    ...routineKeys({ routines: config.routines.filter((routine) => routine.id !== exceptId) }),
  ].filter((key) => key !== "");
}
