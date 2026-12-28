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

/**
 * Rewrites decorations around something that is going away, without ever widening what a rule
 * matches. `restyle` returns the list it was given when none of its styles change.
 */
export function cascadeDecorations(
  decorations: readonly JournalDecoration[],
  remap: (condition: JournalDecorationCondition) => Outcome,
  restyle: (styles: JournalDecoration["styles"]) => JournalDecoration["styles"] = (styles) => styles,
): CascadeResult {
  const kept: JournalDecoration[] = [];
  const removed: JournalDecoration[] = [];
  let altered = 0;
  for (const decoration of decorations) {
    const outcomes = decoration.conditions.map((condition) => remap(condition));
    const dead = outcomes.some((outcome) => outcome.kind === "dead");
    const conditions = outcomes.flatMap((outcome) => (outcome.kind === "keep" ? [outcome.condition] : []));
    const styles = restyle(decoration.styles);
    const restyled = styles !== decoration.styles;
    const touched = dead || restyled || conditions.some((condition, i) => condition !== decoration.conditions[i]);
    if (!touched) {
      kept.push(decoration);
    } else if ((dead && (decoration.mode === "and" || conditions.length === 0)) || (restyled && styles.length === 0)) {
      removed.push(decoration);
    } else {
      kept.push({ ...decoration, conditions, styles });
      altered += 1;
    }
  }
  const changed = altered > 0 || removed.length > 0;
  return { decorations: changed ? kept : (decorations as JournalDecoration[]), removed, altered, changed };
}
