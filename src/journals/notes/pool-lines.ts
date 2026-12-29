import { WeekPeriod, type CalendarDate } from "@/calendar";
import { splitFrontmatter } from "@/templates";

import type { JournalWrite } from "../config";

const HEADING_RE = /^#{1,6}(?:\s|$)/;
const HEADING_UNDERLINE_RE = /^=+$/;
const RULE_RE = /^([-*_])(?:\s*\1){2,}$/;
const LIST_MARKER_RE = /^(?:[-*+]|\d+[.)])(?:\s+\[.\])?(?:\s+|$)/;

// A common year, so a date keeps its number in leap years.
const DAYS_BEFORE_MONTH = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334] as const;

export function poolLinesOf(content: string): string[] {
  const body = splitFrontmatter(content)?.rest ?? content;
  return body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line, index, lines) =>
        !HEADING_RE.test(line) &&
        !RULE_RE.test(line) &&
        // Only `=` underlines: a `---` under a line is as likely a separator between two questions.
        !HEADING_UNDERLINE_RE.test(line) &&
        !HEADING_UNDERLINE_RE.test(lines[index + 1] ?? ""),
    )
    .map((line) => line.replace(LIST_MARKER_RE, ""))
    .filter((line) => line !== "");
}

/** `date` is the period's representative day, which carries the week's own year. */
export function positionInYear(write: JournalWrite["type"], date: CalendarDate): number {
  switch (write) {
    case "week": {
      return WeekPeriod.containing(date).weekOfYear;
    }
    case "month": {
      return date.month;
    }
    case "quarter": {
      return Math.ceil(date.month / 3);
    }
    case "year": {
      return date.year;
    }
    case "day":
    case "custom": {
      const day = date.month === 2 ? Math.min(date.day, 28) : date.day;
      return (DAYS_BEFORE_MONTH[date.month - 1] ?? 0) + day;
    }
  }
}

export function lineAt(lines: readonly string[], position: number): string | undefined {
  return lines[(position - 1) % lines.length];
}
