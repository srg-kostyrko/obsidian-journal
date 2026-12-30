import { readFileSync } from "node:fs";
import path from "node:path";

import { fenceBlocks, scanMarkdown, stripHeadingId } from "../../scripts/docs-markdown.mjs";

import { ManualRecipeMissingError } from "./errors.js";

export interface ManualFence {
  heading: string;
  info: string;
  body: string;
}

export function manualText(page: string): string {
  return readFileSync(path.resolve("docs/user", page), "utf8");
}

/** Every fence of a manual page, nested ones included, with the heading it sits under. */
export function manualFences(page: string): ManualFence[] {
  const text = manualText(page);
  const headings = scanMarkdown(text).lines.filter(({ line, fenced }) => !fenced && /^#{1,6}\s/.test(line));
  return fenceBlocks(text).map(({ lineno, info, body }) => {
    const heading = headings.findLast((candidate) => candidate.lineno < lineno)?.line ?? "";
    return { heading: stripHeadingId(heading).replace(/^#+\s+/, ""), info, body };
  });
}

/** The template a recipe tells the reader to copy: the one `markdown` fence under its heading. */
export function recipe(heading: string): string {
  const matches = manualFences("recipes.md").filter((fence) => fence.heading === heading && fence.info === "markdown");
  const [match] = matches;
  if (match === undefined || matches.length > 1) throw new ManualRecipeMissingError(heading, matches.length);
  return match.body;
}
