<script setup lang="ts">
import { toTypedSchema } from "@vee-validate/valibot";
import * as v from "valibot";
import { useForm } from "vee-validate";
import { computed, ref } from "vue";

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

import { MAX_RATING_POINTS, newRoutineId, ratingPoints } from "../../routines/config";
import { takenRoutineKeys } from "../../routines/keys";

import type { Routine, RoutineId, RoutineKind } from "../../routines/config";

const props = withDefaults(defineProps<{ journalName: string; routineId?: RoutineId }>(), {
  routineId: undefined,
});
const api = useModal<Routine>();
const journalsVM = useService(JournalsViewModel);
const metadataTypes = useService(MetadataTypeService);

const config = computed(() => journalsVM.getJournal(props.journalName).getOrUndefined());
const current = computed(() =>
  props.routineId === undefined ? undefined : config.value?.routines.find((routine) => routine.id === props.routineId),
);
const takenKeys = computed(() => (config.value ? takenRoutineKeys(config.value, props.routineId) : []));

const KINDS = ["rating", "check", "number"] as const satisfies readonly RoutineKind[];

interface FormValues {
  name: string;
  frontmatterKey: string;
  kind: RoutineKind;
  // A cleared number input reports "" at runtime, which the typeof checks below refuse.
  start: number | undefined;
  end: number | undefined;
  unit: string;
}

function scaleOf(entered: { start: unknown; end: unknown }): { start: number; end: number } | undefined {
  const { start, end } = entered;
  if (typeof start !== "number" || typeof end !== "number") return undefined;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return undefined;
  return end > start && end - start + 1 <= MAX_RATING_POINTS ? { start, end } : undefined;
}

const initial = current.value;
const { defineField, errorBag, handleSubmit, values } = useForm<FormValues>({
  initialValues: {
    name: initial?.name ?? "",
    frontmatterKey: initial?.frontmatterKey ?? "",
    kind: initial?.kind ?? "rating",
    start: initial?.kind === "rating" ? initial.start : 1,
    end: initial?.kind === "rating" ? initial.end : 5,
    unit: initial?.kind === "number" ? initial.unit : "",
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
      }),
      v.forward(
        v.check(
          (entered) => entered.kind !== "rating" || scaleOf(entered) !== undefined,
          m.journal_routine_scale_invalid({ max: String(MAX_RATING_POINTS) }),
        ),
        ["end"],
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

function candidateFrom(entered: FormValues): Routine {
  const base = { id: initial?.id ?? newRoutineId(), name: entered.name, frontmatterKey: entered.frontmatterKey };
  if (entered.kind === "check") return { ...base, kind: "check" };
  if (entered.kind === "number") return { ...base, kind: "number", unit: entered.unit };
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

    <UiSettingRow v-if="values.kind === 'number'" :name="m.journal_routine_unit()">
      <UiTextInput v-model="unit" v-bind="unitAttrs" :aria-label="m.journal_routine_unit()" />
    </UiSettingRow>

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
