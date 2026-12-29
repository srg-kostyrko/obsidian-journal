import { cadencePeriod, type Cadence, type CadencePeriod, type CadenceVerdict } from "@/journals/routines/cadence";

import type { JournalDecoration, JournalDecorationCondition, JournalDecorationRoutineCondition } from "./config";

export type GoalCondition = JournalDecorationRoutineCondition & { readonly condition: "met" | "partly-met" };

/** The cadence of a routine that has one and lives where a cadence is judged. */
export type CadenceLookup = (routineId: string) => Cadence | undefined;

export function isGoalCondition(condition: JournalDecorationCondition): condition is GoalCondition {
  return condition.type === "routine" && (condition.condition === "met" || condition.condition === "partly-met");
}

/** The period lengths a decoration's goals are about: the cells it is drawn on beside its journal's own. */
export function goalPeriods(
  { conditions }: Pick<JournalDecoration, "conditions">,
  cadenceOf: CadenceLookup,
): ReadonlySet<CadencePeriod> {
  const periods = new Set<CadencePeriod>();
  for (const condition of conditions) {
    const period = goalPeriodOf(condition, cadenceOf);
    if (period !== undefined) periods.add(period);
  }
  return periods;
}

export function goalMatches(condition: GoalCondition, verdict: CadenceVerdict | undefined): boolean {
  if (verdict === undefined) return false;
  return condition.condition === "met" ? verdict.met : verdict.done > 0 && !verdict.met;
}

/** The week or month a condition is about, or undefined when the journal's own period answers it. */
export function goalPeriodOf(
  condition: JournalDecorationCondition,
  cadenceOf: CadenceLookup,
): CadencePeriod | undefined {
  const cadence = isGoalCondition(condition) ? cadenceOf(condition.routineId) : undefined;
  return cadence === undefined ? undefined : cadencePeriod(cadence);
}

/** The one period length a decoration is about, when goals over it are all it asks. */
export function goalOnlyPeriod(decoration: JournalDecoration, cadenceOf: CadenceLookup): CadencePeriod | undefined {
  const periods = new Set(decoration.conditions.map((condition) => goalPeriodOf(condition, cadenceOf)));
  return periods.size === 1 ? [...periods].at(0) : undefined;
}

/** True when every condition is required and no single cell can answer all of them. */
export function goalsNeverMatch(
  decoration: Pick<JournalDecoration, "mode" | "conditions">,
  cadenceOf: CadenceLookup,
): boolean {
  if (decoration.mode !== "and") return false;
  const asked = new Set(decoration.conditions.map((condition) => goalPeriodOf(condition, cadenceOf)));
  return asked.size > 1;
}
