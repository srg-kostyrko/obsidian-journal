import { describe, expect, it } from "vitest";

import type { Routine, RoutineId } from "@/journals/routines/config";

import { routineGroups } from "./routine-groups";

const check = (id: string): Routine => ({
  id: id as RoutineId,
  name: id,
  frontmatterKey: id,
  kind: "check",
});

const daily = { name: "Daily", routines: [check("a"), check("b")] };
const weekly = { name: "Weekly", routines: [check("c")] };

describe("routineGroups", () => {
  it("keeps every routine when no ids are given", () => {
    const groups = routineGroups([daily, weekly], undefined);
    expect(groups.map((g) => [g.journalName, g.routines.map((r) => r.id)])).toEqual([
      ["Daily", ["a", "b"]],
      ["Weekly", ["c"]],
    ]);
  });

  it("treats an empty id list as every routine", () => {
    expect(routineGroups([daily, weekly], [])).toHaveLength(2);
  });

  it("keeps settings order whatever the order of the listed ids", () => {
    const groups = routineGroups([daily], ["b", "a"]);
    expect(groups[0]?.routines.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("ignores a dangling id", () => {
    const groups = routineGroups([daily], ["gone", "b"]);
    expect(groups[0]?.routines.map((r) => r.id)).toEqual(["b"]);
  });

  it("drops a journal none of whose routines are listed", () => {
    expect(routineGroups([daily, weekly], ["c"]).map((g) => g.journalName)).toEqual(["Weekly"]);
  });

  it("drops a journal with no routines", () => {
    expect(routineGroups([{ name: "Empty", routines: [] }, daily], undefined).map((g) => g.journalName)).toEqual([
      "Daily",
    ]);
  });
});
