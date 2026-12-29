import * as v from "valibot";

import { climb } from "@/settings/repair";

/** February has to be able to meet a monthly goal. */
export const MAX_TIMES = { week: 7, month: 28 } as const;
export type CadencePeriod = keyof typeof MAX_TIMES;

const restatesGoal = "a repaired part would judge the notes by a goal nobody set";

const timesSchema = v.pipe(
  v.object({
    type: v.pipe(v.literal("times"), climb("discriminant")),
    per: v.pipe(v.picklist(["week", "month"]), climb(restatesGoal)),
    times: v.pipe(v.number(), v.integer(), v.minValue(1), climb(restatesGoal)),
  }),
  v.check(({ per, times }) => times <= MAX_TIMES[per], "a goal has to fit in its period"),
);

const weekdaysSchema = v.object({
  type: v.pipe(v.literal("weekdays"), climb("discriminant")),
  /** 0 is Sunday. */
  weekdays: v.pipe(
    v.array(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(6))),
    v.minLength(1),
    climb(restatesGoal),
  ),
});

export const cadenceSchema = v.variant("type", [timesSchema, weekdaysSchema]);
export type Cadence = v.InferOutput<typeof cadenceSchema>;

export interface CadenceDay {
  readonly weekday: number;
  readonly answer: "done" | "skipped" | "none";
}

export interface CadenceVerdict {
  readonly period: CadencePeriod;
  readonly done: number;
  readonly target: number;
  readonly met: boolean;
  /** Every day that could count was skipped, so the period is neither met nor missed. */
  readonly excused: boolean;
}

export function cadencePeriod(cadence: Cadence): CadencePeriod {
  return cadence.type === "times" ? cadence.per : "week";
}

/** Judges the days of one period that lie inside the journal's timeline. */
export function judgeCadence(cadence: Cadence, days: readonly CadenceDay[]): CadenceVerdict | undefined {
  const due = cadence.type === "times" ? days : days.filter(({ weekday }) => cadence.weekdays.includes(weekday));
  if (due.length === 0) return undefined;
  const done = due.filter(({ answer }) => answer === "done").length;
  const available = due.filter(({ answer }) => answer !== "skipped").length;
  const target = cadence.type === "times" ? Math.min(cadence.times, available) : available;
  return { period: cadencePeriod(cadence), done, target, met: target > 0 && done >= target, excused: target === 0 };
}
