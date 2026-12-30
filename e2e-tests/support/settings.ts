import { $, browser } from "@wdio/globals";

import { m } from "../../src/i18n/paraglide/messages.js";

const PLUGIN_ID = "journals";

// The settings panel is itself an Obsidian modal (a .modal-container wrapping .mod-settings),
// so a plugin dialog opened on top is a SECOND .modal-container. Scope every modal interaction
// to the dialog container — the one NOT wrapping the settings panel — or `$(".modal-container")`
// would resolve to the settings panel behind it, whose Save/Delete buttons don't exist and
// whose container never closes.
const DIALOG = ".modal-container:not(:has(.mod-settings))";

function activeModal(): ReturnType<typeof $> {
  return $(DIALOG);
}

// The dashboard wrapper renders only when the SPA stack is empty (current === null);
// entering a subpage replaces it with the subpage component, so its presence is the
// "am I on the dashboard?" signal.
const DASHBOARD = ".journal-settings-dashboard";

// Open the plugin's settings tab. Obsidian calls PluginSettingTab.display(), which mounts
// the SettingsDashboard Vue app. open()/openTabById are runtime-only (cast like commands.ts).
//
// 1.13 added the `settingsPopoutWindow` vault config, on by default, which makes SettingsModal
// render into a second Electron window instead of an in-window .modal-container. Everything the
// specs drive from settings — and every plugin dialog they stack on top — is written against the
// in-window modal in this window's document, so force the pre-1.13 placement per open. The key is
// unknown to older builds, where setConfig is an inert write.
export async function openSettings(): Promise<void> {
  // Obsidian closes the settings modal whenever a workspace leaf takes focus, and the plugin's own
  // startup opens a note from onload — after container.autoLoad() has registered the settings tab,
  // so there is a window where the tab can be opened and is then torn down again. reloadObsidian
  // resolves on the wdio helper plugin plus onLayoutReady, never on our onload, so a test that
  // opens settings right after a reload lands in that window: the modal it opened is gone and the
  // dashboard never mounts. A single open cannot survive it — re-issue until it sticks.
  let mountedInARow = 0;
  await browser.waitUntil(
    async () => {
      const mounted = await browser.executeObsidian(
        ({ app }, id, dashboard) => {
          const setting = (
            app as unknown as {
              setting: { open(): void; openTabById(id: string): void; pluginTabs: { id: string }[] };
            }
          ).setting;
          if (document.querySelector(dashboard)) return true;
          // openTabById returns null for an id it does not know, so opening before the plugin has
          // registered its tab silently lands on whatever tab was last used.
          if (setting.pluginTabs.every((tab) => tab.id !== id)) return false;
          const vault = app.vault as unknown as { setConfig(key: string, value: unknown): void };
          vault.setConfig("settingsPopoutWindow", false);
          setting.open();
          setting.openTabById(id);
          return document.querySelector(dashboard) !== null;
        },
        PLUGIN_ID,
        DASHBOARD,
      );
      // Two polls apart, so an open that startup is about to close does not read as success.
      mountedInARow = mounted ? mountedInARow + 1 : 0;
      return mountedInARow >= 2;
    },
    { timeoutMsg: "settings dashboard did not mount" },
  );
}

// The label Obsidian shows for the plugin's entry in the settings sidebar. Its markup moved
// within the supported range: at the 1.8 floor `addSettingTab` puts the name straight on
// `.vertical-tab-nav-item`, while 1.12+ nests it in a `.vertical-tab-nav-item-title` child and
// adds the `data-setting-id` attribute. Selecting on either would pass only on newer builds, so
// read the registered tab's own navEl — the element Obsidian caches at addSettingTab time. Its
// icon and chevron children are SVG, so textContent is the name on both shapes.
export function settingsTabLabel(): Promise<string | undefined> {
  return browser.executeObsidian(({ app }, id) => {
    const setting = (app as unknown as { setting: { pluginTabs: { id: string; navEl?: HTMLElement }[] } }).setting;
    return setting.pluginTabs.find((tab) => tab.id === id)?.navEl?.textContent?.trim();
  }, PLUGIN_ID);
}

// Whether the settings panel is still on screen — Obsidian closes it whenever a workspace leaf
// takes focus, so actions triggered from a settings page have to be checked against it.
export function isSettingsOpen(): Promise<boolean> {
  return $(".mod-settings").isExisting();
}

// Close settings. PluginSettingTab.hide() runs SettingsUiService.reset(), so the next
// openSettings() starts at the dashboard root with an empty subpage stack.
export async function closeSettings(): Promise<void> {
  await browser.executeObsidian(({ app }) => {
    (app as unknown as { setting: { close(): void } }).setting.close();
  });
}

// UiIconButton has no text — its tooltip is the aria-label. Row buttons embed the entity
// name, so the label is unique page-wide.
export async function clickIcon(label: string): Promise<void> {
  await $(`button[aria-label="${label}"]`).click();
}

// UiButton renders its label as text content (Save / Back to list, ...). Icon adders like
// "Add block" / "Add toolbar item" and picker rows (whose "Add <name>" action is a
// UiIconButton) carry no text — reach them via clickIcon instead.
export async function clickButton(text: string): Promise<void> {
  await $(`button=${text}`).click();
}

// Dashboard blocks share button labels (the appearance and maintenance blocks both say "Open"), and
// `clickButton` takes the first match, so pick the button inside the section that names it.
export async function clickSectionButton(section: string, text: string): Promise<void> {
  await $(
    `//div[contains(@class,"setting-item")][.//div[contains(@class,"setting-item-name")][contains(normalize-space(.), "${section}")]]//button[normalize-space(.)="${text}"]`,
  ).click();
}

// The week-configuration modal renders one "Use" button per preset row, so the plain
// button=text selector would always hit the first. Scope by the row's visible name.
export async function clickRowButton(rowName: string, text: string): Promise<void> {
  await $(
    `//div[contains(@class,"setting-item")][.//div[contains(@class,"setting-item-name")][normalize-space(.)="${rowName}"]]//button[normalize-space(.)="${text}"]`,
  ).click();
}

// Journal-subpage sections are collapsed by default; one click on the trigger expands.
// The title text lives on the .collapsible-trigger element; partial match keeps it stable
// against the trailing flair count.
export async function expandSection(title: string): Promise<void> {
  await $(`.collapsible-trigger*=${title}`).click();
}

// Page-level UiSettingRow toggles carry no aria-label of their own; locate the row by its
// visible name and click the checkbox container inside its control cell.
export async function toggleSettingRow(name: string): Promise<void> {
  await $(
    `//div[contains(@class,"setting-item")][.//div[contains(@class,"setting-item-name")][normalize-space(.)="${name}"]]//div[contains(@class,"checkbox-container")]`,
  ).click();
}

// Select an <option> by value in a page-level UiDropdown, identified by its aria-label. The
// modal-scoped selectModalDropdownByLabel cannot reach a dashboard block's dropdown.
export async function selectSettingDropdownByLabel(ariaLabel: string, value: string): Promise<void> {
  await $(`select[aria-label="${ariaLabel}"]`).selectByAttribute("value", value);
}

// Every edit subpage opens with a breadcrumb back link (UiBackLink): an icon plus the
// "Back to list" label, so it's a text button rather than an icon button.
export async function goBack(): Promise<void> {
  await clickButton("Back to list");
}

export async function openShelfSubpage(shelf: string): Promise<void> {
  await clickIcon(`Configure ${shelf}`);
}

// Journals are all shelved in e2e-journeys, so a journal subpage is reached through its
// shelf: dashboard → Configure <shelf> → Configure <journal>.
export async function openJournalSubpage(shelf: string, journal: string): Promise<void> {
  await openShelfSubpage(shelf);
  await clickIcon(`Configure ${journal}`);
}

// The journal subpage carries a "Note creation" section of its own, so a caller that expands
// one before this push has rendered silently opens the journal's instead of the type's.
export async function openNoteletTypeSubpage(journal: string): Promise<void> {
  await clickIcon(m.journal_dashboard_edit({ name: journal }));
  await expandSection(m.journal_notelet_section_title());
  await clickIcon(m.journal_notelet_edit());
  await $(`button[aria-label="${m.journal_notelet_rename_tooltip()}"]`).waitForExist({
    timeoutMsg: "the notelet type page did not open",
  });
}

// Set the first text input in the open modal (the primary field — name/template/new-name).
export async function setModalText(value: string): Promise<void> {
  await activeModal().$('input[type="text"]').setValue(value);
}

// Set a text input in a modal that has more than one, located by its UiSettingRow name — the
// first-input assumption in setModalText would silently land on the wrong field there.
export async function setModalRowText(rowName: string, value: string): Promise<void> {
  await activeModal()
    .$(
      `.//div[contains(@class,"setting-item")][.//div[contains(@class,"setting-item-name")][normalize-space(.)="${rowName}"]]//input[@type="text"]`,
    )
    .setValue(value);
}

// Choose an icon in the open modal's UiIconSuggest. Typing only filters — the value is committed
// by clicking a suggestion row, which Obsidian renders in a popup at the document root rather
// than inside the dialog, so the row is looked up globally. Pass the id as getIconIds() reports
// it: Obsidian prefixes the bundled Lucide set ("lucide-book-open"), unlike the bare names our
// own icon map authors.
export async function pickModalIcon(icon: string): Promise<void> {
  // Resolve the suggestion only after the typing that renders it, and wait for it: a click on a
  // selector that matches nothing yet reaches the driver with an undefined element id and fails
  // as "Malformed type for elementId", which reads like a harness fault rather than a race.
  await activeModal().$(".ui-icon-suggest input").setValue(icon);
  const suggestion = $(`.journal-suggestion-icon=${icon}`);
  await suggestion.waitForExist({ timeoutMsg: `the "${icon}" icon was never suggested` });
  await suggestion.click();
  // Waiting for the picked suggestion to go proves the click was consumed and the icon committed,
  // which the caller then asserts on. It does NOT make the dialog's CTA clickable: the input
  // refocuses a beat later and reopens its dropdown over the CTA, so callers that submit after a
  // pick need submitOverlaidModal(). Measured -- waiting only for this element let the modal-close
  // flake recur under load.
  await suggestion.waitForExist({
    reverse: true,
    timeoutMsg: `the "${icon}" icon suggestion popup did not close after the pick`,
  });
}

// Choose a frontmatter property in the open modal's UiPropertySuggest, whose popup Obsidian also
// renders at the document root. The typing is retried because a just-seeded note reaches
// metadataTypeManager's registry a beat after the vault write, and only a fresh input event
// reopens the popup with the current candidates. The pick is retried with it: Obsidian closes the
// popup on the input's blur, which a sibling worker's boot taking OS focus fires, and a WebDriver
// click on the vanished row waits out 30s on the stale element before it throws (#541). So finding
// the row and clicking it happen in one step in the page, where a blur cannot split them. Don't
// gate the click on isClickable(): Obsidian fades the popup in from opacity 0, a window that is
// short of frames never starts the fade, and every retry's typing reopens the popup and restarts it.
export async function pickModalProperty(name: string): Promise<void> {
  const input = activeModal().$(".ui-property-suggest input");
  await browser.waitUntil(
    async () => {
      await input.setValue(name);
      return browser.execute((property) => {
        const row = [...document.querySelectorAll<HTMLElement>(".journal-suggestion-property")].find(
          (element) => element.textContent.trim() === property,
        );
        row?.click();
        return row !== undefined;
      }, name);
    },
    { timeout: 5000, interval: 250, timeoutMsg: `the "${name}" property was never picked` },
  );
}

// Choose a date in the open dialog's DatePicker. The trigger opens the picker as a SECOND dialog
// stacked over this one, so the day cell is looked up globally (activeModal resolves the first
// dialog) via the production data-testid/data-anchor the calendar cells carry.
export async function pickModalDate(anchor: string): Promise<void> {
  await activeModal().$(".date-picker-trigger").click();
  const cell = $(`.modal-container [data-testid="month-cell"][data-anchor="${anchor}"]`);
  await cell.waitForClickable({ timeoutMsg: `date picker did not render the ${anchor} cell` });
  await cell.click();
}

// Pick an <option> by its value in the modal's first <select> (journal type, shelf, ...).
export async function selectModalSelect(value: string): Promise<void> {
  await activeModal().$("select").selectByAttribute("value", value);
}

// Pick an <option> by value in whichever modal <select> actually carries it. Use when the first
// <select> is not the target (e.g. the button editor renders a Journal dropdown before the mode
// dropdown), so selectModalSelect's first-<select> assumption would land on the wrong field.
export async function selectModalOption(value: string): Promise<void> {
  const selects = await activeModal().$$("select").getElements();
  for (const select of selects) {
    if (!(await select.$(`option[value="${value}"]`).isExisting())) continue;
    await select.selectByAttribute("value", value);
    return;
  }
  // No select carried the option; let wdio raise its descriptive "Option not found" on the first.
  await activeModal().$("select").selectByAttribute("value", value);
}

// A test that throws mid-modal leaves its dialog open; since activeModal() resolves the FIRST
// .modal-container, that stale dialog would shadow every later test's modal and cascade the
// failure. Escape closes Obsidian modals, so press it until no dialog remains.
export async function dismissDialogs(): Promise<void> {
  await browser.waitUntil(
    async () => {
      if (!(await activeModal().isExisting())) return true;
      await browser.keys("Escape");
      return false;
    },
    { timeout: 5000, interval: 250, timeoutMsg: "a leftover dialog would not dismiss" },
  );
}

// Set the first number input in the open modal (e.g. a calendar block's leading padding field).
export async function setModalNumber(value: number): Promise<void> {
  await activeModal().$('input[type="number"]').setValue(value);
}

// The CTA label varies by modal (Save for edits, Create for additions) — target the CTA class.
export async function submitModal(): Promise<void> {
  await activeModal().$("button.mod-cta").click();
  await activeModal().waitForExist({ reverse: true, timeoutMsg: "modal did not close after submit" });
}

// Like submitModal, but does not wait for the dialog to close afterward. Needed when the submit
// can trigger a second, Obsidian-native dialog (e.g. the "Update links?" rename prompt) before
// this one is gone — waiting for "no modal" here would wait on the wrong dialog to disappear.
export async function clickModalCta(): Promise<void> {
  await activeModal().$("button.mod-cta").click();
}

// Submit a config editor that a picker auto-opened. The view's icon-suggest input retains focus
// after the picker closes and its dropdown overlays the CTA, so a physical click lands on the
// overlay; fire the click programmatically to bypass it.
export async function submitOverlaidModal(): Promise<void> {
  await activeModal().$("button.mod-cta").waitForExist({ timeoutMsg: "config editor Save button did not appear" });
  await browser.execute((selector) => {
    document.querySelector<HTMLElement>(`${selector} button.mod-cta`)?.click();
  }, DIALOG);
  await activeModal().waitForExist({ reverse: true, timeoutMsg: "config editor did not close after Save" });
}

export async function deleteInModal(): Promise<void> {
  await activeModal().$("button=Delete").click();
  await activeModal().waitForExist({ reverse: true, timeoutMsg: "modal did not close after Delete" });
}

// Click a button by text inside the active (non-settings) dialog. It waits for the button to be
// clickable first, so callers needn't pre-wait when a multi-step dialog (bulk-add) only renders
// the next button after its async step (plan()) completes. Unlike submitModal it does not wait
// for the dialog to close — multi-step dialogs swap content in place, and closing callers wait
// explicitly via waitForDialogClosed.
export async function clickDialogButton(label: string): Promise<void> {
  await waitForDialogButton(label);
  await activeModal().$(`button=${label}`).click();
}

// Waits for a dialog button to render without clicking it, for a caller that needs to read the
// dialog's content once a step's async work (bulk-add's plan()) has landed but before advancing.
export async function waitForDialogButton(label: string): Promise<void> {
  const button = activeModal().$(`button=${label}`);
  await button.waitForClickable({ timeoutMsg: `dialog button "${label}" did not become clickable` });
}

// Read the dialog's rendered text, for assertions on copy the dialog derives rather than echoes
// (the delete dialog's connected-note count is computed from JournalsIndex).
export function modalText(): Promise<string> {
  return activeModal().getText();
}

export async function waitForDialogClosed(): Promise<void> {
  await activeModal().waitForExist({ reverse: true, timeoutMsg: "dialog did not close" });
}

export async function waitForModalOpen(): Promise<void> {
  await activeModal().waitForExist({ timeoutMsg: "expected a dialog to open" });
}

// Click the dialog's sole checkbox toggle (UiToggle renders a .checkbox-container). Used by
// bulk-add to turn off the default dry-run; valid only when the dialog has exactly one toggle.
export async function toggleModalCheckbox(): Promise<void> {
  await activeModal().$(".checkbox-container").click();
}

// Select an <option> by value inside a specific UiDropdown in the open dialog, identified by its
// aria-label. Unlike selectModalSelect (first <select>), this disambiguates a modal with several
// dropdowns (the bulk-add configure modal's date-place / combinator / existing-note selects).
export async function selectModalDropdownByLabel(ariaLabel: string, value: string): Promise<void> {
  await activeModal().$(`select[aria-label="${ariaLabel}"]`).selectByAttribute("value", value);
}

// Toggle a specific UiToggle in the open dialog by its tooltip, which UiToggle renders as the
// .checkbox-container's aria-label. Needed when a modal has several toggles (connect-note's
// rename + move) that the single-checkbox toggleModalCheckbox cannot disambiguate.
export async function toggleNamedModalToggle(ariaLabel: string): Promise<void> {
  await activeModal().$(`.checkbox-container[aria-label="${ariaLabel}"]`).click();
}

// Click a plain checkbox in the dialog by its wrapping <label>'s visible text. Clicking the label
// toggles its nested <input type="checkbox">.
export async function clickModalCheckboxByLabel(label: string): Promise<void> {
  await activeModal().$(`label*=${label}`).click();
}

// Click an option inside a UiToggleGroup in the open dialog by its exact visible text label
// (e.g. a weekday short name like "Sat"). UiToggleGroup renders <button> elements, not checkboxes.
export async function clickModalToggleOption(label: string): Promise<void> {
  await activeModal().$(`button=${label}`).click();
}

// Types into the open dialog's text box with real keystrokes, one Enter between lines — setValue
// would bypass the keydown handling the dialog's shortcuts depend on.
export async function typeModalTextArea(lines: readonly string[]): Promise<void> {
  await activeModal().$("textarea").click();
  for (const [index, line] of lines.entries()) {
    if (index > 0) await browser.keys("Enter");
    if (line !== "") await browser.keys(line);
  }
}

export function modalTextAreaValue(): Promise<string> {
  return activeModal().$("textarea").getValue();
}

// A manual link is an anchor named by the shared tooltip; its href is the page the plugin opens.
// Waits for the page's links to settle on the expected list, then returns what is there, so the
// spec's assertion reports a readable diff when they never do.
export async function waitForManualLinks(expected: readonly string[]): Promise<string[]> {
  const read = (): Promise<string[]> =>
    browser.execute(
      (name) =>
        [...document.querySelectorAll(`.mod-settings a[aria-label="${CSS.escape(name)}"]`)].map(
          (a) => a.getAttribute("href") ?? "",
        ),
      m.ui_manual_link(),
    );
  await browser
    .waitUntil(async () => JSON.stringify(await read()) === JSON.stringify(expected), { timeout: 5000 })
    .catch(() => null);
  return read();
}
