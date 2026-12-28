import type { ModalApi } from "../types";
import type { InjectionKey } from "vue";

export const ModalContextKey: InjectionKey<ModalApi<unknown>> = Symbol("host.modals.context");

/** Claims Escape for the modal's content and returns the release. */
export const ModalEscapeKey: InjectionKey<(onEscape: () => void) => () => void> = Symbol("host.modals.escape");
