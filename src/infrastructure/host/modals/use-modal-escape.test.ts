import { render } from "@testing-library/vue";
import { describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";

import { useModalEscape } from "./use-modal-escape";

function renderNothing() {
  return null;
}

describe("useModalEscape", () => {
  it("does nothing outside a modal", () => {
    const onEscape = vi.fn();
    const Probe = defineComponent({
      setup() {
        useModalEscape(() => true, onEscape);
        return renderNothing;
      },
    });

    const { unmount } = render(Probe);
    unmount();

    expect(onEscape).not.toHaveBeenCalled();
  });
});
