import { describe, expect, it, vi } from "vitest";

import type { AnchorString } from "@/calendar";
import { UserAborted } from "@/infrastructure/flows";
import { NoteMetadataService, NoteNotFoundError, NotesService, type VaultPath } from "@/infrastructure/host";
import { FakeNoteMetadataService, FakeNotesService } from "@/infrastructure/host/testing";
import { AsyncResult, Err, Ok, type Result } from "@/infrastructure/result";
import { overrideWith, overrideWithClass, testContainer } from "@/testing";

import { EnsureJournalEntryFlow } from "../flows/ensure-journal-entry.flow";
import { JournalsIndex } from "../journals-index";
import { journalsCoreModule } from "../module";
import { NotePathClaimedError } from "../notes/errors";
import { fixedJournal } from "../testing";

import { classifyRoutineValue, RoutineValueService, type RoutineTarget, type RoutineValue } from "./values";

import type { Routine, RoutineId } from "./config";

const PATH = "daily/2026-08-01.md" as VaultPath;

const mood: Routine = {
  id: "r_mood" as RoutineId,
  name: "Mood",
  frontmatterKey: "mood",
  kind: "rating",
  start: 1,
  end: 5,
  labels: {},
};
const slept: Routine = { id: "r_slept" as RoutineId, name: "Slept", frontmatterKey: "slept", kind: "check" };
const weight: Routine = {
  id: "r_weight" as RoutineId,
  name: "Weight",
  frontmatterKey: "weight",
  kind: "number",
  unit: "kg",
};

const recorded = (value: number | "done" | "missed" | "skipped"): RoutineValue => ({ kind: "recorded", value });
const invalid = (raw: unknown): RoutineValue => ({ kind: "invalid", raw });
const absent: RoutineValue = { kind: "absent" };

describe("classifyRoutineValue", () => {
  it.each<[string, Routine, Record<string, unknown>, RoutineValue]>([
    ["rating in range", mood, { mood: 3 }, recorded(3)],
    ["rating lower bound", mood, { mood: 1 }, recorded(1)],
    ["rating upper bound", mood, { mood: 5 }, recorded(5)],
    ["rating key absent", mood, {}, absent],
    ["rating above the scale", mood, { mood: 6 }, invalid(6)],
    ["rating below the scale", mood, { mood: 0 }, invalid(0)],
    ["rating fractional", mood, { mood: 2.5 }, invalid(2.5)],
    ["rating as a string", mood, { mood: "4" }, invalid("4")],
    ["rating null", mood, { mood: null }, invalid(null)],
    ["rating empty string", mood, { mood: "" }, invalid("")],
    ["check done", slept, { slept: "done" }, recorded("done")],
    ["check missed", slept, { slept: "missed" }, recorded("missed")],
    ["check boolean", slept, { slept: true }, invalid(true)],
    ["check number", slept, { slept: 7 }, invalid(7)],
    ["check wrong case", slept, { slept: "Done" }, invalid("Done")],
    ["check skipped", slept, { slept: "skipped" }, recorded("skipped")],
    ["check unknown word", slept, { slept: "partly" }, invalid("partly")],
    ["number fractional", weight, { weight: 7.5 }, recorded(7.5)],
    ["number negative", weight, { weight: -2 }, recorded(-2)],
    ["number zero", weight, { weight: 0 }, recorded(0)],
    ["number as a string", weight, { weight: "7" }, invalid("7")],
    ["number NaN", weight, { weight: NaN }, invalid(NaN)],
    ["number Infinity", weight, { weight: Infinity }, invalid(Infinity)],
  ])("%s", (_, routine, properties, expected) => {
    expect(classifyRoutineValue(routine, properties)).toEqual(expected);
  });

  it("treats a key holding undefined as present", () => {
    expect(classifyRoutineValue(mood, { mood: undefined })).toEqual(invalid(undefined));
  });

  it("does not read inherited properties", () => {
    expect(classifyRoutineValue({ ...mood, frontmatterKey: "toString" }, {})).toEqual(absent);
  });
});

async function setup(properties?: Record<string, unknown>) {
  const notes = new FakeNotesService();
  const metadata = new FakeNoteMetadataService();
  const harness = await testContainer({
    modules: [journalsCoreModule],
    overrides: [
      overrideWith(NotesService, notes as unknown as NotesService),
      overrideWith(NoteMetadataService, metadata as unknown as NoteMetadataService),
    ],
  });
  if (properties) {
    notes.seed(PATH, "", properties);
    metadata.setMetadata(PATH, { title: "2026-08-01", tags: [], properties });
  }
  return { notes, metadata, service: harness.resolve(RoutineValueService) };
}

describe("RoutineValueService", () => {
  it("reads absent for a note with no metadata", async () => {
    const { service } = await setup();
    expect(service.read(PATH, mood)).toEqual(absent);
  });

  it("reads the stored value", async () => {
    const { service } = await setup({ mood: 4 });
    expect(service.read(PATH, mood)).toEqual(recorded(4));
  });

  it("set writes the value under the property name", async () => {
    const { service, notes } = await setup({ other: "kept" });
    const result = await service.set(PATH, mood, 4);
    expect(result.isOk()).toBe(true);
    expect(notes.frontmatterOf(PATH)).toEqual({ other: "kept", mood: 4 });
  });

  it("set overwrites an invalid stored value", async () => {
    const { service, notes } = await setup({ mood: "4" });
    await service.set(PATH, mood, 4);
    expect(notes.frontmatterOf(PATH)?.mood).toBe(4);
  });

  it("set of the value already stored leaves the frontmatter unchanged", async () => {
    const { service, notes } = await setup({ mood: 4 });
    const result = await service.set(PATH, mood, 4);
    expect(result.isOk()).toBe(true);
    expect(notes.frontmatterOf(PATH)).toEqual({ mood: 4 });
  });

  it("set writes when the stored value differs", async () => {
    const { service, notes } = await setup({ slept: "done" });
    await service.set(PATH, slept, "missed");
    expect(notes.frontmatterOf(PATH)?.slept).toBe("missed");
  });

  it("clear removes the key rather than nulling it", async () => {
    const { service, notes } = await setup({ mood: 4, other: 1 });
    const result = await service.clear(PATH, mood);
    expect(result.isOk()).toBe(true);
    expect(notes.frontmatterOf(PATH)).toEqual({ other: 1 });
    expect(Object.hasOwn(notes.frontmatterOf(PATH) ?? {}, "mood")).toBe(false);
  });

  it("clear removes an invalid stored value", async () => {
    const { service, notes } = await setup({ mood: "4" });
    await service.clear(PATH, mood);
    expect(notes.frontmatterOf(PATH)).toEqual({});
  });

  it("clear of an absent key leaves the frontmatter unchanged", async () => {
    const { service, notes } = await setup({ other: 1 });
    const result = await service.clear(PATH, mood);
    expect(result.isOk()).toBe(true);
    expect(notes.frontmatterOf(PATH)).toEqual({ other: 1 });
  });

  it("set on a missing file fails with NoteNotFoundError", async () => {
    const { service } = await setup();
    const result = await service.set(PATH, mood, 4);
    expect(result.isErr() && result.error).toBeInstanceOf(NoteNotFoundError);
  });

  it("clear right after set removes the key while the metadata cache is stale", async () => {
    const { service, notes } = await setup({});
    await service.set(PATH, mood, 4);
    await service.clear(PATH, mood);
    expect(notes.frontmatterOf(PATH)).toEqual({});
  });

  it("set writes the value even when the stale metadata cache already reports it", async () => {
    const { service, notes, metadata } = await setup({ mood: 5 });
    metadata.setMetadata(PATH, { title: "2026-08-01", tags: [], properties: { mood: 4 } });
    await service.set(PATH, mood, 4);
    expect(notes.frontmatterOf(PATH)?.mood).toBe(4);
  });

  it("reads the new value once the metadata cache catches up", async () => {
    const { service, notes, metadata } = await setup({});
    metadata.setMetadata(PATH, { title: "2026-08-01", tags: [], properties: {} });
    await service.set(PATH, mood, 2);
    expect(service.read(PATH, mood)).toEqual(absent);
    metadata.setMetadata(PATH, { title: "2026-08-01", tags: [], properties: notes.frontmatterOf(PATH) ?? {} });
    expect(service.read(PATH, mood)).toEqual(recorded(2));
  });
});

const ANCHOR = "2026-08-01" as AnchorString;
const TARGET: RoutineTarget = { journalName: "Daily", anchor: ANCHOR };
const CREATED = "daily/created.md" as VaultPath;
const ok = async () => new Ok({ path: CREATED, created: true });

describe("RoutineValueService recording by period", () => {
  // The flow is replaced so a test controls when creation settles and what it yields.
  const flow = {
    calls: [] as unknown[],
    outcome: undefined as unknown as () => Promise<Result<{ path: VaultPath; created: boolean }, unknown>>,
  };
  class FakeEnsureFlow {
    execute(parameters: unknown) {
      flow.calls.push(parameters);
      return AsyncResult._fromPromiseOfResult(flow.outcome());
    }
  }

  async function periodSetup(timelineStart?: AnchorString) {
    flow.calls = [];
    const notes = new FakeNotesService();
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: {
          Daily: fixedJournal(
            "Daily",
            { type: "day" },
            timelineStart ? { timeline: { start: timelineStart, end: { kind: "never" } } } : {},
          ),
        },
      },
      overrides: [
        overrideWith(NotesService, notes as unknown as NotesService),
        overrideWithClass(EnsureJournalEntryFlow, FakeEnsureFlow as never),
      ],
    });
    return { notes, harness, service: harness.resolve(RoutineValueService), index: harness.resolve(JournalsIndex) };
  }

  it("writes to an explicit path without consulting the index", async () => {
    const { service, notes, index } = await periodSetup();
    notes.seed(PATH, "", {});
    const spy = vi.spyOn(index, "entryByAnchor");
    const result = await service.record({ ...TARGET, path: PATH }, mood, 4);
    expect(result.isOk()).toBe(true);
    expect(spy).not.toHaveBeenCalled();
    expect(notes.frontmatterOf(PATH)?.mood).toBe(4);
  });

  it("writes to the indexed note of the period", async () => {
    const { service, notes, index } = await periodSetup();
    notes.seed(PATH, "", {});
    index.register({ journalName: "Daily", anchor: ANCHOR, path: PATH });
    await service.record(TARGET, mood, 4);
    expect(notes.frontmatterOf(PATH)?.mood).toBe(4);
    expect(flow.calls).toHaveLength(0);
  });

  it("creates the missing note, then writes to the returned path", async () => {
    const { service, notes } = await periodSetup();
    notes.seed(CREATED, "", {});
    flow.outcome = ok;
    const result = await service.record(TARGET, mood, 4);
    expect(result.isOk()).toBe(true);
    expect(flow.calls).toEqual([{ journalName: "Daily", anchor: ANCHOR }]);
    expect(notes.frontmatterOf(CREATED)).toEqual({ mood: 4 });
  });

  it("overwrites a value the template wrote into the created note", async () => {
    const { service, notes } = await periodSetup();
    notes.seed(CREATED, "", { mood: 2 });
    flow.outcome = ok;
    await service.record(TARGET, mood, 4);
    expect(notes.frontmatterOf(CREATED)?.mood).toBe(4);
  });

  it("clearing a missing note neither creates nor writes", async () => {
    const { service, notes } = await periodSetup();
    flow.outcome = ok;
    const result = await service.record(TARGET, mood, "clear");
    expect(result.isOk()).toBe(true);
    expect(flow.calls).toHaveLength(0);
    expect(notes.frontmatterOf(CREATED)).toBeUndefined();
  });

  it("a declined creation is ok, writes nothing and shows no notice", async () => {
    const { service, notes, harness } = await periodSetup();
    flow.outcome = async () => new Err(new UserAborted("confirm"));
    const result = await service.record(TARGET, mood, 4);
    expect(result.isOk()).toBe(true);
    expect(notes.frontmatterOf(CREATED)).toBeUndefined();
    expect(harness.notices.messages).toEqual([]);
  });

  it("a creation failure is ok and writes nothing", async () => {
    const { service, notes, harness } = await periodSetup();
    flow.outcome = async () => new Err(new NotePathClaimedError("Daily", "a.md", "Other"));
    const result = await service.record(TARGET, mood, 4);
    expect(result.isOk()).toBe(true);
    expect(notes.frontmatterOf(CREATED)).toBeUndefined();
    // The real Flows shows one notice for this error; the service must add none of its own.
    expect(harness.notices.messages).toHaveLength(1);
  });

  it("a second record while creation is in flight does not create again", async () => {
    const { service, notes } = await periodSetup();
    notes.seed(CREATED, "", {});
    const gate = Promise.withResolvers<undefined>();
    flow.outcome = async () => {
      await gate.promise;
      return ok();
    };
    const first = service.record(TARGET, mood, 4);
    expect(service.isPending(TARGET)).toBe(true);
    const second = await service.record(TARGET, mood, 5);
    expect(second.isOk()).toBe(true);
    expect(flow.calls).toHaveLength(1);
    gate.resolve(undefined);
    await first;
    expect(service.isPending(TARGET)).toBe(false);
    expect(notes.frontmatterOf(CREATED)?.mood).toBe(4);
  });

  it("canCreate is false before the journal's timeline start", async () => {
    const { service } = await periodSetup("2026-09-01" as AnchorString);
    expect(service.canCreate(TARGET)).toBe(false);
    expect(service.canCreate({ ...TARGET, anchor: "2026-09-02" as AnchorString })).toBe(true);
  });
});
