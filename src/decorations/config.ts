import * as v from "valibot";

import { m } from "@/i18n";
import { climb, whole } from "@/settings/repair";
import { taskQuestionSchema } from "@/tasks/question";

import { dateConditionSchema } from "./date-condition";

const discriminant = <const T extends string>(literal: T) =>
  v.pipe(v.literal(literal), climb("a different type is a different setting"));

export const colorSchema = v.variant("type", [
  v.object({ type: discriminant("transparent") }),
  v.object({ type: discriminant("theme"), name: v.pipe(v.string(), climb("a color is its value")) }),
  v.object({ type: discriminant("custom"), color: v.pipe(v.string(), climb("a color is its value")) }),
]);
export type ColorSettings = v.InferOutput<typeof colorSchema>;

// The routine id is opaque for the same reason as in the routine condition below. The scale is
// never copied here: a ramp follows whatever the routine's is now.
const rampColorSchema = v.object({
  type: discriminant("ramp"),
  routineId: v.pipe(v.string(), v.minLength(1), climb("a ramp is about one routine")),
  lowest: v.pipe(colorSchema, climb("a color is its value")),
  middle: v.optional(v.pipe(v.nullable(colorSchema), climb("a color is its value")), null),
  highest: v.pipe(colorSchema, climb("a color is its value")),
});
export type RampColor = v.InferOutput<typeof rampColorSchema>;

/** What a decoration's style can be colored with. Everything else colored in settings takes `colorSchema`. */
export const decorationColorSchema = v.variant("type", [...colorSchema.options, rampColorSchema]);
export type DecorationColor = v.InferOutput<typeof decorationColorSchema>;

// Every slot arrives visible. Under the last-wins cascade a transparent value is a declaration
// that cancels a broader scope's, not an absence, so an invisible default silently switches off
// a vault-wide rule. Theme variables rather than hex so a decoration follows the user's theme.
export const accentFill = (): ColorSettings => ({ type: "theme", name: "interactive-accent" });
export const accentInk = (): ColorSettings => ({ type: "theme", name: "text-accent" });

export const borderSideSchema = v.object({
  show: v.optional(v.boolean(), false),
  width: v.optional(v.pipe(v.number(), v.minValue(0)), 1),
  color: v.optional(decorationColorSchema, accentInk),
  style: v.optional(v.string(), "solid"),
});
export type BorderSide = v.InferOutput<typeof borderSideSchema>;

export const defaultBorderSide = (): Drawable<BorderSide> => ({
  show: true,
  width: 1,
  color: accentInk(),
  style: "solid",
});

const onlyItsColor = v.pipe(decorationColorSchema, climb("a background or color style is only its color"));
const backgroundStyle = v.object({ type: discriminant("background"), color: onlyItsColor });
const colorStyle = v.object({ type: discriminant("color"), color: onlyItsColor });

// A repair never shows more than the user wrote, so a lost side comes back hidden.
const borderSide = v.optional(borderSideSchema, () => ({ ...defaultBorderSide(), show: false }));
const borderStyle = v.object({
  type: discriminant("border"),
  border: v.pipe(
    v.union([v.literal("uniform"), v.literal("different")]),
    climb("a uniform border can show sides the user hid"),
  ),
  left: borderSide,
  right: borderSide,
  top: borderSide,
  bottom: borderSide,
});

const placementX = v.union([v.literal("left"), v.literal("center"), v.literal("right")]);
const placementY = v.union([v.literal("top"), v.literal("middle"), v.literal("bottom")]);

const shapeStyle = v.object({
  type: discriminant("shape"),
  size: v.optional(v.pipe(v.number(), v.minValue(0)), 0.4),
  shape: v.optional(
    v.union([
      v.literal("square"),
      v.literal("circle"),
      v.literal("triangle-up"),
      v.literal("triangle-down"),
      v.literal("triangle-left"),
      v.literal("triangle-right"),
    ]),
    "circle",
  ),
  color: v.optional(decorationColorSchema, accentInk),
  placement_x: v.optional(placementX, "center"),
  placement_y: v.optional(placementY, "bottom"),
});

const cornerStyle = v.object({
  type: discriminant("corner"),
  placement: v.optional(
    v.union([v.literal("top-left"), v.literal("top-right"), v.literal("bottom-left"), v.literal("bottom-right")]),
    "top-left",
  ),
  color: v.optional(decorationColorSchema, accentInk),
});

const iconStyle = v.object({
  type: discriminant("icon"),
  icon: v.optional(v.string(), "star"),
  placement_x: v.optional(placementX, "center"),
  placement_y: v.optional(placementY, "top"),
  color: v.optional(decorationColorSchema, accentInk),
  size: v.optional(v.pipe(v.number(), v.minValue(0)), 0.5),
});

const narrowText = v.variant("type", [
  v.object({ type: discriminant("same") }),
  v.object({ type: discriminant("pattern"), pattern: v.pipe(v.string(), climb("a text is its pattern")) }),
  v.object({ type: discriminant("hidden") }),
]);

const textStyle = v.object({
  type: discriminant("text"),
  routineId: v.pipe(v.string(), v.minLength(1), climb("a text is about one routine")),
  pattern: v.pipe(v.string(), v.minLength(1), climb("a text is its pattern")),
  narrow: v.optional(narrowText, () => ({ type: "same" as const })),
  placement_x: v.optional(placementX, "center"),
  placement_y: v.optional(placementY, "bottom"),
  color: v.optional(decorationColorSchema, accentInk),
  size: v.optional(v.pipe(v.number(), v.minValue(0)), 0.6),
});
export type JournalDecorationText = v.InferOutput<typeof textStyle>;

export const decorationStyleSchema = v.variant("type", [
  backgroundStyle,
  colorStyle,
  borderStyle,
  shapeStyle,
  cornerStyle,
  iconStyle,
  textStyle,
]);
export type JournalDecorationStyle = v.InferOutput<typeof decorationStyleSchema>;

type Drawable<T> = {
  [K in keyof T]: T[K] extends DecorationColor
    ? ColorSettings
    : T[K] extends { color: DecorationColor }
      ? Drawable<T[K]>
      : T[K];
};
/** A text with its patterns already filled in. */
export interface DrawableText {
  readonly type: "text";
  readonly text: string;
  /** What a narrow calendar draws in place of `text`; empty when it draws nothing. */
  readonly narrowText: string;
  /** The routine and its recorded value in full, whatever the pattern shows of them. */
  readonly entry: { readonly name: string; readonly value: string };
  readonly placement_x: JournalDecorationText["placement_x"];
  readonly placement_y: JournalDecorationText["placement_y"];
  readonly color: ColorSettings;
  readonly size: number;
}
/** A style with everything it takes from a routine resolved, which is all that anything painting a cell accepts. */
export type DrawableStyle = Drawable<Exclude<JournalDecorationStyle, JournalDecorationText>> | DrawableText;
export type DrawableBorderSide = Drawable<BorderSide>;
export type DrawableStyleOf<K extends DrawableStyle["type"]> = Extract<DrawableStyle, { type: K }>;

export type JournalDecorationBackground = v.InferOutput<typeof backgroundStyle>;
export type JournalDecorationColor = v.InferOutput<typeof colorStyle>;
export type JournalDecorationBorder = v.InferOutput<typeof borderStyle>;
export type JournalDecorationShape = v.InferOutput<typeof shapeStyle>;
export type JournalDecorationCorner = v.InferOutput<typeof cornerStyle>;
export type JournalDecorationIcon = v.InferOutput<typeof iconStyle>;

const stringOps = v.union([v.literal("contains"), v.literal("starts-with"), v.literal("ends-with")]);

const titleCondition = v.object({
  type: v.literal("title"),
  condition: stringOps,
  value: v.string(),
});

const tagCondition = v.object({
  type: v.literal("tag"),
  condition: stringOps,
  value: v.string(),
});

const stringPropertyCondition = v.object({
  type: v.literal("property"),
  name: v.pipe(
    v.string(),
    v.minLength(1, () => m.journal_property_name_required()),
  ),
  valueType: v.literal("text"),
  condition: v.union([
    v.literal("exists"),
    v.literal("does-not-exist"),
    v.literal("eq"),
    v.literal("neq"),
    v.literal("contains"),
    v.literal("does-not-contain"),
    v.literal("starts-with"),
    v.literal("ends-with"),
  ]),
  value: v.string(),
});

const numberPropertyCondition = v.object({
  type: v.literal("property"),
  name: v.pipe(
    v.string(),
    v.minLength(1, () => m.journal_property_name_required()),
  ),
  valueType: v.literal("number"),
  condition: v.union([
    v.literal("exists"),
    v.literal("does-not-exist"),
    v.literal("eq"),
    v.literal("neq"),
    v.literal("lt"),
    v.literal("lte"),
    v.literal("gt"),
    v.literal("gte"),
  ]),
  value: v.number(),
});

const booleanPropertyCondition = v.object({
  type: v.literal("property"),
  name: v.pipe(
    v.string(),
    v.minLength(1, () => m.journal_property_name_required()),
  ),
  valueType: v.literal("checkbox"),
  condition: v.union([v.literal("exists"), v.literal("does-not-exist"), v.literal("is-true"), v.literal("is-false")]),
});

const datePropertyCondition = v.object({
  type: v.literal("property"),
  name: v.pipe(
    v.string(),
    v.minLength(1, () => m.journal_property_name_required()),
  ),
  valueType: v.literal("date"),
  condition: v.union([
    v.literal("exists"),
    v.literal("does-not-exist"),
    v.literal("eq"),
    v.literal("neq"),
    v.literal("lt"),
    v.literal("lte"),
    v.literal("gt"),
    v.literal("gte"),
  ]),
  value: v.string(),
});

const propertyCondition = v.union([
  stringPropertyCondition,
  numberPropertyCondition,
  booleanPropertyCondition,
  datePropertyCondition,
]);

export const filterConditionSchema = v.union([titleCondition, tagCondition, propertyCondition]);
export type FilterCondition = v.InferOutput<typeof filterConditionSchema>;

// Opaque ids, deliberately unbranded: journals/config.ts imports this module, so importing
// typeIdSchema back would close a cycle. An empty list means "any type".
const noteletScopeEntries = {
  source: v.optional(
    v.pipe(
      v.union([v.literal("note"), v.literal("notelets"), v.literal("both")]),
      climb("a different source marks different notes"),
    ),
    "note",
  ),
  quantifier: v.optional(
    v.pipe(
      v.union([v.literal("any"), v.literal("all"), v.literal("none")]),
      climb("a different quantifier marks different days"),
    ),
    "any",
  ),
  typeIds: v.optional(v.pipe(v.array(v.string()), climb("empty means any type")), () => []),
};
export type NoteletScope = v.InferOutput<v.ObjectSchema<typeof noteletScopeEntries, undefined>>;

const scoped = <const TEntries extends v.ObjectEntries>(arm: v.ObjectSchema<TEntries, undefined>) =>
  v.object({ ...arm.entries, ...noteletScopeEntries });

const scopedTagCondition = scoped(tagCondition);
const scopedStringPropertyCondition = scoped(stringPropertyCondition);
const scopedNumberPropertyCondition = scoped(numberPropertyCondition);
const scopedBooleanPropertyCondition = scoped(booleanPropertyCondition);
const scopedPropertyCondition = v.union([
  scopedStringPropertyCondition,
  scopedNumberPropertyCondition,
  scopedBooleanPropertyCondition,
  scoped(datePropertyCondition),
]);

const weekdayCondition = v.object({
  type: v.literal("weekday"),
  weekdays: v.array(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(6))),
});

const offsetCondition = v.object({
  type: v.literal("offset"),
  offset: v.pipe(
    v.number(),
    v.integer(),
    // 0 is unreachable — offsets are 1-based from both ends — but it is accepted rather
    // than rejected, since existing configs carry it.
    v.transform((n) => (n === 0 ? 1 : n)),
  ),
});

const noteSizeCondition = v.object({
  type: v.literal("note-size"),
  unit: v.union([v.literal("words"), v.literal("characters")]),
  condition: v.union([v.literal("lt"), v.literal("lte"), v.literal("gt"), v.literal("gte")]),
  // Strict pipe is safe only because `ConditionNoteSize.vue` (isValidThreshold) is the sole writer and never lets a cleared or fractional value through.
  value: v.pipe(v.number(), v.integer(), v.minValue(0)),
});

const hasNoteCondition = v.object({
  type: v.literal("has-note"),
  presence: v.optional(
    v.pipe(v.union([v.literal("exists"), v.literal("missing")]), climb("missing marks the opposite days")),
    "exists",
  ),
});
const linkedCondition = v.object({
  type: v.literal("linked"),
  // Strict pipe is safe only because the editor is the sole writer and never lets a cleared value through.
  atLeast: v.pipe(v.number(), v.integer(), v.minValue(1)),
});
const createdCondition = v.object({
  type: v.literal("created"),
  // Strict pipe for the same reason as linked: the editor never lets a cleared value through.
  atLeast: v.pipe(v.number(), v.integer(), v.minValue(1)),
});
const tasksCondition = v.object({ type: v.literal("tasks"), ...taskQuestionSchema.entries });

// An opaque id for the same reason as typeIds above.
const routineRef = v.pipe(v.string(), v.minLength(1));
const routineStateCondition = v.object({
  type: v.literal("routine"),
  routineId: routineRef,
  condition: v.picklist(["recorded", "not-recorded", "done", "missed", "skipped", "met", "partly-met"]),
});
const routineComparisonCondition = v.object({
  type: v.literal("routine"),
  routineId: routineRef,
  condition: v.picklist(["eq", "gte", "lte"]),
  value: v.number(),
});
const routineCondition = v.union([routineStateCondition, routineComparisonCondition]);

const hasNoteletCondition = v.object({
  type: v.literal("has-notelet"),
  typeIds: noteletScopeEntries.typeIds,
});

export const decorationConditionSchema = v.union([
  titleCondition,
  scopedTagCondition,
  scopedPropertyCondition,
  dateConditionSchema,
  weekdayCondition,
  offsetCondition,
  hasNoteCondition,
  linkedCondition,
  createdCondition,
  tasksCondition,
  noteSizeCondition,
  hasNoteletCondition,
  routineCondition,
]);
export type JournalDecorationCondition = v.InferOutput<typeof decorationConditionSchema>;

const decorationMode = v.pipe(v.union([v.literal("and"), v.literal("or")]), climb("and and or mark different days"));

export const calendarConditionSchema = v.union([dateConditionSchema, weekdayCondition]);
export type CalendarDecorationCondition = v.InferOutput<typeof calendarConditionSchema>;

export const calendarDecorationSchema = v.object({
  mode: decorationMode,
  conditions: v.pipe(
    v.array(calendarConditionSchema),
    whole("a decoration missing one condition matches different days"),
  ),
  styles: v.optional(v.array(decorationStyleSchema), () => []),
  name: v.optional(v.string()),
});
export type CalendarDecoration = v.InferOutput<typeof calendarDecorationSchema>;

export type JournalDecorationTitleCondition = v.InferOutput<typeof titleCondition>;
export type NoteTagCondition = v.InferOutput<typeof tagCondition>;
export type NotePropertyCondition = v.InferOutput<typeof propertyCondition>;
export type JournalDecorationTagCondition = v.InferOutput<typeof scopedTagCondition>;
export type JournalDecorationStringPropertyCondition = v.InferOutput<typeof scopedStringPropertyCondition>;
export type JournalDecorationNumberPropertyCondition = v.InferOutput<typeof scopedNumberPropertyCondition>;
export type JournalDecorationBooleanPropertyCondition = v.InferOutput<typeof scopedBooleanPropertyCondition>;
export type JournalDecorationPropertyCondition = v.InferOutput<typeof scopedPropertyCondition>;
export type JournalDecorationDateCondition = v.InferOutput<typeof dateConditionSchema>;
export type JournalDecorationWeekdayCondition = v.InferOutput<typeof weekdayCondition>;
export type JournalDecorationOffsetCondition = v.InferOutput<typeof offsetCondition>;
export type JournalDecorationNoteSizeCondition = v.InferOutput<typeof noteSizeCondition>;
export type JournalDecorationTasksCondition = v.InferOutput<typeof tasksCondition>;
export type JournalDecorationHasNoteletCondition = v.InferOutput<typeof hasNoteletCondition>;
export type JournalDecorationRoutineCondition = v.InferOutput<typeof routineCondition>;

export const decorationSchema = v.object({
  mode: decorationMode,
  conditions: v.pipe(
    v.array(decorationConditionSchema),
    whole("a decoration missing one condition matches different days"),
  ),
  styles: v.optional(v.array(decorationStyleSchema), () => []),
  name: v.optional(v.string()),
});
export type JournalDecoration = v.InferOutput<typeof decorationSchema>;

/** A decoration's name for display, or undefined when it has none worth showing. */
export function decorationName(decoration: { readonly name?: string }): string | undefined {
  const name = decoration.name?.trim();
  return name === undefined || name === "" ? undefined : name;
}
