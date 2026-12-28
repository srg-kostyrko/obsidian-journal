<script setup lang="ts">
import { useField } from "vee-validate";

import type { DecorationColor } from "@/decorations";
import { m } from "@/i18n";
import UiDropdown from "@/ui/UiDropdown.vue";
import UiNumberInput from "@/ui/UiNumberInput.vue";
import UiSettingRow from "@/ui/UiSettingRow.vue";

import DecorationColorPicker from "./DecorationColorPicker.vue";

const { name, journalName = undefined } = defineProps<{ name: string; journalName?: string }>();
const { value: width } = useField<number>(`${name}.width`, undefined, { keepValueOnUnmount: true });
const { value: color } = useField<DecorationColor>(`${name}.color`, undefined, { keepValueOnUnmount: true });
const { value: borderStyle } = useField<string>(`${name}.style`, undefined, { keepValueOnUnmount: true });
</script>

<template>
  <UiSettingRow :name="m.decoration_style_border_width_label()">
    <UiNumberInput v-model="width" :min="1" :step="1" />
  </UiSettingRow>
  <UiSettingRow :name="m.common_label_color()">
    <DecorationColorPicker v-model="color" :journal-name="journalName" role="border" />
  </UiSettingRow>
  <UiSettingRow :name="m.decoration_style_border_style_label()">
    <UiDropdown v-model="borderStyle">
      <option value="solid">{{ m.decoration_border_style_label({ style: "solid" }) }}</option>
      <option value="dashed">{{ m.decoration_border_style_label({ style: "dashed" }) }}</option>
      <option value="dotted">{{ m.decoration_border_style_label({ style: "dotted" }) }}</option>
      <option value="groove">{{ m.decoration_border_style_label({ style: "groove" }) }}</option>
      <option value="double">{{ m.decoration_border_style_label({ style: "double" }) }}</option>
    </UiDropdown>
  </UiSettingRow>
</template>
