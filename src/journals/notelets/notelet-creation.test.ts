import { describe, expect, it, vi } from "vitest";

import type { AnchorString } from "@/calendar";
import { withoutEras } from "@/calendar/testing";
import { FrontmatterError, NoteDeleteError, NotesService } from "@/infrastructure/host";
import type { VaultPath } from "@/infrastructure/host";
import { AsyncResult } from "@/infrastructure/result";
import { expectOk } from "@/infrastructure/result/testing";
import { testContainer, type TestContainerOptions, type TestHarness } from "@/testing";

import { JournalsIndex } from "../journals-index";
import { journalsCoreModule } from "../module";
import { JournalDateFormatError } from "../notes/errors";
import { TemplateContentService } from "../notes/template-content";
import { buildNoteletType, fixedJournal } from "../testing";
import { VaultSubscriptionService } from "../vault-subscription";

import { NoteletCreationService } from "./notelet-creation";

import type { JournalConfig } from "../config";
import type { Prompt, PromptAnswer } from "../prompts/config";
import type { NoteletType, TypeId } from "./config";

const ANCHOR = "2026-08-30" as AnchorString;
const TYPE = "nt_7f3a" as TypeId;

function workWith(overrides: Partial<NoteletType> = {}): { journals: Record<string, JournalConfig> } {
  return {
    journals: {
      Work: fixedJournal(
        "Work",
        { type: "day" },
        {
          notelets: {
            [TYPE]: buildNoteletType({
              id: TYPE,
              name: "Standup",
              nameTemplate: "Standup {{notelet_index}}",
              ...overrides,
            }),
          },
        },
      ),
    },
  };
}

// `journalsCoreModule` alone never boots `VaultSubscriptionService`, so `JournalsIndex.whenReady()`
// hangs forever and a second notelet's counter never sees the first one's write. Initializing it
// here is what makes the created note's frontmatter reach the index the same way it does at
// runtime, so `nextIndex` reads it back rather than an index frozen at empty.
async function boot(data: TestContainerOptions["data"]): Promise<TestHarness> {
  return testContainer({ modules: [journalsCoreModule], data, initialize: [VaultSubscriptionService] });
}

describe("NoteletCreationService", () => {
  it("creates the notelet at its rendered name", async () => {
    const harness = await boot(workWith());

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);

    expectOk(created);
    expect(created.value.path).toBe("Standup 1.md");
  });

  it("writes the journal claim, the anchor and the type name", async () => {
    const harness = await boot(workWith());

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);

    expectOk(created);
    expect(harness.host.files.get(created.value.path)?.frontmatter).toMatchObject({
      journal: "Work",
      "journal-date": ANCHOR,
      "journal-notelet": "Standup",
      "journal-notelet-index": 1,
    });
  });

  it("suffixes the second notelet of the period past the first", async () => {
    const harness = await boot(workWith());
    const service = harness.resolve(NoteletCreationService);

    const first = await service.createNotelet("Work", TYPE, ANCHOR);
    expectOk(first);
    // Nothing in this fake host's `updateFrontmatter` fires the metadataCache "changed" event
    // `VaultSubscriptionService` listens on — real Obsidian does, on its own timer, but a second
    // creation in the same tick cannot wait on it. Emitting it here is what lets the second
    // call's `nextIndex` see the first note's counter rather than an index frozen at empty.
    harness.host.emitMetadata(first.value.path);
    const second = await service.createNotelet("Work", TYPE, ANCHOR);

    expectOk(second);
    expect(second.value.path).toBe("Standup 2.md");
  });

  it("gives back-to-back notelets distinct counters without waiting for metadata", async () => {
    const harness = await boot(workWith());
    const creation = harness.resolve(NoteletCreationService);

    const first = await creation.createNotelet("Work", TYPE, ANCHOR);
    const second = await creation.createNotelet("Work", TYPE, ANCHOR);

    expectOk(first);
    expectOk(second);
    expect([first.value.counter, second.value.counter]).toEqual([1, 2]);
  });

  it("registers the created notelet in the index before any metadata event", async () => {
    const harness = await boot(workWith());

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);

    expectOk(created);
    expect(
      harness
        .resolve(JournalsIndex)
        .noteletsAt("Work", ANCHOR)
        .map((entry) => entry.path),
    ).toContain(created.value.path);
  });

  it("refuses a type the journal does not own", async () => {
    const harness = await boot(workWith());

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", "nt_gone" as TypeId, ANCHOR);

    expect(created.isErr()).toBe(true);
  });

  it("refuses a period outside the journal's timeline", async () => {
    const harness = await boot({
      journals: {
        Work: fixedJournal(
          "Work",
          { type: "day" },
          {
            timeline: { start: "2026-09-01" as AnchorString, end: { kind: "never" } },
            notelets: { [TYPE]: buildNoteletType({ id: TYPE, name: "Standup" }) },
          },
        ),
      },
    });

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);

    expect(created.isErr()).toBe(true);
  });

  it("applies the type's content templates, not the journal's", async () => {
    const harness = await boot(workWith({ templates: ["Templates/Standup"] }));
    harness.host.putFile("Templates/Standup.md", "# Standup");

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);

    expectOk(created);
    expect(harness.host.files.get(created.value.path)?.content).toContain("# Standup");
  });

  it("takes the created note back when its body has an unrenderable date format", async () => {
    const harness = await boot(workWith({ templates: ["Templates/Standup"] }));
    harness.host.putFile("Templates/Standup.md", "# {{date:YYYYy}}");

    const created = await withoutEras(() =>
      harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR),
    );

    expect(created.isErr() && created.error instanceof JournalDateFormatError).toBe(true);
    expect(harness.host.files.has("Standup 1.md")).toBe(false);
  });

  it("keeps a notelet that was written to while its body rendered", async () => {
    const harness = await boot(workWith({ templates: ["Templates/Standup"] }));
    harness.host.putFile("Templates/Standup.md", "# {{date:YYYYy}}");
    const content = harness.resolve(TemplateContentService);
    const renderTemplates = content.renderTemplates.bind(content);
    const notes = harness.resolve(NotesService);
    vi.spyOn(content, "renderTemplates").mockImplementation((...parameters: Parameters<typeof renderTemplates>) =>
      notes
        .write("Standup 1.md" as VaultPath, "typed while Templater waited")
        .mapErr((): never => {
          throw new Error("staging write failed");
        })
        .flatMap(() => renderTemplates(...parameters)),
    );

    const created = await withoutEras(() =>
      harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR),
    );

    expect(created.isErr() && created.error instanceof JournalDateFormatError).toBe(true);
    expect(harness.host.files.get("Standup 1.md")?.content).toBe("typed while Templater waited");
  });

  it("logs a take-back that fails and still reports the render error", async () => {
    const harness = await boot(workWith({ templates: ["Templates/Standup"] }));
    harness.host.putFile("Templates/Standup.md", "# {{date:YYYYy}}");
    vi.spyOn(harness.resolve(NotesService), "delete").mockReturnValue(
      AsyncResult.err(new NoteDeleteError("Standup 1.md" as VaultPath, new Error("locked"))),
    );

    const created = await withoutEras(() =>
      harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR),
    );

    expect(created.isErr() && created.error instanceof JournalDateFormatError).toBe(true);
    const logged = harness.logs.records.find((record) => record.message.startsWith("could not take back"));
    expect(logged?.level).toBe("error");
    expect(logged?.fields?.path).toBe("Standup 1.md");
    expect(logged?.fields?.renderError).toBeInstanceOf(JournalDateFormatError);
  });

  it("writes the pool line for its period's position in the year", async () => {
    const harness = await boot(workWith({ templates: ["Templates/Standup"] }));
    harness.host.putFile("Templates/Standup.md", "{{line_of_year(Prompts)}}");
    harness.host.putFile("Prompts.md", Array.from({ length: 365 }, (_, index) => `line ${index + 1}`).join("\n"));

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);

    expectOk(created);
    expect(harness.host.files.get(created.value.path)?.content).toContain("line 242");
  });

  it("does not take the journal's own derived period path", async () => {
    const harness = await boot({
      journals: {
        Work: fixedJournal(
          "Work",
          { type: "day" },
          {
            nameTemplate: "Standup 1",
            notelets: {
              [TYPE]: buildNoteletType({ id: TYPE, name: "Standup", nameTemplate: "Standup {{notelet_index}}" }),
            },
          },
        ),
      },
    });

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);

    expectOk(created);
    // Suffixing appends to the whole rendered base, and the counter was already assigned — so the
    // collision produces "Standup 1 1", not a bumped "Standup 2".
    expect(created.value.path).toBe("Standup 1 1.md");
  });

  it("assigns no counter when the type's counter is off", async () => {
    const harness = await boot(
      workWith({ counter: { enabled: false, frontmatterKey: "journal-notelet-index" }, nameTemplate: "Standup" }),
    );

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);

    expectOk(created);
    expect(harness.host.files.get(created.value.path)?.frontmatter).not.toHaveProperty("journal-notelet-index");
  });

  it("reports the counter it assigned", async () => {
    const harness = await boot(workWith());

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);

    expectOk(created);
    expect(created.value).toMatchObject({ counter: 1 });
  });

  it("reports no counter when the type has none", async () => {
    const harness = await boot(workWith({ counter: { enabled: false, frontmatterKey: "journal-notelet-index" } }));

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);

    expectOk(created);
    expect(created.value.counter).toBeUndefined();
  });

  it("refuses unattended creation when a question reaches the note name", async () => {
    const harness = await boot(
      workWith({
        nameTemplate: "Standup {{attendee}}",
        prompts: [
          { type: "text", variable: "attendee", question: "Who with?", frontmatterKey: "with", required: false },
        ],
      }),
    );

    const created = await harness
      .resolve(NoteletCreationService)
      .createNotelet("Work", TYPE, ANCHOR, { unattended: true });

    expect(created.isErr()).toBe(true);
  });

  it("names the notelet from supplied answers without asking", async () => {
    const harness = await boot(
      workWith({
        nameTemplate: "Standup {{attendee}}",
        prompts: [
          { type: "text", variable: "attendee", question: "Who with?", frontmatterKey: "with", required: false },
        ],
      }),
    );

    const created = await harness
      .resolve(NoteletCreationService)
      .createNotelet("Work", TYPE, ANCHOR, { answers: { attendee: "Ann" } });

    expectOk(created);
    expect(created.value.path).toBe("Standup Ann.md");
    expect(harness.host.files.get("Standup Ann.md")?.frontmatter).toMatchObject({ with: "Ann" });
    expect(harness.modals.opens).toHaveLength(0);
  });

  // A caller supplying answers has already said nobody is watching, as an unattended one has.
  it("skips the type's confirmation when answers are supplied", async () => {
    const harness = await boot(workWith({ confirmCreation: true }));

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR, { answers: {} });

    expectOk(created);
    expect(harness.modals.opens).toHaveLength(0);
  });
});

async function answering(harness: TestHarness, answers: Record<string, PromptAnswer>): Promise<void> {
  await vi.waitFor(() => {
    expect(harness.modals.opens).toHaveLength(1);
  });
  harness.modals.lastOpen<unknown, Record<string, PromptAnswer>>().submit(answers);
}

// The notelet's file is written empty before its claim, and Obsidian can deliver the parse of that
// empty version after the claim's entry was registered.
describe("NoteletCreationService — the empty version parsed after the claim", () => {
  it("reports the notelet once", async () => {
    const harness = await boot(workWith());
    const seen: string[] = [];
    harness.resolve(JournalsIndex).events.on("entryChanged", (event) => {
      seen.push(`${event.kind}:${event.reason}`);
    });

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);
    expectOk(created);
    const claimed = harness.host.app.metadataCache.getCache(created.value.path);
    harness.host.emitMetadata(created.value.path, {});
    harness.host.emitMetadata(created.value.path, { ...claimed });

    expect(seen).toEqual(["added:created"]);
  });
});

describe("NoteletCreationService — a question the note name spells", () => {
  const attendee: Prompt = {
    type: "text",
    variable: "attendee",
    question: "Who with?",
    frontmatterKey: "standup-with",
    required: false,
  };

  // The whole slice is built around this order: questions run before the name renders, because
  // an answer can reach the filename and a placeholder must never be persisted into one.
  it("renders the answer into the path it creates", async () => {
    const harness = await boot(workWith({ nameTemplate: "Standup {{attendee}}", prompts: [attendee] }));

    const promise = harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);
    await answering(harness, { attendee: "Dana" });
    const created = await promise;

    expectOk(created);
    expect(created.value.path).toBe("Standup Dana.md");
  });

  it("stores the answer under its own property on the created note", async () => {
    const harness = await boot(workWith({ nameTemplate: "Standup {{attendee}}", prompts: [attendee] }));

    const promise = harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);
    await answering(harness, { attendee: "Dana" });
    const created = await promise;

    expectOk(created);
    expect(harness.host.files.get(created.value.path)?.frontmatter).toMatchObject({ "standup-with": "Dana" });
  });

  it("creates nothing when the questions are cancelled", async () => {
    const harness = await boot(workWith({ nameTemplate: "Standup {{attendee}}", prompts: [attendee] }));

    const promise = harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);
    await vi.waitFor(() => {
      expect(harness.modals.opens).toHaveLength(1);
    });
    harness.modals.lastOpen().cancel();
    const created = await promise;

    expect(created.isErr()).toBe(true);
    expect(harness.host.files.get("Standup Dana.md")).toBeUndefined();
  });
});

// Creating a notelet is always an explicit act, so the journal's own "Confirm creating new notes"
// — which guards the accidental creation a calendar click can cause — does not reach it. A type
// that wants the dialog says so itself.
describe("NoteletCreationService — creation confirmation", () => {
  const attendee: Prompt = {
    type: "text",
    variable: "attendee",
    question: "Who with?",
    frontmatterKey: "standup-with",
    required: false,
  };

  it("asks before creating when the type confirms creation", async () => {
    const harness = await boot(workWith({ confirmCreation: true }));

    const promise = harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);
    await vi.waitFor(() => {
      expect(harness.modals.opens).toHaveLength(1);
    });
    harness.modals.lastOpen<unknown, boolean>().submit(true);
    const created = await promise;

    expectOk(created);
    expect(harness.host.files.get("Standup 1.md")).toBeDefined();
  });

  it("names the type in the confirmation it opens", async () => {
    const harness = await boot(workWith({ confirmCreation: true }));

    const promise = harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);
    await vi.waitFor(() => {
      expect(harness.modals.opens).toHaveLength(1);
    });
    expect(harness.modals.lastOpen().props).toMatchObject({ journalName: "Work", typeName: "Standup" });
    harness.modals.lastOpen<unknown, boolean>().submit(true);
    await promise;
  });

  it("creates nothing when the confirmation is cancelled", async () => {
    const harness = await boot(workWith({ confirmCreation: true }));

    const promise = harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);
    await vi.waitFor(() => {
      expect(harness.modals.opens).toHaveLength(1);
    });
    harness.modals.lastOpen().cancel();
    const created = await promise;

    expect(created.isErr()).toBe(true);
    expect(harness.host.files.get("Standup 1.md")).toBeUndefined();
  });

  it("creates without asking when the type does not confirm creation", async () => {
    const harness = await boot(workWith());

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);

    expectOk(created);
    expect(harness.modals.opens).toHaveLength(0);
  });

  // Nobody is there to answer, and the caller has already said so.
  it("skips the confirmation for an unattended creation", async () => {
    const harness = await boot(workWith({ confirmCreation: true }));

    const created = await harness
      .resolve(NoteletCreationService)
      .createNotelet("Work", TYPE, ANCHOR, { unattended: true });

    expectOk(created);
    expect(harness.modals.opens).toHaveLength(0);
  });

  it("skips the confirmation when the caller asked for it to be skipped", async () => {
    const harness = await boot(workWith({ confirmCreation: true }));

    const created = await harness
      .resolve(NoteletCreationService)
      .createNotelet("Work", TYPE, ANCHOR, { skipConfirmation: true });

    expectOk(created);
    expect(harness.modals.opens).toHaveLength(0);
  });

  // The questions modal carries the note path and its own Cancel, so a second dialog would ask
  // the same question twice — the same rule the period note follows.
  it("lets the questions modal stand in for the confirmation", async () => {
    const harness = await boot(
      workWith({ confirmCreation: true, nameTemplate: "Standup {{attendee}}", prompts: [attendee] }),
    );

    const promise = harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);
    await vi.waitFor(() => {
      expect(harness.modals.opens).toHaveLength(1);
    });
    expect(harness.modals.lastOpen().props).toMatchObject({ confirming: true });
    harness.modals.lastOpen<unknown, Record<string, PromptAnswer>>().submit({ attendee: "Dana" });
    const created = await promise;

    expectOk(created);
    expect(harness.modals.opens).toHaveLength(1);
  });
});

describe("attachNotelet", () => {
  it("writes the notelet claim onto an existing note", async () => {
    const harness = await boot(workWith());
    harness.host.putFile("inbox/n.md", "my own words");

    const attached = await harness.resolve(NoteletCreationService).attachNotelet("Work", "inbox/n.md" as VaultPath, {
      kind: "notelet",
      journalName: "Work",
      anchor: ANCHOR,
      typeId: TYPE,
      counter: 3,
    });

    expectOk(attached);
    expect(harness.host.files.get("inbox/n.md")?.frontmatter).toEqual({
      journal: "Work",
      "journal-date": ANCHOR,
      "journal-notelet": "Standup",
      "journal-notelet-index": 3,
    });
  });

  it("leaves a note that already has content alone", async () => {
    const harness = await boot(workWith({ templates: ["Templates/Standup"] }));
    harness.host.putFile("Templates/Standup.md", "# Standup");
    harness.host.putFile("inbox/n.md", "my own words");

    await harness.resolve(NoteletCreationService).attachNotelet("Work", "inbox/n.md" as VaultPath, {
      kind: "notelet",
      journalName: "Work",
      anchor: ANCHOR,
      typeId: TYPE,
    });

    expect(harness.host.files.get("inbox/n.md")?.content).toBe("my own words");
  });

  it("renders the type's templates into an empty note even though attaching frontmatter fills the file body", async () => {
    const harness = await boot(workWith({ templates: ["Templates/Standup"] }));
    harness.host.putFile("Templates/Standup.md", "# Standup");
    harness.host.putFile("inbox/n.md", "");
    // The fake host keeps `content` and `frontmatter` as separate fields, so it never models
    // Obsidian's real processFrontMatter embedding a `---` block into the file text. Simulate
    // that coupling here, matching NoteCreationService.attachNote's equivalent test, so emptiness
    // is provably judged against the note's original body rather than its post-frontmatter one.
    const notes = harness.resolve(NotesService);
    vi.spyOn(notes, "updateFrontmatter").mockImplementation((path) =>
      AsyncResult.fromPromise(
        (async () => {
          const current = await notes.read(path);
          const body = current.isOk() ? current.value : "";
          await notes.write(path, `---\njournal: Work\n---\n${body}`);
        })(),
        () => new FrontmatterError(path, new Error("unreachable")),
      ),
    );

    await harness.resolve(NoteletCreationService).attachNotelet("Work", "inbox/n.md" as VaultPath, {
      kind: "notelet",
      journalName: "Work",
      anchor: ANCHOR,
      typeId: TYPE,
    });

    expect(harness.host.files.get("inbox/n.md")?.content).toContain("# Standup");
  });

  // Several notelets per anchor is the design. attachNote refuses an occupied anchor; this must
  // not inherit that, or the second notelet of a day can never be connected.
  it("attaches a second notelet onto an anchor a period note already holds", async () => {
    const harness = await boot(workWith());
    harness.host.putFile("Journal/period.md", "period", { journal: "Work", "journal-date": ANCHOR });
    harness.resolve(JournalsIndex).register({
      journalName: "Work",
      anchor: ANCHOR,
      path: "Journal/period.md" as VaultPath,
    });
    harness.host.putFile("inbox/n.md", "note");

    const attached = await harness.resolve(NoteletCreationService).attachNotelet("Work", "inbox/n.md" as VaultPath, {
      kind: "notelet",
      journalName: "Work",
      anchor: ANCHOR,
      typeId: TYPE,
    });

    expectOk(attached);
  });

  it("refuses a type the journal does not have", async () => {
    const harness = await boot(workWith());
    harness.host.putFile("inbox/n.md", "note");

    const attached = await harness.resolve(NoteletCreationService).attachNotelet("Work", "inbox/n.md" as VaultPath, {
      kind: "notelet",
      journalName: "Work",
      anchor: ANCHOR,
      typeId: "nt_missing" as TypeId,
    });

    expect(attached.isErr()).toBe(true);
  });
});

describe("the slice end to end", () => {
  it("indexes the created notelet under both lookups", async () => {
    const harness = await boot(workWith());

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);
    expectOk(created);
    harness.host.emitMetadata(created.value.path);

    const index = harness.resolve(JournalsIndex);
    expect(index.noteletsAt("Work", ANCHOR).map((entry) => entry.path)).toContain(created.value.path);
    expect(index.noteletsOfType("Work", "Standup").map((entry) => entry.path)).toContain(created.value.path);
  });

  it("keeps the notelet out of the period lookups", async () => {
    const harness = await boot(workWith());

    const created = await harness.resolve(NoteletCreationService).createNotelet("Work", TYPE, ANCHOR);
    expectOk(created);
    harness.host.emitMetadata(created.value.path);

    expect(harness.resolve(JournalsIndex).entryByAnchor("Work", ANCHOR).isNone()).toBe(true);
  });
});
