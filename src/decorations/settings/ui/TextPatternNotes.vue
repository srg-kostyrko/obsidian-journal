<script setup lang="ts">
import { computed } from "vue";

import { formatConjunction, m } from "@/i18n";
import type { Routine } from "@/journals/routines/config";

import { patternProblem, renderPattern, sampleValue, unfilledVariables } from "../../text-pattern";

const props = defineProps<{ pattern: string; routine: Routine | undefined }>();

const error = computed(() => {
  const problem = patternProblem(props.pattern);
  if (problem === undefined) return undefined;
  return problem.kind === "empty"
    ? m.decoration_text_pattern_empty()
    : m.decoration_text_pattern_unknown({ variable: problem.raw });
});
const unfilled = computed(() =>
  props.routine === undefined
    ? []
    : unfilledVariables(props.pattern, props.routine).map((variable) => `{{${variable}}}`),
);
// In full, because the cell previews are small enough to cut it.
const sample = computed(() => {
  if (props.routine === undefined) return undefined;
  const text = renderPattern(props.pattern, props.routine, sampleValue(props.routine));
  return text === "" ? m.decoration_text_sample_nothing() : m.decoration_text_sample({ text });
});
</script>

<template>
  <div v-if="error !== undefined" class="decoration-form-error">{{ error }}</div>
  <template v-else>
    <div v-if="sample !== undefined">{{ sample }}</div>
    <div v-if="unfilled.length > 0" class="text-pattern-notes__warning">
      {{ m.decoration_text_pattern_unfilled({ variables: formatConjunction(unfilled) }) }}
    </div>
  </template>
</template>

<style scoped>
.decoration-form-error {
  color: var(--text-error);
}
.text-pattern-notes__warning {
  color: var(--text-warning);
}
</style>
