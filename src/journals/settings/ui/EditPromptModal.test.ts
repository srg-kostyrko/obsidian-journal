import userEvent from "@testing-library/user-event";
import { screen, waitFor } from "@testing-library/vue";
import { describe, expect, it } from "vitest";

import { anchor } from "@/calendar/testing";
import { m } from "@/i18n";
import { journalsCoreModule } from "@/journals/module";
import type { TypeId } from "@/journals/notelets/config";
import { buildNoteletType, fixedJournal } from "@/journals/testing";
import { testContainer } from "@/testing";

import EditPromptModal from "./EditPromptModal.vue";
import { editPromptModal } from "./modals";

import type { Prompt } from "../../prompts/config";
import type { Routine, RoutineId } from "../../routines/config";

describe("editPromptModal definition", () => {
  it("titles the modal for adding a question when no prompt index is given", () => {
    expect(editPromptModal.title({ journalName: "daily", promptIndex: undefined })).toBe(
      m.journal_prompt_modal_title({ mode: "add" }),
    );
  });

  it("titles the modal for editing a question when a prompt index is given", () => {
    expect(editPromptModal.title({ journalName: "daily", promptIndex: 0 })).toBe(
      m.journal_prompt_modal_title({ mode: "edit" }),
    );
  });
});

const moodPrompt: Prompt = {
  variable: "mood",
  question: "How do you feel?",
  type: "text",
  frontmatterKey: "journal-mood",
  required: false,
};

const moodRoutine: Routine = {
  id: "r_mood" as RoutineId,
  name: "Mood",
  frontmatterKey: "mood",
  kind: "check",
};

// question is always textbox[0], variable is always textbox[1]; frontmatterKey is always
// last — a select prompt's two option inputs land between them.
function textInputs(): HTMLElement[] {
  return screen.getAllByRole("textbox");
}

async function fillRequiredFields(variable: string): Promise<void> {
  const [question, variableInput] = textInputs();
  await userEvent.type(variableInput, variable);
  await userEvent.type(question, "q");
}

async function submitForm(): Promise<void> {
  await userEvent.click(screen.getByText(m.common_action_submit()));
}

describe("EditPromptModal", () => {
  it("rejects a variable that shadows a built-in, in any case", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("Date");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_sequence_variable_reserved({ name: "Date" }))).toBeTruthy();
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("rejects a variable already used by a numbering digit", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: {
          daily: fixedJournal(
            "daily",
            { type: "day" },
            {
              numbering: {
                enabled: true,
                anchorDate: anchor("2024-01-01"),
                allowBefore: false,
                sources: [
                  { variable: "index", frontmatterKey: "journal-index", anchorValue: 1, reset: { kind: "never" } },
                ],
              },
            },
          ),
        },
      },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("index");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_variable_duplicate({ name: "index" }))).toBeTruthy();
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("rejects a variable already used by another question", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }, { prompts: [moodPrompt] }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("mood");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_variable_duplicate({ name: "mood" }))).toBeTruthy();
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("rejects a variable that differs only in case from another question's", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }, { prompts: [moodPrompt] }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("Mood");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_variable_duplicate({ name: "Mood" }))).toBeTruthy();
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("errors when a prompt used in the note name has no frontmatter key", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }, { nameTemplate: "{{date}} {{mood}}" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("mood");
    await userEvent.clear(textInputs().at(-1)!);
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_key_required_in_path())).toBeTruthy();
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("does not require a frontmatter key for a prompt that stays out of the note name and folder", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("mood");
    await userEvent.clear(textInputs().at(-1)!);
    await submitForm();

    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith(
        expect.objectContaining({ variable: "mood", frontmatterKey: "", type: "text" }),
      );
    });
  });

  it("rejects a frontmatter key already used by another question", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }, { prompts: [moodPrompt] }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("sleep");
    await userEvent.clear(textInputs().at(-1)!);
    await userEvent.type(textInputs().at(-1)!, "journal-mood");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_property_duplicate({ name: "journal-mood" }))).toBeTruthy();
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("rejects a frontmatter key already used by a numbering digit", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: {
          daily: fixedJournal(
            "daily",
            { type: "day" },
            {
              numbering: {
                enabled: true,
                anchorDate: anchor("2024-01-01"),
                allowBefore: false,
                sources: [
                  { variable: "index", frontmatterKey: "journal-index", anchorValue: 1, reset: { kind: "never" } },
                ],
              },
            },
          ),
        },
      },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("mood");
    await userEvent.clear(textInputs().at(-1)!);
    await userEvent.type(textInputs().at(-1)!, "journal-index");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_property_duplicate({ name: "journal-index" }))).toBeTruthy();
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("rejects a frontmatter key already used by a routine", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }, { routines: [moodRoutine] }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("feeling");
    await userEvent.clear(textInputs().at(-1)!);
    await userEvent.type(textInputs().at(-1)!, "mood");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_property_duplicate({ name: "mood" }))).toBeTruthy();
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("rejects a frontmatter key that collides with the journal's own name key", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("mood");
    await userEvent.clear(textInputs().at(-1)!);
    await userEvent.type(textInputs().at(-1)!, "journal");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_property_duplicate({ name: "journal" }))).toBeTruthy();
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("rejects a frontmatter key that collides with the journal's configured date field", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("mood");
    await userEvent.clear(textInputs().at(-1)!);
    await userEvent.type(textInputs().at(-1)!, "journal-date");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_property_duplicate({ name: "journal-date" }))).toBeTruthy();
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("allows several questions to share the empty frontmatter key", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: {
          daily: fixedJournal("daily", { type: "day" }, { prompts: [{ ...moodPrompt, frontmatterKey: "" }] }),
        },
      },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("sleep");
    await userEvent.clear(textInputs().at(-1)!);
    await submitForm();

    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith(expect.objectContaining({ variable: "sleep", frontmatterKey: "" }));
    });
  });

  it("offers Long text and saves it as a multi-line text question", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("challenge");
    await userEvent.selectOptions(screen.getByRole("combobox"), "longtext");
    await submitForm();

    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith(expect.objectContaining({ type: "text", multiline: true }));
    });
  });

  it("saves a Text question without the multiline flag", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("mood");
    await submitForm();

    await waitFor(() => {
      expect(submit).toHaveBeenCalled();
    });
    expect(submit.mock.calls[0]?.[0]).not.toHaveProperty("multiline");
  });

  it("errors when a long text question is used in the note name or folder", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }, { folder: "{{challenge}}" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("challenge");
    await userEvent.selectOptions(screen.getByRole("combobox"), "longtext");
    await userEvent.type(textInputs().at(-1)!, "journal-challenge");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_long_text_not_in_path())).toBeTruthy();
    });
    expect(screen.queryByText(m.journal_prompt_toggle_not_in_path())).toBeNull();
    expect(submit).not.toHaveBeenCalled();
  });

  it("opens a saved long text question as Long text and keeps its property and required setting", async () => {
    const challenge: Prompt = {
      variable: "challenge",
      question: "Biggest challenge?",
      type: "text",
      multiline: true,
      frontmatterKey: "challenge",
      required: true,
    };
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }, { prompts: [challenge] }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily", promptIndex: 0 } });

    expect(screen.getByRole<HTMLSelectElement>("combobox").value).toBe("longtext");
    await userEvent.selectOptions(screen.getByRole("combobox"), "text");
    await submitForm();

    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith(
        expect.objectContaining({ type: "text", frontmatterKey: "challenge", required: true }),
      );
    });
    expect(submit.mock.calls[0]?.[0]).not.toHaveProperty("multiline");
  });

  it("offers Note link and saves it as a note link question", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("project");
    await userEvent.selectOptions(screen.getByRole("combobox"), "note");
    await submitForm();

    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith({
        variable: "project",
        question: "q",
        type: "note",
        frontmatterKey: "journal-project",
        required: false,
      });
    });
  });

  it("errors when a note link question is used in the note name or folder", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }, { folder: "{{project}}" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("project");
    await userEvent.selectOptions(screen.getByRole("combobox"), "note");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_note_not_in_path())).toBeTruthy();
    });
    expect(screen.queryByText(m.journal_prompt_long_text_not_in_path())).toBeNull();
    expect(submit).not.toHaveBeenCalled();
  });

  it("opens a saved note link question as Note link", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: {
          daily: fixedJournal(
            "daily",
            { type: "day" },
            {
              prompts: [
                { variable: "project", question: "Which?", type: "note", frontmatterKey: "project", required: true },
              ],
            },
          ),
        },
      },
    });
    harness.renderModal(EditPromptModal, { props: { journalName: "daily", promptIndex: 0 } });

    expect(screen.getByRole<HTMLSelectElement>("combobox").value).toBe("note");
  });

  it("errors when a toggle prompt is used in the note name or folder", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }, { nameTemplate: "{{date}} {{mood}}" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("mood");
    await userEvent.selectOptions(screen.getByRole("combobox"), "toggle");
    await userEvent.type(textInputs().at(-1)!, "journal-mood");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_toggle_not_in_path())).toBeTruthy();
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("does not flag a toggle prompt that stays out of the note name and folder", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("mood");
    await userEvent.selectOptions(screen.getByRole("combobox"), "toggle");
    await submitForm();

    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith(expect.objectContaining({ type: "toggle" }));
    });
  });

  it("offers no required control for a yes/no question", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    expect(screen.getByText(m.journal_prompt_required_label())).toBeTruthy();

    await userEvent.selectOptions(screen.getByRole("combobox"), "toggle");

    expect(screen.queryByText(m.journal_prompt_required_label())).toBeNull();
  });

  it("submits a yes/no question with no required flag on it", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("mood");
    await userEvent.selectOptions(screen.getByRole("combobox"), "toggle");
    await submitForm();

    await waitFor(() => {
      expect(submit).toHaveBeenCalledWith({
        variable: "mood",
        question: "q",
        type: "toggle",
        frontmatterKey: "journal-mood",
      });
    });
  });

  it("errors when a prompt would reach the note name on a journal with autoCreate on", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: {
          daily: fixedJournal("daily", { type: "day" }, { nameTemplate: "{{date}} {{mood}}", autoCreate: true }),
        },
      },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("mood");
    await userEvent.type(textInputs().at(-1)!, "journal-mood");
    await submitForm();

    await waitFor(() => {
      expect(screen.getByText(m.journal_prompt_autocreate_conflict())).toBeTruthy();
    });
    expect(submit).not.toHaveBeenCalled();
  });

  it("does not flag autoCreate when the prompt stays out of the note name and folder", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }, { autoCreate: true }) } },
    });
    const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await fillRequiredFields("mood");
    await submitForm();

    await waitFor(() => {
      expect(submit).toHaveBeenCalled();
    });
  });

  describe("select type", () => {
    it("requires at least one complete choice", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
      await fillRequiredFields("mood");
      await userEvent.selectOptions(screen.getByRole("combobox"), "select");
      // Delete the row switching to "select" auto-added, so the list is genuinely empty.
      await userEvent.click(screen.getByLabelText(m.journal_prompt_option_delete()));
      await submitForm();

      await waitFor(() => {
        expect(screen.getByText(m.journal_prompt_options_required())).toBeTruthy();
      });
      expect(submit).not.toHaveBeenCalled();
    });

    it("points at the incomplete row's own fields, not the list, when a choice is left blank", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
      await fillRequiredFields("mood");
      await userEvent.selectOptions(screen.getByRole("combobox"), "select");
      // The row switching to "select" auto-added is left blank.
      await submitForm();

      await waitFor(() => {
        expect(screen.getByText(m.journal_prompt_option_label_required())).toBeTruthy();
        expect(screen.getByText(m.journal_prompt_option_value_required())).toBeTruthy();
      });
      expect(screen.queryByText(m.journal_prompt_options_required())).toBeNull();
      expect(submit).not.toHaveBeenCalled();
    });

    it("submits select options with both a label and a stored value", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
      await fillRequiredFields("mood");
      await userEvent.selectOptions(screen.getByRole("combobox"), "select");
      await userEvent.type(screen.getByLabelText(m.journal_prompt_option_label()), "开心");
      await userEvent.type(screen.getByLabelText(m.journal_prompt_option_value()), "😀");
      await submitForm();

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith(
          expect.objectContaining({ type: "select", options: [{ label: "开心", value: "😀" }] }),
        );
      });
    });

    it("adds another empty choice row when Add choice is clicked", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
      await userEvent.selectOptions(screen.getByRole("combobox"), "select");

      await userEvent.click(screen.getByText(m.journal_prompt_option_add()));

      expect(screen.getAllByLabelText(m.journal_prompt_option_label())).toHaveLength(2);
    });

    it("blocks submission when a choice row added after a complete one is left blank", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
      await fillRequiredFields("mood");
      await userEvent.selectOptions(screen.getByRole("combobox"), "select");
      await userEvent.type(screen.getByLabelText(m.journal_prompt_option_label()), "Happy");
      await userEvent.type(screen.getByLabelText(m.journal_prompt_option_value()), "happy");
      await userEvent.click(screen.getByText(m.journal_prompt_option_add()));
      await submitForm();

      await waitFor(() => {
        expect(screen.getByText(m.journal_prompt_option_label_required())).toBeTruthy();
        expect(screen.getByText(m.journal_prompt_option_value_required())).toBeTruthy();
      });
      expect(screen.queryByText(m.journal_prompt_options_required())).toBeNull();
      expect(submit).not.toHaveBeenCalled();
    });
  });

  describe("date type", () => {
    it("shows a format field for the date type", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });

      await userEvent.selectOptions(screen.getByRole("combobox"), "date");

      expect(screen.getByText(m.journal_prompt_date_format_label())).toBeTruthy();
    });

    it("hides the format field for every other type", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });

      for (const type of ["text", "number", "toggle", "select"]) {
        await userEvent.selectOptions(screen.getByRole("combobox"), type);
        expect(screen.queryByText(m.journal_prompt_date_format_label())).toBeNull();
      }
    });

    it("submits the entered format", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
      await fillRequiredFields("visited");
      await userEvent.selectOptions(screen.getByRole("combobox"), "date");
      const formatInput = screen.getByDisplayValue("YYYY-MM-DD");
      await userEvent.clear(formatInput);
      await userEvent.type(formatInput, "DD/MM/YYYY");
      await submitForm();

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith(expect.objectContaining({ type: "date", format: "DD/MM/YYYY" }));
      });
    });
  });

  describe("frontmatter key autofill", () => {
    it("fills the frontmatter key from the variable for a new question", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });

      const [, variableInput] = textInputs();
      await userEvent.type(variableInput, "mood");

      expect((textInputs().at(-1) as HTMLInputElement).value).toBe("journal-mood");
    });

    it("leaves the key empty for a new long text question", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });

      await userEvent.selectOptions(screen.getByRole("combobox"), "longtext");
      await fillRequiredFields("challenge");

      expect((textInputs().at(-1) as HTMLInputElement).value).toBe("");
      await submitForm();
      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith(expect.objectContaining({ multiline: true, frontmatterKey: "" }));
      });
    });

    it("clears an auto-filled key on switching to long text and fills it again on switching back", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });

      await fillRequiredFields("challenge");
      expect((textInputs().at(-1) as HTMLInputElement).value).toBe("journal-challenge");

      await userEvent.selectOptions(screen.getByRole("combobox"), "longtext");
      expect((textInputs().at(-1) as HTMLInputElement).value).toBe("");

      await userEvent.selectOptions(screen.getByRole("combobox"), "text");
      expect((textInputs().at(-1) as HTMLInputElement).value).toBe("journal-challenge");
    });

    it("keeps a key typed by hand when switching to long text", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });

      await fillRequiredFields("challenge");
      const keyInput = textInputs().at(-1) as HTMLInputElement;
      await userEvent.clear(keyInput);
      await userEvent.type(keyInput, "challenge");
      await userEvent.selectOptions(screen.getByRole("combobox"), "longtext");

      expect((textInputs().at(-1) as HTMLInputElement).value).toBe("challenge");
    });

    it("stops auto-filling once the key has been edited by hand", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
      });
      harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });

      const [, variableInput] = textInputs();
      await userEvent.type(variableInput, "mood");
      const keyInput = textInputs().at(-1) as HTMLInputElement;
      await userEvent.clear(keyInput);
      await userEvent.type(keyInput, "custom-key");
      await userEvent.type(variableInput, "2");

      expect(keyInput.value).toBe("custom-key");
    });

    it("does not autofill the key when editing an existing question", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }, { prompts: [moodPrompt] }) } },
      });
      harness.renderModal(EditPromptModal, { props: { journalName: "daily", promptIndex: 0 } });

      const [, variableInput] = textInputs();
      await userEvent.type(variableInput, "2");

      expect((textInputs().at(-1) as HTMLInputElement).value).toBe(moodPrompt.frontmatterKey);
    });
  });

  describe("editing an existing question", () => {
    it("prefills the form from the existing prompt", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }, { prompts: [moodPrompt] }) } },
      });
      harness.renderModal(EditPromptModal, { props: { journalName: "daily", promptIndex: 0 } });

      const [question, variableInput] = textInputs();
      expect((question as HTMLInputElement).value).toBe("How do you feel?");
      expect((variableInput as HTMLInputElement).value).toBe("mood");
    });

    it("does not reject the prompt's own variable as a duplicate of itself", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: { journals: { daily: fixedJournal("daily", { type: "day" }, { prompts: [moodPrompt] }) } },
      });
      const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "daily", promptIndex: 0 } });

      await submitForm();

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith(expect.objectContaining({ variable: "mood" }));
      });
    });
  });

  describe("editing a notelet type's question", () => {
    const seed = {
      journals: {
        Work: fixedJournal(
          "Work",
          { type: "day" },
          {
            prompts: [
              {
                type: "text",
                variable: "mood",
                question: "Journal question?",
                frontmatterKey: "mood",
                required: false,
              },
            ],
            notelets: {
              nt_7f3a: buildNoteletType({
                id: "nt_7f3a" as TypeId,
                name: "Standup",
                counter: { enabled: true, frontmatterKey: "standup-index" },
                prompts: [
                  {
                    type: "text",
                    variable: "attendee",
                    question: "Who with?",
                    frontmatterKey: "with",
                    required: false,
                  },
                ],
              }),
            },
          },
        ),
      },
    };

    it("edits the type's question, not the journal's", async () => {
      const harness = await testContainer({ modules: [journalsCoreModule], data: seed });
      harness.renderModal(EditPromptModal, { props: { journalName: "Work", typeId: "nt_7f3a", promptIndex: 0 } });

      const [question] = textInputs();
      expect((question as HTMLInputElement).value).toBe("Who with?");
    });

    it("refuses a property the type's counter already uses", async () => {
      const harness = await testContainer({ modules: [journalsCoreModule], data: seed });
      const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "Work", typeId: "nt_7f3a" } });
      await fillRequiredFields("place");
      await userEvent.clear(textInputs().at(-1)!);
      await userEvent.type(textInputs().at(-1)!, "standup-index");
      await submitForm();

      await waitFor(() => {
        expect(screen.getByText(m.journal_prompt_property_duplicate({ name: "standup-index" }))).toBeTruthy();
      });
      expect(submit).not.toHaveBeenCalled();
    });

    it("refuses a property a journal routine uses, since clearing a period note deletes notelet keys", async () => {
      const harness = await testContainer({
        modules: [journalsCoreModule],
        data: {
          journals: {
            Work: { ...seed.journals.Work, routines: [moodRoutine] },
          },
        },
      });
      const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "Work", typeId: "nt_7f3a" } });
      await fillRequiredFields("feeling");
      await userEvent.clear(textInputs().at(-1)!);
      await userEvent.type(textInputs().at(-1)!, "mood");
      await submitForm();

      await waitFor(() => {
        expect(screen.getByText(m.journal_prompt_property_duplicate({ name: "mood" }))).toBeTruthy();
      });
      expect(submit).not.toHaveBeenCalled();
    });

    it("allows a property the journal's own question uses", async () => {
      const harness = await testContainer({ modules: [journalsCoreModule], data: seed });
      const { submit } = harness.renderModal(EditPromptModal, { props: { journalName: "Work", typeId: "nt_7f3a" } });
      await fillRequiredFields("feeling");
      await userEvent.clear(textInputs().at(-1)!);
      await userEvent.type(textInputs().at(-1)!, "mood");
      await submitForm();

      await waitFor(() => {
        expect(submit).toHaveBeenCalledWith(expect.objectContaining({ frontmatterKey: "mood" }));
      });
    });
  });

  it("recommends replacing an era-year y in the date format", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });
    harness.renderModal(EditPromptModal, { props: { journalName: "daily" } });
    await userEvent.selectOptions(screen.getByRole("combobox"), "date");
    const formatInput = screen.getByDisplayValue("YYYY-MM-DD");
    await userEvent.clear(formatInput);
    await userEvent.type(formatInput, "yyyy-MM-DD");

    await userEvent.click(screen.getByRole("link", { name: m.journal_edit_move_to_folder_apply_link() }));

    expect(await screen.findByDisplayValue("YYYY-MM-DD")).toBeTruthy();
    expect(screen.queryByText(m.journal_edit_era_year_recommendation())).toBeNull();
  });
});
