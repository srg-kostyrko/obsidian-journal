import * as v from "valibot";
import { beforeAll, describe, expect, it } from "vitest";

import { initLocale } from "@/i18n";
import { journalsCoreModule } from "@/journals/module";
import { shelvesCoreModule } from "@/shelves/module";
import { testContainer } from "@/testing";
import { icons } from "@/ui/icons";

import { readBlockConfig } from "../../define-view-block";
import { viewsCoreModule } from "../../module";
import { ViewBlockDefinitionToken } from "../../tokens";

import { routinesViewBlock } from "./routines-view-block";

describe("routinesViewBlock", () => {
  beforeAll(() => initLocale("en"));

  it("is registered with the view block token", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule, shelvesCoreModule, viewsCoreModule],
      data: { journals: {}, shelves: {}, views: {} },
    });
    expect(harness.resolve(ViewBlockDefinitionToken)).toContain(routinesViewBlock);
  });

  it("identifies itself", () => {
    expect(routinesViewBlock.key).toBe("routines");
    expect(routinesViewBlock.icon).toBe(icons.entity.routine);
  });

  it("defaults to rows and no filters", () => {
    expect(routinesViewBlock.defaultConfig).toEqual({ layout: "rows" });
    expect(v.parse(routinesViewBlock.schema, {})).toEqual({ layout: "rows" });
  });

  it("repairs an invalid layout to rows", () => {
    expect(readBlockConfig(routinesViewBlock, { layout: "grid" })?.value).toEqual({ layout: "rows" });
  });

  it("keeps stored journals and routine pairs", () => {
    const routines = [{ journal: "Daily", id: "r_a" }];
    expect(v.parse(routinesViewBlock.schema, { layout: "inline", journals: ["Daily"], routines })).toEqual({
      layout: "inline",
      journals: ["Daily"],
      routines,
    });
  });

  it("climbs past a malformed routine entry rather than widening it to every routine", () => {
    expect(readBlockConfig(routinesViewBlock, { layout: "rows", routines: ["r_a"] })).toBeUndefined();
    expect(
      readBlockConfig(routinesViewBlock, { layout: "rows", routines: [{ journal: "", id: "r_a" }] }),
    ).toBeUndefined();
  });

  it("summarizes the layout, then each filter's count", () => {
    expect(routinesViewBlock.summary?.({ layout: "rows" })).toBe("Rows");
    expect(
      routinesViewBlock.summary?.({ layout: "inline", journals: ["a", "b"], routines: [{ journal: "a", id: "r" }] }),
    ).toBe("Inline · 2 journals · 1 routine");
  });

  describe("renameJournal", () => {
    it("renames the journals filter and every picked routine of that journal", () => {
      expect(
        routinesViewBlock.renameJournal?.(
          {
            layout: "rows",
            journals: ["Daily", "Work"],
            routines: [
              { journal: "Daily", id: "r1" },
              { journal: "Work", id: "r2" },
            ],
          },
          "Daily",
          "Diary",
        ),
      ).toEqual({
        layout: "rows",
        journals: ["Diary", "Work"],
        routines: [
          { journal: "Diary", id: "r1" },
          { journal: "Work", id: "r2" },
        ],
      });
    });

    it("keeps a missing filter missing rather than materializing an empty one", () => {
      expect(routinesViewBlock.renameJournal?.({ layout: "inline" }, "Daily", "Diary")).toEqual({ layout: "inline" });
    });
  });
});
