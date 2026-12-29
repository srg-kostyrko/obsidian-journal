import userEvent from "@testing-library/user-event";
import { screen } from "@testing-library/vue";
import { toTypedSchema } from "@vee-validate/valibot";
import * as v from "valibot";
import { useForm } from "vee-validate";
import { describe, expect, it } from "vitest";
import { defineComponent, h } from "vue";

import { decorationConditionSchema, type JournalDecorationRoutineCondition } from "@/decorations";
import { m } from "@/i18n";
import { journalsCoreModule } from "@/journals/module";
import type { Routine } from "@/journals/routines/config";
import { buildCheck, buildNumber, buildRating } from "@/journals/routines/testing";
import { fixedJournal } from "@/journals/testing";
import { testContainer } from "@/testing";

import ConditionRoutine from "./ConditionRoutine.vue";

const labeled = buildRating({ labels: { "4": "🙂" } });

const weeklyGym = buildCheck({ cadence: { type: "times", per: "week", times: 3 } });

const renderHost = () => h(ConditionRoutine, { name: "c", journalName: "daily" });

async function mount(
  initial: JournalDecorationRoutineCondition,
  routines: Routine[] = [labeled, buildCheck(), buildNumber()],
) {
  const exposed = { values: { c: initial } };
  const harness = await testContainer({
    modules: [journalsCoreModule],
    data: { journals: { daily: fixedJournal("daily", { type: "day" }, { routines }) } },
  });
  harness.render(
    defineComponent({
      setup() {
        const form = useForm({
          initialValues: { c: initial },
          validationSchema: toTypedSchema(v.object({ c: decorationConditionSchema })),
        });
        exposed.values = form.values as typeof exposed.values;
        return renderHost;
      },
    }),
  );
  return exposed;
}

type Op = Parameters<typeof m.decoration_condition_routine_op_option>[0]["condition"];
const opText = (condition: Op) => m.decoration_condition_routine_op_option({ condition });
const select = (name: string): HTMLSelectElement => screen.getByRole("combobox", { name });
const routineSelect = () => select(m.decoration_condition_routine_label());
const opSelect = () => select(m.decoration_condition_op_label());
const pointSelect = () => select(m.decoration_condition_routine_value_label());
const numberField = (): HTMLInputElement =>
  screen.getByRole("spinbutton", { name: m.decoration_condition_routine_value_label() });
const texts = (element: HTMLSelectElement) => [...element.options].map((option) => option.text.trim());

describe("ConditionRoutine", () => {
  it("selects the journal's first routine for a new condition", async () => {
    const host = await mount({ type: "routine", routineId: "", condition: "recorded" });

    expect(host.values.c.routineId).toBe("mood-id");
    expect(texts(routineSelect())).toEqual(["Mood", "Gym", "Water"]);
  });

  it.each([
    ["gym-id", ["recorded", "not-recorded", "done", "missed", "skipped"]],
    ["mood-id", ["recorded", "not-recorded", "eq", "gte", "lte"]],
    ["water-id", ["recorded", "not-recorded", "eq", "gte", "lte"]],
  ] as const)("offers the comparisons %s can answer", async (routineId, expected) => {
    await mount({ type: "routine", routineId, condition: "recorded" });

    expect(texts(opSelect())).toEqual(expected.map((op) => opText(op)));
  });

  it("offers the goal of a check that has an expectation", async () => {
    const host = await mount({ type: "routine", routineId: "gym-id", condition: "recorded" }, [weeklyGym]);

    expect(texts(opSelect())).toEqual(
      (["recorded", "not-recorded", "done", "missed", "skipped", "met", "partly-met"] as const).map((op) => opText(op)),
    );
    await userEvent.selectOptions(opSelect(), opText("partly-met"));
    expect(host.values.c).toEqual({ type: "routine", routineId: "gym-id", condition: "partly-met" });
    expect(screen.queryByText(m.decoration_condition_routine_never())).toBeNull();
  });

  it.each([
    ["at-least", ["met", "partly-met"]],
    ["at-most", ["met"]],
  ] as const)("offers what a number's %s goal can answer", async (type, goals) => {
    await mount({ type: "routine", routineId: "water-id", condition: "recorded" }, [
      buildNumber({ goal: { type, value: 8 } }),
    ]);

    expect(texts(opSelect())).toEqual(
      (["recorded", "not-recorded", "eq", "gte", "lte", ...goals] as const).map((op) => opText(op)),
    );
  });

  it("keeps a stored partly met goal once the number's goal is at most, and says it cannot match", async () => {
    await mount({ type: "routine", routineId: "water-id", condition: "partly-met" }, [
      buildNumber({ goal: { type: "at-most", value: 2 } }),
    ]);

    expect(opSelect().value).toBe("partly-met");
    expect(screen.getByText(m.decoration_condition_routine_never())).toBeTruthy();
  });

  it("keeps a stored goal after the expectation is removed and says it cannot match", async () => {
    await mount({ type: "routine", routineId: "gym-id", condition: "met" }, [buildCheck()]);

    expect(opSelect().value).toBe("met");
    expect(screen.getByText(m.decoration_condition_routine_never())).toBeTruthy();
  });

  it("compares a rating with a point picked by its label", async () => {
    const host = await mount({ type: "routine", routineId: "mood-id", condition: "recorded" });

    await userEvent.selectOptions(opSelect(), opText("gte"));
    expect(host.values.c).toEqual({ type: "routine", routineId: "mood-id", condition: "gte", value: 1 });
    await userEvent.selectOptions(pointSelect(), "4 (🙂)");

    expect(host.values.c).toEqual({ type: "routine", routineId: "mood-id", condition: "gte", value: 4 });
  });

  it("stores no value once the comparison needs none", async () => {
    const host = await mount({ type: "routine", routineId: "mood-id", condition: "gte", value: 4 });

    await userEvent.selectOptions(opSelect(), opText("not-recorded"));

    expect(host.values.c).toEqual({ type: "routine", routineId: "mood-id", condition: "not-recorded" });
  });

  it("falls back to recorded when the newly picked routine cannot answer the comparison", async () => {
    const host = await mount({ type: "routine", routineId: "gym-id", condition: "done" });

    await userEvent.selectOptions(routineSelect(), "Mood");

    expect(host.values.c).toEqual({ type: "routine", routineId: "mood-id", condition: "recorded" });
  });

  it("keeps the last valid number while the field is empty", async () => {
    const host = await mount({ type: "routine", routineId: "water-id", condition: "gte", value: 8 });

    await userEvent.clear(numberField());
    expect(host.values.c).toMatchObject({ value: 8 });
    await userEvent.type(numberField(), "6");

    expect(host.values.c).toMatchObject({ value: 6 });
  });

  it("keeps a routine that no longer exists selected and says so", async () => {
    const host = await mount({ type: "routine", routineId: "gone", condition: "recorded" });

    expect(host.values.c.routineId).toBe("gone");
    expect(routineSelect().value).toBe("gone");
    expect(screen.getByText(m.decoration_condition_routine_missing())).toBeTruthy();
  });

  it("keeps a point that left the scale and says it cannot match", async () => {
    const host = await mount({ type: "routine", routineId: "mood-id", condition: "eq", value: 5 }, [
      buildRating({ end: 3 }),
    ]);

    expect(host.values.c).toMatchObject({ value: 5 });
    expect(pointSelect().value).toBe("5");
    expect(screen.getByText(m.decoration_condition_routine_never())).toBeTruthy();
  });

  it("keeps a stored answer the routine's new kind cannot give and says it cannot match", async () => {
    await mount({ type: "routine", routineId: "mood-id", condition: "done" });

    expect(texts(opSelect())).toContain(opText("done"));
    expect(opSelect().value).toBe("done");
    expect(screen.getByText(m.decoration_condition_routine_never())).toBeTruthy();
  });
});
