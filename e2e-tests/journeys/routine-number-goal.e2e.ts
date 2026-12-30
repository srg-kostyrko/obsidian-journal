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
  setModalNumber,
  setModalRowText,
  submitOverlaidModal,
  waitForDialogClosed,
  waitForModalOpen,
} from "../support/settings.js";
import { seedNote, waitForFrontmatter } from "../support/vault.js";
import { waitForState } from "../support/wait.js";

import { dayAnchor, note } from "./decorations.js";
import { MONTH_VIEW, openCalendarView } from "./view.js";

// The goal typed in a routine's settings has to reach the mark through the property Obsidian parsed;
// only a real vault runs both ends.

const day = dayAnchor(9);
const unrecorded = dayAnchor(11);

async function recordWater(glasses: number): Promise<void> {
  const path = `day/${day}.md`;
  await seedNote(path, note("daily", day, "", [`water: ${glasses}`]));
  await waitForFrontmatter(path, (fm) => fm.water === glasses, `waited for ${path} to parse water`);
}

function textColorsOn(anchor: string): Promise<string[] | null> {
  return browser.execute(
    (root: string, at: string) => {
      const cell = document.querySelector(`${root} [data-anchor="${CSS.escape(at)}"]`);
      if (cell === null) return null;
      return [...cell.querySelectorAll(".text-decoration")].map((text) => getComputedStyle(text).color);
    },
    MONTH_VIEW,
    anchor,
  );
}

async function decorateGoal(goal: "met" | "partly-met", color: string, saved: number): Promise<void> {
  await $(".routine-row*=Water").$(`[aria-label="${m.journal_routine_create_decoration()}"]`).click();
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

describe("a decoration on a number's goal", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-routines", plugins: ["journals"] });

    await openSettings();
    await clickIcon(m.journal_dashboard_edit({ name: "daily" }));
    await expandSection(m.journal_routine_section_title());
    await clickIcon(m.journal_routine_add());
    await waitForModalOpen();
    await setModalRowText(m.journal_routine_name(), "Water");
    await setModalRowText(m.journal_routine_property(), "water");
    await selectModalDropdownByLabel(m.journal_routine_kind(), "number");
    await selectModalDropdownByLabel(m.journal_routine_goal(), "at-least");
    await setModalNumber(8);
    await submitOverlaidModal();

    await decorateGoal("met", "text-success", 1);
    await decorateGoal("partly-met", "text-faint", 2);
    await closeSettings();

    await recordWater(6);
    await seedNote(`day/${unrecorded}.md`, note("daily", unrecorded));
    await openCalendarView();
  });

  it("recolors the text of a day once its value reaches the goal", async () => {
    await waitForState(
      () => textColorsOn(day),
      (colors) => colors?.length === 1,
      "the day short of its goal was never marked",
    );
    const [partly] = (await textColorsOn(day)) ?? [];

    await recordWater(8);
    await waitForState(
      () => textColorsOn(day),
      (colors) => colors?.length === 1 && colors[0] !== partly,
      "the day's mark never followed the value to the goal",
    );
  });

  it("leaves a day with nothing recorded plain", async () => {
    expect(await textColorsOn(unrecorded)).toEqual([]);
  });
});
