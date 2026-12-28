<script setup lang="ts">
import { useField } from "vee-validate";

import type { DecorationColor } from "@/decorations";
import { m } from "@/i18n";
import UiSettingRow from "@/ui/UiSettingRow.vue";

import DecorationColorPicker from "./DecorationColorPicker.vue";

const { name, journalName = undefined } = defineProps<{ name: string; journalName?: string }>();
const { value: color } = useField<DecorationColor>(`${name}.color`, undefined, { keepValueOnUnmount: true });
</script>

<template>
  <UiSettingRow :name="m.common_label_background_color()">
    <DecorationColorPicker v-model="color" :journal-name="journalName" role="background" />
  </UiSettingRow>
</template>
