#!/usr/bin/env node

import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, lstat, mkdir, readFile, realpath, rm, stat } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const usage = "Usage: seedbuild.ts build [VARIANT] [-- MKOSI-ARGS…]";
const legacyPaths = [
  "mkosi.images/disk/mkosi.extra/opt/repart-main",
  "mkosi.images/disk/mkosi.extra/usr/local/bin/identity.sh",
  "mkosi.images/desktop/mkosi.postinst",
  "mkosi.images/desktop-tree/mkosi.postinst",
];

interface KitPaths {
  work: string;
  etc: string;
  swap: string;
}

export interface BuildSpec extends KitPaths {
  variant?: string;
  date?: string;
  nativeArgs: readonly string[];
}

export interface BuildResult {
  outputDir: string;
  tree?: string;
}

interface NativeIds {
  ids: readonly (number | undefined)[];
  uidMap: string;
  gidMap: string;
}

export interface BuildCommands {
  repart: string;
  run(
    this: void,
    command: string,
    args: readonly string[],
    cwd: string,
    capture: boolean,
  ): Promise<string>;
  observeIds(): Promise<NativeIds>;
}

interface SummaryImage {
  Image: string;
  Format: string;
  Output: string;
  OutputDirectory: string | null;
  ForeignUIDRange: boolean;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function absolutePath(value: unknown): value is string {
  return typeof value === "string" && isAbsolute(value) && !value.includes("\0");
}

function decode(text: string, description: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // The summary can contain credentials. Do not print its raw contents.
    throw new Error(`invalid JSON from ${description}`);
  }
}

async function kitPaths(file: string): Promise<KitPaths> {
  const paths = decode(await readFile(file, "utf8"), file);
  if (
    !record(paths) ||
    Object.keys(paths).length !== 3 ||
    !absolutePath(paths.work) ||
    !absolutePath(paths.etc) ||
    typeof paths.swap !== "string" ||
    !paths.swap.trim() ||
    paths.swap.includes("\0")
  ) {
    throw new Error(`invalid ${file}: expected absolute work and etc paths and a string swap size`);
  }
  return { work: paths.work, etc: paths.etc, swap: paths.swap };
}

function summaryImage(value: unknown): SummaryImage {
  if (
    !record(value) ||
    typeof value.Image !== "string" ||
    !value.Image ||
    typeof value.Format !== "string" ||
    !value.Format ||
    typeof value.Output !== "string" ||
    !value.Output ||
    value.Output === "." ||
    value.Output === ".." ||
    value.Output.includes("/") ||
    value.Output.includes("\0") ||
    !(value.OutputDirectory === null || absolutePath(value.OutputDirectory)) ||
    typeof value.ForeignUIDRange !== "boolean"
  ) {
    throw new Error("invalid mkosi summary image configuration");
  }
  return value as unknown as SummaryImage;
}

function summaryGraph(text: string): { images: SummaryImage[]; tools?: SummaryImage } {
  const summary = decode(text, "mkosi summary");
  if (!record(summary) || !Array.isArray(summary.Images) || !summary.Images.length) {
    throw new Error("invalid mkosi summary: expected a nonempty Images array");
  }
  const images = summary.Images.map(summaryImage);
  if (
    images.at(-1)?.Image !== "main" ||
    new Set(images.map((image) => image.Image)).size !== images.length
  ) {
    throw new Error("invalid mkosi summary: expected distinct image names ending with main");
  }
  return { images, tools: summary.Tools == null ? undefined : summaryImage(summary.Tools) };
}

async function observeIds(): Promise<NativeIds> {
  const [uidMap, gidMap] = await Promise.all([
    readFile("/proc/self/uid_map", "utf8"),
    readFile("/proc/self/gid_map", "utf8"),
  ]);
  return {
    ids: [process.getuid?.(), process.geteuid?.(), process.getgid?.(), process.getegid?.()],
    uidMap,
    gidMap,
  };
}

function requireNativeIds({ ids, uidMap, gidMap }: NativeIds): void {
  const initialMap = (map: string) => map.trim().split(/\s+/).join(" ") === "0 0 4294967295";
  if (
    ids.length !== 4 ||
    ids.some((id) => id !== 0) ||
    !initialMap(uidMap) ||
    !initialMap(gidMap)
  ) {
    throw new Error(
      "directory images require native root; run sudo bin/seedbuild.ts build [VARIANT] (not root in a user namespace)",
    );
  }
}

async function entry(path: string): Promise<Awaited<ReturnType<typeof lstat>> | undefined> {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function buildVariant(spec: BuildSpec, commands: BuildCommands): Promise<BuildResult> {
  const { work, etc, swap, variant, date, nativeArgs } = spec;
  if (date && !/^\d{8}$/.test(date)) throw new Error("bad MKOSI_DATE (want YYYYMMDD)");
  for (const legacy of legacyPaths) {
    if (await entry(join(etc, legacy))) {
      throw new Error(
        `retire legacy generated ${legacy} explicitly before building; see README.md: shared image toolkit`,
      );
    }
  }
  const repart = await realpath(commands.repart).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT")
      throw new Error(`no repart renderer at ${commands.repart}; install repart.opt.pb first`);
    throw error;
  });
  await access(repart, constants.X_OK);
  await Promise.all(
    ["output", "cache", "package-cache", "tmp"].map((dir) =>
      mkdir(join(work, "var", dir), { recursive: true }),
    ),
  );

  // repart creates an exclusive state directory under its own var/. Choose a
  // fresh name so even an interrupted renderer has a known cleanup target;
  // stdout confirms the path but is never authority to remove another tree.
  const name = `seedbuild-${randomUUID()}`;
  const scratch = join(dirname(dirname(repart)), "var", name);
  if (await entry(scratch)) throw new Error(`repart scratch already exists: ${scratch}`);
  let failed = false;
  try {
    const renderArgs = [
      "render",
      "--from",
      etc,
      "--swap",
      swap,
      "--preserve",
      "mkosi.toolkit/mkosi.extra",
      "--name",
      name,
    ];
    if (date) renderArgs.push("--date", date);
    const rendered = await commands.run(repart, renderArgs, etc, true);
    if (rendered !== `${scratch}\n` || !(await entry(scratch))?.isDirectory()) {
      throw new Error("repart render did not return its requested scratch directory");
    }
    const scratchRoot = await realpath(scratch);

    // Do not auto-bump (-B): mkosi applies that only to build, not summary.
    // That would let version-dependent names and matches differ at execution.
    const args = ["-f", "-C", scratch];
    if (variant) args.push("--dependency", variant);
    if (variant === "console" || variant?.startsWith("desktop") || variant === "disk")
      args.push("--with-network=yes");
    if (variant === "console" || variant === "desktop-tree") args.push("--profile=btrfs");
    if (variant !== "disk") args.push("--repart-offline=yes");
    args.push(...nativeArgs);
    const { images, tools } = summaryGraph(
      await commands.run("mkosi", [...args, "--json", "summary"], etc, true),
    );
    const graph = tools ? [...images, tools] : images;
    const directories = graph.filter((image) => image.Format === "directory");
    if (directories.length) {
      requireNativeIds(await commands.observeIds());
      if (directories.some((image) => image.ForeignUIDRange !== false)) {
        throw new Error("directory images for native provisioning require ForeignUIDRange=no");
      }
    }

    // mkosi's main image is last, and in this kit is normally Format=none.
    // Report the explicitly selected image, or the unambiguous default artifact.
    const main = images[images.length - 1];
    const artifacts = images.filter((image) => image.Format !== "none");
    const selected = variant
      ? images.find((image) => image.Image === variant)
      : main.Format === "none" && artifacts.length === 1
        ? artifacts[0]
        : main;
    if (!selected) throw new Error(`mkosi summary did not select variant ${variant}`);
    for (const image of graph.filter((image) => image.Format !== "none")) {
      // An unconfigured output directory would live in the render and be lost
      // during cleanup. The kit always configures one, unless overridden.
      if (
        !image.OutputDirectory ||
        image.OutputDirectory === scratchRoot ||
        image.OutputDirectory.startsWith(`${scratchRoot}/`)
      ) {
        throw new Error("mkosi artifacts need an output directory outside the scratch render");
      }
    }
    const outputDir = selected.OutputDirectory ?? artifacts[0]?.OutputDirectory;
    if (!outputDir) throw new Error("mkosi summary has no configured output directory");
    console.error(`date stamp: ${date || "today"}`);
    await commands.run("mkosi", args, etc, false);
    if (selected.Format !== "directory") return { outputDir };

    // Output is mkosi's base name, also its public alias when an extension is
    // configured. Verify it is a directory after mkosi reports success.
    const tree = join(outputDir, selected.Output);
    const written = await stat(tree).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (!written?.isDirectory())
      throw new Error(`mkosi did not produce configured directory output: ${tree}`);
    return { outputDir, tree };
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    await rm(scratch, { recursive: true, force: true }).catch((error: Error) => {
      if (!failed) throw error;
      console.error(`seedbuild: could not remove ${scratch}: ${error.message}`);
    });
  }
}

class NativeFailure extends Error {
  constructor(command: string, publicStatus: number | null, signal: NodeJS.Signals | null) {
    super(
      `${basename(command)} ${signal ? `terminated by ${signal}` : `exited with status ${publicStatus}`}`,
    );
    this.status = publicStatus;
    this.signal = signal;
  }
  status: number | null;
  signal: NodeJS.Signals | null;
}

function runNative(
  command: string,
  args: readonly string[],
  cwd: string,
  capture: boolean,
  stop: AbortSignal,
): Promise<string> {
  return new Promise((done, fail) => {
    if (stop.aborted) return fail(new NativeFailure(command, null, stop.reason));
    const child = spawn(command, args, {
      cwd,
      stdio: ["inherit", capture ? "pipe" : "inherit", "inherit"],
    });
    let stdout = "";
    child.stdout?.setEncoding("utf8").on("data", (chunk) => {
      stdout += chunk;
    });
    const forward = () => child.kill(stop.reason);
    stop.addEventListener("abort", forward, { once: true });
    child.once("error", fail);
    child.once("close", (code, signal) => {
      stop.removeEventListener("abort", forward);
      const interrupted = stop.aborted ? stop.reason : signal;
      if (code === 0 && !interrupted) done(stdout);
      else fail(new NativeFailure(command, code, interrupted));
    });
  });
}

async function cli(argv: string[]): Promise<void> {
  const separator = argv.indexOf("--");
  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args: separator === -1 ? argv : argv.slice(0, separator),
      allowPositionals: true,
      options: { help: { type: "boolean", short: "h" } },
    });
    const [command, variant] = parsed.positionals;
    if (
      parsed.positionals.length > 2 ||
      (command !== "build" && !(command === undefined && parsed.values.help)) ||
      variant === ""
    ) {
      throw new Error("expected build and at most one variant");
    }
  } catch (error) {
    console.error(`seedbuild: ${(error as Error).message}\n${usage}`);
    process.exitCode = 2;
    return;
  }
  if (parsed.values.help) return console.log(usage);

  const paths = await kitPaths(fileURLToPath(new URL("./mkosi-paths.json", import.meta.url)));
  const stop = new AbortController();
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  const onSignal = (signal: NodeJS.Signals) => stop.abort(signal);
  for (const signal of signals) process.on(signal, onSignal);
  try {
    await buildVariant(
      {
        ...paths,
        variant: parsed.positionals[1],
        date: process.env.MKOSI_DATE,
        nativeArgs: separator === -1 ? [] : argv.slice(separator + 1),
      },
      {
        repart: resolve(paths.etc, process.env.REPART_DIR || "/opt/repart-main", "bin/repart"),
        run: (command, args, cwd, capture) => runNative(command, args, cwd, capture, stop.signal),
        observeIds,
      },
    );
  } catch (error) {
    if (stop.signal.aborted) throw new NativeFailure("seedbuild", null, stop.signal.reason);
    throw error;
  } finally {
    for (const signal of signals) process.off(signal, onSignal);
  }
  if (stop.signal.aborted) throw new NativeFailure("seedbuild", null, stop.signal.reason);
}

const entrypoint = process.argv[1];
if (entrypoint) {
  void realpath(entrypoint)
    .catch(() => undefined)
    .then(async (path) => {
      if (path === fileURLToPath(import.meta.url)) await cli(process.argv.slice(2));
    })
    .catch((error) => {
      console.error(`seedbuild: ${error.message}`);
      if (error instanceof NativeFailure && error.signal) {
        // Re-raise only after buildVariant's finally has released the render.
        process.kill(process.pid, error.signal);
      } else {
        process.exitCode = error instanceof NativeFailure ? (error.status ?? 1) : 1;
      }
    });
}
