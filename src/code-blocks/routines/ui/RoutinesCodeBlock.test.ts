import { screen } from "@testing-library/vue";
import { beforeAll, describe, expect, it } from "vitest";
import { nextTick } from "vue";

import type { AnchorString } from "@/calendar";
import { initLocale, m } from "@/i18n";
import { NoteMetadataService, NotesService, type VaultPath } from "@/infrastructure/host";
import { FakeNoteMetadataService, FakeNotesService } from "@/infrastructure/host/testing";
import { JournalsIndex, JournalsRepository } from "@/journals";
import { journalsCoreModule } from "@/journals/module";
import type { Routine, RoutineId } from "@/journals/routines/config";
import { fixedJournal } from "@/journals/testing";
import { shelvesCoreModule } from "@/shelves/module";
import { overrideWith, testContainer, type TestHarness } from "@/testing";

import RoutinesCodeBlock from "./RoutinesCodeBlock.vue";

import type { RoutinesFenceConfig } from "../routines-config";

const DAY = "2026-08-12" as AnchorString;
const HOST = "Daily/2026-08-12.md" as VaultPath;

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

const withRoutines = fixedJournal("Daily", { type: "day" }, { routines: [mood, slept] });
const noRoutines = fixedJournal("Daily", { type: "day" });

interface Setup {
  harness: TestHarness;
  notes: FakeNotesService;
  metadata: FakeNoteMetadataService;
}

async function mount(
  options: { path?: VaultPath; config?: Partial<RoutinesFenceConfig>; journal?: typeof withRoutines } = {},
): Promise<Setup> {
  const notes = new FakeNotesService();
  const metadata = new FakeNoteMetadataService();
  const harness = await testContainer({
    modules: [journalsCoreModule, shelvesCoreModule],
    data: { journals: { Daily: options.journal ?? withRoutines }, shelves: {} },
    overrides: [
      overrideWith(NotesService, notes as unknown as NotesService),
      overrideWith(NoteMetadataService, metadata as unknown as NoteMetadataService),
    ],
  });
  notes.seed(HOST, "", {});
  metadata.setMetadata(HOST, { title: "2026-08-12", tags: [], properties: {} });
  harness.render(RoutinesCodeBlock, {
    props: { path: options.path ?? HOST, config: { layout: "rows", routines: [], ...options.config } },
  });
  return { harness, notes, metadata };
}

function seedHost(harness: TestHarness): void {
  harness.resolve(JournalsIndex).register({ journalName: "Daily", anchor: DAY, path: HOST });
}

const toggle = (name: string): HTMLElement => screen.getByRole("button", { name: new RegExp(`^${name}`) });

describe("RoutinesCodeBlock", () => {
  beforeAll(() => initLocale("en"));

  it("says so when the note is not a journal note", async () => {
    await mount({ path: "Inbox/loose.md" as VaultPath });
    expect(screen.getByText(m.code_blocks_routines_not_connected())).toBeTruthy();
  });

  it("says so when the host is a notelet", async () => {
    const { harness } = await mount();
    harness.resolve(JournalsIndex).register({
      kind: "notelet",
      journalName: "Daily",
      anchor: DAY,
      path: HOST,
      typeName: "Meeting",
      typeId: "nt_meeting" as never,
    });
    await nextTick();
    expect(screen.getByText(m.code_blocks_routines_not_connected())).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says so when the index names a journal no longer in the repository", async () => {
    const { harness } = await mount();
    harness.resolve(JournalsIndex).register({ journalName: "Gone", anchor: DAY, path: HOST });
    await nextTick();
    expect(screen.getByText(m.code_blocks_routines_not_connected())).toBeTruthy();
  });

  it("says so when the journal has no routines", async () => {
    const { harness } = await mount({ journal: noRoutines });
    seedHost(harness);
    await nextTick();
    expect(screen.getByText(m.code_blocks_routines_none())).toBeTruthy();
  });

  it("lists unknown lines for the keys a fence names in a journal with no routines", async () => {
    const { harness } = await mount({ journal: noRoutines, config: { routines: ["mood", "slept"] } });
    seedHost(harness);
    await nextTick();
    expect(screen.getByText(m.routine_row_unknown({ key: "mood" }))).toBeTruthy();
    expect(screen.getByText(m.routine_row_unknown({ key: "slept" }))).toBeTruthy();
    expect(screen.queryByText(m.code_blocks_routines_none())).toBeNull();
  });

  it("passes the inline layout through to the rows", async () => {
    const { harness } = await mount({ config: { layout: "inline" } });
    seedHost(harness);
    await nextTick();
    expect(document.querySelector(".journal-routine-rows--inline")).not.toBeNull();
    expect(document.querySelector(".journal-routine-rows--rows")).toBeNull();
  });

  it("renders a row per routine on a period note", async () => {
    const { harness } = await mount();
    seedHost(harness);
    await nextTick();
    expect(toggle("Mood")).toBeTruthy();
    expect(toggle("Slept")).toBeTruthy();
  });

  it("renders only the named routines, in the fence's order", async () => {
    const { harness } = await mount({ config: { routines: ["slept", "mood"] } });
    seedHost(harness);
    await nextTick();
    const names = screen.getAllByRole("button").map((b) => b.textContent);
    expect(names[0]).toContain("Slept");
    expect(names[1]).toContain("Mood");
  });

  it("follows the note when another writer changes its metadata", async () => {
    const { harness, metadata, notes } = await mount();
    seedHost(harness);
    await nextTick();
    metadata.setMetadata(HOST, { title: "2026-08-12", tags: [], properties: { mood: 3 } });
    notes.emitMetadataChanged(HOST);
    await nextTick();
    expect(toggle("Mood").textContent).toContain("3");
  });

  it("turns a named routine into an unknown line when its property name is renamed", async () => {
    const { harness } = await mount({ config: { routines: ["mood"] } });
    seedHost(harness);
    await nextTick();
    expect(toggle("Mood")).toBeTruthy();
    harness.resolve(JournalsRepository).update("Daily", { routines: [{ ...mood, frontmatterKey: "feeling" }, slept] });
    await nextTick();
    expect(screen.getByText(m.routine_row_unknown({ key: "mood" }))).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Mood/ })).toBeNull();
  });
});
