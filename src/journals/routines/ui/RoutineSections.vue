<script setup lang="ts">
import RoutineRows from "./RoutineRows.vue";

import type { RoutineSection } from "./routine-section";

const { sections, layout } = defineProps<{
  sections: readonly RoutineSection[];
  layout: "rows" | "inline";
}>();
</script>

<template>
  <div class="journal-routine-sections">
    <section
      v-for="section of sections"
      :key="section.journalName"
      class="journal-routine-sections__section"
      :aria-label="section.journalName"
    >
      <h3 v-if="section.heading !== null" class="journal-routine-sections__heading">{{ section.heading }}</h3>
      <RoutineRows
        :key="`${section.target.journalName}|${section.target.anchor}`"
        :target="section.target"
        :entries="section.routines.map((routine) => ({ kind: 'routine' as const, routine }))"
        :layout="layout"
        :readonly="section.readonly"
      />
    </section>
  </div>
</template>

<style scoped>
.journal-routine-sections {
  display: flex;
  flex-direction: column;
  gap: var(--size-4-3);
}
.journal-routine-sections__section {
  display: flex;
  flex-direction: column;
  gap: var(--size-4-1);
}
.journal-routine-sections__heading {
  margin: 0;
  font-size: var(--font-ui-medium);
}
</style>
