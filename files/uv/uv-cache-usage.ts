#!/usr/bin/env node
/**
 * uv-cache-usage.ts — where-used report for uv's local cache. READ-ONLY:
 * no deletion path exists here; `uv cache prune` / `uv cache clean` stay
 * the only mutators.
 *
 * Why this exists: uv hardlinks cache entries into project venvs, so
 * cache bytes and venv bytes are the same inodes. `uv cache prune`
 * removes dangling entries but neither uv command reports WHERE an
 * entry is used, and the obvious per-entry `find -samefile` is
 * O(entries × filesystem) — unusable at this host's 2026-10-19 scale
 * (104,498 files / 1.2 GiB pruned that day; 59,887 files left, of
 * which exactly 0 were hardlinked anywhere after prune). Inversion:
 * one `find` over the cache builds inode→entry, one `find` per root
 * (concurrency pool, default 3) yields only nlink>1 files, and an
 * in-memory join attributes each shared inode to its cache entry —
 * two linear scans instead of N searches.
 *
 * Entry granularity ("each entry, at its top level"): one entry per
 * <subcache>/<first-directory> — on this host's uv 0.12.1 cache that is
 * archive-v0/<cache-key> (one unpacked distribution) and
 * binaries-v0/<tool>; top-level files key as themselves. Older uv
 * layouts that bucket (archive-v0/<xx>/<hash>) would roll up per
 * bucket — coarser, never wrong.
 *
 * Semantics and honest limits:
 *   - hardlinks cannot cross filesystems: both passes run `find -xdev`;
 *     roots on a different device than the cache are skipped + reported
 *     (this also keeps the walk from wandering into NFS mounts).
 *   - links whose other end is inside the cache itself are not "usage".
 *   - inode→entry attribution is first-wins when uv hardlinks within
 *     the cache: one inode seen under two entries attributes to the
 *     first scanned (byte totals stay correct; attribution approximate).
 *   - bytes are apparent sizes (sum of st_size), NOT block usage —
 *     smaller than du for sparse files, larger for tail-block waste.
 *   - snapshot semantics: a concurrent uv run can change the truth
 *     mid-scan.
 *   - find read errors (EACCES, ...) make find exit nonzero with
 *     partial output; they are counted and reported, and the report
 *     stays a lower bound. stderr lines are not swallowed silently.
 *
 * Usage:
 *   uv-cache-usage.ts                          default roots: ~/src ~/archive ~/Projects
 *   uv-cache-usage.ts ~/src/one ~/src/two      explicit roots
 *   uv-cache-usage.ts --dangling               only entries nothing references
 *   uv-cache-usage.ts --cache ~/.cache/uv --top 50 --consumers
 *
 * Exit: 0 ok (dangling entries are a finding, not a failure), 1 runtime
 * failure, 2 usage error.
 */

import { spawn } from "node:child_process";
import { statSync } from "node:fs";
import { homedir } from "node:os";
import { relative, resolve } from "node:path";
import { parseArgs } from "node:util";

const PROG = "uv-cache-usage.ts";

/** Mirrors disk-cleanup's lib.ts UsageError (exit-2 usage failures). */
class UsageError extends Error {
	readonly code = 2;
}

/** Mirrors disk-cleanup's lib.ts human() (binary units). */
function human(bytes: number): string {
	const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit++;
	}
	return unit === 0 ? `${value} ${units[unit]}` : `${value.toFixed(1)} ${units[unit]}`;
}

interface EntryAgg {
	bytes: number;
	files: number;
	filesLinked: number;
	consumers: Set<string>;
}

interface ScanStats {
	rootsScanned: string[];
	rootsSkipped: { root: string; reason: string }[];
	findErrors: number;
	findErrorSamples: string[];
	elapsedMs: number;
}

function usage(): string {
	return `usage: ${PROG} [--cache DIR] [--concurrency N] [--top N] [--all]
                 [--dangling] [--consumers] [--help] [ROOT...]

Report which uv cache entries are hardlink-referenced where. READ-ONLY:
this tool never deletes; reconcile with \`uv cache prune\` (dangling
entries) or \`uv cache clean\` (everything).

positional ROOTs override the default scan set (~/src ~/archive
~/Projects). Only files with nlink>1 under the roots are considered;
roots on a different filesystem than the cache are skipped (hardlinks
cannot cross devices) and reported.

options:
  --cache DIR         uv cache directory (default: \$UV_CACHE_DIR or
                      ~/.cache/uv)
  --concurrency N     parallel root scans (default 3; the cache-side
                      index pass is a single find)
  --top N             show the N largest entries (default 25)
  --all               show every entry, ignoring --top
  --dangling          only entries with zero referenced files — the
                      approximate \`uv cache prune\` reclaim set
  --consumers         print every consumer per entry (default: first 3)
  --help              this help

entries are <subcache>/<first-dir> — archive-v0/<cache-key> per unpacked
distribution on this host's uv 0.12.1 cache. Bytes are apparent
sizes (st_size sums), not block usage. Exit 0 ok / 1 runtime / 2 usage.`;
}

/** Expand a leading ~ (parseArgs gives raw argv; shells usually do this). */
function expandTilde(path: string): string {
	if (path === "~") return homedir();
	if (path.startsWith("~/")) return resolve(homedir(), path.slice(2));
	return resolve(path);
}

interface FindRecord {
	ino: number;
	size: number;
	path: string;
}

/**
 * Stream `find` records NUL-terminated: inode, then optionally size,
 * then the path (which may itself contain tabs/newlines — only the \0
 * terminator and the leading numeric fields are structural).
 */
async function* findRecords(root: string, withSize: boolean, linksOnly: boolean): AsyncGenerator<FindRecord> {
	// find interprets the escapes itself (\t real tab, \000 real NUL): argv
	// must not carry actual NUL bytes, so the escape TEXT travels in the arg.
	const format = withSize ? "%i\\t%s\\t%p\\000" : "%i\\t%p\\000";
	// VCS internals hold no venvs or cache links; pruning them skips the
	// bulk of repo inode counts (lib.ts SKIP_DIR_NAMES parity). Bare parens:
	// spawn passes argv directly, so no shell-style backslash escaping.
	const args = [
		root,
		"-xdev",
		"(",
		"-name",
		".git",
		"-o",
		"-name",
		".jj",
		")",
		"-prune",
		"-o",
		"-type",
		"f",
	];
	if (linksOnly) args.push("-links", "+1");
	args.push("-printf", format);
	const child = spawn("find", args, { stdio: ["ignore", "pipe", "pipe"] });
	let buffer = "";
	child.stdout.setEncoding("utf8");
	child.stderr.setEncoding("utf8");
	const errLines: string[] = [];
	child.stderr.on("data", (chunk: string) => {
		if (errLines.length < 5) errLines.push(chunk.trimEnd());
	});
	// A spawn failure (ENOENT...) must surface through the iteration, not
	// as an uncaught event-handler throw: capture it, resolve exit, rethrow.
	let spawnError: Error | null = null;
	const exit = new Promise<number>((res) => {
		child.on("error", (error) => {
			spawnError = error;
			res(1);
		});
		child.on("close", (code) => res(code ?? 1));
	});
	try {
		for await (const chunk of child.stdout) {
			buffer += chunk;
			let end = buffer.indexOf("\0");
			while (end >= 0) {
				const record = buffer.slice(0, end);
				buffer = buffer.slice(end + 1);
				const tab = record.indexOf("\t");
				if (tab <= 0) continue;
				const ino = Number.parseInt(record.slice(0, tab), 10);
				if (!Number.isSafeInteger(ino)) continue;
				if (withSize) {
					const tab2 = record.indexOf("\t", tab + 1);
					if (tab2 < 0) continue;
					const size = Number.parseInt(record.slice(tab + 1, tab2), 10);
					yield { ino, size: Number.isSafeInteger(size) ? size : 0, path: record.slice(tab2 + 1) };
				} else {
					yield { ino, size: 0, path: record.slice(tab + 1) };
				}
				end = buffer.indexOf("\0");
			}
		}
	} finally {
		if (!child.killed) child.kill("SIGKILL");
	}
	const code = await exit;
	if (spawnError !== null) throw spawnError;
	if (code !== 0 && errLines.length > 0) {
		// GNU find exits 1 on per-path errors but still emits everything it
		// could walk; surface the samples through the report, not a crash.
		findErrors.push({ lines: errLines });
	}
}

/** Side channel so the generator can report find's error samples. */
const findErrors: { lines: string[] }[] = [];

/**
 * Cache-entry key for a cache-relative path: <subcache>/<first-component>,
 * observed layout on uv 0.12.1 (archive-v0/<cache-key>, binaries-v0/<tool>).
 * Top-level files key as themselves.
 */
function entryKey(relPath: string): string {
	const parts = relPath.split("/");
	if (parts.length >= 2) return `${parts[0]}/${parts[1]}`;
	return relPath;
}

/** Human-facing consumer identity: the project owning a .venv, else a shallow root-relative dir. */
function consumerKey(path: string, root: string): string {
	const marker = path.indexOf("/.venv/");
	if (marker > 0) return path.slice(0, marker);
	const rel = relative(root, path);
	const parts = rel.split("/");
	if (parts.length <= 1) return root; // file sits directly in the root
	const depth = Math.min(2, parts.length - 1);
	return resolve(root, ...parts.slice(0, depth));
}

function display(path: string): string {
	const home = homedir();
	if (path === home) return "~";
	if (path.startsWith(`${home}/`)) return `~/${path.slice(home.length + 1)}`;
	return path;
}

async function main(argv: string[]): Promise<number> {
	let parsed: ReturnType<typeof parseArgs>;
	try {
		parsed = parseArgs({
			args: argv,
			options: {
				cache: { type: "string" },
				concurrency: { type: "string", default: "3" },
				top: { type: "string", default: "25" },
				all: { type: "boolean", default: false },
				dangling: { type: "boolean", default: false },
				consumers: { type: "boolean", default: false },
				help: { type: "boolean", default: false },
			},
			allowPositionals: true,
		});
	} catch (error) {
		// parseArgs strict-mode rejections (unknown flag, ...) are usage errors.
		throw new UsageError((error as Error).message);
	}
	const { values, positionals } = parsed;
	if (values.help) {
		console.log(usage());
		return 0;
	}
	const concurrency = Number.parseInt(values.concurrency ?? "3", 10);
	const topN = Number.parseInt(values.top ?? "25", 10);
	if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
		throw new UsageError(`--concurrency must be a positive integer, got ${values.concurrency}`);
	}
	if (!Number.isSafeInteger(topN) || topN < 1) {
		throw new UsageError(`--top must be a positive integer, got ${values.top}`);
	}

	const cacheDir = expandTilde(values.cache ?? process.env.UV_CACHE_DIR ?? "~/.cache/uv");
	let cacheDev: number;
	try {
		cacheDev = statSync(cacheDir).dev;
	} catch (error) {
		throw new UsageError(`cache directory not usable: ${cacheDir} (${(error as Error).message})`);
	}
	const cachePrefix = `${cacheDir}/`;

	const roots = (positionals.length > 0 ? positionals : ["~/src", "~/archive", "~/Projects"]).map(expandTilde);
	const stats: ScanStats = {
		rootsScanned: [],
		rootsSkipped: [],
		findErrors: 0,
		findErrorSamples: [],
		elapsedMs: 0,
	};
	const started = performance.now();

	// Pass 1: index the cache — inode → entry key + per-entry aggregates.
	const inoToEntry = new Map<number, string>();
	const entries = new Map<string, EntryAgg>();
	let cacheFiles = 0;
	let cacheBytes = 0;
	for await (const record of findRecords(cacheDir, true, false)) {
		const rel = relative(cacheDir, record.path);
		const key = entryKey(rel);
		if (!inoToEntry.has(record.ino)) inoToEntry.set(record.ino, key);
		let agg = entries.get(key);
		if (agg === undefined) {
			agg = { bytes: 0, files: 0, filesLinked: 0, consumers: new Set<string>() };
			entries.set(key, agg);
		}
		agg.bytes += record.size;
		agg.files++;
		cacheFiles++;
		cacheBytes += record.size;
	}

	// Pass 2: roots through a bounded worker pool; only nlink>1 files can
	// possibly be cache hardlinks, and -xdev pins the device the cache
	// itself lives on (hardlinks cannot cross filesystems anyway).
	const uniqRoots = [...new Set(roots)];
	const work = uniqRoots.slice();
	async function worker(): Promise<void> {
		for (let root = work.shift(); root !== undefined; root = work.shift()) {
			let dev: number;
			try {
				dev = statSync(root).dev;
			} catch {
				stats.rootsSkipped.push({ root, reason: "missing/unreadable" });
				continue;
			}
			if (dev !== cacheDev) {
				stats.rootsSkipped.push({ root, reason: `different filesystem (dev ${dev} ≠ cache dev ${cacheDev}) — hardlinks impossible` });
				continue;
			}
			stats.rootsScanned.push(root);
			// Progress on stderr: a full ~/src walk runs into minutes (measured
			// 2026-10-19: >1M nlink>1 files there before .git pruning); stdout
			// stays the report alone.
			const rootStart = performance.now();
			let shared = 0;
			console.error(`scanning ${display(root)} ...`);
			for await (const record of findRecords(root, false, true)) {
				shared++;
				if (record.path.startsWith(cachePrefix) || record.path === cacheDir) continue; // cache-internal: not usage
				const key = inoToEntry.get(record.ino);
				if (key === undefined) continue; // shared inode, but not with this cache
				const agg = entries.get(key);
				if (agg === undefined) continue;
				agg.filesLinked++;
				agg.consumers.add(consumerKey(record.path, root));
			}
			console.error(`${display(root)}: ${shared.toLocaleString("en-US")} shared-inode files in ${((performance.now() - rootStart) / 1000).toFixed(1)}s`);
		}
	}
	await Promise.all(Array.from({ length: Math.min(concurrency, uniqRoots.length) }, worker));

	// Report.
	stats.elapsedMs = performance.now() - started;
	stats.findErrors = findErrors.length;
	stats.findErrorSamples = findErrors.flatMap((e) => e.lines).slice(0, 3);

	let shown = [...entries.entries()];
	if (values.dangling) shown = shown.filter(([, agg]) => agg.filesLinked === 0);
	shown.sort((a, b) => b[1].bytes - a[1].bytes);
	if (!values.all) shown = shown.slice(0, topN);

	console.log(`cache ${display(cacheDir)} — ${cacheFiles} files, ${human(cacheBytes)} apparent, ${entries.size} entries`);
	console.log(`roots scanned: ${stats.rootsScanned.map(display).join(", ") || "(none)"}`);
	if (stats.rootsSkipped.length > 0) {
		for (const skip of stats.rootsSkipped) console.log(`root skipped: ${display(skip.root)} — ${skip.reason}`);
	}
	console.log("");

	const nameWidth = 46;
	const head = `  ${"entry".padEnd(nameWidth)} ${"bytes".padStart(10)} ${"files".padStart(6)} ${"linked".padStart(6)}  consumers`;
	console.log(head);
	console.log(`  ${"-".repeat(head.length - 2)}`);
	for (const [key, agg] of shown) {
		const name = key.length > nameWidth ? `${key.slice(0, nameWidth - 1)}…` : key;
		const consumerList = [...agg.consumers].map(display);
		const consumersCell =
			consumerList.length === 0
				? values.dangling
					? ""
					: "-"
				: consumerList.length <= 3 || values.consumers
					? consumerList.join(", ")
					: `${consumerList.slice(0, 3).join(", ")} (+${consumerList.length - 3})`;
		console.log(
			`  ${name.padEnd(nameWidth)} ${human(agg.bytes).padStart(10)} ${String(agg.files).padStart(6)} ${String(agg.filesLinked).padStart(6)}  ${consumersCell}`,
		);
	}
	console.log(`  ${"-".repeat(head.length - 2)}`);
	const totalMatching = values.dangling
		? [...entries.values()].filter((agg) => agg.filesLinked === 0).length
		: entries.size;
	if (!values.all && shown.length < totalMatching) {
		console.log(`  (top ${shown.length} of ${totalMatching}${values.dangling ? " dangling" : ""} entries — --all for the rest)`);
	}

	let referencedEntries = 0;
	let referencedBytes = 0;
	let danglingEntries = 0;
	let danglingBytes = 0;
	for (const agg of entries.values()) {
		if (agg.filesLinked > 0) {
			referencedEntries++;
			referencedBytes += agg.bytes;
		} else {
			danglingEntries++;
			danglingBytes += agg.bytes;
		}
	}
	console.log("");
	console.log(`referenced: ${referencedEntries} entries, ${human(referencedBytes)} — attributed to ${[...new Set([...entries.values()].flatMap((a) => [...a.consumers]))].length} consumer dirs`);
	console.log(`dangling:   ${danglingEntries} entries, ${human(danglingBytes)} — the approximate \`uv cache prune\` reclaim set`);
	if (stats.findErrors > 0) {
		console.log(`find errors: ${stats.findErrors} scan(s) exited nonzero (report is a lower bound); first samples:`);
		for (const line of stats.findErrorSamples) console.log(`  ${line}`);
	}
	console.log(`elapsed: ${(stats.elapsedMs / 1000).toFixed(1)}s (concurrency ${concurrency})`);
	return 0;
}

try {
	const code = await main(process.argv.slice(2));
	process.exitCode = code;
} catch (error) {
	if (error instanceof UsageError) {
		console.error(`${PROG}: ${error.message}`);
		console.error(`${PROG}: try --help`);
		process.exitCode = error.code;
	} else {
		console.error(`${PROG}:`, error);
		process.exitCode = 1;
	}
}
