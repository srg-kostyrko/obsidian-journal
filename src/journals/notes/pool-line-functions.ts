import type { VaultPath } from "@/infrastructure/host";
import { Err, Ok, type Result } from "@/infrastructure/result";
import { TemplateRenderError, tokenize, type FunctionHandler, type FunctionInput } from "@/templates";

import { lineAt, positionInYear } from "./pool-lines";

import type { JournalWrite } from "../config";

const RANDOM_LINE = "random_line";
const LINE_OF_YEAR = "line_of_year";
const POOL_FUNCTIONS: ReadonlySet<string> = new Set([RANDOM_LINE, LINE_OF_YEAR]);

function poolPathOf(argument: string): VaultPath {
  return (argument.endsWith(".md") ? argument : `${argument}.md`) as VaultPath;
}

export function poolPathsIn(template: string): VaultPath[] {
  const paths = new Set<VaultPath>();
  for (const token of tokenize(template)) {
    if (token.kind === "function" && POOL_FUNCTIONS.has(token.name)) paths.add(poolPathOf(token.arg));
  }
  return [...paths];
}

/** The pool functions of one note's creation: the pools it has read and the lines it has already drawn. */
export class PoolLineFunctions {
  readonly #pools = new Map<VaultPath, readonly string[]>();
  readonly #remaining = new Map<VaultPath, string[]>();
  readonly #write: JournalWrite["type"] | undefined;

  readonly handlers: readonly FunctionHandler[] = [
    { name: RANDOM_LINE, render: (input) => this.#render(input, (path) => this.#draw(path)) },
    { name: LINE_OF_YEAR, render: (input) => this.#render(input, (path) => this.#ofYear(path, input)) },
  ];

  constructor(write: JournalWrite["type"] | undefined) {
    this.#write = write;
  }

  #render(input: FunctionInput, pick: (path: VaultPath) => string | undefined): Result<string, TemplateRenderError> {
    const line = input.modifiers.length > 0 || input.format !== undefined ? undefined : pick(poolPathOf(input.arg));
    if (line === undefined) return new Err(new TemplateRenderError("pool-line-unresolved"));
    // Without the pool functions, or a pool naming itself would never finish.
    return new Ok(
      input.engine
        .renderString(line, input.context.withoutFunctions())
        .match({ ok: (rendered) => rendered, err: () => line }),
    );
  }

  #draw(path: VaultPath): string | undefined {
    let remaining = this.#remaining.get(path) ?? [];
    if (remaining.length === 0) {
      remaining = [...(this.#pools.get(path) ?? [])];
      this.#remaining.set(path, remaining);
    }
    return remaining.splice(Math.floor(Math.random() * remaining.length), 1).at(0);
  }

  #ofYear(path: VaultPath, input: FunctionInput): string | undefined {
    if (this.#write === undefined) return undefined;
    return lineAt(this.#pools.get(path) ?? [], positionInYear(this.#write, input.sourceDate));
  }

  has(path: VaultPath): boolean {
    return this.#pools.has(path);
  }

  add(path: VaultPath, lines: readonly string[]): void {
    this.#pools.set(path, lines);
  }
}
