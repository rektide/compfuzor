import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fsp from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { afterAll, beforeAll, it } from "vitest";
import { buildPackageTar, buildSyncDb, runHelper, tmpRoot } from "./fixture.ts";

let work: string;
beforeAll(async () => {
  work = await tmpRoot("sidepkg-xz");
});
afterAll(async () => {
  await fsp.rm(work, { recursive: true, force: true });
});

const xz = (data: Buffer): Buffer => {
  const result = spawnSync(
    "python3",
    ["-c", "import lzma, sys; sys.stdout.buffer.write(lzma.compress(sys.stdin.buffer.read()))"],
    { input: data },
  );
  assert.equal(result.status, 0, result.stderr.toString());
  return result.stdout;
};

it("reads an XZ-compressed SteamOS-style sync database with a .db filename", async () => {
  const db = path.join(work, "holo-3.9.db");
  await fsp.writeFile(db, xz(gunzipSync(buildSyncDb([{ name: "font-test", version: "1-1" }]))));
  const result = runHelper(["resolve", "--db", `holo-3.9=${db}`, "--ask", "font-test"]);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).resolved["font-test"].repo, "holo-3.9");
});

it("streams an XZ package into its extension tree", async () => {
  const artifact = path.join(work, "font-test-1-1-any.pkg.tar.xz");
  const dest = path.join(work, "tree");
  const member = "usr/share/fonts/test.ttf";
  await fsp.mkdir(dest);
  await fsp.writeFile(
    artifact,
    xz(
      buildPackageTar({
        name: "font-test",
        version: "1-1",
        files: [{ path: member, content: "font fixture" }],
      }).toBuffer(),
    ),
  );
  const result = runHelper(["extract", "--package", artifact, "--dest", dest]);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(await fsp.readFile(path.join(dest, member), "utf8"), "font fixture");
});
