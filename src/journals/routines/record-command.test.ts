import { TFile } from "obsidian";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { anchor } from "@/calendar/testing";
import { m } from "@/i18n";
import type { Module } from "@/infrastructure/di";
import type { VaultPath } from "@/infrastructure/host";
import { testContainer, type TestHarness } from "@/testing";

import { JournalsIndex } from "../journals-index";
import { journalsCoreModule } from "../module";
import { fixedJournal } from "../testing";

import { RecordRoutinesCommand } from "./record-command";

import type { JournalConfig } from "../config";
import type { Routine, RoutineId } from "./config";
import type { RecordableRoutines } from "./routine-recorder";

const DAILY = "daily/2026-08-11.md" as VaultPath;
const NOTELET = "daily/standup.md" as VaultPath;
const BARE = "bare/2026-08-11.md" as VaultPath;
const ORPHAN = "notes/orphan.md" as VaultPath;

const mood: Routine = { id: "r_mood" as RoutineId, name: "Mood", frontmatterKey: "mood", kind: "check" };
const daily = fixedJournal("daily", { type: "day" }, { routines: [mood] });
const weekly = fixedJournal("weekly", { type: "week" }, { routines: [mood] });
const bare = fixedJournal("bare", { type: "day" });

const TODAY = [
  { journalName: "daily", anchor: "2026-08-12" },
  { journalName: "weekly", anchor: "2026-08-10" },
];

const commandModule: Module = {
  register(c) {
    c.register(RecordRoutinesCommand).useClass(RecordRoutinesCommand).eager();
  },
};

describe("RecordRoutinesCommand", () => {
  let harness: TestHarness;

  async function boot(journals: readonly JournalConfig[], ready = true): Promise<void> {
    harness = await testContainer({
      modules: [journalsCoreModule, commandModule],
      data: { journals: Object.fromEntries(journals.map((journal) => [journal.name, journal])) },
      allow: { hostState: true },
    });
    for (const path of [DAILY, NOTELET, BARE, ORPHAN]) harness.host.putFile(path);
    if (ready) scan();
  }

  function scan(): void {
    const index = harness.resolve(JournalsIndex);
    index.register({ journalName: "daily", anchor: anchor("2026-08-11"), path: DAILY });
    index.register({ journalName: "bare", anchor: anchor("2026-08-11"), path: BARE });
    index.register({
      kind: "notelet",
      journalName: "daily",
      anchor: anchor("2026-08-11"),
      path: NOTELET,
      typeName: "Standup",
      typeId: null,
    });
    index.markReady();
  }

  function setActive(path: VaultPath | null): void {
    const file = path ? harness.host.app.vault.getAbstractFileByPath(path) : null;
    harness.host.emitActiveLeafChange(file instanceof TFile ? file : null);
  }

  const listed = () => harness.host.commands.get("record-routines")?.checkCallback?.(true);
  const run = () => harness.host.commands.get("record-routines")?.checkCallback?.(false);
  const targets = () =>
    harness.modals
      .lastOpen<{ entries: readonly RecordableRoutines[] }, never>()
      .props.entries.map((entry) => entry.target);

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-08-12T10:00:00") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("records for the open note's period", async () => {
    await boot([daily, weekly]);
    setActive(DAILY);
    run();
    await vi.waitFor(() => expect(harness.modals.opens).toHaveLength(1));
    expect(targets()).toEqual([{ journalName: "daily", anchor: "2026-08-11", path: DAILY }]);
  });

  it.each([
    ["a notelet is open", NOTELET],
    ["the open note is no journal's", ORPHAN],
    ["the open note's journal has no routines", BARE],
    ["no note is open", null],
  ])("records for today in every journal when %s", async (_, active) => {
    await boot([daily, weekly, bare]);
    setActive(active);
    run();
    await vi.waitFor(() => expect(harness.modals.opens).toHaveLength(1));
    expect(targets()).toEqual(TODAY);
  });

  it("waits for the index and keeps the note open at the press", async () => {
    await boot([daily, weekly], false);
    setActive(DAILY);
    run();
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    expect(harness.modals.opens).toHaveLength(0);

    setActive(ORPHAN);
    scan();

    await vi.waitFor(() => expect(harness.modals.opens).toHaveLength(1));
    expect(targets()).toEqual([{ journalName: "daily", anchor: "2026-08-11", path: DAILY }]);
  });

  it("is listed only when a journal has routines", async () => {
    await boot([daily]);
    expect(listed()).toBe(true);
    await boot([bare]);
    expect(listed()).toBe(false);
  });

  it("says so when no journal has routines", async () => {
    await boot([bare]);
    run();
    await vi.waitFor(() => expect(harness.notices.messages).toEqual([m.command_record_no_routines()]));
    expect(harness.modals.opens).toHaveLength(0);
  });

  it("says so when no journal with routines covers today", async () => {
    await boot([{ ...daily, timeline: { start: anchor("2026-09-01"), end: { kind: "never" } } }]);
    run();
    await vi.waitFor(() => expect(harness.notices.messages).toEqual([m.command_record_no_period()]));
    expect(harness.modals.opens).toHaveLength(0);
  });
});
