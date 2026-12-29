import type { JournalDecoration, JournalDecorationCondition } from "./config";

export interface PropertyConversion {
  readonly property: string;
  readonly routineId: string;
  readonly points: ReadonlyMap<string, number>;
}

export interface DecorationConversion {
  readonly decorations: JournalDecoration[];
  /** Decorations with at least one converted condition. */
  readonly converted: number;
  /** As they were before the conversion, so they can still be described. */
  readonly attention: readonly JournalDecoration[];
}

function soleValuePoint(value: string, points: ReadonlyMap<string, number>): number | undefined {
  const point = points.get(value);
  return [...points.values()].filter((other) => other === point).length === 1 ? point : undefined;
}

/** `undefined` when the rule reads the old text and nothing about the routine marks the same days. */
function convertCondition(
  condition: JournalDecorationCondition,
  { property, routineId, points }: PropertyConversion,
): JournalDecorationCondition | undefined {
  if (condition.type !== "property" || condition.name !== property || condition.valueType !== "text") return condition;
  if (condition.source === "notelets") return condition;
  if (condition.condition === "exists" || condition.condition === "does-not-exist") return condition;
  if (condition.condition !== "eq" || condition.source !== "note") return undefined;
  // A routine condition has no "none of", so converting this one would mark the opposite days.
  if (condition.quantifier === "none") return undefined;
  const value = soleValuePoint(condition.value, points);
  return value === undefined ? undefined : { type: "routine", routineId, condition: "eq", value };
}

/** Points rules about a question's stored text at the routine that replaces it, only where they mark the same days. */
export function convertPropertyDecorations(
  decorations: readonly JournalDecoration[],
  conversion: PropertyConversion,
): DecorationConversion {
  let converted = 0;
  const attention: JournalDecoration[] = [];
  const next = decorations.map((decoration) => {
    const outcomes = decoration.conditions.map((condition) => convertCondition(condition, conversion));
    if (outcomes.includes(undefined)) attention.push(decoration);
    const conditions = decoration.conditions.map((condition, i) => outcomes[i] ?? condition);
    if (conditions.every((condition, i) => condition === decoration.conditions[i])) return decoration;
    converted += 1;
    return { ...decoration, conditions };
  });
  return { decorations: next, converted, attention };
}
