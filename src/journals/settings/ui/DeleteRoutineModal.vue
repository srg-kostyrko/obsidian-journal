<script setup lang="ts">
import { computed } from "vue";

import { Calendar } from "@/calendar";
import { decorationName, type JournalDecoration } from "@/decorations/config";
import { dropRoutine } from "@/decorations/routine-cascade";
import { conditionNamesFor, describeCondition } from "@/decorations/settings/ui/describe-condition";
import { formatConjunction, formatDisjunction, m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { useModal } from "@/infrastructure/host/modals";
import { JournalsViewModel } from "@/journals/view-model";
import UiButton from "@/ui/UiButton.vue";
import UiSettingRow from "@/ui/UiSettingRow.vue";

import type { RoutineId } from "../../routines/config";

const props = defineProps<{ journalName: string; routineId: RoutineId; routineName: string }>();
const api = useModal<{ confirmed: true }>();

const journalsVM = useService(JournalsViewModel);
const calendar = useService(Calendar);
const journal = computed(() => journalsVM.getJournal(props.journalName).getOrUndefined());
const cascade = computed(() => dropRoutine(journal.value?.decorations ?? [], props.routineId));
const names = conditionNamesFor(() => journal.value);

function describeDecoration(decoration: JournalDecoration): string {
  const name = decorationName(decoration);
  if (name !== undefined) return name;
  const parts = decoration.conditions.map((condition) => describeCondition(condition, calendar, names));
  return decoration.mode === "or" ? formatDisjunction(parts) : formatConjunction(parts);
}

function confirm(): void {
  api.submit({ confirmed: true });
}
</script>

<template>
  <UiSettingRow
    v-if="cascade.removed.length > 0"
    no-controls
    :name="m.journal_routine_delete_removes_decorations({ count: cascade.removed.length })"
  >
    <template #description>
      <ul>
        <li v-for="(decoration, i) of cascade.removed" :key="i">{{ describeDecoration(decoration) }}</li>
      </ul>
    </template>
  </UiSettingRow>
  <UiSettingRow
    v-if="cascade.altered > 0"
    no-controls
    :name="m.journal_routine_delete_alters_decorations({ count: cascade.altered })"
  />
  <UiSettingRow no-controls>
    <template #description>{{ m.journal_routine_delete_keeps_values() }}</template>
  </UiSettingRow>
  <UiSettingRow controls-only>
    <UiButton @click="api.cancel()">{{ m.common_action_cancel() }}</UiButton>
    <UiButton cta warning @click="confirm">{{ m.common_action_delete() }}</UiButton>
  </UiSettingRow>
</template>
