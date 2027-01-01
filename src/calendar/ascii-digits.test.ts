import { describe, expect, it } from "vitest";

import { toAsciiDigits } from "./ascii-digits";

describe("toAsciiDigits", () => {
  it.each([
    ["Arabic-Indic", "٠١٢٣٤٥٦٧٨٩"],
    ["Extended Arabic-Indic", "۰۱۲۳۴۵۶۷۸۹"],
    ["Bengali", "০১২৩৪৫৬৭৮৯"],
    ["Devanagari", "०१२३४५६७८९"],
    ["Tamil", "௦௧௨௩௪௫௬௭௮௯"],
    ["Khmer", "០១២៣៤៥៦៧៨៩"],
    ["East Asian wide", "０１２３４５６７８９"],
    ["mathematical bold", "𝟎𝟏𝟐𝟑𝟒𝟓𝟔𝟕𝟖𝟗"],
    ["mathematical double-struck", "𝟘𝟙𝟚𝟛𝟜𝟝𝟞𝟟𝟠𝟡"],
  ])("rewrites %s digits as ASCII", (_name, digits) => {
    expect(toAsciiDigits(digits)).toBe("0123456789");
  });

  it("leaves ASCII dates and separators untouched", () => {
    expect(toAsciiDigits("2026-11-07")).toBe("2026-11-07");
  });
});
