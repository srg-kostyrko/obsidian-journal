<script setup lang="ts">
import { computed, ref } from "vue";

import { decorationForRoutine } from "@/decorations/routine-decoration";
import { EditDecorationFlow } from "@/decorations/settings/flows/edit-decoration.flow";
import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { Flows } from "@/infrastructure/flows";
import { icons } from "@/ui/icons";
import { manual } from "@/ui/manual";
import UiCollapsibleBlock from "@/ui/UiCollapsibleBlock.vue";
import UiIconButton from "@/ui/UiIconButton.vue";
import UiIconedRow from "@/ui/UiIconedRow.vue";
import UiSettingRow from "@/ui/UiSettingRow.vue";

import { JournalsViewModel } from "../../../view-model";
import { DeleteRoutineFlow } from "../../flows/delete-routine.flow";
import { EditRoutineFlow } from "../../flows/edit-routine.flow";

import type { Routine, RoutineId } from "../../../routines/config";

const props = defineProps<{ journalName: string }>();

const flows = useService(Flows);
const journalsVM = useService(JournalsViewModel);
const config = computed(() => journalsVM.getJournal(props.journalName).getOrUndefined());

const expanded = ref(false);

const routines = computed(() => config.value?.routines ?? []);

function addRoutine(): void {
  void flows.invoke(EditRoutineFlow, { journalName: props.journalName });
}
function editRoutine(routineId: RoutineId): void {
  void flows.invoke(EditRoutineFlow, { journalName: props.journalName, routineId });
}
function deleteRoutine(routineId: RoutineId): void {
  void flows.invoke(DeleteRoutineFlow, { journalName: props.journalName, routineId });
}
function createDecoration(routine: Routine): void {
  void flows.invoke(EditDecorationFlow, {
    owner: { kind: "journal", journalName: props.journalName },
    draft: decorationForRoutine(routine),
  });
}
</script>

<template>
  <UiCollapsibleBlock v-if="config" v-model:expanded="expanded" :help="manual.routines.page">
    <template #trigger>
      <UiIconedRow :icon="icons.section.routines">
        {{ m.journal_routine_section_title() }}
        <span v-if="routines.length > 0" class="flair">{{ routines.length }}</span>
      </UiIconedRow>
    </template>
    <template #controls>
      <UiIconButton :icon="icons.action.add" :tooltip="m.journal_routine_add()" @click="addRoutine" />
    </template>

    <UiSettingRow no-controls>
      <template #description>{{ m.journal_routine_section_description() }}</template>
    </UiSettingRow>

    <UiSettingRow v-if="routines.length === 0" no-controls>
      <template #description>{{ m.journal_routine_section_empty() }}</template>
    </UiSettingRow>

    <div v-for="routine of routines" :key="routine.id" class="routine-row">
      <span class="routine-row__main">
        <span class="routine-row__name">{{ routine.name }}</span>
        <span class="flair">{{ m.journal_routine_kind_option({ kind: routine.kind }) }}</span>
      </span>
      <span class="routine-row__property">{{ routine.frontmatterKey }}</span>
      <span class="routine-row__actions">
        <UiIconButton
          v-if="routine.kind !== 'rating'"
          :icon="icons.section.decorations"
          :tooltip="m.journal_routine_create_decoration()"
          @click="createDecoration(routine)"
        />
        <UiIconButton
          :icon="icons.action.configure"
          :tooltip="m.journal_routine_edit()"
          @click="editRoutine(routine.id)"
        />
        <UiIconButton
          :icon="icons.action.delete"
          :tooltip="m.journal_routine_delete()"
          @click="deleteRoutine(routine.id)"
        />
      </span>
    </div>
  </UiCollapsibleBlock>
</template>

<style scoped>
.routine-row {
  display: flex;
  align-items: center;
  gap: var(--size-4-2);
  padding-block: var(--size-2-3);
  border-bottom: 1px solid var(--background-modifier-border);
}
.routine-row:last-of-type {
  border-bottom: 0;
}
.routine-row__main {
  display: inline-flex;
  align-items: center;
  gap: var(--size-4-2);
  flex: 1 1 auto;
  min-width: 0;
}
.routine-row__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.routine-row__property {
  font-family: var(--font-monospace);
  color: var(--text-muted);
  font-size: var(--font-ui-smaller);
}
.routine-row__actions {
  display: inline-flex;
  gap: var(--size-2-1);
  --icon-size: var(--icon-s);
}
</style>
