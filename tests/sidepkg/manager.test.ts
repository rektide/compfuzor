/**
 * End-to-end orchestration: runAssemble against a full fake pacman
 * world (real python helper, real gpg, injected downloads and ansible
 * rendering) — instance layout, generation reuse and preservation,
 * repo re-homing collision, alias/lock protections, staging-failure
 * atomicity, and plan-mode read-only behavior.
 */

import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { runAssemble } from "../../files/sidepkg/assemble-sysext.ts";
import { type FakeWorld, createFakeWorld } from "./fixture.ts";

let world: FakeWorld;
let base: string;
const logs: string[] = [];
const ansibleCalls: Array<{ file: string; vars: Record<string, unknown> }> = [];

const recordingAnsible = async (o: {
  compfuzor: string;
  extraVarsFile: string;
  extraVars: Record<string, unknown>;
}): Promise<void> => {
  const text = await fsp.readFile(o.extraVarsFile, "utf8");
  ansibleCalls.push({ file: o.extraVarsFile, vars: JSON.parse(text) as Record<string, unknown> });
};

const assemble = (asks: string[], extra: Record<string, unknown> = {}) =>
  runAssemble({
    root: world.root,
    asks,
    pacmanConf: world.confPath,
    dbPath: world.dbPath,
    gpgDir: world.gpgDir,
    osReleasePath: world.osReleasePath,
    fetch: world.fetch,
    runAnsible: recordingAnsible,
    log: (line) => logs.push(line),
    ...extra,
  });

const instanceVar = (name: string): string =>
  path.join(world.instancesRoot, `sysext-${name}`, "var");

const treeSnapshot = async (dir: string): Promise<string> => {
  const entries: string[] = [];
  const walk = async (rel: string): Promise<void> => {
    let dirents;
    try {
      dirents = await fsp.readdir(path.join(dir, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of dirents.sort((a, b) => a.name.localeCompare(b.name))) {
      const relPath = rel ? `${rel}/${ent.name}` : ent.name;
      entries.push(
        ent.isSymbolicLink() ? `l:${relPath}` : ent.isDirectory() ? `d:${relPath}` : `f:${relPath}`,
      );
      if (ent.isDirectory()) await walk(relPath);
    }
  };
  await walk("");
  return entries.join("\n");
};

beforeAll(async () => {
  world = await createFakeWorld();
  base = path.dirname(world.root);
  await world.addPackage(
    {
      name: "ttf-hack-nerd",
      version: "3.4.0-2",
      arch: "any",
      depends: ["fontconfig"],
      install: true,
      files: [
        { path: "usr/share/fonts/TTF/HackNerdFontMono-Regular.ttf", content: "font-bytes" },
        { path: "usr/share/fonts/TTF/HackNerdFontMono-Bold.ttf", content: "font-bytes-bold" },
        { path: "usr/share/licenses/ttf-hack-nerd/LICENSE.md", content: "MIT" },
      ],
    },
    "test-extra",
  );
});

afterAll(async () => {
  await fsp.rm(base, { recursive: true, force: true }).catch(() => undefined);
});

describe("runAssemble orchestration", () => {
  it("assembles a verified package end to end", async () => {
    const result = await assemble(["test-extra/ttf-hack-nerd"]);
    assert.equal(result.outcomes.length, 1);
    const outcome = result.outcomes[0]!;
    assert.equal(outcome.status, "assembled", outcome.error ?? "unexpectedly ok");
    const digest = outcome.digest!;
    assert.match(digest, /^[0-9a-f]{32}$/);

    const varDir = instanceVar("ttf-hack-nerd");
    const extDir = path.join(varDir, "generations", digest, "sysext-ttf-hack-nerd");
    assert.ok(
      await fsp.stat(path.join(extDir, "usr/share/fonts/TTF/HackNerdFontMono-Regular.ttf")),
    );
    const release = await fsp.readFile(
      path.join(extDir, "usr/lib/extension-release.d/extension-release.sysext-ttf-hack-nerd"),
      "utf8",
    );
    assert.equal(release, "ID=steamos\nVERSION_ID=3.9.5\nARCHITECTURE=x86-64\n");

    const manifest = JSON.parse(
      await fsp.readFile(path.join(varDir, "manifests", `${digest}.json`), "utf8"),
    );
    assert.equal(manifest.package.repo, "test-extra");
    assert.equal(manifest.package.version, "3.4.0-2");
    assert.deepEqual(manifest.package.depends, ["fontconfig"]);
    assert.equal(manifest.package.installScriptletPresent, true);
    assert.equal(manifest.package.scriptletsExecuted, false);
    assert.equal(manifest.package.dependenciesInstalled, false);
    assert.equal(manifest.verification.gpg.fingerprint, world.key.fpr);
    assert.equal(manifest.policy.payloadRoots.join(","), "usr,opt");
    assert.equal(manifest.staging.fileCount, 3);
    assert.equal(manifest.staging.licenses.length, 1);
    assert.ok(manifest.tools.node.startsWith("v"));
    assert.equal(
      manifest.alias.managerPath,
      path.join(world.root, "var", "test-extra", "ttf-hack-nerd"),
    );
    assert.equal(manifest.verification.dbSnapshot!.repo, "test-extra");

    const current = await fsp.readlink(path.join(varDir, "current"));
    assert.equal(path.resolve(varDir, current), extDir);

    const alias = path.join(world.root, "var", "test-extra", "ttf-hack-nerd");
    assert.equal(path.resolve(path.dirname(alias), await fsp.readlink(alias)), varDir);

    assert.equal(ansibleCalls.length, 1);
    const vars = ansibleCalls[0]!.vars;
    assert.equal(vars.INSTANCE, "ttf-hack-nerd");
    assert.equal(vars.SIDEPKG_MANAGER_DIR, world.root);
    assert.equal(vars.SIDEPKG_PACKAGE, "test-extra/ttf-hack-nerd");
    assert.equal(vars.OPTS_DIR, world.instancesRoot);
    assert.equal(vars.BECOME, false);
    assert.equal(vars.PKGS_BYPASS, true);
    assert.equal(vars.APT_BYPASS, true);
    assert.equal(vars.SYSTEMD_THUNK_BYPASS, true);
    assert.equal(vars.LINKS_BYPASS, true);
    assert.equal(vars.GLOBAL_BINS_BYPASS, true);
    assert.equal(vars.SIDEPKG_EXTENSION, "sysext-ttf-hack-nerd");
    assert.equal(vars.SIDEPKG_GENERATION, digest);
    assert.ok(ansibleCalls[0]!.file.startsWith(path.join(varDir, "ansible")));

    const cache = path.join(world.root, "var", "cache");
    assert.ok(await fsp.stat(path.join(cache, "ttf-hack-nerd-3.4.0-2-any.pkg.tar.zst")));
    assert.ok(await fsp.stat(path.join(cache, "ttf-hack-nerd-3.4.0-2-any.pkg.tar.zst.sig")));
    const leftovers = (await fsp.readdir(path.join(world.root, "var"))).filter((e) =>
      e.startsWith("gnupg-"),
    );
    assert.deepEqual(leftovers, []);
    await assert.rejects(() => fsp.access(path.join(varDir, ".lock")));
  });

  it("reuses an identical generation idempotently", async () => {
    const before = await treeSnapshot(world.instancesRoot);
    const result = await assemble(["test-extra/ttf-hack-nerd"]);
    const outcome = result.outcomes[0]!;
    assert.equal(outcome.status, "reused", outcome.error ?? "unexpectedly ok");
    assert.equal(ansibleCalls.length, 2);
    assert.equal(await treeSnapshot(world.instancesRoot), before);
    const logs2 = logs.slice(-5).join("\n");
    assert.ok(logs2.includes("already complete"), logs2);
  });

  it("creates a new generation on version bump, preserving the old", async () => {
    const first = (await assemble(["test-extra/ttf-hack-nerd"])).outcomes[0]!;
    await world.addPackage(
      {
        name: "ttf-hack-nerd",
        version: "3.5.0-1",
        arch: "any",
        files: [
          { path: "usr/share/fonts/TTF/HackNerdFontMono-Regular.ttf", content: "font-bytes-v2" },
        ],
      },
      "test-extra",
    );
    const second = (await assemble(["test-extra/ttf-hack-nerd"])).outcomes[0]!;
    assert.equal(second.status, "assembled", second.error ?? "unexpectedly ok");
    assert.notEqual(second.digest, first.digest);
    const varDir = instanceVar("ttf-hack-nerd");
    const generations = await fsp.readdir(path.join(varDir, "generations"));
    assert.equal(generations.length, 2);
    assert.ok(
      await fsp.stat(
        path.join(
          varDir,
          "generations",
          first.digest!,
          "sysext-ttf-hack-nerd",
          "usr/share/fonts/TTF/HackNerdFontMono-Regular.ttf",
        ),
      ),
    );
    const currentTarget = path.resolve(varDir, await fsp.readlink(path.join(varDir, "current")));
    assert.equal(
      currentTarget,
      path.join(varDir, "generations", second.digest!, "sysext-ttf-hack-nerd"),
    );
  });

  it("rejects re-homing an instance to another repository explicitly", async () => {
    const callsBefore = ansibleCalls.length;
    const varDir = instanceVar("ttf-hack-nerd");
    const currentBefore = await fsp.readlink(path.join(varDir, "current"));
    await world.addPackage(
      { name: "ttf-hack-nerd", version: "9.9.9-1", arch: "any", files: [] },
      "test-core",
    );
    const result = await assemble(["test-core/ttf-hack-nerd"]);
    const outcome = result.outcomes[0]!;
    assert.equal(outcome.status, "failed");
    assert.match(outcome.error!, /pinned to repository test-extra/);
    assert.match(outcome.error!, /deliberate/);
    assert.equal(ansibleCalls.length, callsBefore);
    assert.equal(await fsp.readlink(path.join(varDir, "current")), currentBefore);
  });

  it("refuses alias clashes between repo segments and package names", async () => {
    await world.addPackage(
      {
        name: "test-extra",
        version: "1.0-1",
        arch: "any",
        files: [{ path: "usr/share/x", content: "x" }],
      },
      "test-core",
    );
    // var/test-extra already exists as a real directory (repo segment of
    // the qualified ttf-hack-nerd ask), so the unqualified package named
    // "test-extra" must fail rather than redirect the directory.
    const result = await assemble(["test-extra"]);
    const outcome = result.outcomes[0]!;
    assert.equal(outcome.status, "failed");
    assert.match(outcome.error!, /not a symlink/);
    const stat = await fsp.lstat(path.join(world.root, "var", "test-extra"));
    assert.ok(stat.isDirectory());
  });

  it("refuses to retarget an existing alias symlink", async () => {
    const alias = path.join(world.root, "var", "test-extra", "ttf-hack-nerd");
    const realTarget = await fsp.readlink(alias);
    await fsp.rm(alias);
    await fsp.symlink("/tmp/elsewhere", alias);
    const result = await assemble(["test-extra/ttf-hack-nerd"]);
    const outcome = result.outcomes[0]!;
    assert.equal(outcome.status, "failed");
    assert.match(outcome.error!, /refusing to retarget/);
    assert.equal(await fsp.readlink(alias), "/tmp/elsewhere");
    await fsp.rm(alias);
    await fsp.symlink(realTarget, alias);
  });

  it("holds a lock against overlapping writers and releases it after failure", async () => {
    await world.addPackage(
      {
        name: "locked-pkg",
        version: "1.0-1",
        arch: "any",
        files: [{ path: "usr/share/x", content: "x" }],
      },
      "test-extra",
    );
    const varDir = instanceVar("locked-pkg");
    await fsp.mkdir(path.join(varDir, ".lock"), { recursive: true });
    await fsp.writeFile(path.join(varDir, ".lock", "info.json"), '{"pid": 1}');
    const held = await assemble(["test-extra/locked-pkg"]);
    assert.match(held.outcomes[0]!.error!, /holds the instance lock/);
    assert.match(held.outcomes[0]!.error!, /rm -rf/);
    await fsp.rm(path.join(varDir, ".lock"), { recursive: true });
    const retry = await assemble(["test-extra/locked-pkg"]);
    assert.equal(
      retry.outcomes[0]!.status,
      "assembled",
      retry.outcomes[0]!.error ?? "unexpectedly ok",
    );
    await assert.rejects(() => fsp.access(path.join(varDir, ".lock")));
  });

  it("leaves current, manifests, and aliases untouched when staging fails", async () => {
    await world.addPackage(
      {
        name: "broken-pkg",
        version: "1.0-1",
        arch: "any",
        files: [{ path: "usr/share/ok", content: "ok" }],
        members: [{ name: "etc/deep/conf", typeflag: "0", content: "unsupported root" }],
      },
      "test-extra",
    );
    const result = await assemble(["test-extra/broken-pkg"]);
    const outcome = result.outcomes[0]!;
    assert.equal(outcome.status, "failed");
    assert.match(outcome.error!, /unsupported top-level payload root/);
    const varDir = instanceVar("broken-pkg");
    await assert.rejects(() => fsp.access(path.join(varDir, "current")));
    await assert.rejects(() => fsp.access(path.join(varDir, "manifests")));
    for (const gen of await fsp.readdir(path.join(varDir, "generations"))) {
      await assert.rejects(() => fsp.access(path.join(varDir, "generations", gen, ".complete")));
    }
    await assert.rejects(() =>
      fsp.access(path.join(world.root, "var", "test-extra", "broken-pkg")),
    );
    assert.ok(
      logs.slice(-8).some((l) => l.includes("FAILED")),
      logs.slice(-8).join("\n"),
    );

    // A later good version assembles cleanly into the same instance.
    await world.addPackage(
      {
        name: "broken-pkg",
        version: "2.0-1",
        arch: "any",
        files: [{ path: "usr/share/ok", content: "ok" }],
      },
      "test-extra",
    );
    const fixed = await assemble(["test-extra/broken-pkg"]);
    assert.equal(
      fixed.outcomes[0]!.status,
      "assembled",
      fixed.outcomes[0]!.error ?? "unexpectedly ok",
    );
    assert.ok(await fsp.stat(path.join(varDir, "current")));
  });

  it("fails cleanly when the artifact cannot be downloaded", async () => {
    const pkg = await world.addPackage(
      {
        name: "absent-pkg",
        version: "1.0-1",
        arch: "any",
        files: [{ path: "usr/share/x", content: "x" }],
      },
      "test-extra",
    );
    await fsp.rm(pkg.artifact, { force: true });
    await fsp.rm(pkg.sig, { force: true });
    const result = await assemble(["test-extra/absent-pkg"]);
    const outcome = result.outcomes[0]!;
    assert.equal(outcome.status, "failed");
    assert.match(outcome.error!, /absent-pkg-1.0-1-any/);
    const varDir = instanceVar("absent-pkg");
    await assert.rejects(() => fsp.access(path.join(varDir, "current")));
    await assert.rejects(() => fsp.access(path.join(varDir, "manifests")));
  });

  it("reports stale cache bytes as an error instead of trusting them", async () => {
    const pkg = await world.addPackage(
      {
        name: "corrupt-cache",
        version: "1.0-1",
        arch: "any",
        files: [{ path: "usr/share/x", content: "x" }],
      },
      "test-extra",
    );
    const first = await assemble(["test-extra/corrupt-cache"]);
    assert.equal(
      first.outcomes[0]!.status,
      "assembled",
      first.outcomes[0]!.error ?? "unexpectedly ok",
    );
    const cacheDir = path.join(world.root, "var", "cache");
    const cached = path.join(cacheDir, path.basename(pkg.artifact));
    await fsp.writeFile(cached, Buffer.from("corrupted"));
    const second = await assemble(["test-extra/corrupt-cache"]);
    const outcome = second.outcomes[0]!;
    // The complete generation is reused, so no cache re-verification
    // happens; delete the generation to force the cache path.
    if (outcome.status === "reused") {
      const varDir = instanceVar("corrupt-cache");
      await fsp.rm(path.join(varDir, "generations"), { recursive: true, force: true });
      await fsp.rm(path.join(varDir, "current"), { force: true });
      const third = await assemble(["test-extra/corrupt-cache"]);
      assert.equal(third.outcomes[0]!.status, "failed");
      assert.match(third.outcomes[0]!.error!, /does not match repository metadata/);
    } else {
      assert.match(outcome.error!, /does not match repository metadata/);
    }
  });

  it("plan mode resolves without touching disk", async () => {
    const beforeInstances = await treeSnapshot(world.instancesRoot);
    const beforeManager = await treeSnapshot(world.root);
    const callsBefore = ansibleCalls.length;
    const plan = await assemble(["test-extra/ttf-hack-nerd", "no-such-package"], {
      plan: true,
      fetch: async () => {
        throw new Error("plan must not download");
      },
    });
    assert.ok(plan.planOutput);
    assert.equal(plan.planOutput!.root, world.root);
    assert.equal(plan.planOutput!.instancesRoot, world.instancesRoot);
    assert.equal(plan.planOutput!.compfuzor, world.checkout);
    assert.deepEqual(plan.planOutput!.pacman.repos, ["test-core", "test-extra"]);
    const hack = plan.planOutput!.asks[0]!;
    assert.equal(hack.status, "resolved");
    assert.equal(hack.version, "3.5.0-1");
    assert.equal(hack.instanceDir, path.join(world.instancesRoot, "sysext-ttf-hack-nerd"));
    assert.match(hack.currentDigest!, /^[0-9a-f]{32}$/);
    assert.equal(hack.wouldReuse, true);
    const missing = plan.planOutput!.asks[1]!;
    assert.equal(missing.status, "error");
    assert.match(missing.error!, /not found/);
    assert.equal(await treeSnapshot(world.instancesRoot), beforeInstances);
    assert.equal(await treeSnapshot(world.root), beforeManager);
    assert.equal(ansibleCalls.length, callsBefore);
  });
});
