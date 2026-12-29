import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/vue";
import { describe, expect, it, vi } from "vitest";

import { DayPeriod, WeekPeriod } from "@/calendar";
import { date } from "@/calendar/testing";
import type { CalendarDecoration, JournalDecoration } from "@/decorations";
import { m } from "@/i18n";
import type { VaultPath } from "@/infrastructure/host";
import { CreationDateIndex, JournalsIndex, LinkReferenceIndex } from "@/journals";
import type { JournalConfig } from "@/journals/config";
import { FakeCreationDateIndex } from "@/journals/creation-dates/testing";
import { FakeLinkReferenceIndex } from "@/journals/link-references/testing";
import { journalsCoreModule } from "@/journals/module";
import { buildCheck } from "@/journals/routines/testing";
import { customJournal, fixedJournal } from "@/journals/testing";
import type { ShelfConfig } from "@/shelves/config";
import { shelvesCoreModule } from "@/shelves/module";
import { buildShelf } from "@/shelves/testing";
import { tasksCoreModule } from "@/tasks/module";
import { overrideWith, testContainer, type TestHarness } from "@/testing";

import { decorationsModule } from "../module";
import { decorationsSettingsCoreModule } from "../settings/module";
import { buildCalendarDecoration, buildCondition, buildDecoration, buildStyle } from "../testing";

import DecorationCellModal from "./DecorationCellModal.vue";

import type { BreakdownEntry } from "./breakdown-entry";

interface Note {
  readonly journalName: string;
  readonly anchor: DayPeriod;
  // Empty by default: has-note/title conditions only need the file to exist. The note-size
  // test overrides this so the real NoteSizeService's async fill (triggered by the modal's
  // own first read) has a size to land on.
  readonly content?: string;
  readonly properties?: Record<string, unknown>;
}

interface MountOptions {
  journals?: Record<string, JournalConfig>;
  shelves?: Record<string, ShelfConfig>;
  globalDecorations?: readonly CalendarDecoration[];
  notes?: readonly Note[];
  entry: BreakdownEntry;
  shelf?: string | null;
}

async function mount(options: MountOptions): Promise<{
  harness: TestHarness;
  links: FakeLinkReferenceIndex;
  created: FakeCreationDateIndex;
}> {
  const links = new FakeLinkReferenceIndex();
  const created = new FakeCreationDateIndex();
  const harness = await testContainer({
    modules: [journalsCoreModule, shelvesCoreModule, decorationsModule, decorationsSettingsCoreModule, tasksCoreModule],
    data: {
      journals: options.journals ?? {},
      shelves: options.shelves ?? {},
      decorations: { decorations: [...(options.globalDecorations ?? [])] },
    },
    overrides: [
      overrideWith(LinkReferenceIndex, links as unknown as LinkReferenceIndex),
      overrideWith(CreationDateIndex, created as unknown as CreationDateIndex),
    ],
  });

  const index = harness.resolve(JournalsIndex);
  const notes = options.notes ?? [];
  for (const note of notes) {
    const path = `${note.journalName}/${note.anchor.anchor.toAnchor()}.md` as VaultPath;
    harness.host.putFile(path, note.content ?? "", note.properties);
    index.register({ journalName: note.journalName, anchor: note.anchor.anchor.toAnchor(), path });
  }

  harness.render(DecorationCellModal, { props: { entry: options.entry, shelf: options.shelf } });

  return { harness, links, created };
}

const anyDayDecoration: JournalDecoration = buildDecoration({
  mode: "or",
  conditions: [buildCondition("date", { day: -1, month: -1, year: null })],
  styles: [buildStyle("background")],
});

const hasNoteDecoration: JournalDecoration = buildDecoration({
  mode: "or",
  conditions: [buildCondition("has-note")],
  styles: [buildStyle("background")],
});

const noteSizeDecoration: JournalDecoration = buildDecoration({
  mode: "or",
  conditions: [buildCondition("note-size", { condition: "gt", value: 100 })],
  styles: [buildStyle("background")],
});

const createdDecoration: JournalDecoration = buildDecoration({
  mode: "or",
  conditions: [buildCondition("created", { atLeast: 1 })],
  styles: [buildStyle("background")],
});

const linkedDecoration: JournalDecoration = buildDecoration({
  mode: "or",
  conditions: [buildCondition("linked", { atLeast: 1 })],
  styles: [buildStyle("background")],
});

const anyDayCalendarDecoration: CalendarDecoration = buildCalendarDecoration({
  mode: "or",
  conditions: [buildCondition("date", { day: -1, month: -1, year: null })],
  styles: [buildStyle("background")],
});

const gymJournal = (decorations: JournalDecoration[]): JournalConfig =>
  fixedJournal(
    "daily",
    { type: "day" },
    { decorations, routines: [buildCheck({ cadence: { type: "times", per: "week", times: 1 } })] },
  );

const goalDecoration: JournalDecoration = buildDecoration({
  name: "Gym goal",
  conditions: [buildCondition("routine", { routineId: "gym-id", condition: "met" })],
  styles: [buildStyle("background")],
});

describe("DecorationCellModal", () => {
  it("renders only the clicked cell when the date also belongs to a decorated week cell", async () => {
    const day = DayPeriod.containing(date("2026-05-25"));
    await mount({
      journals: {
        daily: fixedJournal("daily", { type: "day" }, { decorations: [hasNoteDecoration] }),
        weekly: fixedJournal("weekly", { type: "week" }, { decorations: [anyDayDecoration] }),
      },
      notes: [{ journalName: "daily", anchor: day }],
      entry: { kind: "fixed", period: day },
    });

    expect(screen.getByText(m.decoration_breakdown_cell_heading({ kind: "day", label: "2026-05-25" }))).toBeTruthy();
    expect(screen.getAllByTestId("decoration-preview")).toHaveLength(1);
  });

  it("resolves a week entry against the week cell", async () => {
    const day = DayPeriod.containing(date("2026-05-25"));
    const week = WeekPeriod.containing(date("2026-05-25"));
    await mount({
      journals: {
        daily: fixedJournal("daily", { type: "day" }, { decorations: [hasNoteDecoration] }),
        weekly: fixedJournal("weekly", { type: "week" }, { decorations: [anyDayDecoration] }),
      },
      notes: [{ journalName: "daily", anchor: day }],
      entry: { kind: "fixed", period: week },
    });

    expect(screen.getByText(m.decoration_breakdown_owner({ kind: "journal", name: "weekly" }))).toBeTruthy();
  });

  it("resolves an interval entry against the interval's own decorations", async () => {
    const day = DayPeriod.containing(date("2026-05-25"));
    await mount({
      journals: {
        sprint: customJournal("sprint", "week", 2, "2026-05-25", { decorations: [hasNoteDecoration] }),
      },
      notes: [{ journalName: "sprint", anchor: day }],
      entry: { kind: "interval", period: day, journalName: "sprint" },
    });

    // A non-offset custom decoration belongs to the interval, never to the day cell that
    // shares its anchor — the interval heading is what proves the right side was resolved.
    expect(
      screen.getByText(m.decoration_breakdown_interval_heading({ journal: "sprint", label: "2026-05-25" })),
    ).toBeTruthy();
  });

  it("resolves a day entry against the day cell when that day starts an interval", async () => {
    const day = DayPeriod.containing(date("2026-05-25"));
    await mount({
      journals: {
        daily: fixedJournal("daily", { type: "day" }, { decorations: [anyDayDecoration] }),
        sprint: customJournal("sprint", "week", 2, "2026-05-25", { decorations: [hasNoteDecoration] }),
      },
      notes: [{ journalName: "sprint", anchor: day }],
      entry: { kind: "fixed", period: day },
    });

    expect(screen.getByText(m.decoration_breakdown_cell_heading({ kind: "day", label: "2026-05-25" }))).toBeTruthy();
    expect(
      screen.queryByText(m.decoration_breakdown_interval_heading({ journal: "sprint", label: "2026-05-25" })),
    ).toBeNull();
  });

  it("resolves against the shelf it was opened under", async () => {
    const day = DayPeriod.containing(date("2026-05-25"));
    await mount({
      shelves: { work: buildShelf("work"), home: buildShelf("home", { decorations: [anyDayCalendarDecoration] }) },
      entry: { kind: "fixed", period: day },
      shelf: "work",
    });

    expect(screen.getByText(m.decoration_breakdown_cell_empty())).toBeTruthy();
  });

  it("re-resolves when the shelf selection changes", async () => {
    const day = DayPeriod.containing(date("2026-05-25"));
    await mount({
      shelves: { work: buildShelf("work"), home: buildShelf("home", { decorations: [anyDayCalendarDecoration] }) },
      entry: { kind: "fixed", period: day },
      shelf: "home",
    });

    expect(screen.getByTestId("decoration-preview")).toBeTruthy();

    await userEvent.selectOptions(screen.getByRole("combobox"), "work");

    expect(screen.getByText(m.decoration_breakdown_cell_empty())).toBeTruthy();
  });

  it("shows a note-size decoration once its size lands", async () => {
    const day = DayPeriod.containing(date("2026-05-25"));
    await mount({
      journals: {
        daily: fixedJournal("daily", { type: "day" }, { decorations: [noteSizeDecoration] }),
      },
      // 400 "word"s clears the condition's gt:100 threshold once NoteSizeService reads it.
      notes: [{ journalName: "daily", anchor: day, content: "word ".repeat(400) }],
      entry: { kind: "fixed", period: day },
    });

    expect(screen.getByText(m.decoration_breakdown_cell_empty())).toBeTruthy();

    // NoteSizeService.get() schedules its own async fill on a miss (note-size-service.ts's
    // #fill), and DecorationEngine.explainRange's first read during mount already triggers that
    // fill for any note-size condition in scope, so waiting the fill out is enough — no
    // FakeNoteSizeService or manual vault event is needed.
    await vi.waitFor(() => expect(screen.getByTestId("decoration-preview")).toBeTruthy());
  });

  it("updates the explanation when a link to the period lands after it opened", async () => {
    const day = DayPeriod.containing(date("2026-05-25"));
    const { links } = await mount({
      journals: { daily: fixedJournal("daily", { type: "day" }, { decorations: [linkedDecoration] }) },
      entry: { kind: "fixed", period: day },
    });
    expect(screen.getByText(m.decoration_breakdown_cell_empty())).toBeTruthy();

    links.setCount("daily", "2026-05-25", 1);

    expect(await screen.findByTestId("decoration-preview")).toBeTruthy();
  });

  it("updates the explanation when a note created in the period lands after it opened", async () => {
    const day = DayPeriod.containing(date("2026-05-25"));
    const { created } = await mount({
      journals: { daily: fixedJournal("daily", { type: "day" }, { decorations: [createdDecoration] }) },
      entry: { kind: "fixed", period: day },
    });
    expect(screen.getByText(m.decoration_breakdown_cell_empty())).toBeTruthy();

    created.add("inbox/idea.md", "2026-05-25");

    expect(await screen.findByTestId("decoration-preview")).toBeTruthy();
  });

  it.each([
    ["explains a goal on a week cell that draws goals", true, 1],
    ["leaves a goal out for a surface that does not draw goals", undefined, 0],
  ])("%s", async (_label, goals, previews) => {
    const day = DayPeriod.containing(date("2026-05-27"));
    await mount({
      journals: { daily: gymJournal([goalDecoration]) },
      notes: [{ journalName: "daily", anchor: day, properties: { gym: "done" } }],
      entry: { kind: "fixed", period: WeekPeriod.containing(date("2026-05-27")), goals },
    });

    expect(screen.queryAllByTestId("decoration-preview")).toHaveLength(previews);
  });
});
