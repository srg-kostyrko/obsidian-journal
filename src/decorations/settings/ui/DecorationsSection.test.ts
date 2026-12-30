import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/vue";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CalendarDate } from "@/calendar";
import type { CalendarDecoration, DecorationOwner, JournalDecoration } from "@/decorations";
import { m } from "@/i18n";
import { Flows } from "@/infrastructure/flows";
import type { VaultPath } from "@/infrastructure/host";
import { AsyncResult } from "@/infrastructure/result";
import { JournalsIndex, type TypeId } from "@/journals";
import { journalsCoreModule } from "@/journals/module";
import type { Routine } from "@/journals/routines/config";
import { buildNumber } from "@/journals/routines/testing";
import { buildNoteletType, fixedJournal } from "@/journals/testing";
import { shelvesCoreModule } from "@/shelves/module";
import { buildShelf } from "@/shelves/testing";
import { tasksCoreModule } from "@/tasks/module";
import { testContainer } from "@/testing";

import { decorationsModule } from "../../module";
import { buildCondition, buildDecoration, buildStyle, buildText } from "../../testing";
import { decorationBreakdownModal } from "../../ui/modals";
import { DeleteDecorationFlow } from "../flows/delete-decoration.flow";
import { EditDecorationFlow } from "../flows/edit-decoration.flow";
import { decorationsSettingsCoreModule } from "../module";

import DecorationsSection from "./DecorationsSection.vue";

afterEach(() => {
  vi.useRealTimers();
});

const transparent = { type: "transparent" as const };
const sampleDecoration: JournalDecoration = {
  mode: "and",
  conditions: [{ type: "has-note", presence: "exists" }],
  styles: [{ type: "background", color: transparent }],
};
const sampleCalendarDecoration: CalendarDecoration = {
  mode: "and",
  conditions: [{ type: "weekday", weekdays: [6] }],
  styles: [{ type: "background", color: transparent }],
};

// Seeds decorations only into the storage backing the owner under test, so a mismatched owner
// (e.g. a journal owner while a shelf has decorations) would surface as a genuine test failure.
async function mount(
  owner: DecorationOwner,
  decorations: readonly JournalDecoration[],
  options: { hasNote?: boolean; routines?: Routine[] } = {},
) {
  const harness = await testContainer({
    modules: [journalsCoreModule, shelvesCoreModule, decorationsModule, decorationsSettingsCoreModule, tasksCoreModule],
    data: {
      journals: {
        daily: fixedJournal(
          "daily",
          { type: "day" },
          owner.kind === "journal" ? { decorations: [...decorations], routines: options.routines ?? [] } : {},
        ),
      },
      shelves: {
        work: buildShelf(
          "work",
          owner.kind === "shelf" ? { decorations: [...(decorations as CalendarDecoration[])] } : {},
        ),
      },
      decorations: { decorations: owner.kind === "global" ? [...(decorations as CalendarDecoration[])] : [] },
    },
  });

  if (options.hasNote) {
    const anchor = CalendarDate.today().toAnchor();
    const path = `Daily/${anchor}.md` as VaultPath;
    harness.host.putFile(path);
    harness.resolve(JournalsIndex).register({ journalName: "daily", anchor, path });
  }

  const flows = vi.spyOn(harness.resolve(Flows), "invoke").mockReturnValue(AsyncResult.ok(undefined));

  harness.render(DecorationsSection, { props: { owner } });

  return { harness, flows };
}

describe("DecorationsSection", () => {
  it("previews a routine's text with a sample value", async () => {
    const decoration = buildDecoration({ conditions: [buildCondition("has-note")], styles: [buildText()] });
    await mount({ kind: "journal", journalName: "daily" }, [decoration], { routines: [buildNumber()] });
    await userEvent.click(screen.getByText(m.decoration_section_title_journal()));
    expect(screen.getByText("12 glasses")).toBeTruthy();
  });

  it("renders the empty state when there are no decorations", async () => {
    await mount({ kind: "journal", journalName: "daily" }, []);
    await userEvent.click(screen.getByText(m.decoration_section_title_journal()));
    expect(screen.getByText(m.decoration_section_empty())).toBeTruthy();
  });

  it("renders a row description for each decoration", async () => {
    await mount({ kind: "journal", journalName: "daily" }, [sampleDecoration]);
    await userEvent.click(screen.getByText(m.decoration_section_title_journal()));
    expect(screen.getByText(m.decoration_condition_has_note_describe())).toBeTruthy();
  });

  it("lists only the journal's own decorations when a shelf the journal is not on also has some", async () => {
    // mount() above seeds one owner's bucket at a time, which cannot tell a scoped lookup from
    // an additive one when the other buckets are empty. Populating both is what a substitution
    // (reading the wrong bucket) and a leak (reading every bucket) would actually diverge on.
    const harness = await testContainer({
      modules: [
        journalsCoreModule,
        shelvesCoreModule,
        decorationsModule,
        decorationsSettingsCoreModule,
        tasksCoreModule,
      ],
      data: {
        journals: { daily: fixedJournal("daily", { type: "day" }, { decorations: [sampleDecoration] }) },
        shelves: { work: buildShelf("work", { decorations: [sampleCalendarDecoration] }) },
        decorations: { decorations: [] },
      },
    });
    vi.spyOn(harness.resolve(Flows), "invoke").mockReturnValue(AsyncResult.ok(undefined));
    harness.render(DecorationsSection, { props: { owner: { kind: "journal", journalName: "daily" } } });
    await userEvent.click(screen.getByText(m.decoration_section_title_journal()));

    expect(screen.getAllByLabelText(m.decoration_edit())).toHaveLength(1);
  });

  it("renders a preview swatch for each decoration", async () => {
    await mount({ kind: "journal", journalName: "daily" }, [sampleDecoration]);
    await userEvent.click(screen.getByText(m.decoration_section_title_journal()));
    // Every other row assertion targets describeCondition text, which renders regardless of
    // whether DecorationPreview resolves — an unresolved component still renders its slot
    // content as an unknown element. Assert on DecorationPreview's own testid so a dropped
    // import (which Vue only warns about, not throws on) fails this test.
    expect(screen.getByTestId("decoration-preview")).toBeTruthy();
  });

  it("invokes EditDecorationFlow with no index when Add is clicked", async () => {
    const { flows } = await mount({ kind: "journal", journalName: "daily" }, [sampleDecoration]);
    await userEvent.click(screen.getByLabelText(m.decoration_add()));
    expect(flows).toHaveBeenCalledWith(EditDecorationFlow, {
      owner: { kind: "journal", journalName: "daily" },
    });
  });

  it("invokes EditDecorationFlow with the index when Edit is clicked", async () => {
    const { flows } = await mount({ kind: "journal", journalName: "daily" }, [sampleDecoration]);
    await userEvent.click(screen.getByText(m.decoration_section_title_journal()));
    await userEvent.click(screen.getByLabelText(m.decoration_edit()));
    expect(flows).toHaveBeenCalledWith(EditDecorationFlow, {
      owner: { kind: "journal", journalName: "daily" },
      index: 0,
    });
  });

  it("invokes DeleteDecorationFlow when Delete is clicked", async () => {
    const { flows } = await mount({ kind: "journal", journalName: "daily" }, [sampleDecoration]);
    await userEvent.click(screen.getByText(m.decoration_section_title_journal()));
    await userEvent.click(screen.getByLabelText(m.decoration_delete()));
    expect(flows).toHaveBeenCalledWith(DeleteDecorationFlow, {
      owner: { kind: "journal", journalName: "daily" },
      index: 0,
    });
  });

  it("titles the section for a shelf owner", async () => {
    await mount({ kind: "shelf", shelfName: "work" }, [sampleCalendarDecoration]);
    expect(screen.getByText(m.decoration_section_title_shelf())).toBeTruthy();
  });

  it("lists a shelf's decorations", async () => {
    await mount({ kind: "shelf", shelfName: "work" }, [sampleCalendarDecoration]);
    await userEvent.click(screen.getByText(m.decoration_section_title_shelf()));
    expect(screen.getAllByLabelText(m.decoration_edit())).toHaveLength(1);
  });

  it("invokes the edit flow with the global owner", async () => {
    const { flows } = await mount({ kind: "global" }, []);
    await userEvent.click(screen.getByLabelText(m.decoration_add()));
    expect(flows).toHaveBeenCalledWith(EditDecorationFlow, { owner: { kind: "global" } });
  });

  it("opens the breakdown modal from the inspect button", async () => {
    const { harness } = await mount({ kind: "journal", journalName: "daily" }, [sampleDecoration]);
    await userEvent.click(screen.getByLabelText(m.decoration_breakdown_open()));
    expect(harness.modals.lastOpen().definition).toBe(decorationBreakdownModal);
  });

  it("shows the match count on a decoration that fires", async () => {
    // A Monday-only decoration matches 13 of the last 90 days ending on the pinned Monday —
    // an implementation that reports the window total instead of the real match count (or
    // that never renders a badge at all) fails this.
    vi.useFakeTimers();
    // 2026-05-25 is a Monday.
    vi.setSystemTime(new Date(2026, 4, 25, 9, 0, 0));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const decoration = buildDecoration({
      mode: "or",
      conditions: [buildCondition("weekday", { weekdays: [1] })],
      styles: [buildStyle("background")],
    });
    await mount({ kind: "journal", journalName: "daily" }, [decoration]);
    await user.click(screen.getByText(m.decoration_section_title_journal()));

    expect(screen.getByText(m.decoration_badge_matched_past({ matched: 13, total: 90, unit: "day" }))).toBeTruthy();
  });

  it("shows the no-notes badge on a note-needing decoration with no notes in the window", async () => {
    // has-note is the only condition, and no note is registered in the index, so the row must
    // report "no notes yet" rather than misreading the empty index as a silent (0-match) badge.
    await mount({ kind: "journal", journalName: "daily" }, [sampleDecoration]);
    await userEvent.click(screen.getByText(m.decoration_section_title_journal()));

    expect(screen.getByText(m.decoration_badge_no_notes())).toBeTruthy();
  });

  it("renders no badge row for a note-size decoration", async () => {
    // The badge would need up to 90 unwarmed file reads with no reactive path to correct it,
    // so it goes silent — and the row must be absent entirely, not an empty line.
    const noteSizeDecoration = buildDecoration({
      mode: "or",
      conditions: [buildCondition("note-size", { condition: "gt", value: 100 })],
      styles: [buildStyle("background")],
    });
    await mount({ kind: "journal", journalName: "daily" }, [noteSizeDecoration], { hasNote: true });
    await userEvent.click(screen.getByText(m.decoration_section_title_journal()));

    expect(document.querySelector(".row-badge")).toBeNull();
  });

  it("describes a has-notelet decoration by the type's name, not its record key or stored id", async () => {
    // Both notelet types' stored `id` fields disagree with their record keys, so a resolver
    // that reads `type.id` or returns the first entry rather than looking up by record key
    // would render the wrong name here.
    const decoration = buildDecoration({
      conditions: [buildCondition("has-notelet", { typeIds: ["1o1"] })],
      styles: [buildStyle("background")],
    });
    const harness = await testContainer({
      modules: [
        journalsCoreModule,
        shelvesCoreModule,
        decorationsModule,
        decorationsSettingsCoreModule,
        tasksCoreModule,
      ],
      data: {
        journals: {
          daily: fixedJournal(
            "daily",
            { type: "day" },
            {
              decorations: [decoration],
              notelets: {
                meeting: buildNoteletType({ id: "unrelated-a" as TypeId, name: "Meeting" }),
                "1o1": buildNoteletType({ id: "unrelated-b" as TypeId, name: "One on One" }),
              },
            },
          ),
        },
        shelves: { work: buildShelf("work") },
        decorations: { decorations: [] },
      },
    });
    vi.spyOn(harness.resolve(Flows), "invoke").mockReturnValue(AsyncResult.ok(undefined));
    harness.render(DecorationsSection, { props: { owner: { kind: "journal", journalName: "daily" } } });
    await userEvent.click(screen.getByText(m.decoration_section_title_journal()));

    expect(screen.getByText(m.decoration_condition_has_notelet_describe_types({ types: "One on One" }))).toBeTruthy();
  });

  describe("name", () => {
    it("titles a named decoration's row with its name and keeps the conditions", async () => {
      await mount({ kind: "journal", journalName: "daily" }, [{ ...sampleDecoration, name: "Release 3.8" }]);
      await userEvent.click(screen.getByText(m.decoration_section_title_journal()));
      expect(screen.getByText("Release 3.8").classList.contains("row-name")).toBe(true);
      expect(screen.getByText(m.decoration_describe_when())).toBeTruthy();
    });

    it("renders no name line for an unnamed decoration", async () => {
      await mount({ kind: "journal", journalName: "daily" }, [sampleDecoration]);
      await userEvent.click(screen.getByText(m.decoration_section_title_journal()));
      expect(document.querySelector(".row-name")).toBeNull();
    });
  });
});
