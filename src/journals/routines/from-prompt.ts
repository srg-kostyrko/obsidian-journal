import { promptsInPath } from "../prompts/prompts-in-path";

import { isEmptyValue } from "./classify";
import { MAX_RATING_POINTS, newRoutineId, type RatingRoutine } from "./config";
import { takenRoutineKeys } from "./keys";

import type { JournalConfig } from "../config";
import type { Prompt } from "../prompts/config";

export type ChoicePrompt = Extract<Prompt, { type: "select" }>;

/** Option value → point. */
export type PointMap = ReadonlyMap<string, number>;

export interface ConversionDraft {
  readonly name: string;
  readonly start: number;
  readonly end: number;
  readonly points: PointMap;
}

export type ConversionBlocker = "no-property" | "in-path" | "property-taken";

export interface AnswerSurvey {
  readonly rewritten: number;
  /** Numbers the scale already holds: left alone, and wrong if they were made with another mapping. */
  readonly onScale: number;
  readonly unmatched: readonly { readonly text: string; readonly count: number }[];
}

const FIRST_POINT = 1;

/** Why this question cannot become a routine, if it cannot. */
export function conversionBlocker(config: JournalConfig, prompt: ChoicePrompt): ConversionBlocker | undefined {
  if (prompt.frontmatterKey === "") return "no-property";
  if (promptsInPath({ ...config, prompts: [prompt] }).length > 0) return "in-path";
  const others = config.prompts.filter((other) => other.variable !== prompt.variable);
  return takenRoutineKeys({ ...config, prompts: others }).includes(prompt.frontmatterKey)
    ? "property-taken"
    : undefined;
}

export function defaultDraft(prompt: ChoicePrompt): ConversionDraft {
  const mapped = prompt.options.slice(0, MAX_RATING_POINTS);
  return {
    name: prompt.question,
    start: FIRST_POINT,
    end: Math.max(mapped.length, FIRST_POINT + 1),
    points: new Map(mapped.map((option, index) => [option.value, FIRST_POINT + index])),
  };
}

export function routineFromPrompt(prompt: ChoicePrompt, draft: ConversionDraft): RatingRoutine {
  const labels: Record<string, string> = {};
  for (const option of prompt.options) {
    const point = draft.points.get(option.value);
    if (point === undefined) continue;
    const key = String(point);
    labels[key] = labels[key] === undefined ? option.label : `${labels[key]} / ${option.label}`;
  }
  return {
    id: newRoutineId(),
    name: draft.name,
    frontmatterKey: prompt.frontmatterKey,
    kind: "rating",
    start: draft.start,
    end: draft.end,
    labels,
  };
}

/** The point a stored answer becomes. A number is never mapped, so a second run changes nothing. */
export function pointFor(raw: unknown, points: PointMap): number | undefined {
  return typeof raw === "string" ? points.get(raw) : undefined;
}

export function surveyAnswers(values: Iterable<unknown>, draft: ConversionDraft): AnswerSurvey {
  let rewritten = 0;
  let onScale = 0;
  const unmatched = new Map<string, number>();
  for (const raw of values) {
    if (isEmptyValue(raw)) continue;
    if (pointFor(raw, draft.points) !== undefined) {
      rewritten += 1;
      continue;
    }
    if (typeof raw === "number" && Number.isSafeInteger(raw) && raw >= draft.start && raw <= draft.end) {
      onScale += 1;
      continue;
    }
    const text = typeof raw === "string" ? raw : JSON.stringify(raw);
    unmatched.set(text, (unmatched.get(text) ?? 0) + 1);
  }
  return {
    rewritten,
    onScale,
    unmatched: [...unmatched].map(([text, count]) => ({ text, count })).toSorted((a, b) => b.count - a.count),
  };
}
