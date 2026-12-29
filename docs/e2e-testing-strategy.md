# End-to-end testing strategy

How we introduce e2e tests that exercise the plugin inside a **real Obsidian
process** — the one seam the mock-based unit/component suite (owned by
[`docs/unit-testing-strategy.md`](unit-testing-strategy.md)) structurally
cannot reach.

## Why e2e at all

Every existing test runs against the Obsidian fake
(`src/infrastructure/host/obsidian.testing.ts`) — a hand-written fake of
`App`/`Vault`/`Workspace`/`metadataCache`/`Modal`/`ItemView`. That fake is the
largest unverified assumption in the suite: it cannot reproduce real
`metadataCache` indexing lag (the unobservable async window `SelfWriteGuard`
exists to cover), real vault write/rename event ordering, Templater interop, real
view mounting in a workspace, or a real v1/v2 → v3 migration over an actual
`data.json`.

e2e exists to **test that seam, not the logic**. Domain logic stays covered by the
fast unit suite. We only spend a real Obsidian boot on things that genuinely
require one.

### Scope

All four are implemented, in the build order described in Roadmap:

- **(A) Integration boundary** — the plugin's contract with real Obsidian
  (metadataCache timing, vault events, command/view registration, settings
  round-trip).
- **(B) User journeys** — clicked-through flows (create a note → auto-attach →
  calendar renders → reopen, still correct).
- **(C) Migration** — real v1/v2 vaults upgrade to v3 without data loss.
- **(D) Interop** — real Templater coexistence (template parsing + cursor jump).
  There is no community-Calendar-plugin interop, so "Calendar" is dropped
  from this slice.

## Decisions

### Runner — `wdio-obsidian-service`

WebdriverIO + `wdio-obsidian-service`, which downloads pinned Obsidian versions,
provisions vaults, installs the plugin, and runs headless under xvfb in CI. Chosen
over Playwright+Electron because the Obsidian-specific misery (multi-version
download, headless boot, vault provisioning) is already solved. Accepted cost: a
second test framework alongside Vitest/`@testing-library`.

Obsidian-version compatibility is pinned in CI, not left to chance:
`.github/workflows/e2e.yml`'s nightly matrix runs `earliest/earliest`,
`latest/earliest`, and `latest/latest`, with `earliest` sourced from
`manifest.json`'s `minAppVersion` — see [Install and version
modes](#install-and-version-modes) below.

#### Install and version modes

Obsidian has **two independent version axes**, and we configure both per capability
in `wdio.conf`:

- **`appVersion`** — the self-updating JS bundle (set via `browserVersion` or
  `'wdio:obsidianOptions'.appVersion`).
- **`installerVersion`** — the Electron executable
  (`'wdio:obsidianOptions'.installerVersion`). The same app version on a different
  Electron can behave subtly differently; testing the combination is the point.

Both accept keyword modes: **`"latest"`**, **`"latest-beta"`**, **`"earliest"`**.
`appVersion: "earliest"` reads **`minAppVersion` directly from `manifest.json`** — so
the manifest stays the single source of truth for our floor; CI never hard-codes
`1.8.7`.

The plugin is installed via `'wdio:obsidianOptions'.plugins: ["./build"]` — a path
to our **fresh build output**, never a committed artifact.

#### CI binary cache

Downloaded Obsidian versions are cached in `cacheDir` (e.g. `.obsidian-cache`).
Cache it via `actions/cache` keyed on the version set, or every run re-downloads
Obsidian.

That cache competes for a budget. GitHub allows a repository 10 GB and evicts
least-recently-used entries once it is full, and each e2e leg holds ~400 MB of
Obsidian per version pair — so a dead entry is not free, it costs some _other_
run its binaries. Two things keep it in bounds, because a cache is scoped to the
ref that created it and `refs/pull/N/merge` outlives the head branch that
`delete_branch_on_merge` removes: `cache-cleanup.yml` deletes a pull request's
caches when it closes, and `cache-sweep.yml` runs
`scripts/prune-actions-caches.mjs` nightly for whatever that missed — closed-PR
entries, and anything unread for a fortnight, which is how a lockfile hash no
branch resolves to any more finally goes. Run it by hand with `--dry-run` (or
dispatch the workflow, which defaults to the dry run) to see what it would take.

Changing the **key**, not the contents, is what actually orphans an entry: a run
whose key already exists restores it and saves nothing, so it leaves no copy
behind. The version unpin of 2026-09-08 moved every key from `1.13.7/*` to
`latest/*` and left 2.4 GB stranded that way.

### WebdriverIO setup

- **Testrunner mode** (`wdio.conf.ts` + `wdio run`), not standalone/programmatic —
  the Obsidian service depends on the testrunner's service hooks.
- **Framework: Mocha** (over Jasmine and Cucumber).
  - vs **Jasmine**: we already chose `expect-webdriverio` for its auto-retrying
    matchers. Jasmine ships its own global `expect`, so the two shadow each other
    and you must track which matchers retry; with Mocha (no built-in assertions)
    `expect` is unambiguously `expect-webdriverio`. Jasmine's other strength —
    built-in spies — is irrelevant to a black-box, no-internals suite.
  - vs **Cucumber**: reuse is solved by typed helpers/Page Objects either way;
    Gherkin's binding layer only buys non-engineer-readable scenarios, and there is
    no such audience on a solo-maintained plugin. B journeys stay plain
    `describe/it`, BDD-named helpers if desired.
- **Assertions: `expect-webdriverio`** (from `@wdio/globals`). Its matchers
  auto-retry up to `waitforTimeout` — they **are** the condition-polling for DOM.
  Non-DOM conditions (vault file/frontmatter reads) poll via `browser.waitUntil`.
  Neither uses fixed sleeps.
- **No retries.** The suite runs in well under a minute and is held to zero
  tolerated flakiness, so a failure is a real signal we want to see immediately,
  not absorb behind a silent rerun. A test that can only pass on a second boot is a
  bug (test or plugin) to triage, or a candidate for the nightly-only `quarantine`
  lane — never a retry. (Earlier iterations used `specFileRetries: 1`; it masked
  more than it surfaced and is gone.)
- **Parallelism: `maxInstances` reads `E2E_MAX_INSTANCES`, defaulting to 2.**
  Each instance is a full Obsidian boot under xvfb; "one shared Obsidian process"
  is therefore **per worker**. The service sandboxes every session and supports
  several at once, so the ceiling is the runner rather than the harness — the
  macOS leg that sets the gate is the narrowest in the matrix. Sweep the value
  with `workflow_dispatch` (`max_instances`, `full_matrix` off to mirror the PR
  gate) rather than editing the config.

  Two was settled over 16 runs, not one: the gate leg's median fell from 596s to
  475s across 13 samples, and the runs surfaced **ten** tests that asserted on
  state the step before them had not established. Every one passed serially only
  because the runner was fast enough, so the contention is doing gate work rather
  than being tolerated — a wait that is too tight now fails on the pull request
  that writes it. Expect that, and triage such a failure as the bug it is; do not
  lower the worker count to make it go away. Raising the value further needs the
  same evidence, and three has never been measured green here.

- **TypeScript, async-only** (v9 removed sync), explicit `@wdio/globals` imports
  (`browser`, `$`, `expect`) over injected globals — needs `@wdio/globals/types` +
  service types in an e2e `tsconfig`.
- **Reporters: `spec` + `junit`** — `spec` for console, `junit` so the
  retry/quarantine visibility is a CI artifact, not just scrollback. A worker
  whose session teardown fails leaves its junit file empty, and the results
  check then reads green beside a red job; `onWorkerEnd` writes a one-case
  failing report naming the spec file for any worker that exits non-zero
  without one.
- **Timeouts (starting points): `waitforTimeout` ~15s, `mochaOpts.timeout` ~60s**
  to absorb cold boots; tune down once real numbers exist.

#### Grouping and targeted runs

- **Grouping is via WDIO `suites`** — named groups of spec-file globs in the
  config, run with `--suite <name>`. One suite per slice plus a quarantine suite:

  ```ts
  suites: {
    smoke: ["./e2e-tests/smoke/**/*.e2e.ts"],
    integration: ["./e2e-tests/integration/**/*.e2e.ts"], // slice A
    migration: ["./e2e-tests/migration/**/*.e2e.ts"], // slice C
    interop: ["./e2e-tests/interop/**/*.e2e.ts"], // slice D
    journeys: ["./e2e-tests/journeys/**/*.e2e.ts"], // slice B
    quarantine: ["./e2e-tests/quarantine/**/*.e2e.ts"],
    screenshots: ["./e2e-tests/screenshots/**/*.shot.ts"],
  }
  ```

  **PR and merge-to-main** name every stable suite (`--suite smoke --suite
integration --suite migration --suite interop --suite journeys`), omitting
  `quarantine`. **Nightly** names those plus `--suite quarantine`, across the
  version matrix. Both name their suites explicitly rather than letting nightly
  fall through to the bare glob: `A && '' || B` yields `B` in a GitHub
  expression, so the fall-through form silently gave every run the same list.
  The bare glob remains a local-run convenience. Quarantining a flaky test = moving
  its file into the `quarantine` suite; it keeps running nightly and never blocks a
  merge — no separate mechanism needed.

- **Periodic Notes 1.x capability.** Periodic Notes 0.x and 1.x share the plugin id `periodic-notes`,
  so 1.x (`1.0.0-beta.3`, installed from GitHub) gets a second capability per version combo. That
  capability runs only `e2e-tests/interop-1x/`, and the main capabilities exclude that directory. Both
  use directory `wdio:exclude` lists, because WDIO replaces `wdio:specs` whenever a suite is named.
  A new spec needing 1.x goes under `e2e-tests/interop-1x/`; a new top-level spec directory must be added
  to the 1.x capability's exclude list.

- **Targeted dev runs:** `--spec ./path/or/pattern` for one file/pattern;
  `--mochaOpts.grep "<title>"` to filter by `describe`/`it` title across files.
- **Documentation screenshots** are the `screenshots` suite (`e2e-tests/screenshots/**/*.shot.ts`). No
  CI job names it and the bare glob matches only `*.e2e.ts`, so no ordinary run rewrites a
  committed image. `npm run docs:screenshots` regenerates every image; `--spec` regenerates one
  page's. A shot spec asserts nothing — its images are reviewed by eye, and the outcomes it
  records under `e2e-tests/.reports/outcomes/` are what a manual page's claims are compared against.
  A spec whose page quotes a date pins the renderer's date to it (`e2e-tests/support/clock.ts`), so a rerun
  on any day reproduces the committed outcomes and images.
  Capture needs a composited window: a Chromium window that is hidden (for example parked on an
  invisible workspace) receives no frame callbacks, so screenshot commands hang with "Timed out
  receiving message from renderer". Run the suite with the Obsidian window visible — on the
  maintainer's Hyprland setup that is the local `~/.local/bin/e2e-run` wrapper (`e2e-run npm run
docs:screenshots`), which is not part of this repository.
- **`.only` gotcha:** `it.only` / `describe.only` does **not** reliably restrict a
  WDIO run (it doesn't pre-scan files) — unlike Vitest. Use `--spec` (+ `--grep`),
  not `.only`.

### Fixtures and isolation

- **Fixture template** — a starting-state vault checked into the repo. Most A/B
  scenarios get their own purpose-built vault (`empty`, `daily`, `journeys`, …);
  migration (C) runs against a single `legacy-v1` fixture whose real legacy
  `data.json` walks the full migration chain; interop (D) uses `templater`.
- **Vault instance** — the running copy a test mutates: a **fresh temp copy of the
  named template per spec file**. Copying is cheap (filesystem, milliseconds);
  the expensive thing is the Obsidian boot.
- **One shared Obsidian process per worker** (`maxInstances` defaults to 2). Two
  run modes map onto this:
  - **`obsidianPage.resetVault(path)`** — replaces the vault's files in place
    **without restarting**. Prefer it between describes that only seed or edit
    notes. Two conditions bound it, and both are narrower than "the same fixture
    is already loaded": it does not touch anything under `.obsidian`, so a
    describe that authors configuration still needs a boot; and it does not
    remount an open view, so a describe whose assertions depend on a freshly
    mounted surface needs one too. `code-blocks` was converted on the first
    reading alone, went red on four decoration assertions, and was reverted.
  - **`browser.reloadObsidian({vault})`** — reboots with a fresh vault copy, and
    is the only way to change the enabled plugin set. Every spec needs at least
    one, to reach its own fixture from the capability's `e2e-empty`: **80 of the
    109 calls are that first switch** and are not removable. A reboot costs about
    **2.0s** on top of the **3.8s** each spec file already pays for its session
    (least squares over the 81 specs of both macOS legs), so a second one into a
    fixture that is already loaded is worth converting and a first one is not.
- **Never reuse the manual `test-vault/`.** It carries a committed, drifting plugin
  copy and unrelated plugins; it stays exactly as-is for hot-reload dev. e2e
  fixtures are dedicated, minimal, and carry no committed `main.js`.

### Asserting and triggering

- **Assert on vault state first.** After an action, read the `.md` files the plugin
  wrote (path, frontmatter, content). For a journal plugin this _is_ the
  user-observable contract. Slice A asserts the created note reaches the expected
  attach frontmatter; slice C asserts the upgraded `data.json` + notes.
- **DOM (via WebdriverIO) only where the render is the feature** — calendar view,
  decorations, modal contents in slice B.
- **No plugin-internals introspection** as an assertion surface (no reading
  `JournalsIndex`/service fields). The index is not the contract; the file it let
  you find is. Sole sanctioned exception: the skeleton's
  `enabledPlugins.has("journals")`, where activation genuinely is the contract.
- **Trigger via `executeCommandById` for A/C** (deterministic, outcome is the
  point); **trigger via real UI clicks for B** (the click path is the point).

#### Menus render two ways

Obsidian's `Menu` is a DOM node on Linux and Windows and an Electron/OS menu on
macOS, where the `nativeMenus` config defaults on. The native rendering puts
nothing in the document, so a `.menu-item-title` assertion cannot fail
informatively — it reads as "menu did not open" whatever actually broke.

`wdio.conf.mts` therefore pins the DOM rendering before every test, so an
ordinary menu spec means the same thing on every OS and a macOS failure is a
finding rather than an artifact.

A spec that needs the _native_ path opts in with `e2e-tests/support/native-menu.ts`,
which flips Obsidian's static and swaps Electron's `buildFromTemplate` for a
capture. That is not a simulation — it is the real native branch of
`showAtPosition`, with only the OS popup replaced by something WebDriver can
read. Because it works on any OS, macOS-only behavior is reproducible on the
Linux PR gate.

The capture also replays what makes the native menu different: it closes first
and delivers the pick afterwards, the reverse of the DOM menu. **Anything whose
result is a value — a promise the pick resolves and the close would cancel —
must be tested under both orderings**, because the two disagree about what a
close means. `e2e-tests/journeys/multi-journal-pick.e2e.ts` is the worked example, one
test per ordering; issue #238 is what it costs to cover only one.

### Waiting and flakiness budget

e2e is a **PR + merge gate**, so flakiness discipline is defined up front:

- **Condition polling only** (`browser.waitUntil(() => …observable outcome…)`).
  **No fixed sleeps.** For slice A this is mandatory: the metadataCache catch-up is
  async and unobservable-by-duration, so we poll vault state until it converges —
  faithfully reproducing the timing the mock fakes.
- **No retries** — a failure fails the run, full stop. Because the gate runs on
  every PR and every merge with zero retry cushion, a flaky test is felt
  immediately and triaged as a bug (test or plugin), not absorbed behind a rerun.
- **Nightly-only quarantine lane** — a test too flaky to stabilize moves to
  nightly with a tracking issue. It is not left flaking on the gate and not
  `.skip`-and-forgotten. Quarantine keeps coverage without eroding gate
  credibility. Mechanism: the `quarantine` WDIO suite (see Grouping and targeted
  runs) — nightly names it, the PR gate doesn't.
- **Bounded, descriptive per-condition timeouts** — fail with "waited 30s for note
  frontmatter to attach", not an anonymous suite-level timeout.

Throughline: flakiness is always **surfaced and triaged**, never absorbed.

### Build input

e2e always installs the **freshly built** `build/` output (`main.js` +
`manifest.json` + `styles.css`). `npm run build` is a prerequisite step of both the
local `test:e2e` script and the CI e2e job. **No committed plugin artifact** is
ever installed into an e2e fixture.

`npm run build` alone yields a loadable, translated plugin: `vite.config.mts`
wires `paraglideVitePlugin` into the build itself, so paraglide compiles as
part of `vite build` — no separate `compile:i18n` step is needed, and the CI
e2e job runs exactly this single command before installing the fixture.

## Authoring conventions

1. **Seam-justification gate.** Every e2e test must fail the question "would
   this pass against the Obsidian fake?" If it would pass against the fake, it
   is misfiled — move it to the unit suite. This is the test-level enforcement of
   "test the seam, not the logic" and the main guard against suite bloat.
2. **Build state the fast way; exercise only the behavior-under-test through its
   real trigger.** Seed preconditions via fixture vault + API (`app.vault.create`,
   `executeCommandById`), never by clicking through the UI. A journey needing five
   notes creates four via API and drives only the fifth through the UI when that
   creation is the point.
3. **One behavior per A/C/D test; journeys are the exception.** A/C/D tests assert
   a single behavior (a failure points to one cause). A B _journey_ is legitimately
   multi-step (create → auto-attach → calendar shows it → reopen → still there) and
   must not be shattered.
4. **Assert the contract, not a proxy.** When the contract is a file, `waitUntil`
   on its frontmatter — not on a DOM element being visible "because it's probably
   done by then." Proxies are where flakes live.
5. **Capture on failure.** An `afterTest` hook saves `browser.takeScreenshot()`
   as a CI artifact and, beside it, a `.log` merging two streams by timestamp: the
   plugin's own records, read off its in-memory buffer through `logSnapshot()`,
   and the renderer console, which carries what the buffer cannot — Obsidian's own
   errors, an uncaught exception, and the `[e2e]` markers the vault helpers write
   as they mutate the vault, so a harness action and the plugin's reaction to it
   read as one story. The plugin's lines also go to the runner's stdout, because a
   headless failure is triaged from the job log before anyone downloads an
   artifact. Chromedriver holds console entries for the life of the session, so a
   spec that reboots in `before` still gets its whole boot trail — the one window a
   failing first test cannot otherwise show. Headless CI flakes are
   near-undebuggable without all of this.

   A failing `before`/`after` hook never reaches `afterTest`, so an `afterHook`
   hook runs the same capture for it, named for the hook's title. Both write two
   lines ahead of the trail: `frames at failure:` (whether the window was still
   producing frames) and `page at failure:`, read with a plain `browser.execute`
   rather than the service's helper — the page URL, `document.readyState`,
   whether `app` exists, the vault name, the loaded plugin ids, and whether
   `wdioObsidianService` is defined. That tells a vault that never opened from a
   boot whose plugins did not load. The trail still ships when the helper is gone:
   only the plugin's half needs it.

   None of that survives a hook or test that _hangs_ to mocha's timeout. wdio
   rejects the body 3 ms before mocha's own timer fires, so the capture starts
   just as mocha fails the runnable and the runner deletes the session; on CI the
   worker exits about ten seconds later, while the capture is still waiting on a
   renderer that will not answer, and nothing prints. So before anything else
   both hooks print `--- commands: <title> ---`: every WebDriver command the
   failing hook or test sent, recorded worker-side by `beforeCommand` /
   `afterCommand` and reset at each `beforeHook` / `beforeTest`, each with its
   arguments (a script's source, collapsed) and how it ended. It needs no browser
   and prints before the first `await`, and the line reading `PENDING for <n> ms`
   names the step that hung. Service commands such as `reloadObsidian` do not
   fire the hooks; what they send — `reloadSession`, the `execute`s behind
   `prepareApp` and `enablePlugin` — does.

   The browser process's own log goes to `e2e-tests/.reports/chromium-<cid>.log`,
   one file per spec file as the junit report is (`--enable-logging=file` with a
   per-session `--log-file`, set in `beforeSession`). Chromium truncates it at
   each launch, so it holds the last boot of that spec file — a spec's
   `reloadObsidian` replaces the file its first boot wrote.

   On Linux the capture also prints two host lines after the command trail, read
   with `ss` and `ps` before any browser call: `x display at failure:`, the
   clients connected to the Xvfb socket by process and pid, and
   `browser processes at failure:`, every Obsidian, Chromium and chromedriver
   process alive with its parent and age. CI runs Xvfb with `-audit 4` and keeps
   its log as `e2e-tests/.reports/xvfb.log`: each client connect and disconnect,
   timestamped, with the client's pid. A relaunch that dies with
   `Missing X server or $DISPLAY` in its Chromium log was refused by a display
   that was still up; a server reset shows in that log as client ids starting
   over at 1.

   Records come from the buffer rather than the console because the WebDriver log
   wire renders console _arguments_ instead of serializing them: a record's fields
   arrive as the bare word `Object`, losing exactly the path or id worth reading.
   Every fixture's `data.json` therefore sets `logging.level` to `debug`, since the
   buffer only holds what the level let through. Two fixtures stay as they are:
   `legacy-v1`, whose payload is a real v1 shape the migration reads, and `empty`,
   which carries no `data.json` at all and must keep answering the first-run
   question.

6. **Read vault state through `app.vault`, not node `fs`.** Assert what Obsidian
   sees in-process (post-metadataCache), not raw bytes on the temp dir — the bytes
   can run ahead of Obsidian's parsed view, which is exactly the timing slice A
   exists to test.
7. **Behavior-named tests, declarative specs.** Specs read as intent
   (`given/when/then` helpers); selector and timing mechanics live in the helper
   layer — plain functions, not page-object classes — never in the spec.

### Selectors (B slices)

Strict **role / text / ARIA** queries by default — for both Obsidian's own chrome
(ribbon, command palette, tabs) and our own view markup. This carries the
component-test convention (no test-only `data-*` attrs; query by role/text) across
to e2e.

**Escape hatch:** a stable `data-*` hook is permitted **only in our own view
components** (markup we control) and **only when role/text genuinely cannot pin the
element** — documented per use, not pre-sprinkled. Obsidian's chrome never gets a
hook (we don't own its markup); there, role/text/ARIA is the only option.

## Execution model

Three deliberate clocks:

| Clock               | Runs                                                                | Notes                                                              |
| ------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Local per-task gate | `test` / `check:types` / `check:lint`                               | **Unchanged** — mock-only and fast. e2e is _not_ in it.            |
| Local on-demand     | `npm run test:e2e`                                                  | A dev runs it when touching the integration seam. Never automatic. |
| CI                  | `pull_request` + `push` to `main` (full suite) + nightly `schedule` | Separate job, **not** wired into `checks.yml`.                     |

The whole stable suite runs on **every PR and every merge to `main`**, on all three
hosts, so there is no longer a reason to split a thin smoke gate from a fuller
nightly pass.

#### Sharding

The PR legs are **split in two by `--shard`**, so each runs half the spec files.
What makes that worth doing is where the time actually goes: measured on the run of
2026-09-08, test bodies were 38% of the Linux suite step and 25% of the Windows one.
The rest is Obsidian process lifecycle — 71 sessions, one per spec file, plus the
~100 `reloadObsidian` boots the specs ask for — which is work that splits across
runners almost linearly. Windows and macOS each cost about 1.4x Linux for identical
work (836s and 833s against 581s on 2026-09-20, summed across both shards), so the
split is aimed at those two. Which of them actually sets the gate is a property of
the split, not of the host — see the next paragraph.

`--shard current/total` slices the spec list **after** suite filtering, contiguously
and by file count rather than by duration, so the halves are only as balanced as the
file order happens to make them. Windows is the flattering case (387s/440s on the run
above); **macOS is not**, and macOS sets the gate. `journeys` is both last in the
suite order and the expensive suite, so a two-way split by file count hands shard 2
the whole of it: 267s against 566s on the run of 2026-09-20. Adding shards is not the
answer — each one re-pays ~75s of setup and spends a macOS runner against the
concurrency cap. Workers are, because WDIO gives each free worker the next spec file
and so balances by duration on its own. Nightly stays unsharded: it already fans out
over the version axis, and its wall clock is nobody's feedback loop.

The nightly run is specifically the defense against **Obsidian** shipping a
breaking change under us — it can go red with zero code change. It is also the only
clock that exercises the **OS matrix** (Windows / macOS / Linux) and the
older-version combos, neither of which the per-PR fast path covers.

It runs at the same worker count as everything else, so it reproduces the per-PR
conditions — but that value depends on a red nightly still meaning something
specific, and two causes now produce one color. **Before concluding that Obsidian
changed, re-dispatch the failing combo at one worker**
(`gh workflow run e2e.yml --ref main -f full_matrix=true -f max_instances=1`): red
again is drift, green is contention. That is one run, and it costs nothing on the
nights the suite is green. A contention failure is still a bug to fix in the test —
see the parallelism bullet — it is simply not the bug nightly exists to find, and
reading it as Obsidian drift sends the search in the wrong direction.

A leg that GitHub never assigned a runner to — macOS capacity, cancelled after 15
minutes with no steps — does not fail `e2e-gate` on the nightly or on a push to `main`.
It tested nothing, so the gate prints a "Not tested" warning naming it and passes only
if every leg that did run was green. Read those warnings before taking a green run as
macOS coverage. On a PR the same leg still fails the gate, so nothing merges, a release
included, without a macOS run.

### Version matrix

Each entry is an `(appVersion, installerVersion)` pair (see Install and version
modes). `appVersion: earliest` resolves the manifest's `minAppVersion`;
`installerVersion: earliest` resolves to the **oldest installer still compatible
with that app version** — so `latest/earliest` is always a real, bootable combo,
never an impossible one. **OS is the PR axis, version is the nightly axis**: the
host differences that break this plugin are platform-shaped (menu rendering, path
separators, popout focus) and a single-OS gate cannot see them, so PR and merge
run `latest/latest` on all three. Nightly multiplies that by the version combos.

| Clock      | OS              | appVersion | installerVersion | Catches                                                                                                                               |
| ---------- | --------------- | ---------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| PR + merge | Win/macOS/Linux | `latest`   | `latest`         | the common, modern case, on every host — fast merge signal                                                                            |
| Nightly    | Win/macOS/Linux | `earliest` | `earliest`       | a contract test, not a real user — proves the advertised `minAppVersion` floor isn't a lie                                            |
| Nightly    | Win/macOS/Linux | `latest`   | `earliest`       | **the common real user**: Obsidian auto-updates the app but not the installer, so a long-time user runs today's JS on an old Electron |

**Beta / Insider** — deferred to phase two. Requires `OBSIDIAN_EMAIL` /
`OBSIDIAN_PASSWORD` as CI secrets **with 2FA disabled**, i.e. a dedicated bot
account, not a personal login. A real goal, not optional polish — drift-detection
is most of what nightly buys.

### Known limitation — desktop only

`manifest.json` sets `isDesktopOnly: false`, but Electron-based e2e only ever
exercises **desktop**. No e2e test validates mobile, and no manual pass does
either — it is spot-checked on a tablet when a report warrants it. Beyond what
unit tests reach, mobile is unverified, and a green e2e suite says **nothing**
about it.

## Roadmap

Sequenced by (value only-real-Obsidian can prove) ÷ (fixture/flakiness cost).
**Build each slice only after the previous is green in CI.**

0. **Walking skeleton (phase 1).** Boot Obsidian (latest stable), install the
   freshly built plugin into a throwaway `empty` fixture, assert
   `enabledPlugins.has("journals")`, tear down. Proves the _pipeline_, tests no
   plugin behavior.
1. **(A) Integration seam — note creation → auto-attach timing.** The mock's
   biggest lie. Minimal fixtures, highest "only real Obsidian can catch this"
   value.
2. **(C) Migration v1/v2 → v3.** High value, delivered against a curated real
   legacy-vault fixture.
3. **(D) Templater interop.** Requires installing the real Templater plugin into
   the fixture (community registry, pinned to a version compatible across the
   Obsidian matrix, enabled per-boot). The plugin has no community-Calendar
   interop, so the slice is Templater-only. Cursor jump is gated behind Templater's
   `auto_jump_to_cursor` setting (the fixture enables it), matching v2 and
   Templater's own create-from-template flow — not a plugin bug.
4. **(B) Full click-through journeys.** Flakiest and slowest; rides on
   infrastructure the earlier slices hardened — real-DOM render across the view
   leaf, code blocks, decorations, and settings, decomposed by mount context. The
   full `journeys` suite runs on every PR and merge (it is fast enough), with the
   OS + version matrix layered on nightly.

### Phase 1 — definition of done

`wdio-obsidian-service` boots Obsidian (latest stable), installs the freshly-built
plugin into an `empty` fixture, asserts `enabledPlugins.has("journals")`, and tears
down — **green in a `pull_request` GitHub Actions job under xvfb**, with
`npm run test:e2e` running it locally. Zero plugin behavior tested yet. This is the
finish line that unblocks slices A→B.
