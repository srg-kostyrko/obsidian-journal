import { periodOfKind, window, type CalendarDate, type Period, type PeriodKind } from "@/calendar";

import { goalPeriodOf, type CadenceLookup } from "./routine-goal";

import type { JournalDecoration, JournalDecorationCondition } from "./config";

// Tuned rather than derived: roughly a season to a few years of wall-clock per unit. "decade"
// is unreachable — periodKindForWrite never returns it — but the record must be total.
export const MATCH_HORIZON: Record<PeriodKind, number> = {
  day: 90,
  week: 26,
  month: 12,
  quarter: 8,
  year: 5,
  decade: 5,
};

export const CUSTOM_MATCH_HORIZON = 20;

export type WindowDirection = "past" | "future";

// "reference" rather than "today": a finished journal anchors this at its own end, not the
// calendar's today — see DecorationMatchService's referenceDate.
export function fixedWindow(kind: PeriodKind, reference: CalendarDate, direction: WindowDirection): readonly Period[] {
  const horizon = MATCH_HORIZON[kind];
  const anchorPeriod = periodOfKind(kind, reference);
  // Delegates to calendar/period.ts's window(), which already chains a cursor forward
  // instead of re-deriving each period from scratch (the bug this file used to have).
  return direction === "past" ? window(anchorPeriod, horizon - 1, 0) : window(anchorPeriod, 0, horizon - 1);
}

const NOTE_BASED: ReadonlySet<JournalDecorationCondition["type"]> = new Set(["title", "note-size", "routine"]);

function isNoteBased(c: JournalDecorationCondition, cadenceOf: CadenceLookup): boolean {
  if (goalPeriodOf(c, cadenceOf) !== undefined) return false;
  // Notelets carry their own items, so only a question confined to the period note needs one.
  if (c.type === "tasks" || c.type === "tag" || c.type === "property") return c.source === "note";
  if (c.type === "has-note") return c.presence === "exists";
  return NOTE_BASED.has(c.type);
}

// Under "and" every condition must hold, so one note-based condition makes the whole rule
// depend on a note existing. Under "or" a single date or weekday condition can fire without
// one, so notes are only required when nothing else can carry the match.
export function needsNotes(decoration: JournalDecoration, cadenceOf: CadenceLookup): boolean {
  const { conditions } = decoration;
  if (conditions.length === 0) return false;
  const noteBased = (condition: JournalDecorationCondition): boolean => isNoteBased(condition, cadenceOf);
  return decoration.mode === "and" ? conditions.some(noteBased) : conditions.every(noteBased);
}

export function hasNoteSizeCondition(decoration: JournalDecoration): boolean {
  return decoration.conditions.some((condition) => condition.type === "note-size");
}
