import { $, browser, expect } from "@wdio/globals";

import { VISIBLE_LEAF, openInReadingMode } from "../journeys/code-blocks.js";

import { openViaUri } from "./uri.js";
import { closeAllLeaves, contentOf, seedNote, waitForFrontmatter, waitForJournalFrontmatter } from "./vault.js";
import { waitForState } from "./wait.js";

const READING_VIEW = `${VISIBLE_LEAF} .markdown-reading-view`;

const seeded = new Set<string>();

export async function seedEntry(path: string, content: string): Promise<void> {
  await seedNote(path, content);
  seeded.add(path);
}

export function noteWith(journal: string, date: string, properties: string): string {
  return `---\njournal: ${journal}\njournal-date: ${date}\n${properties}\n---\n`;
}

export function seedDay(date: string, properties: string): Promise<void> {
  return seedEntry(`Daily/${date}.md`, noteWith("Daily", date, properties));
}

// What Obsidian's own properties panel does to a note.
export async function setProperty(path: string, name: string, value: unknown): Promise<void> {
  await browser.executeObsidian(
    async ({ app, obsidian }, notePath, key, next) => {
      const file = app.vault.getAbstractFileByPath(notePath);
      if (!(file instanceof obsidian.TFile)) return;
      await app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
        frontmatter[key] = next;
      });
    },
    path,
    name,
    value,
  );
}

// A note that must stay out of a result proves nothing until Dataview knows it exists.
function waitForIndexed(): Promise<void> {
  return waitForState(
    () =>
      browser.executeObsidian(
        ({ app }, paths) => {
          const { plugins } = app as unknown as {
            plugins: { getPlugin(id: string): { api: { page(path: string): unknown } } | null };
          };
          const api = plugins.getPlugin("dataview")?.api;
          return paths.filter((path) => !api?.page(path));
        },
        [...seeded],
      ),
    (missing) => missing.length === 0,
    "Dataview never indexed every seeded note",
  );
}

export async function createFrom(template: string, journal: string, date: string, note: string): Promise<void> {
  await seedNote(`Templates/${journal}.md`, template);
  await openViaUri({ journal, date });
  await waitForJournalFrontmatter(note, { journal, date });
  await waitForIndexed();
  await closeAllLeaves();
  await openInReadingMode(note);
}

export async function recordMood(path: string, mood: number): Promise<void> {
  await closeAllLeaves();
  await openInReadingMode(path);
  const row = $(`${READING_VIEW} .block-language-journal-routines`);
  await row.$(".journal-routine-row__label=Mood").click();
  const point = row.$(".journal-routine-row__control").$(`button=${mood}`);
  await point.waitForClickable();
  await point.click();
  await waitForFrontmatter(path, (frontmatter) => frontmatter.mood === mood, "the mood never reached the note");
}

function renderedRows(): Promise<string[][]> {
  return browser.execute(
    (selector) =>
      [...document.querySelectorAll(`${selector} table.dataview tbody tr`)].map((row) =>
        [...row.querySelectorAll("td")].map((cell) => cell.textContent.trim()),
      ),
    READING_VIEW,
  );
}

// Dataview indexes on its own clock and re-renders when it catches up. The wait's own timeout says
// only that rows differed, so the last read is asserted to show how.
export async function expectRows(expected: string[][]): Promise<void> {
  let last: string[][] = [];
  await waitForState(
    async () => (last = await renderedRows()),
    (rows) => JSON.stringify(rows) === JSON.stringify(expected),
    "Dataview rows never settled",
  ).catch(() => undefined);
  expect(last).toEqual(expected);
}

export function errorCount(): Promise<number> {
  return browser.execute(
    (selector) => document.querySelectorAll(`${selector} .dataview-error, ${selector} .code-block-error`).length,
    READING_VIEW,
  );
}

// Every variable filled in, and nothing on the page of the note reporting an error.
export async function expectPlainNote(path: string): Promise<void> {
  expect(await contentOf(path)).not.toContain("{{");
  expect(await errorCount()).toBe(0);
}

export async function expectReadingText(expected: string): Promise<void> {
  await expect($(READING_VIEW)).toHaveText(expect.stringContaining(expected));
}
