import { inject } from "@/infrastructure/di";
import { UserAborted, type Flow, type FlowError } from "@/infrastructure/flows";
import { ModalService } from "@/infrastructure/host/modals";
import { AsyncResult, attempt, Err } from "@/infrastructure/result";
import { toFlowError, UnknownJournalError, UnknownRoutineError } from "@/journals/errors";
import { NoteConnectionService } from "@/journals/notes/note-connection";
import { JournalsRepository } from "@/journals/repository";
import type { RoutineId } from "@/journals/routines/config";
import { withRoutine } from "@/journals/routines/with-routine";

import { editRoutineModal } from "../ui/modals";

export class EditRoutineFlow implements Flow<
  { journalName: string; routineId?: RoutineId },
  { id: RoutineId },
  FlowError
> {
  readonly #modals = inject(ModalService);
  readonly #repository = inject(JournalsRepository);
  readonly #connection = inject(NoteConnectionService);

  execute(parameters: { journalName: string; routineId?: RoutineId }): AsyncResult<{ id: RoutineId }, FlowError> {
    const { journalName, routineId } = parameters;
    const configOpt = this.#repository.get(journalName);
    if (configOpt.isNone()) {
      return AsyncResult.err(toFlowError(new UnknownJournalError(journalName)));
    }
    if (routineId !== undefined && configOpt.value.routines.every((routine) => routine.id !== routineId)) {
      return AsyncResult.err(toFlowError(new UnknownRoutineError(journalName, routineId)));
    }
    return attempt.in(this, async function* (this: EditRoutineFlow) {
      const routine = yield* this.#modals
        .open(editRoutineModal, { journalName, routineId })
        .mapErr(() => new UserAborted("edit-routine-modal"));

      // Re-read across the await: the journal or the routine may be gone, or its siblings changed
      // by a sync merge, by the time the modal closes.
      const config = this.#repository.get(journalName).getOrUndefined();
      if (config === undefined) {
        return yield* new Err(toFlowError(new UnknownJournalError(journalName)));
      }
      const current = config.routines.find((existing) => existing.id === routineId);
      if (routineId !== undefined && current === undefined) {
        return yield* new Err(toFlowError(new UnknownRoutineError(journalName, routineId)));
      }
      this.#repository.update(journalName, { routines: withRoutine(config.routines, routine) });
      if (current !== undefined && current.frontmatterKey !== routine.frontmatterKey) {
        yield* this.#connection.moveRoutineValues(journalName, current.frontmatterKey, routine.frontmatterKey);
      }
      return { id: routine.id };
    });
  }
}
