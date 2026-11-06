import { Context, Effect, Exit, Schema } from "effect";
import { type Calls, type Program, type Ticket, Public } from "../core/program.ts";
import { decode, fault } from "../core/fault.ts";
import { type Binding } from "../core/binding.ts";

export const Membership = Schema.Struct({
  id: Schema.String,
  operation: Schema.String,
  input: Schema.Json,
  collection: Schema.String,
  route: Schema.Array(Schema.String),
  rank: Schema.Number,
  automatic: Schema.Boolean,
});
export type Membership = typeof Membership.Type;
export interface CatalogEntry {
  readonly id: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly profile: string;
  readonly protocols: readonly string[];
  readonly admit: (
    calls: Calls,
    input: unknown,
    binding?: Binding,
    membership?: string,
  ) => Effect.Effect<Ticket<unknown, unknown>, unknown>;
}

/** Heterogeneous erasure occurs only at the discovery boundary. Native calls stay typed. */
export class Catalog {
  readonly alive: () => boolean;
  constructor(alive: () => boolean = () => true) {
    this.alive = alive;
  }
  readonly definitions = new Map<string, CatalogEntry>();
  add<I, A, O, E, R>(
    definition: Program<I, A, O, E, R>,
    ...provided: [R] extends [never] ? [] : [Context.Context<R>]
  ): this {
    if (this.definitions.has(definition.id))
      throw fault("catalog", "duplicate-definition", definition.id);
    const annotation = Context.getUnsafe(definition.native.annotations, Public);
    this.definitions.set(definition.id, {
      id: definition.id,
      ...annotation,
      protocols: [...definition.protocols.values.keys()],
      admit: (calls, input, binding, membership) =>
        Effect.suspend(() =>
          this.alive()
            ? decode(definition.request, input)
            : Effect.fail(fault("catalog", "host-closed", definition.id)),
        ).pipe(
          Effect.flatMap((request) => calls.admit(definition, request, { binding, membership })),
          Effect.provideContext((provided[0] ?? Context.empty()) as Context.Context<R>),
          Effect.map((ticket) => ({
            ...ticket,
            execute: Effect.suspend(() =>
              this.alive()
                ? ticket.execute
                : Effect.fail(fault("catalog", "host-closed", definition.id)),
            ).pipe(Effect.provideContext((provided[0] ?? Context.empty()) as Context.Context<R>)),
          })),
        ),
    });
    return this;
  }
  list(): readonly Omit<CatalogEntry, "admit">[] {
    return [...this.definitions.values()].map((entry) => ({
      id: entry.id,
      description: entry.description,
      tags: entry.tags,
      profile: entry.profile,
      protocols: entry.protocols,
    }));
  }
  admit(
    calls: Calls,
    operation: string,
    input: unknown,
    binding?: Binding,
    membership?: string,
  ): Effect.Effect<Ticket<unknown, unknown>, unknown> {
    const definition = this.definitions.get(operation);
    return definition
      ? definition.admit(calls, input, binding, membership)
      : Effect.fail(fault("catalog", "unknown-operation", operation));
  }
}

export function select(
  members: readonly Membership[],
  collection: string,
  under: readonly string[] = [],
): Membership[] {
  return members
    .filter(
      (item) =>
        item.collection === collection && under.every((part, index) => item.route[index] === part),
    )
    .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
}

export const admitCollection = Effect.fn("discovery.admitCollection")(function* (
  catalog: Catalog,
  calls: Calls,
  members: readonly Membership[],
  binding: Binding,
) {
  const seen = new Set<string>();
  for (const item of members) {
    if (seen.has(item.id)) return yield* fault("collection", "duplicate-membership", item.id);
    seen.add(item.id);
  }
  // No authored body executes until this whole frontier has admitted.
  return yield* Effect.forEach(members, (item) =>
    catalog.admit(calls, item.operation, item.input, binding, item.id),
  );
});

export const executeCollection = Effect.fn("discovery.executeCollection")(function* (
  tickets: readonly Ticket<unknown, unknown>[],
  policy: "fail-fast" | "collect-all",
) {
  const results: {
    occurrence: string;
    state: "completed" | "failed";
    result?: unknown;
    cause?: string;
  }[] = [];
  for (const ticket of tickets) {
    const exit = yield* Effect.exit(ticket.execute);
    if (Exit.isSuccess(exit))
      results.push({ occurrence: ticket.occurrence, state: "completed", result: exit.value });
    else {
      results.push({ occurrence: ticket.occurrence, state: "failed", cause: String(exit.cause) });
      if (policy === "fail-fast") return yield* Effect.failCause(exit.cause);
    }
  }
  return results;
});
