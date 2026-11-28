import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import {
  archivesOf,
  compareVersions,
  inreleaseHash,
  kernelImages,
  mirrorOf,
} from "../../files/mkosi/seedbuild/debian.ts";
import { pickLts } from "../../files/mkosi/seedbuild/resolve.ts";
import {
  profileProxy,
  readPins,
  SAFE,
  shellLines,
} from "../../files/mkosi/seedbuild/resolved-inputs.ts";
import type { Resolved } from "../../files/mkosi/seedbuild/resolved-inputs.ts";

const mkosi = new URL("../../files/mkosi/", import.meta.url);
const executable = fileURLToPath(new URL("seedbuild/resolve-run.ts", mkosi));
const proxy = "http://127.0.0.1:3142/";
const commit = "afc7805341ece0acae4449df004cdc5b5c8dc513";
const index = [
  { version: "v27.0.0-alpha.0.2.0", lts: false },
  { version: "v26.13.1", lts: "Lithium" },
  { version: "v26.13.0", lts: "Lithium" },
  { version: "v24.22.3", lts: "Krypton" },
];
const kernels = [
  "6.12.9+deb13-amd64",
  "6.12.117+deb13-rt-amd64",
  "6.12.117+deb13-amd64",
  "amd64",
  "6.12.118+deb13-amd64",
  "6.12.118+deb13-cloud-amd64",
];
const sha = (bytes: string | Buffer): string => createHash("sha256").update(bytes).digest("hex");
const packages = kernels.map((kernel, i) => {
  const name = `linux-image-${kernel}`,
    version = `${["6.12.9", "6.12.117", "6.12.117", "6.12.117", "6.12.118", "6.12.118"][i]}-1`;
  return {
    name,
    version,
    file: `${name}_${version}_amd64.deb`,
    digest: sha(kernel),
    bytes: kernel,
  };
});
const packageIndex = packages
  .map(
    ({ name, version, file, digest }) =>
      `Package: ${name}\nVersion: ${version}\nFilename: pool/main/l/linux/${file}\nSHA256: ${digest}\n`,
  )
  .join("\n");

void test("pins and simple profile values match the recipe", async () => {
  assert.deepEqual(
    { ...readPins("# a comment\n\nnode=26.13.1\n#mise=2026.11.14\n\n k2=linux-image-x \n") },
    { node: "26.13.1", k2: "linux-image-x" },
  );
  assert.throws(() => readPins("node"), /KEY=VALUE/);
  assert.throws(() => readPins("node=1\nnode=2"), /KEY=VALUE/);
  const text = await readFile(new URL("seed-clean.pins", mkosi), "utf8");
  assert.deepEqual(Object.keys(readPins(text)), ["render_commit"]);
  const offered = text
    .split("\n")
    .filter((line) => line.startsWith("#") && !line.startsWith("# ") && line.includes("="))
    .map((line) => line.slice(1).split("=")[0])
    .filter((key) => SAFE.test(key));
  assert.deepEqual(offered, [
    "snapshot",
    "date",
    "node",
    "node_sha256",
    "mise",
    "mise_sha256",
    "k2",
  ]);
  for (const value of [`'${proxy}'`, `"${proxy}"`, `${proxy} # comment`]) {
    assert.equal(profileProxy(`USERMODE: true\nAPT_PROXY: ${value}\n`), proxy);
  }
  for (const value of [
    'APT_PROXY: ""',
    "APT_PROXY:",
    "APT_PROXY: ~",
    "APT_PROXY: Null",
    `#APT_PROXY: '${proxy}'`,
    "USERMODE: true",
  ]) {
    assert.equal(profileProxy(value), "");
  }
});

void test("mirror and Node LTS derivation", () => {
  const snapshot = "20261126T000000Z";
  assert.equal(mirrorOf("", ""), "https://deb.debian.org");
  assert.equal(mirrorOf("", proxy), "http://deb.debian.org");
  assert.equal(mirrorOf(snapshot, proxy), "http://snapshot.debian.org");
  assert.deepEqual(archivesOf("", "https://deb.debian.org"), {
    debian: "https://deb.debian.org/debian",
    "debian-debug": "http://deb.debian.org/debian-debug",
    "debian-security": "http://deb.debian.org/debian-security",
  });
  assert.deepEqual(
    Object.values(archivesOf(snapshot, "https://snapshot.debian.org")),
    ["debian", "debian-debug", "debian-security"].map(
      (base) => `https://snapshot.debian.org/archive/${base}/${snapshot}`,
    ),
  );
  assert.equal(pickLts(index), "26.13.1");
  assert.throws(() => pickLts([index[0]]), /no release LTS/);
  assert.throws(() => pickLts([{ version: "v27.0.0-rc.1", lts: "Soon" }]), /not a release/);
});

void test("only default amd64 images count; SHA256 is selected within its InRelease field", () => {
  const images = kernelImages(packageIndex.trimEnd());
  assert.deepEqual(
    images,
    [4, 2, 0].map((i) => {
      const { name, version, file, digest } = packages[i];
      return [name, version, `pool/main/l/linux/${file}`, digest];
    }),
  );
  assert.throws(
    () => kernelImages("Package: linux-image-6.12.117+deb13-cloud-amd64\n"),
    /lists no/,
  );
  const text =
    `Suite: trixie\nSHA256:\n\n ${"a".repeat(64)} 123 main/binary-amd64/Packages.xz\n` +
    ` ${"b".repeat(64)} 456 main/binary-i386/Packages.xz\nSHA512:\n ${"c".repeat(128)} 123 main/binary-amd64/Packages.xz\n`;
  assert.equal(inreleaseHash(text, "main/binary-amd64/Packages.xz"), "a".repeat(64));
  assert.equal(inreleaseHash(text, "main/binary-i386/Packages.xz"), "b".repeat(64));
  assert.throws(() => inreleaseHash(text, "main/binary-arm64/Packages.xz"), /does not list/);
  assert.throws(
    () => inreleaseHash("Suite: trixie\n", "main/binary-amd64/Packages.xz"),
    /lists no SHA256/,
  );
});

void test("Debian version order agrees with dpkg (including epoch, revision and tilde)", () => {
  for (const [a, b, sign] of [
    ["1:6.12.9-1", "1:6.12.117-1", -1],
    ["6.12.117-1", "6.12.117-1", 0],
    ["6.12.117~rc1-1", "6.12.117-1", -1],
    ["6.12.117a-1", "6.12.117-1", 1],
    ["6.12.117-1", "1:6.12.9-1", -1],
    ["6.12.117-1", "6.12.117+deb13-1", -1],
    ["2.0-0", "2.0", 0],
    ["1.0~dfsg-3", "1.0-1", -1],
    ["3.14.0-1", "3.9.0-1", 1],
    ["26.13.1-1", "26.13.10-1", -1],
  ] as const) {
    assert.equal(compareVersions(a, b), sign);
    assert.equal(compareVersions(b, a), sign ? -sign : 0);
    const dpkg = spawnSync("dpkg", [
      "--compare-versions",
      a,
      sign < 0 ? "lt" : sign > 0 ? "gt" : "eq",
      b,
    ]);
    if ((dpkg.error as NodeJS.ErrnoException | undefined)?.code !== "ENOENT")
      assert.equal(dpkg.status, 0);
  }
});

/** All fetches/signatures are fakes; xz decompression and all SHA-256 checks are real. */
async function fixture(
  t: TestContext,
  options: { snapshot?: string; withProxy?: boolean; refuse?: string } = {},
) {
  const work = await mkdtemp(join(tmpdir(), "seedbuild-resolve-"));
  t.after(() => rm(work, { recursive: true, force: true }));
  const inputs = join(work, "inputs"),
    bin = join(work, "bin"),
    pins = join(work, "pins"),
    profile = join(work, "profile.yml");
  const log = join(work, "calls.jsonl"),
    payloads = join(work, "payloads.json");
  await Promise.all([mkdir(inputs), mkdir(bin)]);
  const compressed = spawnSync("xz", ["--compress", "--stdout"], { input: packageIndex });
  assert.equal(compressed.status, 0);
  const base = archivesOf(
    options.snapshot ?? "",
    mirrorOf(options.snapshot ?? "", options.withProxy ? proxy : ""),
  ).debian;
  const node = "node-v26.13.1-linux-x64.tar.xz",
    mise = "mise-v2026.11.14-linux-x64.tar.gz";
  const nodeBase = "https://nodejs.org/dist/v26.13.1/",
    miseBase = "https://api.github.com/repos/jdx/mise/releases";
  const trixie = `Suite: trixie\nSHA256:\n ${sha(compressed.stdout)}  ${compressed.stdout.length} main/binary-amd64/Packages.xz\n`;
  const urls: Record<string, string | Buffer> = {
    [`${base}/dists/forky/InRelease`]: "Suite: forky\n",
    [`${base}/dists/trixie/InRelease`]: trixie,
    [`${base}/dists/trixie/main/binary-amd64/Packages.xz`]: compressed.stdout,
    ["https://nodejs.org/dist/index.json"]: JSON.stringify(index),
    [`${nodeBase}SHASUMS256.txt`]: `${sha("node")}  ${node}\n`,
    [`${nodeBase}SHASUMS256.txt.sig`]: "fixture signature",
    [`${nodeBase}${node}`]: "node",
    [`${miseBase}/latest`]: '{"tag_name":"v2026.11.14"}',
    [`${miseBase}/tags/v2026.11.14`]: JSON.stringify({
      assets: [{ name: mise, digest: `sha256:${sha("mise")}` }],
    }),
    [`https://github.com/jdx/mise/releases/download/v2026.11.14/${mise}`]: "mise",
  };
  for (const row of packages) urls[`${base}/pool/main/l/linux/${row.file}`] = row.bytes;
  async function setUrls(): Promise<void> {
    await writeFile(
      payloads,
      JSON.stringify(
        Object.fromEntries(
          Object.entries(urls).map(([url, bytes]) => [url, Buffer.from(bytes).toString("base64")]),
        ),
      ),
    );
  }
  await setUrls();
  await writeFile(pins, `render_commit=${commit}\ndate=20261127\n`);
  await writeFile(profile, options.withProxy ? `APT_PROXY: '${proxy}'\n` : "");
  const fake = `#!/usr/bin/env python3
import base64, json, os, pathlib, sys
tool = pathlib.Path(sys.argv[0]).name
args = sys.argv[1:]
with open(os.environ["FAKE_LOG"], "a") as log:
    log.write(json.dumps([tool, *args]) + "\\n")
if tool == "curl":
    fixtures = json.loads(pathlib.Path(os.environ["FAKE_PAYLOADS"]).read_text())
    if args[-1] not in fixtures:
        sys.exit("unexpected fetch: " + args[-1])
    body = base64.b64decode(fixtures[args[-1]])
    if "--output" in args:
        pathlib.Path(args[args.index("--output") + 1]).write_bytes(body)
    else:
        sys.stdout.buffer.write(body)
elif tool == "gpgv":
    if os.environ.get("FAKE_REFUSE") in [pathlib.Path(p).name for p in args[2:]]:
        sys.exit("bad signature")
    print('gpgv: Good signature from "Fixture"\\nPrimary key fingerprint: 0001 0002 ABCD', file=sys.stderr)
`;
  for (const tool of ["curl", "gpg", "gpgv"])
    await writeFile(join(bin, tool), fake, { mode: 0o700 });
  const run = () =>
    spawnSync(process.execPath, [executable, work, pins, profile], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${bin}:/usr/bin:/bin`,
        FAKE_LOG: log,
        FAKE_PAYLOADS: payloads,
        FAKE_REFUSE: options.refuse ?? "",
      },
    });
  async function calls(): Promise<string[][]> {
    return (await readFile(log, "utf8"))
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  }
  return { inputs, pins, profile, run, calls, log, base, trixie, urls, setUrls };
}

void test("fresh and repeat resolution keep signed authorities, recorded proxy and shell contract", async (t) => {
  const f = await fixture(t, { withProxy: true });
  const out = f.run();
  assert.equal(out.status, 0, out.stderr);
  const recordFile = join(f.inputs, "resolved.json"),
    shellFile = join(f.inputs, "resolved.txt"),
    g2File = join(f.inputs, "g2.txt");
  const json = await readFile(recordFile, "utf8"),
    saved: Resolved = JSON.parse(json);
  assert.equal(saved.schema, 1);
  assert.equal(saved.inputs.k2.value, packages[4].name);
  assert.deepEqual(saved.inputs.k2.sha256From, {
    InRelease: "trixie.InRelease",
    sha256: sha(f.trixie),
  });
  assert.equal(saved.inputs.k2.archive.sha256, packages[4].digest);
  assert.equal(saved.inputs.k2.origin, "derived");
  assert.equal(saved.inputs.node.value, "26.13.1");
  assert.equal(saved.inputs.node.sha256From.signedBy, "00010002abcd");
  assert.equal(saved.inputs.node.archive.sha256, sha("node"));
  assert.equal(saved.inputs.mise.archive.sha256, sha("mise"));
  assert.equal(saved.inputs.mise.sha256From, "GitHub release asset digest");
  assert.equal(saved.inputs.renderCommit.value, commit);
  const expected = `${packages[4].name} ${packages[4].version} pool/main/l/linux/${packages[4].file} ${packages[4].digest}\n`;
  assert.equal(await readFile(g2File, "utf8"), expected);
  const shell = await readFile(shellFile, "utf8");
  const replay = shellLines({ ...saved, resolvedAt: "2026-11-27T23:59:20+00:00" });
  assert.deepEqual(replay.slice(0, 2), ["v1=20261127-2359", "v2=20261128-0000"]);
  const sourced = spawnSync(
    "bash",
    ["-eu", "-c", `${replay.join("\n")}\nprintf '%s' "$node $k2 $apt_proxy [$snapshot]"`],
    { encoding: "utf8" },
  );
  assert.equal(sourced.stdout, `26.13.1 ${packages[4].name} ${proxy} []`);
  assert.throws(
    () =>
      shellLines({
        ...saved,
        inputs: { ...saved.inputs, node: { ...saved.inputs.node, value: "26.13.1; touch x" } },
      }),
    /not a value/,
  );
  const calls = await f.calls();
  for (const [, ...args] of calls.filter(([tool]) => tool === "curl")) {
    assert.equal(args.includes("--proxy"), args.at(-1)!.startsWith(f.base));
    if (args.includes("--proxy")) assert.equal(args[args.indexOf("--proxy") + 1], proxy);
  }
  const gpgv = calls.filter(([tool]) => tool === "gpgv");
  assert.deepEqual(
    gpgv,
    ["forky", "trixie"]
      .map((suite) => [
        "gpgv",
        "--keyring",
        "/usr/share/keyrings/debian-archive-keyring.gpg",
        join(f.inputs, `${suite}.InRelease`),
      ])
      .concat([
        [
          "gpgv",
          "--keyring",
          join(f.inputs, "node-release-keys.gnupg/pubring.kbx"),
          join(f.inputs, "node-v26.13.1.SHASUMS256.txt.sig"),
          join(f.inputs, "node-v26.13.1.SHASUMS256.txt"),
        ],
      ]),
  );
  assert.deepEqual(
    calls.find(([tool]) => tool === "gpg"),
    [
      "gpg",
      "--batch",
      "--homedir",
      join(f.inputs, "node-release-keys.gnupg"),
      "--import",
      fileURLToPath(new URL("seed-clean.node-release-keys.asc", mkosi)),
    ],
  );

  await rm(f.pins); // resolution cannot depend on new or unavailable pins/profile
  await rm(f.profile);
  await rm(shellFile);
  await writeFile(join(f.inputs, packages[4].file), "damaged kernel");
  await writeFile(f.log, "");
  assert.equal(f.run().status, 0);
  assert.deepEqual(
    (await f.calls()).map((args) => args.slice(-1)),
    [[saved.inputs.k2.archive.url]],
  );
  assert.ok((await f.calls())[0].includes(proxy));
  assert.equal(await readFile(recordFile, "utf8"), json);
  assert.equal(await readFile(shellFile, "utf8"), shell);
  assert.equal(await readFile(g2File, "utf8"), expected);
  await writeFile(join(f.inputs, packages[4].file), "damaged kernel");
  f.urls[saved.inputs.k2.archive.url] = "still the wrong bytes";
  await f.setUrls();
  assert.match(f.run().stderr, /Checksum mismatch:.*\.deb/);
  assert.equal(await readFile(recordFile, "utf8"), json);
});

void test("pins can select a kernel in the signed snapshot and avoid the GitHub asset query", async (t) => {
  const snapshot = "20261126T000000Z";
  const f = await fixture(t, { snapshot });
  await writeFile(
    f.pins,
    `render_commit=${commit}\nsnapshot=${snapshot}\nk2=${packages[0].name}\nnode=26.13.1\nmise=2026.11.14\nmise_sha256=${sha("mise")}\n`,
  );
  const out = f.run();
  assert.equal(out.status, 0, out.stderr);
  const saved: Resolved = JSON.parse(await readFile(join(f.inputs, "resolved.json"), "utf8"));
  assert.equal(saved.inputs.k2.value, packages[0].name);
  assert.equal(saved.inputs.k2.origin, "pin");
  assert.equal(saved.inputs.snapshot.value, snapshot);
  assert.equal(saved.inputs.mise.sha256From, "pin");
  assert.equal(saved.inputs.node.origin, "pin");
  assert.ok(
    (await f.calls()).every(
      (call) => !call.includes("--proxy") && !/index\.json$|api\.github/.test(call.at(-1)!),
    ),
  );
});

void test("do not trust the package index or a pinned Node digest instead of its signature", async (t) => {
  const invalidRelease = await fixture(t, { refuse: "trixie.InRelease" });
  assert.match(invalidRelease.run().stderr, /gpgv refused trixie\.InRelease/);
  assert.ok((await invalidRelease.calls()).every((args) => !args.at(-1)!.includes("Packages.xz")));
  const invalidNode = await fixture(t, { refuse: "node-v26.13.1.SHASUMS256.txt.sig" });
  assert.match(invalidNode.run().stderr, /gpgv refused node-v26.13.1/);
  assert.ok((await invalidNode.calls()).every((args) => !args.at(-1)!.endsWith("tar.xz")));
  const invalidIndex = await fixture(t);
  invalidIndex.urls[`${invalidIndex.base}/dists/trixie/main/binary-amd64/Packages.xz`] =
    "different bytes";
  await invalidIndex.setUrls();
  assert.match(invalidIndex.run().stderr, /Checksum mismatch:.*trixie-main-amd64\.xz/);
  assert.ok((await invalidIndex.calls()).every((args) => !args.at(-1)!.endsWith(".deb")));
  const invalidPin = await fixture(t);
  await writeFile(invalidPin.pins, `render_commit=${commit}\nnode_sha256=${"0".repeat(64)}\n`);
  assert.match(invalidPin.run().stderr, /node_sha256: the pin is not the signed digest/);
  assert.ok((await invalidPin.calls()).every((args) => !args.at(-1)!.endsWith("tar.xz")));
});
