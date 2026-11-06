import { test } from "node:test";
import assert from "node:assert/strict";
import { Effect, Exit, Schema } from "effect";
import { WorkflowEngine } from "effect/workflow";
import { openSession } from "../core/session.ts";
import { admitted, program, Invocation } from "../core/program.ts";
import { activityProgram } from "../core/activity.ts";
import { cell, initialize, Workspace } from "../core/workspace.ts";
import { binding, temporary } from "./support.ts";

void test("native Activity requests and repeated occurrences are isolated", async () => {
  let observations = 0;
  const inspect = activityProgram({
    id: "test.inspect",
    description: "fresh observation",
    request: Schema.String,
    admission: Schema.String,
    result: Schema.Struct({ request: Schema.String, count: Schema.Number }),
    admit: (request) => Effect.succeed(admitted(request)),
    body: (input) => Effect.sync(() => ({ request: input, count: ++observations })),
  });
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const session = yield* openSession({ binding: binding("/tmp/opencode/runtime2-unused") });
        const first = yield* session.invoke(inspect, "before");
        const second = yield* session.invoke(inspect, "after");
        const repeated = yield* session.invoke(inspect, "after");
        assert.deepEqual(
          [first, second, repeated],
          [
            { request: "before", count: 1 },
            { request: "after", count: 2 },
            { request: "after", count: 3 },
          ],
        );
        assert.equal(
          new Set(session.events.filter((e) => e.event === "started").map((e) => e.occurrence))
            .size,
          3,
        );
      }),
    ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
  );
});

void test("all-known admission barrier and mutable settings cannot redirect a ticket", async () => {
  const { root, cleanup } = await temporary();
  const destination = cell("deployment/a/config/default/output", Schema.String);
  const workspace = new Workspace();
  const observed: string[] = [];
  const write = program({
    id: "test.bound",
    description: "test",
    request: Schema.Void,
    admission: Schema.String,
    result: Schema.String,
    admit: (_, context) =>
      context.workspace.read(destination).pipe(Effect.map((read) => admitted(read.value))),
    body: (input) =>
      Effect.sync(() => {
        observed.push(input);
        return input;
      }),
  });
  try {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const session = yield* openSession({
            binding: binding(root),
            workspace,
            init: [
              {
                id: "defaults",
                stage: "observe",
                order: 0,
                run: (ws) => ws.observe(destination, "original").pipe(Effect.asVoid),
              },
              {
                id: "site",
                stage: "adjust",
                order: 0,
                run: (ws) =>
                  ws.set(destination, "site", "init/site", "override").pipe(Effect.asVoid),
              },
            ],
          });
          const ticket = yield* session.admit(write, undefined);
          yield* workspace.set(destination, "hostile-late-change", "test", "later settings");
          assert.equal(yield* ticket.execute, "site");
          assert.equal(workspace.originals.get(destination.id), "original");
          assert.deepEqual(observed, ["site"]);
          assert.ok(Exit.isFailure(yield* Effect.exit(ticket.execute)));
        }),
      ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
    );
  } finally {
    await cleanup();
  }
});

void test("native nested calls carry parent identity, independent target and provider", async () => {
  const child = program({
    id: "test.child",
    description: "child",
    request: Schema.Void,
    admission: Schema.Void,
    result: Schema.String,
    admit: () => Effect.succeed(admitted(undefined)),
    body: () =>
      Effect.gen(function* () {
        return (yield* Invocation).binding.target.id;
      }),
  });
  const parent = program({
    id: "test.parent",
    description: "parent",
    request: Schema.Void,
    admission: Schema.Void,
    result: Schema.String,
    admit: () => Effect.succeed(admitted(undefined)),
    body: () =>
      Effect.gen(function* () {
        const invocation = yield* Invocation;
        return yield* invocation.calls.invoke(child, undefined, {
          binding: {
            ...invocation.binding,
            target: { id: "receiver-b", root: "/tmp/opencode/receiver-b" },
          },
        });
      }),
  });
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const session = yield* openSession({ binding: binding("/tmp/opencode/producer-a") });
        assert.equal(yield* session.invoke(parent, undefined), "receiver-b");
        const requests = session.events.filter((e) => e.event === "requested");
        assert.equal((requests[1].data as { parent: string }).parent, requests[0].occurrence);
      }),
    ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
  );
});

void test("workspace compare-and-set rejects lost updates", async () => {
  const ws = new Workspace();
  const key = cell("example/counter", Schema.Number);
  await Effect.runPromise(initialize(ws, []));
  await Effect.runPromise(ws.set(key, 1, "a", "initial", 0));
  const failed = await Effect.runPromise(Effect.exit(ws.set(key, 2, "b", "stale", 0)));
  assert.ok(Exit.isFailure(failed));
  assert.equal((await Effect.runPromise(ws.read(key))).value, 1);
});
