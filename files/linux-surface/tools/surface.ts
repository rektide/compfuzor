#!/usr/bin/env node
// Thin hardware adapter. The maintained kernel machinery belongs to debplus.
import { mkdir, readFile, readdir, realpath } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  exportGit,
  gitCommit,
  gitText,
  kernelVersion,
  outsideRepo,
  prepareKernel,
} from "./debplus/kernel.ts";

const bundle = resolve(dirname(fileURLToPath(import.meta.url)), "..");

async function main(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      source: { type: "string" },
      revision: { type: "string" },
      output: { type: "string" },
      config: { type: "string" },
      fragment: { type: "string", multiple: true },
      llvm: { type: "boolean" },
      "surface-repo": { type: "string", default: join(bundle, "repo") },
      "surface-revision": { type: "string" },
    },
  });
  if (values.help) {
    console.log(`Surface hardware layer for debplus (Node >=22.18; no npm dependencies)
prepare --source LINUX-GIT-ROOT --revision FULL-SHA --config CONFIG --output NEW-DIR
        [--fragment POLICY ...] [--llvm] [--surface-repo GIT-ROOT] [--surface-revision FULL-SHA]
Exports pinned Surface inputs and pinned Linux source, applies sorted patches,
then merges CONFIG, optional policies, and the Surface fragment LAST.
Requires the exact patches/<series>/BASE kernel version, not an rc or nearby minor.
No donor modifications, kernel compilation, package installation, or host policy.
Build separately with tools/debplus/kernel.ts build --help.
For hardware diagnostics: bash repo/scripts/diagnostics.sh --help (read it before sudo).`);
    return;
  }
  if (positionals.length !== 1 || positionals[0] !== "prepare")
    throw new Error("expected prepare; see --help");
  if (!values.source || !values.revision || !values.output || !values.config)
    throw new Error("--source, --revision, --config, --output are required");
  const pin = JSON.parse(await readFile(join(bundle, "upstream.json"), "utf8"));
  const surfaceRepo = await realpath(values["surface-repo"]!);
  const surfaceRevision = values["surface-revision"] ?? pin.revision;
  const source = await realpath(values.source);
  await Promise.all([gitCommit(source, values.revision), gitCommit(surfaceRepo, surfaceRevision)]);
  const version = kernelVersion(await gitText(source, values.revision, "Makefile"));
  const series = /^([0-9]+\.[0-9]+)\./.exec(version)?.[1];
  if (!series) throw new Error(`cannot select patch series for ${version}`);
  const base = (await gitText(surfaceRepo, surfaceRevision, `patches/${series}/BASE`)).trim();
  if (base !== `v${version}`)
    throw new Error(
      `Surface ${series} patches require ${base}, not v${version}; supply its exact stable commit, not the debplus rc pin`,
    );
  const output = resolve(values.output);
  await Promise.all([outsideRepo(source, output), outsideRepo(surfaceRepo, output)]);
  await mkdir(output); // never overwrite/reconcile a previous attempt
  await exportGit(surfaceRepo, surfaceRevision, join(output, "surface"));
  const surface = join(output, "surface/src");
  const patchDir = join(surface, "patches", series);
  const names = (await readdir(patchDir)).filter((name) => name.endsWith(".patch")).sort();
  if (!names.length || names.some((name) => !/^[0-9]{4}-.+\.patch$/.test(name)))
    throw new Error("empty or unexpected Surface patch ordering");
  await prepareKernel({
    source,
    revision: values.revision,
    output: join(output, "kernel"),
    config: values.config,
    fragments: [...(values.fragment ?? []), join(surface, "configs", `surface-${series}.config`)],
    patches: names.map((name) => join(patchDir, name)),
    llvm: values.llvm ?? false,
    provenance: {
      surfaceRepository: pin.repository,
      surfaceRevision,
      series,
      base,
      patches: names,
    },
  });
}

realpath(process.argv[1] ?? "").then(
  async (self) => {
    if (self === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
  },
  () => {},
);
