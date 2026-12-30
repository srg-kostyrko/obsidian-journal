import { $, browser, expect } from "@wdio/globals";

import { VISIBLE_LEAF, openInReadingMode } from "../journeys/code-blocks.js";
import { manualFences, recipe } from "../support/manual.js";
import { openViaUri } from "../support/uri.js";
import { closeAllLeaves, contentOf, seedNote, waitForJournalFrontmatter } from "../support/vault.js";
import { waitForState } from "../support/wait.js";

const READING_VIEW = `${VISIBLE_LEAF} .markdown-reading-view`;

// The recipes are read off docs/user/recipes.md rather than copied here, so the text a reader copies
// is the text that ran. Each test uses its own period, so entries never leak between them.
const seeded = new Set<string>();

async function seedEntry(path: string, content: string): Promise<void> {
  await seedNote(path, content);
  seeded.add(path);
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

async function createFrom(template: string, journal: string, date: string, note: string): Promise<void> {
  await seedNote(`Templates/${journal}.md`, template);
  await openViaUri({ journal, date });
  await waitForJournalFrontmatter(note, { journal, date });
  await waitForIndexed();
  await closeAllLeaves();
  await openInReadingMode(note);
}

function noteWith(journal: string, date: string, properties: string): string {
  return `---\njournal: ${journal}\njournal-date: ${date}\n${properties}\n---\n`;
}

function seedDay(date: string, properties: string): Promise<void> {
  return seedEntry(`Daily/${date}.md`, noteWith("Daily", date, properties));
}

// What Obsidian's own properties panel does to a note.
async function setProperty(path: string, name: string, value: unknown): Promise<void> {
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
async function expectRows(expected: string[][]): Promise<void> {
  await waitForState(
    renderedRows,
    (rows) => JSON.stringify(rows) === JSON.stringify(expected),
    "Dataview rows never settled",
  ).catch(() => undefined);
  expect(await renderedRows()).toEqual(expected);
}

function errorCount(): Promise<number> {
  return browser.execute(
    (selector) => document.querySelectorAll(`${selector} .dataview-error, ${selector} .code-block-error`).length,
    READING_VIEW,
  );
}

function readingText(): Promise<string> {
  return browser.execute(
    (selector) => document.querySelector(`${selector} .markdown-preview-section`)?.textContent ?? "",
    READING_VIEW,
  );
}

function waitForText(expected: string): Promise<void> {
  return waitForState(readingText, (text) => text.includes(expected), `the note never showed "${expected}"`);
}

// Every variable filled in, and nothing on the page of the note reporting an error.
async function expectPlainNote(path: string): Promise<void> {
  expect(await contentOf(path)).not.toContain("{{");
  expect(await errorCount()).toBe(0);
}

async function appendTo(path: string, text: string): Promise<void> {
  await seedNote(path, `${(await contentOf(path)) ?? ""}\n${text}`);
}

// A row reads its task, then the note it is in on a line of its own.
function taskRows(): Promise<string[]> {
  return browser.execute(
    (selector) =>
      [...document.querySelectorAll(`${selector} .block-language-journal-tasks .task-listing-row`)].map(
        (row) => row.textContent.trim().split("\n", 1)[0] ?? "",
      ),
    READING_VIEW,
  );
}

// Each group of the list: its label, then the entries under it.
function renderedLists(): Promise<string[][]> {
  return browser.execute(
    (selector) =>
      [...document.querySelectorAll(`${selector} .block-language-dataview ul.dataview > li`)]
        .filter((item) => item.querySelector("ul") !== null)
        .map((item) => [
          (item.firstElementChild?.textContent ?? "").replace(/:\s*$/, "").trim(),
          ...[...item.querySelectorAll("ul li")].map((entry) => entry.textContent.trim()),
        ]),
    READING_VIEW,
  );
}

describe("manual recipes", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-recipes", plugins: ["journals", "dataview"] });
  });

  it("loads Dataview", async () => {
    const loaded = await browser.executeObsidian(
      ({ app }) =>
        (app as unknown as { plugins: { getPlugin(id: string): unknown } }).plugins.getPlugin("dataview") !== null,
    );
    expect(loaded).toBe(true);
  });

  describe("Writing it down", () => {
    it("gives the daily note properties a weekly query reads, and follows later edits", async () => {
      const note = "Daily/2025-06-02.md";
      await createFrom(recipe("Writing it down"), "Daily", "2025-06-02", note);
      await setProperty(note, "gratitude", ["warm bread"]);
      await createFrom(recipe("The week's gratitude"), "Weekly", "2025-06-02", "Weekly/2025-W23.md");
      await expectRows([["2025-06-02", "warm bread"]]);

      await setProperty(note, "gratitude", ["cold rain", "a good book"]);

      await expectRows([
        ["2025-06-02", "cold rain"],
        ["2025-06-02", "a good book"],
      ]);
    });
  });

  describe("The week's gratitude", () => {
    it("covers a whole month from a monthly template", async () => {
      await seedDay("2025-04-30", "gratitude: before");
      await seedDay("2025-05-01", "gratitude: first");
      await seedDay("2025-05-31", "gratitude: last");
      await seedDay("2025-06-01", "gratitude: after");

      await createFrom(recipe("The week's gratitude"), "Monthly", "2025-05-01", "Monthly/2025-05.md");

      await expectRows([
        ["2025-05-01", "first"],
        ["2025-05-31", "last"],
      ]);
    });

    it("lists the entries of the note's own week and no others", async () => {
      await seedDay("2026-09-13", "gratitude: before");
      await seedDay("2026-09-14", "gratitude: first");
      await seedDay("2026-09-20", "gratitude: last");
      await seedDay("2026-09-21", "gratitude: after");

      await createFrom(recipe("The week's gratitude"), "Weekly", "2026-09-14", "Weekly/2026-W38.md");

      await expectRows([
        ["2026-09-14", "first"],
        ["2026-09-20", "last"],
      ]);
    });

    it("lists each entry of a day on its own and leaves out an empty line", async () => {
      await seedDay("2026-08-03", "gratitude:\n  - coffee\n  - rain");
      await seedDay("2026-08-04", "gratitude:");

      await createFrom(recipe("The week's gratitude"), "Weekly", "2026-08-03", "Weekly/2026-W32.md");

      await expectRows([
        ["2026-08-03", "coffee"],
        ["2026-08-03", "rain"],
      ]);
    });

    it("counts a notelet's entries until the query leaves notelets out", async () => {
      await seedDay("2026-07-06", "gratitude: from the day");
      await seedEntry(
        "Daily/Standup.md",
        "---\njournal: Daily\njournal-date: 2026-07-07\njournal-notelet: Meeting\ngratitude: from a notelet\n---\n",
      );
      const query = recipe("The week's gratitude");

      await createFrom(query, "Weekly", "2026-07-06", "Weekly/2026-W28.md");
      await expectRows([
        ["2026-07-06", "from the day"],
        ["Standup", "from a notelet"],
      ]);

      await seedNote(
        "Weekly/Without notelets.md",
        query
          .replace('journal = "Daily"', 'journal = "Daily" AND !journal-notelet')
          .replace("{{start_date:YYYY-MM-DD}}", "2026-07-06")
          .replace("{{end_date:YYYY-MM-DD}}", "2026-07-12"),
      );
      await closeAllLeaves();
      await openInReadingMode("Weekly/Without notelets.md");
      await expectRows([["2026-07-06", "from the day"]]);
    });
  });

  describe("Average mood", () => {
    it("averages the recorded numbers and skips days without one", async () => {
      await seedEntry("Daily/2026-06-01.md", "---\njournal: Daily\njournal-date: 2026-06-01\nmood: 2\n---\n");
      await seedEntry("Daily/2026-06-02.md", "---\njournal: Daily\njournal-date: 2026-06-02\nmood: 5\n---\n");
      await seedEntry("Daily/2026-06-03.md", "---\njournal: Daily\njournal-date: 2026-06-03\nmood: great\n---\n");
      await seedDay("2026-06-04", "highlight: no mood today");

      await createFrom(recipe("Average mood"), "Weekly", "2026-06-01", "Weekly/2026-W23.md");

      await expectRows([["3.5", "2"]]);
    });

    it("counts days, not the notelets kept on them", async () => {
      await seedEntry("Daily/2025-08-04.md", "---\njournal: Daily\njournal-date: 2025-08-04\nmood: 4\n---\n");
      await seedEntry(
        "Daily/Check-in.md",
        "---\njournal: Daily\njournal-date: 2025-08-04\njournal-notelet: Meeting\nmood: 1\n---\n",
      );

      await createFrom(recipe("Average mood"), "Weekly", "2025-08-04", "Weekly/2025-W32.md");

      await expectRows([["4", "1"]]);
    });
  });

  describe("This week's intention", () => {
    it("reads the weekly note even when a folder has the same name", async () => {
      await seedEntry("Weekly/2025-W28.md", noteWith("Weekly", "2025-07-07", "intention: Plant the beans"));
      await seedEntry("Weekly/2025-W28/Aside.md", "---\nintention: something else\n---\n");

      await createFrom(recipe("This week's intention"), "Daily", "2025-07-08", "Daily/2025-07-08.md");

      await waitForText("Plant the beans");
      expect(await readingText()).not.toContain("something else");
    });

    it("shows the weekly note's intention in the daily note", async () => {
      await seedEntry("Weekly/2026-W19.md", noteWith("Weekly", "2026-05-04", "intention: Finish the draft"));

      await createFrom(recipe("This week's intention"), "Daily", "2026-05-06", "Daily/2026-05-06.md");

      await waitForText("Finish the draft");
    });

    it("fills in once the weekly note is written, with no error before", async () => {
      await createFrom(recipe("This week's intention"), "Daily", "2026-04-15", "Daily/2026-04-15.md");
      await $(`${READING_VIEW} .block-language-dataview > *`).waitForExist({ timeoutMsg: "Dataview never rendered" });
      expect(await errorCount()).toBe(0);

      await seedEntry("Weekly/2026-W16.md", noteWith("Weekly", "2026-04-13", "intention: Rest more"));

      await waitForText("Rest more");
    });
  });

  describe("This day in earlier years", () => {
    it("lists only the same date in the years before, newest first", async () => {
      for (const date of ["2024-03-10", "2025-03-10", "2025-03-11", "2027-03-10"]) {
        await seedDay(date, `oneline: about ${date}`);
      }
      await seedDay("2023-03-10", "mood: 3");
      await seedDay("2022-03-10", "oneline:");

      await createFrom(recipe("This day in earlier years"), "Daily", "2026-03-10", "Daily/2026-03-10.md");

      await expectRows([
        ["2025-03-10", "about 2025-03-10"],
        ["2024-03-10", "about 2024-03-10"],
      ]);
    });
  });

  describe("A random past gratitude", () => {
    // Every other test's gratitude is in the vault too, so the pick is narrowed to one entry by
    // pointing the recipe at a journal name only this note carries.
    it("shows an entry with a link to its note", async () => {
      await seedEntry("Jar.md", "---\njournal: Jar\njournal-date: 2020-01-01\ngratitude: a long walk\n---\n");

      await createFrom(
        recipe("A random past gratitude").replace('"Daily"', '"Jar"'),
        "Monthly",
        "2026-02-01",
        "Monthly/2026-02.md",
      );

      await waitForText("a long walk");
      await expect($(`${READING_VIEW} .block-language-dataviewjs a.internal-link`)).toHaveText("Jar");
    });

    it("shows an entry that is a date the way Dataview shows dates", async () => {
      await seedEntry("Dates.md", "---\njournal: Dates\njournal-date: 2020-01-02\ngratitude: 2019-05-04\n---\n");

      await createFrom(
        recipe("A random past gratitude").replace('"Daily"', '"Dates"'),
        "Monthly",
        "2025-12-01",
        "Monthly/2025-12.md",
      );

      await waitForText("May 04, 2019");
    });

    it("says so when there is nothing yet", async () => {
      await createFrom(
        recipe("A random past gratitude").replace('"Daily"', '"Nobody"'),
        "Monthly",
        "2026-01-01",
        "Monthly/2026-01.md",
      );

      await waitForText("Nothing yet.");
    });
  });

  describe("whole templates", () => {
    it("Daily shutdown lists the day's open tasks", async () => {
      await createFrom(recipe("Daily shutdown"), "Daily", "2025-11-05", "Daily/2025-11-05.md");
      await expectPlainNote("Daily/2025-11-05.md");

      await appendTo("Daily/2025-11-05.md", "- [ ] Call the bank\n- [x] Water the plants\n");

      await waitForState(taskRows, (rows) => rows.length > 0, "the listing never showed a task");
      expect(await taskRows()).toEqual(["Call the bank"]);
    });

    it("Evening reflection creates a note with nothing left to fill in by hand", async () => {
      await createFrom(recipe("Evening reflection"), "Daily", "2025-11-06", "Daily/2025-11-06.md");

      await waitForText("Evening");
      await expectPlainNote("Daily/2025-11-06.md");
    });

    it("Weekly review shows the week's mood and highlights", async () => {
      await seedEntry(
        "Daily/2025-10-06.md",
        "---\njournal: Daily\njournal-date: 2025-10-06\nmood: 4\nhighlight: the lake\n---\n",
      );
      await seedDay("2025-10-13", "highlight: a week later");

      await createFrom(recipe("Weekly review"), "Weekly", "2025-10-06", "Weekly/2025-W41.md");

      await expectRows([
        ["4", "1"],
        ["2025-10-06", "the lake"],
      ]);
      await expectPlainNote("Weekly/2025-W41.md");
    });

    it("Yearly review gathers the year's highlights by month", async () => {
      await seedDay("2023-01-01", "highlight: new start");
      await seedDay("2023-01-20", "highlight: snow");
      await seedDay("2023-12-31", "highlight: fireworks");
      await seedDay("2022-12-31", "highlight: too early");
      await seedDay("2024-01-01", "highlight: too late");

      await createFrom(recipe("Yearly review"), "Yearly", "2023-01-01", "Yearly/2023.md");

      await waitForState(
        renderedLists,
        (rows) => rows.length === 2 && rows.flat().includes("snow"),
        "the year's months never rendered",
      );
      expect(await renderedLists()).toEqual([
        ["2023-01", "new start", "snow"],
        ["2023-12", "fireworks"],
      ]);
      await expectPlainNote("Yearly/2023.md");
    });

    it("A monthly exercise names its month", async () => {
      await createFrom(recipe("A monthly exercise"), "Monthly", "2025-09-01", "Monthly/2025-09.md");

      await waitForText("September 2025");
      await expectPlainNote("Monthly/2025-09.md");
    });
  });

  // A new query on the page has to be named here, next to the test that runs it.
  it("has a test for every query on the page", () => {
    const queried = manualFences("recipes.md")
      .filter(({ info }) => info === "dataview" || info === "dataviewjs")
      .map(({ heading }) => heading);

    expect(queried.toSorted()).toEqual(
      [
        "A random past gratitude",
        "Average mood",
        "The week's gratitude",
        "This day in earlier years",
        "This week's intention",
        "Weekly review",
        "Weekly review",
        "Yearly review",
      ].toSorted(),
    );
  });
});
