import { beforeAll, describe, expect, it } from "vitest";

import { initLocale } from "@/i18n";
import { buildCheck, buildNumber, buildRating } from "@/journals/routines/testing";

import { buildText } from "./testing";
import {
  defaultPattern,
  defaultTextStyle,
  drawText,
  patternProblem,
  renderPattern,
  sampleValue,
  unfilledVariables,
} from "./text-pattern";

beforeAll(() => initLocale("en"));

const water = buildNumber({ unit: "gl", goal: { type: "at-least", value: 8 } });
const unitless = buildNumber({ unit: "" });
const mood = buildRating({ labels: { "3": "{{value}}", "4": "🙂", "5": "" } });

describe("renderPattern", () => {
  it.each([
    ["a number", "{{value}}", water, 12, "12"],
    ["a zero", "{{value}}", water, 0, "0"],
    ["a unit", "{{value}} {{unit}}", water, 12, "12 gl"],
    ["no space for a missing unit", "{{value}} {{unit}}", unitless, 12, "12"],
    ["text around a goal", "💧{{value}}/{{goal}}", water, 6, "💧6/8"],
    ["a pattern with no variable", "💧", water, 6, "💧"],
    ["a routine's name", "{{ name }}", water, 6, "Water"],
    ["a point's label", "{{label}}", mood, 4, "🙂"],
    ["the number of a point with a blank label", "{{label}}", mood, 5, "5"],
    ["the number of a point with no label", "{{label}}", mood, 1, "1"],
    ["a label that looks like a variable", "{{label}}", mood, 3, "{{value}}"],
    ["a rating's number", "{{value}}", mood, 4, "4"],
    ["a number for its label", "{{label}}", water, 6, "6"],
    ["a check's answer", "{{value}}", buildCheck(), "done", "Done"],
    ["a check's answer for its label", "{{label}}", buildCheck(), "skipped", "Skipped"],
    ["nothing for a unit a rating lacks", "{{unit}}", mood, 4, ""],
    ["an unknown variable as typed", "{{foo}}", water, 6, "{{foo}}"],
    ["an offset as typed", "{{value+1}}", water, 6, "{{value+1}}"],
    ["a format as typed", "{{value:0}}", water, 6, "{{value:0}}"],
  ] as const)("writes %s", (_label, pattern, routine, value, text) => {
    expect(renderPattern(pattern, routine, value)).toBe(text);
  });
});

describe("patternProblem", () => {
  it.each(["", "  "])("calls %j empty", (pattern) => {
    expect(patternProblem(pattern)).toEqual({ kind: "empty" });
  });

  it.each(["{{foo}}", "{{value+1}}", "{{value:0}}", "{{random_line(x)}}", "{{a b}}"])("names %s", (raw) => {
    expect(patternProblem(`💧${raw} {{value}}`)).toEqual({ kind: "unknown", raw });
  });

  it.each(["💧{{value}}", "💧", "{{ label }} {{unit}} {{goal}} {{name}}"])("accepts %s", (pattern) => {
    expect(patternProblem(pattern)).toBeUndefined();
  });
});

describe("unfilledVariables", () => {
  it.each([
    ["a number with neither", unitless, ["unit", "goal"]],
    ["a rating", mood, ["unit", "goal"]],
    ["a number with both", water, []],
  ])("lists what %s leaves empty", (_label, routine, expected) => {
    expect(unfilledVariables("{{value}} {{unit}} {{goal}}", routine)).toEqual(expected);
  });

  it("leaves out variables the pattern does not use", () => {
    expect(unfilledVariables("{{value}}", unitless)).toEqual([]);
  });
});

describe("a routine's starting text", () => {
  it.each([
    [mood, "{{label}}", 5],
    [water, "{{value}} {{unit}}", 8],
    [unitless, "{{value}} {{unit}}", 12],
    [buildCheck(), "{{value}}", "done"],
  ])("suits $kind", (routine, pattern, sample) => {
    expect(defaultPattern(routine)).toBe(pattern);
    expect(sampleValue(routine)).toBe(sample);
    expect(defaultTextStyle(routine)).toMatchObject({ routineId: routine.id, pattern, narrow: { type: "same" } });
  });
});

describe("drawText", () => {
  it.each([
    ["the same text", { type: "same" }, "12 gl"],
    ["no text when hidden", { type: "hidden" }, ""],
    ["its own text", { type: "pattern", pattern: "💧" }, "💧"],
  ] as const)("gives a narrow calendar %s", (_label, narrow, narrowText) => {
    const style = buildText({ pattern: "{{value}} {{unit}}", narrow });
    expect(drawText(style, water, 12)).toMatchObject({ text: "12 gl", narrowText });
  });

  it("draws nothing when no pattern gives any text", () => {
    expect(drawText(buildText({ pattern: "{{unit}}" }), unitless, 12)).toBeNull();
  });

  it("still draws when only the narrow pattern gives text", () => {
    const style = buildText({ pattern: "{{unit}}", narrow: { type: "pattern", pattern: "{{value}}" } });
    expect(drawText(style, unitless, 12)).toMatchObject({ text: "", narrowText: "12" });
  });

  it.each([
    [water, 12, { name: "Water", value: "12 gl" }],
    [mood, 4, { name: "Mood", value: "4 (🙂)" }],
    [buildCheck(), "missed", { name: "Gym", value: "Missed" }],
  ] as const)("carries the full value whatever the pattern says", (routine, value, entry) => {
    expect(drawText(buildText({ pattern: "x" }), routine, value)).toMatchObject({ entry });
  });
});
