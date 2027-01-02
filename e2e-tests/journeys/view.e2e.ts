import { $, $$, browser, expect } from "@wdio/globals";
import { obsidianPage } from "wdio-obsidian-service";

import { m } from "../../src/i18n/paraglide/messages.js";
import { paletteCount } from "../support/commands.js";
import { NoFreeDayError, NoSpilloverDayError } from "../support/errors.js";
import { waitForNotice } from "../support/notices.js";
import {
  clickDialogButton,
  clickIcon,
  closeSettings,
  expandSection,
  openSettings,
  waitForDialogClosed,
  waitForModalOpen,
} from "../support/settings.js";
import {
  activeNotePath,
  closePopoutWindows,
  noteExists,
  openNote,
  renameNote,
  seedNote,
  todayAnchor,
  waitForActiveNote,
  waitForActiveNoteIn,
  waitForFrontmatter,
  waitForJournalFrontmatter,
  writeNote,
} from "../support/vault.js";
import { waitForState } from "../support/wait.js";

import {
  DECO_DAY,
  EXPLAIN_MENU_ITEM,
  STYLE_HEX,
  assertDecorationMatrix,
  closeAnyMenu,
  dayAnchor,
  expectBackgroundCleared,
  expectBackgroundHex,
  expectBorderTop,
  expectDecorated,
  expectTextHex,
  expectUndecorated,
  menuItemTitles,
  note,
  rightClickCell,
  seedDecorationFixture,
} from "./decorations.js";
import {
  calendar,
  LIVE_LEAF,
  MONTH_VIEW,
  openCalendarInPopout,
  openCalendarView,
  openSeededCalendarView,
  TOOLBAR,
} from "./view.js";

import type { WorkspaceLeaf } from "obsidian";

// Slice B chunk 0 — the view-leaf render + real ribbon-click seam. Our Vue calendar
// mounts in a real Obsidian leaf, a real ribbon click opens it, and a real cell
// click drives OpenDateFlow -> note create+open. None of this is reachable through
// the Obsidian fake, which renders no leaf and has no ribbon.

// Earlier specs seed day notes across the current month and the Today button creates today's,
// so a hard-coded "empty" day would pass or fail by calendar date. Read the vault instead.
async function freeDayAnchor(): Promise<string> {
  const today = todayAnchor();
  for (let day = 1; day <= 28; day++) {
    const candidate = dayAnchor(day);
    if (candidate === today) continue;
    if (!(await noteExists(`day/${candidate}.md`))) return candidate;
  }
  throw new NoFreeDayError();
}

async function freeRenderedDayAnchor(): Promise<string> {
  const cells = await $$(`${MONTH_VIEW} .notes-month-view__day[data-anchor]`).getElements();
  for (const cell of cells) {
    const candidate = await cell.getAttribute("data-anchor");
    if (candidate && !(await noteExists(`day/${candidate}.md`))) return candidate;
  }
  throw new NoFreeDayError();
}

async function shiftClickMainCalendarCell(anchor: string): Promise<void> {
  await browser.execute((selectedAnchor) => {
    const cell = document.querySelector<HTMLElement>(
      `.notes-month-view__day[data-anchor="${CSS.escape(selectedAnchor)}"]`,
    );
    if (!cell) return;
    cell.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, shiftKey: true }));
  }, anchor);
}

function shiftClickPopoutCalendarCell(anchor: string): Promise<boolean> {
  return browser.executeObsidian(({ app }, selectedAnchor) => {
    const workspace = app.workspace as typeof app.workspace & {
      iterateAllLeaves(callback: (leaf: WorkspaceLeaf) => void): void;
    };
    const mainWindow = workspace.containerEl.ownerDocument.defaultView;
    let clicked = false;
    workspace.iterateAllLeaves((leaf) => {
      if (leaf.view.containerEl.ownerDocument.defaultView === mainWindow) return;
      const cell = leaf.view.containerEl.querySelector<HTMLElement>(
        `.notes-month-view__day[data-anchor="${CSS.escape(selectedAnchor)}"]`,
      );
      const ownerWindow = cell?.ownerDocument.defaultView;
      if (!cell || !ownerWindow) return;
      cell.dispatchEvent(
        new ownerWindow.MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
          shiftKey: true,
        }),
      );
      clicked = true;
    });
    return clicked;
  }, anchor);
}

async function freePopoutDayAnchor(): Promise<string> {
  const anchors = await browser.executeObsidian(({ app }) => {
    const workspace = app.workspace as typeof app.workspace & {
      iterateAllLeaves(callback: (leaf: WorkspaceLeaf) => void): void;
    };
    const mainWindow = workspace.containerEl.ownerDocument.defaultView;
    const rendered: string[] = [];
    workspace.iterateAllLeaves((leaf) => {
      if (leaf.view.containerEl.ownerDocument.defaultView === mainWindow) return;
      for (const cell of leaf.view.containerEl.querySelectorAll<HTMLElement>(".notes-month-view__day[data-anchor]")) {
        const anchor = cell.dataset.anchor;
        if (anchor) rendered.push(anchor);
      }
    });
    return rendered;
  });
  for (const candidate of anchors) {
    if (!(await noteExists(`day/${candidate}.md`))) return candidate;
  }
  throw new NoFreeDayError();
}

function popoutCellSelected(anchor: string): Promise<boolean> {
  return browser.executeObsidian(({ app }, selectedAnchor) => {
    const workspace = app.workspace as typeof app.workspace & {
      iterateAllLeaves(callback: (leaf: WorkspaceLeaf) => void): void;
    };
    const mainWindow = workspace.containerEl.ownerDocument.defaultView;
    let selected = false;
    workspace.iterateAllLeaves((leaf) => {
      if (leaf.view.containerEl.ownerDocument.defaultView === mainWindow) return;
      const cell = leaf.view.containerEl.querySelector<HTMLElement>(
        `.notes-month-view__day[data-anchor="${CSS.escape(selectedAnchor)}"]`,
      );
      selected ||= cell?.getAttribute("aria-selected") === "true";
    });
    return selected;
  }, anchor);
}

const headerMonthAnchor = async (): Promise<string | undefined> =>
  (await calendar.periodCell("header-month").getAttribute("data-anchor")) ?? undefined;

// The month grid's header cell carries the month's first day, so a month expectation is
// expressed as an anchor rather than a name.
const monthStartOf = (anchor: string, offset = 0): string => {
  const year = Number(anchor.slice(0, 4));
  const month = Number(anchor.slice(5, 7));
  return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10);
};

// A month that both starts on the week's first day and ends on its last renders no
// outside-month cells at all, so step forward until one appears rather than computing a date
// that only sometimes lands in the margin.
async function spilloverDayAnchor(): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const outside = await $$(`${MONTH_VIEW} .notes-month-view__day[data-outside]`).getElements();
    const anchor = outside.length > 0 ? await outside[0]?.getAttribute("data-anchor") : null;
    if (anchor) return anchor;
    const before = await headerMonthAnchor();
    await $(`${TOOLBAR} [aria-label="Next month"]`).click();
    await waitForState(headerMonthAnchor, (current) => current !== before, "header-month did not advance");
  }
  throw new NoSpilloverDayError();
}

// Reads the rendered tab-icon class of the open journal-view leaf straight from Obsidian's
// DOM (not our repository), so it observes what updateHeader() actually painted — the only
// way to prove the undocumented internal refreshes an open tab. setIcon stamps the svg with
// a `lucide-<name>` class, so the class carries the current icon identity.
const openViewTabIconClass = async (): Promise<string | null> =>
  browser.executeObsidian(({ app }) => {
    let iconClass: string | null = null;
    const workspace = app.workspace as unknown as { iterateAllLeaves(callback: (leaf: unknown) => void): void };
    workspace.iterateAllLeaves((leaf) => {
      const candidate = leaf as {
        view?: { getViewType?(): string };
        tabHeaderInnerIconEl?: HTMLElement;
        tabHeaderEl?: HTMLElement;
      };
      if (!candidate.view?.getViewType?.().startsWith("journal-view:")) return;
      const iconEl =
        candidate.tabHeaderInnerIconEl ??
        candidate.tabHeaderEl?.querySelector<HTMLElement>(".workspace-tab-header-inner-icon") ??
        undefined;
      iconClass = iconEl?.querySelector("svg")?.getAttribute("class") ?? null;
    });
    return iconClass;
  });

// The raw computed value rather than the parsed hex: an idle entry paints no background at all,
// and hex drops the alpha that says so.
async function cssValue(selector: string, property: string): Promise<string> {
  const prop = await $(selector).getCSSProperty(property);
  return prop.value ?? "";
}

const pad2 = (n: number): string => String(n).padStart(2, "0");

// The sprint runs in 2-week intervals anchored at 2026-01-05 (see the fixture). The first start
// on or after the displayed month always lands inside it, so its day cell is on the grid and the
// interval list projects it for the current month.
function sprintAnchorThisMonth(): string {
  const day = 24 * 60 * 60 * 1000;
  const seriesStart = Date.UTC(2026, 0, 5);
  const now = new Date();
  const monthStart = Date.UTC(now.getFullYear(), now.getMonth(), 1);
  const steps = Math.max(0, Math.ceil((monthStart - seriesStart) / (14 * day)));
  const d = new Date(seriesStart + steps * 14 * day);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

// The fixture's side marks widen every column past the sidebar, so the grid's later columns are cut
// off and a real click on them misses. A Monday is in the first two columns whether the week starts
// on Sunday or Monday.
function secondMondayAnchor(): string {
  const now = new Date();
  const firstWeekday = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
  return dayAnchor(8 + ((1 - firstWeekday + 7) % 7));
}

// The fixture's sprint journal decorates with this corner; its daily journal's corners are other colors.
const SPRINT_CORNER_HEX = "#ff00ff";

async function cornerHexes(host: string): Promise<(string | undefined)[]> {
  const corners = await $$(`${host} .decoration-corner`).getElements();
  const hexes: (string | undefined)[] = [];
  for (const corner of corners) {
    const color = await corner.getCSSProperty("border-top-color");
    hexes.push((color.parsed as { hex?: string }).hex);
  }
  return hexes;
}

describe("calendar view", () => {
  describe("journeys", () => {
    before(async () => {
      await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-journeys", plugins: ["journals"] });
    });

    it("creates, opens, and live-activates a day note when its calendar cell is clicked", async () => {
      const anchor = secondMondayAnchor();
      const path = `day/${anchor}.md`;

      await openCalendarView();
      await calendar.cell(anchor).click();

      await waitForJournalFrontmatter(path, { journal: "daily", date: anchor });
      await calendar.waitForActive(anchor);
      expect(await activeNotePath()).toBe(path);
    });

    describe("date selection", () => {
      afterEach(closePopoutWindows);

      it("selects a day on Shift+primary click without creating or opening its note", async () => {
        await openCalendarView();
        const anchor = await freeRenderedDayAnchor();
        const path = `day/${anchor}.md`;
        const activeBefore = await activeNotePath();

        await shiftClickMainCalendarCell(anchor);

        await browser.waitUntil(async () => (await calendar.cell(anchor).getAttribute("aria-selected")) === "true", {
          timeoutMsg: "Shift+primary click did not mark the selected calendar cell",
        });
        expect(await noteExists(path)).toBe(false);
        expect(await activeNotePath()).toBe(activeBefore);
      });

      it("selects from a popout realm without falling through to note opening", async () => {
        await openCalendarView();
        await openCalendarInPopout();
        const anchor = await freePopoutDayAnchor();
        const path = `day/${anchor}.md`;
        const activeBefore = await activeNotePath();

        expect(await shiftClickPopoutCalendarCell(anchor)).toBe(true);

        await browser.waitUntil(() => popoutCellSelected(anchor), {
          timeoutMsg: "popout Shift+primary click did not mark the selected calendar cell",
        });
        expect(await noteExists(path)).toBe(false);
        expect(await activeNotePath()).toBe(activeBefore);
      });
    });

    it("creates and opens a week note when the week-number cell is clicked", async () => {
      await openCalendarView();
      await calendar.periodCell("week-number-cell").click();

      const path = await waitForActiveNoteIn("week");
      await waitForFrontmatter(path, (fm) => fm.journal === "weekly", `waited for ${path} to attach journal=weekly`);
    });

    it("creates and opens a month note when the month header cell is clicked", async () => {
      await openCalendarView();
      await calendar.periodCell("header-month").click();

      const path = await waitForActiveNoteIn("month");
      await waitForFrontmatter(path, (fm) => fm.journal === "monthly", `waited for ${path} to attach journal=monthly`);
    });

    it("creates and opens a quarter note when the quarter header cell is clicked", async () => {
      await openCalendarView();
      await calendar.periodCell("header-quarter").click();

      const path = await waitForActiveNoteIn("quarter");
      await waitForFrontmatter(
        path,
        (fm) => fm.journal === "quarterly",
        `waited for ${path} to attach journal=quarterly`,
      );
    });

    it("creates and opens a year note when the year header cell is clicked", async () => {
      await openCalendarView();
      await calendar.periodCell("header-year").click();

      const path = await waitForActiveNoteIn("year");
      await waitForFrontmatter(path, (fm) => fm.journal === "yearly", `waited for ${path} to attach journal=yearly`);
    });

    it("renders a weekday header of seven labels above the month grid", async () => {
      await openCalendarView();

      await expect($$(`${LIVE_LEAF} .notes-month-view__weekday`)).toBeElementsArrayOfSize(7);
    });
  });

  describe("decorations", () => {
    before(async () => {
      await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-journeys", plugins: ["journals"] });
      await seedDecorationFixture();
    });

    assertDecorationMatrix(calendar);

    it("paints a day cell from a vault-wide decoration with no journal", async () => {
      await expectBackgroundHex(calendar.cell(dayAnchor(DECO_DAY.global)), STYLE_HEX.global);
    });

    it("paints a journal's border over a vault-wide decoration's on the same day", async () => {
      await expectBorderTop(calendar.cell(dayAnchor(DECO_DAY.precedence)), "3px", STYLE_HEX.precedenceJournal);
    });

    it("renders the month decoration on the toolbar period button", async () => {
      await openCalendarView();
      await $(`${TOOLBAR} [data-period="month"] .decoration-corner`).waitForExist({
        timeoutMsg: "month decoration did not render on the toolbar period button",
      });
    });

    describe("interactive shelf scope", () => {
      it("re-scopes decorations when a shelf is picked from the toolbar menu", async () => {
        // Precondition: with the default (null) shelf, both the out-of-scope (yearly,
        // shelf "extra") and the in-scope (daily, shelf "core") decorations render.
        await expectBackgroundHex(calendar.periodCell("header-year"), STYLE_HEX.background);
        await expectTextHex(calendar.cell(dayAnchor(DECO_DAY.color)), STYLE_HEX.color);

        // Drive the real toolbar shelf menu — the click dispatch through Obsidian's own
        // Menu is slice B's seam. Obsidian's Menu exposes no ARIA roles, so the text-
        // pinned .menu-item-title is the only stable handle on chrome we don't own.
        await $("button*=All journals").click();
        const menu = $(".menu");
        await menu.waitForExist({ timeoutMsg: "shelf selector menu did not open" });
        await menu.$(".menu-item-title=core").click();

        await expectBackgroundCleared(calendar.periodCell("header-year"), STYLE_HEX.background);
        await expectTextHex(calendar.cell(dayAnchor(DECO_DAY.color)), STYLE_HEX.color);
      });
    });

    describe("context menu", () => {
      // Inherits the "core" shelf the preceding "interactive shelf scope" test left selected
      // (undeclared, but benign): the global, title, and control cells below are all in scope
      // for shelf "core" the same as for the default null scope, so the shelf choice does not
      // change what these journeys observe.
      it("offers the explain item on a decorated day cell with no note", async () => {
        await rightClickCell(dayAnchor(DECO_DAY.global));
        try {
          await browser.waitUntil(
            async () => {
              const titles = await menuItemTitles();
              return titles.includes(EXPLAIN_MENU_ITEM);
            },
            { timeoutMsg: "no menu with the explain item on the decorated note-less cell" },
          );
        } finally {
          await closeAnyMenu();
        }
      });

      it("keeps Obsidian's file entries beside the explain item on a decorated cell with a note", async () => {
        await rightClickCell(dayAnchor(DECO_DAY.title));
        try {
          await browser.waitUntil(
            async () => {
              const titles = await menuItemTitles();
              // We append both the explain item and Delete ourselves (workspace-service's
              // openFileMenu), so titles.length > 1 alone would hold even if the
              // `trigger("file-menu", …)` call were deleted outright. Require a title that is
              // neither of ours — proof Obsidian's own file-menu handlers actually ran — without
              // pinning a specific Obsidian label, which moves across the version matrix.
              return (
                titles.includes(EXPLAIN_MENU_ITEM) &&
                titles.some((title) => title !== EXPLAIN_MENU_ITEM && title !== "Delete")
              );
            },
            { timeoutMsg: "expected both the explain item and Obsidian's file entries" },
          );
        } finally {
          await closeAnyMenu();
        }
      });

      it("sorts the explain item above the trailing Delete entry", async () => {
        await rightClickCell(dayAnchor(DECO_DAY.title));
        try {
          await browser.waitUntil(
            async () => {
              const titles = await menuItemTitles();
              // Obsidian re-sorts a menu by section as it shows it, so insertion order proves
              // nothing — only the rendered order does. Items carrying no section sink below
              // every registered one unless the menu declares where the "" slot sits.
              const explain = titles.indexOf(EXPLAIN_MENU_ITEM);
              const remove = titles.indexOf("Delete");
              return explain !== -1 && remove !== -1 && explain < remove;
            },
            { timeoutMsg: "the explain item did not render above Delete" },
          );
        } finally {
          await closeAnyMenu();
        }
      });

      it("opens no menu on an undecorated cell with no note", async () => {
        await rightClickCell(dayAnchor(DECO_DAY.control));
        try {
          // No paths and no contributed items means openPathsMenu's own no-paths/no-items
          // guard returns before constructing a Menu — the whole handler chain from the
          // dispatched event down to that guard is synchronous, so there is nothing to wait
          // for; asserting immediately is not a race.
          expect(await menuItemTitles()).toEqual([]);
        } finally {
          await closeAnyMenu();
        }
      });
    });
  });

  // Distinct from the matrix above, which renders against notes seeded before the cells
  // mount. Here the view is already open and we edit a note in place — the cell must
  // re-decorate off the live metadata-changed / index entryChanged events, no remount.
  // View-leaf surface only: the live re-eval lives in the shared useCellDecorations
  // composable, so proving it on one mount covers the code-block mount too.
  describe("live editing", () => {
    before(async () => {
      await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-journeys", plugins: ["journals"] });
      await openCalendarView();
    });

    it("decorates a day cell when a matching tag is added to its note", async () => {
      const anchor = dayAnchor(8);
      const path = "day/tag-add.md";
      await seedNote(path, note("daily", anchor));
      await waitForFrontmatter(path, (fm) => fm.journal === "daily", `waited for ${path} to be indexed`);
      await expectUndecorated(calendar.cell(anchor));

      await writeNote(path, note("daily", anchor, "marker #ctag"));

      await expectDecorated(calendar.cell(anchor));
    });

    it("clears a day cell's decoration when the matching tag is removed from its note", async () => {
      const anchor = dayAnchor(9);
      const path = "day/tag-remove.md";
      await seedNote(path, note("daily", anchor, "marker #ctag"));
      await expectDecorated(calendar.cell(anchor));

      await writeNote(path, note("daily", anchor, "marker with no tag"));

      await expectUndecorated(calendar.cell(anchor));
    });

    it("decorates a day cell when its note is renamed to match the title condition", async () => {
      const anchor = dayAnchor(11);
      const from = "day/rename-target.md";
      await seedNote(from, note("daily", anchor));
      await waitForFrontmatter(from, (fm) => fm.journal === "daily", `waited for ${from} to be indexed`);
      await expectUndecorated(calendar.cell(anchor));

      await renameNote(from, "day/rename-target-07.md");

      await expectDecorated(calendar.cell(anchor));
    });

    it("clears a day cell's decoration when its note is renamed off the title condition", async () => {
      const anchor = dayAnchor(12);
      const from = "day/keep-07.md";
      await seedNote(from, note("daily", anchor));
      await expectDecorated(calendar.cell(anchor));

      await renameNote(from, "day/keep-plain.md");

      await expectUndecorated(calendar.cell(anchor));
    });

    it("decorates a day cell when a matching property is added to its note", async () => {
      const anchor = dayAnchor(14);
      const path = "day/property-add.md";
      await seedNote(path, note("daily", anchor));
      await waitForFrontmatter(path, (fm) => fm.journal === "daily", `waited for ${path} to be indexed`);
      await expectUndecorated(calendar.cell(anchor));

      // cspell:disable-next-line
      await writeNote(path, note("daily", anchor, "", ["cprop: present"]));

      await expectDecorated(calendar.cell(anchor));
    });

    it("clears a day cell's decoration when the matching property is removed from its note", async () => {
      const anchor = dayAnchor(17);
      const path = "day/property-remove.md";
      // cspell:disable-next-line
      await seedNote(path, note("daily", anchor, "", ["cprop: present"]));
      await expectDecorated(calendar.cell(anchor));

      await writeNote(path, note("daily", anchor));

      await expectUndecorated(calendar.cell(anchor));
    });

    // #143: a checkbox-typed property is stored as a real YAML boolean. The is-true
    // condition must match it through Obsidian's metadataCache, not just the unit fake.
    it("decorates a day cell when its checkbox property is set true", async () => {
      const anchor = dayAnchor(18);
      const path = "day/checkbox-true.md";
      await seedNote(path, note("daily", anchor));
      await waitForFrontmatter(path, (fm) => fm.journal === "daily", `waited for ${path} to be indexed`);
      await expectUndecorated(calendar.cell(anchor));

      await writeNote(path, note("daily", anchor, "", ["holiday: true"]));

      await expectDecorated(calendar.cell(anchor));
    });

    it("leaves a day cell undecorated when its checkbox property is false", async () => {
      const anchor = dayAnchor(21);
      const path = "day/checkbox-false.md";
      await seedNote(path, note("daily", anchor, "", ["holiday: false"]));
      await waitForFrontmatter(path, (fm) => fm.journal === "daily", `waited for ${path} to be indexed`);

      await expectUndecorated(calendar.cell(anchor));
    });

    it("clears the week cell's decoration when its note's open task is checked off", async () => {
      const week = (await calendar.periodCell("week-number-cell").getAttribute("data-anchor")) ?? "";
      const path = "week/live-weekly.md";
      await seedNote(path, note("weekly", week, "- [ ] open"));
      await expectDecorated(calendar.periodCell("week-number-cell"));

      await writeNote(path, note("weekly", week, "- [x] done"));

      await expectUndecorated(calendar.periodCell("week-number-cell"));
    });

    it("decorates a day cell once the last of its note's several tasks is checked off", async () => {
      const anchor = dayAnchor(23);
      const path = "day/live-daily-tasks.md";
      await seedNote(path, note("daily", anchor, "- [x] done\n- [ ] open"));
      await waitForFrontmatter(path, (fm) => fm.journal === "daily", `waited for ${path} to be indexed`);
      await expectUndecorated(calendar.cell(anchor));

      await writeNote(path, note("daily", anchor, "- [x] done\n- [x] also done"));

      await expectDecorated(calendar.cell(anchor));
    });

    it("decorates the month header when its note's last open task is checked off", async () => {
      const month = (await calendar.periodCell("header-month").getAttribute("data-anchor")) ?? "";
      const path = "month/live-monthly.md";
      await seedNote(path, note("monthly", month, "- [ ] open"));
      await waitForFrontmatter(path, (fm) => fm.journal === "monthly", `waited for ${path} to be indexed`);
      await expectUndecorated(calendar.periodCell("header-month"));

      await writeNote(path, note("monthly", month, "- [x] done"));

      await expectDecorated(calendar.periodCell("header-month"));
    });
  });

  describe("toolbar", () => {
    before(async () => {
      await obsidianPage.resetVault("./e2e-tests/fixtures/e2e-journeys");
    });

    it("advances the calendar a month when the next-month button is clicked", async () => {
      await openCalendarView();
      const start = await headerMonthAnchor();

      await $(`${TOOLBAR} [aria-label="Next month"]`).click();

      await waitForState(headerMonthAnchor, (anchor) => anchor !== start, "header-month did not advance");
    });

    it("rewinds the calendar a month when the previous-month button is clicked", async () => {
      await openCalendarView();
      const start = await headerMonthAnchor();

      await $(`${TOOLBAR} [aria-label="Next month"]`).click();
      await waitForState(headerMonthAnchor, (anchor) => anchor !== start, "header-month did not advance");

      await $(`${TOOLBAR} [aria-label="Previous month"]`).click();

      await waitForState(headerMonthAnchor, (anchor) => anchor === start, "header-month did not return");
    });

    it("creates and opens this month's note when the month period button is clicked", async () => {
      await openCalendarView();
      await $(`${TOOLBAR} [data-period="month"]`).click();

      const path = await waitForActiveNoteIn("month");
      await waitForFrontmatter(path, (fm) => fm.journal === "monthly", `waited for ${path} to attach journal=monthly`);

      await waitForState(
        async () => (await $(`${TOOLBAR} [data-period="month"]`).getAttribute("data-active")) ?? undefined,
        (active) => active === "true",
        "month period button did not become active after its note opened",
      );
    });

    it("paints the active period button with the configured active background", async () => {
      await openCalendarView();
      await $(`${TOOLBAR} [data-period="month"]`).click();
      await waitForState(
        async () => (await $(`${TOOLBAR} [data-period="month"]`).getAttribute("data-active")) ?? undefined,
        (active) => active === "true",
        "month period button did not become active",
      );

      // --journal-cell-active-color is saved on the window body (as --journal-saved-cell-active-color, absent while stock) and inherited, so the probe
      // resolves it from inside the button and the assertion stays theme-independent.
      // The probe answers "no-button" when the toolbar has not painted, which is a render race
      // reported as a styling failure. Wait for the button itself first.
      await $(".journal-view-toolbar [data-period='month']").waitForDisplayed({
        timeoutMsg: "the month period button did not render",
      });
      const verdict = await browser.execute(() => {
        const button = document.querySelector(".journal-view-toolbar [data-period='month']");
        if (!button) return "no-button";
        const probe = document.createElement("div");
        probe.style.backgroundColor =
          "var(--journal-cell-active-color, var(--journal-saved-cell-active-color, var(--interactive-accent)))";
        button.append(probe);
        const expected = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return getComputedStyle(button).backgroundColor === expected ? "match" : "mismatch";
      });
      expect(verdict).toBe("match");
    });

    it("shows a pointer cursor on actionable calendar cells", async () => {
      await openCalendarView();
      // Same shape as the button probe above: "none" is what an unrendered grid returns, not a
      // cursor the stylesheet set.
      await $(".notes-calendar-cell:not([data-inactive])").waitForDisplayed({
        timeoutMsg: "no actionable calendar cell rendered",
      });
      const cursor = await browser.execute(() => {
        const cell = document.querySelector(".notes-calendar-cell:not([data-inactive])");
        return cell ? getComputedStyle(cell).cursor : "none";
      });
      expect(cursor).toBe("pointer");
    });

    it("creates and opens today's day note when the Today button is clicked", async () => {
      await openCalendarView();
      await $(`${TOOLBAR} [aria-label="Today"]`).click();

      const path = await waitForActiveNoteIn("day");
      await waitForFrontmatter(path, (fm) => fm.journal === "daily", `waited for ${path} to attach journal=daily`);
    });

    it("opens the pinned monthly journal's current-month note when a journal-pinned button is clicked", async () => {
      await openCalendarView();
      await $(`${TOOLBAR} [aria-label="This week"]`).click();

      const path = await waitForActiveNoteIn("month");
      await waitForFrontmatter(path, (fm) => fm.journal === "monthly", `waited for ${path} to attach journal=monthly`);
    });

    it("navigates to an existing day note picked from the date-picker modal", async () => {
      const anchor = dayAnchor(20);
      const path = `day/${anchor}.md`;
      await seedNote(path, note("daily", anchor));
      await waitForFrontmatter(path, (fm) => fm.journal === "daily", `waited for ${path} to be indexed`);

      await openCalendarView();
      await $(`${TOOLBAR} [aria-label="Pick a date"]`).click();

      const modal = $(".date-picker-modal");
      await modal.waitForExist({ timeoutMsg: "date-picker modal did not open" });
      await modal.$(`[data-testid="month-cell"][data-anchor="${anchor}"]`).click();

      await waitForActiveNote(path);
    });

    it("notices when the picked date has no note to navigate to", async () => {
      // Same navigate-mode button, pointed at a day nothing has seeded: OpenDateFlow calls the
      // empty result benign, so the calendar jumps there and nothing opens. The notice is the
      // only signal the click landed.
      const anchor = await freeDayAnchor();

      await openCalendarView();
      await $(`${TOOLBAR} [aria-label="Pick a date"]`).click();

      const modal = $(".date-picker-modal");
      await modal.waitForExist({ timeoutMsg: "date-picker modal did not open" });
      await modal.$(`[data-testid="month-cell"][data-anchor="${anchor}"]`).click();

      await waitForNotice(m.command_open_unavailable());
    });

    // The regression this guards: the calendar used to keep a private focus for the opened
    // note while the toolbar kept stepping the untouched reference date, so "next month"
    // jumped from the followed month to (previous reference + 1) instead of stepping one
    // month on from what was on screen.
    it("steps a month on from the opened note's month rather than from the previous date", async () => {
      await openCalendarView();

      // ~4 months out, so the note's month differs both from today's and from today + 1
      // month; a passing assertion cannot be produced by the old behavior.
      const base = new Date(`${todayAnchor()}T00:00:00Z`);
      base.setUTCDate(base.getUTCDate() + 120);
      const far = base.toISOString().slice(0, 10);
      const path = `day/${far}.md`;
      await seedNote(path, `---\njournal: daily\njournal-date: ${far}\n---\n`);
      await waitForJournalFrontmatter(path, { journal: "daily", date: far });

      await openNote(path);
      await waitForState(
        headerMonthAnchor,
        (anchor) => anchor === monthStartOf(far),
        "calendar did not move to the opened note's month",
      );

      await $(`${TOOLBAR} [aria-label="Next month"]`).click();

      await waitForState(
        headerMonthAnchor,
        (anchor) => anchor === monthStartOf(far, 1),
        "next month did not step on from the opened note's month",
      );
    });

    it("moves the grid to the month of a note opened from a spillover cell", async () => {
      await openCalendarView();
      const spillover = await spilloverDayAnchor();
      const path = `day/${spillover}.md`;
      await seedNote(path, `---\njournal: daily\njournal-date: ${spillover}\n---\n`);
      await waitForJournalFrontmatter(path, { journal: "daily", date: spillover });

      await openNote(path);

      await waitForState(
        headerMonthAnchor,
        (anchor) => anchor === monthStartOf(spillover),
        "calendar did not move to the spillover day's own month",
      );
    });

    // Obsidian mounts a view before handing it its state, so the ribbon's setViewState has to
    // run against a closed view for the follow to race the state write.
    it("opens on the month of a note that was already active", async () => {
      await browser.executeObsidian(({ app }) => {
        app.workspace.detachLeavesOfType("journal-view:b9f3a1c2-0d4e-4f6a-8b1c-2d3e4f5a6b7c");
      });
      const base = new Date(`${todayAnchor()}T00:00:00Z`);
      base.setUTCDate(base.getUTCDate() + 120);
      const far = base.toISOString().slice(0, 10);
      const path = `day/${far}.md`;
      await seedNote(path, `---\njournal: daily\njournal-date: ${far}\n---\n`);
      await waitForJournalFrontmatter(path, { journal: "daily", date: far });
      await openNote(path);
      await waitForActiveNote(path);

      await openCalendarView();

      await waitForState(
        headerMonthAnchor,
        (anchor) => anchor === monthStartOf(far),
        "calendar opened after the note did not move to the note's month",
      );
    });

    it("names the same month in the toolbar as the grid heading", async () => {
      await openCalendarView();
      const spillover = await spilloverDayAnchor();
      const path = `day/${spillover}.md`;
      await seedNote(path, `---\njournal: daily\njournal-date: ${spillover}\n---\n`);
      await waitForJournalFrontmatter(path, { journal: "daily", date: spillover });

      await openNote(path);
      await waitForState(
        headerMonthAnchor,
        (anchor) => anchor === monthStartOf(spillover),
        "calendar did not move to the spillover day's own month",
      );

      // The toolbar button renders the month's name, the heading carries its anchor; derive the
      // expected name from whatever month the grid settled on so the assertion is month-agnostic.
      const settled = (await headerMonthAnchor()) ?? "";
      const expected = new Date(`${settled}T00:00:00Z`).toLocaleString("en-US", { month: "long", timeZone: "UTC" });

      await expect($(`${TOOLBAR} [data-period="month"]`)).toHaveText(expected);
    });
  });

  describe("custom intervals block", () => {
    const sprintSection = `${LIVE_LEAF} .journal-view-custom-intervals [data-journal="sprint"]`;

    before(async () => {
      await obsidianPage.resetVault("./e2e-tests/fixtures/e2e-journeys");
    });

    // The block projects the sprint's recurring schedule (every 2 weeks, never-ending) through
    // CycleService + TimelineService — resolved from the real view-leaf container, a seam the
    // unit test fakes. Any displayed month overlaps at least two 14-day intervals, so the section
    // must list them even though no note has been created yet.
    it("lists projected interval entries when no note has been created yet", async () => {
      await openCalendarView();

      const section = $(sprintSection);
      await section.waitForExist({ timeoutMsg: "custom-intervals section for sprint did not render" });
      await expect(section.$$(".journal-view-custom-intervals__entry")).toBeElementsArrayOfSize({ gte: 2 });
    });

    it("highlights the entry of the open sprint note at its interval anchor", async () => {
      await openCalendarView();

      // Seed at an anchor the schedule actually projects, read back from a rendered entry, so the
      // opened note's index anchor coincides with a listed interval rather than an off-cycle date.
      const firstEntry = $(`${sprintSection} .journal-view-custom-intervals__entry`);
      await firstEntry.waitForExist({ timeoutMsg: "no projected sprint entry to anchor the test on" });
      const anchor = (await firstEntry.getAttribute("data-anchor")) ?? "";
      const path = `sprint/${anchor}.md`;
      await seedNote(path, note("sprint", anchor));
      await waitForFrontmatter(path, (fm) => fm.journal === "sprint", `waited for ${path} to be indexed`);

      // Focusing the calendar's file-less leaf would clear the active entry, so open the note
      // after the block has mounted — the real flow of navigating notes from the sidebar.
      await openNote(path);

      const entry = $(`${sprintSection} [data-anchor="${anchor}"]`);
      await entry.waitForExist({ timeoutMsg: "custom-intervals entry for the sprint note did not render" });
      await waitForState(
        async () => (await entry.getAttribute("data-active")) ?? undefined,
        (value) => value === "true",
        "the open custom-interval note's entry did not become active",
      );

      // The attribute above only says the component marked the entry; these say the highlight is
      // actually painted, which jsdom cannot show since it applies no stylesheet. The open note's
      // fill is a layer inside the entry, so it is read off that layer: opaque at stock, and a color
      // where an idle entry, which has no such layer, paints nothing. Compared against the idle
      // sibling rather than a fixed hex: the colors come from the theme by default, so only the
      // difference between the two is stable.
      const activeEntry = `${sprintSection} [data-anchor="${anchor}"]`;
      const activeFill = `${activeEntry} .journal-interval-row__layer[data-layer="active-fill"]`;
      const idleEntry = `${sprintSection} .journal-view-custom-intervals__entry:not([data-active])`;
      await $(idleEntry).waitForExist({ timeoutMsg: "no idle interval entry to compare the highlight against" });
      expect(await $(`${idleEntry} [data-layer="active-fill"]`).isExisting()).toBe(false);
      expect(Number(await cssValue(activeFill, "opacity"))).toBe(1);
      expect(await cssValue(activeFill, "background-color")).not.toBe(await cssValue(idleEntry, "background-color"));
      // The segments set their own color, so the entry hands its highlight text down for each segment
      // to read in place of its own; without it the row keeps the segment's color and the two match.
      expect(await cssValue(`${activeEntry} .nav-row`, "color")).not.toBe(
        await cssValue(`${idleEntry} .nav-row`, "color"),
      );
    });

    // The interval list is where a custom journal's decoration belongs (sprint decorates its
    // whole block on has-note); the entry gains its decoration once the seeded note is indexed.
    it("decorates the interval entry once its sprint note exists", async () => {
      await openCalendarView();

      const firstEntry = $(`${sprintSection} .journal-view-custom-intervals__entry`);
      await firstEntry.waitForExist({ timeoutMsg: "no projected sprint entry to anchor the test on" });
      const anchor = (await firstEntry.getAttribute("data-anchor")) ?? "";
      const path = `sprint/${anchor}.md`;
      await seedNote(path, note("sprint", anchor));
      await waitForFrontmatter(path, (fm) => fm.journal === "sprint", `waited for ${path} to be indexed`);

      await $(`${sprintSection} [data-anchor="${anchor}"] .decoration-corner`).waitForExist({
        timeoutMsg: "interval entry did not gain its has-note decoration after the note was indexed",
      });
    });
  });

  describe("custom interval grid decorations", () => {
    const sprintSection = `${LIVE_LEAF} .journal-view-custom-intervals [data-journal="sprint"]`;

    // Own boot so the calendar's ref date is today (the sibling describe navigates it), keeping
    // the grid and the interval list on the same month as the anchor computed below.
    before(async () => {
      await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-journeys", plugins: ["journals"] });
    });

    // A custom interval is anchored to its start date, which coincides with one day cell's
    // anchor. The day grid takes only a custom journal's offset-condition decorations, which
    // mark single days inside an interval; everything else it defines — like the sprint's
    // has-note decoration here — belongs to the interval list, so the day cell sharing that
    // anchor must stay undecorated even though the interval note exists.
    it("keeps the custom interval's decoration off the day cell at its start anchor", async () => {
      await openCalendarView();

      const anchor = sprintAnchorThisMonth();
      const path = `sprint/${anchor}.md`;
      await seedNote(path, note("sprint", anchor));
      await waitForFrontmatter(path, (fm) => fm.journal === "sprint", `waited for ${path} to be indexed`);
      await openNote(path);

      // The interval entry going active proves the index and view have processed the seeded
      // note, so the day cell's decoration eval (driven off the same index event) has settled
      // before we assert it carries nothing.
      const entrySelector = `${sprintSection} [data-anchor="${anchor}"]`;
      const entry = $(entrySelector);
      await waitForState(
        async () => (await entry.getAttribute("data-active")) ?? undefined,
        (value) => value === "true",
        "the open custom-interval note's entry did not become active",
      );

      await waitForState(
        () => cornerHexes(entrySelector),
        (hexes) => hexes.includes(SPRINT_CORNER_HEX),
        "the sprint's interval entry did not paint its has-note corner",
      );

      // By color, not by absence: in some months the sprint starts on a day the daily journal decorates.
      expect(await cornerHexes(`${MONTH_VIEW} .notes-month-view__day[data-anchor="${anchor}"]`)).not.toContain(
        SPRINT_CORNER_HEX,
      );
    });
  });

  describe("default preset layout", () => {
    before(async () => {
      await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-daily", plugins: ["journals"] });
    });

    it("seeds two toolbar rows above the month grid", async () => {
      await openSeededCalendarView();
      await expect($$(`${LIVE_LEAF} .journal-view-toolbar`)).toBeElementsArrayOfSize(2);
    });

    it("seeds three flexible spacers across the two toolbar rows", async () => {
      await openSeededCalendarView();
      await expect($$(`${LIVE_LEAF} .jv-toolbar-spacer`)).toBeElementsArrayOfSize(3);
    });

    it("hides the month grid's own month/year heading", async () => {
      await openSeededCalendarView();
      await $(MONTH_VIEW).waitForExist({ timeoutMsg: "month grid did not render" });
      await expect($(`${LIVE_LEAF} .notes-month-view__header`)).not.toBeExisting();
    });

    // The seeded Calendar view has no ribbon icon by design — it's reached only through the
    // open-calendar command — so the seeded view must not add one.
    it("keeps the seeded Calendar view out of the ribbon", async () => {
      await expect($('[aria-label="Open Calendar"]')).not.toBeExisting();
    });

    // The seeded view used to carry both its own open command and a separate fixed
    // `open-calendar` alias, which the palette showed as two identical rows.
    it("lists the seeded Calendar view once in the command palette", async () => {
      expect(await paletteCount("Open Calendar")).toBe(1);
    });
  });

  describe("view reposition", () => {
    before(async () => {
      await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-journeys", plugins: ["journals"] });
    });

    after(closeSettings);

    it("moves an open calendar view from the right sidebar to a tab after confirming", async () => {
      await openCalendarView();
      await expect($(`.mod-right-split ${LIVE_LEAF} .notes-month-view`)).toExist();

      await openSettings();
      await expandSection("Views");
      await clickIcon("Configure Calendar");

      // The "Open in" select is identified by its unique option values (left/right/tab).
      const openInSelect = $('//select[option[@value="tab"]]');
      await openInSelect.waitForExist({
        timeoutMsg: "Open in select did not appear after clicking Configure Calendar",
      });
      await openInSelect.selectByAttribute("value", "tab");

      await waitForModalOpen();
      await clickDialogButton("Move");
      await waitForDialogClosed();

      // reposition calls workspace.revealLeaf, which ejects the settings panel off the view-editor subpage,
      // so the back-link is gone — close settings directly instead of goBack().
      await closeSettings();

      await $(`.workspace-split.mod-root ${LIVE_LEAF} .notes-month-view`).waitForExist({
        timeoutMsg: "calendar view did not move to a main-area tab after confirming the reposition",
      });
      await expect($(`.mod-right-split ${LIVE_LEAF} .notes-month-view`)).not.toExist();
    });
  });

  describe("view icon live update", () => {
    before(async () => {
      await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-journeys", plugins: ["journals"] });
    });

    after(closeSettings);

    it("refreshes an open view's tab icon in place when the icon setting changes", async () => {
      await openCalendarView();
      await browser.waitUntil(
        async () => {
          const iconClass = await openViewTabIconClass();
          return iconClass?.includes("lucide-calendar-days") ?? false;
        },
        { timeoutMsg: "open calendar leaf did not render its default tab icon" },
      );

      await openSettings();
      await expandSection("Views");
      await clickIcon("Configure Calendar");

      const iconInput = $('.ui-icon-suggest input[type="text"]');
      await iconInput.waitForExist({ timeoutMsg: "icon field did not appear in the view editor" });
      await iconInput.setValue("star");

      // No reopen happens here — the leaf opened once via the ribbon and was never re-created,
      // so a changed icon can only appear if updateHeader() re-read getIcon() on the live tab.
      await browser.waitUntil(
        async () => {
          const iconClass = await openViewTabIconClass();
          return iconClass?.includes("lucide-star") ?? false;
        },
        { timeoutMsg: "open calendar leaf tab icon did not update to the new icon without reopening" },
      );
    });
  });
});
