import * as v from "valibot";
import { describe, expect, it } from "vitest";

import { buildCheck, buildNumber } from "@/journals/routines/testing";

import { decorationSchema } from "./config";
import { decorationForRoutine } from "./routine-decoration";
import { buildStyle } from "./testing";

describe("decorationForRoutine", () => {
  it("marks a check's done days with a dot in the success color", () => {
    expect(decorationForRoutine(buildCheck())).toEqual({
      name: "Gym",
      mode: "and",
      conditions: [{ type: "routine", routineId: "gym-id", condition: "done" }],
      styles: [buildStyle("shape", { color: { type: "theme", name: "text-success" } })],
    });
  });

  it("marks the days a number was recorded on", () => {
    expect(decorationForRoutine(buildNumber())).toEqual({
      name: "Water",
      mode: "and",
      conditions: [{ type: "routine", routineId: "water-id", condition: "recorded" }],
      styles: [buildStyle("shape")],
    });
  });

  it.each([buildCheck(), buildNumber()])("builds a decoration the schema stores as is for a $kind", (routine) => {
    const decoration = decorationForRoutine(routine);
    expect(v.parse(decorationSchema, decoration)).toEqual(decoration);
  });
});
