#!/usr/bin/env node
/**
 * gerbera-import.ts — targeted PC-directory import into a running Gerbera
 * via its web API. DRY-RUN BY DEFAULT; --apply queues the imports.
 *
 * Why this exists: Gerbera's web `add` action runs ImportService::doImport
 * on EXACTLY ONE path — a recursive, incremental sync bounded by the path
 * you hand it (existing items untouched, missing items added). It never
 * walks the rest of the library, unlike a container rescan of a big root.
 * That is the whole point: pull the newest /mnt/bitblaster/torrent drops
 * into the server without a whole-tree scan and without touching the
 * nanoshakes/keepstar roots.
 *
 * What `add` does NOT do: prune. Files deleted from disk stay in the DB
 * until a rescan of that subtree runs (gerbera UI scan trigger, or
 * `req_type=autoscan&action=as_run`). Re-adding is always safe: it is an
 * incremental sync, not a duplicate creator.
 *
 * Selection (first match wins):
 *   --name a "star trek" --name b   explicit entry names under --root
 *   --since 30d|--since 2026-08-01  top-level entries with mtime >= cutoff
 *   marker file (default {{DIR}}/state/last-run) — entries newer than the
 *   last successful --apply run. First run needs --since or --name.
 *
 * Auth: reads the account from gerbera's config.xml (server/ui/accounts),
 * then get_sid -> get_token -> login with md5(token+password), exactly the
 * browser handshake (sid travels as the GerberaSID parameter).
 *
 * Runtime note: Debian's /usr/bin/node is built WITHOUT TypeScript
 * support (ERR_NO_TYPESCRIPT, verified nanomachine 2026-11-02: v24.21.0
 * fails, mise node v26.13.0 runs erasable .ts natively). Run via mise
 * node; the gerbera-import user unit pins
 * %h/.local/share/mise/shims/node, verified to resolve under a bare env.
 *
 * Operational caveat (2026-11-02, gerbera v2.5.0-45): a pathological file
 * can pin ITS OWN import task for a long stretch (observed: a 2GB AV1
 * mkv held its task 30+ min at 100% CPU while other queued imports
 * progressed around it — content manager and task processor run separate
 * workers, so the queue list is not FIFO-serial). --timeout bounds the
 * wait; a stuck task can be cancelled from the web UI or with
 * `req_type=tasks&action=cancel&task_id=<id>` and the run re-issued.
 *
 * Usage:
 *   gerbera-import.ts --since 7d                 # dry run: show selection
 *   gerbera-import.ts --since 7d --apply         # queue + wait for drain
 *   gerbera-import.ts --name "star trek" --apply
 *   gerbera-import.ts --apply                    # since last-run marker
 *
 * Exit: 0 ok, 1 runtime failure (add rejected, queue stuck past timeout),
 * 2 usage error.
 */

import { parseArgs } from "node:util";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PROG = "gerbera-import.ts";

class UsageError extends Error {}

interface Entry {
	name: string;
	path: string;
	isDir: boolean;
	mtimeMs: number;
	size: number;
}

interface TaskInfo {
	id?: number;
	text?: string;
}

function usage(): string {
	return `usage: ${PROG} [--apply] [--root DIR] (--name NAME... | --since WHEN | marker)
                 [--api URL] [--config PATH] [--marker PATH]
                 [--timeout SEC] [--poll SEC] [--no-wait]

Queue targeted PC-directory imports into a running Gerbera and wait for
the task queue to drain. DRY-RUN BY DEFAULT: --apply is required to
actually talk to the server; a dry run only lists the selection.

selection (first of --name / --since / marker wins):
  --name NAME     entry name under --root; repeatable
  --since WHEN    top-level entries with mtime >= WHEN; WHEN is Nd/Nh/Nm
                  or YYYY-MM-DD[ HH:MM]
  (marker)        entries strictly newer than the last successful --apply;
                  default marker lives beside this bin at ../state/last-run

options:
  --apply         authenticate and queue the adds
  --root DIR      media root (default /mnt/bitblaster/torrent)
  --api URL       gerbera interface endpoint
                  (default http://[::1]:49152/interface — the v6 loopback)
  --config PATH   gerbera config.xml for the UI account (default
                  /etc/gerbera/config.xml; world-readable on nanomachine)
  --marker PATH   last-run stamp file (default <subsystem>/state/last-run)
  --timeout SEC   give up waiting for the queue after SEC seconds
                  (default 1800 — a season pack's per-file thumbnailing
                  takes tens of minutes); stuck tasks are reported, not
                  cancelled
  --poll SEC      queue poll interval (default 10)
  --no-wait       return once adds are queued
  --help          this help

the gerbera-import.service user unit runs this with --apply.

a successful --apply stamps the marker with the run's START time, so
files landing mid-run are re-considered next run (re-add is an
incremental sync, never a duplicate).
`;
}

function parseWhen(when: string): number {
	const dur = when.match(/^(\d+)\s*([dhms])$/i);
	if (dur) {
		const n = Number(dur[1]);
		const unitMs = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1_000 }[
			dur[2].toLowerCase()
		];
		return Date.now() - n * unitMs;
	}
	const t = Date.parse(when.includes("T") ? when : `${when}T00:00:00`);
	if (Number.isNaN(t))
		throw new UsageError(`--since: cannot parse "${when}"`);
	return t;
}

function human(bytes: number): string {
	const units = ["B", "K", "M", "G", "T"];
	let n = bytes;
	let u = 0;
	while (n >= 1024 && u < units.length - 1) {
		n /= 1024;
		u++;
	}
	return `${n.toFixed(n >= 10 || u === 0 ? 0 : 1)}${units[u]}`;
}

async function main(): Promise<number> {
	const args = parseArgs({
		options: {
			apply: { type: "boolean", default: false },
			root: { type: "string", default: "/mnt/bitblaster/torrent" },
			name: { type: "string", multiple: true },
			since: { type: "string" },
			api: { type: "string", default: "http://[::1]:49152/interface" },
			config: { type: "string", default: "/etc/gerbera/config.xml" },
			marker: { type: "string" },
			timeout: { type: "string", default: "1800" },
			poll: { type: "string", default: "10" },
			"no-wait": { type: "boolean", default: false },
			help: { type: "boolean", short: "h", default: false },
		},
		strict: true,
	}).values;

	if (args.help) {
		process.stdout.write(usage());
		return 0;
	}
	if (Number.isNaN(Number(args.timeout)) || Number(args.timeout) <= 0)
		throw new UsageError(`--timeout: not a positive number: ${args.timeout}`);
	if (Number.isNaN(Number(args.poll)) || Number(args.poll) <= 0)
		throw new UsageError(`--poll: not a positive number: ${args.poll}`);

	const root = args.root;
	const markerPath =
		args.marker ??
		join(dirname(fileURLToPath(import.meta.url)), "..", "state", "last-run");
	const stamp = Date.now(); // selection upper anchor; written on success

	// ---- selection ----
	const dirents = await readdir(root, { withFileTypes: true });
	const entries: Entry[] = [];
	for (const d of dirents) {
		if (d.name.startsWith(".")) continue;
		const path = join(root, d.name);
		const s = await stat(path);
		entries.push({
			name: d.name,
			path,
			isDir: d.isDirectory(),
			mtimeMs: s.mtimeMs,
			size: s.isDirectory() ? 0 : s.size,
		});
	}
	entries.sort((a, b) => b.mtimeMs - a.mtimeMs);

	let picked: Entry[];
	if (args.name?.length) {
		const want = new Set(args.name);
		picked = entries.filter((e) => want.has(e.name));
		const missing = [...want].filter((n) => !picked.some((e) => e.name === n));
		if (missing.length)
			throw new UsageError(
				`--name: not under ${root}: ${missing.map((m) => `"${m}"`).join(", ")}`,
			);
	} else if (args.since) {
		const cutoff = parseWhen(args.since);
		picked = entries.filter((e) => e.mtimeMs >= cutoff);
	} else {
		let prev = 0;
		try {
			prev = Date.parse((await readFile(markerPath, "utf8")).trim());
		} catch {
			throw new UsageError(
				`no marker at ${markerPath}; pass --since or --name for the first run`,
			);
		}
		if (Number.isNaN(prev)) prev = 0;
		picked = entries.filter((e) => e.mtimeMs > prev);
	}

	if (!picked.length) {
		console.log("nothing to import");
		return 0;
	}
	console.log(`selection (${picked.length} entries under ${root}):`);
	for (const e of picked)
		console.log(
			`  ${new Date(e.mtimeMs).toISOString()}  ${e.isDir ? "dir " : human(e.size).padStart(4)}  ${e.name}`,
		);

	if (!args.apply) {
		console.log("dry run — pass --apply to queue these imports");
		return 0;
	}

	// ---- auth ----
	const cfgXml = await readFile(args.config, "utf8");
	const accountsEnabled = /<accounts\b[^>]*\benabled="yes"/.test(cfgXml);
	const acctTag = cfgXml.match(/<account\b[^>]*>/)?.[0] ?? "";
	const username = acctTag.match(/\buser="([^"]*)"/)?.[1];
	const password = acctTag.match(/\bpassword="([^"]*)"/)?.[1];
	if (accountsEnabled && (!username || !password))
		throw new UsageError(
			`accounts enabled but no <account user/password> found in ${args.config}`,
		);

	const apiBase = new URL(args.api);
	const call = async (params: Record<string, string>): Promise<any> => {
		const url = new URL(apiBase);
		url.search = new URLSearchParams(params).toString();
		const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
		if (!res.ok) throw new Error(`HTTP ${res.status} from ${url.pathname}`);
		return res.json();
	};

	const sid: string = (await call({ req_type: "auth", action: "get_sid" }))[
		"GerberaSID"
	];
	if (!sid) throw new Error("get_sid returned no GerberaSID");
	if (accountsEnabled) {
		const tok = await call({
			req_type: "auth",
			action: "get_token",
			GerberaSID: sid,
		});
		const enc = createHash("md5")
			.update(String(tok.token) + password)
			.digest("hex");
		const login = await call({
			req_type: "auth",
			action: "login",
			GerberaSID: sid,
			username: String(username),
			password: enc,
		});
		if (login.success !== true)
			throw new Error("gerbera login rejected the config.xml account");
	}

	// ---- queue the adds ----
	let failures = 0;
	for (const e of picked) {
		const objectId = Buffer.from(e.path, "utf8").toString("hex");
		const out = await call({
			req_type: "add",
			GerberaSID: sid,
			object_id: objectId,
		});
		const ok = out?.success === true;
		if (!ok) failures++;
		console.log(`add ${ok ? "ok  " : "FAIL"} ${e.name}`);
	}
	if (failures) {
		console.error(`${failures} add request(s) rejected`);
		return 1;
	}

	// ---- wait for the queue to drain ----
	if (!args["no-wait"]) {
		const timeoutMs = Number(args.timeout) * 1_000;
		const pollMs = Number(args.poll) * 1_000;
		const deadline = Date.now() + timeoutMs;
		let lastHead = "";
		for (;;) {
			const t = await call({
				req_type: "tasks",
				action: "list",
				GerberaSID: sid,
			});
			const tasks: TaskInfo[] = Array.isArray(t.tasks) ? t.tasks : [];
			if (!tasks.length) break;
			const head = String(tasks[0].text ?? `task ${tasks[0].id}`);
			if (head !== lastHead) {
				console.log(`queue: ${tasks.length} pending — ${head}`);
				lastHead = head;
			}
			if (Date.now() >= deadline) {
				console.error(
					`task queue still busy after ${args.timeout}s — remaining tasks:`,
				);
				for (const task of tasks)
					console.error(`  #${task.id} ${task.text}`);
				console.error(
					"a pathological file can pin its own import task for a long time; " +
						"cancel via the web UI or req_type=tasks&action=cancel&task_id=<id>, " +
						"then re-run (re-add is incremental)",
				);
				return 1;
			}
			await new Promise((r) => setTimeout(r, pollMs));
		}
		console.log("task queue drained");
	}

	// ---- stamp ----
	await mkdir(dirname(markerPath), { recursive: true });
	await writeFile(markerPath, `${new Date(stamp).toISOString()}\n`);
	return 0;
}

try {
	const rc = await main();
	process.exit(rc);
} catch (err) {
	if (err instanceof UsageError) {
		console.error(`${PROG}: ${err.message}\n\n${usage()}`);
		process.exit(2);
	}
	console.error(`${PROG}: ${err instanceof Error ? err.message : err}`);
	process.exit(1);
}
