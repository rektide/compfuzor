import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Effect, Exit } from "effect";
import { resource, text, file, concat, bindResource } from "../config/resource.ts";
import { prepare, assemble } from "../config/transaction.ts";
import { fault } from "../core/fault.ts";
import { binding, temporary } from "./support.ts";

void test("native CONFIG definitions with same recipe names produce independent real outputs", async () => {
  const { root, cleanup } = await temporary();
  try {
    for (const name of ["one", "two"]) {
      const config = resource({
        id: `application/${name}`,
        recipes: [
          {
            id: "settings",
            output: `${name}/settings`,
            inputs: [text("defaults", name)],
            process: concat,
          },
        ],
      });
      const selected = await Effect.runPromise(bindResource(config, binding(root)));
      const result = await Effect.runPromise(assemble(selected, path.join(root, "scratch"), name));
      assert.equal(result.artifacts[0].name, "settings");
      assert.equal(await readFile(path.join(root, name, "settings"), "utf8"), name);
    }
  } finally {
    await cleanup();
  }
});

void test("all candidates and complete-map hook validate before any output publication", async () => {
  const { root, cleanup } = await temporary();
  try {
    await writeFile(path.join(root, "a"), "old-a");
    await writeFile(path.join(root, "b"), "old-b");
    let checked = false;
    const config = resource({
      id: "native/pair",
      recipes: ["a", "b"].map((name) => ({
        id: name,
        output: name,
        inputs: [text("input", `new-${name}`)],
        process: concat,
      })),
      validate: (view) =>
        Effect.sync(() => {
          checked = true;
          assert.equal(view.files.size, 2);
        }),
    });
    const bound = await Effect.runPromise(bindResource(config, binding(root)));
    const candidate = await Effect.runPromise(prepare(bound, path.join(root, "scratch"), "test"));
    assert.equal(checked, true);
    const rejected = await Effect.runPromise(
      Effect.exit(
        candidate.commit([() => Effect.fail(fault("receiver", "reject", "native rejection"))]),
      ),
    );
    assert.ok(Exit.isFailure(rejected));
    assert.equal(await readFile(path.join(root, "a"), "utf8"), "old-a");
    assert.equal(await readFile(path.join(root, "b"), "utf8"), "old-b");
    await Effect.runPromise(candidate.dispose);
  } finally {
    await cleanup();
  }
});

void test("input and destination changes invalidate prepared commit, not silently rebind", async () => {
  const { root, cleanup } = await temporary();
  try {
    const source = path.join(root, "source");
    await writeFile(source, "first");
    const config = resource({
      id: "guarded",
      recipes: [{ id: "main", output: "output", inputs: [file("input", source)], process: concat }],
    });
    const bound = await Effect.runPromise(bindResource(config, binding(root)));
    const candidate = await Effect.runPromise(prepare(bound, path.join(root, "scratch"), "test"));
    await writeFile(source, "changed");
    assert.ok(Exit.isFailure(await Effect.runPromise(Effect.exit(candidate.commit()))));
    await Effect.runPromise(candidate.dispose);
    const rebound = await Effect.runPromise(bindResource(config, binding(root)));
    const other = await Effect.runPromise(prepare(rebound, path.join(root, "scratch"), "test"));
    await writeFile(path.join(root, "output"), "someone-else");
    assert.ok(Exit.isFailure(await Effect.runPromise(Effect.exit(other.commit()))));
    assert.equal(await readFile(path.join(root, "output"), "utf8"), "someone-else");
    await Effect.runPromise(other.dispose);
  } finally {
    await cleanup();
  }
});

void test("prospective input readiness is checked at candidate production", async () => {
  const { root, cleanup } = await temporary();
  try {
    const input = path.join(root, "generated", "input");
    const bound = await Effect.runPromise(
      bindResource(
        resource({
          id: "future",
          recipes: [
            { id: "main", output: "output", inputs: [file("later", input)], process: concat },
          ],
        }),
        binding(root),
      ),
    );
    await mkdir(path.dirname(input));
    await writeFile(input, "produced-later");
    await Effect.runPromise(assemble(bound, path.join(root, "scratch"), "producer"));
    assert.equal(await readFile(path.join(root, "output"), "utf8"), "produced-later");
  } finally {
    await cleanup();
  }
});
