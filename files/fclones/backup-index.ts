#!/usr/bin/env node
import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { destinationHashes, hashFile, updateMap, walkFiles } from "./backup-map.ts";

const help = `Offline SHA-256 backup maps (Node 22.18+ / 24+)

  backup-index.ts update ROOT INDEX [--subdir RELDIR] [--rehash] [--allow-empty]
  backup-index.ts check INDEX FILE... [--index OTHER_INDEX ...] [--json]
  backup-index.ts check-tree INDEX ROOT [--index OTHER_INDEX ...] [--all] [--json]

update writes a complete map; later updates reuse hashes for equal size/mtime_ns.
--subdir replaces only that directory's entries, including removal of vanished
paths within it. It must exist, and the map must already exist. --rehash bypasses
metadata reuse. Keep INDEX outside ROOT. No destination writes or file deletion.
Checks always fully hash sources, matching content anywhere in ANY supplied map.
check-tree normally prints only ABSENT; --all also prints PRESENT with locations.
--json emits one JSON object per reported file; summaries go to stderr.
Exit: 0 all present / update succeeded, 1 absent files, 2 error (not a clean check).
PRESENT is historical evidence only. Never delete originals based solely on a map.
`;

export async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      subdir: { type: "string" },
      rehash: { type: "boolean" },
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
      rehash: values.rehash,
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
  if (values.subdir !== undefined || values.rehash || values["allow-empty"]) {
    throw new Error("Update-only flags supplied to a check");
  }
  const hashes = await destinationHashes([first, ...(values.index ?? [])]);
  const sources =
    command === "check-tree" ? walkFiles(resolve(rest[0]!)) : rest.map((file) => resolve(file));
  let present = 0;
  let absent = 0;
  let errors = 0;
  for await (const file of sources) {
    try {
      const entry = await hashFile(file);
      const matches = hashes.get(`${entry.size}:${entry.sha256}`) ?? [];
      const status = matches.length > 0 ? "PRESENT" : "ABSENT";
      if (matches.length > 0) present++;
      else absent++;
      if (command === "check" || values.all || matches.length === 0) {
        if (values.json)
          console.log(
            JSON.stringify({ status, file, sha256: entry.sha256, size: entry.size, matches }),
          );
        else
          console.log(
            `${status} ${JSON.stringify(file)}${matches.length ? " " + JSON.stringify(matches) : ""}`,
          );
      }
    } catch (error) {
      errors++;
      console.error(`ERROR ${JSON.stringify(file)}:`, error);
      if (values.json) console.log(JSON.stringify({ status: "ERROR", file, error: String(error) }));
    }
  }
  console.error(`${present} present, ${absent} absent, ${errors} errors`);
  return errors > 0 ? 2 : absent > 0 ? 1 : 0;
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
