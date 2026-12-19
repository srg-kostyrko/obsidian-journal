import { screen } from "@testing-library/vue";
import { describe, expect, it, vi } from "vitest";
import { defineComponent, h } from "vue";

import { overrideWith, testContainer } from "@/testing";

import { NotesService } from "./internal/notes-service";
import { FakeNotesService } from "./testing";
import { useNoteMetadataVersion } from "./use-note-metadata-version";

import type { VaultPath } from "./types";

const A = "a.md" as VaultPath;
const B = "b.md" as VaultPath;

const Probe = defineComponent({
  setup() {
    const version = useNoteMetadataVersion(A);
    return () => h("output", String(version.value));
  },
});

const Subscriber = defineComponent({
  setup() {
    const version = useNoteMetadataVersion(A);
    return () => h("span", String(version.value));
  },
});

async function mountFor() {
  const notes = new FakeNotesService();
  const harness = await testContainer({ overrides: [overrideWith(NotesService, notes as unknown as NotesService)] });
  harness.render(Probe);
  return { notes };
}

describe("useNoteMetadataVersion", () => {
  it("re-renders on the watched path and ignores other paths", async () => {
    const { notes } = await mountFor();
    expect(screen.getByRole("status").textContent).toBe("0");
    notes.emitMetadataChanged(B);
    await Promise.resolve();
    expect(screen.getByRole("status").textContent).toBe("0");
    notes.emitMetadataChanged(A);
    await expect.poll(() => screen.getByRole("status").textContent).toBe("1");
  });

  it("stops listening after unmount", async () => {
    const notes = new FakeNotesService();
    const off = vi.fn();
    vi.spyOn(notes.events, "on").mockReturnValue(off);
    const harness = await testContainer({ overrides: [overrideWith(NotesService, notes as unknown as NotesService)] });
    const view = harness.render(Subscriber);
    expect(off).not.toHaveBeenCalled();
    view.unmount();
    expect(off).toHaveBeenCalledTimes(1);
  });
});
