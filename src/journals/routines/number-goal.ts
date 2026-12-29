import * as v from "valibot";

import { climb } from "@/settings/repair";

const restatesGoal = "a repaired part would judge the notes by a goal nobody set";

const GOAL_TYPES = ["at-least", "at-most"] as const;
type GoalType = (typeof GOAL_TYPES)[number];

/** Whether a number can be a goal: "at least 0" would be met by every value that counts. */
export function isGoalValue(type: GoalType, value: unknown): value is number {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  return type === "at-least" ? value > 0 : value >= 0;
}

export const numberGoalSchema = v.pipe(
  v.object({
    type: v.pipe(v.picklist(GOAL_TYPES), climb(restatesGoal)),
    value: v.pipe(v.number(), climb(restatesGoal)),
  }),
  v.check(({ type, value }) => isGoalValue(type, value), "a goal has to be a value that can be missed"),
);
export type NumberGoal = v.InferOutput<typeof numberGoalSchema>;

/** Judges a recorded value; one not recorded has no verdict, so the caller never asks about it. */
export function judgeNumberGoal(goal: NumberGoal, value: number): "met" | "partly-met" | "none" {
  if (goal.type === "at-most") return value <= goal.value ? "met" : "none";
  if (value >= goal.value) return "met";
  return value > 0 ? "partly-met" : "none";
}
