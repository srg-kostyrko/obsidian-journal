<script setup lang="ts">
import { computed, inject } from "vue";

import { MarkTextReadKey } from "./cell-decoration-map-key";
import { colorToString } from "./color";

import type { DrawableText } from "../config";

const props = defineProps<{ decoration: DrawableText; full?: boolean }>();

const read = inject(MarkTextReadKey, false);
const color = computed(() => colorToString(props.decoration.color));
const size = computed(() => `${props.decoration.size}em`);
// Shown in full there is only one text, so one drawn in narrow calendars alone has to stand in.
const main = computed(() =>
  props.full && props.decoration.text === "" ? props.decoration.narrowText : props.decoration.text,
);
const swaps = computed(() => !props.full && props.decoration.narrowText !== props.decoration.text);
</script>

<template>
  <span
    class="text-decoration"
    :class="{
      'text-decoration--full': full,
      'text-decoration--wide-only': swaps && decoration.narrowText === '',
    }"
    :aria-hidden="read ? undefined : 'true'"
  >
    <template v-if="swaps">
      <span class="text-decoration__wide">{{ decoration.text }}</span>
      <span class="text-decoration__narrow">{{ decoration.narrowText }}</span>
    </template>
    <template v-else>{{ main }}</template>
  </span>
</template>

<style scoped>
.text-decoration {
  display: block;
  min-width: 0;
  color: v-bind(color);
  font-size: v-bind(size);
  line-height: 1;
  white-space: nowrap;
  /* Clipped sideways only: an emoji is taller than its line and would lose its top. */
  overflow-x: clip;
  text-overflow: ellipsis;
}
.text-decoration--full {
  flex: none;
  overflow-x: visible;
}
.text-decoration__narrow {
  display: none;
}
@container journal-calendar (max-width: 28em) {
  .text-decoration--wide-only,
  .text-decoration__wide {
    display: none;
  }
  .text-decoration__narrow {
    display: inline;
  }
}
</style>
