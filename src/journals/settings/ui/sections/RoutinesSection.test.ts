import userEvent from "@testing-library/user-event";
import { screen, waitFor } from "@testing-library/vue";
import { describe, expect, it, vi } from "vitest";

import { decorationForRoutine } from "@/decorations/routine-decoration";
import { EditDecorationFlow } from "@/decorations/settings/flows/edit-decoration.flow";
import { m } from "@/i18n";
import { Flows } from "@/infrastructure/flows";
import type { VaultPath } from "@/infrastructure/host";
import { AsyncResult } from "@/infrastructure/result";
import { JournalsRepository } from "@/journals";
import { journalsCoreModule } from "@/journals/module";
import type { Routine, RoutineId } from "@/journals/routines/config";
import { fixedJournal } from "@/journals/testing";
import { testContainer, type TestHarness } from "@/testing";

import { DeleteRoutineFlow } from "../../flows/delete-routine.flow";
import { EditRoutineFlow } from "../../flows/edit-routine.flow";
import { journalsSettingsCoreModule } from "../../module";

import RoutinesSection from "./RoutinesSection.vue";

const mood: Routine = {
  id: "r1" as RoutineId,
  name: "Mood",
  frontmatterKey: "mood",
  kind: "rating",
  start: 1,
  end: 5,
  labels: {},
};
const slept: Routine = { id: "r2" as RoutineId, name: "Slept", frontmatterKey: "slept", kind: "check" };

function routinesOf(harness: TestHarness): readonly Routine[] {
  return harness.resolve(JournalsRepository).get("daily").getOrUndefined()?.routines ?? [];
}

async function mountWith(routines: Routine[]): Promise<TestHarness> {
  const harness = await testContainer({
    modules: [journalsCoreModule, journalsSettingsCoreModule],
    data: { journals: { daily: fixedJournal("daily", { type: "day" }, { routines }) } },
  });
  harness.render(RoutinesSection, { props: { journalName: "daily" } });
  return harness;
}

describe("RoutinesSection", () => {
  it("renders one row per routine in config order with its kind and property name", async () => {
    await mountWith([mood, slept]);

    await userEvent.click(screen.getByText(m.journal_routine_section_title()));

    const rows = [...document.querySelectorAll(".routine-row")];
    expect(rows.map((row) => row.querySelector(".routine-row__name")?.textContent)).toEqual(["Mood", "Slept"]);
    expect(rows.map((row) => row.querySelector(".flair")?.textContent)).toEqual([
      m.journal_routine_kind_option({ kind: "rating" }),
      m.journal_routine_kind_option({ kind: "check" }),
    ]);
    expect(rows.map((row) => row.querySelector(".routine-row__property")?.textContent)).toEqual(["mood", "slept"]);
  });

  it("shows an empty state when the journal has no routines", async () => {
    await mountWith([]);

    await userEvent.click(screen.getByText(m.journal_routine_section_title()));

    expect(await screen.findByText(m.journal_routine_section_empty())).toBeTruthy();
  });

  it("invokes the routine flow with no routine id when adding", async () => {
    const harness = await mountWith([]);
    const invoke = vi.spyOn(harness.resolve(Flows), "invoke").mockReturnValue(AsyncResult.ok(undefined));

    await userEvent.click(screen.getByLabelText(m.journal_routine_add()));

    expect(invoke).toHaveBeenCalledWith(EditRoutineFlow, { journalName: "daily" });
  });

  it("invokes the routine flow with the routine id when editing", async () => {
    const harness = await mountWith([mood, slept]);
    const invoke = vi.spyOn(harness.resolve(Flows), "invoke").mockReturnValue(AsyncResult.ok(undefined));
    await userEvent.click(screen.getByText(m.journal_routine_section_title()));

    await userEvent.click(screen.getAllByLabelText(m.journal_routine_edit())[1]);

    expect(invoke).toHaveBeenCalledWith(EditRoutineFlow, { journalName: "daily", routineId: slept.id });
  });

  it("removes the routine at the clicked row and leaves recorded values in notes alone", async () => {
    const harness = await mountWith([mood, slept]);
    const path = "daily/2026-06-01.md" as VaultPath;
    harness.host.putFile(path, "", { journal: "daily", mood: 4 });
    await userEvent.click(screen.getByText(m.journal_routine_section_title()));

    await userEvent.click(screen.getAllByLabelText(m.journal_routine_delete())[0]);

    await waitFor(() => {
      expect(routinesOf(harness).map((r) => r.id)).toEqual([slept.id]);
    });
    expect(harness.host.files.get(path)?.frontmatter).toEqual({ journal: "daily", mood: 4 });
  });

  it("deletes through the flow, which asks when decorations use the routine", async () => {
    const harness = await mountWith([mood, slept]);
    const invoke = vi.spyOn(harness.resolve(Flows), "invoke").mockReturnValue(AsyncResult.ok(undefined));
    await userEvent.click(screen.getByText(m.journal_routine_section_title()));

    await userEvent.click(screen.getAllByLabelText(m.journal_routine_delete())[1]);

    expect(invoke).toHaveBeenCalledWith(DeleteRoutineFlow, { journalName: "daily", routineId: slept.id });
  });

  it("opens a filled-in decoration for the routine on the clicked row", async () => {
    const harness = await mountWith([mood, slept]);
    const invoke = vi.spyOn(harness.resolve(Flows), "invoke").mockReturnValue(AsyncResult.ok(undefined));
    await userEvent.click(screen.getByText(m.journal_routine_section_title()));

    const buttons = screen.getAllByLabelText(m.journal_routine_create_decoration());
    expect(buttons).toHaveLength(2);
    await userEvent.click(buttons[1]);

    expect(invoke).toHaveBeenCalledWith(EditDecorationFlow, {
      owner: { kind: "journal", journalName: "daily" },
      draft: decorationForRoutine(slept),
    });
  });
});
