import { moment } from "obsidian";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { CalendarDate } from "./calendar-date";
import { DayPeriod } from "./period-day";
import { MonthPeriod } from "./period-month";
import { date, installTestCalendar } from "./testing";

const NATIVE_DATE = "٢٠٢٦-١١-٠٧";

describe("date parsing and formatting under an Arabic native-digit locale", () => {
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

  it("keeps CalendarDate anchors ASCII while display formatting stays native", () => {
    const value = date("2026-11-07");
    expect(value.toAnchor()).toBe("2026-11-07");
    expect(value.format("YYYY-MM-DD")).toBe(NATIVE_DATE);
    expect(CalendarDate.today().toAnchor()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("reads native-digit input and keeps its anchor ASCII", () => {
    const parsed = CalendarDate.parse(NATIVE_DATE);
    expect(parsed.isOk()).toBe(true);
    if (!parsed.isOk()) return;
    expect(parsed.value.toAnchor()).toBe("2026-11-07");
    expect(parsed.value.format("YYYY-MM-DD")).toBe(NATIVE_DATE);
  });

  it("steps and enumerates periods with ASCII anchors", () => {
    const day = DayPeriod.containing(date("2026-11-07"));
    expect(day.next().anchor.toAnchor()).toBe("2026-11-08");

    const month = MonthPeriod.containing(date("2026-11-07"));
    const days = [...month.days()].map((d) => d.toAnchor());
    expect(days).toHaveLength(30);
    expect(days[0]).toBe("2026-11-01");
    expect(days.at(-1)).toBe("2026-11-30");
    expect(month.next().anchor.toAnchor()).toBe("2026-12-01");
  });
});
