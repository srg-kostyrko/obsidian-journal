import { inject, onScopeDispose, watch } from "vue";

import { ModalEscapeKey } from "./internal/modal-context";

/** While `active`, Escape runs `onEscape` instead of closing the surrounding modal; a no-op outside one. */
export function useModalEscape(active: () => boolean, onEscape: () => void): void {
  const claim = inject(ModalEscapeKey, null);
  if (claim === null) return;

  let release: (() => void) | undefined;
  const drop = (): void => {
    release?.();
    release = undefined;
  };

  watch(
    active,
    (isActive) => {
      drop();
      if (isActive) release = claim(onEscape);
    },
    { immediate: true },
  );
  onScopeDispose(drop);
}
