<script setup lang="ts">
import { computed } from "vue";

import type { ColorSettings, DecorationColor, RampColor } from "@/decorations/config";
import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { JournalsRepository } from "@/journals/repository";
import { icons } from "@/ui/icons";
import type { ThemeColorFieldRole } from "@/ui/theme-colors";
import UiColorSettingsPicker from "@/ui/UiColorSettingsPicker.vue";
import UiDropdown from "@/ui/UiDropdown.vue";
import UiIconButton from "@/ui/UiIconButton.vue";

import { defaultRamp, defaultRampMiddle, type RampRole } from "../../defaults";
import { rampColorAt, rampSamples, rampScaleOf } from "../../ramp";
import { routineValueText } from "../../routine-value-text";
import { colorToString } from "../../ui/color";

const { role, journalName = undefined } = defineProps<{ role: ThemeColorFieldRole; journalName?: string }>();
const model = defineModel<DecorationColor>({ required: true });

// Shelf and vault-wide decorations have no journal, so nothing to take a value from.
const journals = journalName === undefined ? undefined : useService(JournalsRepository);
const scaled = computed(() =>
  journalName === undefined
    ? []
    : (journals?.get(journalName).getOrUndefined()?.routines ?? []).filter(
        (candidate) => rampScaleOf(candidate) !== undefined,
      ),
);

const ramp = computed(() => (model.value.type === "ramp" ? model.value : undefined));
const routine = computed(() => scaled.value.find((candidate) => candidate.id === ramp.value?.routineId));

const scale = computed(() => (routine.value === undefined ? undefined : rampScaleOf(routine.value)));

const rampRole = computed<RampRole>(() => (role === "text" || role === "border" ? "ink" : "fill"));
const extraKind = computed(() =>
  scaled.value.length > 0 || ramp.value !== undefined
    ? { label: m.decoration_color_ramp_kind(), active: ramp.value !== undefined }
    : undefined,
);

const plainColor = computed<ColorSettings>({
  get: () => (model.value.type === "ramp" ? model.value.highest : model.value),
  set: (next) => {
    model.value = next;
  },
});

function startRamp(): void {
  const first = scaled.value.at(0);
  if (first !== undefined) model.value = defaultRamp(rampRole.value, first.id);
}

function change(changes: Partial<Omit<RampColor, "type">>): void {
  if (ramp.value !== undefined) model.value = { ...ramp.value, ...changes };
}

const swatches = computed(() => {
  const current = ramp.value;
  const source = routine.value;
  const range = scale.value;
  if (current === undefined || source === undefined || range === undefined) return [];
  return rampSamples(source).map((point) => ({
    point,
    label: routineValueText(source, point),
    color: colorToString(rampColorAt(current, range, point)),
  }));
});
</script>

<template>
  <div class="decoration-color-picker">
    <UiColorSettingsPicker v-model="plainColor" :role="role" :extra-kind="extraKind" @choose-extra="startRamp" />
    <template v-if="ramp">
      <UiDropdown
        :model-value="ramp.routineId"
        :aria-label="m.decoration_condition_routine_label()"
        @update:model-value="change({ routineId: String($event) })"
      >
        <option v-if="routine === undefined" :value="ramp.routineId">
          {{ m.decoration_condition_routine_unknown() }}
        </option>
        <option v-for="candidate of scaled" :key="candidate.id" :value="candidate.id">{{ candidate.name }}</option>
      </UiDropdown>
      <span v-if="scale === undefined" class="decoration-color-picker__warning">{{
        m.decoration_color_ramp_missing()
      }}</span>
      <template v-else>
        <div
          class="decoration-color-picker__stop"
          role="group"
          :aria-label="m.decoration_color_ramp_lowest({ point: scale.start })"
        >
          <span>{{ m.decoration_color_ramp_lowest({ point: scale.start }) }}</span>
          <UiColorSettingsPicker
            :model-value="ramp.lowest"
            :role="role"
            @update:model-value="change({ lowest: $event })"
          />
        </div>
        <div
          v-if="ramp.middle"
          class="decoration-color-picker__stop"
          role="group"
          :aria-label="m.decoration_color_ramp_middle()"
        >
          <span>{{ m.decoration_color_ramp_middle() }}</span>
          <UiColorSettingsPicker
            :model-value="ramp.middle"
            :role="role"
            @update:model-value="change({ middle: $event })"
          />
          <UiIconButton
            :icon="icons.action.delete"
            :tooltip="m.decoration_color_ramp_middle_remove()"
            @click="change({ middle: null })"
          />
        </div>
        <UiIconButton
          v-else
          :icon="icons.action.add"
          :tooltip="m.decoration_color_ramp_middle_add()"
          @click="change({ middle: defaultRampMiddle(rampRole) })"
        />
        <div
          class="decoration-color-picker__stop"
          role="group"
          :aria-label="m.decoration_color_ramp_highest({ point: scale.end })"
        >
          <span>{{ m.decoration_color_ramp_highest({ point: scale.end }) }}</span>
          <UiColorSettingsPicker
            :model-value="ramp.highest"
            :role="role"
            @update:model-value="change({ highest: $event })"
          />
        </div>
        <div class="decoration-color-picker__swatches">
          <span
            v-for="swatch of swatches"
            :key="swatch.point"
            class="decoration-color-picker__swatch"
            role="img"
            :aria-label="swatch.label"
            :style="{ backgroundColor: swatch.color }"
          />
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.decoration-color-picker {
  display: flex;
  flex-direction: column;
  gap: var(--size-4-2);
  align-items: flex-end;
  min-width: 0;
}
.decoration-color-picker > :deep(select) {
  max-width: 100%;
  text-overflow: ellipsis;
}
.decoration-color-picker__stop {
  display: flex;
  flex-wrap: wrap;
  gap: var(--size-4-2);
  align-items: center;
  justify-content: flex-end;
}
.decoration-color-picker__swatches {
  display: flex;
  gap: var(--size-2-1);
}
.decoration-color-picker__swatch {
  inline-size: 20px;
  block-size: 20px;
  border-radius: var(--radius-s);
  border: 1px solid var(--background-modifier-border);
}
.decoration-color-picker__warning {
  color: var(--text-warning);
}
</style>
