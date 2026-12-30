import userEvent from "@testing-library/user-event";
import { fireEvent, screen } from "@testing-library/vue";
import { toTypedSchema } from "@vee-validate/valibot";
import * as v from "valibot";
import { useForm } from "vee-validate";
import { describe, expect, it } from "vitest";
import { defineComponent, h } from "vue";

import { decorationStyleSchema, type JournalDecorationText } from "@/decorations";
import { m } from "@/i18n";
import { journalsCoreModule } from "@/journals/module";
import type { Routine } from "@/journals/routines/config";
import { buildNumber, buildRating } from "@/journals/routines/testing";
import { fixedJournal } from "@/journals/testing";
import { testContainer } from "@/testing";

import { buildText } from "../../testing";

import StyleText from "./StyleText.vue";

const renderHost = () => h(StyleText, { name: "s", journalName: "daily" });

async function mount(
  initial: JournalDecorationText = buildText(),
  routines: Routine[] = [buildNumber(), buildRating()],
) {
  const exposed = { values: { s: initial } };
  const harness = await testContainer({
    modules: [journalsCoreModule],
    data: { journals: { daily: fixedJournal("daily", { type: "day" }, { routines }) } },
  });
  harness.render(
    defineComponent({
      setup() {
        const form = useForm({
          initialValues: { s: initial },
          validationSchema: toTypedSchema(v.object({ s: decorationStyleSchema })),
        });
        exposed.values = form.values as typeof exposed.values;
        return renderHost;
      },
    }),
  );
  return exposed;
}

const routineSelect = (): HTMLSelectElement =>
  screen.getByRole("combobox", { name: m.decoration_condition_routine_label() });
const narrowSelect = () => screen.getByRole("combobox", { name: m.decoration_text_narrow_label() });
const patternField = () => screen.getByRole("textbox", { name: m.decoration_text_pattern_label() });
const narrowField = () => screen.getByRole("textbox", { name: m.decoration_text_narrow_pattern_label() });
const variables = () => screen.getAllByRole("listitem").map((item) => item.textContent.replaceAll(/\s+/g, " ").trim());

describe("StyleText", () => {
  it("swaps an untouched starting text for the newly picked routine's", async () => {
    const host = await mount();
    await userEvent.selectOptions(routineSelect(), "Mood");
    expect(host.values.s).toMatchObject({ routineId: "mood-id", pattern: "{{label}}" });
  });

  it("keeps an edited text when another routine is picked", async () => {
    const host = await mount(buildText({ pattern: "💧{{value}}" }));
    await userEvent.selectOptions(routineSelect(), "Mood");
    expect(host.values.s).toMatchObject({ routineId: "mood-id", pattern: "💧{{value}}" });
  });

  it("lists what every variable gives for the routine", async () => {
    await mount();
    expect(variables()).toEqual(["{{value}} 12", "{{label}} 12", "{{unit}} glasses", "{{goal}} —", "{{name}} Water"]);
  });

  it("shows what the text comes to in full", async () => {
    await mount();
    expect(screen.getByText(m.decoration_text_sample({ text: "12 glasses" }))).toBeTruthy();
  });

  it("notes a variable the routine has nothing for", async () => {
    await mount(buildText({ pattern: "{{value}}/{{goal}}" }));
    expect(screen.getByText(m.decoration_text_pattern_unfilled({ variables: "{{goal}}" }))).toBeTruthy();
    expect(screen.getByText(m.decoration_text_sample({ text: "12/" }))).toBeTruthy();
  });

  it("says when the text comes to nothing", async () => {
    await mount(buildText({ pattern: "{{goal}}" }));
    expect(screen.getByText(m.decoration_text_sample_nothing())).toBeTruthy();
  });

  it.each([
    ["{{foo}}", m.decoration_text_pattern_unknown({ variable: "{{foo}}" })],
    ["", m.decoration_text_pattern_empty()],
  ])("explains what is wrong with %j", async (pattern, error) => {
    await mount();
    await fireEvent.update(patternField(), pattern);
    expect(screen.getByText(error)).toBeTruthy();
  });

  it("starts a different narrow text from the main one, and explains what is wrong with it", async () => {
    const host = await mount();
    await userEvent.selectOptions(narrowSelect(), m.decoration_text_narrow_option({ option: "pattern" }));
    expect(host.values.s.narrow).toEqual({ type: "pattern", pattern: "{{value}} {{unit}}" });

    await fireEvent.update(narrowField(), "");
    expect(host.values.s.narrow).toEqual({ type: "pattern", pattern: "" });
    expect(screen.getByText(m.decoration_text_pattern_empty())).toBeTruthy();

    await userEvent.selectOptions(narrowSelect(), m.decoration_text_narrow_option({ option: "same" }));
    expect(host.values.s.narrow).toEqual({ type: "same" });
    expect(screen.queryByText(m.decoration_text_pattern_empty())).toBeNull();
  });

  it("says a deleted routine is missing and leaves the stored one alone", async () => {
    const host = await mount(buildText({ routineId: "gone" }));
    expect(routineSelect().selectedOptions[0].text.trim()).toBe(m.decoration_condition_routine_unknown());
    expect(screen.getByText(m.decoration_condition_routine_missing())).toBeTruthy();
    expect(host.values.s.routineId).toBe("gone");
  });
});
