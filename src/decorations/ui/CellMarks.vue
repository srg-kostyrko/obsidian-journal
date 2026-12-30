<script setup lang="ts">
import { computed, nextTick, ref, type ComponentPublicInstance } from "vue";

import { m } from "@/i18n";

import { capMarks } from "../cap-marks";
import { MARK_INSET_PX, TEXT_BESIDE_EM, type CellMark, type Placement } from "../resolve-cell";

import DecorationMark from "./DecorationMark.vue";
import { clipBoxOf, popoverOffset, type PopoverOffset } from "./popover-position";

const props = defineProps<{ marks: Readonly<Record<Placement, readonly CellMark[]>>; limit: number }>();
const markInset = `${MARK_INSET_PX}px`;
const textBeside = `${TEXT_BESIDE_EM}em`;

type RowFlow = "one" | "sides" | "centered";
interface MarkRow {
  readonly name: "top" | "middle" | "bottom";
  readonly places: readonly [Placement, Placement, Placement];
  /** How the row shares its width, when it holds a text; without one every slot keeps its third. */
  readonly flow: RowFlow | undefined;
  readonly columns: string | undefined;
}

const rows = computed<readonly MarkRow[]>(() =>
  (["top", "middle", "bottom"] as const).map((name) => {
    const places = [`left_${name}`, `center_${name}`, `right_${name}`] as const;
    const flow = name === "middle" ? undefined : flowOf(places);
    return { name, places, flow, columns: flow && columnsOf(places, flow) };
  }),
);

function holdsText(place: Placement): boolean {
  return props.marks[place].some((mark) => mark.type === "text");
}

function flowOf(places: MarkRow["places"]): RowFlow | undefined {
  if (places.every((place) => !holdsText(place))) return undefined;
  if (places.filter((place) => props.marks[place].length > 0).length === 1) return "one";
  return props.marks[places[1]].length > 0 ? "centered" : "sides";
}

// Only a text can give way, so a slot of marks alone never gets less than they take up.
function columnsOf([left, center, right]: MarkRow["places"], flow: RowFlow): string {
  const track = (place: Placement, most: "auto" | "1fr"): string =>
    `minmax(${holdsText(place) ? "0" : "min-content"}, ${most})`;
  if (flow === "one") return "minmax(0, 1fr)";
  if (flow === "sides") return `${track(left, "auto")} ${track(right, "auto")}`;
  // Equal sides keep the center on the date, but take only what it leaves over, which can be nothing.
  // A text at the side needs a share of its own, even where that moves the center a little.
  const side = holdsText(center) && (holdsText(left) || holdsText(right)) ? "auto" : "1fr";
  return `${track(left, side)} ${track(center, "auto")} ${track(right, side)}`;
}

const capped = computed(() => capMarks(props.marks, props.limit));
const open = ref<Placement | null>(null);
const anchor = ref<HTMLElement | null>(null);
const popoverEl = ref<HTMLElement | null>(null);
const offset = ref<PopoverOffset | null>(null);
const popoverShift = computed(() => `translate(${offset.value?.dx ?? 0}px, ${offset.value?.dy ?? 0}px)`);

// Not `instanceof HTMLElement`: a popout window builds its nodes from its own constructors, so
// the main window's HTMLElement rejects everything rendered there — and Obsidian's cross-window
// -safe `.instanceOf()` only exists once the real app installs it, so it throws in component tests.
function elementOf(value: unknown): HTMLElement | null {
  const candidate = value as HTMLElement | null;
  return typeof candidate?.getBoundingClientRect === "function" ? candidate : null;
}

async function openPopover(place: Placement, event: MouseEvent): Promise<void> {
  const badge = elementOf(event.currentTarget);
  anchor.value = badge;
  offset.value = null;
  open.value = place;
  // Obsidian hangs its tooltip off the nearest `[aria-label]` ancestor, draws it on the layer
  // above this popover, and ignores a pointer move onto a descendant — so the day cell's date
  // tooltip lands on top of the marks the badge just revealed. The badge's own empty label (see
  // the template) makes the badge that ancestor, which cancels the cell's pending tooltip and
  // shows none of its own; a tooltip already on screen when the pointer arrives needs this too,
  // since a pointerout carrying no relatedTarget is what Obsidian reads as "the pointer left".
  badge?.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, pointerType: "mouse" }));
  // Measured a tick after mounting, not as the popover appears: the marks size themselves through
  // `v-bind()` custom properties, which Vue writes in a post-flush effect, so a box read any
  // earlier holds no marks yet and hangs nowhere near where the laid-out popover will.
  await nextTick();
  const popover = popoverEl.value;
  if (open.value !== place || popover === null || badge === null) return;
  offset.value = popoverOffset(badge.getBoundingClientRect(), popover.getBoundingClientRect(), clipBoxOf(popover));
}

function closePopover(): void {
  open.value = null;
  anchor.value = null;
  offset.value = null;
}

function capturePopover(element: Element | ComponentPublicInstance | null): void {
  popoverEl.value = elementOf(element);
}
</script>

<template>
  <span class="cell-marks">
    <span
      v-for="row of rows"
      :key="row.name"
      class="mark-row"
      :class="`mark-row-${row.name}`"
      :data-flow="row.flow"
      :style="{ gridTemplateColumns: row.columns }"
    >
      <template v-for="place of row.places" :key="place">
        <span v-if="marks[place].length > 0" :class="`place place-${place}`">
          <DecorationMark v-for="(mark, i) of capped[place].visible" :key="i" :mark="mark" />
          <span
            v-if="capped[place].hidden.length > 0"
            class="mark-overflow"
            data-testid="mark-overflow"
            aria-hidden="true"
            aria-label=""
            @mouseenter="void openPopover(place, $event)"
            @mouseleave="closePopover"
          >
            <span class="mark-overflow__count">{{
              m.decoration_mark_overflow_badge({ count: capped[place].hidden.length })
            }}</span>
            <span
              v-if="open === place"
              :ref="capturePopover"
              class="mark-overflow__popover"
              :class="{ 'mark-overflow__popover--placed': offset !== null }"
              data-testid="mark-overflow-popover"
            >
              <DecorationMark v-for="(mark, i) of capped[place].hidden" :key="i" :mark="mark" full />
            </span>
          </span>
        </span>
      </template>
    </span>
  </span>
</template>

<style scoped>
.cell-marks {
  position: absolute;
  inset: v-bind(markInset);
  pointer-events: none;
  display: grid;
  /* minmax(0, 1fr), not 1fr: a grid item's automatic minimum size is its content, so a slot
     holding more than a third of the cell's width — two marks and a badge, in a sidebar — widens
     its own column and shoves the other two slots out past the cell's edge. */
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-rows: repeat(3, minmax(0, 1fr));
}
/* The slot hugs its content and `align-self` seats that box in its third of the cell, so
   `align-items` is free to line the marks up against each other. Stretching the slot instead
   would make the two jobs one, and the badge — taller than any mark — would sit off their line. */
.place {
  display: flex;
  gap: 2px;
  align-items: center;
}
/* A side text in the middle row stands next to the date, so it is held to the width reserved for it. */
.place-left_middle > :deep(.text-decoration),
.place-right_middle > :deep(.text-decoration) {
  max-width: v-bind(textBeside);
}
.place-left_top {
  grid-area: 1/1;
  justify-content: flex-start;
  align-self: start;
}
.place-left_middle {
  grid-area: 2/1;
  justify-content: flex-start;
  align-self: center;
}
.place-left_bottom {
  grid-area: 3/1;
  justify-content: flex-start;
  align-self: end;
}
.place-center_top {
  grid-area: 1/2;
  justify-content: center;
  align-self: start;
}
.place-center_middle {
  grid-area: 2/2;
  justify-content: center;
  align-self: center;
}
.place-center_bottom {
  grid-area: 3/2;
  justify-content: center;
  align-self: end;
}
.place-right_top {
  grid-area: 1/3;
  justify-content: flex-end;
  align-self: start;
}
.place-right_middle {
  grid-area: 2/3;
  justify-content: flex-end;
  align-self: center;
}
.place-right_bottom {
  grid-area: 3/3;
  justify-content: flex-end;
  align-self: end;
}

/* Without a text a row is not there at all, and its slots sit in the cell's own grid. */
.mark-row {
  display: contents;
}
/* A text is wider than a third of a narrow cell, so its row spans the cell and gives each slot
   what it needs instead. */
.mark-row[data-flow] {
  display: grid;
  column-gap: 2px;
  justify-content: space-between;
  min-width: 0;
}
.mark-row-top[data-flow] {
  grid-area: 1 / 1 / 2 / -1;
  align-self: start;
}
.mark-row-bottom[data-flow] {
  grid-area: 3 / 1 / 4 / -1;
  align-self: end;
}
.mark-row[data-flow] > .place {
  grid-area: auto;
  min-width: 0;
}
.mark-row[data-flow="centered"] > .place {
  grid-row: 1;
}
.mark-row[data-flow="centered"] > :is(.place-left_top, .place-left_bottom) {
  grid-column: 1;
}
.mark-row[data-flow="centered"] > :is(.place-center_top, .place-center_bottom) {
  grid-column: 2;
}
.mark-row[data-flow="centered"] > :is(.place-right_top, .place-right_bottom) {
  grid-column: 3;
}
/* Only the text gives way when a row is short of room. */
.mark-row[data-flow] > .place > :deep(:not(.text-decoration)) {
  flex: none;
}

/* The mark grid is pointer-transparent so a click still reaches the cell underneath. The badge
   is the one thing in it that must receive hover, so it opts back in. */
.mark-overflow {
  pointer-events: auto;
  position: relative;
  flex: none;
  line-height: 1;
  border-radius: var(--radius-s);
  background-color: var(--background-modifier-border);
  color: var(--text-muted);
  cursor: default;
}
/* The shrink sits on the count, not on the badge: the popover renders marks sized in `em` and
   would otherwise inherit the shrink and compound with it. */
.mark-overflow__count {
  display: block;
  padding: 1px 2px;
  font-size: 0.55em;
  line-height: 1;
  font-weight: 600;
}
.mark-overflow__popover {
  position: absolute;
  /* Flush against the badge, no gap: a gap between the badge's border box and the popover's
     hit-tests to the cell behind, which fires the badge's mouseleave and unmounts the popover
     (v-if) while the pointer is still crossing toward it. */
  top: 100%;
  right: 0;
  transform: v-bind(popoverShift);
  z-index: var(--layer-popover);
  /* Shifted from script, so it spends its first frame wherever the badge alone would put it —
     which, near the edge of a narrow surface, is half outside it. */
  visibility: hidden;
  display: flex;
  gap: 4px;
  align-items: center;
  padding: var(--size-2-2) var(--size-2-3);
  border: 1px solid var(--background-modifier-border);
  border-radius: var(--radius-s);
  background-color: var(--background-secondary);
  box-shadow: var(--shadow-s);
  /* A peek, not a poster: marks read at a multiple of the size they have in the cell. */
  font-size: 2.5em;
  white-space: nowrap;
}
.mark-overflow__popover--placed {
  visibility: visible;
}
</style>
