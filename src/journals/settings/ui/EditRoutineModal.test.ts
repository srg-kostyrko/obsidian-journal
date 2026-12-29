import userEvent from "@testing-library/user-event";
import { screen, waitFor, within } from "@testing-library/vue";
import { describe, expect, it } from "vitest";
import { nextTick } from "vue";

import { installTestCalendar } from "@/calendar/testing";
import { m } from "@/i18n";
import { journalsCoreModule } from "@/journals/module";
import type { TypeId } from "@/journals/notelets/config";
import { buildNoteletType, customJournal, fixedJournal } from "@/journals/testing";
import { testContainer, type TestHarness } from "@/testing";

import { MAX_RATING_POINTS, type Routine, type RoutineId } from "../../routines/config";

import EditRoutineModal from "./EditRoutineModal.vue";
import { editRoutineModal } from "./modals";

import type { Prompt } from "../../prompts/config";

const mood: Routine = {
  id: "r_mood" as RoutineId,
  name: "Mood",
  frontmatterKey: "mood",
  kind: "rating",
  start: 1,
  end: 5,
  labels: { "1": "Awful", "5": "Great" },
};
const slept: Routine = { id: "r_sleep" as RoutineId, name: "Slept", frontmatterKey: "slept", kind: "check" };
const steps: Routine = { id: "r_steps" as RoutineId, name: "Steps", frontmatterKey: "steps", kind: "number", unit: "" };

const energyPrompt: Prompt = {
  variable: "energy",
  question: "Energy?",
  type: "text",
  frontmatterKey: "energy",
  required: false,
};

async function setup(routines: Routine[] = []): Promise<TestHarness> {
  return testContainer({
    modules: [journalsCoreModule],
    data: { journals: { daily: fixedJournal("daily", { type: "day" }, { routines, prompts: [energyPrompt] }) } },
  });
}

const nameInput = (): HTMLElement => screen.getByLabelText(m.journal_routine_name());
const propertyInput = (): HTMLElement => screen.getByLabelText(m.journal_routine_property());
const kindSelect = (): HTMLElement => screen.getByLabelText(m.journal_routine_kind());
const expectedSelect = (): HTMLSelectElement => screen.getByLabelText(m.journal_routine_expected());
const timesInput = (): HTMLInputElement => screen.getByLabelText(m.journal_routine_times());
const goalSelect = (): HTMLSelectElement => screen.getByLabelText(m.journal_routine_goal());
const goalInput = (): HTMLInputElement => screen.getByLabelText(m.journal_routine_goal_value());
const startInput = (): HTMLElement => screen.getByLabelText(m.journal_routine_scale_start());
const endInput = (): HTMLElement => screen.getByLabelText(m.journal_routine_scale_end());
const labelInput = (point: number): HTMLElement =>
  screen.getByLabelText(m.journal_routine_label({ point: String(point) }));
const shownLabelPoints = (): number[] =>
  Array.from({ length: 21 }, (_, index) => index - 10).filter(
    (point) => screen.queryByLabelText(m.journal_routine_label({ point: String(point) })) !== null,
  );
const scaleError = (): string => m.journal_routine_scale_invalid({ max: String(MAX_RATING_POINTS) });

async function fillNew(name: string, key: string): Promise<void> {
  await userEvent.type(nameInput(), name);
  await userEvent.type(propertyInput(), key);
}

async function setScale(start: number, end: number): Promise<void> {
  await userEvent.clear(startInput());
  await userEvent.type(startInput(), String(start));
  await userEvent.clear(endInput());
  await userEvent.type(endInput(), String(end));
}

const warning = (): string => m.journal_routine_type_conflict({ property: "mood", type: "text" });

async function setTimes(text: string): Promise<void> {
  await userEvent.clear(timesInput());
  if (text !== "") await userEvent.type(timesInput(), text);
}

async function setGoal(text: string): Promise<void> {
  await userEvent.clear(goalInput());
  if (text !== "") await userEvent.type(goalInput(), text);
}

async function submitForm(): Promise<void> {
  await userEvent.click(screen.getByText(m.common_action_submit()));
}

describe("editRoutineModal definition", () => {
  it("titles the modal for adding a routine when no routine id is given", () => {
    expect(editRoutineModal.title({ journalName: "daily" })).toBe(m.journal_routine_modal_title({ mode: "add" }));
  });

  it("titles the modal for editing a routine when a routine id is given", () => {
    expect(editRoutineModal.title({ journalName: "daily", routineId: mood.id })).toBe(
      m.journal_routine_modal_title({ mode: "edit" }),
    );
  });
});

describe("EditRoutineModal", () => {
  describe("submitting", () => {
    it("submits a new rating routine with a fresh id and the entered scale and labels", async () => {
      const harness = await setup();
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily" } });
      await fillNew("Mood", "mood");
      await setScale(-2, 2);
      await userEvent.type(labelInput(-2), "Bad");
      await submitForm();

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({
          id: expect.stringMatching(/.+/u) as unknown,
          name: "Mood",
          frontmatterKey: "mood",
          kind: "rating",
          start: -2,
          end: 2,
          labels: { "-2": "Bad" },
        });
      });
    });

    it("submits a new check routine with no rating or number fields", async () => {
      const harness = await setup();
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily" } });
      await fillNew("Slept", "slept");
      await userEvent.selectOptions(screen.getByLabelText(m.journal_routine_kind()), "check");
      await submitForm();

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({
          id: expect.stringMatching(/.+/u) as unknown,
          name: "Slept",
          frontmatterKey: "slept",
          kind: "check",
        });
      });
    });

    it("submits a new number routine with its unit", async () => {
      const harness = await setup();
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily" } });
      await fillNew("Steps", "steps");
      await userEvent.selectOptions(screen.getByLabelText(m.journal_routine_kind()), "number");
      await userEvent.type(screen.getByLabelText(m.journal_routine_unit()), "km");
      await submitForm();

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({
          id: expect.stringMatching(/.+/u) as unknown,
          name: "Steps",
          frontmatterKey: "steps",
          kind: "number",
          unit: "km",
        });
      });
    });

    it("keeps the id of an edited routine", async () => {
      const harness = await setup([mood, steps]);
      const { submit } = harness.renderModal(EditRoutineModal, {
        props: { journalName: "daily", routineId: steps.id },
      });
      await userEvent.clear(nameInput());
      await userEvent.type(nameInput(), "Walked");
      await submitForm();

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({ ...steps, name: "Walked" });
      });
    });

    it("drops the rating fields when an edited rating routine becomes a check", async () => {
      const harness = await setup([mood]);
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily", routineId: mood.id } });
      await userEvent.selectOptions(screen.getByLabelText(m.journal_routine_kind()), "check");
      await submitForm();

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({ id: mood.id, name: "Mood", frontmatterKey: "mood", kind: "check" });
      });
    });
  });

  describe("validation", () => {
    it("refuses an empty name", async () => {
      const harness = await setup();
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily" } });
      await userEvent.type(propertyInput(), "mood");
      await submitForm();

      await waitFor(() => {
        expect(screen.getByText(m.journal_routine_name_required())).toBeTruthy();
      });
      expect(submit).not.toHaveBeenCalled();
    });

    it("refuses an empty property name", async () => {
      const harness = await setup();
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily" } });
      await userEvent.type(nameInput(), "Mood");
      await submitForm();

      await waitFor(() => {
        expect(screen.getByText(m.journal_property_name_required())).toBeTruthy();
      });
      expect(submit).not.toHaveBeenCalled();
    });

    it("refuses a property name a question already writes to", async () => {
      const harness = await setup();
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily" } });
      await fillNew("Energy", "energy");
      await submitForm();

      await waitFor(() => {
        expect(screen.getByText(m.journal_property_key_taken({ name: "energy" }))).toBeTruthy();
      });
      expect(submit).not.toHaveBeenCalled();
    });

    it("refuses a property name a notelet type's question writes to, which clearing a period note deletes", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: {
          journals: {
            daily: fixedJournal(
              "daily",
              { type: "day" },
              {
                notelets: {
                  nt_1: buildNoteletType({
                    id: "nt_1" as TypeId,
                    prompts: [{ ...energyPrompt, frontmatterKey: "feeling" }],
                  }),
                },
              },
            ),
          },
        },
      });
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily" } });
      await fillNew("Feeling", "feeling");
      await submitForm();

      await waitFor(() => {
        expect(screen.getByText(m.journal_property_key_taken({ name: "feeling" }))).toBeTruthy();
      });
      expect(submit).not.toHaveBeenCalled();
    });

    it("refuses a property name another routine already writes to", async () => {
      const harness = await setup([mood, slept]);
      const { submit } = harness.renderModal(EditRoutineModal, {
        props: { journalName: "daily", routineId: slept.id },
      });
      await userEvent.clear(propertyInput());
      await userEvent.type(propertyInput(), "mood");
      await submitForm();

      await waitFor(() => {
        expect(screen.getByText(m.journal_property_key_taken({ name: "mood" }))).toBeTruthy();
      });
      expect(submit).not.toHaveBeenCalled();
    });

    it("accepts the routine's own property name when editing it", async () => {
      const harness = await setup([mood]);
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily", routineId: mood.id } });
      await submitForm();

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith(mood);
      });
    });

    it.each([
      [0, 9],
      [-2, 2],
    ])("accepts a %i..%i scale", async (start, end) => {
      const harness = await setup();
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily" } });
      await fillNew("Mood", "mood");
      await setScale(start, end);
      await submitForm();

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith(expect.objectContaining({ kind: "rating", start, end }));
      });
    });

    it.each([
      [0, 10],
      [3, 3],
    ])("refuses a %i..%i scale", async (start, end) => {
      const harness = await setup();
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily" } });
      await fillNew("Mood", "mood");
      await setScale(start, end);
      await submitForm();

      await waitFor(() => {
        expect(screen.getByText(scaleError())).toBeTruthy();
      });
      expect(submit).not.toHaveBeenCalled();
    });
  });

  describe("expectation", () => {
    const weekly: Routine = { ...slept, cadence: { type: "times", per: "week", times: 4 } };
    const certainDays: Routine = { ...slept, cadence: { type: "weekdays", weekdays: [1, 3] } };

    async function edit(routine: Routine, write: "day" | "week" = "day") {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: write }, { routines: [routine] }) } },
      });
      return harness.renderModal(EditRoutineModal, { props: { journalName: "daily", routineId: routine.id } });
    }

    it("is offered for a check only", async () => {
      await edit(mood);
      expect(screen.queryByLabelText(m.journal_routine_expected())).toBeNull();
      await userEvent.selectOptions(kindSelect(), "check");
      expect(expectedSelect().value).toBe("none");
    });

    it("is not offered on a journal whose periods are not days, which keeps a stored one", async () => {
      const { submit } = await edit(weekly, "week");
      expect(screen.queryByLabelText(m.journal_routine_expected())).toBeNull();
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith(weekly);
      });
    });

    it.each([
      ["week", "4", { type: "times", per: "week", times: 4 }],
      ["month", "28", { type: "times", per: "month", times: 28 }],
    ])("saves a goal per %s", async (per, times, cadence) => {
      const { submit } = await edit(slept);
      await userEvent.selectOptions(expectedSelect(), per);
      expect(timesInput().value).toBe("3");
      await setTimes(times);
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({ ...slept, cadence });
      });
    });

    it.each([
      ["week", "8", "7"],
      ["week", "0", "7"],
      ["week", "2.5", "7"],
      ["week", "", "7"],
      ["month", "29", "28"],
    ])("refuses per %s a goal of '%s'", async (per, times, max) => {
      const { submit } = await edit(slept);
      await userEvent.selectOptions(expectedSelect(), per);
      await setTimes(times);
      await submitForm();
      await waitFor(() => {
        expect(screen.getByText(m.journal_routine_times_invalid({ max }))).toBeTruthy();
      });
      expect(submit).not.toHaveBeenCalled();
    });

    it("saves certain days in order", async () => {
      const { submit } = await edit(slept);
      await userEvent.selectOptions(expectedSelect(), "weekdays");
      await userEvent.click(screen.getByRole("button", { name: "Fri" }));
      await userEvent.click(screen.getByRole("button", { name: "Mon" }));
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({ ...slept, cadence: { type: "weekdays", weekdays: [1, 5] } });
      });
    });

    it("lists the days from the user's first day of the week", async () => {
      installTestCalendar({ dow: 1, doy: 4 });
      await edit(certainDays);
      const days = within(screen.getByRole("group", { name: m.journal_routine_days() })).getAllByRole("button");
      expect(days.map((day) => day.textContent.trim())).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
      installTestCalendar({ dow: 0, doy: 6 });
      await nextTick();
      expect(
        within(screen.getByRole("group", { name: m.journal_routine_days() }))
          .getAllByRole("button")
          .at(0)
          ?.textContent.trim(),
      ).toBe("Sun");
    });

    it("refuses certain days with none picked", async () => {
      const { submit } = await edit(slept);
      await userEvent.selectOptions(expectedSelect(), "weekdays");
      await submitForm();
      await waitFor(() => {
        expect(screen.getByText(m.journal_routine_days_required())).toBeTruthy();
      });
      expect(submit).not.toHaveBeenCalled();
    });

    it.each([
      ["week", weekly],
      ["weekdays", certainDays],
    ])("opens on a stored expectation of %s and saves it untouched", async (expected, routine) => {
      const { submit } = await edit(routine);
      expect(expectedSelect().value).toBe(expected);
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith(routine);
      });
    });

    it("drops the cadence when set to no expectation", async () => {
      const { submit } = await edit(weekly);
      await userEvent.selectOptions(expectedSelect(), "none");
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledOnce();
      });
      expect(submit.mock.calls[0]?.[0]).not.toHaveProperty("cadence");
    });

    it("drops the cadence when the kind changes, whatever its fields held", async () => {
      const { submit } = await edit(weekly);
      await setTimes("99");
      await userEvent.selectOptions(kindSelect(), "number");
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledOnce();
      });
      expect(submit.mock.calls[0]?.[0]).toEqual({ ...slept, kind: "number", unit: "" });
    });
  });

  describe("goal", () => {
    const atLeast: Routine = { ...steps, unit: "km", goal: { type: "at-least", value: 7.5 } };

    async function edit(routine: Routine, journal = fixedJournal("daily", { type: "day" })) {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: { ...journal, routines: [routine] } } },
      });
      return harness.renderModal(EditRoutineModal, { props: { journalName: "daily", routineId: routine.id } });
    }

    it("is offered for a number only", async () => {
      await edit(mood);
      expect(screen.queryByLabelText(m.journal_routine_goal())).toBeNull();
      await userEvent.selectOptions(kindSelect(), "check");
      expect(screen.queryByLabelText(m.journal_routine_goal())).toBeNull();
      await userEvent.selectOptions(kindSelect(), "number");
      expect(goalSelect().value).toBe("none");
      expect(screen.queryByLabelText(m.journal_routine_goal_value())).toBeNull();
    });

    it.each([
      ["weekly", fixedJournal("daily", { type: "week" })],
      ["custom interval", customJournal("daily", "day", 10, "2026-08-01")],
    ])("is offered on a %s journal", async (_label, journal) => {
      const { submit } = await edit(steps, journal);
      await userEvent.selectOptions(goalSelect(), "at-least");
      await setGoal("8");
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({ ...steps, goal: { type: "at-least", value: 8 } });
      });
    });

    it.each([
      ["at-least", "0.5", 0.5],
      ["at-most", "0", 0],
    ])("saves a goal of %s %s", async (type, text, value) => {
      const { submit } = await edit(steps);
      await userEvent.selectOptions(goalSelect(), type);
      await setGoal(text);
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({ ...steps, goal: { type, value } });
      });
    });

    it.each([
      ["at-least", "0"],
      ["at-least", ""],
      ["at-most", "-1"],
      ["at-most", ""],
    ] as const)("refuses a goal of %s '%s'", async (type, text) => {
      const { submit } = await edit(steps);
      await userEvent.selectOptions(goalSelect(), type);
      await setGoal(text);
      await submitForm();
      await waitFor(() => {
        expect(screen.getByText(m.journal_routine_goal_invalid({ goal: type }))).toBeTruthy();
      });
      expect(submit).not.toHaveBeenCalled();
    });

    it("opens on a stored goal and saves it untouched", async () => {
      const { submit } = await edit(atLeast);
      expect(goalSelect().value).toBe("at-least");
      expect(goalInput().value).toBe("7.5");
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith(atLeast);
      });
    });

    it("drops the goal when set to no goal", async () => {
      const { submit } = await edit(atLeast);
      await userEvent.selectOptions(goalSelect(), "none");
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledOnce();
      });
      expect(submit.mock.calls[0]?.[0]).not.toHaveProperty("goal");
    });

    it("drops the goal when the kind changes, whatever its field held", async () => {
      const { submit } = await edit(atLeast);
      await setGoal("-3");
      await userEvent.selectOptions(kindSelect(), "check");
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({ id: steps.id, name: "Steps", frontmatterKey: "steps", kind: "check" });
      });
      expect(submit.mock.calls[0]?.[0]).not.toHaveProperty("goal");
    });
  });

  describe("point labels", () => {
    it("shows one label input per point of the scale", async () => {
      const harness = await setup([mood]);
      harness.renderModal(EditRoutineModal, { props: { journalName: "daily", routineId: mood.id } });

      expect(shownLabelPoints()).toEqual([1, 2, 3, 4, 5]);
      expect((labelInput(1) as HTMLInputElement).value).toBe("Awful");
    });

    it("keeps a label outside a narrowed scale and shows it again when widened back", async () => {
      const harness = await setup([mood]);
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily", routineId: mood.id } });
      await setScale(1, 3);

      expect(shownLabelPoints()).toEqual([1, 2, 3]);
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({ ...mood, end: 3, labels: { "1": "Awful", "5": "Great" } });
      });

      await setScale(1, 5);
      expect(shownLabelPoints()).toEqual([1, 2, 3, 4, 5]);
      expect((labelInput(5) as HTMLInputElement).value).toBe("Great");
    });

    it("drops a label that is cleared", async () => {
      const harness = await setup([mood]);
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily", routineId: mood.id } });
      await userEvent.clear(labelInput(1));
      await submitForm();

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith({ ...mood, labels: { "5": "Great" } });
      });
    });
  });

  describe("property type warning", () => {
    it("warns when the vault types the property differently, in any case, without blocking submit", async () => {
      const harness = await setup();
      harness.host.setPropertyType("Mood", "text");
      const { submit } = harness.renderModal(EditRoutineModal, { props: { journalName: "daily" } });
      await fillNew("Mood", "mood");

      expect(screen.getByText(warning())).toBeTruthy();
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalled();
      });
    });

    it("does not warn when the kind expects the vault's type", async () => {
      const harness = await setup();
      harness.host.setPropertyType("Mood", "text");
      harness.renderModal(EditRoutineModal, { props: { journalName: "daily" } });
      await fillNew("Mood", "mood");
      await userEvent.selectOptions(screen.getByLabelText(m.journal_routine_kind()), "check");

      expect(screen.queryByText(warning())).toBeNull();
    });

    it("does not warn for a property the vault has never seen", async () => {
      const harness = await setup();
      harness.renderModal(EditRoutineModal, { props: { journalName: "daily" } });
      await fillNew("Mood", "mood");

      const [prefix = ""] = m.journal_routine_type_conflict({ property: "mood", type: "\0" }).split("\0", 1);
      expect(screen.queryByText((content) => content.startsWith(prefix))).toBeNull();
    });
  });
});
