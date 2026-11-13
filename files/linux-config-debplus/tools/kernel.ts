#!/usr/bin/env node
// Portable debplus kernel preparation/package tooling. No dependency on compfuzor
// or a deployed debplus directory; diff-configs.ts must travel beside this file.
import { spawn, execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify, parseArgs } from "node:util";
import { configBytes, delta, parseConfig } from "./diff-configs.ts";

const exec = promisify(execFile);
export const sha256 = (data: Uint8Array | string): string =>
  createHash("sha256").update(data).digest("hex");

export async function command(
  bin: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  cwd?: string,
): Promise<void> {
  await new Promise<void>((accept, reject) => {
    const child = spawn(bin, args, {
      stdio: "inherit",
      env: cwd ? { ...env, PWD: cwd } : env,
      cwd,
    });
    child.once("error", reject);
    child.once("exit", (code, signal) =>
      code === 0 ? accept() : reject(new Error(`${bin} failed (${signal ?? code})`)),
    );
  });
}

// Full object IDs only: never silently follow a moving branch between steps.
export async function gitCommit(repo: string, revision: string): Promise<string> {
  if (!/^[a-f0-9]{40}$/.test(revision))
    throw new Error("revision must be a full 40-character Git commit ID");
  const root = await realpath(repo);
  const top = (await exec("git", ["-C", root, "rev-parse", "--show-toplevel"])).stdout.trim();
  if ((await realpath(top)) !== root) throw new Error(`${repo} is not a Git repository root`);
  const commit = (
    await exec("git", ["-C", root, "rev-parse", "--verify", `${revision}^{commit}`])
  ).stdout.trim();
  if (commit !== revision) throw new Error("revision did not resolve exactly");
  return commit;
}

export async function gitText(repo: string, revision: string, path: string): Promise<string> {
  return (await exec("git", ["-C", repo, "show", `${revision}:${path}`], { maxBuffer: 16 << 20 }))
    .stdout;
}

export function kernelVersion(text: string): string {
  const value = (key: string): string => {
    const match = new RegExp(`^${key}[ \\t]*=[ \\t]*(.*)$`, "m").exec(text);
    if (!match) throw new Error(`kernel Makefile lacks ${key}`);
    return match[1].trim();
  };
  return `${value("VERSION")}.${value("PATCHLEVEL")}.${value("SUBLEVEL")}${value("EXTRAVERSION")}`;
}

export async function outsideRepo(repo: string, output: string): Promise<string> {
  // Resolve the existing parent too: a symlink must not smuggle outputs into
  // the donor despite our promise not to modify it.
  const target = join(await realpath(dirname(resolve(output))), basename(output));
  const rel = relative(await realpath(repo), target);
  if (rel === "" || (!rel.startsWith("../") && rel !== ".."))
    throw new Error("output must be outside the donor repository");
  return target;
}

// Exports committed bytes, not the worktree. Never cleans or switches the donor.
// The tar and partial export intentionally survive failures for inspection.
export async function exportGit(repo: string, revision: string, output: string): Promise<void> {
  await gitCommit(repo, revision);
  output = await outsideRepo(repo, output);
  await mkdir(output); // exclusive: existing output, even an empty dir, refuses
  const archive = join(output, "source.tar");
  await command("git", [
    "-C",
    resolve(repo),
    "archive",
    "--format=tar",
    `--output=${archive}`,
    revision,
  ]);
  await mkdir(join(output, "src"));
  await command("tar", ["-xf", archive, "-C", join(output, "src")]);
}

export interface PrepareOptions {
  source: string;
  revision: string;
  output: string;
  config: string;
  fragments: string[];
  patches: string[]; // ordered by caller, not globbed here
  llvm: boolean;
  provenance?: Record<string, unknown>;
  patchsets?: string[];
}

export interface Patchset {
  schema: "debplus.kernel.patchset/v1";
  id: string;
  source: { directory: string; repository: string; revision: string };
  kernelVersion: string;
  patches: string[];
  fragments: string[];
}

export async function readPatchset(path: string): Promise<{
  declaration: Patchset;
  patches: Buffer[];
  fragments: Buffer[];
}> {
  const declaration: Patchset = JSON.parse(await readFile(path, "utf8"));
  if (
    declaration.schema !== "debplus.kernel.patchset/v1" ||
    !/^[a-z0-9][a-z0-9.-]*$/.test(declaration.id) ||
    !/^[0-9]+\.[0-9]+\.[0-9]+(?:-rc[0-9]+)?$/.test(declaration.kernelVersion) ||
    typeof declaration.source?.directory !== "string" ||
    typeof declaration.source?.repository !== "string" ||
    !Array.isArray(declaration.patches) ||
    !declaration.patches.length ||
    !Array.isArray(declaration.fragments)
  )
    throw new Error("invalid debplus patchset declaration");
  const paths = [...declaration.patches, ...declaration.fragments];
  if (
    paths.some(
      (name) =>
        typeof name !== "string" ||
        !/^[A-Za-z0-9_./+-]+$/.test(name) ||
        name.startsWith("/") ||
        name.split("/").some((part) => part === ".." || part === "." || !part),
    ) ||
    new Set(paths).size !== paths.length
  )
    throw new Error("unsafe or duplicate patchset paths");
  const source = declaration.source;
  const repo = resolve(dirname(resolve(path)), source.directory);
  await gitCommit(repo, source.revision);
  // Only committed text is consumed; dirty worktree edits are never inputs.
  const bytes = await Promise.all(
    paths.map(async (name) => Buffer.from(await gitText(repo, source.revision, name))),
  );
  return {
    declaration,
    patches: bytes.slice(0, declaration.patches.length),
    fragments: bytes.slice(declaration.patches.length),
  };
}

export async function exportPatchset(path: string, output: string): Promise<void> {
  const set = await readPatchset(path);
  const repo = resolve(dirname(resolve(path)), set.declaration.source.directory);
  const root = await outsideRepo(repo, output);
  await mkdir(root);
  for (const [index, bytes] of set.patches.entries()) {
    await writeFile(join(root, `patch-${String(index).padStart(4, "0")}.patch`), bytes);
  }
  for (const [index, bytes] of set.fragments.entries()) {
    await writeFile(join(root, `fragment-${index}.config`), bytes);
  }
  await writeFile(
    join(root, "patchset.json"),
    JSON.stringify(
      {
        ...set.declaration,
        patchSha256: set.patches.map(sha256),
        fragmentSha256: set.fragments.map(sha256),
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    `Exported declared patchset to ${root}; no patches applied and no kernel configured or built.`,
  );
}

interface InputReceipt {
  name: string;
  sha256: string;
}
interface Receipt {
  schema: 1;
  revision: string;
  kernelVersion: string;
  epoch: string;
  llvm: boolean;
  configSha256: string;
  inputs: InputReceipt[];
  unfulfilled: string[];
  provenance: Record<string, unknown>;
}

export async function prepareKernel(options: PrepareOptions): Promise<void> {
  const { source, revision } = options;
  await gitCommit(source, revision);
  const version = kernelVersion(await gitText(source, revision, "Makefile"));
  // Read all external inputs before creating the output; .xz configs supported.
  const sets = await Promise.all((options.patchsets ?? []).map(readPatchset));
  for (const set of sets) {
    if (set.declaration.kernelVersion !== version)
      throw new Error(
        `patchset ${set.declaration.id} requires kernel ${set.declaration.kernelVersion}, not ${version}`,
      );
  }
  const configs = [
    ...[options.config, ...options.fragments].map((path) => configBytes(resolve(path))),
    ...sets.flatMap((set) => set.fragments),
  ];
  const patches = [
    ...(await Promise.all(options.patches.map((path) => readFile(path)))),
    ...sets.flatMap((set) => set.patches),
  ];
  const epoch = (
    await exec("git", ["-C", source, "show", "-s", "--format=%ct", revision])
  ).stdout.trim();
  const output = await outsideRepo(source, options.output);
  await exportGit(source, revision, output);
  const src = join(output, "src");
  const build = join(output, "build");
  await mkdir(build);
  await mkdir(join(output, "inputs"));
  const inputs: InputReceipt[] = [];
  for (const [index, patch] of patches.entries()) {
    const name = `inputs/patch-${String(index).padStart(4, "0")}.patch`;
    await writeFile(join(output, name), patch);
    inputs.push({ name, sha256: sha256(patch) });
    // --batch never prompts; --forward refuses reverse/already-applied patches.
    // Actual sequential application in a fresh export catches dependent hunks.
    await command("patch", [
      "--batch",
      "--forward",
      "--fuzz=0",
      "-p1",
      "-d",
      src,
      "-i",
      join(output, name),
    ]);
  }
  const configPaths: string[] = [];
  for (const [index, config] of configs.entries()) {
    const name = `inputs/config-${index}.config`;
    await writeFile(join(output, name), config);
    inputs.push({ name, sha256: sha256(config) });
    configPaths.push(join(output, name));
  }
  const env = { ...process.env, KCONFIG_CONFIG: join(build, ".config") };
  await command(
    "bash",
    [join(src, "scripts/kconfig/merge_config.sh"), "-m", "-O", build, ...configPaths],
    env,
  );
  const makeArgs = ["-C", src, `O=${build}`, `LLVM=${options.llvm ? "1" : ""}`];
  await command("make", [...makeArgs, "olddefconfig"], env);
  const normalized = await readFile(join(build, ".config"));
  const actual = parseConfig(normalized.toString());
  const requested = new Map<string, string>();
  for (const fragment of configs.slice(1)) {
    for (const [key, value] of parseConfig(fragment.toString())) requested.set(key, value);
  }
  // Kconfig omits some disabled/invisible symbols entirely. As upstream's
  // merge checker does, consider absence satisfied for an explicit =n only.
  const effective = new Map(actual);
  for (const [key, value] of requested) {
    if (value === "n" && !effective.has(key)) effective.set(key, "n");
  }
  const unfulfilled = delta(requested, effective, requested.keys(), false);
  await writeFile(
    join(output, "config.diff"),
    delta(parseConfig(configs[0].toString()), actual).join("\n") + "\n",
  );
  await writeFile(
    join(output, "unfulfilled.diff"),
    unfulfilled.join("\n") + (unfulfilled.length ? "\n" : ""),
  );
  const receipt: Receipt = {
    schema: 1,
    revision,
    kernelVersion: version,
    epoch,
    llvm: options.llvm,
    configSha256: sha256(normalized),
    inputs,
    unfulfilled,
    provenance: { ...options.provenance, patchsets: sets.map((set) => set.declaration) },
  };
  await writeFile(join(output, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  if (unfulfilled.length)
    throw new Error(
      `${unfulfilled.length} fragment requests unfulfilled; inspect ${output}/unfulfilled.diff; build blocked`,
    );
  console.log(
    `Prepared ${output}; review config.diff and receipt.json. No kernel compiled or installed.`,
  );
}

export async function buildKernel(
  work: string,
  jobs: string,
  localversion: string,
  packageVersion: string,
): Promise<void> {
  if (!/^[1-9][0-9]*$/.test(jobs)) throw new Error("jobs must be a positive integer");
  if (!/^-[a-z0-9][a-z0-9.+-]*$/.test(localversion))
    throw new Error("localversion must be a distinct -flavor (lowercase letters, digits, .+-)");
  if (!/^[0-9][a-zA-Z0-9.+~:-]*$/.test(packageVersion))
    throw new Error("invalid Debian package version");
  const root = await realpath(work);
  const receipt: Receipt = JSON.parse(await readFile(join(root, "receipt.json"), "utf8"));
  if (receipt.schema !== 1 || receipt.unfulfilled.length)
    throw new Error("unsupported or blocked preparation receipt");
  if (sha256(await readFile(join(root, "build/.config"))) !== receipt.configSha256)
    throw new Error("config changed since preparation; prepare a new output");
  for (const item of receipt.inputs) {
    if (!/^inputs\/(patch-[0-9]+\.patch|config-[0-9]+\.config)$/.test(item.name))
      throw new Error("invalid receipt input path");
    if (sha256(await readFile(join(root, item.name))) !== item.sha256)
      throw new Error(`input changed: ${item.name}`);
  }
  if (kernelVersion(await readFile(join(root, "src/Makefile"), "utf8")) !== receipt.kernelVersion)
    throw new Error("source kernel version changed");
  if (!/^[0-9]+$/.test(receipt.epoch)) throw new Error("invalid source timestamp");
  console.error(
    "Building the prepared export. Receipt records provenance, NOT proof against subsequent source edits. No installation follows.",
  );
  await command(
    "make",
    [
      "-C",
      join(root, "src"),
      `O=${join(root, "build")}`,
      `-j${jobs}`,
      `LLVM=${receipt.llvm ? "1" : ""}`,
      `LOCALVERSION=${localversion}`,
      `KDEB_PKGVERSION=${packageVersion}`,
      "KDEB_SOURCENAME=linux-debplus",
      "bindeb-pkg",
    ],
    {
      ...process.env,
      KCONFIG_CONFIG: join(root, "build/.config"),
      SOURCE_DATE_EPOCH: receipt.epoch,
      KBUILD_BUILD_TIMESTAMP: new Date(Number(receipt.epoch) * 1000).toUTCString(),
    },
  );
}

export async function main(argv: string[]): Promise<void> {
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
      patch: { type: "string", multiple: true },
      llvm: { type: "boolean" },
      work: { type: "string" },
      jobs: { type: "string", default: "1" },
      localversion: { type: "string" },
      "package-version": { type: "string" },
      patchset: { type: "string", multiple: true },
      manifest: { type: "string" },
    },
  });
  if (values.help) {
    console.log(`debplus kernel tooling (Node >=22.18, git, tar, patch, bash, make; xz for .xz inputs)
prepare --source GIT-ROOT --revision FULL-SHA --output NEW-DIR --config CONFIG
        [--fragment FILE ...] [--patch FILE ...] [--patchset MANIFEST ...] [--llvm]
  Exports committed source, applies ordered patches, merges and evaluates config.
  Does not import machine-specific debplus policy. Unfulfilled fragments fail closed.
patches --manifest PATCHSET-JSON --output NEW-DIR
  Export only the exact declared patches/fragments from their pinned Git source.
  No source modification, kernel configuration, or build. No registry auto-discovery.
build --work PREPARED-DIR --localversion -FLAVOR --package-version VERSION [--jobs N]
  Explicitly compiles Debian packages; defaults to one job for laptop use.
  Never installs packages, modifies the donor, signs, enrolls keys, or reboots.`);
    return;
  }
  if (positionals.length !== 1) throw new Error("expected patches, prepare or build; see --help");
  const required = (key: keyof typeof values): string => {
    const value = values[key];
    if (typeof value !== "string" || !value) throw new Error(`--${key} is required`);
    return value;
  };
  if (positionals[0] === "prepare") {
    await prepareKernel({
      source: resolve(required("source")),
      revision: required("revision"),
      output: required("output"),
      config: required("config"),
      fragments: values.fragment ?? [],
      patches: values.patch ?? [],
      llvm: values.llvm ?? false,
      patchsets: values.patchset ?? [],
    });
  } else if (positionals[0] === "build") {
    await buildKernel(
      required("work"),
      values.jobs!,
      required("localversion"),
      required("package-version"),
    );
  } else if (positionals[0] === "patches") {
    await exportPatchset(required("manifest"), required("output"));
  } else throw new Error("expected patches, prepare or build; see --help");
}

realpath(process.argv[1] ?? "").then(
  async (self) => {
    if (self === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
  },
  () => {},
);
