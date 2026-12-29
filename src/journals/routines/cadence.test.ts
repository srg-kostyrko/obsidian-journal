import { describe, expect, it } from "vitest";

import { judgeCadence, type Cadence, type CadenceDay } from "./cadence";

const ANSWERS = { d: "done", s: "skipped", ".": "none" } as const;

/** One mark per day from Sunday: `d` done, `s` skipped, `.` neither. */
function week(days: string): CadenceDay[] {
  return days.split(" ").map((letter, weekday) => ({ weekday, answer: ANSWERS[letter as keyof typeof ANSWERS] }));
}

const three: Cadence = { type: "times", per: "week", times: 3 };
const daily: Cadence = { type: "times", per: "week", times: 7 };
const monWedFri: Cadence = { type: "weekdays", weekdays: [1, 3, 5] };

describe("judgeCadence", () => {
  it.each([
    ["counts towards the goal", three, "d d s . . . .", { done: 2, target: 3, met: false, excused: false }],
    ["keeps counting past the goal", three, "d d d d . . .", { done: 4, target: 3, met: true, excused: false }],
    [
      "shrinks a goal the skips leave no room for",
      daily,
      "d d d d d s .",
      { done: 5, target: 6, met: false, excused: false },
    ],
    ["meets a shrunken goal", three, "s s s s s d d", { done: 2, target: 2, met: true, excused: false }],
    ["excuses a period skipped whole", three, "s s s s s s s", { done: 0, target: 0, met: false, excused: true }],
    [
      "takes a skipped due day off the goal",
      monWedFri,
      ". d . s . . .",
      { done: 1, target: 2, met: false, excused: false },
    ],
    ["ignores days that are not due", monWedFri, "d . d . d . s", { done: 0, target: 3, met: false, excused: false }],
    ["excuses due days all skipped", monWedFri, "d s . s . s .", { done: 0, target: 0, met: false, excused: true }],
  ])("%s", (_name, cadence, days, expected) => {
    expect(judgeCadence(cadence, week(days))).toEqual({ period: "week", ...expected });
  });

  it("gives no verdict when no day can count", () => {
    expect(judgeCadence(monWedFri, [{ weekday: 0, answer: "done" }])).toBeUndefined();
    expect(judgeCadence(three, [])).toBeUndefined();
  });

  it("judges a monthly goal by month", () => {
    const verdict = judgeCadence({ type: "times", per: "month", times: 10 }, week("d . . . . . ."));

    expect(verdict).toMatchObject({ period: "month", done: 1, target: 7 });
  });
});
