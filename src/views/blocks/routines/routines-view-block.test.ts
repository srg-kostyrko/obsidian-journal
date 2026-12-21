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

  it("keeps stored journals and routines", () => {
    expect(v.parse(routinesViewBlock.schema, { layout: "inline", journals: ["Daily"], routines: ["r_a"] })).toEqual({
      layout: "inline",
      journals: ["Daily"],
      routines: ["r_a"],
    });
  });

  it("summarizes the layout, then each filter's count", () => {
    expect(routinesViewBlock.summary?.({ layout: "rows" })).toBe("Rows");
    expect(routinesViewBlock.summary?.({ layout: "inline", journals: ["a", "b"], routines: ["r"] })).toBe(
      "Inline · 2 journals · 1 routine",
    );
  });
});
