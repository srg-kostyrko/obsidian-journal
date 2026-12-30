import { match } from "ts-pattern";

import {
  accentFill,
  accentInk,
  defaultBorderSide,
  type JournalDecoration,
  type ColorSettings,
  type JournalDecorationCondition,
  type RampColor,
  type DrawableStyle,
} from "./config";
import { DATE_CONDITION_ANY } from "./date-condition";

export type RampRole = "fill" | "ink";

const themeColor = (name: string): ColorSettings => ({ type: "theme", name });

// One hue rather than red to green: a low rating is not an error.
const RAMP_COLORS = {
  fill: { lowest: "background-modifier-border", middle: "background-secondary", highest: "interactive-accent" },
  ink: { lowest: "text-faint", middle: "text-muted", highest: "text-accent" },
} as const satisfies Record<RampRole, Record<"lowest" | "middle" | "highest", string>>;

export function defaultRamp(role: RampRole, routineId: string): RampColor {
  const { lowest, highest } = RAMP_COLORS[role];
  return { type: "ramp", routineId, lowest: themeColor(lowest), middle: null, highest: themeColor(highest) };
}

export function defaultRampMiddle(role: RampRole): ColorSettings {
  return themeColor(RAMP_COLORS[role].middle);
}

export function defaultDecoration(): JournalDecoration {
  return { mode: "and", conditions: [], styles: [] };
}

/** Every style but a text, which cannot start without a routine. */
export type PlainStyleType = Exclude<DrawableStyle["type"], "text">;

export function defaultStyle<T extends PlainStyleType>(type: T): Extract<DrawableStyle, { type: T }>;
export function defaultStyle(type: PlainStyleType): DrawableStyle {
  return match<PlainStyleType, DrawableStyle>(type)
    .with("background", () => ({ type: "background", color: accentFill() }))
    .with("color", () => ({ type: "color", color: accentInk() }))
    .with("border", () => ({
      type: "border",
      border: "uniform",
      left: defaultBorderSide(),
      right: defaultBorderSide(),
      top: defaultBorderSide(),
      bottom: defaultBorderSide(),
    }))
    .with("shape", () => ({
      type: "shape",
      size: 0.25,
      shape: "circle",
      color: accentInk(),
      placement_x: "center",
      placement_y: "bottom",
    }))
    .with("corner", () => ({ type: "corner", placement: "top-left", color: accentInk() }))
    .with("icon", () => ({
      type: "icon",
      // A stored icon name is user data typed into UiIconSuggest, so it stays a free-form
      // string rather than coming from src/ui/icons.ts.
      icon: "star",
      placement_x: "center",
      placement_y: "top",
      color: accentInk(),
      size: 0.5,
    }))
    .exhaustive();
}

export function defaultCondition<T extends JournalDecorationCondition["type"]>(
  type: T,
): Extract<JournalDecorationCondition, { type: T }>;
export function defaultCondition(type: JournalDecorationCondition["type"]): JournalDecorationCondition {
  return match<JournalDecorationCondition["type"], JournalDecorationCondition>(type)
    .with("title", () => ({ type: "title", condition: "contains", value: "" }))
    .with("tag", () => ({
      type: "tag",
      condition: "contains",
      value: "",
      source: "note",
      quantifier: "any",
      typeIds: [],
    }))
    .with("property", () => ({
      type: "property",
      name: "",
      valueType: "text",
      condition: "exists",
      value: "",
      source: "note",
      quantifier: "any",
      typeIds: [],
    }))
    .with("date", () => ({ type: "date", day: DATE_CONDITION_ANY, month: DATE_CONDITION_ANY, year: null }))
    .with("weekday", () => ({ type: "weekday", weekdays: [] }))
    .with("offset", () => ({ type: "offset", offset: 1 }))
    .with("has-note", () => ({ type: "has-note", presence: "exists" }))
    .with("linked", () => ({ type: "linked", atLeast: 1 }))
    .with("created", () => ({ type: "created", atLeast: 1 }))
    .with("tasks", () => ({
      type: "tasks",
      quantifier: "any",
      status: "listing",
      source: "both",
      date: "scheduled-or-due",
      filter: { mode: "and", conditions: [] },
    }))
    .with("note-size", () => ({ type: "note-size", unit: "words", condition: "gt", value: 0 }))
    .with("has-notelet", () => ({ type: "has-notelet" as const, typeIds: [] }))
    .with("routine", () => ({ type: "routine", routineId: "", condition: "recorded" }))
    .exhaustive();
}
