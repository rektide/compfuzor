#!/usr/bin/env node
// status-fstab-options.ts -- fstab option drift: desired vs deployed.
//
// The status sibling of install-fstab-options.sh, in the status-cmdline.ts
// mold. The DESIRED source is $FSTAB_OPTIONS_JSON (JSON object keyed by mount
// point; each value is { "assert": { key: value }, "remove": [key, ...] },
// either side optional); the DEPLOYED source is /etc/fstab. Scope is the
// declared mounts: one row per asserted option (exact key=value match) and one
// per removed key (must be absent). A mount with no fstab entry at all is one
// DRIFT row. A key that appears more than once in the options field is
// annotated " [DUP]" and forces DRIFT, mirroring status-cmdline.ts.
//
//   --compfuzor [FILE]  DESIRED   spec from $FSTAB_OPTIONS_JSON (defines scope)
//   --system [FILE]     DEPLOYED  /etc/fstab (where install-fstab-options.sh wrote)
//   --json              one JSON object per row (JSON Lines)
//   --json-array        all rows as a single JSON array
//   -q                  one-word synopsis (OK/DRIFT); -qq = fully silent
//   -h, --help          help.
//
// This is file drift only: whether the RUNNING mounts carry the options is
// apply-fstab-options.sh territory (remount), not a status claim.
// Scope: the DEPLOYED side is /etc/fstab alone. A seedctl-installed system
// keeps only its root and swap lines there; the persistent machine, home and
// homed mounts are unit files under /etc/systemd/system/, and a declared
// mount that lives there reports <no-entry> rather than its unit's Options=.
// Exit: 0 no drift, 1 drift, 2 error.

import { readFileSync, existsSync } from "node:fs";
import { basename, dirname } from "node:path";
import { fileURLToPath } from "node:url";

/** Placeholder shown when a declared key is absent from the options field. */
const MISSING = "<missing>";

/** Placeholder shown when a declared mount has no fstab entry at all. */
const NO_ENTRY = "<no-entry>";

/**
 * Resolved config dir and instance name. `$DIR` is the deployed config root
 * (e.g. `/etc/opt/compress-etc-fstab`); `$NAME` is its basename, used in
 * diagnostics. Both default from this script's own location (`bin/` -> parent).
 */
const DIR = process.env.DIR ?? dirname(dirname(fileURLToPath(import.meta.url)));
const NAME = process.env.NAME ?? basename(DIR);

/** Default spec/fstab paths, overridable via the CLI flags. */
const COMPFUZOR_DEFAULT = process.env.FSTAB_OPTIONS_JSON ?? `${DIR}/etc/fstab.options.json`;
const SYSTEM_DEFAULT = "/etc/fstab";

/** One asserted option: mapping key -> desired value string. */
type Asserts = Record<string, string>;

/** One declared mount: asserted options plus keys that must be absent. */
interface Spec {
  assert?: Asserts;
  remove?: string[];
}

/** Desired spec, keyed by mount point. */
type SpecFile = Record<string, Spec>;

/** One comparison row. */
interface Row {
  mount: string;
  option: string;
  expected: string;
  actual: string;
  status: "OK" | "DRIFT";
}

/** Output shape: aligned TSV table, JSON Lines, or a single JSON array. */
type Format = "tsv" | "jsonl" | "array";

/** Print the usage banner to stderr. */
function usage(): void {
  console.error(`usage: status-fstab-options.ts [--json | --json-array] [-q] [--compfuzor [FILE]] [--system [FILE]] [-h]
  --compfuzor [FILE]  desired: mounts/options from $FSTAB_OPTIONS_JSON (defines scope)
  --system [FILE]     deployed: /etc/fstab (default)
  --json              one JSON object per row (JSON Lines)
  --json-array        all rows as a single JSON array
  -q                  one-word synopsis (OK/DRIFT); -qq = silent
  exit: 0 in-sync / 1 drift / 2 error`);
}

/**
 * Parse the reporter's CLI flags. Each `--<source>` flag takes an OPTIONAL
 * following path; unknown flags exit 2. Returns the per-source overrides,
 * output format, and quietness.
 */
function parseCli(argv: string[]): { files: { compfuzor?: string; system?: string }; format: Format; quiet: number } {
  const files: { compfuzor?: string; system?: string } = {};
  let format: Format = "tsv";
  let quiet = 0;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = argv[i + 1];
    const takePath = (): string | undefined => {
      if (next && !next.startsWith("-")) {
        i++;
        return next;
      }
      return undefined;
    };
    if (/^-q+$/.test(a)) {
      quiet += a.length - 1;
      continue;
    }
    switch (a) {
      case "-h":
      case "--help":
        usage();
        process.exit(0);
      case "--json":
        format = "jsonl";
        break;
      case "--json-array":
        format = "array";
        break;
      case "--compfuzor": {
        const f = takePath();
        if (f) files.compfuzor = f;
        break;
      }
      case "--system": {
        const f = takePath();
        if (f) files.system = f;
        break;
      }
      default:
        if (a.startsWith("-")) {
          console.error(`${NAME}: unknown option: ${a}`);
          process.exit(2);
        }
    }
  }
  return { files, format, quiet };
}

/** The key of an fstab option: text before the first '='. */
const keyOf = (opt: string): string => (opt.includes("=") ? opt.slice(0, opt.indexOf("=")) : opt);

/**
 * Load the DESIRED spec from `file`: a JSON object keyed by mount point.
 * Exits 2 when missing or not an object.
 */
function loadSpec(file: string): SpecFile {
  if (!file || !existsSync(file)) {
    console.error(`${NAME}: cannot read json: ${file || "(set FSTAB_OPTIONS_JSON or pass --compfuzor FILE)"}`);
    process.exit(2);
  }
  const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    console.error(`${NAME}: ${file} is not a JSON object keyed by mount point`);
    process.exit(2);
  }
  return parsed as SpecFile;
}

/**
 * Scan the deployed fstab and return, per mount point, the parsed options
 * field. Lines with fewer than four fields are skipped. A repeated mount
 * point keeps its LAST entry here; duplicates surface via the DUP check
 * against the raw option list.
 */
function fstabOptions(file: string): Map<string, string> {
  if (!existsSync(file)) {
    console.error(`${NAME}: cannot read fstab: ${file}`);
    process.exit(2);
  }
  const map = new Map<string, string>();
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = /^([ \t]*)(\S+)([ \t]+)(\S+)([ \t]+)(\S+)([ \t]+)([^ \t#]+)(.*)$/.exec(line);
    // Skip commented-out entries (spec field starts with '#').
    if (!m || m[2].startsWith("#")) continue;
    map.set(m[4], m[8]);
  }
  return map;
}

// --- main ------------------------------------------------------------------

const { files, format, quiet } = parseCli(process.argv.slice(2));

const spec = loadSpec(files.compfuzor ?? COMPFUZOR_DEFAULT);
const deployed = fstabOptions(files.system ?? SYSTEM_DEFAULT);

if (Object.keys(spec).length === 0) {
  console.error(`${NAME}: no mounts declared (need --compfuzor or $FSTAB_OPTIONS_JSON)`);
  process.exit(2);
}

let drift = false;
const rows: Row[] = [];

for (const mount of Object.keys(spec).sort()) {
  const declared = spec[mount] ?? {};
  const options = deployed.get(mount);

  if (options === undefined) {
    rows.push({ mount, option: "-", expected: "<entry>", actual: NO_ENTRY, status: "DRIFT" });
    drift = true;
    continue;
  }

  const present = options.split(",").filter((opt) => opt !== "");

  for (const [key, value] of Object.entries(declared.assert ?? {})) {
    const expected = `${key}=${value}`;
    const hits = present.filter((opt) => keyOf(opt) === key);
    let actual: string;
    if (hits.length === 0) actual = MISSING;
    else if (hits.length > 1) actual = `${hits.join(",")} [DUP]`;
    else actual = hits[0] === expected ? expected : hits[0];
    const status: Row["status"] = actual === expected ? "OK" : "DRIFT";
    if (status === "DRIFT") drift = true;
    rows.push({ mount, option: key, expected, actual, status });
  }

  for (const key of declared.remove ?? []) {
    const hits = present.filter((opt) => keyOf(opt) === key);
    const status: Row["status"] = hits.length === 0 ? "OK" : "DRIFT";
    if (status === "DRIFT") drift = true;
    rows.push({ mount, option: key, expected: "<absent>", actual: hits.length === 0 ? MISSING : hits.join(","), status });
  }
}

if (quiet === 1) {
  console.log(drift ? "DRIFT" : "OK");
} else if (quiet >= 2) {
  // fully silent
} else if (format === "jsonl") {
  for (const row of rows) console.log(JSON.stringify(row));
} else if (format === "array") {
  console.log(JSON.stringify(rows, null, 2));
} else {
  const cols = ["mount", "option", "status", "expected", "actual"];
  console.log(cols.join("\t"));
  for (const row of rows) console.log(cols.map((c) => row[c as keyof Row]).join("\t"));
}

process.exit(drift ? 1 : 0);
