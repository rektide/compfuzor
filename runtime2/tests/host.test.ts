import { test } from "node:test";
import assert from "node:assert/strict";
import { access, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { Effect, Exit } from "effect";
import { assembleHost } from "../host/assembly.ts";
import { runtimeIdentity, checkExtension } from "../host/contract.ts";
import { extension } from "../examples/extra.ts";
import { publish } from "../discovery/publication.ts";
import { snapshot } from "../files/snapshot.ts";
import { checkedProcess, process as runProcess } from "../execution/process.ts";
import { binding, temporary, sourceRoot } from "./support.ts";

void test("empty host has no workshop personality, rejects incompatible modules before registration, expires", async () => {
  let ran = false;
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const host = yield* assembleHost(binding("/tmp/opencode/empty"), []);
        assert.deepEqual(host.catalog.list(), []);
        yield* host.withSession((session) =>
          Effect.sync(() => assert.equal(session.events.length, 0)),
        );
        const wrong = yield* Effect.exit(
          checkExtension({
            ...extension,
            runtime: { ...runtimeIdentity, effect: () => {} },
            register: () => {
              ran = true;
              return Effect.succeed({ members: [] });
            },
          }),
        );
        assert.ok(Exit.isFailure(wrong));
        const capability = yield* Effect.exit(
          checkExtension({ ...extension, requires: ["does-not-exist"] }),
        );
        assert.ok(Exit.isFailure(capability));
        assert.equal(ran, false);
      }),
    ),
  );
  const expired = await Effect.runPromise(
    Effect.scoped(assembleHost(binding("/tmp/opencode/closed-host"), [])),
  );
  assert.ok(
    Exit.isFailure(await Effect.runPromise(Effect.exit(expired.withSession(() => Effect.void)))),
  );
});

void test("published member and broad/narrow executables share explicit binding, retain old selection and reject changed entry", async () => {
  const { root, cleanup } = await temporary();
  try {
    const selected = binding(root);
    await writeFile(path.join(root, "input"), "alpha\nbeta\n");
    const moduleFile = path.join(sourceRoot, "examples/extra.ts");
    const observed = await Effect.runPromise(snapshot(moduleFile));
    const members = [
      {
        id: "site.lines",
        operation: "extra/inventory/lines",
        input: { file: "input" },
        collection: "inspect",
        route: ["site", "input"],
        rank: 1,
        automatic: false,
      },
    ];
    const directory = path.join(root, "publication");
    const first = await Effect.runPromise(
      publish(directory, selected, members, {
        launcher: { node: process.execPath, entry: path.join(sourceRoot, "cli/entry.ts") },
        modules: [{ file: moduleFile, digest: observed.digest }],
      }),
    );
    const invoke = (file: string, args: readonly string[] = []) =>
      checkedProcess(
        { ...selected, execution: { ...selected.execution, tools: { action: file } } },
        { tool: "action", args },
      );
    const narrow = JSON.parse(
      (await Effect.runPromise(invoke(path.join(first.physical, "members.d/site.lines")))).stdout,
    ) as { result: { lines: number; target: string } }[];
    assert.deepEqual(narrow[0].result, { lines: 2, target: root });
    assert.equal((await stat(path.join(first.physical, "host.json"))).mode & 0o777, 0o600);
    assert.equal((await stat(path.join(first.physical, "manifest.json"))).mode & 0o777, 0o600);
    const otherTarget = path.join(root, "must-not-retarget");
    const redirected = await Effect.runPromise(
      runProcess(selected, {
        tool: "node",
        args: [
          path.join(sourceRoot, "cli/entry.ts"),
          "run",
          "inspect",
          "--target",
          otherTarget,
          "--publication",
          directory,
          "--module",
          moduleFile,
        ],
      }),
    );
    assert.notEqual(redirected.code, 0);
    assert.match(redirected.stderr, /publication-binding-mismatch/);
    await assert.rejects(access(otherTarget));
    const broad = JSON.parse(
      (await Effect.runPromise(invoke(path.join(first.physical, "bin/inspect"), ["site"]))).stdout,
    ) as unknown[];
    assert.equal(broad.length, 1);
    await Effect.runPromise(
      publish(directory, selected, [], {
        launcher: { node: process.execPath, entry: path.join(sourceRoot, "cli/entry.ts") },
        modules: [],
      }),
    );
    assert.equal(
      (
        JSON.parse(
          (await Effect.runPromise(invoke(path.join(first.physical, "members.d/site.lines"))))
            .stdout,
        ) as unknown[]
      ).length,
      1,
    );
    const bound = JSON.parse(await readFile(path.join(first.physical, "host.json"), "utf8")) as {
      modules: { digest: string }[];
    };
    bound.modules[0].digest = "not-the-entry";
    await writeFile(path.join(first.physical, "host.json"), JSON.stringify(bound));
    const rejected = await Effect.runPromise(
      runProcess(
        {
          ...selected,
          execution: {
            ...selected.execution,
            tools: { action: path.join(first.physical, "members.d/site.lines") },
          },
        },
        { tool: "action", args: [] },
      ),
    );
    assert.notEqual(rejected.code, 0);
    assert.match(rejected.stdout + rejected.stderr, /changed-generated-entry/);
  } finally {
    await cleanup();
  }
});
