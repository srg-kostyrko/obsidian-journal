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

// Every emit prunes against what is offered: a deleted journal or routine has no toggle, so a
// stale entry could otherwise never be cleared and would filter the block to nothing.
function update(patch: Partial<RoutinesViewBlockConfig>): void {
  const next = { ...props.config, ...patch };
  const offeredJournals = new Set(routineJournals.value.map((journal) => journal.name));
  const journalNames = next.journals?.filter((name) => offeredJournals.has(name)) ?? [];
  const offered = new Set(routinesOf(journalNames).map((option) => option.value));
  const routines = next.routines?.filter((id) => offered.has(id)) ?? [];
  props.onChange({
    ...next,
    journals: journalNames.length > 0 ? journalNames : undefined,
    routines: routines.length > 0 ? routines : undefined,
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
      @update:model-value="(value: string[]) => update({ journals: value })"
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
    <span v-else>{{ m.view_block_routines_config_empty() }}</span>
  </UiSettingRow>
</template>
