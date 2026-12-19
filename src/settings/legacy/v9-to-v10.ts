import type { Migration } from "@/settings";

// Changes nothing. A journal may now hold routines, which a version-9 plugin rejects and drops;
// the bump makes that plugin refuse to save over the file instead of writing it back without them.
export const v9ToV10Migration: Migration = {
  fromVersion: 9,
  toVersion: 10,
  migrate(raw) {
    return raw;
  },
};
