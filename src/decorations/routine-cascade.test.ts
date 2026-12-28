import { describe, expect, it } from "vitest";

import { dropRoutine } from "./routine-cascade";
import { buildCondition, buildDecoration, buildStyle } from "./testing";

const styles = [buildStyle("background")];
const onRoutine = (routineId: string) => buildCondition("routine", { routineId });
const hasNote = buildCondition("has-note");

describe("dropRoutine", () => {
  it("removes a decoration that needs every condition", () => {
    const decoration = buildDecoration({ mode: "and", conditions: [hasNote, onRoutine("gone")], styles });

    expect(dropRoutine([decoration], "gone")).toEqual({
      decorations: [],
      removed: [decoration],
      altered: 0,
      changed: true,
    });
  });

  it("takes only its own condition from a decoration that needs any", () => {
    const decoration = buildDecoration({
      mode: "or",
      conditions: [hasNote, onRoutine("gone"), onRoutine("stays")],
      styles,
    });

    expect(dropRoutine([decoration], "gone")).toEqual({
      decorations: [{ ...decoration, conditions: [hasNote, onRoutine("stays")] }],
      removed: [],
      altered: 1,
      changed: true,
    });
  });

  it("removes a decoration left with no conditions", () => {
    const decoration = buildDecoration({ mode: "or", conditions: [onRoutine("gone")], styles });

    expect(dropRoutine([decoration], "gone").removed).toEqual([decoration]);
  });

  it("returns the same list when nothing points at the routine", () => {
    const decorations = [buildDecoration({ conditions: [onRoutine("stays")], styles }), buildDecoration()];

    const result = dropRoutine(decorations, "gone");

    expect(result.decorations).toBe(decorations);
    expect(result).toMatchObject({ removed: [], altered: 0, changed: false });
  });
});
