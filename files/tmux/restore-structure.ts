#!/usr/bin/env node
// Structure-only tmux-resurrect restore, shipped by tmux-resurrect.etc.pb
// via files/tmux/ (raw bin copy: node >= 23.6, type stripping).
//
// Restores every session, window, and pane from a resurrect snapshot --
// working directories, layouts, titles, zoom/active state, and captured
// pane contents -- but never relaunches programs. tmux-resurrect decides
// what to relaunch from the last two fields of each `pane` line
// (`pane_command`, `pane_full_command`); we restore from a munged copy
// with those fields blanked, so no @resurrect-processes setting can make
// the restore launch anything. As a second guard, @resurrect-processes is
// set to 'false' for the duration of the restore.
//
// Grouped duplicate sessions are never restored: `grouped_session` lines
// are second/third/... views of a base session (largely accreted by
// repeated restores' `_NAME-N` naming churn). Their content lives in the
// base session's own pane/window lines, so dropping the lines loses
// nothing; only the base session comes back.
//
// Usage (from inside a tmux session):
//   restore-structure.ts [--dry-run] [--force] [--omit SESSION...] [SNAPSHOT]
//     SNAPSHOT  a resurrect .txt file, or a directory holding `last`
//               (e.g. a resurrect.bak-* backup dir). Default: the live `last`.
//     --omit    session name to leave out of the restore (repeatable,
//               comma-separated lists accepted).
//     --force   bypass the destructive-restore guard (or set
//               RESTORE_STRUCTURE_BYPASS=1|true|yes).
//
// Guard: when the server has a single pane (restore-from-scratch mode),
// tmux-resurrect REPLACES pre-existing panes -- the pane running this
// script would be killed mid-restore. The script refuses in that case
// unless the endangered session is not part of the (filtered) snapshot.
// Escape hatches: run from a session absent from the snapshot, --omit it,
// or --force.
//
// Background behavior: resurrect drives the attached client through the
// restored sessions (selecting active panes, then the snapshot's recorded
// client state). This script returns your client to the session you ran
// it from once the restore finishes, so the restore stays in the
// background; expect some view churn while it runs.
//
// Pane contents still come back: resurrect creates content-bearing panes
// with `cat <contents-file>; exec <default-command>`, so apart from that
// transient cat every pane ends in the default shell.

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const PROG = "restore-structure.ts";

function die(msg: string): never {
	console.error(`${PROG}: ${msg}`);
	process.exit(1);
}

function nodeMajor(): number {
	return Number.parseInt(process.versions.node.split(".")[0] ?? "0", 10);
}

if (nodeMajor() < 23) {
	die(`node >= 23.6 required to run TypeScript directly (found ${process.versions.node})`);
}

function tmux(args: string[], mustSucceed = true): string {
	const r = spawnSync("tmux", args, { encoding: "utf8" });
	if (r.error) die(`cannot run tmux: ${r.error.message}`);
	if (mustSucceed && r.status !== 0) die(`tmux ${args.join(" ")} failed (${r.status})`);
	return r.stdout.trimEnd();
}

const option = (name: string): string => tmux(["show-option", "-gqv", name], false);

function expandHome(p: string): string {
	return p === "~" || p.startsWith("~/") ? homedir() + p.slice(1) : p;
}

function relink(linkPath: string, target: string): void {
	const tmp = `${linkPath}.tmp-${process.pid}`;
	fs.rmSync(tmp, { force: true });
	fs.symlinkSync(target, tmp);
	fs.renameSync(tmp, linkPath);
}

// ---- args ----
const usage = `${PROG}: usage: [--dry-run] [--force] [--omit SESSION...] [SNAPSHOT]`;
const parsed = (() => {
	try {
		return parseArgs({
			allowPositionals: true,
			strict: true,
			options: {
				"dry-run": { type: "boolean" },
				force: { type: "boolean", short: "f" },
				omit: { type: "string", multiple: true },
			},
		});
	} catch (err) {
		die(`${err instanceof Error ? err.message : String(err)}\n${usage}`);
	}
})();
const dryRun = parsed.values["dry-run"] === true;
const force =
	parsed.values.force === true ||
	/^(1|true|yes)$/i.test(process.env.RESTORE_STRUCTURE_BYPASS ?? "");
const omitValues = parsed.values.omit ?? [];
const omit = new Set(omitValues.flatMap((v) => v.split(",")).filter(Boolean));
if (omitValues.length > 0 && omit.size === 0) {
	die(`--omit needs a session name\n${usage}`);
}
const snapshotArg = parsed.positionals[0];
if (parsed.positionals.length > 1) {
	die(`unexpected argument ${parsed.positionals[1]}\n${usage}`);
}

if (!process.env.TMUX) die("run from inside a tmux session");

const restoreScript = option("@resurrect-restore-script-path");
if (!restoreScript || !fs.existsSync(restoreScript)) {
	die("install and initialize tmux-resurrect with your plugin manager first");
}

const dir = expandHome(option("@resurrect-dir") || "~/.tmux/resurrect");

let src = snapshotArg ?? join(dir, "last");
if (fs.existsSync(src) && fs.statSync(src).isDirectory()) src = join(src, "last");
if (!fs.existsSync(src)) die(`snapshot not found: ${src}`);
src = fs.realpathSync(src);

// ---- filter + munge ----
// Omitted sessions drop their pane/window lines; state lines referencing
// them are dropped too (they would switch-client into sessions that no
// longer get restored). Grouped duplicate sessions are dropped entirely
// (see header).
// Munge: blank pane_command (field 10) and pane_full_command (field 11).
// ":" is resurrect's own "no command" marker for field 11; its process
// restore only considers pane lines where field 11 differs from ":".
const inOmit = (session: string | undefined): boolean =>
	session !== undefined && omit.has(session);

const lines = fs.readFileSync(src, "utf8").split("\n");
const sessions = new Set<string>();
const snapshotSessions = new Set<string>();
let windows = 0;
let panes = 0;
let suppressed = 0;
let grouped = 0;

const munged = lines.filter((line) => {
	const f = line.split("\t");
	if (f[0] === "pane" || f[0] === "window") snapshotSessions.add(f[1] ?? "");
	if (f[0] === "pane" || f[0] === "window") return !inOmit(f[1]);
	if (f[0] === "state") return !inOmit(f[1]) && !inOmit(f[2]);
	if (f[0] === "grouped_session") {
		grouped += 1;
		return false;
	}
	return true;
}).map((line) => {
	if (line.startsWith("window\t")) windows += 1;
	if (!line.startsWith("pane\t")) return line;
	const f = line.split("\t");
	if (f.length < 11) return line; // unexpected shape; leave untouched
	panes += 1;
	sessions.add(f[1] ?? "");
	if (f[10] !== ":") suppressed += 1;
	f[9] = "";
	f[10] = ":";
	return f.join("\t");
});

for (const name of omit) {
	if (!snapshotSessions.has(name)) {
		console.error(`${PROG}: note: --omit ${name}: no such session in snapshot`);
	}
}

const mungedName = `structure-${basename(src)}`;
const mungedPath = resolve(dir, mungedName);
const lastPath = join(dir, "last");

console.log(
	`${PROG}: ${sessions.size} sessions, ${windows} windows, ${panes} panes from ${basename(src)}`,
);
if (omit.size > 0) {
	console.log(`${PROG}: omitting ${omit.size} session(s): ${[...omit].join(", ")}`);
}
console.log(`${PROG}: suppressing ${suppressed} program relaunch(es)`);
if (grouped > 0) {
	console.log(`${PROG}: dropping ${grouped} grouped duplicate session(s)`);
}

// ---- destructive-restore guard ----
// Mirrors resurrect's restore_from_scratch detection (single pane
// server-wide): pre-existing panes are replaced, killing the pane this
// script runs in (and resurrect also kills a session literally named "0").
const totalPanes = tmux(["list-panes", "-a", "-F", "#S"]).split("\n").filter(Boolean).length;
const currentSession = tmux(["display-message", "-p", "#S"]);
const endangered =
	totalPanes <= 1 && (sessions.has(currentSession) || currentSession === "0");
if (endangered) {
	const reason =
		`restore-from-scratch would replace the pane you are running in ` +
		`(single pane on the server, session "${currentSession}" is in the snapshot)`;
	if (dryRun) {
		console.error(`${PROG}: guard: would refuse: ${reason} (bypass: --force)`);
	} else if (!force) {
		die(
			`${reason}\n` +
				`${PROG}: run from a session absent from the snapshot ` +
				(`(tmux new-session -d -s helper), --omit ${currentSession}, ` +
					"or --force to accept the interrupted restore"),
		);
	} else {
		console.error(`${PROG}: warning: --force: ${reason}`);
	}
}

if (dryRun) {
	console.log(`${PROG}: dry run: would restore via ${mungedPath} (no changes made)`);
	process.exit(0);
}

const interval = Number.parseInt(option("@continuum-save-interval") || "15", 10);
if (interval > 0) {
	console.error(
		`${PROG}: warning: continuum auto-save is armed (${interval}m); an auto-save ` +
			"during the restore would repoint 'last'. Consider freezing first: " +
			"tmux set-option -g @continuum-save-interval 0",
	);
}

// ---- restore via munged copy ----
const prevLast = fs.existsSync(lastPath) ? fs.realpathSync(lastPath) : null;
const prevProcesses = option("@resurrect-processes");

fs.writeFileSync(mungedPath, munged.join("\n"));
relink(lastPath, mungedName);
console.log(
	`${PROG}: 'last' -> ${mungedName} (was ${prevLast ? basename(prevLast) : "unset"})`,
);

tmux(["set-option", "-g", "@resurrect-processes", "false"]);

const sessionExists = (name: string): boolean =>
	spawnSync("tmux", ["has-session", "-t", name]).status === 0;

const undo = (): void => {
	if (prevProcesses === "") tmux(["set-option", "-gu", "@resurrect-processes"], false);
	else tmux(["set-option", "-g", "@resurrect-processes", prevProcesses], false);
	if (prevLast) relink(lastPath, basename(prevLast));
	// Background behavior: resurrect walked the client through restored
	// sessions (active panes, then the snapshot's recorded client state);
	// put the client back where this script started from.
	if (currentSession && sessionExists(currentSession)) {
		tmux(["switch-client", "-t", currentSession], false);
	}
};
for (const sig of ["SIGHUP", "SIGINT", "SIGTERM"] as const) {
	process.on(sig, () => {
		undo();
		process.exit(143);
	});
}

let status = 0;
try {
	const r = spawnSync(restoreScript, { stdio: "inherit" });
	if (r.error) die(`cannot run ${restoreScript}: ${r.error.message}`);
	status = r.status ?? 1;
} finally {
	undo();
}

console.log(`${PROG}: 'last' restored to ${prevLast ? basename(prevLast) : "unset"}`);
if (currentSession && sessionExists(currentSession)) {
	console.log(`${PROG}: client returned to ${currentSession}`);
}
if (status !== 0) die(`resurrect restore exited ${status}`);
console.log(
	`${PROG}: structure restored; panes hold your default shell (no programs launched)`,
);
