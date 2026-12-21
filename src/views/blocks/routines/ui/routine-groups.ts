import type { Routine } from "@/journals/routines/config";

export interface RoutineGroup {
  journalName: string;
  routines: Routine[];
}

// An empty id list means every routine, as an empty list does for the other view-block filters.
export function routineGroups(
  journals: readonly { name: string; routines: readonly Routine[] }[],
  routineIds: readonly string[] | undefined,
): RoutineGroup[] {
  const everything = routineIds === undefined || routineIds.length === 0;
  return journals
    .map((journal) => ({
      journalName: journal.name,
      routines: journal.routines.filter((routine) => everything || routineIds.includes(routine.id)),
    }))
    .filter((group) => group.routines.length > 0);
}
