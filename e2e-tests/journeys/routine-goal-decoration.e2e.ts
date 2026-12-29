import { $, browser, expect } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";
import { waitForSettings } from "../support/plugin-data.js";
import {
  clickDialogButton,
  clickIcon,
  closeSettings,
  expandSection,
  openSettings,
  selectModalDropdownByLabel,
  submitOverlaidModal,
  waitForDialogClosed,
  waitForModalOpen,
} from "../support/settings.js";
import { seedNote, waitForFrontmatter } from "../support/vault.js";
import { waitForState } from "../support/wait.js";

import { dayAnchor, note } from "./decorations.js";
import { MONTH_VIEW, openCalendarView } from "./view.js";

// A week number follows the notes of the days beside it, which no weekly note answers for; only a real
// vault shows a day's file being parsed and the week's own cell following it.

// Tuesday to Thursday of the month's second week: one week whichever day it starts on.
const tuesday = [8, 9, 10, 11, 12, 13, 14].find((day) => new Date(`${dayAnchor(day)}T12:00:00`).getDay() === 2) ?? 8;
const [first, second, third] = [0, 1, 2].map((offset) => dayAnchor(tuesday + offset));

async function recordDone(anchor: string): Promise<void> {
  const path = `day/${anchor}.md`;
  await seedNote(path, note("daily", anchor, "", ["gym: done"]));
  await waitForFrontmatter(path, (fm) => fm.gym === "done", `waited for ${path} to parse gym`);
}

function weekNumber(): Promise<{ label: string; dots: string[] } | null> {
  return browser.execute(
    (root: string, day: string) => {
      const row = document.querySelector(`${root} [data-anchor="${CSS.escape(day)}"]`)?.closest('[role="row"]');
      const cell = row?.querySelector('[data-kind="week"]');
      if (!cell) return null;
      return {
        label: cell.getAttribute("aria-label") ?? "",
        dots: [...cell.querySelectorAll(".shape-decoration")].map((dot) => getComputedStyle(dot).backgroundColor),
      };
    },
    MONTH_VIEW,
    first,
  );
}

const count = (done: number): string => m.decoration_goal_count({ name: "Gym", done: String(done), target: "3" });

async function decorateGoal(goal: "met" | "partly-met", color: string, saved: number): Promise<void> {
  await $(".routine-row*=Gym").$(`[aria-label="${m.journal_routine_create_decoration()}"]`).click();
  await waitForModalOpen();
  await selectModalDropdownByLabel(m.decoration_condition_op_label(), goal);
  await selectModalDropdownByLabel(m.ui_color_theme_variable_label(), color);
  await clickDialogButton(m.common_action_create());
  await waitForDialogClosed();
  await waitForSettings(
    (settings) => settings.journals?.daily?.decorations?.length === saved,
    `the decoration on ${goal} was not saved`,
  );
}

describe("a decoration on a routine's goal", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-routines", plugins: ["journals"] });

    await openSettings();
    await clickIcon(m.journal_dashboard_edit({ name: "daily" }));
    await expandSection(m.journal_routine_section_title());
    await $(".routine-row*=Gym").$(`[aria-label="${m.journal_routine_edit()}"]`).click();
    await waitForModalOpen();
    await selectModalDropdownByLabel(m.journal_routine_expected(), "week");
    await submitOverlaidModal();

    await decorateGoal("met", "text-success", 1);
    await decorateGoal("partly-met", "text-faint", 2);
    await closeSettings();

    await recordDone(first);
    await recordDone(second);
    await openCalendarView();
  });

  it("marks an unfinished week with its count", async () => {
    await waitForState(
      weekNumber,
      (cell) => cell?.dots.length === 1 && cell.label.includes(count(2)),
      "the week number never showed two of three",
    );
  });

  it("swaps the mark once the third day is done", async () => {
    const partly = await weekNumber();
    await recordDone(third);
    await waitForState(
      weekNumber,
      (cell) => cell?.dots.length === 1 && cell.label.includes(count(3)),
      "the week number never followed the third day's note",
    );
    const met = await weekNumber();
    expect(met?.dots).not.toEqual(partly?.dots);
  });
});
