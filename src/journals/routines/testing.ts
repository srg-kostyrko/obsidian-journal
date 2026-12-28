import type { Routine, RoutineId } from "./config";

type Of<K extends Routine["kind"]> = Extract<Routine, { kind: K }>;

/** A 1–5 rating under `mood`. */
export function buildRating(overrides: Partial<Of<"rating">> = {}): Of<"rating"> {
  return {
    id: "mood-id" as RoutineId,
    name: "Mood",
    frontmatterKey: "mood",
    kind: "rating",
    start: 1,
    end: 5,
    labels: {},
    ...overrides,
  };
}

export function buildCheck(overrides: Partial<Of<"check">> = {}): Of<"check"> {
  return { id: "gym-id" as RoutineId, name: "Gym", frontmatterKey: "gym", kind: "check", ...overrides };
}

export function buildNumber(overrides: Partial<Of<"number">> = {}): Of<"number"> {
  return {
    id: "water-id" as RoutineId,
    name: "Water",
    frontmatterKey: "water",
    kind: "number",
    unit: "glasses",
    ...overrides,
  };
}
