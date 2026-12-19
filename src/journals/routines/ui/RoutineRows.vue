<script lang="ts">
export type { RoutineRowEntry } from "./row-entry";
</script>

<script setup lang="ts">
import { computed, ref } from "vue";

import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { NoticeService, useNoteMetadataVersion, type VaultPath } from "@/infrastructure/host";

import { RoutineValueService } from "../values";

import RoutineRow from "./RoutineRow.vue";

import type { Routine } from "../config";
import type { RecordableValue } from "../values";
import type { RoutineRowEntry } from "./row-entry";

const { path, entries, layout, readonly } = defineProps<{
  path: VaultPath;
  entries: readonly RoutineRowEntry[];
  layout: "rows" | "inline";
  readonly?: boolean;
}>();

const values = useService(RoutineValueService);
const notices = useService(NoticeService);
const metadataVersion = useNoteMetadataVersion(() => path);

const openKey = ref<string | null>(null);

const rows = computed(() => {
  void metadataVersion.value;
  return entries.map((entry) =>
    entry.kind === "routine"
      ? { key: entry.routine.id, entry, value: values.read(path, entry.routine) }
      : { key: `unknown:${entry.key}`, entry, value: null },
  );
});

async function write(routine: Routine, change: RecordableValue | "clear"): Promise<void> {
  openKey.value = null;
  const result = await (change === "clear" ? values.clear(path, routine) : values.set(path, routine, change));
  if (result.isErr()) notices.show(m.routine_row_write_failed({ name: routine.name }));
}
</script>

<template>
  <div class="journal-routine-rows" :class="`journal-routine-rows--${layout}`">
    <template v-for="row of rows" :key="row.key">
      <div v-if="row.entry.kind === 'unknown'" class="journal-routine-rows__unknown">
        {{ m.routine_row_unknown({ key: row.entry.key }) }}
      </div>
      <RoutineRow
        v-else-if="row.value !== null"
        :routine="row.entry.routine"
        :value="row.value"
        :open="openKey === row.key"
        :readonly="readonly ?? false"
        @open="openKey = row.key"
        @close="openKey = null"
        @set="(value) => void write(row.entry.routine, value)"
        @clear="void write(row.entry.routine, 'clear')"
      />
    </template>
  </div>
</template>

<style scoped>
.journal-routine-rows {
  display: flex;
  gap: var(--size-4-1) var(--size-4-4);
}
/* Rows hug the left edge: Obsidian overlays its edit-block button on a fence's top-right corner,
   so a value pushed to the far right would sit under it. */
.journal-routine-rows--rows {
  flex-direction: column;
}
.journal-routine-rows--inline {
  flex-flow: row wrap;
}
/* The open control takes its own line below the flow of pairs. */
.journal-routine-rows--inline :deep(.journal-routine-row.is-open) {
  order: 1;
  flex: 0 0 100%;
}
.journal-routine-rows__unknown {
  color: var(--text-faint);
}
</style>
