import { CalendarDate } from "@/calendar";
import { m } from "@/i18n";
import { inject } from "@/infrastructure/di";
import { CommandService, NoticeService, WorkspaceService } from "@/infrastructure/host";

import { JournalsIndex } from "../journals-index";
import { isNotelet } from "../types";

import { RoutineRecorder, type RecordableRoutines } from "./routine-recorder";

export class RecordRoutinesCommand {
  readonly #commands = inject(CommandService);
  readonly #workspace = inject(WorkspaceService);
  readonly #notices = inject(NoticeService);
  readonly #index = inject(JournalsIndex);
  readonly #recorder = inject(RoutineRecorder);

  constructor() {
    this.#commands.register({
      id: "record-routines",
      name: m.routine_record_title(),
      check: () => this.#recorder.hasRoutines(),
      execute: () => void this.#run(),
    });
  }

  async #run(): Promise<void> {
    if (!this.#recorder.hasRoutines()) {
      this.#notices.show(m.command_record_no_routines());
      return;
    }
    const openNote = await this.#openNoteEntries();
    const entries = openNote.length > 0 ? openNote : this.#recorder.recordable(CalendarDate.today());
    if (entries.length === 0) {
      this.#notices.show(m.command_record_no_period());
      return;
    }
    this.#recorder.open(entries);
  }

  async #openNoteEntries(): Promise<readonly RecordableRoutines[]> {
    // The note open at the press, not whichever is open once the wait ends.
    const pressedIn = this.#workspace.activeNote();
    // Until the startup scan lands the index is empty rather than authoritative, and the open
    // note would read as no journal's.
    await this.#index.whenReady();
    const entry = pressedIn.flatMap((path) => this.#index.entryByPath(path)).getOrUndefined();
    if (entry === undefined || isNotelet(entry)) return [];
    return this.#recorder
      .recordable(CalendarDate.fromAnchor(entry.anchor), [entry.journalName])
      .map((recordable) => ({ ...recordable, target: { ...recordable.target, path: entry.path } }));
  }
}
