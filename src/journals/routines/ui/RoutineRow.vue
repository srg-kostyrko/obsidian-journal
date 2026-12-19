<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";

import { m } from "@/i18n";

import { ratingPoints } from "../config";

import type { Routine } from "../config";
import type { RecordableValue, RoutineValue } from "../values";

const { routine, value, open, readonly } = defineProps<{
  routine: Routine;
  value: RoutineValue;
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

const numberText = ref("");
const numberInvalid = ref(false);
// Blur commits only what the user changed: tabbing past an untouched field must not turn an
// out-of-range stored value into a delete.
let dirty = false;
// Closing unmounts the field, and some engines still blur it on the way out.
let settled = false;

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

const valueAttributes = computed(() =>
  value.kind === "invalid"
    ? { class: "journal-routine-row__value is-invalid", "aria-label": m.routine_row_invalid() }
    : { class: "journal-routine-row__value" },
);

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
    numberText.value = value.kind === "recorded" ? String(value.value) : "";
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
  const text = numberText.value.trim();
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
</script>

<template>
  <div class="journal-routine-row" :class="{ 'is-open': open }">
    <template v-if="!open">
      <component
        :is="readonly ? 'div' : 'button'"
        :type="readonly ? undefined : 'button'"
        class="journal-routine-row__summary"
        :class="{ 'is-interactive': !readonly }"
        @click="readonly || emit('open')"
      >
        <span class="journal-routine-row__label">{{ routine.name }}</span>
        <span v-if="display !== null" v-bind="valueAttributes">{{ display }}</span>
        <span v-else class="journal-routine-row__placeholder">{{ m.routine_row_set() }}</span>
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
        <button v-if="value.kind !== 'absent'" ref="clearButton" type="button" @click="clear">
          {{ m.routine_row_clear() }}
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.journal-routine-row {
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
}
.journal-routine-row__summary.is-interactive {
  cursor: pointer;
}
.journal-routine-row__label {
  color: var(--text-muted);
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
.journal-routine-row__control button[aria-pressed="true"] {
  background-color: var(--interactive-accent);
  color: var(--text-on-accent);
}
.journal-routine-row__control input[aria-invalid="true"] {
  border-color: var(--text-error);
}
.journal-routine-row__unit {
  color: var(--text-muted);
}
</style>
