#!/usr/bin/env node
/** INI key upsert against an existing output file, preserving foreign lines.
 *
 * The assembler starts from the current output (if any), merges declared
 * drop-in entries into the recipe's keys, and records each contribution in an
 * attribution marker above its key. Removal is not inferred from disappearing
 * drop-ins; markers are tracking for a future deliberate prune, not a lease.
 *
 * A recipe targets one key through the `key` sugar or several through
 * `targets`; with more than one target, drop-ins route by their input glob's
 * directory basename naming the target key. Self-contained on purpose: this
 * file is deployed raw next to the stock shell workers and must not import
 * local modules (archive-bundle precedent).
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

type TargetSettings = { separator?: string; flags?: string };

type IniSettings = {
  group?: string;
  targets?: Record<string, unknown>;
  key?: string;
  separator?: string;
  flags?: string;
};

type ManifestRow = { identity: string; entries: string[] };

function fail(message: string): never {
  console.error(`config ini-upsert: ${message}`);
  process.exit(1);
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function splitLinesKeepEnds(text: string): string[] {
  return text === "" ? [] : text.split(/(?<=\n)/);
}

function dropinEntries(text: string): string[] {
  const entries: string[] = [];
  for (const line of text.split("\n")) {
    const row = line.trim();
    if (!row || row.startsWith("#")) continue;
    entries.push(row);
  }
  return entries;
}

function manifestRows(text: string): Array<{ identity: string; path: string }> {
  const rows: Array<{ identity: string; path: string }> = [];
  for (const line of text.split("\n")) {
    if (!line) continue;
    const first = line.indexOf("\t");
    const second = line.indexOf("\t", first + 1);
    const third = line.indexOf("\t", second + 1);
    if (first === -1 || second === -1) fail(`malformed input manifest row: ${line}`);
    rows.push({
      identity: line.slice(first + 1, second),
      path: line.slice(second + 1, third === -1 ? undefined : third),
    });
  }
  return rows;
}

function targetSettings(raw: unknown, label: string): TargetSettings {
  if (raw === null || typeof raw !== "object") fail(`${label} must be an object`);
  const record = raw as Record<string, unknown>;
  for (const setting of Object.keys(record)) {
    if (setting !== "separator" && setting !== "flags")
      fail(`${label} has unknown setting ${setting}`);
  }
  const separator = record.separator;
  const flags = record.flags;
  if (separator !== undefined && typeof separator !== "string")
    fail(`${label}.separator must be a string`);
  if (flags !== undefined && typeof flags !== "string") fail(`${label}.flags must be a string`);
  return { separator, flags };
}

function markerLineFor(group: string | undefined, key: string, contributed: string): string {
  return `# compfuzor ini-upsert [${group ?? ""}]/${key} contributed=${contributed}\n`;
}

function applyTarget(
  lines: string[],
  group: string | undefined,
  key: string,
  target: TargetSettings,
  rows: ManifestRow[],
): string[] {
  const { separator, flags } = target;
  const declared: string[] = [];
  let value: string | null = null;
  if (separator === undefined) {
    for (const row of rows) {
      if (row.entries.length > 1)
        fail(`${row.identity}: value drop-ins contribute at most one line`);
      if (row.entries.length === 1) value = row.entries[0]!;
    }
  } else {
    for (const row of rows) {
      for (const entry of row.entries) {
        if (entry.includes(separator))
          fail(
            `${row.identity}: entry ${JSON.stringify(entry)} contains separator ${JSON.stringify(separator)}`,
          );
        if (!declared.includes(entry)) declared.push(entry);
      }
    }
  }

  const markerPrefix = `compfuzor ini-upsert [${group ?? ""}]/${key} contributed=`;
  const markerRe = new RegExp(`^#\\s*${escapeRegExp(markerPrefix)}`);
  const keyRe = new RegExp(`^${escapeRegExp(key)}\\[[^\\]]*\\]$`);

  let targetIndex = -1;
  let targetForm = "";
  let targetValue: string | null = null;
  let current: string | undefined;
  const seenGroups = new Set<string>();
  const markerLines = new Set<number>();
  for (const [index, line] of lines.entries()) {
    const stripped = line.trim();
    if (stripped.startsWith("[") && stripped.endsWith("]")) {
      current = stripped.slice(1, -1);
      seenGroups.add(current);
      continue;
    }
    if (markerRe.test(stripped)) {
      markerLines.add(index);
      continue;
    }
    if (!stripped || stripped.startsWith("#") || stripped.startsWith(";")) continue;
    const assignment = stripped.indexOf("=");
    if (assignment === -1) continue;
    const head = stripped.slice(0, assignment).trim();
    const rawValue = stripped.slice(assignment + 1).trim();
    if ((group ?? undefined) === current && (head === key || keyRe.test(head))) {
      targetIndex = index;
      targetForm = head;
      targetValue = rawValue;
    }
  }

  const newValue =
    separator === undefined
      ? value
      : declared.length === 0
        ? null
        : (() => {
            const existing = (targetValue ?? "")
              .split(separator)
              .map((entry) => entry.trim())
              .filter(Boolean);
            const merged = [...existing, ...declared.filter((entry) => !existing.includes(entry))];
            return merged.join(separator);
          })();

  const output: string[] = [];
  let wrote = false;
  for (const [index, line] of lines.entries()) {
    if (markerLines.has(index)) continue;
    if (index !== targetIndex) {
      output.push(line);
      continue;
    }
    output.push(
      newValue !== null && targetValue !== newValue ? `${targetForm}=${newValue}\n` : line,
    );
    if (newValue !== null) {
      const marker = markerLineFor(
        group,
        key,
        separator === undefined ? (value ?? "") : declared.join(separator),
      );
      output.splice(output.length - 1, 0, marker);
    }
    wrote = true;
  }
  if (newValue !== null && !wrote) {
    if (output.length && !output.at(-1)!.endsWith("\n")) output[output.length - 1] += "\n";
    if (group !== undefined && !seenGroups.has(group)) output.push(`[${group}]\n`);
    output.push(
      markerLineFor(group, key, separator === undefined ? (value ?? "") : declared.join(separator)),
    );
    output.push(`${key}${flags ?? ""}=${newValue}\n`);
  }
  return output;
}

function main(): void {
  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      spec: { type: "string", default: process.env.CONFIG_SPEC },
    },
  });
  const configName = values.config ?? fail("--config is required");
  const specPath = values.spec ?? fail("--spec is required (or export CONFIG_SPEC)");
  const candidatePath = process.env.CONFIG_CANDIDATE ?? fail("CONFIG_CANDIDATE is required");
  const inputsPath = process.env.CONFIG_INPUTS_FILE ?? fail("CONFIG_INPUTS_FILE is required");

  let rawSpec: unknown;
  try {
    rawSpec = JSON.parse(readFileSync(specPath, "utf8"));
  } catch (error) {
    fail(`invalid spec document: ${error instanceof Error ? error.message : String(error)}`);
  }
  const spec = (rawSpec as { configs?: Record<string, unknown> }).configs ?? {};
  const rawSettings = (spec[configName] as { ini?: IniSettings } | undefined)?.ini;
  if (!rawSettings || typeof rawSettings !== "object")
    fail(`spec config ${configName} lacks ini settings`);
  const group = rawSettings.group;
  if (group !== undefined && typeof group !== "string") fail("ini.group must be a string");
  const rawTargets =
    rawSettings.targets ??
    (rawSettings.key !== undefined ? { [rawSettings.key]: rawSettings } : undefined);
  if (!rawTargets || typeof rawTargets !== "object")
    fail(`spec config ${configName} lacks ini targets`);
  const targets = Object.entries(rawTargets).map(
    ([key, raw]) => [key, targetSettings(raw, `target ${key}`)] as const,
  );
  if (!targets.length) fail("ini targets cannot be empty");

  const rows: ManifestRow[] = manifestRows(readFileSync(inputsPath, "latin1")).map((row) => ({
    identity: row.identity,
    entries: dropinEntries(readFileSync(row.path, "latin1")),
  }));

  const routed = new Map<string, ManifestRow[]>(targets.map(([key]) => [key, []]));
  if (targets.length === 1) {
    routed.get(targets[0]![0])!.push(...rows);
  } else {
    for (const row of rows) {
      const name = row.identity.split("/")[0]!;
      const bucket = routed.get(name);
      if (!bucket) fail(`input directory '${name}' does not name a declared target`);
      bucket.push(row);
    }
  }

  let lines = splitLinesKeepEnds(
    existsSync(candidatePath) ? readFileSync(candidatePath, "latin1") : "",
  );
  for (const [key, target] of targets)
    lines = applyTarget(lines, group, key, target, routed.get(key)!);
  writeFileSync(candidatePath, lines.join(""), "latin1");
}

main();
