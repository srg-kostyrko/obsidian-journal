<script setup lang="ts">
import { useElementSize } from "@vueuse/core";
import { computed, ref, useId, useTemplateRef, watch } from "vue";

import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { JournalsRepository } from "@/journals/repository";
import { appearanceSlice, ROW_FLOOR_PX } from "@/notes-calendar/appearance/slice";
import { SettingsService } from "@/settings";
import { icons } from "@/ui/icons";
import UiIconButton from "@/ui/UiIconButton.vue";
import UiSettingRow from "@/ui/UiSettingRow.vue";

import { defaultStyle } from "../../defaults";
import { previewStyle } from "../../ramp";
import { STYLE_SLOT_KEYS } from "../../style-slots";
import { defaultTextStyle } from "../../text-pattern";
import DecorationPreview from "../../ui/DecorationPreview.vue";

import CanvasRegionBorder from "./CanvasRegionBorder.vue";
import CanvasRegionCorners from "./CanvasRegionCorners.vue";
import CanvasRegionSlots from "./CanvasRegionSlots.vue";
import CanvasRegionWhole from "./CanvasRegionWhole.vue";
import DecorationLayerStrip from "./DecorationLayerStrip.vue";
import { textError } from "./pattern-error";
import StyleBackground from "./StyleBackground.vue";
import StyleBorder from "./StyleBorder.vue";
import StyleColor from "./StyleColor.vue";
import StyleCorner from "./StyleCorner.vue";
import StyleIcon from "./StyleIcon.vue";
import StyleShape from "./StyleShape.vue";
import StyleText from "./StyleText.vue";
import { useStyleSlots } from "./use-style-slots";

import type { JournalDecorationCorner, JournalDecorationShape, JournalDecorationStyle } from "../../config";
import type { BorderSideName, Placement } from "../../resolve-cell";
import type { StyleSlotKey } from "../../style-slots";

const props = defineProps<{ name: string; styles: readonly JournalDecorationStyle[]; journalName?: string }>();

const slots = useStyleSlots(props.name, () => props.styles);
// An existing decoration opens on what it actually declares — the first occupied slot in strip
// order — so editing one starts on a filled layer instead of an empty Background. A decoration
// being created has none, and falls back to the first tab.
const activeLayer = ref<StyleSlotKey>(STYLE_SLOT_KEYS.find((key) => slots.occupied.value.has(key)) ?? "background");
const activeSide = ref<BorderSideName>("top");

// Shelf and vault-wide decorations have no journal, so there is no routine to write out.
const journals = props.journalName === undefined ? undefined : useService(JournalsRepository);
const routines = computed(() =>
  props.journalName === undefined ? [] : (journals?.get(props.journalName).getOrUndefined()?.routines ?? []),
);
// A text whose routine is gone keeps its layer, or there would be no way to see or remove it.
const layers = computed(() =>
  STYLE_SLOT_KEYS.filter((key) => key !== "text" || routines.value.length > 0 || slots.occupied.value.has("text")),
);
// A broken text blocks saving from every layer, while its inspector shows on one.
const brokenText = computed(() => {
  const text = slots.get("text");
  return text && textError(text);
});
watch(layers, (keys) => {
  if (!keys.includes(activeLayer.value)) activeLayer.value = "background";
});

// The chips are tabs over one inspector, so every tab points at the same panel.
const inspectorId = useId();

const SIDES: readonly BorderSideName[] = ["top", "right", "bottom", "left"];

const previewDay = new Date().getDate();

// The magnification is measured rather than fixed: a canvas column narrower than the full-size
// cell shrinks the cell, and a constant scale would then leave the preview overhanging the region
// overlay it is supposed to sit under. The source size is the saved wide row min-height, the
// cell height floor the calendar actually renders.
const appearance = useService(SettingsService).getSlice(appearanceSlice);
// The schema allows 0, which would make the magnification a division by zero. Default (null) grows with
// the calendar's width, so the canvas, which has no calendar width, sizes from the row floor.
const cellSourceSizePx = computed(() => {
  const saved = appearance.state.wide.cell.minHeight;
  return saved !== null && saved >= 1 ? saved : ROW_FLOOR_PX;
});
const canvasStyle = computed(() => ({ "--cell-source-size": `${cellSourceSizePx.value}px` }));
const cell = useTemplateRef<HTMLElement>("cell");
const { width: cellWidth } = useElementSize(cell);
const cellStyle = computed(() =>
  cellWidth.value > 0 ? { "--cell-magnification": cellWidth.value / cellSourceSizePx.value } : {},
);

const slotIndexOfActive = computed(() => props.styles.findLastIndex((s) => s.type === activeLayer.value));
const activeName = computed(() => `${props.name}.${slotIndexOfActive.value}`);
const isOccupied = computed(() => slotIndexOfActive.value !== -1);

const previewStyles = computed(() =>
  props.styles.map((style) => previewStyle(style, (id) => routines.value.find((routine) => routine.id === id))),
);
const border = computed(() => slots.get("border"));

// activeSide is UI-only state — it does not come from the stored border, so nothing else keeps
// it pointed at a side that is actually shown. Left stale (e.g. after opening a per-side border
// that only shows `bottom`, or after Remove hides the currently active side) the inspector edits
// a hidden side invisibly and a second Remove click becomes a silent no-op. Reconcile whenever
// the border layer is active and the stored per-side border changes — immediately included,
// since a decoration whose first occupied slot is the border now opens on that layer without
// anyone ever switching to it.
watch(
  [activeLayer, border],
  ([layer, current]) => {
    if (layer !== "border" || current?.border !== "different") return;
    if (current[activeSide.value].show) return;
    const next = SIDES.find((side) => current[side].show);
    if (next !== undefined) activeSide.value = next;
  },
  { immediate: true },
);

const markPlacement = computed<Placement | undefined>(() => {
  const style = slots.get(activeLayer.value);
  if (style === undefined) return;
  if (style.type !== "shape" && style.type !== "icon" && style.type !== "text") return;
  return `${style.placement_x}_${style.placement_y}`;
});

const cornerPlacement = computed<JournalDecorationCorner["placement"] | undefined>(
  () => slots.get("corner")?.placement,
);

const wholeRegionLabel = computed(() =>
  activeLayer.value === "color"
    ? m.decoration_canvas_region_label({ type: "color" })
    : m.decoration_canvas_region_label({ type: "background" }),
);

// Splitting the Placement string would need a cast back to the two literal unions, so the
// mapping is spelled out instead.
const MARK_PLACEMENTS: Record<
  Placement,
  { x: JournalDecorationShape["placement_x"]; y: JournalDecorationShape["placement_y"] }
> = {
  left_top: { x: "left", y: "top" },
  left_middle: { x: "left", y: "middle" },
  left_bottom: { x: "left", y: "bottom" },
  center_top: { x: "center", y: "top" },
  center_middle: { x: "center", y: "middle" },
  center_bottom: { x: "center", y: "bottom" },
  right_top: { x: "right", y: "top" },
  right_middle: { x: "right", y: "middle" },
  right_bottom: { x: "right", y: "bottom" },
};

// Marks and corners each hold one occupant, so a click on another region moves it rather than
// adding a second. Border is the exception and is handled by chooseSide.
//
// Each handler performs exactly ONE write. An add()-then-put() pair would be wrong: `styles`
// arrives as a prop, and put() re-reads it to find the slot's index, so within one handler the
// second call can still see the pre-add array and push a duplicate. Building the finished style
// from `get() ?? defaultStyle()` and writing once sidesteps the ordering entirely.
function chooseMark(placement: Placement): void {
  const layer = activeLayer.value;
  const { x, y } = MARK_PLACEMENTS[placement];
  if (layer === "text") {
    const first = routines.value.at(0);
    const text = slots.get("text") ?? (first === undefined ? undefined : defaultTextStyle(first));
    if (text !== undefined) slots.put("text", { ...text, placement_x: x, placement_y: y });
    return;
  }
  if (layer !== "shape" && layer !== "icon") return;
  const style = slots.get(layer) ?? defaultStyle(layer);
  slots.put(layer, { ...style, placement_x: x, placement_y: y });
}

function chooseCorner(placement: JournalDecorationCorner["placement"]): void {
  const style = slots.get("corner") ?? defaultStyle("corner");
  slots.put("corner", { ...style, placement });
}

function chooseWhole(): void {
  const layer = activeLayer.value;
  if (layer !== "background" && layer !== "color") return;
  if (slots.get(layer) === undefined) slots.add(layer);
}

function chooseRing(): void {
  if (slots.get("border") === undefined) slots.add("border");
}

function chooseSide(side: BorderSideName): void {
  activeSide.value = side;
  const current = slots.get("border");
  if (current === undefined) return;
  if (current[side].show) return;
  slots.put("border", { ...current, [side]: { ...current[side], show: true } });
}

// A border with every side hidden would be a filled slot declaring nothing at all, which is
// exactly what an empty slot means. Emptying it keeps the two states distinct.
function removeActive(): void {
  const layer = activeLayer.value;
  if (layer !== "border") {
    slots.remove(layer);
    return;
  }
  const current = slots.get("border");
  if (current === undefined) return;
  if (current.border === "uniform") {
    slots.remove("border");
    return;
  }
  const next = { ...current, [activeSide.value]: { ...current[activeSide.value], show: false } };
  const anyShown = SIDES.some((side) => next[side].show);
  if (anyShown) slots.put("border", next);
  else slots.remove("border");
}
</script>

<template>
  <div class="decoration-canvas" :style="canvasStyle">
    <DecorationLayerStrip
      v-model="activeLayer"
      :keys="layers"
      :text-error="brokenText"
      :occupied="slots.occupied.value"
      :panel-id="inspectorId"
    />

    <div class="stage">
      <div ref="cell" class="cell" :style="cellStyle">
        <DecorationPreview :styles="previewStyles">{{ previewDay }}</DecorationPreview>
        <CanvasRegionWhole
          v-if="activeLayer === 'background' || activeLayer === 'color'"
          :label="wholeRegionLabel"
          :occupied="isOccupied"
          @choose="chooseWhole()"
        />
        <CanvasRegionSlots
          v-else-if="activeLayer === 'shape' || activeLayer === 'icon' || activeLayer === 'text'"
          :occupied="markPlacement"
          :without-center="activeLayer === 'text'"
          @choose="chooseMark"
        />
        <CanvasRegionCorners v-else-if="activeLayer === 'corner'" :occupied="cornerPlacement" @choose="chooseCorner" />
        <CanvasRegionBorder
          v-else
          :border="border"
          :active-side="activeSide"
          @choose-ring="chooseRing"
          @choose-side="chooseSide"
        />
      </div>
    </div>

    <div
      :id="inspectorId"
      class="inspector"
      role="tabpanel"
      :aria-label="m.decoration_style_type_label({ type: activeLayer })"
    >
      <template v-if="isOccupied">
        <StyleBackground v-if="activeLayer === 'background'" :name="activeName" :journal-name="journalName" />
        <StyleColor v-else-if="activeLayer === 'color'" :name="activeName" :journal-name="journalName" />
        <StyleShape v-else-if="activeLayer === 'shape'" :name="activeName" :journal-name="journalName" />
        <StyleIcon v-else-if="activeLayer === 'icon'" :name="activeName" :journal-name="journalName" />
        <StyleText v-else-if="activeLayer === 'text'" :name="activeName" :journal-name="journalName" />
        <StyleCorner v-else-if="activeLayer === 'corner'" :name="activeName" :journal-name="journalName" />
        <StyleBorder v-else :name="activeName" :journal-name="journalName" :side="activeSide" />
        <UiSettingRow controls-only>
          <UiIconButton
            :icon="icons.action.delete"
            :aria-label="m.decoration_canvas_remove_label()"
            @click="removeActive()"
          />
        </UiSettingRow>
      </template>
      <UiSettingRow v-else no-controls>
        <template #description>
          {{ m.decoration_canvas_empty_hint({ type: activeLayer }) }}
        </template>
      </UiSettingRow>
    </div>
  </div>
</template>

<style scoped>
.decoration-canvas {
  /* The canvas is a magnifier, not a big cell: the preview renders at the size a calendar
     cell really is and the whole thing is scaled up. Stretching the preview over the square
     instead leaves a 1px border a hairline and a 0.4em dot a speck, twelve times smaller than
     the share of the cell they will really occupy — which is the one thing the canvas exists
     to show. 12 is the most it is magnified; the script sets --cell-source-size and the
     measured scale. */
  --cell-max-magnification: 12;

  display: flex;
  flex-direction: column;
  gap: var(--size-4-2);
}
.stage {
  display: flex;
  justify-content: center;
  padding: var(--size-4-4);
}
.cell {
  position: relative;
  width: calc(var(--cell-source-size) * var(--cell-max-magnification));
  max-width: 100%;
  aspect-ratio: 1;
  /* Sized by max-width alone: a flex shrink or a cross-axis stretch would resize one axis
     and leave the other on the aspect ratio's answer for the unshrunk width. */
  flex-shrink: 0;
  align-self: center;
  display: flex;
  align-items: center;
  justify-content: center;
}
/* The overlay regions are absolutely positioned against .cell, so the scaled preview must
   land on exactly the same box or the two coordinate spaces drift apart. It does: a centered
   source-sized box scaled about its own centre. The preview's own 2em floor would fight that,
   so the box is stated outright instead. */
.cell :deep(.decoration-preview) {
  width: var(--cell-source-size);
  height: var(--cell-source-size);
  min-width: 0;
  min-height: 0;
  transform: scale(var(--cell-magnification, var(--cell-max-magnification)));
}
</style>
