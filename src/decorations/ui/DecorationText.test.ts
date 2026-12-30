import { render, screen } from "@testing-library/vue";
import { describe, expect, it } from "vitest";

import { buildNumber } from "@/journals/routines/testing";

import { previewStyle } from "../ramp";
import { buildText } from "../testing";

import { MarkTextReadKey } from "./cell-decoration-map-key";
import DecorationText from "./DecorationText.vue";

import type { DrawableText, JournalDecorationText } from "../config";

const drawn = (overrides: Partial<JournalDecorationText> = {}): DrawableText =>
  previewStyle(buildText({ pattern: "💧{{value}}", ...overrides }), () => buildNumber()) as DrawableText;

describe("DecorationText", () => {
  it("is left out of the accessibility tree, where the cell's name already says it", () => {
    render(DecorationText, { props: { decoration: drawn() } });
    expect(screen.getByText("💧12").getAttribute("aria-hidden")).toBe("true");
  });

  it("is read where the host says nothing else carries it", () => {
    render(DecorationText, {
      props: { decoration: drawn() },
      global: { provide: { [MarkTextReadKey as symbol]: true } },
    });
    expect(screen.getByText("💧12").hasAttribute("aria-hidden")).toBe(false);
  });

  it("carries both texts when a narrow calendar shows another", () => {
    const { container } = render(DecorationText, {
      props: { decoration: drawn({ narrow: { type: "pattern", pattern: "{{value}}" } }) },
    });
    expect(container.querySelector(".text-decoration__wide")?.textContent).toBe("💧12");
    expect(container.querySelector(".text-decoration__narrow")?.textContent).toBe("12");
  });

  it("shows the narrow text in full when there is no main one", () => {
    render(DecorationText, {
      props: {
        decoration: drawn({ pattern: "{{goal}}", narrow: { type: "pattern", pattern: "{{value}}" } }),
        full: true,
      },
    });
    expect(screen.getByText("12")).toBeTruthy();
  });

  it("shows only the main text in full, even when narrow calendars hide it", () => {
    const { container } = render(DecorationText, {
      props: { decoration: drawn({ narrow: { type: "hidden" } }), full: true },
    });
    expect(container.textContent).toBe("💧12");
    expect(container.querySelector(".text-decoration__narrow")).toBeNull();
  });
});
