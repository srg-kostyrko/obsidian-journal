<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";

import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { isBenignFlowError } from "@/infrastructure/flows";
import { defineOpenMode, NotesService, NoticeService, WorkspaceService } from "@/infrastructure/host";
import UiMarkdown from "@/ui/UiMarkdown.vue";

import { isDone } from "../status";
import { TickService } from "../tick";

import { checkboxTarget, internalLinkTarget } from "./task-row-click";
import { unwrapLine } from "./unwrap-line";

import type { TaskListingRow } from "../listing";

const props = defineProps<{ row: TaskListingRow }>();

const tick = useService(TickService);
const notices = useService(NoticeService);
const workspace = useService(WorkspaceService);
const notes = useService(NotesService);

const ZERO_WIDTH_SPACE = "\u{200B}";

// An internal link ends at its first `]]` and is no link at all once it holds `[[`, and its alias is
// plain text with no escape syntax (app.js 1.8.7). A zero-width space after every bracket keeps
// both sequences out of the title without changing how it reads. A line break would end the
// link too.
function linkAlias(title: string): string {
  return title.replaceAll(/[[\]]/gu, (bracket) => `${bracket}${ZERO_WIDTH_SPACE}`).replaceAll(/\s*[\r\n]+\s*/gu, " ");
}

// A task note renders as the same checkbox line a line row does, so Obsidian draws both controls
// and the click handling below needs no second path for the checkbox.
const markdown = computed(() => {
  const item = props.row.item;
  const display = item.display;
  if (display.kind === "line") return unwrapLine(display.markdown ?? "");
  const marker = isDone(item.status) ? "x" : " ";
  return `- [${marker}] [[${notes.linkTextFor(display.path)}|${linkAlias(display.title)}]]`;
});

// Obsidian renders the row's checkbox itself, inside the markdown, so there is no prop to disable
// it through: a context row's control has to be disabled on the rendered element, or it keeps
// accepting focus and a click for an action that deliberately does nothing. Re-applied after every
// repaint — hydration replaces a row's markdown, and with it the input — and whenever the row turns
// context or stops being it, which a filter edit does under the same key and markdown.
const line = ref<HTMLElement | null>(null);
function syncContextCheckboxes(): void {
  const checkboxes = line.value?.querySelectorAll<HTMLInputElement>("input[type=checkbox]") ?? [];
  for (const checkbox of checkboxes) checkbox.disabled = props.row.context;
}
onMounted(syncContextCheckboxes);
watch([markdown, () => props.row.context], syncContextCheckboxes, { flush: "post" });

// Obsidian follows an internal link only inside its own reading and editing views; in a plugin
// view nothing would. The row opens the task note itself, and stops the event so a host view that
// does follow links does not open it a second time.
function openTaskNote(event: MouseEvent): boolean {
  const display = props.row.item.display;
  if (display.kind !== "note" || internalLinkTarget(event) === null) return false;
  event.preventDefault();
  event.stopPropagation();
  void workspace.openNote(display.path, defineOpenMode(event)).tapErr(() => notices.show(m.common_note_open_error()));
  return true;
}

function onLineAuxClick(event: MouseEvent): void {
  if (event.button === 1) openTaskNote(event);
}

function onLineClick(event: MouseEvent): void {
  if (openTaskNote(event)) return;
  const checkbox = checkboxTarget(event);
  if (checkbox === null) return;
  // Obsidian attaches no handler of its own to this checkbox, so its native default (flipping its
  // own `checked` property) has to be suppressed unconditionally — including for a context row,
  // whose whole point is that clicking it does nothing.
  event.preventDefault();
  if (props.row.context) return;
  void tick.toggle(props.row.item).tapErr((error) => {
    // TickService already shows its own notice for a benign refusal (a recurring line with no
    // Tasks plugin to advance it) — a second one here would double up on it.
    if (isBenignFlowError(error)) return;
    notices.show(m.tasks_tick_error());
  });
}

function openSource(event: MouseEvent): void {
  void workspace
    .openNote(props.row.source.path, defineOpenMode(event))
    .tapErr(() => notices.show(m.common_note_open_error()));
}
</script>

<template>
  <li
    class="task-listing-row"
    :data-depth="row.depth"
    :data-context="row.context"
    :style="{ '--task-listing-depth': row.depth }"
  >
    <div ref="line" class="task-listing-row__line" @click="onLineClick" @auxclick="onLineAuxClick">
      <UiMarkdown :markdown="markdown" :source-path="row.item.path" />
    </div>
    <!-- A task note is its own source, and its line already links it by the same title. -->
    <a
      v-if="row.source.kind !== 'task-note'"
      href="#"
      class="task-listing-row__source"
      :title="row.source.label"
      @click.prevent="openSource"
      @auxclick.middle.prevent="openSource"
      v-text="row.source.label"
    />
  </li>
</template>

<style scoped>
/* The block renders inside `.markdown-rendered`, where `ul > li` takes `margin-inline-start: 3ch`
   (app.css, 1.8.7 through 1.13.x) — a gutter for the list marker. That rule reaches the listing's
   own <ul>/<li> too, where the row draws no marker and nesting is carried by
   `--task-listing-depth`, so it is a fixed inset on every row at every depth. Measured in real
   Obsidian: 26.7px on the row, before the rendered line's own indentation. */
.task-listing-row {
  display: flex;
  align-items: baseline;
  gap: var(--size-4-2);
  margin-inline-start: 0;
  padding-inline-start: calc(var(--task-listing-depth, 0) * var(--size-4-3));
}
.task-listing-row[data-context="true"] {
  opacity: 0.6;
}
/* Each row is also its own one-item markdown document, so the same 3ch rule lands on the list
   Obsidian wraps it in. Zero that too, and reserve the gutter here instead: the rendered checkbox
   is pulled back by `--checkbox-size * -1.5`, so that much start padding lands it exactly on the
   row's left edge (measured: a 24px pull against 24px of padding). */
.task-listing-row__line {
  flex: 1;
  min-width: 0;
  padding-inline-start: calc(var(--checkbox-size) * 1.5);
}
.task-listing-row__line :deep(ul),
.task-listing-row__line :deep(ol) {
  margin-block: 0;
  padding-inline-start: 0;
}
.task-listing-row__line :deep(ul > li),
.task-listing-row__line :deep(ol > li) {
  margin-inline-start: 0;
}
/* The line's `flex: 1` is a zero basis, so the link's auto basis claims its full content width
   before the line grows into what is left — measured in a 320px block, a long note name took 288px
   of it and squeezed the task down to 24. The cap is what bounds that: the source is secondary, so
   it never takes more than a third of the row and truncates instead. */
.task-listing-row__source {
  flex: 0 1 auto;
  min-width: 0;
  max-width: 33%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--font-ui-smaller);
  color: var(--text-muted);
}
</style>
