#!/usr/bin/env node
// Source-only userspace builder: local run-in-place binaries or Debian packages.
// There is no kernel build/install action.
import { execFile } from "node:child_process";
import { access, cp, mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";
import { command, exportGit, gitCommit, outsideRepo, sha256 } from "./debplus/kernel.ts";

const exec = promisify(execFile);
const bundle = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export interface Component {
  repository: string;
  revision: string;
  packaging: string;
  patches: string[];
}
export interface BuildOptions {
  manifest: string;
  manifestData: Record<string, Component>;
  sources: string;
  output: string;
  components: string[];
  jobs: string;
  packaging: string;
  externalRust?: boolean;
}

// Runnables a local build is expected to produce. The first entry is the
// primary binary every receipt requires; the rest are optional companions.
export const LOCAL_BINARIES: Record<string, string[]> = {
  iptsd: [
    "build/src/iptsd",
    "build/src/iptsd-check-device",
    "build/src/iptsd-calibrate",
    "build/src/iptsd-dump",
    "build/src/iptsd-perf",
  ],
  "surface-control": ["target/release/surface"],
  "surface-dtx-daemon": ["target/release/surface-dtx-daemon", "target/release/surface-dtx-userd"],
};

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** Shared export+patch stage for both lanes. */
async function prepareSource(
  options: BuildOptions,
  name: string,
  output: string,
): Promise<{ src: string; patchReceipts: { name: string; sha256: string }[] }> {
  const item = options.manifestData[name];
  const donor = join(options.sources, name);
  const work = join(output, name);
  await exportGit(donor, item.revision, work);
  const src = join(work, "src");
  if (item.packaging !== "debian")
    await cp(join(src, item.packaging), join(src, "debian"), {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
  const patchReceipts: { name: string; sha256: string }[] = [];
  await mkdir(join(work, "packaging"));
  for (const patch of item.patches) {
    const bytes = await readFile(join(options.packaging, patch));
    const saved = join(work, "packaging", patch);
    await writeFile(saved, bytes);
    patchReceipts.push({ name: patch, sha256: sha256(bytes) });
    await command(
      "patch",
      ["--batch", "--forward", "--fuzz=0", "-p1", "-i", saved],
      process.env,
      src,
    );
  }
  return { src, patchReceipts };
}

/** Admit components and create a fresh output; shared by both lanes. */
async function admit(options: BuildOptions): Promise<string> {
  if (!/^[1-9][0-9]*$/.test(options.jobs)) throw new Error("jobs must be a positive integer");
  if (!options.components.length || new Set(options.components).size !== options.components.length)
    throw new Error("select distinct userspace components");
  const architecture = (await exec("dpkg", ["--print-architecture"])).stdout.trim();
  if (architecture !== "amd64")
    throw new Error("the inspected upstream packaging supports amd64 only");
  for (const name of options.components) {
    if (!LOCAL_BINARIES[name] || !options.manifestData[name])
      throw new Error(`unknown userspace component: ${name}`);
    const item = options.manifestData[name];
    if (
      !["debian", "pkg/deb/debian"].includes(item.packaging) ||
      !Array.isArray(item.patches) ||
      item.patches.some((patch) => !/^[a-z0-9-]+\.patch$/.test(patch))
    )
      throw new Error("invalid packaging declaration");
    await gitCommit(join(options.sources, name), item.revision);
    await outsideRepo(join(options.sources, name), options.output);
  }
  const output = resolve(options.output);
  await mkdir(output); // fresh attempt; never clean a previous build
  return output;
}

/** Local, run-in-place build: native cargo/meson output, no dpkg involvement. */
export async function buildLocal(options: BuildOptions): Promise<void> {
  const output = await admit(options);
  if (options.components.some((name) => name !== "iptsd")) {
    await Promise.all([exec("cargo", ["--version"]), exec("rustc", ["--version"])]);
  }
  for (const name of options.components) {
    const item = options.manifestData[name];
    const work = join(output, name);
    const src = (await prepareSource(options, name, output)).src;
    const epoch = (
      await exec("git", [
        "-C",
        join(options.sources, name),
        "show",
        "-s",
        "--format=%ct",
        item.revision,
      ])
    ).stdout.trim();
    let compiler = "rustc/cargo";
    if (name === "iptsd") {
      // No cairomm/sdl dev packages needed: the visualization tools stay out,
      // meson wraps fetch CLI11/eigen/fmt/inih/gsl/spdlog, and service/config
      // installation pieces are irrelevant for a run-in-place build.
      // Prefer clang like upstream's own build: GCC 14 + fmt 12 + LTO trips a
      // stringop-overflow false positive under the project's werror=true.
      // Without clang, dodge it by disabling LTO and warnings-as-errors.
      let clang = "";
      try {
        clang = (await exec("clang", ["--version"])).stdout.split("\n")[0] ?? "";
      } catch {
        clang = "";
      }
      compiler = clang || "default compiler (LTO and werror disabled)";
      const buildEnv = clang ? { ...process.env, CC: "clang", CXX: "clang++" } : process.env;
      const flags = clang ? [] : ["-Db_lto=false", "-Dwerror=false"];
      await command(
        "meson",
        [
          "setup",
          "build",
          "--buildtype=release",
          "--wrap-mode=forcefallback",
          "-Ddebug_tools=calibrate,dump,perf",
          "-Dservice_manager=[]",
          "-Dsample_config=false",
          ...flags,
        ],
        buildEnv,
        src,
      );
      await command("ninja", ["-C", "build", `-j${options.jobs}`], buildEnv, src);
    } else {
      await command(
        "cargo",
        ["build", "--release", "--locked", `-j`, options.jobs],
        { ...process.env, CARGO_BUILD_JOBS: options.jobs, SOURCE_DATE_EPOCH: epoch },
        src,
      );
    }
    const binaries: { path: string; sha256: string }[] = [];
    for (const relative of LOCAL_BINARIES[name]) {
      const path = join(src, relative);
      if (await exists(path))
        binaries.push({ path: relative, sha256: sha256(await readFile(path)) });
    }
    const primary = LOCAL_BINARIES[name][0];
    if (!binaries.some((binary) => binary.path === primary))
      throw new Error(`${name}: local build did not produce ${primary}`);
    await writeFile(
      join(work, "local-receipt.json"),
      JSON.stringify(
        {
          component: name,
          revision: item.revision,
          mode: "local",
          jobs: options.jobs,
          compiler,
          binaries,
        },
        null,
        2,
      ) + "\n",
    );
    console.log(
      `${name}: local binaries ready under ${src} (see ${work}/local-receipt.json); nothing installed, no service or udev policy activated`,
    );
  }
}

export async function buildUserspace(options: BuildOptions): Promise<void> {
  const output = await admit(options);
  if (options.components.some((name) => name !== "iptsd")) {
    await Promise.all([exec("cargo", ["--version"]), exec("rustc", ["--version"])]);
  }
  const architecture = (await exec("dpkg", ["--print-architecture"])).stdout.trim();
  for (const name of options.components) {
    const item = options.manifestData[name];
    const donor = join(options.sources, name);
    const work = join(output, name);
    const prepared = await prepareSource(options, name, output);
    const src = prepared.src;
    const changelog = join(src, "debian/changelog");
    const previous = await readFile(changelog, "utf8");
    const upstreamVersion = (
      await exec("dpkg-parsechangelog", ["-S", "Version"], { cwd: src })
    ).stdout.trim();
    const version = `${upstreamVersion}+compfuzor.${item.revision.slice(0, 12)}`;
    const epoch = (
      await exec("git", ["-C", donor, "show", "-s", "--format=%ct", item.revision])
    ).stdout.trim();
    const date = new Date(Number(epoch) * 1000).toUTCString().replace("GMT", "+0000");
    await writeFile(
      changelog,
      `${name} (${version}) unstable; urgency=medium\n\n  * Local source build from ${item.revision}; carried packaging adaptations.\n\n -- Compfuzor local builder <noreply@compfuzor.invalid>  ${date}\n\n${previous}`,
    );
    const preparation = {
      component: name,
      repository: item.repository,
      revision: item.revision,
      upstreamVersion,
      version,
      architecture,
      patches: prepared.patchReceipts,
      externalRust: options.externalRust ?? false,
      jobs: options.jobs,
    };
    await writeFile(join(work, "inputs.json"), JSON.stringify(preparation, null, 2) + "\n");
    // Use upstream debhelper rules, but never its CI setup/sign/release scripts.
    // In particular, do not pass upstream makedeb's -d dependency-check bypass.
    const profiles = options.externalRust && name !== "iptsd" ? [`-Ppkg.${name}.local-rust`] : [];
    await command(
      "dpkg-buildpackage",
      ["-b", "-us", "-uc", `-j${options.jobs}`, ...profiles],
      {
        ...process.env,
        CARGO_BUILD_JOBS: options.jobs,
        SOURCE_DATE_EPOCH: epoch,
      },
      src,
    );
    const files = (await readdir(work, { withFileTypes: true })).filter(
      (entry) => entry.isFile() && entry.name.endsWith(".deb"),
    );
    if (!files.length) throw new Error(`${name}: no .deb packages produced`);
    const artifacts = [];
    for (const file of files) {
      const path = join(work, file.name);
      const fields = (await exec("dpkg-deb", ["-f", path, "Package", "Version", "Architecture"]))
        .stdout;
      if (
        !fields.includes(`Version: ${version}\n`) ||
        !fields.includes(`Architecture: ${architecture}\n`)
      )
        throw new Error(`${file.name}: unexpected package version or architecture`);
      artifacts.push({ name: file.name, sha256: sha256(await readFile(path)) });
    }
    await writeFile(
      join(work, "receipt.json"),
      JSON.stringify({ ...preparation, artifacts }, null, 2) + "\n",
    );
    console.log(
      `${name}: built ${artifacts.length} package(s) in ${work}; nothing installed or activated`,
    );
  }
}

export async function main(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h" },
      manifest: { type: "string", default: join(bundle, "userspace.json") },
      sources: { type: "string", default: join(bundle, "sources") },
      output: { type: "string" },
      component: { type: "string", multiple: true },
      jobs: { type: "string", default: "1" },
      "external-rust": { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(`Surface userspace builder (amd64; Node >=22.18)
build --output NEW-DIR [--component iptsd|surface-control|surface-dtx-daemon ...]
      [--jobs N] [--sources DIR] [--manifest FILE] [--external-rust]
  Unsigned Debian packages via upstream debhelper rules. Default components:
  iptsd and surface-control. Build dependencies must already be installed;
  --external-rust uses the installed rustup/mise toolchain through a selective
  Debian build profile while all other package dependencies stay checked.
local --output NEW-DIR [--component ...] [--jobs N] [--sources DIR] [--manifest FILE]
  Run-in-place binaries with no .deb and no dpkg involvement: cargo
  build --release --locked for the Rust tools, meson/ninja for iptsd (with the
  plot/show visualization tools and service/udev install pieces disabled, so
  cairomm/SDL development packages are not needed). Whatever cargo/rustc,
  meson/ninja, and a C++17 compiler are on PATH is used directly.
Both lanes export exact committed source, apply the carried packaging fixes
(the debian/ hunks are inert for a local run), may download locked crates or
meson wraps, and require a fresh output directory: failed attempts survive and
are never cleaned or retried in place. Then, for example:
  surface-control: <output>/surface-control/src/target/release/surface status
  iptsd:           sudo <output>/iptsd/src/build/src/iptsd /dev/hidrawN
Never builds a kernel, installs packages, changes services/udev, or enrolls
keys. iptsd needs root and a touchscreen hidraw device; the DTX daemons expect
their D-Bus/udev/service environment and are diagnostic-run-only outside it.`);
    return;
  }
  if (positionals.length !== 1 || !values.output)
    throw new Error("expected build or local with --output NEW-DIR; see --help");
  const shared = {
    manifest: values.manifest!,
    manifestData: JSON.parse(await readFile(values.manifest!, "utf8")),
    sources: resolve(values.sources!),
    output: values.output,
    components: values.component ?? ["iptsd", "surface-control"],
    jobs: values.jobs!,
    packaging: join(bundle, "packaging"),
    externalRust: values["external-rust"] ?? false,
  };
  if (positionals[0] === "build") await buildUserspace(shared);
  else if (positionals[0] === "local") await buildLocal(shared);
  else throw new Error("expected build or local; see --help");
}

realpath(process.argv[1] ?? "").then(
  async (self) => {
    if (self === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
  },
  () => {},
);
