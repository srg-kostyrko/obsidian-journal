import { match } from "ts-pattern";

import type { Calendar } from "@/calendar";
import type { JournalDecorationCondition } from "@/decorations";
import type { NoteletScope } from "@/decorations/config";
import { formatConjunction, formatDisjunction, getLocale, m } from "@/i18n";
import type { JournalConfig } from "@/journals/config";
import type { Routine } from "@/journals/routines/config";
import { blockedByUnreadable } from "@/tasks/conditions";
import { describeTagOrHeadingCondition } from "@/tasks/ui/describe-condition";

import {
  DATE_CONDITION_ANY,
  DATE_CONDITION_LAST_DAY,
  isWeekdayOfMonth,
  storedMonthToDisplay,
  type DateConditionDay,
} from "../../date-condition";
import { routineValueText } from "../../routine-value-text";

/** Resolves what a condition stores by id, in the journal that owns the decoration. */
export interface ConditionNames {
  readonly typeName?: (id: string) => string | undefined;
  readonly routine?: (id: string) => Routine | undefined;
}

export function conditionNamesFor(
  journal: () => Pick<JournalConfig, "notelets" | "routines"> | undefined,
): ConditionNames {
  return {
    typeName: (id) => journal()?.notelets[id]?.name,
    routine: (id) => journal()?.routines.find((routine) => routine.id === id),
  };
}

export function describeCondition(
  condition: JournalDecorationCondition,
  calendar: Calendar,
  names: ConditionNames = {},
): string {
  const { typeName } = names;
  return match(condition)
    .with({ type: "title" }, (c) =>
      m.decoration_condition_title_describe({
        op: m.decoration_string_op_label({ op: c.condition }),
        value: c.value,
      }),
    )
    .with({ type: "tag" }, (c) =>
      withScope(
        m.decoration_condition_tag_describe({
          op: m.decoration_string_op_label({ op: c.condition }),
          value: c.value,
        }),
        c,
        typeName,
      ),
    )
    .with({ type: "property" }, (c) =>
      withScope(
        m.decoration_condition_property_describe({
          name: c.name,
          op:
            c.valueType === "date"
              ? m.decoration_date_op_label({ op: c.condition })
              : m.decoration_string_op_label({ op: c.condition }),
          value: "value" in c ? String(c.value) : "",
        }),
        c,
        typeName,
      ),
    )
    .with({ type: "date" }, (c) =>
      m.decoration_condition_date_describe({
        day: describeDay(c.day, calendar),
        month:
          c.month === DATE_CONDITION_ANY ? m.decoration_condition_date_any() : String(storedMonthToDisplay(c.month)),
        year: c.year === null ? m.decoration_condition_date_any() : String(c.year),
      }),
    )
    .with({ type: "weekday" }, (c) => {
      const weekdayNames = summaryWeekdays(calendar);
      const list = c.weekdays
        .map((i) => weekdayNames[i])
        .filter(Boolean)
        .join(", ");
      return m.decoration_condition_weekday_describe({ weekdays: list });
    })
    .with({ type: "offset" }, (c) =>
      m.decoration_condition_offset_describe({
        side: c.offset < 0 ? "end" : "start",
        day: Math.abs(c.offset),
      }),
    )
    .with({ type: "has-note" }, (c) =>
      c.presence === "missing"
        ? m.decoration_condition_has_note_describe_missing()
        : m.decoration_condition_has_note_describe(),
    )
    .with({ type: "linked" }, (c) => m.decoration_condition_linked_describe({ count: c.atLeast }))
    .with({ type: "created" }, (c) => m.decoration_condition_created_describe({ count: c.atLeast }))
    .with({ type: "note-size" }, (c) =>
      m.decoration_condition_note_size_describe({
        unit: c.unit,
        op: m.decoration_string_op_label({ op: c.condition }),
        value: c.value,
      }),
    )
    .with({ type: "tasks" }, (c) => {
      const question = m.decoration_condition_tasks_describe({
        quantifier: c.quantifier,
        status: c.status,
        source: m.decoration_condition_tasks_source_phrase({ source: c.source }),
      });
      const base =
        c.date === "scheduled-or-due"
          ? question
          : m.decoration_condition_tasks_describe_dated({ base: question, date: c.date });
      if (blockedByUnreadable(c.filter)) return m.tasks_rule_summary_unreadable();
      const parts = c.filter.conditions.flatMap((condition) =>
        condition.type === "tag" || condition.type === "heading" ? [describeTagOrHeadingCondition(condition)] : [],
      );
      if (parts.length === 0) return base;
      const join = c.filter.mode === "or" ? formatDisjunction : formatConjunction;
      return m.decoration_condition_tasks_describe_narrowed({ base, conditions: join(parts) });
    })
    .with({ type: "has-notelet" }, (c) => {
      if (c.typeIds.length === 0) return m.decoration_condition_has_notelet_describe_any();
      const typeNames = c.typeIds.map((id) => typeName?.(id) ?? m.decoration_condition_has_notelet_unknown_type());
      return m.decoration_condition_has_notelet_describe_types({ types: formatDisjunction(typeNames) });
    })
    .with({ type: "routine" }, (c) => {
      const routine = names.routine?.(c.routineId);
      return m.decoration_condition_routine_describe({
        condition: c.condition,
        name: routine?.name ?? m.decoration_condition_routine_unknown(),
        value: "value" in c ? routineValueText(routine, c.value) : "",
      });
    })
    .exhaustive();
}

function withScope(base: string, scope: NoteletScope, typeName?: (id: string) => string | undefined): string {
  if (scope.source === "note" && scope.quantifier !== "none") return base;
  const names =
    scope.source === "note"
      ? []
      : scope.typeIds.map((id) => typeName?.(id) ?? m.decoration_condition_has_notelet_unknown_type());
  return m.decoration_condition_scope_describe({
    base,
    quantifier: scope.quantifier,
    source: scope.source,
    types: formatDisjunction(names),
    typed: names.length > 0 ? "yes" : "no",
  });
}

function describeDay(day: DateConditionDay, calendar: Calendar): string {
  if (day === DATE_CONDITION_ANY) return m.decoration_condition_date_any();
  if (day === DATE_CONDITION_LAST_DAY) return m.decoration_condition_date_describe_last_day();
  if (!isWeekdayOfMonth(day)) return String(day);
  // The weekday's index rides along so locales whose ordinal agrees in gender can pick the form.
  return m.decoration_condition_date_describe_weekday_of_month({
    nth: day.nth,
    weekday: summaryWeekdays(calendar)[day.weekday] ?? "",
    weekdayIndex: String(day.weekday),
  });
}

// In the summary's own language, not Obsidian's: a language the plugin does not translate falls
// back to English sentences, and a weekday named in Obsidian's language would sit inside one.
function summaryWeekdays(calendar: Calendar): readonly string[] {
  return calendar.weekdaysIn(getLocale());
}
