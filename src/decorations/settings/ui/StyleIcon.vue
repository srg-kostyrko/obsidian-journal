<script setup lang="ts">
import { useField } from "vee-validate";

import type { DecorationColor } from "@/decorations";
import { m } from "@/i18n";
import UiIconSuggest from "@/ui/UiIconSuggest.vue";
import UiNumberInput from "@/ui/UiNumberInput.vue";
import UiSettingRow from "@/ui/UiSettingRow.vue";

import DecorationColorPicker from "./DecorationColorPicker.vue";

const { name, journalName = undefined } = defineProps<{ name: string; journalName?: string }>();
const { value: icon } = useField<string>(`${name}.icon`, undefined, { keepValueOnUnmount: true });
const { value: size } = useField<number>(`${name}.size`, undefined, { keepValueOnUnmount: true });
const { value: color } = useField<DecorationColor>(`${name}.color`, undefined, { keepValueOnUnmount: true });
</script>

<template>
  <UiSettingRow :name="m.common_label_icon()">
    <UiIconSuggest v-model="icon" />
  </UiSettingRow>
  <UiSettingRow :name="m.common_label_color()">
    <DecorationColorPicker v-model="color" :journal-name="journalName" role="text" />
  </UiSettingRow>
  <UiSettingRow :name="m.common_label_size()">
    <template #description>{{ m.decoration_style_size_hint({ kind: "icon" }) }}</template>
    <UiNumberInput v-model="size" :min="0.1" :step="0.1" />
  </UiSettingRow>
</template>
