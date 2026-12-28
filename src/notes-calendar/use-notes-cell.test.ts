import { __testing } from "obsidian";
import { beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { defineComponent, shallowRef } from "vue";

import { DayPeriod, periodOfKind, type AnchorString } from "@/calendar";
import { date } from "@/calendar/testing";
import type { CellDecorationRef } from "@/decorations";
import { cellKey } from "@/decorations/engine";
import { buildStyle, cellState } from "@/decorations/testing";
import { m } from "@/i18n";
import { Flows } from "@/infrastructure/flows";
import type { VaultPath } from "@/infrastructure/host";
import { JournalsIndex, OpenDateFlow } from "@/journals";
import { journalsCoreModule } from "@/journals/module";
import type { Routine, RoutineId } from "@/journals/routines/config";
import type { RecordableRoutines } from "@/journals/routines/routine-recorder";
import type { RoutineTarget } from "@/journals/routines/values";
import { fixedJournal } from "@/journals/testing";
import { testContainer, type TestHarness } from "@/testing";

import { notesCalendarModule } from "./module";
import { useNotesCell, type NotesCellApi, type NotesDateSelect } from "./use-notes-cell";

const MODULES = [journalsCoreModule, notesCalendarModule];

const may25 = DayPeriod.containing(date("2026-05-25"));
const dailyPath = "Daily/2026-05-25.md" as VaultPath;

async function bootHarness(): Promise<{
  harness: TestHarness;
  invokeSpy: MockInstance<Flows["invoke"]>;
}> {
  const harness = await testContainer({
    modules: MODULES,
    data: {
      journals: {
        daily: fixedJournal(
          "daily",
          { type: "day" },
          { timeline: { start: "2026-01-01" as AnchorString, end: { kind: "never" } } },
        ),
      },
    },
  });
  const invokeSpy = vi.spyOn(harness.resolve(Flows), "invoke").mockReturnValue({} as never);
  return { harness, invokeSpy };
}

function resolveApi(
  harness: TestHarness,
  journalNames: () => readonly string[],
  decorations?: ReadonlyMap<string, CellDecorationRef> | null,
  onSelect?: (date: AnchorString) => void,
): NotesCellApi {
  let captured: NotesCellApi | undefined;
  const Probe = defineComponent({
    setup() {
      captured = useNotesCell({ journalNames, decorations, onSelect: () => onSelect });
      return undefined;
    },
    template: "<div />",
  });
  harness.render(Probe);
  if (!captured) throw new Error("probe did not capture the notes-cell api");
  return captured;
}

// The real WorkspaceService drives Obsidian's own Menu, so these assertions read the menu the
// host actually opened. `undefined` and `[]` are different outcomes and must stay distinguishable:
// openPathsMenu returns without showing anything when a period resolved neither a path nor an
// extra item, whereas a shown menu carrying no items would be a bug a `?? []` fallback would hide.
function menuItemTitles(): readonly string[] | undefined {
  return __testing.openMenus.at(-1)?.items.map((item) => item.title);
}

const mood: Routine = { id: "r_mood" as RoutineId, name: "Mood", frontmatterKey: "mood", kind: "check" };

async function bootWithRoutines(): Promise<TestHarness> {
  return testContainer({
    modules: MODULES,
    data: {
      journals: {
        daily: fixedJournal("daily", { type: "day" }, { routines: [mood] }),
        weekly: fixedJournal("weekly", { type: "week" }, { routines: [mood] }),
      },
    },
  });
}

function recordedTargets(harness: TestHarness): readonly RoutineTarget[] {
  return harness.modals
    .lastOpen<{ entries: readonly RecordableRoutines[] }, never>()
    .props.entries.map((entry) => entry.target);
}

function hoverPreviewPaths(harness: TestHarness): readonly string[] {
  return harness.host.workspace.triggerCalls
    .filter((call) => call.event === "link-hover")
    .map((call) => String(call.arguments_[2]));
}

beforeEach(() => {
  __testing.reset();
});

describe("useNotesCell", () => {
  describe("isActionable", () => {
    it("is true when any in-scope journal covers the period's anchor", async () => {
      const { harness } = await bootHarness();
      const api = resolveApi(harness, () => ["daily"]);

      expect(api.isActionable(may25)).toBe(true);
    });

    it("is false when no journal is in scope", async () => {
      const { harness } = await bootHarness();
      const api = resolveApi(harness, () => []);

      expect(api.isActionable(may25)).toBe(false);
    });

    it("is false when the anchor is before every in-scope journal's timeline start", async () => {
      const { harness } = await bootHarness();
      const api = resolveApi(harness, () => ["daily"]);
      const before = DayPeriod.containing(date("2025-12-31"));

      expect(api.isActionable(before)).toBe(false);
    });
  });

  describe("isActive", () => {
    it("is true when the active entry's journal + anchor match the period", async () => {
      const { harness } = await bootHarness();
      const api = resolveApi(harness, () => ["daily"]);
      harness
        .resolve(JournalsIndex)
        .register({ journalName: "daily", anchor: may25.anchor.toAnchor(), path: dailyPath });
      harness.host.emitFileOpen(harness.host.putFile(dailyPath));

      expect(api.isActive(may25)).toBe(true);
    });

    it("is false when the active entry's journal is not in scope", async () => {
      const { harness } = await bootHarness();
      const api = resolveApi(harness, () => ["daily"]);
      const weeklyPath = "Weekly/2026-05-25.md" as VaultPath;
      harness
        .resolve(JournalsIndex)
        .register({ journalName: "weekly", anchor: may25.anchor.toAnchor(), path: weeklyPath });
      harness.host.emitFileOpen(harness.host.putFile(weeklyPath));

      expect(api.isActive(may25)).toBe(false);
    });

    it("is false when active is null", async () => {
      const { harness } = await bootHarness();
      const api = resolveApi(harness, () => ["daily"]);

      expect(api.isActive(may25)).toBe(false);
    });

    it("highlights the period cell while one of its notelets is the active note", async () => {
      const { harness } = await bootHarness();
      const api = resolveApi(harness, () => ["daily"]);
      const noteletPath = "Daily/Standup 1.md" as VaultPath;
      harness.resolve(JournalsIndex).register({
        kind: "notelet",
        journalName: "daily",
        anchor: may25.anchor.toAnchor(),
        path: noteletPath,
        typeName: "Standup",
        typeId: null,
      });
      harness.host.emitFileOpen(harness.host.putFile(noteletPath));

      expect(api.isActive(may25)).toBe(true);
    });

    it("does not highlight the cell while a notelet of a journal outside the scope is active", async () => {
      const { harness } = await bootHarness();
      const api = resolveApi(harness, () => ["daily"]);
      const noteletPath = "Weekly/Standup 1.md" as VaultPath;
      harness.resolve(JournalsIndex).register({
        kind: "notelet",
        journalName: "weekly",
        anchor: may25.anchor.toAnchor(),
        path: noteletPath,
        typeName: "Standup",
        typeId: null,
      });
      harness.host.emitFileOpen(harness.host.putFile(noteletPath));

      expect(api.isActive(may25)).toBe(false);
    });
  });

  describe("open", () => {
    it("invokes OpenDateFlow with the period anchor and journal names", async () => {
      const { harness, invokeSpy } = await bootHarness();
      const api = resolveApi(harness, () => ["daily"]);
      const event = new MouseEvent("click");

      api.open(may25, event);

      expect(invokeSpy).toHaveBeenCalledWith(OpenDateFlow, {
        anchor: may25.anchor.toAnchor(),
        journalNames: ["daily"],
        openMode: "active",
        pickAt: event,
      });
    });

    it("passes openMode 'tab' when ctrl is held", async () => {
      const { harness, invokeSpy } = await bootHarness();
      const api = resolveApi(harness, () => ["daily"]);

      api.open(may25, new MouseEvent("click", { ctrlKey: true }));

      expect(invokeSpy).toHaveBeenCalledWith(OpenDateFlow, expect.objectContaining({ openMode: "tab" }));
    });

    it("does not invoke OpenDateFlow when the cell is not actionable", async () => {
      const { harness, invokeSpy } = await bootHarness();
      const api = resolveApi(harness, () => []);

      api.open(may25, new MouseEvent("click"));

      expect(invokeSpy).not.toHaveBeenCalled();
    });

    it("selects an inactive period representative on Shift+primary click without opening", async () => {
      const { harness, invokeSpy } = await bootHarness();
      const onSelect = vi.fn();
      const api = resolveApi(harness, () => [], undefined, onSelect);

      api.open(may25, { shiftKey: true, button: 0 } as MouseEvent);

      expect(onSelect).toHaveBeenCalledWith(may25.representative.toAnchor());
      expect(invokeSpy).not.toHaveBeenCalled();
    });

    it("selects the period representative on Shift+Enter without opening", async () => {
      const { harness, invokeSpy } = await bootHarness();
      const onSelect = vi.fn();
      const api = resolveApi(harness, () => ["daily"], undefined, onSelect);

      api.open(may25, { shiftKey: true, key: "Enter" } as KeyboardEvent);

      expect(onSelect).toHaveBeenCalledWith(may25.representative.toAnchor());
      expect(invokeSpy).not.toHaveBeenCalled();
    });

    it("selects the period representative on Shift+Space without opening", async () => {
      const { harness, invokeSpy } = await bootHarness();
      const onSelect = vi.fn();
      const api = resolveApi(harness, () => ["daily"], undefined, onSelect);

      api.open(may25, new KeyboardEvent("keydown", { shiftKey: true, key: " " }));

      expect(onSelect).toHaveBeenCalledWith(may25.representative.toAnchor());
      expect(invokeSpy).not.toHaveBeenCalled();
    });

    it("opens on Shift+primary click where no selection callback is wired", async () => {
      const { harness, invokeSpy } = await bootHarness();
      const api = resolveApi(harness, () => ["daily"]);

      api.open(may25, { shiftKey: true, button: 0 } as MouseEvent);

      expect(invokeSpy).toHaveBeenCalledWith(OpenDateFlow, expect.objectContaining({ openMode: "active" }));
    });

    it("does not claim Shift+middle click", async () => {
      const { harness, invokeSpy } = await bootHarness();
      const onSelect = vi.fn();
      const api = resolveApi(harness, () => ["daily"], undefined, onSelect);

      api.open(may25, new MouseEvent("auxclick", { shiftKey: true, button: 1 }));

      expect(onSelect).not.toHaveBeenCalled();
      expect(invokeSpy).toHaveBeenCalledWith(OpenDateFlow, expect.objectContaining({ openMode: "tab" }));
    });

    it("does not claim a primary click carrying Shift plus an open-mode modifier", async () => {
      const { harness, invokeSpy } = await bootHarness();
      const onSelect = vi.fn();
      const api = resolveApi(harness, () => ["daily"], undefined, onSelect);

      api.open(may25, new MouseEvent("click", { shiftKey: true, ctrlKey: true, button: 0 }));

      expect(onSelect).not.toHaveBeenCalled();
      expect(invokeSpy).toHaveBeenCalledWith(OpenDateFlow, expect.objectContaining({ openMode: "tab" }));
    });
  });

  describe("late selection wiring", () => {
    it("reads the current selection callback at gesture time", async () => {
      const { harness, invokeSpy } = await bootHarness();
      let onSelect: NotesDateSelect | undefined;
      let captured: NotesCellApi | undefined;
      const Probe = defineComponent({
        setup() {
          captured = useNotesCell({ journalNames: () => [], onSelect: () => onSelect });
          return undefined;
        },
        template: "<div />",
      });
      harness.render(Probe);
      if (!captured) throw new Error("probe did not capture the notes-cell api");

      const select = vi.fn();
      onSelect = select;
      captured.open(may25, { shiftKey: true, button: 0 } as MouseEvent);
      expect(select).toHaveBeenCalledWith(may25.representative.toAnchor());
      expect(invokeSpy).not.toHaveBeenCalled();

      onSelect = undefined;
      captured.open(may25, { shiftKey: true, button: 0 } as MouseEvent);
      expect(select).toHaveBeenCalledTimes(1);
    });
  });

  describe("openContextMenu", () => {
    it("resolves no paths when no entry exists at the period's anchor", async () => {
      const { harness } = await bootHarness();
      const api = resolveApi(harness, () => ["daily"]);

      api.openContextMenu(may25, new MouseEvent("contextmenu"));

      expect(menuItemTitles()).toBeUndefined();
    });

    it("resolves the existing paths across every in-scope journal at the period's anchor", async () => {
      const { harness } = await bootHarness();
      const index = harness.resolve(JournalsIndex);
      index.register({ journalName: "daily", anchor: may25.anchor.toAnchor(), path: dailyPath });
      const secondPath = "Daily2/2026-05-25.md" as VaultPath;
      index.register({ journalName: "secondary", anchor: may25.anchor.toAnchor(), path: secondPath });
      const api = resolveApi(harness, () => ["daily", "secondary"]);

      api.openContextMenu(may25, new MouseEvent("contextmenu"));

      expect(menuItemTitles()).toEqual([dailyPath, secondPath]);
    });

    // A single resolved path opens that file's own menu directly rather than the
    // multi-path chooser above — a distinct route in WorkspaceService.openPathsMenu.
    it("opens the file's own menu directly when exactly one path resolves", async () => {
      const { harness } = await bootHarness();
      const index = harness.resolve(JournalsIndex);
      index.register({ journalName: "daily", anchor: may25.anchor.toAnchor(), path: dailyPath });
      harness.host.putFile(dailyPath);
      const api = resolveApi(harness, () => ["daily"]);

      api.openContextMenu(may25, new MouseEvent("contextmenu"));

      expect(harness.host.workspace.triggerCalls).toHaveLength(1);
      expect(harness.host.workspace.triggerCalls[0]?.event).toBe("file-menu");
    });

    it("contributes the explain item to the context menu of a decorated cell", async () => {
      const { harness } = await bootHarness();
      const decorations: ReadonlyMap<string, CellDecorationRef> = new Map([
        [cellKey(may25.kind, may25.anchor.toAnchor()), shallowRef(cellState([buildStyle("background")]))],
      ]);
      const api = resolveApi(harness, () => ["daily"], decorations);

      api.openContextMenu(may25, new MouseEvent("contextmenu"));

      expect(menuItemTitles()).toHaveLength(1);
    });

    it("contributes no item to the context menu of an undecorated cell", async () => {
      const { harness } = await bootHarness();
      const decorations = new Map<string, CellDecorationRef>();
      const api = resolveApi(harness, () => ["daily"], decorations);

      api.openContextMenu(may25, new MouseEvent("contextmenu"));

      expect(menuItemTitles()).toBeUndefined();
    });
  });

  describe("Record… in the context menu", () => {
    it("records for the day of a cell with no note", async () => {
      const harness = await bootWithRoutines();
      resolveApi(harness, () => ["daily"]).openContextMenu(may25, new MouseEvent("contextmenu"));

      expect(menuItemTitles()).toEqual([m.routine_record_menu_item()]);
      await __testing.lastOpenMenu().pick(0);
      expect(recordedTargets(harness)).toEqual([{ journalName: "daily", anchor: "2026-05-25" }]);
    });

    it("records for the week of a week cell, not for its days", async () => {
      const harness = await bootWithRoutines();
      const week = periodOfKind("week", date("2026-05-27"));
      resolveApi(harness, () => ["weekly"]).openContextMenu(week, new MouseEvent("contextmenu"));

      await __testing.lastOpenMenu().pick(0);
      expect(recordedTargets(harness)).toEqual([{ journalName: "weekly", anchor: week.anchor.toAnchor() }]);
    });

    it("precedes the explain item on a decorated cell", async () => {
      const harness = await bootWithRoutines();
      const decorations: ReadonlyMap<string, CellDecorationRef> = new Map([
        [cellKey(may25.kind, may25.anchor.toAnchor()), shallowRef(cellState([buildStyle("background")]))],
      ]);
      resolveApi(harness, () => ["daily"], decorations).openContextMenu(may25, new MouseEvent("contextmenu"));

      expect(menuItemTitles()).toEqual([m.routine_record_menu_item(), m.decoration_explain_menu_item()]);
    });

    it("is absent from a cell that opens no journal", async () => {
      const harness = await bootWithRoutines();
      resolveApi(harness, () => []).openContextMenu(may25, new MouseEvent("contextmenu"));

      expect(menuItemTitles()).toBeUndefined();
    });
  });

  describe("openPreview", () => {
    it("delegates the modifier-key gate and existing paths to previewFirstPath", async () => {
      const { harness } = await bootHarness();
      const index = harness.resolve(JournalsIndex);
      index.register({ journalName: "daily", anchor: may25.anchor.toAnchor(), path: dailyPath });
      const api = resolveApi(harness, () => ["daily"]);

      api.openPreview(may25, new MouseEvent("mouseenter", { ctrlKey: true }));

      expect(hoverPreviewPaths(harness)).toEqual([dailyPath]);
    });
  });
});
