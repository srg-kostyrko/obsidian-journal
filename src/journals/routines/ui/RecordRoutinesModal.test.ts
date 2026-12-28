import { fireEvent, screen, within } from "@testing-library/vue";
import { beforeAll, describe, expect, it } from "vitest";
import { nextTick } from "vue";

import type { AnchorString } from "@/calendar";
import { date } from "@/calendar/testing";
import { initLocale, m } from "@/i18n";
import { NoteMetadataService, NotesService, type VaultPath } from "@/infrastructure/host";
import { FakeNoteMetadataService, FakeNotesService } from "@/infrastructure/host/testing";
import { JournalsIndex } from "@/journals/journals-index";
import { journalsCoreModule } from "@/journals/module";
import { JournalsRepository } from "@/journals/repository";
import { fixedJournal } from "@/journals/testing";
import { overrideWith, testContainer } from "@/testing";

import { RoutineRecorder } from "../routine-recorder";

import { recordRoutinesModal } from "./modals";
import RecordRoutinesModal from "./RecordRoutinesModal.vue";

import type { JournalConfig } from "../../config";
import type { Routine, RoutineId } from "../config";

const ANCHOR = "2026-08-12" as AnchorString;
const DAY = date(ANCHOR);

const mood: Routine = { id: "r_mood" as RoutineId, name: "Mood", frontmatterKey: "mood", kind: "check" };
const review: Routine = { id: "r_review" as RoutineId, name: "Review", frontmatterKey: "review", kind: "check" };
const sleep: Routine = {
  id: "r_sleep" as RoutineId,
  name: "Sleep",
  frontmatterKey: "sleep",
  kind: "number",
  unit: "h",
};

const daily = fixedJournal("Daily", { type: "day" }, { routines: [mood] });
const weekly = fixedJournal("Weekly", { type: "week" }, { routines: [review] });

const pathOf = (journal: string): VaultPath => `${journal}/${ANCHOR}.md` as VaultPath;

async function open(...journals: JournalConfig[]) {
  const notes = new FakeNotesService();
  const metadata = new FakeNoteMetadataService();
  const harness = await testContainer({
    modules: [journalsCoreModule],
    data: { journals: Object.fromEntries(journals.map((journal) => [journal.name, journal])) },
    overrides: [
      overrideWith(NotesService, notes as unknown as NotesService),
      overrideWith(NoteMetadataService, metadata as unknown as NoteMetadataService),
    ],
  });
  for (const journal of journals) {
    if (journal.write.type !== "day") continue;
    const path = pathOf(journal.name);
    notes.seed(path, "", {});
    metadata.setMetadata(path, { title: ANCHOR, tags: [], properties: {} });
    harness.resolve(JournalsIndex).register({ journalName: journal.name, anchor: ANCHOR, path });
  }
  const entries = harness.resolve(RoutineRecorder).recordable(DAY);
  const rendered = harness.renderModal(RecordRoutinesModal, { props: { entries } });
  return { harness, notes, entries, rendered, title: recordRoutinesModal.title({ entries }) };
}

const headings = (): string[] => screen.queryAllByRole("heading", { level: 3 }).map((h) => h.textContent.trim());

async function settle(): Promise<void> {
  for (let index = 0; index < 5; index++) await nextTick();
}

describe("RecordRoutinesModal", () => {
  beforeAll(() => initLocale("en"));

  it("titles a single period with its journal", async () => {
    const { title } = await open(daily);
    expect(title).toBe(`Daily · ${DAY.format("LL")}`);
    expect(headings()).toEqual([]);
    expect(screen.getByText("Mood")).toBeTruthy();
  });

  it("names every group when several journals record", async () => {
    const { title, entries } = await open(daily, weekly);
    expect(title).toBe(m.routine_record_title());
    expect(headings()).toEqual([`Daily · ${DAY.format("LL")}`, `Weekly · ${entries[1]?.periodLabel ?? "missing"}`]);
  });

  it("records into the chosen journal only", async () => {
    const { notes } = await open(daily, fixedJournal("Private", { type: "day" }, { routines: [mood] }));
    const group = within(screen.getByRole("region", { name: "Private" }));
    await fireEvent.click(group.getByRole("button", { name: /^Mood/ }));
    await fireEvent.click(group.getByRole("button", { name: m.routine_row_check_done() }));
    await settle();
    expect(notes.frontmatterOf(pathOf("Private"))).toEqual({ mood: "done" });
    expect(notes.frontmatterOf(pathOf("Daily"))).toEqual({});
  });

  it("stays open after a value is set", async () => {
    const { notes, rendered } = await open(daily);
    await fireEvent.click(screen.getByRole("button", { name: /^Mood/ }));
    await fireEvent.click(screen.getByRole("button", { name: m.routine_row_check_done() }));
    await settle();
    expect(notes.frontmatterOf(pathOf("Daily"))).toEqual({ mood: "done" });
    expect(rendered.cancel).not.toHaveBeenCalled();
    expect(rendered.submit).not.toHaveBeenCalled();
  });

  it("saves a typed number when the modal closes without Enter", async () => {
    const { notes, rendered } = await open({ ...daily, routines: [sleep] });
    await fireEvent.click(screen.getByRole("button", { name: /^Sleep/ }));
    await settle();
    await fireEvent.update(screen.getByLabelText(m.routine_row_number_label({ name: "Sleep" })), "7.5");
    const close = document.createElement("button");
    document.body.append(close);
    close.focus();
    rendered.unmount();
    close.remove();
    await settle();
    expect(notes.frontmatterOf(pathOf("Daily"))).toEqual({ sleep: 7.5 });
  });

  it("drops a group whose routines were removed", async () => {
    const { harness, rendered } = await open(daily, weekly);
    harness.resolve(JournalsRepository).update("Daily", { routines: [] });
    await settle();
    expect(screen.queryByText("Mood")).toBeNull();
    expect(screen.getByText("Review")).toBeTruthy();
    expect(rendered.cancel).not.toHaveBeenCalled();
  });

  it("closes when no group is left", async () => {
    const { harness, rendered } = await open(daily);
    harness.resolve(JournalsRepository).update("Daily", { routines: [] });
    await settle();
    expect(rendered.cancel).toHaveBeenCalledTimes(1);
  });
});
