import { describe, expect, it } from "vitest";

import { SettingsTooNewError } from "../errors";
import { runMigrations } from "../migrations";
import { CURRENT_VERSION } from "../version";

import { legacyMigrations } from "./module";
import { v9ToV10Migration } from "./v9-to-v10";

const routine = { id: "r_mood", name: "Mood", frontmatterKey: "mood", kind: "rating", start: 1, end: 5, labels: {} };

describe("v9ToV10Migration", () => {
  it("targets version 9 -> 10", () => {
    expect(v9ToV10Migration.fromVersion).toBe(9);
    expect(v9ToV10Migration.toVersion).toBe(10);
  });

  it("leaves the stored settings unchanged", () => {
    const raw = { version: 9, journals: { daily: { prompts: [] } }, calendar: { decorations: [] } };
    const before = structuredClone(raw);

    expect(v9ToV10Migration.migrate(raw)).toEqual(before);
  });

  it("migrates a version-9 root to version 10 with nothing else changed", () => {
    const raw = { version: 9, journals: { daily: { prompts: [] } }, calendar: { decorations: [] } };

    const result = runMigrations(structuredClone(raw), legacyMigrations, CURRENT_VERSION);

    expect(CURRENT_VERSION).toBe(10);
    expect(result.isOk() ? result.value : undefined).toEqual({ ...raw, version: 10 });
  });

  it("makes a version-9 reader refuse a version-10 file instead of loading and saving over it", () => {
    const result = runMigrations(
      { version: 10, journals: { daily: { routines: [routine] } } },
      legacyMigrations.filter((migration) => migration !== v9ToV10Migration),
      9,
    );

    expect(result.isErr() ? result.error : undefined).toBeInstanceOf(SettingsTooNewError);
  });
});
