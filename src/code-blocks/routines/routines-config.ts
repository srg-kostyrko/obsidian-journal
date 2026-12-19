import * as v from "valibot";

import type { Routine } from "@/journals/routines/config";
import type { RoutineRowEntry } from "@/journals/routines/ui/row-entry";

import { asFenceStringList, asRecord } from "../fence-record";

const routinesEntries = {
  layout: v.optional(v.fallback(v.picklist(["rows", "inline"]), "rows"), "rows"),
  routines: v.optional(v.pipe(v.unknown(), v.transform(asFenceStringList)), () => [] as string[]),
};

export const routinesBlockSchema = v.pipe(v.unknown(), v.transform(asRecord), v.object(routinesEntries));

// Derived from the entries so the two can never drift: the block reports any other key as
// unrecognized rather than ignoring it and rendering a plausible-looking default.
export const routinesBlockKeys = Object.keys(routinesEntries);

export type RoutinesFenceConfig = v.InferOutput<typeof routinesBlockSchema>;

// A stale name stays in the list as an unknown entry: #645 lists fences naming a renamed key
// rather than rewriting them, so silently skipping one would hide the very thing it reports.
export function resolveRoutineEntries(routines: readonly Routine[], keys: readonly string[]): RoutineRowEntry[] {
  if (keys.length === 0) return routines.map((routine) => ({ kind: "routine", routine }));
  const byKey = new Map(routines.map((routine) => [routine.frontmatterKey, routine]));
  return [...new Set(keys)].map((key) => {
    const routine = byKey.get(key);
    return routine === undefined ? { kind: "unknown", key } : { kind: "routine", routine };
  });
}
