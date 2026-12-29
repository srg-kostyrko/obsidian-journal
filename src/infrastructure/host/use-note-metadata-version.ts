import { onMounted, onUnmounted, shallowRef, toValue, type MaybeRefOrGetter, type ShallowRef } from "vue";

import { useService } from "@/infrastructure/di";

import { NotesService } from "./internal/notes-service";

import type { VaultPath } from "./types";

// NoteMetadataService reads a cache that is not Vue-reactive, so a computed that reads it caches
// its first answer forever. Read this ref inside such a computed to re-run it whenever that
// note's metadata is re-parsed, whoever caused it; given a set, whenever any note in it is.
export function useNoteMetadataVersion(
  watched: MaybeRefOrGetter<VaultPath | ReadonlySet<VaultPath>>,
): Readonly<ShallowRef<number>> {
  const notes = useService(NotesService);
  const version = shallowRef(0);
  onMounted(() => {
    const off = notes.events.on("metadata-changed", (changed) => {
      const current = toValue(watched);
      if (typeof current === "string" ? changed === current : current.has(changed)) version.value++;
    });
    onUnmounted(off);
  });
  return version;
}
