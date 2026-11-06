import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Effect, Exit } from "effect";
import { Catalog } from "../discovery/catalog.ts";
import { loadExtension } from "../discovery/modules.ts";
import { withSession } from "../cli/main.ts";
import { ConfigCandidates, operations } from "../config/operations.ts";
import { resource, text, concat } from "../config/resource.ts";
import { LineInventory, lines } from "../examples/extra.ts";
import { binding, temporary, sourceRoot } from "./support.ts";

void test("an independently loaded domain participates without a kernel kind switch", async () => {
  const { root, cleanup } = await temporary();
  try {
    await mkdir(path.join(root, "sources"));
    await writeFile(path.join(root, "sources/hello.c"), "one\ntwo\nthree\n");
    const selected = binding(root);
    const catalog = new Catalog();
    const extension = await Effect.runPromise(
      loadExtension(path.join(sourceRoot, "examples/extra.ts")),
    );
    const contribution = await Effect.runPromise(
      Effect.scoped(extension.extension.register({ catalog, binding: selected })),
    );
    assert.equal(contribution.members[0].operation, "extra/inventory/lines");
    assert.equal(catalog.list()[0].protocols[0], LineInventory.id);
    assert.equal(lines.protocols.get(LineInventory)?.count("one\ntwo\n"), 2);
    await Effect.runPromise(
      withSession(selected, (session) =>
        catalog.admit(session, "extra/inventory/lines", { file: "sources/hello.c" }).pipe(
          Effect.flatMap((ticket) => ticket.execute),
          Effect.tap((result) =>
            Effect.sync(() => assert.deepEqual(result, { lines: 3, target: root })),
          ),
          Effect.asVoid,
        ),
      ),
    );
    const invalid = await Effect.runPromise(
      Effect.exit(
        catalog.admit(
          {
            invoke: () => Effect.die("unused"),
            admit: () => Effect.die("unused"),
            readResult: () => Effect.die("unused"),
          },
          "extra/inventory/lines",
          { file: 42 },
        ),
      ),
    );
    assert.ok(Exit.isFailure(invalid));
  } finally {
    await cleanup();
  }
});

void test("CONFIG candidate protocol is a usable domain capability, not metadata only", async () => {
  const { root, cleanup } = await temporary();
  try {
    const definition = operations(
      resource({
        id: "protocol/native",
        recipes: [
          {
            id: "same-local-name",
            output: "settings",
            inputs: [text("native", "candidate data")],
            process: concat,
          },
        ],
      }),
    );
    const capability = definition.protocols.get(ConfigCandidates);
    assert.ok(capability);
    const bound = await Effect.runPromise(capability.bind(binding(root)));
    const candidate = await Effect.runPromise(
      capability.prepare(bound, path.join(root, "scratch"), "protocol-test"),
    );
    assert.equal(candidate.view.files.get("same-local-name")?.text, "candidate data");
    const receipt = await Effect.runPromise(capability.inspect(candidate.status.directory));
    assert.equal(receipt.receipt.phase, "prepared");
    const result = await Effect.runPromise(candidate.commit());
    assert.equal(result.artifacts[0].name, "same-local-name");
    const committed = await Effect.runPromise(capability.inspect(candidate.status.directory));
    assert.equal(committed.outputs[0].state, "matches-produced");
    await Effect.runPromise(candidate.dispose);
  } finally {
    await cleanup();
  }
});
