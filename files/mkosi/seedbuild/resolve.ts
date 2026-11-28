import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { createReadStream } from "node:fs";
import type { Stats } from "node:fs";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Readable } from "node:stream";
import { archivesOf, inreleaseHash, KERNEL_FLAVOR, kernelImages, mirrorOf } from "./debian.ts";
import { dateOf, profileProxy, readPins, shellLines } from "./resolved-inputs.ts";
import type { Archive, Inputs, PinSet, Resolved } from "./resolved-inputs.ts";

const DEBIAN_KEYS = "/usr/share/keyrings/debian-archive-keyring.gpg";
const NODE_KEYS = fileURLToPath(new URL("../seed-clean.node-release-keys.asc", import.meta.url));
const SUITES = ["forky", "trixie"];
const K2_SUITE = "trixie";
const K2_INDEX = "main/binary-amd64/Packages.xz";
const NODE_INDEX = "https://nodejs.org/dist/index.json";
const MISE_API = "https://api.github.com/repos/jdx/mise/releases";
const VERSION = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const SHA256 = /^[0-9a-f]{64}$/;

type NodeRelease = { lts: string | boolean; version: string };
export function pickLts(index: NodeRelease[]): string {
  // Node orders index.json newest first; the first marked LTS is authoritative.
  const entry = index.find((release) => release.lts);
  if (!entry) throw new Error("index.json marks no release LTS");
  const version = entry.version.replace(/^v+/, "");
  if (!VERSION.test(version))
    throw new Error(`the newest LTS release is not a release: ${version}`);
  return version;
}

async function collect(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function command(
  bin: string,
  args: string[],
): Promise<{ stdout: Buffer; stderr: string; code: number | null }> {
  const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
  const [[code], stdout, stderr] = await Promise.all([
    once(child, "close"),
    collect(child.stdout),
    collect(child.stderr),
  ]);
  return { stdout, stderr: stderr.toString().trim(), code };
}

async function curl(url: string, dest?: string, proxy?: string | null): Promise<Buffer> {
  const args = ["--fail", "--location", "--retry", "2", "--silent", "--show-error"];
  if (proxy) args.push("--proxy", proxy);
  if (dest) args.push("--output", dest);
  const result = await command("curl", [...args, "--", url]);
  if (result.code !== 0) throw new Error(`fetch failed: ${url}: ${result.stderr}`);
  return result.stdout;
}

async function gpgv(keyring: string, ...files: string[]): Promise<string> {
  const result = await command("gpgv", ["--keyring", keyring, ...files]);
  if (result.code !== 0)
    throw new Error(`gpgv refused ${basename(files.at(-1)!)}: ${result.stderr}`);
  const fingerprint =
    /Primary key fingerprint: ([0-9A-F ]+)/.exec(result.stderr) ??
    /(?:using \w+ )?key (?:ID )?([0-9A-F]{16,})/.exec(result.stderr);
  return fingerprint && /Good signature /.test(result.stderr)
    ? fingerprint[1].replaceAll(" ", "").toLowerCase()
    : "not named";
}

async function nodeKeyring(inputs: string): Promise<string> {
  // gpgv needs a keybox; import only the carried release keys into the run.
  const home = join(inputs, "node-release-keys.gnupg");
  await rm(home, { recursive: true, force: true });
  await mkdir(home, { mode: 0o700 });
  const result = await command("gpg", ["--batch", "--homedir", home, "--import", NODE_KEYS]);
  if (result.code !== 0) throw new Error(`cannot import Node release keys: ${result.stderr}`);
  return join(home, "pubring.kbx");
}

async function sha256(path: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest("hex");
}

async function statIfPresent(path: string): Promise<Stats | undefined> {
  try {
    return await stat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

async function ensured(
  url: string,
  path: string,
  digest: string,
  proxy?: string | null,
): Promise<Archive> {
  const existing = await statIfPresent(path);
  if (!(existing?.isFile() && (await sha256(path)) === digest)) {
    await curl(url, path, proxy);
    if ((await sha256(path)) !== digest) throw new Error(`Checksum mismatch: ${path}`);
  }
  return { file: basename(path), url, bytes: (await stat(path)).size, sha256: digest };
}

async function kernel(
  inputs: string,
  pins: PinSet,
  base: string,
  proxy: string,
  releaseDigest: string,
): Promise<Inputs["k2"]> {
  const index = join(inputs, "trixie-main-amd64.xz");
  const url = `${base}/dists/${K2_SUITE}/${K2_INDEX}`;
  const release = `${K2_SUITE}.InRelease`;
  await curl(url, index, proxy);
  const inrelease = (await readFile(join(inputs, release), "utf8")).replaceAll("\r\n", "\n");
  if ((await sha256(index)) !== inreleaseHash(inrelease, K2_INDEX))
    throw new Error(`Checksum mismatch: ${index}`);
  const unpacked = await command("xz", ["--decompress", "--stdout", "--", index]);
  if (unpacked.code !== 0) throw new Error(`cannot decode ${index}: ${unpacked.stderr}`);
  const images = kernelImages(unpacked.stdout.toString());
  const row = pins.k2 ? images.find(([name]) => name === pins.k2) : images[0];
  if (!row) throw new Error(`k2: the signed ${K2_SUITE} index lists no ${pins.k2}`);
  const [pkg, version, path, digest] = row;
  const archive = await ensured(`${base}/${path}`, join(inputs, basename(path)), digest, proxy);
  await writeFile(join(inputs, "g2.txt"), `${row.join(" ")}\n`);
  return {
    value: pkg,
    version,
    path,
    origin: pins.k2 ? "pin" : "derived",
    how: pins.k2
      ? `the pinned package, in the signed ${K2_SUITE} index`
      : `the newest linux-image-*${KERNEL_FLAVOR} in the signed ${K2_SUITE} main index`,
    source: url,
    archive,
    sha256From: { InRelease: release, sha256: releaseDigest },
  };
}

async function nodeRelease(inputs: string, pins: PinSet): Promise<Inputs["node"]> {
  const node = pins.node || pickLts(JSON.parse((await curl(NODE_INDEX)).toString()));
  if (!VERSION.test(node)) throw new Error(`node: not a release version: ${node}`);
  const listed = join(inputs, `node-v${node}.SHASUMS256.txt`),
    signed = `${listed}.sig`;
  const base = `https://nodejs.org/dist/v${node}/`;
  await curl(`${base}SHASUMS256.txt`, listed);
  await curl(`${base}SHASUMS256.txt.sig`, signed);
  const signer = await gpgv(await nodeKeyring(inputs), signed, listed);
  const archive = `node-v${node}-linux-x64.tar.xz`;
  const row = (await readFile(listed, "utf8"))
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/))
    .find((fields) => fields.length === 2 && fields[1] === archive);
  if (!row) throw new Error(`the signed checksum list does not name ${archive}`);
  const [digest] = row;
  if (pins.node_sha256 && pins.node_sha256 !== digest)
    throw new Error(`node_sha256: the pin is not the signed digest of ${archive}`);
  return {
    value: node,
    origin: pins.node ? "pin" : "derived",
    how: pins.node
      ? "the pinned version"
      : "the newest release that nodejs.org/dist/index.json marks LTS",
    source: pins.node ? null : NODE_INDEX,
    archive: await ensured(base + archive, join(inputs, archive), digest),
    sha256From: {
      url: `${base}SHASUMS256.txt`,
      signedBy: signer,
      pinned: Boolean(pins.node_sha256),
    },
  };
}

async function miseRelease(inputs: string, pins: PinSet): Promise<Inputs["mise"]> {
  const tag: string = pins.mise
    ? `v${pins.mise}`
    : JSON.parse((await curl(`${MISE_API}/latest`)).toString()).tag_name;
  const mise = tag.replace(/^v+/, "");
  if (!VERSION.test(mise)) throw new Error(`mise: not a release version: ${tag}`);
  const archive = `mise-v${mise}-linux-x64.tar.gz`;
  let digest = pins.mise_sha256,
    sha256From = "pin";
  if (!digest) {
    const release: { assets?: { name: string; digest?: string }[] } = JSON.parse(
      (await curl(`${MISE_API}/tags/${tag}`)).toString(),
    );
    digest = release.assets
      ?.find((asset) => asset.name === archive)
      ?.digest?.replace(/^sha256:/, "");
    sha256From = "GitHub release asset digest";
    if (!digest)
      throw new Error(`GitHub records no digest for ${archive}: pin mise_sha256 for this run`);
  }
  if (!SHA256.test(digest)) throw new Error(`mise_sha256: not a SHA-256: ${digest}`);
  return {
    value: mise,
    origin: pins.mise ? "pin" : "derived",
    how: pins.mise ? "the pinned version" : "the newest GitHub release",
    source: pins.mise ? null : `${MISE_API}/latest`,
    archive: await ensured(
      `https://github.com/jdx/mise/releases/download/${tag}/${archive}`,
      join(inputs, archive),
      digest,
    ),
    sha256From,
  };
}

async function resolve(inputs: string, pins: PinSet, proxy: string): Promise<Resolved> {
  const snapshot = pins.snapshot || "";
  if (snapshot && !/^[0-9]{8}T[0-9]{6}Z$/.test(snapshot))
    throw new Error(`snapshot: not a Debian archive timestamp: ${snapshot}`);
  const now = new Date().toISOString();
  const date = pins.date || now.slice(0, 10).replaceAll("-", "");
  dateOf(date);
  const commit = pins.render_commit || "";
  if (!/^[0-9a-f]{7,40}$/.test(commit))
    throw new Error(
      "render_commit is required in seed-clean.pins: the render source is not derived",
    );
  const mirror = mirrorOf(snapshot, proxy),
    archives = archivesOf(snapshot, mirror);
  const suites: Resolved["suites"] = [];
  for (const suite of SUITES) {
    const url = `${archives.debian}/dists/${suite}/InRelease`,
      file = join(inputs, `${suite}.InRelease`);
    await curl(url, file, proxy);
    await gpgv(DEBIAN_KEYS, file);
    suites.push({ suite, url, sha256: await sha256(file) });
  }
  return {
    schema: 1,
    resolvedAt: `${now.slice(0, 19)}+00:00`,
    pins,
    archives,
    suites,
    inputs: {
      snapshot: {
        value: snapshot || null,
        origin: snapshot ? "pin" : "default",
        how: snapshot ? "a pinned Debian archive snapshot" : "not pinned: the rolling mirror",
      },
      mirror: {
        value: mirror,
        origin: "derived",
        how: proxy
          ? "the profile's APT_PROXY makes it http, the scheme a cacher caches"
          : "no proxy in the profile: https",
      },
      aptProxy: { value: proxy || null, origin: "the private profile's APT_PROXY" },
      date: {
        value: date,
        origin: pins.date ? "pin" : "default",
        how: pins.date ? "the pinned build stamp" : "the day of the run",
      },
      renderCommit: { value: commit, origin: "pin", required: true },
      k2: await kernel(
        inputs,
        pins,
        archives.debian,
        proxy,
        suites.find((suite) => suite.suite === K2_SUITE)!.sha256,
      ),
      node: await nodeRelease(inputs, pins),
      mise: await miseRelease(inputs, pins),
    },
  };
}

function sortedJson(_key: string, value: unknown): unknown {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

/** The prepare seam; inputs/ was created and the run/profile validated by the shell. */
export async function resolveRun(work: string, pinsFile: string, profile: string): Promise<void> {
  const inputs = join(work, "inputs"),
    record = join(inputs, "resolved.json");
  if (await statIfPresent(record)) {
    const saved: Resolved = JSON.parse(await readFile(record, "utf8"));
    for (const [key, item] of Object.entries(saved.inputs)) {
      if ("archive" in item) {
        const { url, file, sha256 } = item.archive;
        await ensured(
          url,
          join(inputs, file),
          sha256,
          key === "k2" ? saved.inputs.aptProxy.value : null,
        );
      }
    }
    await writeFile(join(inputs, "resolved.txt"), `${shellLines(saved).join("\n")}\n`);
    return;
  }
  const resolved = await resolve(
    inputs,
    readPins(await readFile(pinsFile, "utf8")),
    profileProxy(await readFile(profile, "utf8")),
  );
  await writeFile(join(inputs, "resolved.txt"), `${shellLines(resolved).join("\n")}\n`);
  await writeFile(record, `${JSON.stringify(resolved, sortedJson, 2)}\n`);
  for (const key of (Object.keys(resolved.inputs) as (keyof Inputs)[]).sort()) {
    const { value, origin, how } = resolved.inputs[key];
    console.log(`${key}: ${value ?? "None"} [${origin}] ${how ?? ""}`);
  }
}
