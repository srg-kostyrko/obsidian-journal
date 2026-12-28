import { cascadeConditions, type CascadeResult } from "./condition-cascade";

import type { JournalDecoration } from "./config";

/** What a journal's decorations become once the routine is gone. */
export function dropRoutine(decorations: readonly JournalDecoration[], routineId: string): CascadeResult {
  return cascadeConditions(decorations, (condition) =>
    condition.type === "routine" && condition.routineId === routineId ? { kind: "dead" } : { kind: "keep", condition },
  );
}
