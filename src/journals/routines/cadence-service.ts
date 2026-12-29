import { CalendarDate, periodOfKind, type AnchorString } from "@/calendar";
import { inject } from "@/infrastructure/di";
import type { VaultPath } from "@/infrastructure/host";

import { JournalsIndex } from "../journals-index";
import { JournalsRepository } from "../repository";
import { TimelineService } from "../timeline";

import { cadencePeriod, judgeCadence, type Cadence, type CadenceDay, type CadenceVerdict } from "./cadence";
import { RoutineValueService, type RoutineTarget } from "./values";

import type { Routine } from "./config";

export class RoutineCadenceService {
  readonly #values = inject(RoutineValueService);
  readonly #journals = inject(JournalsRepository);
  readonly #index = inject(JournalsIndex);
  readonly #timeline = inject(TimelineService);

  #period(target: RoutineTarget, cadence: Cadence) {
    return periodOfKind(cadencePeriod(cadence), CalendarDate.fromAnchor(target.anchor));
  }

  #notesIn(target: RoutineTarget, cadence: Cadence): ReadonlyMap<AnchorString, VaultPath> {
    const { start, end } = this.#period(target, cadence);
    const notes = new Map(this.#index.getRange(target.journalName, start.toAnchor(), end.toAnchor()));
    if (target.path !== undefined) notes.set(target.anchor, target.path);
    return notes;
  }

  #answerIn(path: VaultPath, routine: Routine): CadenceDay["answer"] {
    const value = this.#values.read(path, routine);
    if (value.kind !== "recorded") return "none";
    return value.value === "done" || value.value === "skipped" ? value.value : "none";
  }

  /** The cadence a routine is judged by; a journal whose periods are not days has none to give. */
  cadenceOf(journalName: string, routine: Routine): Cadence | undefined {
    if (routine.kind !== "check") return undefined;
    const isDaily = this.#journals.get(journalName).getOrUndefined()?.write.type === "day";
    return isDaily ? routine.cadence : undefined;
  }

  /** Reads the cadences of one journal's routines by their ids. */
  lookupFor(journalName: string): (routineId: string) => Cadence | undefined {
    const routines = this.#journals.get(journalName).getOrUndefined()?.routines ?? [];
    return (routineId) => {
      const routine = routines.find((candidate) => candidate.id === routineId);
      return routine === undefined ? undefined : this.cadenceOf(journalName, routine);
    };
  }

  verdictFor(target: RoutineTarget, routine: Routine): CadenceVerdict | undefined {
    const cadence = this.cadenceOf(target.journalName, routine);
    if (cadence === undefined) return undefined;
    const notes = this.#notesIn(target, cadence);
    const days: CadenceDay[] = [];
    for (const date of this.#period(target, cadence).days()) {
      const anchor = date.toAnchor();
      if (!this.#timeline.contains(target.journalName, anchor)) continue;
      const path = notes.get(anchor);
      days.push({ weekday: date.weekday(), answer: path === undefined ? "none" : this.#answerIn(path, routine) });
    }
    return judgeCadence(cadence, days);
  }

  /** The notes whose change can alter these routines' values or verdicts, the target's own included. */
  notesFor(target: RoutineTarget, routines: readonly Routine[]): ReadonlySet<VaultPath> {
    const paths = new Set<VaultPath>();
    const own = this.#values.notePathFor(target);
    if (own.isSome()) paths.add(own.value);
    for (const routine of routines) {
      const cadence = this.cadenceOf(target.journalName, routine);
      if (cadence === undefined) continue;
      for (const path of this.#notesIn(target, cadence).values()) paths.add(path);
    }
    return paths;
  }
}
