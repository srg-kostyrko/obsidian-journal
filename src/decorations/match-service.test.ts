import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CalendarDate, type AnchorString } from "@/calendar";
import type { VaultPath } from "@/infrastructure/host";
import { JournalsIndex } from "@/journals";
import type { JournalConfig } from "@/journals/config";
import { journalsCoreModule } from "@/journals/module";
import type { RoutineId } from "@/journals/routines/config";
import { buildCheck, buildNumber, buildRating } from "@/journals/routines/testing";
import { customJournal, fixedJournal } from "@/journals/testing";
import { shelvesCoreModule } from "@/shelves/module";
import { tasksCoreModule } from "@/tasks/module";
import { testContainer, type TestHarness } from "@/testing";

import { DecorationsStore } from "./decorations-store";
import { DecorationMatchService } from "./match-service";
import { CUSTOM_MATCH_HORIZON } from "./match-window";
import { decorationsModule } from "./module";
import { decorationsSettingsCoreModule } from "./settings/module";
import { buildCalendarDecoration, buildCondition, buildDecoration, buildRamp, buildStyle } from "./testing";

import type { JournalDecoration } from "./config";
import type { MatchBadge } from "./match-service";

async function buildHarness(journals: Record<string, JournalConfig> = {}): Promise<TestHarness> {
  return testContainer({
    modules: [journalsCoreModule, shelvesCoreModule, decorationsModule, decorationsSettingsCoreModule, tasksCoreModule],
    data: { journals, shelves: {}, decorations: { decorations: [] } },
  });
}

function date(s: string): CalendarDate {
  const r = CalendarDate.parse(s);
  if (r.kind === "err") throw new Error(`bad date: ${s}`);
  return r.value;
}

function expectMatched(badge: MatchBadge): Extract<MatchBadge, { kind: "matched" }> {
  if (badge.kind !== "matched") throw new Error(`expected matched, got ${badge.kind}`);
  return badge;
}

function expectSilent(badge: MatchBadge): Extract<MatchBadge, { kind: "silent" }> {
  if (badge.kind !== "silent") throw new Error(`expected silent, got ${badge.kind}`);
  return badge;
}

// A wildcard date condition matches every period, so a run's matched count equals its total —
// useful for isolating the unit/direction/total machinery from the matching logic itself.
const wildcard = buildCondition("date", { day: -1, month: -1, year: null });

function neverMatches(): JournalDecoration {
  return buildDecoration({
    mode: "or",
    conditions: [buildCondition("weekday", { weekdays: [] })],
    styles: [buildStyle("background")],
  });
}

const goal = (condition: "met" | "done") => buildCondition("routine", { routineId: "gym-id", condition });

async function badgeFor(
  decoration: Partial<JournalDecoration>,
  per: "week" | "month",
  times: number,
  overrides: Partial<JournalConfig> = {},
): Promise<MatchBadge> {
  const harness = await buildHarness({
    daily: fixedJournal(
      "daily",
      { type: "day" },
      {
        decorations: [buildDecoration({ styles: [buildStyle("background")], ...decoration })],
        routines: [buildCheck({ cadence: { type: "times", per, times } })],
        ...overrides,
      },
    ),
  });
  // Two days of one week, neither of them the day a week or a month starts on.
  for (const day of ["2026-05-20", "2026-05-21"]) {
    const path = `${day}.md` as VaultPath;
    harness.host.putFile(path, "", { gym: "done" });
    harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: day as AnchorString, path });
  }
  return harness.resolve(DecorationMatchService).describe({ kind: "journal", journalName: "daily" }, 0);
}

beforeEach(() => {
  // 2026-05-25 is a Monday.
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 4, 25, 9, 0, 0));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("DecorationMatchService", () => {
  describe("counting", () => {
    it("leaves out the days a ramp has no value to draw", async () => {
      const decoration = buildDecoration({
        conditions: [buildCondition("has-note")],
        styles: [{ ...buildStyle("background"), color: buildRamp() }],
      });
      const harness = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration], routines: [buildRating()] }),
      });
      for (const [day, properties] of [
        ["2026-05-20", { mood: 5 }],
        ["2026-05-21", {}],
      ] as const) {
        const path = `${day}.md` as VaultPath;
        harness.host.putFile(path, "", properties);
        harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: day as AnchorString, path });
      }

      const badge = harness.resolve(DecorationMatchService).describe({ kind: "journal", journalName: "daily" }, 0);

      expect(expectMatched(badge).matched).toBe(1);
    });

    it("counts the periods a decoration matched", async () => {
      // A weekday-only decoration matches on schedule rather than every period, so a broken
      // implementation that reports total instead of the real match count (or matches every
      // period regardless of condition) fails this: 13 Mondays fall in the last 90 days ending
      // on a Monday, not 90.
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const harness = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = expectMatched(service.describe({ kind: "journal", journalName: "daily" }, 0));
      expect(badge.matched).toBe(13);
      expect(badge.total).toBe(90);
    });

    it("reports the clipped total for a journal younger than its horizon", async () => {
      // Without clipping the denominator to the timeline, a 12-week-old journal would report
      // against the full 26-week horizon instead of the 12 weeks it has actually existed.
      const decoration = neverMatches();
      const harness = await buildHarness({
        weekly: fixedJournal(
          "weekly",
          { type: "week" },
          {
            decorations: [decoration],
            timeline: { start: date("2026-03-09").toAnchor(), end: { kind: "never" } },
          },
        ),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = expectSilent(service.describe({ kind: "journal", journalName: "weekly" }, 0));
      expect(badge.total).toBe(12);
    });

    it("reports silent for a decoration that matched nothing", async () => {
      // Flips the > 0 branch: a decoration with zero matches must not read as "matched".
      const decoration = neverMatches();
      const harness = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = service.describe({ kind: "journal", journalName: "daily" }, 0);
      expect(badge.kind).toBe("silent");
    });
  });

  describe("finished journals", () => {
    it("reports a real match count for a journal whose timeline has already ended", async () => {
      // Anchoring at today instead of the timeline's own end would clip this journal's
      // entire 2020-2021 history away and misreport it as having none: today's window
      // (roughly 2026-02-25 through 2026-05-25) shares no periods with a timeline that ended
      // in mid-2021, so every one of those periods would fail the end-bound check.
      const decoration = buildDecoration({ mode: "or", conditions: [wildcard], styles: [buildStyle("background")] });
      const harness = await buildHarness({
        daily: fixedJournal(
          "daily",
          { type: "day" },
          {
            decorations: [decoration],
            timeline: {
              start: date("2020-01-01").toAnchor(),
              end: { kind: "date", date: date("2021-06-30").toAnchor() },
            },
          },
        ),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = expectMatched(service.describe({ kind: "journal", journalName: "daily" }, 0));
      expect(badge.matched).toBe(90);
      expect(badge.total).toBe(90);
      expect(badge.direction).toBe("past");
    });
  });

  describe("evidence", () => {
    it("reports a single-period total for a journal whose timeline starts today", async () => {
      // The design was corrected to say a journal starting today still has today's own period —
      // it reports against a denominator of one rather than emptying into "no history yet". A
      // one-character regression in TimelineService.contains that starts excluding a journal's
      // own start date (e.g. flipping >= to >) would silently turn every fresh journal's badge
      // into "no history yet", the exact state the design says must not be the fresh-journal case.
      const decoration = neverMatches();
      const harness = await buildHarness({
        daily: fixedJournal(
          "daily",
          { type: "day" },
          { decorations: [decoration], timeline: { start: date("2026-05-25").toAnchor(), end: { kind: "never" } } },
        ),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = expectSilent(service.describe({ kind: "journal", journalName: "daily" }, 0));
      expect(badge.total).toBe(1);
    });

    it("reports no notes for a note-needing decoration over a note-free window", async () => {
      // Without the notes gate, an empty index would silently read as "silent" (0 matched)
      // rather than the "we cannot tell yet" state the note-based condition demands.
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("has-note")],
        styles: [buildStyle("background")],
      });
      const harness = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = service.describe({ kind: "journal", journalName: "daily" }, 0);
      expect(badge.kind).toBe("no-notes");
    });

    it("counts normally for a note-needing decoration once one note exists", async () => {
      // Seeding a single entry must flip the state machine out of "no-notes" and back into
      // ordinary counting — this catches an implementation that ignores the index entirely.
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("has-note")],
        styles: [buildStyle("background")],
      });
      const harness = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
      });
      const path = "Daily/2026-05-25.md" as VaultPath;
      harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: date("2026-05-25").toAnchor(), path });
      harness.host.putFile(path);
      const service = harness.resolve(DecorationMatchService);

      const badge = expectMatched(service.describe({ kind: "journal", journalName: "daily" }, 0));
      expect(badge.matched).toBe(1);
    });

    it("finds an interval note anchored before an offset decoration's day window", async () => {
      // The day window covers 90 days, but a custom note sits at its interval's start. A 26-week
      // interval begun in December holds the whole window with its note outside it, and the
      // calendar paints offset day 100 because has-note reads the interval's note.
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("offset", { offset: 100 }), buildCondition("has-note")],
        styles: [buildStyle("background")],
      });
      const harness = await buildHarness({
        sprint: customJournal("sprint", "week", 26, "2025-12-29", { decorations: [decoration] }),
      });
      const path = "sprint/2025-12-29.md" as VaultPath;
      harness.resolve(JournalsIndex).register({ journalName: "sprint", anchor: date("2025-12-29").toAnchor(), path });
      harness.host.putFile(path);
      const service = harness.resolve(DecorationMatchService);

      const badge = expectMatched(service.describe({ kind: "journal", journalName: "sprint" }, 0));
      expect(badge.matched).toBe(1);
      expect(badge.unit).toBe("day");
    });

    it("reports silent rather than no notes for a date-only decoration over a note-free window", async () => {
      // The counterpart to the has-note tests above and the note-size tests below, which pin needsNotes
      // returning true: a decoration that never needs a note must report "silent" over a
      // note-free window, not "no-notes". An implementation that reports "no-notes" for any
      // note-free window regardless of the decoration would pass every other evidence test but
      // fail this one.
      const decoration = neverMatches();
      const harness = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = service.describe({ kind: "journal", journalName: "daily" }, 0);
      expect(badge.kind).toBe("silent");
    });
  });

  describe("note-size", () => {
    const noteSizeDecoration = buildDecoration({
      mode: "or",
      conditions: [buildCondition("note-size", { condition: "gt", value: 100 })],
      styles: [buildStyle("background")],
    });

    it("does not preview a decoration carrying a note-size condition", async () => {
      // The window is not warm and a count would be a guess, so no badge is offered.
      const path = "Daily/2026-05-25.md" as VaultPath;
      const harness = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [noteSizeDecoration] }),
      });
      harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: date("2026-05-25").toAnchor(), path });
      harness.host.putFile(path);
      const service = harness.resolve(DecorationMatchService);

      const badge = service.describe({ kind: "journal", journalName: "daily" }, 0);
      expect(badge.kind).toBe("not-previewable");
    });

    it("still reports no-history for a note-size rule on a journal with no history", async () => {
      // The early return sits below the no-history check, so a journal whose timeline never
      // overlaps the window still gets the more actionable verdict rather than going silent.
      const harness = await buildHarness({
        daily: fixedJournal(
          "daily",
          { type: "day" },
          {
            decorations: [noteSizeDecoration],
            timeline: {
              start: date("2026-08-01").toAnchor(),
              end: { kind: "date", date: date("2026-01-01").toAnchor() },
            },
          },
        ),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = service.describe({ kind: "journal", journalName: "daily" }, 0);
      expect(badge.kind).toBe("no-history");
    });

    it("still reports no-notes for a note-size rule when the window holds no notes", async () => {
      // The early return sits below the no-notes check too: needsNotes still fires for a
      // note-size-only rule because match-window.ts's NOTE_BASED set carries "note-size".
      const harness = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [noteSizeDecoration] }),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = service.describe({ kind: "journal", journalName: "daily" }, 0);
      expect(badge.kind).toBe("no-notes");
    });
  });

  describe("direction", () => {
    it("looks forward for a journal whose timeline starts in the future", async () => {
      // Swapping the isAfter comparison (or dropping the future branch entirely) leaves this
      // reporting "past", so the window would look backward from today into a history that
      // does not exist yet.
      const decoration = buildDecoration({ mode: "or", conditions: [wildcard], styles: [buildStyle("background")] });
      const harness = await buildHarness({
        daily: fixedJournal(
          "daily",
          { type: "day" },
          {
            decorations: [decoration],
            timeline: { start: date("2026-05-26").toAnchor(), end: { kind: "never" } },
          },
        ),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = expectMatched(service.describe({ kind: "journal", journalName: "daily" }, 0));
      expect(badge.direction).toBe("future");
    });

    it("looks backward for a journal with history", async () => {
      const decoration = buildDecoration({ mode: "or", conditions: [wildcard], styles: [buildStyle("background")] });
      const harness = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = expectMatched(service.describe({ kind: "journal", journalName: "daily" }, 0));
      expect(badge.direction).toBe("past");
    });
  });

  describe("custom-interval clipping", () => {
    it("clips a day-granular window by the interval owning each day, not the day itself", async () => {
      // The timeline start (2026-03-15) falls inside the interval anchored 2026-03-09, which
      // straddles it and so stays entirely in-timeline — including its six pre-start days. The
      // interval anchored 2026-02-23 ends (2026-03-08) before the start and is dropped whole.
      // Correct total: 90 window days minus the 12 that belong to the dropped interval = 78,
      // with 6 offset-1 matches (one per surviving interval's first day). An implementation that
      // clips each day against the timeline directly, instead of resolving it to its owning
      // interval first, wrongly excludes the straddling interval's six pre-start days and
      // reports 72 instead of 78.
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("offset", { offset: 1 })],
        styles: [buildStyle("background")],
      });
      const harness = await buildHarness({
        sprint: customJournal("sprint", "week", 2, "2020-01-06", {
          decorations: [decoration],
          timeline: { start: date("2026-03-15").toAnchor(), end: { kind: "never" } },
        }),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = expectMatched(service.describe({ kind: "journal", journalName: "sprint" }, 0));
      expect(badge.total).toBe(78);
      expect(badge.matched).toBe(6);
    });
  });

  describe("routine goals", () => {
    it.each([
      ["week", 26],
      ["month", 12],
    ] as const)("counts a %s's goal in periods of its own length", async (unit, total) => {
      expect(await badgeFor({ conditions: [goal("met")] }, unit, 2)).toEqual({
        kind: "matched",
        matched: 1,
        total,
        unit,
        direction: "past",
      });
    });

    it("is silent, not without notes, when no goal was met", async () => {
      expect(await badgeFor({ conditions: [goal("met")] }, "week", 3)).toMatchObject({ kind: "silent", total: 26 });
    });

    it("counts days when a day condition stands beside the goal", async () => {
      const badge = await badgeFor({ mode: "or", conditions: [goal("met"), goal("done")] }, "week", 2);
      expect(badge).toMatchObject({ kind: "matched", matched: 2, unit: "day" });
    });

    it("counts a number's goal in days", async () => {
      const routines = [buildNumber({ id: "gym-id" as RoutineId, goal: { type: "at-least", value: 8 } })];
      const harness = await buildHarness({
        daily: fixedJournal(
          "daily",
          { type: "day" },
          {
            decorations: [buildDecoration({ conditions: [goal("met")], styles: [buildStyle("background")] })],
            routines,
          },
        ),
      });
      const describeIt = () =>
        harness.resolve(DecorationMatchService).describe({ kind: "journal", journalName: "daily" }, 0);
      expect(describeIt()).toEqual({ kind: "no-notes" });
      for (const [day, water] of [
        ["2026-05-19", 6],
        ["2026-05-20", 8],
        ["2026-05-21", 9],
      ] as const) {
        const path = `${day}.md` as VaultPath;
        harness.host.putFile(path, "", { water });
        harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: day as AnchorString, path });
      }
      expect(describeIt()).toMatchObject({ kind: "matched", matched: 2, total: 90, unit: "day" });
    });

    it("counts the week the journal started in", async () => {
      const timeline = { start: "2026-05-20" as AnchorString, end: { kind: "never" as const } };
      expect(await badgeFor({ conditions: [goal("met")] }, "week", 2, { timeline })).toMatchObject({
        matched: 1,
        total: 2,
      });
    });
  });

  describe("units", () => {
    it("reports weeks for a weekly journal", async () => {
      const decoration = buildDecoration({ mode: "or", conditions: [wildcard], styles: [buildStyle("background")] });
      const harness = await buildHarness({
        weekly: fixedJournal("weekly", { type: "week" }, { decorations: [decoration] }),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = expectMatched(service.describe({ kind: "journal", journalName: "weekly" }, 0));
      expect(badge.unit).toBe("week");
    });

    it("reports intervals for a custom journal", async () => {
      // periodKindForWrite("custom") is "day"; a service that reports that raw value instead
      // of overriding to "interval" fails the unit assertion. And a service that substitutes
      // a day-granular window of the right length (right total, wrong spacing) fails the
      // matched count: interval anchors 14 days apart all land on the same weekday
      // (2020-01-06 is a Monday), but 20 consecutive days would not.
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const harness = await buildHarness({
        sprint: customJournal("sprint", "week", 2, "2020-01-06", { decorations: [decoration] }),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = expectMatched(service.describe({ kind: "journal", journalName: "sprint" }, 0));
      expect(badge.total).toBe(CUSTOM_MATCH_HORIZON);
      expect(badge.matched).toBe(CUSTOM_MATCH_HORIZON);
      expect(badge.unit).toBe("interval");
    });

    it("reports days for an offset decoration on a custom journal", async () => {
      // periodForJournal maps every interval to its own first day, so an interval-anchored
      // window can only ever satisfy offset 1 — reusing it for an offset-3 decoration would
      // report "silent" forever. A day-granular window is the only way this can fire, and
      // its unit must read "day" rather than "interval" to match what was actually walked.
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("offset", { offset: 3 })],
        styles: [buildStyle("background")],
      });
      const harness = await buildHarness({
        sprint: customJournal("sprint", "week", 2, "2020-01-06", { decorations: [decoration] }),
      });
      const service = harness.resolve(DecorationMatchService);

      const badge = expectMatched(service.describe({ kind: "journal", journalName: "sprint" }, 0));
      expect(badge.matched).toBe(7);
      expect(badge.unit).toBe("day");
    });

    it("reports days for a vault-wide decoration", async () => {
      const decoration = buildCalendarDecoration({
        mode: "or",
        conditions: [wildcard],
        styles: [buildStyle("background")],
      });
      const harness = await buildHarness();
      harness.resolve(DecorationsStore).save({ kind: "global" }, [decoration]);
      const service = harness.resolve(DecorationMatchService);

      const badge = expectMatched(service.describe({ kind: "global" }, 0));
      expect(badge.unit).toBe("day");
    });
  });
});
