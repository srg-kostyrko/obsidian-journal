<script setup lang="ts">
import { toTypedSchema } from "@vee-validate/valibot";
import * as v from "valibot";
import { useForm } from "vee-validate";
import { computed, ref } from "vue";

import { Calendar } from "@/calendar";
import { convertPropertyDecorations } from "@/decorations/prompt-conversion";
import { conditionNamesFor } from "@/decorations/settings/ui/describe-condition";
import { describeDecoration } from "@/decorations/settings/ui/describe-decoration";
import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { NoteMetadataService } from "@/infrastructure/host";
import { useModal } from "@/infrastructure/host/modals";
import { useIndexVersion } from "@/journals/use-index-version";
import { JournalsViewModel } from "@/journals/view-model";
import UiButton from "@/ui/UiButton.vue";
import UiDropdown from "@/ui/UiDropdown.vue";
import UiNumberInput from "@/ui/UiNumberInput.vue";
import UiSettingRow from "@/ui/UiSettingRow.vue";
import UiTextInput from "@/ui/UiTextInput.vue";

import { JournalsIndex } from "../../journals-index";
import { MAX_RATING_POINTS, ratingPoints, scaleOf } from "../../routines/config";
import {
  conversionBlocker,
  defaultDraft,
  surveyAnswers,
  type ChoicePrompt,
  type ConversionDraft,
} from "../../routines/from-prompt";

const props = defineProps<{ journalName: string; variable: string }>();
const api = useModal<ConversionDraft>();
const journalsVM = useService(JournalsViewModel);
const index = useService(JournalsIndex);
const metadata = useService(NoteMetadataService);
const calendar = useService(Calendar);
const indexVersion = useIndexVersion();

const config = computed(() => journalsVM.getJournal(props.journalName).getOrUndefined());
const prompt = computed(() =>
  config.value?.prompts.find(
    (candidate): candidate is ChoicePrompt => candidate.variable === props.variable && candidate.type === "select",
  ),
);

const indexed = ref(index.isReady());
if (!indexed.value) {
  void index.whenReady().then(() => {
    indexed.value = true;
  });
}

const obstacle = computed(() => {
  if (config.value === undefined || prompt.value === undefined) return m.journal_prompt_convert_changed();
  switch (conversionBlocker(config.value, prompt.value)) {
    case "no-property": {
      return m.journal_prompt_convert_blocked_no_property();
    }
    case "in-path": {
      return m.journal_prompt_convert_blocked_in_path();
    }
    case "property-taken": {
      return m.journal_prompt_convert_blocked_property_taken({ property: prompt.value.frontmatterKey });
    }
    case undefined: {
      return indexed.value ? undefined : m.journal_prompt_convert_indexing();
    }
  }
});

interface FormValues {
  name: string;
  // A cleared number input reports "" at runtime, which scaleOf refuses.
  start: number | undefined;
  end: number | undefined;
}

const initial = prompt.value === undefined ? undefined : defaultDraft(prompt.value);
const { defineField, errorBag, handleSubmit, values } = useForm<FormValues>({
  initialValues: { name: initial?.name ?? "", start: initial?.start, end: initial?.end },
  validationSchema: toTypedSchema(
    v.pipe(
      v.object({
        name: v.pipe(v.optional(v.string(), ""), v.nonEmpty(m.journal_routine_name_required())),
        start: v.unknown(),
        end: v.unknown(),
      }),
      v.forward(
        v.check(
          (entered) => scaleOf(entered) !== undefined,
          m.journal_routine_scale_invalid({ max: String(MAX_RATING_POINTS) }),
        ),
        ["end"],
      ),
    ),
  ),
});
const [name, nameAttrs] = defineField("name");
const [start] = defineField("start");
const [end] = defineField("end");

const scale = computed(() => scaleOf(values));
const scalePoints = computed(() => (scale.value ? ratingPoints(scale.value) : []));
// Points outside the current scale stay in here, so retyping an end of the scale does not lose the mapping.
const chosen = ref(new Map(initial?.points));
const points = computed(() => new Map([...chosen.value].filter(([, point]) => scalePoints.value.includes(point))));
const unmapped = computed(() => prompt.value?.options.some((option) => !points.value.has(option.value)) ?? true);

function choosePoint(value: string, point: string | undefined): void {
  if (point) chosen.value.set(value, Number(point));
}

const draft = computed<ConversionDraft | undefined>(() =>
  scale.value === undefined || unmapped.value ? undefined : { name: values.name, ...scale.value, points: points.value },
);

const survey = computed(() => {
  void indexVersion.value;
  if (draft.value === undefined || prompt.value === undefined) return undefined;
  const key = prompt.value.frontmatterKey;
  const answers = [...index.entriesFor(props.journalName)].map(
    ([, path]) => metadata.get(path).getOrUndefined()?.properties[key],
  );
  return surveyAnswers(answers, draft.value);
});
const unmatchedNotes = computed(() => survey.value?.unmatched.reduce((sum, { count }) => sum + count, 0) ?? 0);

const conversion = computed(() =>
  convertPropertyDecorations(config.value?.decorations ?? [], {
    property: prompt.value?.frontmatterKey ?? "",
    // Only counted and described here; the routine gets its id when the flow creates it.
    routineId: "",
    points: points.value,
  }),
);
const variableToken = computed(() => `{{${props.variable}}}`);
const names = conditionNamesFor(() => config.value);

const onSubmit = handleSubmit(() => {
  if (draft.value !== undefined) api.submit(draft.value);
});
</script>

<template>
  <template v-if="obstacle !== undefined">
    <UiSettingRow no-controls>
      <template #description>{{ obstacle }}</template>
    </UiSettingRow>
    <UiSettingRow controls-only>
      <UiButton @click="api.cancel()">{{ m.common_action_close() }}</UiButton>
    </UiSettingRow>
  </template>
  <form v-else-if="prompt" @submit.prevent="onSubmit">
    <UiSettingRow :name="m.journal_routine_name()">
      <template #description>
        <span v-for="error of errorBag.name" :key="error" class="routine-form-error">{{ error }}</span>
      </template>
      <UiTextInput v-model="name" v-bind="nameAttrs" :aria-label="m.journal_routine_name()" />
    </UiSettingRow>
    <UiSettingRow :name="m.journal_routine_property()">
      <code>{{ prompt.frontmatterKey }}</code>
    </UiSettingRow>
    <UiSettingRow :name="m.journal_routine_scale_start()">
      <UiNumberInput v-model="start" narrow :step="1" :aria-label="m.journal_routine_scale_start()" />
    </UiSettingRow>
    <UiSettingRow :name="m.journal_routine_scale_end()">
      <template #description>
        <span v-for="error of errorBag.end" :key="error" class="routine-form-error">{{ error }}</span>
      </template>
      <UiNumberInput v-model="end" narrow :step="1" :aria-label="m.journal_routine_scale_end()" />
    </UiSettingRow>

    <UiSettingRow v-for="(option, i) of prompt.options" :key="i" :name="option.label">
      <template #description>{{ option.value }}</template>
      <UiDropdown
        :model-value="String(points.get(option.value) ?? '')"
        :aria-label="option.label"
        @update:model-value="choosePoint(option.value, $event)"
      >
        <option v-if="!points.has(option.value)" value="">{{ m.journal_prompt_select_none() }}</option>
        <option v-for="point of scalePoints" :key="point" :value="String(point)">{{ point }}</option>
      </UiDropdown>
    </UiSettingRow>

    <UiSettingRow v-if="scale !== undefined && unmapped" no-controls>
      <template #description>
        <span class="routine-form-warning">{{ m.journal_prompt_convert_unmapped() }}</span>
      </template>
    </UiSettingRow>
    <template v-if="survey">
      <UiSettingRow no-controls :name="m.journal_prompt_convert_answers({ count: survey.rewritten })" />
      <UiSettingRow
        v-if="survey.onScale > 0"
        no-controls
        :name="m.journal_prompt_convert_on_scale({ count: survey.onScale })"
      />
      <UiSettingRow
        v-if="unmatchedNotes > 0"
        no-controls
        :name="m.journal_prompt_convert_unmatched({ count: unmatchedNotes })"
      >
        <template #description>
          <ul>
            <li v-for="{ text, count } of survey.unmatched" :key="text">
              {{ m.journal_prompt_convert_unmatched_item({ text, count }) }}
            </li>
          </ul>
        </template>
      </UiSettingRow>
      <UiSettingRow
        v-if="conversion.converted > 0"
        no-controls
        :name="m.journal_prompt_convert_decorations({ count: conversion.converted })"
      />
      <UiSettingRow v-if="conversion.attention.length > 0" no-controls :name="m.journal_prompt_convert_attention()">
        <template #description>
          <ul>
            <li v-for="(decoration, i) of conversion.attention" :key="i">
              {{ describeDecoration(decoration, calendar, names) }}
            </li>
          </ul>
        </template>
      </UiSettingRow>
      <UiSettingRow no-controls>
        <template #description>
          {{ m.journal_prompt_convert_template_warning({ variable: variableToken }) }}
        </template>
      </UiSettingRow>
    </template>

    <UiSettingRow no-controls>
      <template #description>
        <span class="routine-form-warning">{{ m.journal_prompt_convert_permanent() }}</span>
      </template>
    </UiSettingRow>
    <UiSettingRow controls-only>
      <UiButton @click="api.cancel()">{{ m.common_action_cancel() }}</UiButton>
      <UiButton cta type="submit" :disabled="draft === undefined">{{ m.journal_prompt_convert_submit() }}</UiButton>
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
}
</style>
