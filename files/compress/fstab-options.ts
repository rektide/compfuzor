#!/usr/bin/env node
// fstab-options.ts -- assert or remove mount options in an fstab, idempotently.
//
// The fstab sibling of install-kernel-params.sh: drop-in option edits against
// the options field (field 4) of entries matched by mount point (field 2).
// An option's KEY is the text before the first '=' ("compress=zstd:7" ->
// "compress"; "x-systemd.automount" is its own key). --remove drops every
// option with that key; --assert replaces same-key options, then appends in
// CLI order. Removals run before asserts. Untouched lines stay byte-identical;
// matched lines keep their whitespace and field layout. The file is written
// atomically (tmp + rename, same directory) only when content changed, and a
// requested --mount with no matching entry aborts the whole edit with nothing
// written -- a typo should never half-apply.
//
//   fstab-options.ts --mount / --assert compress=zstd:7
//   fstab-options.ts --mount /mnt/alchemical --assert compress=zstd:7 --assert noatime
//   fstab-options.ts --mount / --remove compress        # uninstall direction
//
//   --fstab FILE   input fstab (default /etc/fstab)
//   --out FILE     write result to FILE (default: in-place on --fstab)
//   --mount POINT  entry to edit, matched on the mountpoint field (repeatable;
//                  the same assert/remove set applies to every listed mount)
//   --assert OPT   add-or-replace OPT (repeatable)
//   --remove KEY   drop every option whose key equals KEY (repeatable)
//   --dry-run      print what would change, write nothing
//   --json         one JSON object per matched entry
//   -q             quiet: summary line only
//   -h, --help     this help
//
// Privilege: editing /etc/fstab needs root. Run under sudo, or through the
// install-fstab-options.sh / uninstall-fstab-options.sh leaves, which re-exec
// themselves under sudo -n. Runtime: any node with native TypeScript support.
//
// Exit: 0 ok (>=1 entry matched; may be unchanged), 1 mount not found,
// 2 usage/parse error.

import { parseArgs } from "node:util";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

/** One matched fstab entry, before/after the option transform. */
interface Row {
  mount: string;
  fstype: string;
  before: string;
  after: string;
  changed: boolean;
}

/**
 * An fstab line with at least four fields: leading whitespace, spec,
 * mountpoint, fstype, options, then the dump/pass tail verbatim. The capture
 * groups preserve the original inter-field whitespace so an edited line
 * differs only in its options field.
 */
const LINE = /^([ \t]*)(\S+)([ \t]+)(\S+)([ \t]+)(\S+)([ \t]+)([^ \t#]+)(.*)$/;

/** Print the usage banner to stderr. */
function usage(): void {
  console.error(`usage: fstab-options.ts --mount POINT [--assert OPT ...] [--remove KEY ...]
                 [--fstab FILE] [--out FILE] [--dry-run] [--json] [-q]
  --mount POINT   fstab entry to edit, matched on the mountpoint field
  --assert OPT    add or replace OPT in the options field (repeatable)
  --remove KEY    drop every option with key KEY (repeatable)
  --fstab FILE    input fstab (default /etc/fstab)
  --out FILE      write result to FILE (default: in-place)
  --dry-run       print what would change, write nothing
  --json          one JSON object per matched entry
  -q              summary line only
  exit: 0 ok / 1 mount not found / 2 usage error`);
}

/**
 * Parse and validate the CLI. `--assert`/`--remove` tokens must be single
 * fstab options (no whitespace, no commas); a `--remove` key must not carry a
 * value part. Returns the resolved option values.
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
  if (mounts.length === 0) {
    console.error("fstab-options.ts: at least one --mount is required");
    usage();
    process.exit(2);
  }

  const asserts = flags.assert ?? [];
  for (const opt of asserts) {
    if (!opt || /\s/.test(opt) || opt.includes(",")) {
      console.error(`fstab-options.ts: bad --assert token: ${JSON.stringify(opt)}`);
      process.exit(2);
    }
  }

  const removes = flags.remove ?? [];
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

  return { fstab: flags.fstab, out: flags.out, mounts, asserts, removes, dryRun: flags["dry-run"], json: flags.json, quiet: flags.quiet };
}

/** The key of an fstab option: text before the first '='. */
const keyOf = (opt: string): string => (opt.includes("=") ? opt.slice(0, opt.indexOf("=")) : opt);

/**
 * Apply the removal/assert set to one options field. Same-key options are
 * dropped first so re-asserting replaces rather than duplicates; surviving
 * options keep their order, asserts append in CLI order after them.
 */
function transform(options: string, removes: string[], asserts: string[]): string {
  const removedKeys = new Set(removes);
  const assertKeys = new Set(asserts.map(keyOf));
  const kept = options
    .split(",")
    .filter((opt) => opt !== "" && !removedKeys.has(keyOf(opt)) && !assertKeys.has(keyOf(opt)));
  return [...kept, ...asserts].join(",");
}

// --- main ------------------------------------------------------------------

const cli = parseCli();

if (!existsSync(cli.fstab)) {
  console.error(`fstab-options.ts: cannot read fstab: ${cli.fstab}`);
  process.exit(2);
}
const text = readFileSync(cli.fstab, "utf8");

const targets = new Set(cli.mounts);
/** mount -> matched line count, to detect --mount targets with no entry. */
const matched = new Map<string, number>();
const rows: Row[] = [];

const newLines = text.split("\n").map((line) => {
  const m = LINE.exec(line);
  // A spec field starting with '#' is a commented-out entry: leave it alone.
  if (!m || m[2].startsWith("#") || !targets.has(m[4])) return line;
  matched.set(m[4], (matched.get(m[4]) ?? 0) + 1);
  const before = m[8];
  const after = transform(before, cli.removes, cli.asserts);
  rows.push({ mount: m[4], fstype: m[6], before, after, changed: before !== after });
  if (after === before) return line;
  // Reassemble with every original separator intact; only field 4 changes.
  return m[1] + m[2] + m[3] + m[4] + m[5] + m[6] + m[7] + after + m[9];
});

const missing = cli.mounts.filter((mount) => !matched.has(mount));
if (missing.length > 0) {
  for (const mount of missing) console.error(`fstab-options.ts: no fstab entry for --mount ${mount}`);
  process.exit(1);
}

const outText = newLines.join("\n");
const changedAny = outText !== text;

if (!cli.quiet && cli.json) {
  console.log(JSON.stringify(rows));
} else if (!cli.quiet) {
  for (const row of rows) {
    if (row.changed) console.log(`${cli.dryRun ? "would edit" : "edit"} ${row.mount} (${row.fstype}): ${row.before} -> ${row.after}`);
    else console.log(`ok ${row.mount} (${row.fstype}): ${row.after}`);
  }
}

if (changedAny && !cli.dryRun) {
  const dest = cli.out ?? cli.fstab;
  const tmp = `${dest}.fstab-options.tmp`;
  writeFileSync(tmp, outText);
  renameSync(tmp, dest);
}

if (!cli.quiet) {
  const verb = cli.dryRun ? "(dry-run) " : "";
  console.log(`fstab-options.ts: ${verb}${changedAny ? `${rows.filter((r) => r.changed).length} entry(ies) changed` : "no changes"}`);
}
process.exit(0);
