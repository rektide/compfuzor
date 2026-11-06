import { test } from "node:test";
import assert from "node:assert/strict";
import { Effect, Exit, Schema } from "effect";
import { WorkflowEngine } from "effect/workflow";
import { openSession } from "../core/session.ts";
import { operations, ConfigResult } from "../config/operations.ts";
import { resource, text, concat } from "../config/resource.ts";
import { compileConfigured } from "../builds/c.ts";
import { admitted, program } from "../core/program.ts";
import { fault } from "../core/fault.ts";
import { binding, temporary } from "./support.ts";
import { resultRefSchema } from "../core/results.ts";
import { type Session } from "../core/session.ts";
import { type Ticket } from "../core/program.ts";

void test("producer and consumer admit before effects, future result resolves only after explicit production", async () => {
  const { root, cleanup } = await temporary();
  try {
    const config = operations(
      resource({
        id: "test/future-config",
        recipes: [
          {
            id: "source",
            output: "main.c",
            inputs: [text("native", "int main(void) { return ANSWER == 42 ? 0 : 1; }")],
            process: concat,
          },
          {
            id: "header",
            output: "settings.h",
            inputs: [text("native", "#define ANSWER 42\n")],
            process: concat,
          },
        ],
      }),
    );
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const session = yield* openSession({ binding: binding(root) });
          const producer = yield* session.admit(config, { recipes: [] });
          const consumer = yield* session.admit(compileConfigured, {
            config: producer.result,
            source: "source",
            header: "header",
            name: "future",
            flags: ["-Werror"],
          });
          assert.equal(session.events.filter((event) => event.event === "started").length, 0);
          assert.ok(
            Exit.isFailure(yield* Effect.exit(session.readResult(producer.result, ConfigResult))),
          );
          const completed = yield* producer.execute;
          const resolved = yield* session.readResult(producer.result, ConfigResult);
          assert.deepEqual(resolved, completed);
          const built = yield* consumer.execute;
          assert.equal(built.products[0].name, "future");
          assert.ok(session.events.some((event) => event.event === "producer-result-consumed"));
          // Result address is checked at runtime as well as in the TS call signature.
          assert.ok(
            Exit.isFailure(
              yield* Effect.exit(
                session.readResult({ ...producer.result, run: "another-run" }, ConfigResult),
              ),
            ),
          );
        }),
      ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
    );
  } finally {
    await cleanup();
  }
});

void test("out-of-order consumer fails honestly without executing producer or inventing future path data", async () => {
  const { root, cleanup } = await temporary();
  try {
    const config = operations(
      resource({
        id: "test/not-ready",
        recipes: [
          {
            id: "source",
            output: "main.c",
            inputs: [text("native", "int main(void) { return 0; }")],
            process: concat,
          },
        ],
      }),
    );
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const session = yield* openSession({ binding: binding(root) });
          const producer = yield* session.admit(config, { recipes: [] });
          const consumer = yield* session.admit(compileConfigured, {
            config: producer.result,
            source: "source",
            header: null,
            name: "early",
            flags: [],
          });
          assert.ok(Exit.isFailure(yield* Effect.exit(consumer.execute)));
          assert.equal(
            session.events.some((event) => event.event === "config-committed"),
            false,
          );
          yield* producer.execute;
          const later = yield* session.invoke(compileConfigured, {
            config: producer.result,
            source: "source",
            header: null,
            name: "later",
            flags: [],
          });
          assert.equal(later.products.length, 1);
        }),
      ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
    );
  } finally {
    await cleanup();
  }
});

void test("failed producer references do not become implicit retries and results are schema-checked", async () => {
  let attempts = 0;
  const failed = program({
    id: "test/failed-producer",
    description: "fail",
    request: Schema.Null,
    admission: Schema.Null,
    result: Schema.String,
    admit: (input) => Effect.succeed(admitted(input)),
    body: () =>
      Effect.suspend(() => {
        attempts++;
        return Effect.fail(fault("test", "failed", "producer did not complete"));
      }),
  });
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const session = yield* openSession({ binding: binding("/tmp/opencode/result-tests") });
        const producer = yield* session.admit(failed, null);
        assert.ok(Exit.isFailure(yield* Effect.exit(producer.execute)));
        assert.ok(
          Exit.isFailure(yield* Effect.exit(session.readResult(producer.result, Schema.String))),
        );
        assert.equal(attempts, 1);
      }),
    ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
  );
});

void test("a decoded data-only reference still validates the consumer's expected result schema", async () => {
  const successful = program({
    id: "test/string-result",
    description: "string producer",
    request: Schema.Null,
    admission: Schema.Null,
    result: Schema.String,
    admit: (input) => Effect.succeed(admitted(input)),
    body: () => Effect.succeed("string, not a number"),
  });
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const session = yield* openSession({ binding: binding("/tmp/opencode/result-schema") });
        const producer = yield* session.admit(successful, null);
        yield* producer.execute;
        const untrusted = yield* Schema.decodeUnknownEffect(resultRefSchema<number>())(
          JSON.parse(JSON.stringify(producer.result)) as unknown,
        );
        assert.ok(Exit.isFailure(yield* Effect.exit(session.readResult(untrusted, Schema.Number))));
      }),
    ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
  );
});

void test("saved sessions and unexecuted tickets cannot outlive their handler scope", async () => {
  const definition = program({
    id: "test/scoped-ticket",
    description: "scope-bound",
    request: Schema.Null,
    admission: Schema.Null,
    result: Schema.String,
    admit: (input) => Effect.succeed(admitted(input)),
    body: () => Effect.succeed("should not execute"),
  });
  let session: Session | undefined;
  let ticket: Ticket<string> | undefined;
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        session = yield* openSession({ binding: binding("/tmp/opencode/result-scope") });
        ticket = yield* session.admit(definition, null);
      }),
    ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
  );
  assert.ok(session);
  assert.ok(ticket);
  assert.ok(Exit.isFailure(await Effect.runPromise(Effect.exit(ticket.execute))));
  assert.ok(Exit.isFailure(await Effect.runPromise(Effect.exit(session.invoke(definition, null)))));
  assert.ok(
    Exit.isFailure(
      await Effect.runPromise(Effect.exit(session.readResult(ticket.result, Schema.String))),
    ),
  );
});
