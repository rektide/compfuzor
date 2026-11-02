/**
 * GPG verification coverage with real, isolated throwaway keys: a
 * trusted signer passes and records its fingerprint; tampered
 * artifacts, wrong-key signatures, and unsigned data fail closed.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fsp from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, it } from "vitest";
import { SidepkgError, gpgVerify } from "../../files/sidepkg/assemble-sysext.ts";
import {
  type GpgKey,
  buildPackageTar,
  gzipTar,
  gpgSignFile,
  gpgSignFileAt,
  makeExpiredTrustedKey,
  makeGpgHome,
  tmpRoot,
} from "./fixture.ts";

const tools = {
  python3: "python3",
  zstd: "zstd",
  gpg: "gpg",
  curl: "curl",
  pacmanConf: "pacman-conf",
};

const scratchDirs: string[] = [];
let trusted: GpgKey;
let bystander: GpgKey;
let artifact: string;
let sig: string;

beforeAll(async () => {
  const trustedHome = await makeGpgHome([
    { userId: "repo signer <repo@fixture.test>", trusted: true },
  ]);
  trusted = trustedHome[0]!;
  // A second key generated in its own home is exported into the trusted
  // home as a plain public key: present in the keyring, but the trustdb
  // does not ultimate-trust it (same-home generation would).
  const bystanderHome = await makeGpgHome([
    { userId: "unknown bystander <other@fixture.test>", trusted: false },
  ]);
  bystander = bystanderHome[0]!;
  scratchDirs.push(trusted.home, bystander.home);
  const res = spawnSync(
    "gpg",
    ["--homedir", bystander.home, "--batch", "--armor", "--export", bystander.fpr],
    { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
  );
  if (res.status !== 0 || !res.stdout) throw new Error(`export failed: ${res.stderr}`);
  const imported = spawnSync("gpg", ["--homedir", trusted.home, "--batch", "--import"], {
    encoding: "utf8",
    input: res.stdout,
  });
  if (imported.status !== 0) throw new Error(`import failed: ${imported.stderr}`);
  const work = await tmpRoot("sidepkg-verify");
  scratchDirs.push(work);
  artifact = path.join(work, "ttf-hack-nerd-3.4.0-2-any.pkg.tar.zst");
  await fsp.writeFile(
    artifact,
    gzipTar(buildPackageTar({ name: "ttf-hack-nerd", version: "3.4.0-2" })),
  );
  sig = `${artifact}.sig`;
  await fsp.writeFile(sig, await gpgSignFile(trusted, artifact));
});

afterAll(async () => {
  await Promise.all(
    scratchDirs.map((d) => fsp.rm(d, { recursive: true, force: true }).catch(() => undefined)),
  );
});

const scratchHome = async (): Promise<string> => {
  const dir = await tmpRoot("sidepkg-gpgscratch");
  scratchDirs.push(dir);
  return dir;
};

describe("gpgVerify", () => {
  it("accepts a fully-trusted signature and records evidence", async () => {
    const proof = await gpgVerify({
      tools,
      gpgDir: trusted.home,
      scratchDir: await scratchHome(),
      artifact,
      sig,
    });
    assert.equal(proof.fingerprint, trusted.fpr);
    assert.equal(proof.trust, "ultimate");
    assert.ok(proof.statuses.some((s) => s.includes("VALIDSIG")));
    assert.ok(proof.statuses.some((s) => s.includes("TRUST_ULTIMATE")));
    assert.ok(proof.keyringFiles["pubring.kbx"] ?? proof.keyringFiles["pubring.gpg"]);
  });

  it("rejects a tampered artifact under the original signature", async () => {
    const tampered = `${artifact}.tampered`;
    await fsp.writeFile(tampered, Buffer.concat([await fsp.readFile(artifact), Buffer.from("x")]));
    await assert.rejects(
      async () =>
        gpgVerify({
          tools,
          gpgDir: trusted.home,
          scratchDir: await scratchHome(),
          artifact: tampered,
          sig,
        }),
      (err: unknown) => err instanceof SidepkgError && /signature not trusted/.test(err.message),
    );
  });

  it("rejects signatures from a present but untrusted key", async () => {
    const wrongSig = `${artifact}.wrong.sig`;
    await fsp.writeFile(wrongSig, await gpgSignFile(bystander, artifact));
    await assert.rejects(
      async () =>
        gpgVerify({
          tools,
          gpgDir: trusted.home,
          scratchDir: await scratchHome(),
          artifact,
          sig: wrongSig,
        }),
      (err: unknown) => err instanceof SidepkgError && /trust=none/.test(err.message),
    );
  });

  it("rejects garbage signatures", async () => {
    const garbage = `${artifact}.garbage.sig`;
    await fsp.writeFile(garbage, Buffer.from("not a signature"));
    await assert.rejects(
      async () =>
        gpgVerify({
          tools,
          gpgDir: trusted.home,
          scratchDir: await scratchHome(),
          artifact,
          sig: garbage,
        }),
      SidepkgError,
    );
  });

  it("fails closed when the keyring source has no public keyring", async () => {
    const empty = await tmpRoot("sidepkg-emptyring");
    scratchDirs.push(empty);
    await assert.rejects(
      async () =>
        gpgVerify({
          tools,
          gpgDir: empty,
          scratchDir: await scratchHome(),
          artifact,
          sig,
        }),
      (err: unknown) => err instanceof SidepkgError && /no public keyring/.test(err.message),
    );
  });

  it("rejects an ultimately-trusted but expired signing key", async () => {
    // Signed while gpg's clock was faked to the past; under the real
    // clock the key is expired (EXPKEYSIG/KEYEXPIRED), which must fail
    // closed even with trust and VALIDSIG present.
    const home = await tmpRoot("sidepkg-expired");
    scratchDirs.push(home);
    await fsp.chmod(home, 0o700);
    const expired = await makeExpiredTrustedKey(home);
    const expiredSig = `${artifact}.expired.sig`;
    await fsp.writeFile(expiredSig, await gpgSignFileAt(expired, artifact, 1767230000));
    await assert.rejects(
      async () =>
        gpgVerify({
          tools,
          gpgDir: home,
          scratchDir: await scratchHome(),
          artifact,
          sig: expiredSig,
        }),
      (err: unknown) =>
        err instanceof SidepkgError &&
        /signature not trusted/.test(err.message) &&
        /EXPKEYSIG|KEYEXPIRED/.test(err.message),
    );
  });
});
