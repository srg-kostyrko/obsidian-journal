<script setup lang="ts">
import { computed, watch } from "vue";

import { useService } from "@/infrastructure/di";
import { useModal } from "@/infrastructure/host/modals";
import { JournalsRepository } from "@/journals/repository";
import { useIndexVersion } from "@/journals/use-index-version";

import { RoutineValueService } from "../values";

import RoutineSections from "./RoutineSections.vue";

import type { RecordableRoutines } from "../routine-recorder";
import type { RoutineSection } from "./routine-section";

const { entries } = defineProps<{ entries: readonly RecordableRoutines[] }>();

const { cancel } = useModal();
const journals = useService(JournalsRepository);
const values = useService(RoutineValueService);
const indexVersion = useIndexVersion();

const sections = computed<readonly RoutineSection[]>(() => {
  void indexVersion.value;
  return entries.flatMap(({ target, periodLabel }) => {
    const routines = journals.get(target.journalName).getOrUndefined()?.routines ?? [];
    if (routines.length === 0) return [];
    return [
      {
        journalName: target.journalName,
        target,
        routines,
        heading: entries.length > 1 ? `${target.journalName} · ${periodLabel}` : null,
        readonly: values.notePathFor(target).isNone() && !values.canCreate(target),
      },
    ];
  });
});

watch(
  () => sections.value.length,
  (count) => {
    if (count === 0) cancel();
  },
);
</script>

<template>
  <RoutineSections :sections="sections" layout="rows" />
</template>
