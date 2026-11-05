/** Zim context binding, loader projection, cache builds, and health checks. */

import { spawn } from "node:child_process";
import { lstat, mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
  bindContextConfigs,
  resolvePathSelector,
  type ConfigScope,
  type ConfigSpec,
  type PathSelector,
} from "../config/context.ts";

export type ZimChannel = "zimrc" | "zimenv";

export type ZimActivationContext = {
  config: string;
  scope: ConfigScope;
  loader_root: PathSelector;
  zimrc_home: PathSelector;
  zimenv_home: PathSelector;
  registry: PathSelector;
  zshenv?: PathSelector;
  zshrc?: PathSelector;
  wire_remove?: string[];
};

export type ZimCanonical = {
  zimrc: string;
  zimenv: string;
  zimrcLegacy: string[];
  zimenvLegacy: string[];
  zimrcLoaderTemplate: string;
  zimenvLoaderTemplate: string;
  controller: string;
  emergencyModule: string;
  registry: string;
  blockPrefix: string;
};

export type ZimSpec = {
  configSpec?: string;
  version: 2;
  defaultContext: string;
  contexts: Record<string, ZimActivationContext>;
  canonical: ZimCanonical;
};

export type Activation = {
  name: string;
  spec: ZimActivationContext;
  configSpec: ConfigSpec;
  zimrc: string;
  zimenv: string;
  loaderRoot: string;
  zimrcHome: string;
  zimenvHome: string;
  registry: string;
  zshenv?: string;
  zshrc?: string;
  wireRemove: string[];
};

export type CommandResult = { code: number; stdout: Buffer; stderr: Buffer };

type LoaderProjection = {
  content: Buffer;
  template: string;
  args: string[];
  env: NodeJS.ProcessEnv;
};

function fail(message: string): never {
  throw new Error(message);
}

export function resolveActivation(
  name: string,
  zimSpec: ZimSpec,
  configSpec: ConfigSpec,
): Activation {
  const spec = zimSpec.contexts[name] ?? fail(`unknown Zim context: ${name}`);
  const bound = bindContextConfigs(configSpec, spec.config, ["zimrc", "zimenv"]);
  return {
    name,
    spec,
    configSpec,
    zimrc: bound.configs.zimrc.output,
    zimenv: bound.configs.zimenv.output,
    loaderRoot: resolvePathSelector(spec.loader_root, undefined, `Zim context ${name}.loader_root`),
    zimrcHome: resolvePathSelector(spec.zimrc_home, undefined, `Zim context ${name}.zimrc_home`),
    zimenvHome: resolvePathSelector(spec.zimenv_home, undefined, `Zim context ${name}.zimenv_home`),
    registry: resolvePathSelector(spec.registry, undefined, `Zim context ${name}.registry`),
    zshenv:
      spec.zshenv === undefined
        ? undefined
        : resolvePathSelector(spec.zshenv, undefined, `Zim context ${name}.zshenv`),
    zshrc:
      spec.zshrc === undefined
        ? undefined
        : resolvePathSelector(spec.zshrc, undefined, `Zim context ${name}.zshrc`),
    wireRemove: spec.wire_remove ?? [],
  };
}

export async function runCommand(
  file: string,
  args: string[],
  capture = false,
  input?: Buffer,
  env?: NodeJS.ProcessEnv,
): Promise<CommandResult> {
  return await new Promise<CommandResult>((complete, reject) => {
    const child = spawn(file, args, {
      env,
      stdio: capture
        ? [input ? "pipe" : "ignore", "pipe", "pipe"]
        : input
          ? ["pipe", "inherit", "inherit"]
          : "inherit",
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout?.on("data", (chunk: Buffer | string) => stdout.push(Buffer.from(chunk)));
    child.stderr?.on("data", (chunk: Buffer | string) => stderr.push(Buffer.from(chunk)));
    child.once("error", reject);
    child.once("close", (code, signal) =>
      complete({
        code: signal ? 1 : (code ?? 1),
        stdout: Buffer.concat(stdout),
        stderr: Buffer.concat(stderr),
      }),
    );
    if (input) child.stdin?.end(input);
  });
}

export function zshQuote(value: string): string {
  if (value.includes("\0")) fail("cannot project a Zsh path containing NUL");
  return `'${value.replaceAll("'", "'\\''")}'`;
}

async function projectLoader(
  channel: ZimChannel,
  activation: Activation,
  canonical: ZimCanonical,
): Promise<LoaderProjection> {
  const template =
    channel === "zimrc" ? canonical.zimrcLoaderTemplate : canonical.zimenvLoaderTemplate;
  const home = channel === "zimrc" ? activation.zimrcHome : activation.zimenvHome;
  const config = channel === "zimrc" ? activation.zimrc : activation.zimenv;
  const legacy = channel === "zimrc" ? canonical.zimrcLegacy : canonical.zimenvLegacy;
  const values = {
    COMPFUZOR_ZIM_TEMPLATE_CACHE_HOME: zshQuote(home),
    COMPFUZOR_ZIM_TEMPLATE_CONFIG_OUTPUT: zshQuote(config),
    COMPFUZOR_ZIM_TEMPLATE_LEGACY_PATTERN: [...new Set(legacy)].map(zshQuote).join("|"),
    COMPFUZOR_ZIM_TEMPLATE_CONTROLLER: zshQuote(canonical.controller),
    COMPFUZOR_ZIM_TEMPLATE_EMERGENCY_MODULE: zshQuote(canonical.emergencyModule),
  };
  const executable = process.env.CONFIG_BLOCK_IN_FILE || "block-in-file";
  const block = `${canonical.blockPrefix}-${channel}`;
  const args = [
    "--envsubst=non-recursive",
    `--envsubst-exclude=^(?!(?:${Object.keys(values).join("|")})$).*$`,
    "-i",
    template,
  ];
  const env = { ...process.env, ...values };
  const temporary = await mkdtemp(join(tmpdir(), "compfuzor-zim-loader-"));
  try {
    const destination = join(temporary, "loader.zsh");
    // Let the block owner define substitution and boundary-newline semantics.
    // Only these supplied names may expand; shell runtime variables survive.
    const projected = await runCommand(
      executable,
      ["-n", block, "-C", "true", ...args, "-o", destination],
      true,
      undefined,
      env,
    );
    if (projected.code !== 0)
      fail(`failed to project Zim loader template ${template}: ${projected.stderr.toString()}`);
    const validated = await runCommand("zsh", ["-n", destination], true);
    if (validated.code !== 0)
      fail(`invalid Zim loader template ${template}: ${validated.stderr.toString()}`);
    const extracted = await runCommand(executable, ["--read", "-n", block, destination], true);
    if (extracted.code !== 0)
      fail(
        `failed to read projected Zim loader template ${template}: ${extracted.stderr.toString()}`,
      );
    return { content: extracted.stdout, template, args, env };
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

async function installLoader(
  block: string,
  projection: LoaderProjection,
  destination: string,
  legacyBlock: string,
): Promise<void> {
  const executable = process.env.CONFIG_BLOCK_IN_FILE || "block-in-file";
  try {
    await lstat(destination);
    const removed = await runCommand(executable, [
      "--remove-match",
      `^${legacyBlock}$`,
      "-o",
      destination,
    ]);
    if (removed.code !== 0) fail(`failed to remove legacy block from ${destination}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const installed = await runCommand(
    executable,
    ["-n", block, "-C", "true", ...projection.args, "-o", destination],
    false,
    undefined,
    projection.env,
  );
  if (installed.code !== 0) fail(`failed to install block ${block} in ${destination}`);
}

export async function buildChannel(
  channel: ZimChannel,
  activation: Activation,
  canonical: ZimCanonical,
): Promise<void> {
  const home = channel === "zimrc" ? activation.zimrcHome : activation.zimenvHome;
  const config = channel === "zimrc" ? activation.zimrc : activation.zimenv;
  const script = `ZIM_HOME=$1\nZIM_CONFIG_FILE=$2\ncontroller=$3\nshift 3\nsource "$controller" "$@"`;
  const result = await runCommand("zsh", [
    "-dfc",
    script,
    `zimfw-${channel}`,
    home,
    config,
    canonical.controller,
    "install",
  ]);
  if (result.code !== 0) fail(`failed to build ${channel} cache for context ${activation.name}`);
}

export async function installActivation(
  activation: Activation,
  canonical: ZimCanonical,
): Promise<void> {
  const projections = await Promise.allSettled([
    projectLoader("zimenv", activation, canonical),
    projectLoader("zimrc", activation, canonical),
  ]);
  // Join both projections (including temporary cleanup) before failing.
  const [zimenvLoader, zimrcLoader] = projections.map((result) => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
  await mkdir(activation.loaderRoot, { recursive: true });
  await installLoader(
    `${canonical.blockPrefix}-zimenv`,
    zimenvLoader,
    join(activation.loaderRoot, ".zshenv"),
    canonical.blockPrefix,
  );
  await installLoader(
    `${canonical.blockPrefix}-zimrc`,
    zimrcLoader,
    join(activation.loaderRoot, ".zshrc"),
    canonical.blockPrefix,
  );
  await buildChannel("zimenv", activation, canonical);
  await buildChannel("zimrc", activation, canonical);
  // Dotfile wiring comes last: shells only get pointed at fully-built caches.
  await wireDotfile("zimenv", activation, canonical);
  await wireDotfile("zimrc", activation, canonical);
}

export function wiringTarget(channel: ZimChannel, activation: Activation): string | undefined {
  return channel === "zimrc" ? activation.zshrc : activation.zshenv;
}

function wiringContent(channel: ZimChannel, activation: Activation): string {
  const loader = join(activation.loaderRoot, channel === "zimrc" ? ".zshrc" : ".zshenv");
  return `source ${zshQuote(loader)}\n`;
}

async function wireDotfile(
  channel: ZimChannel,
  activation: Activation,
  canonical: ZimCanonical,
): Promise<void> {
  const destination = wiringTarget(channel, activation);
  if (destination === undefined) return;
  const executable = process.env.CONFIG_BLOCK_IN_FILE || "block-in-file";
  const block = `${canonical.blockPrefix}-${channel}`;
  await mkdir(dirname(destination), { recursive: true });
  try {
    await stat(destination);
  } catch {
    await writeFile(destination, "", { mode: 0o644 });
  }
  for (const pattern of activation.wireRemove) {
    const removed = await runCommand(executable, ["--remove-match", pattern, "-o", destination]);
    if (removed.code !== 0) fail(`failed to remove legacy block ${pattern} from ${destination}`);
  }
  const installed = await runCommand(
    executable,
    ["-n", block, "-C", "true", "-i", "-", "-o", destination],
    false,
    Buffer.from(wiringContent(channel, activation)),
  );
  if (installed.code !== 0) fail(`failed to wire block ${block} into ${destination}`);
}

async function wiringHealthy(
  channel: ZimChannel,
  activation: Activation,
  canonical: ZimCanonical,
): Promise<boolean> {
  const destination = wiringTarget(channel, activation);
  if (destination === undefined) return true;
  const block = `${canonical.blockPrefix}-${channel}`;
  const result = await runCommand(
    process.env.CONFIG_BLOCK_IN_FILE || "block-in-file",
    ["--read", "-n", block, destination],
    true,
  );
  const expected = wiringContent(channel, activation).replace(/\r?\n$/, "");
  if (result.code === 0 && result.stdout.toString() === expected) {
    console.log(`zim ${channel} wiring: ok: ${destination}`);
    return true;
  }
  console.log(
    `zim ${channel} wiring: drift: ${destination} (block ${block} is missing or does not source ${join(activation.loaderRoot, channel === "zimrc" ? ".zshrc" : ".zshenv")})`,
  );
  return false;
}

async function loaderHealthy(
  channel: ZimChannel,
  activation: Activation,
  canonical: ZimCanonical,
): Promise<boolean> {
  const destination = join(activation.loaderRoot, channel === "zimrc" ? ".zshrc" : ".zshenv");
  let projection: LoaderProjection;
  try {
    projection = await projectLoader(channel, activation, canonical);
  } catch (error) {
    const template =
      channel === "zimrc" ? canonical.zimrcLoaderTemplate : canonical.zimenvLoaderTemplate;
    console.log(
      `zim ${channel} loader: drift: ${destination} (loader template is missing or invalid: ${template}: ${error instanceof Error ? error.message : String(error)})`,
    );
    return false;
  }
  const name = `${canonical.blockPrefix}-${channel}`;
  const result = await runCommand(
    process.env.CONFIG_BLOCK_IN_FILE || "block-in-file",
    ["--read", "-n", name, destination],
    true,
  );
  if (result.code !== 0) {
    console.log(
      `zim ${channel} loader: drift: ${destination} (block ${name} is missing or unreadable)`,
    );
    return false;
  }
  if (projection.content.equals(result.stdout)) {
    console.log(`zim ${channel} loader: ok: ${destination}`);
    return true;
  }
  console.log(
    `zim ${channel} loader: drift: ${destination} (block ${name} differs from projected template ${projection.template})`,
  );
  return false;
}

async function cacheHealthy(channel: ZimChannel, activation: Activation): Promise<boolean> {
  const config = channel === "zimrc" ? activation.zimrc : activation.zimenv;
  const home = channel === "zimrc" ? activation.zimrcHome : activation.zimenvHome;
  const cache = join(home, "init.zsh");
  try {
    const [configStat, cacheStat] = await Promise.all([stat(config), stat(cache)]);
    if (cacheStat.mtimeMs > configStat.mtimeMs) {
      console.log(`zim ${channel} cache: ok: ${cache}`);
      return true;
    }
  } catch {
    // The common drift message below names both expected paths.
  }
  console.log(`zim ${channel} cache: drift: ${cache} (missing or stale for ${config})`);
  return false;
}

export async function activationHealthy(
  activation: Activation,
  canonical: ZimCanonical,
): Promise<boolean> {
  const checks = await Promise.all([
    cacheHealthy("zimenv", activation),
    cacheHealthy("zimrc", activation),
    loaderHealthy("zimenv", activation, canonical),
    loaderHealthy("zimrc", activation, canonical),
    wiringHealthy("zimenv", activation, canonical),
    wiringHealthy("zimrc", activation, canonical),
  ]);
  return checks.every(Boolean);
}
