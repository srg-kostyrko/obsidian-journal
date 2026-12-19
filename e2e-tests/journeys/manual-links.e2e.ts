import { browser, expect } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";
import { manual, manualUrl, type ManualPath } from "../../src/ui/manual.js";
import {
  clickIcon,
  clickSectionButton,
  closeSettings,
  expandSection,
  openJournalSubpage,
  openNoteletTypeSubpage,
  openSettings,
  openShelfSubpage,
  waitForManualLinks,
} from "../support/settings.js";

// Unit tests mount the sections they name; only the real plugin assembles the settings tree from
// every registered module. This walks each settings page and pins which sections link, and where.

const DASHBOARD: ManualPath[] = [
  manual.shelf.creating,
  manual.journal.creating,
  manual.commands.yourOwn,
  manual.view.settings,
  manual.startup.openOnStartup,
  manual.view.notesByDate,
  manual.period.weeks,
  manual.decorations.owners,
  manual.tasks.page,
  manual.view.appearance,
  manual.troubleshooting.reportingBug,
  manual.troubleshooting.maintenance,
];

async function expectLinks(paths: readonly ManualPath[]): Promise<void> {
  const expected = paths.map(manualUrl);
  expect(await waitForManualLinks(expected)).toEqual(expected);
}

describe("manual links in settings", () => {
  describe("in a vault with shelves and a custom-interval journal", () => {
    before(async () => {
      await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-journeys", plugins: ["journals"] });
    });
    beforeEach(openSettings);
    afterEach(closeSettings);

    it("links every section of the main settings page", async () => {
      await expectLinks(DASHBOARD);
    });

    // A link row's name is an icon row, a block; the help link must still share the title's line
    // (within 5px: closeTo with precision -1). The bug this guards measured 18.75px.
    it("keeps a link row's help on the line of its title", async () => {
      await expectLinks(DASHBOARD);
      for (const path of [manual.view.appearance, manual.troubleshooting.maintenance]) {
        const offset = await browser.execute((href: string) => {
          const link = document.querySelector(`.setting-item-name a.manual-link[href="${CSS.escape(href)}"]`);
          const title = link?.parentElement?.querySelector(".iconed-row");
          if (!link || !title) return null;
          const a = link.getBoundingClientRect();
          const t = title.getBoundingClientRect();
          return Math.abs(a.top + a.height / 2 - (t.top + t.height / 2));
        }, manualUrl(path));
        expect({ path, found: offset !== null }).toEqual({ path, found: true });
        expect({ path, offset }).toEqual({ path, offset: expect.closeTo(0, -1) as unknown });
      }
    });

    it("links every section of a custom-interval journal's page", async () => {
      await openJournalSubpage("spill-me", "sprint");

      await expectLinks([
        manual.journal.page,
        manual.shelf.placing,
        manual.journal.noteCreation,
        manual.questions.page,
        manual.routines.page,
        manual.journal.templates,
        manual.notelet.addingType,
        manual.journal.timeline,
        manual.journal.sequentialNumbers,
        manual.journal.frontmatter,
        manual.commands.yourOwn,
        manual.navigation.page,
        manual.navigation.intervalLines,
        manual.decorations.owners,
        manual.tasks.journalRule,
      ]);
    });

    it("links every section of a shelf's page", async () => {
      await openShelfSubpage("core");

      await expectLinks([manual.shelf.page, manual.shelf.creating, manual.shelf.commands, manual.decorations.owners]);
    });

    it("links every section of a view's page", async () => {
      await expandSection(m.view_dashboard_section_title());
      await clickIcon(m.view_dashboard_open({ name: "Calendar" }));

      await expectLinks([manual.view.settings, manual.view.blocks, manual.view.cssSnippet]);
    });

    it("links every section of the calendar appearance page", async () => {
      await clickSectionButton(m.calendar_appearance_section_title(), m.calendar_appearance_open());

      await expectLinks([manual.view.appearance]);
    });

    it("links every section of the maintenance page", async () => {
      await clickSectionButton(m.maintenance_heading(), m.maintenance_open());

      await expectLinks([manual.troubleshooting.snapshots, manual.guides.importing, manual.troubleshooting.vaultCheck]);
    });
  });

  describe("in a vault with notelet types", () => {
    before(async () => {
      await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-notelets", plugins: ["journals"] });
    });
    beforeEach(openSettings);
    afterEach(closeSettings);

    it("links every section of a notelet type's page", async () => {
      await openNoteletTypeSubpage("daily");

      await expectLinks([
        manual.notelet.page,
        manual.notelet.addingType,
        manual.journal.templates,
        manual.questions.page,
        manual.commands.yourOwn,
      ]);
    });
  });

  describe("in a vault where two journals collide", () => {
    before(async () => {
      await browser.reloadObsidian({ vault: "./e2e-tests/fixtures/e2e-colliding", plugins: ["journals"] });
    });
    beforeEach(openSettings);
    afterEach(closeSettings);

    it("links the collision warning ahead of the other sections", async () => {
      await expectLinks([manual.troubleshooting.collidingJournals, ...DASHBOARD]);
    });
  });
});
