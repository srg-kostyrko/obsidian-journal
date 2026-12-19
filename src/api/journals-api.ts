import { match } from "ts-pattern";

import type { CalendarDate, AnchorString } from "@/calendar";
import { inject } from "@/infrastructure/di";
import { Flows, UserAborted } from "@/infrastructure/flows";
import { NoteStructureService, NotesService, WorkspaceOpenError, WorkspaceService } from "@/infrastructure/host";
import type { VaultPath } from "@/infrastructure/host";
import { NoteFileService } from "@/infrastructure/host/internal/note-file-service";
import { Option } from "@/infrastructure/result";
import { CycleService } from "@/journals/cycle";
import { NoteletTypeNotFoundError, OutOfTimelineError } from "@/journals/errors";
import { EnsureJournalEntryFlow, JournalDateResolver, OpenJournalEntryFlow } from "@/journals/flows";
import type { ApplicableJournal } from "@/journals/flows";
import { FrontmatterService } from "@/journals/frontmatter";
import { JournalsIndex } from "@/journals/journals-index";
import { noteletTypeByName } from "@/journals/notelets/config";
import { CreateNoteletFlow } from "@/journals/notelets/flows/create-notelet.flow";
import { buildNoteletListing } from "@/journals/notelets/listing";
import type { NoteletListing } from "@/journals/notelets/listing";
import { NotePathService } from "@/journals/notes/note-path";
import { readAnswerInput } from "@/journals/prompts/answer-input";
import type { PromptAnswer } from "@/journals/prompts/config";
import { PromptsUnansweredError } from "@/journals/prompts/errors";
import type { PromptOwner } from "@/journals/prompts/prompts-in-path";
import { JournalsRepository } from "@/journals/repository";
import { TimelineService } from "@/journals/timeline";
import { JournalsEventsToken } from "@/journals/tokens";
import { isNotelet, periodEntryOf } from "@/journals/types";
import type { NoteletEntry } from "@/journals/types";
import { ShelvesRepository } from "@/shelves/repository";
import { ShelvesService } from "@/shelves/service";
import { taskDateChoices } from "@/tasks/date-choice";
import { buildTaskListing } from "@/tasks/listing";
import type { TaskListingDependencies, TaskListingRow } from "@/tasks/listing";
import { TaskProviderRegistry } from "@/tasks/provider-registry";
import { DEFAULT_TASK_QUERY } from "@/tasks/query";
import type { TaskQuery } from "@/tasks/query";
import { taskRollupScope } from "@/tasks/rollup-scope";
import { isExcluded } from "@/tasks/status";
import { TaskIndex } from "@/tasks/task-index";
import { TaskVisibility } from "@/tasks/visibility";

import { normalizeSelector, toCalendarDate, toJournalInfo } from "./convert";
import { ApiError } from "./errors";

import type {
  CreateNoteletOptions,
  DateInput,
  DateRange,
  EnsureNoteOptions,
  EnsureResult,
  ExistingJournalNote,
  JournalInfo,
  JournalNote,
  JournalSelector,
  JournalsApi,
  JournalsApiEvents,
  NoteletNote,
  OpenNoteletOptions,
  OpenNoteOptions,
  TaskItem,
  TasksForOptions,
} from "./public-api";
import type { TFile } from "obsidian";

const API_VERSION = 1;

const KEY_SEPARATOR = "\u{0}";

function describeDateInput(input: DateInput): string {
  if (typeof input === "string") return `"${input}"`;
  if (input instanceof Date) return "an invalid Date";
  return "the given date-like value";
}

const TASK_DATE_CHOICES = new Set<string>(taskDateChoices);

// The flat keys desugar exactly as the journal-tasks fence's do (toTaskQuery): a status is emitted
// only when given, because a query condition replaces the journal's own condition of that type.
function taskQueryFor(options: TasksForOptions | undefined): TaskQuery {
  // A JavaScript caller is not held to the type, and an unknown date would match no task note at all.
  if (options?.date !== undefined && !TASK_DATE_CHOICES.has(options.date)) {
    throw new ApiError("invalid-option", `date must be one of ${taskDateChoices.join(", ")}`);
  }
  return {
    scope: {
      provider: [],
      source: options?.source ?? DEFAULT_TASK_QUERY.scope.source,
      depth: options?.depth ?? DEFAULT_TASK_QUERY.scope.depth,
    },
    filter: {
      mode: "and",
      conditions:
        options?.status === undefined ? [] : [{ type: "status", condition: "is", statuses: [options.status] }],
    },
    sort: "document",
    date: options?.date ?? DEFAULT_TASK_QUERY.date,
  };
}

export class JournalsApiService implements JournalsApi {
  readonly #journals = inject(JournalsRepository);
  readonly #journalEvents = inject(JournalsEventsToken);
  readonly #shelves = inject(ShelvesService);
  readonly #shelfConfigs = inject(ShelvesRepository);
  readonly #tasks = inject(TaskIndex);
  readonly #taskProviders = inject(TaskProviderRegistry);
  readonly #cycle = inject(CycleService);
  readonly #timeline = inject(TimelineService);
  readonly #index = inject(JournalsIndex);
  readonly #frontmatter = inject(FrontmatterService);
  readonly #paths = inject(NotePathService);
  readonly #files = inject(NoteFileService);
  readonly #notes = inject(NotesService);
  readonly #resolver = inject(JournalDateResolver);
  readonly #flows = inject(Flows);
  readonly #workspace = inject(WorkspaceService);
  readonly #inFlight = new Map<string, { readonly request: string; readonly promise: Promise<EnsureResult> }[]>();
  readonly #noteletListingDependencies = { journals: this.#journals, index: this.#index, cycle: this.#cycle };
  readonly #taskListingDependencies: TaskListingDependencies = {
    journals: this.#journals,
    index: this.#index,
    cycle: this.#cycle,
    structure: inject(NoteStructureService),
    tasks: this.#tasks,
    visibility: inject(TaskVisibility),
  };
  readonly #unloaded: Promise<never>;
  #rejectUnloaded: ((reason: unknown) => void) | undefined;
  #disposed = false;

  #linkTextFor = (path: string): string | undefined => {
    const vaultPath = path as VaultPath;
    return this.#notes.find(vaultPath).isSome() ? this.#notes.linkTextFor(vaultPath) : undefined;
  };

  readonly apiVersion = API_VERSION;

  constructor() {
    this.#unloaded = new Promise<never>((_, reject) => {
      this.#rejectUnloaded = reject;
    });
    // Nothing may be awaiting it at disposal time; without a terminal handler that
    // rejection surfaces as an unhandled rejection in the host.
    void this.#unloaded.catch(() => null);
  }

  #assertLoaded(): void {
    if (this.#disposed) throw new ApiError("plugin-unloaded", "Journals has been unloaded");
  }

  // listJournals/journalInfo read the settings-backed repository, which is populated before
  // `api` is even assigned; only the index reads wait, because the index is filled by a
  // whole-vault walk that takes seconds and answers "no note" for real notes until it lands.
  async #readyForNotes(): Promise<void> {
    this.#assertLoaded();
    // whenReady never settles if readiness never arrives, so a consumer awaiting a call
    // when the user disables Journals would hang forever inside their own plugin.
    await Promise.race([this.#index.whenReady(), this.#unloaded]);
    this.#assertLoaded();
  }

  async #readyForTasks(): Promise<void> {
    await this.#readyForNotes();
    await Promise.race([this.#taskProviders.whenFilled(), this.#unloaded]);
    this.#assertLoaded();
  }

  #date(input: DateInput): CalendarDate {
    const parsed = toCalendarDate(input);
    if (parsed.isNone()) throw new ApiError("invalid-date", `Could not read a date from ${describeDateInput(input)}`);
    return parsed.value;
  }

  #select(selector: JournalSelector | undefined): string[] {
    const normalized = normalizeSelector(selector);
    return [...this.#journals.find().entries()]
      .filter(([name, config]) => {
        if (normalized.journal !== undefined && normalized.journal !== name) return false;
        if (normalized.writeType !== undefined && normalized.writeType !== config.write.type) return false;
        if (normalized.shelf !== undefined && (normalized.shelf ?? "") !== this.#shelves.shelfOf(name)) return false;
        return true;
      })
      .map(([name]) => name);
  }

  #renderedPath(name: string, anchor: AnchorString): string | null {
    const metadata = this.#frontmatter.buildMetadata(name, anchor);
    if (metadata.kind === "err") return null;
    const path = this.#paths.pathFor(name, metadata.value);
    return path.kind === "err" ? null : path.value;
  }

  // The same rule as NotePathService.resolvedPathFor, spelled out here because the entry lookup
  // is already done for `file` and the timeline gate applies only to the rendered branch:
  // a connected note the user has since moved keeps its real path, and the rendered template
  // answers only for a note that does not exist yet.
  #pathOf(name: string, anchor: AnchorString, existingPath: string | null): string | null {
    if (existingPath !== null) return existingPath;
    return this.#timeline.contains(name, anchor) ? this.#renderedPath(name, anchor) : null;
  }

  #noteAt(name: string, date: CalendarDate): JournalNote | null {
    const anchorOption = this.#cycle.anchorOf(name, date);
    if (anchorOption.isNone()) return null;
    return this.#noteAtAnchor(name, anchorOption.value);
  }

  // Null for an inverted window rather than an empty one, so "from after to" answers nothing
  // whatever the journals' cycles are: anchoring both ends first would collapse a backwards
  // same-period window onto one valid anchor and report that period as a match.
  #window(range: DateRange): readonly [CalendarDate, CalendarDate] | null {
    const from = this.#date(range.from);
    const to = this.#date(range.to);
    return from.toAnchor() > to.toAnchor() ? null : [from, to];
  }

  // getRange compares anchors, so the window's start has to be the anchor of the period holding
  // it — the raw date would drop the leading period every partial window opens in.
  #existingAnchors(name: string, window: readonly [CalendarDate, CalendarDate] | undefined): readonly AnchorString[] {
    if (window === undefined) return [...this.#index.entriesFor(name)].map(([anchor]) => anchor);
    const start = this.#cycle.anchorOf(name, window[0]);
    if (start.isNone()) return [];
    const from = window[0].toAnchor();
    // Widening the bound is what catches the leading period, and overlapsFrom is what keeps the
    // widening honest: a shortened custom interval can hold the window's start date without
    // still being open on it.
    return [...this.#index.getRange(name, start.value, window[1].toAnchor()).keys()].filter((anchor) =>
      this.#cycle.overlapsFrom(name, anchor, from),
    );
  }

  #periodDates(name: string, anchor: AnchorString): { displayDate: string; endDate: string } | null {
    const display = this.#cycle.representativeOf(name, anchor);
    const end = this.#cycle.endOf(name, anchor);
    if (display.isNone() || end.isNone()) return null;
    return { displayDate: display.value.toAnchor(), endDate: end.value.toAnchor() };
  }

  #noteletFrom(entry: NoteletEntry, file: TFile): NoteletNote | null {
    const dates = this.#periodDates(entry.journalName, entry.anchor);
    if (dates === null) return null;
    return {
      journal: entry.journalName,
      type: entry.typeName,
      date: entry.anchor,
      ...dates,
      path: entry.path,
      file,
      counter: entry.counter ?? null,
    };
  }

  // Kept off both call sites because the type filter is the subtle half: it matches the stored
  // name rather than a resolved id, so a type deleted in "keep" mode — whose notes carry a name
  // the config no longer holds, and no id — stays reachable by the name a caller has.
  #noteletsFromListing(listing: NoteletListing, type: string | undefined): readonly NoteletNote[] {
    return listing.periods
      .flatMap((period) => period.types)
      .filter((group) => type === undefined || group.typeName === type)
      .flatMap((group) => group.notelets)
      .flatMap((entry) => {
        const file = this.#files.resolve(entry.path);
        if (file === null) return [];
        const note = this.#noteletFrom(entry, file);
        return note === null ? [] : [note];
      });
  }

  #noteAtAnchor(name: string, anchor: AnchorString): JournalNote | null {
    const dates = this.#periodDates(name, anchor);
    if (dates === null) return null;

    const entry = this.#index.entryByAnchor(name, anchor);
    const existingPath = entry.isSome() ? entry.value.path : null;

    return {
      journal: name,
      date: anchor,
      ...dates,
      path: this.#pathOf(name, anchor, existingPath),
      file: existingPath === null ? null : this.#files.resolve(existingPath),
    };
  }

  #existingNoteAt(name: string, anchor: AnchorString): ExistingJournalNote | null {
    const note = this.#noteAtAnchor(name, anchor);
    if (note === null) return null;
    const { path, file } = note;
    // An indexed entry whose file has since gone is not a note the caller can act on, and
    // promising ExistingJournalNote means promising both halves are there.
    return path === null || file === null ? null : { ...note, path, file };
  }

  async #adjacentNotes(
    selector: JournalSelector,
    date: DateInput,
    direction: "previous" | "next",
  ): Promise<readonly ExistingJournalNote[]> {
    await this.#readyForNotes();
    const calendarDate = this.#date(date);
    return this.#select(selector).flatMap((name) => {
      const note = this.#adjacentNote(name, calendarDate, direction);
      return note === null ? [] : [note];
    });
  }

  // Stepping from the period's anchor rather than the date is what keeps the period holding the
  // date out of "previous"; the walk continues past a stale entry so it cannot hide an older note.
  #adjacentNote(name: string, date: CalendarDate, direction: "previous" | "next"): ExistingJournalNote | null {
    const start = this.#cycle.anchorOf(name, date);
    if (start.isNone()) return null;
    let from = start.value;
    for (;;) {
      const path = direction === "previous" ? this.#index.findPrevious(name, from) : this.#index.findNext(name, from);
      const anchor = path
        .flatMap((found) => this.#index.entryByPath(found))
        .flatMap(periodEntryOf)
        .map((entry) => entry.anchor);
      if (anchor.isNone()) return null;
      const note = this.#existingNoteAt(name, anchor.value);
      if (note !== null) return note;
      from = anchor.value;
    }
  }

  // Eligibility is "a note exists OR the date is in timeline", not the resolver's
  // timeline-only rule. Refusing a note the API just reported as existing would make
  // `ensure` a lie; the calendar's stricter gate is a UI affordance, not a data rule.
  #eligible(names: readonly string[], date: CalendarDate): ApplicableJournal[] {
    return names.flatMap((name) => {
      const resolved = this.#cycle.anchorOf(name, date);
      if (resolved.isNone()) return [];
      const anchor = resolved.value;
      const exists = this.#index.entryByAnchor(name, anchor).isSome();
      if (!exists && !this.#timeline.contains(name, anchor)) return [];
      return [{ name, anchor }];
    });
  }

  // Notelet creation always requires the timeline, so a journal that could only fail must not
  // reach the picker. The period rule ("a note exists OR in timeline") exists so `ensure` cannot
  // refuse a note the API just reported; there is no equivalent here.
  #eligibleForNotelet(names: readonly string[], date: CalendarDate): ApplicableJournal[] {
    return names.flatMap((name) => {
      const resolved = this.#cycle.anchorOf(name, date);
      if (resolved.isNone()) return [];
      return this.#timeline.contains(name, resolved.value) ? [{ name, anchor: resolved.value }] : [];
    });
  }

  async #resolveOne(
    selector: JournalSelector,
    date: DateInput,
    eligibility: "existing-or-timeline" | "timeline" = "existing-or-timeline",
  ): Promise<ApplicableJournal> {
    const calendarDate = this.#date(date);
    const names = this.#select(selector);
    if (names.length === 0) {
      const normalized = normalizeSelector(selector);
      if (normalized.journal !== undefined && this.#journals.get(normalized.journal).isNone()) {
        throw new ApiError("journal-not-found", `Journal not found: ${normalized.journal}`, normalized.journal);
      }
      throw new ApiError("no-matching-journal", "No journal matches that selector");
    }

    const eligible =
      eligibility === "timeline" ? this.#eligibleForNotelet(names, calendarDate) : this.#eligible(names, calendarDate);
    if (eligible.length === 0) {
      // "No period for that date" means the journal is misconfigured for this input;
      // "a period, out of range" is a different answer callers act on differently.
      const mappable = names.some((name) => this.#cycle.anchorOf(name, calendarDate).isSome());
      throw mappable
        ? new ApiError("outside-timeline", "That date is outside the journal's timeline")
        : new ApiError("unmappable-date", "That date cannot be placed in a period of that journal");
    }

    const [only] = eligible;
    if (eligible.length === 1 && only !== undefined) return only;

    const chosen = await this.#resolver.pick(eligible.map((entry) => entry.name));
    if (chosen === null) throw new ApiError("aborted", "The journal picker was dismissed");
    const match = eligible.find((entry) => entry.name === chosen);
    if (match === undefined) throw new ApiError("no-matching-journal", `No journal named ${chosen} matched`);
    return match;
  }

  // Built from the write's own result, never re-read through the index: JournalsIndex only
  // learns about a new note once Obsidian re-parses its frontmatter, so a lookup here
  // reports `file: null` for the note we just created.
  #existing(name: string, anchor: AnchorString, path: string): ExistingJournalNote {
    const dates = this.#periodDates(name, anchor);
    const file = this.#files.resolve(path);
    if (dates === null || file === null) {
      throw new ApiError("creation-failed", `The note for ${name} could not be read back`, name);
    }
    return { journal: name, date: anchor, ...dates, path, file };
  }

  // Built from the write's own result, never re-read through the index — a notelet the index has
  // not re-parsed yet reports as missing.
  #createdNotelet(
    name: string,
    anchor: AnchorString,
    typeName: string,
    path: string,
    counter: number | null,
  ): NoteletNote {
    const dates = this.#periodDates(name, anchor);
    const file = this.#files.resolve(path);
    if (dates === null || file === null) {
      throw new ApiError("creation-failed", `The notelet for ${name} could not be read back`, name);
    }
    return { journal: name, type: typeName, date: anchor, ...dates, path, file, counter };
  }

  // Between the existence check and the write, NoteCreationService may await a confirmation
  // modal — seconds wide. Two callers ensuring the same period would otherwise get two
  // prompts and one NoteAlreadyExistsError. Calls for one period run one after another, and a
  // call identical to any of them shares that run; a different one waits its turn and then does
  // its own, by which point the note exists and nothing prompts again.
  #dedupe(
    name: string,
    anchor: AnchorString,
    request: string,
    run: () => Promise<EnsureResult>,
  ): Promise<EnsureResult> {
    const key = `${name}${KEY_SEPARATOR}${anchor}`;
    const queue = this.#inFlight.get(key) ?? [];
    const same = queue.find((entry) => entry.request === request);
    if (same) return same.promise;
    const settled = queue.at(-1)?.promise.catch(() => null) ?? Promise.resolve(null);
    const started: Promise<EnsureResult> = settled.then(run).finally(() => {
      const rest = (this.#inFlight.get(key) ?? []).filter((entry) => entry.promise !== started);
      if (rest.length === 0) this.#inFlight.delete(key);
      else this.#inFlight.set(key, rest);
    });
    this.#inFlight.set(key, [...queue, { request, promise: started }]);
    return started;
  }

  // Built from the values the flows receive, not the raw options, so a call spelling out a
  // default shares a run with one that omits it. An explicit `confirm` is not a default: omitting
  // it defers to the journal's own setting.
  #request(kind: "ensure" | "open", options: OpenNoteOptions = {}, answers?: Record<string, PromptAnswer>): string {
    return [
      kind,
      options.openMode ?? "active",
      options.pinned === true,
      this.#skipConfirmation(options) ?? "journal",
      this.#unattended(options),
      // Two calls with different answers must not share a run even when nothing else about them
      // differs, or the second's answers would silently apply to the first's already-decided
      // creation: each waits its turn in the per-period queue above and then makes its own
      // decision, by which point NoteCreationService has already registered the first's note in
      // the index, so a repeat for the same period reuses it instead of naming a second one.
      answers === undefined ? "" : JSON.stringify(Object.entries(answers).toSorted(([a], [b]) => a.localeCompare(b))),
    ].join(KEY_SEPARATOR);
  }

  #skipConfirmation(options: { readonly confirm?: boolean } | undefined): boolean | undefined {
    return options?.confirm === undefined ? undefined : !options.confirm;
  }

  #unattended(options: { readonly prompt?: boolean } | undefined): boolean | undefined {
    return options?.prompt === false;
  }

  // Checked before anything is created, and even when the note already exists: the same call
  // must fail the same way whatever state the vault is in. `null` counts as absent — a caller
  // reading a nullable field straight from JSON should not have to filter it out first — but
  // anything else that is not a plain object (its prototype must be `Object.prototype` or
  // `null`; this also rejects an array, a `Date`, or any other class instance) cannot be read as
  // answers keyed by variable, so it is reported the same way a bad individual answer is.
  // Reading is wrapped: a Proxy or a getter can throw arbitrary code during that read, and that
  // must not escape as a raw error either.
  #answers(
    owner: PromptOwner | undefined,
    input: Readonly<Record<string, unknown>> | undefined | null,
    journal: string,
  ): Record<string, PromptAnswer> | undefined {
    if (input === undefined || input === null || owner === undefined) return undefined;
    const notPlainObject = new ApiError(
      "invalid-answers",
      `Invalid answers for ${journal}: answers must be a plain object`,
      journal,
      [{ variable: "", reason: "answers must be a plain object keyed by question variable" }],
    );
    try {
      const prototype: unknown = typeof input === "object" ? Object.getPrototypeOf(input) : undefined;
      if (typeof input !== "object" || (prototype !== null && prototype !== Object.prototype)) throw notPlainObject;
      const read = readAnswerInput(owner, input, this.#linkTextFor);
      if (read.isOk()) return read.value;
      const summary = read.error.map(({ variable, reason }) => `${variable}: ${reason}`).join("; ");
      throw new ApiError("invalid-answers", `Invalid answers for ${journal}: ${summary}`, journal, read.error);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw notPlainObject;
    }
  }

  #toApiError(cause: unknown, journal: string): ApiError {
    if (cause instanceof UserAborted) return new ApiError("aborted", "The operation was cancelled", journal);
    if (cause instanceof WorkspaceOpenError) return new ApiError("open-failed", cause.message, journal);
    if (cause instanceof PromptsUnansweredError) return new ApiError("prompts-required", cause.message, journal);
    return new ApiError("creation-failed", cause instanceof Error ? cause.message : String(cause), journal);
  }

  // Its own wrapper rather than a widened #toApiError: mapping OutOfTimelineError there would
  // change what ensureNote and openNote answer today. The two branches differ in reachability.
  // NoteletTypeNotFoundError is reachable: createNotelet's own type-name guard (below) checks
  // before every await, but FrontmatterService.writeMutator re-resolves the type from the live
  // config after the prompt modal, so a type deleted while that modal is open lands here — tested
  // by "fails with notelet-type-not-found when the type is deleted while the prompt modal is
  // open". OutOfTimelineError stays unreachable today: its only producers are #resolveOne's
  // "timeline" eligibility (refuses before this point) and note-path.ts's linkTargetForDate, which
  // is not on the creation path. The arm is kept anyway so relaxing #eligibleForNotelet later
  // cannot silently downgrade it to creation-failed.
  #toNoteletApiError(cause: unknown, journal: string): ApiError {
    if (cause instanceof OutOfTimelineError) {
      return new ApiError("outside-timeline", cause.message, journal);
    }
    if (cause instanceof NoteletTypeNotFoundError) {
      return new ApiError("notelet-type-not-found", cause.message, journal);
    }
    return this.#toApiError(cause, journal);
  }

  #taskItemFrom(
    row: TaskListingRow,
    taskLines: Map<VaultPath, ReadonlyMap<number, TaskListingRow["item"]>>,
    asked: { readonly journal: string; readonly date: string },
  ): TaskItem | null {
    // A dated row's journal and date are the ones asked about, not its path's owner — a task note
    // at a period note's path would otherwise be reported as that note's own task.
    const dated = row.source.kind === "task-note";
    const indexed = this.#index.entryByPath(row.source.path).getOrUndefined();
    const owner = dated ? undefined : indexed;
    if (!dated && owner === undefined) return null;
    const { item } = row;
    const display = item.display;
    return {
      journal: owner?.journalName ?? asked.journal,
      date: owner?.anchor ?? asked.date,
      path: item.path,
      // Where the task lives, read off its path: the listing tags a row reached by date as
      // "task-note" whatever note holds it, a notelet included.
      source: indexed !== undefined && isNotelet(indexed) ? "notelet" : "note",
      line: display.kind === "line" ? display.line : null,
      text: display.kind === "line" ? (display.markdown ?? "") : display.title,
      status: item.status,
      dates: { ...item.dates },
      relations: [...item.relations],
      parentLine:
        display.kind === "line"
          ? this.#enclosingTaskLine(this.#taskLinesIn(item.path, taskLines), display.parentLine, display.line)
          : null,
    };
  }

  // The structure's parentLine names the enclosing list item whatever it is, and a list starting at
  // line 0 hands a child its own line; only another task in the same note is a parent to report.
  #enclosingTaskLine(
    byLine: ReadonlyMap<number, TaskListingRow["item"]>,
    parentLine: number | null,
    ownLine: number,
  ): number | null {
    if (parentLine === null || parentLine === ownLine) return null;
    const parent = byLine.get(parentLine);
    return parent === undefined || isExcluded(parent.status) ? null : parentLine;
  }

  // Built once per note per call: a note's nested tasks would otherwise each rescan its whole list.
  #taskLinesIn(
    path: VaultPath,
    cache: Map<VaultPath, ReadonlyMap<number, TaskListingRow["item"]>>,
  ): ReadonlyMap<number, TaskListingRow["item"]> {
    const cached = cache.get(path);
    if (cached !== undefined) return cached;
    const byLine = new Map<number, TaskListingRow["item"]>();
    for (const item of this.#tasks.itemsIn(path)) {
      if (item.display.kind === "line") byLine.set(item.display.line, item);
    }
    cache.set(path, byLine);
    return byLine;
  }

  async listJournals(selector?: JournalSelector): Promise<readonly JournalInfo[]> {
    return this.#select(selector).flatMap((name) => {
      const config = this.#journals.get(name);
      return config.isNone() ? [] : [toJournalInfo(name, config.value, this.#shelves.shelfOf(name))];
    });
  }

  async journalInfo(name: string): Promise<JournalInfo | null> {
    const config = this.#journals.get(name);
    return config.isNone() ? null : toJournalInfo(name, config.value, this.#shelves.shelfOf(name));
  }

  async notesFor(selector: JournalSelector, date: DateInput): Promise<readonly JournalNote[]> {
    await this.#readyForNotes();
    const calendarDate = this.#date(date);
    // A journal that cannot place this date is omitted rather than failing the fan-out.
    return this.#select(selector).flatMap((name) => {
      const note = this.#noteAt(name, calendarDate);
      return note === null ? [] : [note];
    });
  }

  // intervalsInRange resolves its own start through anchorOf, which is what makes the window
  // overlap-inclusive: a month journal read from the 15th still reports the month it starts in.
  async notesInRange(selector: JournalSelector, range: DateRange): Promise<readonly JournalNote[]> {
    await this.#readyForNotes();
    const window = this.#window(range);
    if (window === null) return [];
    const [from, to] = window;
    return this.#select(selector).flatMap((name) =>
      this.#cycle.intervalsInRange(name, from.toAnchor(), to.toAnchor()).flatMap((anchor) => {
        const note = this.#noteAtAnchor(name, anchor);
        return note === null ? [] : [note];
      }),
    );
  }

  async existingNotes(selector: JournalSelector, range?: DateRange): Promise<readonly ExistingJournalNote[]> {
    await this.#readyForNotes();
    const window = range === undefined ? undefined : this.#window(range);
    if (window === null) return [];
    return this.#select(selector).flatMap((name) =>
      this.#existingAnchors(name, window).flatMap((anchor) => {
        const note = this.#existingNoteAt(name, anchor);
        return note === null ? [] : [note];
      }),
    );
  }

  async previousNote(selector: JournalSelector, date: DateInput): Promise<readonly ExistingJournalNote[]> {
    return this.#adjacentNotes(selector, date, "previous");
  }

  async nextNote(selector: JournalSelector, date: DateInput): Promise<readonly ExistingJournalNote[]> {
    return this.#adjacentNotes(selector, date, "next");
  }

  async tasksFor(selector: JournalSelector, date: DateInput, options?: TasksForOptions): Promise<readonly TaskItem[]> {
    await this.#readyForTasks();
    const calendarDate = this.#date(date);
    const query = taskQueryFor(options);
    const allJournals = [...this.#journals.find().list()];
    const allShelves = [...this.#shelfConfigs.find().list()];
    const listings: {
      readonly asked: { readonly journal: string; readonly date: string };
      readonly rows: readonly TaskListingRow[];
    }[] = [];
    for (const name of this.#select(selector)) {
      const anchor = this.#cycle.anchorOf(name, calendarDate);
      if (anchor.isNone()) continue;
      // The same request a journal-tasks fence in that period's note builds, so the two agree.
      // The listing reads note text, and resumes into the container after each read.
      const rows = await Promise.race([
        buildTaskListing(this.#taskListingDependencies, {
          kind: "period",
          hostJournal: name,
          anchor: anchor.value,
          journalNames: taskRollupScope(name, allJournals, allShelves),
          query,
        }),
        this.#unloaded,
      ]);
      listings.push({ asked: { journal: name, date: anchor.value }, rows });
    }
    // A dated line in a period's own note is reached twice — by its note, and by its date from any
    // other selected journal whose period holds that date. Taking every row reached by its note
    // before any reached by date is what attributes the line to the journal that holds it,
    // whatever order the journals were selected in.
    const seen = new Set<string>();
    const found: TaskItem[] = [];
    const taskLines = new Map<VaultPath, ReadonlyMap<number, TaskListingRow["item"]>>();
    for (const byDate of [false, true]) {
      for (const { asked, rows } of listings) {
        for (const row of rows) {
          const isTaskNote = row.source.kind === "task-note";
          if (row.context || seen.has(row.key) || isTaskNote !== byDate) continue;
          seen.add(row.key);
          const task = this.#taskItemFrom(row, taskLines, asked);
          if (task !== null) found.push(task);
        }
      }
    }
    return found;
  }

  async ensureNote(selector: JournalSelector, date: DateInput, options?: EnsureNoteOptions): Promise<EnsureResult> {
    await this.#readyForNotes();
    const { name, anchor } = await this.#resolveOne(selector, date);
    const answers = this.#answers(this.#journals.get(name).getOrUndefined(), options?.answers, name);
    return this.#dedupe(name, anchor, this.#request("ensure", options, answers), async () => {
      const result = await this.#flows.invoke(
        EnsureJournalEntryFlow,
        {
          journalName: name,
          anchor,
          skipConfirmation: this.#skipConfirmation(options),
          unattended: this.#unattended(options),
          answers,
        },
        { notify: false, context: { via: "api" } },
      );
      if (result.isErr()) throw this.#toApiError(result.error, name);
      return { note: this.#existing(name, anchor, result.value.path), created: result.value.created };
    });
  }

  async openNote(selector: JournalSelector, date: DateInput, options?: OpenNoteOptions): Promise<EnsureResult> {
    await this.#readyForNotes();
    const { name, anchor } = await this.#resolveOne(selector, date);
    const answers = this.#answers(this.#journals.get(name).getOrUndefined(), options?.answers, name);
    return this.#dedupe(name, anchor, this.#request("open", options, answers), async () => {
      const result = await this.#flows.invoke(
        OpenJournalEntryFlow,
        {
          journalName: name,
          anchor,
          openMode: options?.openMode,
          pinned: options?.pinned,
          skipConfirmation: this.#skipConfirmation(options),
          unattended: this.#unattended(options),
          answers,
        },
        { notify: false, context: { via: "api" } },
      );
      if (result.isErr()) throw this.#toApiError(result.error, name);
      return { note: this.#existing(name, anchor, result.value.path), created: result.value.created };
    });
  }

  async createNotelet(
    selector: JournalSelector,
    date: DateInput,
    type: string,
    options?: CreateNoteletOptions,
  ): Promise<NoteletNote> {
    await this.#readyForNotes();
    const { name, anchor } = await this.#resolveOne(selector, date, "timeline");
    const config = this.#journals.get(name);
    const found = config.isNone() ? Option.none() : noteletTypeByName(config.value, type);
    if (found.isNone()) {
      throw new ApiError("notelet-type-not-found", `Journal ${name} has no notelet type named ${type}`, name);
    }
    const [typeId, noteletType] = found.value;
    const answers = this.#answers(noteletType, options?.answers, name);
    // No #dedupe: notelet creation is never idempotent, so two concurrent calls must produce two
    // notelets rather than collapsing onto one.
    const result = await this.#flows.invoke(
      CreateNoteletFlow,
      {
        journalName: name,
        typeId,
        anchor,
        openMode: options?.openMode ?? null,
        unattended: this.#unattended(options),
        skipConfirmation: this.#skipConfirmation(options),
        answers,
      },
      { notify: false, context: { via: "api" } },
    );
    if (result.isErr()) throw this.#toNoteletApiError(result.error, name);
    return this.#createdNotelet(name, anchor, noteletType.name, result.value.path, result.value.counter ?? null);
  }

  async openNotelet(notelet: NoteletNote, options?: OpenNoteletOptions): Promise<void> {
    // The caller already holds the notelet, so nothing here reads the index — waiting on the
    // whole-vault walk would stall an open for no answer it needs.
    this.#assertLoaded();
    const result = await this.#workspace.openNote(notelet.path as VaultPath, options?.openMode ?? "active");
    if (result.isErr()) throw new ApiError("open-failed", result.error.message, notelet.journal);
  }

  async journalOf(file: { path: string }): Promise<ExistingJournalNote | null> {
    await this.#readyForNotes();
    const entry = this.#index.entryByPath(file.path as VaultPath).flatMap(periodEntryOf);
    if (entry.isNone()) return null;
    const note = this.#noteAtAnchor(entry.value.journalName, entry.value.anchor);
    if (note === null) return null;
    // We were handed the file; re-resolving entry.path would add a null branch that
    // conflates "not a journal note" with a resolution hiccup.
    return { ...note, path: entry.value.path, file: file as ExistingJournalNote["file"] };
  }

  async noteletOf(file: { path: string }): Promise<NoteletNote | null> {
    await this.#readyForNotes();
    const entry = this.#index.entryByPath(file.path as VaultPath);
    if (entry.isNone() || !isNotelet(entry.value)) return null;
    // We were handed the file, so it stands in for a resolve that could only fail spuriously —
    // the same reason journalOf reuses it.
    return this.#noteletFrom(entry.value, file as NoteletNote["file"]);
  }

  async noteletsFor(
    selector: JournalSelector,
    date: DateInput,
    options?: { readonly type?: string },
  ): Promise<readonly NoteletNote[]> {
    await this.#readyForNotes();
    const calendarDate = this.#date(date);
    // A journal that cannot place this date is omitted rather than failing the fan-out, matching
    // notesFor.
    return this.#select(selector).flatMap((name) => {
      const anchor = this.#cycle.anchorOf(name, calendarDate);
      if (anchor.isNone()) return [];
      return this.#noteletsFromListing(
        buildNoteletListing(this.#noteletListingDependencies, {
          kind: "period",
          journalName: name,
          anchor: anchor.value,
        }),
        options?.type,
      );
    });
  }

  // Fanned out one journal at a time rather than passing every name to a single window listing:
  // that groups by period first, and this surface orders by journal first everywhere else.
  async noteletsInRange(
    selector: JournalSelector,
    range: DateRange,
    options?: { readonly type?: string },
  ): Promise<readonly NoteletNote[]> {
    await this.#readyForNotes();
    const window = this.#window(range);
    if (window === null) return [];
    const [from, to] = window;
    return this.#select(selector).flatMap((name) =>
      this.#noteletsFromListing(
        buildNoteletListing(this.#noteletListingDependencies, {
          kind: "window",
          journalNames: [name],
          start: from.toAnchor(),
          end: to.toAnchor(),
        }),
        options?.type,
      ),
    );
  }

  on<K extends keyof JournalsApiEvents>(event: K, handler: JournalsApiEvents[K]): () => void {
    // Widened off the generic: matching on `K` leaves ts-pattern excluding arms it has not
    // seen, so exhaustiveness stops type-checking after the third one.
    const name: keyof JournalsApiEvents = event;
    return match(name)
      .with("journalCreated", () =>
        this.#journalEvents.on("created", (name) => {
          (handler as JournalsApiEvents["journalCreated"])({ journal: name });
        }),
      )
      .with("journalDeleted", () =>
        this.#journalEvents.on("deleted", (name) => {
          (handler as JournalsApiEvents["journalDeleted"])({ journal: name });
        }),
      )
      .with("journalRenamed", () =>
        this.#journalEvents.on("renamed", (from, to) => {
          (handler as JournalsApiEvents["journalRenamed"])({ from, to });
        }),
      )
      .with("noteAdded", () =>
        this.#index.events.on("entryChanged", (event) => {
          if (event.kind !== "added" || event.reason === "preview" || isNotelet(event.entry)) return;
          (handler as JournalsApiEvents["noteAdded"])({
            journal: event.entry.journalName,
            date: event.entry.anchor,
            path: event.entry.path,
            reason: event.reason,
            canonical: event.canonical,
          });
        }),
      )
      .with("noteRemoved", () =>
        this.#index.events.on("entryChanged", (event) => {
          if (event.kind !== "removed" || event.reason === "preview" || isNotelet(event.entry)) return;
          (handler as JournalsApiEvents["noteRemoved"])({
            journal: event.entry.journalName,
            date: event.entry.anchor,
            path: event.entry.path,
            reason: event.reason,
          });
        }),
      )
      .with("noteletAdded", () =>
        this.#index.events.on("entryChanged", (event) => {
          const { entry } = event;
          if (event.kind !== "added" || event.reason === "preview" || !isNotelet(entry)) return;
          (handler as JournalsApiEvents["noteletAdded"])({
            journal: entry.journalName,
            date: entry.anchor,
            type: entry.typeName,
            path: entry.path,
            reason: event.reason,
            canonical: event.canonical,
          });
        }),
      )
      .with("noteletRemoved", () =>
        this.#index.events.on("entryChanged", (event) => {
          const { entry } = event;
          if (event.kind !== "removed" || event.reason === "preview" || !isNotelet(entry)) return;
          (handler as JournalsApiEvents["noteletRemoved"])({
            journal: entry.journalName,
            date: entry.anchor,
            type: entry.typeName,
            path: entry.path,
            reason: event.reason,
          });
        }),
      )
      .exhaustive();
  }

  async [Symbol.asyncDispose](): Promise<void> {
    this.#disposed = true;
    this.#rejectUnloaded?.(new ApiError("plugin-unloaded", "Journals has been unloaded"));
  }
}
