import { $, $$, browser, expect } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";
import { runCommand } from "../support/commands.js";
import { getSettings, writeRawSettings } from "../support/plugin-data.js";
import { triggerExternalSettingsChange } from "../support/plugin.js";
import {
  closeAllLeaves,
  noteExists,
  openNote,
  seedNote,
  todayAnchor,
  waitForActiveNote,
  waitForFrontmatter,
} from "../support/vault.js";
import { waitForState } from "../support/wait.js";

import { rightClickCell } from "./decorations.js";
import { openCalendarView } from "./view.js";

// The row's own component test hands it Escape directly. Only the real keymap, which hears a key
// before anything inside the modal does, can say whether an open row gets it ahead of the modal.

const RECORD_MODAL = ".modal:has(.journal-routine-sections)";
const PLACEHOLDER = `${RECORD_MODAL} .journal-routine-row__placeholder`;
const CONTROL = `${RECORD_MODAL} .journal-routine-row__control`;

const today = todayAnchor();
const [recordedDay, escapedDay, confirmedDay] = ["01", "02", "03", "04"]
  .map((day) => `${today.slice(0, 8)}${day}`)
  .filter((anchor) => anchor !== today) as [string, string, string];

const modalCount = () => $$(".modal-container .modal").length;

async function openFromCell(anchor: string): Promise<void> {
  await closeAllLeaves();
  await openCalendarView();
  await rightClickCell(anchor);
  const item = $(`.menu-item-title=${m.routine_record_menu_item()}`);
  await item.waitForClickable({ timeoutMsg: "the cell's menu did not offer Record…" });
  await item.click();
  await $(RECORD_MODAL).waitForExist({ timeoutMsg: "the record modal did not open" });
}

async function openMoodRow(): Promise<void> {
  const mood = $(PLACEHOLDER);
  await mood.waitForClickable();
  await mood.click();
  await $(CONTROL).waitForExist({ timeoutMsg: "the Mood row did not open" });
}

async function pressRating(point: string): Promise<void> {
  const button = $(CONTROL).$(`button=${point}`);
  await button.waitForClickable();
  await button.click();
}

const focusLeftModal = () =>
  browser.execute((selector) => {
    const focused = document.activeElement;
    return focused !== null && focused !== document.body && focused.closest(selector) === null;
  }, RECORD_MODAL);

async function closeRecordModal(): Promise<void> {
  await browser.keys("Escape");
  await $(RECORD_MODAL).waitForExist({ reverse: true, timeoutMsg: "Escape did not close the record modal" });
}

describe("recording routines from outside the note", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-routines", plugins: ["journals"] });
  });

  it("creates a day's note from its cell and stays open for the next value", async () => {
    const path = `day/${recordedDay}.md`;
    await openFromCell(recordedDay);
    expect(await noteExists(path)).toBe(false);

    await openMoodRow();
    await pressRating("3");

    await waitForFrontmatter(path, (fm) => fm.mood === 3 && fm.journal === "daily", "the created note lacks mood 3");
    expect(await $(RECORD_MODAL).isExisting()).toBe(true);
    await closeRecordModal();
  });

  it("closes an open row on Escape before the modal", async () => {
    await openFromCell(escapedDay);
    await openMoodRow();

    await browser.keys("Escape");
    await $(CONTROL).waitForExist({ reverse: true, timeoutMsg: "Escape did not close the open row" });
    expect(await $(RECORD_MODAL).isExisting()).toBe(true);

    await closeRecordModal();
    expect(await noteExists(`day/${escapedDay}.md`)).toBe(false);
  });

  // Obsidian pulls focus back only for the scope on top, which an open row replaces with its own.
  it("keeps focus in the modal when Shift+Tab leaves an open row", async () => {
    await openFromCell(escapedDay);
    await openMoodRow();
    await browser.execute((selector) => document.querySelector<HTMLElement>(`${selector} button`)?.focus(), CONTROL);

    await browser.keys(["Shift", "Tab"]);
    await waitForState(focusLeftModal, (left) => !left, "Shift+Tab moved focus behind the modal");

    await browser.keys("Escape");
    await $(CONTROL).waitForExist({ reverse: true, timeoutMsg: "Escape did not close the row Shift+Tab left" });
    await closeRecordModal();
  });

  it("records into the open note by command", async () => {
    const path = `day/${today}.md`;
    await closeAllLeaves();
    await seedNote(path, `---\njournal: daily\njournal-date: ${today}\n---\n`);
    await openNote(path);
    await waitForActiveNote(path);

    await runCommand("journals:record-routines");
    await $(RECORD_MODAL).waitForExist({ timeoutMsg: "the command did not open the record modal" });
    await openMoodRow();
    await pressRating("4");

    await waitForFrontmatter(path, (fm) => fm.mood === 4, "mood never reached the open note");
    await closeRecordModal();
  });

  it("gives Escape to the creation confirmation and keeps the rows usable", async () => {
    const settings = await getSettings();
    await writeRawSettings(
      JSON.stringify({ ...settings, journals: { daily: { ...settings.journals?.daily, confirmCreation: true } } }),
    );
    await triggerExternalSettingsChange();

    await openFromCell(confirmedDay);
    await openMoodRow();
    await pressRating("2");
    await waitForState(modalCount, (count) => count === 2, "the creation confirmation did not open over the rows");

    await browser.keys("Escape");
    await waitForState(modalCount, (count) => count === 1, "Escape did not close the confirmation alone");
    expect(await $(RECORD_MODAL).isExisting()).toBe(true);
    expect(await noteExists(`day/${confirmedDay}.md`)).toBe(false);

    await openMoodRow();
    await browser.keys("Escape");
    await $(CONTROL).waitForExist({ reverse: true, timeoutMsg: "the reopened row ignored Escape" });
    await closeRecordModal();
  });
});
