import { describe, expect, it } from "vitest";

import type { Cadence } from "@/journals/routines/cadence";

import { goalMatches, goalOnlyPeriod, goalPeriods, goalsNeverMatch } from "./routine-goal";
import { buildCondition, buildDecoration } from "./testing";

const weekly: Cadence = { type: "times", per: "week", times: 3 };
const monthly: Cadence = { type: "times", per: "month", times: 10 };
const onDays: Cadence = { type: "weekdays", weekdays: [1, 3, 5] };
const cadenceOf = (id: string): Cadence | undefined => ({ gym: weekly, read: monthly, run: onDays })[id];

const met = (routineId: string) => buildCondition("routine", { routineId, condition: "met" });
const partlyMet = (routineId: string) => buildCondition("routine", { routineId, condition: "partly-met" });
const done = buildCondition("routine", { routineId: "gym", condition: "done" });

describe("goalMatches", () => {
  it.each([
    ["met", { done: 3, target: 3, met: true, excused: false }, true],
    ["met", { done: 4, target: 3, met: true, excused: false }, true],
    ["met", { done: 2, target: 3, met: false, excused: false }, false],
    ["met", { done: 0, target: 0, met: false, excused: true }, false],
    ["partly-met", { done: 2, target: 3, met: false, excused: false }, true],
    ["partly-met", { done: 3, target: 3, met: true, excused: false }, false],
    ["partly-met", { done: 0, target: 3, met: false, excused: false }, false],
    ["partly-met", { done: 0, target: 0, met: false, excused: true }, false],
  ] as const)("reads %s against %o as %s", (condition, verdict, expected) => {
    expect(goalMatches({ type: "routine", routineId: "gym", condition }, { period: "week", ...verdict })).toBe(
      expected,
    );
  });

  it.each(["met", "partly-met"] as const)("does not match %s without a verdict", (condition) => {
    expect(goalMatches({ type: "routine", routineId: "gym", condition }, undefined)).toBe(false);
  });
});

describe("goalPeriods", () => {
  it("names the period of every goal", () => {
    const decoration = buildDecoration({ conditions: [met("run"), partlyMet("read"), done] });
    expect([...goalPeriods(decoration, cadenceOf)]).toEqual(["week", "month"]);
  });

  it("names none for a routine without an expectation", () => {
    expect(goalPeriods(buildDecoration({ conditions: [met("gone")] }), cadenceOf).size).toBe(0);
  });

  it("names none for conditions about a day", () => {
    expect(goalPeriods(buildDecoration({ conditions: [done] }), cadenceOf).size).toBe(0);
  });
});

describe("goalOnlyPeriod", () => {
  it("is the period the goals share", () => {
    expect(goalOnlyPeriod(buildDecoration({ conditions: [met("gym"), partlyMet("run")] }), cadenceOf)).toBe("week");
  });

  it.each([
    ["a day condition stands beside the goal", [met("gym"), done]],
    ["the goals are over different periods", [met("gym"), met("read")]],
    ["one goal's routine has no expectation", [met("gym"), met("gone")]],
    ["there is no condition", []],
  ])("is undefined when %s", (_label, conditions) => {
    expect(goalOnlyPeriod(buildDecoration({ conditions }), cadenceOf)).toBeUndefined();
  });
});

describe("goalsNeverMatch", () => {
  it.each([
    ["a goal and a day condition, all required", "and", [met("gym"), done], true],
    ["a goal or a day condition", "or", [met("gym"), done], false],
    ["a weekly and a monthly goal, both required", "and", [met("gym"), met("read")], true],
    ["a weekly or a monthly goal", "or", [met("gym"), met("read")], false],
    ["two weekly goals", "and", [met("gym"), met("run")], false],
    // "water" is a number's goal: judged on the day, so no expectation answers for it.
    ["a number's goal and a day condition", "and", [met("water"), done], false],
    ["a number's goal and a weekly goal, both required", "and", [met("water"), met("gym")], true],
    ["a number's goal or a weekly goal", "or", [met("water"), met("gym")], false],
    ["day conditions alone", "and", [done, buildCondition("has-note")], false],
  ] as const)("reads %s", (_label, mode, conditions, expected) => {
    expect(goalsNeverMatch({ mode, conditions: [...conditions] }, cadenceOf)).toBe(expected);
  });
});
