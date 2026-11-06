import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, writeFile, rename, symlink, access, mkdir } from "node:fs/promises";
import path from "node:path";
import { Cause, Effect, Exit, Option } from "effect";
import { resource, text, concat, bindResource } from "../config/resource.ts";
import { external } from "../config/processors.ts";
import { prepare, assemble } from "../config/transaction.ts";
import { inspectCandidate } from "../config/recovery.ts";
import { shellBlock, shellHost, ShellEffective } from "../examples/workshop.ts";
import { snapshot, verifySnapshot } from "../files/snapshot.ts";
import { withSession } from "../examples/workshop-host.ts";
import { binding, temporary } from "./support.ts";
import { io } from "../core/fault.ts";

void test("failure after the first real publication restores both outputs and leaves inspectable evidence", async () => {
  const { root, cleanup } = await temporary();
  try {
    await writeFile(path.join(root, "a"), "old-a");
    await writeFile(path.join(root, "b"), "old-b");
    const config = resource({
      id: "rollback/pair",
      recipes: ["a", "b"].map((name) => ({
        id: name,
        output: name,
        inputs: [text("native", `new-${name}`)],
        process: concat,
      })),
    });
    const bound = await Effect.runPromise(bindResource(config, binding(root)));
    let publications = 0;
    const candidate = await Effect.runPromise(
      prepare(bound, path.join(root, "scratch"), "attempt/one", {
        rename: async (source, destination) => {
          if (String(source).includes(".runtime2-")) {
            publications++;
            if (destination === path.join(root, "b"))
              throw new Error("injected second publication failure");
          }
          await rename(source, destination);
        },
      }),
    );
    const failed = await Effect.runPromise(Effect.exit(candidate.commit()));
    assert.ok(Exit.isFailure(failed));
    assert.equal(publications, 2);
    assert.equal(await readFile(path.join(root, "a"), "utf8"), "old-a");
    assert.equal(await readFile(path.join(root, "b"), "utf8"), "old-b");
    const evidence = await Effect.runPromise(inspectCandidate(candidate.status.directory));
    assert.equal(evidence.receipt.phase, "restored");
    assert.deepEqual(
      evidence.outputs.map((output) => output.state),
      ["matches-original", "matches-original"],
    );
    await Effect.runPromise(candidate.dispose);
  } finally {
    await cleanup();
  }
});

void test("rollback failure reports partial effects and retains actual backup files", async () => {
  const { root, cleanup } = await temporary();
  try {
    await writeFile(path.join(root, "a"), "old-a");
    await writeFile(path.join(root, "b"), "old-b");
    const config = resource({
      id: "partial/pair",
      recipes: ["a", "b"].map((name) => ({
        id: name,
        output: name,
        inputs: [text("native", `new-${name}`)],
        process: concat,
      })),
    });
    const bound = await Effect.runPromise(bindResource(config, binding(root)));
    const candidate = await Effect.runPromise(
      prepare(bound, path.join(root, "scratch"), "attempt/two", {
        rename: async (source, destination) => {
          if (String(source).includes(".runtime2-") && destination === path.join(root, "b"))
            throw new Error("publication failed");
          if (String(source).endsWith("0.backup") && destination === path.join(root, "a"))
            throw new Error("rollback failed");
          await rename(source, destination);
        },
      }),
    );
    const failed = await Effect.runPromise(Effect.exit(candidate.commit()));
    assert.ok(Exit.isFailure(failed));
    if (Exit.isFailure(failed))
      assert.equal(Option.getOrUndefined(Cause.findErrorOption(failed.cause))?.effects, "partial");
    assert.equal(
      await readFile(path.join(candidate.status.directory, "0.backup"), "utf8"),
      "old-a",
    );
    const evidence = await Effect.runPromise(inspectCandidate(candidate.status.directory));
    assert.equal(evidence.receipt.phase, "partial");
    assert.ok(evidence.outputs.some((output) => output.state === "diverged"));
    // No repair or cleanup is triggered by inspection.
    await access(path.join(candidate.status.directory, "0.backup"));
  } finally {
    await cleanup();
  }
});

void test("commit hooks cannot accidentally publish unvalidated replacement bytes", async () => {
  const { root, cleanup } = await temporary();
  try {
    const bound = await Effect.runPromise(
      bindResource(
        resource({
          id: "tamper",
          recipes: [
            { id: "a", output: "a", inputs: [text("input", "validated")], process: concat },
          ],
        }),
        binding(root),
      ),
    );
    const candidate = await Effect.runPromise(prepare(bound, path.join(root, "scratch"), "test"));
    const failed = await Effect.runPromise(
      Effect.exit(
        candidate.commit([
          (view) =>
            io("test", "tamper", () => writeFile(view.files.get("a")!.path, "not-validated")),
        ]),
      ),
    );
    assert.ok(Exit.isFailure(failed));
    await assert.rejects(access(path.join(root, "a")));
    await Effect.runPromise(candidate.dispose);
  } finally {
    await cleanup();
  }
});

void test("dangling links remain actual observations, and new parent symlinks invalidate admission", async () => {
  const { root, cleanup } = await temporary();
  try {
    await symlink("missing-referent", path.join(root, "dangling"));
    const observed = await Effect.runPromise(snapshot(path.join(root, "dangling")));
    assert.equal(observed.exists, true);
    assert.equal(observed.kind, "link");
    assert.equal(observed.link, "missing-referent");
    const prospective = await Effect.runPromise(snapshot(path.join(root, "future", "output")));
    await mkdir(path.join(root, "elsewhere"));
    await symlink(path.join(root, "elsewhere"), path.join(root, "future"));
    assert.ok(Exit.isFailure(await Effect.runPromise(Effect.exit(verifySnapshot(prospective)))));
  } finally {
    await cleanup();
  }
});

void test("external processor consumes data on stdin and only explicitly bound environment", async () => {
  const { root, cleanup } = await temporary();
  process.env.RUNTIME2_UNBOUND_TEST_SECRET = "should-not-leak";
  try {
    const selected = binding(root);
    const bound = await Effect.runPromise(
      bindResource(
        resource({
          id: "external",
          recipes: [
            {
              id: "json",
              output: "result.json",
              inputs: [text("json", '{"answer":42}')],
              process: external("node", [
                "-e",
                `let data='';process.stdin.on('data',c=>data+=c);process.stdin.on('end',()=>process.stdout.write(JSON.stringify({...JSON.parse(data),selected:process.env.SELECTED,leak:process.env.RUNTIME2_UNBOUND_TEST_SECRET??null})))`,
              ]),
            },
          ],
        }),
        {
          ...selected,
          execution: {
            ...selected.execution,
            env: { ...selected.execution.env, SELECTED: "explicit" },
          },
        },
      ),
    );
    await Effect.runPromise(assemble(bound, path.join(root, "scratch"), "external"));
    assert.deepEqual(JSON.parse(await readFile(path.join(root, "result.json"), "utf8")), {
      answer: 42,
      selected: "explicit",
      leak: null,
    });
  } finally {
    delete process.env.RUNTIME2_UNBOUND_TEST_SECRET;
    await cleanup();
  }
});

void test("native blocks preserve unmanaged text, are idempotent, and reject invalid whole-file syntax", async () => {
  const { root, cleanup } = await temporary();
  try {
    await writeFile(path.join(root, "profile"), '# user-owned\nUSER_SETTING="kept"\n');
    await Effect.runPromise(
      withSession(binding(root), (session) =>
        Effect.gen(function* () {
          const request = { file: "profile", block: "site/tool", body: 'TOOL_SETTING="managed"' };
          assert.equal((yield* session.invoke(shellBlock, request)).changed, true);
          assert.equal((yield* session.invoke(shellBlock, request)).changed, false);
          const failed = yield* Effect.exit(
            session.invoke(shellBlock, { ...request, body: "if then broken" }),
          );
          assert.ok(Exit.isFailure(failed));
        }),
      ),
    );
    const final = await readFile(path.join(root, "profile"), "utf8");
    assert.match(final, /USER_SETTING="kept"/);
    assert.match(final, /TOOL_SETTING="managed"/);
    assert.doesNotMatch(final, /broken/);
  } finally {
    await cleanup();
  }
});

void test("fresh shell consumes literal selected settings, not JSON-as-shell expansion", async () => {
  const { root, cleanup } = await temporary();
  try {
    const greeting = `literal $HOME $(touch ${path.join(root, "injected")}) 'quote'`;
    await Effect.runPromise(
      withSession(binding(root), (session) =>
        Effect.gen(function* () {
          yield* session.workspace.set(
            ShellEffective,
            { greeting, cache: true },
            "test/override",
            "literal settings",
          );
          const result = yield* session.invoke(shellHost, { failCache: false });
          assert.equal(result.freshShell, greeting);
        }),
      ),
    );
    await assert.rejects(access(path.join(root, "injected")));
  } finally {
    await cleanup();
  }
});
