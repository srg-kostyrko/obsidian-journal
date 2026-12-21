<script setup lang="ts">
import { computed } from "vue";

import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { JournalsViewModel } from "@/journals";
import UiDropdown from "@/ui/UiDropdown.vue";
import UiSettingRow from "@/ui/UiSettingRow.vue";
import UiToggleGroup from "@/ui/UiToggleGroup.vue";

import type { RoutinesViewBlockConfig, RoutinesViewBlockConfigChange } from "../routines-view-block";

const props = defineProps<{ config: RoutinesViewBlockConfig; onChange: RoutinesViewBlockConfigChange }>();

const journals = useService(JournalsViewModel);

const update = (patch: Partial<RoutinesViewBlockConfig>): void => props.onChange({ ...props.config, ...patch });

// A journal with no routines contributes nothing to this block, so offering it is a toggle that
// cannot change what is shown.
const routineJournals = computed(() => journals.journals.value.filter((journal) => journal.routines.length > 0));

const journalOptions = computed(() =>
  routineJournals.value.map((journal) => ({ value: journal.name, label: journal.name })),
);

function routinesOf(names: string[]): { value: string; label: string }[] {
  return (
    names.length > 0 ? routineJournals.value.filter((journal) => names.includes(journal.name)) : routineJournals.value
  ).flatMap((journal) =>
    journal.routines.map((routine) => ({ value: routine.id, label: `${routine.name} · ${journal.name}` })),
  );
}

const routineOptions = computed(() => routinesOf(props.config.journals ?? []));

// Narrowing the journals would otherwise leave the routines they contributed selected but
// off-screen, filtering the block by something the user can no longer see or clear.
function updateJournals(names: string[]): void {
  const offered = new Set(routinesOf(names).map((option) => option.value));
  const kept = props.config.routines?.filter((id) => offered.has(id));
  update({
    journals: names.length > 0 ? names : undefined,
    routines: kept !== undefined && kept.length > 0 ? kept : undefined,
  });
}
</script>

<template>
  <UiSettingRow :name="m.view_block_routines_layout_label()">
    <UiDropdown
      :model-value="config.layout"
      @update:model-value="
        (value: string | undefined) => value && update({ layout: value as RoutinesViewBlockConfig['layout'] })
      "
    >
      <option v-for="layout of ['rows', 'inline'] as const" :key="layout" :value="layout">
        {{ m.view_block_routines_layout_selected({ layout }) }}
      </option>
    </UiDropdown>
  </UiSettingRow>
  <UiSettingRow v-if="journalOptions.length > 0" :name="m.view_block_notelets_journals_label()">
    <template #description>{{ m.view_block_notelets_journals_description() }}</template>
    <UiToggleGroup
      :model-value="config.journals ?? []"
      :options="journalOptions"
      @update:model-value="updateJournals"
    />
  </UiSettingRow>
  <UiSettingRow :name="m.view_block_routines_routines_label()">
    <template #description>{{ m.view_block_routines_routines_description() }}</template>
    <UiToggleGroup
      v-if="routineOptions.length > 0"
      :model-value="config.routines ?? []"
      :options="routineOptions"
      @update:model-value="(value: string[]) => update({ routines: value.length > 0 ? value : undefined })"
    />
    <span v-else>{{ m.view_block_routines_none() }}</span>
  </UiSettingRow>
</template>
