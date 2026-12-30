import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DayPeriod, MonthPeriod, WeekPeriod } from "@/calendar";
import type { AnchorString } from "@/calendar";
import { date, installTestCalendar } from "@/calendar/testing";
import { NoteMetadataService, NoteSizeService, NoteStructureService } from "@/infrastructure/host";
import type { NoteMetadata, NoteSize, NoteStructure, VaultPath } from "@/infrastructure/host";
import { FakeNoteMetadataService, FakeNoteSizeService, FakeNoteStructureService } from "@/infrastructure/host/testing";
import { CreationDateIndex, JournalsIndex, LinkReferenceIndex } from "@/journals";
import type { JournalConfig } from "@/journals/config";
import { FakeCreationDateIndex } from "@/journals/creation-dates/testing";
import { FakeLinkReferenceIndex } from "@/journals/link-references/testing";
import { journalsCoreModule } from "@/journals/module";
import type { TypeId } from "@/journals/notelets/config";
import type { Routine, RoutineId } from "@/journals/routines/config";
import { buildCheck, buildNumber, buildRating } from "@/journals/routines/testing";
import { customJournal, fixedJournal, noMove } from "@/journals/testing";
import { shelvesCoreModule } from "@/shelves/module";
import { TaskIndex } from "@/tasks";
import type { TaskItem, TaskQuestion, TaskStatus } from "@/tasks";
import type { TaskCondition, TaskRule } from "@/tasks/conditions";
import { tasksCoreModule } from "@/tasks/module";
import { overrideWith, testContainer, type TestHarness } from "@/testing";

import { accentInk } from "./config";
import { cellKey, DecorationEngine } from "./engine";
import { decorationsModule } from "./module";
import { decorationsSettingsCoreModule } from "./settings/module";
import { buildCalendarDecoration, buildCondition, buildDecoration, buildRamp, buildStyle, buildText } from "./testing";

import type { JournalDecoration } from "./config";

const noteMeta = (tags: string[], properties: Record<string, unknown> = {}): NoteMetadata => ({
  title: "t",
  tags,
  properties,
});

const tagCondition = (extra: Record<string, unknown>) => ({
  value: "decision",
  condition: "contains" as const,
  ...extra,
});

async function buildHarness(journals: Record<string, JournalConfig> = {}): Promise<{
  harness: TestHarness;
  size: FakeNoteSizeService;
  structures: FakeNoteStructureService;
  links: FakeLinkReferenceIndex;
  created: FakeCreationDateIndex;
}> {
  const size = new FakeNoteSizeService();
  const structures = new FakeNoteStructureService();
  const links = new FakeLinkReferenceIndex();
  const created = new FakeCreationDateIndex();
  const harness = await testContainer({
    modules: [journalsCoreModule, shelvesCoreModule, decorationsModule, decorationsSettingsCoreModule, tasksCoreModule],
    data: { journals, shelves: {}, decorations: { decorations: [] } },
    overrides: [
      overrideWith(NoteSizeService, size as unknown as NoteSizeService),
      overrideWith(NoteStructureService, structures as unknown as NoteStructureService),
      overrideWith(LinkReferenceIndex, links as unknown as LinkReferenceIndex),
      overrideWith(CreationDateIndex, created as unknown as CreationDateIndex),
    ],
  });
  return { harness, size, structures, links, created };
}

// A fortnightly journal bounded to a single month. Its intervals start 2026-01-05, 2026-01-19,
// 2026-02-02, …, and the offset-1 decoration marks each interval's first day on the day grid —
// a surface that also renders days the journal's timeline never covers.
const sprintDecoration = buildDecoration({
  mode: "or",
  conditions: [buildCondition("offset", { offset: 1 })],
  styles: [buildStyle("background")],
});

async function sprintDayCells(day: string): Promise<Map<string, unknown>> {
  const { harness } = await buildHarness({
    sprint: customJournal("sprint", "week", 2, "2026-01-05", {
      decorations: [sprintDecoration],
      timeline: { start: "2026-01-05" as AnchorString, end: { kind: "date", date: "2026-02-01" as AnchorString } },
    }),
  });
  return harness
    .resolve(DecorationEngine)
    .evaluateRange(
      [DayPeriod.containing(date(day))],
      [{ kind: "journal", journalName: "sprint", index: 0, decoration: sprintDecoration }],
    );
}

const NOTE_PATH = "journals/2026-05-25.md" as VaultPath;

function linkedAtLeast(atLeast: number): JournalDecoration {
  return buildDecoration({
    mode: "and",
    conditions: [buildCondition("linked", { atLeast })],
    styles: [buildStyle("background")],
  });
}

async function evaluateLinked(atLeast: number, count: number): Promise<Map<string, unknown>> {
  const decoration = linkedAtLeast(atLeast);
  const { harness, links } = await buildHarness({
    daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
  });
  links.setCount("daily", "2026-05-25", count);
  return harness
    .resolve(DecorationEngine)
    .evaluateRange(
      [DayPeriod.containing(date("2026-05-25"))],
      [{ kind: "journal", journalName: "daily", index: 0, decoration }],
    );
}

function createdAtLeast(atLeast: number): JournalDecoration {
  return buildDecoration({
    mode: "and",
    conditions: [buildCondition("created", { atLeast })],
    styles: [buildStyle("background")],
  });
}

async function evaluateDailyCreated(
  atLeast: number,
  seed: (created: FakeCreationDateIndex) => void,
): Promise<Map<string, unknown>> {
  const decoration = createdAtLeast(atLeast);
  const { harness, created } = await buildHarness({
    daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
  });
  seed(created);
  return harness
    .resolve(DecorationEngine)
    .evaluateRange(
      [DayPeriod.containing(date("2026-10-05"))],
      [{ kind: "journal", journalName: "daily", index: 0, decoration }],
    );
}

function taskItem(status: TaskStatus): TaskItem {
  return {
    provider: "test",
    key: `test:${status}`,
    path: NOTE_PATH,
    status,
    relations: ["containment"],
    capabilities: { movable: true, stampable: true, retargetable: false },
    display: { kind: "line", path: NOTE_PATH, line: 0, endLine: 0, parentLine: null, markdown: null },
    dates: {},
  };
}

const NOTELET_TASK_PATH = "journals/notelets/standup.md" as VaultPath;

function taskNote(path: VaultPath, status: TaskStatus, scheduled: string): TaskItem {
  return {
    provider: "note-property",
    key: `note-property:${path}`,
    path,
    status,
    relations: ["date"],
    capabilities: { movable: false, stampable: false, retargetable: true },
    display: { kind: "note", path, title: path },
    dates: { scheduled: scheduled as AnchorString },
  };
}

function taskItemAt(path: VaultPath, status: TaskStatus, line = 0): TaskItem {
  const item = taskItem(status);
  return {
    ...item,
    path,
    key: `${path}:${status}`,
    display: { kind: "line", path, line, endLine: line, parentLine: null, markdown: null },
  };
}

async function evaluateTaskCondition(
  questions: Partial<TaskQuestion> | Partial<TaskQuestion>[],
  options: {
    registerNote: boolean;
    items?: readonly TaskStatus[];
    noteletItems?: readonly TaskStatus[];
    // Task notes scheduled on the evaluated day, each its own note outside the journal.
    taskNotes?: readonly TaskStatus[];
    journalFilter?: TaskRule;
    structure?: NoteStructure;
    observe?: (structures: FakeNoteStructureService) => void;
  },
): Promise<Map<string, unknown>> {
  const decoration = buildDecoration({
    mode: "and",
    conditions: [questions].flat().map((q) => buildCondition("tasks", q)),
    styles: [buildStyle("background")],
  });
  const { harness, structures } = await buildHarness({
    daily: fixedJournal(
      "daily",
      { type: "day" },
      {
        decorations: [decoration],
        tasks: { providers: {}, filter: options.journalFilter ?? { mode: "and", conditions: [] }, move: noMove },
      },
    ),
  });
  const period = DayPeriod.containing(date("2026-05-25"));
  const index = harness.resolve(JournalsIndex);
  if (options.registerNote) {
    index.register({ journalName: "daily", anchor: period.anchor.toAnchor(), path: NOTE_PATH });
  }
  if (options.structure) structures.setStructure(NOTE_PATH, options.structure);
  options.observe?.(structures);
  if (options.items) {
    harness.resolve(TaskIndex).publish(
      "test",
      { path: NOTE_PATH },
      options.items.map((s) => taskItemAt(NOTE_PATH, s, options.structure ? 2 : 0)),
    );
  }
  if (options.noteletItems) {
    index.register({
      kind: "notelet",
      journalName: "daily",
      anchor: period.anchor.toAnchor(),
      path: NOTELET_TASK_PATH,
      typeName: "Standup",
      typeId: "nt_a" as TypeId,
    });
    harness.resolve(TaskIndex).publish(
      "test",
      { path: NOTELET_TASK_PATH },
      options.noteletItems.map((s) => taskItemAt(NOTELET_TASK_PATH, s)),
    );
  }
  const taskNotes = options.taskNotes ?? [];
  for (const [position, status] of taskNotes.entries()) {
    const path = `Tasks/task-${position}.md` as VaultPath;
    harness.resolve(TaskIndex).publish("note-property", { path }, [taskNote(path, status, "2026-05-25")]);
  }
  return harness
    .resolve(DecorationEngine)
    .evaluateRange([period], [{ kind: "journal", journalName: "daily", index: 0, decoration }]);
}

async function evaluateDaily(
  decoration: JournalDecoration,
  options: { registerNote: boolean; size?: NoteSize },
): Promise<Map<string, unknown>> {
  const { harness, size: sizes } = await buildHarness({
    daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
  });
  const period = DayPeriod.containing(date("2026-05-25"));
  if (options.registerNote) {
    harness
      .resolve(JournalsIndex)
      .register({ journalName: "daily", anchor: period.anchor.toAnchor(), path: NOTE_PATH });
  }
  if (options.size !== undefined) sizes.setSize(NOTE_PATH, options.size);
  return harness
    .resolve(DecorationEngine)
    .evaluateRange([period], [{ kind: "journal", journalName: "daily", index: 0, decoration }]);
}

function everyDay(overrides: Partial<JournalDecoration> = {}): JournalDecoration {
  return buildDecoration({
    mode: "or",
    conditions: [buildCondition("weekday", { weekdays: [0, 1, 2, 3, 4, 5, 6] })],
    styles: [buildStyle("background")],
    ...overrides,
  });
}

const goalMet = (routineId: string) => buildCondition("routine", { routineId, condition: "met" });
const paintAny = (conditions: JournalDecoration["conditions"]): JournalDecoration =>
  buildDecoration({ mode: "or", conditions, styles: [buildStyle("background")] });

describe("DecorationEngine", () => {
  describe("evaluateRange", () => {
    it("returns an empty map for empty inputs", async () => {
      const { harness } = await buildHarness();
      const engine = harness.resolve(DecorationEngine);
      expect(engine.evaluateRange([], [])).toEqual(new Map());
    });

    it("returns no entries when has-note condition is unmet (no journal entry seeded)", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("has-note")],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
      });
      const engine = harness.resolve(DecorationEngine);

      const period = DayPeriod.containing(date("2026-05-25"));
      const result = engine.evaluateRange([period], [{ kind: "journal", journalName: "daily", index: 0, decoration }]);

      expect(result.size).toBe(0);
    });

    it("contributes a matching decoration once when the same cell is listed several times", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [0, 1, 2, 3, 4, 5, 6] })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
      });
      const engine = harness.resolve(DecorationEngine);

      const period = DayPeriod.containing(date("2026-05-25"));
      const result = engine.evaluateRange(
        [period, DayPeriod.containing(date("2026-05-25")), period],
        [{ kind: "journal", journalName: "daily", index: 0, decoration }],
      );

      expect(result.get(cellKey(period.kind, period.anchor.toAnchor()))?.styles).toHaveLength(1);
    });

    it("returns no entries when period kind mismatches journal write-type", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness({
        weekly: fixedJournal("weekly", { type: "week" }, { decorations: [decoration] }),
      });
      const engine = harness.resolve(DecorationEngine);

      const dayPeriod = DayPeriod.containing(date("2026-05-25"));
      const result = engine.evaluateRange(
        [dayPeriod],
        [{ kind: "journal", journalName: "weekly", index: 0, decoration }],
      );

      expect(result.size).toBe(0);
    });

    it("keeps day and week decorations in separate cells when their anchors coincide", async () => {
      const dayDeco = buildDecoration({
        mode: "or",
        conditions: [buildCondition("date", { day: -1, month: -1, year: null })],
        styles: [buildStyle("corner", { placement: "top-left" })],
      });
      const weekDeco = buildDecoration({
        mode: "or",
        conditions: [buildCondition("date", { day: -1, month: -1, year: null })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [dayDeco] }),
        weekly: fixedJournal("weekly", { type: "week" }, { decorations: [weekDeco] }),
      });
      const engine = harness.resolve(DecorationEngine);

      const weekPeriod = WeekPeriod.containing(date("2026-05-25"));
      const dayPeriod = DayPeriod.containing(date(weekPeriod.anchor.toAnchor()));
      // Precondition: a week's anchor coincides with one day cell's anchor.
      expect(dayPeriod.anchor.toAnchor()).toBe(weekPeriod.anchor.toAnchor());

      const result = engine.evaluateRange(
        [dayPeriod, weekPeriod],
        [
          { kind: "journal", journalName: "daily", index: 0, decoration: dayDeco },
          { kind: "journal", journalName: "weekly", index: 0, decoration: weekDeco },
        ],
      );

      expect(result.size).toBe(2);
    });

    // The two weekday-against-a-week checks below pin engine behavior that the UI cannot
    // produce: the condition editor offers date/weekday only for day journals, and the write
    // type is fixed once a journal exists. They guard the anchor the engine evaluates against,
    // not a supported configuration.
    it("matches a weekday condition naming the week's first day", async () => {
      // A week period evaluates weekday conditions against its anchor, which is its first day
      // (Monday under the ISO test calendar) — not the representative day {{date}} renders.
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness({
        weekly: fixedJournal("weekly", { type: "week" }, { decorations: [decoration] }),
      });
      const engine = harness.resolve(DecorationEngine);

      const weekPeriod = WeekPeriod.containing(date("2026-05-25"));
      const result = engine.evaluateRange(
        [weekPeriod],
        [{ kind: "journal", journalName: "weekly", index: 0, decoration }],
      );

      expect(result.size).toBe(1);
    });

    it("does not match a weekday condition naming the week's representative day", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [4] })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness({
        weekly: fixedJournal("weekly", { type: "week" }, { decorations: [decoration] }),
      });
      const engine = harness.resolve(DecorationEngine);

      const weekPeriod = WeekPeriod.containing(date("2026-05-25"));
      const result = engine.evaluateRange(
        [weekPeriod],
        [{ kind: "journal", journalName: "weekly", index: 0, decoration }],
      );

      expect(result.size).toBe(0);
    });

    it("returns no entries when conditions list is empty", async () => {
      const decoration = buildDecoration({ styles: [buildStyle("background")] });
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
      });
      const engine = harness.resolve(DecorationEngine);

      const period = DayPeriod.containing(date("2026-05-25"));
      const result = engine.evaluateRange([period], [{ kind: "journal", journalName: "daily", index: 0, decoration }]);

      expect(result.size).toBe(0);
    });

    it("paints a day cell from a calendar decoration", async () => {
      const decoration = buildCalendarDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness();
      const engine = harness.resolve(DecorationEngine);

      // 2026-05-25 is a Monday.
      const period = DayPeriod.containing(date("2026-05-25"));
      const result = engine.evaluateRange(
        [period],
        [{ kind: "calendar", owner: { kind: "global" }, index: 0, decoration }],
      );

      expect(result.get(cellKey("day", period.anchor.toAnchor()))?.styles).toEqual(decoration.styles);
    });

    it("leaves a week cell untouched for a calendar decoration", async () => {
      const decoration = buildCalendarDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness();
      const engine = harness.resolve(DecorationEngine);

      const period = WeekPeriod.containing(date("2026-05-25"));
      const result = engine.evaluateRange(
        [period],
        [{ kind: "calendar", owner: { kind: "global" }, index: 0, decoration }],
      );

      expect(result.size).toBe(0);
    });

    describe("timeline bounds", () => {
      it("paints an interval's first day inside the timeline", async () => {
        const result = await sprintDayCells("2026-01-19");
        expect(result.size).toBe(1);
      });

      it("leaves an interval's first day past the timeline end undecorated", async () => {
        const result = await sprintDayCells("2026-02-02");
        expect(result.size).toBe(0);
      });

      it("leaves an interval's first day before the timeline start undecorated", async () => {
        const result = await sprintDayCells("2025-12-22");
        expect(result.size).toBe(0);
      });
    });

    describe("custom interval data at an offset", () => {
      const anchor = "2026-01-05" as AnchorString;
      const path = "sprint/Planning.md" as VaultPath;

      it.each(["or", "and"] as const)("combines offset and interval note presence with %s", async (mode) => {
        const decoration = buildDecoration({
          mode,
          conditions: [buildCondition("offset", { offset: 2 }), buildCondition("has-note")],
          styles: [buildStyle("background")],
        });
        const { harness } = await buildHarness({
          sprint: customJournal("sprint", "week", 2, anchor, { decorations: [decoration] }),
        });
        harness.host.putFile(path);
        harness.resolve(JournalsIndex).register({ journalName: "sprint", anchor, path });
        const days = Array.from({ length: 15 }, (_, i) =>
          DayPeriod.containing(date(`2026-01-${String(i + 5).padStart(2, "0")}`)),
        );

        const result = harness
          .resolve(DecorationEngine)
          .evaluateRange(days, [{ kind: "journal", journalName: "sprint", index: 0, decoration }]);

        expect([...result.keys()]).toEqual(
          mode === "or" ? days.slice(0, 14).map((day) => cellKey(day.kind, day.anchor.toAnchor())) : ["day:2026-01-06"],
        );
      });

      it.each([
        buildCondition("title", { value: "Planning" }),
        buildCondition("tag", { value: "work" }),
        buildCondition("property", { name: "ready", valueType: "checkbox", condition: "is-true" }),
        buildCondition("has-note"),
        buildCondition("note-size", { condition: "gt", value: 100 }),
        buildCondition("has-notelet", { typeIds: ["nt_a"] }),
        buildCondition("routine", { routineId: "mood-id" }),
        buildCondition("tasks", { status: "open", source: "note" }),
        buildCondition("tasks", { status: "open", source: "notelets" }),
      ])("reads $type from the interval on its second day", async (condition) => {
        const decoration = buildDecoration({
          mode: "and",
          conditions: [buildCondition("offset", { offset: 2 }), condition],
          styles: [buildStyle("background")],
        });
        const { harness, size } = await buildHarness({
          sprint: customJournal("sprint", "week", 2, anchor, { decorations: [decoration], routines: [buildRating()] }),
        });
        harness.host.putFile(path, "", { tags: ["work"], ready: true, mood: 4 });
        const index = harness.resolve(JournalsIndex);
        index.register({ journalName: "sprint", anchor, path });
        index.register({
          kind: "notelet",
          journalName: "sprint",
          anchor,
          path: NOTELET_TASK_PATH,
          typeName: "Standup",
          typeId: "nt_a" as TypeId,
        });
        size.setSize(path, { words: 150, characters: 900 });
        for (const source of [path, NOTELET_TASK_PATH]) {
          harness.resolve(TaskIndex).publish("test", { path: source }, [taskItemAt(source, "todo")]);
        }

        const periods = ["2026-01-05", "2026-01-06", "2026-01-20"].map((day) => DayPeriod.containing(date(day)));
        const result = harness
          .resolve(DecorationEngine)
          .evaluateRange(periods, [{ kind: "journal", journalName: "sprint", index: 0, decoration }]);

        expect([...result.keys()]).toEqual(["day:2026-01-06"]);
      });

      it("keeps date conditions on the displayed last day of an extended interval", async () => {
        const decoration = buildDecoration({
          mode: "and",
          conditions: [
            buildCondition("offset", { offset: -1 }),
            buildCondition("date", { day: 22, month: 0, year: 2026 }),
            buildCondition("weekday", { weekdays: [4] }),
            buildCondition("has-note"),
          ],
          styles: [buildStyle("background")],
        });
        const { harness } = await buildHarness({
          sprint: customJournal("sprint", "week", 2, anchor, { decorations: [decoration] }),
        });
        harness.host.putFile(path);
        harness.resolve(JournalsIndex).register({
          journalName: "sprint",
          anchor,
          path,
          endDate: "2026-01-22" as AnchorString,
        });
        const result = harness.resolve(DecorationEngine).evaluateRange(
          ["2026-01-18", "2026-01-22", "2026-01-23"].map((day) => DayPeriod.containing(date(day))),
          [{ kind: "journal", journalName: "sprint", index: 0, decoration }],
        );

        expect([...result.keys()]).toEqual(["day:2026-01-22"]);
      });

      it.each([
        ["2026-01-04", false],
        ["2026-01-05", true],
        ["2026-01-06", true],
        ["2026-01-18", true],
        ["2026-01-19", false],
        ["2026-01-20", false],
      ])("checks a dated task on %s against the whole interval", async (scheduled, matches) => {
        const decoration = buildDecoration({
          mode: "and",
          conditions: [buildCondition("offset", { offset: 3 }), buildCondition("tasks", { status: "open" })],
          styles: [buildStyle("background")],
        });
        const { harness } = await buildHarness({
          sprint: customJournal("sprint", "week", 2, anchor, { decorations: [decoration] }),
        });
        const taskPath = "Tasks/Ship.md" as VaultPath;
        harness
          .resolve(TaskIndex)
          .publish("note-property", { path: taskPath }, [taskNote(taskPath, "todo", scheduled)]);

        const result = harness
          .resolve(DecorationEngine)
          .evaluateRange(
            [DayPeriod.containing(date("2026-01-07"))],
            [{ kind: "journal", journalName: "sprint", index: 0, decoration }],
          );

        expect(result.has("day:2026-01-07")).toBe(matches);
      });
    });

    describe("has-note missing", () => {
      const missing = buildDecoration({
        mode: "and",
        conditions: [buildCondition("has-note", { presence: "missing" })],
        styles: [buildStyle("background")],
      });

      async function evaluateMissing(options: {
        registerNote: boolean;
        ready: boolean;
      }): Promise<Map<string, unknown>> {
        const { harness } = await buildHarness({
          daily: fixedJournal("daily", { type: "day" }, { decorations: [missing] }),
        });
        const index = harness.resolve(JournalsIndex);
        if (options.registerNote) {
          index.register({ journalName: "daily", anchor: "2026-05-25" as AnchorString, path: NOTE_PATH });
          harness.host.putFile(NOTE_PATH);
        }
        if (options.ready) index.markReady();
        return harness
          .resolve(DecorationEngine)
          .evaluateRange(
            [DayPeriod.containing(date("2026-05-25"))],
            [{ kind: "journal", journalName: "daily", index: 0, decoration: missing }],
          );
      }

      it("missing marks a period with no note", async () => {
        const result = await evaluateMissing({ registerNote: false, ready: true });
        expect(result.size).toBe(1);
      });

      it("missing does not mark a period with a note", async () => {
        const result = await evaluateMissing({ registerNote: true, ready: true });
        expect(result.size).toBe(0);
      });

      it("missing marks nothing before the journals index is ready", async () => {
        const result = await evaluateMissing({ registerNote: false, ready: false });
        expect(result.size).toBe(0);
      });
    });

    describe("linked conditions", () => {
      it("linked marks a period linked from enough notes", async () => {
        const result = await evaluateLinked(2, 2);
        expect(result.size).toBe(1);
      });

      it("linked does not mark a period linked from fewer notes", async () => {
        const result = await evaluateLinked(3, 2);
        expect(result.size).toBe(0);
      });

      it("linked and missing together mark only the empty linked date", async () => {
        const decoration = buildDecoration({
          mode: "and",
          conditions: [buildCondition("linked"), buildCondition("has-note", { presence: "missing" })],
          styles: [buildStyle("background")],
        });
        const { harness, links } = await buildHarness({
          daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
        });
        links.setCount("daily", "2026-05-25", 1);
        links.setCount("daily", "2026-05-26", 1);
        const index = harness.resolve(JournalsIndex);
        index.register({ journalName: "daily", anchor: "2026-05-25" as AnchorString, path: NOTE_PATH });
        harness.host.putFile(NOTE_PATH);
        index.markReady();
        const withNote = DayPeriod.containing(date("2026-05-25"));
        const empty = DayPeriod.containing(date("2026-05-26"));

        const result = harness
          .resolve(DecorationEngine)
          .evaluateRange([withNote, empty], [{ kind: "journal", journalName: "daily", index: 0, decoration }]);

        expect([...result.keys()]).toEqual([cellKey("day", "2026-05-26" as AnchorString)]);
      });

      it("linked on a custom journal uses the interval anchor", async () => {
        const decoration = linkedAtLeast(1);
        const { harness, links } = await buildHarness({
          sprint: customJournal("sprint", "week", 2, "2026-01-05", { decorations: [decoration] }),
        });
        links.setCount("sprint", "2026-01-05", 1);
        const days = ["2026-01-05", "2026-01-12", "2026-01-18", "2026-01-19"];

        const result = harness.resolve(DecorationEngine).evaluateRange(
          days.map((day) => DayPeriod.containing(date(day))),
          [{ kind: "journal", journalName: "sprint", index: 0, decoration }],
        );

        expect([...result.keys()]).toEqual(
          ["2026-01-05", "2026-01-12", "2026-01-18"].map((day) => cellKey("day", day as AnchorString)),
        );
      });
    });

    describe("created conditions", () => {
      it("created marks a day with a note created on it", async () => {
        const result = await evaluateDailyCreated(1, (c) => c.add("inbox/idea.md", "2026-10-05"));
        expect(result.size).toBe(1);
      });

      it("created does not mark a day with fewer created notes than asked", async () => {
        const result = await evaluateDailyCreated(2, (c) => c.add("inbox/idea.md", "2026-10-05"));
        expect(result.size).toBe(0);
      });

      it("created ignores a note created on another day", async () => {
        const result = await evaluateDailyCreated(1, (c) => c.add("inbox/idea.md", "2026-10-06"));
        expect(result.size).toBe(0);
      });

      it("created counts a notelet", async () => {
        const result = await evaluateDailyCreated(1, (c) => c.add("daily/2026-10-05.standup.md", "2026-10-05"));
        expect(result.size).toBe(1);
      });

      it("created does not count a period note", async () => {
        const result = await evaluateDailyCreated(1, (c) =>
          c.add("daily/2026-10-05.md", "2026-10-05", { periodNote: true }),
        );
        expect(result.size).toBe(0);
      });

      it("created marks nothing before the creation-date index is ready", async () => {
        const result = await evaluateDailyCreated(1, (c) => {
          c.add("inbox/idea.md", "2026-10-05");
          c.setReady(false);
        });
        expect(result.size).toBe(0);
      });

      it("created on a weekly journal counts a note created mid-week", async () => {
        const decoration = createdAtLeast(1);
        const { harness, created } = await buildHarness({
          weekly: fixedJournal("weekly", { type: "week" }, { decorations: [decoration] }),
        });
        created.add("inbox/idea.md", "2026-10-07");
        const week = WeekPeriod.containing(date("2026-10-07"));

        const result = harness
          .resolve(DecorationEngine)
          .evaluateRange([week], [{ kind: "journal", journalName: "weekly", index: 0, decoration }]);

        expect(result.size).toBe(1);
      });

      // The interval's default end is 2026-10-14; only the stored end reaches the note on 10-18.
      it("created on a custom journal counts up to an interval's stored end", async () => {
        const decoration = createdAtLeast(1);
        const { harness, created } = await buildHarness({
          sprint: customJournal("sprint", "week", 2, "2026-10-01", { decorations: [decoration] }),
        });
        created.add("inbox/idea.md", "2026-10-18");
        const index = harness.resolve(JournalsIndex);
        index.register({
          journalName: "sprint",
          anchor: "2026-10-01" as AnchorString,
          path: "sprint/2026-10-01.md" as VaultPath,
          endDate: "2026-10-20" as AnchorString,
        });
        index.markReady();

        const result = harness
          .resolve(DecorationEngine)
          .evaluateRange(
            [DayPeriod.containing(date("2026-10-01"))],
            [{ kind: "journal", journalName: "sprint", index: 0, decoration }],
          );

        expect(result.size).toBe(1);
      });
    });

    // A custom journal's note is indexed at its interval's start, while the day grid hands the engine
    // each day — has-note has to answer for the interval that owns the day, as linked does.
    describe("has-note on a custom journal's day grid", () => {
      const SPRINT_NOTE = "sprint/2026-01-05.md" as VaultPath;

      async function evaluateSprintLastDays(
        conditions: JournalDecoration["conditions"],
      ): Promise<Map<string, unknown>> {
        const decoration = buildDecoration({ mode: "and", conditions, styles: [buildStyle("background")] });
        const { harness, links } = await buildHarness({
          sprint: customJournal("sprint", "week", 2, "2026-01-05", { decorations: [decoration] }),
        });
        links.setCount("sprint", "2026-01-05", 1);
        links.setCount("sprint", "2026-01-19", 1);
        const index = harness.resolve(JournalsIndex);
        index.register({ journalName: "sprint", anchor: "2026-01-05" as AnchorString, path: SPRINT_NOTE });
        harness.host.putFile(SPRINT_NOTE);
        index.markReady();
        return harness.resolve(DecorationEngine).evaluateRange(
          ["2026-01-18", "2026-02-01"].map((day) => DayPeriod.containing(date(day))),
          [{ kind: "journal", journalName: "sprint", index: 0, decoration }],
        );
      }

      it("missing marks only the last day of a linked interval with no note", async () => {
        const result = await evaluateSprintLastDays([
          buildCondition("offset", { offset: -1 }),
          buildCondition("linked"),
          buildCondition("has-note", { presence: "missing" }),
        ]);
        expect([...result.keys()]).toEqual([cellKey("day", "2026-02-01" as AnchorString)]);
      });

      it("exists marks the last day of an interval with a note", async () => {
        const result = await evaluateSprintLastDays([
          buildCondition("offset", { offset: -1 }),
          buildCondition("has-note", { presence: "exists" }),
        ]);
        expect([...result.keys()]).toEqual([cellKey("day", "2026-01-18" as AnchorString)]);
      });
    });

    describe("note-size conditions", () => {
      const lessThan100 = buildDecoration({
        mode: "and",
        conditions: [buildCondition("note-size", { condition: "lt", value: 100 })],
        styles: [buildStyle("background")],
      });

      it("does not match a period with no note", async () => {
        const result = await evaluateDaily(lessThan100, { registerNote: false });
        expect(result.size).toBe(0);
      });

      it("does not match a note whose size has not been read yet", async () => {
        const result = await evaluateDaily(lessThan100, { registerNote: true });
        expect(result.size).toBe(0);
      });

      it("matches once the size is known", async () => {
        const result = await evaluateDaily(lessThan100, {
          registerNote: true,
          size: { words: 40, characters: 220 },
        });
        expect(result.size).toBe(1);
      });

      it("does not match when the size is over the threshold", async () => {
        const result = await evaluateDaily(lessThan100, {
          registerNote: true,
          size: { words: 400, characters: 2200 },
        });
        expect(result.size).toBe(0);
      });
    });

    describe("has-notelet conditions", () => {
      const NOTELET_PATH = "journals/2026-05-25.standup.md" as VaultPath;

      async function evaluateNotelet(
        typeIds: string[],
        options: { registerNotelet: string | null; registerNote?: boolean; noteletAnchor?: string },
      ): Promise<Map<string, unknown>> {
        const decoration = buildDecoration({
          mode: "and",
          conditions: [buildCondition("has-notelet", { typeIds })],
          styles: [buildStyle("background")],
        });
        const { harness } = await buildHarness({
          daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
        });
        const period = DayPeriod.containing(date("2026-05-25"));
        const index = harness.resolve(JournalsIndex);
        if (options.registerNote === true) {
          index.register({ journalName: "daily", anchor: period.anchor.toAnchor(), path: NOTE_PATH });
        }
        if (options.registerNotelet !== null) {
          index.register({
            kind: "notelet",
            journalName: "daily",
            anchor: (options.noteletAnchor ?? "2026-05-25") as AnchorString,
            path: NOTELET_PATH,
            typeName: "Standup",
            typeId: options.registerNotelet as TypeId,
          });
        }
        return harness
          .resolve(DecorationEngine)
          .evaluateRange([period], [{ kind: "journal", journalName: "daily", index: 0, decoration }]);
      }

      it("matches has-notelet when the period holds a notelet", async () => {
        const result = await evaluateNotelet([], { registerNotelet: "nt_a" });
        expect(result.size).toBe(1);
      });

      it("does not match has-notelet when the period holds only a period note", async () => {
        const result = await evaluateNotelet([], { registerNotelet: null, registerNote: true });
        expect(result.size).toBe(0);
      });

      it("does not match has-notelet when the notelet sits on another period", async () => {
        const result = await evaluateNotelet([], { registerNotelet: "nt_a", noteletAnchor: "2026-05-26" });
        expect(result.size).toBe(0);
      });

      it("matches has-notelet only for the configured type id", async () => {
        const matching = await evaluateNotelet(["nt_a"], { registerNotelet: "nt_a" });
        const other = await evaluateNotelet(["nt_zzz"], { registerNotelet: "nt_a" });
        expect(matching.size).toBe(1);
        expect(other.size).toBe(0);
      });
    });

    describe("notelet scope on tag and property", () => {
      const NOTE = "journals/2026-05-25.md" as VaultPath;
      const MEETING = "journals/2026-05-25.meeting.md" as VaultPath;
      const RETRO = "journals/2026-05-25.retro.md" as VaultPath;
      const ORPHAN = "journals/2026-05-25.orphan.md" as VaultPath;

      interface Seed {
        note?: string[] | null;
        meeting?: string[];
        retro?: string[];
        orphan?: string[];
      }

      async function evaluateScoped(
        condition: Parameters<typeof buildCondition<"tag">>[1] | Parameters<typeof buildCondition<"property">>[1],
        kind: "tag" | "property",
        seed: Seed,
      ): Promise<Map<string, unknown>> {
        const metadata = new FakeNoteMetadataService();
        const decoration = buildDecoration({
          mode: "and",
          conditions: [kind === "tag" ? buildCondition("tag", condition) : buildCondition("property", condition)],
          styles: [buildStyle("background")],
        });
        const harness = await testContainer({
          modules: [
            journalsCoreModule,
            shelvesCoreModule,
            decorationsModule,
            decorationsSettingsCoreModule,
            tasksCoreModule,
          ],
          data: {
            journals: { daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }) },
            shelves: {},
            decorations: { decorations: [] },
          },
          overrides: [overrideWith(NoteMetadataService, metadata as unknown as NoteMetadataService)],
        });
        const period = DayPeriod.containing(date("2026-05-25"));
        const anchor = period.anchor.toAnchor();
        const index = harness.resolve(JournalsIndex);
        if (seed.note !== undefined) {
          index.register({ journalName: "daily", anchor, path: NOTE });
          if (seed.note !== null) metadata.setMetadata(NOTE, noteMeta(seed.note));
        }
        const notelets: [VaultPath, string, TypeId | null, string[] | undefined][] = [
          [MEETING, "Meeting", "nt_a" as TypeId, seed.meeting],
          [RETRO, "Retro", "nt_b" as TypeId, seed.retro],
          [ORPHAN, "Gone", null, seed.orphan],
        ];
        for (const [path, typeName, typeId, tags] of notelets) {
          if (tags === undefined) continue;
          index.register({ kind: "notelet", journalName: "daily", anchor, path, typeName, typeId });
          metadata.setMetadata(path, noteMeta(tags));
        }
        return harness
          .resolve(DecorationEngine)
          .evaluateRange([period], [{ kind: "journal", journalName: "daily", index: 0, decoration }]);
      }

      const base: Seed = { note: [], meeting: ["#decision"], retro: [] };

      it("source note ignores notelets", async () => {
        const result = await evaluateScoped(tagCondition({ source: "note" }), "tag", base);
        expect(result.size).toBe(0);
      });

      it("source notelets, any, matches when one notelet is tagged", async () => {
        const result = await evaluateScoped(tagCondition({ source: "notelets" }), "tag", base);
        expect(result.size).toBe(1);
      });

      it("source notelets, all, fails when another type's notelet is not", async () => {
        const result = await evaluateScoped(tagCondition({ source: "notelets", quantifier: "all" }), "tag", base);
        expect(result.size).toBe(0);
      });

      it("source notelets, all, typeIds [nt_a] matches the Meeting alone", async () => {
        const result = await evaluateScoped(
          tagCondition({ source: "notelets", quantifier: "all", typeIds: ["nt_a"] }),
          "tag",
          base,
        );
        expect(result.size).toBe(1);
      });

      it("source notelets, none, typeIds [nt_b] matches", async () => {
        const result = await evaluateScoped(
          tagCondition({ source: "notelets", quantifier: "none", typeIds: ["nt_b"] }),
          "tag",
          base,
        );
        expect(result.size).toBe(1);
      });

      it("source both, any, matches on the period note alone", async () => {
        const result = await evaluateScoped(tagCondition({ source: "both" }), "tag", {
          note: ["#decision"],
          meeting: [],
          retro: [],
        });
        expect(result.size).toBe(1);
      });

      it("source both, any, matches when only a notelet carries the tag", async () => {
        const result = await evaluateScoped(tagCondition({ source: "both" }), "tag", {
          note: [],
          meeting: ["#decision"],
          retro: [],
        });
        expect(result.size).toBe(1);
      });

      it("source both, all, fails when the period note matches but a notelet does not", async () => {
        const result = await evaluateScoped(tagCondition({ source: "both", quantifier: "all" }), "tag", {
          note: ["#decision"],
          meeting: ["#decision"],
          retro: [],
        });
        expect(result.size).toBe(0);
      });

      it("an orphaned notelet is excluded by a typed scope and included by any type", async () => {
        const seed: Seed = { note: [], retro: [], orphan: ["#decision"] };
        const typed = await evaluateScoped(tagCondition({ source: "notelets", typeIds: ["nt_a"] }), "tag", seed);
        const any = await evaluateScoped(tagCondition({ source: "notelets" }), "tag", seed);
        expect(typed.size).toBe(0);
        expect(any.size).toBe(1);
      });

      it("a period note without cached metadata is not in scope for none", async () => {
        const result = await evaluateScoped(tagCondition({ source: "note", quantifier: "none" }), "tag", {
          note: null,
        });
        expect(result.size).toBe(0);
      });

      it("existing note-only property neq still matches a note lacking the property", async () => {
        const result = await evaluateScoped(
          { name: "mood", valueType: "text", condition: "neq", value: "x" },
          "property",
          { note: [] },
        );
        expect(result.size).toBe(1);
      });
    });

    describe("tasks condition", () => {
      it("does not match any open when there is no note", async () => {
        const result = await evaluateTaskCondition({ status: "open" }, { registerNote: false });
        expect(result.size).toBe(0);
      });

      it("matches any open when the index carries an open item for the note", async () => {
        const result = await evaluateTaskCondition({ status: "open" }, { registerNote: true, items: ["todo"] });
        expect(result.size).toBe(1);
      });

      it("does not match any open when every item is done", async () => {
        const result = await evaluateTaskCondition({ status: "open" }, { registerNote: true, items: ["done"] });
        expect(result.size).toBe(0);
      });

      it("does not match all done when the note has no items in the index", async () => {
        const result = await evaluateTaskCondition(
          { quantifier: "all", status: "done" },
          { registerNote: true, items: [] },
        );
        expect(result.size).toBe(0);
      });

      it("matches all done when every item is done", async () => {
        const result = await evaluateTaskCondition(
          { quantifier: "all", status: "done" },
          { registerNote: true, items: ["done", "cancelled"] },
        );
        expect(result.size).toBe(1);
      });

      it("does not match all done when an item is only in progress", async () => {
        const result = await evaluateTaskCondition(
          { quantifier: "all", status: "done" },
          { registerNote: true, items: ["in-progress"] },
        );
        expect(result.size).toBe(0);
      });

      it("leaves a day with no note undecorated for none open", async () => {
        const result = await evaluateTaskCondition({ quantifier: "none", status: "open" }, { registerNote: false });
        expect(result.size).toBe(0);
      });

      it("decorates a day with no note when an open task note is scheduled on it", async () => {
        const result = await evaluateTaskCondition({ status: "open" }, { registerNote: false, taskNotes: ["todo"] });
        expect(result.size).toBe(1);
      });

      it("decorates none open on a day with no note when only a done task note is scheduled on it", async () => {
        const result = await evaluateTaskCondition(
          { quantifier: "none", status: "open" },
          { registerNote: false, taskNotes: ["done"] },
        );
        expect(result.size).toBe(1);
      });

      it("does not decorate a task note by a date the question does not name", async () => {
        const result = await evaluateTaskCondition(
          { status: "open", date: "due" },
          { registerNote: false, taskNotes: ["todo"] },
        );
        expect(result.size).toBe(0);
      });

      it("decorates the week holding a task note's date, not only the day it opens on", async () => {
        const decoration = buildDecoration({
          mode: "and",
          conditions: [buildCondition("tasks", { status: "open" })],
          styles: [buildStyle("background")],
        });
        const { harness } = await buildHarness({
          weekly: fixedJournal("weekly", { type: "week" }, { decorations: [decoration] }),
        });
        const path = "Tasks/midweek.md" as VaultPath;
        const week = WeekPeriod.containing(date("2026-05-27"));
        expect(week.start.toAnchor()).not.toBe("2026-05-27");
        harness.resolve(TaskIndex).publish("note-property", { path }, [taskNote(path, "todo", "2026-05-27")]);
        const result = harness
          .resolve(DecorationEngine)
          .evaluateRange([week], [{ kind: "journal", journalName: "weekly", index: 0, decoration }]);
        expect(result.size).toBe(1);
      });

      it("decorates a day holding only a notelet with an open item when the source is both", async () => {
        const result = await evaluateTaskCondition(
          { status: "listing", source: "both" },
          { registerNote: false, noteletItems: ["todo"] },
        );
        expect(result.size).toBe(1);
      });

      it("ignores a notelet's items when the source is the note alone", async () => {
        const result = await evaluateTaskCondition(
          { status: "listing", source: "note" },
          { registerNote: true, items: [], noteletItems: ["todo"] },
        );
        expect(result.size).toBe(0);
      });

      it("applies the journal's task filter to the listing status", async () => {
        const result = await evaluateTaskCondition(
          { status: "listing" },
          {
            registerNote: true,
            items: ["todo"],
            journalFilter: {
              mode: "and",
              conditions: [{ type: "status", condition: "is", statuses: ["done"] }],
            },
          },
        );
        expect(result.size).toBe(0);
      });

      describe("heading filter on the journal", () => {
        const underWork: NoteStructure = {
          listItems: [{ marker: " ", line: 2, endLine: 2, parent: null }],
          tags: [],
          headings: [{ heading: "Work", level: 1, line: 0 }],
          frontmatterTags: [],
        };
        const excludeWork: TaskRule = {
          mode: "and",
          conditions: [{ type: "heading", condition: "not-under", headings: ["Work"] }],
        };

        it("leaves the day undecorated when the only open item sits under an excluded heading", async () => {
          const result = await evaluateTaskCondition(
            { status: "open" },
            { registerNote: true, items: ["todo"], structure: underWork, journalFilter: excludeWork },
          );
          expect(result.size).toBe(0);
        });

        it("decorates the day when the same item sits under an admitted heading", async () => {
          const result = await evaluateTaskCondition(
            { status: "open" },
            {
              registerNote: true,
              items: ["todo"],
              structure: { ...underWork, headings: [{ heading: "Home", level: 1, line: 0 }] },
              journalFilter: excludeWork,
            },
          );
          expect(result.size).toBe(1);
        });
      });

      it("never reads the note's structure for a question with no heading or tag condition", async () => {
        const reads: string[] = [];
        await evaluateTaskCondition(
          { status: "open" },
          {
            registerNote: true,
            items: ["todo"],
            observe: (structures) => {
              const original = structures.get.bind(structures);
              vi.spyOn(structures, "get").mockImplementation((path) => {
                reads.push(path);
                return original(path);
              });
            },
          },
        );
        expect(reads).toEqual([]);
      });

      it("reads the note's structure once for two conditions on the same cell", async () => {
        const reads: string[] = [];
        const heading: TaskCondition = { type: "heading", condition: "under", headings: ["Home"] };
        await evaluateTaskCondition(
          [
            { status: "open", filter: { mode: "and", conditions: [heading] } },
            { quantifier: "none", status: "done", filter: { mode: "and", conditions: [heading] } },
          ],
          {
            registerNote: true,
            items: ["todo"],
            observe: (structures) => {
              const original = structures.get.bind(structures);
              vi.spyOn(structures, "get").mockImplementation((path) => {
                reads.push(path);
                return original(path);
              });
            },
          },
        );
        expect(reads).toEqual([NOTE_PATH]);
      });

      it("evaluates two tasks conditions independently", async () => {
        const both = await evaluateTaskCondition(
          [
            { quantifier: "any", status: "open" },
            { quantifier: "none", status: "done" },
          ],
          { registerNote: true, items: ["todo"] },
        );
        const second = await evaluateTaskCondition(
          [
            { quantifier: "any", status: "open" },
            { quantifier: "none", status: "done" },
          ],
          { registerNote: true, items: ["todo", "done"] },
        );
        expect(both.size).toBe(1);
        expect(second.size).toBe(0);
      });
    });

    it("never reads note metadata for a calendar decoration", async () => {
      const decoration = buildCalendarDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness();
      const metadata = harness.resolve(NoteMetadataService);
      const spy = vi.spyOn(metadata, "get");
      const engine = harness.resolve(DecorationEngine);

      engine.evaluateRange(
        [DayPeriod.containing(date("2026-05-25"))],
        [{ kind: "calendar", owner: { kind: "global" }, index: 0, decoration }],
      );

      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe("explainRange", () => {
    it("labels a contribution with the decoration that produced it", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
      });
      const engine = harness.resolve(DecorationEngine);

      // 2026-05-25 is a Monday.
      const period = DayPeriod.containing(date("2026-05-25"));
      const result = engine.explainRange([period], [{ kind: "journal", journalName: "daily", index: 0, decoration }]);

      expect(result.get(cellKey("day", period.anchor.toAnchor()))).toEqual([
        { source: { owner: { kind: "journal", journalName: "daily" }, index: 0 }, style: decoration.styles[0] },
      ]);
    });

    it("returns contributions in cascade order", async () => {
      const calendarDecoration = buildCalendarDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("background")],
      });
      const journalDecoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [buildStyle("corner", { placement: "top-left" })],
      });
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [journalDecoration] }),
      });
      const engine = harness.resolve(DecorationEngine);

      // 2026-05-25 is a Monday.
      const period = DayPeriod.containing(date("2026-05-25"));
      const result = engine.explainRange(
        [period],
        [
          { kind: "calendar", owner: { kind: "global" }, index: 0, decoration: calendarDecoration },
          { kind: "journal", journalName: "daily", index: 0, decoration: journalDecoration },
        ],
      );

      const contributions = result.get(cellKey("day", period.anchor.toAnchor()));
      expect(contributions?.map((contribution) => contribution.source.owner.kind)).toEqual(["global", "journal"]);
    });

    it("returns no entry for a period nothing matched", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [2] })],
        styles: [buildStyle("background")],
      });
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
      });
      const engine = harness.resolve(DecorationEngine);

      // 2026-05-25 is a Monday, so a Tuesday-only weekday condition never matches.
      const period = DayPeriod.containing(date("2026-05-25"));
      const result = engine.explainRange([period], [{ kind: "journal", journalName: "daily", index: 0, decoration }]);

      expect(result.has(cellKey("day", period.anchor.toAnchor()))).toBe(false);
    });

    it("omits a decoration that matches with no styles", async () => {
      const decoration = buildDecoration({
        mode: "or",
        conditions: [buildCondition("weekday", { weekdays: [1] })],
        styles: [],
      });
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration] }),
      });
      const engine = harness.resolve(DecorationEngine);

      // 2026-05-25 is a Monday, so the condition matches; the decoration still contributes nothing.
      const period = DayPeriod.containing(date("2026-05-25"));
      const result = engine.explainRange([period], [{ kind: "journal", journalName: "daily", index: 0, decoration }]);

      expect(result.has(cellKey("day", period.anchor.toAnchor()))).toBe(false);
    });
  });

  describe("evaluateRange names", () => {
    const monday = DayPeriod.containing(date("2026-05-25"));
    const key = cellKey("day", monday.anchor.toAnchor());

    async function namesFor(decorations: readonly JournalDecoration[]): Promise<unknown> {
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [...decorations] }),
      });
      return harness
        .resolve(DecorationEngine)
        .evaluateRange(
          [monday],
          decorations.map((decoration, index) => ({ kind: "journal", journalName: "daily", index, decoration })),
        )
        .get(key);
    }

    it("carries a matching decoration's name beside its styles", async () => {
      const decoration = everyDay({ name: "Anna" });
      expect(await namesFor([decoration])).toEqual({ styles: decoration.styles, names: ["Anna"] });
    });

    it("lists a name shared by two matching decorations once", async () => {
      const cell = (await namesFor([everyDay({ name: "Anna" }), everyDay({ name: "Anna" })])) as { names: string[] };
      expect(cell.names).toEqual(["Anna"]);
    });

    it("names only the named decorations but keeps every style", async () => {
      const cell = (await namesFor([everyDay(), everyDay({ name: "Release 3.8" })])) as {
        names: string[];
        styles: unknown[];
      };
      expect(cell.names).toEqual(["Release 3.8"]);
      expect(cell.styles).toHaveLength(2);
    });

    it("names a decoration whose style loses the cascade", async () => {
      const winner = everyDay({ styles: [buildStyle("background")] });
      const loser = everyDay({ name: "Anna", styles: [buildStyle("background")] });
      const cell = (await namesFor([winner, loser])) as { names: string[] };
      expect(cell.names).toEqual(["Anna"]);
    });

    it("lists names in decoration order", async () => {
      const cell = (await namesFor([everyDay({ name: "Zed" }), everyDay({ name: "Anna" })])) as { names: string[] };
      expect(cell.names).toEqual(["Zed", "Anna"]);
    });

    it("ignores a blank name", async () => {
      const cell = (await namesFor([everyDay({ name: " ".repeat(3) })])) as { names: string[] };
      expect(cell.names).toEqual([]);
    });
  });

  describe("routine conditions", () => {
    const atLeastFour: JournalDecoration = buildDecoration({
      conditions: [{ type: "routine", routineId: "mood-id", condition: "gte", value: 4 }],
      styles: [buildStyle("background")],
    });

    async function decoratedDays(routines: JournalConfig["routines"]): Promise<string[]> {
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [atLeastFour], routines }),
      });
      const index = harness.resolve(JournalsIndex);
      for (const [anchor, mood] of [
        ["2026-05-25", 4],
        ["2026-05-26", 3],
      ] as const) {
        const path = `${anchor}.md` as VaultPath;
        harness.host.putFile(path, "", { mood });
        index.register({ journalName: "daily", anchor: anchor as AnchorString, path });
      }
      const periods = ["2026-05-25", "2026-05-26", "2026-05-27"].map((day) => DayPeriod.containing(date(day)));
      const result = harness
        .resolve(DecorationEngine)
        .evaluateRange(periods, [{ kind: "journal", journalName: "daily", index: 0, decoration: atLeastFour }]);
      return [...result.keys()];
    }

    it("matches a routine condition against the journal's own routine", async () => {
      expect(await decoratedDays([buildRating()])).toEqual(["day:2026-05-25"]);
    });

    it("does not match a routine the journal no longer has", async () => {
      expect(await decoratedDays([])).toEqual([]);
    });
  });

  describe("routine goals", () => {
    const MONDAY_TO_FRIDAY = ["2026-08-03", "2026-08-04", "2026-08-05", "2026-08-06", "2026-08-07"];
    const gym = buildCheck({ cadence: { type: "times", per: "week", times: 3 } });
    const reading = buildCheck({
      id: "reading-id" as RoutineId,
      name: "Reading",
      frontmatterKey: "reading",
      cadence: { type: "times", per: "week", times: 5 },
    });
    const monthlyGym = buildCheck({ cadence: { type: "times", per: "month", times: 3 } });

    const goal = (condition: "met" | "partly-met", routineId = "gym-id") =>
      buildCondition("routine", { routineId, condition });
    const done = buildCondition("routine", { routineId: "gym-id", condition: "done" });
    const goalDecoration = (overrides: Partial<JournalDecoration> = {}): JournalDecoration =>
      buildDecoration({ conditions: [goal("met")], styles: [buildStyle("background")], ...overrides });

    interface Scene {
      decoration: JournalDecoration;
      gymDone: readonly string[];
      routines?: Routine[];
      overrides?: Partial<JournalConfig>;
      goals?: boolean;
    }

    async function evaluate({ decoration, gymDone, routines = [gym, reading], overrides, goals = true }: Scene) {
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration], routines, ...overrides }),
      });
      for (const anchor of MONDAY_TO_FRIDAY) {
        const path = `${anchor}.md` as VaultPath;
        const properties = gymDone.includes(anchor) ? { gym: "done", reading: "done" } : { reading: "done" };
        harness.host.putFile(path, "", properties);
        harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: anchor as AnchorString, path });
      }
      return harness.resolve(DecorationEngine).evaluateRange(
        // Built here rather than beside the constants: a week is cut by the grid installed at the time.
        [
          WeekPeriod.containing(date("2026-08-05")),
          MonthPeriod.containing(date("2026-08-05")),
          ...MONDAY_TO_FRIDAY.map((day) => DayPeriod.containing(date(day))),
        ],
        [{ kind: "journal", journalName: "daily", index: 0, decoration }],
        ...(goals ? [{ goals }] : []),
      );
    }

    const cellsOf = async (scene: Scene): Promise<string[]> => {
      const cells = await evaluate(scene);
      return [...cells.keys()];
    };
    const namesOf = async (scene: Scene): Promise<unknown> => {
      const cells = await evaluate(scene);
      return cells.get(WEEK)?.names;
    };
    const WEEK = "week:2026-08-03";
    const MONTH = "month:2026-08-01";
    const three = MONDAY_TO_FRIDAY.slice(0, 3);
    const two = MONDAY_TO_FRIDAY.slice(0, 2);

    beforeEach(() => {
      installTestCalendar({ dow: 1, doy: 4 });
    });

    it("draws no text on a week, which has no value of its own", async () => {
      const text = buildText({ routineId: gym.id, pattern: "{{value}}" });
      const background = buildStyle("background");
      const cells = await evaluate({ decoration: goalDecoration({ styles: [background, text] }), gymDone: three });
      expect(cells.get(WEEK)).toEqual({ styles: [background], names: ["Gym: 3 of 3"] });
    });

    it.each([
      ["met", three, [WEEK]],
      ["met", two, []],
      ["partly-met", three, []],
      ["partly-met", two, [WEEK]],
      ["partly-met", [], []],
    ] as const)("draws %s with %j done", async (condition, gymDone, expected) => {
      const decoration = goalDecoration({ conditions: [goal(condition)] });
      expect(await cellsOf({ decoration, gymDone })).toEqual(expected);
    });

    it("draws nothing for a surface that does not ask for goals", async () => {
      expect(await cellsOf({ decoration: goalDecoration(), gymDone: three, goals: false })).toEqual([]);
    });

    it("draws a monthly goal on the month alone", async () => {
      expect(await cellsOf({ decoration: goalDecoration(), gymDone: three, routines: [monthlyGym] })).toEqual([MONTH]);
    });

    it("draws nothing once the routine has no expectation", async () => {
      expect(await cellsOf({ decoration: goalDecoration(), gymDone: three, routines: [buildCheck()] })).toEqual([]);
    });

    it("draws a goal or a day condition each on its own cells", async () => {
      const decoration = goalDecoration({ mode: "or", conditions: [goal("met"), done] });
      expect(await cellsOf({ decoration, gymDone: three })).toEqual([WEEK, ...three.map((day) => `day:${day}`)]);
    });

    it("never draws a goal and a day condition together", async () => {
      const decoration = goalDecoration({ conditions: [goal("met"), done] });
      expect(await cellsOf({ decoration, gymDone: three })).toEqual([]);
    });

    it("does not let another condition answer for the week", async () => {
      const decoration = goalDecoration({
        mode: "or",
        conditions: [goal("met"), buildCondition("has-note", { presence: "missing" })],
      });
      expect(await cellsOf({ decoration, gymDone: [] })).toEqual([]);
    });

    it.each([
      [
        "starts",
        { start: "2026-08-05" as AnchorString, end: { kind: "never" as const } },
        ["2026-08-05", "2026-08-06", "2026-08-07"],
      ],
      [
        "ends",
        { start: "" as AnchorString, end: { kind: "date" as const, date: "2026-08-05" as AnchorString } },
        three,
      ],
    ])("draws a week the journal %s in", async (_label, timeline, gymDone) => {
      expect(await cellsOf({ decoration: goalDecoration(), gymDone, overrides: { timeline } })).toEqual([WEEK]);
    });

    it("counts under the routine's name when the decoration has none", async () => {
      const decoration = goalDecoration({ conditions: [goal("partly-met")] });
      expect(await namesOf({ decoration, gymDone: two })).toEqual(["Gym: 2 of 3"]);
    });

    it("counts under the decoration's own name", async () => {
      expect(await namesOf({ decoration: goalDecoration({ name: "Gym goal" }), gymDone: three })).toEqual([
        "Gym goal: 3 of 3",
      ]);
    });

    it("lists each routine's count after the name when a decoration follows several", async () => {
      const decoration = goalDecoration({ name: "Habits", conditions: [goal("met"), goal("met", "reading-id")] });
      expect(await namesOf({ decoration, gymDone: three })).toEqual(["Habits", "Gym: 3 of 3", "Reading: 5 of 5"]);
    });

    it("counts a routine once when both of its states are asked for", async () => {
      const decoration = goalDecoration({ mode: "or", conditions: [goal("met"), goal("partly-met")] });
      expect(await namesOf({ decoration, gymDone: two })).toEqual(["Gym: 2 of 3"]);
    });
  });

  describe("a number's goal", () => {
    const water = buildNumber({ goal: { type: "at-least", value: 8 } });
    const MONDAY = "2026-08-03";

    beforeEach(() => {
      installTestCalendar({ dow: 1, doy: 4 });
    });

    async function cellsOf(
      journal: JournalConfig,
      notes: Record<string, Record<string, unknown>>,
      options?: { goals: boolean },
    ): Promise<string[]> {
      const { harness } = await buildHarness({ [journal.name]: journal });
      for (const [anchor, properties] of Object.entries(notes)) {
        const path = `${anchor}.md` as VaultPath;
        harness.host.putFile(path, "", properties);
        harness.resolve(JournalsIndex).register({ journalName: journal.name, anchor: anchor as AnchorString, path });
      }
      const [decoration] = journal.decorations;
      const cells = harness
        .resolve(DecorationEngine)
        .evaluateRange(
          [
            WeekPeriod.containing(date(MONDAY)),
            ...["2026-08-03", "2026-08-04"].map((day) => DayPeriod.containing(date(day))),
          ],
          decoration === undefined ? [] : [{ kind: "journal", journalName: journal.name, index: 0, decoration }],
          options,
        );
      return [...cells.keys()];
    }

    const conditions = [goalMet("water-id")];

    it("marks the day it was met on, with or without goals asked for", async () => {
      const journal = fixedJournal(
        "daily",
        { type: "day" },
        { decorations: [paintAny(conditions)], routines: [water] },
      );
      const notes = { "2026-08-03": { water: 6 }, "2026-08-04": { water: 8 } };
      expect(await cellsOf(journal, notes)).toEqual(["day:2026-08-04"]);
      expect(await cellsOf(journal, notes, { goals: true })).toEqual(["day:2026-08-04"]);
    });

    it("marks a weekly journal's own week", async () => {
      const journal = fixedJournal(
        "weekly",
        { type: "week" },
        { decorations: [paintAny(conditions)], routines: [water] },
      );
      expect(await cellsOf(journal, { [MONDAY]: { water: 8 } })).toEqual([`week:${MONDAY}`]);
    });

    it("marks a custom journal's interval", async () => {
      const journal = customJournal("sprint", "week", 2, MONDAY, {
        decorations: [paintAny(conditions)],
        routines: [water],
      });
      expect(await cellsOf(journal, { [MONDAY]: { water: 8 } })).toContain(`day:${MONDAY}`);
    });

    it("keeps a check's goal on the week and a number's on the day", async () => {
      const gym = buildCheck({ cadence: { type: "times", per: "week", times: 1 } });
      const decorations = [paintAny([goalMet("water-id"), goalMet("gym-id")])];
      const journal = fixedJournal("daily", { type: "day" }, { decorations, routines: [water, gym] });
      const notes = { "2026-08-03": { gym: "done" }, "2026-08-04": { water: 8 } };
      expect(await cellsOf(journal, notes, { goals: true })).toEqual([`week:${MONDAY}`, "day:2026-08-04"]);
    });

    it("moves the mark from the week to the day when a check becomes a number", async () => {
      const decorations = [paintAny([goalMet("gym-id")])];
      const journalWith = (routine: Routine) =>
        fixedJournal("daily", { type: "day" }, { decorations, routines: [routine] });
      const check = buildCheck({ cadence: { type: "times", per: "week", times: 1 } });
      const number = buildNumber({ id: check.id, frontmatterKey: "gym", goal: { type: "at-least", value: 8 } });
      expect(await cellsOf(journalWith(check), { "2026-08-04": { gym: "done" } }, { goals: true })).toEqual([
        `week:${MONDAY}`,
      ]);
      expect(await cellsOf(journalWith(number), { "2026-08-04": { gym: 8 } }, { goals: true })).toEqual([
        "day:2026-08-04",
      ]);
    });
  });

  describe("ramp colors", () => {
    const highest = { type: "custom", color: "#ffffff" } as const;
    const ramp = buildRamp({ lowest: { type: "custom", color: "#000000" }, highest });
    const halfway = { type: "custom", color: "color-mix(in oklab, #000000 50%, #ffffff 50%)" };
    const background = { ...buildStyle("background"), color: ramp };
    const day = "2026-05-25";
    const hasNote = buildCondition("has-note");

    beforeEach(() => {
      vi.stubGlobal("CSS", { supports: () => true });
    });
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    async function drawn(
      properties: Record<string, unknown>,
      routines: JournalConfig["routines"] = [buildRating()],
      styles: JournalDecoration["styles"] = [background],
    ) {
      const decoration = buildDecoration({ conditions: [hasNote], styles });
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations: [decoration], routines }),
      });
      const path = `${day}.md` as VaultPath;
      harness.host.putFile(path, "", properties);
      harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: day as AnchorString, path });
      return harness
        .resolve(DecorationEngine)
        .evaluateRange(
          [DayPeriod.containing(date(day))],
          [{ kind: "journal", journalName: "daily", index: 0, decoration }],
        )
        .get(`day:${day}`);
    }

    it("colors a cell by the rating's position", async () => {
      const cell = await drawn({ mood: 3 });
      expect(cell?.styles).toEqual([{ type: "background", color: halfway }]);
    });

    it.each([
      ["the note has no value", {}, [buildRating()]],
      ["the value is outside the scale", { mood: 9 }, [buildRating()]],
      ["the journal has no such routine", { mood: 3 }, []],
      [
        "the routine is no longer a rating",
        { mood: 3 },
        [buildNumber({ id: buildRating().id, frontmatterKey: "mood" })],
      ],
    ])("leaves the cell undecorated when %s", async (_label, properties, routines) => {
      expect(await drawn(properties, routines)).toBeUndefined();
    });

    const waterGoal = (type: "at-least" | "at-most") => buildNumber({ id: buildRating().id, goal: { type, value: 8 } });

    it.each([
      [-1, { type: "custom", color: "#000000" }],
      [0, { type: "custom", color: "#000000" }],
      [4, halfway],
      [8, highest],
      [12, highest],
    ])("colors a number of %d by how far it is toward its goal", async (value, color) => {
      const cell = await drawn({ water: value }, [waterGoal("at-least")]);
      expect(cell?.styles).toEqual([{ type: "background", color }]);
    });

    it.each([
      ["nothing is recorded", {}, waterGoal("at-least")],
      ["the goal is one to stay within", { water: 4 }, waterGoal("at-most")],
    ])("leaves a number's cell undecorated when %s", async (_label, properties, routine) => {
      expect(await drawn(properties, [routine])).toBeUndefined();
    });

    it("keeps the other styles of a decoration whose ramp has no value", async () => {
      const cell = await drawn({}, [buildRating()], [background, buildStyle("icon")]);
      expect(cell?.styles).toEqual([buildStyle("icon")]);
    });

    it("reads each journal's own scale for a routine id they share", async () => {
      const decoration = buildDecoration({ conditions: [hasNote], styles: [background] });
      const journal = (name: string, end: number) =>
        fixedJournal(name, { type: "day" }, { decorations: [decoration], routines: [buildRating({ end })] });
      const { harness } = await buildHarness({ short: journal("short", 5), long: journal("long", 9) });
      for (const journalName of ["short", "long"]) {
        const path = `${journalName}/${day}.md` as VaultPath;
        harness.host.putFile(path, "", { mood: 5 });
        harness.resolve(JournalsIndex).register({ journalName, anchor: day as AnchorString, path });
      }

      const result = harness.resolve(DecorationEngine).evaluateRange(
        [DayPeriod.containing(date(day))],
        ["short", "long"].map((journalName) => ({ kind: "journal" as const, journalName, index: 0, decoration })),
      );

      expect(result.get(`day:${day}`)?.styles).toEqual([
        { type: "background", color: highest },
        { type: "background", color: halfway },
      ]);
    });

    it("never draws a ramp in a vault-wide decoration", async () => {
      const { harness } = await buildHarness();
      const decoration = buildCalendarDecoration({
        conditions: [buildCondition("date", { day: -1, month: -1, year: null })],
        styles: [background],
      });
      const result = harness
        .resolve(DecorationEngine)
        .evaluateRange(
          [DayPeriod.containing(date(day))],
          [{ kind: "calendar", owner: { kind: "global" }, index: 0, decoration }],
        );
      expect(result.size).toBe(0);
    });
  });

  describe("text styles", () => {
    const day = "2026-05-25";
    const hasNote = buildCondition("has-note");

    async function drawn(
      properties: Record<string, unknown>,
      {
        decorations = [buildDecoration({ conditions: [hasNote], styles: [buildText()] })],
        routines = [buildNumber()],
      }: { decorations?: JournalDecoration[]; routines?: Routine[] } = {},
    ) {
      const { harness } = await buildHarness({
        daily: fixedJournal("daily", { type: "day" }, { decorations, routines }),
      });
      const path = `${day}.md` as VaultPath;
      harness.host.putFile(path, "", properties);
      harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: day as AnchorString, path });
      return harness
        .resolve(DecorationEngine)
        .evaluateRange(
          [DayPeriod.containing(date(day))],
          decorations.map((decoration, index) => ({
            kind: "journal" as const,
            journalName: "daily",
            index,
            decoration,
          })),
        )
        .get(`day:${day}`);
    }

    it.each([12, 0])("draws a recorded %d", async (water) => {
      const cell = await drawn({ water });
      expect(cell?.styles).toMatchObject([{ type: "text", text: `${String(water)} glasses`, color: accentInk() }]);
    });

    it.each([
      ["nothing is recorded", {}, [buildNumber()]],
      ["the property is empty", { water: null }, [buildNumber()]],
      ["the value is not a number", { water: "12" }, [buildNumber()]],
      ["the journal has no such routine", { water: 12 }, []],
      ["the routine is a check now", { water: 12 }, [buildCheck({ id: buildNumber().id, frontmatterKey: "water" })]],
    ])("leaves the cell undecorated when %s", async (_label, properties, routines) => {
      expect(await drawn(properties, { routines })).toBeUndefined();
    });

    it("keeps a decoration's other styles and plain name when there is no text", async () => {
      const icon = buildStyle("icon");
      const decoration = buildDecoration({ name: "Drink", conditions: [hasNote], styles: [buildText(), icon] });
      expect(await drawn({}, { decorations: [decoration] })).toEqual({ styles: [icon], names: ["Drink"] });
    });

    it.each([
      ["the routine's name", {}, "Water: 12 glasses"],
      ["the decoration's own name", { name: "Drink" }, "Drink: 12 glasses"],
      ["the full value of a text hidden in narrow calendars", { hidden: true }, "Water: 12 glasses"],
    ] as const)(
      "puts the value in the cell's names under %s",
      async (_label, { name, hidden }: { name?: string; hidden?: boolean }, expected) => {
        const text = buildText({ pattern: "{{value}}", ...(hidden === true && { narrow: { type: "hidden" } }) });
        const styles = [buildStyle("background"), text];
        const decoration = buildDecoration({ conditions: [hasNote], styles, ...(name !== undefined && { name }) });
        const cell = await drawn({ water: 12 }, { decorations: [decoration] });
        expect(cell?.names).toEqual([expected]);
      },
    );

    it("lists the same value once", async () => {
      const decoration = buildDecoration({ conditions: [hasNote], styles: [buildText()] });
      const cell = await drawn({ water: 12 }, { decorations: [decoration, decoration] });
      expect(cell?.names).toEqual(["Water: 12 glasses"]);
    });
  });
});
