import type { Routine } from "./config";

/** Adds the routine, or replaces the one with its id, keeping track of the property names each one had. */
export function withRoutine(routines: readonly Routine[], routine: Routine): Routine[] {
  const claimed = routine.frontmatterKey;
  const stored = routines.find((existing) => existing.id === routine.id);
  const former = stored === undefined ? [] : [...(stored.formerKeys ?? []), stored.frontmatterKey];
  const saved = withFormerKeys(routine, former, claimed);
  const others = (existing: Routine) => withFormerKeys(existing, existing.formerKeys ?? [], claimed);
  return stored === undefined
    ? [...routines.map((existing) => others(existing)), saved]
    : routines.map((existing) => (existing.id === routine.id ? saved : others(existing)));
}

// A name leads to one routine only, so whichever claims it now takes it from every list.
function withFormerKeys(routine: Routine, keys: readonly string[], claimed: string): Routine {
  const { formerKeys: _replaced, ...rest } = routine;
  const formerKeys = [...new Set(keys)].filter((key) => key !== claimed);
  return formerKeys.length === 0 ? rest : { ...rest, formerKeys };
}
