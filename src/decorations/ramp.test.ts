import { describe, expect, it } from "vitest";

import { buildCheck, buildNumber, buildRating } from "@/journals/routines/testing";

import { drawStyle, previewStyle, rampColorAt, rampSamples, rampScaleOf } from "./ramp";
import { buildRamp, buildStyle } from "./testing";

import type { ColorSettings, JournalDecorationBorder, JournalDecorationStyle } from "./config";

const custom = (color: string): ColorSettings => ({ type: "custom", color });
const lowest = custom("#000000");
const highest: ColorSettings = { type: "theme", name: "interactive-accent" };
const middle = custom("#888888");
const fiveStep = { start: 1, end: 5 };
const aroundZero = { start: -3, end: 3 };
const ramp = buildRamp({ lowest, highest });
const throughMiddle = buildRamp({ lowest, middle, highest });

const nothing = () => null;

describe("a routine's ramp scale", () => {
  const upTo = (value: number) => buildNumber({ goal: { type: "at-least", value } });

  it.each([
    ["a rating", buildRating(), { start: 1, end: 5 }, [1, 2, 3, 4, 5]],
    ["a number with an at-least goal", upTo(8), { start: 0, end: 8 }, [0, 2, 4, 6, 8]],
    ["a decimal goal", upTo(0.3), { start: 0, end: 0.3 }, [0, 0.075, 0.15, 0.225, 0.3]],
    ["a long goal", upTo(1_234_567), { start: 0, end: 1_234_567 }, [0, 308_642, 617_284, 925_925, 1_234_567]],
    ["a number with an at-most goal", buildNumber({ goal: { type: "at-most", value: 2 } }), undefined, []],
    ["a number without a goal", buildNumber(), undefined, []],
    ["a check", buildCheck(), undefined, []],
  ])("reads %s", (_label, routine, scale, samples) => {
    expect(rampScaleOf(routine)).toEqual(scale);
    expect(rampSamples(routine)).toEqual(samples);
  });
});

describe("rampColorAt", () => {
  it.each([
    ["the lowest color at the start", ramp, fiveStep, 1, lowest],
    ["the highest color at the end", ramp, fiveStep, 5, highest],
    [
      "a blend in proportion to the position",
      ramp,
      fiveStep,
      2,
      custom("color-mix(in oklab, #000000 75%, var(--interactive-accent) 25%)"),
    ],
    ["the middle color halfway", throughMiddle, aroundZero, 0, middle],
    [
      "a blend toward the middle in the first half",
      throughMiddle,
      aroundZero,
      -1,
      custom("color-mix(in oklab, #000000 33.33%, #888888 66.67%)"),
    ],
    [
      "a blend away from the middle in the second half",
      throughMiddle,
      aroundZero,
      1,
      custom("color-mix(in oklab, #888888 66.67%, var(--interactive-accent) 33.33%)"),
    ],
  ])("gives %s", (_label, color, scale, value, expected) => {
    expect(rampColorAt(color, scale, value, true)).toEqual(expected);
  });

  it.each([
    [2, ramp, lowest],
    [3, ramp, highest],
    [4, ramp, highest],
    [2, throughMiddle, middle],
    [3, throughMiddle, middle],
    [4, throughMiddle, highest],
  ])("picks the nearest of its own colors for %d where colors cannot be blended", (value, color, expected) => {
    expect(rampColorAt(color, fiveStep, value, false)).toEqual(expected);
  });
});

describe("drawStyle", () => {
  const red = custom("#ff0000");
  const draw = () => red;
  const border = (overrides: Partial<JournalDecorationBorder>): JournalDecorationStyle => ({
    ...buildStyle("border"),
    ...overrides,
  });
  const side = buildStyle("border").left;
  const hidden = { ...side, show: false };
  const ramped = { ...side, color: ramp };

  it("returns a style with no ramp as it is", () => {
    const style = buildStyle("icon");
    expect(drawStyle(style, nothing)).toBe(style);
  });

  it("puts the resolved color in the ramp's place", () => {
    expect(drawStyle({ ...buildStyle("shape"), color: ramp }, draw)).toEqual(buildStyle("shape", { color: red }));
  });

  it("draws nothing without a color", () => {
    expect(drawStyle({ ...buildStyle("background"), color: ramp }, nothing)).toBeNull();
  });

  it("hides only the side whose color is missing", () => {
    const drawn = drawStyle(border({ border: "different", top: ramped, right: hidden, bottom: hidden }), nothing);
    expect(drawn).toMatchObject({ top: { show: false }, left: { show: true, color: side.color } });
  });

  it("draws nothing when the only side shown has no color", () => {
    const only = { left: hidden, right: hidden, bottom: hidden, top: ramped };
    expect(drawStyle(border({ border: "different", ...only }), nothing)).toBeNull();
  });

  it("lets the left side answer for a uniform border", () => {
    const all = { left: ramped, right: ramped, top: ramped, bottom: ramped };
    expect(drawStyle(border(all), nothing)).toBeNull();
    expect(drawStyle(border(all), draw)).toMatchObject({ left: { show: true, color: red } });
  });
});

describe("previewStyle", () => {
  it("shows a ramp in its highest color and keeps the mark's size and place", () => {
    const mark = buildStyle("icon", { size: 0.8, placement_x: "left" });
    expect(previewStyle({ ...mark, color: ramp })).toEqual({ ...mark, color: highest });
  });
});
