import eslint from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import eslintConfigPrettier from "eslint-config-prettier";
import pluginVue from "eslint-plugin-vue";
import vueParser from "vue-eslint-parser";
import eslintPluginUnicorn from "eslint-plugin-unicorn";
import cspellConfigs from "@cspell/eslint-plugin/configs";
import eslintComments from "@eslint-community/eslint-plugin-eslint-comments/configs";
import vitest from "@vitest/eslint-plugin";
import importX from "eslint-plugin-import-x";
import obsidianmd from "eslint-plugin-obsidianmd";
import mocha from "eslint-plugin-mocha";
import testingLibrary from "eslint-plugin-testing-library";

const noRawError = {
  selector: "NewExpression[callee.name='Error']",
  message: "Throw a named Error subclass instead of raw `new Error()`.",
};

const noStrayDefineModal = {
  selector: "CallExpression[callee.name='defineModal']",
  message: "`defineModal()` is only allowed in `<feature>/ui/modals.ts`. Move the modal definition there.",
};

const noViMock = {
  selector: "CallExpression[callee.object.name='vi'][callee.property.name='mock']",
  message:
    "vi.mock replaces the module for every later file sharing the worker's registry. Rename this file to *.isolated.test.ts so it runs in its own.",
};

// The campaign selectors minus the isolation ban, for `*.isolated.test.ts`. Why the sets split,
// and what each selector below is narrowed against, is in docs/unit-testing-strategy.md#enforcement.
const harnessTestSelectors = [
  {
    selector: "NewExpression[callee.name='Container']",
    message: "Build the container with testContainer() from @/testing.",
  },
  {
    // Second branch covers the `it.each(...)(...)` / `describe.each(...)(...)` shape,
    // where the hook name sits one call deeper.
    selector:
      ":matches(CallExpression[callee.name=/^(it|test|beforeEach|beforeAll|afterEach|afterAll)$/], CallExpression[callee.callee.property.name='each']) MemberExpression[object.callee.property.name='register'][property.name=/^use(Value|Class|Factory|Existing)$/]",
    message: "Pass a feature CORE/UI module to testContainer({ modules }) instead of registering by hand.",
  },
  {
    // Closed on purpose: widen the entity list when a feature's testing.ts gains a fixture.
    selector:
      "FunctionDeclaration[id.name=/^(make|build|seed|create)(Journal|Command|View|Shelf|CalendarDecoration|Decoration|Config|Condition|Style|ScannedNote|NavSegment|ToolbarItem)/]",
    message: "Entity fixtures live in the feature's testing.ts — use fixedJournal/customJournal/buildShelf.",
  },
  {
    selector:
      "Program:has(ImportDeclaration[source.value='@/testing']) ImportDeclaration[source.value='@testing-library/vue'] ImportSpecifier[imported.name='render']",
    message: "This file already builds a harness — mount through harness.render, which binds the injector for you.",
  },
];

// Rule options replace rather than merge, so a block covering a non-isolated glob has to carry
// the isolation ban itself, and a block that re-lists some selectors must re-list them all.
// Dropping one here is silent: see the modals regression cited in docs/unit-testing-strategy.md.
const campaignTestSelectors = [noViMock, ...harnessTestSelectors];

// `initLocale()` runs inside `onload()`, long after the import graph has evaluated, so a message
// resolved at module scope freezes in the base locale for every user. Calls inside a function body
// (including arrows and getters) and class field initializers run later, so they are exempt.
// `.vue` files are exempt too: `<script setup>` bodies read as module scope in the AST but execute
// per component instance.
// `src/calendar/` owns every moment access. Banning the bare `moment` package alone left the
// loophole open, since Obsidian re-exports moment and that is how the plugin actually reaches it —
// so both specifiers are restricted, and `src/calendar/` is where the exemption lives.
const bareMomentImport = {
  name: "moment",
  message: "Import moment via the calendar abstraction; do not depend on moment directly.",
};

const obsidianMomentImport = {
  name: "obsidian",
  importNames: ["moment"],
  message:
    "Obsidian re-exports moment; reach it through the calendar abstraction instead — `localMoment()` for a date, `Calendar` for week config, `localeData()` for names and parse patterns.",
};

const momentImportPaths = [bareMomentImport, obsidianMomentImport];

// The host's MCP schemas are zod 3, but Journals ships none: tool shapes are forged from valibot
// (src/api/local-rest-api/zod3-shape.ts). These packages are dev-only, for the contract test.
const hostSchemaMessage = "Dev-only: the MCP contract test uses it; production source forges the shapes from valibot.";
const hostSchemaImports = ["zod", "zod-to-json-schema", "@modelcontextprotocol/sdk"].map((name) => ({
  name,
  allowTypeImports: true,
  message: hostSchemaMessage,
}));
const hostSchemaSubpathImport = {
  group: ["zod/*", "zod-to-json-schema/*", "@modelcontextprotocol/sdk/*"],
  allowTypeImports: true,
  message: hostSchemaMessage,
};
// no-restricted-imports never sees an `import()` expression.
const noHostSchemaDynamicImport = {
  selector: "ImportExpression[source.value=/^(zod|zod-to-json-schema|@modelcontextprotocol\\/sdk)/]",
  message: hostSchemaMessage,
};

// `NoteFileService` is the single place a raw `TFile` leaves the host layer, and it exists
// only so the public API can hand integrators one. Every other consumer takes the domain
// `Note` from `NotesService`; the exemption below is `src/api/` and the host itself.
const noteFileServiceImport = {
  group: ["**/host/internal/note-file-service"],
  message:
    "NoteFileService is the single TFile escape hatch and belongs to src/api only. Use NotesService and the domain `Note` instead.",
};

const noEagerMessage = {
  selector:
    "CallExpression[callee.object.name='m']:not(:function CallExpression):not(PropertyDefinition CallExpression)",
  message:
    "`m.*()` at module scope resolves to the base locale because `initLocale()` runs in `onload()`. Wrap it in a factory called at use time.",
};

// `Container.override` exists for the test host boundary (src/testing.ts) and is defined and
// tested under src/infrastructure/di/**; production wiring registers once, in a module. ESLint
// selectors can't see types, so this also matches any other object's `.override(...)` method —
// accepted, since none exists in this codebase today.
const noProductionOverride = {
  selector: "CallExpression[callee.property.name='override'][callee.object.type!='ThisExpression']",
  message: "Container.override exists for the test host boundary. Production wiring registers once, in a module.",
};

// The `/// <reference types="node" />` in Express's type dependencies (see CLAUDE.md, "Lint and
// tooling") makes these typecheck across the whole program, but Obsidian mobile has no Node runtime to back them.
const noNodeGlobalsMessage =
  "Obsidian mobile has no Node runtime. This only typechecks because Express's type dependencies pull Node's globals into the program (see CLAUDE.md, \"Lint and tooling\").";
const noNodeGlobals = ["Buffer", "process", "require", "global", "__dirname", "__filename", "module"].map((name) => ({
  name,
  message: noNodeGlobalsMessage,
}));

// Rule options replace rather than merge, so the block below must re-list the preset's own
// `fetch`/`localStorage`/`app` bans. Its options array carries a stray "warn" string among the
// entries, which would ban a global named `warn` if spread in as-is.
const presetRestrictedGlobals = [...obsidianmd.configs.recommended]
  .map((config) => config.rules?.["no-restricted-globals"])
  .findLast(Array.isArray)
  .slice(1)
  .filter((entry) => typeof entry === "object");

// eslint-plugin-obsidianmd lints LICENSE as plain text, and unicorn's rules refuse any language but JS.
const codeFiles = ["**/*.{js,mjs,cjs,ts,mts,cts,vue}"];

export default [
  {
    ignores: [
      "packages/**",
      "**/build/**",
      "**/test-vault/**",
      "**/perf-vault/**",
      "**/*.mjs",
      "**/*.json",
      "src/i18n/paraglide/**",
      "coverage/**",
      ".obsidian-cache/**",
      // The VitePress `.mts` files under docs/user/.vitepress are in no tsconfig, so linting them
      // would pull a fresh path into the project service for no benefit.
      "docs/**",
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.strict,
  ...tseslint.configs.stylistic,
  ...tseslint.configs.recommendedTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  cspellConfigs.recommended,
  eslintConfigPrettier,
  ...pluginVue.configs["flat/recommended"].map((cfg) => ({ ...cfg, files: cfg.files ?? ["**/*.vue"] })),
  { ...eslintPluginUnicorn.configs.recommended, files: codeFiles },
  eslintComments.recommended,
  importX.flatConfigs.recommended,
  importX.flatConfigs.typescript,
  {
    settings: {
      "import-x/resolver": {
        typescript: { project: ["tsconfig.app.json", "tsconfig.node.json"], noWarnOnMultipleProjects: true },
      },
    },
  },
  ...obsidianmd.configs.recommended,
  {
    files: ["*.config.{ts,mts,cts}", "vite.config.mts", "vitest.config.mts"],
    rules: {
      ...Object.fromEntries(Object.keys(obsidianmd.rules).map((rule) => [`obsidianmd/${rule}`, "off"])),
      // A config module is one top-level `defineConfig()` call by design.
      "unicorn/no-top-level-side-effects": "off",
    },
  },
  {
    languageOptions: {
      // `extraFileExtensions` must carry the same value for every linted file, `.vue` or not.
      // typescript-eslint pushes it to the project service per file, and any change calls
      // TypeScript's `reloadProjects()`, which rebuilds every open program from scratch —
      // so declaring it only on the `.vue` block makes each .ts/.vue alternation a full reload.
      parserOptions: { projectService: true, extraFileExtensions: [".vue"] },
      globals: { ...globals.node },
    },
  },
  {
    files: ["**/*.vue"],
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        parser: tseslint.parser,
        projectService: true,
        extraFileExtensions: [".vue"],
      },
    },
    rules: {
      "vue/multi-word-component-names": "error",
    },
  },
  {
    files: codeFiles,
    rules: {
      "no-console": "error",

      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      "@typescript-eslint/no-dynamic-delete": "off",
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
      "@typescript-eslint/no-import-type-side-effects": "error",

      "vue/max-attributes-per-line": "off",
      "vue/singleline-html-element-content-newline": "off",
      "vue/html-self-closing": "off",
      "vue/html-indent": "off",

      "unicorn/prefer-structured-clone": "off",
      "unicorn/filename-case": ["error", { cases: { kebabCase: true, pascalCase: true }, checkDirectories: false }],
      "unicorn/relative-url-style": ["error", "always"],
      "unicorn/no-unreadable-array-destructuring": "off",
      // Obsidian API surface uses `null` heavily; staying off is intentional.
      "unicorn/no-null": "off",
      "unicorn/name-replacements": [
        "error",
        {
          replacements: {
            e: { event: false },
            el: false,
            err: false,
            props: false,
            ref: false,
            attrs: false,
            i: false,
            env: false,
            fn: false,
            // `Repository` is the deliberate descriptive form; do not abbreviate to `Repo`.
            repository: false,
            // Abbreviations worth expanding, but renaming them collides with existing
            // `command`/`config`/`dependency` identifiers; deferred to a dedicated pass.
            cfg: false,
            cmd: false,
            dep: false,
          },
        },
      ],
      "unicorn/no-array-callback-reference": "off",
      "unicorn/prefer-global-this": "off",

      // Rules newly added to unicorn's recommended set (v65–v68) that are not adopted:
      // they impose stylistic opinions on a working codebase or fight deliberate patterns.
      "unicorn/no-this-outside-of-class": "off", // fights `attempt.in(this, function*)` do-notation
      "unicorn/no-nonstandard-builtin-properties": "off", // false positives on Symbol.dispose/asyncDispose
      "unicorn/prefer-iterator-to-array": "off", // Iterator#toArray() is ES2025; runtime-support risk
      "unicorn/prefer-await": "off", // Result/AsyncResult pipelines compose `.then`/`.catch` deliberately
      "unicorn/consistent-boolean-name": "off",
      "unicorn/max-nested-calls": "off",
      "unicorn/no-non-function-verb-prefix": "off",
      "unicorn/no-top-level-assignment-in-function": "off",
      "unicorn/no-declarations-before-early-exit": "off",
      "unicorn/no-break-in-nested-loop": "off",
      "unicorn/prefer-scoped-selector": "off",
      "unicorn/prefer-private-class-fields": "off",
      "unicorn/prefer-minimal-ternary": "off",
      // All `.sort()`/`.toSorted()` sites sort strings deliberately (folder/file/icon
      // pickers); the rule only catches numeric-sorted-as-string, of which there are none.
      "unicorn/require-array-sort-compare": "off",
      // `Number.parseInt(x, 10)` is used for its leniency/truncation; `Number()` is not equivalent.
      "unicorn/prefer-number-coercion": "off",
      // Replacing `===` chains with `.includes()` drops the union narrowing the call sites rely on.
      "unicorn/prefer-includes-over-repeated-comparisons": "off",

      // Rules newly added to unicorn's recommended set in v73, likewise not adopted:
      // `.then(onOk, onErr)` is the thenable contract AsyncResult implements, and moving
      // rejection handling into `.catch()` would also swallow throws from the ok handler.
      "unicorn/prefer-then-catch": "off",
      // Expanding one-line `/** … */` and `/* no-op */` into three lines fights the terse
      // comment style the codebase keeps.
      "unicorn/single-line-block-comment-style": "off",
      // Reordering `&&`/`||` operands by "simplicity" puts the incidental guard ahead of the
      // domain-meaningful check at every site it flags.
      "unicorn/prefer-simple-condition-first": "off",

      // Rule changes from v75–v76, likewise not adopted.
      // Since v75 this flags every `if (x) return a; return b;` and cannot tell a choice
      // between two values from a guard that rejects before the happy path — it folds
      // error returns (including `yield*` exits) into value expressions.
      "unicorn/prefer-ternary": "off",
      // Merging consecutive guards into one `||` blurs guards that reject for distinct reasons.
      "unicorn/prefer-combined-guards": "off",
      // Inverting an optional trailing step into a guard means a statement later appended to
      // the function is silently skipped whenever the guard exits.
      "unicorn/prefer-early-return": "off",
      // `Set#isDisjointFrom` and friends and `Map.groupBy` postdate the mobile WebViews the
      // manifest still admits; same runtime-support risk as `prefer-iterator-to-array`.
      "unicorn/prefer-set-methods": "off",
      "unicorn/prefer-group-by": "off",

      // Rules newly added to unicorn's recommended set in v78, likewise not adopted.
      // Strips the ` * ` prefix from every multi-line JSDoc, including those `build:api` publishes.
      "unicorn/no-asterisk-prefix-in-documentation-comments": "off",
      // Counts call sites, so it bakes into a helper whatever its one caller passes today and
      // takes the value out of the test that reads it.
      "unicorn/no-unnecessary-parameters": "off",
      // Unwrapping `cond ? [x] : []` to `cond ? x : []` breaks the filter-map pairing.
      "unicorn/no-unnecessary-array-flat-map": "off",
      // A default applies only to `undefined`; the `||` and `??` sites it flags also cover `""`
      // and `null` (legacy settings), so the rewrite is not equivalent.
      "unicorn/prefer-default-parameters": "off",

      // Rule newly added to unicorn's recommended set in v79, likewise not adopted.
      // Moves single-use type aliases into the function bodies that use them, away from the
      // module-level declarations they sit beside.
      "unicorn/prefer-smaller-scope": "off",

      // Rule newly added to unicorn's recommended set in v80, likewise not adopted.
      // Its options-object detection matches any record-like trailing type, so it flags the
      // `inject()`-defaulted DI constructors and data parameters such as `frontmatter`.
      "unicorn/prefer-options-parameter": "off",

      "no-restricted-imports": [
        "error",
        {
          paths: [...momentImportPaths, ...hostSchemaImports],
          patterns: [noteFileServiceImport, hostSchemaSubpathImport],
        },
      ],
      "no-restricted-syntax": ["error", noRawError, noStrayDefineModal],

      "@eslint-community/eslint-comments/no-use": ["error", { allow: [] }],

      "import-x/no-cycle": "error",
      "import-x/order": [
        "error",
        {
          groups: ["builtin", "external", "internal", "parent", "sibling", "index", "object", "type"],
          pathGroups: [{ pattern: "@/**", group: "internal", position: "before" }],
          pathGroupsExcludedImportTypes: ["builtin"],
          "newlines-between": "always",
          alphabetize: { order: "asc", caseInsensitive: true },
        },
      ],
      "import-x/newline-after-import": "error",

      "@cspell/spellchecker": ["error", { checkComments: true, autoFix: false }],
    },
  },
  {
    // Plugin sources are what the locale-freeze guard protects; test and e2e modules are
    // imported by a runner that has already picked a locale. Container.override is defined
    // and tested under src/infrastructure/di/**, so that directory is exempt from the
    // override-ban selector below.
    files: ["src/**/*.ts"],
    ignores: ["src/infrastructure/di/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        noRawError,
        noStrayDefineModal,
        noEagerMessage,
        noProductionOverride,
        noHostSchemaDynamicImport,
      ],
    },
  },
  {
    // `noEagerMessage` is omitted deliberately: a `<script setup>` body reads as module scope
    // in the AST but executes per component instance, so it would be a guaranteed false
    // positive here. The rest is re-listed because rule options replace rather than merge.
    files: ["src/**/*.vue"],
    ignores: ["src/infrastructure/di/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        noRawError,
        noStrayDefineModal,
        noProductionOverride,
        noHostSchemaDynamicImport,
      ],
    },
  },
  {
    // Plugin source only — never the test/*.testing.ts fakes and harness, which are excluded here
    // the same way the campaign selectors exclude them elsewhere in this file, and which may
    // legitimately need a Node shim (see the `declare const process` in the two
    // `*.isolated.test.ts` files that assert on `process.on("unhandledRejection", ...)`).
    files: ["src/**/*.ts", "src/**/*.vue"],
    ignores: [
      "**/*.test.ts",
      "**/*.bench.ts",
      "**/testing.ts",
      "**/*.testing.ts",
      "**/testing/**",
      "vitest.setup.ts",
      "vitest.setup.shared.ts",
    ],
    rules: {
      "no-restricted-globals": ["error", ...presetRestrictedGlobals, ...noNodeGlobals],
    },
  },
  {
    // e2e specs and the WebdriverIO config are not part of the plugin bundle:
    // Mocha drives them, `WebdriverIO` is an ambient type namespace, and `e2e`/
    // `wdio`/`conf` are intentional domain names, not abbreviations to expand.
    files: ["e2e-tests/**/*.ts", "wdio.conf.mts"],
    plugins: { mocha },
    languageOptions: {
      globals: { ...globals.mocha, WebdriverIO: "readonly" },
    },
    rules: {
      ...mocha.configs.recommended.rules,
      ...Object.fromEntries(Object.keys(obsidianmd.rules).map((rule) => [`obsidianmd/${rule}`, "off"])),
      "unicorn/name-replacements": "off",
      // A forgotten `.only` silently shrinks the CI run, so fail the lint gate on it.
      "mocha/no-exclusive-tests": "error",
      "mocha/no-pending-tests": "error",
      // Timeouts are configured globally in wdio.conf.mts, never via `this.timeout()`
      // inside a spec, so arrow callbacks carry no `this`-binding hazard here.
      "mocha/no-mocha-arrows": "off",
    },
  },
  {
    // The obsidianmd preset also sets this core rule to steer plugin code from `fetch` to
    // `requestUrl`. This spec calls the REST host from the Mocha process, where `requestUrl`
    // does not exist.
    files: ["e2e-tests/interop/local-rest-api.e2e.ts"],
    rules: {
      "no-restricted-globals": "off",
    },
  },
  {
    // Shared e2e helper modules (not spec files) export surface builders, fixtures,
    // and parameterized suite runners. Turn off the mocha rules that only make sense
    // for top-level spec entry points.
    files: ["e2e-tests/**/*.ts"],
    ignores: ["e2e-tests/**/*.e2e.ts", "e2e-tests/**/*.shot.ts"],
    rules: {
      // Helper modules are not spec entry points; exports are their public API.
      "mocha/no-exports": "off",
    },
  },
  {
    files: ["e2e-tests/**/*.e2e.ts", "e2e-tests/**/*.shot.ts"],
    rules: {
      // Suite-runner calls (e.g. assertDecorationMatrix()) inside describe are the
      // intended programmatic-suite pattern; no-setup-in-describe cannot distinguish
      // them from accidental setup, so it is disabled for spec files only.
      "mocha/no-setup-in-describe": "off",
    },
  },
  {
    files: [
      "**/*.test.ts",
      "**/*.bench.ts",
      "**/testing.ts",
      "**/*.testing.ts",
      "**/testing/**",
      "vitest.setup.ts",
      "vitest.setup.shared.ts",
    ],
    plugins: { vitest },
    rules: {
      ...vitest.configs.recommended.rules,
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/unbound-method": "off",
      "@typescript-eslint/no-invalid-void-type": "off",
      "unicorn/no-useless-undefined": "off",
      // Test mocks push to capture arrays as fire-and-forget arrow bodies; the discarded
      // length return is harmless here, and production code keeps the rule's protection.
      "unicorn/no-return-array-push": "off",
      // Tests probe that monadic `Option.filter`/etc. ignore their return; not array methods.
      "unicorn/no-unused-array-method-return": "off",
      // `splice(0)` deliberately drains-and-snapshots a listener array mid-iteration.
      "unicorn/no-unnecessary-splice": "off",
      // A fixture's escape is how it spells the exact code point under test; a constant
      // named for that code point says the same thing one hop further away.
      "unicorn/no-magic-escape-sequences": "off",
      "no-restricted-syntax": "off",
      // Fixtures build dates directly, without the plugin's locale coupling.
      "no-restricted-imports": "off",
      // Obsidian's DOM API describes plugin runtime code. Test scaffolding builds detached
      // elements under happy-dom, where `createDiv`/`activeDocument` do not exist — and both
      // rules autofix, so `--fix` would rewrite a passing test into a ReferenceError.
      // `vitest.setup.ts` is the shim that defines those helpers, so it has to reach for
      // `document.createElement` itself.
      "obsidianmd/prefer-active-doc": "off",
      "obsidianmd/prefer-create-el": "off",
      "vitest/expect-expect": ["error", { assertFunctionNames: ["expect", "expectTypeOf", "expectOk", "expectErr"] }],
    },
  },
  {
    // Component tests query through `screen`/`within` and the accessibility tree; reaching past a
    // found element into the DOM (`querySelector`, `closest`, `parentElement`) is banned so a test
    // names what the user perceives. Asserting a *class* is still correct where the class is the
    // rendered contract — decorations paint `.decoration-corner`, themes and user CSS snippets key
    // on it — so those assertions stay, reached through `getByTestId(...)` and read off
    // `.classList` rather than a selector.
    files: [
      "**/*.test.ts",
      "**/*.bench.ts",
      "**/testing.ts",
      "**/*.testing.ts",
      "**/testing/**",
      "vitest.setup.ts",
      "vitest.setup.shared.ts",
    ],
    ...testingLibrary.configs["flat/vue"],
    rules: {
      ...testingLibrary.configs["flat/vue"].rules,
      // Unsatisfiable in this repo, not a style preference: the rule accepts only `view` or
      // `utils` for a render result, `unicorn/name-replacements` rejects `utils` and demands
      // `utilities`, and `view` is a domain noun here — tests hold real View entities in a
      // variable of that name. The suite's own convention is `result`/`utilities`.
      "testing-library/render-result-naming-convention": "off",

      // Deferred, not rejected: 641 sites across 56 files still reach past a found element into
      // the DOM. They convert, and the conversion is worth doing — a role query asserts the
      // accessible structure a class selector is blind to. The order that works, established on
      // NotesMonthView: prefer `getByRole` (the calendar grid already carries grid/row/
      // columnheader/rowheader/gridcell), then `within(row).getByRole(...)` for controls inside a
      // setting row, then `getByLabelText` — adding the label to the component where one is
      // missing, which is the same defect vuejs-accessibility/form-control-has-label reports.
      // `data-testid` is the last rung, for elements with no accessible identity at all
      // (decoration marks, `aria-hidden` blank cells). Focus assertions become
      // `expect(el.matches(":focus")).toBe(true)` — verified to work under happy-dom, so no
      // jest-dom dependency is needed. Turn both on once the last file is converted.
      "testing-library/no-node-access": "off",
      "testing-library/no-container": "off",
    },
  },
  {
    // `no-debugging-utils` matches any `.debug()` member call, and this file exercises our own
    // logger's debug level. Inline eslint-disable comments are banned repo-wide
    // (eslint-comments/no-use), so the opt-out lives here.
    files: ["src/infrastructure/logger/*.test.ts"],
    rules: {
      "testing-library/no-debugging-utils": "off",
    },
  },
  {
    // The setup files are where cleanup is owned — `no-manual-cleanup` assumes the runner does it
    // for you, and with these globals-free vitest projects that is exactly what this registration
    // makes true.
    files: ["vitest.setup.ts", "vitest.setup.shared.ts"],
    rules: {
      "testing-library/no-manual-cleanup": "off",
    },
  },
  {
    files: ["**/*.test.ts"],
    ignores: ["**/*.isolated.test.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.object.name='vi'][callee.property.name='mock']",
          message:
            "vi.mock replaces the module for every later file sharing the worker's registry. Rename this file to *.isolated.test.ts so it runs in its own.",
        },
      ],
    },
  },
  {
    // Must sit after the two test blocks above. Enrollment, and why `src/infrastructure/**`
    // is permanently exempt, are in docs/unit-testing-strategy.md#enforcement.
    files: ["src/**/*.test.ts"],
    ignores: ["**/*.isolated.test.ts", "src/infrastructure/**"],
    rules: {
      "no-restricted-syntax": ["error", ...campaignTestSelectors],
    },
  },
  {
    // Must sit after the campaign block, which ignores this glob.
    files: ["src/**/*.isolated.test.ts"],
    ignores: ["src/infrastructure/**"],
    rules: {
      "no-restricted-syntax": ["error", ...harnessTestSelectors],
    },
  },
  {
    // moment is available transitively through the "obsidian" devDependency (which pins its own
    // "moment"), not declared directly; the ordinal round-trip, native-digit and moment-locale tests
    // need the real locale data from these subpath imports for their assertions to mean anything.
    files: [
      "src/templates/kinds.isolated.test.ts",
      "src/**/*.native-digits.isolated.test.ts",
      "src/**/*.moment-locale.isolated.test.ts",
    ],
    rules: {
      "import/no-extraneous-dependencies": "off",
    },
  },
  {
    // getSettingDefinitions() needs Obsidian 1.13.0 and the manifest floor is 1.8.7, so
    // display()/hide() stay production's only rendering path and this test exercises exactly
    // what Obsidian invokes. Inline eslint-disable comments are banned repo-wide
    // (eslint-comments/no-use), so the carve-out lives here instead, the same shape as the
    // Promise.withResolvers / no-invalid-void-type carve-out.
    files: ["src/settings/ui/plugin-setting-tab.test.ts"],
    rules: {
      "@typescript-eslint/no-deprecated": "off",
    },
  },
  {
    // obsidian-local-rest-api 5.1.0 registers MCP tools through the SDK's deprecated
    // `McpServer.tool` overload, whose argument sniffing is what the contract tests pin, so both
    // must make that same call.
    files: ["src/api/local-rest-api/zod3-shape.test.ts", "src/api/local-rest-api/tools.contract.test.ts"],
    rules: {
      "@typescript-eslint/no-deprecated": "off",
    },
  },
  {
    // The other half of that same version floor: the rule wants getSettingDefinitions() so the
    // settings appear in Obsidian's search, and that API is 1.13.0. Revisit when minAppVersion
    // reaches 1.13 — this is a deferred feature, not a rule we disagree with.
    files: ["src/settings/ui/plugin-setting-tab.ts"],
    rules: {
      "obsidianmd/settings-tab/prefer-setting-definitions": "off",
    },
  },
  {
    files: ["src/infrastructure/logger/console-sink.ts"],
    rules: {
      // ConsoleSink is the single, intentional bridge from LogSink to the
      // DevTools console; the global ban on console.* applies everywhere else.
      // `obsidianmd/rule-custom-message` wraps `no-console` in this plugin's
      // ruleset, so both must be off to silence the warning.
      "no-console": "off",
      "obsidianmd/rule-custom-message": "off",
    },
  },
  {
    files: ["wdio.conf.mts", "e2e-tests/support/vault.ts", "e2e-tests/journeys/mark-limit.e2e.ts"],
    rules: {
      // The e2e failure dump is a console artifact by design: the runner writes the plugin's
      // log trail to its own stdout, and the vault helpers mark the renderer console so a
      // harness action and the plugin's reaction to it read as one ordered story. mark-limit
      // records its pointer trail there for a nightly-only failure.
      "no-console": "off",
    },
  },
  {
    files: ["src/infrastructure/result/async-result.ts"],
    rules: {
      // AsyncResult intentionally implements PromiseLike; `then` is the documented surface.
      "unicorn/no-thenable": "off",
    },
  },
  {
    // The two character classes here are copied byte-for-byte from Obsidian's own app.js so
    // this count matches the status bar exactly; rewriting the `\uXXXX` escapes to code point
    // escapes would defeat the point of a byte-for-byte transcription.
    files: ["src/infrastructure/host/internal/note-size.ts"],
    rules: {
      "unicorn/prefer-unicode-code-point-escapes": "off",
    },
  },
  {
    files: ["src/settings/legacy/old-shapes.ts"],
    rules: {
      // Frozen snapshot of legacy persisted shapes; `calendar.global` is a data
      // field name, not the JS global object the rule means to catch.
      "obsidianmd/no-global-this": "off",
    },
  },
  {
    // Drops `noStrayDefineModal` — this is where modal definitions belong. The rest is
    // re-listed because rule options replace rather than merge.
    files: ["**/ui/modals.ts", "src/infrastructure/host/modals/**/*.ts"],
    rules: {
      "no-restricted-syntax": ["error", noRawError, noEagerMessage, noProductionOverride, noHostSchemaDynamicImport],
    },
  },
  {
    files: ["src/calendar/**/*.ts"],
    rules: {
      // The calendar module IS the abstraction, so `import { moment } from "obsidian"` belongs
      // here and nowhere else. The bare-package ban still applies.
      "no-restricted-imports": [
        "error",
        {
          paths: [bareMomentImport, ...hostSchemaImports],
          patterns: [noteFileServiceImport, hostSchemaSubpathImport],
        },
      ],
    },
  },
  {
    files: ["src/**/*.vue"],
    ignores: ["src/**/ui/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Program",
          message: "Vue SFCs must live under a <feature>/ui/ directory.",
        },
      ],
    },
  },
  {
    files: ["src/**/*.flow.ts", "src/**/*.flow.test.ts"],
    ignores: ["src/**/flows/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Program",
          message: "Flow files (`*.flow.ts`) must live under a <feature>/flows/ directory.",
        },
      ],
    },
  },
  {
    // Benchmarks are `test()` bodies that register `bench()` registrations and never
    // assert, and `bench.compare()` takes registrations rather than a title string.
    files: ["**/*.bench.ts"],
    rules: {
      "vitest/expect-expect": "off",
      "vitest/valid-title": "off",
    },
  },
  {
    files: ["src/**/*.ts"],
    ignores: ["**/*.test.ts", "**/*.bench.ts", "src/i18n/paraglide/**"],
    rules: {
      "unicorn/filename-case": ["error", { case: "kebabCase", checkDirectories: false }],
    },
  },
  {
    files: ["src/**/*.vue"],
    rules: {
      "unicorn/filename-case": ["error", { case: "pascalCase", checkDirectories: false }],
    },
  },
  {
    // The two directories the TFile escape hatch is for: the API that returns one, and the
    // host layer that owns it.
    files: ["src/api/**/*.ts", "src/infrastructure/host/**/*.ts"],
    // Listed after the test block, so without this it would switch the rule back on for tests.
    ignores: ["**/*.test.ts", "**/testing.ts", "**/*.testing.ts", "**/testing/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: [...momentImportPaths, ...hostSchemaImports], patterns: [hostSchemaSubpathImport] },
      ],
    },
  },
  {
    // Copied verbatim into the published packages/api/index.d.ts, so it may reference
    // nothing a consumer does not have. The moment someone imports a branded type here,
    // the published types break at *their* typecheck, not ours.
    files: ["src/api/public-api.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["*", "!obsidian"],
              message:
                'public-api.ts is copied verbatim into the published .d.ts. Only `import type { TFile } from "obsidian"` is allowed.',
            },
          ],
        },
      ],
    },
  },
  {
    // The hand-written Obsidian fake the unit suite runs against. It *is* the `obsidian` module
    // as far as every `src/` import is concerned, so the rules that route code through the real
    // one, or through the calendar abstraction, are circular here and nothing else in the tree
    // is in that position.
    files: ["src/infrastructure/host/obsidian.testing.ts"],
    rules: {
      // The fake cannot import moment from itself. It re-exports the copy `obsidian` pins as its
      // own exact dependency (2.29.4), which is the point: the suite runs the same moment the
      // plugin will at runtime. Declaring moment here instead would add a second version source
      // that npm silently resolves to a second copy the day obsidian's pin moves.
      "no-restricted-imports": "off",
      "@typescript-eslint/no-restricted-imports": "off",
      "import/no-extraneous-dependencies": "off",
      // A fake's no-op methods are its API surface, not an unfinished body.
      "@typescript-eslint/no-empty-function": "off",
      // `__testing.reset()` iterates copies because `close()`/`hide()` splice the element out of
      // the very array being walked. The rule reads the spread as redundant and autofixes it to
      // the live array, which would skip every other entry — a silent break of the reset every
      // test depends on.
      "unicorn/no-useless-spread": "off",
      // Members follow Obsidian's own class shape so the fake reads against the real API docs;
      // private bookkeeping sits where it is relevant, not hoisted above the public surface.
      "unicorn/consistent-class-member-order": "off",
      // Same reason `prefer-active-doc` and `prefer-create-el` are off for tests: those rules
      // describe plugin runtime code, and this file is the host it runs against.
      "obsidianmd/prefer-window-timers": "off",
    },
  },
  {
    // Read docs/user off disk (node:fs/path/url) to check it against the plugin's fence
    // definitions and calendar variable catalog; they run only under vitest/CI, never inside a vault,
    // so the mobile-safety rule against Node built-ins does not apply the way it does to plugin code.
    files: ["src/code-blocks/manual-fences.test.ts", "src/notes-calendar/appearance/manual-variables.test.ts"],
    rules: {
      "obsidianmd/no-nodejs-modules": "off",
      // The variables page's examples are compared with the fixture vault snippets that run them.
      "obsidianmd/hardcoded-config-path": "off",
    },
  },
  {
    // Compares the committed e2e gate snippet, a file in a fixture vault's config folder, with the
    // catalog. Same reasoning as above: a vitest-only read of a repository path, not a vault's.
    files: ["src/notes-calendar/appearance/gate-snippet.test.ts"],
    rules: {
      "obsidianmd/no-nodejs-modules": "off",
      "obsidianmd/hardcoded-config-path": "off",
    },
  },
];
