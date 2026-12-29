import { describe, expect, it, vi } from "vitest";
import { defineComponent, h, inject as vInject, nextTick, ref, type Ref } from "vue";

import { DayPeriod, WeekPeriod } from "@/calendar";
import type { AnchorString, Period } from "@/calendar";
import { date } from "@/calendar/testing";
import {
  NoteMetadataService,
  NoteSizeService,
  NoteStructureService,
  type NoteStructure,
  type VaultPath,
} from "@/infrastructure/host";
import { FakeNoteSizeService, FakeNoteStructureService } from "@/infrastructure/host/testing";
import { CreationDateIndex, JournalsIndex, JournalsRepository, LinkReferenceIndex } from "@/journals";
import type { JournalConfig } from "@/journals/config";
import { FakeCreationDateIndex } from "@/journals/creation-dates/testing";
import { FakeLinkReferenceIndex } from "@/journals/link-references/testing";
import { journalsCoreModule } from "@/journals/module";
import type { TypeId } from "@/journals/notelets/config";
import { buildCheck, buildNumber, buildRating } from "@/journals/routines/testing";
import { customJournal, fixedJournal } from "@/journals/testing";
import { shelvesCoreModule } from "@/shelves/module";
import { buildShelf } from "@/shelves/testing";
import { TaskIndex } from "@/tasks";
import type { TaskItem, TaskStatus } from "@/tasks";
import { tasksCoreModule } from "@/tasks/module";
import { overrideWith, testContainer, type TestHarness } from "@/testing";

import { DecorationsStore } from "./decorations-store";
import { cellKey, DecorationEngine } from "./engine";
import { decorationsModule } from "./module";
import { formatPadding, resolveCell } from "./resolve-cell";
import { decorationsSettingsCoreModule } from "./settings/module";
import { decorationsSlice } from "./settings/slice";
import { buildCalendarDecoration, buildCondition, buildDecoration, buildRamp, buildStyle } from "./testing";
import {
  CellDecorationMapKey,
  CellMarkLimitKey,
  CellPaddingKey,
  type CellDecorationRef,
} from "./ui/cell-decoration-map-key";
import { useCellDecorations } from "./use-cell-decorations";

import type { JournalDecoration } from "./config";

// The cell map is keyed by period kind + anchor; mirror that for lookups.
function key(period: Period): string {
  return cellKey(period.kind, period.anchor.toAnchor());
}

interface DecorationsHarness {
  harness: TestHarness;
  size: FakeNoteSizeService;
  structures: FakeNoteStructureService;
  links: FakeLinkReferenceIndex;
  created: FakeCreationDateIndex;
  store: DecorationsStore;
}

// Shared setup for the pieces every harness variant needs beyond the journal configs:
// the settings slice backing the vault-wide list, and a "work" shelf to save shelf-owned
// decorations onto — DecorationsStore.save({ kind: "shelf" }) writes through
// ShelvesRepository.update, which is a no-op for a shelf that does not exist, so a
// shelf-scoped test would otherwise assert an empty cell for the wrong reason.
async function buildHarnessFrom(journals: Record<string, JournalConfig>): Promise<DecorationsHarness> {
  const size = new FakeNoteSizeService();
  const structures = new FakeNoteStructureService();
  const links = new FakeLinkReferenceIndex();
  const created = new FakeCreationDateIndex();
  const harness = await testContainer({
    modules: [journalsCoreModule, shelvesCoreModule, decorationsModule, decorationsSettingsCoreModule, tasksCoreModule],
    data: { journals, shelves: { work: buildShelf("work") }, decorations: { decorations: [] } },
    overrides: [
      overrideWith(NoteSizeService, size as unknown as NoteSizeService),
      overrideWith(NoteStructureService, structures as unknown as NoteStructureService),
      overrideWith(LinkReferenceIndex, links as unknown as LinkReferenceIndex),
      overrideWith(CreationDateIndex, created as unknown as CreationDateIndex),
    ],
  });
  return { harness, size, structures, links, created, store: harness.resolve(DecorationsStore) };
}

function buildHarness(decorations: JournalConfig["decorations"] = []): Promise<DecorationsHarness> {
  return buildHarnessFrom({ daily: fixedJournal("daily", { type: "day" }, { decorations }) });
}

function buildWeeklyHarness(weeklyDecorations: JournalConfig["decorations"]): Promise<DecorationsHarness> {
  return buildHarnessFrom({
    daily: fixedJournal("daily", { type: "day" }),
    weekly: fixedJournal("weekly", { type: "week" }, { decorations: weeklyDecorations }),
  });
}

function makeChild(captured: { value: ReadonlyMap<string, CellDecorationRef> | null }) {
  return defineComponent({
    template: "<div />",
    setup() {
      captured.value = vInject(CellDecorationMapKey)!;
    },
  });
}

function makeHost(Child: ReturnType<typeof makeChild>, setup: () => unknown) {
  const renderChild = () => h(Child);
  return defineComponent({
    setup() {
      setup();
      return renderChild;
    },
  });
}

function mount(
  harness: TestHarness,
  setup: () => ReadonlyMap<string, CellDecorationRef>,
): {
  captured: { value: ReadonlyMap<string, CellDecorationRef> | null };
  unmount: () => void;
} {
  const captured = { value: null as ReadonlyMap<string, CellDecorationRef> | null };
  const Child = makeChild(captured);
  const Host = makeHost(Child, setup);
  const utilities = harness.render(Host);
  return { captured, unmount: () => utilities.unmount() };
}

function mountCells(
  harness: TestHarness,
  periods: readonly Period[],
  journalNames: readonly string[],
  calendarDecorations?: { shelf: string | null },
): ReadonlyMap<string, CellDecorationRef> {
  const { captured } = mount(harness, () =>
    useCellDecorations({
      periods: () => periods,
      journalNames: () => journalNames,
      calendarDecorations: calendarDecorations && { shelf: () => calendarDecorations.shelf },
    }),
  );
  const cells = captured.value;
  if (!cells) throw new Error("cell map was not provided");
  return cells;
}

function mountPadding(harness: TestHarness, periods: readonly Period[], journalNames: readonly string[]): Ref<string> {
  const captured = { value: null as Ref<string> | null };
  const Child = defineComponent({
    template: "<div />",
    setup() {
      captured.value = vInject(CellPaddingKey)!;
    },
  });
  const renderChild = () => h(Child);
  const Host = defineComponent({
    setup() {
      useCellDecorations({ periods: () => periods, journalNames: () => journalNames });
      return renderChild;
    },
  });
  harness.render(Host);
  const padding = captured.value;
  if (!padding) throw new Error("padding was not provided");
  return padding;
}

function mountLimit(harness: TestHarness): Ref<number> {
  const captured = { value: null as Ref<number> | null };
  const Child = defineComponent({
    template: "<div />",
    setup() {
      captured.value = vInject(CellMarkLimitKey)!;
    },
  });
  const renderChild = () => h(Child);
  const Host = defineComponent({
    setup() {
      useCellDecorations({ periods: () => [], journalNames: () => ["daily"] });
      return renderChild;
    },
  });
  harness.render(Host);
  const limit = captured.value;
  if (!limit) throw new Error("mark limit was not provided");
  return limit;
}

function structureUnder(heading: string): NoteStructure {
  return {
    listItems: [{ marker: " ", line: 2, endLine: 2, parent: null }],
    tags: [],
    headings: [{ heading, level: 1, line: 0 }],
    frontmatterTags: [],
  };
}

async function withHasNote(): Promise<{ harness: TestHarness; period: DayPeriod; path: VaultPath }> {
  const decoration = buildDecoration({
    mode: "or",
    conditions: [buildCondition("has-note")],
    styles: [buildStyle("background")],
  });
  const { harness } = await buildHarness([decoration]);
  const period = DayPeriod.containing(date("2026-05-25"));
  const path = "Daily/2026-05-25.md" as VaultPath;
  harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: period.anchor.toAnchor(), path });
  // has-note reads NoteMetadataService.get, which needs the file present in the vault.
  harness.host.putFile(path);
  return { harness, period, path };
}

function taskItem(path: VaultPath, status: TaskStatus): TaskItem {
  return {
    provider: "test",
    key: `test:${path}:${status}`,
    path,
    status,
    relations: ["containment"],
    capabilities: { movable: true, stampable: true, retargetable: false },
    display: { kind: "line", path, line: 0, endLine: 0, parentLine: null, markdown: null },
    dates: {},
  };
}

describe("useCellDecorations", () => {
  describe("seeding", () => {
    it("seeds a ShallowRef per visible anchor on mount", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })], // Mon
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();

      const slot = captured.value!.get(key(period));
      expect(slot).toBeDefined();
      expect(slot!.value.styles).toHaveLength(1);
    });

    it("gathers only decorations accepted by the filter", async () => {
      const kept = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })], // Mon
        styles: [buildStyle("background")],
      });
      const dropped = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("corner")],
      });
      const { harness } = await buildHarness([kept, dropped]);
      const period = DayPeriod.containing(date("2026-05-25"));

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
          // A seeded journal's decorations reach the binding as re-parsed copies, so the filter
          // names `kept` by its position in the journal's list rather than by identity.
          filter: (binding) => binding.index === 0,
        }),
      );
      await nextTick();

      const slot = captured.value!.get(key(period));
      expect(slot!.value.styles.map((style) => style.type)).toEqual(["background"]);
    });

    it("re-seeds when the periods input changes", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness([decoration]);
      const p1 = DayPeriod.containing(date("2026-05-25"));
      const p2 = DayPeriod.containing(date("2026-05-26"));
      const periodsRef: Ref<DayPeriod[]> = ref([p1]);

      const { captured } = mount(harness, () =>
        useCellDecorations({ periods: periodsRef, journalNames: () => ["daily"] }),
      );
      await nextTick();
      expect(captured.value!.has(key(p1))).toBe(true);
      expect(captured.value!.has(key(p2))).toBe(false);

      periodsRef.value = [p2];
      await nextTick();
      expect(captured.value!.has(key(p1))).toBe(false);
      expect(captured.value!.has(key(p2))).toBe(true);
    });
  });

  describe("custom interval changes", () => {
    const anchor = "2026-01-05" as AnchorString;
    const path = "sprint/Planning.md" as VaultPath;
    const periods = ["2026-01-06", "2026-01-18", "2026-01-20"].map((day) => DayPeriod.containing(date(day)));

    it("ignores offscreen registrations without a stored end", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("offset", { offset: 2 }), buildCondition("has-note")],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarnessFrom({
        sprint: customJournal("sprint", "week", 2, anchor, { decorations: [decoration] }),
      });
      const evaluate = vi.spyOn(harness.resolve(DecorationEngine), "evaluateRange");
      const cells = mountCells(harness, periods, ["sprint"]);
      await nextTick();
      evaluate.mockClear();
      const index = harness.resolve(JournalsIndex);
      let offscreen = WeekPeriod.containing(date("2027-01-04"));

      for (let i = 0; i < 100; i++) {
        const offscreenAnchor = offscreen.anchor.toAnchor();
        index.register({
          journalName: "sprint",
          anchor: offscreenAnchor,
          path: `sprint/${offscreenAnchor}.md` as VaultPath,
        });
        offscreen = offscreen.next().next();
      }
      await nextTick();

      expect(evaluate).not.toHaveBeenCalled();
      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([0, 0, 0]);
    });

    // With **End date** on, every custom note stores an end, most of them just the default one.
    it("ignores offscreen registrations whose stored end is the default end", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("offset", { offset: 2 }), buildCondition("has-note")],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarnessFrom({
        sprint: customJournal("sprint", "week", 2, anchor, { decorations: [decoration] }),
      });
      const evaluate = vi.spyOn(harness.resolve(DecorationEngine), "evaluateRange");
      const cells = mountCells(harness, periods, ["sprint"]);
      await nextTick();
      evaluate.mockClear();
      const index = harness.resolve(JournalsIndex);
      let offscreen = WeekPeriod.containing(date("2027-01-04"));

      for (let i = 0; i < 100; i++) {
        const offscreenAnchor = offscreen.anchor.toAnchor();
        const offscreenPath = `sprint/${offscreenAnchor}.md` as VaultPath;
        const defaultEnd = offscreen.next().end.toAnchor();
        index.register({ journalName: "sprint", anchor: offscreenAnchor, path: offscreenPath, endDate: defaultEnd });
        offscreen = offscreen.next().next();
      }
      await nextTick();

      expect(evaluate).not.toHaveBeenCalled();
      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([0, 0, 0]);
    });

    it("repaints offset days in each visible interval registered after mount", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("offset", { offset: 2 }), buildCondition("has-note")],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarnessFrom({
        sprint: customJournal("sprint", "week", 2, anchor, { decorations: [decoration] }),
      });
      const cells = mountCells(harness, periods, ["sprint"]);
      await nextTick();
      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([0, 0, 0]);

      for (const entryAnchor of [anchor, "2026-01-19" as AnchorString]) {
        const entryPath = `sprint/${entryAnchor}.md` as VaultPath;
        harness.host.putFile(entryPath);
        harness.resolve(JournalsIndex).register({ journalName: "sprint", anchor: entryAnchor, path: entryPath });
      }
      await nextTick();

      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([1, 0, 1]);
    });

    it.each(["removed", "cleared", "shortened"] as const)(
      "repaints after an offscreen stored end is %s",
      async (change) => {
        const decoration = buildDecoration({
          mode: "and",
          conditions: [buildCondition("offset", { offset: -1 })],
          styles: [buildStyle("background")],
        });
        const { harness } = await buildHarnessFrom({
          sprint: customJournal("sprint", "week", 2, anchor, { decorations: [decoration] }),
        });
        const index = harness.resolve(JournalsIndex);
        index.register({ journalName: "sprint", anchor, path, endDate: "2026-01-20" as AnchorString });
        const laterPeriods = ["2026-02-01", "2026-02-03"].map((day) => DayPeriod.containing(date(day)));
        const cells = mountCells(harness, laterPeriods, ["sprint"]);
        await nextTick();
        expect(laterPeriods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([0, 1]);

        if (change === "removed") index.unregister(path);
        else
          index.register({
            journalName: "sprint",
            anchor,
            path,
            endDate: change === "shortened" ? ("2026-01-18" as AnchorString) : undefined,
          });
        await nextTick();

        expect(laterPeriods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([1, 0]);
      },
    );

    it.each(["metadata", "size"] as const)("repaints every offset day after %s changes", async (event) => {
      const condition =
        event === "metadata"
          ? buildCondition("tag", { value: "ready" })
          : buildCondition("note-size", { condition: "gt", value: 100 });
      const decorations = [2, -1].map((offset) =>
        buildDecoration({
          mode: "and",
          conditions: [buildCondition("offset", { offset }), condition],
          styles: [buildStyle("background")],
        }),
      );
      const { harness, size } = await buildHarnessFrom({
        sprint: customJournal("sprint", "week", 2, anchor, { decorations }),
      });
      harness.host.putFile(path);
      harness.resolve(JournalsIndex).register({ journalName: "sprint", anchor, path });
      const cells = mountCells(harness, periods, ["sprint"]);
      await nextTick();
      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([0, 0, 0]);

      if (event === "metadata") harness.host.emitMetadata(path, { frontmatter: { tags: ["ready"] } });
      else size.setSize(path, { words: 150, characters: 900 });
      await nextTick();

      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([1, 1, 0]);
    });

    it.each(["note", "notelet"] as const)("tracks an interval %s added after mount", async (kind) => {
      const decorations = [2, -1].map((offset) =>
        buildDecoration({
          mode: "and",
          conditions: [
            buildCondition("offset", { offset }),
            buildCondition(kind === "note" ? "has-note" : "has-notelet"),
          ],
          styles: [buildStyle("background")],
        }),
      );
      const { harness } = await buildHarnessFrom({
        sprint: customJournal("sprint", "week", 2, anchor, { decorations }),
      });
      const cells = mountCells(harness, periods, ["sprint"]);
      await nextTick();
      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([0, 0, 0]);

      harness.host.putFile(path);
      const index = harness.resolve(JournalsIndex);
      if (kind === "note") index.register({ journalName: "sprint", anchor, path });
      else
        index.register({
          kind: "notelet",
          journalName: "sprint",
          anchor,
          path,
          typeName: "Standup",
          typeId: "nt_a" as TypeId,
        });
      await nextTick();
      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([1, 1, 0]);

      index.unregister(path);
      await nextTick();
      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([0, 0, 0]);
    });

    it("rebuilds offset ownership when an offscreen interval is extended", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("offset", { offset: -1 }), buildCondition("has-note")],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarnessFrom({
        sprint: customJournal("sprint", "week", 2, anchor, { decorations: [decoration] }),
      });
      harness.host.putFile(path);
      const index = harness.resolve(JournalsIndex);
      index.register({ journalName: "sprint", anchor, path });
      const cells = mountCells(harness, periods, ["sprint"]);
      await nextTick();
      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([0, 1, 0]);

      index.register({ journalName: "sprint", anchor, path, endDate: "2026-01-20" as AnchorString });
      await nextTick();

      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([0, 0, 1]);
    });

    it("repaints offset days after a newly added notelet's task heading changes", async () => {
      const decorations = [2, -1].map((offset) =>
        buildDecoration({
          mode: "and",
          conditions: [
            buildCondition("offset", { offset }),
            buildCondition("tasks", {
              status: "open",
              source: "notelets",
              filter: { mode: "and", conditions: [{ type: "heading", condition: "under", headings: ["Work"] }] },
            }),
          ],
          styles: [buildStyle("background")],
        }),
      );
      const { harness, structures } = await buildHarnessFrom({
        sprint: customJournal("sprint", "week", 2, anchor, { decorations }),
      });
      harness.host.putFile(path);
      structures.setStructure(path, structureUnder("Home"));
      harness.resolve(TaskIndex).publish("test", { path }, [
        {
          ...taskItem(path, "todo"),
          display: { kind: "line", path, line: 2, endLine: 2, parentLine: null, markdown: null },
        },
      ]);
      const cells = mountCells(harness, periods, ["sprint"]);
      await nextTick();
      harness.resolve(JournalsIndex).register({
        kind: "notelet",
        journalName: "sprint",
        anchor,
        path,
        typeName: "Standup",
        typeId: "nt_a" as TypeId,
      });
      await nextTick();
      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([0, 0, 0]);

      structures.setStructure(path, structureUnder("Work"));
      harness.host.emitMetadata(path);
      await nextTick();

      expect(periods.map((period) => cells.get(key(period))!.value.styles.length)).toEqual([1, 1, 0]);
    });
  });

  describe("event handling", () => {
    it("updates the affected anchor when metadata-changed fires for an in-scope path", async () => {
      const { harness, period, path } = await withHasNote();
      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();

      const slot = captured.value!.get(key(period))!;
      const initial = slot.value;
      harness.host.emitMetadata(path);
      await nextTick();
      expect(slot.value).not.toBe(initial);
    });

    it("does not touch the slot when metadata-changed fires for an out-of-scope path", async () => {
      const { harness, period } = await withHasNote();
      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();

      const slot = captured.value!.get(key(period))!;
      const initial = slot.value;
      // The file has to exist: metadataCache "changed" carries the TFile, and NotesService drops
      // the event when there is none — without it the composable's handler never runs at all.
      const outOfScope = "Other/random.md" as VaultPath;
      harness.host.putFile(outOfScope);
      harness.host.emitMetadata(outOfScope);
      await nextTick();
      expect(slot.value).toBe(initial);
    });

    it("updates the affected anchor when entryChanged fires for an in-scope anchor", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("has-note")],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      const initial = slot.value;

      const path = "Daily/2026-05-25.md" as VaultPath;
      harness.host.putFile(path);
      harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: period.anchor.toAnchor(), path });
      await nextTick();

      expect(slot.value).not.toBe(initial);
    });

    it("repaints a has-notelet cell when a notelet is registered after mount", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("has-notelet", { typeIds: [] })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      expect(slot.value.styles).toHaveLength(0);

      const path = "journals/2026-05-25.standup.md" as VaultPath;
      harness.resolve(JournalsIndex).register({
        kind: "notelet",
        journalName: "daily",
        anchor: period.anchor.toAnchor(),
        path,
        typeName: "Standup",
        typeId: "nt_a" as TypeId,
      });
      await nextTick();

      expect(slot.value.styles).toHaveLength(1);
    });

    it("repaints when the notelet is removed", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("has-notelet", { typeIds: [] })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));
      const path = "journals/2026-05-25.standup.md" as VaultPath;

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;

      const index = harness.resolve(JournalsIndex);
      index.register({
        kind: "notelet",
        journalName: "daily",
        anchor: period.anchor.toAnchor(),
        path,
        typeName: "Standup",
        typeId: "nt_a" as TypeId,
      });
      await nextTick();
      expect(slot.value.styles).toHaveLength(1);

      index.unregister(path);
      await nextTick();

      expect(slot.value.styles).toHaveLength(0);
    });

    it("repaints a tasks cell when a provider publishes after mount", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("tasks", { status: "open" })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));
      const path = "Daily/2026-05-25.md" as VaultPath;
      harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: period.anchor.toAnchor(), path });

      // Mount BEFORE the provider publishes: TaskIndex starts empty, exactly the ordering
      // that would pass with the reactivity bridge deleted if publish happened first.
      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      expect(slot.value.styles).toHaveLength(0);

      harness.resolve(TaskIndex).publish("test", { path }, [taskItem(path, "todo")]);
      await nextTick();

      expect(slot.value.styles).toHaveLength(1);
    });

    it("a missing-note cell lights when the journals index becomes ready after mount", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("has-note", { presence: "missing" })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      expect(slot.value.styles).toHaveLength(0);

      harness.resolve(JournalsIndex).markReady();
      await nextTick();

      expect(slot.value.styles).toHaveLength(1);
    });

    it("un-marks a missing-note day across its interval when the interval note is registered after mount", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("offset", { offset: -1 }), buildCondition("has-note", { presence: "missing" })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarnessFrom({
        sprint: customJournal("sprint", "week", 2, "2026-01-05", { decorations: [decoration] }),
      });
      const index = harness.resolve(JournalsIndex);
      index.markReady();
      const lastDay = DayPeriod.containing(date("2026-01-18"));

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [lastDay],
          journalNames: () => ["sprint"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(lastDay))!;
      expect(slot.value.styles).toHaveLength(1);

      const path = "sprint/2026-01-05.md" as VaultPath;
      harness.host.putFile(path);
      index.register({ journalName: "sprint", anchor: "2026-01-05" as AnchorString, path });
      await nextTick();

      expect(slot.value.styles).toHaveLength(0);
    });

    it("a cell lights when a link arrives after mount", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("linked")],
        styles: [buildStyle("background")],
      });
      const { harness, links } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));

      // Mount BEFORE the link arrives: a count raised first would pass with the version read deleted.
      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      expect(slot.value.styles).toHaveLength(0);

      links.setCount("daily", "2026-05-25", 1);
      await nextTick();

      expect(slot.value.styles).toHaveLength(1);
    });

    it("a cell lights when a note created on it arrives after mount", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("created")],
        styles: [buildStyle("background")],
      });
      const { harness, created } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));

      // Mount BEFORE the note arrives: one seeded first would pass with the version read deleted.
      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      expect(slot.value.styles).toHaveLength(0);

      created.add("inbox/idea.md", "2026-05-25");
      await nextTick();

      expect(slot.value.styles).toHaveLength(1);
    });

    it("repaints a day with no note when a task note dated on it is published after mount", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("tasks", { status: "open" })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));
      const path = "Tasks/Write report.md" as VaultPath;

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      expect(slot.value.styles).toHaveLength(0);

      harness.resolve(TaskIndex).publish("note-property", { path }, [
        {
          ...taskItem(path, "todo"),
          provider: "note-property",
          relations: ["date"],
          display: { kind: "note", path, title: "Write report" },
          dates: { scheduled: period.anchor.toAnchor() },
        },
      ]);
      await nextTick();

      expect(slot.value.styles).toHaveLength(1);
    });

    // A visibility edit that names no property changes neither index, so only the reactive
    // repository read inside the reseed effect can carry it.
    it("repaints a task-note cell when the journal's visibility changes after mount, with no version bump", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("tasks", { status: "open" })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));
      const path = "Tasks/Write report.md" as VaultPath;
      const tasks = harness.resolve(TaskIndex);
      tasks.publish("note-property", { path }, [
        {
          ...taskItem(path, "todo"),
          provider: "note-property",
          relations: ["date"],
          display: { kind: "note", path, title: "Write report" },
          dates: { scheduled: period.anchor.toAnchor() },
          facts: { tags: [] },
        },
      ]);

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      expect(slot.value.styles).toHaveLength(1);
      const versionBefore = tasks.version();

      const journals = harness.resolve(JournalsRepository);
      const journal = journals.get("daily");
      if (journal.isNone()) throw new Error("journal missing");
      const base = journal.value.tasks;
      journals.update("daily", {
        tasks: {
          ...base,
          providers: { ...base.providers, "note-property": { show: "none", mode: "and", conditions: [] } },
        },
      });
      await nextTick();
      expect(slot.value.styles).toHaveLength(0);

      journals.update("daily", {
        tasks: {
          ...base,
          providers: { ...base.providers, "note-property": { show: "all", mode: "and", conditions: [] } },
        },
      });
      await nextTick();
      expect(slot.value.styles).toHaveLength(1);
      expect(tasks.version()).toBe(versionBefore);
    });

    it("repaints a listing cell when the journal's task filter changes after mount", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("tasks", { status: "listing" })],
        styles: [buildStyle("background")],
      });
      const { harness, structures } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));
      const path = "Daily/2026-05-25.md" as VaultPath;
      harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: period.anchor.toAnchor(), path });
      structures.setStructure(path, {
        listItems: [{ marker: " ", line: 2, endLine: 2, parent: null }],
        tags: [],
        headings: [{ heading: "Work", level: 1, line: 0 }],
        frontmatterTags: [],
      });
      harness.resolve(TaskIndex).publish("test", { path }, [
        {
          ...taskItem(path, "todo"),
          display: { kind: "line", path, line: 2, endLine: 2, parentLine: null, markdown: null },
        },
      ]);

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      expect(slot.value.styles).toHaveLength(1);

      const journals = harness.resolve(JournalsRepository);
      const journal = journals.get("daily");
      if (journal.isNone()) throw new Error("journal missing");
      const base = journal.value.tasks;
      journals.update("daily", {
        tasks: {
          ...base,
          filter: { mode: "and", conditions: [{ type: "heading", condition: "not-under", headings: ["Work"] }] },
        },
      });
      await nextTick();
      expect(slot.value.styles).toHaveLength(0);

      journals.update("daily", { tasks: { ...base, filter: { mode: "and", conditions: [] } } });
      await nextTick();
      expect(slot.value.styles).toHaveLength(1);
    });

    // An owned dated line answers to its owning journal's filter whichever journal's cell asks, so a
    // Weekly cell depends on Daily's stored filter although Daily is not in its scope.
    it("repaints a Weekly cell when the filter of the journal owning its dated line changes", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("tasks", { status: "listing" })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildWeeklyHarness([decoration]);
      const week = WeekPeriod.containing(date("2026-06-10"));
      const path = "Daily/2026-06-08.md" as VaultPath;
      harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: "2026-06-08" as never, path });
      harness
        .resolve(TaskIndex)
        .publish("test", { path }, [
          { ...taskItem(path, "todo"), relations: ["date"], dates: { due: "2026-06-10" as never } },
        ]);

      const cells = mountCells(harness, [week], ["weekly"]);
      await nextTick();
      const slot = cells.get(key(week))!;
      expect(slot.value.styles).toHaveLength(1);

      const journals = harness.resolve(JournalsRepository);
      const journal = journals.get("daily");
      if (journal.isNone()) throw new Error("journal missing");
      const base = journal.value.tasks;
      journals.update("daily", {
        tasks: {
          ...base,
          filter: { mode: "and", conditions: [{ type: "status", condition: "is", statuses: ["done"] }] },
        },
      });
      await nextTick();
      expect(slot.value.styles).toHaveLength(0);

      journals.update("daily", { tasks: base });
      await nextTick();
      expect(slot.value.styles).toHaveLength(1);
    });

    it("repaints a none cell when a notelet appears and disappears on a day with no note", async () => {
      const decoration = buildDecoration({
        mode: "and",
        conditions: [buildCondition("tasks", { quantifier: "none", status: "open", source: "both" })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));
      const path = "journals/2026-05-25.standup.md" as VaultPath;

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      expect(slot.value.styles).toHaveLength(0);

      const index = harness.resolve(JournalsIndex);
      index.register({
        kind: "notelet",
        journalName: "daily",
        anchor: period.anchor.toAnchor(),
        path,
        typeName: "Standup",
        typeId: "nt_a" as TypeId,
      });
      await nextTick();
      expect(slot.value.styles).toHaveLength(1);

      index.unregister(path);
      await nextTick();
      expect(slot.value.styles).toHaveLength(0);
    });

    describe("a notelet's structure changes without its task items changing", () => {
      const noteletPath = "journals/2026-05-25.standup.md" as VaultPath;

      async function setup(): Promise<{
        harness: DecorationsHarness["harness"];
        structures: FakeNoteStructureService;
        period: DayPeriod;
      }> {
        const decoration = buildDecoration({
          mode: "and",
          conditions: [buildCondition("tasks", { status: "listing", source: "notelets" })],
          styles: [buildStyle("background")],
        });
        const { harness, structures } = await buildHarness([decoration]);
        const journals = harness.resolve(JournalsRepository);
        const journal = journals.get("daily");
        if (journal.isNone()) throw new Error("journal missing");
        journals.update("daily", {
          tasks: {
            ...journal.value.tasks,
            filter: { mode: "and", conditions: [{ type: "heading", condition: "not-under", headings: ["Work"] }] },
          },
        });
        const period = DayPeriod.containing(date("2026-05-25"));
        // metadata-changed only fires for a file the vault holds.
        harness.host.putFile(noteletPath);
        structures.setStructure(noteletPath, structureUnder("Work"));
        harness.resolve(TaskIndex).publish("test", { path: noteletPath }, [
          {
            ...taskItem(noteletPath, "todo"),
            display: { kind: "line", path: noteletPath, line: 2, endLine: 2, parentLine: null, markdown: null },
          },
        ]);
        return { harness, structures, period };
      }

      function registerNotelet(harness: DecorationsHarness["harness"], period: DayPeriod): void {
        harness.resolve(JournalsIndex).register({
          kind: "notelet",
          journalName: "daily",
          anchor: period.anchor.toAnchor(),
          path: noteletPath,
          typeName: "Standup",
          typeId: "nt_a" as TypeId,
        });
      }

      it("repaints when the notelet existed before mount", async () => {
        const { harness, structures, period } = await setup();
        registerNotelet(harness, period);
        const { captured } = mount(harness, () =>
          useCellDecorations({ periods: () => [period], journalNames: () => ["daily"] }),
        );
        await nextTick();
        const slot = captured.value!.get(key(period))!;
        expect(slot.value.styles).toHaveLength(0);

        structures.setStructure(noteletPath, structureUnder("Home"));
        harness.host.emitMetadata(noteletPath);
        await nextTick();
        expect(slot.value.styles).toHaveLength(1);
      });

      it("repaints when the notelet was added after mount and a reseed ran since", async () => {
        const { harness, structures, period } = await setup();
        const { captured } = mount(harness, () =>
          useCellDecorations({ periods: () => [period], journalNames: () => ["daily"] }),
        );
        await nextTick();
        registerNotelet(harness, period);
        await nextTick();
        const journals = harness.resolve(JournalsRepository);
        const journal = journals.get("daily");
        if (journal.isNone()) throw new Error("journal missing");
        journals.update("daily", { tasks: { ...journal.value.tasks } });
        await nextTick();
        const slot = captured.value!.get(key(period))!;
        expect(slot.value.styles).toHaveLength(0);

        structures.setStructure(noteletPath, structureUnder("Home"));
        harness.host.emitMetadata(noteletPath);
        await nextTick();
        expect(slot.value.styles).toHaveLength(1);
      });
    });

    it("re-evaluates a notelet-scoped tag condition when a notelet's metadata changes", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("tag", { value: "decision", condition: "contains", source: "notelets" })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));
      const noteletPath = "Daily/2026-05-25.meeting.md" as VaultPath;
      harness.host.putFile(noteletPath, "", { tags: ["other"] });
      harness.resolve(JournalsIndex).register({
        kind: "notelet",
        journalName: "daily",
        anchor: period.anchor.toAnchor(),
        path: noteletPath,
        typeName: "Meeting",
        typeId: "nt_a" as TypeId,
      });
      const { captured } = mount(harness, () =>
        useCellDecorations({ periods: () => [period], journalNames: () => ["daily"] }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      expect(slot.value.styles).toHaveLength(0);

      harness.host.putFile(noteletPath, "", { tags: ["decision"] });
      harness.host.emitMetadata(noteletPath);
      await nextTick();
      expect(slot.value.styles).toHaveLength(1);
    });

    it("decorates a week cell whose anchor collides with a day cell when its entry is added", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("has-note")],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildWeeklyHarness([decoration]);
      const weekPeriod = WeekPeriod.containing(date("2026-06-10"));
      const weekAnchor = weekPeriod.anchor.toAnchor();
      const dayPeriods = [...weekPeriod.days()].map((d) => DayPeriod.containing(d));
      const collidingDay = dayPeriods.find((d) => d.anchor.toAnchor() === weekAnchor);
      expect(collidingDay).toBeDefined();

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [weekPeriod, ...dayPeriods],
          journalNames: () => ["daily", "weekly"],
        }),
      );
      await nextTick();
      const weekSlot = captured.value!.get(cellKey("week", weekAnchor))!;
      const daySlot = captured.value!.get(key(collidingDay!))!;
      expect(weekSlot.value.styles).toHaveLength(0);
      expect(daySlot.value.styles).toHaveLength(0);

      const path = "Weekly/2026-W24.md" as VaultPath;
      harness.host.putFile(path);
      harness.resolve(JournalsIndex).register({ journalName: "weekly", anchor: weekAnchor, path });
      await nextTick();

      expect(weekSlot.value.styles).toHaveLength(1);
      // The weekly decoration must not leak onto the day cell that shares the week's anchor.
      expect(daySlot.value.styles).toHaveLength(0);
    });

    it("routes a metadata-changed repaint on the weekly note to the week cell despite the anchor collision", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("has-note")],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildWeeklyHarness([decoration]);
      const weekPeriod = WeekPeriod.containing(date("2026-06-10"));
      const weekAnchor = weekPeriod.anchor.toAnchor();
      const dayPeriods = [...weekPeriod.days()].map((d) => DayPeriod.containing(d));
      const collidingDay = dayPeriods.find((d) => d.anchor.toAnchor() === weekAnchor);
      expect(collidingDay).toBeDefined();

      const weeklyPath = "Weekly/2026-W24.md" as VaultPath;
      // Registered before mount, so the initial scope build (not the entryChanged handler) is
      // what maps this path back to a cell key.
      harness.resolve(JournalsIndex).register({ journalName: "weekly", anchor: weekAnchor, path: weeklyPath });

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [weekPeriod, ...dayPeriods],
          journalNames: () => ["daily", "weekly"],
        }),
      );
      await nextTick();
      const weekSlot = captured.value!.get(cellKey("week", weekAnchor))!;
      const daySlot = captured.value!.get(key(collidingDay!))!;
      expect(weekSlot.value.styles).toHaveLength(0);
      expect(daySlot.value.styles).toHaveLength(0);

      harness.host.putFile(weeklyPath);
      harness.host.emitMetadata(weeklyPath);
      await nextTick();

      expect(weekSlot.value.styles).toHaveLength(1);
      expect(daySlot.value.styles).toHaveLength(0);
    });

    it("recomputes a renamed cell on the next resolved when the rename re-keyed it before the cache caught up", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("title", { condition: "ends-with", value: "-match" })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));
      const anchor = period.anchor.toAnchor();
      const index = harness.resolve(JournalsIndex);

      const oldPath = "Daily/plain.md" as VaultPath;
      index.register({ journalName: "daily", anchor, path: oldPath });
      // The title a condition reads is the file's basename, so the path carries it.
      harness.host.putFile(oldPath);

      // createFakeHost has no metadataCache "resolved" emitter, so the composable's own
      // subscription is captured here and driven by hand once the cache has caught up.
      const resolvedBatches: (() => void)[] = [];
      vi.spyOn(harness.resolve(NoteMetadataService), "onResolved").mockImplementation((callback) => {
        resolvedBatches.push(callback);
        return () => void resolvedBatches.splice(resolvedBatches.indexOf(callback), 1);
      });

      const { captured } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      expect(slot.value.styles).toHaveLength(0);

      // The rename re-keys the entry before the new path's metadata exists, so the
      // synchronous entryChanged re-eval reads nothing and the slot stays empty.
      const newPath = "Daily/renamed-match.md" as VaultPath;
      index.transferPath(oldPath, newPath);
      await nextTick();
      expect(slot.value.styles).toHaveLength(0);

      // Cache catches up, then metadataCache "resolved" lands after the rename event.
      const renamed = harness.host.putFile(newPath);
      harness.host.emitVault("rename", renamed, oldPath);
      for (const batch of resolvedBatches.splice(0)) batch();
      await nextTick();

      expect(slot.value.styles).toHaveLength(1);
    });

    it("updates the affected anchor when a note size lands", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("note-size", { condition: "gt", value: 100 })],
        styles: [buildStyle("background")],
      });
      const { harness, size } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));
      const path = "Daily/2026-05-25.md" as VaultPath;
      harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: period.anchor.toAnchor(), path });

      const { captured } = mount(harness, () =>
        useCellDecorations({ periods: () => [period], journalNames: () => ["daily"] }),
      );
      await nextTick();

      const slot = captured.value!.get(key(period))!;
      // Absent on first paint by design: the size has not been read yet.
      expect(slot.value.styles).toHaveLength(0);

      size.setSize(path, { words: 400, characters: 2200 });
      await nextTick();

      expect(slot.value.styles).toHaveLength(1);
    });

    it("does not touch the slot when a size lands for an out-of-scope path", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("note-size", { condition: "gt", value: 100 })],
        styles: [buildStyle("background")],
      });
      const { harness, size } = await buildHarness([decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));
      harness.resolve(JournalsIndex).register({
        journalName: "daily",
        anchor: period.anchor.toAnchor(),
        path: "Daily/2026-05-25.md" as VaultPath,
      });

      const { captured } = mount(harness, () =>
        useCellDecorations({ periods: () => [period], journalNames: () => ["daily"] }),
      );
      await nextTick();

      const slot = captured.value!.get(key(period))!;
      const initial = slot.value;
      size.setSize("Other/random.md" as VaultPath, { words: 400, characters: 2200 });
      await nextTick();

      expect(slot.value).toBe(initial);
    });

    it("detaches subscriptions on unmount", async () => {
      const { harness, period, path } = await withHasNote();
      const { captured, unmount } = mount(harness, () =>
        useCellDecorations({
          periods: () => [period],
          journalNames: () => ["daily"],
        }),
      );
      await nextTick();
      const slot = captured.value!.get(key(period))!;
      const initial = slot.value;

      unmount();
      expect(() => harness.host.emitMetadata(path)).not.toThrow();
      expect(slot.value).toBe(initial);
    });
  });

  describe("calendar decorations", () => {
    it("paints a day cell from a vault-wide decoration", async () => {
      const decoration = buildCalendarDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const { harness, store } = await buildHarness();
      store.save({ kind: "global" }, [decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));

      const cells = mountCells(harness, [period], [], { shelf: null });
      await nextTick();

      expect(cells.get(key(period))?.value.styles).toEqual(decoration.styles);
    });

    it("ignores a shelf's decorations while another shelf is in scope", async () => {
      const decoration = buildCalendarDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const { harness, store } = await buildHarness();
      store.save({ kind: "shelf", shelfName: "work" }, [decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));

      const cells = mountCells(harness, [period], [], { shelf: "personal" });
      await nextTick();

      expect(cells.get(key(period))?.value.styles).toEqual([]);
    });

    it("resolves a journal's background over a vault-wide decoration's", async () => {
      const journalStyle = buildStyle("background", { color: { type: "custom", color: "#111111" } });
      const globalStyle = buildStyle("background", { color: { type: "custom", color: "#222222" } });
      const journalDecoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [journalStyle],
      });
      const { harness, store } = await buildHarness([journalDecoration]);
      store.save({ kind: "global" }, [
        buildCalendarDecoration({
          mode: "or",
          conditions: [buildCondition("weekday", { weekdays: [1] })],
          styles: [globalStyle],
        }),
      ]);
      const period = DayPeriod.containing(date("2026-05-25"));

      const cells = mountCells(harness, [period], ["daily"], { shelf: null });
      await nextTick();

      const styles = cells.get(key(period))?.value.styles ?? [];
      expect(styles).toHaveLength(2);
      expect(resolveCell(styles).background).toBe("#111111");
    });

    it("resolves a journal's border over a vault-wide decoration's", async () => {
      const journalBorder = buildStyle("border", {
        border: "uniform",
        left: { show: true, width: 2, style: "solid", color: { type: "custom", color: "#111111" } },
      });
      const globalBorder = buildStyle("border", {
        border: "uniform",
        left: { show: true, width: 2, style: "solid", color: { type: "custom", color: "#222222" } },
      });
      const journalDecoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [journalBorder],
      });
      const { harness, store } = await buildHarness([journalDecoration]);
      store.save({ kind: "global" }, [
        buildCalendarDecoration({
          mode: "or",
          conditions: [buildCondition("weekday", { weekdays: [1] })],
          styles: [globalBorder],
        }),
      ]);
      const period = DayPeriod.containing(date("2026-05-25"));

      const cells = mountCells(harness, [period], ["daily"], { shelf: null });
      await nextTick();

      const styles = cells.get(key(period))?.value.styles ?? [];
      expect(styles).toHaveLength(2);
      expect(resolveCell(styles).border.top).toBe("2px solid #111111");
    });

    it("resolves a journal's background over a shelf's", async () => {
      const journalStyle = buildStyle("background", { color: { type: "custom", color: "#555555" } });
      const shelfStyle = buildStyle("background", { color: { type: "custom", color: "#666666" } });
      const journalDecoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [journalStyle],
      });
      const { harness, store } = await buildHarness([journalDecoration]);
      store.save({ kind: "shelf", shelfName: "work" }, [
        buildCalendarDecoration({
          mode: "or",
          conditions: [buildCondition("weekday", { weekdays: [1] })],
          styles: [shelfStyle],
        }),
      ]);
      const period = DayPeriod.containing(date("2026-05-25"));

      const cells = mountCells(harness, [period], ["daily"], { shelf: "work" });
      await nextTick();

      const styles = cells.get(key(period))?.value.styles ?? [];
      expect(styles).toHaveLength(2);
      expect(resolveCell(styles).background).toBe("#555555");
    });

    it("leaves a day cell untouched when the surface does not opt in", async () => {
      const decoration = buildCalendarDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const { harness, store } = await buildHarness();
      store.save({ kind: "global" }, [decoration]);
      const period = DayPeriod.containing(date("2026-05-25"));

      const cells = mountCells(harness, [period], []); // no calendarDecorations option
      await nextTick();

      expect(cells.get(key(period))?.value.styles).toEqual([]);
    });

    it("paints a day cell when a vault-wide decoration is saved while the surface is mounted", async () => {
      const decoration = buildCalendarDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const { harness, store } = await buildHarness();
      const period = DayPeriod.containing(date("2026-05-25"));

      const cells = mountCells(harness, [period], [], { shelf: null });
      await nextTick();
      expect(cells.get(key(period))?.value.styles).toEqual([]);

      store.save({ kind: "global" }, [decoration]);
      await nextTick();

      expect(cells.get(key(period))?.value.styles).toEqual(decoration.styles);
    });

    it("resolves a shelf's background over a vault-wide decoration's", async () => {
      const shelfStyle = buildStyle("background", { color: { type: "custom", color: "#333333" } });
      const globalStyle = buildStyle("background", { color: { type: "custom", color: "#444444" } });
      const weekdayCondition = buildCondition("weekday", { weekdays: [1] });
      const { harness, store } = await buildHarness();
      store.save({ kind: "shelf", shelfName: "work" }, [
        buildCalendarDecoration({ mode: "or", conditions: [weekdayCondition], styles: [shelfStyle] }),
      ]);
      store.save({ kind: "global" }, [
        buildCalendarDecoration({ mode: "or", conditions: [weekdayCondition], styles: [globalStyle] }),
      ]);
      const period = DayPeriod.containing(date("2026-05-25"));

      const cells = mountCells(harness, [period], [], { shelf: "work" });
      await nextTick();

      expect(resolveCell(cells.get(key(period))?.value.styles ?? []).background).toBe("#333333");
    });
  });

  describe("shared padding", () => {
    it("reserves the same padding whether or not a decoration matches a visible cell", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })], // Mon
        styles: [buildStyle("shape", { placement_x: "right", placement_y: "middle", size: 0.5 })],
      });
      const { harness } = await buildHarness([decoration]);

      const matching = mountPadding(harness, [DayPeriod.containing(date("2026-05-25"))], ["daily"]); // Mon
      const nonMatching = mountPadding(harness, [DayPeriod.containing(date("2026-05-26"))], ["daily"]); // Tue
      await nextTick();

      expect(matching.value).toBe("max(0.1em, 2px) max(0.6em + 3px, 2px)");
      expect(nonMatching.value).toBe(matching.value);
    });

    // useCellPadding hands resolveCell every binding's styles and reads only .padding, which is a
    // per-axis maximum of mark size. If truncation ever moves into resolveCell, the oversized
    // mark below stops reserving and every cell in the grid loses that padding.
    it("reserves padding for a mark the placement cap would hide", async () => {
      const big = buildStyle("shape", { size: 1.5, placement_x: "right", placement_y: "top" });
      const small = buildStyle("shape", { size: 0.2, placement_x: "right", placement_y: "top" });
      const { harness } = await buildHarness([
        buildDecoration({ styles: [big] }),
        buildDecoration({ styles: [small] }),
        buildDecoration({ styles: [small] }),
        buildDecoration({ styles: [small] }),
        buildDecoration({ styles: [small] }),
      ]);

      const padding = mountPadding(harness, [DayPeriod.containing(date("2026-05-25"))], ["daily"]);
      await nextTick();

      expect(padding.value).toBe("max(1.6em + 3px, 2px) max(1.6em + 3px, 2px)");
    });
  });
});

describe("routine settings", () => {
  it("repaints when the routine's scale changes", async () => {
    const recorded = buildDecoration({
      conditions: [buildCondition("routine", { routineId: "mood-id" })],
      styles: [buildStyle("background")],
    });
    const { harness } = await buildHarnessFrom({
      daily: fixedJournal("daily", { type: "day" }, { decorations: [recorded], routines: [buildRating()] }),
    });
    const path = "2026-05-25.md" as VaultPath;
    harness.host.putFile(path, "", { mood: 7 });
    harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: "2026-05-25" as AnchorString, path });
    const period = DayPeriod.containing(date("2026-05-25"));
    const cells = mountCells(harness, [period], ["daily"]);
    expect(cells.get(key(period))?.value.styles).toEqual([]);

    harness.resolve(JournalsRepository).update("daily", { routines: [buildRating({ end: 10 })] });
    await nextTick();

    expect(cells.get(key(period))?.value.styles).toEqual([buildStyle("background")]);
  });

  it("recolors a ramp when the scale changes", async () => {
    const ramp = buildRamp();
    const dot = { ...buildStyle("shape"), color: ramp };
    const decoration = buildDecoration({ conditions: [buildCondition("has-note")], styles: [dot] });
    const { harness } = await buildHarnessFrom({
      daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration], routines: [buildRating()] }),
    });
    const path = "2026-05-25.md" as VaultPath;
    harness.host.putFile(path, "", { mood: 1 });
    harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: "2026-05-25" as AnchorString, path });
    const period = DayPeriod.containing(date("2026-05-25"));
    const cells = mountCells(harness, [period], ["daily"]);
    expect(cells.get(key(period))?.value.styles).toEqual([buildStyle("shape", { color: ramp.lowest })]);

    harness.resolve(JournalsRepository).update("daily", { routines: [buildRating({ start: -3, end: 1 })] });
    await nextTick();

    expect(cells.get(key(period))?.value.styles).toEqual([buildStyle("shape", { color: ramp.highest })]);
  });

  it("reserves a ramp mark's room before any value is recorded", async () => {
    const decoration = buildDecoration({
      conditions: [buildCondition("has-note")],
      styles: [{ ...buildStyle("shape"), color: buildRamp() }],
    });
    const { harness } = await buildHarnessFrom({
      daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration], routines: [buildRating()] }),
    });

    const padding = mountPadding(harness, [DayPeriod.containing(date("2026-05-25"))], ["daily"]);

    expect(padding.value).toBe(formatPadding(resolveCell([buildStyle("shape")]).padding));
  });
});

const pathOf = (day: string): VaultPath => `Daily/${day}.md` as VaultPath;
const goal = (condition: "met" | "partly-met", style: "background" | "corner") =>
  buildDecoration({
    conditions: [buildCondition("routine", { routineId: "gym-id", condition })],
    styles: [buildStyle(style)],
  });

function recordGym(harness: TestHarness, day: string, gym: string): void {
  harness.host.putFile(pathOf(day), "", { gym });
  harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: day as AnchorString, path: pathOf(day) });
}

describe("routine goals", () => {
  const threeAWeek = buildCheck({ cadence: { type: "times", per: "week", times: 3 } });
  const tuesday = "2026-05-26";
  const wednesday = "2026-05-27";
  const thursday = "2026-05-28";

  // Only the week's own cell is on the surface, so every day inside it is off screen.
  async function mountWeek(days: Record<string, string>) {
    const { harness } = await buildHarnessFrom({
      daily: fixedJournal(
        "daily",
        { type: "day" },
        { decorations: [goal("met", "background"), goal("partly-met", "corner")], routines: [threeAWeek] },
      ),
    });
    for (const [day, gym] of Object.entries(days)) recordGym(harness, day, gym);
    const week = WeekPeriod.containing(date(wednesday));
    const { captured } = mount(harness, () =>
      useCellDecorations({ periods: () => [week], journalNames: () => ["daily"], goals: true }),
    );
    const styles = () => captured.value?.get(key(week))?.value.styles.map((style) => style.type);
    return { harness, styles };
  }

  it("repaints the week when an off-screen day's note is edited", async () => {
    const { harness, styles } = await mountWeek({ [tuesday]: "done", [wednesday]: "done", [thursday]: "missed" });
    expect(styles()).toEqual(["corner"]);

    harness.host.emitMetadata(pathOf(thursday), { frontmatter: { gym: "done" } });

    expect(styles()).toEqual(["background"]);
  });

  it("repaints the week when an off-screen day gains and loses its note", async () => {
    const { harness, styles } = await mountWeek({ [tuesday]: "done", [wednesday]: "done" });

    recordGym(harness, thursday, "done");
    expect(styles()).toEqual(["background"]);

    harness.resolve(JournalsIndex).unregister(pathOf(thursday));
    expect(styles()).toEqual(["corner"]);
  });

  it("follows edits to a note created while the week is shown", async () => {
    const { harness, styles } = await mountWeek({ [tuesday]: "done", [wednesday]: "done" });
    recordGym(harness, thursday, "done");

    harness.host.emitMetadata(pathOf(thursday), { frontmatter: { gym: "missed" } });

    expect(styles()).toEqual(["corner"]);
  });

  it("leaves the week once the routine is expected by the month", async () => {
    const { harness, styles } = await mountWeek({ [tuesday]: "done" });
    expect(styles()).toEqual(["corner"]);

    harness
      .resolve(JournalsRepository)
      .update("daily", { routines: [buildCheck({ cadence: { type: "times", per: "month", times: 3 } })] });
    await nextTick();

    expect(styles()).toEqual([]);
  });
});

const aiming = (value: number) => buildNumber({ goal: { type: "at-least", value } });

describe("a number's goal changed while its cell is shown", () => {
  const day = "2026-05-27";

  async function mountDay(decoration: JournalDecoration) {
    const { harness } = await buildHarnessFrom({
      daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration], routines: [aiming(8)] }),
    });
    harness.host.putFile(pathOf(day), "", { water: 6 });
    harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: day as AnchorString, path: pathOf(day) });
    const period = DayPeriod.containing(date(day));
    const { captured } = mount(harness, () =>
      useCellDecorations({ periods: () => [period], journalNames: () => ["daily"] }),
    );
    const aimFor = async (value: number) => {
      harness.resolve(JournalsRepository).update("daily", { routines: [aiming(value)] });
      await nextTick();
    };
    return { aimFor, styles: () => captured.value?.get(key(period))?.value.styles };
  }

  it("marks the day once the goal comes within its value", async () => {
    const { aimFor, styles } = await mountDay(
      buildDecoration({
        conditions: [buildCondition("routine", { routineId: "water-id", condition: "met" })],
        styles: [buildStyle("background")],
      }),
    );
    expect(styles()).toEqual([]);

    await aimFor(6);

    expect(styles()).toEqual([buildStyle("background")]);
  });

  it("recolors a ramp by the new goal", async () => {
    const ramp = buildRamp({ routineId: "water-id" });
    const { aimFor, styles } = await mountDay(
      buildDecoration({
        conditions: [buildCondition("has-note")],
        styles: [{ ...buildStyle("background"), color: ramp }],
      }),
    );
    expect(styles()).not.toEqual([{ type: "background", color: ramp.highest }]);

    await aimFor(6);

    expect(styles()).toEqual([{ type: "background", color: ramp.highest }]);
  });
});

describe("mark limit", () => {
  it("provides the stored limit to the cells in its scope", async () => {
    const { harness } = await buildHarness();
    harness.settings.getSlice(decorationsSlice).state = { decorations: [], maxMarksPerSlot: 4 };

    const limit = mountLimit(harness);
    await nextTick();

    expect(limit.value).toBe(4);
  });
});
