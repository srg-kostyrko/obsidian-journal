import type { RepairResult } from "@/settings/repair";

import { readBlockConfig } from "./define-view-block";

import type { BlockInstanceId } from "./config";
import type { BaseIssue, BaseSchema } from "valibot";
import type { Component } from "vue";

export interface ToolbarItemProps<TConfig> {
  readonly instanceId: BlockInstanceId;
  readonly config: TConfig;
}

export interface ToolbarItemPreset<TConfig> {
  // Factories rather than values: they resolve paraglide messages, which read the active locale
  // only after JournalPlugin.onload() runs — evaluating them at module-evaluation time would
  // freeze the text in the base locale.
  readonly label: () => string;
  readonly description?: () => string;
  readonly defaultConfig: () => TConfig;
}

export interface ToolbarItemDefinitionInput<TConfig> {
  readonly key: string;
  // See ToolbarItemPreset for why these are factories, not values.
  readonly label: () => string;
  readonly description?: () => string;
  readonly icon?: string;
  readonly schema: BaseSchema<unknown, TConfig, BaseIssue<unknown>>;
  readonly defaultConfig: () => TConfig;
  readonly component: Component;
  readonly configComponent?: Component;
  readonly presets?: readonly ToolbarItemPreset<TConfig>[];
  // A config-specific name for this instance (e.g. "Today" vs "Pick a date" for a button), used
  // where the generic label is too coarse — such as the edit modal title.
  readonly summary?: (config: TConfig) => string | undefined;
  /** Returns the config with every reference to the old journal name replaced; the same config when none match. */
  readonly renameJournal?: (config: TConfig, oldName: string, newName: string) => TConfig;
}

export interface ToolbarItemDefinition<TConfig = unknown> extends Omit<
  ToolbarItemDefinitionInput<TConfig>,
  "summary" | "renameJournal"
> {
  readonly __brand: "toolbar-item";
  readonly summary?: (config: unknown) => string | undefined;
  readonly renameJournal?: (config: unknown, oldName: string, newName: string) => unknown;
}

export function defineToolbarItem<TConfig>(input: ToolbarItemDefinitionInput<TConfig>): ToolbarItemDefinition<TConfig> {
  return { ...input, __brand: "toolbar-item" } as ToolbarItemDefinition<TConfig>;
}

/** Parses a stored toolbar item config, repairing each unreadable field rather than rejecting the item. */
export function readToolbarItemConfig(
  definition: Pick<ToolbarItemDefinition, "schema" | "defaultConfig">,
  config: unknown,
): RepairResult<unknown> | undefined {
  return readBlockConfig({ schema: definition.schema, defaultConfig: definition.defaultConfig() }, config);
}
