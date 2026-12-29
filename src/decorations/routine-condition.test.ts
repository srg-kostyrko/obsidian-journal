import { describe, expect, it } from "vitest";

import type { NoteMetadata } from "@/infrastructure/host";
import { buildCheck, buildNumber, buildRating } from "@/journals/routines/testing";

import { checkRoutine, routineConditionFits } from "./routine-condition";

import type { JournalDecorationRoutineCondition } from "./config";

const mood = buildRating();
const gym = buildCheck();
const weeklyGym = buildCheck({ cadence: { type: "times", per: "week", times: 3 } });
const water = buildNumber();
const atLeast = buildNumber({ goal: { type: "at-least", value: 8 } });
const atMost = buildNumber({ goal: { type: "at-most", value: 2 } });

type State = "recorded" | "not-recorded" | "done" | "missed" | "skipped" | "met" | "partly-met";
type Comparison = "eq" | "gte" | "lte";

const state = (condition: State): JournalDecorationRoutineCondition => ({ type: "routine", routineId: "r", condition });
const compare = (condition: Comparison, value: number): JournalDecorationRoutineCondition => ({
  type: "routine",
  routineId: "r",
  condition,
  value,
});
const note = (properties: Record<string, unknown>): NoteMetadata => ({ title: "t", tags: [], properties });

describe("checkRoutine", () => {
  it.each([
    [mood, { mood: 4 }, state("recorded"), true],
    [mood, { mood: 4 }, compare("gte", 4), true],
    [mood, { mood: 4 }, compare("lte", 4), true],
    [mood, { mood: 4 }, compare("eq", 4), true],
    [mood, { mood: 4 }, state("not-recorded"), false],
    [mood, { mood: 4 }, compare("gte", 5), false],
    [mood, { mood: 4 }, compare("lte", 3), false],
    [mood, { mood: 4 }, compare("eq", 3), false],
    [mood, { mood: 4 }, state("done"), false],
    [gym, { gym: "done" }, state("done"), true],
    [gym, { gym: "done" }, state("recorded"), true],
    [gym, { gym: "done" }, state("missed"), false],
    [gym, { gym: "missed" }, state("missed"), true],
    [gym, { gym: "skipped" }, state("skipped"), true],
    [gym, { gym: "skipped" }, state("recorded"), true],
    [gym, { gym: "skipped" }, state("not-recorded"), false],
    [gym, { gym: "skipped" }, state("done"), false],
    [gym, { gym: "skipped" }, state("missed"), false],
    [gym, { gym: "missed" }, state("skipped"), false],
    [gym, {}, state("skipped"), false],
    [gym, { gym: "done" }, state("met"), false],
    [gym, { gym: "done" }, state("partly-met"), false],
    [gym, { gym: "done" }, compare("eq", 1), false],
    [water, { water: 0 }, state("recorded"), true],
    [water, { water: 0 }, compare("eq", 0), true],
    [atLeast, { water: 8 }, state("met"), true],
    [atLeast, { water: 8 }, state("partly-met"), false],
    [atLeast, { water: 6 }, state("met"), false],
    [atLeast, { water: 6 }, state("partly-met"), true],
    [atLeast, { water: 0 }, state("partly-met"), false],
    [atLeast, {}, state("met"), false],
    [atLeast, {}, state("partly-met"), false],
    [atLeast, { water: "8" }, state("met"), false],
    [atMost, { water: 0 }, state("met"), true],
    [atMost, { water: 3 }, state("met"), false],
    [atMost, { water: 3 }, state("partly-met"), false],
    [atMost, {}, state("met"), false],
    [water, { water: 8 }, state("met"), false],
    [weeklyGym, { gym: "done" }, state("met"), false],
  ])("reads $0.name in $1 against $2 as $3", (routine, properties, condition, expected) => {
    expect(checkRoutine(condition, routine, note(properties))).toBe(expected);
  });

  it.each([[{}], [{ mood: null }], [{ mood: "" }]])(
    "reads an absent or empty property in %o as not recorded",
    (raw) => {
      expect(checkRoutine(state("not-recorded"), mood, note(raw))).toBe(true);
      expect(checkRoutine(state("recorded"), mood, note(raw))).toBe(false);
    },
  );

  it.each([[9], ["4"]])("matches nothing for the unreadable value %o", (raw) => {
    for (const condition of [state("recorded"), state("not-recorded"), compare("gte", 1)]) {
      expect(checkRoutine(condition, mood, note({ mood: raw }))).toBe(false);
    }
  });

  it("matches nothing without a note", () => {
    expect(checkRoutine(state("recorded"), mood, null)).toBe(false);
    expect(checkRoutine(state("not-recorded"), mood, null)).toBe(false);
  });

  it("matches nothing for a routine that no longer exists", () => {
    expect(checkRoutine(state("recorded"), undefined, note({ mood: 4 }))).toBe(false);
    expect(checkRoutine(state("not-recorded"), undefined, note({}))).toBe(false);
  });
});

describe("routineConditionFits", () => {
  it.each([
    [atLeast, state("met"), true],
    [atLeast, state("partly-met"), true],
    [atMost, state("met"), true],
    [atMost, state("partly-met"), false],
    [water, state("met"), false],
    [water, state("partly-met"), false],
    [mood, compare("eq", 6), false],
    [mood, compare("eq", 0), false],
    [mood, compare("gte", 6), false],
    [mood, compare("lte", 0), false],
    [mood, compare("eq", 2.5), false],
    [mood, state("done"), false],
    [mood, compare("eq", 5), true],
    [mood, compare("gte", 0), true],
    [gym, compare("eq", 1), false],
    [gym, state("missed"), true],
    [gym, state("skipped"), true],
    [mood, state("skipped"), false],
    [water, state("skipped"), false],
    [water, state("done"), false],
    [water, compare("eq", 99), true],
    [mood, state("recorded"), true],
    [gym, state("not-recorded"), true],
    [gym, state("met"), false],
    [gym, state("partly-met"), false],
    [weeklyGym, state("met"), true],
    [weeklyGym, state("partly-met"), true],
    [mood, state("met"), false],
  ])("$0.name with $1 is $2", (routine, condition, expected) => {
    expect(routineConditionFits(condition, routine)).toBe(expected);
  });
});
