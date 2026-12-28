import type { Routine } from "@/journals/routines/config";

/** A compared value the way the routine presents it: a point with its label, a number with its unit. */
export function routineValueText(routine: Routine | undefined, value: number): string {
  if (routine?.kind === "rating") {
    const label = routine.labels[String(value)];
    return label === undefined || label === "" ? String(value) : `${String(value)} (${label})`;
  }
  if (routine?.kind === "number" && routine.unit !== "") return `${String(value)} ${routine.unit}`;
  return String(value);
}
