import { $, browser, expect } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";
import { waitForSettings } from "../support/plugin-data.js";
import {
  clickDialogButton,
  clickIcon,
  closeSettings,
  expandSection,
  openSettings,
  waitForDialogClosed,
  waitForModalOpen,
} from "../support/settings.js";
import { seedNote, waitForFrontmatter } from "../support/vault.js";
import { waitForState } from "../support/wait.js";

import { dayAnchor, note } from "./decorations.js";
import { MONTH_VIEW, openSeededCalendarView } from "./view.js";

// A text is only worth drawing if it fits, and only a real layout engine can say whether it does. The
// sidebar opens narrower than the 28em a calendar counts as narrow below, so that is the default here.

const waterDay = dayAnchor(9);
const stepsDay = dayAnchor(11);
const crowdedDay = dayAnchor(13);
const sleepDay = dayAnchor(15);
const dottedDay = dayAnchor(17);
const centeredDay = dayAnchor(19);

type Values = Record<string, number>;

async function record(anchor: string, values: Values): Promise<void> {
  const path = `${anchor}.md`;
  const lines = Object.entries(values).map(([key, value]) => `${key}: ${value}`);
  await seedNote(path, note("daily", anchor, "", lines));
  await waitForFrontmatter(
    path,
    (frontmatter) => Object.entries(values).every(([key, value]) => frontmatter[key] === value),
    `waited for ${path} to parse its values`,
  );
}

interface ShownText {
  text: string;
  cut: boolean;
  left: number;
  right: number;
}

// Rendered text only: the wording for the other width stays in the document, undisplayed.
function textsOn(anchor: string): Promise<ShownText[]> {
  return browser.execute(
    (root: string, at: string) =>
      [...document.querySelectorAll<HTMLElement>(`${root} [data-anchor="${CSS.escape(at)}"] .text-decoration`)]
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => {
          const box = element.getBoundingClientRect();
          const drawn = [...element.children].find((part) => part.getClientRects().length > 0) ?? element;
          return {
            text: drawn.textContent.trim(),
            cut: element.scrollWidth > element.clientWidth,
            left: box.left,
            right: box.right,
          };
        }),
    MONTH_VIEW,
    anchor,
  );
}

async function waitForTexts(anchor: string, expected: readonly string[]): Promise<ShownText[]> {
  let shown: ShownText[] = [];
  await waitForState(
    async () => {
      shown = await textsOn(anchor);
      return shown.map(({ text }) => text).toSorted();
    },
    (texts) => JSON.stringify(texts) === JSON.stringify(expected.toSorted()),
    `waited for ${anchor} to show ${expected.join(", ")}`,
  );
  return shown;
}

interface Span {
  left: number;
  right: number;
}

function dotsOn(anchor: string): Promise<Span[]> {
  return browser.execute(
    (root: string, at: string) =>
      [...document.querySelectorAll(`${root} [data-anchor="${CSS.escape(at)}"] .shape-decoration`)].map((dot) => {
        const { left, right } = dot.getBoundingClientRect();
        return { left, right };
      }),
    MONTH_VIEW,
    anchor,
  );
}

function rowHeights(): Promise<number[]> {
  return browser.execute(
    (root: string) =>
      [...document.querySelectorAll(`${root} .notes-month-view__day`)].map((cell) =>
        Math.round(cell.getBoundingClientRect().height),
      ),
    MONTH_VIEW,
  );
}

async function forceCalendarWidth(width: string): Promise<void> {
  await browser.execute(
    (root: string, forced: string) => {
      const view = document.querySelector<HTMLElement>(root);
      if (view) view.style.width = forced;
    },
    MONTH_VIEW,
    width,
  );
}

describe("a routine's text in a calendar cell", () => {
  before(async () => {
    await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-routine-text", plugins: ["journals"] });
    await openSettings();
    await clickIcon(m.journal_dashboard_edit({ name: "daily" }));
    await expandSection(m.journal_routine_section_title());
    await $(".routine-row*=Water").$(`[aria-label="${m.journal_routine_create_decoration()}"]`).click();
    await waitForModalOpen();
    await clickDialogButton(m.common_action_create());
    await waitForDialogClosed();
    await waitForSettings(
      (settings) => settings.journals?.daily?.decorations?.length === 6,
      "the decoration made from the number was not saved",
    );
    await closeSettings();
    await openSeededCalendarView();
  });

  it("follows the note, in the cell and in its tooltip", async () => {
    await record(waterDay, { water: 6 });
    await waitForTexts(waterDay, ["6 glasses"]);

    await record(waterDay, { water: 7 });
    await waitForTexts(waterDay, ["7 glasses"]);

    const label = await $(`${MONTH_VIEW} .notes-month-view__day[data-anchor="${waterDay}"]`).getAttribute("aria-label");
    expect(label?.endsWith(m.decoration_text_entry({ name: "Water", value: "7 glasses" }))).toBe(true);
  });

  it("gives a text alone in its row the whole width of the cell", async () => {
    await record(stepsDay, { steps: 10_432 });
    const [steps] = await waitForTexts(stepsDay, ["10432"]);
    expect(steps.cut).toBe(false);
  });

  it("cuts two texts that do not fit side by side instead of overlapping them", async () => {
    await record(crowdedDay, { steps: 1_043_210_432, pages: 120 });
    const shown = await waitForTexts(crowdedDay, ["1043210432", "120 pages read"]);
    const [left, right] = shown.toSorted((a, b) => a.left - b.left);
    expect(left.right).toBeLessThanOrEqual(right.left);
    expect(shown.some(({ cut }) => cut)).toBe(true);
  });

  it("keeps a long centered text clear of the marks on both sides of it", async () => {
    await record(dottedDay, { water: 1234, streak: 3 });
    const [text] = await waitForTexts(dottedDay, ["1234 glasses"]);
    const dots = await dotsOn(dottedDay);
    const [left, right] = dots.toSorted((a, b) => a.left - b.left);
    expect(left.right).toBeLessThanOrEqual(text.left);
    expect(text.right).toBeLessThanOrEqual(right.left);
  });

  it("shares the row between a centered text and one beside it", async () => {
    await record(centeredDay, { water: 1234, pages: 120 });
    const shown = await waitForTexts(centeredDay, ["1234 glasses", "120 pages read"]);
    const [side, center] = shown.toSorted((a, b) => a.left - b.left);
    expect(side.right).toBeLessThanOrEqual(center.left);
    const widths = [side.right - side.left, center.right - center.left];
    expect(Math.min(...widths)).toBeGreaterThan(Math.max(...widths) / 2);
  });

  it("keeps every row the same height, with values and without", async () => {
    await waitForTexts(waterDay, ["7 glasses"]);
    const heights = await rowHeights();
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
  });

  it("switches to the text for narrow calendars by the calendar's own width", async () => {
    await record(sleepDay, { sleep: 7 });
    await waitForTexts(sleepDay, ["7h"]);
    await forceCalendarWidth("40em");
    await waitForTexts(sleepDay, ["7 hours"]);
    await forceCalendarWidth("");
    await waitForTexts(sleepDay, ["7h"]);
  });
});
