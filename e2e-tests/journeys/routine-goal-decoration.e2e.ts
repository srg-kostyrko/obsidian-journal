import { $, browser, expect } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";
import { waitForSettings } from "../support/plugin-data.js";
import {
  clickDialogButton,
  clickIcon,
  closeSettings,
  expandSection,
  modalText,
  openSettings,
  selectModalDropdownByLabel,
  submitOverlaidModal,
  waitForDialogClosed,
  waitForModalOpen,
} from "../support/settings.js";
import { seedNote, waitForFrontmatter } from "../support/vault.js";
import { waitForState } from "../support/wait.js";

import { dayAnchor, EXPLAIN_MENU_ITEM, menuItemTitles, note } from "./decorations.js";
import { MONTH_VIEW, openCalendarView, TOOLBAR } from "./view.js";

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

// Three days around today's week that sit in it on a Sunday and on a Monday grid alike.
function currentWeek(): string[] {
  const now = new Date();
  // On a Sunday the two grids disagree about the week, so the days on both sides are recorded.
  const offsets = now.getDay() === 0 ? [-3, -2, -1, 1, 2, 3] : [2, 3, 4].map((day) => day - now.getDay());
  return offsets.map((offset) => {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
  });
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

  // The week button looks at the current week, so this one records days around today.
  it("explains the mark on the toolbar's week button, with no weekly journal to open", async () => {
    for (const anchor of currentWeek()) await recordDone(anchor);

    const button = $(`${TOOLBAR} [data-period="week"]`);
    await button.$(".shape-decoration").waitForExist({ timeoutMsg: "the week button was never marked" });
    expect(await button.getCSSProperty("opacity")).toMatchObject({ value: 1 });

    await button.click({ button: "right" });
    await waitForState(
      menuItemTitles,
      (titles) => titles.includes(EXPLAIN_MENU_ITEM),
      "no explain item on the marked week button",
    );
    await $(`.menu-item-title=${EXPLAIN_MENU_ITEM}`).click();
    await waitForModalOpen();
    expect(await modalText()).toContain("Gym");
    await browser.keys("Escape");
    await waitForDialogClosed();
  });
});
