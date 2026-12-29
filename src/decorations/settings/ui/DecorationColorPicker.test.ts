import userEvent from "@testing-library/user-event";
import { screen, within } from "@testing-library/vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defineComponent, h, ref } from "vue";

import type { DecorationColor } from "@/decorations";
import { m } from "@/i18n";
import { journalsCoreModule } from "@/journals/module";
import type { Routine } from "@/journals/routines/config";
import { buildCheck, buildNumber, buildRating } from "@/journals/routines/testing";
import { fixedJournal } from "@/journals/testing";
import { testContainer } from "@/testing";
import type { ThemeColorFieldRole } from "@/ui/theme-colors";

import { buildRamp } from "../../testing";

import DecorationColorPicker from "./DecorationColorPicker.vue";

const theme = (name: string) => ({ type: "theme" as const, name });

async function mount(
  initial: DecorationColor,
  {
    routines = [buildCheck(), buildRating()],
    role = "background",
    journalName = "daily",
  }: { routines?: Routine[]; role?: ThemeColorFieldRole; journalName?: string | null } = {},
) {
  const harness = await testContainer({
    modules: [journalsCoreModule],
    data: { journals: { daily: fixedJournal("daily", { type: "day" }, { routines }) } },
  });
  const model = ref<DecorationColor>(initial);
  const renderPicker = () =>
    h(DecorationColorPicker, {
      role,
      journalName: journalName ?? undefined,
      modelValue: model.value,
      "onUpdate:modelValue": (next: DecorationColor) => {
        model.value = next;
      },
    });
  harness.render(defineComponent(() => renderPicker));
  return model;
}

const kindSelect = (): HTMLSelectElement => screen.getAllByRole<HTMLSelectElement>("combobox")[0];
const rampOption = () => screen.queryByRole("option", { name: m.decoration_color_ramp_kind() });
const chooseRamp = () => userEvent.selectOptions(kindSelect(), m.decoration_color_ramp_kind());
const swatches = () => screen.queryAllByRole("img");

describe("DecorationColorPicker", () => {
  beforeEach(() => {
    vi.stubGlobal("CSS", { supports: () => true });
    return () => {
      vi.unstubAllGlobals();
    };
  });

  describe("offering the ramp", () => {
    it("needs a routine with a scale", async () => {
      await mount(theme("text-accent"), {
        routines: [buildCheck(), buildNumber({ goal: { type: "at-most", value: 2 } })],
      });
      expect(rampOption()).toBeNull();
    });

    it("needs a journal", async () => {
      await mount(theme("text-accent"), { journalName: null });
      expect(rampOption()).toBeNull();
    });

    it("stays offered for a stored ramp whose routine is gone", async () => {
      await mount(buildRamp(), { routines: [] });
      expect(rampOption()).not.toBeNull();
    });
  });

  it.each([
    ["background", "background-modifier-border", "interactive-accent"],
    ["fill", "background-modifier-border", "interactive-accent"],
    ["text", "text-faint", "text-accent"],
    ["border", "text-faint", "text-accent"],
  ] as const)("starts a %s ramp from its own pair of theme colors", async (role, lowest, highest) => {
    const model = await mount(theme("color-red"), { role });

    await chooseRamp();

    expect(model.value).toEqual({
      type: "ramp",
      routineId: "mood-id",
      lowest: theme(lowest),
      middle: null,
      highest: theme(highest),
    });
  });

  it("shows a swatch per point, labelled, from the lowest color to the highest", async () => {
    await mount(buildRamp(), { routines: [buildRating({ labels: { "5": "Great" } })] });

    expect(swatches().map((swatch) => swatch.getAttribute("aria-label"))).toEqual(["1", "2", "3", "4", "5 (Great)"]);
    expect(swatches().at(0)?.style.backgroundColor).toBe("#000000");
    expect(swatches().at(-1)?.style.backgroundColor).toBe("#ffffff");
  });

  it("runs a number's ramp from zero to its goal", async () => {
    const model = await mount(theme("text-accent"), {
      routines: [buildNumber({ goal: { type: "at-least", value: 8 } })],
    });

    await chooseRamp();

    expect(model.value).toMatchObject({ type: "ramp", routineId: "water-id" });
    expect(screen.getByRole("group", { name: m.decoration_color_ramp_lowest({ point: 0 }) })).toBeTruthy();
    expect(screen.getByRole("group", { name: m.decoration_color_ramp_highest({ point: 8 }) })).toBeTruthy();
    expect(swatches().map((swatch) => swatch.getAttribute("aria-label"))).toEqual(
      ["0", "2", "4", "6", "8"].map((value) => `${value} glasses`),
    );
  });

  it("changes one end without touching the other", async () => {
    const model = await mount(buildRamp());
    const highest = screen.getByRole("group", { name: m.decoration_color_ramp_highest({ point: 5 }) });

    await userEvent.selectOptions(within(highest).getByRole("combobox"), "transparent");

    expect(model.value).toEqual(buildRamp({ highest: { type: "transparent" } }));
  });

  it("adds and removes a middle color", async () => {
    const model = await mount(buildRamp());

    await userEvent.click(screen.getByRole("button", { name: m.decoration_color_ramp_middle_add() }));
    expect(model.value).toMatchObject({ middle: { type: "theme" } });
    await userEvent.click(screen.getByRole("button", { name: m.decoration_color_ramp_middle_remove() }));

    expect(model.value).toEqual(buildRamp());
  });

  it("leaves the ramp when another kind is chosen", async () => {
    const model = await mount(buildRamp());

    await userEvent.selectOptions(kindSelect(), "custom");

    expect(model.value).toEqual({ type: "custom", color: "#000000" });
    expect(swatches()).toHaveLength(0);
  });

  it.each([
    ["is gone", [buildRating({ id: "other-id" as Routine["id"] })]],
    ["lost the goal its scale came from", [buildNumber({ id: "mood-id" as Routine["id"] })]],
    ["is no longer a rating", [buildCheck({ id: "mood-id" as Routine["id"] })]],
  ])("keeps a ramp whose routine %s and says so", async (_label, routines) => {
    const model = await mount(buildRamp(), { routines });

    expect(screen.getByText(m.decoration_color_ramp_missing())).toBeTruthy();
    expect(
      screen.getByRole<HTMLSelectElement>("combobox", { name: m.decoration_condition_routine_label() }).value,
    ).toBe("mood-id");
    expect(swatches()).toHaveLength(0);
    expect(model.value).toEqual(buildRamp());
  });

  it("moves the ramp to another rating with its colors", async () => {
    const energy = buildRating({ id: "energy-id" as Routine["id"], name: "Energy", frontmatterKey: "energy", end: 3 });
    const model = await mount(buildRamp(), { routines: [buildRating(), energy] });

    await userEvent.selectOptions(
      screen.getByRole("combobox", { name: m.decoration_condition_routine_label() }),
      "Energy",
    );

    expect(model.value).toEqual(buildRamp({ routineId: "energy-id" }));
    expect(swatches()).toHaveLength(3);
  });
});
