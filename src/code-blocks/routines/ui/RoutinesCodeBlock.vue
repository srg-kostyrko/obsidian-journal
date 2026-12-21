<script setup lang="ts">
import { computed } from "vue";

import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import type { CodeBlockProps } from "@/infrastructure/host";
import { JournalsIndex, JournalsRepository, useIndexVersion } from "@/journals";
import RoutineRows from "@/journals/routines/ui/RoutineRows.vue";
import { isNotelet } from "@/journals/types";

import { resolveRoutineEntries, type RoutinesFenceConfig } from "../routines-config";

const { path, config } = defineProps<CodeBlockProps<RoutinesFenceConfig>>();

const index = useService(JournalsIndex);
const journals = useService(JournalsRepository);
const indexVersion = useIndexVersion();

// A notelet is deliberately not a host: what a fence in one means is #653's to decide.
const host = computed(() => {
  void indexVersion.value;
  const entry = index.entryByPath(path);
  return entry.isNone() || isNotelet(entry.value) ? null : entry.value;
});
const journal = computed(() =>
  host.value === null ? null : (journals.get(host.value.journalName).getOrUndefined() ?? null),
);

const entries = computed(() => resolveRoutineEntries(journal.value?.routines ?? [], config.routines));
</script>

<template>
  <div class="journal-routines">
    <div v-if="journal === null" class="journal-routines-not-connected">
      {{ m.code_blocks_routines_not_connected() }}
    </div>
    <div v-else-if="journal.routines.length === 0 && config.routines.length === 0" class="journal-routines-none">
      {{ m.code_blocks_routines_none() }}
    </div>
    <RoutineRows
      v-else-if="host !== null"
      :target="{ journalName: host.journalName, anchor: host.anchor, path }"
      :entries="entries"
      :layout="config.layout"
    />
  </div>
</template>

<style scoped>
/* Obsidian overlays its edit-block button on the fence's top-right corner and gives it the hover
   but not the click, so nothing the block draws may reach under it. */
.journal-routines {
  padding-inline-end: var(--size-4-12);
}
.journal-routines-not-connected,
.journal-routines-none {
  color: var(--text-muted);
}
</style>
