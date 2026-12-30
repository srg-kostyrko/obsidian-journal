import userEvent from "@testing-library/user-event";
import { screen, waitFor, within } from "@testing-library/vue";
import { describe, expect, it } from "vitest";

import type { JournalDecoration, JournalDecorationCondition } from "@/decorations";
import { m } from "@/i18n";
import type { TypeId } from "@/journals";
import { journalsCoreModule } from "@/journals/module";
import type { Routine, RoutineId } from "@/journals/routines/config";
import { buildCheck, buildNumber, buildRating } from "@/journals/routines/testing";
import { buildNoteletType, fixedJournal } from "@/journals/testing";
import { calendarAppearanceCoreModule } from "@/notes-calendar/appearance/module";
import { testContainer } from "@/testing";

import { buildCondition, buildStyle, buildText } from "../../testing";

import { CALENDAR_CONDITION_TYPES, conditionTypeOptions } from "./condition-types";
import EditDecorationModal from "./EditDecorationModal.vue";

const transparent = { type: "transparent" as const };
const minimalDecoration: JournalDecoration = {
  mode: "and",
  conditions: [{ type: "has-note", presence: "exists" }],
  styles: [{ type: "background", color: transparent }],
};

async function mountModal(options: {
  conditionTypes: readonly JournalDecorationCondition["type"][];
  decoration?: JournalDecoration;
}) {
  const harness = await testContainer({ modules: [journalsCoreModule, calendarAppearanceCoreModule] });
  return harness.renderModal(EditDecorationModal, {
    props: { conditionTypes: options.conditionTypes, decoration: options.decoration },
  });
}

const ALL_CONDITION_TYPES: readonly JournalDecorationCondition["type"][] = [
  "title",
  "tag",
  "property",
  "has-note",
  "note-size",
  "tasks",
  "date",
  "weekday",
  "offset",
  "has-notelet",
];

async function mountWith(options: { conditions: JournalDecorationCondition[] }) {
  await mountModal({
    conditionTypes: ALL_CONDITION_TYPES,
    decoration: { mode: "and", conditions: options.conditions, styles: [{ type: "background", color: transparent }] },
  });
  await userEvent.click(screen.getByText(m.decoration_modal_add_condition()));
  const rendered = ALL_CONDITION_TYPES.filter(
    (t) => screen.queryByText(m.decoration_condition_type_label({ type: t })) !== null,
  ).map((t) => ({ value: t, label: m.decoration_condition_type_label({ type: t }) }));
  return { options: rendered };
}

async function mountInJournal(routines: Routine[]) {
  const harness = await testContainer({
    modules: [journalsCoreModule, calendarAppearanceCoreModule],
    data: { journals: { daily: fixedJournal("daily", { type: "day" }, { routines }) } },
  });
  return harness.renderModal(EditDecorationModal, {
    props: { conditionTypes: conditionTypeOptions.day, decoration: minimalDecoration, journalName: "daily" },
  });
}

async function addRoutine(): Promise<void> {
  await userEvent.click(screen.getByText(m.decoration_modal_add_condition()));
  await userEvent.click(screen.getByText(m.decoration_condition_type_label({ type: "routine" })));
}

const nameField = (): HTMLInputElement => screen.getByRole("textbox", { name: m.decoration_modal_name_label() });

const routine = (routineId: string, condition: "met" | "done"): JournalDecorationCondition => ({
  type: "routine",
  routineId,
  condition,
});
const warning = () => screen.queryByText(m.decoration_modal_goal_never());

async function openWithStyle(style: JournalDecoration["styles"][number]) {
  const harness = await testContainer({
    modules: [journalsCoreModule, calendarAppearanceCoreModule],
    data: { journals: { daily: fixedJournal("daily", { type: "day" }, { routines: [buildNumber()] }) } },
  });
  const draft = { ...minimalDecoration, styles: [style] };
  const modal = harness.renderModal(EditDecorationModal, {
    props: { conditionTypes: conditionTypeOptions.day, draft, journalName: "daily" },
  });
  const create = screen.getByRole<HTMLButtonElement>("button", { name: m.common_action_create() });
  return { ...modal, draft, create };
}

describe("EditDecorationModal", () => {
  describe("a text style", () => {
    it("saves with a variable the routine leaves empty", async () => {
      const { submit, draft, create } = await openWithStyle(buildText({ pattern: "{{value}}/{{goal}}", size: 0.1 }));
      await userEvent.click(create);
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({ decoration: draft });
      });
    });

    it.each([
      ["an unknown variable", { pattern: "{{foo}}" }],
      ["no text", { pattern: "" }],
      ["an unknown variable for narrow calendars", { narrow: { type: "pattern", pattern: "{{foo}}" } }],
      ["no text for narrow calendars", { narrow: { type: "pattern", pattern: "" } }],
    ] as const)("cannot be saved with %s", async (_label, overrides) => {
      const { create } = await openWithStyle(buildText(overrides));
      expect(create.disabled).toBe(true);
    });

    it("can be saved again once narrow calendars show the same text", async () => {
      const { create } = await openWithStyle(buildText({ narrow: { type: "pattern", pattern: "" } }));
      await userEvent.selectOptions(
        screen.getByRole("combobox", { name: m.decoration_text_narrow_label() }),
        m.decoration_text_narrow_option({ option: "same" }),
      );
      expect(create.disabled).toBe(false);
    });
  });

  it("creates from a draft without further edits", async () => {
    const harness = await testContainer({ modules: [journalsCoreModule, calendarAppearanceCoreModule] });
    const draft = { ...minimalDecoration, name: "Gym" };
    const { submit } = harness.renderModal(EditDecorationModal, {
      props: { conditionTypes: conditionTypeOptions.day, draft },
    });

    expect(nameField().value).toBe("Gym");
    await userEvent.click(screen.getByText(m.common_action_create()));

    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith({ decoration: draft });
    });
  });

  it.each([
    ["background", { type: "background", color: transparent }],
    ["text", { type: "color", color: transparent }],
    // At the smallest size: jsdom's float math fails the size field's step check on any other.
    ["shape", buildStyle("shape", { size: 0.1 })],
    ["icon", buildStyle("icon", { size: 0.1 })],
    ["corner", buildStyle("corner")],
    ["border", buildStyle("border")],
  ] as const)("colors a %s by a rating", async (_label, style) => {
    const harness = await testContainer({
      modules: [journalsCoreModule, calendarAppearanceCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }, { routines: [buildRating()] }) } },
    });
    const { submit } = harness.renderModal(EditDecorationModal, {
      props: {
        conditionTypes: conditionTypeOptions.day,
        decoration: { ...minimalDecoration, styles: [style] },
        journalName: "daily",
      },
    });

    const picker = screen.getByRole("option", { name: m.decoration_color_ramp_kind() }).closest("select");
    await userEvent.selectOptions(picker!, m.decoration_color_ramp_kind());
    await userEvent.click(screen.getByText(m.common_action_submit()));

    const ramp = expect.objectContaining({ type: "ramp", routineId: "mood-id" }) as unknown;
    const side = expect.objectContaining({ color: ramp }) as unknown;
    const colored = style.type === "border" ? { left: side, right: side, top: side, bottom: side } : { color: ramp };
    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith({
        decoration: expect.objectContaining({ styles: [expect.objectContaining(colored)] }) as unknown,
      });
    });
  });

  describe("routine goals", () => {
    const weekly = buildCheck({ cadence: { type: "times", per: "week", times: 3 } });
    const monthly = buildCheck({
      id: "read-id" as RoutineId,
      name: "Read",
      frontmatterKey: "read",
      cadence: { type: "times", per: "month", times: 9 },
    });
    async function mountGoals(mode: "and" | "or", conditions: JournalDecorationCondition[]) {
      const harness = await testContainer({
        modules: [journalsCoreModule, calendarAppearanceCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }, { routines: [weekly, monthly] }) } },
      });
      harness.renderModal(EditDecorationModal, {
        props: {
          conditionTypes: conditionTypeOptions.day,
          decoration: { ...minimalDecoration, mode, conditions },
          journalName: "daily",
        },
      });
    }

    it.each([
      ["a goal with a day condition", [routine("gym-id", "met"), routine("gym-id", "done")]],
      ["a weekly with a monthly goal", [routine("gym-id", "met"), routine("read-id", "met")]],
    ])("warns while %s must both hold", async (_label, conditions) => {
      await mountGoals("and", conditions);
      expect(warning()).not.toBeNull();
      expect(screen.getByText<HTMLButtonElement>(m.common_action_submit()).disabled).toBe(false);

      await userEvent.selectOptions(
        screen.getByDisplayValue(m.decoration_modal_mode_option({ kind: "and" })),
        m.decoration_modal_mode_option({ kind: "or" }),
      );

      expect(warning()).toBeNull();
    });

    it("does not warn about a goal on its own", async () => {
      await mountGoals("and", [routine("gym-id", "met")]);
      expect(warning()).toBeNull();
    });
  });

  describe("routine conditions", () => {
    it("submits an added routine condition on the journal's first routine", async () => {
      const { submit } = await mountInJournal([buildRating()]);
      await addRoutine();
      await userEvent.click(screen.getByText(m.common_action_submit()));

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({
          decoration: expect.objectContaining({
            conditions: [
              { type: "has-note", presence: "exists" },
              { type: "routine", routineId: "mood-id", condition: "recorded" },
            ],
          }) as unknown,
        });
      });
    });

    it("submits a decimal value for a number routine", async () => {
      const { submit } = await mountInJournal([buildNumber()]);
      await addRoutine();
      await userEvent.selectOptions(
        screen.getByRole("combobox", { name: m.decoration_condition_op_label() }),
        m.decoration_condition_routine_op_option({ condition: "gte" }),
      );
      const value = screen.getByRole("spinbutton", { name: m.decoration_condition_routine_value_label() });
      await userEvent.clear(value);
      await userEvent.type(value, "7.5");
      await userEvent.click(screen.getByText(m.common_action_submit()));

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({
          decoration: expect.objectContaining({
            conditions: [
              { type: "has-note", presence: "exists" },
              { type: "routine", routineId: "water-id", condition: "gte", value: 7.5 },
            ],
          }) as unknown,
        });
      });
    });

    it("leaves nothing behind when the routine condition is removed again", async () => {
      const { submit } = await mountInJournal([buildRating()]);
      await addRoutine();
      const row = screen.getByText(m.decoration_condition_type_short({ type: "routine" })).closest(".condition-header");
      await userEvent.click(within(row as HTMLElement).getByRole("button"));
      await userEvent.click(screen.getByText(m.common_action_submit()));

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({
          decoration: expect.objectContaining({
            conditions: [{ type: "has-note", presence: "exists" }],
          }) as unknown,
        });
      });
    });
  });

  describe("name", () => {
    it("submits the typed name", async () => {
      const { submit } = await mountModal({ conditionTypes: conditionTypeOptions.day, decoration: minimalDecoration });
      await userEvent.type(nameField(), "Release 3.8");
      await userEvent.click(screen.getByText(m.common_action_submit()));
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({
          decoration: expect.objectContaining({ name: "Release 3.8" }) as unknown,
        });
      });
    });

    it.each(["", " ".repeat(3)])("submits no name key when the field is %j", async (typed) => {
      const { submit } = await mountModal({ conditionTypes: conditionTypeOptions.day, decoration: minimalDecoration });
      if (typed !== "") await userEvent.type(nameField(), typed);
      await userEvent.click(screen.getByText(m.common_action_submit()));
      await waitFor(() => {
        expect(submit).toHaveBeenCalled();
      });
      const [{ decoration }] = submit.mock.calls[0] as unknown as [{ decoration: JournalDecoration }];
      expect("name" in decoration).toBe(false);
    });

    it("shows an existing decoration's name", async () => {
      await mountModal({
        conditionTypes: conditionTypeOptions.day,
        decoration: { ...minimalDecoration, name: "Anna" },
      });
      expect(nameField().value).toBe("Anna");
    });
  });

  describe("submit gating", () => {
    it("disables Save when no conditions are defined", async () => {
      await mountModal({
        conditionTypes: conditionTypeOptions.day,
        decoration: { mode: "and", conditions: [], styles: [{ type: "background", color: transparent }] },
      });
      expect(screen.getByText(m.common_action_submit()).closest("button")?.disabled).toBe(true);
    });

    it("disables Save when no styles are defined", async () => {
      await mountModal({
        conditionTypes: conditionTypeOptions.day,
        decoration: { mode: "and", conditions: [{ type: "has-note", presence: "exists" }], styles: [] },
      });
      expect(screen.getByText(m.common_action_submit()).closest("button")?.disabled).toBe(true);
    });

    it("disables Save while a tasks condition holds an unfinished narrowing row", async () => {
      // An empty heading row would still replace the journal's own heading conditions, so saving
      // it would widen the condition past the journal's filter rather than leave it unconstrained.
      await mountModal({
        conditionTypes: conditionTypeOptions.day,
        decoration: {
          mode: "and",
          conditions: [
            buildCondition("tasks", {
              filter: { mode: "and", conditions: [{ type: "heading", condition: "under", headings: [] }] },
            }),
          ],
          styles: [{ type: "background", color: transparent }],
        },
      });
      expect(screen.getByText(m.common_action_submit()).closest("button")?.disabled).toBe(true);
    });

    it("allows Save once the tasks condition's narrowing rows are filled in", async () => {
      await mountModal({
        conditionTypes: conditionTypeOptions.day,
        decoration: {
          mode: "and",
          conditions: [
            buildCondition("tasks", {
              filter: { mode: "and", conditions: [{ type: "heading", condition: "under", headings: ["Work"] }] },
            }),
          ],
          styles: [{ type: "background", color: transparent }],
        },
      });
      expect(screen.getByText(m.common_action_submit()).closest("button")?.disabled).toBe(false);
    });

    it("submits when both arrays are populated", async () => {
      const { submit } = await mountModal({ conditionTypes: conditionTypeOptions.day, decoration: minimalDecoration });
      await userEvent.click(screen.getByText(m.common_action_submit()));
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({ decoration: expect.objectContaining({ mode: "and" }) as unknown });
      });
    });

    it("blocks submit and shows an error when a property condition has a blank name", async () => {
      const { submit } = await mountModal({
        conditionTypes: conditionTypeOptions.day,
        decoration: {
          mode: "and",
          conditions: [
            {
              type: "property",
              name: "",
              valueType: "text",
              condition: "exists",
              value: "",
              source: "note",
              quantifier: "any",
              typeIds: [],
            },
          ],
          styles: [{ type: "background", color: transparent }],
        },
      });
      await userEvent.click(screen.getByText(m.common_action_submit()));
      expect(await screen.findByText(m.journal_property_name_required())).toBeTruthy();
      expect(submit).not.toHaveBeenCalled();
    });
  });

  describe("add-condition options", () => {
    it("offers date and weekday for day write type", async () => {
      await mountModal({ conditionTypes: conditionTypeOptions.day, decoration: minimalDecoration });
      await userEvent.click(screen.getByText(m.decoration_modal_add_condition()));
      expect(screen.getByText(m.decoration_condition_type_label({ type: "date" }))).toBeTruthy();
      expect(screen.getByText(m.decoration_condition_type_label({ type: "weekday" }))).toBeTruthy();
      expect(screen.getByText(m.decoration_condition_type_label({ type: "has-notelet" }))).toBeTruthy();
      expect(screen.queryByText(m.decoration_condition_type_label({ type: "offset" }))).toBeNull();
    });

    it("offers offset for custom write type but not date or weekday", async () => {
      await mountModal({ conditionTypes: conditionTypeOptions.custom, decoration: minimalDecoration });
      await userEvent.click(screen.getByText(m.decoration_modal_add_condition()));
      expect(screen.getByText(m.decoration_condition_type_label({ type: "offset" }))).toBeTruthy();
      expect(screen.queryByText(m.decoration_condition_type_label({ type: "date" }))).toBeNull();
    });

    it("offers only common types for week write type", async () => {
      await mountModal({ conditionTypes: conditionTypeOptions.week, decoration: minimalDecoration });
      await userEvent.click(screen.getByText(m.decoration_modal_add_condition()));
      expect(screen.queryByText(m.decoration_condition_type_label({ type: "date" }))).toBeNull();
      expect(screen.queryByText(m.decoration_condition_type_label({ type: "offset" }))).toBeNull();
    });

    it("offers only date and weekday for a calendar owner", async () => {
      await mountModal({ conditionTypes: CALENDAR_CONDITION_TYPES });
      await userEvent.click(screen.getByText(m.decoration_modal_add_condition()));
      expect(screen.getByText(m.decoration_condition_type_label({ type: "date" }))).toBeTruthy();
      expect(screen.getByText(m.decoration_condition_type_label({ type: "weekday" }))).toBeTruthy();
      expect(screen.queryByText(m.decoration_condition_type_label({ type: "has-note" }))).toBeNull();
    });

    it("offers note-size again once one is already present", async () => {
      const { options } = await mountWith({ conditions: [buildCondition("note-size")] });
      expect(options.map((o) => o.value)).toContain("note-size");
    });

    it("does not offer has-note twice", async () => {
      const { options } = await mountWith({ conditions: [buildCondition("has-note")] });
      expect(options.map((o) => o.value)).not.toContain("has-note");
    });

    it("offers tasks again once one is already present", async () => {
      const { options } = await mountWith({ conditions: [buildCondition("tasks")] });
      expect(options.map((o) => o.value)).toContain("tasks");
      expect(screen.getByText(m.decoration_condition_type_label({ type: "tasks" }))).toBeTruthy();
    });

    it("does not offer weekday twice", async () => {
      // weekdays is already a set, so a second condition can say nothing new.
      const { options } = await mountWith({ conditions: [buildCondition("weekday")] });
      expect(options.map((o) => o.value)).not.toContain("weekday");
    });

    it("does not offer has-notelet twice", async () => {
      // typeIds is already a set, so a second condition can say nothing new.
      const { options } = await mountWith({ conditions: [buildCondition("has-notelet")] });
      expect(options.map((o) => o.value)).not.toContain("has-notelet");
    });
  });

  describe("mode change", () => {
    it("reflects the chosen mode in the submitted decoration", async () => {
      const { submit } = await mountModal({
        conditionTypes: conditionTypeOptions.day,
        decoration: { ...minimalDecoration, mode: "and" },
      });
      await userEvent.selectOptions(
        screen.getByDisplayValue(m.decoration_modal_mode_option({ kind: "and" })),
        m.decoration_modal_mode_option({ kind: "or" }),
      );
      await userEvent.click(screen.getByText(m.common_action_submit()));
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({ decoration: expect.objectContaining({ mode: "or" }) as unknown });
      });
    });
  });

  describe("removing a condition", () => {
    it("does not leak the removed condition's fields into the one that shifts into its place", async () => {
      const { submit } = await mountModal({
        conditionTypes: conditionTypeOptions.day,
        decoration: {
          mode: "and",
          conditions: [
            { type: "title", condition: "contains", value: "draft" },
            { type: "weekday", weekdays: [1, 2] },
          ],
          styles: [{ type: "background", color: transparent }],
        },
      });
      await userEvent.click(screen.getAllByRole("button", { name: "" })[0]);
      await userEvent.click(screen.getByText(m.common_action_submit()));
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({
          decoration: expect.objectContaining({
            conditions: [{ type: "weekday", weekdays: [1, 2] }],
          }) as unknown,
        });
      });
    });
  });

  describe("journal name hand-off", () => {
    it("passes journalName through to ConditionItem's notelet-type picker", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule, calendarAppearanceCoreModule],
        data: {
          journals: {
            Work: fixedJournal(
              "Work",
              { type: "day" },
              {
                notelets: {
                  meeting: buildNoteletType({ id: "unrelated-a" as TypeId, name: "Meeting" }),
                  "1o1": buildNoteletType({ id: "unrelated-b" as TypeId, name: "1o1" }),
                },
              },
            ),
          },
        },
      });
      harness.renderModal(EditDecorationModal, {
        props: {
          conditionTypes: conditionTypeOptions.day,
          journalName: "Work",
          decoration: {
            mode: "and",
            conditions: [{ type: "has-notelet", typeIds: [] }],
            styles: [{ type: "background", color: transparent }],
          },
        },
      });
      expect(screen.getByRole("button", { name: "Meeting" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "1o1" })).toBeTruthy();
    });
  });

  describe("style canvas", () => {
    it("keeps the submit button disabled until the decoration has a style", async () => {
      await mountModal({ conditionTypes: conditionTypeOptions.day });
      await userEvent.click(screen.getByRole("button", { name: m.decoration_modal_add_condition() }));
      await userEvent.click(
        screen.getByRole("button", { name: m.decoration_condition_type_label({ type: "has-note" }) }),
      );
      expect(screen.getByRole<HTMLButtonElement>("button", { name: m.common_action_create() }).disabled).toBe(true);
    });

    it("enables submit once a condition and a style are present", async () => {
      await mountModal({ conditionTypes: conditionTypeOptions.day });
      await userEvent.click(screen.getByRole("button", { name: m.decoration_modal_add_condition() }));
      await userEvent.click(
        screen.getByRole("button", { name: m.decoration_condition_type_label({ type: "has-note" }) }),
      );
      await userEvent.click(
        screen.getByRole("button", { name: m.decoration_canvas_region_label({ type: "background" }) }),
      );
      expect(screen.getByRole<HTMLButtonElement>("button", { name: m.common_action_create() }).disabled).toBe(false);
    });

    it("no longer offers an add-style dropdown", async () => {
      await mountModal({ conditionTypes: conditionTypeOptions.day });
      expect(screen.queryByRole("button", { name: m.decoration_modal_add_style() })).toBeNull();
    });
  });
});
