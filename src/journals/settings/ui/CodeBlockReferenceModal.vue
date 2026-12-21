<script setup lang="ts">
import { computed } from "vue";

import type { HomeBlockConfig } from "@/code-blocks/home/home-config";
import HomeCodeBlock from "@/code-blocks/home/ui/HomeCodeBlock.vue";
import NavigationCodeBlock from "@/code-blocks/nav/ui/NavigationCodeBlock.vue";
import type { NoteletsFenceConfig } from "@/code-blocks/notelets/notelets-config";
import NoteletsCodeBlock from "@/code-blocks/notelets/ui/NoteletsCodeBlock.vue";
import { timelineModes, type TimelineBlockConfig } from "@/code-blocks/timeline/timeline-config";
import TimelineCodeBlock from "@/code-blocks/timeline/ui/TimelineCodeBlock.vue";
import { m } from "@/i18n";
import { useService } from "@/infrastructure/di";
import { JournalsRepository } from "@/journals/repository";
import RoutineRows from "@/journals/routines/ui/RoutineRows.vue";

import CodeBlockSnippet from "./CodeBlockSnippet.vue";
import { useCodeBlockPreviewPath } from "./use-code-block-preview-path";

const props = defineProps<{ journalName: string }>();

const { path: previewPath, anchor: previewAnchor } = useCodeBlockPreviewPath(props.journalName);

const navConfig: Record<string, never> = {};
const timelineConfig: TimelineBlockConfig = {};
// The default preview follows the vault setting, which ships off — so the navigation row gets
// its own preview rather than being described and never shown.
const timelineNavigationConfig: TimelineBlockConfig = { navigation: true };
const defaultHomeConfig: HomeBlockConfig = { show: ["day"], separator: " • ", scale: 1 };
const customHomeConfig: HomeBlockConfig = { show: ["day", "month"], separator: " | ", scale: 2 };
const customHomeBody = `show:\n  - day\n  - month\nscale: 2\nseparator: " | "`;
const noteletsConfig: NoteletsFenceConfig = { types: [] };

const journals = useService(JournalsRepository);
// The preview path has no file, so the rows are read-only: they show the journal's real routines
// and open nothing.
const routineEntries = computed(() =>
  (journals.get(props.journalName).getOrUndefined()?.routines ?? []).map((routine) => ({
    kind: "routine" as const,
    routine,
  })),
);
</script>

<template>
  <div class="code-block-reference">
    <p class="code-block-reference__hint">{{ m.journal_edit_code_block_copy_hint() }}</p>

    <section class="code-block-reference__section">
      <CodeBlockSnippet name="journal-nav" />
      <p>{{ m.journal_edit_code_block_nav_description() }}</p>
      <p>{{ m.journal_edit_code_block_nav_current({ name: journalName }) }}</p>
      <NavigationCodeBlock :path="previewPath" :config="navConfig" />
      <p>
        {{ m.journal_edit_code_block_nav_aliases_lead() }}
        <code>calendar-nav</code>, <code>interval-nav</code>
      </p>
    </section>

    <section class="code-block-reference__section">
      <CodeBlockSnippet name="calendar-timeline" />
      <p>{{ m.journal_edit_code_block_timeline_description() }}</p>
      <p>{{ m.journal_edit_code_block_timeline_default({ name: journalName }) }}</p>
      <TimelineCodeBlock :path="previewPath" :config="timelineConfig" />
      <p>{{ m.journal_edit_code_block_timeline_options_lead() }}</p>
      <ul>
        <li><code>mode</code> — {{ m.journal_edit_code_block_timeline_option_mode() }}</li>
        <li><code>shelf</code> — {{ m.journal_edit_code_block_timeline_option_shelf() }}</li>
        <li><code>weeks</code> — {{ m.journal_edit_code_block_timeline_weeks() }}</li>
        <li><code>hiddenWeekdays</code> — {{ m.journal_edit_code_block_timeline_hidden_weekdays() }}</li>
        <li><code>before</code> — {{ m.journal_edit_code_block_timeline_option_before() }}</li>
        <li><code>after</code> — {{ m.journal_edit_code_block_timeline_option_after() }}</li>
        <li><code>navigation</code> — {{ m.journal_edit_code_block_timeline_option_navigation() }}</li>
        <li><code>heading</code> — {{ m.journal_edit_code_block_timeline_option_heading() }}</li>
        <li><code>weekdays</code> — {{ m.journal_edit_code_block_timeline_option_weekdays() }}</li>
        <li><code>outside</code> — {{ m.journal_edit_code_block_timeline_option_outside() }}</li>
        <li><code>rows</code> — {{ m.journal_edit_code_block_timeline_option_rows() }}</li>
      </ul>
      <p>{{ m.journal_edit_code_block_timeline_navigation_lead() }}</p>
      <CodeBlockSnippet name="calendar-timeline" body="navigation: true" />
      <TimelineCodeBlock :path="previewPath" :config="timelineNavigationConfig" />
      <p>{{ m.journal_edit_code_block_timeline_mode_lead() }}</p>
      <CodeBlockSnippet name="calendar-timeline" body="mode: month" />
      <p>{{ m.journal_edit_code_block_timeline_modes_lead() }}</p>
      <ul>
        <li v-for="mode in timelineModes" :key="mode">
          <code>{{ mode }}</code>
        </li>
      </ul>
    </section>

    <section class="code-block-reference__section">
      <CodeBlockSnippet name="journals-home" />
      <p>{{ m.journal_edit_code_block_home_description() }}</p>
      <p>{{ m.journal_edit_code_block_home_default() }}</p>
      <HomeCodeBlock :path="previewPath" :config="defaultHomeConfig" />
      <p>{{ m.journal_edit_code_block_home_options_lead() }}</p>
      <ul>
        <li><code>show</code> — {{ m.journal_edit_code_block_home_option_show() }}</li>
        <li><code>separator</code> — {{ m.journal_edit_code_block_home_option_separator() }}</li>
        <li><code>scale</code> — {{ m.journal_edit_code_block_home_option_scale() }}</li>
        <li><code>shelf</code> — {{ m.journal_edit_code_block_home_option_shelf() }}</li>
      </ul>
      <p>{{ m.journal_edit_code_block_home_custom_lead() }}</p>
      <CodeBlockSnippet name="journals-home" :body="customHomeBody" />
      <HomeCodeBlock :path="previewPath" :config="customHomeConfig" />
    </section>

    <section class="code-block-reference__section">
      <CodeBlockSnippet name="journal-notelets" />
      <p>{{ m.journal_edit_code_block_notelets_description() }}</p>
      <p>{{ m.journal_edit_code_block_notelets_default() }}</p>
      <NoteletsCodeBlock :path="previewPath" :config="noteletsConfig" />
    </section>

    <section class="code-block-reference__section">
      <CodeBlockSnippet name="journal-routines" />
      <p>{{ m.journal_edit_code_block_routines_description() }}</p>
      <ul>
        <li><code>layout</code> — {{ m.journal_edit_code_block_routines_option_layout() }}</li>
        <li><code>routines</code> — {{ m.journal_edit_code_block_routines_option_routines() }}</li>
      </ul>
      <RoutineRows
        v-if="routineEntries.length > 0"
        :target="{ journalName, anchor: previewAnchor, path: previewPath }"
        :entries="routineEntries"
        layout="rows"
        readonly
      />
    </section>
  </div>
</template>

<style scoped>
.code-block-reference__hint {
  color: var(--text-accent);
}
.code-block-reference__section {
  padding-bottom: var(--size-4-2);
  margin-bottom: var(--size-4-2);
  border-bottom: var(--modal-border-width) solid var(--modal-border-color);
}
.code-block-reference__section:last-child {
  border-bottom: none;
}
</style>
