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
  waitForDialogClosed,
  waitForModalOpen,
} from "../support/settings.js";
import { seedNote, waitForFrontmatter } from "../support/vault.js";

import { dayAnchor, note } from "./decorations.js";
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

async function seedGym(anchor: string, answer: string): Promise<void> {
  const path = `day/${anchor}.md`;
  await seedNote(path, note("daily", anchor, "", [`gym: ${answer}`]));
  await waitForFrontmatter(path, (frontmatter) => frontmatter.gym === answer, `waited for ${path} to parse gym`);
}

// The second test deletes the routine the first one made a decoration from.
describe("routine decoration", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-routines", plugins: ["journals"] });
  });

  it("marks the days a check was done, from a decoration created on the routine's row", async () => {
    await openRoutines();
    // Mood and Energy are ratings, so Gym's is the only button of its kind.
    await clickIcon(m.journal_routine_create_decoration());
    await waitForModalOpen();
    await clickDialogButton(m.common_action_create());
    await waitForDialogClosed();
    await waitForSettings(
      (settings) => settings.journals?.daily?.decorations?.length === 1,
      "the decoration made from the routine was not saved",
    );
    await closeSettings();

    await seedGym(missedDay, "missed");
    await seedGym(doneDay, "done");
    await openCalendarView();

    await calendar.cell(doneDay).$(DOT).waitForExist({ timeoutMsg: "the done day was not marked" });
    await expect(calendar.cell(missedDay).$(DOT)).not.toExist();
  });

  it("removes the decoration with the routine once the dialog is confirmed", async () => {
    await openRoutines();
    await clickIcon(m.journal_routine_delete());
    // Mood is the first row and nothing uses it, so it goes without a question.
    await waitForSettings(
      (settings) => settings.journals?.daily?.routines?.length === 2,
      "the unused routine was not deleted",
    );

    await clickIcon(m.journal_routine_delete());
    await waitForModalOpen();
    expect(await modalText()).toContain(m.journal_routine_delete_removes_decorations({ count: 1 }));
    await clickDialogButton(m.common_action_delete());
    await waitForDialogClosed();
    await waitForSettings(
      (settings) => settings.journals?.daily?.decorations?.length === 0,
      "the routine's decoration was not removed",
    );
    const settings = await getSettings();
    expect(settings.journals?.daily?.routines?.map((routine) => routine.id)).toEqual(["energy-id"]);
    await closeSettings();

    await calendar.cell(doneDay).$(DOT).waitForExist({ reverse: true, timeoutMsg: "the done day stayed marked" });
  });
});
