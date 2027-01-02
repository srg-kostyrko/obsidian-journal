import { hiddenLines } from "./hidden-lines";
import { lineHasTag } from "./line-tags";
import { ancestorsOf, indentOf } from "./subtree";

import type { BlockGroup } from "./plan";

const ATX_HEADING = /^[ \t]*(#{1,6})(?=[ \t]|$)(.*)$/u;
// Obsidian's heading text: trailing whitespace and a whitespace-preceded closing #-run go.
const ATX_CLOSING = /(?:^|[ \t])[ \t#]*$/u;
const HEADING_UNDERLINE = /^[ \t]*(=+|-+)[ \t]*$/u;
const LIST_OR_QUOTE = /^[ \t]*(?:>|(?:[-*+]|\d+[.)])(?:[ \t]|$))/u;
const THEMATIC_BREAK = /^[ \t]*(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/u;
const MAX_HEADING_INDENT = 3;

interface HeadingAt {
  readonly index: number;
  readonly level: number;
  readonly text: string;
}

const isBlank = (line: string): boolean => line.trim() === "";

// A heading inside a comment is hidden: inserting under it would hide the inserted tasks too.
function scanHeadings(lines: readonly string[]): HeadingAt[] {
  const hidden = hiddenLines(lines);
  const found: HeadingAt[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (hidden.has(i)) continue;
    const line = lines[i] ?? "";
    // Four spaces start an indented code block, not a heading.
    if (indentOf(line) > MAX_HEADING_INDENT) continue;
    const atx = ATX_HEADING.exec(line);
    if (atx !== null) {
      const text = (atx[2] ?? "").replace(ATX_CLOSING, "").trim();
      found.push({ index: i, level: (atx[1] ?? "").length, text });
      continue;
    }
    if (line.trim() === "" || LIST_OR_QUOTE.test(line) || THEMATIC_BREAK.test(line)) continue;
    const underlineLine = lines[i + 1];
    if (underlineLine === undefined || hidden.has(i + 1) || indentOf(underlineLine) > MAX_HEADING_INDENT) {
      continue;
    }
    const underline = HEADING_UNDERLINE.exec(underlineLine);
    if (underline === null) continue;
    const marks = underline[1] ?? "";
    found.push({ index: i, level: marks.startsWith("=") ? 1 : 2, text: line.trim() });
    i++;
  }
  return found;
}

function lastNonBlank(lines: readonly string[], from: number, to: number): number {
  for (let i = to - 1; i >= from; i--) {
    if (!isBlank(lines[i] ?? "")) return i;
  }
  return from - 1;
}

function insertionIndex(lines: readonly string[], group: BlockGroup, targetHeading: string): number {
  const headings = scanHeadings(lines);
  const wanted = [group.heading, targetHeading].filter((h): h is string => h !== null && h !== "");
  for (const text of wanted) {
    const at = headings.findIndex((h) => h.text === text);
    const heading = headings[at];
    if (!heading) continue;
    // Any next heading ends the section's own lines: a child heading opens a subsection whose items
    // are not this section's, and an equal or higher one ends the section.
    const end = headings.at(at + 1)?.index ?? lines.length;
    return lastNonBlank(lines, heading.index + 1, end) + 1;
  }
  return lastNonBlank(lines, 0, lines.length) + 1;
}

interface Segment {
  text: string;
  term: string;
}

function segmentsOf(target: string): Segment[] {
  const pieces = target.split("\n");
  const last = pieces.pop() ?? "";
  const segments = pieces.map((piece): Segment =>
    piece.endsWith("\r") ? { text: piece.slice(0, -1), term: "\r\n" } : { text: piece, term: "\n" },
  );
  if (last !== "") segments.push({ text: last, term: "" });
  return segments;
}

/** Inserts each group's lines under its matching heading, else the configured heading, else the end; a section's lines end at its first subheading. */
export function placeGroups(target: string, groups: readonly BlockGroup[], targetHeading: string): string {
  const eol = target.includes("\r\n") ? "\r\n" : "\n";
  const segments = segmentsOf(target);
  for (const group of groups) {
    if (group.lines.length === 0) continue;
    const at = insertionIndex(
      segments.map((seg) => seg.text.replace(/\r$/, "")),
      group,
      targetHeading,
    );
    const inserted = group.lines.map((line): Segment => ({ text: line.replace(/\r$/, ""), term: eol }));
    const previous = segments[at - 1];
    if (at === segments.length && previous?.term === "") {
      previous.term = previous.text.endsWith("\r") ? "\n" : eol;
      const final = inserted.at(-1);
      if (final) final.term = "";
    }
    segments.splice(at, 0, ...inserted);
  }
  return segments.map((seg) => seg.text + seg.term).join("");
}

const comparable = (line: string): string => line.replace(/\r$/, "").trimEnd();

/**
 * Whether `target` already holds `lines` as written, in one run that starts outside example text and
 * under no parent stamped with `rolledMarker`.
 */
export function holdsAll(target: string, lines: readonly string[], rolledMarker: string): boolean {
  const targetLines = target.split("\n");
  const hidden = hiddenLines(targetLines);
  const held = targetLines.map(comparable);
  const wanted = lines.map(comparable);
  // Only the root has to be a live line: a fence or comment nested in the task is carried whole, so
  // it matches as written. A copy under a stamped parent reads as rolled itself, so it is not live.
  const live = (start: number): boolean =>
    !hidden.has(start) &&
    ancestorsOf(targetLines, start).every((ancestor) => !lineHasTag(targetLines[ancestor] ?? "", rolledMarker));
  return held.some((_, start) => wanted.every((line, offset) => held[start + offset] === line) && live(start));
}
