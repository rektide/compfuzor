/** Shared, fail-closed archive eligibility. A repo's own jj workspace is not an external consumer. */
import { lstat, realpath, readFile } from "node:fs/promises";
import { join, resolve, relative } from "node:path";
import { capture } from "./lib.ts";

async function exists(path: string): Promise<boolean> {
	try { await lstat(path); return true; } catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
		throw error;
	}
}

let active = 0;
const waiting: (() => void)[] = [];
async function jj(path: string, args: string[]): Promise<string | null> {
	if (active >= 8) await new Promise<void>((resolve) => waiting.push(resolve));
	else active++;
	try { return await capture("jj", ["--ignore-working-copy", "--no-pager", "--color=never", "-R", path, ...args], 120_000); }
	finally { const next = waiting.shift(); if (next) next(); else active--; }
}

export async function archivePolicy(path: string): Promise<{ kind: "jj" | "git" | "nonrepo"; flags: string[]; external: boolean }> {
	if (await exists(join(path, ".jj"))) {
		// A workspace whose repository lives elsewhere must not be moved either.
		const repo = await lstat(join(path, ".jj/repo")).catch(() => null);
		if (!repo?.isDirectory() || repo.isSymbolicLink()) return { kind: "jj", flags: ["shared-jj-repository"], external: true };
		try {
			const target = (await readFile(join(path, ".jj/repo/store/git_target"), "utf8")).trim();
			const storage = await realpath(resolve(path, ".jj/repo/store", target));
			const rel = relative(await realpath(path), storage);
			if (rel === ".." || rel.startsWith("../")) return { kind: "jj", flags: ["external-git-storage"], external: true };
		} catch { return { kind: "jj", flags: ["git-storage-error"], external: true }; }
		const output = await jj(path, ["workspace", "list", "-T", `'{' ++ '"name":' ++ json(name) ++ ',"root":' ++ if(root, json(root.absolute()), 'null') ++ '}' ++ "\\n"`]);
		if (output === null) return { kind: "jj", flags: ["jj-workspace-error"], external: true };
		try {
			const workspaces = output.trim().split("\n").map((line) => JSON.parse(line));
			const here = await realpath(path);
			// Multiple entries always protect the repo, including forgotten/stale consumers.
			if (workspaces.length !== 1) return { kind: "jj", flags: ["external-workspaces"], external: true };
			const workspace = workspaces[0];
			if (workspace.root !== null && workspace.root !== undefined) {
				if (await realpath(workspace.root) !== here) return { kind: "jj", flags: ["external-workspaces"], external: true };
			} else if (workspace.name !== "default") return { kind: "jj", flags: ["unknown-workspace-root"], external: true };
		} catch { return { kind: "jj", flags: ["jj-workspace-error"], external: true }; }
		for (const suffix of [".git", ".git/worktrees", ".git/objects/info/alternates"]) {
			if (!await exists(join(path, suffix))) continue;
			const info = await lstat(join(path, suffix));
			if (suffix !== ".git" || !info.isDirectory() || info.isSymbolicLink()) return { kind: "jj", flags: ["shared-git-storage"], external: true };
		}
		const local = await jj(path, ["log", "--no-graph", "-r", 'remote_bookmarks().. ~ (working_copies() & empty() & description(""))', "-T", 'commit_id ++ "\\n"']);
		const diff = await capture("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "-C", path, "status", "--porcelain", "--untracked-files=all"], 120_000);
		const flags: string[] = [];
		if (local === null) flags.push("jj-log-error"); else if (local.trim()) flags.push("local-jj-commits");
		if (diff === null) flags.push("git-error"); else if (diff.trim()) flags.push("dirty-status");
		const stashes = await capture("git", ["--no-optional-locks", "-C", path, "stash", "list"], 60_000);
		if (stashes === null) flags.push("git-error"); else if (stashes.trim()) flags.push("stashes");
		return { kind: "jj", flags, external: false };
	}
	if (!await exists(join(path, ".git"))) return { kind: "nonrepo", flags: ["nonrepo"], external: false };
	const gitDir = await lstat(join(path, ".git"));
	if (!gitDir.isDirectory() || gitDir.isSymbolicLink() || await exists(join(path, ".git/worktrees")) || await exists(join(path, ".git/objects/info/alternates"))) {
		return { kind: "git", flags: ["shared-git-storage"], external: true };
	}
	const flags: string[] = [];
	for (const [flag, args] of [["dirty-status", ["status", "--porcelain", "--untracked-files=all"]], ["unpushed", ["log", "--all", "--not", "--remotes", "--oneline"]], ["stashes", ["stash", "list"]]] as const) {
		const out = await capture("git", ["--no-optional-locks", "-C", path, ...args], 120_000);
		if (out === null) flags.push("git-error"); else if (out.trim()) flags.push(flag);
	}
	return { kind: "git", flags, external: false };
}
