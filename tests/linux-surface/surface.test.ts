#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { promisify } from "node:util";

const exec = promisify(execFile);
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

void test("Surface adapter travels standalone, applies pinned inputs and checks BASE", async () => {
  const root = await mkdtemp(join(process.env.TMPDIR ?? "/tmp/opencode", "surface-test-"));
  const stage = join(root, "laptop");
  await mkdir(join(stage, "tools/debplus"), { recursive: true });
  for (const name of ["kernel.ts", "diff-configs.ts"]) {
    await copyFile(
      join(repo, "files/linux-config-debplus/tools", name),
      join(stage, "tools/debplus", name),
    );
  }
  await copyFile(
    join(repo, "files/linux-surface/tools/surface.ts"),
    join(stage, "tools/surface.ts"),
  );
  const linux = join(root, "linux");
  const vendor = join(stage, "repo");
  await mkdir(join(linux, "scripts/kconfig"), { recursive: true });
  await mkdir(join(vendor, "patches/7.3"), { recursive: true });
  await mkdir(join(vendor, "configs"));
  const makefile =
    "VERSION = 7\nPATCHLEVEL = 3\nSUBLEVEL = 4\nEXTRAVERSION =\nolddefconfig:\n\t@true\n";
  await writeFile(join(linux, "Makefile"), makefile);
  await writeFile(join(linux, "driver"), "old\n");
  await writeFile(
    join(linux, "scripts/kconfig/merge_config.sh"),
    '#!/bin/bash\nset -eu\nshift 3\ncat "$@" > "$KCONFIG_CONFIG"\n',
  );
  await writeFile(join(vendor, "patches/7.3/BASE"), "v7.3.4\n");
  await writeFile(join(vendor, "configs/surface-7.3.config"), "CONFIG_SURFACE=m\n");
  await writeFile(
    join(vendor, "patches/7.3/0001-test.patch"),
    "--- a/driver\n+++ b/driver\n@@ -1 +1 @@\n-old\n+surface\n",
  );
  const commit = async (path: string) => {
    await exec("git", ["-C", path, "init", "-q"]);
    await exec("git", ["-C", path, "add", "."]);
    await exec("git", [
      "-C",
      path,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.invalid",
      "commit",
      "-qm",
      "fixture",
    ]);
    return (await exec("git", ["-C", path, "rev-parse", "HEAD"])).stdout.trim();
  };
  const revision = await commit(linux);
  const surfaceRevision = await commit(vendor);
  await writeFile(
    join(stage, "upstream.json"),
    JSON.stringify({ revision: surfaceRevision, repository: "fixture" }),
  );
  const config = join(root, "laptop.config");
  await writeFile(config, "CONFIG_BASE=y\n");
  // Neither a debplus deployment nor cwd-relative imports are available here.
  const run = (output: string) =>
    exec(
      process.execPath,
      [
        join(stage, "tools/surface.ts"),
        "prepare",
        "--source",
        linux,
        "--revision",
        revision,
        "--config",
        config,
        "--output",
        output,
      ],
      { cwd: root },
    );
  const output = join(root, "work");
  await run(output);
  assert.equal(await readFile(join(output, "kernel/src/driver"), "utf8"), "surface\n");
  const receipt = JSON.parse(await readFile(join(output, "kernel/receipt.json"), "utf8"));
  assert.equal(receipt.provenance.surfaceRevision, surfaceRevision);
  assert.equal(receipt.provenance.base, "v7.3.4");
  assert.deepEqual(receipt.provenance.patches, ["0001-test.patch"]);
  assert.equal(await readFile(join(linux, "driver"), "utf8"), "old\n");
  await assert.rejects(run(output), /EEXIST/);
  // Dirty vendor inputs are ignored too: we always export the pin.
  await writeFile(join(vendor, "patches/7.3/BASE"), "v7.3.99\n");
  await run(join(root, "second"));
  await exec("git", ["-C", vendor, "add", "."]);
  await exec("git", [
    "-C",
    vendor,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "-qm",
    "new base",
  ]);
  const newer = (await exec("git", ["-C", vendor, "rev-parse", "HEAD"])).stdout.trim();
  await writeFile(join(stage, "upstream.json"), JSON.stringify({ revision: newer }));
  await assert.rejects(run(join(root, "wrong")), /require v7.3.99, not v7.3.4/);
  await assert.rejects(readFile(join(root, "wrong/kernel/receipt.json")));
});

void test("source and key pins agree; source bundle has one canonical helper source", async () => {
  const pin = JSON.parse(await readFile(join(repo, "files/linux-surface/upstream.json"), "utf8"));
  const source = await readFile(join(repo, "linux-surface.src.pb"), "utf8");
  const packages = await readFile(join(repo, "linux-surface.repo.pb"), "utf8");
  assert.match(source, new RegExp(`GIT_VERSION: ${pin.revision}`));
  assert.ok(packages.includes(`/${pin.revision}/pkg/keys/surface.asc`));
  assert.doesNotMatch(source, /^\s+(TYPE|NAME|INSTANCE):/m);
  assert.doesNotMatch(packages, /^\s+(TYPE|NAME|INSTANCE):/m);
  for (const name of ["kernel.ts", "diff-configs.ts"]) {
    assert.ok(source.includes(`src: "{{playbook_dir}}/files/linux-config-debplus/tools/${name}"`));
  }
});
