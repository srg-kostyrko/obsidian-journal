<script setup lang="ts">
import { useField } from "vee-validate";
import { computed } from "vue";

import type { DecorationColor, JournalDecorationText } from "@/decorations";
import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { JournalsRepository } from "@/journals/repository";
import UiDropdown from "@/ui/UiDropdown.vue";
import UiNumberInput from "@/ui/UiNumberInput.vue";
import UiSettingRow from "@/ui/UiSettingRow.vue";
import UiTextInput from "@/ui/UiTextInput.vue";

import { defaultPattern, renderPattern, sampleValue, TEXT_VARIABLES } from "../../text-pattern";

import DecorationColorPicker from "./DecorationColorPicker.vue";
import TextPatternNotes from "./TextPatternNotes.vue";

type Narrow = JournalDecorationText["narrow"];

const { name, journalName = undefined } = defineProps<{ name: string; journalName?: string }>();
const { value: routineId } = useField<string>(`${name}.routineId`, undefined, { keepValueOnUnmount: true });
const { value: pattern } = useField<string>(`${name}.pattern`, undefined, { keepValueOnUnmount: true });
// Written whole: only one of its forms carries a text.
const { value: narrow } = useField<Narrow>(`${name}.narrow`, undefined, { keepValueOnUnmount: true });
const { value: size } = useField<number>(`${name}.size`, undefined, { keepValueOnUnmount: true });
const { value: color } = useField<DecorationColor>(`${name}.color`, undefined, { keepValueOnUnmount: true });

const NARROW_OPTIONS: readonly Narrow["type"][] = ["same", "pattern", "hidden"];

const journals = useService(JournalsRepository);
const routines = computed(() =>
  journalName === undefined ? [] : (journals.get(journalName).getOrUndefined()?.routines ?? []),
);
const routine = computed(() => routines.value.find((candidate) => candidate.id === routineId.value));

const routineModel = computed<string>({
  get: () => routineId.value,
  set: (id) => {
    const previous = routine.value;
    const next = routines.value.find((candidate) => candidate.id === id);
    routineId.value = id;
    if (previous === undefined || next === undefined) return;
    if (pattern.value === defaultPattern(previous)) pattern.value = defaultPattern(next);
  },
});

const variables = computed(() => {
  const source = routine.value;
  if (source === undefined) return [];
  return TEXT_VARIABLES.map((variable) => {
    const token = `{{${variable}}}`;
    const gives = renderPattern(token, source, sampleValue(source));
    return { token, gives: gives === "" ? "—" : gives };
  });
});

const narrowModel = computed<Narrow["type"]>({
  get: () => narrow.value.type,
  set: (type) => {
    narrow.value = type === "pattern" ? { type, pattern: pattern.value } : { type };
  },
});
const narrowPattern = computed<string>({
  get: () => (narrow.value.type === "pattern" ? narrow.value.pattern : ""),
  set: (next) => {
    narrow.value = { type: "pattern", pattern: next };
  },
});
</script>

<template>
  <UiSettingRow :name="m.decoration_condition_routine_label()">
    <template #description>
      <span v-if="routine === undefined" class="style-text__warning">{{
        m.decoration_condition_routine_missing()
      }}</span>
    </template>
    <UiDropdown v-model="routineModel" class="style-text__routine" :aria-label="m.decoration_condition_routine_label()">
      <option v-if="routine === undefined" :value="routineId">{{ m.decoration_condition_routine_unknown() }}</option>
      <option v-for="candidate of routines" :key="candidate.id" :value="candidate.id">{{ candidate.name }}</option>
    </UiDropdown>
  </UiSettingRow>
  <UiSettingRow :name="m.decoration_text_pattern_label()">
    <template #description>
      <ul v-if="variables.length > 0" class="style-text__variables">
        <li v-for="variable of variables" :key="variable.token">
          <code>{{ variable.token }}</code> {{ variable.gives }}
        </li>
      </ul>
      <TextPatternNotes :pattern="pattern" :routine="routine" />
    </template>
    <UiTextInput v-model="pattern" :aria-label="m.decoration_text_pattern_label()" />
  </UiSettingRow>
  <UiSettingRow :name="m.decoration_text_narrow_label()">
    <UiDropdown v-model="narrowModel" :aria-label="m.decoration_text_narrow_label()">
      <option v-for="option of NARROW_OPTIONS" :key="option" :value="option">
        {{ m.decoration_text_narrow_option({ option }) }}
      </option>
    </UiDropdown>
  </UiSettingRow>
  <UiSettingRow v-if="narrow.type === 'pattern'" :name="m.decoration_text_narrow_pattern_label()">
    <template #description><TextPatternNotes :pattern="narrowPattern" :routine="routine" /></template>
    <UiTextInput v-model="narrowPattern" :aria-label="m.decoration_text_narrow_pattern_label()" />
  </UiSettingRow>
  <UiSettingRow :name="m.common_label_color()">
    <DecorationColorPicker v-model="color" :journal-name="journalName" role="text" />
  </UiSettingRow>
  <UiSettingRow :name="m.common_label_size()">
    <template #description>{{ m.decoration_style_size_hint({ kind: "text" }) }}</template>
    <UiNumberInput v-model="size" :min="0.1" :step="0.1" />
  </UiSettingRow>
</template>

<style scoped>
.style-text__routine {
  max-width: 100%;
  text-overflow: ellipsis;
}
.style-text__variables {
  margin: 0 0 var(--size-2-2);
  padding: 0;
  list-style: none;
}
.style-text__warning {
  color: var(--text-warning);
}
</style>
