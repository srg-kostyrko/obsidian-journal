import { describe, expect, it, vi } from "vitest";

import { anchor } from "@/calendar/testing";
import type { JournalDecorationStringPropertyCondition } from "@/decorations/config";
import { buildDecoration, buildStyle } from "@/decorations/testing";
import { m } from "@/i18n";
import { Flows, UserAborted } from "@/infrastructure/flows";
import type { VaultPath } from "@/infrastructure/host";
import { AsyncResult } from "@/infrastructure/result";
import { expectErr, expectOk } from "@/infrastructure/result/testing";
import type { JournalConfig } from "@/journals/config";
import { PromptChangedFlowError } from "@/journals/errors";
import { JournalsIndex } from "@/journals/journals-index";
import { journalsCoreModule } from "@/journals/module";
import { NoteConnectionService } from "@/journals/notes/note-connection";
import type { Prompt } from "@/journals/prompts/config";
import { JournalsRepository } from "@/journals/repository";
import { defaultDraft, type ChoicePrompt, type ConversionDraft } from "@/journals/routines/from-prompt";
import { buildRating } from "@/journals/routines/testing";
import { fixedJournal } from "@/journals/testing";
import { testContainer } from "@/testing";

import { journalsSettingsCoreModule } from "../module";

import { ConvertPromptFlow } from "./convert-prompt.flow";

const mood: ChoicePrompt = {
  type: "select",
  variable: "mood",
  question: "Mood?",
  frontmatterKey: "mood",
  required: false,
  options: [
    { label: "Good", value: "good" },
    { label: "Great", value: "great" },
  ],
};
const energy: Prompt = {
  type: "text",
  variable: "energy",
  question: "Energy?",
  frontmatterKey: "energy",
  required: false,
};
const isGreat: JournalDecorationStringPropertyCondition = {
  type: "property",
  name: "mood",
  valueType: "text",
  condition: "eq",
  value: "great",
  source: "note",
  quantifier: "any",
  typeIds: [],
};
const greatDays = buildDecoration({ name: "Great days", conditions: [isGreat], styles: [buildStyle("background")] });

const path = "2026-06-01.md" as VaultPath;
const otherPath = "other.md" as VaultPath;

async function build() {
  const overrides = { prompts: [mood], decorations: [greatDays] };
  const harness = await testContainer({
    modules: [journalsCoreModule, journalsSettingsCoreModule],
    data: {
      journals: {
        daily: fixedJournal("daily", { type: "day" }, overrides),
        other: fixedJournal("other", { type: "day" }, overrides),
      },
    },
  });
  const index = harness.resolve(JournalsIndex);
  harness.host.putFile(path, "", { journal: "daily", "journal-date": "2026-06-01", mood: "great" });
  harness.host.putFile(otherPath, "", { journal: "other", "journal-date": "2026-06-01", mood: "great" });
  index.register({ journalName: "daily", anchor: anchor("2026-06-01"), path });
  index.register({ journalName: "other", anchor: anchor("2026-06-01"), path: otherPath });
  const repository = harness.resolve(JournalsRepository);
  return {
    harness,
    repository,
    config: (name = "daily"): JournalConfig => {
      const config = repository.get(name).getOrUndefined();
      if (config === undefined) throw new Error(`no journal ${name}`);
      return config;
    },
    answerIn: (note: VaultPath): unknown => harness.host.files.get(note)?.frontmatter.mood,
    invoke: () => harness.resolve(Flows).invoke(ConvertPromptFlow, { journalName: "daily", variable: "mood" }),
    submit: () => {
      harness.modals.lastOpen<unknown, ConversionDraft>().submit(defaultDraft(mood));
    },
  };
}

describe("ConvertPromptFlow", () => {
  it("rewrites the answers and replaces the question and the rules about it", async () => {
    const { answerIn, config, invoke, submit } = await build();

    const pending = invoke();
    submit();
    const result = await pending;

    expect(result.isOk()).toBe(true);
    expect(answerIn(path)).toBe(2);
    expect(config().prompts).toEqual([]);
    expect(config().routines).toMatchObject([{ kind: "rating", name: "Mood?", frontmatterKey: "mood", end: 2 }]);
    expect(config().decorations).toEqual([
      {
        ...greatDays,
        conditions: [{ type: "routine", routineId: config().routines[0]?.id, condition: "eq", value: 2 }],
      },
    ]);
  });

  it("leaves another journal with the same property alone", async () => {
    const { answerIn, config, invoke, submit } = await build();

    const pending = invoke();
    submit();
    await pending;

    expect(answerIn(otherPath)).toBe("great");
    expect(config("other")).toMatchObject({ prompts: [mood], routines: [], decorations: [greatDays] });
  });

  it("keeps the question until the notes are written, so an interrupted run can be repeated", async () => {
    const { config, harness, invoke, submit } = await build();
    const connection = harness.resolve(NoteConnectionService);
    let promptsDuringWrite: readonly Prompt[] = [];
    vi.spyOn(connection, "convertAnswers").mockImplementation(() => {
      promptsDuringWrite = [...config().prompts];
      return AsyncResult.ok({ failed: 0 });
    });

    const pending = invoke();
    submit();
    await pending;

    expect(promptsDuringWrite).toEqual([mood]);
    expect(config().prompts).toEqual([]);
  });

  it("changes nothing when cancelled", async () => {
    const { answerIn, config, harness, invoke } = await build();

    const pending = invoke();
    harness.modals.lastOpen().cancel();
    const result = await pending;

    expectErr(result);
    expect(result.error).toBeInstanceOf(UserAborted);
    expect(answerIn(path)).toBe("great");
    expect(config()).toMatchObject({ prompts: [mood], routines: [] });
  });

  it.each<[string, Partial<JournalConfig>]>([
    ["its choices changed", { prompts: [{ ...mood, options: [{ label: "Great", value: "great" }] }] }],
    ["it was deleted", { prompts: [] }],
    ["its answer entered the note name", { nameTemplate: "{{date}} {{mood}}" }],
  ])("writes nothing when %s while the dialog was open", async (_name, change) => {
    const { answerIn, config, harness, invoke, repository, submit } = await build();

    const pending = invoke();
    repository.update("daily", change);
    submit();
    const result = await pending;

    expectErr(result);
    expect(result.error).toBeInstanceOf(PromptChangedFlowError);
    expect(harness.notices.messages).toEqual([m.journal_prompt_convert_changed()]);
    expect(answerIn(path)).toBe("great");
    expect(config()).toMatchObject({ routines: [], decorations: [greatDays] });
  });

  it.each<[string, Partial<JournalConfig>]>([
    ["its choices changed", { prompts: [{ ...mood, options: [...mood.options, { label: "Awful", value: "awful" }] }] }],
    ["another conversion replaced it", { prompts: [], routines: [buildRating()] }],
  ])("leaves the settings alone when %s while the notes were written", async (_name, change) => {
    const { config, harness, invoke, repository, submit } = await build();
    vi.spyOn(harness.resolve(NoteConnectionService), "convertAnswers").mockImplementation(() => {
      repository.update("daily", change);
      return AsyncResult.ok({ failed: 0 });
    });

    const pending = invoke();
    submit();
    const result = await pending;

    expectErr(result);
    expect(harness.notices.messages).toEqual([m.journal_prompt_convert_interrupted()]);
    expect(config()).toMatchObject({ routines: [], decorations: [greatDays], ...change });
  });

  it("writes nothing for a second conversion confirmed while the first is rewriting the notes", async () => {
    const { config, harness, invoke, submit } = await build();
    const walk = Promise.withResolvers<{ failed: number }>();
    const convertAnswers = vi
      .spyOn(harness.resolve(NoteConnectionService), "convertAnswers")
      .mockReturnValue(AsyncResult.fromPromise(walk.promise, () => undefined as never));

    const first = invoke();
    submit();
    await vi.waitFor(() => expect(convertAnswers).toHaveBeenCalledTimes(1));
    const second = invoke();
    submit();
    expectErr(await second);
    walk.resolve({ failed: 0 });
    expectOk(await first);

    expect(convertAnswers).toHaveBeenCalledTimes(1);
    expect(config().routines).toHaveLength(1);
  });

  it("can be repeated after a conversion that was interrupted", async () => {
    const { answerIn, config, harness, invoke, repository, submit } = await build();
    vi.spyOn(harness.resolve(NoteConnectionService), "convertAnswers").mockImplementationOnce(() => {
      repository.update("daily", { prompts: [{ ...mood, options: mood.options.toReversed() }] });
      return AsyncResult.ok({ failed: 0 });
    });
    const first = invoke();
    submit();
    expectErr(await first);

    const second = invoke();
    submit();
    expectOk(await second);

    expect(answerIn(path)).toBe(2);
    expect(config().prompts).toEqual([]);
  });

  it("keeps a question added while the dialog was open", async () => {
    const { config, invoke, repository, submit } = await build();

    const pending = invoke();
    repository.update("daily", { prompts: [mood, energy] });
    submit();
    await pending;

    expect(config().prompts).toEqual([energy]);
  });

  it("says how many notes could not be written, and converts the rest", async () => {
    const { answerIn, config, harness, invoke, submit } = await build();
    const missing = "gone.md" as VaultPath;
    harness.resolve(JournalsIndex).register({ journalName: "daily", anchor: anchor("2026-06-02"), path: missing });

    const pending = invoke();
    submit();
    await pending;

    expect(harness.notices.messages).toEqual([m.journal_prompt_convert_failed({ count: 1 })]);
    expect(answerIn(path)).toBe(2);
    expect(config().prompts).toEqual([]);
  });

  it("shows no notice when every note was written", async () => {
    const { harness, invoke, submit } = await build();

    const pending = invoke();
    submit();
    await pending;

    expect(harness.notices.messages).toEqual([]);
  });
});
