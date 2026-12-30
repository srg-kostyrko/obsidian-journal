<script setup lang="ts">
import DecorationIcon from "./DecorationIcon.vue";
import DecorationShape from "./DecorationShape.vue";
import DecorationText from "./DecorationText.vue";

import type { CellMark } from "../resolve-cell";

defineProps<{ mark: CellMark; full?: boolean }>();
</script>

<template>
  <DecorationIcon v-if="mark.type === 'icon'" :decoration="mark" />
  <DecorationText v-else-if="mark.type === 'text'" :decoration="mark" :full="full" />
  <DecorationShape v-else :decoration="mark" />
</template>
