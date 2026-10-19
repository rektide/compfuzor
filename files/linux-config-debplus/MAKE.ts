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

function main(argv: string[]): number {
  const prog = basename(process.argv[1] ?? "MAKE.ts");

  let positionals: string[];
  try {
    ({ positionals } = parseArgs({ args: argv, allowPositionals: true }));
  } catch (error) {
    die(`usage: ${prog} [SOURCE-TREE] (${error instanceof Error ? error.message : error})`);
  }
  if (positionals.length > 1) {
    die(`usage: ${prog} [SOURCE-TREE] (got ${positionals.length} arguments)`);
  }

  let src: string;
  try {
    src = realpathSync(positionals[0] ?? DEFAULT_SOURCE_TREE);
  } catch (error) {
    die(`cannot resolve SOURCE-TREE '${positionals[0]}': ${error instanceof Error ? error.message : error}`);
  }

  const debplusPin = process.env.DEBPLUS_PIN ?? "";
  const debplusPkgversion = process.env.DEBPLUS_PKGVERSION ?? "";
  const hotfixAllow = new RegExp(process.env.HOTFIX_ALLOW || DEFAULT_HOTFIX_ALLOW);

  let pinCommit = PIN_COMMIT;
  let override = false;
  let sourceDateEpoch = "";
  let kbuildBuildTimestamp = "";

  if (existsSync(`${src}/.git`)) {
    const toplevel = must(git(src, ["rev-parse", "--show-toplevel"]), `${src}: toplevel discovery failed`).trim();
    if (toplevel !== src) die(`${src} is not the physical root of its git checkout`);

    if (debplusPin !== "") {
      const resolvedRun = git(src, ["rev-parse", `${debplusPin}^{commit}`]);
      if (resolvedRun.status !== 0) {
        die(`DEBPLUS_PIN '${debplusPin}' does not resolve to a commit in ${src}`);
      }
      const resolved = resolvedRun.stdout.trim();
      if (resolved !== pinCommit) {
        override = true;
        warn(`DEBPLUS_PIN '${debplusPin}' resolves to ${resolved}; baked pin ${pinCommit} (${PIN_TAG} + fixes) and its constants are not used`);
      }
      pinCommit = resolved;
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

    // Expected uncommitted hotfix files are allowed but declared; anything
    // else refuses rather than being silently built in or dropped. A git
    // status failure refuses too: never assume a pristine tree.
    const status = git(src, ["status", "--porcelain"]);
    if (status.status !== 0) die(`${src}: git status failed; refusing to assume a pristine tree`);
    const paths = status.stdout.split("\n").filter((line) => line !== "").map((line) => line.slice(3));
    if (paths.length > 0) {
      const other = paths.filter((path) => !hotfixAllow.test(path));
      if (other.length > 0) {
        process.stderr.write(`MAKE.ts: ${src} has uncommitted changes outside the hotfix allowance:\n`);
        for (const path of other) process.stderr.write(`${path}\n`);
        die("commit, stash, or remove them; they will not be silently built in or dropped");
      }
      const allowedCount = paths.filter((path) => hotfixAllow.test(path)).length;
      note(`${src} is base pin ${pinCommit} plus ${allowedCount} uncommitted hotfix file(s) (HOTFIX_ALLOW); artifact is NOT pristine/reproducible`);
    }

    sourceDateEpoch = must(git(src, ["show", "-s", "--format=%ct", pinCommit]), `cannot read commit time of ${pinCommit}`).trim();
    kbuildBuildTimestamp = must(git(src, ["show", "-s", "--format=%cI", pinCommit]), `cannot read commit date of ${pinCommit}`).trim();
    if (!override && sourceDateEpoch !== PIN_EPOCH) {
      die(`pin date constants stale for ${pinCommit}`);
    }
  } else {
    const markerPath = `${src}/.debplus-source-revision`;
    if (!existsSync(markerPath)) {
      die(`unmarked export: plain exports need .debplus-source-revision == ${PIN_COMMIT}; create it only when exporting a verified pin (see header)`);
    }
    const declared = readFileSync(markerPath, "utf8").replace(/[ \t\n\r]/g, "");
    if (debplusPin !== "" && debplusPin !== PIN_COMMIT) {
      override = true;
      warn(`export with DEBPLUS_PIN '${debplusPin}': refs cannot be resolved without a git repository; the export marker must match it verbatim`);
      if (declared !== debplusPin) {
        die(`export declares base revision '${declared}', but DEBPLUS_PIN is '${debplusPin}'`);
      }
      pinCommit = debplusPin;
      warn("SOURCE_DATE_EPOCH/KBUILD_BUILD_TIMESTAMP cannot be derived from an export override; the build will not be timestamp-reproducible");
    } else {
      if (declared !== PIN_COMMIT) {
        die(`export declares base revision '${declared}', not pinned ${PIN_COMMIT}`);
      }
      sourceDateEpoch = PIN_EPOCH;
      kbuildBuildTimestamp = PIN_ISO;
    }
  }

  const kernelversionRun = run("make", ["-s", "-C", src, "kernelversion"]);
  if (kernelversionRun.status !== 0) die(`make kernelversion failed for ${src}`);
  const treeKv = kernelversionRun.stdout.trim();

  if (override) {
    if (existsSync(`${src}/.git`)) {
      const makefile = must(git(src, ["show", `${pinCommit}:Makefile`]), `cannot read Makefile of ${pinCommit}`);
      const pinKv = kernelVersionOfMakefile(makefile);
      if (treeKv !== pinKv) {
        die(`${src} kernelversion '${treeKv}' does not match DEBPLUS_PIN commit ${pinCommit} ('${pinKv}')`);
      }
    } else {
      warn(`kernelversion '${treeKv}' cannot be verified against DEBPLUS_PIN in an export; trusting the tree`);
    }
  } else if (treeKv !== PIN_KERNELVERSION) {
    die(`${src} is not kernel ${PIN_KERNELVERSION} (pin mismatch)`);
  }

  let pkgversion: string;
  if (debplusPkgversion !== "") {
    if (!override) warn("DEBPLUS_PKGVERSION overrides the baked package identity without changing the pin");
    pkgversion = debplusPkgversion;
  } else if (!override) {
    pkgversion = PIN_PKGVERSION;
  } else if (!treeKv.includes("-rc")) {
    pkgversion = `${treeKv}-1`;
  } else {
    if (sourceDateEpoch === "") {
      die(`pre-release '${treeKv}' needs commit metadata for '+git' identity; set DEBPLUS_PKGVERSION explicitly`);
    }
    const short = must(git(src, ["rev-parse", "--short=12", pinCommit]), `cannot abbreviate ${pinCommit}`).trim();
    const day = new Date(Number(sourceDateEpoch) * 1000).toISOString().slice(0, 10).replaceAll("-", "");
    pkgversion = `${treeKv.replace("-rc", "~rc")}+git${day}.${short}-1`;
  }
  if (override && debplusPkgversion === "") {
    warn(`derived KDEB_PKGVERSION=${pkgversion} from DEBPLUS_PIN (an override build is a separate package identity; do not present it as the baked pin)`);
  }

  const buildEnv = { ...process.env } as Record<string, string | undefined>;
  if (sourceDateEpoch !== "") buildEnv.SOURCE_DATE_EPOCH = sourceDateEpoch;
  if (kbuildBuildTimestamp !== "") buildEnv.KBUILD_BUILD_TIMESTAMP = kbuildBuildTimestamp;
  buildEnv.KBUILD_BUILD_USER = "rektide";
  buildEnv.KBUILD_BUILD_HOST = "workhorse";
  buildEnv.DPKG_DEB_COMPRESSOR_TYPE = "xz";
  buildEnv.DPKG_DEB_COMPRESSOR_LEVEL = "9";
  buildEnv.DPKG_DEB_THREADS_MAX = "12";
  buildEnv.KDEB_CHANGELOG_DIST = "unstable";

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

// Run only when executed directly. The realpath comparison resolves symlinks
// so the tool also runs correctly through a symlinked invocation path.
realpath(process.argv[1] ?? "").then((self) => {
  if (self === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
}, () => {});
