import { match } from "ts-pattern";

import type { NoteMetadata } from "@/infrastructure/host";
import { classifyRoutineValue, isEmptyValue } from "@/journals/routines/classify";
import { ratingPoints, type Routine } from "@/journals/routines/config";

import { isGoalCondition } from "./routine-goal";

import type { JournalDecorationRoutineCondition } from "./config";

export function checkRoutine(
  condition: JournalDecorationRoutineCondition,
  routine: Routine | undefined,
  metadata: NoteMetadata | null,
): boolean {
  // A goal is about a week or a month, which one note cannot answer: the engine judges it apart.
  if (isGoalCondition(condition)) return false;
  if (routine === undefined || metadata === null) return false;
  const recorded = classifyRoutineValue(routine, metadata.properties);
  if (condition.condition === "not-recorded") {
    // A template that pre-declares the property leaves it empty, which reads as invalid.
    return recorded.kind === "absent" || (recorded.kind === "invalid" && isEmptyValue(recorded.raw));
  }
  if (recorded.kind !== "recorded") return false;
  const { value } = recorded;
  return match(condition)
    .with({ condition: "recorded" }, () => true)
    .with({ condition: "not-recorded" }, { condition: "met" }, { condition: "partly-met" }, () => false)
    .with({ condition: "done" }, { condition: "missed" }, { condition: "skipped" }, (c) => value === c.condition)
    .with({ condition: "eq" }, (c) => value === c.value)
    .with({ condition: "gte" }, (c) => typeof value === "number" && value >= c.value)
    .with({ condition: "lte" }, (c) => typeof value === "number" && value <= c.value)
    .exhaustive();
}

/** False when nothing the routine records now can satisfy the condition. */
export function routineConditionFits(condition: JournalDecorationRoutineCondition, routine: Routine): boolean {
  return match(condition)
    .with({ condition: "recorded" }, { condition: "not-recorded" }, () => true)
    .with({ condition: "done" }, { condition: "missed" }, { condition: "skipped" }, () => routine.kind === "check")
    .with(
      { condition: "met" },
      { condition: "partly-met" },
      () => routine.kind === "check" && routine.cadence !== undefined,
    )
    .otherwise((c) => {
      if (routine.kind === "check") return false;
      if (routine.kind === "number") return true;
      return ratingPoints(routine).some((point) =>
        checkRoutine(c, routine, { title: "", tags: [], properties: { [routine.frontmatterKey]: point } }),
      );
    });
}
