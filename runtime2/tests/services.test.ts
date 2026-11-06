import { test } from "node:test";
import assert from "node:assert/strict";
import { Context, Effect, Layer, Schema } from "effect";
import { WorkflowEngine } from "effect/workflow";
import { openSession } from "../core/session.ts";
import { admitted, Invocation, program } from "../core/program.ts";
import { operations } from "../config/operations.ts";
import { activityProgram } from "../core/activity.ts";
import { concat, resource, text } from "../config/resource.ts";
import { binding, temporary } from "./support.ts";

class MissingComponent extends Schema.TaggedError<MissingComponent>()("MissingComponent", {
  name: Schema.String,
}) {}
class Repository extends Context.Service<
  Repository,
  { readonly prefix: string; readonly alive: () => boolean }
>()("test/Repository") {}

const lookup = program({
  id: "independent/lookup",
  description: "Typed imported service and error",
  request: Schema.String,
  admission: Schema.String,
  result: Schema.String,
  error: MissingComponent,
  admit: (request) => Effect.succeed(admitted(request)),
  body: (name) =>
    Effect.gen(function* () {
      const repository = yield* Repository;
      assert.ok(repository.alive(), "service cannot be used after release");
      if (name === "missing") return yield* new MissingComponent({ name });
      return `${repository.prefix}/${name}/${(yield* Invocation).binding.target.id}`;
    }),
});

void test("typed Activity errors retain the domain tag and do not retry a failing service call", async () => {
  let attempts = 0;
  const activity = activityProgram({
    id: "test/domain-activity",
    description: "Domain error through a real Activity",
    request: Schema.Null,
    admission: Schema.Null,
    result: Schema.String,
    error: MissingComponent,
    admit: (request) => Effect.succeed(admitted(request)),
    body: () =>
      Effect.gen(function* () {
        yield* Repository;
        attempts++;
        return yield* new MissingComponent({ name: "activity" });
      }),
  });
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const session = yield* openSession({ binding: binding("/tmp/opencode/typed-activity") });
        const value = yield* session.invoke(activity, null).pipe(
          Effect.catchTag("MissingComponent", (error) => Effect.succeed(error.name)),
          Effect.provideService(Repository, { prefix: "typed", alive: () => true }),
        );
        assert.equal(value, "activity");
      }),
    ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
  );
  assert.equal(attempts, 1);
});

void test("domain services are occurrence-local; typed imported errors survive native encoding", async () => {
  let acquired = 0;
  let released = 0;
  const repository = (prefix: string) =>
    Layer.effect(
      Repository,
      Effect.acquireRelease(
        Effect.sync(() => {
          acquired++;
          let live = true;
          return {
            prefix,
            alive: () => live,
            close: () => {
              live = false;
            },
          };
        }),
        (value) =>
          Effect.sync(() => {
            value.close();
            released++;
          }),
      ),
    );
  const run = (name: string) =>
    Effect.scoped(
      Effect.gen(function* () {
        const session = yield* openSession({ binding: binding(`/tmp/opencode/${name}`) });
        const first = yield* session
          .admit(lookup, "one")
          .pipe(Effect.provide(repository("admission-only")));
        assert.match(
          yield* first.execute.pipe(Effect.provide(repository(`${name}-first`))),
          new RegExp(`${name}-first/one`),
        );
        assert.match(
          yield* session.invoke(lookup, "two").pipe(Effect.provide(repository(`${name}-second`))),
          new RegExp(`${name}-second/two`),
        );
        const recovered = yield* session.invoke(lookup, "missing").pipe(
          Effect.catchTag("MissingComponent", (error) => Effect.succeed(`recovered:${error.name}`)),
          Effect.provide(repository(name)),
        );
        assert.equal(recovered, "recovered:missing");
      }),
    ).pipe(Effect.provide(WorkflowEngine.layerMemory));
  await Effect.runPromise(
    Effect.all([run("session-a"), run("session-b")], { concurrency: "unbounded" }),
  );
  assert.equal(acquired, 8);
  assert.equal(released, acquired);
});

void test("reconstructed CONFIG resource instances reuse stable operation identity without capturing first bytes", async () => {
  const { root, cleanup } = await temporary();
  const config = (id: string, content: string) =>
    operations(
      resource({
        id,
        recipes: [
          {
            id: "default",
            output: `${id}.txt`,
            inputs: [text("default", content)],
            process: concat,
          },
        ],
      }),
    );
  try {
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const session = yield* openSession({ binding: binding(root) });
          const first = yield* session.invoke(config("resource-a", "first"), { recipes: [] });
          const second = yield* session.invoke(config("resource-a", "second"), { recipes: [] });
          const other = yield* session.invoke(config("resource-b", "other"), { recipes: [] });
          assert.notEqual(first.artifacts[0].digest, second.artifacts[0].digest);
          assert.notEqual(other.artifacts[0].path, second.artifacts[0].path);
          const starts = session.events.filter((event) => event.event === "started");
          assert.equal(starts.length, 3);
          assert.equal(
            (starts[0].data as { definition: string }).definition,
            (starts[1].data as { definition: string }).definition,
          );
        }),
      ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
    );
  } finally {
    await cleanup();
  }
});
