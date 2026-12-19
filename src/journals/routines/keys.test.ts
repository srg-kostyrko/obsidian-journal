import { describe, expect, it } from "vitest";

import { DEFAULT_NOTELET_COUNTER_KEY } from "../notelets/config";
import { buildNoteletType, fixedJournal } from "../testing";

import { routineKeys, takenRoutineKeys } from "./keys";

import type { TypeId } from "../notelets/config";
import type { Routine, RoutineId } from "./config";

const mood: Routine = {
  id: "r_mood" as RoutineId,
  name: "Mood",
  frontmatterKey: "mood",
  kind: "rating",
  start: 1,
  end: 5,
  labels: {},
};
const slept: Routine = { id: "r_sleep" as RoutineId, name: "Sleep", frontmatterKey: "slept", kind: "check" };

describe("routineKeys", () => {
  it("lists each routine's property name", () => {
    expect(routineKeys({ routines: [mood, slept] })).toEqual(["mood", "slept"]);
  });
});

describe("takenRoutineKeys", () => {
  const config = fixedJournal(
    "daily",
    { type: "day" },
    {
      routines: [mood, slept],
      prompts: [
        { variable: "q", frontmatterKey: "answer", type: "text" } as never,
        { variable: "blank", frontmatterKey: "", type: "text" } as never,
      ],
    },
  );

  it("holds question keys, reserved journal fields and every routine key", () => {
    const taken = takenRoutineKeys(config);
    expect(taken).toEqual(expect.arrayContaining(["answer", "journal", "mood", "slept"]));
    expect(taken).not.toContain("");
  });

  it("holds every notelet type's question keys and counter key, which clearing a period note deletes", () => {
    const withType = fixedJournal(
      "daily",
      { type: "day" },
      {
        notelets: {
          nt_1: buildNoteletType({
            id: "nt_1" as TypeId,
            counter: { enabled: true, frontmatterKey: "meeting-index" },
            prompts: [{ variable: "feel", frontmatterKey: "feeling", type: "text" } as never],
          }),
        },
      },
    );
    expect(takenRoutineKeys(withType)).toEqual(expect.arrayContaining(["feeling", "meeting-index"]));
  });

  it("holds the default notelet counter key even before any notelet type exists", () => {
    const noTypes = fixedJournal("daily", { type: "day" }, { notelets: {} });
    expect(takenRoutineKeys(noTypes)).toContain(DEFAULT_NOTELET_COUNTER_KEY);
  });

  it("leaves out the routine being edited", () => {
    const taken = takenRoutineKeys(config, mood.id);
    expect(taken).not.toContain("mood");
    expect(taken).toContain("slept");
  });
});
