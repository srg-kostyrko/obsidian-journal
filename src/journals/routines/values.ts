import { inject } from "@/infrastructure/di";
import {
  type FrontmatterError,
  NoteMetadataService,
  type NoteNotFoundError,
  NotesService,
  type VaultPath,
} from "@/infrastructure/host";
import type { AsyncResult } from "@/infrastructure/result";

import type { Routine } from "./config";

export type RecordableValue = number | "done" | "missed";

export type RoutineValue =
  { kind: "absent" } | { kind: "recorded"; value: RecordableValue } | { kind: "invalid"; raw: unknown };

// No coercion: a stored "4" under a rating is someone else's data, shown as it is.
export function classifyRoutineValue(routine: Routine, properties: Readonly<Record<string, unknown>>): RoutineValue {
  if (!Object.hasOwn(properties, routine.frontmatterKey)) return { kind: "absent" };
  const raw = properties[routine.frontmatterKey];
  switch (routine.kind) {
    case "rating": {
      if (typeof raw === "number" && Number.isSafeInteger(raw) && raw >= routine.start && raw <= routine.end) {
        return { kind: "recorded", value: raw };
      }
      break;
    }
    case "check": {
      if (raw === "done" || raw === "missed") return { kind: "recorded", value: raw };
      break;
    }
    case "number": {
      if (typeof raw === "number" && Number.isFinite(raw)) return { kind: "recorded", value: raw };
      break;
    }
  }
  return { kind: "invalid", raw };
}

export class RoutineValueService {
  readonly #metadata = inject(NoteMetadataService);
  readonly #notes = inject(NotesService);

  read(path: VaultPath, routine: Routine): RoutineValue {
    const metadata = this.#metadata.get(path);
    if (metadata.isNone()) return { kind: "absent" };
    return classifyRoutineValue(routine, metadata.value.properties);
  }

  set(
    path: VaultPath,
    routine: Routine,
    value: RecordableValue,
  ): AsyncResult<void, NoteNotFoundError | FrontmatterError> {
    // Decided against the note's own frontmatter: the metadata cache lags the file, so a read
    // of it can call a just-written value stale and skip a real write.
    return this.#notes.updateFrontmatter(path, (fm) => {
      if (fm[routine.frontmatterKey] !== value) fm[routine.frontmatterKey] = value;
    });
  }

  clear(path: VaultPath, routine: Routine): AsyncResult<void, NoteNotFoundError | FrontmatterError> {
    return this.#notes.updateFrontmatter(path, (fm) => {
      if (Object.hasOwn(fm, routine.frontmatterKey)) delete fm[routine.frontmatterKey];
    });
  }
}
