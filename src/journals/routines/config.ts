import { nanoid } from "nanoid";
import * as v from "valibot";

import { climb } from "@/settings/repair";

import { cadenceSchema } from "./cadence";
import { numberGoalSchema } from "./number-goal";

export const MAX_RATING_POINTS = 10;

export type RoutineId = string & { readonly __routineId: true };

const routineIdSchema = v.pipe(
  v.string(),
  v.minLength(1),
  v.transform((s) => s as RoutineId),
  climb("anything outside the journal refers to a routine by its id"),
);

const routineBase = v.object({
  id: routineIdSchema,
  name: v.pipe(v.string(), v.minLength(1), climb("a routine has no inert name")),
  frontmatterKey: v.pipe(v.string(), v.minLength(1), climb("the notes already carry its values under this key")),
  // Fences are never rewritten on a rename, so the ones naming an old property are found through these.
  formerKeys: v.optional(v.array(v.string())),
});

const scaleEnd = v.pipe(v.number(), v.integer(), climb("a default scale would reinterpret every stored value"));

// On the option, not the list: an issue here costs this one routine, where a check on the list
// would cost the journal every routine it holds.
const ratingSchema = v.pipe(
  v.object({
    ...routineBase.entries,
    kind: v.pipe(v.literal("rating"), climb("discriminant")),
    start: scaleEnd,
    end: scaleEnd,
    // Keyed by point value and not bounded by the scale, so narrowing then widening restores them.
    labels: v.optional(v.record(v.string(), v.string()), () => ({})),
  }),
  v.check(
    ({ start, end }) => end > start && end - start + 1 <= MAX_RATING_POINTS,
    `a rating scale runs upward over at most ${String(MAX_RATING_POINTS)} points`,
  ),
);

export const routineSchema = v.variant("kind", [
  ratingSchema,
  v.object({
    ...routineBase.entries,
    kind: v.pipe(v.literal("check"), climb("discriminant")),
    cadence: v.optional(cadenceSchema),
  }),
  v.object({
    ...routineBase.entries,
    kind: v.pipe(v.literal("number"), climb("discriminant")),
    unit: v.optional(v.string(), ""),
    goal: v.optional(numberGoalSchema),
  }),
]);

export const routinesSchema = v.pipe(
  v.array(routineSchema),
  v.check((value) => new Set(value.map((r) => r.id)).size === value.length, "routine `id` values must be unique"),
  v.check(
    (value) => new Set(value.map((r) => r.frontmatterKey)).size === value.length,
    "routine `frontmatterKey` values must be unique",
  ),
);

export type Routine = v.InferOutput<typeof routineSchema>;
export type RoutineKind = Routine["kind"];
export type RatingRoutine = Extract<Routine, { kind: "rating" }>;

export function ratingPoints(routine: Pick<RatingRoutine, "start" | "end">): number[] {
  return Array.from({ length: routine.end - routine.start + 1 }, (_, index) => routine.start + index);
}

/** The scale a form's two ends describe, if a rating can use it. */
export function scaleOf(entered: { start: unknown; end: unknown }): { start: number; end: number } | undefined {
  const { start, end } = entered;
  if (typeof start !== "number" || typeof end !== "number") return undefined;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return undefined;
  return end > start && end - start + 1 <= MAX_RATING_POINTS ? { start, end } : undefined;
}

export function newRoutineId(): RoutineId {
  return nanoid<RoutineId>();
}
