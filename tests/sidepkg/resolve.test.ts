/**
 * Resolution coverage: package.py context (pacman.conf parsing,
 * Include expansion, architecture) and resolve (repo precedence,
 * groups, providers, qualified misses), plus the TS-side resolveAsks
 * orchestration and ask-list handling through runAssemble's config
 * path.
 */

import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { SidepkgError, parseAsk, runAssemble } from "../../files/sidepkg/assemble-sysext.ts";
import {
  type FakeWorld,
  buildSyncDb,
  createFakeWorld,
  runHelper,
  tmpRoot,
  type DbEntry,
} from "./fixture.ts";

const worlds: FakeWorld[] = [];
let world: FakeWorld;

beforeAll(async () => {
  world = await createFakeWorld();
  worlds.push(world);
  const pgpsig = Buffer.from("sig").toString("base64");
  const entries: DbEntry[] = [
    {
      name: "ttf-hack-nerd",
      version: "3.4.0-2",
      filename: "ttf-hack-nerd-3.4.0-2-any.pkg.tar.zst",
      csize: 2926223,
      isize: 32245724,
      sha256: "e".repeat(64),
      pgpsig,
      groups: ["fonts-group"],
    },
    { name: "ttf-symbols-2", version: "1.0-1", pgpsig, groups: ["fonts-group"] },
    { name: "ttf-nerd-fonts-symbols", version: "3.4.0-2", pgpsig, provides: ["ttf-font-nerd"] },
    { name: "shared-pkg", version: "2.0-1", pgpsig, depends: ["dep-a", "dep-b>=2"] },
  ];
  await fsp.writeFile(path.join(world.dbPath, "sync", "test-extra.db"), buildSyncDb(entries));
  await fsp.writeFile(
    path.join(world.dbPath, "sync", "test-core.db"),
    buildSyncDb([{ name: "shared-pkg", version: "1.0-1", pgpsig }]),
  );
});

afterAll(async () => {
  await Promise.all(
    worlds.map((w) =>
      fsp.rm(path.dirname(w.root), { recursive: true, force: true }).catch(() => undefined),
    ),
  );
});

describe("package.py context", () => {
  it("parses repository order, servers, and shared Include mirrorlists", () => {
    const out = runHelper(["context", "--config", world.confPath]);
    assert.equal(out.code, 0, out.stderr);
    const parsed = JSON.parse(out.stdout);
    assert.equal(parsed.arch, process.arch === "x64" ? "x86_64" : parsed.arch);
    assert.deepEqual(
      parsed.repos.map((r: { name: string }) => r.name),
      ["test-core", "test-extra"],
    );
    // The Deck pattern: bare Server lines in an included mirrorlist
    // belong to the including repository, even when two repositories
    // include the same file.
    const core = parsed.repos[0];
    assert.deepEqual(core.servers, [
      `file://${world.serverDir}/core/$repo`,
      "https://fixture.test/$repo/os/$arch",
      "https://mirror2.test/$repo/os/$arch",
    ]);
    const extra = parsed.repos[1];
    assert.deepEqual(extra.servers, [
      "https://fixture.test/$repo/os/$arch",
      "https://mirror2.test/$repo/os/$arch",
    ]);
  });
});

describe("package.py resolve", () => {
  const resolve = (asks: string[]) =>
    JSON.parse(
      runHelper([
        "resolve",
        "--db",
        `test-core=${path.join(world.dbPath, "sync", "test-core.db")}`,
        "--db",
        `test-extra=${path.join(world.dbPath, "sync", "test-extra.db")}`,
        ...asks.flatMap((a) => ["--ask", a]),
      ]).stdout,
    );

  it("applies repository precedence for unqualified asks", () => {
    const out = resolve(["shared-pkg"]);
    assert.equal(out.resolved["shared-pkg"].repo, "test-core");
    assert.equal(out.resolved["shared-pkg"].version, "1.0-1");
    assert.deepEqual(out.missing, []);
  });

  it("honors repository/package pinning over precedence", () => {
    const out = resolve(["test-extra/shared-pkg"]);
    assert.equal(out.resolved["test-extra/shared-pkg"].version, "2.0-1");
  });

  it("resolves multiple asks including duplicates of one package", () => {
    const out = resolve(["shared-pkg", "test-extra/shared-pkg", "ttf-hack-nerd"]);
    assert.equal(out.resolved["shared-pkg"].repo, "test-core");
    assert.equal(out.resolved["test-extra/shared-pkg"].repo, "test-extra");
    assert.equal(out.resolved["ttf-hack-nerd"].csize, 2926223);
    assert.equal(out.resolved["ttf-hack-nerd"].pgpsig, Buffer.from("sig").toString("base64"));
  });

  it("reports group and provider matches for asks without exact hits", () => {
    const out = resolve([
      "fonts-group",
      "ttf-font-nerd",
      "no-such-package",
      "test-core/ttf-hack-nerd",
    ]);
    assert.equal(out.resolved["fonts-group"], undefined);
    assert.deepEqual(
      out.groupMatches["fonts-group"]
        .map((g: { repo: string; member: string }) => `${g.repo}/${g.member}`)
        .sort(),
      ["test-extra/ttf-hack-nerd", "test-extra/ttf-symbols-2"],
    );
    assert.deepEqual(out.providerMatches["ttf-font-nerd"], [
      { repo: "test-extra", pkg: "ttf-nerd-fonts-symbols", version: "3.4.0-2" },
    ]);
    assert.deepEqual(out.missing, [
      "fonts-group",
      "ttf-font-nerd",
      "no-such-package",
      "test-core/ttf-hack-nerd",
    ]);
    assert.deepEqual(out.elsewhere["test-core/ttf-hack-nerd"], ["test-extra"]);
  });

  it("rejects malformed asks and missing databases", () => {
    const bad = runHelper(["resolve", "--db", "r=/nope", "--ask", "../evil"]);
    assert.notEqual(bad.code, 0);
    assert.match(JSON.parse(bad.stdout).error, /invalid ask/);
    const missing = runHelper(["resolve", "--db", "r=/no/such.db", "--ask", "x"]);
    assert.notEqual(missing.code, 0);
    assert.match(JSON.parse(missing.stdout).error, /database missing/);
  });
});

describe("resolveAsks orchestration", () => {
  it("resolves, records dependencies, and rejects groups/providers/misses with specifics", async () => {
    const { resolveAsks } = await import("../../files/sidepkg/assemble-sysext.ts");
    const { queryPacmanContext } = await import("../../files/sidepkg/assemble-sysext.ts");
    const ctx = await queryPacmanContext({
      tools: {
        python3: "python3",
        zstd: "zstd",
        gpg: "gpg",
        curl: "curl",
        pacmanConf: "pacman-conf",
      },
      pacmanConf: world.confPath,
      dbPath: world.dbPath,
      gpgDir: world.gpgDir,
    });
    assert.deepEqual(
      ctx.repos.map((r) => r.name),
      ["test-core", "test-extra"],
    );
    const parse = (raw: string): { raw: string; repo?: string; name: string } => {
      const spec = parseAsk(raw);
      return { raw: spec.raw, ...(spec.repo ? { repo: spec.repo } : {}), name: spec.name };
    };
    const asks = [
      "shared-pkg",
      "test-extra/shared-pkg",
      "fonts-group",
      "ttf-font-nerd",
      "nope",
      "bogus-repo/x",
    ].map(parse);
    await assert.rejects(
      () =>
        resolveAsks(
          ctx,
          { python3: "python3", zstd: "zstd", gpg: "gpg", curl: "curl", pacmanConf: "pacman-conf" },
          asks,
        ),
      /repository "bogus-repo" is not configured/,
    );
    const resolution = await resolveAsks(
      ctx,
      { python3: "python3", zstd: "zstd", gpg: "gpg", curl: "curl", pacmanConf: "pacman-conf" },
      asks.filter((a) => a.raw !== "bogus-repo/x").map((a) => parse(a.raw)),
    );
    assert.deepEqual([...resolution.ok.keys()], ["shared-pkg", "test-extra/shared-pkg"]);
    assert.equal(resolution.ok.get("shared-pkg")!.repo, "test-core");
    assert.deepEqual(resolution.ok.get("test-extra/shared-pkg")!.depends, ["dep-a", "dep-b>=2"]);
    assert.match(resolution.errors.get("fonts-group")!, /matches a package group.*ttf-hack-nerd/);
    assert.match(
      resolution.errors.get("ttf-font-nerd")!,
      /virtual provide.*ttf-nerd-fonts-symbols/,
    );
    assert.match(resolution.errors.get("nope")!, /not found in any configured repository/);
  });

  it("reads asks from the manager config file, treating # as comments", async () => {
    await fsp.writeFile(path.join(world.root, "etc", "packages.txt"), "# nothing yet\n\n");
    const logs: string[] = [];
    const result = await runAssemble({
      root: world.root,
      pacmanConf: world.confPath,
      dbPath: world.dbPath,
      gpgDir: world.gpgDir,
      log: (line) => logs.push(line),
    });
    assert.deepEqual(result.outcomes, []);
    assert.ok(logs.some((l) => l.includes("no package asks")));

    await fsp.writeFile(path.join(world.root, "etc", "packages.txt"), "shared-pkg\n");
    const checked: string[] = [];
    const plan = await runAssemble({
      root: world.root,
      pacmanConf: world.confPath,
      dbPath: world.dbPath,
      gpgDir: world.gpgDir,
      plan: true,
      log: () => undefined,
      tools: { pacmanConf: "pacman-conf" },
      runAnsible: async (o) => {
        checked.push(String(o.extraVars["INSTANCE"]));
      },
      fetch: async () => {
        throw new Error("plan must not download");
      },
    });
    assert.ok(plan.planOutput);
    assert.equal(plan.planOutput!.asks.length, 1);
    assert.equal(plan.planOutput!.asks[0]!.status, "resolved");
    assert.equal(plan.planOutput!.asks[0]!.repo, "test-core");
    assert.equal(
      plan.planOutput!.asks[0]!.url,
      `file://${world.serverDir}/core/test-core/shared-pkg-1.0-1-any.pkg.tar.zst`,
    );
    assert.deepEqual(checked, []);
  });

  it("fails clearly when the ask config is absent and no positionals given", async () => {
    const dir = await tmpRoot("sidepkg-noconfig");
    await fsp.mkdir(path.join(dir, "etc"), { recursive: true });
    await assert.rejects(
      () =>
        runAssemble({
          root: dir,
          pacmanConf: world.confPath,
          dbPath: world.dbPath,
          gpgDir: world.gpgDir,
        }),
      SidepkgError,
    );
  });
});
