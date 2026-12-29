import { convertPropertyDecorations } from "@/decorations/prompt-conversion";
import { m } from "@/i18n";
import { inject } from "@/infrastructure/di";
import { UserAborted, type Flow, type FlowError } from "@/infrastructure/flows";
import { NoticeService } from "@/infrastructure/host";
import { ModalService } from "@/infrastructure/host/modals";
import { AsyncResult, attempt, Err, Ok, type Result } from "@/infrastructure/result";
import type { JournalConfig } from "@/journals/config";
import { PromptChangedFlowError, toFlowError, UnknownJournalError } from "@/journals/errors";
import { NoteConnectionService } from "@/journals/notes/note-connection";
import { JournalsRepository } from "@/journals/repository";
import type { RoutineId } from "@/journals/routines/config";
import { conversionBlocker, routineFromPrompt, type ChoicePrompt } from "@/journals/routines/from-prompt";
import { withRoutine } from "@/journals/routines/with-routine";

import { convertPromptModal } from "../ui/modals";

/** What a mapping was made against. Compared as text, since the stored question is one live object. */
function mappingBasis(prompt: ChoicePrompt): string {
  return JSON.stringify([prompt.frontmatterKey, prompt.options.map(({ label, value }) => [label, value])]);
}

/** Turns a choice question into a rating routine, taking its stored answers and the rules about them along. */
export class ConvertPromptFlow implements Flow<
  { journalName: string; variable: string },
  { id: RoutineId },
  FlowError
> {
  readonly #modals = inject(ModalService);
  readonly #repository = inject(JournalsRepository);
  readonly #connection = inject(NoteConnectionService);
  readonly #notices = inject(NoticeService);
  /** Journals whose notes are being rewritten. A second mapping over the same answers would mix two scales. */
  readonly #rewriting = new Set<string>();

  #config(journalName: string): Result<JournalConfig, FlowError> {
    return this.#repository.get(journalName).okOrElse(() => toFlowError(new UnknownJournalError(journalName)));
  }

  #question(journalName: string, variable: string): Result<ChoicePrompt, FlowError> {
    return this.#config(journalName).flatMap((config) => {
      const prompt = config.prompts.find((candidate) => candidate.variable === variable);
      return prompt?.type === "select"
        ? new Ok(prompt)
        : new Err<ChoicePrompt, FlowError>(new PromptChangedFlowError(journalName, variable));
    });
  }

  #unchanged(
    journalName: string,
    variable: string,
    shown: string,
  ): Result<{ config: JournalConfig; prompt: ChoicePrompt }, FlowError> {
    return this.#config(journalName).flatMap((config) =>
      this.#question(journalName, variable).flatMap((prompt) =>
        mappingBasis(prompt) === shown && conversionBlocker(config, prompt) === undefined
          ? new Ok({ config, prompt })
          : new Err<{ config: JournalConfig; prompt: ChoicePrompt }, FlowError>(
              new PromptChangedFlowError(journalName, variable),
            ),
      ),
    );
  }

  execute({
    journalName,
    variable,
  }: {
    journalName: string;
    variable: string;
  }): AsyncResult<{ id: RoutineId }, FlowError> {
    const found = this.#question(journalName, variable);
    if (found.isErr()) return AsyncResult.err(found.error);
    const shown = mappingBasis(found.value);
    return attempt.in(this, async function* (this: ConvertPromptFlow) {
      const draft = yield* this.#modals
        .open(convertPromptModal, { journalName, variable })
        .mapErr(() => new UserAborted("convert-prompt-modal"));

      const { prompt } = yield* this.#unchanged(journalName, variable, shown);
      if (this.#rewriting.has(journalName)) yield* new Err(new PromptChangedFlowError(journalName, variable));
      const routine = routineFromPrompt(prompt, draft);

      // Notes before settings: while the question is still there, an interrupted run can be repeated.
      this.#rewriting.add(journalName);
      let failed: number;
      try {
        ({ failed } = yield* this.#connection.convertAnswers(journalName, routine.frontmatterKey, draft.points));
      } finally {
        this.#rewriting.delete(journalName);
      }

      // Checked again across the walk, which can take a while on a long-kept journal: a question that
      // changed or was already replaced meanwhile is not this mapping's to remove.
      const { config } = yield* this.#unchanged(journalName, variable, shown).mapErr((error) =>
        error instanceof PromptChangedFlowError
          ? new PromptChangedFlowError(journalName, variable, m.journal_prompt_convert_interrupted())
          : error,
      );
      this.#repository.update(journalName, {
        prompts: config.prompts.filter((candidate) => candidate.variable !== variable),
        routines: withRoutine(config.routines, routine),
        decorations: convertPropertyDecorations(config.decorations, {
          property: routine.frontmatterKey,
          routineId: routine.id,
          points: draft.points,
        }).decorations,
      });
      if (failed > 0) this.#notices.show(m.journal_prompt_convert_failed({ count: failed }));
      return { id: routine.id };
    });
  }
}
