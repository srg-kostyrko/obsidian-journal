import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { buildCheck, buildNumber, buildRating } from "@/journals/routines/testing";

import { decorationSchema } from "./config";
import { decorationForRoutine } from "./routine-decoration";
import { buildRamp, buildStyle, buildText } from "./testing";

describe("decorationForRoutine", () => {
  it("marks a check's done days with a dot in the success color", () => {
    expect(decorationForRoutine(buildCheck())).toEqual({
      name: "Gym",
      mode: "and",
      conditions: [{ type: "routine", routineId: "gym-id", condition: "done" }],
      styles: [buildStyle("shape", { color: { type: "theme", name: "text-success" } })],
    });
  });

  it("writes a number's value on the days it was recorded", () => {
    expect(decorationForRoutine(buildNumber())).toEqual({
      name: "Water",
      mode: "and",
      conditions: [{ type: "routine", routineId: "water-id", condition: "recorded" }],
      styles: [buildText()],
    });
  });

  it("colors a rating's days by where the value falls on its scale", () => {
    expect(decorationForRoutine(buildRating())).toEqual({
      name: "Mood",
      mode: "and",
      conditions: [{ type: "routine", routineId: "mood-id", condition: "recorded" }],
      styles: [
        {
          type: "background",
          color: buildRamp({
            lowest: { type: "theme", name: "background-modifier-border" },
            highest: { type: "theme", name: "interactive-accent" },
          }),
        },
      ],
    });
  });

  it.each([buildCheck(), buildNumber(), buildRating()])(
    "builds a decoration the schema stores as is for a $kind",
    (routine) => {
      const decoration = decorationForRoutine(routine);
      expect(v.parse(decorationSchema, decoration)).toEqual(decoration);
    },
  );
});
