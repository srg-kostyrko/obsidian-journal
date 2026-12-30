import { $, browser, expect } from "@wdio/globals";

import { VISIBLE_LEAF, openInReadingMode } from "../journeys/code-blocks.js";
import { manualFences, recipe } from "../support/manual.js";
import { openViaUri } from "../support/uri.js";
import {
  closeAllLeaves,
  contentOf,
  seedNote,
  waitForFrontmatter,
  waitForJournalFrontmatter,
} from "../support/vault.js";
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

async function recordMood(path: string, mood: number): Promise<void> {
  await closeAllLeaves();
  await openInReadingMode(path);
  const row = $(`${READING_VIEW} .block-language-journal-routines`);
  await row.$(".journal-routine-row__label=Mood").click();
  const point = row.$(".journal-routine-row__control").$(`button=${mood}`);
  await point.waitForClickable();
  await point.click();
  await waitForFrontmatter(path, (frontmatter) => frontmatter.mood === mood, "the mood never reached the note");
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

// Every variable filled in, and nothing on the page of the note reporting an error.
async function expectPlainNote(path: string): Promise<void> {
  expect(await contentOf(path)).not.toContain("{{");
  expect(await errorCount()).toBe(0);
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

  describe("Averages", () => {
    it("averages the days of the note's own week and no others", async () => {
      await seedDay("2026-09-13", "mood: 1\nsleep-hours: 1");
      await seedDay("2026-09-14", "mood: 2\nsleep-hours: 7.5");
      await seedDay("2026-09-20", "mood: 5\nsleep-hours: 6");
      await seedDay("2026-09-21", "mood: 1\nsleep-hours: 1");

      await createFrom(recipe("Averages"), "Weekly", "2026-09-14", "Weekly/2026-W38.md");

      await expectRows([["3.5", "6.8"]]);
    });

    it("leaves out what was not recorded, text, and notelets", async () => {
      await seedDay("2026-08-03", "mood: 4");
      await seedDay("2026-08-04", 'mood: "1"');
      await seedDay("2026-08-05", "sleep-hours: 8");
      await seedDay("2026-08-06", "mood:");
      await seedEntry("Daily/Standup.md", noteWith("Daily", "2026-08-03", "journal-notelet: Meeting\nmood: 1"));

      await createFrom(recipe("Averages"), "Weekly", "2026-08-03", "Weekly/2026-W32.md");

      await expectRows([["4", "8"]]);
    });

    it("shows a dash for a routine nothing was recorded for", async () => {
      await seedDay("2026-07-06", "mood: 3");

      await createFrom(recipe("Averages"), "Weekly", "2026-07-06", "Weekly/2026-W28.md");

      await expectRows([["3", "-"]]);
      expect(await errorCount()).toBe(0);
    });

    it("shows the lowest and highest value with min and max", async () => {
      await seedDay("2025-12-01", "mood: 2\nsleep-hours: 5");
      await seedDay("2025-12-02", "mood: 4\nsleep-hours: 9");

      await createFrom(
        recipe("Averages").replace("average(filter(rows.mood", "min(filter(rows.mood").replace("average(", "max("),
        "Weekly",
        "2025-12-01",
        "Weekly/2025-W49.md",
      );

      await expectRows([["2", "9"]]);
    });

    it("covers a whole month from a monthly template", async () => {
      await seedDay("2025-04-30", "mood: 1\nsleep-hours: 1");
      await seedDay("2025-05-01", "mood: 4\nsleep-hours: 7");
      await seedDay("2025-05-31", "mood: 5\nsleep-hours: 8");
      await seedDay("2025-06-01", "mood: 1\nsleep-hours: 1");

      await createFrom(recipe("Averages"), "Monthly", "2025-05-01", "Monthly/2025-05.md");

      await expectRows([["4.5", "7.5"]]);
    });

    // The values the queries read are the ones the Routines block writes, on the first go and on a change.
    it("follows a mood recorded and then changed in the Routines block", async () => {
      const day = "Daily/2025-06-02.md";
      await seedEntry(day, `${noteWith("Daily", "2025-06-02", "sleep-hours: 7")}\`\`\`journal-routines\n\`\`\`\n`);
      await recordMood(day, 2);
      await createFrom(recipe("Averages"), "Weekly", "2025-06-02", "Weekly/2025-W23.md");
      await expectRows([["2", "7"]]);

      await recordMood(day, 5);
      await closeAllLeaves();
      await openInReadingMode("Weekly/2025-W23.md");

      await expectRows([["5", "7"]]);
    });

    it("updates an open note when a value changes elsewhere", async () => {
      await seedDay("2025-06-16", "mood: 2\nsleep-hours: 7");
      await createFrom(recipe("Averages"), "Weekly", "2025-06-16", "Weekly/2025-W25.md");
      await expectRows([["2", "7"]]);

      await setProperty("Daily/2025-06-16.md", "mood", 4);

      await expectRows([["4", "7"]]);
    });
  });

  describe("Totals", () => {
    it("adds up a number over the month", async () => {
      await seedDay("2026-02-28", "running: 100");
      await seedDay("2026-03-01", "running: 5.2");
      await seedDay("2026-03-15", "running: 0");
      await seedDay("2026-03-31", "running: 10");
      await seedDay("2026-03-20", "mood: 3");

      await createFrom(recipe("Totals"), "Monthly", "2026-03-01", "Monthly/2026-03.md");

      await expectRows([["15.2", "3"]]);
    });
  });

  describe("Counts of a check", () => {
    it("counts each answer on its own", async () => {
      const answers = ["done", "done", "missed", "skipped"];
      for (const [index, answer] of answers.entries()) await seedDay(`2026-06-0${index + 1}`, `gym: ${answer}`);
      await seedDay("2026-06-05", "mood: 3");

      await createFrom(recipe("Counts of a check"), "Weekly", "2026-06-01", "Weekly/2026-W23.md");

      await expectRows([["2", "1", "1"]]);
    });
  });

  describe("Month by month", () => {
    it("gives each month of the year a row", async () => {
      await seedDay("2022-12-31", "mood: 1\nsleep-hours: 1\ngym: done");
      await seedDay("2023-01-01", "mood: 2\nsleep-hours: 7\ngym: done");
      await seedDay("2023-01-20", "mood: 3\nsleep-hours: 8\ngym: missed");
      await seedDay("2023-12-31", "mood: 5\ngym: done");
      await seedDay("2024-01-01", "mood: 1\nsleep-hours: 1\ngym: done");

      await createFrom(recipe("Month by month"), "Yearly", "2023-01-01", "Yearly/2023.md");

      await expectRows([
        ["2023-01", "2.5", "7.5", "1"],
        ["2023-12", "5", "-", "1"],
      ]);
    });

    it("gives each week a row with the week format the page names", async () => {
      await seedDay("2025-11-03", "mood: 2");
      await seedDay("2025-11-09", "mood: 4");
      await seedDay("2025-11-10", "mood: 5");

      await createFrom(
        recipe("Month by month").replace('"yyyy-MM"', `"kkkk-'W'WW"`),
        "Monthly",
        "2025-11-01",
        "Monthly/2025-11.md",
      );

      await expectRows([
        ["2025-W45", "3", "-", "0"],
        ["2025-W46", "5", "-", "0"],
      ]);
    });
  });

  describe("Best and worst days", () => {
    before(async () => {
      const moods = [3, 1, 5, 2, 4, 2, 3];
      for (const month of ["2026-01", "2024-05"]) {
        for (const [index, mood] of moods.entries()) await seedDay(`${month}-0${index + 1}`, `mood: ${mood}`);
      }
      await seedDay("2026-01-08", "sleep-hours: 4");
    });

    it("lists the five lowest days, the earlier first when two are equal", async () => {
      await createFrom(recipe("Best and worst days"), "Monthly", "2026-01-01", "Monthly/2026-01.md");

      await expectRows([
        ["2026-01-02", "1"],
        ["2026-01-04", "2"],
        ["2026-01-06", "2"],
        ["2026-01-01", "3"],
        ["2026-01-07", "3"],
      ]);
    });

    it("lists the highest once ASC becomes DESC for the mood, as the page says", async () => {
      await createFrom(
        recipe("Best and worst days").replace("SORT mood ASC", "SORT mood DESC"),
        "Monthly",
        "2024-05-01",
        "Monthly/2024-05.md",
      );

      await expectRows([
        ["2024-05-03", "5"],
        ["2024-05-05", "4"],
        ["2024-05-01", "3"],
        ["2024-05-07", "3"],
        ["2024-05-04", "2"],
      ]);
    });
  });

  describe("One routine against another", () => {
    it("compares the mood of days with the check done and the rest, with how many days each has", async () => {
      await seedDay("2025-03-01", "gym: done\nmood: 4");
      await seedDay("2025-03-02", "gym: done\nmood: 5");
      await seedDay("2025-03-03", "gym: missed\nmood: 2");
      await seedDay("2025-03-04", "mood: 3");
      await seedDay("2025-03-05", "gym: done");

      await createFrom(recipe("One routine against another"), "Monthly", "2025-03-01", "Monthly/2025-03.md");

      await expectRows([
        ["Gym days", "4.5", "2"],
        ["Other days", "2.5", "2"],
      ]);
    });

    it("splits by a number, with an unrecorded one among the other days", async () => {
      await seedDay("2025-02-01", "sleep-hours: 7\nmood: 5");
      await seedDay("2025-02-02", "sleep-hours: 5\nmood: 2");
      await seedDay("2025-02-03", "mood: 3");

      await createFrom(
        recipe("One routine against another").replace('gym = "done"', "sleep-hours >= 7"),
        "Monthly",
        "2025-02-01",
        "Monthly/2025-02.md",
      );

      await expectRows([
        ["Gym days", "5", "1"],
        ["Other days", "2.5", "2"],
      ]);
    });
  });

  describe("review templates", () => {
    it("Weekly review sums the week up", async () => {
      await seedDay("2025-10-06", "mood: 4\nsleep-hours: 7\ngym: done");
      await seedDay("2025-10-13", "mood: 1\nsleep-hours: 1\ngym: done");

      await createFrom(recipe("Weekly review"), "Weekly", "2025-10-06", "Weekly/2025-W41.md");

      await expectRows([["4", "7", "1"]]);
      await expectPlainNote("Weekly/2025-W41.md");
    });

    it("Monthly review sums the month up and lists its lowest days", async () => {
      await seedDay("2025-09-01", "mood: 4\nsleep-hours: 7\ngym: done");
      await seedDay("2025-09-30", "mood: 2\nsleep-hours: 6");

      await createFrom(recipe("Monthly review"), "Monthly", "2025-09-01", "Monthly/2025-09.md");

      await expectRows([
        ["3", "6.5", "1"],
        ["2025-09-30", "2"],
        ["2025-09-01", "4"],
      ]);
      await expectPlainNote("Monthly/2025-09.md");
    });

    it("Yearly review shows the year month by month", async () => {
      await seedDay("2021-02-10", "mood: 3\nsleep-hours: 7\ngym: done");
      await seedDay("2021-11-10", "mood: 4\nsleep-hours: 8\ngym: missed");

      await createFrom(recipe("Yearly review"), "Yearly", "2021-01-01", "Yearly/2021.md");

      await expectRows([
        ["2021-02", "3", "7", "1"],
        ["2021-11", "4", "8", "0"],
      ]);
      await expectPlainNote("Yearly/2021.md");
    });
  });

  // A new query on the page has to be named here, next to the test that runs it.
  it("has a test for every query on the page", () => {
    const queried = manualFences("recipes.md")
      .filter(({ info }) => info === "dataview" || info === "dataviewjs")
      .map(({ heading }) => heading);

    expect(queried.toSorted()).toEqual(
      [
        "Averages",
        "Best and worst days",
        "Counts of a check",
        "Month by month",
        "Monthly review",
        "Monthly review",
        "One routine against another",
        "Totals",
        "Weekly review",
        "Yearly review",
      ].toSorted(),
    );
  });
});
