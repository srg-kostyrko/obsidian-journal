import { browser, expect } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";
import { getSettings, waitForSettings } from "../support/plugin-data.js";
import {
  clickDialogButton,
  clickIcon,
  closeSettings,
  expandSection,
  modalText,
  openSettings,
  selectModalDropdownByLabel,
  waitForDialogClosed,
  waitForModalOpen,
} from "../support/settings.js";
import { contentOf, frontmatterOf, seedNote, waitForFrontmatter } from "../support/vault.js";
import { waitForState } from "../support/wait.js";

import { dayAnchor, note } from "./decorations.js";
import { openCalendarView } from "./view.js";

// What Obsidian writes for a number, and whether the calendar still finds it, only a real vault can say.

const greatDay = dayAnchor(9);
const oddDay = dayAnchor(11);
const GREAT_DAY_COLOR = "rgb(51, 102, 153)";

async function seedMood(anchor: string, mood: string): Promise<void> {
  const path = `day/${anchor}.md`;
  await seedNote(path, note("daily", anchor, "", [`mood: ${mood}`]));
  await waitForFrontmatter(path, (frontmatter) => frontmatter.mood === mood, `waited for ${path} to parse`);
}

function backgroundOf(anchor: string): Promise<string | null> {
  return browser.execute((day: string) => {
    const cell = document.querySelector(`.notes-month-view__day[data-anchor="${CSS.escape(day)}"] .cell-decoration`);
    return cell === null ? null : getComputedStyle(cell).backgroundColor;
  }, anchor);
}

function waitForGreatDayColor(): Promise<unknown> {
  return waitForState(
    () => backgroundOf(greatDay),
    (color) => color === GREAT_DAY_COLOR,
    "the great day is not colored",
  );
}

describe("converting a choice question to a routine", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-choice-to-routine", plugins: ["journals"] });
  });

  it("turns the answers into numbers and keeps the days they color", async () => {
    await seedMood(greatDay, "great");
    await seedMood(oddDay, "meh");
    await openCalendarView();
    await waitForGreatDayColor();

    await openSettings();
    await clickIcon(m.journal_dashboard_edit({ name: "daily" }));
    await expandSection(m.journal_prompt_section_title());
    await clickIcon(m.journal_prompt_convert_action());
    await waitForModalOpen();
    // The choices are listed best first, so the prefilled points run the wrong way.
    await selectModalDropdownByLabel("Great", "3");
    await selectModalDropdownByLabel("Awful", "1");
    const summary = await modalText();
    expect(summary).toContain(m.journal_prompt_convert_answers({ count: 1 }));
    expect(summary).toContain(m.journal_prompt_convert_unmatched_item({ text: "meh", count: 1 }));
    expect(summary).toContain(m.journal_prompt_convert_decorations({ count: 1 }));
    expect(summary).toContain("Bearable days");
    await clickDialogButton(m.journal_prompt_convert_submit());
    await waitForDialogClosed();
    await waitForSettings(
      (settings) => settings.journals?.daily?.routines?.length === 1,
      "the question did not become a routine",
    );
    await closeSettings();

    await waitForFrontmatter(
      `day/${greatDay}.md`,
      (frontmatter) => frontmatter.mood === 3,
      "the answer did not become a number",
    );
    expect(await contentOf(`day/${greatDay}.md`)).toMatch(/^mood: 3$/mu);
    const oddNote = await frontmatterOf(`day/${oddDay}.md`);
    expect(oddNote?.mood).toBe("meh");
    const settings = await getSettings();
    const daily = settings.journals?.daily;
    expect(daily?.prompts).toEqual([]);
    expect(daily?.decorations?.[0]?.conditions).toEqual([
      { type: "routine", routineId: daily?.routines?.[0]?.id, condition: "eq", value: 3 },
    ]);
    await waitForGreatDayColor();
  });
});
