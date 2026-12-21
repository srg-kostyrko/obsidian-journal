<script setup lang="ts">
import { computed } from "vue";

import { CalendarDate } from "@/calendar";
import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { CycleService, JournalsIndex, JournalsRepository, useIndexVersion } from "@/journals";
import { periodBoundsOf } from "@/journals/notelets/listing";
import { periodLabelOf } from "@/journals/notelets/ui/period-label";
import RoutineRows from "@/journals/routines/ui/RoutineRows.vue";
import { RoutineValueService } from "@/journals/routines/values";
import { useShelfScope } from "@/notes-calendar/use-shelf-scope";

import { useViewContext } from "../../../view-context";

import { routineGroups } from "./routine-groups";

import type { BlockInstanceId } from "../../../config";
import type { RoutinesViewBlockConfig } from "../routines-view-block";

const props = defineProps<{ instanceId: BlockInstanceId; config: RoutinesViewBlockConfig }>();

const context = useViewContext();
const scope = useShelfScope(() => context.shelf.value);
const journals = useService(JournalsRepository);
const index = useService(JournalsIndex);
const cycle = useService(CycleService);
const values = useService(RoutineValueService);
const indexVersion = useIndexVersion();

const dependencies = { journals, index, cycle };

const hasRoutinesInScope = computed(() => {
  void indexVersion.value;
  return scope.all.value.some((name) => (journals.get(name).getOrUndefined()?.routines.length ?? 0) > 0);
});

const sections = computed(() => {
  void indexVersion.value;
  const filter = props.config.journals;
  const names =
    filter === undefined || filter.length === 0 ? scope.all.value : scope.all.value.filter((n) => filter.includes(n));
  const configured = names.flatMap((name) => {
    const config = journals.get(name).getOrUndefined();
    return config === undefined ? [] : [{ name, routines: config.routines }];
  });
  const groups = routineGroups(configured, props.config.routines);
  const date = CalendarDate.fromAnchor(context.refDate.value);
  return groups.flatMap((group) => {
    const anchor = cycle.anchorOf(group.journalName, date);
    if (anchor.isNone()) return [];
    const target = { journalName: group.journalName, anchor: anchor.value };
    const bounds = periodBoundsOf(dependencies, group.journalName, anchor.value);
    const isRefDay = bounds?.start === context.refDate.value && bounds.end === bounds.start;
    return [
      {
        ...group,
        target,
        periodLabel: bounds === undefined || isRefDay ? null : periodLabelOf(bounds),
        readonly: !values.notePathFor(target).isSome() && !values.canCreate(target),
      },
    ];
  });
});

const named = computed(() => sections.value.length > 1);

function headingOf(section: { journalName: string; periodLabel: string | null }): string {
  return [named.value ? section.journalName : null, section.periodLabel].filter((part) => part !== null).join(" · ");
}
</script>

<template>
  <div class="journal-view-routines">
    <p v-if="sections.length === 0" class="journal-view-routines__none">
      {{ hasRoutinesInScope ? m.view_block_routines_none_matching() : m.view_block_routines_none() }}
    </p>
    <section
      v-for="section of sections"
      :key="section.journalName"
      class="journal-view-routines__section"
      :aria-label="section.journalName"
    >
      <h3 v-if="headingOf(section) !== ''" class="journal-view-routines__heading">{{ headingOf(section) }}</h3>
      <RoutineRows
        :key="`${section.target.journalName}|${section.target.anchor}`"
        :target="section.target"
        :entries="section.routines.map((routine) => ({ kind: 'routine' as const, routine }))"
        :layout="config.layout"
        :readonly="section.readonly"
      />
    </section>
  </div>
</template>

<style scoped>
.journal-view-routines {
  display: flex;
  flex-direction: column;
  gap: var(--size-4-3);
}
.journal-view-routines__section {
  display: flex;
  flex-direction: column;
  gap: var(--size-4-1);
}
.journal-view-routines__heading {
  margin: 0;
  font-size: var(--font-ui-medium);
}
.journal-view-routines__none {
  margin: 0;
  color: var(--text-muted);
}
</style>
