import { match } from "ts-pattern";

import type { NoteMetadata } from "@/infrastructure/host";
import { classifyRoutineValue } from "@/journals/routines/classify";
import { ratingPoints, type Routine } from "@/journals/routines/config";

import type { JournalDecorationRoutineCondition } from "./config";

export function checkRoutine(
  condition: JournalDecorationRoutineCondition,
  routine: Routine | undefined,
  metadata: NoteMetadata | null,
): boolean {
  if (routine === undefined || metadata === null) return false;
  const recorded = classifyRoutineValue(routine, metadata.properties);
  if (condition.condition === "not-recorded") {
    // A template that pre-declares the property leaves it empty, which reads as invalid.
    return recorded.kind === "absent" || (recorded.kind === "invalid" && isEmpty(recorded.raw));
  }
  if (recorded.kind !== "recorded") return false;
  const { value } = recorded;
  return match(condition)
    .with({ condition: "recorded" }, () => true)
    .with({ condition: "not-recorded" }, () => false)
    .with({ condition: "done" }, { condition: "missed" }, (c) => value === c.condition)
    .with({ condition: "eq" }, (c) => value === c.value)
    .with({ condition: "gte" }, (c) => typeof value === "number" && value >= c.value)
    .with({ condition: "lte" }, (c) => typeof value === "number" && value <= c.value)
    .exhaustive();
}

function isEmpty(raw: unknown): boolean {
  return raw === null || raw === undefined || raw === "";
}

/** False when nothing the routine records now can satisfy the condition. */
export function routineConditionFits(condition: JournalDecorationRoutineCondition, routine: Routine): boolean {
  return match(condition)
    .with({ condition: "recorded" }, { condition: "not-recorded" }, () => true)
    .with({ condition: "done" }, { condition: "missed" }, () => routine.kind === "check")
    .otherwise((c) => {
      if (routine.kind === "check") return false;
      if (routine.kind === "number") return true;
      return ratingPoints(routine).some((point) =>
        checkRoutine(c, routine, { title: "", tags: [], properties: { [routine.frontmatterKey]: point } }),
      );
    });
}
