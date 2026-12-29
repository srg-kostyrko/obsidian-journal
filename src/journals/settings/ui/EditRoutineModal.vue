<script setup lang="ts">
import { toTypedSchema } from "@vee-validate/valibot";
import * as v from "valibot";
import { useForm } from "vee-validate";
import { computed, ref } from "vue";

import { Calendar } from "@/calendar";
import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { MetadataTypeService } from "@/infrastructure/host";
import { useModal } from "@/infrastructure/host/modals";
import { JournalsViewModel } from "@/journals/view-model";
import UiButton from "@/ui/UiButton.vue";
import UiDropdown from "@/ui/UiDropdown.vue";
import UiNumberInput from "@/ui/UiNumberInput.vue";
import UiPropertySuggest from "@/ui/UiPropertySuggest.vue";
import UiSettingRow from "@/ui/UiSettingRow.vue";
import UiTextInput from "@/ui/UiTextInput.vue";
import UiToggleGroup from "@/ui/UiToggleGroup.vue";

import { MAX_TIMES } from "../../routines/cadence";
import { MAX_RATING_POINTS, newRoutineId, ratingPoints, scaleOf } from "../../routines/config";
import { takenRoutineKeys } from "../../routines/keys";
import { isGoalValue } from "../../routines/number-goal";

import type { Cadence } from "../../routines/cadence";
import type { Routine, RoutineId, RoutineKind } from "../../routines/config";
import type { NumberGoal } from "../../routines/number-goal";

const props = withDefaults(defineProps<{ journalName: string; routineId?: RoutineId }>(), {
  routineId: undefined,
});
const api = useModal<Routine>();
const journalsVM = useService(JournalsViewModel);
const metadataTypes = useService(MetadataTypeService);
const calendar = useService(Calendar);

const config = computed(() => journalsVM.getJournal(props.journalName).getOrUndefined());
const current = computed(() =>
  props.routineId === undefined ? undefined : config.value?.routines.find((routine) => routine.id === props.routineId),
);
const takenKeys = computed(() => (config.value ? takenRoutineKeys(config.value, props.routineId) : []));

const KINDS = ["rating", "check", "number"] as const satisfies readonly RoutineKind[];
const EXPECTED = ["none", "week", "month", "weekdays"] as const;
type Expected = (typeof EXPECTED)[number];
const GOALS = ["none", "at-least", "at-most"] as const satisfies readonly ("none" | NumberGoal["type"])[];

// Only a day journal's periods add up to a week or a month.
const isDaily = computed(() => config.value?.write.type === "day");

interface FormValues {
  name: string;
  frontmatterKey: string;
  kind: RoutineKind;
  // A cleared number input reports "" at runtime, which the typeof checks below refuse.
  start: number | undefined;
  end: number | undefined;
  unit: string;
  expected: Expected;
  times: number | undefined;
  weekdays: number[];
  goal: (typeof GOALS)[number];
  goalValue: number | undefined;
}

function timesOf(entered: { expected: Expected; times: unknown }): number | undefined {
  const { expected, times } = entered;
  if ((expected !== "week" && expected !== "month") || typeof times !== "number") return undefined;
  return Number.isSafeInteger(times) && times >= 1 && times <= MAX_TIMES[expected] ? times : undefined;
}

function expectedOf(cadence: Cadence | undefined): Expected {
  if (cadence === undefined) return "none";
  return cadence.type === "times" ? cadence.per : "weekdays";
}

function goalFrom(entered: {
  kind: RoutineKind;
  goal: FormValues["goal"];
  goalValue: unknown;
}): NumberGoal | undefined {
  const { kind, goal: type, goalValue: value } = entered;
  if (kind !== "number" || type === "none" || !isGoalValue(type, value)) return undefined;
  return { type, value };
}

const initial = current.value;
const initialGoal = initial?.kind === "number" ? initial.goal : undefined;
const initialCadence = initial?.kind === "check" ? initial.cadence : undefined;
type Asked = Pick<FormValues, "kind" | "expected">;
const asksExpected = (entered: Pick<Asked, "kind">): boolean => entered.kind === "check" && isDaily.value;
const asksTimes = (entered: Asked): boolean =>
  asksExpected(entered) && (entered.expected === "week" || entered.expected === "month");
const asksGoalValue = (entered: Pick<FormValues, "kind" | "goal">): boolean =>
  entered.kind === "number" && entered.goal !== "none";
const asksWeekdays = (entered: Asked): boolean => asksExpected(entered) && entered.expected === "weekdays";

const { defineField, errorBag, handleSubmit, values } = useForm<FormValues>({
  initialValues: {
    name: initial?.name ?? "",
    frontmatterKey: initial?.frontmatterKey ?? "",
    kind: initial?.kind ?? "rating",
    start: initial?.kind === "rating" ? initial.start : 1,
    end: initial?.kind === "rating" ? initial.end : 5,
    unit: initial?.kind === "number" ? initial.unit : "",
    expected: expectedOf(initialCadence),
    times: initialCadence?.type === "times" ? initialCadence.times : 3,
    weekdays: initialCadence?.type === "weekdays" ? [...initialCadence.weekdays] : [],
    goal: initialGoal?.type ?? "none",
    goalValue: initialGoal?.value,
  },
  validationSchema: toTypedSchema(
    v.pipe(
      v.object({
        name: v.pipe(v.string(), v.trim(), v.nonEmpty(m.journal_routine_name_required())),
        frontmatterKey: v.pipe(
          v.optional(v.string(), ""),
          v.nonEmpty(m.journal_property_name_required()),
          v.check(
            (value) => !takenKeys.value.includes(value),
            (issue) => m.journal_property_key_taken({ name: issue.input }),
          ),
        ),
        kind: v.picklist(KINDS),
        start: v.unknown(),
        end: v.unknown(),
        unit: v.optional(v.string(), ""),
        expected: v.picklist(EXPECTED),
        times: v.unknown(),
        weekdays: v.array(v.number()),
        goal: v.picklist(GOALS),
        goalValue: v.unknown(),
      }),
      v.forward(
        v.check(
          (entered) => entered.kind !== "rating" || scaleOf(entered) !== undefined,
          m.journal_routine_scale_invalid({ max: String(MAX_RATING_POINTS) }),
        ),
        ["end"],
      ),
      v.forward(
        v.check(
          (entered) => !asksTimes(entered) || timesOf(entered) !== undefined,
          (issue) =>
            m.journal_routine_times_invalid({
              max: String(MAX_TIMES[issue.input.expected === "month" ? "month" : "week"]),
            }),
        ),
        ["times"],
      ),
      v.forward(
        v.check((entered) => !asksWeekdays(entered) || entered.weekdays.length > 0, m.journal_routine_days_required()),
        ["weekdays"],
      ),
      v.forward(
        v.check(
          (entered) => !asksGoalValue(entered) || goalFrom(entered) !== undefined,
          (issue) => m.journal_routine_goal_invalid({ goal: issue.input.goal === "at-most" ? "at-most" : "at-least" }),
        ),
        ["goalValue"],
      ),
    ),
  ),
});

const [name, nameAttrs] = defineField("name");
const [frontmatterKey] = defineField("frontmatterKey");
const [kind] = defineField("kind");
const [start] = defineField("start");
const [end] = defineField("end");
const [unit, unitAttrs] = defineField("unit");
const [expected] = defineField("expected");
const [times] = defineField("times");
const [weekdays] = defineField("weekdays");
const [goal] = defineField("goal");
const [goalValue] = defineField("goalValue");

// A computed rather than a setup-time constant: weekdaysShort() is only reactive to the week grid
// while it is read during render.
const weekdayOptions = computed(() => calendar.weekdaysShort().map(({ index, label }) => ({ value: index, label })));

// Labels outside the current scale stay in here, so narrowing the scale and widening it back
// shows them again, and saving keeps them in config.
const labels = ref<Record<string, string>>(initial?.kind === "rating" ? { ...initial.labels } : {});
const points = computed(() => {
  const scale = scaleOf(values);
  return scale ? ratingPoints(scale) : [];
});
function setLabel(point: number, value: string | undefined): void {
  labels.value = { ...labels.value, [String(point)]: value ?? "" };
}

const typeConflict = computed(() => {
  const key = values.frontmatterKey;
  if (!key) return undefined;
  const actual = metadataTypes.getPropertyType(key);
  const expected = values.kind === "check" ? "text" : "number";
  return actual === null || actual === expected ? undefined : actual;
});

function cadenceFrom(entered: FormValues): Cadence | undefined {
  if (!asksExpected(entered)) return initialCadence;
  if (entered.expected === "none") return undefined;
  if (entered.expected === "weekdays") {
    return { type: "weekdays", weekdays: entered.weekdays.toSorted((a, b) => a - b) };
  }
  // The schema refused a goal that is not a count, so the fallback is never reached.
  return { type: "times", per: entered.expected, times: timesOf(entered) ?? 1 };
}

function candidateFrom(entered: FormValues): Routine {
  const base = { id: initial?.id ?? newRoutineId(), name: entered.name, frontmatterKey: entered.frontmatterKey };
  if (entered.kind === "check") {
    const cadence = cadenceFrom(entered);
    return cadence === undefined ? { ...base, kind: "check" } : { ...base, kind: "check", cadence };
  }
  if (entered.kind === "number") {
    const aim = goalFrom(entered);
    return { ...base, kind: "number", unit: entered.unit, ...(aim !== undefined && { goal: aim }) };
  }
  // The schema refused a rating without a valid scale, so the fallback is never reached.
  const scale = scaleOf(entered) ?? { start: 1, end: 5 };
  return {
    ...base,
    kind: "rating",
    ...scale,
    labels: Object.fromEntries(Object.entries(labels.value).filter(([, label]) => label !== "")),
  };
}

const onSubmit = handleSubmit((entered) => api.submit(candidateFrom(entered)));
</script>

<template>
  <form @submit.prevent="onSubmit">
    <UiSettingRow :name="m.journal_routine_name()">
      <template #description>
        <span v-for="error of errorBag.name" :key="error" class="routine-form-error">{{ error }}</span>
      </template>
      <UiTextInput v-model="name" v-bind="nameAttrs" :aria-label="m.journal_routine_name()" />
    </UiSettingRow>

    <UiSettingRow :name="m.journal_routine_property()">
      <template #description>
        <span v-for="error of errorBag.frontmatterKey" :key="error" class="routine-form-error">{{ error }}</span>
        <span v-if="typeConflict" class="routine-form-warning">{{
          m.journal_routine_type_conflict({ property: values.frontmatterKey, type: typeConflict })
        }}</span>
      </template>
      <UiPropertySuggest v-model="frontmatterKey" :aria-label="m.journal_routine_property()" />
    </UiSettingRow>

    <UiSettingRow :name="m.journal_routine_kind()">
      <UiDropdown v-model="kind" :aria-label="m.journal_routine_kind()">
        <option v-for="routineKind of KINDS" :key="routineKind" :value="routineKind">
          {{ m.journal_routine_kind_option({ kind: routineKind }) }}
        </option>
      </UiDropdown>
    </UiSettingRow>

    <template v-if="values.kind === 'rating'">
      <UiSettingRow :name="m.journal_routine_scale_start()">
        <UiNumberInput v-model="start" narrow :step="1" :aria-label="m.journal_routine_scale_start()" />
      </UiSettingRow>
      <UiSettingRow :name="m.journal_routine_scale_end()">
        <template #description>
          <span v-for="error of errorBag.end" :key="error" class="routine-form-error">{{ error }}</span>
        </template>
        <UiNumberInput v-model="end" narrow :step="1" :aria-label="m.journal_routine_scale_end()" />
      </UiSettingRow>
      <UiSettingRow v-for="point of points" :key="point" :name="String(point)">
        <UiTextInput
          :model-value="labels[String(point)] ?? ''"
          :aria-label="m.journal_routine_label({ point: String(point) })"
          @update:model-value="setLabel(point, $event)"
        />
      </UiSettingRow>
    </template>

    <UiSettingRow v-if="asksExpected(values)" :name="m.journal_routine_expected()">
      <UiDropdown v-model="expected" :aria-label="m.journal_routine_expected()">
        <option v-for="option of EXPECTED" :key="option" :value="option">
          {{ m.journal_routine_expected_option({ expected: option }) }}
        </option>
      </UiDropdown>
    </UiSettingRow>
    <UiSettingRow v-if="asksTimes(values)" :name="m.journal_routine_times()">
      <template #description>
        <span v-for="error of errorBag.times" :key="error" class="routine-form-error">{{ error }}</span>
      </template>
      <UiNumberInput v-model="times" narrow :step="1" :aria-label="m.journal_routine_times()" />
    </UiSettingRow>
    <UiSettingRow v-if="asksWeekdays(values)" :name="m.journal_routine_days()">
      <template #description>
        <span v-for="error of errorBag.weekdays" :key="error" class="routine-form-error">{{ error }}</span>
      </template>
      <UiToggleGroup v-model="weekdays" :options="weekdayOptions" :aria-label="m.journal_routine_days()" />
    </UiSettingRow>

    <template v-if="values.kind === 'number'">
      <UiSettingRow :name="m.journal_routine_unit()">
        <UiTextInput v-model="unit" v-bind="unitAttrs" :aria-label="m.journal_routine_unit()" />
      </UiSettingRow>
      <UiSettingRow :name="m.journal_routine_goal()">
        <UiDropdown v-model="goal" :aria-label="m.journal_routine_goal()">
          <option v-for="option of GOALS" :key="option" :value="option">
            {{ m.journal_routine_goal_option({ goal: option }) }}
          </option>
        </UiDropdown>
      </UiSettingRow>
      <UiSettingRow v-if="asksGoalValue(values)" :name="m.journal_routine_goal_value()">
        <template #description>
          <span v-for="error of errorBag.goalValue" :key="error" class="routine-form-error">{{ error }}</span>
        </template>
        <UiNumberInput v-model="goalValue" narrow step="any" :aria-label="m.journal_routine_goal_value()" />
        <span v-if="values.unit !== ''">{{ values.unit }}</span>
      </UiSettingRow>
    </template>

    <UiSettingRow controls-only>
      <UiButton @click="api.cancel()">{{ m.common_action_cancel() }}</UiButton>
      <UiButton cta type="submit">{{ m.common_action_submit() }}</UiButton>
    </UiSettingRow>
  </form>
</template>

<style scoped>
.routine-form-error {
  color: var(--text-error);
  display: block;
}
.routine-form-warning {
  color: var(--text-warning);
  display: block;
}
</style>
