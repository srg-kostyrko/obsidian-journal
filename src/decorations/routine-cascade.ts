import { cascadeDecorations, type CascadeResult } from "./decoration-cascade";
import { withoutRoutine } from "./ramp";

import type { JournalDecoration } from "./config";

/** What a journal's decorations become once the routine is gone. */
export function dropRoutine(decorations: readonly JournalDecoration[], routineId: string): CascadeResult {
  return cascadeDecorations(
    decorations,
    (condition) =>
      condition.type === "routine" && condition.routineId === routineId
        ? { kind: "dead" }
        : { kind: "keep", condition },
    (styles) => {
      const next = styles.flatMap((style) => withoutRoutine(style, routineId) ?? []);
      return next.length === styles.length && next.every((style, i) => style === styles[i]) ? styles : next;
    },
  );
}
