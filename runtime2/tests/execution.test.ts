import { test } from "node:test";
import assert from "node:assert/strict";
import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Effect, Exit, Fiber, Schema } from "effect";
import { WorkflowEngine } from "effect/workflow";
import { admitted, program, Invocation } from "../core/program.ts";
import { activityProgram } from "../core/activity.ts";
import { openSession } from "../core/session.ts";
import { checkedProcess } from "../execution/process.ts";
import { bootstrapSource } from "../provider/source.ts";
import { binding, temporary, sourceRoot } from "./support.ts";
import { io } from "../core/fault.ts";
import { receiverProgram } from "../receivers/delivery.ts";
import { resource, text, concat } from "../config/resource.ts";
import { inspectArtifact } from "../materials/artifact.ts";

void test(
  "interrupted receiver restores its registered input before releasing the slot lease",
  { timeout: 10000 },
  async () => {
    const { root, cleanup } = await temporary();
    try {
      const slot = path.join(root, "input.json");
      const output = path.join(root, "output.json");
      const marker = path.join(root, "validator-started");
      await writeFile(slot, "old-input");
      await writeFile(output, "old-output");
      await writeFile(path.join(root, "offer.json"), "new-input");
      const offer = await Effect.runPromise(
        inspectArtifact(
          path.join(root, "offer.json"),
          "test/producer",
          "offer",
          "application/json",
        ),
      );
      const delivery = receiverProgram("test/interrupted-receiver", [
        {
          id: "target",
          binding: binding(root),
          slot: "input.json",
          accepts: () => Effect.void,
          resource: (incoming) =>
            resource({
              id: "interrupted/native-config",
              recipes: [
                {
                  id: "output",
                  output: "output.json",
                  inputs: [text("base", ""), incoming],
                  process: concat,
                },
              ],
              validate: () =>
                io("test", "ready", () => writeFile(marker, "ready")).pipe(
                  Effect.andThen(Effect.sleep("10 seconds")),
                ),
            }),
        },
      ]);
      await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const session = yield* openSession({ binding: binding(root) });
            const fiber = yield* Effect.forkChild(
              session.invoke(delivery, {
                offer,
                receivers: ["target"],
                policy: "continue-independent",
              }),
            );
            yield* io("test", "wait-validator", async () => {
              const deadline = Date.now() + 3000;
              for (;;) {
                try {
                  await access(marker);
                  break;
                } catch {
                  if (Date.now() > deadline) throw new Error("validator did not start");
                  await new Promise((resolve) => setTimeout(resolve, 5));
                }
              }
            });
            yield* Fiber.interrupt(fiber);
            assert.ok(session.events.some((event) => event.event === "interrupted"));
          }),
        ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
      );
      assert.equal(await readFile(slot, "utf8"), "old-input");
      assert.equal(await readFile(output, "utf8"), "old-output");
      await assert.rejects(access(`${slot}.runtime2-lock`));
    } finally {
      await cleanup();
    }
  },
);

void test("journal failure is secondary and never replays a committed effect or stores env values", async () => {
  const { root, cleanup } = await temporary();
  let mutations = 0;
  const definition = program({
    id: "test/commit",
    description: "commit once",
    request: Schema.String,
    admission: Schema.String,
    result: Schema.Number,
    admit: (request) => Effect.succeed(admitted(request)),
    body: () => Effect.sync(() => ++mutations),
  });
  try {
    const blocker = path.join(root, "not-a-directory");
    await writeFile(blocker, "block");
    const selected = binding(root);
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const session = yield* openSession({
            binding: {
              ...selected,
              execution: {
                ...selected.execution,
                env: { SECRET_TEST_VALUE: "must-not-be-in-journal" },
              },
            },
            journal: path.join(blocker, "history.jsonl"),
          });
          assert.equal(yield* session.invoke(definition, "secret-request"), 1);
          assert.equal(mutations, 1);
          assert.ok(session.reportingFailures.length > 0);
          assert.doesNotMatch(
            JSON.stringify(session.events),
            /must-not-be-in-journal|secret-request/,
          );
        }),
      ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
    );
  } finally {
    await cleanup();
  }
});

void test("memory-engine session lifetimes cannot accidentally overwrite another session's handlers", async () => {
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        yield* openSession({ binding: binding("/tmp/opencode/one") });
        const second = yield* Effect.exit(openSession({ binding: binding("/tmp/opencode/two") }));
        assert.ok(Exit.isFailure(second));
      }),
    ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
  );
});

void test(
  "interruption terminates a real scoped child, does not retry Activity and preserves trace",
  { timeout: 15000 },
  async () => {
    const { root, cleanup } = await temporary();
    const marker = path.join(root, "started");
    const leaked = path.join(root, "should-not-exist");
    let attempts = 0;
    const sleeper = activityProgram({
      id: "test/sleeping-activity",
      description: "actual cancellable process",
      request: Schema.Null,
      admission: Schema.Null,
      result: Schema.String,
      admit: (request) => Effect.succeed(admitted(request)),
      body: () =>
        Effect.gen(function* () {
          attempts++;
          const context = yield* Invocation;
          return (yield* checkedProcess(context.binding, {
            tool: "node",
            args: [
              "-e",
              `require('fs').writeFileSync(${JSON.stringify(marker)},'ready');setTimeout(()=>{require('fs').writeFileSync(${JSON.stringify(leaked)},'leaked')},1500)`,
            ],
          })).stdout;
        }),
    });
    try {
      await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const session = yield* openSession({ binding: binding(root) });
            const fiber = yield* Effect.forkChild(session.invoke(sleeper, null));
            yield* io("test", "wait-child", async () => {
              const deadline = Date.now() + 5000;
              for (;;) {
                try {
                  await access(marker);
                  break;
                } catch {
                  if (Date.now() > deadline) throw new Error("child never became ready");
                  await new Promise((resolve) => setTimeout(resolve, 10));
                }
              }
            });
            yield* Fiber.interrupt(fiber);
            yield* Effect.sleep("1800 millis");
            assert.equal(attempts, 1);
            assert.ok(session.events.some((event) => event.event === "interrupted"));
          }),
        ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
      );
      await assert.rejects(access(leaked));
    } finally {
      await cleanup();
    }
  },
);

void test(
  "copied source provider bootstraps without global runtime command and never infers workload",
  { timeout: 15000 },
  async () => {
    const { root, cleanup } = await temporary();
    try {
      const provider = await Effect.runPromise(
        bootstrapSource({
          source: sourceRoot,
          destination: path.join(root, "provider"),
          node: process.execPath,
          dependencies: path.join(sourceRoot, "../node_modules"),
        }),
      );
      const launcher = path.join(provider.provider.root, "runtime2");
      const selected = binding(root);
      const executableBinding = {
        ...selected,
        execution: { ...selected.execution, tools: { runtime2: launcher } },
      };
      const explicitTarget = path.join(root, "workload");
      const run = await Effect.runPromise(
        checkedProcess(executableBinding, {
          tool: "runtime2",
          args: [
            "catalog",
            "--target",
            explicitTarget,
            "--module",
            path.join(provider.provider.root, "examples/workshop-host.ts"),
          ],
        }),
      );
      const catalog = JSON.parse(run.stdout) as {
        provider: { root: string };
        target: { root: string };
        definitions: unknown[];
      };
      assert.equal(catalog.provider.root, provider.provider.root);
      assert.equal(catalog.target.root, explicitTarget);
      assert.ok(catalog.definitions.length >= 9);
      const descriptor = JSON.parse(
        await readFile(path.join(provider.provider.root, "provider.json"), "utf8"),
      ) as { guarantee: string };
      assert.equal(descriptor.guarantee, "copied-source/shared-dependencies");
      await assert.rejects(access(explicitTarget)); // catalog is inert; no target needs to exist
      const demo = await Effect.runPromise(
        checkedProcess(executableBinding, {
          tool: "runtime2",
          args: [
            "invoke",
            "workshop/demo",
            "null",
            "--target",
            explicitTarget,
            "--module",
            path.join(provider.provider.root, "examples/workshop-host.ts"),
          ],
        }),
      );
      const completed = JSON.parse(demo.stdout) as {
        output: string;
        shell: { freshShell: string };
        receivers: { outcomes: { state: string }[] };
      };
      assert.equal(completed.output, "Hello from native runtime2");
      assert.match(completed.shell.freshShell, /collaboratively selected/);
      assert.deepEqual(
        completed.receivers.outcomes.map((outcome) => outcome.state),
        ["updated", "failed", "committed-uncertain", "updated"],
      );
    } finally {
      await cleanup();
    }
  },
);
