import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { link, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { loadMap, updateMap } from "../../files/fclones/backup-map.ts";

const exec = promisify(execFile);
const cli = resolve("files/fclones/backup-index.ts");
process.env.FCLONES_BIN ??= "fclones";

async function fixture(t: TestContext) {
  const dir = await mkdtemp("/tmp/opencode/backup-map-");
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, "destination");
  await mkdir(root);
  return { dir, root, index: join(dir, "map.json") };
}

async function runWithEngine(engine: string | undefined, ...args: string[]) {
  try {
    const result = await exec(process.execPath, [cli, ...args], {
      env: { ...process.env, FCLONES_BIN: engine },
      timeout: 15_000,
    });
    return { ...result, code: 0 };
  } catch (error) {
    const result = error as Error & { code: number; stdout: string; stderr: string };
    return { code: result.code, stdout: result.stdout, stderr: result.stderr };
  }
}

const run = (...args: string[]) => runWithEngine(process.env.FCLONES_BIN, ...args);

await test("whole maps fully hash unique/empty/hidden files, retain hard links, skip symlinks", async (t) => {
  const { root, index } = await fixture(t);
  const odd = "photo\twith\nnewlines\\é.jpg";
  await writeFile(join(root, odd), "photo");
  await writeFile(join(root, ".hidden"), "");
  await link(join(root, odd), join(root, "hardlink"));
  await symlink(join(root, odd), join(root, "symlink"));
  const result = await updateMap(root, index);
  assert.equal(result.scanned, 3);
  const map = await loadMap(index);
  assert.equal(map.entries.length, 3);
  assert.equal(
    map.entries.find((entry) => entry.path === odd)?.hash,
    "5e8bbae7e88e4ae1d5e34720d270c86b3d584c0334cdc6d71539322026828913",
  );
  assert.equal(
    map.entries.find((entry) => entry.path === ".hidden")?.hash,
    "af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262",
  );
});

await test("scoped refresh removes stale entries only within its directory boundary", async (t) => {
  const { root, index } = await fixture(t);
  await mkdir(join(root, "2025"));
  await mkdir(join(root, "20250"));
  await writeFile(join(root, "2025", "old"), "old");
  await writeFile(join(root, "20250", "untouched"), "outside");
  await updateMap(root, index);
  const before = await loadMap(index);
  // Even if files elsewhere disappear, a scoped refresh must not touch them.
  await rm(join(root, "20250"), { recursive: true });
  await rm(join(root, "2025", "old"));
  await writeFile(join(root, "2025", "new"), "new");
  const result = await updateMap(root, index, { subdir: "2025" });
  assert.equal(result.dropped, 1);
  const after = await loadMap(index);
  assert.deepEqual(
    after.entries.map((entry) => entry.path),
    ["2025/new", "20250/untouched"],
  );
  assert.deepEqual(after.entries[1], before.entries[1]);
  assert.equal(after.fullScanAt, before.fullScanAt);
  assert.equal((await updateMap(root, index)).dropped, 1);
  assert.deepEqual(
    (await loadMap(index)).entries.map((entry) => entry.path),
    ["2025/new"],
  );
});

await test("cached updates use the native cache and checks detect changes past a shared prefix", async (t) => {
  const { dir, root, index } = await fixture(t);
  const photo = join(root, "photo");
  const bytes = Buffer.alloc(256 * 1024, 65);
  await writeFile(photo, bytes);
  const cache = join(dir, "cache");
  const originalCache = process.env.XDG_CACHE_HOME;
  process.env.XDG_CACHE_HOME = cache;
  try {
    await updateMap(root, index, { cache: true });
    const previous = (await loadMap(index)).entries[0]!.hash;
    await updateMap(root, index, { cache: true });
    assert.equal((await loadMap(index)).entries[0]!.hash, previous);
  } finally {
    if (originalCache === undefined) delete process.env.XDG_CACHE_HOME;
    else process.env.XDG_CACHE_HOME = originalCache;
  }
  assert.equal((await run("check", index, photo)).code, 0);
  bytes[bytes.length / 2] = 66;
  await writeFile(photo, bytes);
  assert.equal((await run("check", index, photo)).code, 1);
});

await test("offline checks match renamed content across multiple destination maps", async (t) => {
  const { dir, root, index } = await fixture(t);
  const root2 = join(dir, "destination2");
  const index2 = join(dir, "map2.json");
  const incoming = join(dir, "incoming");
  await mkdir(root2);
  await mkdir(incoming);
  await writeFile(join(root, "old.jpg"), "first");
  await writeFile(join(root2, "other.jpg"), "second");
  await writeFile(join(incoming, "renamed.jpg"), "first");
  await writeFile(join(incoming, "renamed2.jpg"), "second");
  await writeFile(join(incoming, "absent.jpg"), "missing");
  await updateMap(root, index);
  await updateMap(root2, index2);
  await rm(root, { recursive: true });
  await rm(root2, { recursive: true });
  const result = await run("check-tree", index, incoming, "--index", index2, "--all", "--json");
  assert.equal(result.code, 1, result.stderr);
  const records = result.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(records.filter((record) => record.status === "PRESENT").length, 2);
  assert.equal(records.filter((record) => record.status === "ABSENT").length, 1);
  assert.equal(
    records.find((record) => record.file.endsWith("renamed2.jpg")).matches[0].index,
    index2,
  );
  const onlyMissing = await run("check-tree", index, incoming, "--index", index2);
  assert.match(onlyMissing.stdout, /ABSENT/);
  assert.doesNotMatch(onlyMissing.stdout, /PRESENT/);
});

await test("missing sources and explicit symlinks are errors, not clean absence", async (t) => {
  const { dir, root, index } = await fixture(t);
  await writeFile(join(root, "photo"), "photo");
  await updateMap(root, index);
  const alias = join(dir, "alias");
  await symlink(root, alias);
  assert.equal((await run("check-tree", index, alias)).code, 2);
  assert.equal((await run("check-tree", index, join(dir, "missing"))).code, 2);
  assert.equal((await run("check", index, join(dir, "missing"), "--json")).code, 2);
  assert.equal((await run("check", index, join(root, "photo"), "--cache")).code, 2);
  await symlink(join(root, "photo"), join(dir, "linked-photo"));
  assert.equal((await run("check", index, join(dir, "linked-photo"))).code, 2);
});

await test("failed updates preserve the previous map and release their lock", async (t) => {
  const { dir, root, index } = await fixture(t);
  await writeFile(join(root, "photo"), "photo");
  await updateMap(root, index);
  const original = await readFile(index, "utf8");
  const broken = join(dir, "broken-fclones");
  await writeFile(broken, "#!/bin/sh\nprintf '%s\\n' 'fclones: warn: scan failed' >&2\n", {
    mode: 0o755,
  });
  const failed = await runWithEngine(broken, "update", root, index);
  assert.equal(failed.code, 2);
  assert.match(failed.stderr, /fclones did not complete a clean scan/);
  assert.equal(await readFile(index, "utf8"), original);
  await rm(join(root, "photo"));
  await assert.rejects(updateMap(root, index), /Refusing to empty/);
  assert.equal(await readFile(index, "utf8"), original);
  await assert.rejects(readFile(index + ".lock"), { code: "ENOENT" });
  await updateMap(root, index, { allowEmpty: true });
  assert.deepEqual((await loadMap(index)).entries, []);
});

await test("rejects concurrent updates, wrong roots, unsafe scopes and maps inside trees", async (t) => {
  const { dir, root, index } = await fixture(t);
  await mkdir(join(root, "child"));
  await writeFile(join(root, "photo"), "photo");
  await updateMap(root, index);
  const original = await readFile(index, "utf8");
  await writeFile(index + ".lock", "owned by another process");
  await assert.rejects(updateMap(root, index), { code: "EEXIST" });
  assert.equal(await readFile(index + ".lock", "utf8"), "owned by another process");
  await rm(index + ".lock");
  await assert.rejects(updateMap(dir, index), /outside the destination tree/);
  await assert.rejects(updateMap(root, join(root, "map.json")), /outside the destination tree/);
  const other = join(dir, "other");
  await mkdir(other);
  await assert.rejects(updateMap(other, index), /Map belongs to/);
  for (const subdir of ["../outside", "/absolute", "child/../child", "child/", "."]) {
    await assert.rejects(updateMap(root, index, { subdir }), /normalized relative directory/);
  }
  await assert.rejects(updateMap(root, index, { subdir: "missing" }), { code: "ENOENT" });
  await symlink(join(root, "child"), join(root, "alias"));
  await assert.rejects(updateMap(root, index, { subdir: "alias" }), /not a real directory/);
  await assert.rejects(
    updateMap(root, join(dir, "new.json"), { subdir: "child" }),
    /whole-tree map/,
  );
  assert.equal(await readFile(index, "utf8"), original);
});

await test("map validation fails closed instead of silently skipping invalid records", async (t) => {
  const { root, index } = await fixture(t);
  await writeFile(join(root, "photo"), "photo");
  await updateMap(root, index);
  const map = await loadMap(index);
  await writeFile(index, JSON.stringify({ ...map, algorithm: "metro" }));
  await assert.rejects(loadMap(index), /invalid backup map/);
  for (const entry of [
    { ...map.entries[0], path: "../escape" },
    { ...map.entries[0], hash: "short" },
  ]) {
    await writeFile(index, JSON.stringify({ ...map, entries: [entry] }));
    await assert.rejects(loadMap(index), /invalid or duplicate/);
  }
  await writeFile(index, JSON.stringify({ ...map, entries: [map.entries[0], map.entries[0]] }));
  await assert.rejects(loadMap(index), /invalid or duplicate/);
  const invalid = await readFile(index, "utf8");
  assert.equal((await run("check", index, join(root, "photo"))).code, 2);
  await assert.rejects(updateMap(root, index), /invalid or duplicate/);
  assert.equal(await readFile(index, "utf8"), invalid);
});
