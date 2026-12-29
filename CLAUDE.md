# CLAUDE.md

Working notes for AI agents and new contributors. Two parts: where the
authoritative docs live, and the traps that none of them cover.

## Where things are documented

Each subject below has exactly one owner. Read the owner — this file does not
restate it.

| Document                                                                   | Owns                                                                                                            |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| [`CONTEXT.md`](CONTEXT.md)                                                 | domain vocabulary — periods, journals, shelves, decorations                                                     |
| [`docs/architecture.md`](docs/architecture.md)                             | code layout, DI, `Result`/`Option`, dates and union dispatch, schemas, i18n, test file locations                |
| [`docs/unit-testing-strategy.md`](docs/unit-testing-strategy.md)           | the unit and component suite — tiers, `testContainer`, fixtures, assertions, lint rules                         |
| [`docs/e2e-testing-strategy.md`](docs/e2e-testing-strategy.md)             | the e2e layer — runner, fixtures, selectors, execution model                                                    |
| [`docs/i18n-glossary.md`](docs/i18n-glossary.md)                           | translation terms, and the `check:i18n` rules that `scripts/check-i18n-glossary.mjs` enforces                   |
| [`docs/2026-07-13-ux-text-audit.md`](docs/2026-07-13-ux-text-audit.md)     | user-facing copy style — sentence case, error grammar, en-US                                                    |
| [`docs/plugin-harvest-list.md`](docs/plugin-harvest-list.md)               | the standing queue of plugins to mine for ideas, and what has already been ruled out                            |
| [`.claude/skills/release/SKILL.md`](.claude/skills/release/SKILL.md)       | how a version reaches the community store, and the post-release sweep that follows                              |
| [`.claude/skills/docs-audit/SKILL.md`](.claude/skills/docs-audit/SKILL.md) | the manual audit — what it checks, and why nothing it finds is ever deferred past a tag                         |
| [`docs/tasks-model.md`](docs/tasks-model.md)                               | the tasks model — items, providers, the write rule, filtering and status normalization                          |
| [`docs/plugin-api.md`](docs/plugin-api.md)                                 | the plugin-facing API — its surface, stability policy, and the npm package                                      |
| [`CONTRIBUTING.md`](CONTRIBUTING.md)                                       | setup, quality gates, commit and PR conventions                                                                 |
| [`docs/user/`](docs/user/)                                                 | the user manual — every setting, block and migration path; published at srg-kostyrko.github.io/obsidian-journal |

**If a rule belongs to one of those documents, it goes there, not here.** This
file carries only what has no other home.

## Specs and plans

Design specs and implementation plans are written to `.superpowers/specs/` and
`.superpowers/plans/`, which are git-ignored. They are working artifacts, not
repository content — `docs/superpowers/` was retired on 2026-08-13 and is
ignored to keep it retired. Earlier specs remain in git history:

```bash
SHA=$(git log --all --diff-filter=D --format=%H -1 -- docs/superpowers)
git ls-tree -r --name-only "$SHA^" -- docs/superpowers   # 202 files
git show "$SHA^:docs/superpowers/specs/<name>.md"
```

`--all` is load-bearing: without it, history simplification prunes the deleting
commit and the lookup silently returns nothing, reading as "unrecoverable".

`src/_old-code/` is gone the same way, and it was what nearly every deleted spec
cited for "v2 did X". Since the v3 merge `main` **is** v3 — the last v2 release
is the `2.1.10` tag, so check such a claim there:

```bash
git show 2.1.10:src/journals/journal.ts
git grep <term> 2.1.10 -- src
```

## Standing rules

Project-wide decisions with no other home. They decide what counts as a bug.

- **v3 has shipped.** `3.0.0` was tagged on 2026-08-14 — `manifest.json` reads
  3.0.0 and `CHANGELOG.md` carries a dated `[3.0.0]` section. People now run v3,
  so a shape written by 3.0.x is data someone owns: a gap found in it needs a
  repair path, not a documented note. This inverts the pre-release rule, and
  decisions in git history that accepted a v3-era gap were made under that older
  rule — they are not precedent for a gap found today.
- **A missing v2 behavior is a bug report, not a settled decision.** The port is
  finished and `src/_old-code/` is gone, but v2 users upgrade into v3 and report
  what they lost. Check the claim against the v2 source at the `2.1.10` tag
  before answering, and treat a real gap as a defect unless it appears under
  "Deliberate non-bugs" below. One deviation _was_ opted into: the v1 → v2
  migration runs **non-interactively** in v3, where v2 prompted — confirm it,
  don't file it. Settled decisions that merely _read_ as regressions are under
  "Deliberate non-bugs" below; none of those is a dropped v2 feature.
- **Content we write into a note must be reconstructible from that note.** The
  vault syncs; `data.json` does not. So wherever plugin-private state is the
  authority and the note is a render target, two devices hold two truths and each
  overwrites the other's output — and wherever the note itself is the authority,
  a sync merge is just another edit to read back. `SelfWriteGuard`
  (`src/journals/notes/self-write-guard.ts`) is not cover for this: it stops one
  writer re-entering on its own write, and says nothing about a second device.
  The rule binds anything that puts derived content into a user-owned file —
  lifted frontmatter values, captured text, generated regions — and the shape it
  bars is a marked region whose contents come from a list only the plugin holds.
  Parse what is there, merge by a key that lives in the text, rewrite; or append
  once and never revisit. `obsidian-list-modified` (15,904 installs) is the
  worked example of getting it wrong: `trackedFiles` in `data.json`, a
  `%% LIST MODIFIED %%`…`%% END %%` region rewritten wholesale, seven sync issues
  across four years, a daily note that reached **300 MB** and hung Obsidian on
  every device, and a shipped answer of "enable it on one device only". Care was
  not the missing ingredient — it serializes every listener, writes through
  `vault.process`, and filters sync noise by an mtime window.

## Traps

Behavior that is expensive to rediscover and invisible in the code that depends
on it.

### Boot and lifecycle

- A boot-time whole-vault note walk must wait for layout-ready (the file list)
  **and** for every note to resolve in `metadataCache`, re-checking on each
  `resolved` batch. Waiting on only one skips notes while still clearing its
  markers.
- The `onLayoutReady` `appStartup` guard gates the startup _note_ only. View
  auto-open must run unconditionally.
- `workspace.layoutReady` flips to `true` **before** Obsidian drains its
  `onLayoutReady` queue, and the drain runs `await sleep(0)` ahead of _each_
  callback (`app.js`, 1.8.7 through 1.13.x). So a subscription installed from an
  `onLayoutReady` callback goes live an unbounded number of timer ticks after the
  vault is already dispatching real events, and anything gating on its own
  callback — `wdio-obsidian-service`'s `prepareApp` does — resumes inside that
  gap. Never use the callback as the "vault has finished loading" boundary for an
  event you cannot afford to miss; read the `layoutReady` flag **at event time**
  instead. It is an equally tight gate against the boot create-replay — measured
  across the supported range, every replayed `create` reads it `false` — and it
  has no gap. This is what made the nightly's rotating `waitForJournalFrontmatter`
  failure (always the first test after a `reloadObsidian`): the harness created
  the note while `AutoAttachService`'s `created` subscriber was still queued, and
  nothing revisits a created path, so the miss was permanent. The fake models the
  drain as synchronous, so only a test that flips `workspace.layoutReady` without
  draining can stage the gap (`auto-attach.test.ts`).

### Vue and reactivity

- `JournalsIndex` is **not** Vue-reactive. A computed reading it must call
  `useIndexVersion()` or it caches "not connected" forever. A regression test
  must register the entry _after_ mount and emit `entryChanged`; one that seeds
  the index before mount passes with the bridge deleted.
- The wall clock is not reactive either. `CalendarDate.today()` and `Clock.now()`
  read inside a `computed` cache the day the component mounted, so a surface left
  open across midnight keeps marking yesterday until Obsidian restarts (#275).
  Anything that _renders_ or _links to_ today reads `useToday()`
  (`src/calendar/ui/use-today.ts`); a read inside an event handler is fine, it
  runs at click time. The composable re-checks on window focus and on
  `visibilitychange` as well as at midnight, because Chromium's timers do not
  advance while the machine is suspended — a laptop asleep across midnight wakes
  with hours still left on the timeout. e2e cannot reach any of this: the suite
  has no control over the system clock.
- `toRaw` is shallow. Config editors embed reactive proxies at depth via spread,
  so cloning a view config needs a deep strip (`cloneFnJSON`) or it throws
  `DataCloneError`. Reproducible only through a reactive store.
- The `useService(token)` rule in [`CONTEXT.md`](CONTEXT.md) bans composables
  that reach `App`/`Plugin` from arbitrary component depth, not composables in
  components. Don't read it as a ban on DI composables and build Vue inject keys
  as an indirection layer over DI; inject keys are for what is genuinely scoped
  to the mount tree.
- Declare prop shapes inline in `defineProps<{...}>()`. A named `XxxProps`
  interface used once adds indirection without information; reserve one for a
  type that is reused or large enough that inlining hurts.

### Obsidian API

- Obsidian calls `SuggestModal.onClose` **before** `onChooseSuggestion` on a
  mouse pick. Defer cancel verdicts a microtask.
- `Menu` has two renderings and they invert the pick/hide order. The DOM menu
  runs the item callback and _then_ `hide()`; the native (Electron) menu hides
  on `menu-will-close` and only then lets the pick cross IPC, with **no signal
  that no pick is coming**. So under the native rendering a close is not a
  cancel, and any "no pick by the time we hid" verdict fires on every pick.
  Obsidian defaults `nativeMenus` **on for macOS** (`null` config → `true`) and
  off elsewhere, so this is invisible on Linux and Windows. Do not "fix" it by
  forcing `setUseNativeMenu(false)` — that trades the platform's own menu for
  determinism the design does not need. A close may only _start_ the wait for a
  pick (`NATIVE_PICK_DELIVERY_GRACE_MS` in `workspace-service.ts`): a late
  cancel is free because `Flows` logs `UserAborted` and shows nothing and no
  caller reacts to it, while a dropped pick costs a note. Menus whose items only
  run side effects (`openPathsMenu`) are order-independent and need none of
  this. e2e drives both renderings on every OS; see the menu section of
  [`docs/e2e-testing-strategy.md`](docs/e2e-testing-strategy.md).
- `focusLeaf` calls `app.setting.close()`, and `setViewState({ active: true })`
  reaches it. `revealLeaf()` alone does not, so a leaf placed as a side effect
  of a settings interaction is placed then revealed, never activated.
- `getLeavesOfType` is `iterateAllLeaves` underneath, so it spans **popout windows**
  and sidebars. Any "is this note already open" reuse that then focuses the match
  must be pinned to one window, or opening a note drags the user into whichever
  window happens to hold it. The focused window is
  `workspace.containerEl.win.activeWindow` — same value as the `activeWindow`
  global but reachable through the injected `App`, where the global is not
  fakeable and `workspace.activeLeaf` is deprecated. Obsidian moves it only
  from each window's DOM `focus` listener, so e2e drives it by dispatching
  `new FocusEvent("focus")` on the window (`focusMainWindow`): `win.focus()`
  alone asks the OS window manager, which may refuse, and a leaf merely becoming
  active moves nothing. That dispatch has to be **re-driven inside the wait**,
  not sent once — the listener assigns synchronously, so a passive poll only
  reads back its own write, and macOS delivers the popout's real `focus` long
  after the window opened, which flips `activeWindow` back for good. The one
  deliberate exception is a
  **pinned** open (`#findPinnedLeaf`): it searches every window and focuses the
  journal's pinned tab wherever it is, because that tab is where the user chose
  to keep the journal and a window-scoped search would pin a second one. Its
  unpinned fallback stays window-scoped.
- `iterateRootLeaves` walks `rootSplit` only — no popout windows — at 1.8.7
  through 1.13.x, so it cannot stand in for an all-window walk.
- A leaf restored into a background tab holds a **deferred** view (1.7.2+,
  `leaf.isDeferred`) until its tab is first shown. It still reports type
  `markdown`, so `getLeavesOfType("markdown")` returns it, but it has no
  `view.file` — the path survives only in `getViewState().state.file`, the state
  it was restored with. A lookup reading `view.file` alone misses every
  unvisited tab after a restart; read both (`#pathIn` in `workspace-service.ts`).
  `openFile` and focusing the leaf need nothing extra — both go through
  `setViewState` or the tab switch that loads it.
- `app.metadataTypeManager` is undocumented and its shape changed at Obsidian
  1.9: property entries lost their `type` field in favor of `widget`, and
  `getPropertyInfo` now returns a fallback object instead of null, so it can no
  longer signal "never seen". Read `getAllProperties()` instead, try both field
  and method spellings, and prefer the user-assigned type over the inferred one.
  Unit tests mirror the fake, so only an e2e that picks a _number_ property
  catches a registry rename.

### Templater interop

- Templater resolves `tp.file.include` by reading the sub-template **off disk**
  and re-entering its own parser with it, so the `{{ }}` pass
  `TemplateContentService` runs over a template body never reaches an included
  file (#190). The seam is `parse_commands` on `plugin.templater.parser`, taking
  the content and the functions object — the one method both the template
  Templater was asked to run and every included file pass through, nested
  includes included.
  `TemplaterService` hooks it for the duration of an apply and renders each
  nested body **before** Templater parses its commands. Rendering before rather
  than post-processing the finished note is the whole point: it is what lets a
  sub-template use a variable inside a `<% %>` command, and a second pass over
  the output would also rewrite `{{ }}` that a command deliberately emitted. Do
  not "simplify" the hook into that second pass.
- Two properties of the hook are load-bearing and neither is visible at the call
  site. It is **scoped** by `functionsObject.config.target_file.path`: Templater's
  internal `config` module returns the running config verbatim, so `tp.config`
  rides along with every parse, and without the check a parse the user or another
  plugin starts during our `await` would get journal variables substituted into
  it. And it is **refcounted** by target path, shared across concurrent applies —
  a naive save-and-restore lets whichever apply finishes first uninstall the hook
  out from under the others, which bulk add makes reachable.
- `parse_commands` is a step deeper into Templater's internals than
  `create_running_config` / `parse_template`, so it gets the same
  capability-check-and-fall-back discipline: no `parser.parse_commands`, no hook,
  behavior exactly as before. Both cached bundles carry it under that name
  (`.obsidian-cache/obsidian-plugins/silentvoid13/Templater/<version>/main.js` —
  minified, but the internal names survive, so grep settles a version question
  directly). They differ only in how `generate_include` fetches the functions
  object — `get_current_functions_object()` at 2.18.0, the
  `current_functions_object` field at 2.22.1 — which is why the hook reads
  neither. Only the real plugin exercises the re-entry: against the Obsidian
  fake there is no Templater, so this is an e2e-or-nothing behavior, in
  `e2e-tests/interop/templater.e2e.ts`.

### Settings and schema

- A repair default that carries meaning is written over the user's value with
  only a log line. The loader repairs a failing field at its own depth (the
  rules are in [`docs/architecture.md`](docs/architecture.md) under "Schemas
  and types"), so a field whose `v.optional` default changes what it means —
  an empty list read as "any", a variant discriminant — must carry `climb`, or
  the repair silently widens or retypes what the user configured. The
  never-empty rule does not cover every list: with no enclosing list item to
  drop, a list whose last item fails is emptied, so a meaning-bearing list
  there needs its own `climb`. A root-level `v.check` names no field, so it
  costs every top-level field its issues named, and then the whole entry or
  slice.
- The `@/journals` barrel re-exports settings flows that import
  `settings/ui/modals.ts`. Anything under `src/journals/settings/ui/` that
  `modals.ts` reaches must import services from their own submodules
  (`@/journals/cycle`, `@/journals/journals-index`), or `import-x/no-cycle`
  errors. Same shape for `@/decorations`, where the barrel leaves
  `createCellDecorationScope` undefined. Tests may use the barrel — they never
  import `modals.ts`.
- A settings frame stores its subpage's props, so a subpage identified by entity
  name holds a name that stops resolving the moment the entity is renamed. Its
  missing-entity guard reads that as a deletion and pops to the dashboard.
  Subscribe to the repository's synchronous `renamed` event and call
  `nav.replace({ <name>: newName })`; tapping the rename flow's result runs a
  microtask too late. Calling `nav.replace` straight off a reactive-destructured
  prop is fine (`JournalEditSubpage.vue`); `nav.push` is not. `vue/no-mutating-props`
  matches the mutating-array-method names, so `push` on a prop-derived object
  reads as a mutation of the prop — alias it as `const nav = props.nav`, the way
  `ShelfEditSubpage.vue` does. View-edit is id-keyed and immune.
- A toolbar item that has an **appearance resolver** splits its schema, inferred
  config types, and that resolver into `<x>-config.ts`, leaving `<x>-item.ts`
  with only the `defineToolbarItem()` wiring: the item file imports the `.vue`
  components, so a view importing the resolver back from it would close a
  runtime import cycle (`src/views/default-view.ts` reaches `buttonConfigFor`
  through `button-config.ts` for exactly that reason). Items with no resolver —
  `period-buttons`, `shelf-selector`, `spacer` — declare their schema inline in
  `<x>-item.ts`. That is the current shape, not an oversight: split when a
  resolver appears, not on principle.

### Lint and tooling

- `parserOptions.extraFileExtensions` must hold the **same value for every
  linted file**, `.vue` or not. typescript-eslint pushes it into the project
  service per file, and any change from the previous file's value calls
  TypeScript's `reloadProjects()`, rebuilding every open program from scratch.
  Declaring it only on the `**/*.vue` block turned each `.ts`/`.vue`
  alternation into a full reload — 42 rebuilds across `src/journals` alone, and
  an uncached `check:lint` of 11 minutes against 1 minute once hoisted to the
  shared block. `TIMING=all` does not show this: rule time was 65s of that 660s,
  and the rest sat in parsing and module resolution.
- `no-non-null-assertion` is on in production source (including `.vue`
  `<script setup>`) and off in tests. Use `.at()` with a `??` fallback; a config
  carve-out silences the rule just as much as an inline disable.
- `compile:i18n` and the Vite plugin both pass
  `--output-structure locale-modules`. The default `message-modules` emits one
  module per message, which dominates unit-suite wall clock through every test
  file that touches `@/i18n`. A bare `npx paraglide-js compile` silently
  restores it.
- **Never parse and re-serialize `messages/*.json`.** Not `JSON.stringify`, not
  `json.dumps`, not `jq` — whatever adds the key. Those files carry authored
  blank lines between key blocks; prettier preserves them, but a parse drops them
  and nothing puts them back, so one added message rewrites ~50 lines and
  `check:format` passes on the wreckage. Insert the line, in place, in each of the
  eleven files, and read `git diff --stat` before committing: a new key is one
  insertion per locale and nothing else. JSON _is_ in the nano-staged prettier
  glob, `messages/*.json` included, so prettier owns indentation and wrapping and
  reformatting by hand is pointless — but that is a narrower claim than the file
  surviving a round trip, which it does not. What also survives is the release
  script:
  `version-bump.mjs` rewrites `manifest.json`, `manifest-beta.json` and
  `versions.json` on every `npm version`, and its `writeJson` helper has to keep
  matching prettier exactly — two spaces **and** a trailing newline, which bare
  `JSON.stringify` does not emit. Restoring the Obsidian sample-plugin `"\t"`
  convention there reopens a three-file diff that nano-staged then silently
  rewrites under the next commit. Note also that prettier reflows the inlang
  variant objects against `printWidth`, collapsing and expanding them, so a
  one-message edit's diff is not always line-local.
- `Promise.withResolvers<void>()` fails `no-invalid-void-type` in production
  source — the rule permits `void` on type-reference generics but its matcher
  does not cover call-expression type arguments. Use the
  `new Promise<void>((resolve) => ...)` longhand. The rule is off in test files,
  and non-void type arguments are fine everywhere.
- Never write requirement or design section numbers in comments ("Satisfies
  Requirement 5.3", "(Requirement 2.5)"), in source, in tests, or in
  `describe()` labels. Bare numbers point nowhere and rot on renumbering.
- Default to no comments. Delete anything that describes _what_ the code does;
  keep only _why_ — non-obvious edge cases, invariants, workarounds, surprising
  host behavior. JSDoc on an exported API is one short line of intent, never a
  paragraph or a file-header narrative.
- Express's type dependencies (`@types/express-serve-static-core`, `@types/serve-static`,
  `@types/body-parser`) carry `/// <reference types="node" />`, which bypasses the `"types": []`
  `tsconfig.app.json` inherits from `@vue/tsconfig` the moment anything imports from `"express"` (as
  `src/api/local-rest-api/` does) — Node's ambient globals (`Buffer`, `process`, `require`, `global`,
  `__dirname`, `__filename`, `module`, and the ambient `setTimeout`/`clearInterval` overloads that
  return `NodeJS.Timeout`) then typecheck across all of `src/`, even though Obsidian mobile has no
  Node runtime to back them. `no-restricted-globals` bans the bare identifiers in production source
  for this reason; a timer field or variable that needs to survive this must be typed `number`, not
  derived through `ReturnType<typeof window.setTimeout>` — see the comment at each site that
  already does this.

### e2e traps and harness limits

- The suite's directory name is load-bearing: the community plugin scanner runs
  `eslint-plugin-obsidianmd` under **its own** config, with a fixed ignore list
  that no file in this repo can change — `eslint.config.mjs` ignores do not
  reach it. `e2e-tests/**` is on that list and `e2e/` is not, so the suite lives
  under `e2e-tests/` to keep harness code out of the submission review. Same
  reason `scripts/` and `docs/` are already invisible to it; `packages/` is not.
  The list is published in
  [`docs/configuration.md`](https://github.com/obsidianmd/eslint-plugin/blob/master/docs/configuration.md)
  under "Community plugin scanner configuration", which also records that only
  six rules stay at `error` there — `obsidianmd/no-forbidden-elements` among
  them, which is what flagged the screenshot helper's `<style>` injection.
- `browser.executeObsidian` returns `undefined` as **null** — the WebDriver wire
  serializes it. A poll predicate guarding only on `undefined` therefore receives
  `null` and throws out of `waitUntil` instead of retrying, turning "not parsed
  yet" into a hard failure on whichever combo happens to be slow. `waitForState`
  guards both; anything hand-rolling a `waitUntil` must too.
- A markdown leaf keeps **two** renderings of the same note mounted at once — a
  `.markdown-source-view` (live preview, where a fence renders inside
  `.cm-preview-code-block`) and a `.markdown-reading-view` — so a code block opened
  through `openInReadingMode` matches **twice** in the DOM, in one leaf. The
  `.workspace-leaf:not([style*="display: none"])` scoping in `code-blocks.ts` does not
  separate them: both copies live under the same visible leaf. Any spec that _counts_
  elements inside a fence must scope to `.markdown-reading-view`, or every count comes
  back doubled; a spec that only takes the first match with `$()` silently reads the
  live-preview copy, whose `getText()` can return `""` because it is off-screen.
- Obsidian's own markup drifts across the supported range, so a selector can
  encode a version floor tighter than `manifest.minAppVersion`. The settings
  sidebar entry is the known case: `data-setting-id` and
  `.vertical-tab-nav-item-title` are 1.12+, absent at the 1.8 floor. Reach
  registry objects (`app.setting.pluginTabs`) rather than newer chrome. The
  cached asars under `.obsidian-cache/obsidian-app/` settle such a question
  directly — `npx asar extract` one and grep `app.js`.
- Obsidian's editor zoom scales authored pixels (3px renders as 2.66667px).
  Assert widths through the rounding reader and colors via `getCSSProperty`
  parsed hex, from a custom hex fixture rather than a theme variable.
- The WebDriver pointer is session state — it stays where the previous test left
  it, and `mouseenter` never re-fires for a pointer that has not left. So a hover
  test following another hover test inherits both the parked pointer _and_ the
  popover still open under it: its own hover is a no-op and its wait passes on
  the leftover. Park the pointer off the target and wait the leftover out before
  hovering (`mark-limit.e2e.ts`). Such a test reads green for as long as the
  leftover keeps arriving and fails the first night it does not, with nothing
  left to re-drive the hover.
- From 1.14, Obsidian's drag manager **edge-scrolls** any scroll container
  whose edge a `dragover` lands near (within 50px) or past, at up to 1px/ms on
  a rAF loop. It is absent at 1.8.7 and 1.13.7. A synthetic drag reads its
  coordinates once, so on a target below the fold every event after the first
  `dragover` fires at a point the pane has scrolled away from. The toolbar
  reorder failed this way on one nightly in three, always `latest/earliest`:
  a second, redundant `dragover` reached SortableJS after its 30ms ignore
  window, now below every item, so the item went to the end. Scroll the
  source into view before reading coordinates, and send no `dragover` after
  the one that moves the item (`settings.e2e.ts`).
- A test that opens `mode=window` must call `closePopoutWindows()`, or the
  popout steals the next test's modals.
- The suite runs two workers, so a **sibling worker's Obsidian boot can take OS
  focus** from the window under test at any moment — and Chrome fires `change`
  and then `blur` on whatever field that window left focused, with the field
  still `document.activeElement`, because the field did not lose focus, the
  window did. Anything committing on those rewrites text a test is part-way
  through typing: `RuleConditionRow` coerced a half-typed `"#work, #"` back to
  `"#work"` on one nightly leg, and it reads as a product failure, not as a
  flake. Tell the two apart by `activeElement`, never by `document.hasFocus()` —
  focus moving inside a window that has none still has to commit. The steal
  cannot be staged from inside a session: a popout is the only focus thief
  reachable, and the window manager is free to refuse it (measured, under two
  workers), so a spec asserting on it fails for the environment. Test it at unit
  level. Note also that `focusMainWindow` has to settle Obsidian's `activeLeaf`
  and not just `activeWindow`: `getLeaf("active")` returns `activeLeaf`
  whichever window it sits in, so a note with no leaf to reuse opens in the
  popout while `activeWindow` reads main.
- Mocha runs a suite's **own** tests before its nested suites, and the shared
  matrix helpers (`assertDecorationMatrix(surface)` in `e2e-tests/journeys/decorations.ts`)
  are `describe` factories that read like plain statements at the call site. A bare
  `it()` written next to one therefore runs **first**, before every test the helper
  registered — so anything it renders replaces what the suite's `before` staged. This
  cost PR #268 two CI failures: a quarter timeline swapped in ahead of the matrix, and
  `calendarSurface.periodCell` is `$()`, first match, which in a quarter grid is the
  _first_ month's `header-month`/`week-number-cell` rather than the seeded current one
  (`NotesMonthView.vue` emits both per month view, and a quarter mounts three).
  Day cells survived it — they are pinned by `data-anchor` — so the damage read as two
  unrelated task-decoration failures. Give any test added beside a matrix call its own
  `describe`. Note also that reverting `src/` while leaving the new spec in place
  cannot detect this: the pollution lives in the test file, so both arms of that
  comparison fail identically and it reads as a pre-existing environment failure.
  Bisect a suspected regression by reverting the **whole** branch, per the worktree
  rule below.
- Assert user-facing copy through `m.some_key()` imported from the generated
  paraglide messages (`../../src/i18n/paraglide/messages.js`), with an args
  object for interpolation, so a reword becomes a typecheck failure instead of
  silent drift. `tsconfig.e2e.json` needs `allowJs` **and** an explicit
  `include` entry for the generated `.js`; it is a composite project, so without
  the entry TS6307 fires on every file in it. The suite does **not** follow this
  uniformly — four of sixty-one e2e files import `m`, while selectors and a
  number of assertions retype the literal. Import for new assertions; treat the
  retyped literals as known debt, not as the pattern.
- e2e helpers also drive settings through visible tooltips and button labels, so
  renaming a message can break e2e with no unit-test failure. Grep `e2e-tests/` for
  the old literal when changing one.
- `browser.setWindowSize` is unsupported and `app.emulateMobile(true)` reloads
  the app and detaches `executeObsidian`. Exercise responsive reflow by forcing
  a width on the block root through `browser.execute`. The Obsidian window
  itself _can_ be resized, through the Electron bridge the capture already uses
  — `electron.remote.getCurrentWindow().setSize(w, h)`, which `innerWidth` then
  matches exactly — but that moves every pane at once, so it frames a screenshot
  (`sizeWindow` in `e2e-tests/screenshots/capture.ts`) rather than testing one
  block's reflow.
- Per [`docs/e2e-testing-strategy.md`](docs/e2e-testing-strategy.md)'s
  `reloadObsidian` behavior, notes written with `seedNote` do not survive a
  reboot. Seed-then-reload therefore cannot stage a note that must already
  exist at boot; it has to ship in the fixture.
- Cold-boot metadata races cannot be reproduced in e2e: fresh fixture notes fire
  `metadataCache` "changed", which live listeners catch, masking the bug. Test
  these at unit level by faking `getFileCache` to return null until "resolved".
- The junit reporter resolves its filename once per runner, and `cid` is unique
  per spec file, so the name must carry it (`e2e-junit-${cid}.xml`) or each spec
  overwrites the last and the run's report ends up holding only whichever
  finished last. That is why CI's results check read "1 tests run" beside a
  failed job. `report_paths` in the workflow globs the set. A failing test also
  leaves a PNG in `e2e-tests/.reports/screenshots/`, named for the test title.
- `e2e-tests/.reports` is a dot-directory, so anything reading it from CI needs to opt
  into hidden paths — `actions/upload-artifact` skips them by default and says so
  only as "No files were found with the provided path", which reads like the
  suite wrote nothing.
- `No main.js found for <repo> version <v>` (or `No manifest.json found …`) out
  of the service's `onPrepare` is **not** a missing asset. `downloadGitHubPlugin`
  fetches each release asset with a bare `fetch` in a `try`/`catch` and reports
  any failure — a 504, a reset, a timeout — as "not found". GitHub serving 504s
  for a release asset took out three legs of one full-matrix run and a cold local
  run on the same afternoon, both green on a re-run. Check the asset with `curl`
  before believing the message; the whole leg dies in `onPrepare`, so there is no
  junit and no screenshot to read.
- A failure screenshot can show the very state the test timed out waiting for.
  Obsidian's reading view renders on the next animation frame and a
  ResizeObserver reports only on one, so a window Chromium has stopped producing
  frames for never renders — until the capture forces a frame. Read the
  `frames at failure:` line the `afterTest` hook prints before taking the
  screenshot: `{"frameWithinMs":null,"visibilityState":"hidden"}` is a frame
  stall, not a slow render, and raising the wait will not fix it. On Linux CI
  the stall was occlusion: `xvfb-run` gives both workers one bare display
  with no window manager, every window opens at the origin, and Chromium's
  X11 window backgrounds a page on `FullyObscured` — so the worker whose
  window the other's newest boot covered rendered nothing. The
  `--disable-backgrounding-occluded-windows` switch in `wdio.conf.mts` stops
  that, measured under Xvfb on installers 1.5.8 and 1.14.5;
  `--disable-renderer-backgrounding` does not. Local runs on Hyprland are a
  different stall (no Wayland frame callbacks on a hidden workspace) that
  no Chromium switch reaches. A `hidden` reading on Linux CI with the
  switch in place is a new cause.
- "Unable to receive message from renderer" across many unrelated specs of one
  leg is the whole Obsidian process dying, and the renderer's own console and the
  plugin log die with it — `frames at failure: renderer did not answer` is all
  the hook can say. The browser process's log survives in
  `e2e-tests/.reports/chromium-<cid>.log`, one per spec file (truncated per
  launch, so it holds that spec file's last boot). The known case is installer 1.5.8 on the windows-2025 image
  from 20261018: its sandboxed GPU process dies with `0xC0000005`, Chromium falls
  back through every GPU mode and then crashes the browser on purpose
  (`IntentionallyCrashBrowserForUnusableGpuProcess`), and `--disable-gpu-sandbox`
  in `wdio.conf.mts` is the fix. `--disable-gpu` is not: software compositing
  still runs in the GPU process, and starting lower in the fallback chain kills
  the browser sooner (173 failures against 7). To name a new crash, have the
  job set the Windows Error Reporting `LocalDumps` registry key, then symbolize
  the minidump with `minidump-stackwalk` against
  `https://symbols.electronjs.org` — `Obsidian.exe` is a renamed
  `electron.exe` and resolves against its PDB. Without Electron's symbols,
  `cdb` prints export-relative names (`uv_os_getpid+0x42b03`) that mean nothing.
- A live `npm run dev` rebuilds the same bundle the suite loads, so reverting a
  fix to prove a spec goes red races the watcher and can pass with the bug
  supposedly reinstated. Pause the watcher around any revert-and-verify window.
- Confirm a suspected regression by running the single spec at a base commit in
  a scratch `git worktree`, never through `git stash` — stash cannot revert
  work that is already committed. `npm run build` first; a stale bundle has
  caused a misdiagnosis before.
- A config-editor modal that auto-opens over the view-editor subpage sits under
  the `UiIconSuggest` dropdown, which refocuses in a microtask. A physical WDIO
  click hits the overlay instead of Save and the close hangs — dispatch the
  click through `browser.execute`.
- An e2e proving a "target a specific journal" feature must pin a target whose
  result **differs** from what the default path resolves. A pin that agrees with
  shelf scope passes even with the feature code deleted.
- Pin Templater to 2.18.0. From 2.21 (`minAppVersion: 1.13.0`), on stable
  Obsidian it lands in `enabledPlugins` but never instantiates:
  `getPlugin("templater-obsidian")` returns null and `<% %>` passes through
  literally with nothing failing loudly. The declared floor is not the cause:
  Obsidian reads `minAppVersion` only to pick a compatible release from the
  plugin's `versions.json` when installing or updating it, never when loading
  one (`app.js`, 1.8.7 and 1.13.7), which is why Local
  REST API 5.1.0 (`1.13.1`) loads on the 1.8.7 floor. Don't gate a harness
  plugin on its manifest; measure whether it loads.
- Five areas have **no automated coverage of any kind**, and nothing else
  records that any more: the manual checklist that used to list them was
  retired on 2026-09-11 because it had become a committed ledger of one v3-era
  pass rather than a procedure anyone re-ran. Its item text is in git history.
  Don't read the absence of coverage either way. A green suite is not evidence
  that these work, so it cannot discount a report; and a defect found in one is
  an ordinary defect, subject to the standing rules above — not a deliberate
  non-bug, and not necessarily a regression a bisect will locate. Expect to
  reproduce it by hand. Clock-dependent surfaces are a sixth such area, covered
  by the `useToday()` bullet under **Vue and reactivity**.
  - **Mobile.** `isDesktopOnly: false` has been the manifest's value since v1,
    so mobile is a supported target; it is spot-checked on a tablet when a
    report warrants it, never in CI. The harness cannot help — see the
    `emulateMobile` bullet above.
  - **UI language.** The suite covers the calendar locale only; nothing
    switches Obsidian's own language at runtime. The fallback itself is ours
    and _is_ tested — `matchLocale` (`src/i18n/init-locale.ts`) covers the
    region-strip and unknown-tag cases, and `initLocale("de")` drives real
    assertions in `button-item.test.ts`. What is unverified is the boot wiring
    (`main.ts` handing `getLanguage()` through) and whether a translated string
    fits a control sized for English.
  - **Large-vault paint cost.** No perf spec and no budget, at any layer.
  - **Migration from a real vault.** `e2e-tests/fixtures/e2e-legacy-v1` runs the whole
    v1→v5 chain, but nothing enters that chain part-way from a vault someone
    actually used.
  - **Anything whose pass condition is "a human looked at it"** — theme
    legibility light and dark, focus rings, translated strings overflowing their
    controls. Two known-open items live here: calendar cells are focusable with
    no visible ring, and view-editor block and toolbar controls are hover-only.

### UI conventions

- Modal forms are composed entirely from `UiSettingRow`: one row per field, its
  errors in the `#description` slot as
  `<span v-for="error of errorBag.<field>" class="<feature>-form-error">`
  (`journal-`, `shelf-`, `view-`, `command-`, `bulk-add-`, `nav-` — every site
  conforms), and
  the action buttons in their own `controls-only` row rather than a bespoke
  wrapper. `errorBag.<field>` is iterated directly — `v-for` over `undefined`
  renders nothing, so no `?? []`.
- Join a human-readable name list with `formatConjunction` from `@/i18n`, never
  `.join(" and ")` — separator and placement vary by locale and item count. The
  joined value goes into the message as a parameter; only the joining is code.
  Add a disjunction variant rather than hardcoding "or".
- Add a notice or a tooltip only when the outcome is otherwise invisible; the
  dividing line is visibility, not the action's importance. The per-surface
  rulings this generalizes from are recorded in
  [`docs/2026-07-13-ux-text-audit.md`](docs/2026-07-13-ux-text-audit.md) (D3,
  F1) — don't re-propose the items trimmed there.
- Authored icons come from the `as const` `icons` map in `src/ui/icons.ts`, keyed by
  domain (`icons.action.edit`, `icons.entity.shelf`), never a bare Lucide
  literal. User-entered icon fields stay free-form strings, and the renderer
  keeps a `(name: string)` signature so it handles both.

### Performance

- The custom-cycle walk [`CONTEXT.md`](CONTEXT.md) describes under `anchorOf`
  has a cost the definition doesn't mention: `pathForDate` calls `anchorOf`
  first, so a loop over N anchors is quadratic on custom-interval journals.
  When you already hold a canonical anchor, render through `buildMetadata` →
  `pathFor` instead.

### Commands and flows

- `CommandRegistration.check` is a listing predicate only — it filters the
  palette. A ribbon click and a bound hotkey reach `execute` unconditionally, so
  re-adding an `if (!check()) return` guard makes the press vanish with no
  feedback. Every command owns its own dead-end message. `NoApplicableJournals`
  is a benign flow error that the flow layer logs and shows nothing for, so a
  caller that needs the user to know must notice it itself.
- A flow that opens a modal keeps its cheap existence guard **before** the
  `attempt.in` block. Moving it inside as a leading `yield*` opens the modal one
  microtask later, and every flow test that grabs the modal synchronously after
  invoking then fails. Read the option's `.value` after `isNone()` narrows it —
  the cast the restructure was meant to remove was never needed.

### Calendar periods

- `CycleService` (`startOf`, `endOf`, `defaultEndOf`, …) and the free
  `periodOfKind` in `src/calendar/period.ts` all answer for the week grid
  installed in moment _right now_; nothing in that layer knows the grid an
  anchor was written under. Any decision that compares data written under the
  old grid must be computed while the old grid is still installed — in
  `WeekPresetService`'s snapshot, the one place straddling both grids — and
  carried forward as a resolved value, never re-derived downstream. The boundary
  is **not** the slice write: `CalendarSettingsBridge` installs the new grid from
  a `watchEffect`, which flushes on nextTick, so a read taken synchronously after
  `calendarSlice.state = next` still answers for the old grid (measured
  `{before:"2026-05-31", afterWrite:"2026-05-31", afterTick:"2026-06-01"}`). The
  binding line is the `await nextTick()` at the top of `#reanchor`
  (`src/journals/settings/week-preset-service.ts:100`) — anything derived after
  it is under the new grid. Snapshot before the write anyway: it costs nothing
  and survives an `await` appearing between the two.
- The week-preset change and the notes it invalidates move together, and
  `WeekPresetApplier` (`WeekPresetService`, behind `WeekPresetApplierToken`) is
  the only thing that writes the **week grid** (`mode`/`dow`/`doy`) — the one
  other slice write, `CalendarWeekBlock.vue`'s "apply globally" toggle, sets
  `global` in place, and `global` only decides whether `applyWeekConfig` also
  patches the global moment locale; `CUSTOM_LOCALE`, the locale `localMoment()`
  reads, gets the same `{dow, doy}` either way, so the grid does not move. The
  applier snapshots every weekly note's
  `(weekYear, weekOfYear, endDate)` under the old grid, writes the slice, awaits
  a `nextTick` so the settings bridge's `watchEffect` has installed the new grid,
  then re-anchors through `NoteConnectionService.reanchorAll`. Setting
  `calendarSlice.state` directly is the trap: the grid moves, the notes keep a
  frontmatter date that is no longer their week's start, the parser rejects it as
  non-canonical, and they fall out of `JournalsIndex` — the calendar reads "no
  note" over untouched files. Even on the supported path a shorter year can
  collapse two weeks onto one anchor; the loser keeps its old date rather than
  overwriting the winner, and that count reaches the user as a notice.

### Decorations and nav blocks

- The decoration engine models a custom interval as a "day"-kind period at its
  start anchor, which collides with the genuine day cell at that anchor. The
  month and week grids do not resolve this by excluding custom journals: they
  pass the full shelf scope and filter each binding so a custom journal
  contributes only its offset-condition decorations, which mark single days.
  Everything else it defines renders in the interval list. The fixed-only scope
  survives in exactly one consumer, `PeriodButtonsItem.vue`.
- A journal decorates its own periods, with one exception: a `routine` condition on a check's
  **goal** (`met`, `partly-met`) draws a daily journal's decoration on the week or month cell the
  routine's cadence is judged over. It has its own branch in `explainRange`, off unless the caller
  passes `goals: true`; do not get there by loosening `periodMatchesWrite`. The calendar grids, the
  toolbar's period buttons and the by-date explain dialog pass it; the cell explain dialog follows
  the `goals` its opener put on the entry. Navigation blocks and interval rows must not: they
  evaluate the union of their segments' journals over the union of their periods, so a day link
  beside a week link would put the daily goal on the week link. A week cell with goals also repaints
  on notes of days that are not on screen, which is what `addGoalKeys` in `use-cell-decorations.ts`
  registers. A number's goal shares the stored values but is an ordinary condition on the journal's
  own period, so ask `goalPeriodOf`, not `isGoalCondition`, which cell a goal is about.
- Whole-block nav decoration draws only on the current journal's own
  decorations — the _Whole block decoration_ setting in
  [`navigation-blocks.md`](docs/user/navigation-blocks.md#block-settings) describes it, and
  `navBlockDecorationScope` (`decoration-scopes.ts`) is the one map it reads.
  Per-segment decoration is scoped differently and is the part no doc states,
  and unlike the block it is not one scope: a segment linked `none`, or an
  unshifted `self`, decorates as every journal of the same write type in
  scope — the owning shelf's journals, or all journals when the journal is on
  no shelf, the pre-existing v2-inherited shape
  (`segmentDecorationCell` in `src/code-blocks/nav/segment-decoration.ts`).
  Every other link — `journal`, a fixed-period kind, or a shifted `self` —
  decorates from its **resolved link target** instead: the journal(s) the
  segment actually opens, not the host. Both outcomes then split across two
  provide/inject maps, `navSegmentFixedScope` and `navSegmentIntervalScope`,
  because a custom journal's interval is a "day"-kind period at its start
  anchor and would otherwise collide with the genuine day cell there — the
  same reason the month/week grids above keep custom intervals out of the
  fixed scope. The block scope and the none/self per-segment scope both come
  from v2. The symmetry between them is tempting and wrong: don't "correct"
  the none/self per-segment scope to the block's narrower current-journal-only
  scope to match it — the shelf-grouped same-write-type set is deliberate and
  still applies. `NavBlock` is shared with the custom-interval view, so the
  scope reaching its `CellDecoration` for the block-level draw arrives as a
  `blockScope` prop and is never hardcoded inside it — always
  `navBlockDecorationScope`, since the block-level draw is the host journal's
  own everywhere it appears.
- The whole-block map for a custom-interval row is **provided per section**, by
  `CustomIntervalsSection.vue`, not once for the block. Cells are keyed by
  `(kind, anchor)` alone and an interval is a "day"-kind period at its start
  anchor, so one map spanning several custom journals gives two journals whose
  intervals begin on the same date a single shared cell — each then paints the
  other's rows (#306, a journal with no decorations of its own drew its
  neighbor's). Every rendering surface that lists more than one custom
  journal's intervals needs a map per journal; `DecorationCellModal` and
  `DecorationBreakdownModal` already model an interval cell that way, gathering
  through `gatherIntervalBindings({ journalName })`. The per-segment interval
  map stays block-wide on purpose — a host-like segment's same-write-type set
  above is what it is for.
- A segment's decoration period comes from `segmentDecorationCell`
  (`src/code-blocks/nav/segment-decoration.ts`), and any period it can return
  must also be registered in the matching `useCellDecorations` call for that
  scope kind, or `CellDecoration` renders nothing on the cache miss —
  silently, no error thrown. `CustomIntervalsBlock.vue` hits this directly:
  `intervalBlock` segments are edited through the same segment editor as
  `navBlock`'s, so one can carry any link kind — a non-self link resolves to a
  **fixed**-period target, which the interval-scope `useCellDecorations` call
  there does not register. It needs its own fixed-scope call alongside the
  interval one, registering only the fixed cells (filtered by
  `cell.scopeKind === "fixed"`), or those segments paint nothing.

### Notelets

- A `has-notelet` condition, or a `tag`/`property` condition with `source` other than
  `note`, with an **empty `typeIds` list means "any type"** (`decorations/config.ts`),
  while a _dangling_ id selects no notelet at all. So a cascade that drops ids must not
  empty a list that started non-empty — that silently widens "has a Meeting" into "has
  any notelet" — and it must not drop an emptied condition from an `and` decoration
  either, which widens that rule to every cell its siblings match. The one cascade is
  `remapNoteletTypeIds` in `src/decorations/notelet-type-cascade.ts`, used by both
  `DeleteNoteletTypeFlow` and `CloneJournalFlow`; its invariant is that the rewrite
  matches exactly what the rule with the dangling id left in place would. Emptied from
  non-empty: a `both` source falls back to `note`; anything else is dead — an `and`
  decoration is removed whole, an `or` decoration loses the condition and is removed if
  none remain. An authored `typeIds: []` and a decoration with no conditions are left
  alone. A `tag`/`property` condition with `source: "note"` ignores its `typeIds`, but the
  editor keeps them for a switch back to Notelets, so the cascade maps them and drops dead
  ones while always keeping the condition. Don't hand-roll a second cascade.
- **Every surface that filters notelets by type matches the stored type _name_, not a
  resolved `typeId`** — `noteletsFor` in the API, `buildNoteletListing`'s callers, the
  `journal-notelets` fence. That is what keeps an **orphaned notelet** (its type deleted
  in _keep_ mode, so `typeId` is `null` and only `typeName` survives) reachable by the
  name still in its frontmatter. Filtering by id instead compiles, passes most tests,
  and silently drops exactly those notes. A fixture with a single matching notelet
  cannot falsify a filter at all — seed a second, non-matching one.
- **Purge before removing the type from config.** `clearMutator` enumerates the journal's
  _current_ notelet types to know which counter and question keys a note may carry, so a
  flow that calls `deleteNoteletType` first leaves those keys on every note the type
  owned. `DeleteNoteletTypeFlow` orders it correctly and says so.
- **Re-read the type across a modal's `await`.** `RenameNoteletTypeFlow` and
  `DeleteNoteletTypeFlow` both match notelets by the type's _stored name_, and the
  settings store can change while the modal is open (a sync merge, or any other write
  reaching `JournalsRepository`). Purging by the pre-modal name targets a name no
  notelet carries any more.
- `CreateNoteletFlow.openMode` is **tri-state**: omitted means "open in the active pane"
  (what every UI caller relies on), `null` means "create without opening" (the API's
  `createNotelet`), and a concrete mode opens there. Same `undefined`/`null` convention
  `JournalSelector.shelf` uses. Reading it as a plain optional mode makes the API open a
  pane it promised not to.

### Deliberate non-bugs

Settled decisions that read as regressions. Don't "fix" them; changing any needs
the maintainer's opt-in.

- Startup never re-places a restored view leaf — a leaf dragged elsewhere keeps
  its position, and the dragged layout wins over the setting. A view on the
  "wrong side" is a stale `workspace.json`; check where the leaf sits in the
  workspace tree before touching the view host.
- The seeded default Calendar view's missing ribbon icon is deliberate — see
  `src/views/default-view.ts`. It matches v2, which exposed the calendar by
  command only. Fixtures with no persisted `views` key get that seed, so an e2e
  must open the view by command; a ribbon click works only on a fixture that
  pins it on.
- No `SelfWriteGuard` e2e exists. Against real Obsidian, guard-on and guard-off
  converge to byte-identical frontmatter; the only divergent case is a
  non-deterministic race, so the test would be a tautology or a flake. Unit
  tests cover the guard.
- Three nav consumers compute a journal's shelf scope and their off-shelf
  fallbacks differ on purpose. A write-type link row means "open the journal of
  this kind in my scope", so it falls back to _all_ journals; a "journal" link
  row means "link to a shelf-mate", so its target picker falls back to _empty_.
  Both fallbacks are tested. Do not fuse the consumers behind a shared
  shelf-mates helper. The consequence — an off-shelf journal cannot author a
  "journal"-link row at all — is an open product question, not a code bug, and
  changing it is a deliberate behavior change.
