import { cloneFnJSON } from "@vueuse/core";
import * as v from "valibot";

import { defaultsFrom, repairValue, type RepairResult } from "@/settings/repair";

import type { BlockInstanceId } from "./config";
import type { BaseIssue, BaseSchema } from "valibot";
import type { Component } from "vue";

export interface ViewBlockProps<TConfig> {
  readonly instanceId: BlockInstanceId;
  readonly config: TConfig;
}

export interface ViewBlockDefinitionInput<TConfig> {
  readonly key: string;
  // Factories rather than values: they resolve paraglide messages, which read the active locale
  // only after JournalPlugin.onload() runs — evaluating them at module-evaluation time would
  // freeze the text in the base locale.
  readonly label: () => string;
  readonly description?: () => string;
  readonly icon?: string;
  readonly schema: BaseSchema<unknown, TConfig, BaseIssue<unknown>>;
  readonly defaultConfig: TConfig;
  readonly component: Component;
  readonly configComponent?: Component;
  readonly cssClass?: string | readonly string[];
  readonly summary?: (config: TConfig) => string | undefined;
  /** Returns the config with every reference to the old journal name replaced; the same config when none match. */
  readonly renameJournal?: (config: TConfig, oldName: string, newName: string) => TConfig;
}

export interface ViewBlockDefinition<TConfig = unknown> extends Omit<
  ViewBlockDefinitionInput<TConfig>,
  "summary" | "renameJournal"
> {
  readonly __brand: "view-block";
  readonly summary?: (config: unknown) => string | undefined;
  readonly renameJournal?: (config: unknown, oldName: string, newName: string) => unknown;
}

export function defineViewBlock<TConfig>(input: ViewBlockDefinitionInput<TConfig>): ViewBlockDefinition<TConfig> {
  const { summary, renameJournal } = input;
  // A stored block config is persisted unparsed — viewBlockInstanceSchema keeps it a bare record —
  // so a summary reading it raw sees whatever a past version wrote: the legacy "current-month"
  // window every vault seeded before 3.5 still holds, or a field the schema would have defaulted.
  // Either matches no variant of a selector message, which then renders as its own key.
  const safeSummary =
    summary &&
    ((config: unknown): string | undefined => {
      const read = readBlockConfig(input, config);
      return read ? summary(read.value) : undefined;
    });
  return {
    ...input,
    summary: safeSummary,
    renameJournal: renameJournal as ViewBlockDefinition["renameJournal"],
    __brand: "view-block",
  };
}

/** Parses a stored block config, repairing each unreadable field rather than rejecting the block. */
export function readBlockConfig<TConfig>(
  definition: Pick<ViewBlockDefinitionInput<TConfig>, "schema" | "defaultConfig">,
  config: unknown,
): RepairResult<TConfig> | undefined {
  const parsed = v.safeParse(definition.schema, config);
  if (parsed.success) return { value: parsed.output, fields: [] };
  if (config === undefined) return undefined;
  // structuredClone throws on a reactive proxy, and a stored config arrives as one.
  return repairValue(definition.schema, cloneFnJSON(config), defaultsFrom(definition.defaultConfig));
}

/**
 * Follows a journal rename in a stored config; undefined when it does not name the journal.
 *
 * Only the fields the rename touched are taken from the parsed config. The rest stay as stored: the
 * user is not looking at this block, so a repair or an unknown field must not be settled for them.
 */
export function renameJournalInConfig<TConfig>(
  definition: Pick<ViewBlockDefinitionInput<TConfig>, "schema" | "defaultConfig" | "renameJournal">,
  stored: Record<string, unknown>,
  oldName: string,
  newName: string,
): Record<string, unknown> | undefined {
  const read = definition.renameJournal && readBlockConfig(definition, stored);
  if (!read) return undefined;
  const before = read.value as Record<string, unknown>;
  const after = definition.renameJournal?.(read.value, oldName, newName) as Record<string, unknown>;
  const touched = Object.entries(after).filter(
    ([field, value]) => JSON.stringify(value) !== JSON.stringify(before[field]),
  );
  return touched.length > 0 ? { ...stored, ...Object.fromEntries(touched) } : undefined;
}
