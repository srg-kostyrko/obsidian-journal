import type { Routine } from "@/journals/routines/config";

export interface RoutineGroup {
  journalName: string;
  routines: Routine[];
}

// Routine ids are scoped to their journal, so a clone's copied routines share ids with the original;
// a routine is therefore picked by journal and id together. An empty list means every routine, as
// an empty list does for the other view-block filters.
export function routineGroups(
  journals: readonly { name: string; routines: readonly Routine[] }[],
  references: readonly { journal: string; id: string }[] | undefined,
): RoutineGroup[] {
  const everything = references === undefined || references.length === 0;
  return journals
    .map((journal) => ({
      journalName: journal.name,
      routines: journal.routines.filter(
        (routine) => everything || references.some((ref) => ref.journal === journal.name && ref.id === routine.id),
      ),
    }))
    .filter((group) => group.routines.length > 0);
}
