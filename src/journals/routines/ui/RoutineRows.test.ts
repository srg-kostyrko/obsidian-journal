// cspell: ignore describedby
import { fireEvent, screen } from "@testing-library/vue";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import type { AnchorString } from "@/calendar";
import { installTestCalendar } from "@/calendar/testing";
import { initLocale, m } from "@/i18n";
import { NoteMetadataService, NotesService, type VaultPath } from "@/infrastructure/host";
import { ModalEscapeKey } from "@/infrastructure/host/modals/internal/modal-context";
import { FakeNoteMetadataService, FakeNotesService } from "@/infrastructure/host/testing";
import { AsyncResult, Ok, type Result } from "@/infrastructure/result";
import { EnsureJournalEntryFlow } from "@/journals/flows/ensure-journal-entry.flow";
import { JournalsIndex } from "@/journals/journals-index";
import { journalsCoreModule } from "@/journals/module";
import { fixedJournal } from "@/journals/testing";
import { overrideWith, overrideWithClass, testContainer, type TestHarness } from "@/testing";

import { buildCheck, buildNumber } from "../testing";

import RoutineRows from "./RoutineRows.vue";

import type { Routine, RoutineId } from "../config";
import type { RoutineRowEntry } from "./row-entry";

const PATH = "Daily/2026-08-01.md" as VaultPath;
const ANCHOR = "2026-08-01" as AnchorString;

const mood: Routine = {
  id: "r_mood" as RoutineId,
  name: "Mood",
  frontmatterKey: "mood",
  kind: "rating",
  start: 1,
  end: 5,
  labels: { "4": "Good" },
};
const slept: Routine = { id: "r_slept" as RoutineId, name: "Slept", frontmatterKey: "slept", kind: "check" };
const sleep: Routine = {
  id: "r_sleep" as RoutineId,
  name: "Sleep",
  frontmatterKey: "sleep",
  kind: "number",
  unit: "h",
};
const weight: Routine = {
  id: "r_weight" as RoutineId,
  name: "Weight",
  frontmatterKey: "weight",
  kind: "number",
  unit: "",
};

interface Setup {
  harness: TestHarness;
  notes: FakeNotesService;
  metadata: FakeNoteMetadataService;
}

async function mount(
  properties: Record<string, unknown>,
  options: {
    entries?: RoutineRowEntry[];
    layout?: "rows" | "inline";
    readonly?: boolean;
    missingFile?: boolean;
    claimEscape?: (onEscape: () => void) => () => void;
  } = {},
): Promise<Setup> {
  const notes = new FakeNotesService();
  const metadata = new FakeNoteMetadataService();
  const harness = await testContainer({
    modules: [journalsCoreModule],
    overrides: [
      overrideWith(NotesService, notes as unknown as NotesService),
      overrideWith(NoteMetadataService, metadata as unknown as NoteMetadataService),
    ],
  });
  if (options.missingFile !== true) notes.seed(PATH, "", properties);
  metadata.setMetadata(PATH, { title: "2026-08-01", tags: [], properties });
  harness.render(RoutineRows, {
    global: { provide: options.claimEscape ? { [ModalEscapeKey as symbol]: options.claimEscape } : {} },
    props: {
      target: { journalName: "Daily", anchor: ANCHOR, path: PATH },
      entries: options.entries ?? [
        { kind: "routine", routine: mood },
        { kind: "routine", routine: slept },
        { kind: "routine", routine: sleep },
      ],
      layout: options.layout ?? "rows",
      readonly: options.readonly,
    },
  });
  return { harness, notes, metadata };
}

const toggle = (name: string): HTMLElement => screen.getByRole("button", { name: new RegExp(`^${name}`) });
const numberInput = (name: string): HTMLInputElement =>
  screen.getByLabelText<HTMLInputElement>(m.routine_row_number_label({ name }));

async function typeInto(input: HTMLInputElement, text: string): Promise<void> {
  await fireEvent.update(input, text);
}

describe("RoutineRows by period", () => {
  beforeAll(() => initLocale("en"));

  const CREATED = "Daily/created.md" as VaultPath;
  const flow: { release: () => void; created?: FakeNotesService } = { release: () => undefined };
  const release = (): void => flow.release();

  class FakeEnsureFlow {
    execute() {
      return AsyncResult._fromPromiseOfResult(
        new Promise<Result<{ path: VaultPath; created: boolean }, never>>((resolve) => {
          flow.release = () => {
            flow.created?.seed(CREATED, "", {});
            resolve(new Ok({ path: CREATED, created: true }));
          };
        }),
      );
    }
  }

  async function mountPeriod(): Promise<Setup> {
    const notes = new FakeNotesService();
    const metadata = new FakeNoteMetadataService();
    flow.created = notes;
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { Daily: fixedJournal("Daily", { type: "day" }) } },
      overrides: [
        overrideWith(NotesService, notes as unknown as NotesService),
        overrideWith(NoteMetadataService, metadata as unknown as NoteMetadataService),
        overrideWithClass(EnsureJournalEntryFlow, FakeEnsureFlow as never),
      ],
    });
    harness.render(RoutineRows, {
      props: {
        target: { journalName: "Daily", anchor: ANCHOR },
        entries: [
          { kind: "routine", routine: mood },
          { kind: "routine", routine: sleep },
        ],
        layout: "rows",
      },
    });
    return { harness, notes, metadata };
  }

  it("shows the placeholder with no note, and creates it on the first press", async () => {
    const { notes } = await mountPeriod();
    expect(toggle("Mood").textContent).toContain(m.routine_row_set());
    await fireEvent.click(toggle("Mood"));
    await fireEvent.click(screen.getByRole("button", { name: "Good" }));
    release();
    await settle();
    expect(notes.frontmatterOf(CREATED)).toEqual({ mood: 4 });
  });

  it("switches to the stored value when the note is indexed after mount", async () => {
    const { harness, notes, metadata } = await mountPeriod();
    notes.seed(PATH, "", { mood: 2 });
    metadata.setMetadata(PATH, { title: "2026-08-01", tags: [], properties: { mood: 2 } });
    harness.resolve(JournalsIndex).register({ journalName: "Daily", anchor: ANCHOR, path: PATH });
    await settle();
    expect(toggle("Mood").textContent).toContain("2");
  });

  it("opens no other row while a creation is pending", async () => {
    await mountPeriod();
    await fireEvent.click(toggle("Mood"));
    await fireEvent.click(screen.getByRole("button", { name: "Good" }));
    await settle();
    expect(screen.queryByRole("button", { name: /^Sleep/ })).toBeNull();
    await fireEvent.click(screen.getByText("Sleep"));
    expect(screen.queryByLabelText(m.routine_row_number_label({ name: "Sleep" }))).toBeNull();
    release();
    await settle();
    expect(screen.getByRole("button", { name: /^Sleep/ })).toBeTruthy();
    await settle();
  });

  it("keeps a second instance for the same period inert while another instance's creation is pending", async () => {
    const { harness } = await mountPeriod();
    await fireEvent.click(toggle("Mood"));
    await fireEvent.click(screen.getByRole("button", { name: "Good" }));
    await settle();

    harness.render(RoutineRows, {
      props: {
        target: { journalName: "Daily", anchor: ANCHOR },
        entries: [{ kind: "routine", routine: weight }],
        layout: "rows",
      },
    });
    expect(screen.queryByRole("button", { name: /^Weight/ })).toBeNull();

    release();
    await settle();
    expect(screen.getByRole("button", { name: /^Weight/ })).toBeTruthy();
    await settle();
  });

  it("closes a row left open when another instance starts creating the same period's note", async () => {
    const { harness } = await mountPeriod();
    await fireEvent.click(toggle("Mood"));
    expect(screen.getByRole("button", { name: "Good" })).toBeTruthy();

    harness.render(RoutineRows, {
      props: {
        target: { journalName: "Daily", anchor: ANCHOR },
        entries: [{ kind: "routine", routine: slept }],
        layout: "rows",
      },
    });
    await fireEvent.click(screen.getByRole("button", { name: /^Slept/ }));
    await fireEvent.click(screen.getByRole("button", { name: m.routine_row_check_done() }));
    await settle();

    expect(screen.queryByRole("button", { name: "Good" })).toBeNull();
    release();
    await settle();
  });
});

describe("RoutineRows", () => {
  beforeAll(() => initLocale("en"));

  describe("reading", () => {
    it("shows the placeholder for an absent value", async () => {
      await mount({});
      expect(toggle("Mood").textContent).toContain(m.routine_row_set());
    });

    it("shows a rating's label when it has one, the number otherwise", async () => {
      await mount({ mood: 4 });
      expect(toggle("Mood").textContent).toContain("Good");
      expect(toggle("Mood").textContent).not.toContain("4");
    });

    it("shows the number for an unlabelled rating point", async () => {
      await mount({ mood: 2 });
      expect(toggle("Mood").textContent).toContain("2");
    });

    it("shows a check as localized copy", async () => {
      await mount({ slept: "done" });
      expect(toggle("Slept").textContent).toContain(m.routine_row_check_value({ value: "done" }));
    });

    it("shows a number with its unit", async () => {
      await mount({ sleep: 7.5 });
      expect(toggle("Sleep").textContent).toContain("7.5");
      expect(toggle("Sleep").textContent).toContain("h");
    });

    it("shows an invalid stored value raw, marked", async () => {
      await mount({ mood: "4" });
      const row = toggle("Mood");
      expect(row.textContent).toContain("4");
      expect(row.querySelector(".is-invalid")).not.toBeNull();
    });

    it("keeps the raw value in the invalid row's accessible name and describes why", async () => {
      await mount({ mood: "4" });
      expect(screen.getByRole("button", { name: /^Mood.*4/ })).toBeTruthy();
      const row = toggle("Mood");
      const descriptionId = row.getAttribute("aria-describedby");
      expect(descriptionId).not.toBeNull();
      expect(document.querySelector(`#${CSS.escape(descriptionId ?? "")}`)?.textContent?.trim()).toBe(
        m.routine_row_invalid(),
      );
      expect(row.querySelector("[aria-label]")).toBeNull();
    });

    it("shows an empty stored value as empty", async () => {
      await mount({ mood: "" });
      expect(toggle("Mood").textContent).toContain(m.routine_row_empty());
    });

    it("renders an unknown entry without a way to open it", async () => {
      await mount({}, { entries: [{ kind: "unknown", key: "gone" }] });
      expect(screen.getByText(m.routine_row_unknown({ key: "gone" }))).toBeTruthy();
      expect(screen.queryAllByRole("button")).toHaveLength(0);
    });

    it("follows the note when its metadata changes", async () => {
      const { notes, metadata } = await mount({});
      metadata.setMetadata(PATH, { title: "2026-08-01", tags: [], properties: { mood: 2 } });
      notes.emitMetadataChanged(PATH);
      await nextTick();
      expect(toggle("Mood").textContent).toContain("2");
    });
  });

  describe("rating", () => {
    it("writes the pressed point and closes", async () => {
      const { notes } = await mount({});
      await fireEvent.click(toggle("Mood"));
      await fireEvent.click(screen.getByRole("button", { name: "Good" }));
      await settle();
      expect(notes.frontmatterOf(PATH)?.mood).toBe(4);
      expect(screen.queryByRole("button", { name: m.routine_row_clear() })).toBeNull();
    });

    it("marks the current point pressed", async () => {
      await mount({ mood: 2 });
      await fireEvent.click(toggle("Mood"));
      expect(screen.getByRole("button", { name: "2" }).getAttribute("aria-pressed")).toBe("true");
      expect(screen.getByRole("button", { name: "Good" }).getAttribute("aria-pressed")).toBe("false");
    });

    it("overwrites an invalid stored value", async () => {
      const { notes } = await mount({ mood: "4" });
      await fireEvent.click(toggle("Mood"));
      await fireEvent.click(screen.getByRole("button", { name: "3" }));
      await settle();
      expect(notes.frontmatterOf(PATH)?.mood).toBe(3);
    });

    it("clears an invalid stored value", async () => {
      const { notes } = await mount({ mood: "4" });
      await fireEvent.click(toggle("Mood"));
      await fireEvent.click(screen.getByRole("button", { name: m.routine_row_clear() }));
      await settle();
      expect(Object.hasOwn(notes.frontmatterOf(PATH) ?? {}, "mood")).toBe(false);
    });

    it("offers no Clear when nothing is stored", async () => {
      await mount({});
      await fireEvent.click(toggle("Mood"));
      expect(screen.queryByRole("button", { name: m.routine_row_clear() })).toBeNull();
    });
  });

  describe("check", () => {
    it("writes missed", async () => {
      const { notes } = await mount({});
      await fireEvent.click(toggle("Slept"));
      await fireEvent.click(screen.getByRole("button", { name: m.routine_row_check_missed() }));
      await settle();
      expect(notes.frontmatterOf(PATH)?.slept).toBe("missed");
    });
  });

  describe("number", () => {
    it("commits a typed value on Enter", async () => {
      const { notes } = await mount({});
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      await typeInto(input, "7.5");
      await fireEvent.keyDown(input, { key: "Enter" });
      await settle();
      expect(notes.frontmatterOf(PATH)?.sleep).toBe(7.5);
    });

    it("prefills the stored value", async () => {
      await mount({ sleep: 6 });
      await fireEvent.click(toggle("Sleep"));
      expect(numberInput("Sleep").value).toBe("6");
    });

    it("clears on an empty commit", async () => {
      const { notes } = await mount({ sleep: 6 });
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      await typeInto(input, "");
      await fireEvent.keyDown(input, { key: "Enter" });
      await settle();
      expect(Object.hasOwn(notes.frontmatterOf(PATH) ?? {}, "sleep")).toBe(false);
    });

    it("refuses a non-number, marks the input and stays open", async () => {
      const { notes } = await mount({ sleep: 6 });
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      await typeInto(input, "abc");
      await fireEvent.keyDown(input, { key: "Enter" });
      await settle();
      expect(notes.frontmatterOf(PATH)?.sleep).toBe(6);
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(numberInput("Sleep")).toBe(input);
    });

    it("ignores a blur caused by the window losing focus", async () => {
      const { notes } = await mount({});
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      input.focus();
      await typeInto(input, "8");
      expect(document.activeElement).toBe(input);
      await fireEvent.blur(input);
      await settle();
      expect(notes.frontmatterOf(PATH)).toEqual({});
    });

    it("accepts a single comma as the decimal separator", async () => {
      const { notes } = await mount({});
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      await typeInto(input, "7,5");
      await fireEvent.keyDown(input, { key: "Enter" });
      await settle();
      expect(notes.frontmatterOf(PATH)?.sleep).toBe(7.5);
    });

    it.each(["1,000.5", "7,5,1"])("refuses %s as a number", async (text) => {
      const { notes } = await mount({ sleep: 6 });
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      await typeInto(input, text);
      await fireEvent.keyDown(input, { key: "Enter" });
      await settle();
      expect(notes.frontmatterOf(PATH)?.sleep).toBe(6);
      expect(input.getAttribute("aria-invalid")).toBe("true");
    });

    it("does not write a recorded number when focus leaves an untouched field", async () => {
      const { notes } = await mount({ sleep: 6 });
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      input.focus();
      toggle("Mood").focus();
      await settle();
      expect(notes.frontmatterOf(PATH)?.sleep).toBe(6);
    });

    it("does not write an invalid stored value when focus leaves an untouched field", async () => {
      const { notes } = await mount({ sleep: "abc" });
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      input.focus();
      toggle("Mood").focus();
      await settle();
      expect(notes.frontmatterOf(PATH)?.sleep).toBe("abc");
    });

    it("prefills an invalid stored value raw, so Enter on the untouched field is refused", async () => {
      const { notes } = await mount({ sleep: "abc" });
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      expect(input.value).toBe("abc");
      await fireEvent.keyDown(input, { key: "Enter" });
      await settle();
      expect(notes.frontmatterOf(PATH)?.sleep).toBe("abc");
      expect(input.getAttribute("aria-invalid")).toBe("true");
    });

    it.each([
      ["null", null],
      ["empty string", ""],
    ])("keeps a stored %s when Enter lands on the untouched field", async (_label, stored) => {
      const { notes } = await mount({ sleep: stored });
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      expect(input.value).toBe("");
      await fireEvent.keyDown(input, { key: "Enter" });
      await settle();
      expect(Object.hasOwn(notes.frontmatterOf(PATH) ?? {}, "sleep")).toBe(true);
      expect(notes.frontmatterOf(PATH)?.sleep).toBe(stored);
      expect(input.getAttribute("aria-invalid")).toBe("true");
    });

    it("clears a stored empty value once the user edits the field and commits it empty", async () => {
      const { notes } = await mount({ sleep: null });
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      await typeInto(input, "5");
      await typeInto(input, "");
      await fireEvent.keyDown(input, { key: "Enter" });
      await settle();
      expect(Object.hasOwn(notes.frontmatterOf(PATH) ?? {}, "sleep")).toBe(false);
    });

    it("keeps focus in the field when Clear is pressed, so the blur never commits first", async () => {
      const { notes } = await mount({ sleep: 7 });
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      input.focus();
      await typeInto(input, "8");
      const clear = screen.getByRole("button", { name: m.routine_row_clear() });
      for (const type of ["pointerdown", "mousedown"]) {
        const press = new Event(type, { bubbles: true, cancelable: true });
        clear.dispatchEvent(press);
        expect(press.defaultPrevented).toBe(true);
      }
      expect(document.activeElement).toBe(input);
      await settle();
      expect(notes.frontmatterOf(PATH)?.sleep).toBe(7);
      await fireEvent.click(clear);
      await settle();
      expect(Object.hasOwn(notes.frontmatterOf(PATH) ?? {}, "sleep")).toBe(false);
    });

    it("lets Clear win over the blur that precedes its click", async () => {
      const { notes } = await mount({ sleep: 7 });
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      input.focus();
      await typeInto(input, "8");
      const clear = screen.getByRole("button", { name: m.routine_row_clear() });
      clear.focus();
      await settle();
      expect(notes.frontmatterOf(PATH)?.sleep).toBe(7);
      await fireEvent.click(clear);
      await settle();
      expect(Object.hasOwn(notes.frontmatterOf(PATH) ?? {}, "sleep")).toBe(false);
    });

    it("commits a valid typed value when focus moves to another row", async () => {
      const { notes } = await mount({});
      await fireEvent.click(toggle("Sleep"));
      const input = numberInput("Sleep");
      input.focus();
      await typeInto(input, "9");
      toggle("Mood").focus();
      await settle();
      expect(notes.frontmatterOf(PATH)?.sleep).toBe(9);
    });

    it("shows a bare number when the routine has no unit", async () => {
      await mount({ weight: 70 }, { entries: [{ kind: "routine", routine: weight }] });
      expect(toggle("Weight").textContent?.trim().endsWith("70")).toBe(true);
    });
  });

  describe("one open row", () => {
    it("closes the open row when another opens", async () => {
      await mount({});
      await fireEvent.click(toggle("Slept"));
      expect(screen.getByRole("button", { name: m.routine_row_check_done() })).toBeTruthy();
      await fireEvent.click(toggle("Mood"));
      expect(screen.queryByRole("button", { name: m.routine_row_check_done() })).toBeNull();
      expect(screen.getByRole("button", { name: "Good" })).toBeTruthy();
    });

    it("closes on Escape without writing", async () => {
      // Vue drops a bubbling event stamped in the same millisecond its listener was attached, so an
      // Escape sent within a millisecond of opening the row never reaches the row's handler.
      vi.useFakeTimers({ toFake: ["Date"] });
      try {
        const { notes } = await mount({ sleep: 6 });
        await fireEvent.click(toggle("Sleep"));
        const input = numberInput("Sleep");
        await typeInto(input, "9");
        vi.advanceTimersByTime(1);
        await fireEvent.keyDown(input, { key: "Escape" });
        await settle();
        expect(screen.queryByLabelText(m.routine_row_number_label({ name: "Sleep" }))).toBeNull();
        expect(notes.frontmatterOf(PATH)?.sleep).toBe(6);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("inside a modal", () => {
    it("closes an open row on a claimed Escape", async () => {
      const claims: (() => void)[] = [];
      const { notes } = await mount(
        { mood: 2 },
        {
          claimEscape: (onEscape) => {
            claims.push(onEscape);
            return () => void claims.splice(claims.indexOf(onEscape), 1);
          },
        },
      );
      expect(claims).toHaveLength(0);
      await fireEvent.click(toggle("Mood"));
      expect(claims).toHaveLength(1);

      claims[0]?.();
      await settle();

      expect(screen.queryByRole("button", { name: "Good" })).toBeNull();
      expect(claims).toHaveLength(0);
      expect(notes.frontmatterOf(PATH)?.mood).toBe(2);
    });
  });

  describe("readonly", () => {
    it("opens nothing", async () => {
      await mount({}, { readonly: true });
      await fireEvent.click(screen.getByText("Mood"));
      expect(screen.queryByRole("button")).toBeNull();
      expect(screen.getByText("Mood")).toBeTruthy();
    });
  });

  describe("a write to an existing note", () => {
    it("leaves the other rows interactive while it is in flight", async () => {
      const { notes } = await mount({});
      const real = notes.updateFrontmatter.bind(notes);
      const gate: { finish: () => void } = { finish: () => undefined };
      notes.updateFrontmatter = (path, mutate) =>
        AsyncResult._fromPromiseOfResult(
          new Promise((resolve) => {
            gate.finish = () => resolve(real(path, mutate));
          }),
        );
      await fireEvent.click(toggle("Mood"));
      await fireEvent.click(screen.getByRole("button", { name: "Good" }));
      await settle();
      expect(screen.getByRole("button", { name: /^Slept/ })).toBeTruthy();
      gate.finish();
      await settle();
    });
  });

  describe("layout", () => {
    it("marks the layout on the container", async () => {
      await mount({}, { layout: "inline" });
      expect(document.querySelector(".journal-routine-rows--inline")).not.toBeNull();
    });
  });

  describe("write failure", () => {
    it("shows a notice and keeps the stored value", async () => {
      const { harness } = await mount({ mood: 2 }, { missingFile: true });
      await fireEvent.click(toggle("Mood"));
      await fireEvent.click(screen.getByRole("button", { name: "Good" }));
      await settle();
      expect(harness.notices.messages).toEqual([m.routine_row_write_failed({ name: "Mood" })]);
      expect(toggle("Mood").textContent).toContain("2");
    });
  });
});

const entriesOf = (routine: Routine): RoutineRowEntry[] => [{ kind: "routine", routine }];

describe("RoutineRows with a number's goal", () => {
  beforeAll(() => initLocale("en"));

  const water = buildNumber({ goal: { type: "at-least", value: 8 } });
  const goal = m.routine_row_goal({ goal: "at-least", value: "8" });

  it("shows the goal beside the value", async () => {
    await mount({ water: 6 }, { entries: entriesOf(water) });
    expect(toggle("Water").textContent).toContain("6 glasses");
    expect(toggle("Water").textContent).toContain(goal);
  });

  it("shows an at-most goal", async () => {
    await mount({ water: 6 }, { entries: entriesOf(buildNumber({ goal: { type: "at-most", value: 2.5 } })) });
    expect(toggle("Water").textContent).toContain(m.routine_row_goal({ goal: "at-most", value: "2.5" }));
  });

  it("shows the goal before anything is recorded", async () => {
    await mount({}, { entries: entriesOf(water) });
    expect(toggle("Water").textContent).toContain(m.routine_row_set());
    expect(toggle("Water").textContent).toContain(goal);
  });

  it("keeps the goal while the row is open", async () => {
    await mount({ water: 6 }, { entries: entriesOf(water) });
    await fireEvent.click(toggle("Water"));
    expect(numberInput("Water").value).toBe("6");
    expect(screen.getByText(goal)).toBeTruthy();
  });

  it("shows the goal in a read-only row", async () => {
    await mount({ water: 6 }, { entries: entriesOf(water), readonly: true });
    expect(screen.getByText(goal)).toBeTruthy();
  });

  it("shows none for a number without one", async () => {
    await mount({ water: 6 }, { entries: entriesOf(buildNumber()) });
    expect(toggle("Water").textContent).not.toContain("Goal");
  });
});

const progress = (done: number, target: number): string =>
  m.routine_row_progress({ period: "week", state: "count", done: String(done), target: String(target) });
const pathOf = (day: string): VaultPath => `Daily/${day}.md` as VaultPath;
const gym = (): HTMLElement => toggle("Gym");

describe("RoutineRows with a cadence", () => {
  beforeAll(() => initLocale("en"));

  const TUESDAY = "2026-08-04";
  const WEDNESDAY = "2026-08-05";
  const threeAWeek = buildCheck({ cadence: { type: "times", per: "week", times: 3 } });

  async function mountWeek(days: Record<string, string>, routine: Routine = threeAWeek, write: "day" | "week" = "day") {
    const notes = new FakeNotesService();
    const metadata = new FakeNoteMetadataService();
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { Daily: fixedJournal("Daily", { type: write }) } },
      overrides: [
        overrideWith(NotesService, notes as unknown as NotesService),
        overrideWith(NoteMetadataService, metadata as unknown as NoteMetadataService),
      ],
    });
    const index = harness.resolve(JournalsIndex);
    const put = (day: string, value: string): void => {
      notes.seed(pathOf(day), "", { gym: value });
      metadata.setMetadata(pathOf(day), { title: day, tags: [], properties: { gym: value } });
    };
    const register = (day: string): void => {
      index.register({ journalName: "Daily", anchor: day as AnchorString, path: pathOf(day) });
    };
    for (const [day, value] of Object.entries(days)) {
      put(day, value);
      register(day);
    }
    harness.render(RoutineRows, {
      props: {
        target: { journalName: "Daily", anchor: WEDNESDAY as AnchorString },
        entries: [{ kind: "routine", routine }],
        layout: "rows",
      },
    });
    return { notes, index, put, register };
  }

  it("shows progress before anything is recorded", async () => {
    await mountWeek({});
    expect(gym().textContent).toContain(m.routine_row_set());
    expect(gym().textContent).toContain(progress(0, 3));
  });

  it("keeps the progress while the row is open", async () => {
    await mountWeek({ [TUESDAY]: "done" });
    await fireEvent.click(gym());
    expect(screen.getByText(progress(1, 3))).toBeTruthy();
    expect(screen.getByRole("button", { name: m.routine_row_check_done() })).toBeTruthy();
  });

  it("shows a week skipped whole as skipped", async () => {
    const week = Object.fromEntries(Array.from({ length: 7 }, (_, day) => [`2026-08-0${String(day + 3)}`, "skipped"]));
    await mountWeek(week);
    expect(gym().textContent).toContain(
      m.routine_row_progress({ period: "week", state: "excused", done: "0", target: "0" }),
    );
  });

  it("shows no progress and no Skipped without a cadence", async () => {
    await mountWeek({ [TUESDAY]: "done" }, buildCheck());
    expect(gym().textContent).not.toContain(" of ");
    await fireEvent.click(gym());
    expect(screen.queryByRole("button", { name: m.routine_row_check_skipped() })).toBeNull();
  });

  it("offers no Skipped for a cadence on a journal whose periods are not days", async () => {
    await mountWeek({}, threeAWeek, "week");
    await fireEvent.click(gym());
    expect(screen.getByRole("button", { name: m.routine_row_check_missed() })).toBeTruthy();
    expect(screen.queryByRole("button", { name: m.routine_row_check_skipped() })).toBeNull();
  });

  it("follows another day's note", async () => {
    const { notes, put } = await mountWeek({ [TUESDAY]: "missed" });
    expect(gym().textContent).toContain(progress(0, 3));
    put(TUESDAY, "done");
    notes.emitMetadataChanged(pathOf(TUESDAY));
    await nextTick();
    expect(gym().textContent).toContain(progress(1, 3));
  });

  it("follows a note created and then deleted in the period", async () => {
    const { index, put, register } = await mountWeek({});
    put(TUESDAY, "done");
    register(TUESDAY);
    await nextTick();
    expect(gym().textContent).toContain(progress(1, 3));
    index.unregister(pathOf(TUESDAY), "deleted");
    await nextTick();
    expect(gym().textContent).toContain(progress(0, 3));
  });

  it("moves to the new week when the week start changes", async () => {
    installTestCalendar({ dow: 1, doy: 4 });
    await mountWeek({ "2026-08-02": "done" });
    expect(gym().textContent).toContain(progress(0, 3));
    installTestCalendar({ dow: 0, doy: 6 });
    await nextTick();
    expect(gym().textContent).toContain(progress(1, 3));
  });

  it("records a skipped day", async () => {
    const { notes } = await mountWeek({ [WEDNESDAY]: "missed" });
    await fireEvent.click(gym());
    await fireEvent.click(screen.getByRole("button", { name: m.routine_row_check_skipped() }));
    await settle();
    expect(notes.frontmatterOf(pathOf(WEDNESDAY))?.gym).toBe("skipped");
  });

  it("keeps reading and offering Skipped after the cadence is gone", async () => {
    await mountWeek({ [WEDNESDAY]: "skipped" }, buildCheck());
    expect(gym().textContent).toContain(m.routine_row_check_skipped());
    expect(gym().textContent).not.toContain(m.routine_row_invalid());
    await fireEvent.click(gym());
    const skipped = screen.getByRole("button", { name: m.routine_row_check_skipped() });
    expect(skipped.getAttribute("aria-pressed")).toBe("true");
  });
});

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
}
