import {
  __testing,
  MarkdownView,
  TFile,
  TFolder,
  type App,
  type CachedMetadata,
  type Command,
  type EventRef,
  type ItemView,
  type MarkdownPostProcessorContext,
  type MarkdownRenderChild,
  type PaneType,
  type Plugin,
  type PluginSettingTab,
  type WorkspaceLeaf,
} from "obsidian";

type CodeBlockProcessor = (
  source: string,
  element: HTMLElement,
  context: MarkdownPostProcessorContext,
) => void | Promise<void>;

type AnyHandler = (...arguments_: unknown[]) => void;

class FakeDispatcher {
  readonly #handlers = new Map<string, Set<AnyHandler>>();

  on(event: string, handler: AnyHandler): EventRef {
    const set = this.#handlers.get(event) ?? new Set<AnyHandler>();
    set.add(handler);
    this.#handlers.set(event, set);
    return { event, handler };
  }

  detach(ref: EventRef): void {
    const { event, handler } = ref as unknown as { event: string; handler: AnyHandler };
    this.#handlers.get(event)?.delete(handler);
  }

  emit(event: string, ...arguments_: unknown[]): void {
    const handlers = this.#handlers.get(event) ?? new Set<AnyHandler>();
    for (const handler of handlers) {
      handler(...arguments_);
    }
  }
}

export interface FakeEditorPosition {
  readonly line: number;
  readonly ch: number;
}

// The buffer is separate from the file on disk, the way unsaved typing is: a test edits `text`
// between a read and a write to stage what the user typed in the meantime.
export interface FakeEditorState {
  path: string;
  text: string;
  cursorLine: number;
  readonly changes: { from: FakeEditorPosition; to: FakeEditorPosition; text: string }[];
  // "preview" is reading mode, where the view keeps its editor but the user cannot type into it.
  mode: "source" | "preview";
  // Each save records the buffer it wrote, so a test can tell what reached disk and in what order.
  readonly saves: string[];
  // While set, a save takes the buffer only once this settles, the way vault.modify awaits the disk.
  pendingSave: Promise<void> | null;
  // Being edited in an embed — a canvas card, an editable hover popover — rather than a MarkdownView.
  // Only the active editor is the embed; a leaf holding the path is still a MarkdownView.
  embed: boolean;
}

export interface FakeWorkspaceState {
  activeFile: TFile | null;
  activeEditor: FakeEditorState | null;
  // Buffers of open markdown views, by path; the leaf holding the path carries its editor.
  editors: Map<string, FakeEditorState>;
  openPaths: Set<string>;
  // Which window each open path's leaf sits in, and which window the user is currently in.
  // Popout windows are what make workspace-wide leaf reuse steal focus, so leaf lookups that
  // must stay window-local can only be exercised with both modelled.
  openWindows: Map<string, string>;
  activeWindow: string;
  focusedPaths: string[];
  openCalls: { path: string; mode: PaneType | false }[];
  triggerCalls: { event: string; arguments_: unknown[] }[];
  detachedTypes: string[];
  viewStateCalls: { type: string; placement: "left" | "right" | "tab" }[];
  activatedTypes: string[];
  headerRefreshedTypes: string[];
  updateHeaderThrows: boolean;
  sidebarLeafAvailable: boolean;
  saveLayoutCalls: number;
  revealLeafCalls: number;
  layoutReady: boolean;
  // The fake keys leaves by the path they hold, so a pin is a property of that path. A retarget
  // moves the path's window and pin to the new path, the way Obsidian's openFile keeps the leaf.
  pinnedPaths: Set<string>;
  retargetCalls: { from: string; to: string }[];
  // While set, a new leaf's openFile holds the note — active, in view — and only settles with this
  // promise, the way Obsidian assigns view.file before it awaits the disk read.
  pendingLoad: Promise<void> | null;
  // Open paths whose leaf sits in a sidebar rather than the main area.
  leafRoots: Map<string, "left" | "right">;
  // Open paths whose leaf was restored into a background tab and holds a deferred view: no
  // `view.file`, the path only in `getViewState().state.file`, until the leaf is shown.
  deferredPaths: Set<string>;
  // Open paths that also sit, unpinned, in a second leaf docked in a sidebar — listed ahead of
  // the main-area leaf. Obsidian iterates the root split first, so this order is defensive: it
  // proves the pinned lookup filters by area rather than relying on iteration order.
  sidebarCopies: Map<string, "left" | "right">;
}

export interface FakeRegisteredView {
  readonly type: string;
  readonly factory: (leaf: WorkspaceLeaf) => ItemView;
}

interface FakeLeaf {
  openFile(file: TFile): Promise<void>;
  setViewState(state: { type: string; active?: boolean }): Promise<void>;
  updateHeader(): void;
  setPinned(pinned: boolean): void;
}

interface FakeMarkdownLeaf {
  readonly view: { file: TFile | null } & Partial<ReturnType<typeof fakeView>>;
  openFile(file: TFile): Promise<void>;
  getContainer(): { win: Window };
  getRoot(): object;
  getViewState(): { type: string; state: { file: string }; pinned?: boolean };
  setPinned(pinned: boolean): void;
}

export interface FakeFileSystemEntry {
  readonly content: string;
  readonly frontmatter: Record<string, unknown>;
  readonly metadata: CachedMetadata;
}

export interface FakeRibbonIcon {
  readonly id: string;
  readonly icon: string;
  readonly title: string;
  readonly callback: (event: MouseEvent) => void;
  readonly element: HTMLElement;
}

export interface FakeHost {
  readonly app: App;
  readonly plugin: Plugin;
  readonly files: Map<string, FakeFileSystemEntry>;
  readonly folders: Set<string>;
  readonly workspace: FakeWorkspaceState;
  readonly pluginData: { current: unknown; loadError?: Error; saveError?: Error };
  readonly registeredEventReferences: EventRef[];
  readonly commands: Map<string, Command>;
  readonly protocolHandlers: Map<string, (parameters: Record<string, string>) => void>;
  readonly ribbonIcons: FakeRibbonIcon[];
  readonly settingTabs: PluginSettingTab[];
  readonly codeBlockProcessors: Map<string, CodeBlockProcessor>;
  readonly registeredViews: Map<string, FakeRegisteredView>;
  readonly promptedDeletions: readonly TFile[];

  putFile(path: string, content?: string, frontmatter?: Record<string, unknown>): TFile;
  /** Stages `path`'s link maps and emits "resolve" for it; the file must already exist. */
  setLinks(path: string, links: { resolved?: Record<string, number>; unresolved?: Record<string, number> }): void;
  /** Opens `path` in a markdown view whose editor holds `text`; the active editor unless `active` is false. */
  /** With `embed`, the note is edited in a canvas card or hover popover: active, and in no leaf. */
  openEditor(
    path: string,
    text: string,
    cursorLine?: number,
    options?: { active?: boolean; embed?: boolean },
  ): FakeEditorState;
  /** Closes the view holding `path`, so no editor holds it any more. */
  closeEditor(path: string): void;
  putFolder(path: string): TFolder;
  putPlugin(id: string, instance: object): void;
  putCorePlugin(id: string, instance: object, enabled?: boolean): void;
  setPropertyType(name: string, type: string): void;
  assignPropertyType(name: string, type: string): void;
  emitVault(event: "create" | "rename" | "delete" | "modify", ...arguments_: unknown[]): void;
  emitMetadata(path: string, metadata?: CachedMetadata): void;
  emitActiveLeafChange(file: TFile | null): void;
  emitFileOpen(file: TFile | null): void;
  emitProtocol(action: string, parameters: Record<string, string>): void;
  /** Emits on the fake workspace's event bus — for a plugin's own custom events (e.g. a reload signal). */
  emitWorkspace(event: string, ...arguments_: unknown[]): void;
  /** The fake window `id` names — `"main"` is the workspace's own; any other id is a popout. */
  windowFor(id: string): Window;
  triggerUnload(): void;
  setLayoutReady(): void;
  runCodeBlockProcessor(
    language: string,
    source: string,
    sourcePath?: string,
  ): { el: HTMLElement; ctx: MarkdownPostProcessorContext; child?: MarkdownRenderChild };
}

const MAIN_WINDOW = "main";

function nameParts(name: string): { basename: string; extension: string } {
  const dot = name.lastIndexOf(".");
  return dot <= 0
    ? { basename: name, extension: "" }
    : { basename: name.slice(0, dot), extension: name.slice(dot + 1) };
}

function makeFile(path: string): TFile {
  const file = new TFile();
  file.path = path;
  const parts = path.split("/");
  const last = parts.pop() ?? path;
  file.name = last;
  const { basename, extension } = nameParts(last);
  file.basename = basename;
  file.extension = extension;
  return file;
}

function makeFolder(path: string): TFolder {
  const folder = new TFolder();
  folder.path = path;
  folder.name = path.split("/").pop() ?? "";
  return folder;
}

function parentPath(path: string): string {
  const index = path.lastIndexOf("/");
  return index === -1 ? "" : path.slice(0, index);
}

// getFileCache reads `metadata`, every write path sets `frontmatter`. Deriving one from the other
// on write is what keeps a seeded note and a service-written note equally visible to the index.
// Nothing here emits: events stay explicit through emitVault/emitMetadata.
function entryFor(content: string, frontmatter: Record<string, unknown>): FakeFileSystemEntry {
  return { content, frontmatter, metadata: metadataWithFrontmatter({}, frontmatter) };
}

// A frontmatter write must leave the rest of a staged CachedMetadata — tags, links, headings put
// there by emitMetadata — untouched, so it patches the frontmatter field rather than rebuilding.
function metadataWithFrontmatter(metadata: CachedMetadata, frontmatter: Record<string, unknown>): CachedMetadata {
  const next: CachedMetadata = { ...metadata };
  if (Object.keys(frontmatter).length > 0) next.frontmatter = frontmatter;
  else delete next.frontmatter;
  return next;
}

function offsetOf(text: string, position: FakeEditorPosition): number {
  const lines = text.split("\n");
  const line = lines[position.line];
  if (line === undefined || position.ch < 0 || position.ch > line.length) {
    throw new RangeError(`No position ${position.line}:${position.ch} in the editor`);
  }
  return lines.slice(0, position.line).reduce((sum, text) => sum + text.length + 1, 0) + position.ch;
}

function positionOf(text: string, offset: number): FakeEditorPosition {
  const before = text.slice(0, Math.max(0, Math.min(offset, text.length))).split("\n");
  return { line: before.length - 1, ch: before.at(-1)?.length ?? 0 };
}

function fakeView(state: FakeEditorState) {
  const view = {
    editor: fakeEditor(state),
    getMode: (): "source" | "preview" => state.mode,
    async save(): Promise<void> {
      if (state.pendingSave !== null) await state.pendingSave;
      state.saves.push(state.text);
    },
  };
  return Object.assign<MarkdownView, typeof view>(Object.create(MarkdownView.prototype) as MarkdownView, view);
}

// An embed's save takes the text to write and indents it into its host, so a bare save() throws.
function fakeEmbed(state: FakeEditorState) {
  return {
    editor: fakeEditor(state),
    save(text: string, _clear = false): void {
      // Obsidian's applyIndent splits the text it is given; called with none, it throws like this.
      if ((text as string | undefined) === undefined) throw new TypeError("Cannot read properties of undefined");
      state.saves.push(text);
    },
  };
}

function fakeEditor(state: FakeEditorState) {
  return {
    offsetToPos: (offset: number): FakeEditorPosition => positionOf(state.text, offset),
    getValue: (): string => state.text,
    getCursor: (): FakeEditorPosition => ({ line: state.cursorLine, ch: 0 }),
    lineCount: (): number => state.text.split("\n").length,
    lastLine: (): number => state.text.split("\n").length - 1,
    getLine: (line: number): string => state.text.split("\n")[line] ?? "",
    replaceRange(text: string, from: FakeEditorPosition, to: FakeEditorPosition = from): void {
      const start = offsetOf(state.text, from);
      const end = offsetOf(state.text, to);
      state.changes.push({ from, to, text });
      state.text = state.text.slice(0, start) + text + state.text.slice(end);
    },
  };
}

export function createFakeHost(): FakeHost {
  const files = new Map<string, FakeFileSystemEntry>();
  const folders = new Set<string>([""]);
  const fileObjects = new Map<string, TFile>();
  const folderObjects = new Map<string, TFolder>([["", makeFolder("")]]);
  const vault = new FakeDispatcher();
  const metadata = new FakeDispatcher();
  const workspaceEvents = new FakeDispatcher();
  const workspaceState: FakeWorkspaceState = {
    activeFile: null,
    activeEditor: null,
    editors: new Map(),
    openPaths: new Set(),
    openWindows: new Map(),
    activeWindow: MAIN_WINDOW,
    focusedPaths: [],
    openCalls: [],
    triggerCalls: [],
    detachedTypes: [],
    viewStateCalls: [],
    activatedTypes: [],
    headerRefreshedTypes: [],
    updateHeaderThrows: false,
    sidebarLeafAvailable: true,
    saveLayoutCalls: 0,
    revealLeafCalls: 0,
    layoutReady: true,
    pinnedPaths: new Set(),
    retargetCalls: [],
    pendingLoad: null,
    leafRoots: new Map(),
    deferredPaths: new Set(),
    sidebarCopies: new Map(),
  };
  const pluginData: FakeHost["pluginData"] = { current: undefined };
  const registeredEventReferences: EventRef[] = [];
  const commands = new Map<string, Command>();
  const protocolHandlers = new Map<string, (parameters: Record<string, string>) => void>();
  const ribbonIcons: FakeRibbonIcon[] = [];
  const settingTabs: PluginSettingTab[] = [];
  const codeBlockProcessors = new Map<string, CodeBlockProcessor>();
  const registeredViews = new Map<string, FakeRegisteredView>();
  const viewLeavesByType = new Map<string, FakeLeaf[]>();
  const windowObjects = new Map<string, Window>();
  const unloadCallbacks: (() => void)[] = [];
  const layoutReadyCallbacks: (() => void)[] = [];
  const communityPlugins = new Map<string, object>();
  const corePlugins = new Map<string, { enabled: boolean; instance: object }>();
  // obsidian-local-rest-api's getAPI reads `app.plugins.plugins[id]` directly rather than through
  // getPlugin, so this has to stay a live view over the same map — not a snapshot taken once.
  const communityPluginsRecord = new Proxy<Record<string, object>>(
    {},
    {
      get: (_target, property): object | undefined =>
        typeof property === "string" ? communityPlugins.get(property) : undefined,
      has: (_target, property): boolean => typeof property === "string" && communityPlugins.has(property),
    },
  );

  function ensureFolderChain(path: string): void {
    if (!path) return;
    const segments = path.split("/");
    let current = "";
    for (const segment of segments) {
      current = current ? `${current}/${segment}` : segment;
      if (folders.has(current)) continue;
      folders.add(current);
      const folder = makeFolder(current);
      folderObjects.set(current, folder);
      const parentFolder = folderObjects.get(parentPath(current));
      if (parentFolder && !parentFolder.children.includes(folder)) {
        parentFolder.children.push(folder);
      }
    }
  }

  function setParent(file: TFile | TFolder): void {
    file.parent = folderObjects.get(parentPath(file.path)) ?? folderObjects.get("") ?? null;
  }

  function attachChild(child: TFile | TFolder): void {
    const parent = folderObjects.get(parentPath(child.path));
    if (parent && !parent.children.includes(child)) parent.children.push(child);
  }

  function detachChild(child: TFile | TFolder): void {
    const parent = folderObjects.get(parentPath(child.path));
    if (!parent) return;
    const index = parent.children.indexOf(child);
    if (index !== -1) parent.children.splice(index, 1);
  }

  const vaultApi = {
    on: (event: string, callback: AnyHandler): EventRef => vault.on(event, callback),
    offref: (ref: EventRef): void => vault.detach(ref),
    // Obsidian addresses the vault root as "/", while this fake keys it as "".
    getAbstractFileByPath(path: string): TFile | TFolder | null {
      return fileObjects.get(path) ?? folderObjects.get(path === "/" ? "" : path) ?? null;
    },
    getFolderByPath(path: string): TFolder | null {
      return folderObjects.get(path === "/" ? "" : path) ?? null;
    },
    getMarkdownFiles(): TFile[] {
      return [...fileObjects.values()].filter((file) => file.extension === "md");
    },
    getFiles(): TFile[] {
      return [...fileObjects.values()];
    },
    getAllLoadedFiles(): (TFile | TFolder)[] {
      return [...folderObjects.values(), ...fileObjects.values()];
    },
    async create(path: string, content: string): Promise<TFile> {
      if (fileObjects.has(path)) throw new Error(`exists: ${path}`);
      ensureFolderChain(parentPath(path));
      files.set(path, entryFor(content, {}));
      const file = makeFile(path);
      setParent(file);
      fileObjects.set(path, file);
      attachChild(file);
      vault.emit("create", file);
      return file;
    },
    async read(file: TFile): Promise<string> {
      return files.get(file.path)?.content ?? "";
    },
    async cachedRead(file: TFile): Promise<string> {
      return files.get(file.path)?.content ?? "";
    },
    async modify(file: TFile, content: string): Promise<void> {
      const existing = files.get(file.path);
      if (!existing) throw new Error(`missing: ${file.path}`);
      files.set(file.path, { ...existing, content });
    },
    async append(file: TFile, content: string): Promise<void> {
      const existing = files.get(file.path);
      if (!existing) throw new Error(`missing: ${file.path}`);
      files.set(file.path, { ...existing, content: existing.content + content });
    },
    async process(file: TFile, fn: (data: string) => string): Promise<string> {
      const existing = files.get(file.path);
      if (!existing) throw new Error(`missing: ${file.path}`);
      const content = fn(existing.content);
      files.set(file.path, { ...existing, content });
      return content;
    },
    async rename(file: TFile, newPath: string): Promise<void> {
      const existing = files.get(file.path);
      if (!existing) throw new Error(`missing: ${file.path}`);
      if (fileObjects.has(newPath)) throw new Error(`exists: ${newPath}`);
      const oldPath = file.path;
      detachChild(file);
      files.delete(oldPath);
      fileObjects.delete(oldPath);
      ensureFolderChain(parentPath(newPath));
      files.set(newPath, existing);
      file.path = newPath;
      file.name = newPath.split("/").pop() ?? newPath;
      const { basename, extension } = nameParts(file.name);
      file.basename = basename;
      file.extension = extension;
      setParent(file);
      fileObjects.set(newPath, file);
      attachChild(file);
      moveLinks(oldPath, newPath);
      vault.emit("rename", file, oldPath);
    },
    async delete(file: TFile): Promise<void> {
      detachChild(file);
      files.delete(file.path);
      fileObjects.delete(file.path);
      dropLinks(file.path);
      vault.emit("delete", file);
    },
    async createFolder(path: string): Promise<void> {
      ensureFolderChain(path);
    },
  };

  const resolvedLinks: Record<string, Record<string, number>> = {};
  const unresolvedLinks: Record<string, Record<string, number>> = {};
  const dropLinks = (path: string): void => {
    delete resolvedLinks[path];
    delete unresolvedLinks[path];
  };
  // Obsidian re-keys a renamed file's own link entries without firing "resolve" for it.
  const moveLinks = (from: string, to: string): void => {
    const resolved = resolvedLinks[from];
    const unresolved = unresolvedLinks[from];
    dropLinks(from);
    if (resolved !== undefined) resolvedLinks[to] = resolved;
    if (unresolved !== undefined) unresolvedLinks[to] = unresolved;
  };

  const metadataCacheApi = {
    resolvedLinks,
    unresolvedLinks,
    on: (event: string, callback: AnyHandler): EventRef => metadata.on(event, callback),
    offref: (ref: EventRef): void => metadata.detach(ref),
    getCache(path: string): CachedMetadata | null {
      return files.get(path)?.metadata ?? null;
    },
    getFileCache(file: TFile): CachedMetadata | null {
      return files.get(file.path)?.metadata ?? null;
    },
    // Models Obsidian's "shortest" link format only: the name alone when it is unique in the
    // vault, the path otherwise. The absolute and relative formats are Obsidian's to get right.
    fileToLinktext(file: TFile, _sourcePath: string, omitMdExtension = true): string {
      const bare = file.extension === "md" && omitMdExtension;
      const unique = [...fileObjects.values()].filter((other) => other.name === file.name).length === 1;
      if (unique) return bare ? file.basename : file.name;
      return bare ? file.path.replace(/\.md$/, "") : file.path;
    },
  };

  const propertyTypes = new Map<string, { name: string; widget: string }>();
  const assignedPropertyTypes = new Map<string, string>();
  const metadataTypeManagerApi = {
    getAllProperties(): Record<string, { name: string; widget: string }> {
      return Object.fromEntries(propertyTypes);
    },
    getAssignedWidget(name: string): string | null {
      return assignedPropertyTypes.get(name.toLowerCase()) ?? null;
    },
  };

  const promptedDeletions: TFile[] = [];

  const fileManagerApi = {
    promptForFileDeletion(file: TFile): void {
      promptedDeletions.push(file);
    },
    // Obsidian's own renameFile is `runAsyncLinkUpdate(() => vault.rename(...))`: the rename
    // itself is identical, and repairing every reference to the old name is the whole of what
    // it adds. Only the `[[...]]` link form is modelled — enough to tell the two APIs apart.
    async renameFile(file: TFile | TFolder, newPath: string): Promise<void> {
      if (!(file instanceof TFile)) throw new TypeError(`not a file: ${file.path}`);
      const oldBasename = file.basename;
      await vaultApi.rename(file, newPath);
      const newBasename = file.basename;
      if (oldBasename === newBasename) return;
      for (const [path, entry] of files) {
        const repaired = entry.content.split(`[[${oldBasename}]]`).join(`[[${newBasename}]]`);
        if (repaired !== entry.content) files.set(path, { ...entry, content: repaired });
      }
    },
    async processFrontMatter(file: TFile, mutate: (fm: Record<string, unknown>) => void): Promise<void> {
      const existing = files.get(file.path);
      if (!existing) throw new Error(`missing: ${file.path}`);
      const next = { ...existing.frontmatter };
      mutate(next);
      files.set(file.path, {
        ...existing,
        frontmatter: next,
        metadata: metadataWithFrontmatter(existing.metadata, next),
      });
    },
    async trashFile(file: TFile | TFolder): Promise<boolean> {
      detachChild(file);
      if (file instanceof TFolder) {
        // Obsidian's adapter removes everything under a folder, deepest first, and the vault raises
        // "delete" for each entry before the folder's own.
        const prefix = `${file.path}/`;
        const removed: (TFile | TFolder)[] = [];
        for (const path of folders) {
          if (path !== file.path && !path.startsWith(prefix)) continue;
          const folder = folderObjects.get(path);
          if (folder !== undefined && path !== file.path) removed.push(folder);
          folders.delete(path);
          folderObjects.delete(path);
        }
        for (const [path, child] of fileObjects) {
          if (!path.startsWith(prefix)) continue;
          removed.push(child);
          files.delete(path);
          fileObjects.delete(path);
          dropLinks(path);
        }
        const depth = (entry: TFile | TFolder): number => entry.path.split("/").length;
        const deepestFirst = removed.toSorted((a, b) => depth(b) - depth(a));
        for (const entry of deepestFirst) vault.emit("delete", entry);
      } else {
        files.delete(file.path);
        fileObjects.delete(file.path);
        dropLinks(file.path);
      }
      vault.emit("delete", file);
      return true;
    },
  };

  const leftRibbon = {
    addRibbonItemButton(id: string, icon: string, title: string, callback: (event: MouseEvent) => void): HTMLElement {
      const element = document.createElement("div");
      // attached so ribbon-removal can be observed via element.isConnected
      document.body.append(element);
      ribbonIcons.push({ id, icon, title, callback, element });
      return element;
    },
    removeRibbonAction(id: string): void {
      const index = ribbonIcons.findIndex((ribbon) => ribbon.id === id);
      if (index !== -1) ribbonIcons.splice(index, 1);
    },
  };

  const splits = { root: {}, left: {}, right: {} };

  // Every window answers `activeWindow` the way Obsidian's does — with whichever window currently
  // holds focus — so a service can reach the focused window from any window it already holds.
  function windowFor(id: string): Window {
    const existing = windowObjects.get(id);
    if (existing) return existing;
    // Each window and its document are real event targets, so a service listening for focus or
    // visibility can be driven by dispatching the DOM event on them; the document is a real one so
    // what a service writes to `<body>` can be read back.
    const document_ = document.implementation.createHTMLDocument("");
    Object.defineProperty(document_, "visibilityState", { value: "visible", writable: true, configurable: true });
    const created = Object.assign(new EventTarget(), { id, document: document_ });
    Object.defineProperty(created, "activeWindow", { get: () => windowFor(workspaceState.activeWindow) });
    windowObjects.set(id, created as unknown as Window);
    return created as unknown as Window;
  }

  function makeLeaf(placement: "left" | "right" | "tab", openMode: PaneType | false = false) {
    let assignedType: string | null = null;
    let held: string | null = null;
    // A pin belongs to the leaf, as in Obsidian: set on an empty leaf, it carries over to the file
    // opened into it. pinnedPaths can only show it once the leaf holds a path.
    let pinned = false;
    const leaf = {
      async openFile(file: TFile): Promise<void> {
        held = file.path;
        workspaceState.openPaths.add(file.path);
        workspaceState.openWindows.set(file.path, workspaceState.activeWindow);
        workspaceState.openCalls.push({ path: file.path, mode: openMode });
        workspaceState.activeFile = file;
        if (pinned) workspaceState.pinnedPaths.add(file.path);
        if (workspaceState.pendingLoad) await workspaceState.pendingLoad;
      },
      setPinned(value: boolean): void {
        pinned = value;
        if (held === null) return;
        if (value) workspaceState.pinnedPaths.add(held);
        else workspaceState.pinnedPaths.delete(held);
      },
      getViewState: () => ({ type: assignedType ?? "markdown", state: held === null ? {} : { file: held } }),
      async setViewState(state: { type: string; active?: boolean }): Promise<void> {
        assignedType = state.type;
        workspaceState.viewStateCalls.push({ type: state.type, placement });
        if (state.active) workspaceState.activatedTypes.push(state.type);
        const leaves = viewLeavesByType.get(state.type) ?? [];
        leaves.push(leaf);
        viewLeavesByType.set(state.type, leaves);
      },
      updateHeader(): void {
        if (workspaceState.updateHeaderThrows) throw new Error("updateHeader failed");
        if (assignedType) workspaceState.headerRefreshedTypes.push(assignedType);
      },
    };
    return leaf;
  }

  function markdownLeafFor(initialPath: string, sidebarCopy?: "left" | "right"): FakeMarkdownLeaf {
    let path = initialPath;
    return {
      get view() {
        if (workspaceState.deferredPaths.has(path)) return { file: null };
        const state = workspaceState.editors.get(path);
        if (state === undefined) return { file: fileObjects.get(path) ?? null };
        return Object.assign(fakeView(state), { file: fileObjects.get(path) ?? makeFile(path) });
      },
      async openFile(file: TFile): Promise<void> {
        const win = workspaceState.openWindows.get(path) ?? MAIN_WINDOW;
        const pinned = workspaceState.pinnedPaths.delete(path);
        workspaceState.deferredPaths.delete(path);
        workspaceState.openPaths.delete(path);
        workspaceState.openWindows.delete(path);
        workspaceState.openPaths.add(file.path);
        workspaceState.openWindows.set(file.path, win);
        if (pinned) workspaceState.pinnedPaths.add(file.path);
        workspaceState.retargetCalls.push({ from: path, to: file.path });
        workspaceState.activeFile = file;
        path = file.path;
      },
      getContainer: () => ({ win: windowFor(workspaceState.openWindows.get(path) ?? MAIN_WINDOW) }),
      getRoot: () => {
        const side = sidebarCopy ?? workspaceState.leafRoots.get(path);
        return side === undefined ? splits.root : splits[side];
      },
      getViewState: () => ({
        type: "markdown",
        state: { file: path },
        ...(sidebarCopy === undefined && workspaceState.pinnedPaths.has(path) && { pinned: true }),
      }),
      setPinned(pinned: boolean): void {
        if (pinned) workspaceState.pinnedPaths.add(path);
        else workspaceState.pinnedPaths.delete(path);
      },
    };
  }

  const workspaceApi = {
    leftRibbon,
    on: (event: string, callback: AnyHandler): EventRef => workspaceEvents.on(event, callback),
    offref: (ref: EventRef): void => workspaceEvents.detach(ref),
    getActiveFile(): TFile | null {
      return workspaceState.activeFile;
    },
    get activeEditor() {
      const state = workspaceState.activeEditor;
      if (state === null) return null;
      const file = fileObjects.get(state.path) ?? makeFile(state.path);
      return Object.assign(state.embed ? fakeEmbed(state) : fakeView(state), { file });
    },
    getLeavesOfType(type: string): FakeLeaf[] | FakeMarkdownLeaf[] {
      // The tracked branch is keyed by registered journal view types (`journal-view:*`),
      // so it never collides with the note-path fallback used for `"markdown"` lookups.
      const tracked = viewLeavesByType.get(type);
      if (tracked) return tracked;
      return [...workspaceState.openPaths].flatMap((path) => {
        const side = workspaceState.sidebarCopies.get(path);
        const main = markdownLeafFor(path);
        return side === undefined ? [main] : [markdownLeafFor(path, side), main];
      });
    },
    iterateAllLeaves(callback: (leaf: FakeMarkdownLeaf) => void): void {
      for (const path of workspaceState.openPaths) callback(markdownLeafFor(path));
    },
    containerEl: { win: windowFor(MAIN_WINDOW) },
    rootSplit: splits.root,
    leftSplit: splits.left,
    rightSplit: splits.right,
    // Showing a leaf's tab loads a deferred view, so focusing one leaves it holding its file.
    setActiveLeaf(leaf: FakeMarkdownLeaf): void {
      const path = leaf.view.file?.path ?? leaf.getViewState().state.file;
      workspaceState.deferredPaths.delete(path);
      workspaceState.focusedPaths.push(path);
    },
    getLeaf(mode: PaneType | false) {
      return makeLeaf("tab", mode);
    },
    getLeftLeaf(_split: boolean) {
      return workspaceState.sidebarLeafAvailable ? makeLeaf("left") : null;
    },
    getRightLeaf(_split: boolean) {
      return workspaceState.sidebarLeafAvailable ? makeLeaf("right") : null;
    },
    async revealLeaf(_leaf: unknown): Promise<void> {
      workspaceState.revealLeafCalls++;
    },
    trigger(event: string, ...arguments_: unknown[]): void {
      workspaceState.triggerCalls.push({ event, arguments_ });
    },
    detachLeavesOfType(type: string): void {
      workspaceState.detachedTypes.push(type);
      viewLeavesByType.delete(type);
    },
    requestSaveLayout(): void {
      workspaceState.saveLayoutCalls++;
    },
    get layoutReady(): boolean {
      return workspaceState.layoutReady;
    },
    onLayoutReady(callback: () => void): void {
      if (workspaceState.layoutReady) callback();
      else layoutReadyCallbacks.push(callback);
    },
  };

  const app = {
    keymap: __testing.keymap,
    vault: vaultApi,
    workspace: workspaceApi,
    metadataCache: metadataCacheApi,
    metadataTypeManager: metadataTypeManagerApi,
    fileManager: fileManagerApi,
    plugins: {
      getPlugin: (id: string): object | null => communityPlugins.get(id) ?? null,
      plugins: communityPluginsRecord,
    },
    internalPlugins: {
      getEnabledPluginById: (id: string): object | null => {
        const entry = corePlugins.get(id);
        return entry?.enabled ? entry.instance : null;
      },
    },
  } as unknown as App;

  const plugin = {
    app,
    registerEvent(ref: EventRef): void {
      registeredEventReferences.push(ref);
    },
    register(callback: () => void): void {
      unloadCallbacks.push(callback);
    },
    registerDomEvent(
      target: EventTarget,
      type: string,
      callback: EventListener,
      options?: boolean | AddEventListenerOptions,
    ): void {
      target.addEventListener(type, callback, options);
      unloadCallbacks.push(() => target.removeEventListener(type, callback, options));
    },
    addCommand(command: Command): Command {
      commands.set(command.id, command);
      return command;
    },
    registerObsidianProtocolHandler(action: string, handler: (parameters: Record<string, string>) => void): void {
      protocolHandlers.set(action, handler);
    },
    removeCommand(commandId: string): void {
      commands.delete(commandId);
    },
    async loadData(): Promise<unknown> {
      if (pluginData.loadError) throw pluginData.loadError;
      return pluginData.current;
    },
    async saveData(data: unknown): Promise<void> {
      if (pluginData.saveError) throw pluginData.saveError;
      pluginData.current = data;
    },
    registerMarkdownCodeBlockProcessor(language: string, handler: CodeBlockProcessor): void {
      codeBlockProcessors.set(language, handler);
    },
    registerView(type: string, factory: (leaf: WorkspaceLeaf) => ItemView): void {
      registeredViews.set(type, { type, factory });
      unloadCallbacks.push(() => registeredViews.delete(type));
    },
    addSettingTab(tab: PluginSettingTab): void {
      settingTabs.push(tab);
    },
  } as unknown as Plugin;

  return {
    app,
    plugin,
    files,
    folders,
    workspace: workspaceState,
    pluginData,
    registeredEventReferences,
    commands,
    protocolHandlers,
    ribbonIcons,
    settingTabs,
    codeBlockProcessors,
    registeredViews,
    promptedDeletions,
    putFile(path, content = "", frontmatter = {}): TFile {
      ensureFolderChain(parentPath(path));
      files.set(path, entryFor(content, frontmatter));
      const file = makeFile(path);
      setParent(file);
      fileObjects.set(path, file);
      attachChild(file);
      return file;
    },
    setLinks(path, { resolved = {}, unresolved = {} }): void {
      const file = fileObjects.get(path);
      if (!file) throw new Error(`setLinks: no file at ${path}; putFile it first`);
      resolvedLinks[path] = { ...resolved };
      unresolvedLinks[path] = { ...unresolved };
      metadata.emit("resolve", file);
    },
    openEditor(path, text, cursorLine = 0, { active = true, embed = false } = {}): FakeEditorState {
      const state: FakeEditorState = {
        path,
        text,
        cursorLine,
        changes: [],
        mode: "source",
        saves: [],
        pendingSave: null,
        embed,
      };
      workspaceState.editors.set(path, state);
      if (!embed) {
        workspaceState.openPaths.add(path);
        workspaceState.openWindows.set(path, workspaceState.openWindows.get(path) ?? MAIN_WINDOW);
      }
      if (active || embed) workspaceState.activeEditor = state;
      return state;
    },
    closeEditor(path): void {
      workspaceState.editors.delete(path);
      workspaceState.openPaths.delete(path);
      workspaceState.openWindows.delete(path);
      if (workspaceState.activeEditor?.path === path) workspaceState.activeEditor = null;
    },
    putFolder(path): TFolder {
      ensureFolderChain(path);
      return folderObjects.get(path)!;
    },
    putPlugin(id, instance): void {
      communityPlugins.set(id, instance);
    },
    putCorePlugin(id, instance, enabled = true): void {
      corePlugins.set(id, { enabled, instance });
    },
    setPropertyType(name, type): void {
      propertyTypes.set(name.toLowerCase(), { name, widget: type });
    },
    assignPropertyType(name, type): void {
      assignedPropertyTypes.set(name.toLowerCase(), type);
    },
    emitVault(event, ...arguments_): void {
      vault.emit(event, ...arguments_);
    },
    emitMetadata(path, cached): void {
      if (cached) {
        const existing = files.get(path);
        // The entry's own `frontmatter` is what a later processFrontMatter mutates, so staged
        // frontmatter has to reach it or the next write drops what this call staged.
        if (existing) {
          files.set(path, { ...existing, frontmatter: cached.frontmatter ?? existing.frontmatter, metadata: cached });
        }
      }
      metadata.emit("changed", fileObjects.get(path), "", cached ?? {});
    },
    emitActiveLeafChange(file): void {
      workspaceState.activeFile = file;
      workspaceEvents.emit("active-leaf-change", { view: { file } });
    },
    emitFileOpen(file): void {
      workspaceState.activeFile = file;
      workspaceEvents.emit("file-open", file);
    },
    emitProtocol(action, parameters): void {
      protocolHandlers.get(action)?.(parameters);
    },
    emitWorkspace(event, ...arguments_): void {
      workspaceEvents.emit(event, ...arguments_);
    },
    windowFor,
    triggerUnload(): void {
      for (const callback of unloadCallbacks) callback();
      unloadCallbacks.length = 0;
    },
    setLayoutReady(): void {
      workspaceState.layoutReady = true;
      const callbacks = [...layoutReadyCallbacks];
      layoutReadyCallbacks.length = 0;
      for (const callback of callbacks) callback();
    },
    runCodeBlockProcessor(language, source, sourcePath = "Some/Note.md") {
      const handler = codeBlockProcessors.get(language);
      if (!handler) throw new Error(`No processor registered for "${language}"`);
      const element = document.createElement("div");
      let attached: MarkdownRenderChild | undefined;
      const context: MarkdownPostProcessorContext = {
        docId: "fake-doc",
        sourcePath,
        frontmatter: null,
        addChild(child) {
          attached = child;
          child.load();
        },
        getSectionInfo() {
          return null;
        },
      };
      void handler(source, element, context);
      return { el: element, ctx: context, child: attached };
    },
  };
}
