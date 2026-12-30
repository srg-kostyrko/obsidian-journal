import { match } from "ts-pattern";

import { colorToString } from "./ui/color";

import type { DrawableBorderSide, DrawableStyle, DrawableStyleOf } from "./config";

export type Placement =
  | "left_top"
  | "left_middle"
  | "left_bottom"
  | "center_top"
  | "center_middle"
  | "center_bottom"
  | "right_top"
  | "right_middle"
  | "right_bottom";

export const PLACEMENTS: readonly Placement[] = [
  "left_top",
  "left_middle",
  "left_bottom",
  "center_top",
  "center_middle",
  "center_bottom",
  "right_top",
  "right_middle",
  "right_bottom",
];

export type CellMark = DrawableStyleOf<"shape" | "icon" | "text">;

export interface CellBorder {
  readonly top: string;
  readonly right: string;
  readonly bottom: string;
  readonly left: string;
}

export interface PaddingExtents {
  top: number;
  right: number;
  bottom: number;
  left: number;
  topBorder: number;
  rightBorder: number;
  bottomBorder: number;
  leftBorder: number;
}

export interface ResolvedCell {
  readonly background: string;
  readonly textColor: string;
  readonly border: CellBorder;
  readonly corners: readonly DrawableStyleOf<"corner">[];
  readonly marks: Readonly<Record<Placement, readonly CellMark[]>>;
  readonly padding: PaddingExtents;
}

export type BorderSideName = keyof CellBorder;

const BORDER_SIDES: readonly BorderSideName[] = ["top", "right", "bottom", "left"];

function emptyMarks(): Record<Placement, CellMark[]> {
  return {
    left_top: [],
    left_middle: [],
    left_bottom: [],
    center_top: [],
    center_middle: [],
    center_bottom: [],
    right_top: [],
    right_middle: [],
    right_bottom: [],
  };
}

function zeroExtents(): PaddingExtents {
  return {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    topBorder: 0,
    rightBorder: 0,
    bottomBorder: 0,
    leftBorder: 0,
  };
}

// A hidden side abstains from the cascade rather than clearing it: a decoration that paints
// only a left accent must leave another decoration's top accent standing.
function sideString(side: DrawableBorderSide): string {
  return `${side.width}px ${side.style} ${colorToString(side.color)}`;
}

function applyBorder(
  border: Record<BorderSideName, string>,
  padding: PaddingExtents,
  style: DrawableStyleOf<"border">,
): void {
  if (style.border === "uniform") {
    if (style.left.show) {
      const uniform = sideString(style.left);
      for (const side of BORDER_SIDES) border[side] = uniform;
    }
    const width = style.left.width;
    padding.topBorder = Math.max(padding.topBorder, width);
    padding.rightBorder = Math.max(padding.rightBorder, width);
    padding.bottomBorder = Math.max(padding.bottomBorder, width);
    padding.leftBorder = Math.max(padding.leftBorder, width);
    return;
  }
  for (const side of BORDER_SIDES) {
    if (!style[side].show) continue;
    border[side] = sideString(style[side]);
  }
  padding.topBorder = Math.max(padding.topBorder, style.top.width);
  padding.rightBorder = Math.max(padding.rightBorder, style.right.width);
  padding.bottomBorder = Math.max(padding.bottomBorder, style.bottom.width);
  padding.leftBorder = Math.max(padding.leftBorder, style.left.width);
}

// The gap is added per mark, before any maximum: it shrinks as a mark grows, so a smaller mark can
// need more room than a larger one beside it.
function applyMarkPadding(padding: PaddingExtents, mark: CellMark): void {
  const reserved = markReservation(mark.size);
  if (mark.placement_y === "top") padding.top = Math.max(padding.top, reserved);
  else if (mark.placement_y === "bottom") padding.bottom = Math.max(padding.bottom, reserved);
  const beside = mark.type === "text" ? textReservation(mark) : reserved;
  if (mark.placement_x === "left") padding.left = Math.max(padding.left, beside);
  else if (mark.placement_x === "right") padding.right = Math.max(padding.right, beside);
}

// Above or below the date a text needs no width, and reserving some would widen every column. Beside it
// the room is for one emoji, which is wider than its font size; it never depends on what the text says,
// or recording a value would reflow the grid.
function textReservation({ size, placement_y }: DrawableStyleOf<"text">): number {
  return placement_y === "middle" && size > 0 ? Number((size * TEXT_BESIDE_EM + 0.1).toFixed(3)) : 0;
}

/** The most a text beside the date may take, in its own font size. */
export const TEXT_BESIDE_EM = 1.4;

// A small dot reads as crowding the number at the gap that suits a large one.
function markReservation(size: number): number {
  if (size <= 0) return 0;
  return Number((size + (size < 0.4 ? 0.15 : 0.1)).toFixed(3));
}

// The cascade: decorations arrive vault-wide first and journal last, so plain overwriting
// resolves every exclusive property to its most specific declaration.
export function resolveCell(styles: readonly DrawableStyle[]): ResolvedCell {
  let background = "inherit";
  let textColor = "inherit";
  const border: Record<BorderSideName, string> = { top: "none", right: "none", bottom: "none", left: "none" };
  const corners = new Map<DrawableStyleOf<"corner">["placement"], DrawableStyleOf<"corner">>();
  const marks = emptyMarks();
  const padding = zeroExtents();

  for (const style of styles) {
    match(style)
      .with({ type: "background" }, (s) => {
        background = colorToString(s.color);
      })
      .with({ type: "color" }, (s) => {
        textColor = colorToString(s.color);
      })
      .with({ type: "border" }, (s) => {
        applyBorder(border, padding, s);
      })
      .with({ type: "corner" }, (s) => {
        corners.set(s.placement, s);
      })
      .with({ type: "shape" }, { type: "icon" }, { type: "text" }, (s) => {
        marks[`${s.placement_x}_${s.placement_y}`].push(s);
        applyMarkPadding(padding, s);
      })
      .exhaustive();
  }

  return { background, textColor, border, corners: [...corners.values()], marks, padding };
}

// Each axis reserves the larger of its two sides on both: the cell centers its content in the
// padding box, so reserving on one side alone would push the text off the cell's own centre.
export function formatPadding(extents: PaddingExtents): string {
  const vertical = axisReservation(
    Math.max(extents.top, extents.bottom),
    Math.max(extents.topBorder, extents.bottomBorder),
  );
  return `${vertical} ${horizontalReservation(extents)}`;
}

// The inline half of formatPadding on its own, for a grid that sizes its columns around the
// reservation rather than painting it.
export function horizontalReservation(extents: PaddingExtents): string {
  return axisReservation(Math.max(extents.left, extents.right), Math.max(extents.leftBorder, extents.rightBorder));
}

// How far marks sit in from every cell edge: clear of the notes calendar's 2px selected-date ring,
// with a pixel to spare. One value for every surface, because a timeline sizes its columns from
// this reservation on a grid that has no cell of its own to ask.
export const MARK_INSET_PX = 3;

// A mark's reservation counts its inset too, or the inset pushes it into the text.
function axisReservation(reserved: number, border: number): string {
  if (reserved <= 0) return `max(0.1em, ${border + 2}px)`;
  return `max(${reserved}em + ${MARK_INSET_PX}px, ${border + 2}px)`;
}

// Reserve the same padding on every cell — the per-side maximum across all cells — so a
// decoration on one cell shifts its content identically to its siblings instead of
// inflating only its own grid row.
export function mergePadding(all: Iterable<PaddingExtents>): PaddingExtents {
  const merged = zeroExtents();
  for (const extents of all) {
    merged.top = Math.max(merged.top, extents.top);
    merged.right = Math.max(merged.right, extents.right);
    merged.bottom = Math.max(merged.bottom, extents.bottom);
    merged.left = Math.max(merged.left, extents.left);
    merged.topBorder = Math.max(merged.topBorder, extents.topBorder);
    merged.rightBorder = Math.max(merged.rightBorder, extents.rightBorder);
    merged.bottomBorder = Math.max(merged.bottomBorder, extents.bottomBorder);
    merged.leftBorder = Math.max(merged.leftBorder, extents.leftBorder);
  }
  return merged;
}

export type ExclusiveProperty =
  | "background"
  | "textColor"
  | "border.top"
  | "border.right"
  | "border.bottom"
  | "border.left"
  | "corner.top-left"
  | "corner.top-right"
  | "corner.bottom-left"
  | "corner.bottom-right";

// Which exclusive properties a style competes for. A hidden border side abstains, so it
// declares nothing; marks never compete, so they declare nothing either.
export function declaredProperties(style: DrawableStyle): readonly ExclusiveProperty[] {
  return match<DrawableStyle, readonly ExclusiveProperty[]>(style)
    .with({ type: "background" }, () => ["background"])
    .with({ type: "color" }, () => ["textColor"])
    .with({ type: "border" }, (s) => {
      if (s.border === "uniform") {
        return s.left.show ? ["border.top", "border.right", "border.bottom", "border.left"] : [];
      }
      return BORDER_SIDES.filter((side) => s[side].show).map((side) => `border.${side}` as ExclusiveProperty);
    })
    .with({ type: "corner" }, (s) => [`corner.${s.placement}` as ExclusiveProperty])
    .with({ type: "shape" }, { type: "icon" }, { type: "text" }, () => [])
    .exhaustive();
}
