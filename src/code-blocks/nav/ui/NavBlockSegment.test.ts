import { fireEvent, screen } from "@testing-library/vue";
import { __testing } from "obsidian";
import { beforeEach, describe, expect, it } from "vitest";

import { anchor } from "@/calendar/testing";
import { journalsCoreModule } from "@/journals/module";
import type { Routine, RoutineId } from "@/journals/routines/config";
import { buildNavSegment, fixedJournal } from "@/journals/testing";
import { shelvesCoreModule } from "@/shelves/module";
import { testContainer } from "@/testing";

import NavBlockSegment from "./NavBlockSegment.vue";

const mood: Routine = { id: "r_mood" as RoutineId, name: "Mood", frontmatterKey: "mood", kind: "check" };

describe("NavBlockSegment", () => {
  beforeEach(() => __testing.reset());

  it.each([
    { editable: true, menus: 0 },
    { editable: false, menus: 1 },
  ])("opens $menus menus on right-click when editable is $editable", async ({ editable, menus }) => {
    const journal = fixedJournal("daily", { type: "day" }, { routines: [mood] });
    const harness = await testContainer({
      modules: [journalsCoreModule, shelvesCoreModule],
      data: { journals: { daily: journal }, shelves: {} },
    });
    const segment = buildNavSegment({ template: "seg", link: "self" });
    harness.render(NavBlockSegment, {
      props: { journal, segment, refDate: anchor("2026-05-27"), editable },
    });

    await fireEvent.contextMenu(screen.getByText("seg"));

    expect(__testing.openMenus).toHaveLength(menus);
  });
});
