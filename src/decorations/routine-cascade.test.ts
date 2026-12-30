import { describe, expect, it } from "vitest";

import { dropRoutine } from "./routine-cascade";
import { buildCondition, buildDecoration, buildRamp, buildStyle, buildText } from "./testing";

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

  describe("ramps", () => {
    const ramped = (routineId: string) => ({ ...buildStyle("background"), color: buildRamp({ routineId }) });
    const icon = buildStyle("icon");
    const conditions = [hasNote];

    it("takes the style a ramp on the routine colored", () => {
      const decoration = buildDecoration({ conditions, styles: [ramped("gone"), icon] });
      expect(dropRoutine([decoration], "gone")).toEqual({
        decorations: [{ ...decoration, styles: [icon] }],
        removed: [],
        altered: 1,
        changed: true,
      });
    });

    it("hides only the border side it colored", () => {
      const border = buildStyle("border", { border: "different" });
      const top = { ...border.top, color: buildRamp({ routineId: "gone" }) };
      const decoration = buildDecoration({ conditions, styles: [{ ...border, top }] });

      const [style] = dropRoutine([decoration], "gone").decorations[0].styles;

      expect(style).toEqual({ ...border, top: { ...border.top, show: false } });
    });

    it("removes a decoration left with nothing to paint", () => {
      const decoration = buildDecoration({ conditions, styles: [ramped("gone")] });
      expect(dropRoutine([decoration], "gone")).toMatchObject({ decorations: [], removed: [decoration], altered: 0 });
    });

    it("leaves other ramps, and a decoration that never painted anything, alone", () => {
      const decorations = [
        buildDecoration({ conditions, styles: [ramped("stays")] }),
        buildDecoration({ conditions, styles: [] }),
      ];
      expect(dropRoutine(decorations, "gone").decorations).toBe(decorations);
    });
  });

  describe("texts", () => {
    const conditions = [hasNote];

    it("removes a decoration that only wrote the routine's value", () => {
      const decoration = buildDecoration({ conditions, styles: [buildText({ routineId: "gone" })] });
      expect(dropRoutine([decoration], "gone")).toMatchObject({ decorations: [], removed: [decoration], altered: 0 });
    });

    it("counts a text that lost its color as altered", () => {
      const text = buildText({ color: buildRamp({ routineId: "gone" }) });
      const decoration = buildDecoration({ conditions, styles: [text] });
      expect(dropRoutine([decoration], "gone")).toMatchObject({
        decorations: [{ styles: [buildText()] }],
        removed: [],
        altered: 1,
      });
    });
  });
});
