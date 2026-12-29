import { describe, expect, it } from "vitest";

import { isGoalValue, judgeNumberGoal } from "./number-goal";

describe("judgeNumberGoal", () => {
  it.each([
    ["at-least", 8, 8, "met"],
    ["at-least", 8, 9.5, "met"],
    ["at-least", 8, 6, "partly-met"],
    ["at-least", 8, 0, "none"],
    ["at-least", 8, -1, "none"],
    ["at-most", 2, 0, "met"],
    ["at-most", 2, 2, "met"],
    ["at-most", 2, 2.5, "none"],
    ["at-most", 0, 0, "met"],
  ] as const)("%s %d reads %d as %s", (type, goal, value, expected) => {
    expect(judgeNumberGoal({ type, value: goal }, value)).toBe(expected);
  });
});

describe("isGoalValue", () => {
  it.each([
    ["at-least", 0.5, true],
    ["at-least", 0, false],
    ["at-least", -1, false],
    ["at-least", "", false],
    ["at-least", Infinity, false],
    ["at-most", 0, true],
    ["at-most", -1, false],
    ["at-most", undefined, false],
  ] as const)("%s with %s is %s", (type, value, expected) => {
    expect(isGoalValue(type, value)).toBe(expected);
  });
});
