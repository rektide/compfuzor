#!/usr/bin/env node
// Source-only userspace package builder. There is no kernel build/install action.
import { execFile } from "node:child_process";
import { cp, mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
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
  sources: string;
  output: string;
  components: string[];
  jobs: string;
  packaging: string;
  externalRust?: boolean;
}

export async function buildUserspace(options: BuildOptions): Promise<void> {
  if (!/^[1-9][0-9]*$/.test(options.jobs)) throw new Error("jobs must be a positive integer");
  if (!options.components.length || new Set(options.components).size !== options.components.length)
    throw new Error("select distinct userspace components");
  const manifest: Record<string, Component> = JSON.parse(await readFile(options.manifest, "utf8"));
  const architecture = (await exec("dpkg", ["--print-architecture"])).stdout.trim();
  if (architecture !== "amd64")
    throw new Error("the inspected upstream Debian packaging supports amd64 only");
  if (options.components.some((name) => name !== "iptsd")) {
    await Promise.all([exec("cargo", ["--version"]), exec("rustc", ["--version"])]);
  }
  // Admit every selected donor before creating any output. No implicit fetch.
  for (const name of options.components) {
    if (!["iptsd", "surface-control", "surface-dtx-daemon"].includes(name) || !manifest[name])
      throw new Error(`unknown userspace component: ${name}`);
    const item = manifest[name];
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
  for (const name of options.components) {
    const item = manifest[name];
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
      patches: patchReceipts,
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
    console.log(`Surface userspace .deb builder (amd64; Node >=22.18)
build --output NEW-DIR [--component iptsd|surface-control|surface-dtx-daemon ...]
      [--jobs N] [--sources DIR] [--manifest FILE] [--external-rust]
Default components: iptsd and surface-control. Exports exact committed source,
applies carried packaging fixes, then runs upstream debhelper rules unsigned.
Build dependencies must already be installed. Cargo/Meson may download locked
crates/wrapped dependencies. Failed attempts survive; use a new output to retry.
--external-rust uses the installed rustup/mise toolchain via a selective Debian
build profile; all non-toolchain package dependencies are still checked.
Never builds a kernel, installs packages, changes services/udev, or enrolls keys.`);
    return;
  }
  if (positionals.length !== 1 || positionals[0] !== "build" || !values.output)
    throw new Error("expected build --output NEW-DIR; see --help");
  await buildUserspace({
    manifest: values.manifest!,
    sources: resolve(values.sources!),
    output: values.output,
    components: values.component ?? ["iptsd", "surface-control"],
    jobs: values.jobs!,
    packaging: join(bundle, "packaging"),
    externalRust: values["external-rust"] ?? false,
  });
}

realpath(process.argv[1] ?? "").then(
  async (self) => {
    if (self === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
  },
  () => {},
);
