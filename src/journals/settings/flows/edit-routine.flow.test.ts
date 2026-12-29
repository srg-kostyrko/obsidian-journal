import { beforeEach, describe, expect, it, vi } from "vitest";

import { anchor } from "@/calendar/testing";
import { Flows } from "@/infrastructure/flows";
import type { VaultPath } from "@/infrastructure/host";
import { UnknownRoutineError, type JournalLifecycleFlowError } from "@/journals/errors";
import { JournalsIndex } from "@/journals/journals-index";
import { journalsCoreModule } from "@/journals/module";
import { JournalsRepository } from "@/journals/repository";
import type { Routine, RoutineId } from "@/journals/routines/config";
import { fixedJournal } from "@/journals/testing";
import { testContainer, type TestHarness } from "@/testing";

import { journalsSettingsCoreModule } from "../module";

import { EditRoutineFlow } from "./edit-routine.flow";

const mood: Routine = {
  id: "r1" as RoutineId,
  name: "Mood",
  frontmatterKey: "mood",
  kind: "rating",
  start: 1,
  end: 5,
  labels: {},
};
const slept: Routine = { id: "r2" as RoutineId, name: "Slept", frontmatterKey: "slept", kind: "check" };
const steps: Routine = { id: "r3" as RoutineId, name: "Steps", frontmatterKey: "steps", kind: "number", unit: "" };

describe("EditRoutineFlow", () => {
  let harness: TestHarness;

  const routinesOf = (journalName: string): readonly Routine[] =>
    harness.resolve(JournalsRepository).get(journalName).getOrUndefined()?.routines ?? [];

  const submitMood = async (routine: Routine, whileOpen?: () => void): Promise<void> => {
    const promise = harness.resolve(Flows).invoke(EditRoutineFlow, { journalName: "daily", routineId: mood.id });
    whileOpen?.();
    harness.modals.lastOpen<unknown, Routine>().submit(routine);
    await promise;
  };

  beforeEach(async () => {
    harness = await testContainer({
      modules: [journalsCoreModule, journalsSettingsCoreModule],
      data: {
        journals: {
          daily: fixedJournal("daily", { type: "day" }, { routines: [mood, slept] }),
          weekly: fixedJournal("weekly", { type: "week" }, { routines: [mood] }),
        },
      },
    });
  });

  it("appends a new routine and returns its id", async () => {
    const promise = harness.resolve(Flows).invoke(EditRoutineFlow, { journalName: "daily" });
    harness.modals.lastOpen<unknown, Routine>().submit(steps);
    const result = await promise;

    expect(result.isOk() && result.value).toEqual({ id: steps.id });
    expect(routinesOf("daily")).toEqual([mood, slept, steps]);
  });

  it("replaces the routine with the given id in place", async () => {
    const promise = harness.resolve(Flows).invoke(EditRoutineFlow, { journalName: "daily", routineId: mood.id });
    harness.modals.lastOpen<unknown, Routine>().submit({ ...mood, name: "Feeling" });
    await promise;

    expect(routinesOf("daily")).toEqual([{ ...mood, name: "Feeling" }, slept]);
  });

  it("errors for an unknown routine id without opening the modal", async () => {
    const result = await harness
      .resolve(Flows)
      .invoke(EditRoutineFlow, { journalName: "daily", routineId: "missing" as RoutineId });

    expect(result.isErr() && (result.error as JournalLifecycleFlowError).cause).toBeInstanceOf(UnknownRoutineError);
    expect(harness.modals.opens).toHaveLength(0);
  });

  it("errors for an unknown journal", async () => {
    const result = await harness.resolve(Flows).invoke(EditRoutineFlow, { journalName: "missing" });

    expect(result.isErr()).toBe(true);
  });

  describe("with a recorded value", () => {
    const path = "2026-06-01.md" as VaultPath;
    const claim = { journal: "daily", "journal-date": "2026-06-01" };

    const record = (values: Record<string, unknown>): void => {
      harness.host.putFile(path, "content", { ...claim, ...values });
      harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: anchor("2026-06-01"), path });
    };

    it("moves the value when the property name changes", async () => {
      record({ mood: 3 });

      await submitMood({ ...mood, frontmatterKey: "feeling" });

      expect(harness.host.files.get(path)?.frontmatter).toEqual({ ...claim, feeling: 3 });
      expect(routinesOf("daily")).toEqual([{ ...mood, frontmatterKey: "feeling", formerKeys: ["mood"] }, slept]);
    });

    it("returns the value when the property is renamed back", async () => {
      record({ mood: 3 });

      await submitMood({ ...mood, frontmatterKey: "feeling" });
      await submitMood(mood);

      expect(harness.host.files.get(path)?.frontmatter).toEqual({ ...claim, mood: 3 });
    });

    it("moves from the property the routine has when the modal closes", async () => {
      record({ energy: 3 });

      await submitMood({ ...mood, frontmatterKey: "feeling" }, () => {
        harness
          .resolve(JournalsRepository)
          .update("daily", { routines: [{ ...mood, frontmatterKey: "energy" }, slept] });
      });

      expect(harness.host.files.get(path)?.frontmatter).toEqual({ ...claim, feeling: 3 });
    });

    it("writes no note when only the display name changes", async () => {
      record({ mood: 3 });
      const writes = [
        vi.spyOn(harness.host.app.vault, "process"),
        vi.spyOn(harness.host.app.vault, "modify"),
        vi.spyOn(harness.host.app.fileManager, "processFrontMatter"),
      ];

      await submitMood({ ...mood, name: "Feeling" });

      for (const write of writes) expect(write).not.toHaveBeenCalled();
    });
  });

  it("leaves another journal's routine with the same id untouched", async () => {
    const promise = harness.resolve(Flows).invoke(EditRoutineFlow, { journalName: "daily", routineId: mood.id });
    harness.modals.lastOpen<unknown, Routine>().submit({ ...mood, name: "Feeling" });
    await promise;

    expect(routinesOf("weekly")).toEqual([mood]);
  });

  it("writes nothing when the journal is deleted while the modal is open", async () => {
    const promise = harness.resolve(Flows).invoke(EditRoutineFlow, { journalName: "daily" });
    harness.resolve(JournalsRepository).delete("daily");
    harness.modals.lastOpen<unknown, Routine>().submit(steps);
    const result = await promise;

    expect(result.isErr()).toBe(true);
    expect(harness.resolve(JournalsRepository).get("daily").isNone()).toBe(true);
  });

  it("writes nothing when the routine is deleted while the modal is open", async () => {
    const promise = harness.resolve(Flows).invoke(EditRoutineFlow, { journalName: "daily", routineId: mood.id });
    harness.resolve(JournalsRepository).update("daily", { routines: [slept] });
    harness.modals.lastOpen<unknown, Routine>().submit({ ...mood, name: "Feeling" });
    const result = await promise;

    expect(result.isErr() && (result.error as JournalLifecycleFlowError).cause).toBeInstanceOf(UnknownRoutineError);
    expect(routinesOf("daily")).toEqual([slept]);
  });
});
