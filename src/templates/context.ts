import type { CalendarDate, Clock } from "@/calendar";

import type { FunctionHandler } from "./handlers";
import type { VariableSpec } from "./types";

export class TemplateContext {
  static empty(): TemplateContext {
    return new TemplateContext(new Map());
  }

  readonly #variables: ReadonlyMap<string, VariableSpec>;
  readonly #functions: ReadonlyMap<string, FunctionHandler>;

  private constructor(
    variables: ReadonlyMap<string, VariableSpec>,
    functions: ReadonlyMap<string, FunctionHandler> = new Map(),
  ) {
    this.#variables = variables;
    this.#functions = functions;
  }

  #with(name: string, spec: VariableSpec): TemplateContext {
    const next = new Map(this.#variables);
    next.set(name, spec);
    return new TemplateContext(next, this.#functions);
  }

  // The fallback lets a template token spelled in a different case (e.g. `{{Date}}`) still
  // resolve its variable's binding. Exact match wins first, so two variables differing only in
  // case each keep their own binding — numbering source names are user-authored and unique only
  // case-sensitively (config.ts).
  #lookup(name: string): { name: string; spec: VariableSpec } | undefined {
    const exact = this.#variables.get(name);
    if (exact) return { name, spec: exact };
    const lowered = name.toLowerCase();
    for (const [key, spec] of this.#variables) {
      if (key.toLowerCase() === lowered) return { name: key, spec };
    }
    return undefined;
  }

  string(name: string, value: string): TemplateContext {
    return this.#with(name, { kind: "string", value });
  }

  number(name: string, value: number): TemplateContext {
    return this.#with(name, { kind: "number", value });
  }

  date(name: string, value: CalendarDate, defaultFormat: string, options?: { invertible?: boolean }): TemplateContext {
    return this.#with(name, {
      kind: "date",
      value,
      defaultFormat,
      ...(options?.invertible === false && { invertible: false }),
    });
  }

  derived(name: string, value: CalendarDate, compute: (date: CalendarDate) => number): TemplateContext {
    return this.#with(name, { kind: "derived", value, compute });
  }

  clock(name: string, value: Clock, defaultFormat: string): TemplateContext {
    return this.#with(name, { kind: "clock", value, defaultFormat });
  }

  withSpec(name: string, spec: VariableSpec): TemplateContext {
    return this.#with(name, spec);
  }

  /** Binds functions for this render only, ahead of the globally registered ones. */
  withFunctions(handlers: readonly FunctionHandler[]): TemplateContext {
    const next = new Map(this.#functions);
    for (const handler of handlers) next.set(handler.name, handler);
    return new TemplateContext(this.#variables, next);
  }

  withoutFunctions(): TemplateContext {
    return new TemplateContext(this.#variables);
  }

  getFunction(name: string): FunctionHandler | undefined {
    return this.#functions.get(name);
  }

  get(name: string): VariableSpec | undefined {
    return this.#lookup(name)?.spec;
  }

  // The name a variable was defined under, for a token that may have spelled it in any case.
  // Bindings are keyed by this so a caller reading `bindings.get("date")` finds `{{Date}}`'s value.
  canonicalName(name: string): string | undefined {
    return this.#lookup(name)?.name;
  }

  has(name: string): boolean {
    return this.#lookup(name) !== undefined;
  }
}
