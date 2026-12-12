/** Whether a node is an HTMLElement, in whichever window it was built. */
export function isHTMLElement(node: Node | null | undefined): node is HTMLElement {
  // A popout window builds its nodes from its own constructors, so the main window's HTMLElement
  // rejects them. Obsidian's `.instanceOf()` handled that and is deprecated from 1.16, and a bare
  // `instanceof` only crosses windows from 1.16 on, below the supported floor.
  const view = node?.ownerDocument?.defaultView;
  return view !== null && view !== undefined && node instanceof view.HTMLElement;
}
