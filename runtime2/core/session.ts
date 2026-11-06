import { Cause, Context, Effect, Exit, Schema, type Scope } from "effect";
import { WorkflowEngine } from "effect/workflow";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Binding, type Binding as BindingType } from "./binding.ts";
import { decode, fault, type Fault } from "./fault.ts";
import {
  Invocation,
  admitted,
  program,
  type Calls,
  type CallOptions,
  type Program,
  type Ticket,
  type Managed,
} from "./program.ts";
import { Workspace, initialize, type Initializer } from "./workspace.ts";

export interface Event {
  readonly sequence: number;
  readonly at: string;
  readonly run: string;
  readonly occurrence: string;
  readonly event: string;
  readonly data: unknown;
}
export interface Session extends Calls {
  readonly run: string;
  readonly workspace: Workspace;
  readonly events: Event[];
  readonly reportingFailures: string[];
}

const leasedEngines = new WeakSet<object>();

/** Each session must live inside its engine's Scope. Never advertises crash resume. */
export const openSession = Effect.fn("runtime2.openSession")(function* (options: {
  readonly binding: BindingType;
  readonly journal?: string;
  readonly workspace?: Workspace;
  readonly init?: readonly Initializer[];
}): Effect.fn.Return<Session, Fault, WorkflowEngine.WorkflowEngine | Scope.Scope> {
  const binding = yield* decode(Binding, options.binding);
  const engine = yield* WorkflowEngine.WorkflowEngine;
  if (leasedEngines.has(engine))
    return yield* fault(
      "invocation",
      "engine-already-leased",
      "The finite profile requires one active session per memory engine",
    );
  yield* Effect.acquireRelease(
    Effect.sync(() => {
      leasedEngines.add(engine);
    }),
    () =>
      Effect.sync(() => {
        leasedEngines.delete(engine);
      }),
  );
  const scope = yield* Effect.scope;
  const run = randomUUID();
  let active = true;
  yield* Effect.addFinalizer(() =>
    Effect.sync(() => {
      active = false;
    }),
  );
  const workspace = options.workspace ?? new Workspace();
  const events: Event[] = [];
  const reportingFailures: string[] = [];
  const registered = new Map<string, symbol>();
  // Only this heterogeneous dispatch boundary erases domain error/result types.
  const handlers = new Map<
    string,
    () => Effect.Effect<unknown, unknown, Exclude<Managed, Invocation>>
  >();
  const results = new Map<
    string,
    { definition: string; state: "admitted" | "started" | "completed" | "failed"; value?: unknown }
  >();
  let counter = 0;
  let journalTail = Promise.resolve();

  // Reporting is secondary. In particular, a failed append NEVER retries a mutation.
  const record = (occurrence: string, event: string, data: unknown) =>
    Effect.promise(async () => {
      const entry: Event = {
        sequence: events.length + 1,
        at: new Date().toISOString(),
        run,
        occurrence,
        event,
        data,
      };
      events.push(entry);
      if (options.journal) {
        journalTail = journalTail.then(async () => {
          try {
            await mkdir(path.dirname(options.journal!), { recursive: true });
            await appendFile(options.journal!, `${JSON.stringify(entry)}\n`, { mode: 0o600 });
          } catch (cause) {
            reportingFailures.push(String(cause));
          }
        });
        await journalTail;
      }
    });

  const makeCalls = (parent?: string, inherited = binding): Calls => ({
    readResult: (reference, expected) =>
      Effect.suspend(() => {
        if (!active) return Effect.fail(fault("invocation", "session-closed", run));
        if (reference.run !== run)
          return Effect.fail(fault("result", "foreign-run", reference.run));
        const produced = results.get(reference.occurrence);
        if (!produced || produced.definition !== reference.definition)
          return Effect.fail(fault("result", "unknown-producer", reference.occurrence));
        if (produced.state !== "completed")
          return Effect.fail(
            fault(
              "result",
              produced.state === "failed" ? "producer-failed" : "deferred-result-not-ready",
              reference.occurrence,
            ),
          );
        return decode(expected, produced.value).pipe(Effect.map((value) => structuredClone(value)));
      }),
    invoke: <I, A, O, E, R>(definition: Program<I, A, O, E, R>, input: I, opts?: CallOptions) =>
      makeCalls(parent, inherited)
        .admit(definition, input, opts)
        .pipe(Effect.flatMap((ticket) => ticket.execute)),
    admit: <I, A, O, E, R>(
      definition: Program<I, A, O, E, R>,
      input: I,
      opts: CallOptions = {},
    ): Effect.Effect<Ticket<O, E, Exclude<R, Managed>>, E | Fault, Exclude<R, Managed>> =>
      Effect.gen(function* () {
        if (!active) return yield* fault("invocation", "session-closed", run);
        const occurrence = `${++counter}:${opts.label ?? definition.id}`;
        const selected = yield* decode(Binding, opts.binding ?? inherited);
        const context: Invocation["Service"] = {
          run,
          occurrence,
          binding: structuredClone(selected),
          workspace,
          calls: makeCalls(occurrence, selected),
          evidence: (event, data) => record(occurrence, event, data),
        };
        yield* record(occurrence, "requested", {
          definition: definition.id,
          parent,
          membership: opts.membership,
          binding: {
            provider: selected.provider,
            workload: selected.workload,
            target: selected.target,
            execution: {
              kind: selected.execution.kind,
              cwd: selected.execution.cwd,
              tools: selected.execution.tools,
              envKeys: Object.keys(selected.execution.env),
            },
          },
        });
        const request = yield* decode(definition.request, input);
        const admissionExit = yield* Effect.exit(definition.admit(request, context));
        if (Exit.isFailure(admissionExit)) {
          yield* record(occurrence, "admission-rejected", {
            cause: Cause.pretty(admissionExit.cause),
          });
          return yield* Effect.failCause(admissionExit.cause);
        }
        const admission = admissionExit.value;
        const value = structuredClone(yield* decode(definition.admission, admission.value));
        const description = {
          definition: definition.id,
          occurrence,
          conditions: admission.conditions,
          claims: admission.claims,
        };
        yield* record(occurrence, "admitted", description);
        results.set(occurrence, { definition: definition.id, state: "admitted" });
        let consumed = false;
        return {
          occurrence,
          result: { run, occurrence, definition: definition.id },
          description,
          execute: Effect.uninterruptibleMask((restore) =>
            Effect.gen(function* () {
              if (consumed) return yield* fault("invocation", "ticket-consumed", occurrence);
              if (!active) return yield* fault("invocation", "session-closed", run);
              consumed = true;
              const verified = yield* Effect.exit(restore(admission.verify));
              if (Exit.isFailure(verified)) {
                yield* record(occurrence, "guard-rejected", {
                  cause: Cause.pretty(verified.cause),
                });
                return yield* Effect.failCause(verified.cause);
              }
              const known = registered.get(definition.id);
              if (known && known !== definition.implementation)
                return yield* fault("invocation", "definition-conflict", definition.id);
              if (!known) {
                // Handlers read occurrence payloads; no request is captured at registration.
                yield* engine
                  .register(definition.native, ({ occurrence: id }) =>
                    Effect.suspend(() => {
                      const handler = handlers.get(id);
                      if (!handler)
                        return Effect.fail(fault("invocation", "missing-occurrence", id));
                      return handler() as Effect.Effect<O, E | Fault, Exclude<Managed, Invocation>>;
                    }),
                  )
                  .pipe(Effect.provideService(ScopeTag, scope));
                registered.set(definition.id, definition.implementation);
              }
              // Capture the EXECUTING call's domain services, not the first registration
              // or admission environment. Never carry the parent's native instance/scope.
              const services = (yield* Effect.context<Exclude<R, Managed>>()).pipe(
                Context.omit(
                  Invocation,
                  WorkflowEngine.WorkflowEngine,
                  WorkflowEngine.WorkflowInstance,
                  ScopeTag,
                ),
              );
              handlers.set(
                occurrence,
                () =>
                  definition
                    .body(value)
                    .pipe(
                      Effect.provideContext(services),
                      Effect.provideService(Invocation, context),
                    ) as Effect.Effect<unknown, unknown, Exclude<Managed, Invocation>>,
              );
              results.set(occurrence, { definition: definition.id, state: "started" });
              yield* record(occurrence, "started", { definition: definition.id });
              const payload = { run, occurrence, input: value };
              const executionId = yield* definition.native.executionId(payload);
              const exit = yield* Effect.exit(
                restore(
                  definition.native.execute(payload).pipe(
                    Effect.provideService(WorkflowEngine.WorkflowEngine, engine),
                    // rc.118 interrupt() marks a running workflow for later interruption;
                    // it does not cancel its fiber. This finite profile uses forced fiber
                    // interruption and structured child calls, never compensation/replay.
                    Effect.onInterrupt(() =>
                      engine.interruptUnsafe(definition.native, executionId),
                    ),
                  ),
                ),
              );
              handlers.delete(occurrence);
              if (Exit.isFailure(exit)) {
                results.set(occurrence, { definition: definition.id, state: "failed" });
                yield* record(
                  occurrence,
                  Cause.hasInterrupts(exit.cause) ? "interrupted" : "failed",
                  { cause: Cause.pretty(exit.cause) },
                );
                return yield* Effect.failCause(exit.cause);
              }
              const output = yield* decode(definition.result, exit.value);
              results.set(occurrence, {
                definition: definition.id,
                state: "completed",
                value: structuredClone(output),
              });
              // Do not copy results/requests to history by default; they may contain secrets.
              yield* record(occurrence, "completed", { definition: definition.id });
              return output;
            }),
          ).pipe(
            Effect.onExit((exit) => {
              const state = results.get(occurrence)?.state;
              if (Exit.isFailure(exit) && state !== "completed" && state !== "failed") {
                results.set(occurrence, { definition: definition.id, state: "failed" });
                return record(occurrence, "execution-rejected", {
                  cause: Cause.pretty(exit.cause),
                });
              }
              return Effect.void;
            }),
          ),
        };
      }),
  });
  yield* Effect.acquireRelease(
    Effect.sync(() =>
      workspace.listen((transition) =>
        record(transition.writer, "workspace-transition", transition),
      ),
    ),
    (unsubscribe) => Effect.sync(unsubscribe),
  );
  const calls = makeCalls();
  yield* initialize(workspace, options.init ?? [], (contributor) =>
    calls
      .invoke(
        program({
          id: `runtime2/init/${contributor.id}`,
          description: `Initialize ${contributor.stage}: ${contributor.id}`,
          request: Schema.Null,
          admission: Schema.Null,
          result: Schema.Void,
          admit: (input) =>
            Effect.succeed(admitted(input, { claims: [`trusted-init/${contributor.stage}`] })),
          body: () =>
            Effect.gen(function* () {
              const context = yield* Invocation;
              yield* contributor.run(context.workspace, `${context.run}/${context.occurrence}`);
            }),
        }),
        null,
      )
      .pipe(Effect.asVoid),
  );
  return { ...calls, run, workspace, events, reportingFailures };
});

// Use the actual Scope service token without confusing its type with a Context key.
import * as ScopeModule from "effect/Scope";
const ScopeTag = ScopeModule.Scope;

export const readHistory = (file: string): Promise<unknown[]> =>
  readFile(file, "utf8").then((text) =>
    text
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as unknown),
  );
