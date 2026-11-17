/**
 * Full-content fclones scans, versioned destination maps, and offline lookups.
 * TypeScript manages paths, validation, and publication; fclones reads and hashes
 * file contents.
 * @module
 */
import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";
import { lstat, open, readFile, realpath, rename, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const digest = /^[a-f0-9]{64}$/;

/** One path reported by fclones. Identical files can have separate entries. */
export interface Entry {
  /** Absolute in a scan result; relative to the destination root in a saved map. */
  path: string;
  /** File size in bytes. */
  size: number;
  /** Full-content BLAKE3 digest as lowercase hexadecimal. */
  hash: string;
  /** Report timestamp, not necessarily the time the contents were read if cached. */
  scannedAt: string;
}

/** Version 1 of the persisted map. It can be read without mounting `root`. */
export interface BackupMap {
  version: 1;
  algorithm: "fclones-blake3";
  /** Canonical absolute destination directory. Updates must use the same root. */
  root: string;
  createdAt: string;
  /** Time of the most recent publication, including subdirectory refreshes. */
  updatedAt: string;
  /** Time of the last whole-tree publication, unchanged by a subdirectory refresh. */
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

/**
 * Read and validate a saved map without accessing its destination directory.
 *
 * @param file - Path to a destination map JSON file.
 * @throws If the file cannot be read or the map format, metadata, or entries are invalid.
 * Duplicate path entries are errors, not silently merged.
 */
export async function loadMap(file: string): Promise<BackupMap> {
  const data = JSON.parse(await readFile(file, "utf8"));
  if (
    !data ||
    data.version !== 1 ||
    data.algorithm !== "fclones-blake3" ||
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
      !Number.isSafeInteger(entry.size) ||
      entry.size < 0 ||
      typeof entry.hash !== "string" ||
      !digest.test(entry.hash) ||
      !timestamp(entry.scannedAt)
    ) {
      throw new Error(`${file}: invalid or duplicate map entry`);
    }
    paths.add(entry.path);
  }
  return data;
}

/**
 * Decode the STFU-8 layer inside a fclones JSON path.
 * @throws If the escapes are malformed or the Unix filename is not valid UTF-8.
 */
function decodePath(encoded: string): string {
  const bytes = encoded.split(/(\\(?:\\|[nrt]|x[0-9a-fA-F]{2}|u[0-9a-fA-F]{6}))/u);
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    Buffer.concat(
      bytes.map((part, index) => {
        if (index % 2 === 0) {
          if (part.includes("\\")) throw new Error("Unrecognized fclones path escape");
          return Buffer.from(part);
        }
        const byte = { "\\": 92, n: 10, r: 13, t: 9 }[part[1]!];
        if (byte !== undefined) return Buffer.from([byte]);
        const value = Number.parseInt(part.slice(2), 16);
        if (value > 255) throw new Error("Invalid Unix path escape in fclones report");
        return Buffer.from([value]);
      }),
    ),
  );
}

/**
 * Ask fclones to scan regular files, including singletons and empty files.
 * The read-only identity transform selects fclones' full-stream grouping path:
 * Node receives the JSON report, not the original file contents.
 *
 * @param paths - Absolute file or directory paths to scan.
 * @param cache - Opt into fclones' metadata-based cache instead of forcing fresh reads.
 * @returns Validated scan entries, sorted by absolute path.
 * @throws If fclones fails, reports a scan warning, or returns invalid or incomplete data.
 * Warnings about extent mapping alone do not invalidate a scan.
 */
export async function scan(paths: string[], cache = false): Promise<Entry[]> {
  const fclones = process.env.FCLONES_BIN ?? fileURLToPath(new URL("./fclones", import.meta.url));
  // The identity transform selects fclones' full-stream pipeline rather than
  // its duplicate-only size/prefix/suffix pipeline. With no $IN or $OUT, the
  // subprocess receives an open file as stdin and never writes to the tree.
  const child = spawn(
    fclones,
    [
      "--progress=false",
      "group",
      "--format",
      "json",
      "--rf-over",
      "0",
      "--min",
      "0",
      "--hidden",
      "--no-ignore",
      "--match-links",
      "--hash-fn",
      "blake3",
      "--transform",
      "/bin/cat",
      ...(cache ? ["--cache"] : []),
      "--",
      ...paths,
    ],
    { stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NO_COLOR: "1" } },
  );
  const exit = new Promise<number | null>((resolve, reject) => {
    child.once("error", reject);
    child.once("close", resolve);
  });
  const [code, stdout, stderr] = await Promise.all([exit, text(child.stdout), text(child.stderr)]);
  if (stderr) process.stderr.write(stderr);
  const incomplete = stderr
    .split("\n")
    .some(
      (line) =>
        /\bfclones:\s+(warn|error): /.test(line) &&
        !/warn: (File system .* doesn't support FIEMAP|Failed to fetch file extents mapping|Too many errors trying to fetch file extent mappings)/.test(
          line,
        ),
    );
  if (code !== 0 || incomplete) throw new Error("fclones did not complete a clean scan");

  const report = JSON.parse(stdout);
  if (!Array.isArray(report?.groups) || !timestamp(report.header?.timestamp)) {
    throw new Error("Invalid fclones JSON report");
  }
  const entries = new Map<string, Entry>();
  for (const group of report.groups) {
    if (
      !Number.isSafeInteger(group?.file_len) ||
      group.file_len < 0 ||
      typeof group.file_hash !== "string" ||
      !digest.test(group.file_hash) ||
      !Array.isArray(group.files) ||
      group.files.length === 0
    ) {
      throw new Error("Invalid fclones group");
    }
    for (const encoded of group.files) {
      if (typeof encoded !== "string") throw new Error("Invalid fclones path");
      const path = decodePath(encoded);
      if (!isAbsolute(path) || resolve(path) !== path || path.includes("\0") || entries.has(path)) {
        throw new Error(`Invalid or duplicate fclones path: ${JSON.stringify(path)}`);
      }
      entries.set(path, {
        path,
        size: group.file_len,
        hash: group.file_hash,
        scannedAt: report.header.timestamp,
      });
    }
  }
  const selected = stderr.match(
    /\bfclones:\s+info: Found (\d+) \([^\n]*\) files matching selection criteria/,
  );
  if (
    entries.size !== report.header.stats?.total_file_count ||
    !selected ||
    entries.size !== Number(selected[1])
  ) {
    throw new Error("Incomplete fclones report: selected and reported file counts differ");
  }
  return [...entries.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** Match a root-relative path at a directory boundary; an empty scope means the whole tree. */
function inScope(path: string, scope: string): boolean {
  return scope === "" || path === scope || path.startsWith(scope + sep);
}

/** Publish through a private, synced sibling file and atomic rename; does not sync the directory. */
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

/** Options for a whole-tree or scoped destination refresh. */
export interface UpdateOptions {
  /** Existing real directory relative to the root. Omit for a whole-tree scan. */
  subdir?: string;
  /** Allow fclones to reuse cached hashes. Defaults to a fresh content scan. */
  cache?: boolean;
  /** Permit a successful empty scan to clear previously populated entries in scope. */
  allowEmpty?: boolean;
}

/** Counts from a successful map publication. */
export interface UpdateResult {
  /** Total entries in the new map, including entries retained outside the scope. */
  files: number;
  /** Entries reported in this scan, including cache hits if enabled. */
  scanned: number;
  /** Previous entries in scope that were not found in the new scan. */
  dropped: number;
  /** The scanned root-relative directory, or `.` for the whole destination. */
  scope: string;
}

/**
 * Create or refresh a map under an exclusive sibling lock. A scoped refresh
 * replaces only entries in that subtree; a failed scan leaves the map intact.
 *
 * @param root - Destination directory; resolved to its canonical path.
 * @param file - Map path outside the destination tree, with an existing parent directory.
 * @param options - Scope, cache, and empty-scan controls.
 * @returns The published map's file counts and refreshed scope.
 * @throws On lock contention, invalid root or scope, a failed scan or write,
 * or a populated scope unexpectedly coming back empty.
 */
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
    const scanned = await scan([scanRoot], options.cache);
    for (const entry of scanned) {
      const path = relative(root, entry.path);
      if (!safeRelative(path) || !inScope(path, scope))
        throw new Error(`Path outside scan: ${entry.path}`);
      entries.set(path, { ...entry, path });
    }
    if (
      scanned.length === 0 &&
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
      algorithm: "fclones-blake3",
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
    return { files: entries.size, scanned: scanned.length, dropped, scope: scope || "." };
  } finally {
    await lock.close();
    await unlink(lockFile);
  }
}

/** Historical destination location from a saved map, not a live file check. */
export interface Match {
  /** Absolute path to the map that reported the match. */
  index: string;
  root: string;
  /** Destination path relative to `root`. */
  path: string;
  scannedAt: string;
}

/**
 * Build an offline lookup keyed by `${size}:${hash}`. Keep every matching
 * location across the supplied maps, and report each map's scan age to stderr.
 *
 * @param files - Paths to destination maps. Paths resolving lexically to the same absolute path are read once.
 * @returns Saved matches across all maps, without accessing any destination tree.
 * @throws If any supplied map cannot be read or validated. No partial lookup is returned.
 */
export async function destinationHashes(files: string[]): Promise<Map<string, Match[]>> {
  const hashes = new Map<string, Match[]>();
  for (const index of new Set(files.map((file) => resolve(file)))) {
    const map = await loadMap(index);
    console.error(
      `${index}: ${map.entries.length} files; updated ${map.updatedAt}; full scan ${map.fullScanAt ?? "never"}`,
    );
    for (const entry of map.entries) {
      const key = `${entry.size}:${entry.hash}`;
      const matches = hashes.get(key) ?? [];
      matches.push({ index, root: map.root, path: entry.path, scannedAt: entry.scannedAt });
      hashes.set(key, matches);
    }
  }
  return hashes;
}
