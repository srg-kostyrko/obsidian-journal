# i18n glossary

Translations are **hand-authored**. There is no machine-translation step: the
`translate:i18n` script and its `fix-i18n-variant-keys.mjs` fixup were removed once it
became clear what the pipeline actually cost.

`@inlang/cli machine translate` had no glossary option. It saw one message string at a
time with no domain context, so it re-rendered the plugin's nouns however it liked on
every run, and it could not be told not to. What it shipped, in production, in every
locale:

| en             | what shipped                                                              |
| -------------- | ------------------------------------------------------------------------- |
| Logging        | uk "Лісозаготівля", ko "벌채 반출", es "Explotación florestal" — forestry |
| Period buttons | ja "生理用ボタン" (menstrual products), fr "Boutons de ponctuation"       |
| Condition      | pt "Doença" (disease), uk "Хвороба" (illness)                             |
| A property     | ru "Объект недвижимости", ja 不動産, zh 房产 — real estate                |
| Keep notes     | _take notes_ — in all ten locales                                         |
| Run            | _to run on foot_ — in all ten locales                                     |
| Place journal  | uk "Журнал місць" (journal of places), fr "Journal de bord" (logbook)     |
| Startup        | zh "创业公司" (a startup company), uk "Стартап"                           |

These were not edge cases; they were the default output for any word with a second
sense. Fixing them by hand and re-running the pipeline would have reintroduced them, so
the pipeline is gone.

What is banned is the **context-free** pipeline, not every non-native translator. The
failures above all trace to one string at a time with no domain context; a translator —
person or agent — that reads this file, reuses the canonical terms, and matches the
register of the neighbouring keys is working with exactly the context the pipeline
lacked. Say which kind of pass a locale has had under "Coverage" below, and never
re-run a bulk translator over the corpus.

`npm run check:i18n` (`scripts/check-i18n-glossary.mjs`) runs in CI and enforces
everything below. Adding a locale or a new domain noun means extending it there.

## Canonical terms

| en              | de               | es            | fr            | it           | ja               | ko         | pt               | ru            | uk             | zh          |
| --------------- | ---------------- | ------------- | ------------- | ------------ | ---------------- | ---------- | ---------------- | ------------- | -------------- | ----------- |
| **journal**     | Journal          | diario        | journal       | diario       | ジャーナル       | 저널       | diário           | журнал        | журнал         | 日记        |
| **note**        | Notiz            | nota          | note          | nota         | ノート           | 노트       | nota             | заметка       | нотатка        | 笔记        |
| **shelf**       | Regal            | estante       | étagère       | scaffale     | 棚               | 선반       | prateleira       | полка         | полиця         | 书架        |
| **view**        | Ansicht          | vista         | vue           | vista        | ビュー           | 뷰         | visualização     | представление | представлення  | 视图        |
| **decoration**  | Dekoration       | decoración    | décoration    | decorazione  | 装飾             | 장식       | decoração        | оформление    | оформлення     | 装饰        |
| **vault**       | Vault            | bóveda        | coffre-fort   | vault        | 保管庫           | 보관함     | cofre            | хранилище     | сховище        | 库          |
| **frontmatter** | Frontmatter      | Frontmatter   | Frontmatter   | Frontmatter  | フロントマター   | 프런트매터 | Frontmatter      | Frontmatter   | Фронтматер     | Frontmatter |
| **property**    | Eigenschaft      | propiedad     | propriété     | proprietà    | プロパティ       | 속성       | propriedade      | свойство      | властивість    | 属性        |
| **condition**   | Bedingung        | condición     | condition     | condizione   | 条件             | 조건       | condição         | условие       | умова          | 条件        |
| **log** (noun)  | Protokoll        | registro      | log           | log          | ログ             | 로그       | log              | лог           | лог            | 日志        |
| **bold**        | Fett             | negrita       | gras          | grassetto    | 太字             | 굵게       | negrito          | жирный        | жирний         | 粗体        |
| **line**        | Zeile            | línea         | ligne         | riga         | 行               | 행         | linha            | строка        | рядок          | 行          |
| **segment**     | Segment          | segmento      | segment       | segmento     | セグメント       | 세그먼트   | segmento         | сегмент       | сегмент        | 段          |
| **snapshot**    | Snapshot         | instantánea   | instantané    | istantanea   | スナップショット | 스냅샷     | instantâneo      | снимок        | знімок         | 快照        |
| **maintenance** | Wartung          | mantenimiento | maintenance   | manutenzione | メンテナンス     | 유지관리   | manutenção       | обслуживание  | обслуговування | 维护        |
| **word**        | Wort             | palabra       | mot           | parola       | 単語             | 단어       | palavra          | слово         | слово          | 单词        |
| **character**   | Zeichen          | carácter      | caractère     | carattere    | 文字             | 문자       | caractere        | символ        | символ         | 字符        |
| **prompt**      | Frage            | pregunta      | question      | domanda      | 質問             | 질문       | pergunta         | вопрос        | запитання      | 问题        |
| **answer**      | Antwort          | respuesta     | réponse       | risposta     | 回答             | 답변       | resposta         | ответ         | відповідь      | 回答        |
| **notelet**     | Kurznotiz        | nota breve    | note brève    | nota breve   | サブノート       | 서브노트   | nota breve       | подзаметка    | піднотатка     | 子笔记      |
| **pin** (a tab) | anheften         | fijar         | épingler      | appuntare    | ピン留め         | 고정       | fixar            | закрепить     | закріпити      | 锁定        |
| **task**        | Aufgabe          | tarea         | tâche         | attività     | タスク           | 작업       | tarefa           | задача        | завдання       | 任务        |
| **status**      | Status           | estado        | état          | stato        | ステータス       | 상태       | estado           | статус        | статус         | 状态        |
| **checkbox**    | Kontrollkästchen | casilla       | case à cocher | casella      | チェックボックス | 체크박스   | caixa de seleção | чекбокс       | чекбокс        | 复选框      |
| **tag**         | Tag              | etiqueta      | étiquette     | tag          | タグ             | 태그       | tag              | тег           | тег            | 标签        |
| **routine**     | Routine          | rutina        | routine       | routine      | ルーティン       | 루틴       | rotina           | трекер        | трекер         | 追踪项      |
| **goal**        | Ziel             | objetivo      | objectif      | obiettivo    | 目標             | 목표       | meta             | цель          | ціль           | 目标        |

Grammatical gender, where it decides agreement: `Journal` n. / `Notiz` f. / `Regal` n.
(de) · `diario` m. / `nota` f. / `estante` m. (es) · `journal` m. / `note` f. /
`étagère` f. (fr) · `diario` m. / `nota` f. / `scaffale` m. (it) · `diário` m. /
`nota` f. / `prateleira` f. (pt) · `журнал` m. / `заметка` f. / `полка` f. (ru) ·
`журнал` m. / `нотатка` f. / `полиця` f. / `представлення` n. / `оформлення` n. (uk).
`Routine` f. (de) · `rutina` f. (es) · `routine` f. (fr, it) · `rotina` f. (pt) ·
`трекер` m. (ru, uk).

## Notes on the picks

- **ja/ko `note`.** Both locales had a near-even split with メモ / 메모 ("memo",
  "sticky note"). ノート / 노트 is what Obsidian's own ja/ko UI calls a vault note.
- **zh `journal`.** The corpus was a three-way split between 日志 (a software log),
  期刊 (a periodical) and 日记. 日记 is the diary sense the plugin actually means.
  **日志 is still correct for the logging feature** — the checker allows it under
  `logging_*` keys and nowhere else.
- **pt `journal`.** Twenty strings said `periódico` (a periodical). The original
  checker banned `revista|jornal` but not this, so it passed CI for months.
- **ru/uk `note`.** Both locales carried a second wrong word alongside the musical
  one: `примечание` / `примітка`, a footnote or annotation rather than a vault note.
  It read plausibly enough to survive several passes, so both stems are banned
  outright — no key legitimately means "footnote".
- **uk `view`.** Four words were in play for one object: `подання` (10 strings),
  `перегляд` (5), `вигляд` (4) and `представлення` (1) — the dashboard, the add button
  and the delete modal each named it differently. `представлення` is now canonical.
  `перегляд` stays correct for the _act_ of viewing (`попередній перегляд` = preview),
  and `виглядає` ("looks like") is not the noun, so the ban uses a Unicode word edge.
- **uk `log`.** "Logs" cannot be `журнали` here: that is the plugin's own core noun, so
  `logging_dump_succeeded` read "Journals written to {path}". `лог` is used instead, and
  the checker bans `журнал` **only** under `logging_*` keys. Same rule for ru.
- **`bold`.** Not a domain noun, but it failed the same way: eight of ten locales read
  it as the courage adjective rather than the typographic weight (de "Deutlich", es
  "Atrevido", fr "Audacieux", pt "Audacioso", ru "Смелый", ja 大胆な, ko 용감한, zh
  大胆的). It is in the table because the nav-row style control labels the button with
  a bare `B` glyph, so this string is the only name the control has.
- **`line` / `segment`.** New with the nav-block reshape: a **line** is the horizontal
  group (`block_lines_*`, `interval_block_section_title`), a **segment** is the styled,
  linked unit within it (`block_lines_add_segment`, `nav_block_segment_*`). English
  settled on "line" over "row" for the container noun (see `CLAUDE.md`'s UI-conventions
  section for the reasoning). Most locales' existing wording for these keys was already
  the standard word for "a line of text" (de `Zeile`, fr `ligne`, pt `linha`, it `riga`,
  ru `строка`, uk `рядок`, ja/zh 行), so only the key names needed to move off `block_rows_*`.
  **es was a real gap**: `fila` means a row of chairs or a queue, not a line of text —
  corrected to `línea`. **ko `행`** is left as-is but unverified: it is the standard word
  for a spreadsheet/table row, and Korean has a separate, more colloquial word for "a line
  of text" (`줄`); this pairing needs a native check the way uk got one. The `nav-row` CSS
  class stays as a legacy styling hook and is intentionally not part of this pair.
- **`prompt`.** New with creation prompts (a `Prompt` is a question the plugin asks
  before creating a note). The second sense the term risks is the command-line/OS input
  prompt (de `Eingabeaufforderung`, the literal Windows term) and the unrelated adjective
  "prompt" meaning quick. Neither reading is what a `Prompt` is, and the feature's own
  English copy never says "prompt" to the user — it says "question" (`journal_prompt_answer_reserved`'s
  "reserved for an unanswered question"). Every locale renders the term the same way:
  as its plain word for "question", which is exactly what the object is and sidesteps
  both wrong senses entirely.
- **`answer`.** The response entered for a prompt. The second sense to avoid is a
  quiz/exam "correct answer" (zh 答案, ja/ko share the same risk) rather than a form
  response — 回答/답변 are the words Japanese and Korean forms and surveys use for "a
  reply to a question" and carry no correctness connotation.
- **`notelet`.** A coined English diminutive: a note the plugin owns that hangs off a
  journal's period rather than being the period's note. The second sense to avoid is a
  physical notelet (a small folded greeting card), which is the dictionary's primary
  meaning and what a context-free translator reaches for. Every locale renders it as a
  qualified form of its canonical `note` term rather than as that object. **These eleven
  picks are unverified** and want a native check the way `ko 행` does — de `Kurznotiz` is
  an established word and ja/ko `サブノート` / `서브노트` follow Obsidian's own katakana
  register, but the Romance locales' `nota breve` and the Slavic `подзаметка` /
  `піднотатка` are constructions, not idiom.
- **`pin`.** Pinning a tab so it is not navigated away. The words are Obsidian's own, from
  `interface.menu.pin` in its bundled `i18n/*.txt` (1.13.7), so the setting reads like the tab
  menu it acts on. Two locales have a plausible second word that is wrong here: zh 固定 and
  it `fissare` both mean "to fix", and both are already correct elsewhere for "fixed interval"
  — so the checker bans them under pin keys only. ja uses the verb form ピン留め where the menu
  says ピン.
- **es/pt `quarter`.** `cuarto` / `quarto` is banned because it reads as a quarter of a
  year where the plugin means `trimestre`. The same word is also the ordinal "fourth",
  which the date condition's "4th Thursday" needs, so the checker allows it under
  `decoration_condition_date_describe_weekday_of_month` only.
- **`routine`.** A value the user records about a period by choice — a mood rating, a
  done/missed check, a number. Two wrong senses are in reach: the programming subroutine, and
  routine as **drudgery**. The European locales, ja and ko keep their own word for routine,
  which carries the "regular practice" sense in everyday use (ja ルーティン, as in
  モーニングルーティン; ko 루틴 likewise), and the checker bans each locale's subroutine word
  (ja ルーチン is that one). **ru/uk** `рутина` is the drudgery sense first, so both use
  `трекер`, the word their mood and habit apps use for a thing you keep track of (трекер
  настрою, трекер звичок), and `рутин` is banned outright. **zh** has no neutral calque:
  例程 is the programming routine and 例行公事 / 例行事项 read as perfunctory chores (Google
  Home's 例行程序 names a sequence of device actions, the other wrong sense), so it uses
  追踪项, "tracked item", from the 心情追踪 / 习惯追踪 vocabulary, and bans `例行`. The habit
  word (`звичка` / `привычка` / 习惯) is kept free on purpose: the habit layer is a kind of
  routine, and naming routines "habits" would leave it no word. The English word stays
  **routine** rather than tracker, which reads in Obsidian as the `obsidian-tracker` plugin.
  All eleven picks are agent choices, not native-verified.
- **`skipped` and `missed`** (a check routine's values). Skipped is a day excused on purpose;
  missed is a day the thing was not done. A locale must not use one word for both: es, it, ru
  and uk say "not done" for missed (No hecho, Non fatto, Не сделано, Не зроблено), because
  their natural word for skipped had been taken by it. Agent choices, not native-verified.
- **`goal`** (what a check routine's expectation asks of one week or month, or the value a number
  routine aims for). A target the user set, never the goal scored in a match, which rules out
  de Tor, es/pt gol and ko 골. It is **met** or **partly met**, and no locale says failed or missed for a goal: a
  period short of it is described by its count. Agent choices, not native-verified.

## Literal tokens

Some messages quote syntax the user types verbatim. Translating it yields copy that
reads perfectly and instructs the reader to type something the parser rejects — the
failure mode the term table cannot see, because every word in it is correctly
translated. The checker asserts these survive:

- `variable_modifications_unit_*` — the shift tokens `d h m q w y`. ru shipped
  `д — дней`, `ч — часов`, `в — недель`; a reader following it typed `+1д` and got
  nothing. Each message must **start** with its Latin token character.
- `journal_edit_code_block_home_option_show` — the values `day week month quarter year
custom`. Nine of ten locales translated them, and one rendered `custom` as
  "settings". Only ko got it right.
- `journal_edit_code_block_home_option_scale` — the key `scale:`.
- `journal_edit_code_block_timeline_option_mode` / `_weeks` — `week month quarter
calendar` and `default left right none`.
- `code_blocks_home_empty` — the block options `show` and `shelf`.
- `variable_modifications_boundary_unit` — the units inside `<startOf=…>` / `<endOf=…>`.
  This is the "Supported units" list in the date-modifications modal, so each row **is**
  the token. Nine of ten locales had translated them, which documented `<startOf=Jahr>`
  and `<startOf=년도>`. Only ko had it right, and only because its reviewer noticed the
  class the other eight missed. Asserted per match key via `containsSelectorValue`.
- `journal_edit_variable_current_date_description`, `_current_time_description`,
  `_time_description`, `view_block_markdown_template_variables_intro` — the moment.js
  format tokens `YYYY-MM-DD` and `HH:mm`. de shipped `JJJJ-MM-TT`, uk `РРРР-ММ-ДД` and
  `ГГ:хх`, and es/fr/it/pt each their own; copying one into a format field puts a literal
  `JJJJ` in the filename.
- `templater_support_option_trigger_off` / `_on` — Templater's own setting names,
  `Trigger Templater on new file creation` and `Enable Folder Templates`. Templater ships
  no localization, so its UI is English in every Obsidian language: a translated name
  points at a control that does not exist. The generalization is that any string telling
  the user to find something in **another** application's UI must quote that control in
  the language that application actually displays.

## Mechanical checks

- **HTML entities.** `decoration_string_op_label` shipped `&lt;=`, `&gt;`, `&gt;=` in
  all ten locales, rendered literally in the UI. Nothing may contain an entity.
- **Padded placeholders.** The CLI wrote `"{name} ."` and `( {current} )`. Roughly
  fifteen per locale. The rule matches `[ \t]` only, which is what makes French legal:
  `fr` puts **U+202F** (narrow no-break space) inside `« … »` and before `;` `:` `?` `!`,
  so `« {name} »` passes with U+202F and fails with an ordinary space. Copy the spacing
  from an existing `fr` string rather than typing the guillemets fresh.
- **Whitespace in match keys.** Paraglide splits composite keys on `,` without
  trimming, so `side=start, day=1` leaks a leading space into the generated input name
  and breaks the types. This is what `fix-i18n-variant-keys.mjs` used to repair after
  each MT run; it is now asserted instead.

## Rules that match nothing

A banned-term rule is only as good as its regex, and a regex that never fires looks
exactly like a rule that is working. Two shipped that way:

- **es `logging`** banned `/forestal/i`. The string that actually shipped — and that the
  table at the top of this file cites — was `Explotación florestal`. `/forestal/` does not
  match `florestal`, so the rule protected nothing from the day it was written, while the
  exact string it was authored for sat in the corpus.
- **de `journal`** banned `/Tagebuch/i`, which never matches the umlauted plural
  `Tagebüchern`. That form was live in two strings and passed CI for months.

Both are the same failure the Cyrillic `\b` comment guards against: a pattern that reads
as protective and tests nothing. When adding a rule, **check it against the string that
motivated it** before landing, and prefer a stem (`/Tageb(u|ü)ch/`, `/fl?orestal/`) over
a single surface form. Four howlers named in the table above had no guarding rule at all
until this pass — es `florestal`, uk `Хвороба`, uk `Стартап`, fr `Journal de bord`.

## Plural categories

The base locale only needs `count=1` / `count=*`, and every locale inherited that shape
— so Ukrainian rendered "5 журнали" and "2 нотатки пропущено", both wrong.

A locale may declare **its own** selectors; paraglide compiles each locale's message to
its own function, so this does not affect the others. Ukrainian uses `Intl.PluralRules`
categories:

```json
{
  "declarations": ["input count", "local countPlural = count: plural"],
  "selectors": ["countPlural"],
  "match": {
    "countPlural=one": "{count} журнал",
    "countPlural=few": "{count} журнали",
    "countPlural=many": "{count} журналів",
    "countPlural=*": "{count} журналу"
  }
}
```

Exact-value matches still win over categories when both are present, so
`journal_delete_connected_count` keeps a `count=0` row ahead of its plural rows.
Paraglide compiles variants to sequential `if` returns in declaration order and the
catch-all emits an unconditional `return`, so **every exact row must be declared before
the category rows and every all-`*` row must be last** — a misplaced `countPlural=*`
silently swallows every branch below it.

**ru** is now converted the same way, including `relative_date_ago` / `_from_now` and
`journal_write` (`durationPlural`). **fr** is converted too, for a different reason: it is
a `one`/`other` locale, but CLDR puts **0 in `one`** (`i = 0,1`), which the inherited
`count=1` / `count=*` shape cannot express — it rendered "0 journaux".

The `one`/`other` locales (de, es, it, pt) keep the inherited shape, which is correct for
them; es/it/de/pt treat 0 as plural. ja, ko and zh have no plural inflection and keep a
single form, but they need a **counter/measure word** the English shape does not imply:
`개` (ko), `件` (ja), `个 / 条 / 项` (zh). `journal_add_modal_every_unit` crosses `unit` ×
count, so a locale needing case marking on the unit must carry it there.

## What the checker does not catch

It bans wrong _terms_ and asserts _literals_; it cannot see wrong _grammar_. Known
classes still in the corpus, all from the same context-free-MT root cause:

- **Homonym picked from the wrong domain.** Every non-domain UI noun is exposed the
  same way the domain nouns were, and the table cannot grow to cover all of them.
  Sweeps have fixed `border` read as a national frontier, `property` as assets, `label`
  as a trademark, `icon` as a religious icon, `offset` as the verb "to compensate",
  `weekday` as a workday, `background` as a backstory, `divider` as a mathematical
  divisor, `spacer` as a mechanical strut, `solid` as hard matter, and `bottom` as the
  bottom of a vessel. Nothing prevents the next one.
- **Part-of-speech misparse.** `bulk_add_filter_combinator_label` is the imperative
  "Filter notes", and seven of ten locales rendered it as the noun phrase "notes about
  filters". `command_type_label` turned ten of its variants into past passives
  ("_was opened_ the same day next week") in uk. Fixed where found.
- **Register drift inside a single match block.** `decoration_condition_type_label`
  mixed imperative and polite-plural forms across variants in uk; `command_type_label`
  mixed infinitive, imperative and **past passive** ("_was opened_ the same day next
  week") in most locales. Every locale now commits to one form per string kind — buttons,
  commands and options in one, descriptions and errors in another — but which form is
  correct is a per-language convention, not a rule this file can impose.
- **Ambiguous English source.** A subset of these are not translation defects at all.
  Three independent locales rendered `block_lines_decorate_whole_label` ("Decorate whole
  block") as a _city block_; two read `view_toolbar_period_buttons_config` ("Show week")
  as a noun phrase about a theatrical show; `journal_delete_mode_option` ("Clear") was
  read as the adjective in three. Bare English UI shorthand carries no part-of-speech
  marking, so a translator gets a coin flip. `journal_edit_anchor_description` ("This date
  is used to connect some number to it for further calculations") is vague enough that
  several locales elaborated it into something the setting does not do. These will keep
  breaking on every locale added, whoever translates them — the durable fix is on the
  `en.json` side, not the locale side.
- **Period nouns spliced in as `{unit}`.** A message like "Previous {unit}" survives
  translation unchanged and then renders the raw enum ("Vorherige week"), and even once
  translated the adjective cannot agree with the noun it precedes. Period and level
  nouns therefore never travel as a parameter: the message takes the period as a
  _selector_ and each variant spells the whole phrase, the way `relative_date_this` and
  `view_toolbar_button_default_tooltip_prev_unit` do. Where two dropdowns are read as
  one phrase, the adjective-only message selects on the neighboring unit too
  (`view_toolbar_button_config_direction_option`), a no-op `unit=*` pair in locales
  without gender agreement.

## Coverage

All eleven locales are complete at **1181/1181**. Every locale has had a line-by-line pass
over every key against `en.json`, and the `decoration_breakdown_*`, `decoration_badge_*`
and week-reanchor keys are translated everywhere.

Be precise about what that pass was, because "reviewed" overstates it for nine of them:

- The `journal_prompt_convert_*` keys were translated by an agent working from this file and from
  each locale's `journal_prompt_*` and `journal_routine_*` wording. Not native-verified. Worth a
  native eye: the word for a scale's **point** in a sentence of its own, where ja takes 段階.
- `command_view_shelf_needs_open_view` was translated by an agent working from this file,
  modelled on `command_open_needs_active_note` — the same speech act, so each locale reuses
  its own rendering of "open X first" and appends the canonical shelf term. Not
  native-verified. Worth a native eye: whether the purpose clause reads naturally after an
  imperative in de, it and ko, and whether ko's `을(를)` particle form is acceptable in UI
  copy where the preceding token is a variable.
- The four `command_notelet_*label*` keys were translated by an agent working from this
  file and from each locale's own `command_type_label` matrix, which they parallel: the
  period phrases are that locale's existing ones, re-framed from "open the note" to
  "create for the period". Not native-verified. Worth a native eye: whether the frame
  reads as an action in the CJK locales, which carry the `notelet` noun in every variant
  where the European locales leave it implicit.
- The eight `note_creation_devices_*`, `journal_edit_auto_create_*_only` and
  `startup_weekday_journal_label` keys were translated by an agent working from this file
  and from each locale's existing `startup_*` and `journal_edit_auto_create_*` wording,
  which they sit beside and must agree with: the two `_only` hints name the
  `note_creation_devices_title` setting, so each locale repeats its own rendering of that
  title verbatim. Not native-verified. Worth a native eye: the word each locale picks for
  a **desktop** and a **mobile** device — the Romance and Slavic locales say "computer"
  and "mobile device" rather than transliterating, while de/it/ja/ko/zh keep Obsidian's own
  Desktop/Mobile pair — and whether that matches what each language's Obsidian UI says.
- The four `nav_block_section_adjacent_{all,desktop,mobile,none}` keys reuse each locale's
  `note_creation_devices_*` wording verbatim for the three device choices, so the two
  device-scoped settings name the devices alike; `none` is that locale's "Never" from
  `journal_edit_end_kind`, except ja, ko and zh, whose "never" there reads as "no end" and
  which say "don't show" instead. Not native-verified.
- The 43 `tasks_*` keys — the provider list and its status-map and rule-editor modals, the
  journal's collapsible section and its own rule modal, and the condition/status vocabulary —
  were translated by a different agent per task, each working from this file with no view of
  the others, then swept for cross-task drift in the same pass that added the **tag** row above
  (it was missing despite being a new canonical term). `type=has-open-task` and
  `type=all-tasks-completed` already carried each locale's **task** noun and `type=tag`/
  `decoration_condition_tag_value_label` already carried **tag**, so the new keys reuse both
  rather than picking a second term, and `decoration_modal_add_condition` is repeated verbatim
  for "Add condition". Not native-verified. Two drift fixes came out of the sweep: **fr** had
  dropped the canonical **checkbox** noun (`case à cocher`) in six strings in favor of the
  adjectival `à cocher`, now restored so the term is visible wherever the concept is named
  rather than only implied; and **ko** used two different words for "under" (`하위` in the
  condition's own dropdown label, `아래` in the sentence describing it) — now both say `하위`.
  **ru** and **uk** need no further `запис-` workaround here: the per-status "Write symbol for
  …" row this bullet used to describe is gone with the redesign, and the surviving written-back
  label and tooltip are already verb forms (`Записывается`/`Записать`, `Записується`/
  `Записати`), never the banned noun. Worth a native eye: whether the compose modal's quoted
  option names (Inherit/Narrow/Replace) read naturally in each locale's own quoting convention —
  ko's choice of the 「」 corner brackets there has no other precedent in the corpus to check it
  against — and whether fr's `case à cocher` insertions read as naturally as the adjectival
  phrasing they replaced.
- Two more `tasks_journal_summary_*_empty` keys were added by the whole-branch review's fix
  wave, for the narrow/replace-with-no-conditions case `describeJournalRule` previously
  mis-described as carrying the rule's conditions through unchanged. Translated by an agent
  working from this file, reusing each locale's own `tasks_journal_summary_narrow`/`_replace`
  phrasing for "the vault-wide rule" and `tasks_rule_summary_any`'s phrasing for "every checkbox
  item … is a task", re-scoped from "a journal's notes" to "this journal's notes". Not
  native-verified. ru/uk again need no `запис-` workaround: both reuse the already-established
  **заметк-**/**нотат-** note noun.
- Three more `tasks_*` keys were added by the empty-condition validation fix:
  `tasks_condition_values_required` (the form error next to an unfinished condition row) and
  `tasks_condition_tag_describe_empty` / `tasks_condition_heading_describe_empty` (how a legacy
  stored condition with no values reads in a rule summary, replacing what used to render as
  "tagged ."). Translated by an agent working from this file, reusing each locale's own **tag**
  and **heading** wording already established in `tasks_condition_tag_describe` /
  `tasks_condition_heading_describe`, and each locale's existing imperative register for a
  required-field error (matching `journal_add_modal_anchor_required_error`'s phrasing). Not
  native-verified. ja and ko phrase the two `_empty` fragments as "no tag/heading specified"
  rather than reusing the `lacks`/`not-under` wording verbatim, to keep them unambiguous from a
  condition that legitimately lacks a tag on an item; ru/uk do the same with "без вказаного
  тега"/"без указанного тега" rather than the bare "без тега" the `lacks` branch already uses.
- The 44 task-note keys — the six `tasks_date_choice_*` labels, `view_block_tasks_date_*`,
  `decoration_condition_tasks_date_label` and `decoration_condition_tasks_describe_dated`,
  `tasks_tick_recurring_task_note`, and the `tasks_settings_provider_note_property*` and
  `tasks_note_property_*` settings keys — were translated by an agent per task, each working
  from this file. The date choices reuse each locale's existing `view_block_tasks_sort_*`
  wording for the date roles, so a date reads the same whether it sorts a listing or places a
  task note in one. Not native-verified.
- The 15 `tasks_note_visibility_*` keys — a journal's **Task notes** row summary (`summary_all`,
  `summary_matching`, `summary_none` and the three `condition_*` fragments it joins) and its modal
  (`show`, `show_desc`, `show_all`, `show_matching`, `show_none`, `conditions`, `conditions_desc`,
  `mode`, `modal_title`) — were translated by an agent working from this file, reusing each
  locale's existing **task note**, **tag**, folder and **property** wording from the
  `tasks_settings_provider_note_property*` and `tasks_note_property_*` keys, so the row and the
  provider it narrows name task notes alike. Not native-verified.
- The four `tasks_tasknotes_notice_*` keys — the settings-page card that copies TaskNotes'
  settings into **Task notes** — were translated by an agent working from this file.
  `_dismiss` repeats each locale's `import_notice_dismiss` verbatim, so the two notice cards
  on one settings page offer the same way out, and the heading and message reuse each
  locale's existing **task note** wording; the plugin name TaskNotes stays untranslated.
  Not native-verified. Worth a native eye: whether `_set_up`'s trailing ellipsis reads as
  "opens something" in each locale, as it does in en.
- The six `tasks_checkbox_dated_*` keys — a journal's **Dated tasks** section in the checkbox
  modal (`title`, `desc`, `conditions_desc`) and its row summary (`summary_all`,
  `summary_matching`, `summary_none`) — were translated by an agent working from this file.
  The **dated task** term is each locale's existing **task** noun with a "with a date" or
  "dated" qualifier (`tareas con fecha`, `tâches datées`, `задачи с датой`), and the section
  copy follows the matching `tasks_note_visibility_*` key for tone. `desc` and `summary_none`
  say the rule covers tasks reached **by their date**, because a checkbox always shows in the
  period note that holds it. Not native-verified.
- The three `view_edit_css_*` keys — a view's **CSS snippet** section — were translated by an
  agent working from this file, with each locale's canonical **view** term and its existing
  `ui_color_theme_variable_label` wording for "CSS variable". `journal_edit_code_block_copied`
  was renamed `common_copied_to_clipboard`, its values unchanged, when the copy box moved to a
  shared component. Not native-verified.
- The `journal_routine_*` keys — the add/edit routine modal — were translated by an agent
  working from this file, with each locale's canonical **property** term and the **routine**
  row above (ru/uk/zh moved from `рутина` / 例行事项 to the habit word when the row was
  added, then to `трекер` / 追踪项 by maintainer ruling on 2026-12-19). Not native-verified.
  Worth a native eye: zh 追踪项 as a section title, and ko's `을(를)` / `(으)로` particle forms around the
  `{property}` and `{type}` placeholders in `journal_routine_type_conflict`.
- **uk** was reviewed by a native speaker, apart from the agent-translated additions
  noted below. It is the only locale where the rest of the output was verified by
  someone who reads the language.
- The `view_block_day_notes_*`, `day_notes_settings_*` and selected-date ring keys were
  translated by an agent working from this file and the surrounding feature design.
  They are context-aware but not native-verified.
- The `decoration_text_*` keys and the `text` arms of the style messages were translated by an
  agent working from this file, reusing each locale's wording for the Icon and Shape layers
  beside them. Not native-verified.
- The 23 `journal_sequence_*` and numbering-warning keys were translated by an agent
  working from this file — the same standard as the sweep below, not native-verified.
  Its choices worth a native eye: the word for an odometer **digit** (de `Stelle`, ru
  `разряд`, uk `розряд`, ja `桁`, ko `자리`, zh `位`), and whether _Slowest_ / _Fastest_
  read as speed rather than as a ranking of importance.
- **de, es, fr, it, ja, ko, pt, ru, zh** were swept by a reviewer working from the domain
  context this file records — the thing the original one-string-at-a-time pipeline never
  had. That is enough to remove wrong-domain homonyms, part-of-speech misparses and
  literal-token breakage, all of which are checkable against the source. It is **not**
  enough to certify that the copy reads naturally, that the register matches what the
  locale's software conventions expect, or that the terminology choices are what that
  language's Obsidian community actually uses. Each pass picked one convention and held
  it consistently, which is strictly better than the mix it replaced, but consistent is
  not the same as idiomatic.

Treat these nine as **swept, not native-verified**. Open questions a native speaker should
settle are worth collecting per locale; the recurring ones are the rendering of _ribbon_
(every Romance locale reached for Microsoft Office's term for a different object),
_frontmatter_ (uk transliterates as `Фронтматер` where the other ten keep the Latin
`Frontmatter` or transliterate to kana/hangul), _decoration_ (several locales landed on a
word closer to "ornament" than to conditional styling), and _vault_.

Two classes remain structurally unfixable without an `en.json` change, and both are noted
where they occur: `relative_date_last_named_day` splices a `moment`-supplied weekday whose
gender differs within a locale, and `relative_date_custom_*` splices a **user-typed**
journal name of unknown gender. Locales that need agreement there currently use invariant
phrasings. The fix is the one this file already prescribes for period nouns — make the
noun a selector rather than a parameter.
