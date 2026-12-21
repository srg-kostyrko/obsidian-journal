import { $, $$, browser, expect } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";
import { closeAllLeaves, noteExists, seedNote, todayAnchor, waitForFrontmatter } from "../support/vault.js";
import { waitForState } from "../support/wait.js";

import { calendar, LIVE_LEAF, openCalendarView } from "./view.js";

// The Routines view block follows the view's date, so the one path the fence cannot reach is a day
// whose note does not exist: pressing a row there goes through the regular creation flow.

const BLOCK = `${LIVE_LEAF} .journal-view-routines`;
const PLACEHOLDER = `${BLOCK} .journal-routine-row__placeholder`;
const CONTROL = `${BLOCK} .journal-routine-row__control`;

const today = todayAnchor();

// A day of the current month the calendar renders, other than today: the 1st, or the 2nd on the 1st.
function otherDay(): string {
  return `${today.slice(0, 8)}${today.endsWith("-01") ? "02" : "01"}`;
}

async function pressRating(point: string): Promise<void> {
  const placeholder = $(PLACEHOLDER);
  await placeholder.waitForClickable();
  expect(await placeholder.getText()).toBe(m.routine_row_set());
  await placeholder.click();
  const button = $(CONTROL).$(`button=${point}`);
  await button.waitForClickable();
  await button.click();
}

describe("routines view block", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-routines", plugins: ["journals"] });
  });

  it("records a rating on today's note", async () => {
    await closeAllLeaves();
    const path = `day/${today}.md`;
    await seedNote(path, `---\njournal: daily\njournal-date: ${today}\n---\n`);
    await openCalendarView();
    await $(BLOCK).waitForExist({ timeoutMsg: "the routines view block did not render" });
    await waitForState(
      () => $$(PLACEHOLDER).length,
      (count) => count === 1,
      "expected only the Mood routine the block is limited to, unset",
    );

    await pressRating("4");

    await waitForFrontmatter(path, (fm) => fm.mood === 4, "mood never reached today's note as the number 4");
  });

  it("creates the note of a day without one when a value is recorded", async () => {
    const anchor = otherDay();
    const path = `day/${anchor}.md`;
    expect(await noteExists(path)).toBe(false);

    await closeAllLeaves();
    await openCalendarView();
    await $(BLOCK).waitForExist({ timeoutMsg: "the routines view block did not render" });
    await browser.execute((selected) => {
      const cell = document.querySelector<HTMLElement>(`.notes-month-view__day[data-anchor="${CSS.escape(selected)}"]`);
      cell?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, shiftKey: true }));
    }, anchor);
    await browser.waitUntil(async () => (await calendar.cell(anchor).getAttribute("aria-selected")) === "true", {
      timeoutMsg: "Shift+click did not select the day",
    });
    expect(await noteExists(path)).toBe(false);

    await waitForState(
      () => $(PLACEHOLDER).getText(),
      (text) => text === m.routine_row_set(),
      "the selected day's Mood row did not show unset",
    );
    await pressRating("3");

    await waitForFrontmatter(path, (fm) => fm.mood === 3 && fm.journal === "daily", "the created note lacks mood 3");
  });
});
