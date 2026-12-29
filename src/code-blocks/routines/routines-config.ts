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

// An unmatched name stays in the list as an unknown entry, so a typo or a deleted routine shows
// instead of being silently skipped.
export function resolveRoutineEntries(routines: readonly Routine[], keys: readonly string[]): RoutineRowEntry[] {
  if (keys.length === 0) return routines.map((routine) => ({ kind: "routine", routine }));
  const byKey = new Map([
    ...routines.flatMap((routine) => (routine.formerKeys ?? []).map((key) => [key, routine] as const)),
    ...routines.map((routine) => [routine.frontmatterKey, routine] as const),
  ]);
  const matches = new Map(keys.map((key) => [byKey.get(key) ?? key, key]));
  return [...matches].map(([match, key]) =>
    typeof match === "string" ? { kind: "unknown", key } : { kind: "routine", routine: match },
  );
}
