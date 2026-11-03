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
import { type FakeWorld, createCompanionInstance, createFakeWorld } from "./fixture.ts";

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
    assert.equal(vars.DIR, path.dirname(varDir));
    assert.equal(vars.SIDEPKG_EXPOSURE_BYPASS, true);
    assert.equal(await fsp.realpath(path.join(base, "sysext-ttf-hack-nerd")), path.dirname(varDir));
    assert.equal(vars.BECOME, false);
    assert.equal(vars.PKGS_BYPASS, true);
    assert.equal(vars.APT_BYPASS, true);
    assert.equal(vars.SYSTEMD_THUNK_BYPASS, true);
    assert.equal(vars.LINKS_BYPASS, true);
    assert.equal(vars.GLOBAL_BINS_BYPASS, true);
    assert.equal(vars.SIDEPKG_EXTENSION, "sysext-ttf-hack-nerd");
    assert.equal(vars.SIDEPKG_GENERATION, digest);
    assert.ok(ansibleCalls[0]!.file.startsWith(path.join(varDir, "ansible")));

    const artifacts = path.join(varDir, "artifacts");
    assert.ok(await fsp.stat(path.join(artifacts, "ttf-hack-nerd-3.4.0-2-any.pkg.tar.zst")));
    assert.ok(await fsp.stat(path.join(artifacts, "ttf-hack-nerd-3.4.0-2-any.pkg.tar.zst.sig")));
    // Ownership marker persists before any other instance work.
    const marker = JSON.parse(await fsp.readFile(path.join(varDir, ".sidepkg-owner.json"), "utf8"));
    assert.deepEqual(marker.package, { name: "ttf-hack-nerd", repo: "test-extra" });
    assert.equal(marker.managerRoot, world.root);
    // Manager var holds only ask aliases and hidden builder scratch; the
    // scratch GPG homes are removed after use.
    const managerVar = path.join(world.root, "var");
    assert.deepEqual((await fsp.readdir(managerVar)).sort(), [
      ".sidepkg",
      "sysext-ttf-hack-nerd",
      "test-extra",
    ]);
    assert.deepEqual(await fsp.readdir(path.join(managerVar, ".sidepkg")), []);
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
    assert.match(outcome.error!, /owned by test-extra\/ttf-hack-nerd.*deliberate/s);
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

  it("refuses to retarget an existing alias symlink before any work", async () => {
    const alias = path.join(world.root, "var", "test-extra", "ttf-hack-nerd");
    const realTarget = await fsp.readlink(alias);
    const varDir = instanceVar("ttf-hack-nerd");
    const currentBefore = await fsp.readlink(path.join(varDir, "current"));
    const callsBefore = ansibleCalls.length;
    await fsp.rm(alias);
    await fsp.symlink("/tmp/elsewhere", alias);
    const result = await assemble(["test-extra/ttf-hack-nerd"]);
    const outcome = result.outcomes[0]!;
    assert.equal(outcome.status, "failed");
    assert.match(outcome.error!, /refusing to retarget/);
    assert.equal(await fsp.readlink(alias), "/tmp/elsewhere");
    // Nothing rendered, staged, or swapped on a conflict.
    assert.equal(ansibleCalls.length, callsBefore);
    assert.equal(await fsp.readlink(path.join(varDir, "current")), currentBefore);
    await fsp.rm(alias);
    await fsp.symlink(realTarget, alias);
  });

  it("keeps var/current at the old generation when a new version hits an alias conflict", async () => {
    const alias = path.join(world.root, "var", "test-extra", "ttf-hack-nerd");
    const varDir = instanceVar("ttf-hack-nerd");
    const currentBefore = await fsp.readlink(path.join(varDir, "current"));
    const generationsBefore = (await fsp.readdir(path.join(varDir, "generations"))).length;
    const callsBefore = ansibleCalls.length;
    await world.addPackage(
      {
        name: "ttf-hack-nerd",
        version: "5.0.0-1",
        arch: "any",
        files: [{ path: "usr/share/f", content: "v5" }],
      },
      "test-extra",
    );
    const realTarget = await fsp.readlink(alias);
    await fsp.rm(alias);
    await fsp.symlink("/tmp/elsewhere", alias);
    const conflicted = await assemble(["test-extra/ttf-hack-nerd"]);
    assert.equal(conflicted.outcomes[0]!.status, "failed");
    assert.match(conflicted.outcomes[0]!.error!, /refusing to retarget/);
    assert.equal(await fsp.readlink(path.join(varDir, "current")), currentBefore);
    assert.equal((await fsp.readdir(path.join(varDir, "generations"))).length, generationsBefore);
    assert.equal(ansibleCalls.length, callsBefore);
    // Recovery: fix the alias, and the new generation assembles.
    await fsp.rm(alias);
    await fsp.symlink(realTarget, alias);
    const recovered = await assemble(["test-extra/ttf-hack-nerd"]);
    assert.equal(
      recovered.outcomes[0]!.status,
      "assembled",
      recovered.outcomes[0]!.error ?? "unexpectedly ok",
    );
    assert.notEqual(await fsp.readlink(path.join(varDir, "current")), currentBefore);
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

  it(
    "reports stale cache bytes as an error instead of trusting them",
    { timeout: 30000 },
    async () => {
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
      const cacheDir = path.join(instanceVar("corrupt-cache"), "artifacts");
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
    },
  );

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
    assert.equal(hack.version, "5.0.0-1");
    assert.equal(hack.instanceDir, path.join(world.instancesRoot, "sysext-ttf-hack-nerd"));
    assert.equal(hack.exposurePath, path.join(base, "sysext-ttf-hack-nerd"));
    assert.match(hack.currentDigest!, /^[0-9a-f]{32}$/);
    assert.equal(hack.wouldReuse, true);
    const missing = plan.planOutput!.asks[1]!;
    assert.equal(missing.status, "error");
    assert.match(missing.error!, /not found/);
    assert.equal(await treeSnapshot(world.instancesRoot), beforeInstances);
    assert.equal(await treeSnapshot(world.root), beforeManager);
    assert.equal(ansibleCalls.length, callsBefore);
  });

  it("exits nonzero from main() when a plan ask cannot resolve", async () => {
    const { main } = await import("../../files/sidepkg/assemble-sysext.ts");
    const base = [
      "--root",
      world.root,
      "--db",
      world.dbPath,
      "--gpg-dir",
      world.gpgDir,
      "--pacman-conf",
      world.confPath,
      "--os-release",
      world.osReleasePath,
      "--plan",
    ];
    const ok = await main([...base, "test-extra/ttf-hack-nerd"]);
    assert.equal(ok, 0);
    const bad = await main([...base, "test-extra/ttf-hack-nerd", "no-such-package"]);
    assert.equal(bad, 1);
  });
});

describe("instance ownership", () => {
  const addSimple = (name: string, repo = "test-extra") =>
    world.addPackage(
      { name, version: "1.0-1", arch: "any", files: [{ path: "usr/share/x", content: "x" }] },
      repo,
    );

  it("refuses old real-directory and foreign symlink exposures before rendering or changing current", async () => {
    const name = "ttf-hack-nerd";
    const exposure = path.join(base, `sysext-${name}`);
    const varDir = instanceVar(name);
    const current = await fsp.readlink(path.join(varDir, "current"));
    const calls = ansibleCalls.length;
    await fsp.unlink(exposure);
    await fsp.mkdir(exposure);
    const oldLayout = await assemble([name]);
    assert.match(oldLayout.outcomes[0]!.error!, /exposure path collision/);
    assert.equal(await fsp.readlink(path.join(varDir, "current")), current);
    assert.equal(ansibleCalls.length, calls);
    await fsp.rmdir(exposure);
    await fsp.symlink("foreign", exposure);
    const foreign = await assemble([name]);
    assert.match(foreign.outcomes[0]!.error!, /exposure path collision/);
    assert.equal(await fsp.readlink(exposure), "foreign");
    assert.equal(await fsp.readlink(path.join(varDir, "current")), current);
    await fsp.unlink(exposure);
    await fsp.symlink(path.relative(base, path.dirname(varDir)), exposure);
  });

  it("detects canonical-child and literal-ask namespace collisions before effects", async () => {
    await addSimple("collision");
    await addSimple("sysext-collision");
    const calls = ansibleCalls.length;
    await assert.rejects(
      () => assemble(["collision", "sysext-collision"]),
      /alias .* collides with canonical child/,
    );
    assert.equal(ansibleCalls.length, calls);
    await assert.rejects(() => fsp.lstat(path.join(world.instancesRoot, "sysext-collision")));
  });

  it("accepts an expected dangling exposure and makes its child reachable", async () => {
    await addSimple("dangling-pkg");
    const exposure = path.join(base, "sysext-dangling-pkg");
    const child = path.join(world.instancesRoot, "sysext-dangling-pkg");
    await fsp.symlink(path.relative(base, child), exposure);
    const result = await assemble(["dangling-pkg"]);
    assert.equal(
      result.outcomes[0]!.status,
      "assembled",
      result.outcomes[0]!.error ?? "unexpected failure",
    );
    assert.equal(await fsp.realpath(exposure), child);
  });

  it("refuses foreign directories without ownership evidence", async () => {
    await addSimple("foreign-pkg");
    const instanceDir = path.join(world.instancesRoot, "sysext-foreign-pkg");
    await fsp.mkdir(instanceDir, { recursive: true });
    const result = await assemble(["test-extra/foreign-pkg"]);
    assert.match(result.outcomes[0]!.error!, /foreign directory/);
    assert.deepEqual(await fsp.readdir(instanceDir), []);

    await fsp.mkdir(path.join(instanceDir, "var"), { recursive: true });
    const emptyVar = await assemble(["test-extra/foreign-pkg"]);
    assert.match(emptyVar.outcomes[0]!.error!, /foreign directory/);
    assert.deepEqual(await fsp.readdir(path.join(instanceDir, "var")), []);
  });

  it("refuses an instance whose var is a symlink", async () => {
    await addSimple("varlink-pkg");
    const instanceDir = path.join(world.instancesRoot, "sysext-varlink-pkg");
    await fsp.mkdir(instanceDir, { recursive: true });
    await fsp.symlink("/tmp/elsewhere", path.join(instanceDir, "var"));
    const result = await assemble(["test-extra/varlink-pkg"]);
    assert.match(result.outcomes[0]!.error!, /var is a symlink/);
  });

  it("adopts a pristine companion render with a matching receipt", async () => {
    await addSimple("companion-pkg");
    const instanceDir = await createCompanionInstance(world, "test-extra", "companion-pkg");
    const result = await assemble(["test-extra/companion-pkg"]);
    assert.equal(
      result.outcomes[0]!.status,
      "assembled",
      result.outcomes[0]!.error ?? "unexpectedly ok",
    );
    const marker = JSON.parse(
      await fsp.readFile(path.join(instanceDir, "var", ".sidepkg-owner.json"), "utf8"),
    );
    assert.deepEqual(marker.package, { name: "companion-pkg", repo: "test-extra" });
  });

  it("refuses companion receipts for another package or manager", async () => {
    await addSimple("hijack-pkg");
    await createCompanionInstance(world, "test-core", "hijack-pkg", {
      package: "test-core/something-else",
    });
    const mismatch = await assemble(["test-extra/hijack-pkg"]);
    assert.match(mismatch.outcomes[0]!.error!, /records package .* refusing to re-home/);

    await addSimple("other-mgr-pkg");
    await createCompanionInstance(world, "test-extra", "other-mgr-pkg", {
      manager: "/opt/some-other-manager",
    });
    const foreign = await assemble(["test-extra/other-mgr-pkg"]);
    assert.match(foreign.outcomes[0]!.error!, /belongs to manager \/opt\/some-other-manager/);
  });
});

describe("repository metadata validation", () => {
  const instanceExists = async (name: string): Promise<boolean> =>
    (await fsp.stat(path.join(world.instancesRoot, `sysext-${name}`)).catch(() => null)) !== null;

  it("rejects unsafe filenames before creating anything", async () => {
    await world.addPackage(
      { name: "evil-fn", version: "1.0-1", arch: "any", files: [] },
      "test-extra",
      { filename: "../evil.pkg.tar.zst" },
    );
    const result = await assemble(["test-extra/evil-fn"]);
    assert.equal(result.outcomes[0]!.status, "failed");
    assert.match(result.outcomes[0]!.error!, /unsafe FILENAME/);
    assert.equal(await instanceExists("evil-fn"), false);
  });

  it("rejects filenames that are not exact package identities", async () => {
    await world.addPackage(
      { name: "odd-fn", version: "1.0-1", arch: "any", files: [] },
      "test-extra",
      { filename: "some-other-package-9.9-1-any.pkg.tar.zst" },
    );
    const result = await assemble(["test-extra/odd-fn"]);
    assert.equal(result.outcomes[0]!.status, "failed");
    assert.match(result.outcomes[0]!.error!, /does not follow name-version-arch/);
    assert.equal(await instanceExists("odd-fn"), false);
  });

  it("rejects invalid checksums before creating anything", async () => {
    await world.addPackage(
      { name: "bad-hash", version: "1.0-1", arch: "any", files: [] },
      "test-extra",
      { sha256: "not-a-checksum" },
    );
    const result = await assemble(["test-extra/bad-hash"]);
    assert.equal(result.outcomes[0]!.status, "failed");
    assert.match(result.outcomes[0]!.error!, /valid SHA256SUM/);
    assert.equal(await instanceExists("bad-hash"), false);
  });
});
