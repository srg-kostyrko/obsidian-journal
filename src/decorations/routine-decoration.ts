import type { Routine } from "@/journals/routines/config";

import { defaultRamp, defaultStyle } from "./defaults";

import type { JournalDecoration, JournalDecorationRoutineCondition, JournalDecorationStyle } from "./config";

/** An ordinary decoration to start from for showing a routine on the calendar. */
export function decorationForRoutine(routine: Routine): JournalDecoration {
  const on = (condition: "recorded" | "done"): JournalDecorationRoutineCondition => ({
    type: "routine",
    routineId: routine.id,
    condition,
  });
  if (routine.kind === "check") {
    const dot = { ...defaultStyle("shape"), color: { type: "theme" as const, name: "text-success" } };
    return { name: routine.name, mode: "and", conditions: [on("done")], styles: [dot] };
  }
  const style: JournalDecorationStyle =
    routine.kind === "rating" ? { type: "background", color: defaultRamp("fill", routine.id) } : defaultStyle("shape");
  return { name: routine.name, mode: "and", conditions: [on("recorded")], styles: [style] };
}
