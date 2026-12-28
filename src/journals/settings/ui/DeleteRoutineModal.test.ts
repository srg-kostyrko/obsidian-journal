import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/vue";
import { describe, expect, it } from "vitest";

import type { JournalDecoration } from "@/decorations/config";
import { buildCondition, buildDecoration, buildStyle } from "@/decorations/testing";
import { m } from "@/i18n";
import { journalsCoreModule } from "@/journals/module";
import { buildRating } from "@/journals/routines/testing";
import { fixedJournal } from "@/journals/testing";
import { testContainer } from "@/testing";

import DeleteRoutineModal from "./DeleteRoutineModal.vue";
import { deleteRoutineModal } from "./modals";

const mood = buildRating();
const styles = [buildStyle("background")];
const recorded = buildCondition("routine", { routineId: mood.id });
const recordedText = m.decoration_condition_routine_describe({ condition: "recorded", name: "Mood", value: "" });

async function mount(decorations: JournalDecoration[]) {
  const harness = await testContainer({
    modules: [journalsCoreModule],
    data: { journals: { daily: fixedJournal("daily", { type: "day" }, { routines: [mood], decorations }) } },
  });
  return harness.renderModal(DeleteRoutineModal, {
    props: { journalName: "daily", routineId: mood.id, routineName: "Mood" },
  });
}

describe("DeleteRoutineModal", () => {
  it("names the routine in the title", () => {
    expect(deleteRoutineModal.title({ journalName: "daily", routineId: mood.id, routineName: "Mood" })).toBe(
      m.journal_routine_delete_modal_title({ name: "Mood" }),
    );
  });

  it("lists what will be removed by name, or by its conditions when it has none", async () => {
    await mount([
      buildDecoration({ name: "Good days", conditions: [recorded], styles }),
      buildDecoration({ conditions: [recorded], styles }),
      buildDecoration({ name: "Kept", conditions: [buildCondition("has-note")], styles }),
    ]);

    expect(screen.getByText(m.journal_routine_delete_removes_decorations({ count: 2 }))).toBeTruthy();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent?.trim())).toEqual([
      "Good days",
      recordedText,
    ]);
    expect(screen.queryByText(m.journal_routine_delete_alters_decorations({ count: 1 }))).toBeNull();
  });

  it("says how many decorations stay without the routine", async () => {
    await mount([buildDecoration({ mode: "or", conditions: [recorded, buildCondition("has-note")], styles })]);

    expect(screen.getByText(m.journal_routine_delete_alters_decorations({ count: 1 }))).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("confirms on Delete and cancels on Cancel", async () => {
    const { submit, cancel } = await mount([buildDecoration({ conditions: [recorded], styles })]);

    await userEvent.click(screen.getByText(m.common_action_cancel()));
    expect(cancel).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByText(m.common_action_delete()));

    expect(submit).toHaveBeenCalledWith({ confirmed: true });
  });
});
