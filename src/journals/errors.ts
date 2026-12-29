import type { AnchorString } from "@/calendar";
import { m } from "@/i18n";
import { FlowError, type BenignFlowError, type UserFacingFlowError } from "@/infrastructure/flows";

import type { RoutineId } from "./routines/config";

export class JournalsError extends Error {
  override name = "JournalsError";
}

export class JournalNotFoundError extends JournalsError {
  override name = "JournalNotFoundError" as const;

  constructor(readonly journalName: string) {
    super(`Journal not found: ${journalName}`);
  }
}

export class NoJournalsError extends JournalsError implements BenignFlowError {
  override name = "NoJournalsError" as const;
  readonly benign = true as const;

  constructor() {
    super("No journals are configured");
  }
}

export class NoteletTypeNotFoundError extends JournalsError {
  override name = "NoteletTypeNotFoundError" as const;

  constructor(
    readonly journalName: string,
    readonly typeId: string,
  ) {
    super(`Notelet type not found in ${journalName}: ${typeId}`);
  }
}

export class OutOfTimelineError extends JournalsError {
  override name = "OutOfTimelineError" as const;

  constructor(
    readonly journalName: string,
    readonly anchor: AnchorString,
  ) {
    super(`Journal ${journalName} does not write the period at ${anchor}`);
  }
}

export class InvalidJournalNameError extends Error {
  readonly kind = "invalid-name" as const;
  constructor(public readonly attemptedName: string) {
    super(`Invalid journal name: ${JSON.stringify(attemptedName)}`);
    this.name = "InvalidJournalNameError";
  }
}

export class JournalNameTakenError extends Error {
  readonly kind = "name-taken" as const;
  constructor(public readonly name: string) {
    super(`Journal name already in use: ${name}`);
  }
}

export class UnknownJournalError extends Error {
  readonly kind = "unknown-journal" as const;
  constructor(public readonly journalName: string) {
    super(`Unknown journal: ${journalName}`);
    this.name = "UnknownJournalError";
  }
}

export class UnknownSequenceSourceError extends Error {
  readonly kind = "unknown-sequence-source" as const;
  constructor(
    public readonly journalName: string,
    public readonly sourceIndex: number,
  ) {
    super(`Unknown sequence source ${sourceIndex} on journal ${journalName}`);
    this.name = "UnknownSequenceSourceError";
  }
}

export class UnknownPromptError extends Error {
  readonly kind = "unknown-prompt" as const;
  constructor(
    public readonly journalName: string,
    public readonly promptIndex: number,
  ) {
    super(`Unknown prompt ${promptIndex} on journal ${journalName}`);
    this.name = "UnknownPromptError";
  }
}

export class UnknownRoutineError extends Error {
  readonly kind = "unknown-routine" as const;
  constructor(
    public readonly journalName: string,
    public readonly routineId: RoutineId,
  ) {
    super(`Unknown routine ${routineId} on journal ${journalName}`);
    this.name = "UnknownRoutineError";
  }
}

export class InvalidJournalUpdateError extends Error {
  readonly kind = "invalid-update" as const;
  constructor(public readonly journalName: string) {
    super(`Invalid update for journal ${journalName}: name field is immutable via update — use rename`);
    this.name = "InvalidJournalUpdateError";
  }
}

export type JournalLifecycleError =
  | InvalidJournalNameError
  | JournalNameTakenError
  | UnknownJournalError
  | UnknownSequenceSourceError
  | UnknownPromptError
  | UnknownRoutineError
  | InvalidJournalUpdateError;

export class JournalLifecycleFlowError extends FlowError {
  readonly kind = "journal-lifecycle" as const;
  constructor(public override readonly cause: JournalLifecycleError) {
    super(cause.message);
    this.name = "JournalLifecycleFlowError";
  }
}

export function toFlowError(cause: JournalLifecycleError): JournalLifecycleFlowError {
  return new JournalLifecycleFlowError(cause);
}

/** The question a dialog was opened on is no longer the one it showed, so nothing it answered applies. */
export class PromptChangedFlowError extends FlowError implements UserFacingFlowError {
  readonly kind = "prompt-changed" as const;

  constructor(
    readonly journalName: string,
    readonly variable: string,
    readonly userNotice: string = m.journal_prompt_convert_changed(),
  ) {
    super(`Question ${variable} on journal ${journalName} changed while it was being converted`);
    this.name = "PromptChangedFlowError";
  }
}
