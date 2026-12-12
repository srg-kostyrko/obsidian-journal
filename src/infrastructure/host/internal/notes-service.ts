import { createNanoEvents } from "nanoevents";
import { TFile, TFolder } from "obsidian";

import { inject } from "@/infrastructure/di";
import type { Subscribable, TypedEmitter } from "@/infrastructure/events";
import { AsyncResult, Err, None, Ok, Some } from "@/infrastructure/result";
import type { Option, Result } from "@/infrastructure/result";

import {
  FolderNotFoundError,
  FrontmatterError,
  NoteAlreadyExistsError,
  NoteCreateError,
  NoteDeleteError,
  NoteNotFoundError,
  NoteReadError,
  NoteRenameError,
  NoteWriteError,
} from "../errors";

import { toNote } from "./obsidian-bridge";
import { InternalObsidianAppToken, InternalPluginToken } from "./tokens";

import type { Note, NotesEvents, VaultPath } from "../types";

export class NotesService {
  readonly #app = inject(InternalObsidianAppToken);
  readonly #plugin = inject(InternalPluginToken);
  readonly #emitter: TypedEmitter<NotesEvents> = createNanoEvents();

  readonly events: Subscribable<NotesEvents> = this.#emitter;

  constructor() {
    this.#plugin.registerEvent(
      this.#app.vault.on("create", (file) => {
        if (file instanceof TFile) this.#emitter.emit("created", toNote(file));
      }),
    );
    this.#plugin.registerEvent(
      this.#app.vault.on("rename", (file, oldPath) => {
        if (file instanceof TFile) {
          this.#emitter.emit("renamed", { from: oldPath as VaultPath, to: file.path as VaultPath });
        }
      }),
    );
    this.#plugin.registerEvent(
      this.#app.vault.on("delete", (file) => {
        if (file instanceof TFile) this.#emitter.emit("deleted", file.path as VaultPath);
      }),
    );
    this.#plugin.registerEvent(
      this.#app.vault.on("modify", (file) => {
        if (file instanceof TFile) this.#emitter.emit("modified", file.path as VaultPath);
      }),
    );
    this.#plugin.registerEvent(
      this.#app.metadataCache.on("changed", (file) => {
        if (file instanceof TFile) this.#emitter.emit("metadata-changed", file.path as VaultPath);
      }),
    );
  }

  #requireFile(path: VaultPath): Result<TFile, NoteNotFoundError> {
    const file = this.#app.vault.getAbstractFileByPath(path);
    if (file instanceof TFile) return new Ok<TFile, NoteNotFoundError>(file);
    return new Err<TFile, NoteNotFoundError>(new NoteNotFoundError(path));
  }

  async #create(path: VaultPath, content: string): Promise<Note> {
    await this.#ensureFolderExists(path);
    const file = await this.#app.vault.create(path, content);
    return toNote(file);
  }

  async #rename(file: TFile, newPath: VaultPath): Promise<Note> {
    // The folder still has to exist first: renameFile is vault.rename wrapped in a link
    // update, and vault.rename bottoms out in fsPromises.rename, which fails on a missing
    // destination directory rather than creating it.
    await this.#ensureFolderExists(newPath);
    await this.#app.fileManager.renameFile(file, newPath);
    return toNote(file);
  }

  #trash(entry: TFile | TFolder, path: VaultPath): AsyncResult<void, NoteDeleteError> {
    // From 1.15 trashFile resolves false when it left the entry in place — the system trash
    // refused the move (Obsidian shows its own notice) or the entry is the vault root. Earlier
    // versions resolve undefined, which is a success: `!removed` would fail every delete there.
    return AsyncResult.fromPromise<boolean | undefined, NoteDeleteError>(
      this.#app.fileManager.trashFile(entry),
      (cause) => new NoteDeleteError(path, cause),
    ).flatMap((removed) =>
      removed === undefined || removed
        ? AsyncResult.ok()
        : AsyncResult.err(new NoteDeleteError(path, "Obsidian left it in place")),
    );
  }

  async #ensureFolderExists(path: VaultPath): Promise<void> {
    const segments = path.split("/");
    if (path.endsWith(".md")) segments.pop();
    if (segments.length === 0) return;
    const folderPath = segments.join("/");
    if (!folderPath) return;
    if (!this.#app.vault.getAbstractFileByPath(folderPath)) {
      await this.#app.vault.createFolder(folderPath);
    }
  }

  find(path: VaultPath): Option<Note> {
    const file = this.#app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return new None<Note>();
    return new Some<Note>(toNote(file));
  }

  folderExists(folder: VaultPath): boolean {
    return this.#app.vault.getFolderByPath(folder || "/") !== null;
  }

  listInFolder(folder: VaultPath): AsyncResult<VaultPath[], FolderNotFoundError> {
    const target = this.#app.vault.getFolderByPath(folder || "/");
    if (!target) return AsyncResult.err(new FolderNotFoundError(folder));
    const results: VaultPath[] = [];
    const queue: TFolder[] = [target];
    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) break;
      for (const child of current.children) {
        if (child instanceof TFile) results.push(child.path as VaultPath);
        else if (child instanceof TFolder) queue.push(child);
      }
    }
    return AsyncResult.ok(results);
  }

  allMarkdownNotes(): VaultPath[] {
    return this.#app.vault.getMarkdownFiles().map((file) => file.path as VaultPath);
  }

  listFolders(): VaultPath[] {
    return this.#app.vault
      .getAllLoadedFiles()
      .filter((file): file is TFolder => file instanceof TFolder)
      .map((folder) => folder.path as VaultPath);
  }

  isUserIgnored(path: VaultPath): boolean {
    // Not in obsidian.d.ts, but present in app.js from 1.8.7 through 1.14.4.
    const cache: object & { isUserIgnored?: (path: string) => boolean } = this.#app.metadataCache;
    return cache.isUserIgnored?.(path) ?? false;
  }

  listFiles(): VaultPath[] {
    return this.#app.vault.getFiles().map((file) => file.path as VaultPath);
  }

  // An existing file gets Obsidian's own link text, which follows the vault's link format; an empty
  // source path makes "relative" resolve from the vault root, so the text works from any note. A
  // file that does not exist yet is named by its full path, so following the link creates it
  // where it belongs instead of in the default folder for new notes.
  linkTextFor(path: VaultPath): string {
    const file = this.#app.vault.getAbstractFileByPath(path);
    if (file instanceof TFile) return this.#app.metadataCache.fileToLinktext(file, "");
    return path.replace(/\.md$/, "");
  }

  create(path: VaultPath, content: string): AsyncResult<Note, NoteAlreadyExistsError | NoteCreateError> {
    if (this.#app.vault.getAbstractFileByPath(path)) {
      return AsyncResult.err(new NoteAlreadyExistsError(path));
    }
    return AsyncResult.fromPromise(this.#create(path, content), (cause) => new NoteCreateError(path, cause));
  }

  read(path: VaultPath): AsyncResult<string, NoteNotFoundError | NoteReadError> {
    const file = this.#requireFile(path);
    if (!file.isOk()) return AsyncResult.err(file.error);
    return AsyncResult.fromPromise(this.#app.vault.read(file.value), (cause) => new NoteReadError(path, cause));
  }

  // `read` bypasses Obsidian's in-memory cache; callers that don't need write-fresh
  // content (a size count, for instance) should read through the cache instead.
  readCached(path: VaultPath): AsyncResult<string, NoteNotFoundError | NoteReadError> {
    const file = this.#requireFile(path);
    if (!file.isOk()) return AsyncResult.err(file.error);
    return AsyncResult.fromPromise(this.#app.vault.cachedRead(file.value), (cause) => new NoteReadError(path, cause));
  }

  write(path: VaultPath, content: string): AsyncResult<void, NoteNotFoundError | NoteWriteError> {
    const file = this.#requireFile(path);
    if (!file.isOk()) return AsyncResult.err(file.error);
    return AsyncResult.fromPromise(
      this.#app.vault.modify(file.value, content),
      (cause) => new NoteWriteError(path, cause),
    );
  }

  // vault.process is Obsidian's read-modify-write under its own lock. vault.modify would read,
  // transform and write as three steps, losing whatever the user typed in between.
  process(
    path: VaultPath,
    transform: (content: string) => string,
  ): AsyncResult<string, NoteNotFoundError | NoteWriteError> {
    const file = this.#requireFile(path);
    if (!file.isOk()) return AsyncResult.err(file.error);
    return AsyncResult.fromPromise(
      this.#app.vault.process(file.value, transform),
      (cause) => new NoteWriteError(path, cause),
    );
  }

  append(path: VaultPath, content: string): AsyncResult<void, NoteNotFoundError | NoteWriteError> {
    const file = this.#requireFile(path);
    if (!file.isOk()) return AsyncResult.err(file.error);
    return AsyncResult.fromPromise(
      this.#app.vault.append(file.value, content),
      (cause) => new NoteWriteError(path, cause),
    );
  }

  rename(
    path: VaultPath,
    newPath: VaultPath,
  ): AsyncResult<Note, NoteNotFoundError | NoteAlreadyExistsError | NoteRenameError> {
    const file = this.#requireFile(path);
    if (!file.isOk()) return AsyncResult.err(file.error);
    if (this.#app.vault.getAbstractFileByPath(newPath)) {
      return AsyncResult.err(new NoteAlreadyExistsError(newPath));
    }
    return AsyncResult.fromPromise(
      this.#rename(file.value, newPath),
      (cause) => new NoteRenameError(path, newPath, cause),
    );
  }

  delete(path: VaultPath): AsyncResult<void, NoteNotFoundError | NoteDeleteError> {
    const file = this.#requireFile(path);
    if (!file.isOk()) return AsyncResult.err(file.error);
    return this.#trash(file.value, path);
  }

  deleteFolder(path: VaultPath): AsyncResult<void, FolderNotFoundError | NoteDeleteError> {
    const folder = this.#app.vault.getFolderByPath(path);
    if (!folder) return AsyncResult.err(new FolderNotFoundError(path));
    return this.#trash(folder, path);
  }

  updateFrontmatter(
    path: VaultPath,
    mutate: (fm: Record<string, unknown>) => void,
  ): AsyncResult<void, NoteNotFoundError | FrontmatterError> {
    const file = this.#requireFile(path);
    if (!file.isOk()) return AsyncResult.err(file.error);
    return AsyncResult.fromPromise(
      this.#app.fileManager.processFrontMatter(file.value, mutate),
      (cause) => new FrontmatterError(path, cause),
    );
  }
}
