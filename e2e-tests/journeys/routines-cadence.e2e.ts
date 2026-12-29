import { $, browser, expect } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";
import {
  clickIcon,
  closeSettings,
  expandSection,
  openSettings,
  selectModalDropdownByLabel,
  submitOverlaidModal,
  waitForModalOpen,
} from "../support/settings.js";
import { closeAllLeaves, seedNote, waitForFrontmatter, writeNote } from "../support/vault.js";
import { waitForState } from "../support/wait.js";

import { openInReadingMode } from "./code-blocks.js";

// Unit fakes hand the row its metadata directly; only a real vault shows another day's file being
// re-parsed and the count in this note's fence following it.

const BLOCK = ".markdown-reading-view .block-language-journal-routines";
const PROGRESS = `${BLOCK} .journal-routine-row__progress`;

// A Tuesday and the Wednesday after it: one week whichever day it starts on.
const TUESDAY = "2026-03-10";
const WEDNESDAY = "2026-03-11";
const pathOf = (day: string): string => `day/${day}.md`;
const note = (day: string, properties: string, body = ""): string =>
  `---\njournal: daily\njournal-date: ${day}\n${properties}---\n${body}`;

const progress = (done: number): string =>
  m.routine_row_progress({ period: "week", state: "count", done: String(done), target: "3" });

function waitForProgress(expected: string, timeoutMsg: string): Promise<unknown> {
  return waitForState(
    async () => ((await $(PROGRESS).isExisting()) ? await $(PROGRESS).getText() : ""),
    (text) => text === expected,
    timeoutMsg,
  );
}

// The tests run in sequence and share the two notes.
describe("a check routine with a cadence", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-routines", plugins: ["journals"] });
    await closeAllLeaves();
    await seedNote(pathOf(TUESDAY), note(TUESDAY, "gym: done\n"));
    await seedNote(pathOf(WEDNESDAY), note(WEDNESDAY, "", "```journal-routines\nroutines: [gym]\n```\n"));

    await openSettings();
    await clickIcon(m.journal_dashboard_edit({ name: "daily" }));
    await expandSection(m.journal_routine_section_title());
    await $(".routine-row*=Gym").$(`[aria-label="${m.journal_routine_edit()}"]`).click();
    await waitForModalOpen();
    await selectModalDropdownByLabel(m.journal_routine_expected(), "week");
    await submitOverlaidModal();
    await closeSettings();
  });

  it("counts the days done in the note's week", async () => {
    await openInReadingMode(pathOf(WEDNESDAY));
    await waitForProgress(progress(1), "Tuesday's done never reached Wednesday's fence");
  });

  it("records a skipped day without counting it", async () => {
    await $(`${BLOCK} .journal-routine-row__label`).click();
    const skipped = $(`${BLOCK} .journal-routine-row__control`).$(`button=${m.routine_row_check_skipped()}`);
    await skipped.waitForClickable();
    await skipped.click();

    await waitForFrontmatter(pathOf(WEDNESDAY), (fm) => fm.gym === "skipped", "gym never reached the note as skipped");
    await waitForState(
      () => $(`${BLOCK} .journal-routine-row__value`).getText(),
      (text) => text === m.routine_row_check_skipped(),
      "the row never read Skipped",
    );
    expect(await $(PROGRESS).getText()).toBe(progress(1));
  });

  it("follows an edit to another day's note", async () => {
    await writeNote(pathOf(TUESDAY), note(TUESDAY, "gym: missed\n"));
    await waitForProgress(progress(0), "the count never followed Tuesday's note");
  });
});
