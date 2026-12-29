import { describe, expect, it } from "vitest";

import { CalendarDate } from "@/calendar";

import { fixedWindow, needsNotes, MATCH_HORIZON } from "./match-window";
import { buildCondition, buildDecoration } from "./testing";

const noCadence = (): undefined => undefined;

function date(s: string): CalendarDate {
  const r = CalendarDate.parse(s);
  if (r.kind === "err") throw new Error(`bad date: ${s}`);
  return r.value;
}

describe("fixedWindow", () => {
  it("returns the horizon's worth of periods for its kind", () => {
    expect(fixedWindow("day", date("2026-05-25"), "past")).toHaveLength(MATCH_HORIZON.day);
  });

  it("ends a past window at today's period", () => {
    const window = fixedWindow("day", date("2026-05-25"), "past");
    expect(window.at(-1)?.anchor.toAnchor()).toBe("2026-05-25");
  });

  it("starts a past window a horizon back from today", () => {
    const window = fixedWindow("day", date("2026-05-25"), "past");
    expect(window.at(0)?.anchor.toAnchor()).toBe("2026-02-25");
  });

  it("starts a future window at today's period", () => {
    const window = fixedWindow("day", date("2026-05-25"), "future");
    expect(window.at(0)?.anchor.toAnchor()).toBe("2026-05-25");
  });

  it("returns periods in chronological order", () => {
    const window = fixedWindow("week", date("2026-05-25"), "past");
    const anchors = window.map((p) => p.anchor.toAnchor());
    expect([...anchors].toSorted()).toEqual(anchors);
  });

  it("uses the kind's own horizon rather than the day horizon", () => {
    expect(fixedWindow("month", date("2026-05-25"), "past")).toHaveLength(MATCH_HORIZON.month);
  });
});

describe("needsNotes", () => {
  it("treats a routine condition as needing notes", () => {
    const decoration = buildDecoration({ conditions: [buildCondition("routine", { routineId: "r1" })] });
    expect(needsNotes(decoration, noCadence)).toBe(true);
  });

  it("does not ask for a period note on behalf of a check's goal, which reads the days' notes", () => {
    const decoration = buildDecoration({
      conditions: [buildCondition("routine", { routineId: "r1", condition: "met" })],
    });
    expect(needsNotes(decoration, () => ({ type: "times", per: "week", times: 3 }))).toBe(false);
  });

  it("asks for a period note on behalf of a number's goal, which reads that note", () => {
    const decoration = buildDecoration({
      conditions: [buildCondition("routine", { routineId: "r1", condition: "met" })],
    });
    expect(needsNotes(decoration, noCadence)).toBe(true);
  });

  it("treats an and-decoration with one note-based condition as needing notes", () => {
    const decoration = buildDecoration({
      mode: "and",
      conditions: [buildCondition("weekday", { weekdays: [1] }), buildCondition("has-note")],
    });
    expect(needsNotes(decoration, noCadence)).toBe(true);
  });

  it("treats an and-decoration with no note-based condition as not needing notes", () => {
    const decoration = buildDecoration({
      mode: "and",
      conditions: [buildCondition("weekday", { weekdays: [1] }), buildCondition("date")],
    });
    expect(needsNotes(decoration, noCadence)).toBe(false);
  });

  it("treats an or-decoration with one date condition as not needing notes", () => {
    const decoration = buildDecoration({
      mode: "or",
      conditions: [buildCondition("has-note"), buildCondition("date")],
    });
    expect(needsNotes(decoration, noCadence)).toBe(false);
  });

  it("treats an or-decoration whose conditions are all note-based as needing notes", () => {
    const decoration = buildDecoration({
      mode: "or",
      conditions: [buildCondition("has-note"), buildCondition("tag")],
    });
    expect(needsNotes(decoration, noCadence)).toBe(true);
  });

  it("treats a note-size condition as needing notes", () => {
    const decoration = buildDecoration({ mode: "and", conditions: [buildCondition("note-size")] });
    expect(needsNotes(decoration, noCadence)).toBe(true);
  });

  it("treats an offset condition as not needing notes", () => {
    const decoration = buildDecoration({ mode: "and", conditions: [buildCondition("offset")] });
    expect(needsNotes(decoration, noCadence)).toBe(false);
  });

  it("treats a decoration with no conditions as not needing notes", () => {
    expect(needsNotes(buildDecoration({ mode: "and", conditions: [] }), noCadence)).toBe(false);
  });

  it("does not require period notes for a has-notelet decoration", () => {
    expect(needsNotes({ mode: "and", conditions: [{ type: "has-notelet", typeIds: [] }], styles: [] }, noCadence)).toBe(
      false,
    );
  });

  it("does not require period notes for a notelet-scoped tag condition", () => {
    const decoration = buildDecoration({
      mode: "and",
      conditions: [buildCondition("tag", { source: "notelets" })],
    });
    expect(needsNotes(decoration, noCadence)).toBe(false);
  });

  it("requires period notes for a note-scoped property condition", () => {
    const decoration = buildDecoration({
      mode: "and",
      conditions: [buildCondition("property", { source: "note" })],
    });
    expect(needsNotes(decoration, noCadence)).toBe(true);
  });

  it("does not require period notes when has-notelet is or-ed with a note-based condition", () => {
    expect(
      needsNotes(
        {
          mode: "or",
          conditions: [
            { type: "has-notelet", typeIds: [] },
            { type: "has-note", presence: "exists" },
          ],
          styles: [],
        },
        noCadence,
      ),
    ).toBe(false);
  });
});

describe("needsNotes for tasks conditions", () => {
  it("needs notes when the question reads only the period note", () => {
    const decoration = buildDecoration({ mode: "and", conditions: [buildCondition("tasks", { source: "note" })] });
    expect(needsNotes(decoration, noCadence)).toBe(true);
  });

  it.each(["both", "notelets"] as const)("does not need notes when the source is %s", (source) => {
    const decoration = buildDecoration({ mode: "and", conditions: [buildCondition("tasks", { source })] });
    expect(needsNotes(decoration, noCadence)).toBe(false);
  });
});

describe("needsNotes for linked and missing", () => {
  it("needsNotes is false for missing and for linked", () => {
    expect(
      needsNotes(
        buildDecoration({ mode: "and", conditions: [buildCondition("has-note", { presence: "missing" })] }),
        noCadence,
      ),
    ).toBe(false);
    expect(needsNotes(buildDecoration({ mode: "and", conditions: [buildCondition("linked")] }), noCadence)).toBe(false);
    expect(
      needsNotes(
        buildDecoration({
          mode: "and",
          conditions: [buildCondition("linked"), buildCondition("has-note", { presence: "missing" })],
        }),
        noCadence,
      ),
    ).toBe(false);
  });
});

describe("needsNotes for created", () => {
  it("a decoration with only created does not need notes", () => {
    expect(needsNotes(buildDecoration({ mode: "and", conditions: [buildCondition("created")] }), noCadence)).toBe(
      false,
    );
  });
});
