import type { Module } from "@/infrastructure/di";
import type { Migration } from "@/settings";
import { MigrationToken, SliceDefinitionToken } from "@/settings";

import { DataMigrationService } from "./data-migration-service";
import { pendingNoteMigrationSlice } from "./pending-note-migration";
import { v1ToV2Migration } from "./v1-to-v2";
import { v2ToV3Migration } from "./v2-to-v3";
import { v3ToV4Migration } from "./v3-to-v4";
import { v4ToV5Migration } from "./v4-to-v5";
import { v5ToV6Migration } from "./v5-to-v6";
import { v6ToV7Migration } from "./v6-to-v7";
import { v7ToV8Migration } from "./v7-to-v8";
import { v8ToV9Migration } from "./v8-to-v9";
import { v9ToV10Migration } from "./v9-to-v10";

export const legacyMigrations: readonly Migration[] = [
  v1ToV2Migration,
  v2ToV3Migration,
  v3ToV4Migration,
  v4ToV5Migration,
  v5ToV6Migration,
  v6ToV7Migration,
  v7ToV8Migration,
  v8ToV9Migration,
  v9ToV10Migration,
];

export const legacyMigrationsModule: Module = {
  register(c) {
    for (const migration of legacyMigrations) c.register(MigrationToken).useValue(migration);
    c.register(SliceDefinitionToken).useValue(pendingNoteMigrationSlice);
    c.register(DataMigrationService).useClass(DataMigrationService);
  },
};
