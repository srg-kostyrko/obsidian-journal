import { buildNumber } from "@/journals/routines/testing";

import { defaultCondition, defaultDecoration, defaultStyle, type PlainStyleType } from "./defaults";
import { defaultTextStyle } from "./text-pattern";

import type {
  CalendarDecoration,
  JournalDecoration,
  JournalDecorationCondition,
  DrawableStyle,
  JournalDecorationText,
  RampColor,
} from "./config";
import type { CellDecorationState } from "./engine";

export function buildDecoration(overrides: Partial<JournalDecoration> = {}): JournalDecoration {
  return { ...defaultDecoration(), ...overrides };
}

export function buildCalendarDecoration(overrides: Partial<CalendarDecoration> = {}): CalendarDecoration {
  return { mode: "and", conditions: [], styles: [], ...overrides };
}

export function buildCondition<T extends JournalDecorationCondition["type"]>(
  type: T,
  overrides: Partial<Extract<JournalDecorationCondition, { type: T }>> = {},
): Extract<JournalDecorationCondition, { type: T }> {
  return { ...defaultCondition(type), ...overrides };
}

export function buildStyle<T extends PlainStyleType>(
  type: T,
  overrides: Partial<Extract<DrawableStyle, { type: T }>> = {},
): Extract<DrawableStyle, { type: T }> {
  return { ...defaultStyle(type), ...overrides };
}

/** A text over `buildNumber`'s routine. */
export function buildText(overrides: Partial<JournalDecorationText> = {}): JournalDecorationText {
  return { ...defaultTextStyle(buildNumber()), ...overrides };
}

export function cellState(styles: readonly DrawableStyle[], names: readonly string[] = []): CellDecorationState {
  return { styles, names };
}

/** A ramp over `buildRating`'s routine. */
export function buildRamp(overrides: Partial<RampColor> = {}): RampColor {
  return {
    type: "ramp",
    routineId: "mood-id",
    lowest: { type: "custom", color: "#000000" },
    middle: null,
    highest: { type: "custom", color: "#ffffff" },
    ...overrides,
  };
}
