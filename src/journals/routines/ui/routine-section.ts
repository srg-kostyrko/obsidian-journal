import type { Routine } from "../config";
import type { RoutineTarget } from "../values";

export interface RoutineSection {
  readonly journalName: string;
  readonly target: RoutineTarget;
  readonly routines: readonly Routine[];
  readonly heading: string | null;
  readonly readonly: boolean;
}
