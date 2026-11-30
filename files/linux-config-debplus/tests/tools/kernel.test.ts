#!/usr/bin/env node
// Real Git/archive/patch/make, tiny synthetic Kconfig/packaging targets. No Linux
// compilation, network, privilege, or target-machine state is involved.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import {
  buildKernel,
  configureKernel,
  exportPatchset,
  gitCommit,
  patchKernel,
  prepareKernel,
  readPatchset,
} from "../../tools/kernel.ts";

const exec = promisify(execFile);

async function fixture() {
  const root = await mkdtemp(join(process.env.TMPDIR ?? "/tmp/opencode", "debplus-kernel-test-"));
  const source = join(root, "donor");
  await mkdir(join(source, "scripts/kconfig"), { recursive: true });
  await writeFile(join(source, "driver"), "old\n");
  await writeFile(
    join(source, "Makefile"),
    `VERSION = 7
PATCHLEVEL = 3
SUBLEVEL = 4
EXTRAVERSION =
.PHONY: olddefconfig bindeb-pkg
olddefconfig:
\tsed -i -e 's/CONFIG_DROP=m/# CONFIG_DROP is not set/' -e '/CONFIG_OPTIONAL/d' "$(O)/.config"
bindeb-pkg:
\tprintf '%s\\n' '$(LOCALVERSION)' '$(KDEB_PKGVERSION)' '$(LLVM)' '$(SOURCE_DATE_EPOCH)' > "$(O)/built.txt"
`,
  );
  await writeFile(
    join(source, "scripts/kconfig/merge_config.sh"),
    `#!/bin/bash
set -eu
[ "$1" = -m ]; shift
[ "$1" = -O ]; shift 2
cat "$@" > "$KCONFIG_CONFIG"
`,
  );
  const git = async (...args: string[]) =>
    (await exec("git", ["-C", source, ...args])).stdout.trim();
  await git("init", "-q");
  await git("add", ".");
  await git(
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "-qm",
    "fixture",
  );
  const revision = await git("rev-parse", "HEAD");
  const config = join(root, "base.config");
  const fragment = join(root, "surface.config");
  await writeFile(config, "CONFIG_BASE=y\n");
  await writeFile(fragment, "CONFIG_SURFACE=m\n");
  const patches: string[] = [];
  for (const [index, before, after] of [
    [0, "old", "middle"],
    [1, "middle", "new"],
  ] as const) {
    const path = join(root, `${index}.patch`);
    await writeFile(path, `--- a/driver\n+++ b/driver\n@@ -1 +1 @@\n-${before}\n+${after}\n`);
    patches.push(path);
  }
  const options = {
    source,
    revision,
    config,
    fragments: [fragment],
    patches,
    llvm: true,
    output: join(root, "work"),
  };
  return { root, source, git, fragment, options };
}

void test("ordered patches, committed inputs, config audit and explicit laptop build", async () => {
  const f = await fixture();
  await writeFile(join(f.source, "driver"), "uncommitted donor edit\n");
  const before = await f.git("status", "--porcelain");
  await prepareKernel(f.options);
  assert.equal(await readFile(join(f.options.output, "src/driver"), "utf8"), "new\n");
  assert.equal(await readFile(join(f.source, "driver"), "utf8"), "uncommitted donor edit\n");
  assert.equal(await f.git("status", "--porcelain"), before);
  assert.match(
    await readFile(join(f.options.output, "config.diff"), "utf8"),
    /SURFACE: <absent> -> m/,
  );
  const receipt = JSON.parse(await readFile(join(f.options.output, "receipt.json"), "utf8"));
  assert.equal(receipt.inputs.length, 4);
  assert.equal(receipt.revision, f.options.revision);
  assert.equal(receipt.kernelVersion, "7.3.4");
  await assert.rejects(readFile(join(f.options.output, "build/built.txt")));
  await buildKernel(f.options.output, "1", "-debplus-surface.1", "7.3.4-1+test");
  assert.match(
    await readFile(join(f.options.output, "build/built.txt"), "utf8"),
    /^-debplus-surface.1\n7.3.4-1\+test\n1\n[0-9]+\n$/,
  );
});

void test("nonexistent output required, moving refs and parent-repo discovery refused", async () => {
  const f = await fixture();
  await assert.rejects(gitCommit(f.source, "HEAD"), /full 40-character/);
  await assert.rejects(gitCommit(join(f.source, "scripts"), f.options.revision), /repository root/);
  await assert.rejects(
    prepareKernel({ ...f.options, output: join(f.source, "work") }),
    /outside the donor/,
  );
  await mkdir(f.options.output);
  await writeFile(join(f.options.output, "keep"), "untouched");
  await assert.rejects(prepareKernel(f.options), /EEXIST/);
  assert.equal(await readFile(join(f.options.output, "keep"), "utf8"), "untouched");
});

void test("patch failures leave donor untouched and no completed receipt", async () => {
  const f = await fixture();
  await assert.rejects(
    prepareKernel({ ...f.options, patches: [...f.options.patches].reverse() }),
    /patch failed/,
  );
  assert.equal(await readFile(join(f.source, "driver"), "utf8"), "old\n");
  await assert.rejects(readFile(join(f.options.output, "source.json")));
  await assert.rejects(readFile(join(f.options.output, "receipt.json")));
});

void test("patch, configure, and MAKE.ts are independently gated", async () => {
  const f = await fixture();
  const output = await patchKernel(f.options);
  const recipe = new URL("../../MAKE.ts", import.meta.url);
  const runBuild = () => exec(process.execPath, [
    recipe.pathname, "--work", output, "--jobs", "3",
    "--localversion=-debplus.test", "--package-version", "7.3.4-2",
  ]);
  await assert.rejects(readFile(join(output, "build/.config")));
  await assert.rejects(runBuild(), /receipt\.json/);
  const required = join(f.root, "required.config");
  await writeFile(required, "CONFIG_BASE=y\n");
  await configureKernel(output, { ...f.options, requiredConfigs: [required] });
  await assert.rejects(readFile(join(output, "build/built.txt")));
  await runBuild();
  assert.match(await readFile(join(output, "build/built.txt"), "utf8"), /^-debplus\.test\n7\.3\.4-2/);
});

void test("configure checks required settings without merging them", async () => {
  const f = await fixture();
  const output = await patchKernel(f.options);
  const required = join(f.root, "required.config");
  await writeFile(required, "CONFIG_REQUIRED=y\n");
  await assert.rejects(configureKernel(output, { ...f.options, requiredConfigs: [required] }), /unfulfilled/);
  assert.match(await readFile(join(output, "unfulfilled.diff"), "utf8"), /REQUIRED: y -> <absent>/);
  assert.doesNotMatch(await readFile(join(output, "build/.config"), "utf8"), /CONFIG_REQUIRED/);
});

void test("Kconfig dropping a required fragment blocks package building", async () => {
  const f = await fixture();
  await writeFile(f.fragment, "CONFIG_DROP=m\n");
  await assert.rejects(prepareKernel(f.options), /unfulfilled/);
  assert.match(await readFile(join(f.options.output, "unfulfilled.diff"), "utf8"), /DROP: m -> n/);
  await assert.rejects(buildKernel(f.options.output, "1", "-surface", "7.3.4-1"), /blocked/);
});

void test("omitted disabled symbols satisfy =n but missing enabled symbols block", async () => {
  const f = await fixture();
  await writeFile(f.fragment, "# CONFIG_OPTIONAL is not set\n");
  await prepareKernel(f.options);
  assert.equal(await readFile(join(f.options.output, "unfulfilled.diff"), "utf8"), "");
  await writeFile(f.fragment, "CONFIG_OPTIONAL=m\n");
  const output = join(f.root, "enabled");
  await assert.rejects(prepareKernel({ ...f.options, output }), /unfulfilled/);
  assert.match(await readFile(join(output, "unfulfilled.diff"), "utf8"), /OPTIONAL: m -> <absent>/);
});

void test("config and input tampering, invalid build jobs and identities refuse", async () => {
  const f = await fixture();
  await prepareKernel(f.options);
  for (const [jobs, flavor, version] of [
    ["0", "-surface", "7.3.4-1"],
    ["1", "surface", "7.3.4-1"],
    ["1", "-surface", "bad version"],
  ]) {
    await assert.rejects(buildKernel(f.options.output, jobs, flavor, version));
  }
  const config = join(f.options.output, "build/.config");
  const saved = await readFile(config);
  await writeFile(config, "changed\n");
  await assert.rejects(buildKernel(f.options.output, "1", "-surface", "7.3.4-1"), /config changed/);
  await writeFile(config, saved);
  await writeFile(join(f.options.output, "inputs/patch-0000.patch"), "changed\n");
  await assert.rejects(buildKernel(f.options.output, "1", "-surface", "7.3.4-1"), /input changed/);
});

void test("compressed base config and explicit GCC selection", async () => {
  const f = await fixture();
  const compressed = join(f.root, "base.xz");
  const { stdout } = await exec("xz", ["-c", f.options.config], { encoding: "buffer" });
  await writeFile(compressed, stdout);
  await prepareKernel({ ...f.options, config: compressed, llvm: false });
  await buildKernel(f.options.output, "1", "-surface", "7.3.4-1");
  assert.match(
    await readFile(join(f.options.output, "build/built.txt"), "utf8"),
    /^-surface\n7.3.4-1\n\n/,
  );
});

void test("declared patchsets export committed inputs without applying or configuring", async () => {
  const f = await fixture();
  await mkdir(join(f.source, "patches"));
  for (const [index, path] of f.options.patches.entries()) {
    await writeFile(join(f.source, "patches", `${index}.patch`), await readFile(path));
  }
  await writeFile(join(f.source, "surface.config"), "CONFIG_SURFACE=m\n");
  await f.git("add", ".");
  await f.git(
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "-qm",
    "patchset",
  );
  const revision = await f.git("rev-parse", "HEAD");
  const declaration = {
    schema: "debplus.kernel.patchset/v1",
    id: "surface",
    kernelVersion: "7.3.4",
    source: { directory: f.source, repository: "fixture", revision },
    patches: ["patches/0.patch", "patches/1.patch"],
    fragments: ["surface.config"],
  };
  const path = join(f.root, "patchset.json");
  await writeFile(path, JSON.stringify(declaration));
  // A dirty producer file must not change the declared inputs.
  await writeFile(join(f.source, "patches/0.patch"), "dirty ignored\n");
  const output = join(f.root, "patch-export");
  await exportPatchset(path, output);
  assert.equal(
    await readFile(join(output, "patch-0000.patch"), "utf8"),
    await readFile(f.options.patches[0], "utf8"),
  );
  await assert.rejects(readFile(join(output, "build/.config")));
  assert.equal(await readFile(join(f.source, "driver"), "utf8"), "old\n");
  await prepareKernel({ ...f.options, patches: [], fragments: [], patchsets: [path] });
  assert.equal(await readFile(join(f.options.output, "src/driver"), "utf8"), "new\n");
  const receipt = JSON.parse(await readFile(join(f.options.output, "receipt.json"), "utf8"));
  assert.equal(receipt.provenance.patchsets[0].source.revision, revision);
  await writeFile(path, JSON.stringify({ ...declaration, kernelVersion: "7.4.0" }));
  await assert.rejects(
    prepareKernel({ ...f.options, output: join(f.root, "wrong-version"), patchsets: [path] }),
    /requires kernel/,
  );
  await writeFile(path, JSON.stringify({ ...declaration, patches: ["../bad.patch"] }));
  await assert.rejects(readPatchset(path), /unsafe/);
});
