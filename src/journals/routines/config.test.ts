import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { testContainer } from "@/testing";

import { journalsCoreModule } from "../module";
import { JournalsRepository } from "../repository";
import { fixedJournal, unwrap } from "../testing";

import { MAX_RATING_POINTS, newRoutineId, ratingPoints, routinesSchema } from "./config";

import type { Routine, RoutineId } from "./config";

const mood = () => ({
  id: "r_mood",
  name: "Mood",
  frontmatterKey: "mood",
  kind: "rating",
  start: 1,
  end: 5,
  labels: { "1": "Awful", "5": "Great" },
});
const meditated = () => ({ id: "r_meditated", name: "Meditated", frontmatterKey: "meditated", kind: "check" });
const sleep = () => ({ id: "r_sleep", name: "Sleep", frontmatterKey: "sleep", kind: "number", unit: "h" });

describe("routinesSchema", () => {
  it("parses one routine of each kind", () => {
    const parsed = v.safeParse(routinesSchema, [mood(), meditated(), sleep()]);

    expect(parsed.success && parsed.output).toEqual([mood(), meditated(), sleep()]);
  });

  it("defaults absent labels to none and an absent unit to none", () => {
    const { labels: _labels, ...unlabeled } = mood();
    const { unit: _unit, ...unitless } = sleep();

    const parsed = v.safeParse(routinesSchema, [unlabeled, unitless]);

    expect(parsed.success && parsed.output).toEqual([
      { ...mood(), labels: {} },
      { ...sleep(), unit: "" },
    ]);
  });

  it("accepts a scale that starts below zero", () => {
    expect(v.safeParse(routinesSchema, [{ ...mood(), start: -2, end: 2 }]).success).toBe(true);
  });

  it("accepts a scale of exactly the maximum number of points", () => {
    expect(v.safeParse(routinesSchema, [{ ...mood(), start: 0, end: MAX_RATING_POINTS - 1 }]).success).toBe(true);
  });

  // Narrowing then widening a scale restores its labels, so a label outside the scale is kept.
  it("keeps a label for a point outside the scale", () => {
    const parsed = v.safeParse(routinesSchema, [{ ...mood(), end: 3 }]);

    expect(parsed.success && parsed.output[0]).toMatchObject({ labels: { "1": "Awful", "5": "Great" } });
  });

  it.each([
    { type: "times", per: "week", times: 7 },
    { type: "times", per: "month", times: 28 },
    { type: "weekdays", weekdays: [1, 3, 5] },
  ])("accepts the cadence %j", (cadence) => {
    const parsed = v.safeParse(routinesSchema, [{ ...meditated(), cadence }]);

    expect(parsed.success && parsed.output).toEqual([{ ...meditated(), cadence }]);
  });

  it.each([
    { type: "at-least", value: 7.5 },
    { type: "at-most", value: 0 },
  ])("accepts the goal %j", (goal) => {
    const parsed = v.safeParse(routinesSchema, [{ ...sleep(), goal }]);

    expect(parsed.success && parsed.output).toEqual([{ ...sleep(), goal }]);
  });

  it("rejects two routines with the same id", () => {
    expect(v.safeParse(routinesSchema, [mood(), { ...meditated(), id: "r_mood" }]).success).toBe(false);
  });

  it("rejects two routines with the same property", () => {
    expect(v.safeParse(routinesSchema, [mood(), { ...meditated(), frontmatterKey: "mood" }]).success).toBe(false);
  });
});

describe("ratingPoints", () => {
  it("lists every point of the scale from start to end", () => {
    const routine = { ...mood(), id: "r_mood" as RoutineId, kind: "rating", start: -2, end: 2 } as const;

    expect(ratingPoints(routine)).toEqual([-2, -1, 0, 1, 2]);
  });
});

describe("newRoutineId", () => {
  it("mints a distinct non-empty id each call", () => {
    const a = newRoutineId();
    const b = newRoutineId();

    expect(a).not.toBe("");
    expect(a).not.toBe(b);
  });
});

async function loadJournal(raw: unknown) {
  const harness = await testContainer({
    modules: [journalsCoreModule],
    data: { journals: { daily: raw } },
    allow: { dataRepair: true },
  });
  return unwrap(harness.resolve(JournalsRepository).get("daily"));
}

const withRoutines = (routines: unknown[], extra: object = {}) =>
  fixedJournal("daily", { type: "day" }, { routines: routines as Routine[], ...extra });

describe("journal routine repair on load", () => {
  // A default scale or name would silently reinterpret every value the notes already hold.
  it.each([
    ["a non-integer start", { ...mood(), start: 1.5 }],
    ["an end equal to its start", { ...mood(), start: 3, end: 3 }],
    ["an end below its start", { ...mood(), start: 5, end: 1 }],
    ["more points than a scale may hold", { ...mood(), start: 0, end: 10 }],
    ["an empty name", { ...mood(), name: "" }],
    ["an empty property", { ...mood(), frontmatterKey: "" }],
    ["an unknown kind", { ...mood(), kind: "slider" }],
    ["an empty id", { ...mood(), id: "" }],
  ])("a routine with %s is dropped, keeping its siblings", async (_label, bad) => {
    const journal = await loadJournal(withRoutines([meditated(), bad, sleep()]));

    expect(journal.routines).toEqual([meditated(), sleep()]);
  });

  it("a journal whose only routine is bad keeps no routine and every other field", async () => {
    const stored = withRoutines([]);

    const journal = await loadJournal(withRoutines([{ ...mood(), start: 3, end: 3 }]));

    expect(journal).toEqual(stored);
  });

  it("unreadable labels reset to none, keeping the routine", async () => {
    const journal = await loadJournal(withRoutines([{ ...mood(), labels: 5 }, sleep()]));

    expect(journal.routines).toEqual([{ ...mood(), labels: {} }, sleep()]);
  });

  it("an unreadable unit resets to none, keeping the routine", async () => {
    const journal = await loadJournal(withRoutines([mood(), { ...sleep(), unit: 3 }]));

    expect(journal.routines).toEqual([mood(), { ...sleep(), unit: "" }]);
  });

  // A shortened weekday list or a default goal would judge the notes by a rule nobody chose.
  it.each([
    ["no times", { type: "times", per: "week", times: 0 }],
    ["more times than a week has days", { type: "times", per: "week", times: 8 }],
    ["more times than every month has days", { type: "times", per: "month", times: 29 }],
    ["an unknown period", { type: "times", per: "year", times: 3 }],
    ["no weekdays", { type: "weekdays", weekdays: [] }],
    ["one bad weekday among good ones", { type: "weekdays", weekdays: [1, 9] }],
    ["an unknown type", { type: "often" }],
    ["no shape at all", 5],
  ])("a cadence with %s is dropped whole, keeping the routine", async (_label, cadence) => {
    const journal = await loadJournal(withRoutines([mood(), { ...meditated(), cadence }, sleep()]));

    expect(journal.routines).toEqual([mood(), meditated(), sleep()]);
  });

  it.each([
    ["an unknown type", { type: "around", value: 8 }],
    ["a text value", { type: "at-least", value: "8" }],
    ["an at-least value every day would reach", { type: "at-least", value: 0 }],
    ["a negative at-most value", { type: "at-most", value: -1 }],
    ["no value", { type: "at-least" }],
    ["no shape at all", 8],
  ])("a goal with %s is dropped whole, keeping the routine", async (_label, goal) => {
    const journal = await loadJournal(withRoutines([mood(), { ...sleep(), goal }]));

    expect(journal.routines).toEqual([mood(), sleep()]);
  });

  it("unreadable former names are dropped, keeping the routine", async () => {
    const journal = await loadJournal(withRoutines([{ ...mood(), formerKeys: 5 }, sleep()]));

    expect(journal.routines).toEqual([mood(), sleep()]);
  });

  it("keeps former names across a load", async () => {
    const stored = { ...mood(), formerKeys: ["humor"] };

    const journal = await loadJournal(withRoutines([stored]));

    expect(journal.routines).toEqual([stored]);
  });

  it("two routines on one property are repaired as two questions on one property are", async () => {
    const question = { type: "text", variable: "mood", question: "Mood?", frontmatterKey: "mood", required: false };
    const prompts = await loadJournal(
      fixedJournal("daily", { type: "day" }, { prompts: [question, { ...question, variable: "energy" }] as never }),
    );
    const routines = await loadJournal(withRoutines([mood(), { ...meditated(), frontmatterKey: "mood" }]));

    expect(routines.routines).toEqual(prompts.prompts);
    expect(routines.routines).toEqual([]);
  });
});
