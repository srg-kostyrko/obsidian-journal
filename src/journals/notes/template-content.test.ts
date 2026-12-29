import { assert, beforeEach, describe, it, expect } from "vitest";

import { anchor, withoutEras } from "@/calendar/testing";
import type { VaultPath } from "@/infrastructure/host";
import { expectOk } from "@/infrastructure/result/testing";
import { TemplateContext } from "@/templates";
import { testContainer, type TestHarness } from "@/testing";

import { journalsCoreModule } from "../module";
import { customJournal, fixedJournal } from "../testing";

import { JournalDateFormatError } from "./errors";
import { TemplateContentService } from "./template-content";

import type { JournalMetadata } from "../types";

const meta: JournalMetadata = { journalName: "daily", anchor: anchor("2026-05-19") };

describe("TemplateContentService.renderFor", () => {
  it("resolves {{note_name}} in a template file path", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: { daily: fixedJournal("daily", { type: "day" }, { templates: ["Templates/{{note_name}}"] }) },
      },
    });
    harness.host.putFile("Templates/2026-05-19.md", "per-note template body");

    const result = await harness
      .resolve(TemplateContentService)
      .renderFor("daily", meta, "2026-05-19", "2026-05-19.md" as VaultPath);

    expectOk(result);
    expect(result.value).toBe("per-note template body");
  });

  it("falls through to the next template when the first existing one is empty", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: {
          daily: fixedJournal("daily", { type: "day" }, { templates: ["Templates/empty.md", "Templates/real.md"] }),
        },
      },
    });
    harness.host.putFile("Templates/empty.md", "");
    harness.host.putFile("Templates/real.md", "real body");

    const result = await harness
      .resolve(TemplateContentService)
      .renderFor("daily", meta, "2026-05-19", "2026-05-19.md" as VaultPath);

    expectOk(result);
    expect(result.value).toBe("real body");
  });

  it("resolves to empty string when no templates are configured", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });

    const result = await harness
      .resolve(TemplateContentService)
      .renderFor("daily", meta, "2026-05-19", "note.md" as VaultPath);

    expect(result.isOk() && result.value).toBe("");
  });

  it("renders the first existing template content through the engine", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: {
          daily: fixedJournal("daily", { type: "day" }, { templates: ["Templates/missing.md", "Templates/daily.md"] }),
        },
      },
    });
    harness.host.putFile("Templates/daily.md", "# {{date}}\n");

    const result = await harness
      .resolve(TemplateContentService)
      .renderFor("daily", meta, "2026-05-19", "note.md" as VaultPath);

    expect(result.isOk() && result.value).toBe("# 2026-05-19\n");
  });

  it("renders the template path itself through the engine before looking it up", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: {
          daily: fixedJournal("daily", { type: "day" }, { templates: ["Templates/{{date:YYYY}}/daily.md"] }),
        },
      },
    });
    harness.host.putFile("Templates/2026/daily.md", "body");

    const result = await harness
      .resolve(TemplateContentService)
      .renderFor("daily", meta, "2026-05-19", "note.md" as VaultPath);

    expect(result.isOk() && result.value).toBe("body");
  });

  it("returns empty string when none of the configured templates exist", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: { daily: fixedJournal("daily", { type: "day" }, { templates: ["Templates/missing.md"] }) },
      },
    });

    const result = await harness
      .resolve(TemplateContentService)
      .renderFor("daily", meta, "2026-05-19", "note.md" as VaultPath);

    expect(result.isOk() && result.value).toBe("");
  });

  it("keeps a multi-line answer inside the quote the template puts it in", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: {
          daily: fixedJournal(
            "daily",
            { type: "day" },
            {
              templates: ["Templates/daily.md"],
              prompts: [
                {
                  variable: "challenge",
                  question: "Challenge?",
                  type: "text",
                  multiline: true,
                  frontmatterKey: "",
                  required: false,
                },
              ],
            },
          ),
        },
      },
    });
    harness.host.putFile("Templates/daily.md", "> {{challenge}}");

    const result = await harness
      .resolve(TemplateContentService)
      .renderFor("daily", { ...meta, answers: { challenge: "one\ntwo" } }, "2026-05-19", "2026-05-19.md" as VaultPath);

    expectOk(result);
    expect(result.value).toBe("> one\n> two");
  });
});

describe("TemplateContentService.renderFor — note_name binding", () => {
  describe("a journal with one template file", () => {
    let harness: TestHarness;

    beforeEach(async () => {
      harness = await testContainer({
        modules: [journalsCoreModule],
        data: {
          journals: { daily: fixedJournal("daily", { type: "day" }, { templates: ["Templates/daily.md"] }) },
        },
      });
    });

    it("exposes note_name to template body matching the rendered basename", async () => {
      harness.host.putFile("Templates/daily.md", "{{note_name}}");

      const result = await harness
        .resolve(TemplateContentService)
        .renderFor("daily", meta, "2026-05-20", "note.md" as VaultPath);

      expectOk(result);
      expect(result.value).toBe("2026-05-20");
    });

    it("aliases title to note_name in template body", async () => {
      harness.host.putFile("Templates/daily.md", "{{title}}");

      const result = await harness
        .resolve(TemplateContentService)
        .renderFor("daily", meta, "my-note", "note.md" as VaultPath);

      expectOk(result);
      expect(result.value).toBe("my-note");
    });
  });

  it("does not expose note_name when resolving the templatePath itself", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: {
        journals: { daily: fixedJournal("daily", { type: "day" }, { templates: ["Templates/{{note_name}}.md"] }) },
      },
    });

    const result = await harness
      .resolve(TemplateContentService)
      .renderFor("daily", meta, "2026-05-20", "note.md" as VaultPath);

    expectOk(result);
    expect(result.value).toBe("");
  });
});

describe("TemplateContentService.renderFor — Templater", () => {
  describe("a journal with one template file", () => {
    let harness: TestHarness;

    beforeEach(async () => {
      harness = await testContainer({
        modules: [journalsCoreModule],
        data: {
          journals: { daily: fixedJournal("daily", { type: "day" }, { templates: ["Templates/daily.md"] }) },
        },
      });
    });

    it("passes engine-rendered content through Templater", async () => {
      harness.host.putFile("Templates/daily.md", "# {{date}}");
      harness.templater.setTransform((content) => `${content} [templated]`);

      const result = await harness
        .resolve(TemplateContentService)
        .renderFor("daily", meta, "2026-05-19", "2026-05-19.md" as VaultPath);

      expectOk(result);
      expect(result.value).toBe("# 2026-05-19 [templated]");
    });

    // Templater reads a `tp.file.include` sub-template off disk, past the engine pass that
    // rendered the parent. The renderer handed down carries the parent's own bindings, so the
    // sub-template resolves the journal's date rather than the template file's own name.
    it("hands Templater a renderer that resolves the note's variables in included content", async () => {
      harness.host.putFile("Templates/daily.md", "body");
      harness.templater.setTransform(
        async (content, renderNested) => `${content} ${(await renderNested?.("sub {{date}}")) ?? "no renderer"}`,
      );

      const result = await harness
        .resolve(TemplateContentService)
        .renderFor("daily", meta, "2026-05-19", "2026-05-19.md" as VaultPath);

      expectOk(result);
      expect(result.value).toBe("body sub 2026-05-19");
    });

    it("fails with the journal's format error when an included sub-template cannot render", async () => {
      harness.host.putFile("Templates/daily.md", "body");
      harness.templater.setTransform(
        async (content, renderNested) => `${content} ${await renderNested?.("{{date:YYYYy}}")}`,
      );

      const result = await withoutEras(() =>
        harness.resolve(TemplateContentService).renderFor("daily", meta, "2026-05-19", "2026-05-19.md" as VaultPath),
      );

      assert(result.isErr() && result.error instanceof JournalDateFormatError, "expected JournalDateFormatError");
      expect(result.error.journalName).toBe("daily");
      expect(result.error.pattern).toBe("YYYYy");
    });

    it("passes the winning template path and target path to Templater", async () => {
      harness.host.putFile("Templates/daily.md", "body");

      await harness
        .resolve(TemplateContentService)
        .renderFor("daily", meta, "2026-05-19", "2026-05-19.md" as VaultPath);

      expect(harness.templater.applyCalls).toEqual([
        { templatePath: "Templates/daily.md", targetPath: "2026-05-19.md", content: "body" },
      ]);
    });
  });

  it("does not invoke Templater when no templates are configured", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }) } },
    });

    await harness.resolve(TemplateContentService).renderFor("daily", meta, "2026-05-19", "2026-05-19.md" as VaultPath);

    expect(harness.templater.applyCalls).toEqual([]);
  });
});

describe("renderTemplates", () => {
  it("renders the first template that has content", async () => {
    const harness = await testContainer({ modules: [journalsCoreModule] });
    harness.host.putFile("Templates/Empty.md", "");
    harness.host.putFile("Templates/Standup.md", "# {{note_name}}");
    const content = harness.resolve(TemplateContentService);
    const context = TemplateContext.empty().string("note_name", "Standup 1");

    const rendered = await content.renderTemplates(
      "meetings",
      ["Templates/Empty", "Templates/Standup"],
      context,
      "Meetings/Standup 1.md" as VaultPath,
    );

    expectOk(rendered);
    expect(rendered.value).toBe("# Standup 1");
  });

  it("renders nothing when no template matches", async () => {
    const harness = await testContainer({ modules: [journalsCoreModule] });
    const content = harness.resolve(TemplateContentService);
    const context = TemplateContext.empty();

    const rendered = await content.renderTemplates("meetings", ["Templates/Gone"], context, "x.md" as VaultPath);

    expectOk(rendered);
    expect(rendered.value).toBe("");
  });
});

async function renderWithPools(
  template: string,
  pools: Record<string, string>,
  journal = fixedJournal("daily", { type: "day" }),
  date = "2026-02-01",
): Promise<string> {
  const harness = await testContainer({
    modules: [journalsCoreModule],
    data: { journals: { [journal.name]: { ...journal, templates: ["Templates/t.md"] } } },
  });
  harness.host.putFile("Templates/t.md", template);
  for (const [path, content] of Object.entries(pools)) harness.host.putFile(path, content);
  // The fake never evaluates `<% %>`, so an include is staged as a nested render of the named note.
  harness.templater.setTransform(async (content, renderNested) => {
    const name = /<% include (.*) %>/.exec(content)?.[1];
    const nested = name === undefined ? undefined : pools[`${name}.md`];
    const included = nested === undefined ? "" : ((await renderNested?.(nested)) ?? "");
    return nested === undefined ? content : content.replace(/<%.*%>/, () => included);
  });

  const result = await harness
    .resolve(TemplateContentService)
    .renderFor(journal.name, { journalName: journal.name, anchor: anchor(date) }, "note", "note.md" as VaultPath);

  expectOk(result);
  return result.value;
}

describe("TemplateContentService — pool lines", () => {
  const numbered = Array.from({ length: 366 }, (_, index) => `- line ${index + 1}`).join("\n");

  it("writes the pool line for the note's position in the year", async () => {
    expect(await renderWithPools("## {{line_of_year(Prompts/Evening)}}\n", { "Prompts/Evening.md": numbered })).toBe(
      "## line 32\n",
    );
  });

  it("counts a weekly note by its week", async () => {
    const weekly = fixedJournal("weekly", { type: "week" });
    expect(await renderWithPools("{{line_of_year(P)}}", { "P.md": numbered }, weekly, "2026-12-28")).toBe("line 53");
  });

  it("counts a custom interval by its start date", async () => {
    const sprint = customJournal("sprint", "week", 2, "2026-03-01");
    expect(await renderWithPools("{{line_of_year(P)}}", { "P.md": numbered }, sprint, "2026-03-01")).toBe("line 60");
  });

  it("writes a line from the pool for a random pick", async () => {
    expect(["a", "b"]).toContain(await renderWithPools("{{random_line(P.md)}}", { "P.md": "a\nb" }));
  });

  it("draws every line before repeating one, however the pool is spelled", async () => {
    const drawn = await renderWithPools(
      "{{random_line(P)}} {{random_line(P.md)}} {{random_line(P)}} {{random_line(P)}}",
      {
        "P.md": "a\nb\nc",
      },
    );
    const picks = drawn.split(" ");
    expect(new Set(picks.slice(0, 3))).toEqual(new Set(["a", "b", "c"]));
    expect(["a", "b", "c"]).toContain(picks[3]);
  });

  it("fills in the variables of the picked line", async () => {
    expect(
      await renderWithPools("{{line_of_year(P)}}", { "P.md": "What made {{date:YYYY}} different, {{title}}?" }),
    ).toBe("What made 2026 different, note?");
  });

  it("leaves a pool variable inside a pool line as written", async () => {
    expect(await renderWithPools("{{random_line(P)}}", { "P.md": "again {{random_line(P)}}" })).toBe(
      "again {{random_line(P)}}",
    );
  });

  it("writes a line as it is when its date format cannot be rendered", async () => {
    expect(await withoutEras(() => renderWithPools("{{random_line(P)}}", { "P.md": "In {{date:YYYYy}}?" }))).toBe(
      "In {{date:YYYYy}}?",
    );
  });

  it("quotes a line written into a property", async () => {
    expect(await renderWithPools("---\nquestion: {{line_of_year(P)}}\n---\n", { "P.md": "Today: how was it?" })).toBe(
      '---\nquestion: "Today: how was it?"\n---\n',
    );
  });

  it("picks lines in an included sub-template, without repeating the template's own", async () => {
    const drawn = await renderWithPools("{{random_line(P)}} <% include Sub %>", {
      "P.md": "a\nb",
      "Sub.md": "{{random_line(P)}}",
    });
    expect(new Set(drawn.split(" "))).toEqual(new Set(["a", "b"]));
  });

  it("reads a pool only an included sub-template names", async () => {
    expect(await renderWithPools("<% include Sub %>", { "P.md": "pooled", "Sub.md": "{{random_line(P)}}" })).toBe(
      "pooled",
    );
  });

  it.each([
    ["the pool is missing", "{{random_line(Gone)}} {{line_of_year(Gone)}}"],
    ["the pool has no lines", "{{random_line(Empty)}} {{line_of_year(Empty)}}"],
    ["no pool is named", "{{random_line()}} {{line_of_year()}}"],
    ["the date is shifted", "{{random_line(P)+1d}} {{line_of_year(P)+1d}}"],
    ["a format is given", "{{random_line(P):YYYY}} {{line_of_year(P):YYYY}}"],
  ])("leaves the variable as written when %s", async (_case, template) => {
    expect(await renderWithPools(template, { "P.md": "a", "Empty.md": "# Only a heading\n" })).toBe(template);
  });

  it("does not pick lines for a template's path", async () => {
    const harness = await testContainer({
      modules: [journalsCoreModule],
      data: { journals: { daily: fixedJournal("daily", { type: "day" }, { templates: ["{{random_line(P)}}"] }) } },
    });
    harness.host.putFile("P.md", "T");
    harness.host.putFile("T.md", "body");

    const result = await harness
      .resolve(TemplateContentService)
      .renderFor("daily", meta, "2026-05-19", "2026-05-19.md" as VaultPath);

    expectOk(result);
    expect(result.value).toBe("");
  });
});
