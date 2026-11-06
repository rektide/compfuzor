import { constants, type BigIntStats } from "node:fs";
import { lstat, open, readdir, readFile, realpath, rename, unlink } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export interface Entry {
  path: string;
  size: string;
  mtimeNs: string;
  sha256: string;
  hashedAt: string;
}

export interface BackupMap {
  version: 1;
  algorithm: "sha256";
  root: string;
  createdAt: string;
  updatedAt: string;
  fullScanAt: string | null;
  entries: Entry[];
}

function timestamp(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function safeRelative(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    !isAbsolute(value) &&
    !value.includes("\0") &&
    value.split(sep).every((part) => part !== "" && part !== "." && part !== "..")
  );
}

/** Fail closed: a partial or foreign map must not certify any backup. */
export async function loadMap(file: string): Promise<BackupMap> {
  const data = JSON.parse(await readFile(file, "utf8"));
  if (
    !data ||
    data.version !== 1 ||
    data.algorithm !== "sha256" ||
    typeof data.root !== "string" ||
    !isAbsolute(data.root) ||
    !timestamp(data.createdAt) ||
    !timestamp(data.updatedAt) ||
    !(data.fullScanAt === null || timestamp(data.fullScanAt)) ||
    !Array.isArray(data.entries)
  ) {
    throw new Error(`${file}: unsupported or invalid backup map`);
  }
  const paths = new Set<string>();
  for (const entry of data.entries) {
    if (
      !entry ||
      !safeRelative(entry.path) ||
      paths.has(entry.path) ||
      typeof entry.size !== "string" ||
      !/^(0|[1-9]\d*)$/.test(entry.size) ||
      typeof entry.mtimeNs !== "string" ||
      !/^-?\d+$/.test(entry.mtimeNs) ||
      typeof entry.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(entry.sha256) ||
      !timestamp(entry.hashedAt)
    ) {
      throw new Error(`${file}: invalid or duplicate map entry`);
    }
    paths.add(entry.path);
  }
  return data;
}

function unchanged(a: BigIntStats, b: BigIntStats): boolean {
  return (
    a.dev === b.dev &&
    a.ino === b.ino &&
    a.size === b.size &&
    a.mtimeNs === b.mtimeNs &&
    a.ctimeNs === b.ctimeNs
  );
}

/** Hash every byte. Do not follow a final symlink or read a FIFO/device. */
export async function hashFile(file: string): Promise<Entry> {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = await handle.stat({ bigint: true });
    if (!before.isFile()) throw new Error(`${file}: not a regular file`);
    const hash = createHash("sha256");
    const buffer = Buffer.allocUnsafe(1024 * 1024);
    let count = 0n;
    while (true) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
      count += BigInt(bytesRead);
    }
    const after = await handle.stat({ bigint: true });
    const atPath = await lstat(file, { bigint: true });
    if (count !== before.size || !unchanged(before, after) || !unchanged(after, atPath)) {
      throw new Error(`${file}: changed while hashing; retry on a quiet tree`);
    }
    return {
      path: file,
      size: before.size.toString(),
      mtimeNs: before.mtimeNs.toString(),
      sha256: hash.digest("hex"),
      hashedAt: new Date().toISOString(),
    };
  } finally {
    await handle.close();
  }
}

/** Includes hidden files and hard links; skips symlinks and special files. */
export async function* walkFiles(root: string): AsyncGenerator<string> {
  if (!(await lstat(root)).isDirectory()) throw new Error(`${root}: not a real directory`);
  const entries = await readdir(root, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const file = join(root, entry.name);
    if (entry.isDirectory()) yield* walkFiles(file);
    else if (entry.isFile()) yield file;
  }
}

function inScope(path: string, scope: string): boolean {
  return scope === "" || path === scope || path.startsWith(scope + sep);
}

async function atomicWrite(file: string, map: BackupMap): Promise<void> {
  const temporary = join(dirname(file), `.${basename(file)}.${randomUUID()}.tmp`);
  const handle = await open(temporary, "wx", 0o600);
  try {
    await handle.writeFile(JSON.stringify(map, null, 2) + "\n");
    await handle.sync();
  } catch (error) {
    await unlink(temporary);
    throw error;
  } finally {
    await handle.close();
  }
  try {
    await rename(temporary, file);
  } catch (error) {
    await unlink(temporary);
    throw error;
  }
}

export interface UpdateOptions {
  subdir?: string;
  rehash?: boolean;
  allowEmpty?: boolean;
}

export interface UpdateResult {
  files: number;
  kept: number;
  hashed: number;
  dropped: number;
  scope: string;
}

export async function updateMap(
  root: string,
  file: string,
  options: UpdateOptions = {},
): Promise<UpdateResult> {
  root = await realpath(root);
  if (!(await lstat(root)).isDirectory()) throw new Error(`${root}: not a directory`);
  // Canonicalize the parent too: aliases must use the same lock and safety boundary.
  file = join(await realpath(dirname(resolve(file))), basename(file));
  const mapRelative = relative(root, file);
  if (
    mapRelative === "" ||
    (!mapRelative.startsWith(".." + sep) && mapRelative !== ".." && !isAbsolute(mapRelative))
  ) {
    throw new Error("Keep the map outside the destination tree");
  }
  if (options.subdir !== undefined && !safeRelative(options.subdir)) {
    throw new Error("--subdir must be a normalized relative directory (no . or .. components)");
  }
  const scope = options.subdir ?? "";
  // Reject symlinked intermediate components, including links staying inside root.
  let scanRoot = root;
  for (const part of scope === "" ? [] : scope.split(sep)) {
    scanRoot = join(scanRoot, part);
    if (!(await lstat(scanRoot)).isDirectory())
      throw new Error(`${scanRoot}: not a real directory`);
  }
  const lockFile = file + ".lock";
  const lock = await open(lockFile, "wx", 0o600);
  try {
    let old: BackupMap | undefined;
    try {
      old = await loadMap(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    if (old && old.root !== root)
      throw new Error(`Map belongs to ${old.root}, not ${root}; create a separate map`);
    if (!old && scope !== "") throw new Error("Create a whole-tree map before using --subdir");
    const previous = new Map(old?.entries.map((entry) => [entry.path, entry]) ?? []);
    const entries = new Map([...previous].filter(([path]) => !inScope(path, scope)));
    let kept = 0;
    let hashed = 0;
    for await (const path of walkFiles(scanRoot)) {
      const rel = relative(root, path);
      const stat = await lstat(path, { bigint: true });
      if (!stat.isFile()) throw new Error(`${path}: file type changed during scan`);
      const prev = previous.get(rel);
      let entry: Entry;
      if (
        !options.rehash &&
        prev &&
        prev.size === stat.size.toString() &&
        prev.mtimeNs === stat.mtimeNs.toString()
      ) {
        entry = prev;
        kept++;
      } else {
        entry = { ...(await hashFile(path)), path: rel };
        hashed++;
      }
      entries.set(rel, entry);
    }
    if (
      kept + hashed === 0 &&
      [...previous.keys()].some((path) => inScope(path, scope)) &&
      !options.allowEmpty
    ) {
      throw new Error(
        "Refusing to empty a populated scope (unmounted drive?); inspect, then use --allow-empty if intended",
      );
    }
    const now = new Date().toISOString();
    const map: BackupMap = {
      version: 1,
      algorithm: "sha256",
      root,
      createdAt: old?.createdAt ?? now,
      updatedAt: now,
      fullScanAt: scope === "" ? now : old!.fullScanAt,
      entries: [...entries.values()].sort((a, b) =>
        a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
      ),
    };
    await atomicWrite(file, map);
    const dropped = [...previous.keys()].filter(
      (path) => inScope(path, scope) && !entries.has(path),
    ).length;
    return { files: entries.size, kept, hashed, dropped, scope: scope || "." };
  } finally {
    await lock.close();
    await unlink(lockFile);
  }
}

export interface Match {
  index: string;
  root: string;
  path: string;
  hashedAt: string;
}

export async function destinationHashes(files: string[]): Promise<Map<string, Match[]>> {
  const hashes = new Map<string, Match[]>();
  for (const index of new Set(files.map((file) => resolve(file)))) {
    const map = await loadMap(index);
    console.error(
      `${index}: ${map.entries.length} files; updated ${map.updatedAt}; full scan ${map.fullScanAt ?? "never"}`,
    );
    for (const entry of map.entries) {
      const key = `${entry.size}:${entry.sha256}`;
      const matches = hashes.get(key) ?? [];
      matches.push({ index, root: map.root, path: entry.path, hashedAt: entry.hashedAt });
      hashes.set(key, matches);
    }
  }
  return hashes;
}
