import type { CalendarDate } from "@/calendar";
import { inject } from "@/infrastructure/di";

import { CycleService } from "../cycle";
import { JournalsIndex } from "../journals-index";
import { periodBoundsOf } from "../notelets/listing";
import { periodLabelOf } from "../notelets/ui/period-label";
import { JournalsRepository } from "../repository";

import { RoutineValueService, type RoutineTarget } from "./values";

export interface RecordableRoutines {
  readonly target: RoutineTarget;
  readonly periodLabel: string;
}

export class RoutineRecorder {
  readonly #journals = inject(JournalsRepository);
  readonly #index = inject(JournalsIndex);
  readonly #cycle = inject(CycleService);
  readonly #values = inject(RoutineValueService);

  hasRoutines(): boolean {
    return [...this.#journals.find()].some((journal) => journal.routines.length > 0);
  }

  recordable(date: CalendarDate, journalNames?: readonly string[]): readonly RecordableRoutines[] {
    const dependencies = { journals: this.#journals, index: this.#index, cycle: this.#cycle };
    return [...this.#journals.find()].flatMap((journal) => {
      if (journal.routines.length === 0) return [];
      if (journalNames !== undefined && !journalNames.includes(journal.name)) return [];
      const anchor = this.#cycle.anchorOf(journal.name, date).getOrUndefined();
      if (anchor === undefined) return [];
      const target = { journalName: journal.name, anchor };
      // A note already outside the timeline can still be recorded on; only creating one there cannot.
      if (this.#values.notePathFor(target).isNone() && !this.#values.canCreate(target)) return [];
      const bounds = periodBoundsOf(dependencies, journal.name, anchor);
      return bounds === undefined ? [] : [{ target, periodLabel: periodLabelOf(bounds) }];
    });
  }
}
