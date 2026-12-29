import { ratingPoints, type Routine } from "@/journals/routines/config";

import { accentInk } from "./config";
import { colorToString } from "./ui/color";

import type {
  BorderSide,
  ColorSettings,
  DecorationColor,
  DrawableStyle,
  JournalDecorationStyle,
  RampColor,
} from "./config";

const SIDES = ["left", "right", "top", "bottom"] as const;

export interface RampScale {
  readonly start: number;
  readonly end: number;
}

/** What a ramp on this routine runs over: a rating's scale, or a number's way from zero to its goal. */
export function rampScaleOf(routine: Routine): RampScale | undefined {
  if (routine.kind === "rating") return { start: routine.start, end: routine.end };
  // The highest color would mark the limit of an at-most goal, and going past it would look the same.
  if (routine.kind !== "number" || routine.goal?.type !== "at-least") return undefined;
  return { start: 0, end: routine.goal.value };
}

/** Values to preview a ramp by, from its start to its end. */
export function rampSamples(routine: Routine): number[] {
  if (routine.kind === "rating") return ratingPoints(routine);
  const scale = rampScaleOf(routine);
  if (scale === undefined) return [];
  return [...[0, 1, 2, 3].map((step) => Number(((scale.end * step) / 4).toPrecision(6))), scale.end];
}

interface Stop {
  readonly at: number;
  readonly color: ColorSettings;
}

/** The color a value on the scale gets: one of the ramp's own, or a blend of the two around it. */
export function rampColorAt(ramp: RampColor, scale: RampScale, value: number, canMix = canMixColors()): ColorSettings {
  const position = (value - scale.start) / (scale.end - scale.start);
  const first: Stop = { at: 0, color: ramp.lowest };
  const last: Stop = { at: 1, color: ramp.highest };
  const center: Stop | undefined = ramp.middle === null ? undefined : { at: 0.5, color: ramp.middle };
  const from = center !== undefined && position >= center.at ? center : first;
  const to = center !== undefined && position < center.at ? center : last;

  const share = (position - from.at) / (to.at - from.at);
  if (share <= 0) return from.color;
  if (share >= 1) return to.color;
  if (!canMix) return share < 0.5 ? from.color : to.color;
  const fromPercent = percent((1 - share) * 100);
  const toPercent = percent(100 - fromPercent);
  return {
    type: "custom",
    color: `color-mix(in oklab, ${colorToString(from.color)} ${String(fromPercent)}%, ${colorToString(to.color)} ${String(toPercent)}%)`,
  };
}

function percent(value: number): number {
  return Number(value.toFixed(2));
}

// Android's WebView updates apart from Obsidian, so a supported device can lack color-mix().
function canMixColors(): boolean {
  return typeof CSS !== "undefined" && CSS.supports("color", "color-mix(in oklab, red, blue)");
}

// The style itself comes back when no color changed, so a caller can tell an untouched one apart.
function recolorStyle(
  style: JournalDecorationStyle,
  recolor: (color: DecorationColor) => DecorationColor | null,
): JournalDecorationStyle | null {
  if (style.type !== "border") {
    const color = recolor(style.color);
    if (color === style.color) return style;
    return color === null ? null : { ...style, color };
  }

  const recolorSide = (side: BorderSide): BorderSide => {
    const color = recolor(side.color);
    if (color === side.color) return side;
    return color === null ? { ...side, show: false, color: accentInk() } : { ...side, color };
  };
  const next = {
    ...style,
    left: recolorSide(style.left),
    right: recolorSide(style.right),
    top: recolorSide(style.top),
    bottom: recolorSide(style.bottom),
  };
  if (SIDES.every((side) => next[side] === style[side])) return style;
  // A uniform border is painted from its left side alone.
  const painted = style.border === "uniform" ? (["left"] as const) : SIDES;
  const lostEverySide = painted.some((side) => style[side].show) && painted.every((side) => !next[side].show);
  return lostEverySide ? null : next;
}

/** A stored style with its ramps resolved, or null when that leaves nothing of it to draw. */
export function drawStyle(
  style: JournalDecorationStyle,
  colorOf: (ramp: RampColor) => ColorSettings | null,
): DrawableStyle | null {
  // Every ramp went through colorOf, which only answers with plain colors.
  return recolorStyle(style, (color) => (color.type === "ramp" ? colorOf(color) : color)) as DrawableStyle | null;
}

/** A stored style without the colors it took from the routine, or null when nothing of it is left. */
export function withoutRampsOf(style: JournalDecorationStyle, routineId: string): JournalDecorationStyle | null {
  return recolorStyle(style, (color) => (color.type === "ramp" && color.routineId === routineId ? null : color));
}

/** A stored style for a surface with no note behind it: a ramp shows its highest color. */
export function previewStyle(style: JournalDecorationStyle): DrawableStyle {
  return drawStyle(style, (ramp) => ramp.highest) ?? (style as DrawableStyle);
}
