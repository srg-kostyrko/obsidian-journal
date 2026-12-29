import { beforeEach, describe, expect, it } from "vitest";

import type { AnchorString } from "@/calendar";
import { installTestCalendar } from "@/calendar/testing";
import type { VaultPath } from "@/infrastructure/host";
import { testContainer } from "@/testing";

import { JournalsIndex } from "../journals-index";
import { journalsCoreModule } from "../module";
import { customJournal, fixedJournal } from "../testing";

import { RoutineCadenceService } from "./cadence-service";
import { buildCheck, buildNumber, buildRating } from "./testing";

import type { JournalConfig } from "../config";

const WEDNESDAY = "2026-08-05";
const threeAWeek = buildCheck({ cadence: { type: "times", per: "week", times: 3 } });
const tenAMonth = buildCheck({ cadence: { type: "times", per: "month", times: 10 } });

const pathOf = (day: string): VaultPath => `Daily/${day}.md` as VaultPath;
const target = (day: string) => ({ journalName: "Daily", anchor: day as AnchorString });

/** Each day's note holds the given value under `gym`; `null` is a note without it. */
async function setup(days: Record<string, unknown>, journal: JournalConfig = fixedJournal("Daily", { type: "day" })) {
  const harness = await testContainer({ modules: [journalsCoreModule], data: { journals: { Daily: journal } } });
  for (const [day, gym] of Object.entries(days)) {
    harness.host.putFile(pathOf(day), "", gym === null ? {} : { gym });
    harness.resolve(JournalsIndex).register({ ...target(day), path: pathOf(day) });
  }
  return { harness, service: harness.resolve(RoutineCadenceService) };
}

describe("RoutineCadenceService", () => {
  beforeEach(() => {
    installTestCalendar({ dow: 1, doy: 4 });
  });

  it("counts the days of the target's week", async () => {
    const { service } = await setup({
      "2026-08-02": "done",
      "2026-08-03": "done",
      "2026-08-04": "missed",
      "2026-08-05": "done",
      "2026-08-10": "done",
    });

    expect(service.verdictFor(target(WEDNESDAY), threeAWeek)).toMatchObject({ period: "week", done: 2, target: 3 });
  });

  it("counts the days of the target's month", async () => {
    const { service } = await setup({
      "2026-07-31": "done",
      "2026-08-01": "done",
      "2026-08-31": "done",
      "2026-09-01": "done",
    });

    expect(service.verdictFor(target(WEDNESDAY), tenAMonth)).toMatchObject({ period: "month", done: 2, target: 10 });
  });

  it("judges only the due weekdays", async () => {
    const { service } = await setup({ "2026-08-03": "done", "2026-08-04": "done", "2026-08-05": "skipped" });
    const monWedFri = buildCheck({ cadence: { type: "weekdays", weekdays: [1, 3, 5] } });

    expect(service.verdictFor(target(WEDNESDAY), monWedFri)).toMatchObject({ done: 1, target: 2 });
  });

  it("reads the target's own day from the path it names", async () => {
    const { harness, service } = await setup({});
    const path = "Elsewhere/note.md" as VaultPath;
    harness.host.putFile(path, "", { gym: "done" });

    expect(service.verdictFor({ ...target(WEDNESDAY), path }, threeAWeek)).toMatchObject({ done: 1 });
  });

  it("does not hold days before the timeline start against the goal", async () => {
    const journal = fixedJournal(
      "Daily",
      { type: "day" },
      { timeline: { start: "2026-08-08" as AnchorString, end: { kind: "never" } } },
    );
    const { service } = await setup({}, journal);

    expect(service.verdictFor(target("2026-08-08"), threeAWeek)).toMatchObject({ done: 0, target: 2 });
  });

  it("does not hold days after the timeline end against the goal", async () => {
    const journal = fixedJournal(
      "Daily",
      { type: "day" },
      { timeline: { start: "" as AnchorString, end: { kind: "date", date: "2026-08-04" as AnchorString } } },
    );
    const { service } = await setup({}, journal);

    expect(service.verdictFor(target("2026-08-04"), threeAWeek)).toMatchObject({ done: 0, target: 2 });
  });

  it("counts an unreadable value and an unrecorded day as not done", async () => {
    const { service } = await setup({ "2026-08-03": true, "2026-08-04": null });

    expect(service.verdictFor(target(WEDNESDAY), threeAWeek)).toMatchObject({ done: 0, target: 3 });
  });

  it.each([
    ["weekly", fixedJournal("Daily", { type: "week" })],
    ["monthly", fixedJournal("Daily", { type: "month" })],
    ["custom", customJournal("Daily", "day", 3, "2026-08-01")],
  ])("gives no verdict on a %s journal", async (_kind, journal) => {
    const { service } = await setup({ "2026-08-03": "done" }, journal);

    expect(service.verdictFor(target("2026-08-03"), threeAWeek)).toBeUndefined();
  });

  it.each([buildCheck(), buildRating(), buildNumber()])(
    "gives no verdict on a $kind without a cadence",
    async (routine) => {
      const { service } = await setup({ "2026-08-03": "done" });

      expect(service.verdictFor(target(WEDNESDAY), routine)).toBeUndefined();
    },
  );

  it("watches every note of the periods the cadences cover", async () => {
    const { service } = await setup({ "2026-08-02": "done", "2026-08-03": "done", "2026-08-05": null });

    expect([...service.notesFor(target(WEDNESDAY), [threeAWeek, buildRating()])].toSorted()).toEqual([
      pathOf("2026-08-03"),
      pathOf(WEDNESDAY),
    ]);
  });

  it("watches only the target's note when no routine has a cadence", async () => {
    const { service } = await setup({ "2026-08-03": "done", "2026-08-05": null });

    expect([...service.notesFor(target(WEDNESDAY), [buildCheck()])]).toEqual([pathOf(WEDNESDAY)]);
  });

  it.each([
    ["the routine's cadence", { type: "day" }, "gym-id", threeAWeek.cadence],
    ["nothing for an unknown routine", { type: "day" }, "gone", undefined],
    ["nothing outside a daily journal", { type: "week" }, "gym-id", undefined],
  ] as const)("looks up %s by id", async (_label, write, routineId, expected) => {
    const { service } = await setup({}, fixedJournal("Daily", write, { routines: [threeAWeek] }));

    expect(service.lookupFor("Daily")(routineId)).toEqual(expected);
  });
});
