import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const mkosi = new URL("../../files/mkosi/", import.meta.url);
const cli = fileURLToPath(new URL("seedbuild.ts", mkosi));

void test("help is inert and every stage has its own usage", () => {
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  const help = run("--help");
  assert.equal(help.status, 0, help.stderr);
  for (const stage of ["prepare", "build", "senders", "image", "verify", "evidence", "publish"]) {
    assert.match(help.stdout, new RegExp(`  ${stage} RUN`));
    const detail = run(stage, "-h");
    assert.equal(detail.status, 0, detail.stderr);
    assert.match(detail.stdout, new RegExp(`^Usage: seedbuild ${stage} RUN`));
    assert.equal(run(stage).status, 2);
  }
});

void test("valid commands exec exactly one private stage, without reinterpreting paths", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "seedbuild-cli-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const entry = join(dir, "seedbuild.ts");
  await cp(cli, entry);
  await cp(new URL("seedbuild/", mkosi), join(dir, "seedbuild"), { recursive: true });
  for (const script of ["seed-clean-build.sh", "seed-clean-install.sh", "seed-clean-evidence.py"]) {
    await writeFile(join(dir, script), `#!/bin/sh\nprintf '%s\\0' "$0" "$@"\nexit 47\n`, {
      mode: 0o750,
    });
  }
  const invoke = (...args: string[]) =>
    spawnSync(process.execPath, [entry, ...args], { cwd: dir, encoding: "utf8" });
  const work = "some run with spaces",
    other = "../run.previous/sender/20261127-1300-ro";
  for (const [script, stage, ...args] of [
    ["seed-clean-build.sh", "prepare", work, "tree with spaces", "private/seed-clean.yml"],
    ["seed-clean-build.sh", "build", work],
    ["seed-clean-build.sh", "build", work, "clean", "online"],
    ["seed-clean-build.sh", "build", work, "from-previous", other, "locked-cache"],
    ...["senders", "image", "verify"].map((s) => ["seed-clean-install.sh", s, work]),
    ...["evidence", "publish"].map((s) => ["seed-clean-evidence.py", s, work]),
  ]) {
    const out = invoke(stage, ...args);
    assert.equal(out.status, 47, out.stderr);
    assert.deepEqual(out.stdout.split("\0").slice(0, -1), [
      join(dir, script),
      stage,
      ...args,
      ...(stage === "prepare" ? [process.execPath] : []),
    ]);
  }
  for (const args of [
    [],
    ["all", work],
    ["prepare", work, "tree"],
    ["build", work, "from-previous"],
    ["build", work, "bad-mode"],
    ["build", work, "clean", "cache"],
    ["image", work, "extra"],
    ["evidence", work, "--publish"],
    ["publish", work, "--unknown"],
  ]) {
    const out = invoke(...args);
    assert.equal(out.status, 2, String(args));
    assert.equal(out.stdout, "");
  }
  // A signal to the command reaches the stage itself, not a Node interposer.
  await writeFile(join(dir, "seed-clean-build.sh"), "#!/bin/sh\nkill -TERM $$\n");
  assert.equal(invoke("build", work).signal, "SIGTERM");
});
