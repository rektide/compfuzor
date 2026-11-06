import { test } from "node:test";
import assert from "node:assert/strict";
import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Cause, Effect, Exit, Option } from "effect";
import { fixture } from "../examples/components.ts";
import { extension } from "../components/module.ts";
import { composeImage, ImageResult, planComponents } from "../components/programs.ts";
import { repositoryLayer } from "../components/repository.ts";
import { assembleHost } from "../host/assembly.ts";
import { withSession } from "../host/session.ts";
import { decode } from "../core/fault.ts";
import { Fault } from "../core/fault.ts";
import { checkedProcess } from "../execution/process.ts";
import { temporary } from "./support.ts";

void test("config-fed discovered child workloads build real products and validate a separate offline service image", async () => {
  const { root, cleanup } = await temporary();
  try {
    const binding = await fixture(root);
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const host = yield* assembleHost(binding, [extension]);
          yield* host.withSession((session) =>
            Effect.gen(function* () {
              const first = yield* host.catalog.admit(session, composeImage.id, []).pipe(
                Effect.flatMap((ticket) => ticket.execute),
                Effect.flatMap((value) => decode(ImageResult, value)),
              );
              const second = yield* host.catalog.admit(session, composeImage.id, ["database"]).pipe(
                Effect.flatMap((ticket) => ticket.execute),
                Effect.flatMap((value) => decode(ImageResult, value)),
              );
              assert.deepEqual(first.plan.discovered, ["database", "unused", "web"]);
              assert.deepEqual(
                first.products.map((product) => product.name),
                ["database", "web"],
              );
              assert.equal(second.products.length, 1);
              assert.equal(first.activation, "not-requested");
              assert.match(first.validation, /accepted/);
              assert.match(
                yield* Effect.promise(() =>
                  readFile(
                    path.join(first.image.root, "usr/lib/systemd/system/database.service"),
                    "utf8",
                  ),
                ),
                /User=root/,
              );
              const settings = JSON.parse(
                yield* Effect.promise(() =>
                  readFile(path.join(first.image.root, "etc/runtime2/components/web.json"), "utf8"),
                ),
              ) as { dependencies: { digest: string }[] };
              assert.equal(
                settings.dependencies[0].digest,
                first.products[0].build.products[0].digest,
              );
              const localOfflineRun = yield* checkedProcess(
                {
                  ...binding,
                  target: { id: first.image.id, root: first.image.root },
                  execution: {
                    ...binding.execution,
                    tools: { imageProduct: path.join(first.image.root, "usr/bin/web") },
                  },
                },
                {
                  tool: "imageProduct",
                  args: [path.join(first.image.root, "etc/runtime2/components/web.json")],
                },
              );
              assert.match(localOfflineRun.stdout, /built from project config: native web/);
              assert.equal(new Set(first.products.map((product) => product.workload)).size, 2);
              assert.ok(session.events.some((event) => event.event === "offline-image-validated"));
              assert.equal(
                session.events.filter(
                  (event) =>
                    event.event === "requested" &&
                    (event.data as { definition: string }).definition === "components/build",
                ).length,
                3,
              );
            }),
          );
        }),
      ),
    );
    await assert.rejects(access(path.join(binding.target.root, "offline-image/usr/bin/unused")));
  } finally {
    await cleanup();
  }
});

void test("image validator failure retains published offline material with partial effects, not fictional rollback or activation", async () => {
  const { root, cleanup } = await temporary();
  try {
    const selected = await fixture(root);
    const binding = {
      ...selected,
      execution: {
        ...selected.execution,
        tools: { ...selected.execution.tools, "unit-validator": "/bin/false" },
      },
    };
    const failure = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const host = yield* assembleHost(binding, [extension]);
          return yield* host.withSession((session) =>
            Effect.exit(
              host.catalog
                .admit(session, composeImage.id, ["database"])
                .pipe(Effect.flatMap((ticket) => ticket.execute)),
            ),
          );
        }),
      ),
    );
    assert.ok(Exit.isFailure(failure));
    if (Exit.isFailure(failure)) {
      const error = Option.getOrUndefined(Cause.findErrorOption(failure.cause));
      assert.ok(error instanceof Fault);
      assert.equal(error.effects, "partial");
      assert.equal(error.code, "validation-after-publication");
    }
    await access(path.join(binding.target.root, "offline-image/usr/bin/database"));
    await access(
      path.join(binding.target.root, "offline-image/usr/lib/systemd/system/database.service"),
    );
    await assert.rejects(
      access(
        path.join(binding.target.root, "offline-image/etc/systemd/system/multi-user.target.wants"),
      ),
    );
  } finally {
    await cleanup();
  }
});

void test("unsupported user-audience image profile rejects at admission, not after publishing material", async () => {
  const { root, cleanup } = await temporary();
  try {
    const binding = await fixture(root);
    const file = path.join(binding.workload!.root, "project.json");
    const project = JSON.parse(await readFile(file, "utf8"));
    project.image.audience = "user";
    await writeFile(file, JSON.stringify(project));
    const result = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const host = yield* assembleHost(binding, [extension]);
          return yield* host.withSession((session) =>
            Effect.exit(host.catalog.admit(session, composeImage.id, [])),
          );
        }),
      ),
    );
    assert.ok(Exit.isFailure(result));
    if (Exit.isFailure(result))
      assert.equal(
        (Option.getOrUndefined(Cause.findErrorOption(result.cause)) as Fault).code,
        "unsupported-audience",
      );
    await assert.rejects(access(path.join(binding.target.root, "components")));
  } finally {
    await cleanup();
  }
});

void test("independent module services recover an imported typed missing-profile error, without shared session contexts", async () => {
  const a = await temporary();
  const b = await temporary();
  try {
    const bindings = await Promise.all([
      fixture(a.root, "not-defined"),
      fixture(b.root, "release"),
    ]);
    const results = await Effect.runPromise(
      Effect.all(
        bindings.map((binding) =>
          Effect.scoped(
            Effect.gen(function* () {
              const host = yield* assembleHost(binding, [extension]);
              return yield* host.withSession((session) =>
                host.catalog.admit(session, composeImage.id, ["database"]).pipe(
                  Effect.flatMap((ticket) => ticket.execute),
                  Effect.flatMap((value) => decode(ImageResult, value)),
                ),
              );
            }),
          ),
        ),
        { concurrency: "unbounded" },
      ),
    );
    assert.equal(results[0].fallbackProfile, true);
    assert.equal(results[1].fallbackProfile, false);
    assert.match(results[0].products[0].output, /fallback profile/);
    assert.match(results[1].products[0].output, /built from project config/);
    assert.notEqual(results[0].image.root, results[1].image.root);
  } finally {
    await a.cleanup();
    await b.cleanup();
  }
});

void test("late dependency cycles reject before any build, and admitted source observations cannot silently change", async () => {
  const { root, cleanup } = await temporary();
  try {
    const binding = await fixture(root);
    const database = path.join(binding.workload!.root, "components/database.component.json");
    const original = await readFile(database, "utf8");
    await writeFile(database, JSON.stringify({ ...JSON.parse(original), dependencies: ["web"] }));
    const outcome = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const host = yield* assembleHost(binding, [extension]);
          return yield* host.withSession((session) =>
            Effect.exit(
              host.catalog
                .admit(session, composeImage.id, [])
                .pipe(Effect.flatMap((ticket) => ticket.execute)),
            ),
          );
        }),
      ),
    );
    assert.ok(Exit.isFailure(outcome));
    await assert.rejects(access(path.join(binding.target.root, "components")));
    await writeFile(database, original);
    await Effect.runPromise(
      withSession(binding, (session) =>
        Effect.gen(function* () {
          const ticket = yield* session.admit(planComponents, ["database"]);
          yield* Effect.promise(() =>
            writeFile(path.join(binding.workload!.root, "components/database.c"), "changed"),
          );
          assert.ok(Exit.isFailure(yield* Effect.exit(ticket.execute)));
        }),
      ).pipe(Effect.provide(repositoryLayer(binding.workload!.root))),
    );
  } finally {
    await cleanup();
  }
});
