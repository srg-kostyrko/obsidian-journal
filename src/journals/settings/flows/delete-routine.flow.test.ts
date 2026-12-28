import { describe, expect, it } from "vitest";

import type { JournalDecoration } from "@/decorations/config";
import { buildCondition, buildDecoration, buildStyle } from "@/decorations/testing";
import { Flows, UserAborted } from "@/infrastructure/flows";
import type { JournalConfig } from "@/journals/config";
import { type JournalLifecycleFlowError, UnknownJournalError, UnknownRoutineError } from "@/journals/errors";
import { journalsCoreModule } from "@/journals/module";
import { JournalsRepository } from "@/journals/repository";
import type { RoutineId } from "@/journals/routines/config";
import { buildCheck, buildRating } from "@/journals/routines/testing";
import { fixedJournal } from "@/journals/testing";
import { testContainer } from "@/testing";

import { journalsSettingsCoreModule } from "../module";

import { DeleteRoutineFlow } from "./delete-routine.flow";

const onMood: JournalDecoration = buildDecoration({
  conditions: [buildCondition("routine", { routineId: "mood-id" })],
  styles: [buildStyle("background")],
});
const onNote: JournalDecoration = buildDecoration({
  conditions: [buildCondition("has-note")],
  styles: [buildStyle("background")],
});

async function build(decorations: JournalDecoration[]) {
  const routines = [buildRating(), buildCheck()];
  const harness = await testContainer({
    modules: [journalsCoreModule, journalsSettingsCoreModule],
    data: {
      journals: {
        daily: fixedJournal("daily", { type: "day" }, { routines, decorations }),
        other: fixedJournal("other", { type: "day" }, { routines, decorations: [onMood] }),
      },
    },
  });
  const repository = harness.resolve(JournalsRepository);
  return {
    harness,
    repository,
    config: (name = "daily"): JournalConfig | undefined => repository.get(name).getOrUndefined(),
    invoke: (journalName = "daily", routineId = "mood-id") =>
      harness.resolve(Flows).invoke(DeleteRoutineFlow, { journalName, routineId: routineId as RoutineId }),
  };
}

describe("DeleteRoutineFlow", () => {
  it("deletes at once when no decoration uses the routine", async () => {
    const { harness, config, invoke } = await build([onNote]);

    const result = await invoke();

    expect(result.isOk()).toBe(true);
    expect(harness.modals.opens).toHaveLength(0);
    expect(config()?.routines.map((routine) => routine.id)).toEqual(["gym-id"]);
    expect(config()?.decorations).toEqual([onNote]);
  });

  it("asks first when a decoration uses it, then removes both", async () => {
    const { harness, config, invoke } = await build([onMood, onNote]);

    const pending = invoke();
    expect(config()?.routines).toHaveLength(2);
    harness.modals.lastOpen<unknown, { confirmed: true }>().submit({ confirmed: true });
    await pending;

    expect(config()?.routines.map((routine) => routine.id)).toEqual(["gym-id"]);
    expect(config()?.decorations).toEqual([onNote]);
    expect(config("other")?.decorations).toEqual([onMood]);
  });

  it("changes nothing when cancelled", async () => {
    const { harness, config, invoke } = await build([onMood]);

    const pending = invoke();
    harness.modals.lastOpen().cancel();
    const result = await pending;

    expect(result.isErr() && result.error).toBeInstanceOf(UserAborted);
    expect(config()?.routines).toHaveLength(2);
    expect(config()?.decorations).toEqual([onMood]);
  });

  it("rewrites nothing when the routine disappears while the dialog is open", async () => {
    const { harness, repository, config, invoke } = await build([onMood]);

    const pending = invoke();
    repository.update("daily", { routines: [buildCheck()] });
    harness.modals.lastOpen<unknown, { confirmed: true }>().submit({ confirmed: true });
    const result = await pending;

    expect(result.isErr() && (result.error as JournalLifecycleFlowError).cause).toBeInstanceOf(UnknownRoutineError);
    expect(config()?.decorations).toEqual([onMood]);
  });

  it.each([
    ["an unknown journal", "missing", "mood-id", UnknownJournalError],
    ["an unknown routine", "daily", "gone", UnknownRoutineError],
  ] as const)("reports %s", async (_label, journalName, routineId, expected) => {
    const { invoke } = await build([]);
    const result = await invoke(journalName, routineId);
    expect(result.isErr() && (result.error as JournalLifecycleFlowError).cause).toBeInstanceOf(expected);
  });
});
