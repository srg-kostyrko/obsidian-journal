import { $, $$, browser, expect } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";
import { FixtureFileMissingError } from "../support/errors.js";
import { closeAllLeaves, seedNote, todayAnchor, waitForFrontmatter } from "../support/vault.js";
import { waitForState } from "../support/wait.js";

import { openInReadingMode } from "./code-blocks.js";

// Unit fakes model processFrontMatter and metadataCache as we read them; only a real vault shows
// the write re-parsing into the cache and both fences of a note following it.

// A leaf keeps both a live-preview and a reading rendering mounted, so scope to the reading view.
const BLOCK = ".markdown-reading-view .block-language-journal-routines";
const NOT_CONNECTED = `${BLOCK} .journal-routines-not-connected`;
const PLACEHOLDER = `${BLOCK} .journal-routine-row__placeholder`;
const CONTROL = `${BLOCK} .journal-routine-row__control`;

const today = todayAnchor();
const NOTE = `day/${today}.md`;
const FENCES = "```journal-routines\nroutines: [mood]\n```\n\n```journal-routines\n```\n";

function summaryTexts(): Promise<string[]> {
  return browser.execute((selector) => {
    return Array.from(document.querySelectorAll(selector), (node) =>
      (node.textContent ?? "").replaceAll(/\s+/g, " ").trim(),
    );
  }, `${BLOCK} .journal-routine-row__summary`);
}

async function moodSummaryTexts(): Promise<string[]> {
  const texts = await summaryTexts();
  return texts.filter((text) => text.startsWith("Mood"));
}

describe("journal-routines fence", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-routines", plugins: ["journals"] });
  });

  it("records a rating from the fence and shows it in every fence on the note", async () => {
    await closeAllLeaves();
    await seedNote(NOTE, `---\njournal: daily\njournal-date: ${today}\n---\n${FENCES}`);
    await openInReadingMode(NOTE);
    await $(BLOCK).waitForExist({ timeoutMsg: "the journal-routines block did not render" });
    await waitForState(
      () => $$(PLACEHOLDER).length,
      (count) => count === 3,
      "expected Mood in the first fence and Mood and Gym in the second, all unset",
    );

    const placeholder = $$(PLACEHOLDER)[0];
    expect(await placeholder.getText()).toBe(m.routine_row_set());
    await placeholder.click();
    const four = $(CONTROL).$("button=4");
    await four.waitForClickable();
    await four.click();

    await waitForFrontmatter(NOTE, (fm) => fm.mood === 4, "mood never reached the note as the number 4");
    await waitForState(
      moodSummaryTexts,
      (texts) => texts.length === 2 && texts.every((text) => text.endsWith("4")),
      "both fences should show Mood 4",
    );
  });

  it("records a check as done from the second fence", async () => {
    const secondFence = $$(BLOCK)[1];
    await secondFence.$(".journal-routine-row__label=Gym").click();
    const done = secondFence.$(".journal-routine-row__control").$(`button=${m.routine_row_check_done()}`);
    await done.waitForClickable();
    await done.click();

    await waitForFrontmatter(NOTE, (fm) => fm.gym === "done", "gym never reached the note as the string done");
  });

  it("follows an edit made outside the fence", async () => {
    await browser.executeObsidian(async ({ app, obsidian }, path) => {
      const file = app.vault.getAbstractFileByPath(path);
      if (!(file instanceof obsidian.TFile)) throw new FixtureFileMissingError(path);
      await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
        fm.mood = 2;
      });
    }, NOTE);

    await waitForState(
      moodSummaryTexts,
      (texts) => texts.length === 2 && texts.every((text) => text.endsWith("2")),
      "both fences should follow the outside edit to Mood 2",
    );
  });

  it("says a note outside any journal is not connected", async () => {
    await closeAllLeaves();
    await seedNote("plain.md", "```journal-routines\n```\n");
    await openInReadingMode("plain.md");
    await $(NOT_CONNECTED).waitForExist({ timeoutMsg: "the not-connected line did not render" });
    expect(await $(NOT_CONNECTED).getText()).toBe(m.code_blocks_routines_not_connected());
  });
});
