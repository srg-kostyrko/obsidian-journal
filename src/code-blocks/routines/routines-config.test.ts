import * as v from "valibot";
import { describe, expect, it } from "vitest";

import type { Routine, RoutineId } from "@/journals/routines/config";

import { routinesCodeBlock } from "./routines-block";
import { resolveRoutineEntries, routinesBlockKeys, routinesBlockSchema } from "./routines-config";

const routine = (key: string): Routine => ({
  id: `r_${key}` as RoutineId,
  name: key.toUpperCase(),
  frontmatterKey: key,
  kind: "check",
});

const keysOf = (entries: ReturnType<typeof resolveRoutineEntries>): string[] =>
  entries.map((entry) => (entry.kind === "routine" ? entry.routine.frontmatterKey : `?${entry.key}`));

describe("routinesBlockSchema", () => {
  it("defaults to rows and every routine", () => {
    expect(v.parse(routinesBlockSchema, {})).toEqual({ layout: "rows", routines: [] });
  });

  it("keeps the inline layout", () => {
    expect(v.parse(routinesBlockSchema, { layout: "inline" }).layout).toBe("inline");
  });

  it("degrades an unknown layout to rows", () => {
    expect(v.parse(routinesBlockSchema, { layout: "grid" }).layout).toBe("rows");
  });

  it("lifts a single property name into a list", () => {
    expect(v.parse(routinesBlockSchema, { routines: "mood" }).routines).toEqual(["mood"]);
  });

  it("coerces a YAML-typed scalar to its string form", () => {
    expect(v.parse(routinesBlockSchema, { routines: ["mood", 2024] }).routines).toEqual(["mood", "2024"]);
  });

  it("degrades a non-mapping body to defaults", () => {
    expect(v.parse(routinesBlockSchema, "layout:inline")).toEqual({ layout: "rows", routines: [] });
  });

  it("reports its own keys and registers the journal-routines key", () => {
    expect(routinesBlockKeys).toEqual(["layout", "routines"]);
    expect(routinesCodeBlock.keys).toEqual(["journal-routines"]);
    expect(routinesCodeBlock.cssClass).toEqual(["journal-routines-code-block"]);
  });
});

describe("resolveRoutineEntries", () => {
  const all = [routine("mood"), routine("sleep"), routine("water")];

  it("lists every routine in settings order when no key is named", () => {
    expect(keysOf(resolveRoutineEntries(all, []))).toEqual(["mood", "sleep", "water"]);
  });

  it("follows the fence's order", () => {
    expect(keysOf(resolveRoutineEntries(all, ["water", "mood"]))).toEqual(["water", "mood"]);
  });

  it("shows a key listed twice once, at its first position", () => {
    expect(keysOf(resolveRoutineEntries(all, ["sleep", "mood", "sleep"]))).toEqual(["sleep", "mood"]);
  });

  it("keeps an unmatched key in place as unknown", () => {
    expect(keysOf(resolveRoutineEntries(all, ["mood", "gone", "water"]))).toEqual(["mood", "?gone", "water"]);
  });

  it("shows an unknown key once", () => {
    expect(keysOf(resolveRoutineEntries(all, ["gone", "gone"]))).toEqual(["?gone"]);
  });

  describe("with a renamed routine", () => {
    const renamed: Routine = { ...routine("feeling"), formerKeys: ["mood"] };

    it("finds it by its former name", () => {
      expect(keysOf(resolveRoutineEntries([renamed], ["mood"]))).toEqual(["feeling"]);
    });

    it("shows it once when both its names are listed, at the first position", () => {
      expect(keysOf(resolveRoutineEntries([renamed, routine("sleep")], ["mood", "sleep", "feeling"]))).toEqual([
        "feeling",
        "sleep",
      ]);
    });

    it("prefers the routine currently using a name over one that used to", () => {
      expect(keysOf(resolveRoutineEntries([renamed, routine("mood")], ["mood"]))).toEqual(["mood"]);
    });
  });
});
