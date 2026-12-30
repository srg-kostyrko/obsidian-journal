import { ratingPoints, type Routine } from "@/journals/routines/config";

import { accentInk } from "./config";
import { drawText, sampleValue } from "./text-pattern";
import { colorToString } from "./ui/color";

import type {
  BorderSide,
  ColorSettings,
  DecorationColor,
  DrawableStyle,
  DrawableText,
  JournalDecorationStyle,
  JournalDecorationText,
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
    // What a text says is worth more than its color, so losing the color must not hide it.
    if (color === null && style.type === "text") return { ...style, color: accentInk() };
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

/** A stored style with what it takes from routines resolved, or null when that leaves nothing of it to draw. */
export function drawStyle(
  style: JournalDecorationStyle,
  colorOf: (ramp: RampColor) => ColorSettings | null,
  textOf: (style: JournalDecorationText) => Omit<DrawableText, "color"> | null,
): DrawableStyle | null {
  if (style.type === "text") {
    const drawn = textOf(style);
    const color = style.color.type === "ramp" ? colorOf(style.color) : style.color;
    return drawn === null ? null : { ...drawn, color: color ?? accentInk() };
  }
  // Every ramp went through colorOf, which only answers with plain colors.
  return recolorStyle(style, (color) => (color.type === "ramp" ? colorOf(color) : color)) as DrawableStyle | null;
}

/** A stored style without what it took from the routine, or null when nothing of it is left. */
export function withoutRoutine(style: JournalDecorationStyle, routineId: string): JournalDecorationStyle | null {
  if (style.type === "text" && style.routineId === routineId) return null;
  return recolorStyle(style, (color) => (color.type === "ramp" && color.routineId === routineId ? null : color));
}

/**
 * A stored style for a surface with no note behind it: a ramp shows its highest color, and a text a
 * sample value of its routine, or no text at all when the routine is not known.
 */
export function previewStyle(
  style: JournalDecorationStyle,
  routineOf: (id: string) => Routine | undefined = () => undefined,
): DrawableStyle {
  const sampleOf = (text: JournalDecorationText): Omit<DrawableText, "color"> => {
    const routine = routineOf(text.routineId);
    const drawn = routine === undefined ? null : drawText(text, routine, sampleValue(routine));
    const { placement_x, placement_y, size } = text;
    const blank = { type: "text", text: "", narrowText: "", entry: { name: "", value: "" } } as const;
    return drawn ?? { ...blank, placement_x, placement_y, size };
  };
  return drawStyle(style, (ramp) => ramp.highest, sampleOf) ?? (style as DrawableStyle);
}
