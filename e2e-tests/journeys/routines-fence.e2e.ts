import { $, $$, browser, expect } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";
import { FixtureFileMissingError } from "../support/errors.js";
import { closeAllLeaves, seedNote, todayAnchor, waitForFrontmatter } from "../support/vault.js";
import { waitForState } from "../support/wait.js";

import { editBlockButtonOverlap, LIVE_PREVIEW_TAIL, openInLivePreview, openInReadingMode } from "./code-blocks.js";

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
      Array.from(node.children, (child) => (child.textContent ?? "").replaceAll(/\s+/g, " ").trim()).join(" "),
    );
  }, `${BLOCK} .journal-routine-row__summary`);
}

async function moodSummaryTexts(): Promise<string[]> {
  const texts = await summaryTexts();
  return texts.filter((text) => text.startsWith("Mood"));
}

// A WebDriver pointer click on a control inside a live-preview widget can be intercepted by
// the editor's scroller, so the handler is driven by a DOM click; the overlap tests below are
// what prove the pointer could reach it.
const clickInPage = (selector: string): Promise<void> =>
  browser.execute((sel: string) => {
    document.querySelector<HTMLElement>(sel)?.click();
  }, selector);

const noteAt = (anchor: string, properties: string, fence: string): string =>
  `---\njournal: daily\njournal-date: ${anchor}\n${properties}---\n${fence}\n\n${LIVE_PREVIEW_TAIL}\n`;

// The recording tests below run in sequence and share one note: each leaves the value the next reads.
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
      (count) => count === 4,
      "expected Mood in the first fence and Mood, Gym and Energy in the second, all unset",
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
      (texts) => texts.length === 2 && texts.every((text) => text === "Mood 4"),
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
      (texts) => texts.length === 2 && texts.every((text) => text === "Mood 2"),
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

  // Obsidian overlays its own edit-block button on the top-right corner of a rendered fence and
  // gives it the hover but not the click, so a control parked under it is dead. Only live preview
  // draws that button, and a component test cannot state it: there the button is not in the DOM.
  describe("in live preview", () => {
    const PREVIEW_BLOCK = ".markdown-source-view .block-language-journal-routines";
    const PREVIEW_CONTROL = `${PREVIEW_BLOCK} .journal-routine-row__control`;
    const HOST = ".block-language-journal-routines";

    it("records a value from a live-preview fence", async () => {
      await closeAllLeaves();
      const path = "day/2030-07-02.md";
      await seedNote(path, noteAt("2030-07-02", "", "```journal-routines\nroutines: [mood]\n```"));
      await openInLivePreview(path);
      const placeholder = $(`${PREVIEW_BLOCK} .journal-routine-row__placeholder`);
      await placeholder.waitForExist({ timeoutMsg: "the fence did not render in live preview" });
      await clickInPage(`${PREVIEW_BLOCK} .journal-routine-row__placeholder`);
      await $(PREVIEW_CONTROL).waitForExist({ timeoutMsg: "the rating did not open" });
      await clickInPage(`${PREVIEW_CONTROL} button:nth-child(4)`);

      await waitForFrontmatter(path, (fm) => fm.mood === 4, "mood never reached the note from live preview");
    });

    it("keeps an inline fence's pairs clear of the edit-block button", async () => {
      await closeAllLeaves();
      const path = "day/2030-07-03.md";
      // A value long enough to fill the first line puts a pair in the corner.
      await seedNote(
        path,
        noteAt("2030-07-03", "energy: 10\n", "```journal-routines\nlayout: inline\nroutines: [energy, mood, gym]\n```"),
      );
      await openInLivePreview(path);
      const summary = `${PREVIEW_BLOCK} .journal-routine-row__summary`;
      await $(summary).waitForExist({ timeoutMsg: "the inline fence did not render in live preview" });

      const overlap = await editBlockButtonOverlap(summary, HOST);

      expect(overlap.measured).toBe(true);
      expect(overlap.overlaps).toBe(false);
    });

    it("keeps an open 10-point rating on the first row clear of the edit-block button", async () => {
      await closeAllLeaves();
      const path = "day/2030-07-04.md";
      await seedNote(path, noteAt("2030-07-04", "", "```journal-routines\nroutines: [energy]\n```"));
      await openInLivePreview(path);
      const placeholder = $(`${PREVIEW_BLOCK} .journal-routine-row__placeholder`);
      await placeholder.waitForExist({ timeoutMsg: "the fence did not render in live preview" });
      await clickInPage(`${PREVIEW_BLOCK} .journal-routine-row__placeholder`);
      await $(PREVIEW_CONTROL).$("button=Running on fumes").waitForExist({ timeoutMsg: "the rating did not open" });

      for (let point = 1; point <= 10; point++) {
        const overlap = await editBlockButtonOverlap(`.journal-routine-row__control button:nth-child(${point})`, HOST);
        expect(overlap.measured).toBe(true);
        expect(overlap.overlaps).toBe(false);
      }
    });
  });
});
