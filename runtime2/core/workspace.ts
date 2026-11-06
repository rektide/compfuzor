import { Effect, Schema } from "effect";
import { decode, fault, type Fault } from "./fault.ts";

export interface Cell<A> {
  readonly id: string;
  readonly schema: Schema.Codec<A>;
}
export const cell = <A>(id: string, schema: Schema.Codec<A>): Cell<A> => ({ id, schema });
export interface Revision<A> {
  readonly value: A;
  readonly revision: number;
  readonly writer: string;
}
export interface Transition {
  readonly cell: string;
  readonly revision: number;
  readonly writer: string;
  readonly reason: string;
}

/** No references to caller-owned mutable objects escape reads or writes. */
export class Workspace {
  readonly values = new Map<string, Revision<unknown>>();
  readonly originals = new Map<string, unknown>();
  readonly transitions: Transition[] = [];
  readonly listeners = new Map<symbol, (transition: Transition) => Effect.Effect<void>>();

  listen(listener: (transition: Transition) => Effect.Effect<void>): () => void {
    const id = Symbol();
    this.listeners.set(id, listener);
    return () => {
      this.listeners.delete(id);
    };
  }

  observe<A>(key: Cell<A>, input: unknown): Effect.Effect<A, Fault> {
    return decode(key.schema, input).pipe(
      Effect.flatMap((value) =>
        Effect.sync(() => {
          if (this.originals.has(key.id)) throw fault("workspace", "already-observed", key.id);
          this.originals.set(key.id, structuredClone(value));
          return structuredClone(value);
        }),
      ),
    );
  }

  read<A>(key: Cell<A>): Effect.Effect<Revision<A>, Fault> {
    return Effect.suspend(() => {
      const found = this.values.get(key.id);
      return found
        ? decode(key.schema, found.value).pipe(
            Effect.map((value) => ({ ...found, value: structuredClone(value) })),
          )
        : Effect.fail(fault("workspace", "missing-cell", key.id));
    });
  }

  set<A>(
    key: Cell<A>,
    input: A,
    writer: string,
    reason: string,
    expected?: number,
  ): Effect.Effect<Revision<A>, Fault> {
    return decode(key.schema, input).pipe(
      Effect.flatMap((value) =>
        Effect.suspend(() => {
          const previous = this.values.get(key.id)?.revision ?? 0;
          if (expected !== undefined && previous !== expected) {
            return Effect.fail(fault("workspace", "revision-conflict", key.id));
          }
          const next = { value: structuredClone(value), revision: previous + 1, writer };
          this.values.set(key.id, next);
          const transition = { cell: key.id, revision: next.revision, writer, reason };
          this.transitions.push(transition);
          return Effect.forEach([...this.listeners.values()], (listener) =>
            listener(transition),
          ).pipe(Effect.as(structuredClone(next)));
        }),
      ),
    );
  }

  update<A>(
    key: Cell<A>,
    writer: string,
    reason: string,
    change: (value: A) => A,
  ): Effect.Effect<Revision<A>, Fault> {
    return this.read(key).pipe(
      Effect.flatMap((previous) =>
        this.set(key, change(previous.value), writer, reason, previous.revision),
      ),
    );
  }
}

export interface Initializer {
  readonly id: string;
  readonly stage: "observe" | "adjust" | "resolve";
  readonly order: number;
  readonly run: (workspace: Workspace, writer: string) => Effect.Effect<void, Fault>;
}
export const initialize = Effect.fn("runtime2.initialize")(function* (
  workspace: Workspace,
  contributors: readonly Initializer[],
  execute?: (contributor: Initializer) => Effect.Effect<void, Fault>,
) {
  const stages = { observe: 0, adjust: 1, resolve: 2 };
  const seen = new Set<string>();
  for (const item of contributors) {
    if (seen.has(item.id)) return yield* fault("init", "duplicate-contributor", item.id);
    seen.add(item.id);
  }
  for (const item of [...contributors].sort(
    (a, b) => stages[a.stage] - stages[b.stage] || a.order - b.order || a.id.localeCompare(b.id),
  )) {
    yield* execute ? execute(item) : item.run(workspace, `init/${item.id}`);
  }
});
