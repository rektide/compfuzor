/**
 * Extraction coverage: package.py pkginfo/extract against crafted
 * archives — gzip natively and, when the zstd CLI is present, the
 * production zstd-child path. Includes traversal/type/collision
 * rejection, include-selection with license retention, identity
 * checks, and limits.
 */

import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import {
  type PkgSpec,
  TarBuilder,
  buildPackageTar,
  gzipTar,
  runHelper,
  tmpRoot,
  zstdTar,
} from "./fixture.ts";

const scratchDirs: string[] = [];
let work: string;

beforeAll(async () => {
  work = await tmpRoot("sidepkg-extract");
  scratchDirs.push(work);
});

afterAll(async () => {
  await Promise.all(
    scratchDirs.map((d) => fsp.rm(d, { recursive: true, force: true }).catch(() => undefined)),
  );
});

const hackPkg: PkgSpec = {
  name: "ttf-hack-nerd",
  version: "3.4.0-2",
  arch: "any",
  files: [
    { path: "usr/share/fonts/TTF/HackNerdFontMono-Regular.ttf", content: "font-bytes-regular" },
    { path: "usr/share/fonts/TTF/HackNerdFontMono-Bold.ttf", content: "font-bytes-bold" },
    { path: "usr/share/licenses/ttf-hack-nerd/LICENSE.md", content: "MIT license text" },
  ],
};

interface ExtractResult {
  code: number;
  json: Record<string, any>;
}

const extract = async (
  builder: TarBuilder,
  o: {
    dest?: string;
    include?: string[];
    expect?: { name?: string; version?: string; arch?: string };
    maxTotalBytes?: number;
    maxEntries?: number;
  } = {},
): Promise<ExtractResult> => {
  const archive = path.join(work, `pkg-${Math.random().toString(36).slice(2)}.pkg.tar.gz`);
  await fsp.writeFile(archive, gzipTar(builder));
  const dest = o.dest ?? path.join(work, `stage-${Math.random().toString(36).slice(2)}`);
  await fsp.mkdir(dest, { recursive: true });
  const args = ["extract", "--package", archive, "--dest", dest];
  if (o.expect?.name) args.push("--expect-name", o.expect.name);
  if (o.expect?.version) args.push("--expect-version", o.expect.version);
  if (o.expect?.arch) args.push("--expect-arch", o.expect.arch);
  for (const glob of o.include ?? []) args.push("--include", glob);
  if (o.maxTotalBytes != null) args.push("--max-total-bytes", String(o.maxTotalBytes));
  if (o.maxEntries != null) args.push("--max-entries", String(o.maxEntries));
  const res = runHelper(args);
  let json: Record<string, any> = {};
  try {
    json = JSON.parse(res.stdout);
  } catch {
    json = { stdout: res.stdout, stderr: res.stderr };
  }
  return { code: res.code, json };
};

describe("package.py extract", () => {
  it("stages regular payload with normalized modes, skipping metadata", async () => {
    const spec: PkgSpec = {
      ...hackPkg,
      buildinfo: true,
      mtree: true,
      files: [
        ...hackPkg.files!,
        { path: "usr/bin/hack-tool", content: "#!/bin/sh\n", mode: 0o755 },
      ],
    };
    const result = await extract(buildPackageTar(spec), {
      expect: { name: spec.name, version: spec.version, arch: "any" },
    });
    assert.equal(result.code, 0, JSON.stringify(result.json));
    assert.equal(result.json.fileCount, 4);
    assert.deepEqual(result.json.metadataSeen.sort(), [".BUILDINFO", ".MTREE", ".PKGINFO"]);
    assert.equal(result.json.installScriptlet, false);
    assert.equal(result.json.skippedCount, 0);
    assert.ok(result.json.files.find((f: any) => f.path === "usr/bin/hack-tool").mode === 0o755);
    assert.ok(
      result.json.files.find(
        (f: any) => f.path === "usr/share/fonts/TTF/HackNerdFontMono-Regular.ttf",
      ).mode === 0o644,
    );
    assert.equal(result.json.licenses.length, 1);
    assert.equal(
      await fsp
        .readFile(path.join(path.dirname(result.json.files[0].path), "..", ".."), "utf8")
        .catch(() => ""),
      "",
    );
    const staged = path.parse(result.json.files[0].path);
    assert.equal(staged.dir, "usr/share/fonts/TTF");
  });

  it("stages into a known dest with verifiable hashes and no metadata files", async () => {
    const dest = path.join(work, `known-${Math.random().toString(36).slice(2)}`);
    await fsp.mkdir(dest, { recursive: true });
    const archive = path.join(work, "known.pkg.tar.gz");
    await fsp.writeFile(archive, gzipTar(buildPackageTar({ ...hackPkg, install: true })));
    const res = runHelper([
      "extract",
      "--package",
      archive,
      "--dest",
      dest,
      "--expect-name",
      hackPkg.name,
      "--expect-version",
      hackPkg.version,
      "--expect-arch",
      "any",
    ]);
    assert.equal(res.code, 0, res.stderr);
    const json = JSON.parse(res.stdout);
    assert.equal(json.installScriptlet, true);
    const { createHash } = await import("node:crypto");
    for (const file of json.files as Array<{ path: string; sha256: string; bytes: number }>) {
      const bytes = await fsp.readFile(path.join(dest, file.path));
      assert.equal(bytes.length, file.bytes);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), file.sha256);
    }
    for (const meta of [".PKGINFO", ".INSTALL", ".MTREE", ".BUILDINFO"]) {
      await assert.rejects(() => fsp.access(path.join(dest, meta)));
    }
    assert.deepEqual(await fsp.readdir(dest), ["usr"]);
  });

  it("rejects unsupported top-level payload roots loudly", async () => {
    const tar = buildPackageTar(hackPkg);
    tar.file("etc/passwd-adjacent", "nope");
    const result = await extract(tar, { expect: { name: hackPkg.name, version: hackPkg.version } });
    assert.notEqual(result.code, 0);
    assert.equal(result.json.kind, "top-level");
    assert.match(result.json.error, /etc/);
  });

  it("rejects symlinks, hardlinks, and special members", async () => {
    const cases: Array<{ member: any; label: string }> = [
      {
        member: { name: "usr/lib/libhack.so", typeflag: "2", linkname: "libhack.so.1" },
        label: "symlink",
      },
      {
        member: {
          name: "usr/share/fonts/TTF/hard.ttf",
          typeflag: "1",
          linkname: "HackNerdFontMono-Regular.ttf",
        },
        label: "hardlink",
      },
      { member: { name: "usr/share/char", typeflag: "3" }, label: "character device" },
      { member: { name: "usr/share/fifo", typeflag: "6" }, label: "fifo" },
    ];
    for (const { member, label } of cases) {
      const tar = buildPackageTar(hackPkg);
      tar.raw(member);
      const result = await extract(tar, {
        expect: { name: hackPkg.name, version: hackPkg.version },
      });
      assert.notEqual(result.code, 0, label);
      assert.equal(result.json.kind, "member-type", label);
      assert.match(result.json.error, new RegExp(label), label);
    }
  });

  it("rejects traversal, absolute, and noncanonical member names", async () => {
    for (const name of ["../evil", "/etc/evil", "usr//double", "usr/./dot", "usr/../up"]) {
      const tar = buildPackageTar(hackPkg);
      tar.raw({ name, typeflag: "0", content: Buffer.from("x") });
      const result = await extract(tar, {
        expect: { name: hackPkg.name, version: hackPkg.version },
      });
      assert.notEqual(result.code, 0, name);
      assert.equal(result.json.kind, "path", name);
    }
  });

  it("rejects duplicate members and file/directory collisions", async () => {
    const dup = buildPackageTar(hackPkg);
    dup.file("usr/share/fonts/TTF/HackNerdFontMono-Regular.ttf", "different");
    const dupResult = await extract(dup, {
      expect: { name: hackPkg.name, version: hackPkg.version },
    });
    assert.notEqual(dupResult.code, 0);
    assert.equal(dupResult.json.kind, "duplicate");

    const collide = buildPackageTar(hackPkg);
    collide.dir("usr/share/fonts/TTF/HackNerdFontMono-Regular.ttf");
    const collideResult = await extract(collide, {
      expect: { name: hackPkg.name, version: hackPkg.version },
    });
    assert.notEqual(collideResult.code, 0);
    assert.equal(collideResult.json.kind, "collision");
  });

  it("rejects packages overwriting builder-owned release paths", async () => {
    for (const owned of [
      "usr/lib/extension-release.d/extension-release.sysext-ttf-hack-nerd",
      "usr/lib/os-release",
    ]) {
      const tar = buildPackageTar(hackPkg);
      tar.file(owned, "hijack");
      const result = await extract(tar, {
        expect: { name: hackPkg.name, version: hackPkg.version },
      });
      assert.notEqual(result.code, 0, owned);
      assert.equal(result.json.kind, "owned-path", owned);
    }
  });

  it("rejects .PKGINFO disagreeing with repository metadata", async () => {
    const result = await extract(buildPackageTar(hackPkg), {
      expect: { name: "other-name", version: hackPkg.version, arch: "any" },
    });
    assert.notEqual(result.code, 0);
    assert.equal(result.json.kind, "identity");

    const arch = await extract(buildPackageTar(hackPkg), {
      expect: { name: hackPkg.name, version: hackPkg.version, arch: "x86_64" },
    });
    assert.notEqual(arch.code, 0);
    assert.equal(arch.json.kind, "identity");
  });

  it("rejects payload before .PKGINFO and archives without it", async () => {
    const noMeta = new TarBuilder();
    noMeta.file("usr/share/x", "payload first");
    noMeta.file(".PKGINFO", "pkgname = x\npkgver = 1\n");
    const result = await extract(noMeta, { expect: { name: "x", version: "1" } });
    assert.notEqual(result.code, 0);
    assert.equal(result.json.kind, "order");

    const absent = new TarBuilder();
    absent.file("usr/share/x", "only payload");
    const absentResult = await extract(absent);
    assert.notEqual(absentResult.code, 0);
    assert.equal(absentResult.json.kind, "order");
  });

  it("narrows selection with --include while always retaining licenses", async () => {
    const result = await extract(buildPackageTar(hackPkg), {
      include: ["usr/share/fonts/TTF/HackNerdFontMono-*.ttf"],
      expect: { name: hackPkg.name, version: hackPkg.version },
    });
    assert.equal(result.code, 0, JSON.stringify(result.json));
    const staged = (result.json.files as Array<{ path: string }>).map((f) => f.path).sort();
    assert.deepEqual(staged, [
      "usr/share/fonts/TTF/HackNerdFontMono-Bold.ttf",
      "usr/share/fonts/TTF/HackNerdFontMono-Regular.ttf",
      "usr/share/licenses/ttf-hack-nerd/LICENSE.md",
    ]);
    assert.ok(result.json.skippedCount >= 1); // unselected directories
  });

  it("supports directory-prefix includes and ** patterns", async () => {
    const narrow = await extract(buildPackageTar(hackPkg), {
      include: ["usr/share/fonts"],
      expect: { name: hackPkg.name, version: hackPkg.version },
    });
    assert.equal(narrow.code, 0);
    // Both fonts plus the always-retained license.
    assert.equal(narrow.json.fileCount, 3);
    const starstar = await extract(buildPackageTar(hackPkg), {
      include: ["usr/**/TTF/*.ttf"],
      expect: { name: hackPkg.name, version: hackPkg.version },
    });
    assert.equal(starstar.code, 0);
    assert.equal(starstar.json.fileCount, 3);
    const staged = (starstar.json.files as Array<{ path: string }>).map((f) => f.path);
    assert.ok(staged.includes("usr/share/licenses/ttf-hack-nerd/LICENSE.md"));
  });

  it("stages archives with many directories without exhausting file descriptors", async () => {
    // Regression: stage_dir used to leak one parent fd per directory,
    // hitting EMFILE past the ~1024 descriptor ulimit.
    const files = Array.from({ length: 1400 }, (_, i) => ({
      path: `usr/share/dirs/d${i}/payload`,
      content: `x${i}`,
    }));
    const result = await extract(buildPackageTar({ ...hackPkg, files, members: [] }), {
      expect: { name: hackPkg.name, version: hackPkg.version },
    });
    assert.equal(result.code, 0, JSON.stringify(result.json).slice(0, 400));
    assert.equal(result.json.fileCount, 1400);
  });

  it("rejects metadata members that are not regular files", async () => {
    const tar = buildPackageTar(hackPkg);
    tar.raw({ name: ".PKGINFO", typeflag: "2", linkname: "usr/share/evil" });
    const result = await extract(tar, { expect: { name: hackPkg.name, version: hackPkg.version } });
    assert.notEqual(result.code, 0);
    assert.equal(result.json.kind, "member-type");
    assert.match(result.json.error, /\.PKGINFO/);

    // pkginfo early-exits on the first .PKGINFO, so the hostile archive
    // must not contain a legitimate regular one before the symlink.
    const hostile = new TarBuilder();
    hostile.raw({ name: ".PKGINFO", typeflag: "2", linkname: "usr/share/evil" });
    hostile.file("usr/share/x", "payload");
    const archive = path.join(work, "pkginfo-symlink.pkg.tar.gz");
    await fsp.writeFile(archive, gzipTar(hostile));
    const info = runHelper(["pkginfo", "--package", archive]);
    assert.notEqual(info.code, 0);
    assert.equal(JSON.parse(info.stdout).kind, "member-type");
  });

  it("rejects oversized .PKGINFO members", async () => {
    const tar = new TarBuilder();
    tar.file(".PKGINFO", `${"pkgname = x\npkgver = 1\n"}#pad\n${"p".repeat(1024 * 1024 + 64)}`);
    tar.file("usr/share/x", "payload");
    const result = await extract(tar);
    assert.notEqual(result.code, 0);
    assert.equal(result.json.kind, "pkginfo");
    assert.match(result.json.error, /oversized/);
  });

  it("enforces byte and entry limits", async () => {
    const bytes = await extract(buildPackageTar(hackPkg), {
      maxTotalBytes: 10,
      expect: { name: hackPkg.name, version: hackPkg.version },
    });
    assert.notEqual(bytes.code, 0);
    assert.equal(bytes.json.kind, "limits");
    const entries = await extract(buildPackageTar(hackPkg), {
      maxEntries: 2,
      expect: { name: hackPkg.name, version: hackPkg.version },
    });
    assert.notEqual(entries.code, 0);
    assert.equal(entries.json.kind, "limits");
  });

  it("refuses non-empty destinations", async () => {
    const dest = path.join(work, `dirty-${Math.random().toString(36).slice(2)}`);
    await fsp.mkdir(path.join(dest, "usr"), { recursive: true });
    const result = await extract(buildPackageTar(hackPkg), {
      dest,
      expect: { name: hackPkg.name },
    });
    assert.notEqual(result.code, 0);
    assert.equal(result.json.kind, "dest");
  });
});

describe("package.py zstd path", () => {
  it("extracts zstd-compressed packages through the zstd child", async () => {
    const zstd = zstdTar(buildPackageTar(hackPkg));
    if (!zstd) return; // zstd CLI unavailable; gzip path covers the logic
    const archive = path.join(work, "hack.pkg.tar.zst");
    await fsp.writeFile(archive, zstd);
    const dest = path.join(work, `zstage-${Math.random().toString(36).slice(2)}`);
    await fsp.mkdir(dest, { recursive: true });
    const res = runHelper([
      "extract",
      "--package",
      archive,
      "--dest",
      dest,
      "--expect-name",
      hackPkg.name,
      "--expect-version",
      hackPkg.version,
      "--expect-arch",
      "any",
    ]);
    assert.equal(res.code, 0, res.stderr);
    const json = JSON.parse(res.stdout);
    assert.equal(json.fileCount, 3);
    assert.ok(
      await fsp.access(path.join(dest, "usr/share/fonts/TTF/HackNerdFontMono-Regular.ttf")).then(
        () => true,
        () => false,
      ),
    );
  });

  it("reports corrupt zstd streams as failures", async () => {
    const archive = path.join(work, "corrupt.pkg.tar.zst");
    await fsp.writeFile(
      archive,
      Buffer.concat([Buffer.from([0x28, 0xb5, 0x2f, 0xfd]), Buffer.from("garbage")]),
    );
    const dest = path.join(work, `corrupt-${Math.random().toString(36).slice(2)}`);
    await fsp.mkdir(dest, { recursive: true });
    const res = runHelper(["extract", "--package", archive, "--dest", dest]);
    assert.notEqual(res.code, 0);
  });
});

describe("package.py pkginfo", () => {
  it("parses .PKGINFO and enforces ordering", async () => {
    const archive = path.join(work, "hack-info.pkg.tar.gz");
    await fsp.writeFile(archive, gzipTar(buildPackageTar({ ...hackPkg, depends: ["fontconfig"] })));
    const res = runHelper(["pkginfo", "--package", archive]);
    assert.equal(res.code, 0, res.stderr);
    const json = JSON.parse(res.stdout);
    assert.equal(json.pkginfo.single.pkgname, "ttf-hack-nerd");
    assert.equal(json.pkginfo.single.pkgver, "3.4.0-2");
    assert.deepEqual(json.pkginfo.multi.depend, ["fontconfig"]);

    const late = new TarBuilder();
    late.file("usr/share/x", "first");
    late.file(".PKGINFO", "pkgname = x\n");
    await fsp.writeFile(archive, gzipTar(late));
    const lateRes = runHelper(["pkginfo", "--package", archive]);
    assert.notEqual(lateRes.code, 0);
    assert.equal(JSON.parse(lateRes.stdout).kind, "order");
  });
});
