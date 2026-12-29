import { describe, expect, it } from "vitest";

import { convertPropertyDecorations, type DecorationConversion } from "./prompt-conversion";
import { buildCondition, buildDecoration, buildStyle } from "./testing";

import type { JournalDecoration, JournalDecorationCondition, JournalDecorationStringPropertyCondition } from "./config";

const POINTS = new Map([
  ["awful", 1],
  ["good", 2],
  ["great", 3],
]);

function is(
  value: string,
  overrides: Partial<JournalDecorationStringPropertyCondition> = {},
): JournalDecorationStringPropertyCondition {
  return {
    type: "property",
    name: "mood",
    valueType: "text",
    condition: "eq",
    value,
    source: "note",
    quantifier: "any",
    typeIds: [],
    ...overrides,
  };
}

function convert(
  decorations: readonly JournalDecoration[],
  points: ReadonlyMap<string, number> = POINTS,
): DecorationConversion {
  return convertPropertyDecorations(decorations, { property: "mood", routineId: "mood-id", points });
}

const great = { type: "routine", routineId: "mood-id", condition: "eq", value: 3 };

describe("convertPropertyDecorations", () => {
  it("turns an exact match into the routine's point and keeps the rest of the decoration", () => {
    const rule = buildDecoration({ name: "Great days", conditions: [is("great")], styles: [buildStyle("background")] });

    expect(convert([rule])).toEqual({
      decorations: [{ ...rule, conditions: [great] }],
      converted: 1,
      attention: [],
    });
  });

  it("converts what it can and still lists the decoration as it was", () => {
    const isNotAwful = is("awful", { condition: "neq" });
    const rule = buildDecoration({ mode: "or", conditions: [is("great"), isNotAwful] });

    const result = convert([rule]);

    expect(result.decorations[0]?.conditions).toEqual([great, isNotAwful]);
    expect(result.converted).toBe(1);
    expect(result.attention).toEqual([rule]);
  });

  it.each<[string, JournalDecorationCondition, boolean]>([
    ["is not", is("great", { condition: "neq" }), true],
    ["contains", is("great", { condition: "contains" }), true],
    ["does not contain", is("great", { condition: "does-not-contain" }), true],
    ["starts with", is("great", { condition: "starts-with" }), true],
    ["ends with", is("great", { condition: "ends-with" }), true],
    ["equals an unknown value", is("meh"), true],
    ["equals, over the note and its notelets", is("great", { source: "both" }), true],
    ["equals, matching when none does", is("great", { quantifier: "none" }), true],
    ["exists", is("", { condition: "exists" }), false],
    ["does not exist", is("", { condition: "does-not-exist" }), false],
    ["equals, over notelets only", is("great", { source: "notelets" }), false],
    ["equals, on another property", is("great", { name: "energy" }), false],
    ["a number rule", { ...is(""), valueType: "number", condition: "eq", value: 3 }, false],
    ["a rule about something else", buildCondition("has-note"), false],
  ])("leaves %s unchanged", (_name, condition, listed) => {
    const rule = buildDecoration({ conditions: [condition] });

    expect(convert([rule])).toEqual({ decorations: [rule], converted: 0, attention: listed ? [rule] : [] });
  });

  it("leaves a match on a shared point unchanged, since the point marks other days too", () => {
    const rule = buildDecoration({ conditions: [is("good")] });

    expect(convert([rule], new Map([...POINTS, ["good", 3]]))).toEqual({
      decorations: [rule],
      converted: 0,
      attention: [rule],
    });
  });
});
