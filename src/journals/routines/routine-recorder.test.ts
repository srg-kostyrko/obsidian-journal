import { describe, expect, it } from "vitest";

import type { AnchorString } from "@/calendar";
import { date } from "@/calendar/testing";
import { m } from "@/i18n";
import { NotesService, type VaultPath } from "@/infrastructure/host";
import { FakeNotesService } from "@/infrastructure/host/testing";
import { overrideWith, testContainer, type TestHarness } from "@/testing";

import { CycleService } from "../cycle";
import { JournalsIndex } from "../journals-index";
import { journalsCoreModule } from "../module";
import { periodBoundsOf } from "../notelets/listing";
import { periodLabelOf } from "../notelets/ui/period-label";
import { JournalsRepository } from "../repository";
import { customJournal, fixedJournal } from "../testing";

import { RoutineRecorder } from "./routine-recorder";
import { recordRoutinesModal } from "./ui/modals";

import type { JournalConfig } from "../config";
import type { Routine, RoutineId } from "./config";

const mood: Routine = { id: "r_mood" as RoutineId, name: "Mood", frontmatterKey: "mood", kind: "check" };
const DAY = date("2026-08-12");
const DAY_ANCHOR = "2026-08-12" as AnchorString;
const SEPTEMBER_ON = { start: "2026-09-01" as AnchorString, end: { kind: "never" } } as const;

const daily = fixedJournal("Daily", { type: "day" }, { routines: [mood] });
const weekly = fixedJournal("Weekly", { type: "week" }, { routines: [mood] });
const bare = fixedJournal("Bare", { type: "day" });

async function boot(...journals: JournalConfig[]): Promise<{
  harness: TestHarness;
  recorder: RoutineRecorder;
  notes: FakeNotesService;
}> {
  const notes = new FakeNotesService();
  const harness = await testContainer({
    modules: [journalsCoreModule],
    data: { journals: Object.fromEntries(journals.map((journal) => [journal.name, journal])) },
    overrides: [overrideWith(NotesService, notes as unknown as NotesService)],
  });
  return { harness, recorder: harness.resolve(RoutineRecorder), notes };
}

describe("RoutineRecorder", () => {
  describe("hasRoutines", () => {
    it("is true when any journal has a routine", async () => {
      const { recorder } = await boot(bare, daily);
      expect(recorder.hasRoutines()).toBe(true);
    });

    it("is false when no journal has one", async () => {
      const { recorder } = await boot(bare);
      expect(recorder.hasRoutines()).toBe(false);
    });
  });

  describe("recordable", () => {
    it("resolves each journal to its own period", async () => {
      const { recorder } = await boot(daily, weekly);
      expect(recorder.recordable(DAY).map((entry) => entry.target)).toEqual([
        { journalName: "Daily", anchor: "2026-08-12" },
        { journalName: "Weekly", anchor: "2026-08-10" },
      ]);
    });

    it("leaves out a journal without routines", async () => {
      const { recorder } = await boot(daily, bare);
      expect(recorder.recordable(DAY, ["Bare"])).toEqual([]);
    });

    it("limits to the named journals", async () => {
      const { recorder } = await boot(daily, weekly);
      expect(recorder.recordable(DAY, ["Weekly"]).map((entry) => entry.target.journalName)).toEqual(["Weekly"]);
    });

    it("leaves out a missing note outside the timeline", async () => {
      const { recorder } = await boot({ ...daily, timeline: SEPTEMBER_ON });
      expect(recorder.recordable(DAY)).toEqual([]);
    });

    it("keeps an existing note outside the timeline", async () => {
      const { harness, recorder, notes } = await boot({ ...daily, timeline: SEPTEMBER_ON });
      const path = "Daily/2026-08-12.md" as VaultPath;
      notes.seed(path, "", {});
      harness.resolve(JournalsIndex).register({ journalName: "Daily", anchor: DAY_ANCHOR, path });
      expect(recorder.recordable(DAY).map((entry) => entry.target.anchor)).toEqual([DAY_ANCHOR]);
    });

    it("labels a custom interval by its range", async () => {
      const sprint = customJournal("Sprint", "week", 2, "2026-08-03", { routines: [mood] });
      const { harness, recorder } = await boot(sprint);
      const bounds = periodBoundsOf(
        {
          journals: harness.resolve(JournalsRepository),
          index: harness.resolve(JournalsIndex),
          cycle: harness.resolve(CycleService),
        },
        "Sprint",
        "2026-08-03" as AnchorString,
      );
      if (bounds === undefined) throw new Error("expected the sprint's bounds");
      expect(recorder.recordable(DAY).map((entry) => entry.periodLabel)).toEqual([periodLabelOf(bounds)]);
    });

    it("labels a plain day too", async () => {
      const { recorder } = await boot(daily);
      expect(recorder.recordable(DAY).map((entry) => entry.periodLabel)).toEqual([DAY.format("LL")]);
    });
  });

  describe("open", () => {
    it("opens the record modal with the entries", async () => {
      const { harness, recorder } = await boot(daily);
      const entries = recorder.recordable(DAY);
      recorder.open(entries);
      expect(harness.modals.opens.map((handle) => handle.definition)).toEqual([recordRoutinesModal]);
      expect(harness.modals.opens[0]?.props).toEqual({ entries });
    });

    it("opens nothing for an empty list", async () => {
      const { harness, recorder } = await boot(bare);
      recorder.open([]);
      expect(harness.modals.opens).toHaveLength(0);
    });
  });

  describe("menuItems", () => {
    it("offers one item that opens the modal for the date", async () => {
      const { harness, recorder } = await boot(daily, weekly);
      const items = recorder.menuItems(DAY, ["Weekly"]);
      expect(items.map((item) => item.title)).toEqual([m.routine_record_menu_item()]);
      items[0]?.onClick();
      expect(harness.modals.opens[0]?.props).toEqual({ entries: recorder.recordable(DAY, ["Weekly"]) });
    });

    it("offers nothing when no named journal can record", async () => {
      const { recorder } = await boot(daily, bare);
      expect(recorder.menuItems(DAY, ["Bare"])).toEqual([]);
      expect(recorder.menuItems(DAY, [])).toEqual([]);
    });
  });
});
