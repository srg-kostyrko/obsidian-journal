import { defaultCondition, defaultDecoration, defaultStyle } from "./defaults";

import type {
  CalendarDecoration,
  JournalDecoration,
  JournalDecorationCondition,
  DrawableStyle,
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

export function buildStyle<T extends DrawableStyle["type"]>(
  type: T,
  overrides: Partial<Extract<DrawableStyle, { type: T }>> = {},
): Extract<DrawableStyle, { type: T }> {
  return { ...defaultStyle(type), ...overrides };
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
