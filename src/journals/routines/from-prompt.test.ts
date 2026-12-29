import { describe, expect, it } from "vitest";

import { buildNoteletType, fixedJournal } from "../testing";

import {
  conversionBlocker,
  defaultDraft,
  pointFor,
  routineFromPrompt,
  surveyAnswers,
  type ChoicePrompt,
} from "./from-prompt";

import type { JournalConfig } from "../config";
import type { TypeId } from "../notelets/config";

const mood: ChoicePrompt = {
  type: "select",
  variable: "mood",
  question: "Mood?",
  frontmatterKey: "mood",
  required: false,
  options: [
    { label: "Awful", value: "awful" },
    { label: "Good", value: "good" },
    { label: "Great", value: "great" },
  ],
};

function withOptions(count: number): ChoicePrompt {
  return {
    ...mood,
    options: Array.from({ length: count }, (_, index) => ({ label: `L${index}`, value: `v${index}` })),
  };
}

function journalWith(overrides: Partial<JournalConfig> = {}): JournalConfig {
  return fixedJournal("daily", { type: "day" }, { prompts: [mood], ...overrides });
}

describe("conversionBlocker", () => {
  it("lets a question through when only it uses its property", () => {
    expect(conversionBlocker(journalWith(), mood)).toBeUndefined();
  });

  it("refuses a question whose answers are not saved", () => {
    const unsaved = { ...mood, frontmatterKey: "" };
    expect(conversionBlocker(journalWith({ prompts: [unsaved] }), unsaved)).toBe("no-property");
  });

  it.each([{ nameTemplate: "{{date}} {{Mood}}" }, { folder: "days/{{mood}}" }])(
    "refuses a question whose answer reaches the path: %j",
    (overrides) => {
      expect(conversionBlocker(journalWith(overrides), mood)).toBe("in-path");
    },
  );

  it("refuses a property a notelet question also uses", () => {
    const id = "nt_1" as TypeId;
    const notelets = { [id]: buildNoteletType({ id, prompts: [{ ...mood, variable: "feel" }] }) };
    expect(conversionBlocker(journalWith({ notelets }), mood)).toBe("property-taken");
  });
});

describe("defaultDraft", () => {
  it("prefills points in list order from 1", () => {
    expect(defaultDraft(mood)).toEqual({
      name: "Mood?",
      start: 1,
      end: 3,
      points: new Map([
        ["awful", 1],
        ["good", 2],
        ["great", 3],
      ]),
    });
  });

  it("gives a single option a two-point scale", () => {
    expect(defaultDraft(withOptions(1)).end).toBe(2);
  });

  it("leaves options past the tenth unmapped", () => {
    const draft = defaultDraft(withOptions(12));
    expect([draft.end, draft.points.size]).toEqual([10, 10]);
  });
});

describe("routineFromPrompt", () => {
  it("carries labels over and joins those sharing a point", () => {
    const points = new Map([
      ["awful", 1],
      ["good", 3],
      ["great", 3],
    ]);
    expect(routineFromPrompt(mood, { name: "Mood", start: 1, end: 3, points })).toMatchObject({
      kind: "rating",
      name: "Mood",
      frontmatterKey: "mood",
      start: 1,
      end: 3,
      labels: { "1": "Awful", "3": "Good / Great" },
    });
  });
});

describe("pointFor", () => {
  it.each([
    ["great", 3],
    ["Great", undefined],
    [3, undefined],
    ["", undefined],
    [["great"], undefined],
  ])("maps %j to %j", (raw, point) => {
    expect(pointFor(raw, defaultDraft(mood).points)).toBe(point);
  });
});

describe("surveyAnswers", () => {
  it("counts rewrites and numbers already on the scale, and lists what matches nothing, most frequent first", () => {
    expect(surveyAnswers([9, "great", "good", "meh", 2, null, "", "meh"], defaultDraft(mood))).toEqual({
      rewritten: 2,
      onScale: 1,
      unmatched: [
        { text: "meh", count: 2 },
        { text: "9", count: 1 },
      ],
    });
  });
});
