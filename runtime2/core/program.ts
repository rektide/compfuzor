import { Context, Effect, Schema, type Scope } from "effect";
import { Workflow, WorkflowEngine } from "effect/workflow";
import { type Binding } from "./binding.ts";
import { Fault } from "./fault.ts";
import { type Workspace } from "./workspace.ts";
import { type ResultRef } from "./results.ts";

export interface Condition {
  readonly id: string;
  readonly state: "observed" | "deferred";
  readonly description: string;
}
export interface Admission<A> {
  readonly value: A;
  readonly conditions: readonly Condition[];
  readonly claims: readonly string[];
  readonly verify: Effect.Effect<void, Fault>;
}
export const admitted = <A>(
  value: A,
  options: Partial<Omit<Admission<A>, "value">> = {},
): Admission<A> => ({ value, conditions: [], claims: [], verify: Effect.void, ...options });

export interface CallOptions {
  readonly label?: string;
  readonly binding?: Binding;
  readonly membership?: string;
}
export interface Ticket<O> {
  readonly occurrence: string;
  readonly description: unknown;
  readonly execute: Effect.Effect<O, Fault>;
  readonly result: ResultRef<O>;
}

export interface Calls {
  readResult<O>(
    reference: ResultRef<O>,
    expected: Schema.Codec<NoInfer<O>>,
  ): Effect.Effect<O, Fault>;
  invoke<I, A, O>(
    program: Program<I, A, O>,
    input: NoInfer<I>,
    options?: CallOptions,
  ): Effect.Effect<O, Fault>;
  admit<I, A, O>(
    program: Program<I, A, O>,
    input: NoInfer<I>,
    options?: CallOptions,
  ): Effect.Effect<Ticket<O>, Fault>;
}
export class Invocation extends Context.Service<
  Invocation,
  {
    readonly run: string;
    readonly occurrence: string;
    readonly binding: Binding;
    readonly workspace: Workspace;
    readonly calls: Calls;
    readonly evidence: (event: string, data: unknown) => Effect.Effect<void>;
  }
>()("compfuzor/runtime2/Invocation") {}

export class Public extends Context.Service<
  Public,
  {
    readonly description: string;
    readonly tags: readonly string[];
    readonly profile: "finite-memory/no-retry";
  }
>()("compfuzor/runtime2/Public") {}

export const occurrenceKey = (context: Pick<Invocation["Service"], "run" | "occurrence">): string =>
  `${context.run}/${context.occurrence}`;

export interface Protocol<A> {
  readonly id: string;
  readonly _type?: A;
}
export const protocol = <A>(id: string): Protocol<A> => ({ id });
export interface Offers {
  readonly values: ReadonlyMap<string, unknown>;
  get<A>(key: Protocol<A>): A | undefined;
}
export function offers(entries: readonly (readonly [Protocol<unknown>, unknown])[] = []): Offers {
  const values = new Map(entries.map(([key, value]) => [key.id, value]));
  return { values, get: <A>(key: Protocol<A>) => values.get(key.id) as A | undefined };
}

type Payload<A> = Schema.Struct<{
  run: typeof Schema.String;
  occurrence: typeof Schema.String;
  input: Schema.Codec<A>;
}>;
export interface Program<I, A, O> {
  readonly id: string;
  readonly request: Schema.Codec<I>;
  readonly admission: Schema.Codec<A>;
  readonly result: Schema.Codec<O>;
  readonly native: Workflow.Workflow<string, Payload<A>, Schema.Codec<O>, typeof Fault>;
  readonly protocols: Offers;
  readonly admit: (
    request: I,
    context: Invocation["Service"],
  ) => Effect.Effect<Admission<A>, Fault>;
  readonly body: (
    input: A,
  ) => Effect.Effect<
    O,
    Fault,
    Invocation | WorkflowEngine.WorkflowEngine | WorkflowEngine.WorkflowInstance | Scope.Scope
  >;
}

/** A typed pairing with a REAL native Workflow, not a custom instruction AST. */
export function program<I, A, O>(
  options: Omit<Program<I, A, O>, "native" | "protocols"> & {
    readonly description: string;
    readonly tags?: readonly string[];
    readonly protocols?: Offers;
  },
): Program<I, A, O> {
  const native = Workflow.make(options.id, {
    payload: { run: Schema.String, occurrence: Schema.String, input: options.admission },
    success: options.result,
    error: Fault,
    idempotencyKey: ({ run, occurrence }) => `${run}/${occurrence}`,
  }).annotate(Public, {
    description: options.description,
    tags: options.tags ?? [],
    profile: "finite-memory/no-retry",
  });
  return { ...options, native, protocols: options.protocols ?? offers() };
}
