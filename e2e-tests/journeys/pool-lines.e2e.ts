import { browser, expect } from "@wdio/globals";

import { openViaUri } from "../support/uri.js";
import { contentOf, seedNote, waitForFrontmatter, waitForJournalFrontmatter } from "../support/vault.js";

const QUESTIONS = Array.from({ length: 365 }, (_, index) => `- Question ${index + 1}: how was {{date:YYYY}}?`);

describe("template lines from a pool note", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-daily-template", plugins: ["journals"] });
    await seedNote("Prompts/Evening.md", `# Evening\n\n${QUESTIONS.join("\n")}\n`);
    await seedNote("Prompts/Pair.md", "left\nright\n");
    await seedNote(
      "Templates/daily.md",
      [
        "---",
        "question: {{line_of_year(Prompts/Evening)}}",
        "---",
        "## {{line_of_year(Prompts/Evening)}}",
        "{{random_line(Prompts/Pair)}}+{{random_line(Prompts/Pair)}}",
        "{{random_line(Prompts/Gone)}}",
        "",
      ].join("\n"),
    );
  });

  for (const date of ["2027-03-01", "2028-03-01"]) {
    it(`writes the same question into the note for ${date} as in any other year`, async () => {
      await openViaUri({ journal: "daily", date });
      await waitForJournalFrontmatter(`${date}.md`, { journal: "daily", date });

      const question = `Question 60: how was ${date.slice(0, 4)}?`;
      await waitForFrontmatter(
        `${date}.md`,
        (frontmatter) => frontmatter.question === question,
        "waited for the question to read back from its property",
      );
      const content = await contentOf(`${date}.md`);
      expect(content).toContain(`## ${question}\n`);
      expect(content).toMatch(/^(left\+right|right\+left)$/m);
      expect(content).toContain("{{random_line(Prompts/Gone)}}");
    });
  }
});
