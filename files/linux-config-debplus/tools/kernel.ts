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
const amdgpuHotfix = fileURLToPath(new URL("../hotfixes/amdgpu-power.sh", import.meta.url));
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

export interface PatchOptions {
  source: string;
  revision: string;
  output: string;
  patches: string[]; // ordered by caller, not globbed here
  amdgpuPower?: boolean; // prepend the bundle's power-cap hotfix
  provenance?: Record<string, unknown>;
  patchsets?: string[];
}

export interface ConfigOptions {
  config: string;
  fragments: string[];
  requiredConfigs?: string[]; // checked after normalization, never merged
  llvm: boolean;
}

export type PrepareOptions = PatchOptions & ConfigOptions;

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
interface SourceReceipt {
  schema: 1;
  revision: string;
  kernelVersion: string;
  epoch: string;
  inputs: InputReceipt[];
  provenance: Record<string, unknown>;
}

interface Receipt extends SourceReceipt {
  llvm: boolean;
  configSha256: string;
  unfulfilled: string[];
}

export async function patchKernel(options: PatchOptions): Promise<string> {
  const { source, revision } = options;
  await gitCommit(source, revision);
  const version = kernelVersion(await gitText(source, revision, "Makefile"));
  // Resolve all patch inputs before creating the output.
  const sets = await Promise.all((options.patchsets ?? []).map(readPatchset));
  for (const set of sets) {
    if (set.declaration.kernelVersion !== version)
      throw new Error(
        `patchset ${set.declaration.id} requires kernel ${set.declaration.kernelVersion}, not ${version}`,
      );
  }
  const patches = [
    ...(options.amdgpuPower ? [Buffer.from((await exec(amdgpuHotfix, ["--print-patch"])).stdout)] : []),
    ...(await Promise.all(options.patches.map((path) => readFile(path)))),
    ...sets.flatMap((set) => set.patches),
  ];
  const epoch = (
    await exec("git", ["-C", source, "show", "-s", "--format=%ct", revision])
  ).stdout.trim();
  const output = await outsideRepo(source, options.output);
  await exportGit(source, revision, output);
  const src = join(output, "src");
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
  for (const [index, fragment] of sets.flatMap((set) => set.fragments).entries()) {
    const name = `inputs/patchset-fragment-${index}.config`;
    await writeFile(join(output, name), fragment);
    inputs.push({ name, sha256: sha256(fragment) });
  }
  const receipt: SourceReceipt = {
    schema: 1, revision, kernelVersion: version, epoch, inputs,
    provenance: {
      ...options.provenance,
      ...(options.amdgpuPower ? { amdgpuPower: "inputs/patch-0000.patch" } : {}),
      patchsets: sets.map((set) => set.declaration),
    },
  };
  await writeFile(join(output, "source.json"), JSON.stringify(receipt, null, 2) + "\n");
  console.log(`Patched source export at ${output}; no Kconfig or build run.`);
  return output;
}

async function checkInputs(root: string, receipt: SourceReceipt): Promise<void> {
  for (const item of receipt.inputs) {
    if (!/^inputs\/(patch-[0-9]+\.patch|(config|require|patchset-fragment)-[0-9]+\.config)$/.test(item.name))
      throw new Error("invalid receipt input path");
    if (sha256(await readFile(join(root, item.name))) !== item.sha256)
      throw new Error(`input changed: ${item.name}`);
  }
  if (kernelVersion(await readFile(join(root, "src/Makefile"), "utf8")) !== receipt.kernelVersion)
    throw new Error("source kernel version changed");
  if (!/^[0-9]+$/.test(receipt.epoch)) throw new Error("invalid source timestamp");
}

export async function configureKernel(work: string, options: ConfigOptions): Promise<void> {
  const output = await realpath(work);
  const source: SourceReceipt = JSON.parse(await readFile(join(output, "source.json"), "utf8"));
  if (source.schema !== 1) throw new Error("unsupported source receipt");
  await checkInputs(output, source);
  const configs = [options.config, ...options.fragments].map((path) => configBytes(resolve(path)));
  const requirements = (options.requiredConfigs ?? []).map((path) => configBytes(resolve(path)));
  const patchsetFragments = source.inputs.filter(({ name }) => name.startsWith("inputs/patchset-fragment-"));
  const patchsetConfigs = await Promise.all(patchsetFragments.map(({ name }) => readFile(join(output, name))));
  const requested = new Map<string, string>();
  for (const fragment of [...configs.slice(1), ...patchsetConfigs]) {
    for (const [key, value] of parseConfig(fragment.toString())) requested.set(key, value);
  }
  for (const config of requirements) {
    for (const [key, value] of parseConfig(config.toString())) {
      if (requested.has(key) && requested.get(key) !== value)
        throw new Error(`conflicting configuration requirement for CONFIG_${key}`);
      requested.set(key, value);
    }
  }
  const src = join(output, "src");
  const build = join(output, "build");
  await mkdir(build);
  const inputs = [...source.inputs];
  const configPaths: string[] = [];
  for (const [index, config] of configs.entries()) {
    const name = `inputs/config-${index}.config`;
    await writeFile(join(output, name), config);
    inputs.push({ name, sha256: sha256(config) });
    configPaths.push(join(output, name));
  }
  configPaths.push(...patchsetFragments.map(({ name }) => join(output, name)));
  for (const [index, config] of requirements.entries()) {
    const name = `inputs/require-${index}.config`;
    await writeFile(join(output, name), config);
    inputs.push({ name, sha256: sha256(config) });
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
    ...source,
    llvm: options.llvm,
    configSha256: sha256(normalized),
    inputs,
    unfulfilled,
  };
  await writeFile(join(output, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  if (unfulfilled.length)
    throw new Error(
      `${unfulfilled.length} configuration settings unfulfilled; inspect ${output}/unfulfilled.diff; build blocked`,
    );
  console.log(
    `Prepared ${output}; review config.diff and receipt.json. No kernel compiled or installed.`,
  );
}

export async function prepareKernel(options: PrepareOptions): Promise<void> {
  // Preserve the combined command for existing callers.
  for (const path of [options.config, ...options.fragments, ...(options.requiredConfigs ?? [])])
    configBytes(resolve(path));
  await configureKernel(await patchKernel(options), options);
}

export async function buildKernel(
  work: string,
  jobs: string,
  localversion: string,
  packageVersion: string,
  env: NodeJS.ProcessEnv = process.env,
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
  await checkInputs(root, receipt);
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
      ...env,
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
      "require-config": { type: "string", multiple: true },
      patch: { type: "string", multiple: true },
      "amdgpu-power": { type: "boolean" },
      llvm: { type: "boolean" },
      work: { type: "string" },
      jobs: { type: "string" },
      localversion: { type: "string" },
      "package-version": { type: "string" },
      patchset: { type: "string", multiple: true },
      manifest: { type: "string" },
    },
  });
  if (values.help) {
    console.log(`debplus kernel tooling (Node >=22.18, git, tar, patch, bash, make; xz for .xz inputs)
patch --source GIT-ROOT --revision FULL-SHA --output NEW-DIR
      [--amdgpu-power] [--patch FILE ...] [--patchset MANIFEST ...]
   Exports committed source and applies ordered patches without running Kconfig.
   --amdgpu-power prepends the bundle's AMDGPU hotfix to the patch list.
configure --work PATCHED-DIR --config CONFIG [--fragment FILE ...] [--require-config FILE ...] [--llvm]
   Merges configuration, runs olddefconfig, and writes a build receipt. Does not compile the kernel.
   --require-config validates settings without merging them. Unfulfilled settings block builds.
   Does not import machine-specific config policy unless supplied explicitly.
prepare  Compatibility command combining patch and configure with their respective flags.
patches --manifest PATCHSET-JSON --output NEW-DIR
  Export only the exact declared patches/fragments from their pinned Git source.
  No source modification, kernel configuration, or build. No registry auto-discovery.
build --work PREPARED-DIR --localversion -FLAVOR --package-version VERSION [--jobs N]
  Explicitly compiles Debian packages; defaults to one job for laptop use.
   Never installs packages, modifies the donor, enrolls keys, or reboots.`);
    return;
  }
  if (positionals.length !== 1) throw new Error("expected patch, configure, patches, prepare or build; see --help");
  const patchFlags = ["source", "revision", "output", "patch", "amdgpu-power", "patchset"];
  const configFlags = ["config", "fragment", "require-config", "llvm"];
  const flags: Record<string, string[]> = {
    patch: patchFlags,
    configure: ["work", ...configFlags],
    prepare: [...patchFlags, ...configFlags],
    build: ["work", "jobs", "localversion", "package-version"],
    patches: ["manifest", "output"],
  };
  for (const key of Object.keys(values)) {
    if (!flags[positionals[0]]?.includes(key))
      throw new Error(`--${key} is not valid for ${positionals[0]}; see --help`);
  }
  const required = (key: keyof typeof values): string => {
    const value = values[key];
    if (typeof value !== "string" || !value) throw new Error(`--${key} is required`);
    return value;
  };
  const patchOptions = (): PatchOptions => ({
    source: resolve(required("source")),
    revision: required("revision"),
    output: required("output"),
    patches: values.patch ?? [],
    amdgpuPower: values["amdgpu-power"] ?? false,
    patchsets: values.patchset ?? [],
  });
  const configOptions = (): ConfigOptions => ({
    config: required("config"),
    fragments: values.fragment ?? [],
    requiredConfigs: values["require-config"] ?? [],
    llvm: values.llvm ?? false,
  });
  if (positionals[0] === "patch") {
    await patchKernel(patchOptions());
  } else if (positionals[0] === "configure") {
    await configureKernel(required("work"), configOptions());
  } else if (positionals[0] === "prepare") {
    await prepareKernel({ ...patchOptions(), ...configOptions() });
  } else if (positionals[0] === "build") {
    await buildKernel(
      required("work"),
      values.jobs ?? "1",
      required("localversion"),
      required("package-version"),
    );
  } else if (positionals[0] === "patches") {
    await exportPatchset(required("manifest"), required("output"));
  } else throw new Error("expected patch, configure, patches, prepare or build; see --help");
}

realpath(process.argv[1] ?? "").then(
  async (self) => {
    if (self === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
  },
  () => {},
);
