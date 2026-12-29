import userEvent from "@testing-library/user-event";
import { screen, waitFor } from "@testing-library/vue";
import { describe, expect, it } from "vitest";

import { anchor } from "@/calendar/testing";
import type { JournalDecoration, JournalDecorationStringPropertyCondition } from "@/decorations/config";
import { buildDecoration } from "@/decorations/testing";
import { m } from "@/i18n";
import type { VaultPath } from "@/infrastructure/host";
import type { JournalConfig } from "@/journals/config";
import { JournalsIndex } from "@/journals/journals-index";
import { journalsCoreModule } from "@/journals/module";
import type { TypeId } from "@/journals/notelets/config";
import { MAX_RATING_POINTS } from "@/journals/routines/config";
import { defaultDraft, type ChoicePrompt } from "@/journals/routines/from-prompt";
import { buildNoteletType, fixedJournal } from "@/journals/testing";
import { testContainer } from "@/testing";

import ConvertPromptModal from "./ConvertPromptModal.vue";
import { convertPromptModal } from "./modals";

const mood: ChoicePrompt = {
  type: "select",
  variable: "mood",
  question: "Mood?",
  frontmatterKey: "mood",
  required: false,
  options: [
    { label: "Awful", value: "awful" },
    { label: "Good", value: "good" },
    { label: "Great", value: "great" },
  ],
};

function moodRule(name: string, value: string): JournalDecoration {
  const condition: JournalDecorationStringPropertyCondition = {
    type: "property",
    name: "mood",
    valueType: "text",
    condition: "eq",
    value,
    source: "note",
    quantifier: "any",
    typeIds: [],
  };
  return buildDecoration({ name, conditions: [condition] });
}

interface Setup {
  overrides?: Partial<JournalConfig>;
  answers?: readonly unknown[];
  ready?: boolean;
}

async function mount({ overrides = {}, answers = [], ready = true }: Setup = {}) {
  const harness = await testContainer({
    modules: [journalsCoreModule],
    data: { journals: { daily: fixedJournal("daily", { type: "day" }, { prompts: [mood], ...overrides }) } },
  });
  const index = harness.resolve(JournalsIndex);
  for (const [i, answer] of answers.entries()) {
    const day = `2026-06-0${i + 1}`;
    const path = `${day}.md` as VaultPath;
    harness.host.putFile(path, "", { journal: "daily", "journal-date": day, mood: answer });
    index.register({ journalName: "daily", anchor: anchor(day), path });
  }
  if (ready) index.markReady();
  const modal = harness.renderModal(ConvertPromptModal, { props: { journalName: "daily", variable: "mood" } });
  return { ...modal, harness, index };
}

const convertButton = (): HTMLElement => screen.getByText(m.journal_prompt_convert_submit());
const pointOf = (label: string): HTMLSelectElement => screen.getByLabelText(label);
const listed = (): (string | undefined)[] => screen.queryAllByRole("listitem").map((item) => item.textContent?.trim());

async function setEnd(end: number): Promise<void> {
  const input = screen.getByLabelText(m.journal_routine_scale_end());
  await userEvent.clear(input);
  await userEvent.type(input, String(end));
}

describe("ConvertPromptModal", () => {
  it("is titled after the action", () => {
    expect(convertPromptModal.title({ journalName: "daily", variable: "mood" })).toBe(
      m.journal_prompt_convert_modal_title(),
    );
  });

  it("submits the prefilled mapping as it stands", async () => {
    const { submit } = await mount();

    expect(["Awful", "Good", "Great"].map((label) => pointOf(label).value)).toEqual(["1", "2", "3"]);
    await userEvent.click(convertButton());

    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith(defaultDraft(mood));
    });
  });

  it("submits a changed name and mapping", async () => {
    const { submit } = await mount();
    const name = screen.getByLabelText(m.journal_routine_name());

    await userEvent.clear(name);
    await userEvent.type(name, "Mood");
    await userEvent.selectOptions(pointOf("Awful"), "3");
    await userEvent.selectOptions(pointOf("Great"), "1");
    await userEvent.click(convertButton());

    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith({
        name: "Mood",
        start: 1,
        end: 3,
        points: new Map([
          ["awful", 3],
          ["good", 2],
          ["great", 1],
        ]),
      });
    });
  });

  it("says what happens to the answers and the templates", async () => {
    await mount({ answers: ["great", "good", "meh", "meh", "Great!"] });

    expect(screen.getByText(m.journal_prompt_convert_answers({ count: 2 }))).toBeTruthy();
    expect(screen.getByText(m.journal_prompt_convert_unmatched({ count: 3 }))).toBeTruthy();
    expect(listed()).toEqual([
      m.journal_prompt_convert_unmatched_item({ text: "meh", count: 2 }),
      m.journal_prompt_convert_unmatched_item({ text: "Great!", count: 1 }),
    ]);
    expect(screen.getByText(m.journal_prompt_convert_template_warning({ variable: "{{mood}}" }))).toBeTruthy();
  });

  it("warns that converting is permanent and ends the question", async () => {
    await mount();

    expect(screen.getByText(m.journal_prompt_convert_permanent())).toBeTruthy();
  });

  it("says how many notes already hold a number, since a different mapping would mix two scales", async () => {
    await mount({ answers: ["great", 1, 3] });

    expect(screen.getByText(m.journal_prompt_convert_on_scale({ count: 2 }))).toBeTruthy();
    expect(listed()).toEqual([]);
  });

  it("counts a note indexed while the dialog is open", async () => {
    const { harness, index } = await mount({ answers: ["great"] });
    const path = "2026-06-02.md" as VaultPath;
    harness.host.putFile(path, "", { journal: "daily", "journal-date": "2026-06-02", mood: "good" });

    index.register({ journalName: "daily", anchor: anchor("2026-06-02"), path });

    expect(await screen.findByText(m.journal_prompt_convert_answers({ count: 2 }))).toBeTruthy();
  });

  it("lists rules that stop being exact once two choices share a point", async () => {
    await mount({ overrides: { decorations: [moodRule("Bad", "awful"), moodRule("Fine", "good")] } });
    expect(screen.getByText(m.journal_prompt_convert_decorations({ count: 2 }))).toBeTruthy();
    expect(listed()).toEqual([]);

    await userEvent.selectOptions(pointOf("Good"), "3");

    expect(screen.getByText(m.journal_prompt_convert_decorations({ count: 1 }))).toBeTruthy();
    expect(screen.getByText(m.journal_prompt_convert_attention())).toBeTruthy();
    expect(listed()).toEqual(["Fine"]);
  });

  it("asks for a point again when the scale no longer reaches it", async () => {
    const { submit } = await mount();

    await setEnd(2);

    expect(pointOf("Great").value).toBe("");
    expect(screen.getByText(m.journal_prompt_convert_unmapped())).toBeTruthy();
    await userEvent.click(convertButton());
    expect(submit).not.toHaveBeenCalled();
  });

  it("refuses a scale of more than ten points", async () => {
    const { submit } = await mount();

    await setEnd(11);

    expect(await screen.findByText(m.journal_routine_scale_invalid({ max: String(MAX_RATING_POINTS) }))).toBeTruthy();
    await userEvent.click(convertButton());
    expect(submit).not.toHaveBeenCalled();
  });

  it("refuses an empty name", async () => {
    const { submit } = await mount();

    await userEvent.clear(screen.getByLabelText(m.journal_routine_name()));
    await userEvent.click(convertButton());

    expect(await screen.findByText(m.journal_routine_name_required())).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
  });

  const typeId = "nt_1" as TypeId;
  it.each<[string, Partial<JournalConfig>]>([
    [m.journal_prompt_convert_blocked_no_property(), { prompts: [{ ...mood, frontmatterKey: "" }] }],
    [m.journal_prompt_convert_blocked_in_path(), { folder: "{{mood}}" }],
    [
      m.journal_prompt_convert_blocked_property_taken({ property: "mood" }),
      { notelets: { [typeId]: buildNoteletType({ id: typeId, prompts: [mood] }) } },
    ],
  ])("shows only the reason and a way out: %s", async (reason, overrides) => {
    const { cancel } = await mount({ overrides });

    expect(screen.getByText(reason)).toBeTruthy();
    expect(screen.queryByText(m.journal_prompt_convert_submit())).toBeNull();
    await userEvent.click(screen.getByText(m.common_action_close()));
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("waits for the notes to be indexed before offering to convert", async () => {
    const { index } = await mount({ ready: false });
    expect(screen.getByText(m.journal_prompt_convert_indexing())).toBeTruthy();
    expect(screen.queryByText(m.journal_prompt_convert_submit())).toBeNull();

    index.markReady();

    expect(await screen.findByText(m.journal_prompt_convert_submit())).toBeTruthy();
    expect(screen.queryByText(m.journal_prompt_convert_indexing())).toBeNull();
  });
});
