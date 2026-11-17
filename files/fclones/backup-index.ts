#!/usr/bin/env node
/**
 * CLI for saving and checking fclones destination maps. fclones reads the
 * source files; checks use saved map entries instead of reading destinations.
 * @module
 */
import { lstat, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { destinationHashes, scan, updateMap } from "./backup-map.ts";

const help = `Offline fclones backup maps (Node 22.18+ / 24+)

  backup-index.ts update ROOT INDEX [--subdir RELDIR] [--cache] [--allow-empty]
  backup-index.ts check INDEX FILE... [--index OTHER_INDEX ...] [--json]
  backup-index.ts check-tree INDEX ROOT [--index OTHER_INDEX ...] [--all] [--json]

update saves a full-content fclones map. --cache enables fclones' native cache.
--subdir replaces only that directory's entries, including removal of vanished
paths within it. It must exist, and the map must already exist.
Keep INDEX outside ROOT. No destination writes or file deletion.
Checks always fully hash sources, matching content anywhere in ANY supplied map.
check-tree normally prints only ABSENT; --all also prints PRESENT with locations.
--json emits one JSON object per reported file; summaries go to stderr.
Exit: 0 all present / update succeeded, 1 absent files, 2 error (not a clean check).
PRESENT is historical evidence only. Never delete originals based solely on a map.
`;

/**
 * Dispatch `update`, `check`, or `check-tree`. Write file reports to stdout
 * and scan diagnostics and summaries to stderr.
 *
 * @param argv - Command and arguments, without the Node executable or script name.
 * @returns `0` for help, a published update, or a complete match; `1` for missing matches.
 * @throws On invalid arguments or a filesystem, scan, or map error. Direct
 * invocation reports the error and exits with status `2`.
 */
export async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      subdir: { type: "string" },
      cache: { type: "boolean" },
      "allow-empty": { type: "boolean" },
      index: { type: "string", multiple: true },
      all: { type: "boolean" },
      json: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(help);
    return 0;
  }
  const [command, first, ...rest] = positionals;
  if (command === "update" && first && rest.length === 1) {
    if (values.index || values.all || values.json)
      throw new Error("Check-only flags supplied to update");
    const result = await updateMap(first, rest[0]!, {
      subdir: values.subdir,
      cache: values.cache,
      allowEmpty: values["allow-empty"],
    });
    console.error(`${rest[0]}: ${JSON.stringify(result)}`);
    return 0;
  }
  if (
    (command !== "check" && command !== "check-tree") ||
    !first ||
    rest.length === 0 ||
    (command === "check-tree" && rest.length !== 1)
  ) {
    throw new Error(help);
  }
  if (values.subdir !== undefined || values.cache || values["allow-empty"]) {
    throw new Error("Update-only flags supplied to a check");
  }
  const hashes = await destinationHashes([first, ...(values.index ?? [])]);
  const paths = [...new Set(rest.map((file) => resolve(file)))];
  for (const path of paths) {
    const stat = await lstat(path);
    if (!(command === "check-tree" ? stat.isDirectory() : stat.isFile())) {
      throw new Error(
        `${path}: expected a real ${command === "check-tree" ? "directory" : "regular file"}`,
      );
    }
  }
  const sources = await scan(paths);
  if (command === "check" && sources.length !== paths.length) {
    throw new Error("fclones did not report every requested file");
  }
  let present = 0;
  let absent = 0;
  for (const { path: file, size, hash } of sources) {
    const matches = hashes.get(`${size}:${hash}`) ?? [];
    const status = matches.length > 0 ? "PRESENT" : "ABSENT";
    if (matches.length > 0) present++;
    else absent++;
    if (command === "check" || values.all || matches.length === 0) {
      if (values.json) console.log(JSON.stringify({ status, file, hash, size, matches }));
      else
        console.log(
          `${status} ${JSON.stringify(file)}${matches.length ? " " + JSON.stringify(matches) : ""}`,
        );
    }
  }
  console.error(`${present} present, ${absent} absent`);
  return absent > 0 ? 1 : 0;
}

if (process.argv[1]) {
  realpath(process.argv[1])
    .then(async (entry) => {
      if (entry === fileURLToPath(import.meta.url))
        process.exitCode = await main(process.argv.slice(2));
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 2;
    });
}
