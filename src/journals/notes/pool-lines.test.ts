import { describe, expect, it } from "vitest";

import { CalendarDate } from "@/calendar";
import { anchor } from "@/calendar/testing";

import { lineAt, poolLinesOf, positionInYear } from "./pool-lines";

const on = (date: string): CalendarDate => CalendarDate.fromAnchor(anchor(date));

describe("poolLinesOf", () => {
  it("skips frontmatter, headings, blank lines and horizontal rules", () => {
    const pool = "---\ntags: pool\n---\n# Evening\n\nWhat went well?\n\n---\n* * *\n## More\nWho helped?\n";
    expect(poolLinesOf(pool)).toEqual(["What went well?", "Who helped?"]);
  });

  it.each([
    ["- What went well?"],
    ["* What went well?"],
    ["+ What went well?"],
    ["12. What went well?"],
    ["3) What went well?"],
    ["- [ ] What went well?"],
    ["- [x] What went well?"],
    ["\t- What went well?"],
  ])("strips the list marker from %j", (line) => {
    expect(poolLinesOf(line)).toEqual(["What went well?"]);
  });

  it("skips a line holding only a marker", () => {
    expect(poolLinesOf("-\n- [ ]\n1.\n- \nWho helped?")).toEqual(["Who helped?"]);
  });

  it.each([["#gratitude today?"], ["-5 degrees: how was it?"], ["2026 in one word?"], ["*Really* well?"]])(
    "keeps %j whole",
    (line) => {
      expect(poolLinesOf(line)).toEqual([line]);
    },
  );

  it("keeps a link that opens a list item", () => {
    expect(poolLinesOf("- [a](https://example.com) b")).toEqual(["[a](https://example.com) b"]);
  });

  it("skips a heading underlined with equals signs", () => {
    expect(poolLinesOf("Evening\n=======\nWhat went well?\nWho helped?")).toEqual(["What went well?", "Who helped?"]);
  });

  it("keeps lines separated by horizontal rules", () => {
    expect(poolLinesOf("What went well?\n---\nWho helped?")).toEqual(["What went well?", "Who helped?"]);
  });

  it("leaves no carriage return on a line from a CRLF note", () => {
    expect(poolLinesOf("---\r\na: 1\r\n---\r\n- One\r\nTwo\r\n")).toEqual(["One", "Two"]);
  });
});

describe("positionInYear", () => {
  it.each([
    ["2026-01-01", 1],
    ["2026-02-28", 59],
    ["2028-02-29", 59],
    ["2026-03-01", 60],
    ["2028-03-01", 60],
    ["2026-12-31", 365],
    ["2028-12-31", 365],
  ])("numbers the day %s as %i", (date, position) => {
    expect(positionInYear("day", on(date))).toBe(position);
    expect(positionInYear("custom", on(date))).toBe(position);
  });

  it("numbers every day of a common year once", () => {
    const positions = Array.from({ length: 365 }, (_, index) =>
      positionInYear("day", on("2026-01-01").shift(index, "d")),
    );
    expect(positions).toEqual(Array.from({ length: 365 }, (_, index) => index + 1));
  });

  it("numbers a week in its own year when it straddles New Year", () => {
    expect(positionInYear("week", on("2026-12-31"))).toBe(53);
    expect(positionInYear("week", on("2027-01-07"))).toBe(1);
  });

  it("numbers months, quarters and years", () => {
    expect(positionInYear("month", on("2026-11-01"))).toBe(11);
    expect(positionInYear("quarter", on("2026-10-01"))).toBe(4);
    expect(positionInYear("quarter", on("2026-03-31"))).toBe(1);
    expect(positionInYear("year", on("2026-01-01"))).toBe(2026);
  });
});

describe("lineAt", () => {
  it("wraps around a pool shorter than the position", () => {
    expect(lineAt(["a", "b", "c"], 3)).toBe("c");
    expect(lineAt(["a", "b", "c"], 4)).toBe("a");
  });

  it("finds nothing in an empty pool", () => {
    expect(lineAt([], 1)).toBeUndefined();
  });
});
