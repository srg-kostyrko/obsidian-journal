import { fireEvent, screen } from "@testing-library/vue";
import { beforeAll, describe, expect, it } from "vitest";
import { defineComponent, h, nextTick, ref, type Ref } from "vue";

import type { AnchorString } from "@/calendar";
import { initLocale, m } from "@/i18n";
import { NoteMetadataService, NotesService, type VaultPath } from "@/infrastructure/host";
import { FakeNoteMetadataService, FakeNotesService } from "@/infrastructure/host/testing";
import { JournalsIndex, CycleService, JournalsRepository } from "@/journals";
import { journalsCoreModule } from "@/journals/module";
import { periodBoundsOf } from "@/journals/notelets/listing";
import { periodLabelOf } from "@/journals/notelets/ui/period-label";
import type { Routine, RoutineId } from "@/journals/routines/config";
import { fixedJournal } from "@/journals/testing";
import { notesCalendarModule } from "@/notes-calendar/module";
import { shelvesCoreModule } from "@/shelves/module";
import { overrideWith, testContainer, type TestHarness } from "@/testing";

import { viewsCoreModule } from "../../../module";
import { provideViewContextStub } from "../../../testing";
import { provideViewContext } from "../../../view-context";
import { routinesViewBlock, type RoutinesViewBlockConfig } from "../routines-view-block";

import RoutinesViewBlock from "./RoutinesViewBlock.vue";

import type { BlockInstanceId } from "../../../config";

const BLOCK_ID = "55555555-5555-4555-8555-555555555555" as BlockInstanceId;
const DAY = "2026-08-12" as AnchorString;
const WEEK = "2026-08-10" as AnchorString;
const WEEK_PATH = "Weekly/2026-W33.md" as VaultPath;

const mood: Routine = { id: "r_mood" as RoutineId, name: "Mood", frontmatterKey: "mood", kind: "check" };
const review: Routine = { id: "r_review" as RoutineId, name: "Review", frontmatterKey: "review", kind: "check" };

const daily = fixedJournal("Daily", { type: "day" }, { routines: [mood] });
const weekly = fixedJournal("Weekly", { type: "week" }, { routines: [review] });

interface Mounted {
  harness: TestHarness;
  notes: FakeNotesService;
  metadata: FakeNoteMetadataService;
  refDate: Ref<AnchorString>;
}

async function mountBlock(
  options: {
    config?: Partial<RoutinesViewBlockConfig>;
    journals?: Record<string, ReturnType<typeof fixedJournal>>;
  } = {},
): Promise<Mounted> {
  const notes = new FakeNotesService();
  const metadata = new FakeNoteMetadataService();
  const harness = await testContainer({
    modules: [journalsCoreModule, shelvesCoreModule, viewsCoreModule, notesCalendarModule],
    data: { journals: options.journals ?? { Daily: daily, Weekly: weekly }, shelves: {}, views: {} },
    overrides: [
      overrideWith(NotesService, notes as unknown as NotesService),
      overrideWith(NoteMetadataService, metadata as unknown as NoteMetadataService),
    ],
  });
  const refDate = ref(DAY);
  const context = provideViewContextStub({ refDate });
  const config = { ...routinesViewBlock.defaultConfig, ...options.config };
  const renderBlock = () => h(RoutinesViewBlock, { instanceId: BLOCK_ID, config });
  const Wrapper = defineComponent({
    setup() {
      provideViewContext(context);
      return renderBlock;
    },
  });
  harness.render(Wrapper, { props: {} });
  return { harness, notes, metadata, refDate };
}

function seedWeeklyNote({ harness, notes, metadata }: Mounted, properties: Record<string, unknown>): void {
  notes.seed(WEEK_PATH, "", properties);
  metadata.setMetadata(WEEK_PATH, { title: "W33", tags: [], properties });
  harness.resolve(JournalsIndex).register({ journalName: "Weekly", anchor: WEEK, path: WEEK_PATH });
}

const weekLabel = (harness: TestHarness): string => {
  const bounds = periodBoundsOf(
    {
      journals: harness.resolve(JournalsRepository),
      index: harness.resolve(JournalsIndex),
      cycle: harness.resolve(CycleService),
    },
    "Weekly",
    WEEK,
  );
  if (bounds === undefined) throw new Error("expected the weekly bounds");
  return periodLabelOf(bounds);
};

const headings = (): string[] => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent.trim());

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await nextTick();
}

describe("RoutinesViewBlock", () => {
  beforeAll(() => initLocale("en"));

  it("shows no heading for a lone daily journal", async () => {
    await mountBlock({ journals: { Daily: daily } });
    expect(headings()).toEqual([]);
    expect(screen.getByText("Mood")).toBeTruthy();
  });

  it("heads a lone weekly journal with its period, not its name", async () => {
    const { harness } = await mountBlock({ journals: { Weekly: weekly } });
    expect(headings()).toEqual([weekLabel(harness)]);
    expect(screen.queryByText("Weekly")).toBeNull();
  });

  it("names both journals, daily first, and labels only the weekly period", async () => {
    const { harness } = await mountBlock();
    const [first, second] = headings();
    expect(headings()).toHaveLength(2);
    expect(first).toBe("Daily");
    expect(second).toContain("Weekly");
    expect(second).toContain(weekLabel(harness));
  });

  it("reads the weekly note's value for the view's date", async () => {
    const mounted = await mountBlock();
    seedWeeklyNote(mounted, { review: "done" });
    await settle();
    expect(screen.getByRole("button", { name: /^Review/ }).textContent).toContain(m.routine_row_check_done());
  });

  it("shows only the journals the config names", async () => {
    await mountBlock({ config: { journals: ["Weekly"] } });
    expect(screen.queryByText("Mood")).toBeNull();
    expect(screen.getByText("Review")).toBeTruthy();
  });

  it("shows only the routines the config names, by id", async () => {
    await mountBlock({ config: { routines: [{ journal: "Weekly", id: "r_review" }] } });
    expect(screen.queryByText("Mood")).toBeNull();
    expect(screen.getByText("Review")).toBeTruthy();
  });

  it("shows only the listed journal's routine when a clone shares its id", async () => {
    const copy = fixedJournal("Copy", { type: "day" }, { routines: [mood] });
    await mountBlock({
      journals: { Daily: daily, Copy: copy },
      config: { routines: [{ journal: "Copy", id: "r_mood" }] },
    });
    expect(screen.getAllByText("Mood")).toHaveLength(1);
    expect(screen.queryByText("Daily")).toBeNull();
  });

  it("says so when no journal in the view has routines", async () => {
    await mountBlock({ journals: { Daily: fixedJournal("Daily", { type: "day" }) } });
    expect(screen.getByText(m.view_block_routines_none())).toBeTruthy();
    expect(screen.queryByText(m.view_block_routines_none_matching())).toBeNull();
  });

  it("says the settings match nothing when journals have routines but the filters exclude them all", async () => {
    await mountBlock({ config: { routines: [{ journal: "Daily", id: "r_gone" }] } });
    expect(screen.getByText(m.view_block_routines_none_matching())).toBeTruthy();
    expect(screen.queryByText(m.view_block_routines_none())).toBeNull();
  });

  it("offers the placeholder when the period has no note yet", async () => {
    await mountBlock({ journals: { Daily: daily } });
    const control = screen.getByRole("button", { name: /^Mood/ });
    expect(control.textContent).toContain(m.routine_row_set());
    await fireEvent.click(control);
    expect(screen.getByRole("button", { name: m.routine_row_check_done() })).toBeTruthy();
  });

  it("opens nothing for a period before the journal's timeline", async () => {
    await mountBlock({
      journals: {
        Daily: fixedJournal(
          "Daily",
          { type: "day" },
          { routines: [mood], timeline: { start: "2027-01-01" as AnchorString, end: { kind: "never" } } },
        ),
      },
    });
    await fireEvent.click(screen.getByText("Mood"));
    expect(screen.queryByRole("button", { name: m.routine_row_check_done() })).toBeNull();
  });

  it("switches to the stored value when the note is registered after mount", async () => {
    const mounted = await mountBlock({ journals: { Weekly: weekly } });
    expect(screen.getByRole("button", { name: /^Review/ }).textContent).toContain(m.routine_row_set());
    seedWeeklyNote(mounted, { review: "missed" });
    await settle();
    expect(screen.getByRole("button", { name: /^Review/ }).textContent).toContain(m.routine_row_check_missed());
  });

  it("opens its control when a note for a period outside the timeline is registered after mount", async () => {
    const mounted = await mountBlock({
      journals: {
        Daily: fixedJournal(
          "Daily",
          { type: "day" },
          { routines: [mood], timeline: { start: "2027-01-01" as AnchorString, end: { kind: "never" } } },
        ),
      },
    });
    await fireEvent.click(screen.getByText("Mood"));
    expect(screen.queryByRole("button", { name: m.routine_row_check_done() })).toBeNull();

    const path = "Daily/2026-08-12.md" as VaultPath;
    mounted.notes.seed(path, "", {});
    mounted.metadata.setMetadata(path, { title: "2026-08-12", tags: [], properties: {} });
    mounted.harness.resolve(JournalsIndex).register({ journalName: "Daily", anchor: DAY, path });
    await settle();
    await fireEvent.click(screen.getByRole("button", { name: /^Mood/ }));
    expect(screen.getByRole("button", { name: m.routine_row_check_done() })).toBeTruthy();
  });

  it("closes an open row and writes nothing when the view's date moves", async () => {
    const mounted = await mountBlock({ journals: { Daily: daily } });
    await fireEvent.click(screen.getByRole("button", { name: /^Mood/ }));
    const done = screen.getByRole("button", { name: m.routine_row_check_done() });
    mounted.refDate.value = "2026-08-13" as AnchorString;
    await settle();
    // A surviving control would still be attached to the document and press the new day's note.
    expect(done.isConnected).toBe(false);
    expect(screen.queryByRole("button", { name: m.routine_row_check_done() })).toBeNull();
    expect(mounted.notes.allMarkdownNotes()).toEqual([]);
  });
});
