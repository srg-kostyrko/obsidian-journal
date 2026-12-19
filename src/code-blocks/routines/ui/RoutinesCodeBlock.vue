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
const journal = computed(() => {
  void indexVersion.value;
  const entry = index.entryByPath(path);
  if (entry.isNone() || isNotelet(entry.value)) return null;
  return journals.get(entry.value.journalName).getOrUndefined() ?? null;
});

const entries = computed(() => resolveRoutineEntries(journal.value?.routines ?? [], config.routines));
</script>

<template>
  <div class="journal-routines">
    <div v-if="journal === null" class="journal-routines-not-connected">
      {{ m.code_blocks_routines_not_connected() }}
    </div>
    <div v-else-if="journal.routines.length === 0" class="journal-routines-none">
      {{ m.code_blocks_routines_none() }}
    </div>
    <RoutineRows v-else :path="path" :entries="entries" :layout="config.layout" />
  </div>
</template>

<style scoped>
.journal-routines-not-connected,
.journal-routines-none {
  color: var(--text-muted);
}
</style>
