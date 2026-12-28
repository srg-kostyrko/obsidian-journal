import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { installTestCalendar } from "@/calendar/testing";
import type { VaultPath } from "@/infrastructure/host";
import { testContainer } from "@/testing";

import { FrontmatterService } from "./frontmatter";
import { journalsCoreModule } from "./module";
import { fixedJournal, unwrap } from "./testing";

const NATIVE_DATE = "٢٠٢٦-١١-٠٧";

describe("native-digit frontmatter dates under a non-native locale", () => {
  let teardown: (() => void) | undefined;

  beforeAll(() => {
    teardown = installTestCalendar().teardown;
  });

  afterAll(() => {
    teardown?.();
  });

  it("reads an Arabic-digit date written on another device", async () => {
    const { resolve } = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    const fm = resolve(FrontmatterService);

    const entry = unwrap(
      fm.parseEntry("D/2026-11-07.md" as VaultPath, { journal: "daily", "journal-date": NATIVE_DATE }),
    );
    expect(entry.anchor).toBe("2026-11-07");
  });
});
