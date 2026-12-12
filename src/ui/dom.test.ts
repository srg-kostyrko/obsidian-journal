import { describe, expect, it } from "vitest";

import { isHTMLElement } from "./dom";

// happy-dom shares one set of constructors between its windows, so a second one cannot stage a
// popout: model the popout's own HTMLElement instead.
function elementInOtherWindow(): Node {
  class PopoutHTMLElement {
    readonly tagName = "DIV";
  }
  const element = new PopoutHTMLElement();
  Object.defineProperty(element, "ownerDocument", { value: { defaultView: { HTMLElement: PopoutHTMLElement } } });
  return element as unknown as Node;
}

describe("isHTMLElement", () => {
  it("accepts an element built in another window", () => {
    const element = elementInOtherWindow();
    expect(element instanceof HTMLElement).toBe(false);
    expect(isHTMLElement(element)).toBe(true);
  });

  it("accepts an element built in this window", () => {
    expect(isHTMLElement(document.createElement("div"))).toBe(true);
  });

  it("rejects a non-element node and nothing", () => {
    expect(isHTMLElement(document.createTextNode("x"))).toBe(false);
    expect(isHTMLElement(document.createElementNS("http://www.w3.org/2000/svg", "svg"))).toBe(false);
    expect(isHTMLElement(null)).toBe(false);
    expect(isHTMLElement(undefined)).toBe(false);
  });
});
