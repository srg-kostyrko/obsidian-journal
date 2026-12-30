import { match } from "ts-pattern";

import type { AnchorString, Period, PeriodKind } from "@/calendar";
import { m } from "@/i18n";
import { inject } from "@/infrastructure/di";
import { NoteMetadataService, NoteSizeService, NoteStructureService } from "@/infrastructure/host";
import type { NoteMetadata, NoteSize, VaultPath } from "@/infrastructure/host";
import type { Option } from "@/infrastructure/result";
import { CreationDateIndex, CycleService, JournalsIndex, JournalsRepository, TimelineService } from "@/journals";
import type { JournalConfig, JournalWrite } from "@/journals/config";
import { LinkReferenceIndex } from "@/journals/link-references";
import type { CadenceVerdict } from "@/journals/routines/cadence";
import { RoutineCadenceService } from "@/journals/routines/cadence-service";
import { classifyRoutineValue, type RecordableValue } from "@/journals/routines/classify";
import type { Routine } from "@/journals/routines/config";
import { answerTaskQuestion, TaskIndex, TaskVisibility } from "@/tasks";
import type { TaskQuestionDependencies } from "@/tasks";

import { decorationName } from "./config";
import {
  checkDate,
  checkHasNotelet,
  checkNoteSize,
  checkOffset,
  checkProperty,
  checkTag,
  quantify,
  checkTitle,
  checkWeekday,
} from "./engine-checks";
import { drawStyle, rampColorAt, rampScaleOf } from "./ramp";
import { checkRoutine } from "./routine-condition";
import { goalMatches, goalPeriods, isGoalCondition } from "./routine-goal";
import { drawText } from "./text-pattern";

import type {
  CalendarDecoration,
  CalendarDecorationCondition,
  ColorSettings,
  JournalDecoration,
  JournalDecorationCondition,
  DrawableStyle,
  NoteletScope,
  RampColor,
} from "./config";
import type { CalendarDecorationOwner, DecorationOwner } from "./owner";

export interface JournalDecorationBinding {
  readonly kind: "journal";
  readonly journalName: string;
  readonly index: number;
  readonly decoration: JournalDecoration;
}

export interface CalendarDecorationBinding {
  readonly kind: "calendar";
  readonly owner: CalendarDecorationOwner;
  readonly index: number;
  readonly decoration: CalendarDecoration;
}

export type DecorationBinding = JournalDecorationBinding | CalendarDecorationBinding;

export interface DecorationSource {
  readonly owner: DecorationOwner;
  readonly index: number;
}

export function sourceOf(binding: DecorationBinding): DecorationSource {
  return binding.kind === "journal"
    ? { owner: { kind: "journal", journalName: binding.journalName }, index: binding.index }
    : { owner: binding.owner, index: binding.index };
}

export interface CellDecorationState {
  readonly styles: readonly DrawableStyle[];
  readonly names: readonly string[];
}

export interface Contribution {
  readonly source: DecorationSource;
  readonly style: DrawableStyle;
  readonly name?: string;
  /** What the cell's tooltip says for this decoration in place of its name. */
  readonly labels?: readonly string[];
}

export interface EvaluateOptions {
  /**
   * Draws routine goals on the week and month cells they are about, which their daily journal does
   * not otherwise decorate. Off by default: a surface that evaluates several journals over several
   * periods at once, as a navigation block does, would paint cells its links do not point at.
   */
  readonly goals?: boolean;
}

export function periodMatchesWrite(kind: PeriodKind, writeType: JournalWrite["type"]): boolean {
  return match([kind, writeType] as const)
    .with(["day", "day"], ["day", "custom"], () => true)
    .with(["week", "week"], () => true)
    .with(["month", "month"], () => true)
    .with(["quarter", "quarter"], () => true)
    .with(["year", "year"], () => true)
    .otherwise(() => false);
}

export function periodKindForWrite(writeType: JournalWrite["type"]): PeriodKind {
  return writeType === "custom" ? "day" : writeType;
}

// Offset conditions mark single days inside a custom interval, so decorations carrying one
// render on the day calendar grid while all other custom-journal decorations belong to the
// interval list — the two surfaces split a custom journal's decorations by this predicate.
export function hasOffsetCondition(decoration: JournalDecoration): boolean {
  return decoration.conditions.some((condition) => condition.type === "offset");
}

// A week and a day period can share an anchor date (a week's anchor is one of its days),
// so the cell map is keyed by period kind + anchor — keying by anchor alone would merge a
// daily decoration onto the colliding week cell and vice versa.
export function cellKey(kind: PeriodKind, anchor: AnchorString): string {
  return `${kind}:${anchor}`;
}

/** Hands a routine of the journal and its value on the period's note to `use`, or gives null without one. */
type RecordedOn = <T>(routineId: string, use: (routine: Routine, value: RecordableValue) => T | null) => T | null;

function rampColorFrom(ramp: RampColor): (routine: Routine, value: RecordableValue) => ColorSettings | null {
  return (routine, value) => {
    const scale = rampScaleOf(routine);
    return scale === undefined || typeof value !== "number" ? null : rampColorAt(ramp, scale, value);
  };
}

// The value in full stands in for the plain name, so a cell never lists both.
function textLabels(styles: readonly DrawableStyle[], name: string | undefined): readonly string[] | undefined {
  const text = styles.find((style) => style.type === "text");
  if (text === undefined) return undefined;
  return [m.decoration_text_entry({ name: name ?? text.entry.name, value: text.entry.value })];
}

export class DecorationEngine {
  readonly #journals = inject(JournalsRepository);
  readonly #index = inject(JournalsIndex);
  readonly #metadata = inject(NoteMetadataService);
  readonly #size = inject(NoteSizeService);
  readonly #cycle = inject(CycleService);
  readonly #timeline = inject(TimelineService);
  readonly #tasks = inject(TaskIndex);
  readonly #visibility = inject(TaskVisibility);
  readonly #structure = inject(NoteStructureService);
  readonly #links = inject(LinkReferenceIndex);
  readonly #created = inject(CreationDateIndex);
  readonly #cadences = inject(RoutineCadenceService);

  // One structure read per path per evaluation: a note's structure answers every cell and every
  // tasks condition that touches it, and the metadataCache walk behind it is not free.
  #taskDependenciesFor(): TaskQuestionDependencies {
    const cache = new Map<VaultPath, ReturnType<NoteStructureService["get"]>>();
    return {
      journals: this.#journals,
      index: this.#index,
      cycle: this.#cycle,
      structure: {
        get: (path) => {
          const hit = cache.get(path);
          if (hit !== undefined) return hit;
          const value = this.#structure.get(path);
          cache.set(path, value);
          return value;
        },
      },
      tasks: this.#tasks,
      visibility: this.#visibility,
    };
  }

  #matches(
    decoration: JournalDecoration,
    period: Period,
    canonical: AnchorString,
    journal: JournalConfig,
    metadata: () => Option<NoteMetadata>,
    hasNote: () => boolean,
    size: () => Option<NoteSize>,
    path: () => Option<VaultPath>,
    taskDependencies: TaskQuestionDependencies,
    scopeFor: (scope: NoteletScope) => readonly NoteMetadata[],
  ): boolean {
    const { mode, conditions } = decoration;
    // An empty condition list matches nothing here — the inverse of the checkbox provider's
    // identification rule, where empty means "no constraint". Both are deliberate: a decoration
    // with no conditions would otherwise paint every cell, while an empty identification rule has
    // to keep every marked line an item. Don't "correct" either one to match the other.
    if (conditions.length === 0) return false;
    const test = (c: JournalDecorationCondition): boolean =>
      this.#check(c, period, canonical, journal, metadata, hasNote, size, path, taskDependencies, scopeFor);
    return mode === "or" ? conditions.some(test) : conditions.every(test);
  }

  #matchesCalendar(decoration: CalendarDecoration, period: Period): boolean {
    const { mode, conditions } = decoration;
    if (conditions.length === 0) return false;
    const test = (c: CalendarDecorationCondition): boolean =>
      match(c)
        .with({ type: "date" }, (x) => checkDate(x, period))
        .with({ type: "weekday" }, (x) => checkWeekday(x, period))
        .exhaustive();
    return mode === "or" ? conditions.some(test) : conditions.every(test);
  }

  #check(
    condition: JournalDecorationCondition,
    period: Period,
    canonical: AnchorString,
    journal: JournalConfig,
    metadata: () => Option<NoteMetadata>,
    hasNote: () => boolean,
    size: () => Option<NoteSize>,
    path: () => Option<VaultPath>,
    taskDependencies: TaskQuestionDependencies,
    scopeFor: (scope: NoteletScope) => readonly NoteMetadata[],
  ): boolean {
    const meta = (): NoteMetadata | null => {
      const opt = metadata();
      return opt.isSome() ? opt.value : null;
    };
    return match(condition)
      .with({ type: "title" }, (c) => checkTitle(c, meta()))
      .with({ type: "tag" }, (c) =>
        quantify(
          c.quantifier,
          scopeFor(c).map((m) => checkTag(c, m)),
        ),
      )
      .with({ type: "property" }, (c) =>
        quantify(
          c.quantifier,
          scopeFor(c).map((m) => checkProperty(c, m)),
        ),
      )
      .with({ type: "date" }, (c) => checkDate(c, period))
      .with({ type: "weekday" }, (c) => checkWeekday(c, period))
      .with({ type: "offset" }, (c) => checkOffset(c, period, journal, this.#cycle))
      .with({ type: "has-note" }, (c) => {
        if (c.presence === "exists") return hasNote();
        // Before the boot walk has indexed the vault no period has a note yet, so "missing"
        // would paint the whole calendar until it finishes.
        return this.#index.isReady() && !hasNote();
      })
      .with({ type: "linked" }, (c) => this.#links.count(journal.name, canonical) >= c.atLeast)
      .with({ type: "created" }, (c) => {
        if (!this.#created.isReady()) return false;
        const start = this.#cycle.startOf(journal.name, canonical);
        const end = this.#cycle.endOf(journal.name, canonical);
        if (start.isNone() || end.isNone()) return false;
        return this.#created.countBetween(start.value, end.value, { excludePeriodNotes: true }) >= c.atLeast;
      })
      .with({ type: "tasks" }, (c) =>
        answerTaskQuestion(
          taskDependencies,
          { journalName: journal.name, anchor: canonical, path: path().getOrUndefined() ?? null },
          c,
        ),
      )
      .with({ type: "note-size" }, (c) => size().match({ none: () => false, some: (s) => checkNoteSize(c, s) }))
      .with({ type: "has-notelet" }, (c) => checkHasNotelet(c, this.#index.noteletsAt(journal.name, canonical)))
      .with({ type: "routine" }, (c) => {
        // Looked up before the note is, so a surface tracks the routine even while no note answers.
        const routine = journal.routines.find((candidate) => candidate.id === c.routineId);
        return checkRoutine(c, routine, meta());
      })
      .exhaustive();
  }

  /** The tooltip labels of the goals this decoration meets on a week or month cell, or null when it does not match. */
  #goalLabels(
    { decoration, journalName }: JournalDecorationBinding,
    period: Period,
    journal: JournalConfig,
    verdictOf: (routine: Routine) => CadenceVerdict | undefined,
  ): readonly string[] | null {
    const kinds: ReadonlySet<PeriodKind> = goalPeriods(decoration, this.#cadences.lookupFor(journalName));
    if (!kinds.has(period.kind)) return null;
    const counts = new Map<string, { name: string; done: string; target: string }>();
    const test = (condition: JournalDecorationCondition): boolean => {
      if (!isGoalCondition(condition)) return false;
      const routine = journal.routines.find((candidate) => candidate.id === condition.routineId);
      if (routine === undefined) return false;
      const verdict = verdictOf(routine);
      if (verdict?.period !== period.kind || !goalMatches(condition, verdict)) return false;
      counts.set(routine.id, { name: routine.name, done: String(verdict.done), target: String(verdict.target) });
      return true;
    };
    // Every condition is tested, so an "or" of two goals counts both.
    const answers = decoration.conditions.map(test);
    if (!(decoration.mode === "or" ? answers.some(Boolean) : answers.every(Boolean))) return null;
    const name = decorationName(decoration);
    const [first, ...others] = counts.values();
    if (others.length === 0) return [m.decoration_goal_count({ ...first, name: name ?? first.name })];
    return [
      ...(name === undefined ? [] : [name]),
      ...[first, ...others].map((count) => m.decoration_goal_count(count)),
    ];
  }

  explainRange(
    periods: readonly Period[],
    decorations: readonly DecorationBinding[],
    options: EvaluateOptions = {},
  ): Map<string, Contribution[]> {
    const result = new Map<string, Contribution[]>();
    if (periods.length === 0 || decorations.length === 0) return result;

    // Contributions accumulate into a bucket keyed by cell, so the same cell listed twice would
    // paint its decorations twice. Callers legitimately produce repeats: a nav block resolves
    // each of its three adjacent day anchors through a month-linked segment and gets one month
    // period back three times. A cell is a cell — collapse before matching.
    const cells = new Map<string, Period>();
    for (const period of periods) {
      const key = cellKey(period.kind, period.anchor.toAnchor());
      if (!cells.has(key)) cells.set(key, period);
    }
    const uniquePeriods = [...cells.values()];

    const configs = new Map<string, JournalConfig>();
    for (const binding of decorations) {
      if (binding.kind !== "journal") continue;
      if (configs.has(binding.journalName)) continue;
      const opt = this.#journals.get(binding.journalName);
      if (opt.isSome()) configs.set(binding.journalName, opt.value);
    }

    const pathMetaCache = new Map<VaultPath, Option<NoteMetadata>>();
    const metadataAt = (path: VaultPath): Option<NoteMetadata> => {
      const hit = pathMetaCache.get(path);
      if (hit !== undefined) return hit;
      const value = this.#metadata.get(path);
      pathMetaCache.set(path, value);
      return value;
    };
    const metadataFor = (journalName: string, anchorString: AnchorString): Option<NoteMetadata> =>
      this.#index.entryByAnchor(journalName, anchorString).flatMap((entry) => metadataAt(entry.path));

    // A note with no cached metadata is not in scope: on a cold boot "none" would otherwise mark
    // every note-bearing cell before its metadata has resolved.
    const scopeFor = (journalName: string, anchorString: AnchorString, scope: NoteletScope): NoteMetadata[] => {
      const found: NoteMetadata[] = [];
      if (scope.source !== "notelets") {
        const own = metadataFor(journalName, anchorString);
        if (own.isSome()) found.push(own.value);
      }
      if (scope.source !== "note") {
        for (const notelet of this.#index.noteletsAt(journalName, anchorString)) {
          if (scope.typeIds.length > 0 && (notelet.typeId === null || !scope.typeIds.includes(notelet.typeId)))
            continue;
          const own = metadataAt(notelet.path);
          if (own.isSome()) found.push(own.value);
        }
      }
      return found;
    };

    const sizeCache = new Map<string, Option<NoteSize>>();
    const sizeFor = (journalName: string, anchorString: AnchorString): Option<NoteSize> => {
      const key = `${journalName}::${anchorString}`;
      const hit = sizeCache.get(key);
      if (hit !== undefined) return hit;
      const value = this.#index.entryByAnchor(journalName, anchorString).flatMap((entry) => this.#size.get(entry.path));
      sizeCache.set(key, value);
      return value;
    };

    const taskDependencies = this.#taskDependenciesFor();

    const pathCache = new Map<string, Option<VaultPath>>();
    const pathFor = (journalName: string, anchorString: AnchorString): Option<VaultPath> => {
      const key = `${journalName}::${anchorString}`;
      const hit = pathCache.get(key);
      if (hit !== undefined) return hit;
      const value = this.#index.entryByAnchor(journalName, anchorString).map((entry) => entry.path);
      pathCache.set(key, value);
      return value;
    };

    // A journal's decorations describe its own periods, and its timeline is what says which
    // periods those are — outside it the calendar already refuses to open or create anything.
    // A custom journal decorates day cells, so the bound is judged against the interval owning
    // the day, not the day itself; for a fixed journal anchorOf is the period's own anchor.
    // The owning anchor is resolved once per cell — anchorOf walks a custom cycle — and both the
    // timeline bound and any condition keyed by the journal's period read the cached value.
    const canonicalCache = new Map<string, AnchorString | null>();
    const canonicalAnchor = (journalName: string, period: Period): AnchorString | null => {
      const key = `${journalName}::${period.anchor.toAnchor()}`;
      const hit = canonicalCache.get(key);
      if (hit !== undefined) return hit;
      const value = this.#cycle
        .anchorOf(journalName, period.anchor)
        .match({ none: () => null, some: (anchor) => (this.#timeline.contains(journalName, anchor) ? anchor : null) });
      canonicalCache.set(key, value);
      return value;
    };

    const push = (
      period: Period,
      binding: DecorationBinding,
      recorded: RecordedOn | null,
      goalLabels?: readonly string[],
    ): void => {
      const styles = binding.decoration.styles.flatMap(
        (style) =>
          drawStyle(
            style,
            (ramp) => recorded?.(ramp.routineId, rampColorFrom(ramp)) ?? null,
            (text) => recorded?.(text.routineId, (routine, value) => drawText(text, routine, value)) ?? null,
          ) ?? [],
      );
      // A decoration that matches but contributes nothing should not make its cell read as
      // decorated, so a match with nothing to draw produces no entry rather than an empty bucket.
      if (styles.length === 0) return;
      const key = cellKey(period.kind, period.anchor.toAnchor());
      let bucket = result.get(key);
      if (!bucket) {
        bucket = [];
        result.set(key, bucket);
      }
      const source = sourceOf(binding);
      const name = decorationName(binding.decoration);
      const labels = goalLabels ?? textLabels(styles, name);
      for (const style of styles) bucket.push({ source, style, name, ...(labels !== undefined && { labels }) });
    };

    const verdicts = new Map<string, CadenceVerdict | undefined>();
    const verdictFor = (journalName: string, period: Period, routine: Routine): CadenceVerdict | undefined => {
      const anchor = period.anchor.toAnchor();
      const key = `${journalName}::${routine.id}::${cellKey(period.kind, anchor)}`;
      if (!verdicts.has(key)) verdicts.set(key, this.#cadences.verdictFor({ journalName, anchor }, routine));
      return verdicts.get(key);
    };

    for (const binding of decorations) {
      if (binding.kind === "calendar") {
        for (const period of uniquePeriods) {
          // Journal-free decorations paint calendar days only. Custom-interval rows are also
          // "day"-kind periods, so surfaces that render them simply do not opt in.
          if (period.kind !== "day") continue;
          if (!this.#matchesCalendar(binding.decoration, period)) continue;
          push(period, binding, null);
        }
        continue;
      }
      const config = configs.get(binding.journalName);
      if (!config) continue;
      for (const period of uniquePeriods) {
        if (options.goals) {
          const labels = this.#goalLabels(binding, period, config, (routine) =>
            verdictFor(binding.journalName, period, routine),
          );
          if (labels !== null) push(period, binding, null, labels);
        }
        if (!periodMatchesWrite(period.kind, config.write.type)) continue;
        const canonical = canonicalAnchor(binding.journalName, period);
        if (canonical === null) continue;
        // Every data read is keyed by the owning period, not the cell: a custom journal's note sits
        // at its interval's start, and the day grid asks about every day of the interval. Offset and
        // date conditions read the displayed day from `period`.
        const matched = this.#matches(
          binding.decoration,
          period,
          canonical,
          config,
          () => metadataFor(binding.journalName, canonical),
          () => metadataFor(binding.journalName, canonical).isSome(),
          () => sizeFor(binding.journalName, canonical),
          () => pathFor(binding.journalName, canonical),
          taskDependencies,
          (scope) => scopeFor(binding.journalName, canonical, scope),
        );
        if (!matched) continue;
        push(period, binding, (routineId, use) => {
          const routine = config.routines.find((candidate) => candidate.id === routineId);
          const note = metadataFor(binding.journalName, canonical).getOrUndefined();
          if (routine === undefined || note === undefined) return null;
          const recorded = classifyRoutineValue(routine, note.properties);
          return recorded.kind === "recorded" ? use(routine, recorded.value) : null;
        });
      }
    }
    return result;
  }

  evaluateRange(
    periods: readonly Period[],
    decorations: readonly DecorationBinding[],
    options: EvaluateOptions = {},
  ): Map<string, CellDecorationState> {
    const result = new Map<string, CellDecorationState>();
    for (const [key, contributions] of this.explainRange(periods, decorations, options)) {
      const names = new Set<string>();
      for (const { name, labels } of contributions) {
        const shown = labels ?? (name === undefined ? [] : [name]);
        for (const label of shown) names.add(label);
      }
      result.set(key, { styles: contributions.map((contribution) => contribution.style), names: [...names] });
    }
    return result;
  }
}
