import type { AnchorString } from "./types";
import type { moment } from "obsidian";

const DECIMAL_DIGIT = /\p{Nd}/u;

/**
 * Rewrites every Unicode decimal digit (Nd) as its ASCII digit.
 *
 * Decimal digit blocks are contiguous runs whose offsets align with 0–9. Counting back to the
 * start of the run and taking the offset mod 10 handles a single block as well as adjacent
 * mathematical digit blocks without carrying a Unicode table.
 */
export function toAsciiDigits(input: string): string {
  return input.replaceAll(/\p{Nd}/gu, (digit) => {
    // Number() only satisfies the type: an Nd regex match is one non-empty code point.
    const codePoint = Number(digit.codePointAt(0));
    if (codePoint <= 0x39) return digit;
    let start = codePoint;
    while (start > 0 && DECIMAL_DIGIT.test(String.fromCodePoint(start - 1))) start--;
    return String((codePoint - start) % 10);
  });
}

/** Formats a moment as the plugin's internal anchor, independent of the active locale's digits. */
export function anchorFromMoment(m: Pick<moment.Moment, "year" | "month" | "date">): AnchorString {
  const year = String(m.year()).padStart(4, "0");
  const month = String(m.month() + 1).padStart(2, "0");
  const day = String(m.date()).padStart(2, "0");
  return `${year}-${month}-${day}` as AnchorString;
}
