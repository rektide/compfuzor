#!/usr/bin/env node
/**
 * assemble-sysext — resolve pacman package asks into verified, unpacked
 * systemd system extensions (sysext), rendered through compfuzor.
 *
 * Self-contained: Node with native TypeScript support, plus the
 * external tools documented in --help (python3, zstd, gpg, curl,
 * pacman-conf, and ansible-playbook for generation). package.py must sit
 * beside this file. No npm dependencies, no build step; deployed raw
 * into the sidepkg manager's bin/ by sidepkg.opt.pb.
 *
 * Flow per ask (exact package name or repository/package):
 *   1. resolve against repository sync databases in pacman.conf order
 *      (first repository wins; groups, providers, and misses rejected),
 *   2. render the canonical instance via recursive local
 *      `ansible-playbook sysext.opt.pb -e @extra-vars.json`,
 *   3. download + verify the artifact (repo checksum, then GPG with a
 *      scratch copy of the pacman keyring — VALIDSIG plus
 *      TRUST_FULLY/TRUST_ULTIMATE required, never auto-retrieved),
 *   4. stream-extract the usr//opt. payload into a content-addressed
 *      generation under the instance's var/, rejecting anything
 *      unsupported instead of pretending to install the package,
 *   5. write an input-pinned manifest, flip var/current atomically, and
 *      link the manager alias var/<literal-ask>.
 *
 * Explicit non-goals: no dependency recursion (dependencies are recorded
 * in the manifest), no package scriptlets or hooks, no system DB or
 * keyring mutation, no sudo, no activation/registration, no pruning.
 *
 * Manager layout (--root, default /opt/sidepkg-main):
 *   etc/sidepkg.json    {instancesRoot, exposureRoot, compfuzor}
 *   etc/packages.txt    CONFIG-assembled asks (one per line, # comments)
 *   var/<ask>           symlink to the canonical instance's var/
 *   var/.sidepkg/       builder scratch (GPG verification homes)
 *   var/sysext-<package>/ canonical child (default instancesRoot)
 * Exposure: exposureRoot/sysext-<package> links to the canonical child.
 *
 * Instance layout (canonical: instancesRoot/sysext-<package>):
 *   var/.sidepkg-owner.json                      ownership marker
 *   var/artifacts/                                verified artifact + .sig
 *   var/generations/<digest>/sysext-<package>/    unpacked extension tree
 *   var/manifests/<digest>.json                   pinned build manifest
 *   var/ansible/extra-vars-<digest>.json          recursive-render receipt
 *   var/current -> generations/<digest>/sysext-<package>
 *
 * Existing instances are entered only with ownership evidence: our
 * marker, prior manifests, a matching sysext.opt.pb companion receipt,
 * or the bare lock of our own crashed first attempt. Aliases are
 * validated before any rendering or staging and published before
 * var/current moves, so conflicts never leave a half-updated manager.
 *
 * Exit codes: 0 success or clear no-op, 1 failure, 2 usage.
 */

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";

export const FORMAT_VERSION = 1;

export const DEFAULT_MAX_TOTAL_BYTES: number = 8 * 1024 ** 3;
export const DEFAULT_MAX_ENTRIES: number = 262144;

const KEYRING_FILES = ["trustdb.gpg", "pubring.gpg", "pubring.kbx"] as const;
const GPG_PROBLEM_MARKERS = new Set([
  "BADSIG",
  "ERRSIG",
  "EXP_SIG",
  "EXPKEYSIG",
  "KEYEXPIRED",
  "REVKEY",
  "KEYREVOKED",
  "NO_PUBKEY",
  "NODATA",
  "SIGEXPIRED",
  "UNTRUSTED",
  "FAILURE",
  "MISSING_PASSPHRASE",
]);
const DIGEST_RE = /^[0-9a-f]{32}$/;
// eslint-disable-next-line no-control-regex -- rejecting control characters is the point of this pattern
const CONTROL_CHARS = /[\x00-\x1f\x7f]/;
const ASK_SEGMENT_RE = /^[A-Za-z0-9_+][A-Za-z0-9_.+@-]*$/;

export class SidepkgError extends Error {}
export class UsageError extends SidepkgError {}

// ------------------------------------------------------------------- types

export interface AskSpec {
  raw: string;
  repo?: string;
  name: string;
}

export interface ManagerConfig {
  instancesRoot?: string;
  exposureRoot?: string;
  compfuzor?: string;
}

export interface RepoServer {
  name: string;
  servers: string[];
}

export interface PacmanContext {
  confPath: string;
  dbPath: string;
  gpgDir: string;
  arch: string;
  repos: RepoServer[];
}

export interface ToolSet {
  python3: string;
  zstd: string;
  gpg: string;
  curl: string;
  pacmanConf: string;
}

export interface ResolvedPackage {
  repo: string;
  name: string;
  version: string;
  arch: string;
  base: string;
  filename: string;
  csize: number | null;
  isize: number | null;
  sha256: string | null;
  pgpsig: string | null;
  desc: string | null;
  licenses: string[];
  groups: string[];
  depends: string[];
  optdepends: string[];
  checkdepends: string[];
  provides: string[];
  conflicts: string[];
  replaces: string[];
  dbPath?: string;
}

export interface GpgStatusParse {
  goodsig: boolean;
  fingerprint?: string;
  sigTimestamp?: string;
  trust?: "fully" | "ultimate";
  problems: string[];
}

export interface GpgProof {
  fingerprint: string;
  sigTimestamp?: string;
  trust: "fully" | "ultimate";
  statuses: string[];
  keyringFiles: Record<string, string>;
}

export interface StagedFile {
  path: string;
  bytes: number;
  sha256: string;
  mode: number;
}

export interface ExtractOutcome {
  pkginfo: { single: Record<string, string>; multi: Record<string, string[]> } | null;
  metadataSeen: string[];
  installScriptlet: boolean;
  files: StagedFile[];
  fileCount: number;
  bytes: number;
  skippedCount: number;
  skippedSample: string[];
  licenses: string[];
}

export interface Fetcher {
  (url: string, dest: string): Promise<void>;
}

export interface AnsibleRunner {
  (o: {
    compfuzor: string;
    extraVarsFile: string;
    extraVars: Record<string, unknown>;
  }): Promise<void>;
}

export interface InstancePaths {
  instanceDir: string;
  varDir: string;
  extName: string;
  manifestsDir: string;
  currentPath: string;
  aliasPath: string;
  ansibleDir: string;
  generationsDir: (digest: string) => string;
  extDir: (digest: string) => string;
  manifestPath: (digest: string) => string;
}

export interface DigestInputs {
  formatVersion: number;
  pkg: {
    repo: string;
    name: string;
    version: string;
    arch: string;
    filename: string;
    csize: number | null;
    sha256: string | null;
    sigSha256: string;
  };
  policy: {
    include: string[];
    portableData: boolean;
    extensionRelease: string;
    maxTotalBytes: number;
    maxEntries: number;
  };
}

export interface Manifest {
  formatVersion: number;
  generatedAt: string;
  generation: {
    digest: string;
    extensionName: string;
    instanceDir: string;
    managerRoot: string;
  };
  ask: { literal: string };
  package: {
    repo: string;
    name: string;
    version: string;
    arch: string;
    base: string;
    filename: string;
    url: string;
    csize: number | null;
    isize: number | null;
    sha256: string | null;
    sigSha256: string;
    licenses: string[];
    groups: string[];
    depends: string[];
    optdepends: string[];
    checkdepends: string[];
    provides: string[];
    conflicts: string[];
    replaces: string[];
    installScriptletPresent: boolean;
    scriptletsExecuted: false;
    dependenciesInstalled: false;
  };
  verification: {
    gpg: {
      fingerprint: string;
      sigTimestamp?: string;
      trust: string;
      statuses: string[];
      keyringFiles: Record<string, string>;
    };
    dbSnapshot: { repo: string; path: string; sha256: string; mtime: string } | null;
  };
  tools: Record<string, string>;
  policy: DigestInputs["policy"] & {
    payloadRoots: string[];
    metadataExcluded: string[];
    extensionReleasePath: string;
  };
  staging: {
    extensionDir: string;
    files: StagedFile[];
    fileCount: number;
    bytes: number;
    skippedCount: number;
    skippedSample: string[];
    licenses: string[];
  };
  alias: { managerPath: string; target: string };
}

export interface AskOutcome {
  ask: string;
  status: "assembled" | "reused" | "failed";
  digest?: string;
  instanceDir?: string;
  extensionName?: string;
  error?: string;
}

export interface PlanAsk {
  ask: string;
  status: "resolved" | "error";
  error?: string;
  repo?: string;
  name?: string;
  version?: string;
  arch?: string;
  filename?: string;
  url?: string;
  csize?: number | null;
  isize?: number | null;
  sha256?: string | null;
  instanceDir?: string;
  exposurePath?: string;
  extensionName?: string;
  aliasPath?: string;
  currentDigest?: string | null;
  wouldReuse?: boolean;
}

export interface PlanOutput {
  formatVersion: number;
  root: string;
  instancesRoot: string;
  exposureRoot: string;
  compfuzor: string | null;
  pacman: {
    conf: string;
    dbPath: string;
    gpgDir: string;
    arch: string;
    repos: string[];
  };
  tools: Record<string, string>;
  include: string[];
  portableData: boolean;
  asks: PlanAsk[];
}

export interface AssembleResult {
  root: string;
  instancesRoot: string;
  plan: boolean;
  planOutput?: PlanOutput;
  outcomes: AskOutcome[];
}

export interface AssembleOptions {
  root: string;
  instancesRoot?: string;
  exposureRoot?: string;
  compfuzor?: string;
  configPath?: string;
  asks?: string[];
  include?: string[];
  portableData?: boolean;
  plan?: boolean;
  pacmanConf?: string;
  dbPath?: string;
  gpgDir?: string;
  osReleasePath?: string;
  maxTotalBytes?: number;
  maxEntries?: number;
  tools?: Partial<ToolSet>;
  now?: () => Date;
  log?: (line: string) => void;
  fetch?: Fetcher;
  runAnsible?: AnsibleRunner;
}

// ------------------------------------------------------------- pure pieces

export const usageText =
  (): string => `assemble-sysext — verified pacman packages as unpacked sysext instances

usage: assemble-sysext [--root DIR] [options] [PACKAGE | REPO/PACKAGE ...]

With no positional asks, reads the manager's CONFIG-assembled ask list
(default <root>/etc/packages.txt; one literal ask per line, blank lines
and # comments ignored). Positional asks override the config file.

options:
  --root DIR             sidepkg manager directory (default: the parent
                         of this script's bin/)
  --instances-root DIR   canonical instances root (default:
                          instancesRoot from <root>/etc/sidepkg.json, else <root>/var)
  --exposure-root DIR    exposure root (config exposureRoot, else /opt)
  --compfuzor DIR        compfuzor checkout containing sysext.opt.pb
                         (default: compfuzor from <root>/etc/sidepkg.json)
  --config PATH          ask list override (default <root>/etc/packages.txt)
  --plan                 resolve only; print a JSON plan, download and
                         render nothing
  --include GLOB         stage only payload members matching a glob
                         (repeatable; * and ? stay within one segment,
                         ** spans segments, a bare directory prefix
                         selects its subtree; licenses are always kept)
  --portable-data        write ID=_any extension-release matching instead
                         of the default host-pinned matching (host ID +
                         VERSION_ID/SYSEXT_LEVEL + ARCHITECTURE)
  --pacman-conf PATH     pacman.conf to read repositories from
                         (default /etc/pacman.conf)
  --db PATH              pacman DBPath override (skips pacman-conf lookup)
  --gpg-dir PATH         pacman GPGDir override (skips pacman-conf lookup)
  --os-release PATH      host os-release override for extension-release
  --max-total-bytes N    extraction payload cap in bytes (default 8 GiB)
  --max-entries N        extraction member-count cap (default 262144)
  -h, --help             this help

external tools: python3, zstd, gpg, curl, pacman-conf (unless --db and
--gpg-dir override it), and ansible-playbook (except --plan).

behavior:
  - Only exact package names or repository/package asks; repository
    order follows pacman.conf (first repository wins). Groups, virtual
    provides, and unknown names are rejected with specifics.
  - No dependency resolution: depends/optdepends are recorded in the
    manifest, never installed. Package scriptlets (.INSTALL) and
    pacman hooks never run; both facts are recorded.
  - Artifacts are checksum-verified against repository metadata and
    GPG-verified with a scratch copy of the pacman keyring; trust
    requires VALIDSIG plus TRUST_FULLY/TRUST_ULTIMATE. The system
    keyring and databases are only read, never written.
  - Payload staging keeps regular files and directories under usr/ and
    opt/ only. Other top-level roots (etc/, ...), symlinks, hardlinks,
    and special members fail loudly — this builder stages payloads, it
    does not install packages. Licenses under usr/share/licenses are
    always retained.
  - Each package maps to one canonical instance (instances root,
    directory sysext-<package>, no version). Re-pointing an existing
    instance at a different repository is an explicit collision error.
    Identical inputs reuse their content-addressed generation; prior
    generations are kept (no automatic pruning); the manager alias is
    published before var/current flips atomically, so conflicts never
    half-update anything; var/<literal ask> links to the instance's
    var/, and manager var/ holds nothing else but builder scratch
    under var/.sidepkg/.
  - Instances render through the real sysext.opt.pb via local
    ansible-playbook with an @file extra-vars receipt under the
    instance's var/ansible/. No sudo anywhere.

exit codes: 0 ok or clear no-op, 1 failure, 2 usage.`;

export const parseAsk = (raw: string): AskSpec => {
  const invalid = (): never => {
    throw new UsageError(
      `invalid package ask ${JSON.stringify(raw)} (expected an exact name or repository/package; no globs, groups, versions, or path tricks)`,
    );
  };
  if (typeof raw !== "string" || raw.length === 0 || raw !== raw.trim()) invalid();
  if (raw.includes("*") || raw.includes("?") || raw.includes("[")) invalid();
  const slash = raw.indexOf("/");
  if (slash === -1) {
    if (!ASK_SEGMENT_RE.test(raw)) invalid();
    return { raw, name: raw };
  }
  const repo = raw.slice(0, slash);
  const name = raw.slice(slash + 1);
  if (!ASK_SEGMENT_RE.test(repo) || !ASK_SEGMENT_RE.test(name)) invalid();
  if (name.includes("/")) invalid();
  return { raw, repo, name };
};

export const parsePackagesConfig = (text: string): string[] => {
  const asks: string[] = [];
  for (const line of text.split("\n")) {
    const ask = line.split("#")[0]!.trim();
    if (ask.length > 0) asks.push(ask);
  }
  return asks;
};

export const systemdArchName = (machine: string): string => {
  const table: Record<string, string> = {
    x86_64: "x86-64",
    amd64: "x86-64",
    i386: "x86",
    i486: "x86",
    i586: "x86",
    i686: "x86",
    aarch64: "arm64",
    arm64: "arm64",
    armv7l: "arm",
    armv6l: "arm",
    armv5tel: "arm",
    riscv64: "riscv64",
    loongarch64: "loong64",
  };
  const spelled = table[machine.toLowerCase()];
  if (!spelled) {
    throw new SidepkgError(
      `unknown host architecture ${machine}; cannot spell the systemd ARCHITECTURE= field for extension-release`,
    );
  }
  return spelled;
};

export const buildExtensionRelease = (
  osRelease: Record<string, string>,
  o: { portable?: boolean; machine?: string },
): string => {
  const machine = o.machine ?? os.machine();
  const lines: string[] = [];
  if (o.portable) {
    lines.push("ID=_any");
  } else {
    if (!osRelease["ID"]) {
      throw new SidepkgError(
        "host os-release has no ID=; cannot pin extension-release (pass --os-release)",
      );
    }
    lines.push(`ID=${osRelease["ID"]}`);
    if (osRelease["VERSION_ID"]) lines.push(`VERSION_ID=${osRelease["VERSION_ID"]}`);
    if (osRelease["SYSEXT_LEVEL"]) lines.push(`SYSEXT_LEVEL=${osRelease["SYSEXT_LEVEL"]}`);
  }
  lines.push(`ARCHITECTURE=${systemdArchName(machine)}`);
  return `${lines.join("\n")}\n`;
};

export const canonicalJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
};

export const generationDigest = (inputs: DigestInputs): string =>
  createHash("sha256").update(canonicalJson(inputs)).digest("hex").slice(0, 32);

export const sigSha256FromDb = (pkg: ResolvedPackage): string => {
  if (!pkg.pgpsig) {
    throw new SidepkgError(
      `repository metadata for ${pkg.repo}/${pkg.name} lacks %PGPSIG%; refusing (signed entries only)`,
    );
  }
  return createHash("sha256").update(Buffer.from(pkg.pgpsig, "base64")).digest("hex");
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Fail on unauthenticated repo-metadata long before any file write:
 * filenames reach cache paths, so they must be sane exact identities,
 * and checksum/size/signature evidence must be present and well-formed.
 */
export const validateResolved = (pkg: ResolvedPackage): void => {
  const label = `${pkg.repo}/${pkg.name}`;
  const clean = (value: string | null | undefined): boolean =>
    typeof value === "string" && value.length > 0 && !CONTROL_CHARS.test(value);
  if (!clean(pkg.version)) {
    throw new SidepkgError(`${label}: repository metadata has an invalid VERSION`);
  }
  if (!clean(pkg.arch)) {
    throw new SidepkgError(`${label}: repository metadata has an invalid ARCH`);
  }
  if (
    typeof pkg.filename !== "string" ||
    pkg.filename.length === 0 ||
    pkg.filename.length > 255 ||
    pkg.filename.startsWith(".") ||
    /[\\/]/.test(pkg.filename) ||
    !/^[\x21-\x7e]+$/.test(pkg.filename)
  ) {
    throw new SidepkgError(
      `${label}: repository metadata has an unsafe FILENAME ${JSON.stringify(pkg.filename)}; refusing`,
    );
  }
  const expected = new RegExp(
    `^${escapeRegExp(pkg.name)}-${escapeRegExp(pkg.version)}-${escapeRegExp(pkg.arch)}\\.pkg\\.tar\\.(zst|xz|gz)$`,
  );
  if (!expected.test(pkg.filename)) {
    throw new SidepkgError(
      `${label}: FILENAME ${pkg.filename} does not follow name-version-arch.pkg.tar.*; refusing`,
    );
  }
  if (typeof pkg.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(pkg.sha256)) {
    throw new SidepkgError(
      `${label}: repository metadata lacks a valid SHA256SUM; refusing (checksums required)`,
    );
  }
  if (
    pkg.csize == null ||
    !Number.isSafeInteger(pkg.csize) ||
    pkg.csize <= 0 ||
    pkg.csize > 2 ** 40
  ) {
    throw new SidepkgError(`${label}: repository metadata lacks a sensible CSIZE`);
  }
  if (!pkg.pgpsig) {
    throw new SidepkgError(
      `${label}: repository metadata lacks %PGPSIG%; refusing (signed entries only)`,
    );
  }
};

export const instancePaths = (
  instancesRoot: string,
  managerRoot: string,
  name: string,
  askRaw: string,
): InstancePaths => {
  const instanceDir = path.join(instancesRoot, `sysext-${name}`);
  const varDir = path.join(instanceDir, "var");
  return {
    instanceDir,
    varDir,
    extName: `sysext-${name}`,
    manifestsDir: path.join(varDir, "manifests"),
    currentPath: path.join(varDir, "current"),
    aliasPath: path.join(managerRoot, "var", ...askRaw.split("/")),
    ansibleDir: path.join(varDir, "ansible"),
    generationsDir: (digest: string) => path.join(varDir, "generations", digest),
    extDir: (digest: string) => path.join(varDir, "generations", digest, `sysext-${name}`),
    manifestPath: (digest: string) => path.join(varDir, "manifests", `${digest}.json`),
  };
};

// ------------------------------------------------------------ small helpers

const helperPath = (): string =>
  path.join(path.dirname(fileURLToPath(import.meta.url)), "package.py");

const defaultRoot = (): string => path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const tail = (text: string, max = 3000): string => {
  const clean = text.trim();
  return clean.length <= max ? clean : `${clean.slice(clean.length - max)}\n[...]`;
};

export const sha256File = async (file: string): Promise<string> => {
  const digest = createHash("sha256");
  const stream = fs.createReadStream(file);
  try {
    for await (const chunk of stream) digest.update(chunk);
  } finally {
    stream.destroy();
  }
  return digest.digest("hex");
};

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

const run = (
  file: string,
  args: string[],
  o: { cwd?: string; env?: NodeJS.ProcessEnv } = {},
): Promise<RunResult> =>
  new Promise<RunResult>((resolve, reject) => {
    const child = spawn(file, args, {
      cwd: o.cwd,
      env: o.env ?? process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      if (stdout.length < 16 * 1024 * 1024) stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (stderr.length < 16 * 1024 * 1024) stderr += chunk.toString();
    });
    child.on("error", (err: Error) => reject(err));
    child.on("close", (code: number | null) => resolve({ code: code ?? -1, stdout, stderr }));
  });

const mustRun = async (
  file: string,
  args: string[],
  o: { cwd?: string; env?: NodeJS.ProcessEnv; label?: string } = {},
): Promise<string> => {
  const res = await run(file, args, o);
  if (res.code !== 0) {
    throw new SidepkgError(
      `${o.label ?? file} failed (exit ${res.code})\n${tail(res.stderr || res.stdout)}`,
    );
  }
  return res.stdout;
};

const writeAtomic = async (dest: string, content: string): Promise<void> => {
  const tmp = `${dest}.tmp-${process.pid}`;
  await fsp.writeFile(tmp, content);
  await fsp.rename(tmp, dest);
};

const firstLine = (text: string): string => text.split("\n", 1)[0] ?? "";

// --------------------------------------------------------- pacman plumbing

export const loadManagerConfig = async (root: string): Promise<ManagerConfig> => {
  const file = path.join(root, "etc", "sidepkg.json");
  let text: string;
  try {
    text = await fsp.readFile(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw e;
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new SidepkgError(`invalid JSON in ${file}`);
  }
  const config: ManagerConfig = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (key === "instancesRoot" || key === "exposureRoot" || key === "compfuzor") {
      if (typeof value !== "string" || value.length === 0) {
        throw new SidepkgError(`${file}: "${key}" must be a non-empty string`);
      }
      config[key] = value;
    } else {
      process.stderr.write(`assemble-sysext: warning: ignoring unknown key "${key}" in ${file}\n`);
    }
  }
  return config;
};

export const queryPacmanContext = async (o: {
  tools: ToolSet;
  pacmanConf?: string;
  dbPath?: string;
  gpgDir?: string;
}): Promise<PacmanContext> => {
  const confPath = o.pacmanConf ?? "/etc/pacman.conf";
  let { dbPath, gpgDir } = o;
  if (!dbPath || !gpgDir) {
    const confArgs = confPath === "/etc/pacman.conf" ? [] : ["--config", confPath];
    // One directive per invocation: multiple directives print labeled
    // lines ("DBPath = /..."), a single one prints the bare value.
    const queryDirective = async (directive: string): Promise<string> => {
      const out = await run(o.tools.pacmanConf, [...confArgs, directive]);
      if (out.code !== 0) {
        throw new SidepkgError(
          `cannot read pacman ${directive} via ${o.tools.pacmanConf} (pass --db and --gpg-dir to override)\n${tail(out.stderr || out.stdout)}`,
        );
      }
      const line = (out.stdout.trim().split("\n").pop() ?? "").trim();
      const value = line.replace(new RegExp(`^${directive}\\s*=\\s*`), "").trim();
      if (!value) {
        throw new SidepkgError(
          `unexpected ${o.tools.pacmanConf} ${directive} output; pass --db and --gpg-dir to override`,
        );
      }
      return value;
    };
    dbPath = dbPath ?? (await queryDirective("DBPath"));
    gpgDir = gpgDir ?? (await queryDirective("GPGDir"));
  }
  const helper = JSON.parse(
    await mustRun(o.tools.python3, [helperPath(), "context", "--config", confPath], {
      label: "package.py context",
    }),
  ) as { arch: string; repos: RepoServer[] };
  if (!Array.isArray(helper.repos) || helper.repos.length === 0) {
    throw new SidepkgError(`no repositories configured in ${confPath}`);
  }
  return { confPath, dbPath: dbPath!, gpgDir: gpgDir!, arch: helper.arch, repos: helper.repos };
};

export interface Resolution {
  ok: Map<string, ResolvedPackage>;
  errors: Map<string, string>;
}

export const resolveAsks = async (
  ctx: PacmanContext,
  tools: ToolSet,
  asks: AskSpec[],
): Promise<Resolution> => {
  const repoNames = new Set(ctx.repos.map((r) => r.name));
  for (const ask of asks) {
    if (ask.repo && !repoNames.has(ask.repo)) {
      throw new SidepkgError(
        `ask ${ask.raw}: repository "${ask.repo}" is not configured in ${ctx.confPath} (have: ${[...repoNames].join(", ")})`,
      );
    }
  }
  const dbArgs: string[] = [];
  for (const repo of ctx.repos) {
    dbArgs.push("--db", `${repo.name}=${path.join(ctx.dbPath, "sync", `${repo.name}.db`)}`);
  }
  const askArgs: string[] = [];
  for (const ask of asks) askArgs.push("--ask", ask.raw);
  const parsed = JSON.parse(
    await mustRun(tools.python3, [helperPath(), "resolve", ...dbArgs, ...askArgs], {
      label: "package.py resolve",
    }),
  ) as {
    resolved: Record<string, ResolvedPackage>;
    groupMatches: Record<string, Array<{ repo: string; member: string; version: string }>>;
    providerMatches: Record<string, Array<{ repo: string; pkg: string; version: string }>>;
    elsewhere: Record<string, string[]>;
    missing: string[];
  };

  const ok = new Map<string, ResolvedPackage>();
  const errors = new Map<string, string>();
  for (const ask of asks) {
    const groups = parsed.groupMatches?.[ask.name] ?? [];
    if (groups.length > 0) {
      const members = groups.map((g) => `${g.repo}/${g.member}`).join(", ");
      errors.set(
        ask.raw,
        `"${ask.name}" matches a package group (members: ${members}); ask for exact member packages instead`,
      );
      continue;
    }
    const hit = parsed.resolved?.[ask.raw];
    if (!hit) {
      const providers = parsed.providerMatches?.[ask.name] ?? [];
      if (providers.length > 0) {
        const list = providers.map((p) => `${p.repo}/${p.pkg}`).join(", ");
        errors.set(
          ask.raw,
          `"${ask.name}" is a virtual provide of: ${list}; ask for a real package name`,
        );
        continue;
      }
      const elsewhere = parsed.elsewhere?.[ask.raw] ?? [];
      if (elsewhere.length > 0) {
        errors.set(
          ask.raw,
          `not in repository ${ask.repo}, but present in: ${elsewhere.join(", ")}`,
        );
        continue;
      }
      errors.set(ask.raw, "not found in any configured repository database");
      continue;
    }
    if (!hit.filename || !hit.version) {
      errors.set(
        ask.raw,
        `repository entry for ${ask.repo}/${ask.name} lacks filename/version metadata`,
      );
      continue;
    }
    ok.set(ask.raw, { ...hit, dbPath: path.join(ctx.dbPath, "sync", `${hit.repo}.db`) });
  }
  return { ok, errors };
};

export const artifactUrl = (ctx: PacmanContext, pkg: ResolvedPackage): string => {
  const repo = ctx.repos.find((r) => r.name === pkg.repo);
  if (!repo || repo.servers.length === 0) {
    throw new SidepkgError(`no server configured for repository ${pkg.repo} in ${ctx.confPath}`);
  }
  const base = repo.servers[0]!.replaceAll("$repo", pkg.repo)
    .replaceAll("$arch", ctx.arch)
    .replace(/\/+$/, "");
  return `${base}/${pkg.filename}`;
};

// ------------------------------------------------------------------ gpg

export const parseGpgStatuses = (lines: string[]): GpgStatusParse => {
  const out: GpgStatusParse = { goodsig: false, problems: [] };
  for (const line of lines) {
    const match = /^\[GNUPG:\]\s+(\S+)(?:\s+(.*))?$/.exec(line);
    if (!match) continue;
    const marker = match[1]!;
    const rest = (match[2] ?? "")
      .trim()
      .split(/\s+/)
      .filter((t) => t.length > 0);
    if (marker === "GOODSIG") out.goodsig = true;
    else if (marker === "VALIDSIG") {
      out.fingerprint = rest[0];
      out.sigTimestamp = rest[1];
    } else if (marker === "TRUST_FULLY") out.trust = "fully";
    else if (marker === "TRUST_ULTIMATE") out.trust = "ultimate";
    else if (GPG_PROBLEM_MARKERS.has(marker)) out.problems.push(marker);
  }
  return out;
};

export const gpgVerify = async (o: {
  tools: ToolSet;
  gpgDir: string;
  scratchDir: string;
  artifact: string;
  sig: string;
}): Promise<GpgProof> => {
  await fsp.mkdir(o.scratchDir, { recursive: true, mode: 0o700 });
  const keyringFiles: Record<string, string> = {};
  let havePubring = false;
  for (const name of KEYRING_FILES) {
    const src = path.join(o.gpgDir, name);
    try {
      keyringFiles[name] = await sha256File(src);
      await fsp.copyFile(src, path.join(o.scratchDir, name));
      havePubring = havePubring || name.startsWith("pubring");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
  if (!havePubring) {
    throw new SidepkgError(`no public keyring (pubring.gpg or pubring.kbx) in ${o.gpgDir}`);
  }
  const res = await run(o.tools.gpg, [
    "--homedir",
    o.scratchDir,
    "--no-options",
    "--batch",
    "--no-auto-key-retrieve",
    "--no-auto-check-trustdb",
    "--status-fd",
    "1",
    "--verify",
    o.sig,
    o.artifact,
  ]);
  const statuses = res.stdout
    .split(/\r?\n/)
    .filter((l) => l.includes("[GNUPG:]"))
    .map((l) => l.slice(Math.max(l.indexOf("[GNUPG:]"), 0)).trim());
  const parsed = parseGpgStatuses(statuses);
  if (
    res.code !== 0 ||
    !parsed.goodsig ||
    !parsed.fingerprint ||
    parsed.problems.length > 0 ||
    (parsed.trust !== "fully" && parsed.trust !== "ultimate")
  ) {
    throw new SidepkgError(
      `signature not trusted for ${path.basename(o.artifact)} (gpg exit ${res.code}; ` +
        `goodsig=${parsed.goodsig} fingerprint=${parsed.fingerprint ?? "none"} ` +
        `trust=${parsed.trust ?? "none"}${parsed.problems.length > 0 ? ` problems=${parsed.problems.join(",")}` : ""})` +
        (res.stderr.trim() ? `\n${tail(res.stderr)}` : ""),
    );
  }
  return {
    fingerprint: parsed.fingerprint,
    sigTimestamp: parsed.sigTimestamp,
    trust: parsed.trust!,
    statuses,
    keyringFiles,
  };
};

// ------------------------------------------------------- downloads / cache

export const curlFetcher = (tools: ToolSet): Fetcher => {
  return async (url, dest) => {
    await mustRun(
      tools.curl,
      ["--fail", "--location", "--silent", "--show-error", "--output", dest, "--", url],
      { label: `curl ${url}` },
    );
  };
};

export const ensureArtifact = async (o: {
  url: string;
  dest: string;
  size: number | null;
  sha256: string | null;
  fetch: Fetcher;
  label: string;
}): Promise<"downloaded" | "cached"> => {
  const verify = async (file: string): Promise<void> => {
    if (o.size != null) {
      const st = await fsp.stat(file);
      if (st.size !== o.size) {
        throw new SidepkgError(
          `${file}: size ${st.size} does not match repository metadata (${o.size})`,
        );
      }
    }
    if (o.sha256) {
      const digest = await sha256File(file);
      if (digest !== o.sha256) {
        throw new SidepkgError(
          `${file}: sha256 ${digest} does not match repository metadata (${o.sha256})`,
        );
      }
    }
  };
  if (fs.existsSync(o.dest)) {
    await verify(o.dest);
    return "cached";
  }
  const tmp = `${o.dest}.part-${process.pid}`;
  await fsp.rm(tmp, { force: true });
  try {
    await o.fetch(o.url, tmp);
    await verify(tmp);
    await fsp.rename(tmp, o.dest);
  } finally {
    await fsp.rm(tmp, { force: true });
  }
  return "downloaded";
};

// ------------------------------------------------------- instance plumbing

export interface OwnerRecord {
  formatVersion: number;
  package: { name: string; repo: string };
  managerRoot: string;
  createdAt?: string;
}

export type OwnershipStatus = "absent" | "own" | "adopt";

export const ownerMarkerPath = (varDir: string): string => path.join(varDir, ".sidepkg-owner.json");

const readOwnerMarker = async (varDir: string): Promise<OwnerRecord | null> => {
  try {
    const parsed = JSON.parse(await fsp.readFile(ownerMarkerPath(varDir), "utf8"));
    const record = parsed as OwnerRecord;
    if (
      typeof record?.package?.name === "string" &&
      typeof record?.package?.repo === "string" &&
      typeof record?.managerRoot === "string"
    ) {
      return record;
    }
    return null;
  } catch {
    return null;
  }
};

const readCompanionReceipt = async (
  instanceDir: string,
): Promise<{ package: string; instance: string; manager: string } | null> => {
  try {
    const parsed = JSON.parse(
      await fsp.readFile(path.join(instanceDir, "etc", "package.json"), "utf8"),
    );
    if (
      typeof parsed?.package === "string" &&
      typeof parsed?.instance === "string" &&
      typeof parsed?.manager === "string"
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
};

const verifyManagerRoot = (instanceDir: string, recorded: string, managerRoot: string): void => {
  if (recorded !== managerRoot) {
    throw new SidepkgError(
      `instance ${instanceDir} belongs to manager ${recorded}, not ${managerRoot}; refusing (moving an instance between managers is a deliberate decision)`,
    );
  }
};

/**
 * Verify recorded package identity (name/repo/arch) against an ask.
 * Used for owner markers and manifests alike.
 */
const verifyPackageIdentity = async (
  manifestsDir: string,
  resolved: ResolvedPackage,
): Promise<void> => {
  const entries = await fsp.readdir(manifestsDir);
  const jsonEntries = entries.filter((e) => e.endsWith(".json"));
  if (jsonEntries.length === 0) {
    throw new SidepkgError(`instance has an empty manifests directory: ${manifestsDir}; refusing`);
  }
  for (const entry of jsonEntries) {
    let manifest: { package?: { name?: string; repo?: string; arch?: string } };
    try {
      manifest = JSON.parse(await fsp.readFile(path.join(manifestsDir, entry), "utf8"));
    } catch {
      throw new SidepkgError(`cannot parse manifest ${entry} in ${manifestsDir}; refusing`);
    }
    const pkg = manifest.package;
    if (!pkg || typeof pkg.name !== "string") {
      throw new SidepkgError(
        `manifest ${entry} in ${manifestsDir} lacks package identity; refusing`,
      );
    }
    if (pkg.name !== resolved.name) {
      throw new SidepkgError(
        `instance manifests record package "${pkg.name}", but this ask resolved to "${resolved.name}"; refusing`,
      );
    }
    if (pkg.repo !== resolved.repo) {
      throw new SidepkgError(
        `this instance is pinned to repository ${pkg.repo}, but the ask resolved from ${resolved.repo}; ` +
          `re-homing a package across repositories is a deliberate decision — remove the old instance explicitly`,
      );
    }
    if (pkg.arch && pkg.arch !== resolved.arch) {
      throw new SidepkgError(
        `this instance holds ${pkg.name} arch=${pkg.arch}, but the ask resolved arch=${resolved.arch}; refusing`,
      );
    }
  }
};

/**
 * Decide whether an existing instance directory is provably ours.
 *
 * Ownership evidence, in order: our persisted owner marker, prior
 * manifests, a matching companion render receipt (etc/package.json
 * written by sysext.opt.pb for a pristine instance), or the bare lock
 * of our own crashed first attempt. Anything else — including empty or
 * arbitrary directories — is foreign and never taken over.
 */
export const verifyOwnership = async (
  instanceDir: string,
  managerRoot: string,
  resolved: ResolvedPackage,
): Promise<OwnershipStatus> => {
  const st = await fsp.lstat(instanceDir).catch(() => null);
  if (!st) return "absent";
  if (st.isSymbolicLink()) {
    throw new SidepkgError(`instance path is a symlink: ${instanceDir}; refusing`);
  }
  if (!st.isDirectory()) {
    throw new SidepkgError(`instance path exists and is not a directory: ${instanceDir}`);
  }
  const varDir = path.join(instanceDir, "var");
  const varSt = await fsp.lstat(varDir).catch(() => null);
  if (varSt?.isSymbolicLink()) {
    throw new SidepkgError(`instance var is a symlink: ${varDir}; refusing`);
  }
  const marker = await readOwnerMarker(varDir);
  if (marker) {
    if (marker.package.name !== resolved.name || marker.package.repo !== resolved.repo) {
      throw new SidepkgError(
        `instance ${instanceDir} is owned by ${marker.package.repo}/${marker.package.name}, but the ask resolved ${resolved.repo}/${resolved.name}; ` +
          `re-homing is a deliberate decision — remove the old instance explicitly`,
      );
    }
    verifyManagerRoot(instanceDir, marker.managerRoot, managerRoot);
    return "own";
  }
  const manifestsDir = path.join(varDir, "manifests");
  if (await fsp.stat(manifestsDir).catch(() => null)) {
    await verifyPackageIdentity(manifestsDir, resolved);
    return "own";
  }
  const companion = await readCompanionReceipt(instanceDir);
  if (companion) {
    if (
      companion.package !== `${resolved.repo}/${resolved.name}` ||
      companion.instance !== resolved.name
    ) {
      throw new SidepkgError(
        `instance ${instanceDir} etc/package.json records package "${companion.package}" (instance "${companion.instance}"), not ${resolved.repo}/${resolved.name}; refusing to re-home`,
      );
    }
    verifyManagerRoot(instanceDir, companion.manager, managerRoot);
    return "adopt";
  }
  if (varSt?.isDirectory()) {
    const entries = await fsp.readdir(varDir).catch(() => [] as string[]);
    if (entries.length > 0 && entries.every((entry) => entry === ".lock")) {
      // Only our own crashed first attempt leaves a bare lock.
      return "adopt";
    }
  }
  throw new SidepkgError(
    `instance directory exists without sidepkg ownership evidence (${instanceDir}); refusing to take over a foreign directory`,
  );
};

export const writeOwnerMarker = async (
  varDir: string,
  managerRoot: string,
  resolved: ResolvedPackage,
  now: () => Date,
): Promise<void> => {
  const file = ownerMarkerPath(varDir);
  const record: OwnerRecord = {
    formatVersion: FORMAT_VERSION,
    package: { name: resolved.name, repo: resolved.repo },
    managerRoot,
    createdAt: now().toISOString(),
  };
  try {
    await fsp.writeFile(file, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    const existing = await readOwnerMarker(varDir);
    if (
      !existing ||
      existing.package.name !== resolved.name ||
      existing.package.repo !== resolved.repo ||
      existing.managerRoot !== managerRoot
    ) {
      throw new SidepkgError(
        `instance ownership marker ${file} belongs to another package/manager; refusing`,
      );
    }
  }
};

export type LockRelease = () => Promise<void>;

export const acquireInstanceLock = async (
  varDir: string,
  label: string,
  now: () => Date,
): Promise<LockRelease> => {
  const lockPath = path.join(varDir, ".lock");
  try {
    await fsp.mkdir(lockPath);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") {
      const info = await fsp
        .readFile(path.join(lockPath, "info.json"), "utf8")
        .catch(() => "(no lock info)");
      throw new SidepkgError(
        `${label} another assembly holds the instance lock:\n  ${lockPath}\n${info.trim()}\n` +
          `If no assemble-sysext is running, recover manually: rm -rf ${lockPath}`,
      );
    }
    throw e;
  }
  await fsp.writeFile(
    path.join(lockPath, "info.json"),
    `${JSON.stringify({ pid: process.pid, startedAt: now().toISOString(), label }, null, 2)}\n`,
  );
  let released = false;
  return async () => {
    if (released) return;
    released = true;
    await fsp.rm(path.join(lockPath, "info.json"), { force: true });
    await fsp.rmdir(lockPath).catch(() => undefined);
  };
};

export const ensureAlias = async (
  managerRoot: string,
  ask: AskSpec,
  instanceVarDir: string,
  opts: { preflight?: boolean } = {},
): Promise<"created" | "ok"> => {
  const segments = ask.raw.split("/");
  let cursor = path.join(managerRoot, "var");
  for (const segment of segments.slice(0, -1)) {
    cursor = path.join(cursor, segment);
    const st = await fsp.lstat(cursor).catch(() => null);
    if (st) {
      if (st.isSymbolicLink() || !st.isDirectory()) {
        throw new SidepkgError(
          `alias parent ${cursor} is not a real directory (a package/repo name collision); refusing`,
        );
      }
      if (
        (await fsp.lstat(path.join(cursor, "var", ".sidepkg-owner.json")).catch(() => null)) ||
        (await fsp.lstat(path.join(cursor, "etc", "package.json")).catch(() => null))
      ) {
        throw new SidepkgError(`alias parent ${cursor} is a canonical child; refusing`);
      }
    } else if (!opts.preflight) {
      await fsp.mkdir(cursor);
    }
  }
  const aliasPath = path.join(cursor, segments[segments.length - 1]!);
  const target = path.relative(path.dirname(aliasPath), instanceVarDir);
  const st = await fsp.lstat(aliasPath).catch(() => null);
  if (!st) {
    if (opts.preflight) return "ok";
    await fsp.symlink(target, aliasPath);
    return "created";
  }
  if (st.isSymbolicLink()) {
    const existing = await fsp.readlink(aliasPath);
    if (path.resolve(path.dirname(aliasPath), existing) === path.resolve(instanceVarDir)) {
      return "ok";
    }
    throw new SidepkgError(
      `alias ${aliasPath} -> ${existing} does not point at ${instanceVarDir}; refusing to retarget`,
    );
  }
  throw new SidepkgError(
    `alias path ${aliasPath} already exists and is not a symlink (repo/package name clash); refusing`,
  );
};

// Never replace a foreign exposure, including a real directory from the old layout.
export const ensureExposure = async (
  exposurePath: string,
  instanceDir: string,
  preflight = false,
): Promise<void> => {
  if (exposurePath === instanceDir) return;
  const st = await fsp.lstat(exposurePath).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return null;
    throw e;
  });
  if (st) {
    if (st.isSymbolicLink()) {
      const target = await fsp.readlink(exposurePath);
      if (path.resolve(path.dirname(exposurePath), target) === instanceDir) return;
    }
    throw new SidepkgError(
      `exposure path collision at ${exposurePath}; refusing to replace existing entry`,
    );
  }
  if (!preflight)
    await fsp.symlink(path.relative(path.dirname(exposurePath), instanceDir), exposurePath);
};

export const swapCurrent = async (
  varDir: string,
  extDir: string,
): Promise<"created" | "swapped" | "ok"> => {
  const link = path.join(varDir, "current");
  const target = path.relative(varDir, extDir);
  const st = await fsp.lstat(link).catch(() => null);
  if (st?.isSymbolicLink()) {
    const existing = await fsp.readlink(link);
    if (path.resolve(varDir, existing) === path.resolve(extDir)) return "ok";
  } else if (st) {
    throw new SidepkgError(`var/current exists and is not a symlink: ${link}; refusing`);
  }
  const tmp = path.join(varDir, `.current.tmp-${process.pid}`);
  await fsp.rm(tmp, { force: true });
  await fsp.symlink(target, tmp);
  await fsp.rename(tmp, link);
  return st ? "swapped" : "created";
};

export const readCurrentDigest = async (varDir: string): Promise<string | null> => {
  const link = await fsp.readlink(path.join(varDir, "current")).catch(() => null);
  if (typeof link !== "string") return null;
  const rel = path.relative(varDir, path.resolve(varDir, link)).split(path.sep);
  if (rel.length === 3 && rel[0] === "generations" && DIGEST_RE.test(rel[1]!)) {
    return rel[1]!;
  }
  return null;
};

export const writeExtensionReleaseFile = async (
  extDir: string,
  extName: string,
  content: string,
): Promise<string> => {
  const dir = path.join(extDir, "usr", "lib", "extension-release.d");
  await fsp.mkdir(dir, { recursive: true });
  const file = path.join(dir, `extension-release.${extName}`);
  await fsp.writeFile(file, content, { flag: "wx" });
  return path.relative(extDir, file);
};

export const runExtract = async (o: {
  tools: ToolSet;
  packagePath: string;
  dest: string;
  expect: { name: string; version: string; arch: string };
  include: string[];
  maxTotalBytes: number;
  maxEntries: number;
}): Promise<ExtractOutcome> => {
  const args = [
    helperPath(),
    "extract",
    "--package",
    o.packagePath,
    "--dest",
    o.dest,
    "--expect-name",
    o.expect.name,
    "--expect-version",
    o.expect.version,
    "--expect-arch",
    o.expect.arch,
    "--max-entries",
    String(o.maxEntries),
    "--max-total-bytes",
    String(o.maxTotalBytes),
    ...o.include.flatMap((glob) => ["--include", glob]),
  ];
  const res = await run(o.tools.python3, args);
  if (res.code !== 0) {
    let detail = "";
    try {
      detail = (JSON.parse(res.stdout) as { error?: string }).error ?? "";
    } catch {
      detail = "";
    }
    throw new SidepkgError(
      `staging ${path.basename(o.packagePath)} failed${detail ? `: ${detail}` : ""}` +
        (res.stderr.trim() ? `\n${tail(res.stderr)}` : ""),
    );
  }
  return JSON.parse(res.stdout) as ExtractOutcome;
};

export const realRunAnsible = (log: (line: string) => void): AnsibleRunner => {
  return async (o) => {
    const playbook = path.join(o.compfuzor, "sysext.opt.pb");
    if (!fs.existsSync(playbook)) {
      throw new SidepkgError(
        `sysext playbook not found: ${playbook} (is --compfuzor a compfuzor checkout?)`,
      );
    }
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      ANSIBLE_CONFIG: path.join(o.compfuzor, "ansible.cfg"),
      PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ""}`,
    };
    // -e @file (not inline JSON): the Deck's /usr/local/bin wrapper for
    // ansible-playbook re-splits unquoted arguments, so the receipt file
    // doubles as the safe transport.
    const res = await run(
      "ansible-playbook",
      ["-i", "localhost,", "-c", "local", playbook, "-e", `@${o.extraVarsFile}`],
      { cwd: o.compfuzor, env },
    );
    if (res.code !== 0) {
      throw new SidepkgError(
        `ansible-playbook ${path.relative(o.compfuzor, playbook)} failed (exit ${res.code})\n${tail(res.stdout + res.stderr, 6000)}`,
      );
    }
    log(
      `ansible rendered ${path.relative(o.compfuzor, playbook)} for INSTANCE=${String(o.extraVars["INSTANCE"])}`,
    );
  };
};

const toolVersions = async (
  tools: ToolSet,
  needs: { gpg: boolean; curl: boolean; pacmanConf: boolean; ansible: boolean },
): Promise<Record<string, string>> => {
  const wanted: Array<[string, string, boolean]> = [
    ["python3", tools.python3, true],
    ["zstd", tools.zstd, true],
    ["gpg", tools.gpg, needs.gpg],
    ["curl", tools.curl, needs.curl],
    ["pacman-conf", tools.pacmanConf, needs.pacmanConf],
    ["ansible-playbook", "ansible-playbook", needs.ansible],
  ];
  const versions: Record<string, string> = { node: process.version };
  const missing: string[] = [];
  for (const [label, bin, needed] of wanted) {
    if (!needed) continue;
    try {
      const out = await run(bin, ["--version"]);
      if (out.code !== 0) {
        missing.push(`${label} (${bin})`);
        continue;
      }
      versions[label] = firstLine(out.stdout || out.stderr).trim();
    } catch {
      missing.push(`${label} (${bin})`);
    }
  }
  if (missing.length > 0) {
    throw new SidepkgError(
      `required tools missing or failing: ${missing.join(", ")}` +
        `\ninstall them on the assembly host or override via configuration`,
    );
  }
  return versions;
};

const readOsReleaseFile = async (file: string): Promise<Record<string, string>> => {
  const text = await fsp.readFile(file, "utf8");
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
};

export const loadOsRelease = async (override?: string): Promise<Record<string, string>> => {
  const candidates = override ? [override] : ["/etc/os-release", "/usr/lib/os-release"];
  for (const candidate of candidates) {
    try {
      return await readOsReleaseFile(candidate);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
  }
  throw new SidepkgError(`no os-release found (tried ${candidates.join(", ")}); pass --os-release`);
};

// ------------------------------------------------------------- orchestrator

interface AssembleInternals {
  ask: AskSpec;
  hit: ResolvedPackage;
  ctx: PacmanContext;
  tools: ToolSet;
  root: string;
  instancesRoot: string;
  exposureRoot: string;
  compfuzor: string | undefined;
  include: string[];
  portableData: boolean;
  maxTotalBytes: number;
  maxEntries: number;
  osRelease: Record<string, string>;
  versions: Record<string, string>;
  fetch: Fetcher;
  runAnsible: AnsibleRunner;
  log: (line: string) => void;
  now: () => Date;
}

const assembleOne = async (o: AssembleInternals): Promise<AskOutcome> => {
  validateResolved(o.hit);
  const label = `[${o.ask.raw}]`;
  const paths = instancePaths(o.instancesRoot, o.root, o.hit.name, o.ask.raw);
  const exposurePath = path.join(o.exposureRoot, paths.extName);
  o.log(
    `${label} resolved ${o.hit.repo}/${o.hit.name} ${o.hit.version} (${o.hit.arch})` +
      (o.hit.depends.length > 0
        ? `; depends (recorded, not installed): ${o.hit.depends.join(", ")}`
        : ""),
  );

  // Alias conflicts must surface before anything is rendered, staged,
  // or swapped — never after var/current already moved.
  await ensureAlias(o.root, o.ask, paths.varDir, { preflight: true });
  await ensureExposure(exposurePath, paths.instanceDir, true);
  // Ownership must be provable before we create anything inside the
  // instance; the marker persists before any other work happens.
  const ownership = await verifyOwnership(paths.instanceDir, o.root, o.hit);
  await fsp.mkdir(paths.varDir, { recursive: true });
  if (ownership !== "own") {
    await writeOwnerMarker(paths.varDir, o.root, o.hit, o.now);
  }
  const releaseLock = await acquireInstanceLock(paths.varDir, label, o.now);
  try {
    // Under the lock: a concurrent writer may have finished a fresh
    // instance while we waited; adopt it only if it agrees with us.
    const ownedNow = await verifyOwnership(paths.instanceDir, o.root, o.hit);
    if (ownedNow !== "own") {
      await writeOwnerMarker(paths.varDir, o.root, o.hit, o.now);
    }

    const extensionRelease = buildExtensionRelease(o.osRelease, { portable: o.portableData });
    const sigSha256 = sigSha256FromDb(o.hit);
    const digest = generationDigest({
      formatVersion: FORMAT_VERSION,
      pkg: {
        repo: o.hit.repo,
        name: o.hit.name,
        version: o.hit.version,
        arch: o.hit.arch,
        filename: o.hit.filename,
        csize: o.hit.csize,
        sha256: o.hit.sha256,
        sigSha256,
      },
      policy: {
        include: o.include,
        portableData: o.portableData,
        extensionRelease,
        maxTotalBytes: o.maxTotalBytes,
        maxEntries: o.maxEntries,
      },
    });
    if (!DIGEST_RE.test(digest)) throw new SidepkgError("internal: digest malformed");
    const genDir = paths.generationsDir(digest);
    const extDir = paths.extDir(digest);
    const completeMarker = path.join(genDir, ".complete");

    if (!o.compfuzor) {
      throw new UsageError(
        `${label} no compfuzor checkout configured; set "compfuzor" in ${path.join(o.root, "etc", "sidepkg.json")} or pass --compfuzor`,
      );
    }
    await fsp.mkdir(paths.ansibleDir, { recursive: true });
    const extraVars: Record<string, unknown> = {
      INSTANCE: o.hit.name,
      SIDEPKG_MANAGER_DIR: o.root,
      SIDEPKG_PACKAGE: `${o.hit.repo}/${o.hit.name}`,
      DIR: paths.instanceDir,
      SIDEPKG_EXPOSURE_BYPASS: true,
      BECOME: false,
      PKGS_BYPASS: true,
      APT_BYPASS: true,
      SYSTEMD_THUNK_BYPASS: true,
      LINKS_BYPASS: true,
      GLOBAL_BINS_BYPASS: true,
      SIDEPKG_VERSION: o.hit.version,
      SIDEPKG_ARCH: o.hit.arch,
      SIDEPKG_GENERATION: digest,
      SIDEPKG_EXTENSION: paths.extName,
      SIDEPKG_STAGED: extDir,
      SIDEPKG_MANIFEST: paths.manifestPath(digest),
    };
    const extraVarsFile = path.join(paths.ansibleDir, `extra-vars-${digest}.json`);
    await writeAtomic(extraVarsFile, `${JSON.stringify(extraVars, null, 2)}\n`);
    o.log(
      `${label} rendering instance via sysext.opt.pb (extra-vars: ${path.relative(o.root, extraVarsFile)})`,
    );
    await o.runAnsible({ compfuzor: o.compfuzor, extraVarsFile, extraVars });

    let outcome: "assembled" | "reused";
    let staged: ExtractOutcome | null = null;
    let proof: GpgProof | null = null;
    let url = "";
    const complete = await fsp
      .readFile(completeMarker, "utf8")
      .then((text) => (JSON.parse(text) as { digest?: string }).digest === digest)
      .catch(() => false);
    if (complete && fs.existsSync(paths.manifestPath(digest))) {
      outcome = "reused";
      o.log(`${label} generation ${digest} already complete — reusing`);
    } else {
      if (fs.existsSync(genDir)) {
        if (!genDir.startsWith(path.join(paths.varDir, "generations"))) {
          throw new SidepkgError("internal: generation path escaped generations/");
        }
        o.log(`${label} discarding incomplete generation ${digest}`);
        await fsp.rm(genDir, { recursive: true, force: true });
      }

      const artifactsDir = path.join(paths.varDir, "artifacts");
      await fsp.mkdir(artifactsDir, { recursive: true });
      url = artifactUrl(o.ctx, o.hit);
      const artifact = path.join(artifactsDir, o.hit.filename);
      const sig = `${artifact}.sig`;
      const artifactState = await ensureArtifact({
        url,
        dest: artifact,
        size: o.hit.csize,
        sha256: o.hit.sha256,
        fetch: o.fetch,
        label,
      });
      const sigState = await ensureArtifact({
        url: `${url}.sig`,
        dest: sig,
        size: null,
        sha256: sigSha256,
        fetch: o.fetch,
        label,
      });
      o.log(`${label} artifact ${artifactState}, signature ${sigState} (${o.hit.filename})`);

      const scratch = path.join(o.root, "var", ".sidepkg", `gnupg-${process.pid}-${Date.now()}`);
      try {
        proof = await gpgVerify({
          tools: o.tools,
          gpgDir: o.ctx.gpgDir,
          scratchDir: scratch,
          artifact,
          sig,
        });
      } finally {
        await fsp.rm(scratch, { recursive: true, force: true });
      }
      o.log(`${label} signature trusted: ${proof.fingerprint} (${proof.trust})`);

      await fsp.mkdir(extDir, { recursive: true });
      staged = await runExtract({
        tools: o.tools,
        packagePath: artifact,
        dest: extDir,
        expect: { name: o.hit.name, version: o.hit.version, arch: o.hit.arch },
        include: o.include,
        maxTotalBytes: o.maxTotalBytes,
        maxEntries: o.maxEntries,
      });
      const releasePath = await writeExtensionReleaseFile(extDir, paths.extName, extensionRelease);
      if (staged.installScriptlet) {
        o.log(`${label} package ships an .INSTALL scriptlet — recorded, NOT executed`);
      }

      const dbStat = await fsp.stat(o.hit.dbPath!).catch(() => null);
      const manifest: Manifest = {
        formatVersion: FORMAT_VERSION,
        generatedAt: o.now().toISOString(),
        generation: {
          digest,
          extensionName: paths.extName,
          instanceDir: paths.instanceDir,
          managerRoot: o.root,
        },
        ask: { literal: o.ask.raw },
        package: {
          repo: o.hit.repo,
          name: o.hit.name,
          version: o.hit.version,
          arch: o.hit.arch,
          base: o.hit.base,
          filename: o.hit.filename,
          url,
          csize: o.hit.csize,
          isize: o.hit.isize,
          sha256: o.hit.sha256,
          sigSha256,
          licenses: o.hit.licenses,
          groups: o.hit.groups,
          depends: o.hit.depends,
          optdepends: o.hit.optdepends,
          checkdepends: o.hit.checkdepends,
          provides: o.hit.provides,
          conflicts: o.hit.conflicts,
          replaces: o.hit.replaces,
          installScriptletPresent: staged.installScriptlet,
          scriptletsExecuted: false,
          dependenciesInstalled: false,
        },
        verification: {
          gpg: {
            fingerprint: proof.fingerprint,
            sigTimestamp: proof.sigTimestamp,
            trust: proof.trust,
            statuses: proof.statuses,
            keyringFiles: proof.keyringFiles,
          },
          dbSnapshot:
            o.hit.dbPath && dbStat
              ? {
                  repo: o.hit.repo,
                  path: o.hit.dbPath,
                  sha256: await sha256File(o.hit.dbPath),
                  mtime: dbStat.mtime.toISOString(),
                }
              : null,
        },
        tools: o.versions,
        policy: {
          payloadRoots: ["usr", "opt"],
          metadataExcluded: [".PKGINFO", ".BUILDINFO", ".MTREE", ".INSTALL"],
          include: o.include,
          portableData: o.portableData,
          extensionRelease,
          extensionReleasePath: releasePath,
          maxTotalBytes: o.maxTotalBytes,
          maxEntries: o.maxEntries,
        },
        staging: {
          extensionDir: extDir,
          files: staged.files,
          fileCount: staged.fileCount,
          bytes: staged.bytes,
          skippedCount: staged.skippedCount,
          skippedSample: staged.skippedSample,
          licenses: staged.licenses,
        },
        alias: {
          managerPath: paths.aliasPath,
          target: path.relative(path.dirname(paths.aliasPath), paths.varDir),
        },
      };
      await fsp.mkdir(paths.manifestsDir, { recursive: true });
      await writeAtomic(paths.manifestPath(digest), `${JSON.stringify(manifest, null, 2)}\n`);
      await writeAtomic(
        completeMarker,
        `${JSON.stringify({ digest, finishedAt: o.now().toISOString() }, null, 2)}\n`,
      );
      o.log(
        `${label} staged generation ${digest}: ${staged.fileCount} files, ${staged.bytes} bytes` +
          (staged.skippedCount > 0 ? `, ${staged.skippedCount} members skipped by selection` : ""),
      );
      outcome = "assembled";
    }

    // Publish the alias first: a late conflict must never leave a
    // swapped var/current pointing somewhere the manager cannot reach.
    await ensureAlias(o.root, o.ask, paths.varDir);
    await ensureExposure(exposurePath, paths.instanceDir);
    const swap = await swapCurrent(paths.varDir, paths.extDir(digest));
    o.log(
      `${label} alias ${path.relative(o.root, paths.aliasPath)} -> ${path.relative(o.root, paths.varDir)}; var/current ${swap}`,
    );
    return {
      ask: o.ask.raw,
      status: outcome,
      digest,
      instanceDir: paths.instanceDir,
      extensionName: paths.extName,
    };
  } finally {
    await releaseLock();
  }
};

export const runAssemble = async (options: AssembleOptions): Promise<AssembleResult> => {
  const log = options.log ?? ((line: string) => process.stderr.write(`${line}\n`));
  const now = options.now ?? (() => new Date());
  const tools: ToolSet = {
    python3: "python3",
    zstd: "zstd",
    gpg: "gpg",
    curl: "curl",
    pacmanConf: "pacman-conf",
    ...options.tools,
  };
  const root = path.resolve(options.root);
  const managerVar = path.join(root, "var");

  const config = await loadManagerConfig(root);
  const instancesRoot = path.resolve(options.instancesRoot ?? config.instancesRoot ?? managerVar);
  const exposureRoot = path.resolve(options.exposureRoot ?? config.exposureRoot ?? "/opt");
  const compfuzor = options.compfuzor ?? config.compfuzor;

  let askStrings: string[];
  if (options.asks) {
    askStrings = [...options.asks];
  } else {
    const configPath = options.configPath ?? path.join(root, "etc", "packages.txt");
    let text: string;
    try {
      text = await fsp.readFile(configPath, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") {
        throw new SidepkgError(
          `ask list not found: ${configPath} (deploy the manager's CONFIG first, or pass package asks as arguments)`,
        );
      }
      throw e;
    }
    askStrings = parsePackagesConfig(text);
  }
  if (askStrings.length === 0) {
    log("no package asks — nothing to do");
    return { root, instancesRoot, plan: Boolean(options.plan), outcomes: [] };
  }
  const asks = askStrings.map((raw) => parseAsk(raw));

  const versions = await toolVersions(tools, {
    gpg: !options.plan,
    curl: !options.plan && !options.fetch,
    pacmanConf: !options.dbPath || !options.gpgDir,
    ansible: !options.plan,
  });
  const ctx = await queryPacmanContext({
    tools,
    pacmanConf: options.pacmanConf,
    dbPath: options.dbPath,
    gpgDir: options.gpgDir,
  });
  const resolution = await resolveAsks(ctx, tools, asks);

  // Alias and canonical paths share a namespace. Detect collisions among all
  // resolved asks before creating even the first child, regardless of order.
  const children = asks.flatMap((ask) => {
    const hit = resolution.ok.get(ask.raw);
    return hit ? [{ ask, paths: instancePaths(instancesRoot, root, hit.name, ask.raw) }] : [];
  });
  for (const { ask, paths } of children) {
    for (const child of children) {
      const canonical = child.paths.instanceDir;
      if (
        paths.aliasPath === canonical ||
        canonical.startsWith(`${paths.aliasPath}${path.sep}`) ||
        paths.aliasPath.startsWith(`${canonical}${path.sep}`)
      ) {
        throw new SidepkgError(
          `alias ${ask.raw} collides with canonical child ${canonical}; refusing`,
        );
      }
    }
  }

  const include = options.include ?? [];
  const portableData = options.portableData ?? false;
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;

  if (options.plan) {
    const plan: PlanOutput = {
      formatVersion: FORMAT_VERSION,
      root,
      instancesRoot,
      exposureRoot,
      compfuzor: compfuzor ? path.resolve(compfuzor) : null,
      pacman: {
        conf: ctx.confPath,
        dbPath: ctx.dbPath,
        gpgDir: ctx.gpgDir,
        arch: ctx.arch,
        repos: ctx.repos.map((r) => r.name),
      },
      tools: versions,
      include,
      portableData,
      asks: [],
    };
    for (const ask of asks) {
      const hit = resolution.ok.get(ask.raw);
      const error = resolution.errors.get(ask.raw);
      if (!hit) {
        plan.asks.push({ ask: ask.raw, status: "error", error });
        continue;
      }
      const paths = instancePaths(instancesRoot, root, hit.name, ask.raw);
      const currentDigest = await readCurrentDigest(paths.varDir);
      const digest = generationDigest({
        formatVersion: FORMAT_VERSION,
        pkg: {
          repo: hit.repo,
          name: hit.name,
          version: hit.version,
          arch: hit.arch,
          filename: hit.filename,
          csize: hit.csize,
          sha256: hit.sha256,
          sigSha256: sigSha256FromDb(hit),
        },
        policy: {
          include,
          portableData,
          extensionRelease: buildExtensionRelease(await loadOsRelease(options.osReleasePath), {
            portable: portableData,
          }),
          maxTotalBytes,
          maxEntries,
        },
      });
      plan.asks.push({
        ask: ask.raw,
        status: "resolved",
        repo: hit.repo,
        name: hit.name,
        version: hit.version,
        arch: hit.arch,
        filename: hit.filename,
        url: artifactUrl(ctx, hit),
        csize: hit.csize,
        isize: hit.isize,
        sha256: hit.sha256,
        instanceDir: paths.instanceDir,
        exposurePath: path.join(exposureRoot, paths.extName),
        extensionName: paths.extName,
        aliasPath: paths.aliasPath,
        currentDigest,
        wouldReuse: currentDigest === digest,
      });
    }
    return { root, instancesRoot, plan: true, planOutput: plan, outcomes: [] };
  }

  const osRelease = await loadOsRelease(options.osReleasePath);
  await fsp.mkdir(managerVar, { recursive: true });
  const fetch = options.fetch ?? curlFetcher(tools);
  const runAnsible = options.runAnsible ?? realRunAnsible(log);

  const outcomes: AskOutcome[] = [];
  for (const ask of asks) {
    const hit = resolution.ok.get(ask.raw);
    if (!hit) {
      const error = resolution.errors.get(ask.raw) ?? "unresolved";
      log(`[${ask.raw}] FAILED to resolve: ${error}`);
      outcomes.push({ ask: ask.raw, status: "failed", error });
      continue;
    }
    try {
      outcomes.push(
        await assembleOne({
          ask,
          hit,
          ctx,
          tools,
          root,
          instancesRoot,
          exposureRoot,
          compfuzor: compfuzor ? path.resolve(compfuzor) : undefined,
          include,
          portableData,
          maxTotalBytes,
          maxEntries,
          osRelease,
          versions,
          fetch,
          runAnsible,
          log,
          now,
        }),
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      log(`[${ask.raw}] FAILED: ${message}`);
      outcomes.push({ ask: ask.raw, status: "failed", error: message });
    }
  }
  return { root, instancesRoot, plan: false, outcomes };
};

// --------------------------------------------------------------------- main

const parsePositiveInt = (raw: string, flag: string): number => {
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new UsageError(`${flag} expects a positive integer, got ${JSON.stringify(raw)}`);
  }
  return value;
};

export const main = async (argv: string[]): Promise<number> => {
  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      args: argv,
      options: {
        root: { type: "string" },
        "instances-root": { type: "string" },
        "exposure-root": { type: "string" },
        compfuzor: { type: "string" },
        config: { type: "string" },
        plan: { type: "boolean" },
        include: { type: "string", multiple: true },
        "portable-data": { type: "boolean" },
        "pacman-conf": { type: "string" },
        db: { type: "string" },
        "gpg-dir": { type: "string" },
        "os-release": { type: "string" },
        "max-total-bytes": { type: "string" },
        "max-entries": { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n\n${usageText()}\n`);
    return 2;
  }
  const values = parsed.values as Record<string, undefined | boolean | string | string[]>;
  if (values.help) {
    process.stdout.write(usageText());
    return 0;
  }
  const str = (key: string): string | undefined =>
    typeof values[key] === "string" ? (values[key] as string) : undefined;
  try {
    const result = await runAssemble({
      root: str("root") ?? defaultRoot(),
      instancesRoot: str("instances-root"),
      exposureRoot: str("exposure-root"),
      compfuzor: str("compfuzor"),
      configPath: str("config"),
      asks: parsed.positionals.length > 0 ? parsed.positionals : undefined,
      include: Array.isArray(values.include) ? (values.include as string[]) : [],
      portableData: values["portable-data"] === true,
      plan: values.plan === true,
      pacmanConf: str("pacman-conf"),
      dbPath: str("db"),
      gpgDir: str("gpg-dir"),
      osReleasePath: str("os-release"),
      maxTotalBytes: str("max-total-bytes")
        ? parsePositiveInt(str("max-total-bytes")!, "--max-total-bytes")
        : undefined,
      maxEntries: str("max-entries")
        ? parsePositiveInt(str("max-entries")!, "--max-entries")
        : undefined,
    });
    if (result.planOutput) {
      process.stdout.write(`${JSON.stringify(result.planOutput, null, 2)}\n`);
      return result.planOutput.asks.some((ask) => ask.status === "error") ? 1 : 0;
    }
    return result.outcomes.some((o) => o.status === "failed") ? 1 : 0;
  } catch (e) {
    if (e instanceof UsageError) {
      process.stderr.write(`${e.message}\n\n${usageText()}\n`);
      return 2;
    }
    process.stderr.write(`assemble-sysext: ${e instanceof Error ? e.message : String(e)}\n`);
    return 1;
  }
};

// Direct-invocation detection: resolve argv[1] through symlinks before
// comparing, asynchronously so importing this module for its exports
// never blocks or side-effects.
if (process.argv[1] !== undefined) {
  void fsp
    .realpath(process.argv[1])
    .then((entry) => {
      if (import.meta.url === pathToFileURL(entry).href) {
        return main(process.argv.slice(2)).then((code) => {
          process.exitCode = code;
        });
      }
      return undefined;
    })
    .catch(() => undefined);
}
