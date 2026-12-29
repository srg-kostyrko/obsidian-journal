<script setup lang="ts">
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

import { m } from "@/i18n";
import { useModalEscape } from "@/infrastructure/host/modals";

import { ratingPoints } from "../config";

import type { CadenceVerdict } from "../cadence";
import type { Routine } from "../config";
import type { RecordableValue, RoutineValue } from "../values";

const { routine, value, verdict, offersSkip, open, readonly } = defineProps<{
  routine: Routine;
  value: RoutineValue;
  verdict: CadenceVerdict | undefined;
  offersSkip: boolean;
  open: boolean;
  readonly: boolean;
}>();

const emit = defineEmits<{
  open: [];
  close: [];
  set: [value: RecordableValue];
  clear: [];
}>();

const control = useTemplateRef<HTMLElement>("control");
const input = useTemplateRef<HTMLInputElement>("input");
const clearButton = useTemplateRef<HTMLButtonElement>("clearButton");

const invalidId = useId();
const numberText = ref("");
const numberInvalid = ref(false);
// Blur commits only what the user changed: tabbing past an untouched field must not turn an
// out-of-range stored value into a delete.
let dirty = false;
// Closing unmounts the field, and some engines still blur it on the way out.
let settled = false;

// iOS offers only a comma on its decimal pad in several locales, so one comma stands for the
// point when the text has no point of its own.
function normalizeDecimal(text: string): string {
  if (text.includes(".") || text.indexOf(",") !== text.lastIndexOf(",")) return text;
  return text.replace(",", ".");
}

const NUMBER_PATTERN = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

function describeRaw(raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") return m.routine_row_empty();
  if (typeof raw === "string") return raw;
  if (typeof raw === "number" || typeof raw === "boolean") return String(raw);
  return JSON.stringify(raw);
}

function labelOf(point: number): string {
  if (routine.kind !== "rating") return String(point);
  const label = routine.labels[String(point)];
  return label === undefined || label === "" ? String(point) : label;
}

const display = computed<string | null>(() => {
  if (value.kind === "absent") return null;
  if (value.kind === "invalid") return describeRaw(value.raw);
  const stored = value.value;
  if (typeof stored === "string") return m.routine_row_check_value({ value: stored });
  if (routine.kind === "rating") return labelOf(stored);
  return routine.kind === "number" && routine.unit !== "" ? `${String(stored)} ${routine.unit}` : String(stored);
});

const progress = computed<string | null>(() =>
  verdict === undefined
    ? null
    : m.routine_row_progress({
        period: verdict.period,
        state: verdict.excused ? "excused" : "count",
        done: String(verdict.done),
        target: String(verdict.target),
      }),
);

const goal = computed<string | null>(() =>
  routine.kind === "number" && routine.goal !== undefined
    ? m.routine_row_goal({ goal: routine.goal.type, value: String(routine.goal.value) })
    : null,
);

// Described rather than labelled: an aria-label on the value would replace the raw text in the
// button's accessible name, and the raw text is the only thing that says what is stored.
const invalid = computed(() => value.kind === "invalid");

function rawText(raw: unknown): string {
  if (raw === null || raw === undefined || raw === "") return "";
  return typeof raw === "string" ? raw : describeRaw(raw);
}

const points = computed(() => (routine.kind === "rating" ? ratingPoints(routine) : []));

function isCurrent(candidate: RecordableValue): boolean {
  return value.kind === "recorded" && value.value === candidate;
}

watch(
  () => open,
  async (isOpen) => {
    if (!isOpen) return;
    settled = false;
    dirty = false;
    numberInvalid.value = false;
    // An invalid stored value is prefilled raw: Enter on an untouched field must read as invalid,
    // not as the empty commit that deletes it.
    if (value.kind === "recorded") numberText.value = String(value.value);
    else numberText.value = value.kind === "invalid" ? rawText(value.raw) : "";
    await nextTick();
    const target = input.value ?? control.value?.querySelector<HTMLElement>("[aria-pressed='true'], button");
    target?.focus();
  },
  { flush: "post" },
);

function pick(chosen: RecordableValue): void {
  settled = true;
  emit("set", chosen);
}

function clear(): void {
  settled = true;
  emit("clear");
}

function commitNumber(): void {
  // A stored null or "" prefills as an empty field, which must not read as the empty commit
  // that clears: only an edit by the user can turn an invalid value into a deletion.
  if (!dirty && value.kind === "invalid") {
    numberInvalid.value = true;
    return;
  }
  const text = normalizeDecimal(numberText.value.trim());
  if (text === "") {
    clear();
    return;
  }
  if (!NUMBER_PATTERN.test(text) || !Number.isFinite(Number(text))) {
    numberInvalid.value = true;
    return;
  }
  pick(Number(text));
}

function onNumberInput(): void {
  dirty = true;
  numberInvalid.value = false;
}

function onNumberBlur(event: FocusEvent): void {
  if (settled || !dirty) return;
  const field = event.currentTarget as HTMLInputElement;
  // A window losing focus blurs its field while the field stays the active element; only focus
  // that actually went elsewhere in the window is a commit.
  if (field.ownerDocument.activeElement === field) return;
  if (event.relatedTarget !== null && event.relatedTarget === clearButton.value) return;
  commitNumber();
}

function onEscape(): void {
  settled = true;
  emit("close");
}

useModalEscape(() => open, onEscape);
</script>

<template>
  <div class="journal-routine-row" :class="{ 'is-open': open }">
    <template v-if="!open">
      <component
        :is="readonly ? 'div' : 'button'"
        :type="readonly ? undefined : 'button'"
        class="journal-routine-row__summary"
        :class="{ 'is-interactive': !readonly }"
        :aria-describedby="invalid ? invalidId : undefined"
        @click="readonly || emit('open')"
      >
        <span class="journal-routine-row__label">{{ routine.name }}</span>
        <span v-if="display !== null" class="journal-routine-row__value" :class="{ 'is-invalid': invalid }">{{
          display
        }}</span>
        <span v-else class="journal-routine-row__placeholder">{{ m.routine_row_set() }}</span>
        <span v-if="progress !== null" class="journal-routine-row__progress">{{ progress }}</span>
        <span v-if="goal !== null" class="journal-routine-row__progress">{{ goal }}</span>
        <span v-if="invalid" :id="invalidId" class="journal-routine-row__hint" aria-hidden="true">
          {{ m.routine_row_invalid() }}
        </span>
      </component>
    </template>
    <template v-else>
      <span class="journal-routine-row__label">{{ routine.name }}</span>
      <div ref="control" class="journal-routine-row__control" @keydown.esc.stop="onEscape">
        <template v-if="routine.kind === 'rating'">
          <button
            v-for="point of points"
            :key="point"
            type="button"
            :aria-pressed="isCurrent(point)"
            @click="pick(point)"
          >
            {{ labelOf(point) }}
          </button>
        </template>
        <template v-else-if="routine.kind === 'check'">
          <button type="button" :aria-pressed="isCurrent('done')" @click="pick('done')">
            {{ m.routine_row_check_done() }}
          </button>
          <button type="button" :aria-pressed="isCurrent('missed')" @click="pick('missed')">
            {{ m.routine_row_check_missed() }}
          </button>
          <button
            v-if="offersSkip || isCurrent('skipped')"
            type="button"
            :aria-pressed="isCurrent('skipped')"
            @click="pick('skipped')"
          >
            {{ m.routine_row_check_skipped() }}
          </button>
        </template>
        <template v-else>
          <input
            ref="input"
            v-model="numberText"
            type="text"
            inputmode="decimal"
            :aria-label="m.routine_row_number_label({ name: routine.name })"
            :aria-invalid="numberInvalid"
            @input="onNumberInput"
            @keydown.enter.prevent="commitNumber"
            @blur="onNumberBlur"
          />
          <span v-if="routine.unit !== ''" class="journal-routine-row__unit">{{ routine.unit }}</span>
        </template>
        <!-- WebKit gives a tapped button no focus, so the field's blur would commit and close the row before the click lands. -->
        <button
          v-if="value.kind !== 'absent'"
          ref="clearButton"
          type="button"
          @pointerdown.prevent
          @mousedown.prevent
          @click="clear"
        >
          {{ m.routine_row_clear() }}
        </button>
      </div>
      <span v-if="progress !== null" class="journal-routine-row__progress">{{ progress }}</span>
      <span v-if="goal !== null" class="journal-routine-row__progress">{{ goal }}</span>
    </template>
  </div>
</template>

<style scoped>
.journal-routine-row {
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: var(--size-4-2);
}
.journal-routine-row__summary {
  display: flex;
  align-items: baseline;
  gap: var(--size-4-2);
  padding: 0;
  border: none;
  background: none;
  box-shadow: none;
  color: inherit;
  font: inherit;
  text-align: start;
  height: auto;
  /* Obsidian's button style does not wrap; a long label would run past the block's reserved corner. */
  min-width: 0;
  max-width: 100%;
  white-space: normal;
}
.journal-routine-row__summary.is-interactive {
  cursor: pointer;
}
.journal-routine-row__label {
  color: var(--text-muted);
}
.journal-routine-row__progress {
  color: var(--text-muted);
  font-size: var(--font-ui-smaller);
}
.journal-routine-row__placeholder {
  color: var(--text-faint);
  border-bottom: 1px dashed var(--text-faint);
}
.journal-routine-row__value.is-invalid {
  color: var(--text-error);
  text-decoration: underline wavy var(--text-error);
}
.journal-routine-row__control {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--size-4-1);
}
.journal-routine-row__control button {
  max-width: 100%;
  white-space: normal;
}
.journal-routine-row__control button[aria-pressed="true"] {
  background-color: var(--interactive-accent);
  color: var(--text-on-accent);
}
.journal-routine-row__control input[aria-invalid="true"] {
  border-color: var(--text-error);
}
.journal-routine-row__hint {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.journal-routine-row__unit {
  color: var(--text-muted);
}
</style>
