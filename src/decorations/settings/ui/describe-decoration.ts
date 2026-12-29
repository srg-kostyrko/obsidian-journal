import type { Calendar } from "@/calendar";
import { formatConjunction, formatDisjunction } from "@/i18n";

import { decorationName, type JournalDecoration } from "../../config";

import { describeCondition, type ConditionNames } from "./describe-condition";

/** The decoration's own name, or its conditions in words when it has none. */
export function describeDecoration(decoration: JournalDecoration, calendar: Calendar, names: ConditionNames): string {
  const name = decorationName(decoration);
  if (name !== undefined) return name;
  const parts = decoration.conditions.map((condition) => describeCondition(condition, calendar, names));
  return decoration.mode === "or" ? formatDisjunction(parts) : formatConjunction(parts);
}
