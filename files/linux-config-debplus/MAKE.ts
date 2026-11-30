#!/usr/bin/env node
// Pinned kernel package recipe: linux 7.3 development snapshot.
//
// Pin: commit 551c722f40809618230001baccf219193e22fc5a ("Merge tag
// 'rtc-7.3-fixes'", 2026-09-29), 37 commits past release baseline tag
// v7.3-rc5 (72d3fcf802c45d00b300f25b848a93c3a2bd7c7e). Do not substitute a
// moving ref (FETCH_HEAD, HEAD) for the pin.
//
// Usage, from any cwd:  MAKE.ts [SOURCE-TREE]
// (equivalently: node MAKE.ts [SOURCE-TREE])
// Or build an export previously patched/configured by tools/kernel.ts:
//   MAKE.ts --work PREPARED-DIR --localversion=-FLAVOR --package-version VERSION [--jobs N]
//
// SOURCE-TREE defaults to /usr/local/src/linux (user-managed). Two accepted
// source forms:
//
// - git checkout: its physical toplevel must BE SOURCE-TREE (no parent-repo
//   discovery) and HEAD must be the pin. Uncommitted files matching
//   HOTFIX_ALLOW are allowed but declared loudly on stderr: the artifact is
//   then base-pin + hotfix, NOT pristine or bit-reproducible. Any other
//   uncommitted change refuses the run. The default allowance is anchored to
//   exactly the four files of the carried AMD patch:
//       drivers/gpu/drm/amd/amdgpu/amdgpu.h
//       drivers/gpu/drm/amd/amdgpu/amdgpu_drv.c
//       drivers/gpu/drm/amd/pm/amdgpu_pm.c
//       drivers/gpu/drm/amd/pm/swsmu/amdgpu_smu.c
//   HOTFIX_ALLOW is a JavaScript regular expression tested against each
//   porcelain path; the shipped default is identical to the previous ERE.
//   An empty value falls back to this default.
//
// - plain export: must carry a .debplus-source-revision file whose content
//   is the pin. The marker asserts the export's declared base revision
//   only; it is NOT a proof of tree content. Create it explicitly when
//   exporting a verified pin:
//       git -C /usr/local/src/linux archive <pin> | tar -x -C <dir>
//       echo <pin> > <dir>/.debplus-source-revision
//
// Both forms are additionally guarded by the tree's kernelversion.
//
// Pin override (declaration, not relaxation):
//
//   DEBPLUS_PIN=<tag|ref|hash>
//       Build a different verified base without editing this recipe. The
//       value resolves once, at invocation time, so prefer tags or hashes
//       over moving refs. Verification still applies to the resolved
//       commit: a git tree's HEAD must equal it exactly, an export's
//       .debplus-source-revision must match it verbatim (a full 40-char
//       hash; refs cannot be resolved without a git repository), and the
//       tree's kernelversion must agree with the override commit's Makefile
//       (warn-and-trust only in the unverifiable export case). Baked-pin
//       constants that no longer apply (date cross-check) warn instead of
//       failing. SOURCE_DATE_EPOCH/KBUILD_BUILD_TIMESTAMP derive from the
//       override commit when it is reachable; an export override has no
//       source for them, so that build is not timestamp-reproducible.
//
//   DEBPLUS_PKGVERSION=<version>
//       Explicit package identity. Otherwise an override derives it from
//       the tree: "<kernelversion>-1" for a final release, or
//       "<kernelversion with -rc as ~rc>+gitYYYYMMDD.<hash12>-1" for a
//       pre-release. A post-release commit without an -rc suffix cannot be
//       distinguished from the release itself by version alone; pass
//       DEBPLUS_PKGVERSION explicitly when that distinction matters.
//
// Runtime: node (the bundle's maintenance-tool runtime, standard library
// only) plus the git and make it drives.
//
// After the build, a `time`-like summary goes to stderr: wall-clock real
// time plus user/sys CPU consumed by reaped children (make, its jobserver
// children, and the compilers), measured as a delta of /proc/self/stat's
// cutime/cstime counters around the build because Node does not expose
// getrusage(RUSAGE_CHILDREN).

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { basename } from "node:path";
import { parseArgs } from "node:util";
import { realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { buildKernel } from "./tools/kernel.ts";

const PIN_COMMIT = "551c722f40809618230001baccf219193e22fc5a";
const PIN_TAG = "v7.3-rc5";
const PIN_EPOCH = "1790733261";
const PIN_ISO = "2026-09-29T18:54:21-07:00";
const PIN_KERNELVERSION = "7.3.0-rc5";
const PIN_PKGVERSION = "7.3.0~rc5+git20260929.551c722f4080-1";
const DEFAULT_SOURCE_TREE = "/usr/local/src/linux";
const DEFAULT_HOTFIX_ALLOW = String.raw`^drivers/gpu/drm/amd/(amdgpu/(amdgpu\.h|amdgpu_drv\.c)|pm/(amdgpu_pm\.c|swsmu/amdgpu_smu\.c))$`;

function die(message: string): never {
  process.stderr.write(`MAKE.ts: ${message}\n`);
  process.exit(1);
}

function warn(message: string): void {
  process.stderr.write(`MAKE.ts: WARNING: ${message}\n`);
}

function note(message: string): void {
  process.stderr.write(`MAKE.ts: NOTE: ${message}\n`);
}

interface CmdResult {
  status: number;
  stdout: string;
}

function run(bin: string, args: string[]): CmdResult {
  const result = spawnSync(bin, args, { encoding: "utf8" });
  if (result.error) die(`failed to execute ${bin}: ${result.error.message}`);
  return { status: result.status ?? 1, stdout: result.stdout ?? "" };
}

function git(src: string, args: string[]): CmdResult {
  return run("git", ["-C", src, ...args]);
}

function must(result: CmdResult, what: string): string {
  if (result.status !== 0) die(`${what} (git exited ${result.status})`);
  return result.stdout;
}

/**
 * The verified source form: the effective pin (baked or declared override),
 * whether an override is in play, and the reproducibility timestamps the
 * form could derive. Produced by verifyGitCheckout / verifyPlainExport and
 * consumed by the later phases.
 */
interface VerifiedSource {
  pinCommit: string;
  override: boolean;
  isGit: boolean;
  sourceDateEpoch: string;
  kbuildBuildTimestamp: string;
}

/** kernelversion for a Makefile body: VERSION.PATCHLEVEL.SUBLEVEL+EXTRAVERSION. */
function kernelVersionOfMakefile(content: string): string {
  const fields = new Map<string, string>();
  for (const line of content.split("\n")) {
    const match = /^(\w+) *= *(.*)$/.exec(line);
    if (match) fields.set(match[1], match[2].trim());
  }
  const get = (key: string): string => fields.get(key) ?? "";
  return `${get("VERSION")}.${get("PATCHLEVEL")}.${get("SUBLEVEL")}${get("EXTRAVERSION")}`;
}

/** Bash `time`-style duration: minutes plus fractional seconds. */
function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m${(seconds - minutes * 60).toFixed(2)}s`;
}

/**
 * Reaped-children CPU time from /proc/self/stat's cutime/cstime fields
 * (clock ticks; 100/s on Linux x86_64). Node does not expose
 * getrusage(RUSAGE_CHILDREN), and these counters are exactly what a
 * shell's `time` keyword reports for a subprocess. Returns null where
 * /proc is unavailable.
 */
function childrenCpuSeconds(): { user: number; sys: number } | null {
  try {
    const stat = readFileSync("/proc/self/stat", "utf8");
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    const ticks = (index: number): number => Number(fields[index]) / 100;
    return { user: ticks(13), sys: ticks(14) };
  } catch {
    return null;
  }
}

/** `time`-like summary on stderr; children CPU is a pre/post delta. */
function reportTime(
  real: number,
  after: { user: number; sys: number } | null,
  before: { user: number; sys: number } | null,
): void {
  process.stderr.write(`MAKE.ts: real ${formatDuration(real)}\n`);
  if (after === null || before === null) return;
  process.stderr.write(`MAKE.ts: user ${formatDuration(Math.max(0, after.user - before.user))}\n`);
  process.stderr.write(`MAKE.ts: sys ${formatDuration(Math.max(0, after.sys - before.sys))}\n`);
}

/** Parse the optional SOURCE-TREE positional and resolve it to a real path. */
function resolveSource(requested: string): string {
  try {
    return realpathSync(requested);
  } catch (error) {
    die(`cannot resolve SOURCE-TREE '${requested}': ${error instanceof Error ? error.message : error}`);
  }
}

/** Resolve DEBPLUS_PIN in a git checkout; dies if it does not resolve. */
function resolveOverridePin(src: string, debplusPin: string): { pinCommit: string; override: boolean } {
  const resolvedRun = git(src, ["rev-parse", `${debplusPin}^{commit}`]);
  if (resolvedRun.status !== 0) {
    die(`DEBPLUS_PIN '${debplusPin}' does not resolve to a commit in ${src}`);
  }
  const resolved = resolvedRun.stdout.trim();
  const override = resolved !== PIN_COMMIT;
  if (override) {
    warn(`DEBPLUS_PIN '${debplusPin}' resolves to ${resolved}; baked pin ${PIN_COMMIT} (${PIN_TAG} + fixes) and its constants are not used`);
  }
  return { pinCommit: resolved, override };
}

/**
 * Expected uncommitted hotfix files are allowed but declared; anything
 * else refuses rather than being silently built in or dropped. A git
 * status failure refuses too: never assume a pristine tree.
 */
function checkUncommittedHotfix(src: string, hotfixAllow: RegExp, pinCommit: string): void {
  const status = git(src, ["status", "--porcelain"]);
  if (status.status !== 0) die(`${src}: git status failed; refusing to assume a pristine tree`);
  const paths = status.stdout.split("\n").filter((line) => line !== "").map((line) => line.slice(3));
  if (paths.length === 0) return;
  const other = paths.filter((path) => !hotfixAllow.test(path));
  if (other.length > 0) {
    process.stderr.write(`MAKE.ts: ${src} has uncommitted changes outside the hotfix allowance:\n`);
    for (const path of other) process.stderr.write(`${path}\n`);
    die("commit, stash, or remove them; they will not be silently built in or dropped");
  }
  const allowedCount = paths.filter((path) => hotfixAllow.test(path)).length;
  note(`${src} is base pin ${pinCommit} plus ${allowedCount} uncommitted hotfix file(s) (HOTFIX_ALLOW); artifact is NOT pristine/reproducible`);
}

/**
 * Guard the git-checkout form: physical toplevel, the effective pin (baked
 * or declared override), exact HEAD, the hotfix-shaped dirty allowance,
 * and timestamps derived from the pin commit.
 */
function verifyGitCheckout(src: string, debplusPin: string, hotfixAllow: RegExp): VerifiedSource {
  const toplevel = must(git(src, ["rev-parse", "--show-toplevel"]), `${src}: toplevel discovery failed`).trim();
  if (toplevel !== src) die(`${src} is not the physical root of its git checkout`);

  let pinCommit = PIN_COMMIT;
  let override = false;
  if (debplusPin !== "") {
    ({ pinCommit, override } = resolveOverridePin(src, debplusPin));
  }

  if (git(src, ["cat-file", "-e", `${pinCommit}^{commit}`]).status !== 0) {
    die(`${src} lacks pinned commit ${pinCommit}`);
  }

  const head = must(git(src, ["rev-parse", "HEAD"]), `${src}: rev-parse HEAD failed`).trim();
  if (head !== pinCommit) {
    if (debplusPin !== "") {
      die(`${src} HEAD is not pinned snapshot ${pinCommit} (DEBPLUS_PIN '${debplusPin}')`);
    }
    die(`${src} HEAD is not pinned snapshot ${pinCommit} (${PIN_TAG} + fixes); run against a clean verified-pin export instead, or declare DEBPLUS_PIN=<tag|ref|hash>`);
  }

  checkUncommittedHotfix(src, hotfixAllow, pinCommit);

  const sourceDateEpoch = must(git(src, ["show", "-s", "--format=%ct", pinCommit]), `cannot read commit time of ${pinCommit}`).trim();
  const kbuildBuildTimestamp = must(git(src, ["show", "-s", "--format=%cI", pinCommit]), `cannot read commit date of ${pinCommit}`).trim();
  if (!override && sourceDateEpoch !== PIN_EPOCH) {
    die(`pin date constants stale for ${pinCommit}`);
  }
  return { pinCommit, override, isGit: true, sourceDateEpoch, kbuildBuildTimestamp };
}

/** Guard the plain-export form against its .debplus-source-revision marker. */
function verifyPlainExport(src: string, debplusPin: string): VerifiedSource {
  const markerPath = `${src}/.debplus-source-revision`;
  if (!existsSync(markerPath)) {
    die(`unmarked export: plain exports need .debplus-source-revision == ${PIN_COMMIT}; create it only when exporting a verified pin (see header)`);
  }
  const declared = readFileSync(markerPath, "utf8").replace(/[ \t\n\r]/g, "");
  if (debplusPin !== "" && debplusPin !== PIN_COMMIT) {
    warn(`export with DEBPLUS_PIN '${debplusPin}': refs cannot be resolved without a git repository; the export marker must match it verbatim`);
    if (declared !== debplusPin) {
      die(`export declares base revision '${declared}', but DEBPLUS_PIN is '${debplusPin}'`);
    }
    warn("SOURCE_DATE_EPOCH/KBUILD_BUILD_TIMESTAMP cannot be derived from an export override; the build will not be timestamp-reproducible");
    return { pinCommit: debplusPin, override: true, isGit: false, sourceDateEpoch: "", kbuildBuildTimestamp: "" };
  }
  if (declared !== PIN_COMMIT) {
    die(`export declares base revision '${declared}', not pinned ${PIN_COMMIT}`);
  }
  return { pinCommit: PIN_COMMIT, override: false, isGit: false, sourceDateEpoch: PIN_EPOCH, kbuildBuildTimestamp: PIN_ISO };
}

/** The tree's kernelversion, guarded against the effective pin. */
function checkKernelVersion(src: string, source: VerifiedSource): string {
  const kernelversionRun = run("make", ["-s", "-C", src, "kernelversion"]);
  if (kernelversionRun.status !== 0) die(`make kernelversion failed for ${src}`);
  const treeKv = kernelversionRun.stdout.trim();
  if (source.override) {
    if (source.isGit) {
      const makefile = must(git(src, ["show", `${source.pinCommit}:Makefile`]), `cannot read Makefile of ${source.pinCommit}`);
      const pinKv = kernelVersionOfMakefile(makefile);
      if (treeKv !== pinKv) {
        die(`${src} kernelversion '${treeKv}' does not match DEBPLUS_PIN commit ${source.pinCommit} ('${pinKv}')`);
      }
    } else {
      warn(`kernelversion '${treeKv}' cannot be verified against DEBPLUS_PIN in an export; trusting the tree`);
    }
  } else if (treeKv !== PIN_KERNELVERSION) {
    die(`${src} is not kernel ${PIN_KERNELVERSION} (pin mismatch)`);
  }
  return treeKv;
}

/** Package identity: explicit, baked, or derived from the declared override. */
function derivePackageVersion(src: string, source: VerifiedSource, treeKv: string, debplusPkgversion: string): string {
  if (debplusPkgversion !== "") {
    if (!source.override) warn("DEBPLUS_PKGVERSION overrides the baked package identity without changing the pin");
    return debplusPkgversion;
  }
  if (!source.override) return PIN_PKGVERSION;
  let pkgversion: string;
  if (!treeKv.includes("-rc")) {
    pkgversion = `${treeKv}-1`;
  } else {
    if (source.sourceDateEpoch === "") {
      die(`pre-release '${treeKv}' needs commit metadata for '+git' identity; set DEBPLUS_PKGVERSION explicitly`);
    }
    const short = must(git(src, ["rev-parse", "--short=12", source.pinCommit]), `cannot abbreviate ${source.pinCommit}`).trim();
    const day = new Date(Number(source.sourceDateEpoch) * 1000).toISOString().slice(0, 10).replaceAll("-", "");
    pkgversion = `${treeKv.replace("-rc", "~rc")}+git${day}.${short}-1`;
  }
  warn(`derived KDEB_PKGVERSION=${pkgversion} from DEBPLUS_PIN (an override build is a separate package identity; do not present it as the baked pin)`);
  return pkgversion;
}

/** Reproducibility and packaging variables for the build invocation. */
function buildEnvironment(source?: VerifiedSource): NodeJS.ProcessEnv {
  const buildEnv = { ...process.env } as Record<string, string | undefined>;
  if (source?.sourceDateEpoch) buildEnv.SOURCE_DATE_EPOCH = source.sourceDateEpoch;
  if (source?.kbuildBuildTimestamp) buildEnv.KBUILD_BUILD_TIMESTAMP = source.kbuildBuildTimestamp;
  buildEnv.KBUILD_BUILD_USER = "rektide";
  buildEnv.KBUILD_BUILD_HOST = "workhorse";
  buildEnv.DPKG_DEB_COMPRESSOR_TYPE ??= "xz";
  buildEnv.DPKG_DEB_COMPRESSOR_LEVEL ??= "9";
  buildEnv.DPKG_DEB_THREADS_MAX ??= source ? "12" : "1";
  buildEnv.KDEB_CHANGELOG_DIST = "unstable";
  return buildEnv;
}

/** Run the package build, then report a `time`-like summary. */
function runBuild(src: string, pkgversion: string, buildEnv: Record<string, string | undefined>): number {
  const buildArgs = [
    "-j12",
    "LLVM=1",
    "LOCALVERSION=-debplus.1",
    "KDEB_SOURCENAME=linux-debplus",
    `KDEB_PKGVERSION=${pkgversion}`,
    "KDEB_CHANGELOG_DIST=unstable",
    "bindeb-pkg",
  ];
  const startedAt = process.hrtime.bigint();
  const cpuBefore = childrenCpuSeconds();
  const build = spawnSync("make", buildArgs, { cwd: src, stdio: "inherit", env: buildEnv });
  const cpuAfter = childrenCpuSeconds();
  const realSeconds = Number(process.hrtime.bigint() - startedAt) / 1e9;
  if (build.error) die(`failed to execute make: ${build.error.message}`);
  reportTime(realSeconds, cpuAfter, cpuBefore);
  return build.status ?? 1;
}

async function main(argv: string[]): Promise<number> {
  const prog = basename(process.argv[1] ?? "MAKE.ts");
  const usage = `usage: ${prog} [SOURCE-TREE]
       ${prog} --work PREPARED-DIR --localversion=-FLAVOR --package-version VERSION [--jobs N]`;
  const parse = () => parseArgs({ args: argv, allowPositionals: true, options: {
    help: { type: "boolean", short: "h" },
    work: { type: "string" },
    localversion: { type: "string" },
    "package-version": { type: "string" },
    jobs: { type: "string" },
  } });
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse();
  } catch (error) {
    die(`${usage}\n${error instanceof Error ? error.message : error}`);
  }
  const { values, positionals } = parsed;
  if (values.help) {
    console.log(usage);
    return 0;
  }
  const { work, jobs, localversion, "package-version": packageVersion } = values;
  if (work !== undefined) {
    if (positionals.length || !work || !localversion || !packageVersion) die(usage);
    await buildKernel(work, jobs ?? "1", localversion, packageVersion, buildEnvironment());
    return 0;
  }
  if (positionals.length > 1 || jobs !== undefined || localversion !== undefined || packageVersion !== undefined)
    die(usage);
  const src = resolveSource(positionals[0] ?? DEFAULT_SOURCE_TREE);
  const debplusPin = process.env.DEBPLUS_PIN ?? "";
  const debplusPkgversion = process.env.DEBPLUS_PKGVERSION ?? "";
  const hotfixAllow = new RegExp(process.env.HOTFIX_ALLOW || DEFAULT_HOTFIX_ALLOW);

  // Guard the source form: pin, HEAD or export marker, hotfix allowance,
  // and the timestamps the form can derive.
  const source: VerifiedSource = existsSync(`${src}/.git`)
    ? verifyGitCheckout(src, debplusPin, hotfixAllow)
    : verifyPlainExport(src, debplusPin);

  const treeKv = checkKernelVersion(src, source);
  const pkgversion = derivePackageVersion(src, source, treeKv, debplusPkgversion);
  return runBuild(src, pkgversion, buildEnvironment(source));
}

// Run only when executed directly. The realpath comparison resolves symlinks
// so the tool also runs correctly through a symlinked invocation path.
realpath(process.argv[1] ?? "").then((self) => {
  if (self === fileURLToPath(import.meta.url)) return main(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}, () => {});
