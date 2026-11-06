import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile, access, rename } from "node:fs/promises";
import path from "node:path";
import { Effect, Exit, Fiber } from "effect";
import { WorkflowEngine } from "effect/workflow";
import { openSession } from "../core/session.ts";
import { install } from "../builds/c.ts";
import { inspectArtifact } from "../materials/artifact.ts";
import { pack, unpack } from "../materials/package.ts";
import { bindResource, resource, text, concat } from "../config/resource.ts";
import { prepare } from "../config/transaction.ts";
import { inspectCandidate } from "../config/recovery.ts";
import { receiverWorkshop } from "../examples/workshop.ts";
import { io } from "../core/fault.ts";
import { binding, temporary } from "./support.ts";

void test("relative execution or target bindings are rejected instead of following a later cwd", async () => {
  const selected = binding("/tmp/opencode/absolute");
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const exit = yield* Effect.exit(
          openSession({
            binding: { ...selected, target: { id: "relative", root: "relative-target" } },
          }),
        );
        assert.ok(Exit.isFailure(exit));
      }),
    ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
  );
});

void test("a stale later product destination is rejected before publishing the first known product", async () => {
  const { root, cleanup } = await temporary();
  try {
    await mkdir(path.join(root, "products"));
    await mkdir(path.join(root, "bin"));
    for (const name of ["one", "two"]) await writeFile(path.join(root, "products", name), name);
    const products = await Effect.runPromise(
      Effect.forEach(["one", "two"], (name) =>
        inspectArtifact(path.join(root, "products", name), "fixture", name),
      ),
    );
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const session = yield* openSession({ binding: binding(root) });
          const ticket = yield* session.admit(install, {
            products,
            directory: "bin",
            representation: "copy",
          });
          yield* io("test", "late-change", () =>
            writeFile(path.join(root, "bin/two"), "unrelated-late-write"),
          );
          assert.ok(Exit.isFailure(yield* Effect.exit(ticket.execute)));
          assert.ok(session.events.some((event) => event.event === "guard-rejected"));
          assert.ok(
            Exit.isFailure(
              yield* Effect.exit(
                session.admit(install, {
                  products: [products[0]],
                  directory: "products",
                  representation: "link",
                }),
              ),
            ),
          );
        }),
      ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
    );
    await assert.rejects(access(path.join(root, "bin/one")));
    assert.equal(await readFile(path.join(root, "bin/two"), "utf8"), "unrelated-late-write");
  } finally {
    await cleanup();
  }
});

void test("offline package byte corruption after admission rejects the whole known installation frontier", async () => {
  const { root, cleanup } = await temporary();
  try {
    await writeFile(path.join(root, "one"), "one");
    await writeFile(path.join(root, "two"), "two");
    const products = await Effect.runPromise(
      Effect.forEach(["one", "two"], (name) =>
        inspectArtifact(path.join(root, name), "fixture", name),
      ),
    );
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const selected = binding(root);
          const session = yield* openSession({ binding: selected });
          const packaged = yield* session.invoke(pack, {
            directory: "package",
            entries: products.map((artifact) => ({
              artifact,
              destination: `usr/share/${artifact.name}`,
            })),
          });
          const ticket = yield* session.admit(
            unpack,
            { manifest: packaged.manifest },
            {
              binding: {
                ...selected,
                target: { id: "offline", root: path.join(root, "offline") },
                execution: { ...selected.execution, kind: "offline" },
              },
            },
          );
          yield* io("test", "corrupt", () =>
            writeFile(path.join(packaged.directory, "tree/usr/share/two"), "corrupt"),
          );
          assert.ok(Exit.isFailure(yield* Effect.exit(ticket.execute)));
        }),
      ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
    );
    await assert.rejects(access(path.join(root, "offline/usr/share/one")));
  } finally {
    await cleanup();
  }
});

void test("stale later receiver output prevents the first selected registration", async () => {
  const { root, cleanup } = await temporary();
  try {
    await writeFile(path.join(root, "offer.json"), '{"service":"test"}');
    const offer = await Effect.runPromise(
      inspectArtifact(path.join(root, "offer.json"), "fixture", "offer", "application/json"),
    );
    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const selected = binding(root);
          const session = yield* openSession({ binding: selected });
          const { delivery } = receiverWorkshop(selected);
          const ticket = yield* session.admit(delivery, {
            offer,
            receivers: ["alpha", "omega"],
            policy: "continue-independent",
          });
          yield* io("test", "late-native-output", async () => {
            await mkdir(path.join(root, "receivers/omega/etc"), { recursive: true });
            await writeFile(path.join(root, "receivers/omega/etc/settings.json"), "unexpected");
          });
          assert.ok(Exit.isFailure(yield* Effect.exit(ticket.execute)));
        }),
      ).pipe(Effect.provide(WorkflowEngine.layerMemory)),
    );
    await assert.rejects(access(path.join(root, "receivers/alpha/inputs/producer.json")));
  } finally {
    await cleanup();
  }
});

void test(
  "interruption during CONFIG publication completes its bounded commit and retains truthful evidence",
  { timeout: 10000 },
  async () => {
    const { root, cleanup } = await temporary();
    try {
      let entered = false;
      const bound = await Effect.runPromise(
        bindResource(
          resource({
            id: "interrupted/publish",
            recipes: ["one", "two"].map((name) => ({
              id: name,
              output: name,
              inputs: [text("native", `new-${name}`)],
              process: concat,
            })),
          }),
          binding(root),
        ),
      );
      const candidate = await Effect.runPromise(
        prepare(bound, path.join(root, "scratch"), "fixture", {
          rename: async (source, destination) => {
            if (String(source).includes(".runtime2-") && !entered) {
              entered = true;
              await new Promise((resolve) => setTimeout(resolve, 100));
            }
            await rename(source, destination);
          },
        }),
      );
      await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const fiber = yield* Effect.forkChild(candidate.commit());
            while (!entered) yield* Effect.sleep("1 millis");
            assert.ok(Exit.isFailure(yield* Effect.exit(candidate.dispose)));
            yield* Fiber.interrupt(fiber);
          }),
        ),
      );
      assert.equal(candidate.status.outputsCommitted, true);
      assert.equal(await readFile(path.join(root, "one"), "utf8"), "new-one");
      assert.equal(await readFile(path.join(root, "two"), "utf8"), "new-two");
      const evidence = await Effect.runPromise(inspectCandidate(candidate.status.directory));
      assert.equal(evidence.receipt.phase, "committed");
      assert.deepEqual(
        evidence.outputs.map((entry) => entry.state),
        ["matches-produced", "matches-produced"],
      );
      await assert.rejects(access(path.join(root, ".runtime2-config.lock")));
      await Effect.runPromise(candidate.dispose);
    } finally {
      await cleanup();
    }
  },
);
