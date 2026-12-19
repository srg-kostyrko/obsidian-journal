import { fireEvent, screen } from "@testing-library/vue";
import { beforeEach, describe, expect, it } from "vitest";

import { homeBlockKeys } from "@/code-blocks/home/home-config";
import { timelineBlockKeys, timelineModes } from "@/code-blocks/timeline/timeline-config";
import { m } from "@/i18n";
import { journalsCoreModule } from "@/journals/module";
import type { RoutineId } from "@/journals/routines/config";
import { fixedJournal } from "@/journals/testing";
import { testContainer, type TestHarness } from "@/testing";

import CodeBlockReferenceModal from "./CodeBlockReferenceModal.vue";

describe("CodeBlockReferenceModal", () => {
  let harness: TestHarness;

  beforeEach(async () => {
    harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { Daily: fixedJournal("Daily", { type: "day" }) } },
    });
  });

  it("documents all three code-block names", () => {
    harness.render(CodeBlockReferenceModal, {
      props: { journalName: "Daily" },
      global: {
        stubs: { NavigationCodeBlock: true, TimelineCodeBlock: true, HomeCodeBlock: true, NoteletsCodeBlock: true },
      },
    });
    expect(screen.getAllByText(/journal-nav/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/calendar-timeline/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/journals-home/).length).toBeGreaterThan(0);
  });

  it("lists every supported timeline mode", () => {
    harness.render(CodeBlockReferenceModal, {
      props: { journalName: "Daily" },
      global: {
        stubs: { NavigationCodeBlock: true, TimelineCodeBlock: true, HomeCodeBlock: true, NoteletsCodeBlock: true },
      },
    });
    for (const mode of timelineModes) {
      expect(screen.getAllByText(mode).length).toBeGreaterThan(0);
    }
  });

  it("lists every home block option", () => {
    harness.render(CodeBlockReferenceModal, {
      props: { journalName: "Daily" },
      global: {
        stubs: { NavigationCodeBlock: true, TimelineCodeBlock: true, HomeCodeBlock: true, NoteletsCodeBlock: true },
      },
    });
    for (const option of homeBlockKeys) {
      expect(screen.getAllByText(option).length).toBeGreaterThan(0);
    }
  });

  it("lists every timeline block option", () => {
    harness.render(CodeBlockReferenceModal, {
      props: { journalName: "Daily" },
      global: {
        stubs: { NavigationCodeBlock: true, TimelineCodeBlock: true, HomeCodeBlock: true, NoteletsCodeBlock: true },
      },
    });
    for (const option of timelineBlockKeys) {
      expect(screen.getAllByText(option).length).toBeGreaterThan(0);
    }
  });

  it("documents the notelets fence", () => {
    harness.render(CodeBlockReferenceModal, {
      props: { journalName: "Daily" },
      global: {
        stubs: { NavigationCodeBlock: true, TimelineCodeBlock: true, HomeCodeBlock: true, NoteletsCodeBlock: true },
      },
    });
    expect(screen.getAllByText(/journal-notelets/).length).toBeGreaterThan(0);
    expect(screen.getByText(m.journal_edit_code_block_notelets_description())).toBeTruthy();
  });
  it("documents the routines fence and previews the journal's routines without opening them", async () => {
    const withRoutines = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: {
          Daily: fixedJournal(
            "Daily",
            { type: "day" },
            {
              routines: [{ id: "r_slept" as RoutineId, name: "Slept", frontmatterKey: "slept", kind: "check" }],
            },
          ),
        },
      },
    });
    withRoutines.render(CodeBlockReferenceModal, {
      props: { journalName: "Daily" },
      global: {
        stubs: { NavigationCodeBlock: true, TimelineCodeBlock: true, HomeCodeBlock: true, NoteletsCodeBlock: true },
      },
    });
    expect(screen.getAllByText(/journal-routines/).length).toBeGreaterThan(0);
    expect(screen.getByText(m.journal_edit_code_block_routines_description())).toBeTruthy();
    expect(screen.getByText(new RegExp(m.journal_edit_code_block_routines_option_layout().slice(0, 12)))).toBeTruthy();
    expect(
      screen.getByText(new RegExp(m.journal_edit_code_block_routines_option_routines().slice(0, 12))),
    ).toBeTruthy();
    const preview = screen.getByText("Slept");
    await fireEvent.click(preview);
    expect(screen.queryByRole("button", { name: m.routine_row_clear() })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Slept/ })).toBeNull();
  });
});
