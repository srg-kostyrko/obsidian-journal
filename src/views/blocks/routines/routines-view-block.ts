import * as v from "valibot";

import { m } from "@/i18n";
import { climb } from "@/settings/repair";
import { icons } from "@/ui/icons";

import { defineViewBlock } from "../../define-view-block";
import { renameJournalsFilter } from "../rename-journals-filter";

import RoutinesViewBlock from "./ui/RoutinesViewBlock.vue";
import RoutinesViewBlockConfig from "./ui/RoutinesViewBlockConfig.vue";

const schema = v.object({
  layout: v.optional(v.picklist(["rows", "inline"]), "rows"),
  journals: v.pipe(
    v.optional(v.array(v.pipe(v.string(), v.minLength(1)))),
    climb("an empty journal list means every journal"),
  ),
  routines: v.pipe(
    v.optional(
      v.array(v.object({ journal: v.pipe(v.string(), v.minLength(1)), id: v.pipe(v.string(), v.minLength(1)) })),
    ),
    climb("an empty routine list means every routine"),
  ),
});

export interface RoutineRef {
  journal: string;
  id: string;
}
export type RoutinesViewBlockConfig = v.InferOutput<typeof schema>;
export type RoutinesViewBlockConfigChange = (config: RoutinesViewBlockConfig) => void;

export const routinesViewBlock = defineViewBlock<RoutinesViewBlockConfig>({
  key: "routines",
  label: () => m.view_block_routines_label(),
  description: () => m.view_block_routines_description(),
  icon: icons.entity.routine,
  schema,
  defaultConfig: { layout: "rows" },
  component: RoutinesViewBlock,
  configComponent: RoutinesViewBlockConfig,
  renameJournal: (config, oldName, newName) => {
    const renamed = renameJournalsFilter(config, oldName, newName);
    if (renamed.routines === undefined) return renamed;
    return {
      ...renamed,
      routines: renamed.routines.map((ref) => (ref.journal === oldName ? { ...ref, journal: newName } : ref)),
    };
  },
  summary: (config) => {
    const parts: string[] = [m.view_block_routines_layout_selected({ layout: config.layout })];
    if (config.journals !== undefined)
      parts.push(m.view_block_summary_journal_count({ count: config.journals.length }));
    if (config.routines !== undefined)
      parts.push(m.view_block_routines_routine_count({ count: config.routines.length }));
    return parts.join(" · ");
  },
});
