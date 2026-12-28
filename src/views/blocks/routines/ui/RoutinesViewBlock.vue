<script setup lang="ts">
import { computed } from "vue";

import { CalendarDate } from "@/calendar";
import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { CycleService, JournalsIndex, JournalsRepository, useIndexVersion } from "@/journals";
import { periodBoundsOf } from "@/journals/notelets/listing";
import { periodLabelOf } from "@/journals/notelets/ui/period-label";
import RoutineSections from "@/journals/routines/ui/RoutineSections.vue";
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

const groups = computed(() => {
  void indexVersion.value;
  const filter = props.config.journals;
  const names =
    filter === undefined || filter.length === 0 ? scope.all.value : scope.all.value.filter((n) => filter.includes(n));
  const configured = names.flatMap((name) => {
    const config = journals.get(name).getOrUndefined();
    return config === undefined ? [] : [{ name, routines: config.routines }];
  });
  const matching = routineGroups(configured, props.config.routines);
  const date = CalendarDate.fromAnchor(context.refDate.value);
  return matching.flatMap((group) => {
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

const sections = computed(() => {
  const named = groups.value.length > 1;
  return groups.value.map(({ periodLabel, ...group }) => {
    const heading = [named ? group.journalName : null, periodLabel].filter((part) => part !== null).join(" · ");
    return { ...group, heading: heading === "" ? null : heading };
  });
});
</script>

<template>
  <div class="journal-view-routines">
    <p v-if="sections.length === 0" class="journal-view-routines__none">
      {{ hasRoutinesInScope ? m.view_block_routines_none_matching() : m.view_block_routines_none() }}
    </p>
    <RoutineSections v-else :sections="sections" :layout="config.layout" />
  </div>
</template>

<style scoped>
.journal-view-routines__none {
  margin: 0;
  color: var(--text-muted);
}
</style>
