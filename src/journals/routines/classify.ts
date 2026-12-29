import type { Routine } from "./config";

export type RecordableValue = number | "done" | "missed" | "skipped";

export type RoutineValue =
  { kind: "absent" } | { kind: "recorded"; value: RecordableValue } | { kind: "invalid"; raw: unknown };

/** Whether a property is present but holds nothing, as a template that declares it leaves it. */
export function isEmptyValue(raw: unknown): boolean {
  return raw === null || raw === undefined || raw === "";
}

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
      if (raw === "done" || raw === "missed" || raw === "skipped") return { kind: "recorded", value: raw };
      break;
    }
    case "number": {
      if (typeof raw === "number" && Number.isFinite(raw)) return { kind: "recorded", value: raw };
      break;
    }
  }
  return { kind: "invalid", raw };
}
