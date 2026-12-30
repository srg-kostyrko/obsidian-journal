import type { RecordableValue } from "@/journals/routines/classify";
import type { Routine } from "@/journals/routines/config";
import { tokenize } from "@/templates/grammar";

import { accentInk, type DrawableText, type JournalDecorationText } from "./config";
import { routineValueText } from "./routine-value-text";

export const TEXT_VARIABLES = ["value", "label", "unit", "goal", "name"] as const;
export type TextVariable = (typeof TEXT_VARIABLES)[number];

export type PatternProblem = { kind: "empty" } | { kind: "unknown"; raw: string };

type Part =
  { kind: "text"; text: string } | { kind: "variable"; name: TextVariable } | { kind: "unknown"; raw: string };

// The tokenizer leaves a malformed variable inside the text around it.
const MALFORMED_RE = /\{\{.*?\}\}/s;

function isTextVariable(name: string): name is TextVariable {
  return (TEXT_VARIABLES as readonly string[]).includes(name);
}

function partsOf(pattern: string): Part[] {
  return tokenize(pattern).map((token): Part => {
    if (token.kind === "literal") return { kind: "text", text: token.text };
    const plain = token.kind === "variable" && token.modifiers.length === 0 && token.format === undefined;
    return plain && isTextVariable(token.name)
      ? { kind: "variable", name: token.name }
      : { kind: "unknown", raw: token.raw };
  });
}

function variableText(name: TextVariable, routine: Routine, value: RecordableValue): string {
  switch (name) {
    case "value": {
      return typeof value === "string" ? routineValueText(routine, value) : String(value);
    }
    case "label": {
      const label = routine.kind === "rating" ? (routine.labels[String(value)] ?? "") : "";
      return label === "" ? variableText("value", routine, value) : label;
    }
    case "unit": {
      return routine.kind === "number" ? routine.unit : "";
    }
    case "goal": {
      return routine.kind === "number" && routine.goal !== undefined ? String(routine.goal.value) : "";
    }
    case "name": {
      return routine.name;
    }
  }
}

/** What a pattern says about a recorded value. */
export function renderPattern(pattern: string, routine: Routine, value: RecordableValue): string {
  return partsOf(pattern)
    .map((part) => {
      if (part.kind === "variable") return variableText(part.name, routine, value);
      return part.kind === "text" ? part.text : part.raw;
    })
    .join("")
    .trim();
}

export function patternProblem(pattern: string): PatternProblem | undefined {
  if (pattern.trim() === "") return { kind: "empty" };
  for (const part of partsOf(pattern)) {
    if (part.kind === "unknown") return part;
    const malformed = part.kind === "text" ? MALFORMED_RE.exec(part.text)?.[0] : undefined;
    if (malformed !== undefined) return { kind: "unknown", raw: malformed };
  }
  return undefined;
}

/** Whether a text has a pattern that cannot be drawn as written. */
export function hasPatternProblem({ pattern, narrow }: JournalDecorationText): boolean {
  if (patternProblem(pattern) !== undefined) return true;
  return narrow.type === "pattern" && patternProblem(narrow.pattern) !== undefined;
}

/** The variables a pattern uses that this routine never has anything for. */
export function unfilledVariables(pattern: string, routine: Routine): TextVariable[] {
  const used = new Set(partsOf(pattern).flatMap((part) => (part.kind === "variable" ? [part.name] : [])));
  return TEXT_VARIABLES.filter(
    (name) => used.has(name) && variableText(name, routine, sampleValue(routine)).trim() === "",
  );
}

export function defaultPattern(routine: Routine): string {
  switch (routine.kind) {
    case "rating": {
      return "{{label}}";
    }
    case "number": {
      return "{{value}} {{unit}}";
    }
    case "check": {
      return "{{value}}";
    }
  }
}

/** A value to preview a text by where there is no note to read one from. */
export function sampleValue(routine: Routine): RecordableValue {
  switch (routine.kind) {
    case "rating": {
      return routine.end;
    }
    case "number": {
      return routine.goal?.value ?? 12;
    }
    case "check": {
      return "done";
    }
  }
}

export function defaultTextStyle(routine: Routine): JournalDecorationText {
  return {
    type: "text",
    routineId: routine.id,
    pattern: defaultPattern(routine),
    narrow: { type: "same" },
    placement_x: "center",
    placement_y: "bottom",
    color: accentInk(),
    size: 0.6,
  };
}

function narrowTextOf(style: JournalDecorationText, text: string, routine: Routine, value: RecordableValue): string {
  if (style.narrow.type === "hidden") return "";
  return style.narrow.type === "same" ? text : renderPattern(style.narrow.pattern, routine, value);
}

/** The text a recorded value gives, or null when no pattern of the style has anything to say. */
export function drawText(
  style: JournalDecorationText,
  routine: Routine,
  value: RecordableValue,
): Omit<DrawableText, "color"> | null {
  const text = renderPattern(style.pattern, routine, value);
  const narrowText = narrowTextOf(style, text, routine, value);
  if (text === "" && narrowText === "") return null;
  return {
    type: "text",
    text,
    narrowText,
    entry: { name: routine.name, value: routineValueText(routine, value) },
    placement_x: style.placement_x,
    placement_y: style.placement_y,
    size: style.size,
  };
}
