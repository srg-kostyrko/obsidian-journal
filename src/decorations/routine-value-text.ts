import { m } from "@/i18n";
import type { RecordableValue } from "@/journals/routines/classify";
import type { Routine } from "@/journals/routines/config";

/** A value the way the routine presents it: a point with its label, a number with its unit, a check's answer. */
export function routineValueText(routine: Routine | undefined, value: RecordableValue): string {
  if (typeof value === "string") return m.routine_row_check_value({ value });
  if (routine?.kind === "rating") {
    const label = routine.labels[String(value)];
    return label === undefined || label === "" ? String(value) : `${String(value)} (${label})`;
  }
  if (routine?.kind === "number" && routine.unit !== "") return `${String(value)} ${routine.unit}`;
  return String(value);
}
