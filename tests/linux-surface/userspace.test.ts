#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { buildLocal, buildUserspace } from "../../files/linux-surface/tools/userspace.ts";
import { access } from "node:fs/promises";

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

const exec = promisify(execFile);

void test("userspace builds pinned exports into unsigned .debs, without installing or touching donors", async () => {
  const root = await mkdtemp("/tmp/opencode/surface-userspace-");
  const donor = join(root, "sources/iptsd");
  await mkdir(join(donor, "debian"), { recursive: true });
  await writeFile(join(donor, "payload"), "committed source\n");
  await writeFile(
    join(donor, "debian/changelog"),
    "iptsd (3.1.1-1) unstable; urgency=medium\n\n  * Fixture.\n\n -- Fixture <fixture@example.invalid>  Fri, 13 Nov 2026 00:00:00 +0000\n",
  );
  await exec("git", ["-C", donor, "init", "-q"]);
  await exec("git", ["-C", donor, "add", "."]);
  await exec("git", [
    "-C",
    donor,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "-qm",
    "fixture",
  ]);
  const revision = (await exec("git", ["-C", donor, "rev-parse", "HEAD"])).stdout.trim();
  const manifest = join(root, "userspace.json");
  await writeFile(
    manifest,
    JSON.stringify({
      iptsd: { repository: "fixture", revision, packaging: "debian", patches: [] },
    }),
  );
  await writeFile(join(donor, "payload"), "dirty ignored\n");
  const bin = join(root, "bin");
  await mkdir(bin);
  // The compiler/package driver is stubbed; dpkg-deb really creates/inspects
  // a fixture package. No compiler or package installer is invoked here.
  const driver = join(bin, "dpkg-buildpackage");
  await writeFile(
    driver,
    `#!/bin/sh
set -eu
umask 022
test "$PWD" = "$(pwd)"
printf '%s\\n' "$@" > ../invocation
printf '%s\\n' "$CARGO_BUILD_JOBS" >> ../invocation
version=$(dpkg-parsechangelog -S Version)
mkdir -p ../package/DEBIAN ../package/usr/share/iptsd
cp payload ../package/usr/share/iptsd/payload
printf 'Package: iptsd\\nVersion: %s\\nArchitecture: amd64\\nMaintainer: Fixture <fixture@example.invalid>\\nDescription: fixture\\n' "$version" > ../package/DEBIAN/control
dpkg-deb --build ../package ../iptsd.deb
`,
  );
  await chmod(driver, 0o755);
  const options = {
    manifest,
    manifestData: JSON.parse(await readFile(manifest, "utf8")),
    sources: join(root, "sources"),
    output: join(root, "out"),
    components: ["iptsd"],
    jobs: "2",
    packaging: join(root, "packaging"),
  };
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    await buildUserspace(options);
    const receipt = JSON.parse(await readFile(join(options.output, "iptsd/receipt.json"), "utf8"));
    assert.equal(receipt.revision, revision);
    assert.equal(receipt.version, `3.1.1-1+compfuzor.${revision.slice(0, 12)}`);
    assert.equal(receipt.artifacts.length, 1);
    assert.match(receipt.artifacts[0].sha256, /^[0-9a-f]{64}$/);
    assert.equal(
      await readFile(join(options.output, "iptsd/src/payload"), "utf8"),
      "committed source\n",
    );
    assert.equal(await readFile(join(donor, "payload"), "utf8"), "dirty ignored\n");
    assert.equal(
      await readFile(join(options.output, "iptsd/invocation"), "utf8"),
      "-b\n-us\n-uc\n-j2\n2\n",
    );
    await assert.rejects(buildUserspace(options), /EEXIST/);
    await assert.rejects(
      buildUserspace({ ...options, components: ["kernel"] }),
      /unknown userspace/,
    );
    await assert.rejects(buildUserspace({ ...options, jobs: "0" }), /positive integer/);
  } finally {
    process.env.PATH = path;
  }
});

void test("local lane builds run-in-place binaries with no dpkg involvement", async () => {
  const root = await mkdtemp("/tmp/opencode/surface-local-");
  const donor = join(root, "sources/surface-control");
  await mkdir(join(donor, "pkg/deb/debian"), { recursive: true });
  await writeFile(join(donor, "Cargo.toml"), '[package]\nname = "surface"\n');
  await writeFile(join(donor, "pkg/deb/debian/rules"), "placeholder\n");
  await exec("git", ["-C", donor, "init", "-q"]);
  await exec("git", ["-C", donor, "add", "."]);
  await exec("git", [
    "-C",
    donor,
    "-c",
    "user.name=Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "-qm",
    "fixture",
  ]);
  const revision = (await exec("git", ["-C", donor, "rev-parse", "HEAD"])).stdout.trim();
  const manifest = join(root, "userspace.json");
  const manifestData = {
    "surface-control": {
      repository: "fixture",
      revision,
      packaging: "pkg/deb/debian",
      patches: [],
    },
  };
  await writeFile(manifest, JSON.stringify(manifestData));
  const bin = join(root, "bin");
  await mkdir(bin);
  const cargo = join(bin, "cargo");
  await writeFile(
    cargo,
    `#!/bin/sh
set -eu
[ "$1" = "--version" ] && { echo "fixture cargo 1.0"; exit 0; }
printf '%s\\n' "$@" > ../cargo-invocation
[ "$CARGO_BUILD_JOBS" = "3" ]
mkdir -p target/release
printf '#!/bin/sh\\necho fixture-surface\\n' > target/release/surface
chmod +x target/release/surface
`,
  );
  await chmod(cargo, 0o755);
  const options = {
    manifest,
    manifestData,
    sources: join(root, "sources"),
    output: join(root, "out"),
    components: ["surface-control"],
    jobs: "3",
    packaging: join(root, "packaging"),
  };
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    await buildLocal(options);
    assert.equal(
      await readFile(join(options.output, "surface-control/cargo-invocation"), "utf8"),
      "build\n--release\n--locked\n-j\n3\n",
    );
    const receipt = JSON.parse(
      await readFile(join(options.output, "surface-control/local-receipt.json"), "utf8"),
    );
    assert.equal(receipt.mode, "local");
    assert.equal(receipt.binaries[0].path, "target/release/surface");
    assert.match(receipt.binaries[0].sha256, /^[0-9a-f]{64}$/);
    // Run-in-place binary works; no .deb or debian/ packaging is required.
    const run = await exec(join(options.output, "surface-control/src/target/release/surface"));
    assert.equal(run.stdout, "fixture-surface\n");
    assert.equal(await exists(join(options.output, "surface-control/iptsd.deb")), false);
    // The copied pkg/deb/debian tree is present but inert for this lane.
    assert.equal(
      await readFile(join(options.output, "surface-control/src/debian/rules"), "utf8"),
      "placeholder\n",
    );
    await assert.rejects(buildLocal(options), /EEXIST/);
  } finally {
    process.env.PATH = path;
  }
});
