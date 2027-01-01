import { moment } from "obsidian";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AnchorString } from "@/calendar";
import { installTestCalendar } from "@/calendar/testing";
import type { VaultPath } from "@/infrastructure/host";
import { testContainer } from "@/testing";

import { CycleService } from "./cycle";
import { FrontmatterService } from "./frontmatter";
import { journalsCoreModule } from "./module";
import { customJournal, fixedJournal, unwrap } from "./testing";

const NATIVE_DATE = "٢٠٢٦-١١-٠٧";

describe("journal frontmatter and cycles under an Arabic native-digit locale", () => {
  let prior: string;

  beforeAll(async () => {
    // @ts-expect-error -- moment ships no type declarations for its locale subpath modules.
    await import("moment/locale/ar");
    prior = moment.locale();
    moment.locale("ar");
    installTestCalendar();
  });

  afterAll(() => {
    moment.locale(prior);
  });

  it("reads legacy native-digit frontmatter dates into ASCII anchors and writes them back as ASCII", async () => {
    const { resolve } = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    const fm = resolve(FrontmatterService);

    const entry = unwrap(
      fm.parseEntry("D/2026-11-07.md" as VaultPath, { journal: "daily", "journal-date": NATIVE_DATE }),
    );
    expect(entry.anchor).toBe("2026-11-07");

    const writer = fm.writeMutator("daily", { journalName: "daily", anchor: entry.anchor });
    expect(writer.isOk()).toBe(true);
    if (!writer.isOk()) return;
    const out: Record<string, unknown> = {};
    writer.value(out);
    expect(out["journal-date"]).toBe("2026-11-07");
  });

  it("steps fixed and custom cycles into ASCII anchors", async () => {
    const { resolve } = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: {
          daily: fixedJournal("daily", { type: "day" }),
          monthly: customJournal("monthly", "month", 1, "2026-01-31"),
        },
      },
    });
    const cycles = resolve(CycleService);

    expect(unwrap(cycles.nextAnchor("daily", "2026-11-07" as AnchorString))).toBe("2026-11-08");
    expect(unwrap(cycles.anchorAtOffset("monthly", "2026-11-07" as AnchorString, 1))).toBe("2026-12-31");
  });
});
