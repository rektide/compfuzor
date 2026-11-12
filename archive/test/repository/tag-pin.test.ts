import assert from "node:assert/strict";
import { test } from "node:test";
import { tagSelection } from "../../src/repository/selection.ts";
import {
  decodeAdvertisement,
  pinName,
  tagTransportEnv,
  validateTagName,
  TagPinError,
} from "../../src/repository/tag-pin.ts";

const options = {
  repo: "https://example.invalid/upstream",
  remotes: '{"peer":"https://example.invalid/peer"}',
};

test("tag is a separate selection; branch-only inputs retain their parser", () => {
  assert.equal(tagSelection({ ...options, version: "store-pnpm@peer" }), undefined);
  const tag = tagSelection({
    ...options,
    tag: 'release/@peer-"literal"',
    remote: "peer",
    version: "HEAD",
  })!;
  assert.equal(tag.name, 'release/@peer-"literal"');
  assert.equal(tag.remote, "peer");
  assert.equal(tag.url, "https://example.invalid/peer");
  assert.throws(
    () => tagSelection({ ...options, tag: "1.1.2", version: "main" }),
    /mutually exclusive/,
  );
  assert.throws(() => tagSelection({ ...options, tag: "1.1.2", fetchScope: "all" }), /selected/);
  const name = pinName("/workspace", tag);
  assert.match(name, /^compfuzor\/pin\/[a-f0-9]{64}\/[a-f0-9]{64}$/);
  assert.notEqual(name, pinName("/other", tag));
  assert.notEqual(name, pinName("/workspace", { ...tag, remote: "origin" }));
});

test("advertisements require exact names, full OIDs and a ref before peeling", () => {
  const commit = "a".repeat(40),
    object = "b".repeat(40);
  assert.deepEqual(decodeAdvertisement(`${commit}\trefs/tags/v1\n`, "v1"), {
    object: commit,
    commit,
  });
  assert.deepEqual(
    decodeAdvertisement(`${object}\trefs/tags/v1\n${commit}\trefs/tags/v1^{}\n`, "v1"),
    { object, commit },
  );
  for (const data of [
    "bad\trefs/tags/v1",
    `${object}\trefs/tags/v10`,
    `${commit}\trefs/tags/v1^{}`,
    `${object}\trefs/tags/v1\n${commit}\trefs/tags/v1`,
  ]) {
    assert.throws(() => decodeAdvertisement(data, "v1"), TagPinError);
  }
});

test("tag network environment retains only deliberate transport overrides", () => {
  assert.deepEqual(
    tagTransportEnv({
      GIT_SSH_COMMAND: "ssh -F /auth",
      GIT_ASKPASS: "/ask",
      GIT_DIR: "/decoy",
      GIT_CONFIG_COUNT: "1",
    }),
    {
      GIT_SSH_COMMAND: "ssh -F /auth",
      GIT_SSH: undefined,
      GIT_ASKPASS: "/ask",
      GIT_TERMINAL_PROMPT: undefined,
    },
  );
});

test("tag Git subprocess participates in cancellation", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(validateTagName("v1", { signal: controller.signal }));
});
