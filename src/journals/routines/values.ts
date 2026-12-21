import { reactive } from "vue";

import type { AnchorString } from "@/calendar";
import { inject } from "@/infrastructure/di";
import { Flows } from "@/infrastructure/flows";
import {
  type FrontmatterError,
  NoteMetadataService,
  type NoteNotFoundError,
  NotesService,
  type VaultPath,
} from "@/infrastructure/host";
import { attempt, type AsyncResult, Option } from "@/infrastructure/result";

import { EnsureJournalEntryFlow } from "../flows/ensure-journal-entry.flow";
import { JournalsIndex } from "../journals-index";
import { TimelineService } from "../timeline";

import type { Routine } from "./config";

export type RecordableValue = number | "done" | "missed";

export interface RoutineTarget {
  readonly journalName: string;
  readonly anchor: AnchorString;
  readonly path?: VaultPath;
}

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
  readonly #index = inject(JournalsIndex);
  readonly #timeline = inject(TimelineService);
  readonly #flows = inject(Flows);
  readonly #pending = reactive(new Set<string>());

  #write(
    path: VaultPath,
    routine: Routine,
    change: RecordableValue | "clear",
  ): AsyncResult<void, NoteNotFoundError | FrontmatterError> {
    return change === "clear" ? this.clear(path, routine) : this.set(path, routine, change);
  }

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

  notePathFor(target: RoutineTarget): Option<VaultPath> {
    if (target.path !== undefined) return Option.some(target.path);
    return this.#index
      .entryByAnchor(target.journalName, target.anchor)
      .flatMap((entry) => this.#notes.find(entry.path))
      .map((note) => note.path);
  }

  canCreate(target: RoutineTarget): boolean {
    return this.#timeline.contains(target.journalName, target.anchor);
  }

  isPending(target: RoutineTarget): boolean {
    return this.#pending.has(pendingKey(target));
  }

  record(
    target: RoutineTarget,
    routine: Routine,
    change: RecordableValue | "clear",
  ): AsyncResult<void, NoteNotFoundError | FrontmatterError> {
    return attempt.in(this, async function* (this: RoutineValueService) {
      const existing = this.notePathFor(target);
      if (existing.isSome()) return yield* this.#write(existing.value, routine, change);
      if (change === "clear") return;

      const key = pendingKey(target);
      if (this.#pending.has(key)) return;
      this.#pending.add(key);
      let created;
      try {
        created = await this.#flows.invoke(EnsureJournalEntryFlow, {
          journalName: target.journalName,
          anchor: target.anchor,
        });
      } finally {
        this.#pending.delete(key);
      }
      // The flow layer has already told the user about a real failure.
      if (created.isErr()) return;
      return yield* this.#write(created.value.path, routine, change);
    });
  }
}

const KEY_SEPARATOR = "\0";

function pendingKey(target: RoutineTarget): string {
  return `${target.journalName}${KEY_SEPARATOR}${target.anchor}`;
}
