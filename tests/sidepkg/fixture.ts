/**
 * Test fixtures for the sidepkg core: a minimal ustar writer, pacman
 * package/repo-db builders, isolated GPG key homes, and a full fake
 * pacman world (conf + sync DBs + keyring + artifact "server") for
 * driving assemble-sysext.ts end to end with injected downloads and
 * ansible rendering.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";

export const HELPER: string = path.join(
  import.meta.dirname,
  "..",
  "..",
  "files",
  "sidepkg",
  "package.py",
);

export const cliModule = (): Promise<typeof import("../../files/sidepkg/assemble-sysext.ts")> =>
  import("../../files/sidepkg/assemble-sysext.ts") as Promise<
    typeof import("../../files/sidepkg/assemble-sysext.ts")
  >;

export const tmpRoot = async (prefix: string): Promise<string> => {
  const base = fs.existsSync("/tmp/opencode") ? "/tmp/opencode" : os.tmpdir();
  return fsp.mkdtemp(path.join(base, `${prefix}-`));
};

export const runHelper = (args: string[]): { code: number; stdout: string; stderr: string } => {
  const res = spawnSync("python3", [HELPER, ...args], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error) throw res.error;
  return { code: res.status ?? -1, stdout: res.stdout ?? "", stderr: res.stderr ?? "" };
};

// ------------------------------------------------------------------- ustar

const octal = (n: number, len: number): string => `${n.toString(8).padStart(len - 1, "0")}\0`;

export interface RawMember {
  name: string;
  typeflag: string;
  mode?: number;
  content?: string | Buffer;
  linkname?: string;
}

export class TarBuilder {
  private readonly members: RawMember[] = [];

  public dir(name: string, mode = 0o755): this {
    this.members.push({ name: name.endsWith("/") ? name : `${name}/`, typeflag: "5", mode });
    return this;
  }

  public file(name: string, content: string | Buffer, mode = 0o644): this {
    this.members.push({
      name,
      typeflag: "0",
      mode,
      content: Buffer.isBuffer(content) ? content : Buffer.from(content),
    });
    return this;
  }

  public raw(member: RawMember): this {
    this.members.push({
      ...member,
      content:
        member.content === undefined
          ? undefined
          : Buffer.isBuffer(member.content)
            ? member.content
            : Buffer.from(member.content),
    });
    return this;
  }

  private header(member: RawMember): Buffer {
    const content = member.content ?? Buffer.alloc(0);
    const header = Buffer.alloc(512, 0);
    if (Buffer.byteLength(member.name) > 100) {
      throw new Error(`fixture member name too long: ${member.name}`);
    }
    header.write(member.name, 0, 100, "utf8");
    header.write(octal(member.mode ?? 0o644, 8), 100, 8, "utf8");
    header.write(octal(0, 8), 108, 8, "utf8");
    header.write(octal(0, 8), 116, 8, "utf8");
    header.write(octal(content.length, 12), 124, 12, "utf8");
    header.write(octal(1700000000, 12), 136, 12, "utf8");
    header.write("        ", 148, 8, "utf8");
    header.write(member.typeflag, 156, 1, "utf8");
    header.write(member.linkname ?? "", 157, 100, "utf8");
    header.write("ustar\0", 257, 6, "utf8");
    header.write("00", 263, 2, "utf8");
    header.write("fixture", 265, 32, "utf8");
    header.write("fixture", 297, 32, "utf8");
    const checksum = header.reduce((acc, byte) => acc + byte, 0);
    header.write(`${checksum.toString(8).padStart(6, "0")}\0 `, 148, 8, "utf8");
    return header;
  }

  public toBuffer(): Buffer {
    const parts: Buffer[] = [];
    for (const member of this.members) {
      const content =
        member.content === undefined
          ? Buffer.alloc(0)
          : Buffer.isBuffer(member.content)
            ? member.content
            : Buffer.from(member.content);
      parts.push(this.header({ ...member, content }), content);
      const pad = (512 - (content.length % 512)) % 512;
      if (pad > 0) parts.push(Buffer.alloc(pad));
    }
    parts.push(Buffer.alloc(1024));
    return Buffer.concat(parts);
  }
}

export const gzipTar = (builder: TarBuilder): Buffer => gzipSync(builder.toBuffer());

export const zstdTar = (builder: TarBuilder): Buffer | null => {
  const res = spawnSync("zstd", ["-q", "-3", "-c", "--"], {
    input: builder.toBuffer(),
    maxBuffer: 256 * 1024 * 1024,
  });
  if (res.error || res.status !== 0) return null;
  return res.stdout as Buffer;
};

// ------------------------------------------------------------- package meta

export interface PkgFile {
  path: string;
  content: string | Buffer;
  mode?: number;
}

export interface PkgSpec {
  name: string;
  version: string;
  arch?: string;
  base?: string;
  files?: PkgFile[];
  members?: RawMember[];
  install?: boolean;
  buildinfo?: boolean;
  mtree?: boolean;
  depends?: string[];
}

export const pkgFilename = (spec: { name: string; version: string; arch?: string }): string =>
  `${spec.name}-${spec.version}-${spec.arch ?? "any"}.pkg.tar.zst`;

export const pkginfoText = (spec: PkgSpec): string => {
  const lines = [
    `pkgname = ${spec.name}`,
    `pkgver = ${spec.version}`,
    `pkgbase = ${spec.base ?? spec.name}`,
    `pkgarch = ${spec.arch ?? "any"}`,
    "packager = Fixture Builder <fixture@test>",
    ...(spec.depends ?? []).map((d) => `depend = ${d}`),
    "license = MIT",
  ];
  return `${lines.join("\n")}\n`;
};

export const buildPackageTar = (spec: PkgSpec): TarBuilder => {
  const tar = new TarBuilder();
  tar.file(".PKGINFO", pkginfoText(spec));
  if (spec.buildinfo) tar.file(".BUILDINFO", "packager = fixture\n");
  if (spec.mtree) tar.file(".MTREE", "./usr/\n");
  if (spec.install) tar.file(".INSTALL", "post_install() {\n:\n}\n");
  const dirs = new Set<string>();
  for (const file of spec.files ?? []) {
    const segments = file.path.split("/");
    for (let i = 1; i < segments.length; i += 1) dirs.add(segments.slice(0, i).join("/"));
  }
  for (const dir of [...dirs].sort()) tar.dir(dir);
  for (const file of spec.files ?? []) tar.file(file.path, file.content, file.mode);
  for (const member of spec.members ?? []) tar.raw(member);
  return tar;
};

// ------------------------------------------------------------------ repo db

export interface DbEntry {
  name: string;
  version: string;
  arch?: string;
  filename?: string;
  csize?: number;
  isize?: number;
  sha256?: string;
  pgpsig?: string;
  depends?: string[];
  provides?: string[];
  groups?: string[];
  base?: string;
}

const descFile = (entry: DbEntry): string => {
  const blocks: string[] = [];
  const push = (key: string, value: string): void => {
    blocks.push(`%${key}%\n${value}\n`);
  };
  push("FILENAME", entry.filename ?? pkgFilename(entry));
  push("NAME", entry.name);
  push("BASE", entry.base ?? entry.name);
  push("VERSION", entry.version);
  push("ARCH", entry.arch ?? "any");
  push("CSIZE", String(entry.csize ?? 0));
  push("ISIZE", String(entry.isize ?? 0));
  push("SHA256SUM", entry.sha256 ?? `${"0".repeat(64)}`);
  if (entry.pgpsig) push("PGPSIG", entry.pgpsig);
  push("LICENSE", "MIT");
  if (entry.groups?.length) push("GROUPS", entry.groups.join("\n"));
  if (entry.provides?.length) push("PROVIDES", entry.provides.join("\n"));
  return `${blocks.join("\n")}\n`;
};

const dependsFile = (entry: DbEntry): string | null =>
  entry.depends?.length ? `%DEPENDS%\n${entry.depends.join("\n")}\n` : null;

export const buildSyncDb = (entries: DbEntry[]): Buffer => {
  const tar = new TarBuilder();
  for (const entry of entries) {
    const dir = `${entry.name}-${entry.version}`;
    tar.dir(dir);
    tar.file(`${dir}/desc`, descFile(entry));
    const depends = dependsFile(entry);
    if (depends) tar.file(`${dir}/depends`, depends);
  }
  return gzipTar(tar);
};

// ---------------------------------------------------------------------- gpg

export interface GpgKey {
  home: string;
  fpr: string;
  trusted: boolean;
}

const gpgRun = (home: string, args: string[], input?: string) =>
  spawnSync("gpg", ["--homedir", home, "--batch", "--yes", ...args], {
    encoding: "utf8",
    input,
    maxBuffer: 16 * 1024 * 1024,
  });

export const makeKey = async (home: string, userId: string, trusted: boolean): Promise<GpgKey> => {
  const gen = gpgRun(home, [
    "--passphrase",
    "",
    "--quick-generate-key",
    userId,
    "ed25519",
    "sign",
    "never",
  ]);
  if (gen.status !== 0) throw new Error(`gpg keygen failed: ${gen.stderr}`);
  const list = gpgRun(home, ["--with-colons", "--list-keys"]);
  if (list.status !== 0) throw new Error(`gpg list failed: ${list.stderr}`);
  const fprLines = list.stdout.split("\n").filter((l) => l.startsWith("fpr:"));
  const fpr = fprLines[0]?.split(":")[9];
  if (!fpr) throw new Error("no fingerprint in gpg output");
  if (trusted) {
    const trust = gpgRun(home, ["--import-ownertrust"], `${fpr}:6:\n`);
    if (trust.status !== 0) throw new Error(`ownertrust failed: ${trust.stderr}`);
  }
  return { home, fpr, trusted };
};

export const makeGpgHome = async (
  keys: Array<{ userId: string; trusted: boolean }>,
): Promise<GpgKey[]> => {
  const home = await tmpRoot("sidepkg-gnupg");
  await fsp.chmod(home, 0o700);
  const made: GpgKey[] = [];
  for (const spec of keys) made.push(await makeKey(home, spec.userId, spec.trusted));
  return made;
};

export const gpgSignFile = async (key: GpgKey, file: string): Promise<Buffer> => {
  const sig = `${file}.sig`;
  const res = gpgRun(key.home, [
    "--passphrase",
    "",
    "--pinentry-mode",
    "loopback",
    "--local-user",
    key.fpr,
    "--detach-sign",
    "--output",
    sig,
    file,
  ]);
  if (res.status !== 0) throw new Error(`gpg sign failed: ${res.stderr}`);
  return fsp.readFile(sig);
};

/** A trusted signing key that is already expired at the real clock. */
export const makeExpiredTrustedKey = async (home: string): Promise<GpgKey> => {
  const t0 = 1767225600; // 2026-01-01, comfortably in the past
  const gen = spawnSync(
    "gpg",
    [
      "--homedir",
      home,
      "--batch",
      "--passphrase",
      "",
      "--faked-system-time",
      String(t0),
      "--quick-generate-key",
      "expired signer <old@fixture.test>",
      "ed25519",
      "sign",
      "1d",
    ],
    { encoding: "utf8" },
  );
  if (gen.status !== 0) throw new Error(`expired keygen failed: ${gen.stderr}`);
  const list = gpgRun(home, ["--with-colons", "--list-keys"]);
  const fpr = list.stdout
    .split("\n")
    .filter((l) => l.startsWith("fpr:"))[0]
    ?.split(":")[9];
  if (!fpr) throw new Error("no fingerprint for expired key");
  const trust = gpgRun(home, ["--import-ownertrust"], `${fpr}:6:\n`);
  if (trust.status !== 0) throw new Error(`ownertrust failed: ${trust.stderr}`);
  return { home, fpr, trusted: true };
};

/** Sign while the gpg clock is faked to `fakeTime` (epoch seconds). */
export const gpgSignFileAt = async (
  key: GpgKey,
  file: string,
  fakeTime: number,
): Promise<Buffer> => {
  const sig = `${file}.sig`;
  const res = gpgRun(key.home, [
    "--passphrase",
    "",
    "--pinentry-mode",
    "loopback",
    "--faked-system-time",
    String(fakeTime),
    "--local-user",
    key.fpr,
    "--detach-sign",
    "--output",
    sig,
    file,
  ]);
  if (res.status !== 0) throw new Error(`gpg sign failed: ${res.stderr}`);
  return fsp.readFile(sig);
};

// -------------------------------------------------------------- fake pacman

export interface WorldPackage {
  spec: PkgSpec;
  filename: string;
  artifact: string;
  sig: string;
  sigB64: string;
}

export interface FakeWorld {
  root: string;
  instancesRoot: string;
  checkout: string;
  confPath: string;
  dbPath: string;
  gpgDir: string;
  serverDir: string;
  osReleasePath: string;
  key: GpgKey;
  repos: Record<string, DbEntry[]>;
  packages: Map<string, WorldPackage>;
  addPackage(spec: PkgSpec, repo: string, extra?: Partial<DbEntry>): Promise<WorldPackage>;
  fetch: (url: string, dest: string) => Promise<void>;
  sidepkgJson(): string;
}

export const createFakeWorld = async (): Promise<FakeWorld> => {
  const base = await tmpRoot("sidepkg-world");
  const root = path.join(base, "manager");
  const instancesRoot = path.join(root, "var");
  const checkout = path.join(base, "checkout");
  const confDir = path.join(base, "pacman");
  const dbPath = path.join(confDir, "db");
  const serverDir = path.join(base, "server");
  const [key] = await makeGpgHome([{ userId: "repo signer <repo@fixture.test>", trusted: true }]);
  if (!key) throw new Error("key creation failed");

  for (const dir of [
    path.join(root, "etc"),
    path.join(dbPath, "sync"),
    serverDir,
    checkout,
    confDir,
    instancesRoot,
  ]) {
    await fsp.mkdir(dir, { recursive: true });
  }

  const osReleasePath = path.join(base, "os-release");
  await fsp.writeFile(osReleasePath, 'ID=steamos\nVERSION_ID="3.9.5"\nID_LIKE=arch\n');

  const confPath = path.join(confDir, "pacman.conf");
  await fsp.writeFile(
    confPath,
    [
      "[options]",
      "Architecture = auto",
      "SigLevel = Required DatabaseOptional",
      "",
      "[test-core]",
      `Server = file://${serverDir}/core/$repo`,
      "Include = mirrorlist-common",
      "",
      "[test-extra]",
      "Include = mirrorlist-common",
      "",
    ].join("\n"),
  );
  // The real Deck pattern: one shared mirrorlist, included by every
  // repository, containing bare `Server =` lines with no section.
  await fsp.writeFile(
    path.join(confDir, "mirrorlist-common"),
    [
      "# fixture mirrorlist",
      "Server = https://fixture.test/$repo/os/$arch",
      "Server = https://mirror2.test/$repo/os/$arch",
      "",
    ].join("\n"),
  );

  await fsp.writeFile(
    path.join(root, "etc", "sidepkg.json"),
    `${JSON.stringify({ instancesRoot, exposureRoot: base, compfuzor: checkout }, null, 2)}\n`,
  );

  const world: FakeWorld = {
    root,
    instancesRoot,
    checkout,
    confPath,
    dbPath,
    gpgDir: key.home,
    serverDir,
    osReleasePath,
    key,
    repos: { "test-core": [], "test-extra": [] },
    packages: new Map(),
    sidepkgJson: () => path.join(root, "etc", "sidepkg.json"),
    async addPackage(spec, repo, extra = {}) {
      const filename = pkgFilename(spec);
      const artifact = path.join(serverDir, filename);
      await fsp.writeFile(artifact, gzipTar(buildPackageTar(spec)));
      const sig = await gpgSignFile(key, artifact);
      const sigB64 = sig.toString("base64");
      await fsp.writeFile(`${artifact}.sig`, sig);
      const entry: DbEntry = {
        name: spec.name,
        version: spec.version,
        arch: spec.arch ?? "any",
        filename,
        csize: (await fsp.stat(artifact)).size,
        isize: 1,
        sha256: (await import("node:crypto"))
          .createHash("sha256")
          .update(await fsp.readFile(artifact))
          .digest("hex"),
        pgpsig: sigB64,
        depends: spec.depends,
        ...extra,
      };
      const list = world.repos[repo];
      if (!list) throw new Error(`unknown fixture repo ${repo}`);
      const existing = list.findIndex((e) => e.name === spec.name);
      if (existing >= 0) list[existing] = entry;
      else list.push(entry);
      await fsp.writeFile(path.join(dbPath, "sync", `${repo}.db`), buildSyncDb(list));
      const pkg: WorldPackage = { spec, filename, artifact, sig: `${artifact}.sig`, sigB64 };
      world.packages.set(`${repo}/${spec.name}`, pkg);
      return pkg;
    },
    fetch: async (url: string, dest: string): Promise<void> => {
      const base = path.basename(new URL(url).pathname);
      const src = path.join(serverDir, base);
      await fsp.access(src);
      await fsp.copyFile(src, dest);
    },
  };
  for (const repo of Object.keys(world.repos)) {
    await fsp.writeFile(path.join(dbPath, "sync", `${repo}.db`), buildSyncDb([]));
  }
  return world;
};

/**
 * A pristine instance as rendered by sysext.opt.pb alone: directory
 * tree with an (empty) var/ and the etc/package.json receipt, before
 * any sidepkg assembly state exists.
 */
export const createCompanionInstance = async (
  world: FakeWorld,
  repo: string,
  name: string,
  o: { manager?: string; package?: string } = {},
): Promise<string> => {
  const instanceDir = path.join(world.instancesRoot, `sysext-${name}`);
  await fsp.mkdir(path.join(instanceDir, "var"), { recursive: true });
  await fsp.mkdir(path.join(instanceDir, "etc"), { recursive: true });
  await fsp.writeFile(
    path.join(instanceDir, "etc", "package.json"),
    `${JSON.stringify(
      {
        package: o.package ?? `${repo}/${name}`,
        instance: name,
        manager: o.manager ?? world.root,
      },
      null,
      2,
    )}\n`,
  );
  return instanceDir;
};
