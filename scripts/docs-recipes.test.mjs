import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { fenceBlocks, scanMarkdown, stripHeadingId } from "./docs-markdown.mjs";

const page = readFileSync("docs/user/recipes.md", "utf8");
const spec = readFileSync("e2e-tests/interop/recipes.e2e.ts", "utf8");

function queriedHeadings() {
  const headings = scanMarkdown(page).lines.filter(({ line, fenced }) => !fenced && /^#{1,6}\s/.test(line));
  const queries = fenceBlocks(page).filter(({ info }) => info === "dataview" || info === "dataviewjs");
  const above = queries.map(({ lineno }) => headings.findLast((heading) => heading.lineno < lineno)?.line ?? "");
  return [...new Set(above.map((line) => stripHeadingId(line).replace(/^#+\s+/, "")))];
}

describe("routine recipes in the manual", () => {
  it("are each run by the e2e spec", () => {
    const headings = queriedHeadings();

    expect(headings).toContain("Averages");
    expect(headings.filter((heading) => !spec.includes(`recipe("${heading}")`))).toEqual([]);
  });
});
