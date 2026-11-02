/**
 * Pure unit coverage: ask grammar, ask-list parsing, extension-release
 * spelling/content, digest stability, GPG status parsing, current-link
 * digest reading.
 */

import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, it } from "vitest";
import {
  UsageError,
  buildExtensionRelease,
  canonicalJson,
  generationDigest,
  parseAsk,
  parseGpgStatuses,
  parsePackagesConfig,
  readCurrentDigest,
  systemdArchName,
} from "../../files/sidepkg/assemble-sysext.ts";
import { tmpRoot } from "./fixture.ts";

const tmpDirs: string[] = [];
afterAll(async () => {
  await Promise.all(
    tmpDirs.map((d) => fsp.rm(d, { recursive: true, force: true }).catch(() => undefined)),
  );
});

describe("parseAsk", () => {
  it("accepts exact names and repository/name", () => {
    assert.deepEqual(parseAsk("ttf-hack-nerd"), { raw: "ttf-hack-nerd", name: "ttf-hack-nerd" });
    assert.deepEqual(parseAsk("extra-3.9/ttf-hack-nerd"), {
      raw: "extra-3.9/ttf-hack-nerd",
      repo: "extra-3.9",
      name: "ttf-hack-nerd",
    });
    assert.deepEqual(parseAsk("a+b"), { raw: "a+b", name: "a+b" });
  });

  it("rejects globs, traversal, and malformed segments", () => {
    const bad = [
      "",
      " foo",
      "foo ",
      "*",
      "ttf-*",
      "?hack",
      "[abc]hack",
      "../evil",
      "foo/../bar",
      "./foo",
      "/abs",
      "repo/",
      "/name",
      "a/b/c",
      "..",
      ".",
      "repo//name",
    ];
    for (const raw of bad) {
      assert.throws(() => parseAsk(raw), UsageError, JSON.stringify(raw));
    }
  });
});

describe("parsePackagesConfig", () => {
  it("reads one ask per line, honoring blank lines and # comments", () => {
    const text = [
      "# header comment",
      "",
      "ttf-hack-nerd",
      "   ",
      "extra-3.9/ttf-hack-nerd # inline note",
      "#trailing comment",
      "ttf-iosevka-nerd",
    ].join("\n");
    assert.deepEqual(parsePackagesConfig(text), [
      "ttf-hack-nerd",
      "extra-3.9/ttf-hack-nerd",
      "ttf-iosevka-nerd",
    ]);
  });

  it("returns empty for blank configs", () => {
    assert.deepEqual(parsePackagesConfig(""), []);
    assert.deepEqual(parsePackagesConfig("\n\n# only comments\n"), []);
  });
});

describe("systemdArchName", () => {
  it("spells kernel architectures the systemd way", () => {
    assert.equal(systemdArchName("x86_64"), "x86-64");
    assert.equal(systemdArchName("aarch64"), "arm64");
    assert.equal(systemdArchName("armv7l"), "arm");
    assert.equal(systemdArchName("i686"), "x86");
    assert.equal(systemdArchName("riscv64"), "riscv64");
  });

  it("rejects unknown architectures", () => {
    assert.throws(() => systemdArchName("zpu"), /unknown host architecture/);
  });
});

describe("buildExtensionRelease", () => {
  it("pins to the host by default", () => {
    assert.equal(
      buildExtensionRelease(
        { ID: "steamos", VERSION_ID: "3.9.5", ID_LIKE: "arch" },
        { machine: "x86_64" },
      ),
      "ID=steamos\nVERSION_ID=3.9.5\nARCHITECTURE=x86-64\n",
    );
  });

  it("prefers SYSEXT_LEVEL when the host publishes one", () => {
    assert.equal(
      buildExtensionRelease({ ID: "holo", SYSEXT_LEVEL: "1" }, { machine: "x86_64" }),
      "ID=holo\nSYSEXT_LEVEL=1\nARCHITECTURE=x86-64\n",
    );
  });

  it("portable data uses ID=_any without version pinning", () => {
    assert.equal(
      buildExtensionRelease(
        { ID: "steamos", VERSION_ID: "3.9.5" },
        { portable: true, machine: "x86_64" },
      ),
      "ID=_any\nARCHITECTURE=x86-64\n",
    );
  });

  it("fails without a host ID", () => {
    assert.throws(() => buildExtensionRelease({}, {}), /no ID=/);
  });
});

describe("digest", () => {
  it("canonicalJson is key-order independent", () => {
    assert.equal(canonicalJson({ b: 1, a: [2, { d: 3, c: 4 }] }), '{"a":[2,{"c":4,"d":3}],"b":1}');
  });

  it("generationDigest is stable across key order and sensitive to inputs", () => {
    const base = {
      formatVersion: 1,
      pkg: {
        repo: "extra-3.9",
        name: "ttf-hack-nerd",
        version: "3.4.0-2",
        arch: "any",
        filename: "ttf-hack-nerd-3.4.0-2-any.pkg.tar.zst",
        csize: 123,
        sha256: "a".repeat(64),
        sigSha256: "b".repeat(64),
      },
      policy: {
        include: [] as string[],
        portableData: false,
        extensionRelease: "ID=steamos\n",
        maxTotalBytes: 1,
        maxEntries: 2,
      },
    };
    const first = generationDigest(base);
    assert.equal(first, generationDigest(structuredClone(base)));
    assert.match(first, /^[0-9a-f]{32}$/);
    assert.notEqual(first, generationDigest({ ...base, pkg: { ...base.pkg, version: "3.4.0-3" } }));
    assert.notEqual(
      first,
      generationDigest({ ...base, policy: { ...base.policy, include: ["usr/**"] } }),
    );
    assert.notEqual(
      first,
      generationDigest({ ...base, policy: { ...base.policy, extensionRelease: "ID=_any\n" } }),
    );
  });
});

describe("parseGpgStatuses", () => {
  it("requires GOODSIG, VALIDSIG, and full trust", () => {
    const good = parseGpgStatuses([
      "[GNUPG:] KEY_CONSIDERED ABC 0",
      "[GNUPG:] SIG_ID xyz 2026-07-27 123",
      "[GNUPG:] GOODSIG ABC Repo Signer",
      "[GNUPG:] VALIDSIG FPR123 1785000000 1785000000 0 0 1 0 18 2",
      "[GNUPG:] TRUST_FULLY",
    ]);
    assert.equal(good.goodsig, true);
    assert.equal(good.fingerprint, "FPR123");
    assert.equal(good.sigTimestamp, "1785000000");
    assert.equal(good.trust, "fully");
    assert.deepEqual(good.problems, []);
  });

  it("accepts TRUST_ULTIMATE and records problem markers", () => {
    const parsed = parseGpgStatuses([
      "[GNUPG:] GOODSIG A x",
      "[GNUPG:] TRUST_ULTIMATE",
      "[GNUPG:] KEYEXPIRED",
    ]);
    assert.equal(parsed.trust, "ultimate");
    assert.deepEqual(parsed.problems, ["KEYEXPIRED"]);
  });

  it("detects bad signatures", () => {
    const parsed = parseGpgStatuses(["[GNUPG:] BADSIG ABC who", "[GNUPG:] TRUST_FULLY"]);
    assert.equal(parsed.goodsig, false);
    assert.deepEqual(parsed.problems, ["BADSIG"]);
  });
});

describe("readCurrentDigest", () => {
  it("extracts the digest from a well-formed current link", async () => {
    const dir = await tmpRoot("sidepkg-current");
    tmpDirs.push(dir);
    const digest = "a".repeat(32);
    const ext = path.join(dir, "generations", digest, "sysext-ttf-hack-nerd");
    await fsp.mkdir(ext, { recursive: true });
    await fsp.symlink(path.relative(dir, ext), path.join(dir, "current"));
    assert.equal(await readCurrentDigest(dir), digest);
  });

  it("tolerates missing and foreign links", async () => {
    const dir = await tmpRoot("sidepkg-current-missing");
    tmpDirs.push(dir);
    assert.equal(await readCurrentDigest(dir), null);
    await fsp.mkdir(path.join(dir, "elsewhere"), { recursive: true });
    await fsp.symlink("elsewhere", path.join(dir, "current"));
    assert.equal(await readCurrentDigest(dir), null);
  });

  it("uses the real machine for release spelling when unspecified", () => {
    const release = buildExtensionRelease({ ID: "x" }, {});
    assert.ok(release.endsWith(`ARCHITECTURE=${systemdArchName(os.machine())}\n`));
  });
});
