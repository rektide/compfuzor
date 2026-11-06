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
export type Admission<A, E = Fault, R = never> = {
  readonly value: A;
  readonly conditions: readonly Condition[];
  readonly claims: readonly string[];
  readonly verify: Effect.Effect<void, E, R>;
};
export const admitted = <A, E = never, R = never>(
  value: A,
  options: Partial<Omit<Admission<A, E, R>, "value">> = {},
): Admission<A, E, R> => ({ value, conditions: [], claims: [], verify: Effect.void, ...options });

export interface CallOptions {
  readonly label?: string;
  readonly binding?: Binding;
  readonly membership?: string;
}
export interface Ticket<O, E = Fault, R = never> {
  readonly occurrence: string;
  readonly description: unknown;
  readonly execute: Effect.Effect<O, E | Fault, R>;
  readonly result: ResultRef<O>;
}

export interface Calls {
  readResult<O>(
    reference: ResultRef<O>,
    expected: Schema.Codec<NoInfer<O>>,
  ): Effect.Effect<O, Fault>;
  invoke<I, A, O, E, R>(
    program: Program<I, A, O, E, R>,
    input: NoInfer<I>,
    options?: CallOptions,
  ): Effect.Effect<O, E | Fault, R>;
  admit<I, A, O, E, R>(
    program: Program<I, A, O, E, R>,
    input: NoInfer<I>,
    options?: CallOptions,
  ): Effect.Effect<Ticket<O, E, R>, E | Fault, R>;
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
export type Managed =
  | Invocation
  | WorkflowEngine.WorkflowEngine
  | WorkflowEngine.WorkflowInstance
  | Scope.Scope;

export interface Program<I, A, O, E = Fault, R = never> {
  readonly id: string;
  /** Same token asserts the same code/schema contract, NOT the same bound resource. */
  readonly implementation: symbol;
  readonly request: Schema.Codec<I>;
  readonly admission: Schema.Codec<A>;
  readonly result: Schema.Codec<O>;
  readonly error: Schema.Codec<E | Fault>;
  readonly native: Workflow.Workflow<string, Payload<A>, Schema.Codec<O>, Schema.Codec<E | Fault>>;
  readonly protocols: Offers;
  readonly admit: (
    request: I,
    context: Invocation["Service"],
  ) => Effect.Effect<Admission<A, E | Fault, R>, E | Fault, R>;
  readonly body: (input: A) => Effect.Effect<O, E | Fault, R | Managed>;
}

/** A typed pairing with a REAL native Workflow, not a custom instruction AST. */
export type ProgramOptions<I, A, O, E = Fault, R = never, AR = never> = Omit<
  Program<I, A, O, E, R>,
  "native" | "protocols" | "implementation" | "error" | "admit"
> & {
  readonly admit: (
    request: I,
    context: Invocation["Service"],
  ) => Effect.Effect<Admission<A, E | Fault, AR>, E | Fault, AR>;
  readonly description: string;
  readonly tags?: readonly string[];
  readonly protocols?: Offers;
  readonly error?: Schema.Codec<E>;
  readonly implementation?: symbol;
};

export function program<I, A, O, E = Fault, R = never, AR = never>(
  options: ProgramOptions<I, A, O, E, R, AR>,
): Program<I, A, O, E, AR | Exclude<R, Managed>> {
  const error = (options.error ? Schema.Union([Fault, options.error]) : Fault) as Schema.Codec<
    E | Fault
  >;
  const native = Workflow.make(options.id, {
    payload: { run: Schema.String, occurrence: Schema.String, input: options.admission },
    success: options.result,
    error,
    idempotencyKey: ({ run, occurrence }) => `${run}/${occurrence}`,
  }).annotate(Public, {
    description: options.description,
    tags: options.tags ?? [],
    profile: "finite-memory/no-retry",
  });
  return {
    ...options,
    error,
    implementation: options.implementation ?? Symbol(options.id),
    native,
    protocols: options.protocols ?? offers(),
  } as Program<I, A, O, E, AR | Exclude<R, Managed>>;
}
