<script setup lang="ts">
import { useField } from "vee-validate";
import { computed, ref, watch } from "vue";

import type { JournalDecorationRoutineCondition } from "@/decorations";
import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { JournalsRepository } from "@/journals/repository";
import { RoutineCadenceService } from "@/journals/routines/cadence-service";
import { ratingPoints } from "@/journals/routines/config";
import UiDropdown from "@/ui/UiDropdown.vue";
import UiNumberInput from "@/ui/UiNumberInput.vue";

import { routineConditionFits } from "../../routine-condition";
import { routineValueText } from "../../routine-value-text";

type Op = JournalDecorationRoutineCondition["condition"];
type Comparison = Extract<JournalDecorationRoutineCondition, { value: number }>["condition"];

const props = defineProps<{ name: string; journalName?: string }>();
// Written whole: a comparison carries a value and the other conditions must not.
const { value: condition } = useField<JournalDecorationRoutineCondition>(props.name, undefined, {
  keepValueOnUnmount: true,
});

const journals = useService(JournalsRepository);
const cadences = useService(RoutineCadenceService);
const routines = computed(() =>
  props.journalName === undefined ? [] : (journals.get(props.journalName).getOrUndefined()?.routines ?? []),
);
const routine = computed(() => routines.value.find((candidate) => candidate.id === condition.value.routineId));

const STATES: readonly Op[] = ["recorded", "not-recorded"];
const ANSWERS: readonly Op[] = ["done", "missed", "skipped"];
const GOALS = ["met", "partly-met"] as const satisfies readonly Op[];
const COMPARISONS: readonly Comparison[] = ["eq", "gte", "lte"];
const isComparison = (candidate: Op): candidate is Comparison => (COMPARISONS as readonly Op[]).includes(candidate);

const fittingOps = computed<readonly Op[]>(() => {
  const chosen = routine.value;
  if (chosen === undefined || props.journalName === undefined) return STATES;
  if (chosen.kind !== "check") {
    const goals = GOALS.filter((goal) =>
      routineConditionFits({ type: "routine", routineId: chosen.id, condition: goal }, chosen),
    );
    return [...STATES, ...COMPARISONS, ...goals];
  }
  const hasGoal = cadences.cadenceOf(props.journalName, chosen) !== undefined;
  return [...STATES, ...ANSWERS, ...(hasGoal ? GOALS : [])];
});
// A stored comparison the routine no longer supports stays listed, so opening the editor never changes it.
const ops = computed<readonly Op[]>(() =>
  fittingOps.value.includes(condition.value.condition)
    ? fittingOps.value
    : [...fittingOps.value, condition.value.condition],
);

const threshold = computed(() => ("value" in condition.value ? condition.value.value : undefined));

const points = computed<readonly number[]>(() => {
  if (routine.value?.kind !== "rating" || threshold.value === undefined) return [];
  const scale = ratingPoints(routine.value);
  return scale.includes(threshold.value) ? scale : [...scale, threshold.value];
});

const neverMatches = computed(
  () => routine.value !== undefined && !routineConditionFits(condition.value, routine.value),
);

function setOp(op: Op, routineId: string): void {
  if (!isComparison(op)) {
    condition.value = { type: "routine", routineId, condition: op };
    return;
  }
  const start = routine.value?.kind === "rating" ? routine.value.start : 0;
  condition.value = { type: "routine", routineId, condition: op, value: threshold.value ?? start };
}

const opModel = computed<Op>({
  get: () => condition.value.condition,
  set: (op) => setOp(op, condition.value.routineId),
});

const routineModel = computed<string>({
  get: () => condition.value.routineId,
  set: (routineId) => {
    const next = routines.value.find((candidate) => candidate.id === routineId);
    const moved = { ...condition.value, routineId };
    condition.value =
      next !== undefined && routineConditionFits(moved, next)
        ? moved
        : { type: "routine", routineId, condition: "recorded" };
  },
});

function setThreshold(value: number): void {
  const current = condition.value;
  if ("value" in current) condition.value = { ...current, value };
}

const pointModel = computed<string>({
  get: () => String(threshold.value ?? ""),
  set: (point) => setThreshold(Number(point)),
});

// A cleared field yields a non-number, and the modal shows no errors, so Save would silently do
// nothing. The last valid number holds instead.
const draft = ref<number | undefined>(threshold.value);
watch(threshold, (next) => {
  if (next !== undefined) draft.value = next;
});
watch(draft, (next) => {
  if (typeof next === "number" && Number.isFinite(next)) setThreshold(next);
});

const first = routines.value.at(0);
if (condition.value.routineId === "" && first !== undefined) {
  condition.value = { ...condition.value, routineId: first.id };
}
</script>

<template>
  <div class="routine-condition">
    <div class="routine-condition__controls">
      <UiDropdown v-model="routineModel" :aria-label="m.decoration_condition_routine_label()">
        <option v-if="routine === undefined" :value="condition.routineId">
          {{ m.decoration_condition_routine_unknown() }}
        </option>
        <option v-for="candidate of routines" :key="candidate.id" :value="candidate.id">{{ candidate.name }}</option>
      </UiDropdown>
      <UiDropdown v-model="opModel" :aria-label="m.decoration_condition_op_label()">
        <option v-for="op of ops" :key="op" :value="op">
          {{ m.decoration_condition_routine_op_option({ condition: op }) }}
        </option>
      </UiDropdown>
      <template v-if="threshold !== undefined">
        <UiDropdown
          v-if="routine?.kind === 'rating'"
          v-model="pointModel"
          :aria-label="m.decoration_condition_routine_value_label()"
        >
          <option v-for="point of points" :key="point" :value="String(point)">
            {{ routineValueText(routine, point) }}
          </option>
        </UiDropdown>
        <template v-else>
          <UiNumberInput v-model="draft" step="any" :aria-label="m.decoration_condition_routine_value_label()" />
          <span v-if="routine?.kind === 'number' && routine.unit !== ''">{{ routine.unit }}</span>
        </template>
      </template>
    </div>
    <span v-if="routine === undefined" class="routine-condition__warning">{{
      m.decoration_condition_routine_missing()
    }}</span>
    <span v-else-if="neverMatches" class="routine-condition__warning">{{
      m.decoration_condition_routine_never()
    }}</span>
  </div>
</template>

<style scoped>
.routine-condition {
  display: flex;
  flex-direction: column;
  gap: var(--size-2-3);
  min-width: 0;
  text-align: left;
}
.routine-condition__controls {
  display: flex;
  flex-wrap: wrap;
  gap: var(--size-4-2);
  align-items: center;
  min-width: 0;
}
/* A long routine name or point label would otherwise size the dropdown past the pane. */
.routine-condition__controls > :deep(select) {
  max-width: 100%;
  min-width: 0;
  text-overflow: ellipsis;
}
.routine-condition__warning {
  color: var(--text-warning);
}
</style>
