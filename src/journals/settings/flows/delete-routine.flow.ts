import { dropRoutine } from "@/decorations/routine-cascade";
import { inject } from "@/infrastructure/di";
import { UserAborted, type Flow, type FlowError } from "@/infrastructure/flows";
import { ModalService } from "@/infrastructure/host/modals";
import { AsyncResult, attempt, Err, Ok, type Result } from "@/infrastructure/result";
import type { JournalConfig } from "@/journals/config";
import { toFlowError, UnknownJournalError, UnknownRoutineError } from "@/journals/errors";
import { JournalsRepository } from "@/journals/repository";
import type { Routine, RoutineId } from "@/journals/routines/config";

import { deleteRoutineModal } from "../ui/modals";

interface Found {
  readonly config: JournalConfig;
  readonly routine: Routine;
}

/** Removes a routine from its journal. Values already recorded in notes stay where they are. */
export class DeleteRoutineFlow implements Flow<{ journalName: string; routineId: RoutineId }, void, FlowError> {
  readonly #modals = inject(ModalService);
  readonly #repository = inject(JournalsRepository);

  #find(journalName: string, routineId: RoutineId): Result<Found, FlowError> {
    const config = this.#repository.get(journalName).getOrUndefined();
    if (config === undefined) return new Err(toFlowError(new UnknownJournalError(journalName)));
    const routine = config.routines.find((candidate) => candidate.id === routineId);
    if (routine === undefined) return new Err(toFlowError(new UnknownRoutineError(journalName, routineId)));
    return new Ok({ config, routine });
  }

  execute({ journalName, routineId }: { journalName: string; routineId: RoutineId }): AsyncResult<void, FlowError> {
    const found = this.#find(journalName, routineId);
    if (found.isErr()) return AsyncResult.err(found.error);
    const { config: opened, routine } = found.value;
    return attempt.in(this, async function* (this: DeleteRoutineFlow) {
      let config = opened;
      if (dropRoutine(config.decorations, routineId).changed) {
        yield* this.#modals
          .open(deleteRoutineModal, { journalName, routineId, routineName: routine.name })
          .mapErr(() => new UserAborted("delete-routine-modal"));
        // Re-read across the await: a sync merge can change the journal while the dialog is open.
        ({ config } = yield* this.#find(journalName, routineId));
      }
      this.#repository.update(journalName, {
        routines: config.routines.filter((candidate) => candidate.id !== routineId),
        decorations: dropRoutine(config.decorations, routineId).decorations,
      });
    });
  }
}
