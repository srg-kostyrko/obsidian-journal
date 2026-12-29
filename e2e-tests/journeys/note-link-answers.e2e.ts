import { $, browser } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";
import { promptChoose } from "../support/commands.js";
import { clickDialogButton, waitForDialogClosed, waitForModalOpen } from "../support/settings.js";
import { openViaUri } from "../support/uri.js";
import {
  renameNoteAcceptingLinkUpdates,
  seedNote,
  todayAnchor,
  waitForFrontmatter,
  waitForJournalFrontmatter,
} from "../support/vault.js";

function holdsOnly(value: unknown, link: string): boolean {
  return Array.isArray(value) && value.length === 1 && value[0] === link;
}

async function frontmatterLinksOf(path: string): Promise<string[]> {
  const links = await browser.executeObsidian(
    ({ app }, notePath) =>
      app.metadataCache.getCache(notePath)?.frontmatterLinks?.map((link) => `${link.key}=${link.link}`) ?? null,
    path,
  );
  return links ?? [];
}

// The suggestion popup renders at the document root, outside the dialog. Obsidian closes it on the
// input's blur and rebuilds the rows on the next focus or input event, and a sibling worker's boot
// taking OS focus blurs the field at any moment. A row found through WebDriver can therefore be gone
// before the click reaches it, so the row is found and clicked in one step in the page, as
// pickModalProperty does. A missed row is typed for again, because focus may not come back by itself.
async function pickNoteSuggestion(query: string, name: string): Promise<void> {
  const input = $(".modal-container .setting-item-control input[type='text']");
  await input.click();
  await input.setValue(query);
  await browser.waitUntil(
    async () => {
      const picked = await browser.execute((noteName) => {
        const row = [...document.querySelectorAll<HTMLElement>(".journal-suggestion-note")].find(
          (element) => element.firstElementChild?.textContent === noteName,
        );
        row?.click();
        return row !== undefined;
      }, name);
      if (!picked) await input.setValue(query);
      return picked;
    },
    { interval: 250, timeoutMsg: `"${name}" was never suggested` },
  );
  // The prompt is optional, so submitting an empty field closes the dialog and writes no property,
  // which the frontmatter wait then times out on. Wait for the value the row should have set.
  await browser.waitUntil(async () => (await input.getValue()) === name, {
    timeoutMsg: `the note field never took the selected value "${name}"`,
  });
}

describe("a note link question", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-note-link", plugins: ["journals"] });
    await seedNote("Projects/Roadmap 2027.md", "# Roadmap\n");
  });

  it("stores a picked note as a one-item list Obsidian indexes as a link, and follows its rename", async () => {
    await openViaUri({ journal: "log", date: "2030-07-19" });
    await waitForModalOpen();

    await pickNoteSuggestion("Roadmap", "Roadmap 2027");
    await clickDialogButton(m.journal_prompt_submit());
    await waitForDialogClosed();

    const path = "Log/2030-07-19.md";
    await waitForJournalFrontmatter(path, { journal: "log", date: "2030-07-19" });
    await waitForFrontmatter(
      path,
      (frontmatter) => holdsOnly(frontmatter.project, "[[Roadmap 2027]]"),
      "waited for the answer to be saved as a one-item list of links",
    );
    await browser.waitUntil(
      async () => {
        const links = await frontmatterLinksOf(path);
        return links.includes("project.0=Roadmap 2027");
      },
      { timeoutMsg: "Obsidian never indexed the property as a link" },
    );

    await renameNoteAcceptingLinkUpdates("Projects/Roadmap 2027.md", "Projects/Roadmap 2028.md");
    await waitForFrontmatter(
      path,
      (frontmatter) => holdsOnly(frontmatter.project, "[[Roadmap 2028]]"),
      "waited for Obsidian to rewrite the link when its note was renamed",
    );
  });

  it("links a journal note that does not exist yet by its full path", async () => {
    await openViaUri({ journal: "log", date: "2030-07-20" });
    await waitForModalOpen();

    await $(`.modal-container button[aria-label="${m.journal_prompt_pick_journal_note()}"]`).click();
    await promptChoose("daily");
    const today = todayAnchor();
    // The date picker opens as a second dialog over the answers dialog.
    const cell = $(`.modal-container [data-testid="month-cell"][data-anchor="${today}"]`);
    await cell.waitForClickable({ timeoutMsg: `date picker did not render the ${today} cell` });
    await cell.click();

    await clickDialogButton(m.journal_prompt_submit());
    await waitForDialogClosed();

    const path = "Log/2030-07-20.md";
    await waitForJournalFrontmatter(path, { journal: "log", date: "2030-07-20" });
    await waitForFrontmatter(
      path,
      (frontmatter) => holdsOnly(frontmatter.project, `[[Daily/${today}]]`),
      "waited for the not-yet-created journal note to be linked by its full path",
    );
  });
});
