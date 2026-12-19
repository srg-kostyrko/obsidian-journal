import type { Routine } from "../config";

// Lives outside RoutineRows.vue because type-aware lint cannot resolve a type exported from a
// .vue script block, so every consumer of it reads as `any`.
export type RoutineRowEntry = { kind: "routine"; routine: Routine } | { kind: "unknown"; key: string };
