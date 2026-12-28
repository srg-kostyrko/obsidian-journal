import { $, browser, expect } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";
import { getSettings, waitForSettings } from "../support/plugin-data.js";
import {
  clickDialogButton,
  clickIcon,
  closeSettings,
  expandSection,
  modalText,
  openSettings,
  waitForDialogClosed,
  waitForModalOpen,
} from "../support/settings.js";
import { seedNote, waitForFrontmatter } from "../support/vault.js";
import { waitForState } from "../support/wait.js";

import { dayAnchor, EXPLAIN_MENU_ITEM, menuItemTitles, note, rightClickCell } from "./decorations.js";
import { calendar, openCalendarView } from "./view.js";

// A routine condition reads whatever Obsidian parsed into the cache, and the button that makes one
// crosses from a journal's settings into the decoration editor; only a real vault runs both ends.

const doneDay = dayAnchor(9);
const missedDay = dayAnchor(11);
const DOT = ".shape-decoration.shape-circle";

async function openRoutines(): Promise<void> {
  await openSettings();
  await clickIcon(m.journal_dashboard_edit({ name: "daily" }));
  await expandSection(m.journal_routine_section_title());
}

async function createDecorationFor(routine: string): Promise<void> {
  const row = `//div[contains(@class,"routine-row")][.//span[contains(@class,"routine-row__name")][normalize-space(.)="${routine}"]]`;
  await $(`${row}//button[@aria-label="${m.journal_routine_create_decoration()}"]`).click();
  await waitForModalOpen();
}

async function seedRoutine(anchor: string, key: string, value: string | number): Promise<void> {
  const path = `day/${anchor}.md`;
  await seedNote(path, note("daily", anchor, "", [`${key}: ${value}`]));
  await waitForFrontmatter(path, (frontmatter) => frontmatter[key] === value, `waited for ${path} to parse ${key}`);
}

// Set in the page: a native color input opens the OS picker on a click.
async function setEndColor(label: string, hex: string): Promise<void> {
  const end = $(`.modal [role="group"][aria-label="${label}"]`);
  await end.$("select").selectByAttribute("value", "custom");
  await end.$('input[type="color"]').waitForExist();
  await browser.execute(
    (group: string, value: string) => {
      const input = document.querySelector<HTMLInputElement>(
        `.modal [role="group"][aria-label="${CSS.escape(group)}"] input[type="color"]`,
      );
      if (input === null) return;
      input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    },
    label,
    hex,
  );
}

// A blend computes to `oklab(…)`, which the driver's color parser cannot read, so paint it instead.
function paintedRed(anchor: string): Promise<number | null> {
  return browser.execute((day: string) => {
    const cell = document.querySelector(`.notes-month-view__day[data-anchor="${CSS.escape(day)}"] .cell-decoration`);
    const context = document.createElement("canvas").getContext("2d");
    if (cell === null || context === null) return null;
    context.fillStyle = getComputedStyle(cell).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    const [red, , , alpha] = context.getImageData(0, 0, 1, 1).data;
    return alpha === 255 ? red : null;
  }, anchor);
}

// The last test deletes the routines the others made decorations from.
describe("routine decoration", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-routines", plugins: ["journals"] });
  });

  it("colors rated days between the lowest and the highest color", async () => {
    const [lowest, middle, highest, unrated] = [13, 14, 15, 16].map((day) => dayAnchor(day));
    await openRoutines();
    await createDecorationFor("Mood");
    await setEndColor(m.decoration_color_ramp_lowest({ point: 1 }), "#000000");
    await setEndColor(m.decoration_color_ramp_highest({ point: 5 }), "#ffffff");
    await clickDialogButton(m.common_action_create());
    await waitForDialogClosed();
    await waitForSettings(
      (settings) => settings.journals?.daily?.decorations?.length === 1,
      "the decoration made from the rating was not saved",
    );
    await closeSettings();

    await seedRoutine(lowest, "mood", 1);
    await seedRoutine(middle, "mood", 3);
    await seedRoutine(highest, "mood", 5);
    await seedNote(`day/${unrated}.md`, note("daily", unrated));
    await openCalendarView();

    await waitForState(
      () => paintedRed(highest),
      (red) => red === 255,
      "waited for the highest rating to paint white",
    );
    expect(await paintedRed(lowest)).toBe(0);
    expect(await paintedRed(unrated)).toBeNull();
    // Without color-mix() the middle takes the nearest end, and a tie goes to the highest.
    const blends = await browser.execute(() => CSS.supports("color", "color-mix(in oklab, red, blue)"));
    const [darkest, lightest] = blends ? [90, 110] : [255, 255];
    const red = await paintedRed(middle);
    expect(red).toBeGreaterThanOrEqual(darkest);
    expect(red).toBeLessThanOrEqual(lightest);
  });

  it("names a rating's decoration in the explanation of a day it colors", async () => {
    await rightClickCell(dayAnchor(14));
    await waitForState(
      menuItemTitles,
      (titles) => titles.includes(EXPLAIN_MENU_ITEM),
      "no explain item on the colored day",
    );
    await $(`.menu-item-title=${EXPLAIN_MENU_ITEM}`).click();
    await waitForModalOpen();
    expect(await modalText()).toContain("Mood");
    await browser.keys("Escape");
    await waitForDialogClosed();
  });

  it("marks the days a check was done, from a decoration created on the routine's row", async () => {
    await openRoutines();
    await createDecorationFor("Gym");
    await clickDialogButton(m.common_action_create());
    await waitForDialogClosed();
    await waitForSettings(
      (settings) => settings.journals?.daily?.decorations?.length === 2,
      "the decoration made from the routine was not saved",
    );
    await closeSettings();

    await seedRoutine(missedDay, "gym", "missed");
    await seedRoutine(doneDay, "gym", "done");
    await openCalendarView();

    await calendar.cell(doneDay).$(DOT).waitForExist({ timeoutMsg: "the done day was not marked" });
    await expect(calendar.cell(missedDay).$(DOT)).not.toExist();
  });

  it("removes a routine's decoration with it once the dialog is confirmed", async () => {
    await openRoutines();
    // The first row goes each time: Mood, then Gym, each with one decoration of its own.
    for (const left of [1, 0]) {
      await clickIcon(m.journal_routine_delete());
      await waitForModalOpen();
      expect(await modalText()).toContain(m.journal_routine_delete_removes_decorations({ count: 1 }));
      await clickDialogButton(m.common_action_delete());
      await waitForDialogClosed();
      await waitForSettings(
        (settings) => settings.journals?.daily?.decorations?.length === left,
        "the routine's decoration was not removed",
      );
    }
    const settings = await getSettings();
    expect(settings.journals?.daily?.routines?.map((routine) => routine.id)).toEqual(["energy-id"]);

    // Nothing uses Energy, so it goes without a question.
    await clickIcon(m.journal_routine_delete());
    await waitForSettings(
      (settings) => settings.journals?.daily?.routines?.length === 0,
      "the unused routine was not deleted",
    );
    await closeSettings();

    await calendar.cell(doneDay).$(DOT).waitForExist({ reverse: true, timeoutMsg: "the done day stayed marked" });
    await browser.waitUntil(async () => (await paintedRed(dayAnchor(15))) === null, {
      timeoutMsg: "the highest rated day stayed colored",
    });
  });
});
