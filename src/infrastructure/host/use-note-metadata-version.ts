import { onMounted, onUnmounted, shallowRef, toValue, type MaybeRefOrGetter, type ShallowRef } from "vue";

import { useService } from "@/infrastructure/di";

import { NotesService } from "./internal/notes-service";

import type { VaultPath } from "./types";

// NoteMetadataService reads a cache that is not Vue-reactive, so a computed that reads it caches
// its first answer forever. Read this ref inside such a computed to re-run it whenever that
// note's metadata is re-parsed, whoever caused it.
export function useNoteMetadataVersion(path: MaybeRefOrGetter<VaultPath>): Readonly<ShallowRef<number>> {
  const notes = useService(NotesService);
  const version = shallowRef(0);
  onMounted(() => {
    const off = notes.events.on("metadata-changed", (changed) => {
      if (changed === toValue(path)) version.value++;
    });
    onUnmounted(off);
  });
  return version;
}
