#!/usr/bin/env node
// fstab-options.ts -- assert or remove mount options in an fstab, idempotently.
//
// The fstab sibling of install-kernel-params.sh: drop-in option edits against
// the options field (field 4) of entries matched by mount point (field 2).
// An option's KEY is the text before the first '=' ("compress=zstd:7" ->
// "compress"; "x-systemd.automount" is its own key). --remove drops every
// option with that key; --assert replaces same-key options, then appends in
// CLI order. Removals run before asserts.
//
// Scope: this tool reads and writes /etc/fstab only. A seedctl-installed
// system carries only the root and swap lines there; its persistent machine,
// home and homed mounts are unit files under /etc/systemd/system/
// (opt.mount, home.mount, ...), which this tool neither reads nor edits.
// A mount that lives in a unit reports "no fstab entry" below -- go inspect
// the unit's Options= instead.
//
// Two modes:
//
//   per-mount drop-in            fstab-options.ts --mount / --assert compress=zstd:7
//                                fstab-options.ts --mount / --remove compress
//   spec (multi-mount)           fstab-options.ts --spec fstab.options.json
//                                fstab-options.ts --spec fstab.options.json --reverse
//                                fstab-options.ts --spec fstab.options.json --plan
//
// The spec is the whole declaration at once: a JSON object keyed by mount
// point, each value { "assert": { key: value }, "remove": [key, ...] }
// (either side optional). One pass reads the fstab, applies each entry's own
// asserts/removes to its own line, and writes once -- multi-mount is the
// native mode, not a shell loop around single-mount calls. --reverse is the
// uninstall view (asserts become removes except keep_on_uninstall keys);
// --plan prints "mount<TAB>asserts"
// rows for callers that drive live remounts, touching nothing.
//
// Safety: untouched lines stay byte-identical; matched lines keep their
// whitespace and field layout; commented-out entries (spec field starts
// with '#') are skipped. Every requested mount must match an entry or the
// whole edit aborts with nothing written -- a typo never half-applies.
// In-place writes are atomic (tmp + rename) and only when content changed;
// an explicit --out ALWAYS materializes the result, so chained callers can
// keep reading the file.
//
//   --fstab FILE   input fstab (default /etc/fstab)
//   --out FILE     write result to FILE (default: in-place on --fstab)
//   --mount POINT  per-mount mode: entry to edit (repeatable; one shared
//                  assert/remove set applies to every listed mount)
//   --assert OPT   per-mount mode: add-or-replace OPT (repeatable)
//   --remove KEY   per-mount mode: drop every option with key KEY (repeatable)
//   --spec FILE    spec mode: apply the whole declaration in one pass
//   --reverse      with --spec: asserts become removes (uninstall direction)
//   --plan         with --spec: print "mount<TAB>asserts" rows, write nothing
//   --dry-run      print what would change, write nothing
//   --json         one JSON array of per-entry rows
//   -q             quiet: summary line only
//   -h, --help     this help
//
// Privilege: editing /etc/fstab needs root. Run under sudo, or through the
// install-fstab-options.sh / uninstall-fstab-options.sh leaves, which re-exec
// themselves under sudo -n. Runtime: any node with native TypeScript support.
//
// Exit: 0 ok (every requested mount matched; may be unchanged),
// 1 a requested/spec mount has no fstab entry, 2 usage/parse error.

import { parseArgs } from "node:util";
import { chmodSync, chownSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";

/** One fstab line that carries at least four fields, split for editing. */
interface Entry {
  /** Original line (returned unchanged when not edited). */
  raw: string;
  lead: string;
  spec: string;
  mount: string;
  fstype: string;
  options: string;
  /** Everything before the options field, including original separators. */
  prefix: string;
  /** dump/pass tail, verbatim. */
  rest: string;
}

/** One matched entry, before/after its option transform. */
interface Row {
  mount: string;
  fstype: string;
  before: string;
  after: string;
  changed: boolean;
}

/** An fstab line with at least four fields; captures preserve whitespace. */
const LINE = /^([ \t]*)(\S+)([ \t]+)(\S+)([ \t]+)(\S+)([ \t]+)([^ \t#]+)(.*)$/;

/** The per-mount operations destined for one mount point. */
interface Ops {
  removes: string[];
  asserts: string[];
  keepOnUninstall?: string[];
}

/** Print the usage banner to stderr. */
function usage(): void {
  console.error(`usage: fstab-options.ts (--mount POINT [--assert OPT ...] [--remove KEY ...] | --spec FILE [--reverse] [--plan])
                 [--fstab FILE] [--out FILE] [--dry-run] [--json] [-q]
  per-mount mode
    --mount POINT   fstab entry to edit, matched on the mountpoint field
    --assert OPT    add or replace OPT in the options field (repeatable)
    --remove KEY    drop every option with key KEY (repeatable)
  spec mode
    --spec FILE     apply the whole declaration (one pass, one write)
    --reverse       asserts become removes (uninstall direction)
    --plan          print "mount<TAB>asserts" rows, write nothing
  common
    --fstab FILE    input fstab (default /etc/fstab)
    --out FILE      write result to FILE (default: in-place)
    --dry-run       print what would change, write nothing
    --json          one JSON array of per-entry rows
    -q              summary line only
  exit: 0 ok / 1 mount not found / 2 usage error`);
}

/**
 * Parse and validate the CLI into exactly one mode. `--assert`/`--remove`
 * tokens must be single fstab options (no whitespace, no commas); a
 * `--remove` key must not carry a value part. `--spec` excludes the
 * per-mount flags. Returns the resolved values plus the chosen mode.
 */
function parseCli() {
  const flags = parseArgs({
    strict: true,
    options: {
      fstab: { type: "string", default: "/etc/fstab" },
      out: { type: "string" },
      mount: { type: "string", multiple: true },
      assert: { type: "string", multiple: true },
      remove: { type: "string", multiple: true },
      spec: { type: "string" },
      reverse: { type: "boolean", default: false },
      plan: { type: "boolean", default: false },
      "dry-run": { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      quiet: { type: "boolean", short: "q", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  }).values;

  if (flags.help) {
    usage();
    process.exit(0);
  }

  const mounts = flags.mount ?? [];
  const asserts = flags.assert ?? [];
  const removes = flags.remove ?? [];

  if (flags.spec !== undefined) {
    if (mounts.length > 0 || asserts.length > 0 || removes.length > 0) {
      console.error("fstab-options.ts: --spec excludes --mount/--assert/--remove");
      process.exit(2);
    }
    if (!flags.spec) {
      console.error("fstab-options.ts: --spec needs a file path");
      process.exit(2);
    }
    return { mode: "spec" as const, spec: flags.spec, reverse: flags.reverse, plan: flags.plan, fstab: flags.fstab, out: flags.out, dryRun: flags["dry-run"], json: flags.json, quiet: flags.quiet };
  }

  if (mounts.length === 0) {
    console.error("fstab-options.ts: need --mount POINT... or --spec FILE");
    usage();
    process.exit(2);
  }
  for (const opt of asserts) {
    if (!opt || /\s/.test(opt) || opt.includes(",")) {
      console.error(`fstab-options.ts: bad --assert token: ${JSON.stringify(opt)}`);
      process.exit(2);
    }
  }
  for (const key of removes) {
    if (!key || /\s/.test(key) || key.includes(",") || key.includes("=")) {
      console.error(`fstab-options.ts: bad --remove key: ${JSON.stringify(key)}`);
      process.exit(2);
    }
  }
  if (asserts.length === 0 && removes.length === 0) {
    console.error("fstab-options.ts: nothing to do (need --assert and/or --remove)");
    process.exit(2);
  }
  if (flags.plan || flags.reverse) {
    console.error("fstab-options.ts: --plan/--reverse belong to --spec mode");
    process.exit(2);
  }
  return { mode: "per-mount" as const, mounts, asserts, removes, fstab: flags.fstab, out: flags.out, dryRun: flags["dry-run"], json: flags.json, quiet: flags.quiet };
}

/** The key of an fstab option: text before the first '='. */
const keyOf = (opt: string): string => (opt.includes("=") ? opt.slice(0, opt.indexOf("=")) : opt);

/** Validated option token: nonempty, no whitespace, no commas. */
const isOption = (opt: string): boolean => opt !== "" && !/\s/.test(opt) && !opt.includes(",");

/**
 * Parse the spec file: JSON object keyed by mount point, each value
 * { assert: { key: value }, remove: [key, ...] } with either side optional.
 * Values are stringified; entries with neither side are dropped. Throws a
 * plain Error with a useful message on missing/malformed files.
 */
function loadSpec(file: string): Map<string, Ops> {
  if (!existsSync(file)) {
    throw new Error(`cannot read spec: ${file}`);
  }
  const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${file} is not a JSON object keyed by mount point`);
  }
  const ops = new Map<string, Ops>();
  for (const [mount, value] of Object.entries(parsed as Record<string, unknown>)) {
    if (typeof value !== "object" || value === null) {
      throw new Error(`${file}: entry for ${mount} is not an object`);
    }
    const assert = (value as Record<string, unknown>).assert;
    const remove = (value as Record<string, unknown>).remove;
    const keepOnUninstall = (value as Record<string, unknown>).keep_on_uninstall ?? [];
    if (!Array.isArray(keepOnUninstall) || keepOnUninstall.some((key) => typeof key !== 'string' || !isOption(key) || key.includes('='))) {
      throw new Error(`${file}: ${mount}.keep_on_uninstall must be option keys`);
    }
    const asserts: string[] = [];
    const removes: string[] = [];
    if (assert !== undefined) {
      if (typeof assert !== "object" || assert === null || Array.isArray(assert)) {
        throw new Error(`${file}: ${mount}.assert is not an object`);
      }
      for (const [key, val] of Object.entries(assert as Record<string, unknown>)) {
        const token = `${key}=${String(val)}`;
        if (!isOption(token)) {
          throw new Error(`${file}: ${mount}.assert.${key} is not a valid option token`);
        }
        asserts.push(token);
      }
    }
    if (remove !== undefined) {
      if (!Array.isArray(remove)) {
        throw new Error(`${file}: ${mount}.remove is not an array`);
      }
      for (const key of remove) {
        if (typeof key !== "string" || !isOption(key) || key.includes("=")) {
          throw new Error(`${file}: ${mount}.remove has an invalid key`);
        }
        removes.push(key);
      }
    }
    if (asserts.length > 0 || removes.length > 0) {
      ops.set(mount, { asserts, removes, keepOnUninstall });
    }
  }
  return ops;
}

/**
 * Split one fstab line into an {@link Entry}, or null for blank lines,
 * comments, and lines with fewer than four fields. A spec field starting
 * with '#' marks a commented-out entry.
 */
function parseEntry(line: string): Entry | null {
  const m = LINE.exec(line);
  if (!m || m[2].startsWith("#")) return null;
  return { raw: line, lead: m[1], spec: m[2], mount: m[4], fstype: m[6], options: m[8], prefix: m.slice(1, 8).join(''), rest: m[9] };
}

/** Reassemble an entry with (possibly edited) options; only field 4 moves. */
const renderEntry = (e: Entry): string => `${e.prefix}${e.options}${e.rest}`;

/**
 * Apply one removes/asserts set to one options field. Same-key options are
 * dropped first so re-asserting replaces rather than duplicates; surviving
 * options keep their order, asserts append in declaration order after them.
 */
function transformOptions(options: string, removes: string[], asserts: string[]): string {
  const removedKeys = new Set(removes);
  const assertKeys = new Set(asserts.map(keyOf));
  const kept = options
    .split(",")
    .filter((opt) => opt !== "" && !removedKeys.has(keyOf(opt)) && !assertKeys.has(keyOf(opt)));
  return [...kept, ...asserts].join(",") || "defaults";
}

/**
 * One pass over the lines: every entry whose mount point has a spec entry is
 * transformed with that entry's own ops (per-mount mode: one shared ops set
 * across all listed mounts). Returns the rewritten lines, one Row per
 * matched entry, and the mounts that matched nothing.
 */
function applyPass(lines: string[], ops: Map<string, Ops>): { newLines: string[]; rows: Row[]; missing: string[] } {
  const rows: Row[] = [];
  const matched = new Set<string>();
  const newLines = lines.map((line) => {
    const entry = parseEntry(line);
    const op = entry === null ? undefined : ops.get(entry.mount);
    if (entry === null || op === undefined) return line;
    matched.add(entry.mount);
    const after = transformOptions(entry.options, op.removes, op.asserts);
    rows.push({ mount: entry.mount, fstype: entry.fstype, before: entry.options, after, changed: after !== entry.options });
    if (after === entry.options) return line;
    return renderEntry({ ...entry, options: after });
  });
  return { newLines, rows, missing: [...ops.keys()].filter((mount) => !matched.has(mount)) };
}

/**
 * Atomically put `content` at `dest` via `tmp` (same directory), preserving
 * the destination's mode/owner: a bare rename would land a umask-fresh
 * root:root file on e.g. /etc/fstab (664 root:adm here). Metadata failures
 * abort before publication; do not silently replace a file with wrong ownership.
 */
function materialize(dest: string, tmp: string, content: string): void {
  let st;
  try {
    st = statSync(dest);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  // Refuse an existing temporary path (including a symlink or competing writer).
  writeFileSync(tmp, content, { flag: "wx", mode: 0o600 });
  if (st) {
    chownSync(tmp, st.uid, st.gid);
    chmodSync(tmp, st.mode & 0o7777);
  }
  renameSync(tmp, dest);
}

/** Print the per-entry rows and summary per the format/quiet flags. */
function emit(rows: Row[], json: boolean, quiet: boolean, dryRun: boolean, changedAny: boolean): void {
  if (quiet) return;
  if (json) {
    console.log(JSON.stringify(rows));
    return;
  }
  for (const row of rows) {
    if (row.changed) console.log(`${dryRun ? "would edit" : "edit"} ${row.mount} (${row.fstype}): ${row.before} -> ${row.after}`);
    else console.log(`ok ${row.mount} (${row.fstype}): ${row.after}`);
  }
}

// --- main ------------------------------------------------------------------

const cli = parseCli();

// Spec mode, --plan: print the remount plan (mount + asserts rows) and stop.
if (cli.mode === "spec" && cli.plan) {
  let spec: Map<string, Ops>;
  try {
    spec = loadSpec(cli.spec);
  } catch (err) {
    console.error(`fstab-options.ts: ${(err as Error).message}`);
    process.exit(2);
  }
  for (const [mount, op] of spec) {
    if (op.asserts.length > 0) console.log(`${mount}\t${op.asserts.join(",")}`);
  }
  process.exit(0);
}

// Resolve the ops map: spec mode loads the declaration (reversed on
// --reverse: asserts become removes, removes stay removed); per-mount mode
// applies one shared set to every listed mount.
let ops: Map<string, Ops>;
if (cli.mode === "spec") {
  try {
    const spec = loadSpec(cli.spec);
    ops = new Map(
      [...spec].map(([mount, op]) => [
        mount,
        cli.reverse
          ? { asserts: [], removes: [...op.asserts.map(keyOf), ...op.removes].filter((key) => !op.keepOnUninstall?.includes(key)) }
          : op,
      ]),
    );
  } catch (err) {
    console.error(`fstab-options.ts: ${(err as Error).message}`);
    process.exit(2);
  }
} else {
  ops = new Map(cli.mounts.map((mount) => [mount, { asserts: cli.asserts, removes: cli.removes }]));
}

if (!existsSync(cli.fstab)) {
  console.error(`fstab-options.ts: cannot read fstab: ${cli.fstab}`);
  process.exit(2);
}
const text = readFileSync(cli.fstab, "utf8");

const { newLines, rows, missing } = applyPass(text.split("\n"), ops);
if (missing.length > 0) {
  for (const mount of missing) {
    console.error(`fstab-options.ts: no fstab entry for ${mount} (a seedctl-installed system mounts /opt, /home and friends from /etc/systemd/system units, not fstab)`);
  }
  process.exit(1);
}

const outText = newLines.join("\n");
const changedAny = outText !== text;

emit(rows, cli.json, cli.quiet, cli.dryRun, changedAny);

// Write policy: in-place only when something changed; an explicit --out
// always materializes the result. Atomic in both cases.
if (!cli.dryRun && cli.out !== undefined) {
  materialize(cli.out, `${cli.out}.fstab-options.tmp`, outText);
} else if (changedAny && !cli.dryRun) {
  materialize(cli.fstab, `${cli.fstab}.fstab-options.tmp`, outText);
}

if (!cli.quiet) {
  const verb = cli.dryRun ? "(dry-run) " : "";
  console.log(`fstab-options.ts: ${verb}${changedAny ? `${rows.filter((r) => r.changed).length} entry(ies) changed` : "no changes"}`);
}
process.exit(0);
