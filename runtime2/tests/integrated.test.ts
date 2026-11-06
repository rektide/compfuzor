import { test } from "node:test";
import assert from "node:assert/strict";
import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Effect, Exit } from "effect";
import { withSession } from "../examples/workshop-host.ts";
import {
  buildWorkshop,
  shellHost,
  receiverWorkshop,
  status,
  workshopCatalog,
} from "../examples/workshop.ts";
import { publish, loadPublication } from "../discovery/publication.ts";
import { select, admitCollection, executeCollection } from "../discovery/catalog.ts";
import { binding, temporary } from "./support.ts";

void test("real CONFIG-fed compile, product installation and offline package roundtrip", async () => {
  const { root, cleanup } = await temporary();
  try {
    await Effect.runPromise(
      withSession(binding(root), (session) =>
        Effect.gen(function* () {
          assert.equal((yield* session.invoke(status, null)).exists, false);
          const result = yield* session.invoke(buildWorkshop, { message: "real compiler proof" });
          assert.equal(result.output, "real compiler proof");
          assert.equal(result.installed.length, 1);
          assert.equal(result.offline[0].digest, result.build.products[0].digest);
          const actual = yield* Effect.promise(() =>
            Promise.all([readFile(result.installed[0].path), readFile(result.offline[0].path)]),
          );
          assert.deepEqual(actual[0], actual[1]);
          assert.equal((yield* session.invoke(status, null)).exists, true);
          assert.ok(session.events.some((event) => event.event === "build-product"));
          assert.equal(session.reportingFailures.length, 0);
        }),
      ),
    );
    const manifest = JSON.parse(
      await readFile(path.join(root, "packages/hello/current/manifest.json"), "utf8"),
    ) as { entries: unknown[] };
    assert.equal(manifest.entries.length, 2);
    assert.equal(
      await readFile(path.join(root, "offline/usr/share/hello/message.h"), "utf8"),
      '#define MESSAGE "real compiler proof"\n',
    );
  } finally {
    await cleanup();
  }
});

void test("shell CONFIG commits before later cache failure, and no startup wiring is claimed", async () => {
  const { root, cleanup } = await temporary();
  try {
    await Effect.runPromise(
      withSession(binding(root), (session) =>
        Effect.gen(function* () {
          const failed = yield* Effect.exit(session.invoke(shellHost, { failCache: true }));
          assert.ok(Exit.isFailure(failed));
          assert.ok(session.events.some((event) => event.event === "config-committed"));
          assert.ok(session.events.some((event) => event.event === "failed"));
        }),
      ),
    );
    assert.match(
      await readFile(path.join(root, "shell/env.sh"), "utf8"),
      /collaboratively selected/,
    );
    await assert.rejects(access(path.join(root, "isolated-home/profile")));
  } finally {
    await cleanup();
  }
});

void test("receiver native rejection restores input, post-commit uncertainty remains, later receiver continues", async () => {
  const { root, cleanup } = await temporary();
  try {
    const selected = binding(root);
    const { flow } = receiverWorkshop(selected);
    const result = await Effect.runPromise(
      withSession(selected, (session) => session.invoke(flow, { policy: "continue-independent" })),
    );
    assert.deepEqual(
      result.outcomes.map((item) => item.state),
      ["updated", "failed", "committed-uncertain", "updated"],
    );
    assert.equal(
      JSON.parse(await readFile(path.join(root, "receivers/omega/etc/settings.json"), "utf8"))
        .owner,
      "omega",
    );
    assert.equal(
      JSON.parse(await readFile(path.join(root, "receivers/uncertain/etc/settings.json"), "utf8"))
        .enabled,
      true,
    );
    await assert.rejects(access(path.join(root, "receivers/reject/inputs/producer.json")));
    await assert.rejects(access(path.join(root, "receivers/reject/etc/settings.json")));
  } finally {
    await cleanup();
  }
});

void test("receiver fail-fast is a distinct domain policy with explicit unattempted outcomes", async () => {
  const { root, cleanup } = await temporary();
  try {
    const selected = binding(root);
    const { flow } = receiverWorkshop(selected);
    const result = await Effect.runPromise(
      withSession(selected, (session) => session.invoke(flow, { policy: "fail-fast" })),
    );
    assert.deepEqual(
      result.outcomes.map((item) => item.state),
      ["updated", "failed", "not-attempted", "not-attempted"],
    );
    await assert.rejects(access(path.join(root, "receivers/omega/inputs/producer.json")));
  } finally {
    await cleanup();
  }
});

void test("publication redeploy is exact, stable IDs survive rank changes, local lane stays explicit", async () => {
  const { root, cleanup } = await temporary();
  try {
    const selected = binding(root);
    const directory = path.join(root, "publication");
    const { catalog, members } = workshopCatalog(selected);
    const old = await Effect.runPromise(publish(directory, selected, members));
    const retained = await Effect.runPromise(loadPublication(directory));
    const nextMembers = members
      .filter((item) => item.collection !== "deliver")
      .map((item) => ({ ...item, rank: item.rank + 11 }));
    await writeFile(
      path.join(directory, "local.d/local.json"),
      JSON.stringify({ ...members[0], id: "site.extra-observation", rank: 50 }),
    );
    const next = await Effect.runPromise(publish(directory, selected, nextMembers));
    assert.notEqual(next.generation, old.generation);
    const loaded = await Effect.runPromise(loadPublication(directory));
    assert.equal(loaded.local.length, 1);
    assert.equal(loaded.generated.length, members.length - 1);
    assert.equal(retained.members.length, members.length);
    assert.equal(select(loaded.members, "install", ["workshop", "shell"])[0].id, "workshop.shell");
    await Effect.runPromise(
      withSession(selected, (session) =>
        Effect.gen(function* () {
          const startedBefore = session.events.filter((event) => event.event === "started").length;
          const tickets = yield* admitCollection(
            catalog,
            session,
            select(loaded.members, "verify"),
            loaded.binding,
          );
          assert.equal(
            session.events.filter((event) => event.event === "started").length,
            startedBefore,
          );
          const results = yield* executeCollection(tickets, "collect-all");
          assert.equal(results.length, 3);
          assert.equal(
            session.events.filter((event) => event.event === "started").length,
            startedBefore + 3,
          );
        }),
      ),
    );
    await writeFile(path.join(loaded.physical, "actions.d/rogue.json"), "{}");
    assert.ok(Exit.isFailure(await Effect.runPromise(Effect.exit(loadPublication(directory)))));
  } finally {
    await cleanup();
  }
});

void test("known-frontier rejection prevents any earlier admitted member body", async () => {
  const { root, cleanup } = await temporary();
  try {
    const selected = binding(root);
    const { catalog, members } = workshopCatalog(selected);
    await Effect.runPromise(
      withSession(selected, (session) =>
        Effect.gen(function* () {
          const result = yield* Effect.exit(
            admitCollection(
              catalog,
              session,
              [members[1], { ...members[2], operation: "not/a/definition" }],
              selected,
            ),
          );
          assert.ok(Exit.isFailure(result));
          assert.equal(
            session.events.filter(
              (event) =>
                event.event === "started" &&
                !(event.data as { definition: string }).definition.startsWith("runtime2/init/"),
            ).length,
            0,
          );
        }),
      ),
    );
    await assert.rejects(access(path.join(root, "sources/hello.c")));
  } finally {
    await cleanup();
  }
});
