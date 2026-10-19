#!/usr/bin/env node
/** INI key upsert against an existing output file, preserving foreign lines.
 *
 * The assembler starts from the current output (if any), merges declared
 * drop-in entries into one key, and records its contribution in an attribution
 * marker above that key. Removal is not inferred from disappearing drop-ins;
 * the marker is tracking for a future deliberate prune, not a lease.
 *
 * Self-contained on purpose: this file is deployed raw next to the stock
 * shell workers and must not import local modules (archive-bundle precedent).
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

type IniSettings = {
  group?: string;
  key: string;
  separator?: string;
  flags?: string;
};

type Recipe = {
  output?: string;
  ini?: IniSettings;
};

type Spec = {
  configs?: Record<string, Recipe>;
};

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

function markerLineFor(
  group: string | undefined,
  key: string,
  separator: string | undefined,
  declared: string[],
  value: string | null,
): string {
  const contributed = separator !== undefined ? declared.join(separator) : (value ?? "");
  return `# compfuzor ini-upsert [${group ?? ""}]/${key} contributed=${contributed}\n`;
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

  let spec: Spec;
  try {
    spec = JSON.parse(readFileSync(specPath, "utf8")) as Spec;
  } catch (error) {
    fail(`invalid spec document: ${error instanceof Error ? error.message : String(error)}`);
  }
  const settings = spec.configs?.[configName]?.ini;
  if (!settings || typeof settings.key !== "string")
    fail(`spec config ${configName} lacks ini settings`);
  const { group, key } = settings;
  const separator = typeof settings.separator === "string" ? settings.separator : undefined;
  const flags = typeof settings.flags === "string" ? settings.flags : undefined;

  const contributions: Array<{ identity: string; entries: string[] }> = [];
  for (const row of manifestRows(readFileSync(inputsPath, "latin1"))) {
    const entries = dropinEntries(readFileSync(row.path, "latin1"));
    if (separator === undefined && entries.length > 1)
      fail(`${row.identity}: value drop-ins contribute at most one line`);
    contributions.push({ identity: row.identity, entries });
  }

  const declared: string[] = [];
  let value: string | null = null;
  if (separator === undefined) {
    for (const contribution of contributions) {
      if (contribution.entries.length) value = contribution.entries.at(-1)!;
    }
  } else {
    for (const contribution of contributions) {
      for (const entry of contribution.entries) {
        if (entry.includes(separator))
          fail(
            `${contribution.identity}: entry ${JSON.stringify(entry)} contains separator ${JSON.stringify(separator)}`,
          );
        if (!declared.includes(entry)) declared.push(entry);
      }
    }
  }

  const text = existsSync(candidatePath) ? readFileSync(candidatePath, "latin1") : "";
  const lines = splitLinesKeepEnds(text);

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
      : (() => {
          const existing = (targetValue ?? "")
            .split(separator)
            .map((entry) => entry.trim())
            .filter(Boolean);
          const merged = [...existing, ...declared.filter((entry) => !existing.includes(entry))];
          return merged.join(separator);
        })();

  const marker = markerLineFor(group, key, separator, declared, value);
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
    if (newValue !== null) output.splice(output.length - 1, 0, marker);
    wrote = true;
  }
  if (newValue !== null && !wrote) {
    if (output.length && !output.at(-1)!.endsWith("\n")) output[output.length - 1] += "\n";
    if (group !== undefined && !seenGroups.has(group)) output.push(`[${group}]\n`);
    output.push(marker);
    output.push(`${key}${flags ?? ""}=${newValue}\n`);
  }

  writeFileSync(candidatePath, output.join(""), "latin1");
}

main();
