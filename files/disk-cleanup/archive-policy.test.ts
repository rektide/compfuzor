import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, readlink } from "node:fs/promises";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { archivePolicy } from "./archive-policy.ts";

test("own jj workspace is movable; external workspace and local work are protected", async () => {
	const tmp = await mkdtemp("/tmp/opencode/archive-policy-");
	const upstream = join(tmp, "upstream");
	const root = join(tmp, "archive");
	const repo = join(root, "org/repo");
	await mkdir(join(root, "org"), { recursive: true });
	const run = (bin: string, args: string[]) => execFileSync(bin, args, { env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1" }, stdio: "pipe" }).toString();
	run("git", ["init", upstream]);
	await writeFile(join(upstream, "file"), "content\n");
	run("git", ["-C", upstream, "add", "."]);
	run("git", ["-C", upstream, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "initial"]);
	run("git", ["clone", upstream, repo]);
	run("jj", ["git", "init", "--colocate", repo]);
	assert.deepEqual(await archivePolicy(repo), { kind: "jj", flags: [], external: false });
	await writeFile(join(repo, "untracked"), "precious\n");
	assert.ok((await archivePolicy(repo)).flags.includes("dirty-status"));
	run("jj", ["-R", repo, "describe", "-m", "local intent must not be overlooked"]);
	assert.ok((await archivePolicy(repo)).flags.includes("local-jj-commits"));
	run("jj", ["-R", repo, "workspace", "add", join(tmp, "outside")]);
	assert.equal((await archivePolicy(repo)).external, true);
	const report = run("node", ["files/disk-cleanup/status-archive.ts", "--root", root, "--no-cache", "--threshold", "1"]);
	assert.match(report, /external\/shared|backing other workspaces/);
	assert.match(report, /external-workspaces/);
	// Retain fixtures for inspection, including the simulated external workspace.
	console.log(`fixtures retained: ${tmp}`);
});

test("mover copies ignored data and jj metadata, verifies checksums, and leaves repo symlink", async () => {
	const tmp = await mkdtemp("/tmp/opencode/archive-move-test-");
	const root = join(tmp, "archive");
	const dest = join(tmp, "destination");
	const repo = join(root, "org/repo");
	await mkdir(repo, { recursive: true });
	await mkdir(dest);
	await mkdir(join(tmp, "bin"));
	await writeFile(join(tmp, "bin/ssh"), '#!/bin/sh\nif [ "$1" = "-o" ]; then shift 2; fi\nshift\ncase "$*" in rsync*) if [ -n "$CORRUPT_FILE" ]; then printf "corrupted payload\\n" > "$CORRUPT_FILE"; fi;; esac\nexec sh -c "$*"\n', { mode: 0o755 });
	const env = { ...process.env, PATH: `${tmp}/bin:${process.env.PATH}` };
	const run = (bin: string, args: string[]) => execFileSync(bin, args, { env, stdio: "pipe" }).toString();
	run("git", ["init", repo]);
	await writeFile(join(repo, ".gitignore"), "ignored\n");
	run("git", ["-C", repo, "add", "."]);
	run("git", ["-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-m", "initial"]);
	run("git", ["-C", repo, "update-ref", "refs/remotes/origin/main", "HEAD"]);
	run("jj", ["git", "init", "--colocate", repo]);
	await writeFile(join(repo, "ignored"), "ignored but precious\n");
	let output: string;
	try { output = run("node", ["files/disk-cleanup/archive-move.ts", "--apply", "--root", root, "--dest-root", dest, "--host", "fixture", "org/repo"]); }
	catch (error) { console.error((error as { stdout: Buffer }).stdout.toString()); throw error; }
	assert.match(output, /1\/1 ok/);
	assert.equal(await readlink(repo), join(dest, "org/repo"));
	assert.equal(await readFile(join(repo, "ignored"), "utf8"), "ignored but precious\n");
	assert.deepEqual(await archivePolicy(repo), { kind: "jj", flags: [], external: false });
	// Same file count/HEAD/status is insufficient: corrupt an ignored file on
	// the receiving side and prove the local copy is retained.
	const repo2 = join(root, "org/repo2");
	run("git", ["clone", repo, repo2]);
	await writeFile(join(repo2, "ignored"), "original payload\n");
	const result = await import("node:child_process").then(({ spawnSync }) => spawnSync("node", ["files/disk-cleanup/archive-move.ts", "--apply", "--root", root, "--dest-root", dest, "--host", "fixture", "org/repo2"], { env: { ...env, CORRUPT_FILE: join(dest, "org/repo2/ignored") }, encoding: "utf8" }));
	assert.equal(result.status, 1);
	assert.match(result.stdout, /checksum\/metadata verification failed/);
	assert.equal(await readFile(join(repo2, "ignored"), "utf8"), "original payload\n");
	// Explicit resume must not overwrite a mismatching destination either.
	const resume = ["files/disk-cleanup/archive-move.ts", "--apply", "--verify-existing", "--root", root, "--dest-root", dest, "--host", "fixture", "org/repo2"];
	const { spawnSync } = await import("node:child_process");
	const mismatch = spawnSync("node", resume, { env, encoding: "utf8" });
	assert.equal(mismatch.status, 1);
	assert.match(mismatch.stdout, /checksum\/metadata verification failed/);
	assert.equal(await readFile(join(repo2, "ignored"), "utf8"), "original payload\n");
	run("cp", ["-p", join(repo2, "ignored"), join(dest, "org/repo2/ignored")]);
	assert.match(run("node", resume), /1\/1 ok/);
	assert.equal(await readlink(repo2), join(dest, "org/repo2"));
	console.log(`fixtures retained: ${tmp}`);
});
