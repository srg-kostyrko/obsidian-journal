import { moment } from "obsidian";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { installTestCalendar } from "@/calendar/testing";
import { NoteMetadataService, NotesService, type VaultPath } from "@/infrastructure/host";
import { FakeNoteMetadataService, FakeNotesService } from "@/infrastructure/host/testing";
import { expectOk } from "@/infrastructure/result/testing";
import { journalsCoreModule } from "@/journals/module";
import { overrideWith, testContainer } from "@/testing";

import { tasksCoreModule } from "../../module";
import { buildTaskItem } from "../../testing";

import { NotePropertyTicker } from "./tick";

import type { TaskStatus } from "../../types";

const PATH = "Tasks/Ship it.md" as VaultPath;

function localOffset(at: Date): string {
  const minutes = -at.getTimezoneOffset();
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}
const NOW = new Date(2026, 9, 19, 14, 5, 9);
const MODIFIED = `2026-10-19T14:05:09${localOffset(NOW)}`;

function noteItem(status: TaskStatus = "todo") {
  return buildTaskItem({
    provider: "note-property",
    key: `note-property:${PATH}`,
    path: PATH,
    status,
    relations: ["date"],
    capabilities: { movable: false, stampable: false, retargetable: true },
    display: { kind: "note", path: PATH, title: "Ship it" },
  });
}

describe("NotePropertyTicker under a native-digit locale", () => {
  let prior: string;

  beforeAll(async () => {
    // @ts-expect-error -- moment ships no type declarations for its locale subpath modules.
    await import("moment/locale/ar");
    prior = moment.locale();
    moment.locale("ar");
    installTestCalendar();
  });

  afterAll(() => {
    moment.locale(prior);
  });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stamps completion and modified dates with ASCII digits", async () => {
    const notes = new FakeNotesService();
    const metadata = new FakeNoteMetadataService();
    const frontmatter = { status: "open", due: "2026-10-21", tags: ["task"] };
    notes.seed(PATH, "", frontmatter);
    metadata.setMetadata(PATH, { title: "Ship it", tags: ["#task"], properties: frontmatter });
    const { resolve } = await testContainer({
      modules: [journalsCoreModule, tasksCoreModule],
      data: { tasksNoteProperty: { enabled: true } },
      overrides: [overrideWith(NotesService, notes as never), overrideWith(NoteMetadataService, metadata as never)],
    });

    expectOk(await resolve(NotePropertyTicker).toggle(noteItem("todo")));

    expect(notes.frontmatterOf(PATH)).toEqual({
      status: "done",
      due: "2026-10-21",
      tags: ["task"],
      completedDate: "2026-10-19",
      dateModified: MODIFIED,
    });
  });
});
