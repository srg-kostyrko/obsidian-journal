<script setup lang="ts">
import { computed, ref, watch } from "vue";

import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { NoticeService, useNoteMetadataVersion } from "@/infrastructure/host";
import { useIndexVersion } from "@/journals/use-index-version";

import { RoutineCadenceService } from "../cadence-service";
import { RoutineValueService } from "../values";

import RoutineRow from "./RoutineRow.vue";

import type { Routine } from "../config";
import type { RecordableValue, RoutineTarget } from "../values";
import type { RoutineRowEntry } from "./row-entry";

const { target, entries, layout, readonly } = defineProps<{
  target: RoutineTarget;
  entries: readonly RoutineRowEntry[];
  layout: "rows" | "inline";
  readonly?: boolean;
}>();

const values = useService(RoutineValueService);
const cadences = useService(RoutineCadenceService);
const notices = useService(NoticeService);
const indexVersion = useIndexVersion();

// JournalsIndex is not reactive; the version read is what re-resolves this when the note appears.
const path = computed(() => {
  void indexVersion.value;
  return values.notePathFor(target).getOrUndefined();
});
// A cadence is judged over every day of its period, so another day's note moves this row too.
const watched = computed(() => {
  void indexVersion.value;
  return cadences.notesFor(
    target,
    entries.flatMap((entry) => (entry.kind === "routine" ? [entry.routine] : [])),
  );
});
const metadataVersion = useNoteMetadataVersion(watched);

const openKey = ref<string | null>(null);
// Covers the gap before the service's pending set is populated, so the tap that started a
// creation cannot be followed by one the service would silently drop. A write to an existing note
// has no such window and leaves the other rows interactive.
const recording = ref(false);
const inert = computed(() => (readonly ?? false) || recording.value || values.isPending(target));

// A row left open when another instance starts creating this period's note would keep offering
// picks that the service drops while the creation is pending.
watch(inert, (isInert) => {
  if (isInert) openKey.value = null;
});

const ABSENT = { kind: "absent" } as const;

const rows = computed(() => {
  void metadataVersion.value;
  void indexVersion.value;
  return entries.map((entry) =>
    entry.kind === "routine"
      ? {
          key: entry.routine.id,
          entry,
          value: path.value === undefined ? ABSENT : values.read(path.value, entry.routine),
          verdict: cadences.verdictFor(target, entry.routine),
          offersSkip: cadences.cadenceOf(target.journalName, entry.routine) !== undefined,
        }
      : { key: `unknown:${entry.key}`, entry, value: null },
  );
});

async function write(routine: Routine, change: RecordableValue | "clear"): Promise<void> {
  openKey.value = null;
  if (values.isPending(target)) return;
  recording.value = values.notePathFor(target).isNone();
  let result;
  try {
    result = await values.record(target, routine, change);
  } finally {
    recording.value = false;
  }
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
        :verdict="row.verdict"
        :offers-skip="row.offersSkip"
        :open="openKey === row.key"
        :readonly="inert"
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
