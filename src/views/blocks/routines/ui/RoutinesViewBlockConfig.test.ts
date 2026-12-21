import { fireEvent, screen } from "@testing-library/vue";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { m } from "@/i18n";
import { journalsCoreModule } from "@/journals/module";
import type { Routine, RoutineId } from "@/journals/routines/config";
import { fixedJournal } from "@/journals/testing";
import { testContainer } from "@/testing";

import RoutinesViewBlockConfig from "./RoutinesViewBlockConfig.vue";

import type { RoutinesViewBlockConfig as Config } from "../routines-view-block";

const mood: Routine = { id: "r_mood" as RoutineId, name: "Mood", frontmatterKey: "mood", kind: "check" };
const review: Routine = { id: "r_review" as RoutineId, name: "Review", frontmatterKey: "review", kind: "check" };

const daily = fixedJournal("Daily", { type: "day" }, { routines: [mood] });
const weekly = fixedJournal("Weekly", { type: "week" }, { routines: [review] });

async function mount(config: Config, journals?: Record<string, ReturnType<typeof fixedJournal>>) {
  const onChange = vi.fn();
  const harness = await testContainer({
    modules: [journalsCoreModule],
    data: { journals: journals ?? { Daily: daily, Weekly: weekly } },
  });
  harness.render(RoutinesViewBlockConfig, { props: { config, onChange } });
  return { onChange };
}

describe("RoutinesViewBlockConfig", () => {
  beforeAll(async () => {
    const { initLocale } = await import("@/i18n");
    initLocale("en");
  });

  it("reports a changed layout", async () => {
    const { onChange } = await mount({ layout: "rows" });
    await fireEvent.update(screen.getByRole("combobox"), "inline");
    expect(onChange).toHaveBeenCalledWith({ layout: "inline" });
  });

  it("labels each routine option with its journal", async () => {
    await mount({ layout: "rows" });
    expect(screen.getByText("Mood · Daily")).toBeTruthy();
    expect(screen.getByText("Review · Weekly")).toBeTruthy();
  });

  it("stores the id of a picked routine", async () => {
    const { onChange } = await mount({ layout: "rows" });
    await fireEvent.click(screen.getByText("Mood · Daily"));
    expect(onChange).toHaveBeenCalledWith({ layout: "rows", routines: ["r_mood"] });
  });

  it("offers only the routines of the picked journals", async () => {
    await mount({ layout: "rows", journals: ["Daily"] });
    expect(screen.getByText("Mood · Daily")).toBeTruthy();
    expect(screen.queryByText("Review · Weekly")).toBeNull();
  });

  it("drops the routine ids the narrowed journals no longer offer", async () => {
    const { onChange } = await mount({ layout: "rows", routines: ["r_mood", "r_review"] });
    await fireEvent.click(screen.getByText("Weekly"));
    expect(onChange).toHaveBeenCalledWith({ layout: "rows", journals: ["Weekly"], routines: ["r_review"] });
  });

  it("stores an emptied routine list as undefined", async () => {
    const { onChange } = await mount({ layout: "rows", routines: ["r_mood"] });
    await fireEvent.click(screen.getByText("Mood · Daily"));
    expect(onChange).toHaveBeenCalledWith({ layout: "rows", routines: undefined });
  });

  it("stores undefined when narrowing leaves no routine selected", async () => {
    const { onChange } = await mount({ layout: "rows", routines: ["r_mood"] });
    await fireEvent.click(screen.getByText("Weekly"));
    expect(onChange).toHaveBeenCalledWith({ layout: "rows", journals: ["Weekly"], routines: undefined });
  });

  it("clears a stale journal entry on any change", async () => {
    const { onChange } = await mount({ layout: "rows", journals: ["Gone"] });
    await fireEvent.update(screen.getByRole("combobox"), "inline");
    expect(onChange).toHaveBeenCalledWith({ layout: "inline", journals: undefined });
  });

  it("keeps the live journals while clearing a stale one", async () => {
    const { onChange } = await mount({ layout: "rows", journals: ["Gone", "Daily"] });
    await fireEvent.update(screen.getByRole("combobox"), "inline");
    expect(onChange).toHaveBeenCalledWith({ layout: "inline", journals: ["Daily"] });
  });

  it("drops a dangling routine id after a layout change", async () => {
    const { onChange } = await mount({ layout: "rows", routines: ["r_gone", "r_mood"] });
    await fireEvent.update(screen.getByRole("combobox"), "inline");
    expect(onChange).toHaveBeenCalledWith({ layout: "inline", routines: ["r_mood"] });
  });

  it("drops a dangling routine id after toggling a routine", async () => {
    const { onChange } = await mount({ layout: "rows", routines: ["r_gone", "r_mood"] });
    await fireEvent.click(screen.getByText("Review · Weekly"));
    expect(onChange).toHaveBeenCalledWith({ layout: "rows", routines: ["r_mood", "r_review"] });
  });

  it("says so when no journal has a routine", async () => {
    await mount({ layout: "rows" }, { Daily: fixedJournal("Daily", { type: "day" }) });
    expect(screen.getByText(m.view_block_routines_config_empty())).toBeTruthy();
    expect(screen.queryByText(m.view_block_notelets_journals_label())).toBeNull();
  });
});
