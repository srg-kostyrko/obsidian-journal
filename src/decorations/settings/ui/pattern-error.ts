import { m } from "@/i18n";

import { patternProblem } from "../../text-pattern";

import type { JournalDecorationText } from "../../config";

export function patternError(pattern: string): string | undefined {
  const problem = patternProblem(pattern);
  if (problem === undefined) return undefined;
  return problem.kind === "empty"
    ? m.decoration_text_pattern_empty()
    : m.decoration_text_pattern_unknown({ variable: problem.raw });
}

/** What keeps a text from being saved, its main pattern first. */
export function textError({ pattern, narrow }: JournalDecorationText): string | undefined {
  return patternError(pattern) ?? (narrow.type === "pattern" ? patternError(narrow.pattern) : undefined);
}
