import userEvent from "@testing-library/user-event";
import { screen, within } from "@testing-library/vue";
import { toTypedSchema } from "@vee-validate/valibot";
import * as v from "valibot";
import { useForm } from "vee-validate";
import { describe, expect, it } from "vitest";
import { defineComponent, h } from "vue";

import { decorationSchema, type JournalDecoration } from "@/decorations";
import { m } from "@/i18n";
import { journalsCoreModule } from "@/journals/module";
import type { Routine } from "@/journals/routines/config";
import { buildNumber, buildRating } from "@/journals/routines/testing";
import { fixedJournal } from "@/journals/testing";
import { calendarAppearanceCoreModule } from "@/notes-calendar/appearance/module";
import { appearanceSlice } from "@/notes-calendar/appearance/slice";
import { testContainer } from "@/testing";

import { STYLE_SLOT_KEYS, type StyleSlotKey } from "../../style-slots";
import { buildText } from "../../testing";

import DecorationCanvas from "./DecorationCanvas.vue";

function layerChipLabel(type: StyleSlotKey, occupied: boolean): string {
  return m.decoration_layer_chip_label({ type, state: occupied ? "occupied" : "empty" });
}

// Each layer creates its style through a different gesture: a whole-cell region for
// background/color, a 3x3 mark slot for shape/icon/text, a corner, or the border ring.
const createStyleIn: Record<StyleSlotKey, () => Promise<void>> = {
  background: () => userEvent.click(screen.getByRole("button", { name: "Cell background" })),
  color: () => userEvent.click(screen.getByRole("button", { name: "Cell text" })),
  border: () => userEvent.click(screen.getByRole("button", { name: "Cell outline" })),
  shape: () => userEvent.click(screen.getByRole("button", { name: "Top left" })),
  icon: () => userEvent.click(screen.getByRole("button", { name: "Top left" })),
  text: () => userEvent.click(screen.getByRole("button", { name: "Top left" })),
  corner: () => userEvent.click(screen.getByRole("button", { name: "Top left" })),
};

const textTab = () => screen.queryByRole("tab", { name: /^Text/ });

async function mount(styles: JournalDecoration["styles"] = [], minHeight?: number | null, routines?: Routine[]) {
  const exposed = {} as { values: JournalDecoration };
  const harness = await testContainer({
    modules: [journalsCoreModule, calendarAppearanceCoreModule],
    data: { journals: { daily: fixedJournal("daily", { type: "day" }, { routines: routines ?? [] }) } },
  });
  if (minHeight !== undefined) {
    const slice = harness.settings.getSlice(appearanceSlice);
    slice.state = { ...slice.state, wide: { ...slice.state.wide, cell: { ...slice.state.wide.cell, minHeight } } };
  }
  const Host = defineComponent({
    setup() {
      const form = useForm<JournalDecoration>({
        initialValues: { mode: "and", conditions: [], styles },
        validationSchema: toTypedSchema(decorationSchema),
      });
      exposed.values = form.values;
      return () =>
        h(DecorationCanvas, {
          name: "styles",
          styles: form.values.styles,
          ...(routines !== undefined && { journalName: "daily" }),
        });
    },
  });
  harness.render(Host);
  return exposed;
}

describe("DecorationCanvas", () => {
  it("falls back to the stock row height when the saved min-height is below 1", async () => {
    await mount([], 0);
    const canvas = document.querySelector<HTMLElement>(".decoration-canvas");
    expect(canvas?.style.getPropertyValue("--cell-source-size")).toBe("26px");
    expect(document.body.getHTML()).not.toContain("Infinity");
  });

  it("falls back to the stock row height when the row height is Default", async () => {
    await mount([], null);
    const canvas = document.querySelector<HTMLElement>(".decoration-canvas");
    expect(canvas?.style.getPropertyValue("--cell-source-size")).toBe("26px");
  });

  it("magnification uses the saved cell min-height", async () => {
    await mount([], 40);
    expect(
      document
        .querySelector<HTMLElement>("[style*='--cell-source-size']")
        ?.style.getPropertyValue("--cell-source-size"),
    ).toBe("40px");
  });

  it("opens an existing decoration on its first occupied layer", async () => {
    await mount([{ type: "corner", placement: "top-left", color: { type: "theme", name: "text-accent" } }]);
    expect(screen.getByRole("tab", { name: layerChipLabel("corner", true) }).getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  // Strip order, not the order the styles were authored in: the tab that lights up is the
  // leftmost filled one, which is what the user sees rather than what data.json happens to list.
  it("opens on the leftmost occupied layer rather than the first authored style", async () => {
    await mount([
      { type: "corner", placement: "top-left", color: { type: "theme", name: "text-accent" } },
      { type: "background", color: { type: "theme", name: "interactive-accent" } },
    ]);
    expect(screen.getByRole("tab", { name: layerChipLabel("background", true) }).getAttribute("aria-selected")).toBe(
      "true",
    );
  });

  it("creates a background when the empty cell is clicked", async () => {
    const host = await mount();
    await userEvent.click(screen.getByRole("button", { name: "Cell background" }));
    expect(host.values.styles.map((s) => s.type)).toEqual(["background"]);
  });

  it("creates a shape at the position that was clicked", async () => {
    const host = await mount();
    await userEvent.click(screen.getByRole("tab", { name: "Shape" }));
    await userEvent.click(screen.getByRole("button", { name: "Top left" }));
    expect(host.values.styles.at(0)).toMatchObject({
      type: "shape",
      placement_x: "left",
      placement_y: "top",
    });
  });

  it("moves an existing shape rather than adding a second", async () => {
    const host = await mount();
    await userEvent.click(screen.getByRole("tab", { name: "Shape" }));
    await userEvent.click(screen.getByRole("button", { name: "Top left" }));
    await userEvent.click(screen.getByRole("button", { name: "Bottom right" }));
    expect(host.values.styles).toHaveLength(1);
  });

  it("places the moved shape at the new position", async () => {
    const host = await mount();
    await userEvent.click(screen.getByRole("tab", { name: "Shape" }));
    await userEvent.click(screen.getByRole("button", { name: "Top left" }));
    await userEvent.click(screen.getByRole("button", { name: "Bottom right" }));
    expect(host.values.styles.at(0)).toMatchObject({ placement_x: "right", placement_y: "bottom" });
  });

  it("moves an existing corner rather than adding a second", async () => {
    const host = await mount();
    await userEvent.click(screen.getByRole("tab", { name: "Corner" }));
    await userEvent.click(screen.getByRole("button", { name: "Top left" }));
    await userEvent.click(screen.getByRole("button", { name: "Bottom right" }));
    expect(host.values.styles).toHaveLength(1);
  });

  it("empties the slot when the layer is removed", async () => {
    const host = await mount();
    await userEvent.click(screen.getByRole("button", { name: "Cell background" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(host.values.styles).toEqual([]);
  });

  it("shows a hint while the active layer is empty", async () => {
    await mount();
    await userEvent.click(screen.getByRole("tab", { name: "Icon" }));
    expect(screen.getByText("Click a position to add an icon.")).toBeTruthy();
  });

  it("only exposes the active layer's regions", async () => {
    await mount();
    await userEvent.click(screen.getByRole("tab", { name: "Corner" }));
    expect(screen.queryByRole("button", { name: "Middle left" })).toBeNull();
  });

  describe("text", () => {
    it.each([
      ["without a journal", undefined],
      ["for a journal with no routines", []],
    ])("is not offered %s", async (_label, routines) => {
      await mount([], undefined, routines);
      expect(textTab()).toBeNull();
    });

    it("starts from the first routine where the cell is clicked, then moves", async () => {
      const host = await mount([], undefined, [buildNumber(), buildRating()]);
      await userEvent.click(textTab()!);
      expect(screen.queryByRole("button", { name: "Center" })).toBeNull();

      await userEvent.click(screen.getByRole("button", { name: "Bottom right" }));
      expect(host.values.styles).toEqual([buildText({ placement_x: "right" })]);

      await userEvent.click(screen.getByRole("button", { name: "Top left" }));
      expect(host.values.styles).toEqual([buildText({ placement_x: "left", placement_y: "top" })]);
    });

    it("previews a sample of the routine", async () => {
      await mount([buildText({ pattern: "💧{{value}}" })], undefined, [buildNumber()]);
      expect(within(screen.getByTestId("decoration-preview")).getByText("💧12")).toBeTruthy();
    });

    it.each([
      ["the text", { pattern: "{{foo}}" }],
      ["the text for narrow calendars", { narrow: { type: "pattern", pattern: "{{foo}}" } }],
    ] as const)("says on its tab what is wrong with %s, from any layer", async (_label, overrides) => {
      await mount([buildText(overrides)], undefined, [buildNumber()]);
      await userEvent.click(screen.getByRole("tab", { name: "Background" }));
      expect(textTab()?.getAttribute("aria-description")).toBe(
        m.decoration_text_pattern_unknown({ variable: "{{foo}}" }),
      );
    });

    it("has nothing to say on its tab about a text that can be saved", async () => {
      await mount([buildText()], undefined, [buildNumber()]);
      expect(textTab()?.hasAttribute("aria-description")).toBe(false);
    });

    it("stays until removed when its routine is gone, then hands over to another layer", async () => {
      await mount([buildText()], undefined, []);
      expect(textTab()?.getAttribute("aria-selected")).toBe("true");

      await userEvent.click(screen.getByRole("button", { name: "Remove" }));

      expect(textTab()).toBeNull();
      expect(screen.getByRole("tab", { name: "Background" }).getAttribute("aria-selected")).toBe("true");
    });
  });

  describe("border", () => {
    it("creates a linked border when the ring is clicked", async () => {
      const host = await mount();
      await userEvent.click(screen.getByRole("tab", { name: "Border" }));
      await userEvent.click(screen.getByRole("button", { name: "Cell outline" }));
      expect(host.values.styles.at(0)).toMatchObject({ type: "border", border: "uniform" });
    });

    it("switches the stored mode when per side is chosen", async () => {
      const host = await mount();
      await userEvent.click(screen.getByRole("tab", { name: "Border" }));
      await userEvent.click(screen.getByRole("button", { name: "Cell outline" }));
      await userEvent.click(screen.getByRole("radio", { name: "Per side" }));
      expect(host.values.styles.at(0)).toMatchObject({ border: "different" });
    });

    it("turns a hidden side on when its edge is clicked", async () => {
      const host = await mount([
        {
          type: "border",
          border: "different",
          top: { show: false, width: 1, color: { type: "transparent" }, style: "solid" },
          right: { show: false, width: 1, color: { type: "transparent" }, style: "solid" },
          bottom: { show: false, width: 1, color: { type: "transparent" }, style: "solid" },
          left: { show: true, width: 1, color: { type: "theme", name: "text-accent" }, style: "solid" },
        },
      ]);
      await userEvent.click(screen.getByRole("tab", { name: "Border, in use" }));
      await userEvent.click(screen.getByRole("button", { name: "Top" }));
      const border = host.values.styles.at(0);
      expect(border?.type === "border" && border.top.show).toBe(true);
    });

    it("empties the border slot when the last shown side is removed", async () => {
      const host = await mount([
        {
          type: "border",
          border: "different",
          top: { show: false, width: 1, color: { type: "transparent" }, style: "solid" },
          right: { show: false, width: 1, color: { type: "transparent" }, style: "solid" },
          bottom: { show: false, width: 1, color: { type: "transparent" }, style: "solid" },
          left: { show: true, width: 1, color: { type: "theme", name: "text-accent" }, style: "solid" },
        },
      ]);
      await userEvent.click(screen.getByRole("tab", { name: "Border, in use" }));
      await userEvent.click(screen.getByRole("button", { name: "Left" }));
      await userEvent.click(screen.getByRole("button", { name: "Remove" }));
      expect(host.values.styles).toEqual([]);
    });

    // activeSide starts on "top" and only chooseSide ever moves it, so opening a border whose
    // only shown side is something else — without first clicking that side's edge — must still
    // reconcile before Remove runs, or Remove silently rewrites the already-hidden "top" side.
    it("removes the only shown side when the layer is opened without selecting it first", async () => {
      const host = await mount([
        {
          type: "border",
          border: "different",
          top: { show: false, width: 1, color: { type: "transparent" }, style: "solid" },
          right: { show: false, width: 1, color: { type: "transparent" }, style: "solid" },
          bottom: { show: true, width: 1, color: { type: "theme", name: "text-accent" }, style: "solid" },
          left: { show: false, width: 1, color: { type: "transparent" }, style: "solid" },
        },
      ]);
      await userEvent.click(screen.getByRole("tab", { name: "Border, in use" }));
      await userEvent.click(screen.getByRole("button", { name: "Remove" }));
      expect(host.values.styles).toEqual([]);
    });
  });

  describe("switching layers", () => {
    it("keeps the previous layer's fields after adding a second layer", async () => {
      const host = await mount();
      await userEvent.click(screen.getByRole("button", { name: "Cell background" }));
      await userEvent.click(screen.getByRole("tab", { name: "Shape" }));
      await userEvent.click(screen.getByRole("button", { name: "Top left" }));
      const backgroundStyle = host.values.styles.find((s) => s.type === "background");
      expect(backgroundStyle).toHaveProperty("color");
    });

    it("leaves a decoration that parses cleanly after adding a second layer", async () => {
      const host = await mount();
      await userEvent.click(screen.getByRole("button", { name: "Cell background" }));
      await userEvent.click(screen.getByRole("tab", { name: "Shape" }));
      await userEvent.click(screen.getByRole("button", { name: "Top left" }));
      expect(v.safeParse(decorationSchema, host.values).success).toBe(true);
    });

    it("keeps the active border side's fields after switching to another layer", async () => {
      const host = await mount();
      await userEvent.click(screen.getByRole("tab", { name: "Border" }));
      await userEvent.click(screen.getByRole("button", { name: "Cell outline" }));
      await userEvent.click(screen.getByRole("tab", { name: "Shape" }));
      await userEvent.click(screen.getByRole("button", { name: "Top left" }));
      expect(v.safeParse(decorationSchema, host.values).success).toBe(true);
    });

    // Every Style*.vue leaf sets keepValueOnUnmount so vee-validate doesn't prune its fields when
    // its inspector unmounts on a layer switch. Only exercising a couple of leaves would let the
    // flag silently go missing from the rest, so this covers every one.
    it.each(STYLE_SLOT_KEYS)("keeps a %s style parseable after switching layers", async (layer) => {
      const host = await mount([], undefined, [buildNumber()]);
      await userEvent.click(screen.getByRole("tab", { name: layerChipLabel(layer, false) }));
      await createStyleIn[layer]();
      const other = STYLE_SLOT_KEYS.find((key) => key !== layer);
      if (other === undefined) throw new Error("expected a second layer to switch to");
      await userEvent.click(screen.getByRole("tab", { name: layerChipLabel(other, false) }));
      await createStyleIn[other]();
      expect(v.safeParse(decorationSchema, host.values).success).toBe(true);
    });

    it("keeps the second style parseable after removing the first", async () => {
      const host = await mount();
      await userEvent.click(screen.getByRole("tab", { name: layerChipLabel("background", false) }));
      await createStyleIn.background();
      await userEvent.click(screen.getByRole("tab", { name: layerChipLabel("shape", false) }));
      await createStyleIn.shape();
      await userEvent.click(screen.getByRole("tab", { name: layerChipLabel("background", true) }));
      await userEvent.click(screen.getByRole("button", { name: "Remove" }));
      expect(host.values.styles).toHaveLength(1);
      expect(v.safeParse(decorationSchema, host.values).success).toBe(true);
    });
  });
});
