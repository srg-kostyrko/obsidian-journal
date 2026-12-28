import type { JournalDecoration, JournalDecorationCondition } from "./config";

export interface CascadeResult {
  decorations: JournalDecoration[];
  /** Whole decorations dropped, in original order. */
  removed: JournalDecoration[];
  /** How many decorations stayed but were rewritten. */
  altered: number;
  changed: boolean;
}

export type Outcome = { kind: "keep"; condition: JournalDecorationCondition } | { kind: "dead" };

/** Rewrites conditions across decorations without ever widening what a rule matches. */
export function cascadeConditions(
  decorations: readonly JournalDecoration[],
  remap: (condition: JournalDecorationCondition) => Outcome,
): CascadeResult {
  const kept: JournalDecoration[] = [];
  const removed: JournalDecoration[] = [];
  let altered = 0;
  for (const decoration of decorations) {
    const outcomes = decoration.conditions.map((condition) => remap(condition));
    const dead = outcomes.some((outcome) => outcome.kind === "dead");
    const conditions = outcomes.flatMap((outcome) => (outcome.kind === "keep" ? [outcome.condition] : []));
    const touched = dead || conditions.some((condition, i) => condition !== decoration.conditions[i]);
    if (!touched) {
      kept.push(decoration);
    } else if (dead && (decoration.mode === "and" || conditions.length === 0)) {
      removed.push(decoration);
    } else {
      kept.push({ ...decoration, conditions });
      altered += 1;
    }
  }
  const changed = altered > 0 || removed.length > 0;
  return { decorations: changed ? kept : (decorations as JournalDecoration[]), removed, altered, changed };
}
